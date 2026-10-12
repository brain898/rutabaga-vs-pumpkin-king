// Screen-space touch controls. No DOM or input replacement on desktop.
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
    document.documentElement.classList.add('touch-mode');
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
    // A logical 960 x 640 layer, transformed to the canvas's FIT rectangle.
    this.root.innerHTML = `
      <div class="touch-move-zone" data-control="move"></div>
      <div class="touch-move-mask"><div class="touch-stick touch-move"><span>Move</span><i></i></div></div>
      <div class="touch-attack-zone" data-control="attack"></div>
      <div class="touch-stick touch-attack"><span>Attack</span><i></i></div>
      <button data-control="roll">Roll</button>
      <button data-control="throw">Throw</button>
      <button data-control="switch">Switch</button>
      <button data-control="use">Use</button>
      <button data-control="pause">Pause</button>`;
    document.getElementById('game').append(this.root);
    this.moveStick = this.root.querySelector('.touch-move');
    this.attackStick = this.root.querySelector('.touch-attack');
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
    this.moveId = this.attackId = null;
    this.mx = this.my = 0;
    this.attacking = false;
    this.queued = {};
    this.aim = this.scene.ctx.player.aim;
    this.moveStick.style.left = '142px';
    this.moveStick.style.top = '510px';
    for (const stick of [this.moveStick, this.attackStick]) {
      stick.classList.remove('held');
      stick.querySelector('i').style.transform = '';
    }
    const p = this.scene.ctx.player;
    p.attackBufT = 0;
    p.attackArmed = false;
    p.secondaryQueued = p.dodgeQueued = false;
    p.body.body.setVelocity(0, 0);
  }

  point(e) {
    const r = this.root.getBoundingClientRect();
    return { x: (e.clientX - r.left) * 960 / r.width, y: (e.clientY - r.top) * 640 / r.height };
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
    const point = this.point(e);
    if (control === 'move' && this.moveId == null) {
      this.moveId = e.pointerId;
      this.center = point;
      this.moveStick.style.left = `${point.x}px`;
      this.moveStick.style.top = `${point.y}px`;
      this.moveStick.classList.add('held');
    } else if (control === 'attack' && this.attackId == null) {
      this.attackId = e.pointerId;
      this.attackStick.classList.add('held');
    } else if (this.buttons[control]) {
      this.queued[control] = true;
      return;
    } else return;
    this.root.setPointerCapture(e.pointerId);
    this.onMove(e);
  }

  onMove(e) {
    const moving = e.pointerId === this.moveId;
    if (!moving && e.pointerId !== this.attackId) return;
    e.preventDefault();
    const point = this.point(e), center = moving ? this.center : { x: 768, y: 530 };
    const dx = point.x - center.x, dy = point.y - center.y;
    const length = Math.hypot(dx, dy), radius = 58, dead = 12;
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
    return { mx: this.mx, my: this.my, aim: this.aim, attack: this.attacking,
      dodge: this.consume('roll'), secondary: this.consume('throw'), switchWeapon: this.consume('switch') };
  }

  setUse(near) { this.buttons.use.hidden = !near; }

  sync(portrait) {
    const r = this.scene.game.canvas.getBoundingClientRect();
    this.root.style.left = `${r.left}px`;
    this.root.style.top = `${r.top}px`;
    this.root.style.transform = `scale(${r.width / 960}, ${r.height / 640})`;
    const paused = this.scene.scene.isActive('Pause');
    this.playable = !portrait && this.scene.scene.isActive('Room') && !this.scene.overlay && !this.scene.leaving && !this.scene.ctx.player.dead;
    this.root.hidden = portrait || (!this.playable && !paused);
    this.root.classList.toggle('paused', paused);
    this.buttons.pause.textContent = paused ? 'Resume' : 'Pause';
    this.buttons.throw.hidden = this.scene.ctx.player.weapon?.id !== 'axe';
  }

  destroy() {
    this.root.remove();
  }
}
