// Viewport-space touch controls in the black side rails. Desktop inputs stay unchanged.
import { CONFIG, cells } from '../config/index.js';
import { run } from '../core/run-state.js';
export const touchMode = {
  enabled: new URLSearchParams(location.search).get('touch') === '1' || matchMedia('(pointer: coarse)').matches,
};
const listeners = new Set();
let fullscreenTried = false;

function enableTouch() {
  if (touchMode.enabled) return;
  touchMode.enabled = true;
  for (const fn of listeners) fn();
}

/** Run synchronously in START's user gesture; unsupported APIs stay silent. */
export function requestTouchFullscreen(scene) {
  if (!touchMode.enabled || fullscreenTried) return;
  fullscreenTried = true;
  const lock = () => {
    try { screen.orientation?.lock?.('landscape')?.catch(() => {}); } catch { /* Unsupported. */ }
  };
  scene.scale.once('enterfullscreen', lock);
  // Include the DOM controls in the fullscreen element. Phaser's default wrapper
  // contains only the canvas, so body-level controls would disappear in fullscreen.
  const target = document.getElementById('game');
  scene.scale.fullscreenTarget = target;
  const method = scene.scale.fullscreen.request;
  const original = target?.[method];
  const own = target && Object.prototype.hasOwnProperty.call(target, method);
  try {
    if (typeof original === 'function') {
      target[method] = function (...args) {
        const promise = original.apply(this, args);
        promise?.catch(() => {}); // Phaser 3.90 does not consume the rejected promise.
        return promise;
      };
    }
    scene.scale.startFullscreen();
  } catch { /* Unsupported / denied. */ }
  finally {
    if (typeof original === 'function') {
      if (own) target[method] = original;
      else delete target[method];
    }
  }
  lock();
}

/** Enlarge existing hit rectangles only on touch devices, without moving artwork. */
export function touchHitArea(object, minimum = 64) {
  if (!touchMode.enabled || !object.input?.hitArea) return object;
  const area = object.input.hitArea;
  if (area.width < minimum) { area.x -= (minimum - area.width) / 2; area.width = minimum; }
  if (area.height < minimum) { area.y -= (minimum - area.height) / 2; area.height = minimum; }
  return object;
}

export function installTouch(game) {
  let rotate;
  const render = () => {
    if (!touchMode.enabled) return;
    if (!document.documentElement.classList.contains('touch-mode')) {
      document.documentElement.classList.add('touch-mode');
      game.scale.refresh();
    }
    if (!rotate) {
      rotate = document.createElement('div');
      rotate.id = 'touch-rotate';
      rotate.textContent = 'Rotate your phone to landscape';
      document.getElementById('game').append(rotate);
    }
    const portrait = window.innerHeight > window.innerWidth;
    if (portrait && rotate.hidden) game.scene.getScene('Room')?.touchInput?.reset();
    rotate.hidden = !portrait;
    game.scene.getScene('Room')?.touchInput?.sync(portrait);
  };
  const detect = (event) => { if (event.pointerType === 'touch') enableTouch(); };
  const enlargeExisting = () => {
    const visit = (object) => { touchHitArea(object); object.list?.forEach(visit); };
    for (const scene of game.scene.getScenes(true)) scene.children.list.forEach(visit);
  };
  listeners.add(enlargeExisting);
  // Capture fires before Phaser's pointerdown and before START's handler.
  window.addEventListener('pointerdown', detect, true);
  const coarse = matchMedia('(pointer: coarse)');
  const changed = () => { if (coarse.matches) enableTouch(); };
  coarse.addEventListener('change', changed);
  const clear = () => game.scene.getScene('Room')?.touchInput?.reset();
  const visibility = () => { if (document.hidden) clear(); };
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', visibility);
  game.events.on('poststep', render);
  game.events.once('destroy', () => {
    window.removeEventListener('pointerdown', detect, true);
    coarse.removeEventListener('change', changed);
    window.removeEventListener('blur', clear);
    document.removeEventListener('visibilitychange', visibility);
    game.events.off('poststep', render);
    listeners.delete(enlargeExisting);
    rotate?.remove();
  });
}

