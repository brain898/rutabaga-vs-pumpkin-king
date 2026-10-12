// 玩家音量是默认混音的倍率，不修改 CONFIG，也不依赖存储可用。
import { CONFIG } from '../config/index.js';
import { onAudioReady, setVolume } from './audio.js';
import { audioState } from './sfx-kit.js';

export const STORAGE_KEY = 'rutabaga.audio-settings';
const valid = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
export const settings = { music: 1, sfx: 1 };
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  for (const name of ['music', 'sfx']) if (valid(saved?.[name])) settings[name] = saved[name];
} catch { /* 禁用存储、损坏 JSON 都退回 100% */ }

export function applyVolumes() {
  setVolume('music', audioState.muted ? 0 : (CONFIG.audio.music ?? 1) * settings.music);
  setVolume('sfx', audioState.muted ? 0 : (CONFIG.audio.sfx?.volume ?? 1) * settings.sfx);
}

export function setPlayerVolume(name, value, scene) {
  if (!(name === 'music' || name === 'sfx') || !valid(value)) return;
  settings[name] = value;
  audioState.muted = false;
  if (scene) scene.sound.mute = false;
  applyVolumes();
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch { /* 本次游戏仍可调音量 */ }
}

// 解锁前的调整也会从最新 settings 读取，首次解锁只应用一次。
onAudioReady(applyVolumes);
