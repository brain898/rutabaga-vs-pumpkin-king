// 脚步素材处理：从一整段 foley 录音里切出干净的单步，输出到 assets-src/audio/。
// 原始录音是一段几十秒的「森林脚步（泥土 / 草 / 落叶）」现场收音，不能直接当脚步用：
// 长度、间隔、响度都不受控，所以这里自动找落脚点（瞬态），挑最干净的几个单独存成小文件，
// 游戏里再按走路速度决定「什么时候响」和「放多快」（见 src/core/steps.js）。
//
// 用法：
//   node tools/build-steps.mjs --src <原始录音.wav> [--out assets-src/audio] [--count 5]
//   node tools/build-steps.mjs --sheet           额外输出一张候选波形联系表（挑素材时目检用）
//
// 默认去 ../../03-素材/1011-音效/ 找原始录音（和 npm run assets 的素材目录一致），找不到就报错让你传 --src。
// 输出的 wav 是 16bit 单声道 48kHz（和原始录音一致），每个 20～40KB，会进 git。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_SOUND_DIR = path.resolve(ROOT, '../../03-素材/1011-音效');
const SRC_CANDIDATES = ['869612__camdenavenue__foley-forest-footsteps-dirt-grass-leaves.wav'];

const args = process.argv.slice(2);
const argOf = (name, def = null) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const OUT_DIR = path.resolve(ROOT, argOf('--out', 'assets-src/audio'));
const COUNT = Math.max(1, parseInt(argOf('--count', '5'), 10) || 5);
const WANT_SHEET = args.includes('--sheet');
const PREFIX = argOf('--prefix', 'step_dirt');

// ---------- WAV 读写 ----------
/** 读 wav（支持 PCM 8/16/24/32bit 和 32bit float），返回 { rate, mono }，mono 是 -1～1 的 Float32Array */
function readWav(file) {
  const buf = fs.readFileSync(file);
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error(`不是 wav：${file}`);
  let fmt = null, data = null;
  for (let p = 12; p + 8 <= buf.length;) {
    const id = buf.toString('ascii', p, p + 4);
    const size = buf.readUInt32LE(p + 4);
    const body = p + 8;
    if (id === 'fmt ') {
      fmt = { tag: buf.readUInt16LE(body), channels: buf.readUInt16LE(body + 2), rate: buf.readUInt32LE(body + 4), bits: buf.readUInt16LE(body + 14) };
    } else if (id === 'data') {
      data = buf.subarray(body, Math.min(body + size, buf.length));
    }
    p = body + size + (size & 1);
  }
  if (!fmt || !data) throw new Error(`wav 缺少 fmt 或 data 块：${file}`);
  const { tag, channels, rate, bits } = fmt;
  const bytes = bits / 8;
  const frames = Math.floor(data.length / (bytes * channels));
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) {
      const o = (i * channels + c) * bytes;
      let v;
      if (tag === 3) v = data.readFloatLE(o);
      else if (bits === 16) v = data.readInt16LE(o) / 32768;
      else if (bits === 24) v = ((data[o] | (data[o + 1] << 8) | (data[o + 2] << 24)) >> 8) / 8388608;
      else if (bits === 32) v = data.readInt32LE(o) / 2147483648;
      else v = (data[o] - 128) / 128;
      sum += v;
    }
    mono[i] = sum / channels;
  }
  return { rate, mono };
}

/** 写 16bit 单声道 wav */
function writeWav(file, samples, rate) {
  const bytes = samples.length * 2;
  const buf = Buffer.alloc(44 + bytes);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + bytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);          // PCM
  buf.writeUInt16LE(1, 22);          // 单声道
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(bytes, 40);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  fs.writeFileSync(file, buf);
  return buf.length;
}

// ---------- 分析 ----------
const HOP = 0.005; // 包络步长 5ms
const RMS_TARGET = 0.055; // 切出来的片段都往这个整体能量对齐（见 slice 里的说明）

/** 5ms 步长的 RMS 包络 */
function envelope(mono, rate) {
  const hop = Math.max(1, Math.round(rate * HOP));
  const n = Math.floor(mono.length / hop);
  const env = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i * hop; j < (i + 1) * hop; j++) s += mono[j] * mono[j];
    env[i] = Math.sqrt(s / hop);
  }
  return { env, hop };
}