/** Subscribe only while this Room instance lives, including late touch detection. */
export function attachTouchControls(scene, pauseKey) {
  const attach = () => {
    if (!scene.touchInput) scene.touchInput = new TouchControls(scene, pauseKey);
  };
  if (touchMode.enabled) attach();
  listeners.add(attach);
  scene.events.once('shutdown', () => {
    listeners.delete(attach);
    scene.touchInput?.destroy();
    scene.touchInput = null;
  });
}

class TouchControls {
  constructor(scene, pauseKey) {
    this.scene = scene;
    this.pauseKey = pauseKey;
    this.root = document.createElement('div');
    this.root.id = 'touch-controls';
    // CSS pixels across the full viewport, including the black rails outside the canvas.
    this.root.innerHTML = `
      <div class="touch-move-zone" data-control="move"></div>
      <div class="touch-stick touch-move"><span>Move</span><i></i></div>
      <div class="touch-attack-zone" data-control="attack"></div>
      <div class="touch-stick touch-attack"><span>Attack</span><i></i></div>
      <button data-control="roll">Roll</button>
      <button data-control="throw">Skill</button>
      <button data-control="lantern">Lantern</button>
      <button data-control="switch">Switch</button>
      <button data-control="use">Use</button>
      <button data-control="map">Map</button>
      <button data-control="pause">Pause</button>`;
    document.getElementById('game').append(this.root);
    this.moveStick = this.root.querySelector('.touch-move');
    this.attackStick = this.root.querySelector('.touch-attack');
    this.moveZone = this.root.querySelector('.touch-move-zone');
    this.attackZone = this.root.querySelector('.touch-attack-zone');
    this.aimPreview = scene.add.graphics().setDepth(50000);
    this.buttons = Object.fromEntries([...this.root.querySelectorAll('button')].map((b) => [b.dataset.control, b]));
    this.setUse(false);
    this.down = (e) => this.onDown(e);
    this.move = (e) => this.onMove(e);
    this.up = (e) => this.onUp(e);
    this.root.addEventListener('pointerdown', this.down);
    this.root.addEventListener('pointermove', this.move);
    this.root.addEventListener('pointerup', this.up);
    this.root.addEventListener('pointercancel', this.up);
    this.root.addEventListener('lostpointercapture', this.up);
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
    this.reset();
    this.sync(false);
  }

  reset() {
    const captured = [this.moveId, this.attackId, this.throwId];
    this.moveId = this.attackId = this.throwId = null;
    this.mx = this.my = 0;
    this.attacking = false;
    this.queued = {};
    this.throwDragged = false;
    this.throwReleaseAim = null;
    this.aim = this.scene.ctx.player.aim;
    if (this.layout) this.place(this.moveStick, this.layout.move);
    this.buttons.throw.classList.remove('aiming');
    this.buttons.throw.textContent = 'Skill';
    this.aimPreview.clear();
    for (const id of captured) if (id != null && this.root.hasPointerCapture(id)) this.root.releasePointerCapture(id);
    for (const stick of [this.moveStick, this.attackStick]) {
      stick.classList.remove('held');
      stick.querySelector('i').style.transform = '';
    }
    const p = this.scene.ctx.player;
    p.attackBufT = 0;
    p.attackArmed = false;
    p.secondaryQueued = p.dodgeQueued = false;
    p.body.body?.setVelocity(0, 0);
  }

