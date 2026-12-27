// 两个独立循环声部。配乐随战况改变强弱，环境声随场景更换。
// 解码完成后再次核对当前场景，防止慢请求把新场景的声音覆盖掉。
import { CONFIG, cells } from '../config/index.js';
import { getContext, bus, onAudioReady, audioState } from './audio.js';

/** 曲目运行状态：id → { def, url, bytes, buffer, decoding, sourceDur, error } */
const tracks = new Map();
let cur = null;        // 正在播的：{ id, src, fade, tone, def, vol, rate, gain }
let ambience = null, wantedAmbience = null, focus = 1;
let danger = 0;        // 平滑后的危险度 0～1
let wanted = null;     // 想要播的曲目 id（还没解码好就先记着，解码完自动接上）

const cfg = () => CONFIG.audio || {};
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** dB → 线性增益倍数 */
const dbGain = (db) => Math.pow(10, db / 20);

function assetUrl(u) {
  try { return new URL(u, document.baseURI).href; } catch (e) { return u; }
}

/** 曲目的运行状态，不在表里就建一个（url 相对 index.html 解析，部署到子目录也不会错） */
function track(id) {
  const def = cfg().tracks ? cfg().tracks[id] : null;
  if (!def) return null;
  let t = tracks.get(id);
  if (!t) { t = { id, def, url: assetUrl(def.url), bytes: null, buffer: null, decoding: false, sourceDur: 0, error: null }; tracks.set(id, t); }
  return t;
}

// ---------- 加载与解码 ----------

/** 把 mp3 文件抓下来（不需要音频权限，标题画面就可以开始）。重复调用是安全的。 */
export function preload(ids = Object.keys(cfg().tracks || {})) {
  return Promise.all(ids.map((id) => fetchTrack(track(id))));
}

function fetchTrack(t) {
  if (!t) return Promise.resolve(null);
  if (t.buffer || t.bytes || t.fetching) return t.fetching || Promise.resolve(t);
  t.fetching = fetch(t.url)
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.arrayBuffer();
    })
    .then((b) => { t.bytes = b; decodeAll(); return t; })
    .catch((e) => {
      t.error = e;
      console.warn(`[music] 取不到 ${t.url}：${e && e.message}`);
      return t;
    });
  return t.fetching;
}

/** 音频解锁后（或抓到新文件后）把所有能解的都解出来 */
function decodeAll() {
  if (!getContext()) return;
  for (const t of tracks.values()) if (t.bytes && !t.buffer && !t.decoding) decodeTrack(t);
}

function decodeTrack(t) {
  const ctx = getContext();
  if (!ctx || t.buffer || t.decoding) return;
  t.decoding = true;
  // decodeAudioData 会把传进去的 ArrayBuffer 拿走，所以传副本，原始 bytes 留着
  ctx.decodeAudioData(t.bytes.slice(0))
    .then((buf) => {
      t.decoding = false;
      t.bytes = t.fetching = null;
      t.sourceDur = buf.duration;
      t.buffer = buildLoop(ctx, buf);
      if ((t.def.ambience ? wantedAmbience : wanted) === t.id) start(t);
    })
    .catch((e) => {
      t.decoding = false;
      t.error = e;
      console.warn(`[music] 解码失败 ${t.url}：${e && e.message}`);
    });
}

/** 从两头找连续 run 个「有声音」样本的边界：dir > 0 返回开头该保留的第一个下标，dir < 0 返回结尾该保留的最后一个下标 */
function scanEdge(buf, th, run, dir) {
  const n = buf.length;
  const chans = [];
  for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
  const loud = (i) => { for (const d of chans) if (Math.abs(d[i]) > th) return true; return false; };
  let count = 0;
  for (let k = 0; k < n; k++) {
    const i = dir > 0 ? k : n - 1 - k;
    if (loud(i)) { count++; if (count >= run) return dir > 0 ? i - run + 1 : i + run - 1; }
    else count = 0;
  }
  return dir > 0 ? 0 : n - 1;
}

/**
 * 把解码出来的整首曲子做成「可以无缝循环」的一段：剪掉两端静音 + 接缝交叉淡化。
 * @returns {AudioBuffer} 长度可能比原曲短一点点；`.info` 里记了剪了多少、淡化多长（调试 / 测试看）
 */
