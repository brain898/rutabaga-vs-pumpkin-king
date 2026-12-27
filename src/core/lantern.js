// 灯笼大招和完美翻滚（大改造第一期）。每个房间 RoomScene 调一次 setupLantern(this)，挂在事件上，房间关掉时自动取消。
// 灯火怎么充：击杀、精英击杀、造成伤害、完美翻滚（数值见 config/actions.js 的 LANTERN.gain）。灯火跨房间保留在 run.lantern。
// 子弹时间：scene.slowmo(秒, 倍率)。RoomScene 按 scene.timeScale 让怪物和弹幕变慢，主角速度乘 scene.timeComp 抵消。
import Phaser from 'phaser';
import { CONFIG, cells, GAME_W, GAME_H } from '../config/index.js';
import { run } from './run-state.js';
import { bus, EV, listen } from './events.js';
import { hitTarget, inCircle, stun } from './combat.js';
import { burst, floatText, shake } from './fx.js';
import { DEPTH } from './actor-view.js';
import { sfx } from './sfx.js';
import { softGlow } from '../room/scenery.js';
import { ringFx } from '../weapons/common.js';

export function setupLantern(scene) {
  const ctx = scene.ctx, L = CONFIG.lantern;
  let casting = 0;

  listen(scene, EV.ENEMY_KILLED, (e) => {
    if (e.drops === false) return;
    run.addLantern(e.enemy?.affixes?.length || e.enemy?.champion ? L.gain.eliteKill : L.gain.kill);
  });
  listen(scene, EV.ENEMY_HURT, (e) => {
    if (e.weapon === 'lantern') return;
    run.addLantern((e.amount / 100) * L.gain.dmgPer100);
  });
  listen(scene, EV.LANTERN_CHANGED, (e) => {
    if (!e.justFull || !ctx.player) return;
    floatText(scene, ctx.player.x, ctx.player.y - 78, scene.touchInput ? 'LANTERN READY' : 'LANTERN READY  [Q]', '#ffd36b');
    sfx.chime?.();
  });

  /** 放大招：聚光一下，然后一圈白光炸开 */
  function trigger() {
    const p = ctx.player;
    if (!p || p.dead || casting > 0 || scene.cleared && !ctx.enemies.some((e) => e.alive)) return false;
    if (!run.spendLantern()) {
      floatText(scene, p.x, p.y - 70, `Lantern ${Math.floor(run.lantern)}%`, '#bfae98');
      return false;
    }
    casting = L.windup;
    sfx.ignite();
    p.dodgeInv = Math.max(p.dodgeInv, L.windup + 0.3);
    // 灯笼不改变已有翻滚的判定窗口。
    p.view.squash(0.8, 1.25, L.windup * 1000);
    const glow = softGlow(scene, p.x, p.y - p.radius, cells(2), 0xffd36b, 0.2).setDepth(DEPTH.hud - 60);
    scene.tweens.add({ targets: glow, alpha: 0.9, displayWidth: cells(4), displayHeight: cells(4), duration: L.windup * 1000, ease: 'Quad.In', onComplete: () => glow.destroy() });
    scene.slowmo?.(L.windup, 0.35);
    return true;
  }

  function flare() {
    const p = ctx.player, R = cells(L.radius);
    const x = p.x, y = p.y - p.radius * 0.5;
    // 白闪 + 暖光圈 + 三道冲击环
    const flash = scene.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0xfff4d0, 0.55).setDepth(DEPTH.hud - 50);
    scene.tweens.add({ targets: flash, alpha: 0, duration: 500, onComplete: () => flash.destroy() });
    const big = softGlow(scene, x, y, R * 0.6, 0xffc060, 1).setDepth(DEPTH.hud - 55);
    scene.tweens.add({ targets: big, displayWidth: R * 2.6, displayHeight: R * 2.6, alpha: 0, duration: 650, ease: 'Cubic.Out', onComplete: () => big.destroy() });
    [0, 90, 180].forEach((d, i) => scene.time.delayedCall(d, () => ringFx(scene, x, y, R * (0.7 + i * 0.15), i ? 0xffe9a0 : 0xffffff, { width: 8 - i * 2, duration: 420, depth: DEPTH.hud - 54 })));
    // 光芒：几道往外射的细长光条
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.2;
      const ray = scene.add.rectangle(x, y, R * 0.9, 6, 0xfff0b0, 0.8).setOrigin(0, 0.5).setRotation(a).setDepth(DEPTH.hud - 56).setScale(0.1, 1);
      scene.tweens.add({ targets: ray, scaleX: 1, alpha: 0, duration: 420, ease: 'Quad.Out', onComplete: () => ray.destroy() });
    }
    burst(scene, x, y, 0xffd36b, 18);
    shake(scene, 0.6, 320);
    sfx.boom?.(true);
    sfx.bell?.();
    // 伤害：范围内的怪吃伤害、眩晕、击退；全屏敌方弹幕打碎
    inCircle(ctx, x, y, R, (t, a) => {
      hitTarget(t, L.dmg, { angle: a, kb: L.kb, weapon: 'lantern', noStop: true });
      if (t.isEnemy) stun(t, L.stun, 0xfff0a0);
    });
    for (const s of ctx.groups.enemyShots.getChildren().slice()) if (s.active) { burst(scene, s.x, s.y, 0xffe9a0, 4); s.destroy(); }
    const h = run.heal(L.heal);
    if (h > 0) floatText(scene, p.x, p.y - 60, '+' + Math.round(h), '#7fd46b');
    scene.slowmo?.(L.slow, 0.45);
    bus.emit(EV.LANTERN_FLARE, { x, y });
  }

  /** 完美翻滚：子弹时间、金色字、一段时间必定暴击、充灯火 */
  function perfect() {
    const p = ctx.player, P = CONFIG.perfect;
    const chain = ++p.perfectChain;
    p.critLeft = P.crit;
    if (chain >= 2 && p.weapon) {
      const w = p.weapon;
      if (w.id === 'axe') {
        if (w.state !== 'hand') w.pickup();
        else w.cd = 0;
      } else w.scd = 0;
    }
    run.addLantern(L.gain.perfect + (chain >= 3 ? P.chainBonus : 0));
    scene.slowmo?.(P.dur, P.scale);
    const reward = chain >= 3 ? 'Skill + fuel' : chain === 2 ? 'Skill ready' : 'PERFECT!';
    floatText(scene, p.x, p.y - 74, reward, '#ffd36b');
    const ring = scene.add.circle(p.x, p.y, p.radius).setStrokeStyle(4, 0xffd36b).setDepth(DEPTH.hud - 60);
    scene.tweens.add({ targets: ring, radius: cells(1.6), alpha: 0, duration: 380, ease: 'Cubic.Out', onComplete: () => ring.destroy() });
    // 屏幕四周一圈淡蓝，提示时间变慢了
    const tint = scene.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x6a8ad8, 0.16).setDepth(DEPTH.hud - 210);
    scene.tweens.add({ targets: tint, alpha: 0, delay: P.dur * 700, duration: P.dur * 300 + 100, onComplete: () => tint.destroy() });
    sfx.perfect(chain);
    bus.emit(EV.PERFECT_DODGE, { chain, x: p.x, y: p.y });
  }

  return {
    trigger,
    perfect,
    update(dt) {
      if (casting <= 0) return;
      casting -= dt;
      if (casting <= 0 && ctx.player && !ctx.player.dead) flare();
    },
  };
}

/**
 * 给房间场景装上子弹时间：scene.slowmo(dur, scale) 让怪物、弹幕按 scale 倍慢放 dur 秒（真实时间）。
 * scene.timeScale 给怪物和弹幕的 dt 乘；scene.timeComp 给主角的速度乘（物理世界整体变慢了，主角要抵消回来）。
 */
export function installSlowmo(scene) {
  let left = 0, scale = 1;
  scene.timeScale = 1;
  scene.timeComp = 1;
  scene.slowmo = (dur, s) => {
    left = Math.max(left, dur);
    scale = Math.min(scale < 1 && left > 0 ? scale : 1, s);
  };
  return (dt) => {
    if (left > 0) {
      left -= dt;
      if (left <= 0) scale = 1;
    }
    // 缓进缓出，不要一下子切
    const goal = left > 0 ? scale : 1;
    scene.timeScale += (goal - scene.timeScale) * Math.min(1, dt * 14);
    if (Math.abs(scene.timeScale - goal) < 0.01) scene.timeScale = goal;
    scene.timeComp = 1 / scene.timeScale;
    scene.physics.world.timeScale = scene.timeComp;
  };
}