  point(e) {
    const r = this.root.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  onDown(e) {
    const control = e.target.closest('[data-control]')?.dataset.control;
    if (!control) return;
    e.preventDefault();
    e.stopPropagation();
    if (control === 'pause') {
      const pause = this.scene.scene.get('Pause');
      if (this.scene.scene.isActive('Pause')) pause.resumeRoom();
      else this.pauseKey({ repeat: false, stopPropagation() {} });
      return;
    }
    if (!this.playable) return;
    if (control === 'map') { this.scene.openMap?.(); return; }
    const point = this.point(e);
    if (control === 'move' && this.moveId == null) {
      this.moveId = e.pointerId;
      // Keep the floating joystick's full circle inside the left black rail.
      this.center = { x: Math.max(54, Math.min(this.layout.leftEdge - 54, point.x)),
        y: Math.max(54, Math.min(window.innerHeight - 54, point.y)) };
      this.place(this.moveStick, this.center);
      this.moveStick.classList.add('held');
    } else if (control === 'attack' && this.attackId == null) {
      this.attackId = e.pointerId;
      this.attackStick.classList.add('held');
    } else if (control === 'throw' && this.throwId == null && !this.buttons.throw.disabled) {
      this.throwId = e.pointerId;
      this.throwOrigin = point;
      this.throwAim = this.aim;
      this.throwDragged = false;
      this.buttons.throw.classList.add('aiming');
      this.buttons.throw.textContent = 'Drag';
    } else if (this.buttons[control]) {
      this.queued[control] = true;
      return;
    } else return;
    this.root.setPointerCapture(e.pointerId);
    this.onMove(e);
  }

  onMove(e) {
    if (e.pointerId === this.throwId) {
      e.preventDefault();
      const point = this.point(e), dx = point.x - this.throwOrigin.x, dy = point.y - this.throwOrigin.y;
      this.throwDragged = Math.hypot(dx, dy) > 10;
      if (this.throwDragged) this.throwAim = Math.atan2(dy, dx);
      this.buttons.throw.textContent = this.throwDragged ? 'Release' : 'Drag';
      return;
    }
    const moving = e.pointerId === this.moveId;
    if (!moving && e.pointerId !== this.attackId) return;
    e.preventDefault();
    const point = this.point(e), center = moving ? this.center : this.layout.attack;
    const dx = point.x - center.x, dy = point.y - center.y;
    const length = Math.hypot(dx, dy), radius = 48, dead = 10;
    const scale = Math.min(1, radius / (length || 1));
    const stick = moving ? this.moveStick : this.attackStick;
    stick.querySelector('i').style.transform = `translate(${dx * scale}px, ${dy * scale}px)`;
    if (moving) {
      const strength = length <= dead ? 0 : Math.min(1, (length - dead) / (radius - dead));
      this.mx = dx / (length || 1) * strength;
      this.my = dy / (length || 1) * strength;
    } else {
      this.attacking = length > dead;
      if (this.attacking) this.aim = Math.atan2(dy, dx);
    }
  }

  onUp(e) {
    if (e.pointerId === this.throwId) {
      // 特技按钮：拖出方向松手放；斧头以外的武器轻点也放（朝当前瞄准方向），斧头轻点取消，免得误扔
      const w = this.scene.ctx.player.weapon;
      const tap = !this.throwDragged && w?.id !== 'axe';
      if (e.type === 'pointerup' && (this.throwDragged || tap) && this.playable && w && (w.id !== 'axe' || w.state === 'hand')) {
        if (this.throwDragged) this.aim = this.throwAim;
        this.throwReleaseAim = this.throwDragged ? this.throwAim : this.aim;
        this.queued.throw = true;
      }
      this.throwId = null;
      this.throwDragged = false;
      this.buttons.throw.classList.remove('aiming');
      this.buttons.throw.textContent = 'Skill';
      this.aimPreview.clear();
    }
    if (e.pointerId === this.moveId) {
      this.moveId = null;
      this.mx = this.my = 0;
      this.moveStick.classList.remove('held');
      this.moveStick.querySelector('i').style.transform = '';
    }
    if (e.pointerId === this.attackId) {
      this.attackId = null;
      this.attacking = false;
      this.attackStick.classList.remove('held');
      this.attackStick.querySelector('i').style.transform = '';
    }
  }

  consume(action) {
    const value = !!this.queued[action];
    delete this.queued[action];
    return value;
  }

  read() {
    const secondary = this.consume('throw');
    const aim = secondary ? this.throwReleaseAim : this.throwId != null ? this.throwAim : this.aim;
    if (secondary) this.throwReleaseAim = null;
    return { mx: this.mx, my: this.my, aim, aiming: this.throwId != null,
      attack: this.attacking && this.throwId == null && !secondary,
      dodge: this.consume('roll'), secondary, switchWeapon: this.consume('switch'), lantern: this.consume('lantern') };
  }

  setUse(near) { this.buttons.use.hidden = !near; }

  place(element, point) {
    element.style.left = `${point.x}px`;
    element.style.top = `${point.y}px`;
  }

  layoutControls(r) {
    const w = window.innerWidth, h = window.innerHeight;
    const signature = `${w}:${h}:${r.left}:${r.right}`;
    if (signature === this.layoutSignature) return;
    if (this.layout) this.reset();
    this.layoutSignature = signature;
    const left = r.left / 2, right = (r.right + w) / 2;
    const stickY = h - 70;
    this.layout = { leftEdge: r.left, move: { x: left, y: stickY }, attack: { x: right, y: stickY } };
    this.place(this.moveStick, this.layout.move);
    this.place(this.attackStick, this.layout.attack);
    Object.assign(this.moveZone.style, { left: '0px', top: `${h * 0.5}px`, width: `${r.left}px`, height: `${h * 0.5}px` });
    Object.assign(this.attackZone.style, { left: `${r.right}px`, top: `${h - 130}px`, width: `${w - r.right}px`, height: '130px' });
    this.place(this.buttons.pause, { x: left, y: 34 });
    this.place(this.buttons.switch, { x: left, y: 98 });
    this.place(this.buttons.use, { x: left, y: 162 });
    this.place(this.buttons.map, { x: left, y: 226 });
    this.place(this.buttons.roll, { x: right, y: Math.max(48, h * 0.18) });
    const skillY = Math.max(116, h * 0.38);
    this.place(this.buttons.throw, { x: right, y: skillY });
    this.place(this.buttons.lantern, { x: right, y: Math.min(h - 160, skillY + 66) });
  }

  sync(portrait) {
    const r = this.scene.game.canvas.getBoundingClientRect();
    this.layoutControls(r);
    const paused = this.scene.scene.isActive('Pause');
    this.playable = !portrait && this.scene.scene.isActive('Room') && !this.scene.overlay && !this.scene.leaving && !this.scene.ctx.player.dead;
    this.root.hidden = portrait || (!this.playable && !paused);
    this.root.classList.toggle('paused', paused);
    this.buttons.pause.textContent = paused ? 'Resume' : 'Pause';
    const w = this.scene.ctx.player.weapon;
    this.buttons.throw.hidden = !w;
    this.buttons.throw.disabled = w?.id === 'axe' ? w.state !== 'hand' || w.cd > 0 : w?.scd > 0;
    this.buttons.lantern.disabled = !run.lanternFull;
    if (!this.playable && this.throwId != null) this.reset();
    if (this.buttons.throw.hidden && this.throwId != null) this.reset();
    this.aimPreview.clear();
    if (this.playable && this.throwId != null) {
      const p = this.scene.ctx.player, angle = this.throwAim;
      const length = Math.min(cells(this.scene.ctx.player.weapon?.id === 'axe' ? CONFIG.weapons.axe.trange : 4), 240);
      const startY = p.y - p.radius * 0.4;
      const x = p.x + Math.cos(angle) * length, y = startY + Math.sin(angle) * length;
      this.aimPreview.lineStyle(3, this.throwDragged ? 0xffd36b : 0x9c9382, 0.9);
      this.aimPreview.lineBetween(p.x, startY, x, y);
      for (const side of [-1, 1]) this.aimPreview.lineBetween(x, y,
        x - Math.cos(angle + side * 0.55) * 18, y - Math.sin(angle + side * 0.55) * 18);
    }
  }

  destroy() {
    this.reset();
    this.aimPreview.destroy();
    this.root.remove();
  }
}