function buildLoop(ctx, buf) {
  const c = cfg(), sr = buf.sampleRate, ch = buf.numberOfChannels, n = buf.length;
  const th = dbGain(c.trimSilenceDb ?? -66);
  const run = Math.max(1, Math.round((sr * (c.minSilenceMs ?? 4)) / 1000));
  let start = scanEdge(buf, th, run, 1);
  let end = scanEdge(buf, th, run, -1);
  // 剪得只剩很短一点说明判断错了（整首都很轻），那就整首用
  if (end - start + 1 < sr * 0.5) { start = 0; end = n - 1; }
  const len = end - start + 1;
  const fade = Math.min(Math.round((sr * (c.crossfadeMs ?? 25)) / 1000), Math.floor(len / 4));
  // 循环长度比原曲短 fade：最后 fade 个样本留在开头做交叉淡化，循环点落在 len 与 0 之间，
  // 那里正好是原曲里相邻的两个样本，所以接缝本身是连续的（见下面注释）。
  const out = ctx.createBuffer(ch, len - fade, sr);
  for (let ci = 0; ci < ch; ci++) {
    const src = buf.getChannelData(ci), dst = out.getChannelData(ci);
    for (let i = 0; i < len - fade; i++) dst[i] = src[start + i];
    // 等功率交叉淡化：把原曲结尾（最后 fade 个样本）叠到开头，淡出的同时开头淡入。
    // 这样一圈播到 dst[末尾] = src[start+len-fade-1] 之后接回 dst[0] = src[start+len-fade]，
    // 就是原曲里紧接着的下一个样本 —— 循环点上没有任何跳变，只有头 fade 毫秒的「尾叠头」过渡。
    for (let i = 0; i < fade; i++) {
      const t = fade > 1 ? i / (fade - 1) : 0;
      dst[i] = src[start + i] * Math.sin((t * Math.PI) / 2) + src[start + len - fade + i] * Math.cos((t * Math.PI) / 2);
    }
  }
  out.info = {
    sourceDur: +buf.duration.toFixed(3),
    loopDur: +out.duration.toFixed(3),
    trimmedStartMs: +((start / sr) * 1000).toFixed(2),
    trimmedEndMs: +(((n - 1 - end) / sr) * 1000).toFixed(2),
    crossfadeMs: +((fade / sr) * 1000).toFixed(2),
  };
  return out;
}

// ---------- 播放 ----------

function params(def) {
  const d = (def && def.danger) || {};
  return {
    rateUp: d.rateUp ?? 0.06, gainDb: d.gainDb ?? 2,
    near: d.near ?? 2.2, far: d.far ?? 6.5,
    attack: d.attack ?? 0.25, release: d.release ?? 1.6,
  };
}

/** 起一首曲子：loop = true 采样级循环，先淡入。同一首已经在播就不重启。 */
function start(t) {
  const ctx = getContext();
  if (!ctx || !t || !t.buffer) return false;
  const ambient = !!t.def.ambience;
  const prev = ambient ? ambience : cur;
  if (prev?.id === t.id) return true;
  const c = cfg(), p = params(t.def), vol = t.def.volume ?? 1;
  const fade = ctx.createGain();
  fade.gain.value = 0;
  fade.connect(bus(ambient ? 'sfx' : 'music'));
  const tone = ctx.createGain();
  tone.connect(fade);
  const src = ctx.createBufferSource();
  src.buffer = t.buffer;
  src.loop = true;
  src.loopStart = 0;
  src.loopEnd = t.buffer.duration;
  const rate = ambient ? 1 : 1 + p.rateUp * danger;
  const gain = ambient ? vol : vol * focus * dbGain(p.gainDb * danger);
  src.playbackRate.value = rate;
  tone.gain.value = gain;
  src.connect(tone);
  src.onended = () => { src.disconnect(); tone.disconnect(); fade.disconnect(); };
  const now = ctx.currentTime + 0.003;
  src.start(now);
  const sec = prev ? c.switchFade ?? 0.5 : c.fadeIn ?? 0.6;
  fade.gain.setValueAtTime(0, now);
  fade.gain.linearRampToValueAtTime(1, now + sec);
  const next = { id: t.id, src, fade, tone, def: t.def, vol, rate, gain };
  if (ambient) ambience = next;
  else cur = next;
  if (prev) retire(prev, sec);
  return true;
}

/** 淡出并按时停掉一个正在播的实例（用 AudioBufferSourceNode.stop 定时，不用额外计时器） */
function retire(c, sec) {
  const ctx = getContext();
  if (!ctx || !c) return;
  const now = ctx.currentTime;
  try {
    c.fade.gain.cancelScheduledValues(now);
    c.fade.gain.setValueAtTime(Math.max(0.0001, c.fade.gain.value), now);
    c.fade.gain.linearRampToValueAtTime(0, now + sec);
    c.src.stop(now + sec + 0.05);
  } catch (e) { /* 已经停过就算了 */ }
}

