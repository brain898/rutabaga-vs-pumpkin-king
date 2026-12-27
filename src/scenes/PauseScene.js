import Phaser from 'phaser';
import { GAME_W, GAME_H } from '../config/index.js';
import { setupCamera } from '../core/screen.js';
import { settings, setPlayerVolume } from '../core/settings.js';
import { sfx, toggleMute, audioState } from '../core/sfx.js';
import { text, button, COLORS } from '../ui/style.js';
import { panel, slotBar, knobTexture, kitImage } from '../ui/kit.js';
import { touchMode, touchHitArea } from '../ui/touch.js';
import { lang, setLang } from '../core/i18n.js';

export class PauseScene extends Phaser.Scene {
  constructor() { super('Pause'); }

  create({ room, held }) {
    setupCamera(this);
    this.initData = { room, held };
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
    panel(this, 480, 320, 540, 470);
    text(this, 480, 130, 'PAUSED', 42, COLORS.gold);
    this.muteLabel = text(this, 480, 174, '', 16, COLORS.dim);
    this.sliders = ['music', 'sfx'].map((name, i) => this.makeSlider(name, i, 244 + i * 80));
    this.makeLangRow(390);
    button(this, 365, 450, 'Resume', () => this.resumeRoom(), 200);
    // 回标题：进这间房时已经存过档，标题画面会出现「继续」，回来从这间房门口重打
    button(this, 595, 450, 'Quit to Title', () => this.quitToTitle(), 200);
    text(this, 480, 497, touchMode.enabled ? 'Tap Resume · Drag sliders to adjust' : 'ESC / P resume · Up / Down select · Left / Right adjust', 13, COLORS.dim);
    text(this, 480, 522, 'Progress saves each time you enter a room', 12, COLORS.dim, { bold: false });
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
    const bar = slotBar(this, 290, y + 5, 380, 12);
    const knob = kitImage(this, 480, y + 5, knobTexture(this, 24));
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
    return { name, value, bar, knob };
  }

  /** 语言：当前的亮，点另一个就切换并重开暂停界面（房间里已经显示的字等下一间房才换） */
  makeLangRow(y) {
    text(this, 286, y, 'Language', 22, COLORS.text, { ox: 0 });
    let x = 675;
    for (const [id, name] of [['zh', '中文'], ['en', 'English']]) {
      const on = lang === id;
      const l = text(this, x, y, name, 20, on ? COLORS.gold : COLORS.dim, { ox: 1 });
      x -= l.width + 22;
      if (on) continue;
      l.setInteractive({ useHandCursor: true });
      touchHitArea(l);
      l.on('pointerover', () => l.setColor(COLORS.text));
      l.on('pointerout', () => l.setColor(COLORS.dim));
      l.on('pointerdown', () => { setLang(id); this.scene.restart({ ...this.initData, held: [...this.held] }); });
    }
  }

  quitToTitle() {
    if (this.resuming) return;
    this.resuming = true;
    this.scene.stop('Room');
    this.scene.start('Title');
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
      s.bar.draw(settings[s.name], i === this.selected);
      s.knob.x = 290 + 380 * settings[s.name];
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
