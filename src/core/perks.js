// 行为卡的效果（改版 v3）。卡牌定义在 config/economy.js 的 PERKS，拿到后 run.perks[id] = true。
// 每个房间 RoomScene 调一次 setupPerks(this)，全部挂在事件上，房间关掉时自动取消。
import Phaser from 'phaser';
import { CONFIG, cells } from '../config/index.js';
import { run } from './run-state.js';
import { EV, listen } from './events.js';
import { tex, imageInfo } from './assets.js';
import { hitTarget } from './combat.js';
import { burst, floatText } from './fx.js';
import { DEPTH } from './actor-view.js';
import { sfx } from './sfx.js';
import { spawnShot } from '../weapons/common.js';

/** 行为卡自己造成的伤害带这个标记，Root Snare 不会被它们触发，避免连锁 */
const PERK_HIT = 'perk';

export function setupPerks(scene) {
  const ctx = scene.ctx, P = CONFIG.perks;
  const has = (id) => !!run.perks[id];
  const lanterns = [];
  const fires = [];
  let attacks = 0, emberT = 0;

  // ---------- Jack's Revenge：击杀留下南瓜灯，过一会儿炸开 ----------
  listen(scene, EV.ENEMY_KILLED, (e) => {
    if (!has('jack') || !e.drops || e.type === 'king') return;
    const key = tex(scene, 'boss_bomb_armed', 'proj_bomb');
    const img = scene.add.image(e.x, e.y + 6, key).setOrigin(0.5, 0.85).setDepth(e.y + 6);
    const sc = cells(0.6) / (imageInfo(key)?.h || img.height);
    img.setScale(sc * 0.3);
    scene.tweens.add({ targets: img, scale: sc, duration: 200, ease: 'Back.Out' });
    lanterns.push({ x: e.x, y: e.y, t: P.jack.delay, img, sc });
  });

  // ---------- Seed Spitter：每第 3 次攻击额外射一颗南瓜籽 ----------
  listen(scene, EV.PLAYER_ATTACK, (e) => {
    if (!has('seed') || e.weapon === PERK_HIT) return;
    attacks++;
    if (attacks % P.seed.every) return;
    const p = ctx.player, S = P.seed;
    const s = spawnShot(ctx, {
      key: 'proj_seed', x: p.x + Math.cos(e.angle) * (p.radius + 6), y: p.y - p.radius * 0.5 + Math.sin(e.angle) * (p.radius + 6),
      angle: e.angle, speed: cells(S.spd), range: cells(S.range), length: cells(0.4), radius: 7,
    });
    const hit = (t) => { hitTarget(t, S.dmg, { angle: e.angle, kb: 0.15, weapon: PERK_HIT }); s.destroy(); };
    s.onHitEnemy = hit;
    s.onHitBreakable = hit;
    s.onHitSolid = () => s.destroy();
  });

  // ---------- Root Snare：命中有概率定身 ----------
  listen(scene, EV.ENEMY_HURT, (e) => {
    if (!has('root') || e.weapon === PERK_HIT || !e.weapon || e.weapon === 'bomb') return;
    const en = e.enemy;
    if (!en.alive || en.type === 'king' || Math.random() * 100 >= P.root.chance) return;
    en.applySlow(100, P.root.dur, 0xb08a5a);
    const ring = scene.add.ellipse(en.x, en.y + en.radius * 0.8, en.radius * 3, en.radius * 1.1).setStrokeStyle(4, 0x6b8a3a, 0.9).setDepth(DEPTH.obstacleLow + 1);
    scene.tweens.add({ targets: ring, alpha: 0, delay: P.root.dur * 800, duration: 200, onComplete: () => ring.destroy() });
    floatText(scene, en.x, en.y - en.radius - 34, 'ROOTED', '#9bd46b');
  });

  // ---------- Hearty Swede：清房回血 ----------
  listen(scene, EV.ROOM_CLEARED, () => {
    if (!has('hearty') || !ctx.player || ctx.player.dead) return;
    const h = run.heal(P.hearty.heal);
    if (h > 0) floatText(scene, ctx.player.x, ctx.player.y - 70, '+' + Math.round(h), '#7fd46b');
  });

  // ---------- Thick Skin：被打时身边的怪受伤 ----------
  listen(scene, EV.PLAYER_HURT, () => {
    if (!has('thick')) return;
    const p = ctx.player, R = cells(P.thick.radius);
    let any = false;
    for (const en of ctx.enemies) {
      if (!en.alive || !en.hittable) continue;
      if (Math.hypot(en.x - p.x, en.y - p.y) - en.radius > R) continue;
      hitTarget(en, P.thick.dmg, { angle: Math.atan2(en.y - p.y, en.x - p.x), kb: 0.5, weapon: PERK_HIT, noStop: true });
      any = true;
    }
    if (any) burst(scene, p.x, p.y, 0xb07ad8, 10);
  });

  return {
    update(dt) {
      // 南瓜灯：倒计时，最后闪白，炸开打周围的怪
      for (let i = lanterns.length - 1; i >= 0; i--) {
        const l = lanterns[i];
        l.t -= dt;
        if (l.t < 0.3 && Math.floor(scene.time.now / 50) % 2) l.img.setTintFill(0xffffff); else l.img.clearTint();
        if (l.t > 0) continue;
        lanterns.splice(i, 1);
        l.img.destroy();
        const R = cells(P.jack.radius);
        for (const en of ctx.enemies) {
          if (!en.alive || !en.hittable) continue;
          if (Math.hypot(en.x - l.x, en.y - l.y) - en.radius <= R) hitTarget(en, P.jack.dmg, { angle: Math.atan2(en.y - l.y, en.x - l.x), kb: 0.5, weapon: PERK_HIT, noStop: true });
        }
        burst(scene, l.x, l.y, 0xff8a1f, 12);
        const ring = scene.add.circle(l.x, l.y, R * 0.3).setStrokeStyle(4, 0xffd36b).setDepth(DEPTH.hud - 25);
        scene.tweens.add({ targets: ring, radius: R, alpha: 0, duration: 260, onComplete: () => ring.destroy() });
        sfx.boom(true);
      }
      // Ember Roll：翻滚路上每隔一点距离留一团火
      const p = ctx.player;
      if (has('ember') && p?.rolling) {
        emberT -= dt;
        if (emberT <= 0) {
          emberT = 0.045;
          const key = tex(scene, 'fx_ember');
          const g = scene.add.image(p.x, p.y + p.radius * 0.6, key).setOrigin(0.5, 0.9)
            .setDepth(DEPTH.ground + 4).setFlipX(Math.random() < 0.5);
          const scale = cells(P.ember.radius) * 1.6 / (imageInfo(key)?.w || g.width);
          g.setScale(scale).setAlpha(0);
          fires.push({ x: p.x, y: p.y, t: P.ember.life, g, scale, phase: Math.random() * Math.PI * 2, tick: 0 });
        }
      }
      for (let i = fires.length - 1; i >= 0; i--) {
        const f = fires[i];
        f.t -= dt;
        f.tick -= dt;
        const pulse = Math.sin(scene.time.now / 95 + f.phase);
        const grow = Math.min(1, (P.ember.life - f.t) / 0.12), fade = Math.min(1, Math.max(0, f.t) / 0.4);
        f.g.setScale(f.scale * (1 + pulse * 0.06));
        f.g.setAlpha(0.85 * grow * fade);
        if (f.tick <= 0) {
          f.tick = 0.25;
          for (const en of ctx.enemies) {
            if (!en.alive || !en.hittable) continue;
            if (Math.hypot(en.x - f.x, en.y - f.y) - en.radius <= cells(P.ember.radius)) hitTarget(en, P.ember.dps * 0.25, { weapon: PERK_HIT, noStop: true });
          }
        }
        if (f.t <= 0) { f.g.destroy(); fires.splice(i, 1); }
      }
    },
  };
}