/** 进房间 / 切 Boss：想播哪首。没解码好就先记着，解好了自动接上。 */
export function environment(id) {
  wantedAmbience = id;
  if (!id) {
    retire(ambience, 0.65);
    ambience = null;
    return;
  }
  const t = track(id);
  if (t?.buffer) start(t);
  else if (t && !t.error) fetchTrack(t);
}

// 旁白、选卡、暂停和清场时留出动态空间，不改玩家设置。
export function setFocus(value) {
  focus = clamp01(value);
  apply();
}

export function play(id) {
  const t = track(id);
  wanted = id;
  if (!t || t.error) return false;
  if (!t.buffer && !t.bytes) fetchTrack(t);
  if (t.buffer) return start(t);
  return false;
}

/** 离开房间：淡出。fadeSec 不传就用 config 的 fadeOut。 */
export function stop(fadeSec) {
  wanted = null;
  environment(null);
  focus = 1;
  danger = 0;   // 换场景后重新从原速开始，不把上一场的紧张度带过去
  if (!cur) return;
  retire(cur, fadeSec ?? cfg().fadeOut ?? 0.45);
  cur = null;
}

/** 最近的活怪离玩家多近 → 0（far 之外）～1（贴脸） */
function dangerTarget(g, def) {
  const c = cfg();
  if (!c.danger || c.danger.enabled === false) return 0;
  if (!g || !g.player || !g.enemies || !g.enemies.length) return 0;
  const p = params(def);
  const near = cells(p.near), far = Math.max(near + 1, cells(p.far));
  let best = 0;
  for (const e of g.enemies) {
    if (!e || !e.alive) continue;
    if (c.danger.includeBoss === false && e.type === 'king') continue;
    const gap = typeof e.gapToPlayer === 'function' ? e.gapToPlayer() : Math.hypot(e.x - g.player.x, e.y - g.player.y);
    const t = 1 - clamp01((gap - near) / (far - near));
    if (t > best) best = t;
  }
  return best;
}

function apply() {
  const ctx = getContext();
  if (!ctx || !cur) return;
  const p = params(cur.def);
  const tau = (cfg().danger && cfg().danger.smoothing) || 0.2;
  const rate = 1 + p.rateUp * danger;
  const gain = cur.vol * focus * dbGain(p.gainDb * danger);
  const now = ctx.currentTime;
  if (Math.abs(rate - cur.rate) > 0.0004) { cur.src.playbackRate.setTargetAtTime(rate, now, tau); cur.rate = rate; }
  if (Math.abs(gain - cur.gain) > 0.002) { cur.tone.gain.setTargetAtTime(gain, now, tau); cur.gain = gain; }
}

/**
 * 每帧调用。g 传房间上下文 ctx（有 player / enemies）就顺便算危险度；传 null 只做回落。
 * RoomScene.update 里已经接好。
 */
export function tick(dt, g) {
  const def = cur ? cur.def : null;
  const target = cur ? dangerTarget(g, def) : 0;
  const p = params(def);
  const tau = Math.max(0.02, target > danger ? p.attack : p.release);
  danger += (target - danger) * (1 - Math.exp(-dt / tau));
  apply();
}

/** main.js 启动时调一次：音频一解锁就把抓下来的曲子解码好。 */
export function installMusic() {
  onAudioReady(() => decodeAll());
}

// ---------- 调试 / 测试用 ----------

/** 当前状态快照（控制台 __dev.music.state() 或自动化测试里读） */
export function state() {
  const list = {};
  for (const [id, t] of tracks) {
    list[id] = {
      ready: !!t.buffer,
      error: t.error ? String(t.error.message || t.error) : null,
      sourceDur: +t.sourceDur.toFixed(3),
      loopDur: t.buffer ? +t.buffer.duration.toFixed(3) : 0,
      info: t.buffer ? t.buffer.info : null,
    };
  }
  return {
    track: cur ? cur.id : null,
    wanted, ambience: ambience?.id ?? null, focus,
    danger: +danger.toFixed(4),
    rate: cur ? +cur.rate.toFixed(4) : 0,
    gain: cur ? +cur.gain.toFixed(4) : 0,
    loop: cur ? cur.src.loop : false,
    loopEnd: cur ? +cur.src.loopEnd.toFixed(3) : 0,
    audio: audioState(),
    tracks: list,
  };
}

/** 循环缓冲（测试里量接缝用），没有就返回 null */
export function loopBuffer(id) {
  const t = tracks.get(id);
  return t && t.buffer ? t.buffer : null;
}

/** 直接设危险度（跳过敌人判定，测试动态效果用） */
export function setDanger(v) { danger = clamp01(v); apply(); return danger; }

export const music = { preload, play, stop, tick, environment, setFocus, installMusic, state, loopBuffer, setDanger };
