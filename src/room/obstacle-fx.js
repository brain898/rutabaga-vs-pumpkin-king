// 障碍物的「动词」（改版 v3）：炸药南瓜爆炸、干草捆扬雾减速、木条箱必掉、稻草人嘲讽。
// room/index.js 在 Breakable 的 onHit / onBreak 钩子里调用这里。数值见 config/room.js 的 OBSTACLE_FX。
import { CONFIG, cells } from '../config/index.js';
import { hittables } from '../core/combat.js';
import { burst, shake, hitstop } from '../core/fx.js';
import { DEPTH } from '../core/actor-view.js';
import { sfx } from '../core/sfx.js';
import { playFx } from '../core/fx-anim.js';
import { hasImage } from '../core/assets.js';

export function setupObstacleFx(scene, pickups) {
  const ctx = scene.ctx, F = CONFIG.obstacleFx;
  const bombs = [];
  const clouds = [];
  ctx.decoy = null;
  scene.events.once('shutdown', clearDecoy);

  /** 结束嘲讽时同时清理提示，避免丢失引用后留下感叹号和范围圈 */
  function clearDecoy() {
    const d = ctx.decoy;
    if (!d) return;
    scene.tweens.killTweensOf(d.mark);
    d.ring.destroy();
    d.mark.destroy();
    ctx.decoy = null;
  }

  /** 挨打时调用。返回 true = 这一下被吃掉了（不扣耐久，例如炸药南瓜只是被点燃） */
  function onHit(br) {
    const kind = br.def.kind;
    if (kind === 'bomb') { arm(br, F.bomb.fuse); return true; }
    if (kind === 'decoy') taunt(br);
    return false;
  }

  /** 碎掉时调用。返回 true = 掉落已经处理过，不再走默认的随机掉落 */
  function onBreak(br) {
    const kind = br.def.kind;
    if (kind === 'loot') {
      const L = F.loot;
      pickups.spawn(Math.random() * 100 < L.pumpkin ? 'pumpkin' : 'heart', br.x, br.y + 10, br.x, br.y - br.h);
      if (Math.random() < 0.35) pickups.spawn('pumpkin', br.x + 16, br.y + 14, br.x, br.y - br.h);
      return true;
    }
    if (kind === 'hay') { cloud(br.x, br.y); return false; }
    if (kind === 'bomb') return true;
    if (kind === 'decoy' && ctx.decoy?.br === br) clearDecoy();
    return false;
  }

  // ---------- 炸药南瓜 ----------
  function arm(br, fuse) {
    if (br.exploded) return;
    if (br.armed) { br.fuse = Math.min(br.fuse, fuse); return; }
    br.armed = true;
    br.fuse = fuse;
    // 点燃：换成引线冒火星、发红的那张图（美术 v4）
    if (hasImage(scene, 'obs_bomb_lit')) br.img.setTexture('obs_bomb_lit');
    br.tick = 0;
    bombs.push(br);
    br.img.setTintFill(0xffffff);
    scene.time.delayedCall(60, () => br.img.active && br.img.clearTint());
  }

  function explode(br) {
    if (br.exploded) return;
    br.exploded = true;
    const B = F.bomb, R = cells(B.radius), x = br.x, y = br.y;
    br.shatter();
    for (const t of hittables(ctx)) {
      if (t === br) continue;
      const d = Math.hypot(t.x - x, t.y - y), a = Math.atan2(t.y - y, t.x - x);
      if (d - t.radius > R) continue;
      if (t.isEnemy) t.takeHit(B.dmg, { angle: a, kb: 0.8, weapon: 'bomb' });
      else if (t.def?.kind === 'bomb') arm(t, 0.15); // 连锁
      else t.takeHit(1, { angle: a });
    }
    const p = ctx.player;
    if (p && !p.dead && Math.hypot(p.x - x, p.y - y) - p.radius <= R) p.hurt(B.playerDmg, x, y);
    // 爆炸帧动画（美术 v4）：火球中心略高于地面，大小盖住伤害圈；有帧动画时代码碎块减半
    const anim = playFx(scene, 'fx_explosion', x, y - R * 0.25, R * 2.5);
    burst(scene, x, y, 0xff5a1f, anim ? 8 : 18);
    if (!anim) burst(scene, x, y - 10, 0xffd36b, 10);
    const flash = scene.add.circle(x, y, R, 0xffb040, anim ? 0.3 : 0.55).setDepth(DEPTH.hud - 25);
    scene.tweens.add({ targets: flash, alpha: 0, scale: 1.15, duration: 260, onComplete: () => flash.destroy() });
    const ring = scene.add.circle(x, y, R * 0.3).setStrokeStyle(5, 0xffe08a).setDepth(DEPTH.hud - 25);
    scene.tweens.add({ targets: ring, radius: R * 1.05, alpha: 0, duration: 320, ease: 'Cubic.Out', onComplete: () => ring.destroy() });
    // 地上留一块焦痕
    const scorch = scene.add.ellipse(x, y + 4, R * 1.2, R * 0.5, 0x1a0d08, 0.45).setDepth(DEPTH.ground + 2);
    scene.tweens.add({ targets: scorch, alpha: 0, delay: 2500, duration: 1500, onComplete: () => scorch.destroy() });
    shake(scene, 0.4, 220);
    hitstop(scene, 0.05);
    sfx.boom();
  }

  // ---------- 干草雾 ----------
  function cloud(x, y) {
    const H = F.hay, r = cells(H.radius);
    const g = scene.add.graphics().setDepth(DEPTH.hud - 60);
    const puffs = Array.from({ length: 9 }, () => ({ a: Math.random() * Math.PI * 2, d: Math.random() * 0.75, s: 0.35 + Math.random() * 0.35 }));
    clouds.push({ x, y, r, t: 0, life: H.dur, g, puffs });
    sfx.puff();
  }

  // ---------- 稻草人嘲讽 ----------
  function taunt(br) {
    const D = F.decoy;
    const now = scene.time.now / 1000;
    if (ctx.decoy?.br === br) { ctx.decoy.until = now + D.dur; return; }
    clearDecoy();
    const ring = scene.add.graphics().setDepth(DEPTH.obstacleLow + 1);
    const mark = scene.add.text(br.x, br.y - cells(1.5), '!', {
      fontFamily: 'Trebuchet MS, Verdana, sans-serif', fontSize: '28px', fontStyle: 'bold', color: '#ff6a5e', stroke: '#1a1020', strokeThickness: 5,
      resolution: 2,
    }).setOrigin(0.5).setDepth(DEPTH.hud - 30);
    scene.tweens.add({ targets: mark, y: mark.y - 6, duration: 260, yoyo: true, repeat: -1 });
    ctx.decoy = {
      br, x: br.x, y: br.y, radius: br.w / 2, reach: cells(D.radius), until: now + D.dur, dead: false, ring, mark, types: D.types,
      get active() { return br.hittable && scene.time.now / 1000 < this.until; },
      /** 怪打稻草人：稻草人掉一下耐久 */
      hurt(amount, sx, sy) {
        if (!br.hittable) return false;
        br.takeHit(1, { angle: Math.atan2(br.y - (sy ?? br.y), br.x - (sx ?? br.x)), fromEnemy: true });
        return true;
      },
    };
    sfx.taunt();
  }

  return {
    onHit,
    onBreak,
    update(dt) {
      // 炸药南瓜：越接近爆炸跳得越快、闪得越急
      for (let i = bombs.length - 1; i >= 0; i--) {
        const br = bombs[i];
        if (br.exploded) { bombs.splice(i, 1); continue; }
        br.fuse -= dt;
        br.tick -= dt;
        const k = Math.max(0, br.fuse);
        const pulse = 1 + 0.12 * Math.sin(scene.time.now / (k < 0.4 ? 30 : 60));
        br.img.setScale(br.baseScale * pulse, br.baseScale / pulse);
        if (Math.floor(scene.time.now / 70) % 2) br.img.setTint(0xff5040); else br.img.clearTint();
        if (br.tick <= 0) { sfx.tick(k < 0.4); br.tick = k < 0.4 ? 0.1 : 0.2; }
        if (br.fuse <= 0) { bombs.splice(i, 1); explode(br); }
      }
      // 干草雾：雾里的怪减速
      for (let i = clouds.length - 1; i >= 0; i--) {
        const c = clouds[i];
        c.t += dt;
        const k = c.t / c.life, grow = Math.min(1, c.t / 0.25), fade = k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
        c.g.clear();
        for (const p of c.puffs) {
          const px = c.x + Math.cos(p.a + c.t * 0.3) * c.r * p.d, py = c.y + Math.sin(p.a + c.t * 0.3) * c.r * p.d * 0.55;
          c.g.fillStyle(0xe6d29a, 0.32 * fade).fillCircle(px, py, c.r * p.s * grow);
        }
        for (const e of ctx.enemies) {
          if (!e.alive || !e.hittable) continue;
          if (Math.hypot(e.x - c.x, (e.y - c.y) / 0.6) < c.r) e.applySlow?.(CONFIG.obstacleFx.hay.slow, 0.3);
        }
        if (c.t >= c.life) { c.g.destroy(); clouds.splice(i, 1); }
      }
      // 稻草人嘲讽：画一圈红色范围，时间到了收掉
      const d = ctx.decoy;
      if (d) {
        if (!d.active) clearDecoy();
        else {
          const a = 0.25 + 0.15 * Math.sin(scene.time.now / 120);
          d.ring.clear().lineStyle(3, 0xff6a5e, a).strokeEllipse(d.x, d.y, d.reach * 2, d.reach * 1.2);
        }
      }
    },
  };
}

