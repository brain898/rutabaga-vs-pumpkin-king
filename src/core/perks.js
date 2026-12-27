// 行为卡的效果（改版 v3）。卡牌定义在 config/economy.js 的 PERKS，拿到后 run.perks[id] = true。
// 每个房间 RoomScene 调一次 setupPerks(this)，全部挂在事件上，房间关掉时自动取消。
// 大改造第一期：行为卡分火、根、种子、灯四个流派（FAMILIES），同流派 3 张触发套装效果；新增 8 张。
// Bonfire Heart、Moth to Flame、Radiance 改的是灯火充能和暴击率，写在 run-state.js；Deep Roots 写在 combat.js。
import Phaser from 'phaser';
import { CONFIG, cells, GAME_W, GAME_H, RENDER_SCALE } from '../config/index.js';
import { run } from './run-state.js';
import { EV, listen } from './events.js';
import { tex, imageInfo } from './assets.js';
import { hitTarget, inCircle, stun } from './combat.js';
import { burst, floatText } from './fx.js';
import { DEPTH } from './actor-view.js';
import { sfx } from './sfx.js';
import { spawnShot, ringFx } from '../weapons/common.js';

/** 行为卡自己造成的伤害带这个标记，Root Snare 不会被它们触发，避免连锁 */
const PERK_HIT = 'perk';

