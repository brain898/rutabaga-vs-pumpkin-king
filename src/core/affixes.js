// 精英词缀和首领（大改造第一期）。不需要新美术：靠常驻染色、脚下光圈和头顶名字区分。
// makeElite(enemy, ids)：给一只已经刷出来的怪挂词缀（血量、体型按 CONFIG.elite 放大）；
// makeChampion(enemy, def)：守门首领，放大很多、有名字、用 Boss 血条（HUD 听 BOSS_HP / BOSS_INFO）。
// 词缀的持续效果（灼烧留火）在 setupAffixes(scene).update 里每帧跑，死亡效果（分裂、诅咒）挂在 ENEMY_KILLED 上。
import Phaser from 'phaser';
import { CONFIG, cells } from '../config/index.js';
import { bus, EV, listen } from './events.js';
import { spawnEnemy } from './registry.js';
import { tex, imageInfo } from './assets.js';
import { DEPTH } from './actor-view.js';
import { makeShot, outOfRoom } from '../enemies/common.js';
import { RENDER_SCALE } from './screen.js';
import { t, lang } from './i18n.js';

/** 把一只怪整体放大 k 倍（碰撞半径、立绘、阴影） */
export function resizeEnemy(e, k) {
  e.radius *= k;
  const d = e.radius * 2;
  e.body.setSize(d, d);
  e.body.body.setCircle(e.radius);
  e.view.canvasPx *= k;
  e.view.setTexture(e.view.baseKey);
  e.view.shadow?.setScale((e.view.shadow.scaleX || 1) * k);
}

/** 词缀颜色混在一起，作为常驻染色 */
function mixTint(ids) {
  const cols = ids.map((id) => Phaser.Display.Color.IntegerToColor(CONFIG.affixes[id].tint));
  const avg = (k) => Math.round(cols.reduce((s, c) => s + c[k], 0) / cols.length);
  return Phaser.Display.Color.GetColor(avg('red'), avg('green'), avg('blue'));
}