/** 找瞬态峰值：局部极大 + 阈值 + 最小间隔（靠得太近的取响的那个） */
function findOnsets(env, { minGap = 0.18 } = {}) {
  let max = 0;
  for (const v of env) if (v > max) max = v;
  const thr = max * 0.18;
  const peaks = [];
  for (let i = 2; i < env.length - 2; i++) {
    if (env[i] < thr) continue;
    if (!(env[i] >= env[i - 1] && env[i] >= env[i + 1] && env[i] >= env[i - 2] && env[i] >= env[i + 2])) continue;
    const t = i * HOP;
    const last = peaks.length ? peaks[peaks.length - 1] : -1;
    if (last >= 0 && t - last * HOP < minGap) {
      if (env[i] > env[last]) peaks[peaks.length - 1] = i;
      continue;
    }
    peaks.push(i);
  }
  return peaks;
}

const dbToAmp = (db) => 10 ** (db / 20);

/** 算一个候选的质量：信噪比、孤立度、前沿陡度、衰减快慢、亮度 */
function features(mono, env, rate, i, peaks, k) {
  const peakEnv = env[i];
  const prev = k > 0 ? peaks[k - 1] : -1e9;
  const next = k + 1 < peaks.length ? peaks[k + 1] : 1e9;
  const gap = Math.min(i - prev, next - i) * HOP;
  // 起点前的底噪（用峰值前 60～10ms 的中位数）
  const f0 = Math.max(0, i - 14), f1 = Math.max(f0 + 1, i - 2);
  const win = Array.from(env.slice(f0, f1)).sort((a, b) => a - b);
  const floor = win[win.length >> 1] || 1e-9;
  const snr = peakEnv / Math.max(floor, 1e-9);
  const rise = peakEnv / Math.max(env[Math.max(0, i - 6)] || 1e-9, 1e-9);
  // 衰减：从峰值掉到 -26dB 要多久
  let dec = 0;
  for (let j = i; j < Math.min(env.length, i + 100); j++) {
    dec = (j - i) * HOP;
    if (env[j] < peakEnv * dbToAmp(-26)) break;
  }
  // 亮度：峰值附近 0.3 秒的谱重心
  return { idx: i, t: i * HOP, peakEnv, gap, floor, snr, rise, dec, centroid: centroidHz(mono, rate, i) };
}

/**
 * 谱重心（Hz），亮度指标，只看不用（挑素材的时候印在表里）。
 * 先把采样降 4 倍（48k → 12k），再做 100 段粗糙 DFT：脚步这种短促声音够看，
 * 而且比真 FFT 好写。频点必须按降采样后的采样率算，不然会得到离谱的数字。
 */
function centroidHz(mono, rate, envIdx) {
  const step = 4;                       // 降采样倍数
  const ds = rate / step;               // 降采样后的采样率
  const a0 = Math.max(0, envIdx * Math.round(rate * HOP) - Math.round(rate * 0.04));
  const n = Math.min(2048, Math.floor((Math.min(mono.length, a0 + Math.round(rate * 0.3)) - a0) / step));
  if (n < 64) return 0;
  let num = 0, den = 0;
  for (let b = 1; b <= 100; b++) {
    const freq = (b * ds) / 200;        // 0～Nyquist 分 100 段
    const w = (2 * Math.PI * freq) / ds;
    let re = 0, im = 0;
    for (let i = 0; i < n; i++) {
      const s = mono[a0 + i * step] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
      re += s * Math.cos(w * i);
      im -= s * Math.sin(w * i);
    }
    const mag = Math.hypot(re, im);
    num += mag * freq;
    den += mag;
  }
  return den > 0 ? num / den : 0;
}

/**
 * 切出一个单步：起点取落脚点前最后一个安静处，终点跟着「这一脚」的所有撞击走，
 * 去直流、按「落脚那一下」统一力度，两端加淡入淡出（避免咔哒声）。
 *
 * 一次落脚在录音里往往不止一个撞击：脚跟落地之后 100～200ms 还有一下脚掌 / 碎叶的响声。
 * 所以终点不是「能量掉到某个 dB 就切」，而是往后串：只认跟在上一击 0.2 秒内、
 * 而且响度不低于主撞击 22% 的撞击，串完再多留一点自然的余音。这样既不会把一次落脚
 * 切成半截（听成一声脆响），也不会把下一步也带进来（听成「一步两声」）。
 */
