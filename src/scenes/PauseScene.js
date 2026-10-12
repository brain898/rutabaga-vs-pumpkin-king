import Phaser from 'phaser';
import { GAME_W, GAME_H } from '../config/index.js';
import { setupCamera } from '../core/screen.js';
import { settings, setPlayerVolume } from '../core/settings.js';
import { sfx, toggleMute, audioState } from '../core/sfx.js';
import { text, button, COLORS } from '../ui/style.js';
import { touchMode, touchHitArea } from '../ui/touch.js';

export class PauseScene extends Phaser.Scene {
  constructor() { super('Pause'); }

  create({ room, held }) {
    setupCamera(this);
    this.room = room;
    this.resuming = false;
    this.selected = 0;
    this.lastPreview = -Infinity;
    // 房间键盘暂停时收不到 keyup，独立跟踪实际松开的键。
    this.held = new Set(held);
    const down = (e) => this.held.add(e.keyCode);
    const up = (e) => this.held.delete(e.keyCode);
    const blur = () => this.held.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    this.events.once('shutdown', () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    });

    this.input.setGlobalTopOnly(true);
    this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x120d0a, 0.74).setInteractive();
    this.add.rectangle(480, 320, 520, 400, COLORS.panel).setStrokeStyle(4, 0x6b3f22);
    text(this, 480, 170, 'PAUSED', 42, COLORS.gold);
    this.muteLabel = text(this, 480, 218, '', 16, COLORS.dim);
    this.sliders = ['music', 'sfx'].map((name, i) => this.makeSlider(name, i, 292 + i * 88));
    button(this, 480, 452, 'Resume', () => this.resumeRoom());
    text(this, 480, 493, touchMode.enabled ? 'Tap Resume · Drag sliders to adjust' : 'ESC / P resume · Up / Down select · Left / Right adjust', 13, COLORS.dim);
    this.refresh();
    const keydown = (e) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.stopPropagation();
        if (!e.repeat) this.resumeRoom();
      } else if (e.code === 'KeyM') {
        if (!e.repeat) { toggleMute(this); this.refresh(); }
      } else if (e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'Tab') {
        this.selected = 1 - this.selected;
        this.refresh();
      } else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        const slider = this.sliders[this.selected];
        this.change(slider.name, settings[slider.name] + (e.code === 'ArrowRight' ? 0.05 : -0.05));
      }
    };
    this.input.keyboard.addCapture(['ESC', 'P', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'TAB']);
    this.input.keyboard.on('keydown', keydown);
    this.events.once('shutdown', () => this.input.keyboard.off('keydown', keydown));
  }

  makeSlider(name, index, y) {
    text(this, 286, y - 26, name === 'music' ? 'Music' : 'SFX', 22, COLORS.text, { ox: 0 });
    const value = text(this, 675, y - 26, '', 20, COLORS.gold, { ox: 1 });
    const track = this.add.rectangle(480, y + 5, 380, 12, 0x6b3f22).setStrokeStyle(2, 0x1a1020);
    const fill = this.add.rectangle(290, y + 5, 380, 8, 0xff9a2e).setOrigin(0, 0.5);
    const knob = this.add.rectangle(480, y + 5, 16, 26, 0xffd36b).setStrokeStyle(3, 0x1a1020);
    const hit = this.add.zone(480, y + 5, 406, 42).setInteractive({ useHandCursor: true });
    touchHitArea(hit);
    const adjust = (p) => {
      this.selected = index;
      const wp = this.cameras.main.getWorldPoint(p.x, p.y);
      this.change(name, (wp.x - 290) / 380);
    };
    hit.on('pointerdown', (p) => { this.dragging = { index, pointer: p.id }; adjust(p); });
    const move = (p) => { if (this.dragging?.index === index && this.dragging.pointer === p.id && p.isDown) adjust(p); };
    const release = () => { this.dragging = null; };
    this.input.on('pointermove', move);
    this.input.on('pointerup', release);
    this.input.on('gameout', release);
    this.events.once('shutdown', () => {
      this.input.off('pointermove', move);
      this.input.off('pointerup', release);
      this.input.off('gameout', release);
    });
    return { name, value, track, fill, knob };
  }

  change(name, v) {
    setPlayerVolume(name, Math.round(Phaser.Math.Clamp(v, 0, 1) * 100) / 100, this);
    this.refresh();
    if (name === 'sfx' && settings.sfx > 0 && performance.now() - this.lastPreview >= 160) {
      this.lastPreview = performance.now();
      sfx.pumpkin();
    }
  }

  refresh() {
    this.muteLabel.setText(audioState.muted ? 'Sound muted · Adjust a slider to unmute' : 'Audio settings');
    this.sliders.forEach((s, i) => {
      s.value.setText(`${Math.round(settings[s.name] * 100)}%`);
      s.fill.width = 380 * settings[s.name];
      s.knob.x = 290 + 380 * settings[s.name];
      s.track.setStrokeStyle(2, i === this.selected ? 0xffd36b : 0x1a1020);
    });
  }

  resumeRoom() {
    if (this.resuming) return;
    this.resuming = true;
    this.room.resetPauseInput(this.held);
    // 下一帧才恢复房间输入，Resume 的 pointerdown 不会传到攻击监听。
    this.scene.stop();
    this.room.events.once('resume', () => { this.room.input.enabled = true; });
    this.scene.resume('Room');
  }
}