/** 挂词缀。ids：词缀 id 数组。scaleUp = false 时不放大（首领自己放大） */
export function makeElite(e, ids, scaleUp = true) {
  const A = CONFIG.affixes, E = CONFIG.elite;
  e.affixes = ids.slice();
  if (scaleUp) {
    e.maxHp *= E.hpMul;
    e.hp = e.maxHp;
    resizeEnemy(e, E.size);
  }
  if (ids.includes('armored')) {
    e.damageTakenMult = (e.damageTakenMult ?? 1) * A.armored.dmgTaken;
    e.kbMul = A.armored.kb;
  }
  if (ids.includes('swift')) { e.affixSpd = A.swift.spd; e.affixCd = A.swift.cd; }
  e.tintWhenNormal = mixTint(ids);
  e.view.setBaseTint(e.tintWhenNormal);
  // 脚下光圈（转着的虚线椭圆）+ 头顶名字
  const scene = e.scene, col = A[ids[0]].aura;
  e.aura = scene.add.ellipse(e.x, e.y + e.radius * 0.8, e.radius * 3.2, e.radius * 1.2).setStrokeStyle(3, col, 0.85).setDepth(DEPTH.obstacleLow + 2);
  scene.tweens.add({ targets: e.aura, alpha: 0.45, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  if (!e.champion) {
    const sep = lang === 'zh' ? '' : ' '; // 逐词拼的名字整句查不到表，一个词一个词翻
    const name = [...ids.map((id) => t(A[id].label)), t(CONFIG.monsters[e.type].name)].join(sep);
    e.nameTag = scene.add.text(e.x, e.y, name, {
      fontFamily: 'Trebuchet MS, Verdana, sans-serif', fontSize: '11px', fontStyle: 'bold', color: '#ffe0a0',
      stroke: '#1a1020', strokeThickness: 3, resolution: RENDER_SCALE,
    }).setOrigin(0.5, 1).setDepth(DEPTH.hud - 4);
  }
  e.extraPumpkins = (e.extraPumpkins || 0) + E.pumpkins;
  return e;
}

/** 守门首领：放大、换血量、挂词缀、Boss 血条 */
export function makeChampion(e, def) {
  const cast = CONFIG.story.CAST[def.cast];
  e.champion = def;
  e.maxHp = def.hp * e.hpScale;
  e.hp = e.maxHp;
  e.knockbackable = false;
  e.showHpBar = false;
  // 有自己的图（第二期美术）就换图，走路、侧面、攻击动画按新 key 找，AI 照旧；换了图就不再用词缀颜色染色
  if (def.texture) e.view.setTexture(def.texture);
  resizeEnemy(e, def.size);
  makeElite(e, def.affixes || [], false);
  if (def.texture) { e.tintWhenNormal = null; e.view.setBaseTint(null); }
  e.extraPumpkins = 8;
  bus.emit(EV.BOSS_INFO, { name: cast?.name?.toUpperCase() || 'GUARDIAN' });
  bus.emit(EV.BOSS_HP, { hp: e.hp, maxHp: e.maxHp });
  return e;
}

/** 房间里词缀的持续效果和死亡效果 */
export function setupAffixes(scene) {
  const ctx = scene.ctx, A = CONFIG.affixes;
  const fires = [];
  const fireKey = tex(scene, 'fx_ember');
  // 蜡池（第 4 章蜡滴冲撞后留下）：压在地面上的一摊淡黄色椭圆，主角站在里面移速变慢（player.waxT / waxMul）
  const pools = [];
  ctx.dropWax = (x, y, P) => {
    const r = cells(P.radius);
    const g = scene.add.ellipse(x, y, r * 2.2, r * 1.3, 0xf3dc8a, 0.75).setStrokeStyle(3, 0xc9a24a, 0.9).setDepth(DEPTH.ground + 4).setScale(0.3);
    scene.tweens.add({ targets: g, scale: 1, duration: 220, ease: 'Back.Out' });
    pools.push({ x, y, r, t: P.life, g, mul: P.slow / 100 });
  };

  listen(scene, EV.ENEMY_HURT, (ev) => {
    const e = ev.enemy;
    if (e?.champion) bus.emit(EV.BOSS_HP, { hp: Math.max(0, e.hp), maxHp: e.maxHp });
  });

  listen(scene, EV.ENEMY_KILLED, (ev) => {
    const e = ev.enemy;
    if (!e?.affixes) return;
    e.aura?.destroy();
    e.nameTag?.destroy();
    if (e.champion) bus.emit(EV.BOSS_HP, { hp: 0, maxHp: e.maxHp });
    if (e.affixes.includes('splitting') && !e.mini) {
      const S = A.splitting;
      for (let i = 0; i < S.n; i++) {
        const a = Math.random() * Math.PI * 2;
        const m = spawnEnemy(scene, e.type, ev.x + Math.cos(a) * 24, ev.y + Math.sin(a) * 24);
        m.mini = true;
        m.maxHp *= S.hp; m.hp = m.maxHp;
        resizeEnemy(m, S.size);
        m.spawnT = 0.15;
        ctx.enemies.push(m);
      }
    }
    if (e.affixes.includes('cursed')) {
      const C = A.cursed, shot = CONFIG.display.monsters.witch.shot;
      for (let i = 0; i < C.n; i++) {
        const a = (i / C.n) * Math.PI * 2, v = cells(C.pspd);
        const s = makeShot(e, ev.x, ev.y, shot);
        s.setTint(0xd8a0ff).setDepth(ev.y + 30);
        s.body.setVelocity(Math.cos(a) * v, Math.sin(a) * v);
        s.tick = () => { if (outOfRoom(e, s)) s.destroy(); };
        s.onHitPlayer = (player) => { player.hurt(C.dmg * e.atkScale, s.x, s.y); s.destroy(); };
      }
    }
  });

  return {
    update(dt) {
      for (const e of ctx.enemies) {
        if (!e.alive || !e.affixes) continue;
        e.aura?.setPosition(e.x, e.y + e.radius * 0.8);
        e.nameTag?.setPosition(e.x, e.view.sprite.getTopCenter().y - 10);
        if (!e.affixes.includes('blazing')) continue;
        const B = A.blazing;
        e.fireT = (e.fireT ?? B.every) - dt;
        const v = e.body.body.velocity;
        if (e.fireT <= 0 && Math.hypot(v.x, v.y) > 10) {
          e.fireT = B.every;
          const g = scene.add.image(e.x, e.y + e.radius * 0.6, fireKey).setOrigin(0.5, 0.9).setDepth(DEPTH.ground + 4);
          const sc = cells(B.radius) * 1.7 / (imageInfo(fireKey)?.w || g.width);
          g.setScale(sc).setAlpha(0).setTint(0xff7a3a);
          scene.tweens.add({ targets: g, alpha: 0.9, duration: 120 });
          fires.push({ x: e.x, y: e.y + e.radius * 0.5, t: B.life, g, dmg: B.dmg * e.atkScale, tick: 0 });
        }
      }
      const p = ctx.player;
      for (let i = fires.length - 1; i >= 0; i--) {
        const f = fires[i];
        f.t -= dt;
        f.tick -= dt;
        if (f.t < 0.4) f.g.setAlpha(Math.max(0, f.t / 0.4) * 0.9);
        if (p && !p.dead && f.tick <= 0 && Math.hypot(p.x - f.x, p.y - f.y) < cells(B_R()) + p.radius) {
          f.tick = 0.5;
          p.hurt(f.dmg, f.x, f.y);
        }
        if (f.t <= 0) { f.g.destroy(); fires.splice(i, 1); }
      }
      for (let i = pools.length - 1; i >= 0; i--) {
        const w = pools[i];
        w.t -= dt;
        if (w.t < 0.6) w.g.setAlpha(Math.max(0, w.t / 0.6) * 0.75);
        // 椭圆判定：竖直方向按显示比例压扁
        if (p && !p.dead && Math.hypot((p.x - w.x) / 1.1, (p.y - w.y) / 0.65) < w.r) { p.waxT = 0.12; p.waxMul = w.mul; }
        if (w.t <= 0) { w.g.destroy(); pools.splice(i, 1); }
      }
    },
  };
}
const B_R = () => CONFIG.affixes.blazing.radius;

/** 随机挑 n 条不重复的词缀 */
export function rollAffixes(n) {
  const ids = Object.keys(CONFIG.affixes).sort(() => Math.random() - 0.5);
  return ids.slice(0, n);
}