function slice(mono, rate, f, { maxLen = 0.34, minLen = 0.17, headPad = 0.006, headPeak = 0.85, chainRatio = 0.22, chainGap = 0.2, tailAfterHit = 0.1 } = {}) {
  const hopSamples = Math.round(rate * HOP);
  const env = f.envRef;

  // 撞击样本：包络峰值那一格里振幅最大的样本（包络是 5ms 一格，真正的撞击点在格子内）
  const peakSample = f.idx * hopSamples;
  let iMax = peakSample;
  const scanTo = Math.min(mono.length, peakSample + hopSamples + Math.round(rate * 0.05));
  for (let n = Math.max(0, peakSample - hopSamples); n < scanTo; n++) if (Math.abs(mono[n]) > Math.abs(mono[iMax])) iMax = n;

  // 起点：从撞击往前退到振幅掉到撞击 10% 的地方，再多留一点静音，避免一上来就是硬边。
  // 起点必须贴着撞击，不然落脚事件触发了、声音却晚几十毫秒才出来，和走路对不上。
  const lvl = Math.abs(mono[iMax]) * 0.1;
  const backLimit = Math.max(0, iMax - Math.round(rate * 0.06));
  let start = iMax;
  while (start > backLimit && Math.abs(mono[start - 1]) < lvl) start--;
  start = Math.max(0, start - Math.round(rate * headPad));
  const idxMax = Math.max(0, Math.floor(iMax / hopSamples));
  const peakEnv = env[idxMax];

  // 终点：从主撞击往后串同一次落脚的后续撞击
  const limit = Math.min(env.length, idxMax + Math.round(maxLen / HOP));
  let lastHit = idxMax;
  for (let j = idxMax + 1; j < limit; j++) {
    if (!(env[j] >= env[j - 1] && env[j] >= env[j + 1])) continue;   // 只看局部极大
    if (env[j] < peakEnv * chainRatio) continue;                     // 太轻，当背景
    if ((j - lastHit) * HOP > chainGap) break;                       // 离上一击太远，是下一步了
    lastHit = j;
  }
  // 主撞击之后留一点自然余音，再把贴着底噪的尾巴削掉
  const soft = Math.max(f.floor * 2.5, peakEnv * 0.004);
  let stop = Math.min(limit, lastHit + Math.round(tailAfterHit / HOP));
  while (stop < limit && env[stop] > soft) stop++;
  const end = Math.min(mono.length, stop * hopSamples + Math.round(rate * 0.015));

  const len = Math.min(Math.round(rate * maxLen), Math.max(Math.round(rate * minLen), end - start));
  const out = new Float32Array(len);
  out.set(mono.subarray(start, start + len));
  // 去直流
  let mean = 0;
  for (const v of out) mean += v;
  mean /= out.length;
  for (let i = 0; i < out.length; i++) out[i] -= mean;
  // 归一化：按开头 60ms（落脚那一下）统一力度——脚步响不响主要看这一下。
  // 光对齐峰值还不够：有的片段是又尖又短的「啪」，有的是带碎叶的「嚓」，
  // 能量差得出将近 6dB，连步听起来会忽大忽小，所以再按 RMS 温和地拉一半回来。
  let max = 0;
  for (const v of out) max = Math.max(max, Math.abs(v));
  const unit = max > 1e-6 ? 1 / max : 1;
  let head = 0;
  const headN = Math.min(out.length, Math.round(rate * 0.06));
  for (let i = 0; i < headN; i++) head = Math.max(head, Math.abs(out[i] * unit));
  const gain = Math.min(head > 1e-6 ? headPeak / head : 1, 2.5);
  let peakNow = 0, sum = 0;
  for (let i = 0; i < out.length; i++) { out[i] *= unit * gain; peakNow = Math.max(peakNow, Math.abs(out[i])); sum += out[i] * out[i]; }
  const rmsNow = Math.sqrt(sum / out.length);
  const even = Math.max(0.85, Math.min(1.18, Math.sqrt(RMS_TARGET / Math.max(rmsNow, 1e-6))));
  peakNow = 0;
  for (let i = 0; i < out.length; i++) { out[i] *= even; peakNow = Math.max(peakNow, Math.abs(out[i])); }
  const trim = peakNow > 0.95 ? 0.95 / peakNow : 1;
  for (let i = 0; i < out.length; i++) out[i] *= trim;
  // 淡入 2ms、淡出 15ms
  const fi = Math.round(rate * 0.002), fo = Math.round(rate * 0.015);
  for (let i = 0; i < fi && i < len; i++) out[i] *= i / fi;
  for (let i = 0; i < fo && i < len; i++) out[len - 1 - i] *= i / fo;
  return { samples: out, start, len, impact: iMax - start };
}

