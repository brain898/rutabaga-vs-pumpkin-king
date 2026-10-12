// AI 音效预处理。先转单声道再按采样点裁首尾，避免静音检测窗口吞掉短促的起音。
// node tools/build-sfx.mjs [--src 原始目录] [--out 输出目录]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const src = path.resolve(arg('--src', path.join(ROOT, '../../03-素材/1012-AI音效')));
const out = path.resolve(arg('--out', path.join(ROOT, 'assets-src/audio')));
const names = {
  Sword_slicing_into_a_: 'hit_sword', Heavy_blunt_weapon_t_: 'hit_heavy',
  Pumpkin_head_burstin_: 'kill_pumpkin', Small_cartoon_vegeta_: 'hurt_player',
  Fast_sword_swing_who_: 'swing_sword', Heavy_wooden_axe_swu_: 'swing_heavy',
  Giant_wooden_hammer__: 'slam_hammer', Cute_cartoon_coin_pi_: 'pickup_pumpkin',
  Short_cheerful_victo_: 'clear_fanfare', Wooden_bow_string_tw_: 'shot_bow',
  Magic_staff_casting__: 'cast_staff', Cartoon_skeleton_col_: 'bones_collapse',
  Witch_casting_a_curs_: 'witch_cast', Giant_pumpkin_monste_: 'boss_roar',
  Quick_dodge_roll_on__: 'player_roll',
};
execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
const files = fs.readdirSync(src).filter((f) => /\.wav$/i.test(f));
// 候选重名时拒绝悄悄选择，防止复跑后换成另一条音效。
const inputs = Object.entries(names).map(([prefix, key]) => {
  const found = files.filter((f) => f.startsWith(prefix));
  if (found.length !== 1) throw new Error(`${prefix} 必须匹配一个 WAV，实际 ${found.length}`);
  return [key, found[0]];
});
fs.mkdirSync(out, { recursive: true });
const rate = 44100, threshold = 10 ** (-50 / 20), target = 10 ** (-3 / 20);
for (const [key, file] of inputs) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(src, file), '-vn', '-ac', '1', '-ar', String(rate), '-f', 'f32le', 'pipe:1'], { maxBuffer: 32 * 1024 * 1024 });
  const data = Array.from({ length: raw.length / 4 }, (_, i) => raw.readFloatLE(i * 4));
  let a = 0, b = data.length;
  while (a < b && Math.abs(data[a]) < threshold) a++;
  while (b > a && Math.abs(data[b - 1]) < threshold) b--;
  if (b <= a) throw new Error(`${file} 没有高于 -50dB 的有效声音`);
  const d = data.slice(a, b), fade = Math.min(Math.round(rate * 0.03), d.length);
  // 极短的淡入消除裁切点跳变，仍保证起音在 5ms 内。
  const attack = Math.min(Math.round(rate * 0.0005), d.length);
  for (let i = 0; i < attack; i++) d[i] *= i / attack;
  for (let i = 0; i < fade; i++) d[d.length - fade + i] *= (fade - 1 - i) / fade;
  const peak = d.reduce((p, v) => Math.max(p, Math.abs(v)), 0), gain = target / peak;
  const wav = Buffer.alloc(44 + d.length * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(d.length * 2, 40);
  for (let i = 0; i < d.length; i++) wav.writeInt16LE(Math.round(d[i] * gain * 32767), 44 + i * 2);
  const output = path.join(out, `sfx_${key}.wav`);
  fs.writeFileSync(output, wav);
  // 回读格式及起音，处理失败立即退出，不把无效文件同步给游戏。
  const check = fs.readFileSync(output);
  let first = 0;
  while (first < d.length && Math.abs(check.readInt16LE(44 + first * 2) / 32768) < threshold) first++;
  if (first / rate > 0.005 || check.readUInt32LE(24) !== rate) throw new Error(`${key} 起音或格式异常`);
  console.log(JSON.stringify({ key, file, duration: +(d.length / rate).toFixed(4), bytes: wav.length, onsetMs: +(first / rate * 1000).toFixed(3), peakDb: -3 }));
}