export function setupPerks(scene) {
  const ctx = scene.ctx, P = CONFIG.perks;
  const has = (id) => !!run.perks[id];
  const lanterns = [];
  const fires = [];
  let attacks = 0, emberT = 0, burnFxT = 0;
  const bramble = new Set();

  // ---------- 套装达成：屏幕中间亮一下 ----------
  listen(scene, EV.CARD_PICKED, (e) => {
    if (!e?.setDone) return;
    const f = CONFIG.families[e.setDone];
    scene.time.delayedCall(300, () => setBanner(scene, f));
  });

  // ---------- Kindling（暴击点燃）/ Wildfire（火系套装：全部点燃） ----------
  listen(scene, EV.ENEMY_HURT, (e) => {
    const en = e.enemy;
    if (!en?.alive || e.weapon === PERK_HIT || !e.weapon) return;
    if (run.hasSet('fire') || (has('kindling') && e.crit)) en.burnT = CONFIG.burn.dur;
  });

  // ---------- Good Harvest / Sprouting：击杀多掉南瓜、回血 ----------
  listen(scene, EV.ENEMY_KILLED, (e) => {
    if (!e.drops) return;
    if (has('harvest') && Math.random() * 100 < P.harvest.chance) ctx.room?.pickups?.spawn('pumpkin', e.x + 10, e.y + 8, e.x, e.y);
    if (has('sprout') && ctx.player && !ctx.player.dead) run.heal(P.sprout.heal);
  });

  // ---------- Afterglow：完美翻滚回血 ----------
  listen(scene, EV.PERFECT_DODGE, () => {
    if (!has('afterglow')) return;
    const h = run.heal(P.afterglow.heal);
    if (h > 0) floatText(scene, ctx.player.x, ctx.player.y - 50, '+' + Math.round(h), '#7fd46b');
  });

  // ---------- Flare Echo：灯笼大招过一会儿再响一圈 ----------
  listen(scene, EV.LANTERN_FLARE, (e) => {
    if (!has('echo')) return;
    scene.time.delayedCall(P.echo.delay * 1000, () => {
      const R = cells(CONFIG.lantern.radius);
      ringFx(scene, e.x, e.y, R, 0xfff0b0, { width: 6, duration: 380, depth: DEPTH.hud - 54 });
      inCircle(ctx, e.x, e.y, R, (t, a) => hitTarget(t, CONFIG.lantern.dmg * P.echo.mul, { angle: a, kb: 0.8, weapon: PERK_HIT, noStop: true }));
      sfx.boom?.(false);
    });
  });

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
    const over = run.hasSet('seed'); // Overgrowth：每 2 次就射，南瓜籽穿透
    if (attacks % (over ? 2 : P.seed.every)) return;
    const p = ctx.player, S = P.seed;
    const s = spawnShot(ctx, {
      key: 'proj_seed', x: p.x + Math.cos(e.angle) * (p.radius + 6), y: p.y - p.radius * 0.5 + Math.sin(e.angle) * (p.radius + 6),
      angle: e.angle, speed: cells(S.spd), range: cells(S.range), length: cells(0.4), radius: 7,
    });
    const hitSet = new Set();
    const hit = (t) => {
      if (hitSet.has(t)) return;
      hitSet.add(t);
      hitTarget(t, S.dmg, { angle: e.angle, kb: 0.15, weapon: PERK_HIT });
      if (!over) s.destroy();
    };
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
  // 不在受伤当下结算：怪是在自己的 think() 里咬到主角的，当场把它打死会让它这一帧剩下的代码读到已销毁的物理体，
  // 抛错后 Phaser 主循环直接停掉（游戏定格）。记一笔，等本帧怪物都更新完，在 update() 里结算。
  let thickPending = false;
  listen(scene, EV.PLAYER_HURT, () => { if (has('thick')) thickPending = true; });
  const thickSkin = () => {
    const p = ctx.player, R = cells(P.thick.radius);
    let any = false;
    for (const en of ctx.enemies) {
      if (!en.alive || !en.hittable) continue;
      if (Math.hypot(en.x - p.x, en.y - p.y) - en.radius > R) continue;
      hitTarget(en, P.thick.dmg, { angle: Math.atan2(en.y - p.y, en.x - p.x), kb: 0.5, weapon: PERK_HIT, noStop: true });
      any = true;
    }
    if (any) burst(scene, p.x, p.y, 0xb07ad8, 10);
  };

  return {
    update(dt) {
      if (thickPending) { thickPending = false; thickSkin(); }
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
      // Bramble Roll：翻滚经过的怪被定身（每次翻滚每只一次）
      if (has('bramble') && p) {
        if (p.rolling) {
          inCircle(ctx, p.x, p.y, cells(P.bramble.radius), (t) => {
            if (!t.isEnemy || bramble.has(t)) return;
            bramble.add(t);
            stun(t, P.bramble.dur, 0x8ac85a);
            floatText(scene, t.x, t.y - t.radius - 30, 'ROOTED', '#9bd46b');
          });
        } else bramble.clear();
      }
      // 燃烧：每 0.5 秒掉一次血，头上冒火星
      burnFxT -= dt;
      for (const en of ctx.enemies) {
        if (!en.alive || !(en.burnT > 0)) continue;
        en.burnT -= dt;
        en.burnTick = (en.burnTick ?? 0.5) - dt;
        if (en.burnTick <= 0) {
          en.burnTick = 0.5;
          hitTarget(en, CONFIG.burn.dps * 0.5, { weapon: PERK_HIT, noStop: true });
        }
        if (burnFxT <= 0) {
          const c = scene.add.circle(en.x + Phaser.Math.Between(-10, 10), en.y - en.radius * 1.5, 3 + Math.random() * 3, Math.random() < 0.5 ? 0xff8a1f : 0xffd36b).setDepth(en.y + 60);
          scene.tweens.add({ targets: c, y: c.y - 26, alpha: 0, duration: 420, onComplete: () => c.destroy() });
        }
      }
      if (burnFxT <= 0) burnFxT = 0.09;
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

/** 套装达成的横幅：「SET BONUS · Wildfire」+ 一行效果 */
function setBanner(scene, f) {
  const mk = (y, s, size, color) => scene.add.text(GAME_W / 2, y, s, {
    fontFamily: 'Trebuchet MS, Verdana, sans-serif', fontSize: size + 'px', fontStyle: 'bold', color,
    stroke: '#1a1020', strokeThickness: Math.max(4, size / 6), resolution: RENDER_SCALE,
  }).setOrigin(0.5).setDepth(DEPTH.hud + 450).setScale(0.7);
  const a = mk(GAME_H / 2 - 70, `SET BONUS · ${f.set}`, 30, f.color), b = mk(GAME_H / 2 - 36, f.setDesc, 16, '#f3e9dc');
  scene.tweens.add({ targets: [a, b], scale: 1, duration: 260, ease: 'Back.Out' });
  scene.tweens.add({ targets: [a, b], alpha: 0, delay: 2200, duration: 500, onComplete: () => { a.destroy(); b.destroy(); } });
  sfx.chime?.();
}