// ---------- 主流程 ----------
function main() {
  let src = argOf('--src');
  if (!src) {
    for (const name of SRC_CANDIDATES) {
      const p = path.join(DEFAULT_SOUND_DIR, name);
      if (fs.existsSync(p)) { src = p; break; }
    }
  }
  if (!src || !fs.existsSync(src)) {
    console.error(`找不到原始录音。用 --src <文件> 指定，或把它放到 ${DEFAULT_SOUND_DIR}`);
    process.exit(1);
  }
  console.log(`原始录音：${src}`);
  const { rate, mono } = readWav(src);
  const { env } = envelope(mono, rate);
  const peaks = findOnsets(env);
  const feats = peaks.map((i, k) => {
    const f = features(mono, env, rate, i, peaks, k);
    f.envRef = env;
    return f;
  });
  console.log(`时长 ${(mono.length / rate).toFixed(1)}s，检测到 ${feats.length} 个落脚点`);

  // 打分：信噪比高、前后留白多、前沿陡、衰减快 = 干净的单步
  const score = (f) => Math.log10(Math.max(f.snr, 1)) * 2 + Math.min(f.gap, 1.2) - Math.min(f.dec, 0.3) * 1.5;
  const ranked = feats.slice().sort((a, b) => score(b) - score(a));

  // 挑的时候要求相互隔开 1.5 秒以上（同一段里挨着的往往是同一次落脚的回声/碎叶）
  const picked = [];
  for (const f of ranked) {
    if (picked.length >= COUNT) break;
    if (picked.some((p) => Math.abs(p.t - f.t) < 1.5)) continue;
    picked.push(f);
  }
  picked.sort((a, b) => a.t - b.t);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  console.log(`\n切出 ${picked.length} 个单步 → ${path.relative(ROOT, OUT_DIR)}`);
  console.log('  文件                 原始时间   长度   撞击位置  信噪比  留白   衰减   亮度    RMS    开头峰值');
  const manifest = [];
  picked.forEach((f, i) => {
    const s = slice(mono, rate, f);
    const name = `${PREFIX}_${i}.wav`;
    const size = writeWav(path.join(OUT_DIR, name), s.samples, rate);
    // 统计一下响度：几个片段之间的 RMS 和「落脚那一下」的峰值应该差不多
    let rms = 0, head = 0;
    const headN = Math.round(rate * 0.06);
    for (let n = 0; n < s.samples.length; n++) {
      rms += s.samples[n] * s.samples[n];
      if (n < headN) head = Math.max(head, Math.abs(s.samples[n]));
    }
    rms = Math.sqrt(rms / s.samples.length);
    manifest.push({ key: `${PREFIX}_${i}`, file: name, dur: +(s.samples.length / rate).toFixed(3), t: +f.t.toFixed(3) });
    console.log(`  ${name.padEnd(20)} ${f.t.toFixed(3).padStart(7)}s  ${(s.samples.length / rate).toFixed(3)}s  ` +
      `${((s.impact / rate) * 1000).toFixed(0).padStart(5)}ms  ${f.snr.toFixed(0).padStart(5)}  ${f.gap.toFixed(2)}s  ${f.dec.toFixed(2)}s  ` +
      `${f.centroid.toFixed(0).padStart(5)}Hz  ${rms.toFixed(3)}  ${head.toFixed(3)}  ${(size / 1024).toFixed(0)}KB`);
  });

  if (WANT_SHEET) {
    // 目检用：把每个候选的包络写成 CSV（配合外部工具画波形，挑素材时看形状）
    const rows = feats.slice().sort((a, b) => a.t - b.t)
      .map((f) => [f.t.toFixed(3), f.peakEnv.toFixed(5), f.snr.toFixed(1), f.gap.toFixed(2), f.dec.toFixed(2), f.centroid.toFixed(0), score(f).toFixed(2)].join(','));
    const p = path.join(OUT_DIR, 'steps-candidates.csv');
    fs.writeFileSync(p, 't,env,snr,gap,dec,centroid,score\n' + rows.join('\n') + '\n');
    console.log('候选清单：', path.relative(ROOT, p));
  }
  console.log('\n记得跑 npm run assets 把新素材同步到 public/assets/。');
}

main();
