import { angleDiff, clamp, dist, segCircle, TAU } from './util.js';
import { TS, findPath, moveCircle, smoothPath } from './world.js';

export const WEAPONS = [
  { id: 'knife', name: 'KNIFE', kind: 'melee', dmg: 999, rate: 0.5 },
  {
    id: 'pistol', name: 'SD PISTOL', kind: 'gun', dmg: 54, magSize: 12, reserve: 48,
    rate: 0.3, reload: 1.3, spread: 0.02, speed: 1800, noise: 260,
    sound: 'silenced', tracer: '#c9ffdc', recoil: 2.5,
  },
  {
    id: 'smg', name: 'MP5', kind: 'gun', dmg: 34, magSize: 30, reserve: 90,
    rate: 0.08, reload: 2.0, spread: 0.07, speed: 1700, noise: 950,
    sound: 'rifle', tracer: '#ffd49a', recoil: 1.5,
  },
];

function turnToward(a, target, maxStep) {
  const d = angleDiff(a, target);
  return a + clamp(d, -maxStep, maxStep);
}

export class Player {
  constructor(x, y, id = 1, name = 'VECTOR') {
    this.id = id;
    this.name = name;
    this.x = x;
    this.y = y;
    this.r = 11;
    this.angle = 0;
    this.hp = 100;
    this.maxHp = 100;
    this.weapons = WEAPONS.map((w) => ({ ...w, mag: w.magSize ?? 0, reserve: w.reserve ?? 0 }));
    this.wi = 1;
    this.fireCd = 0;
    this.reloadT = 0;
    this.crouching = false;
    this.sprinting = false;
    this.moving = false;
    this.stepDist = 0;
    this.recoil = 0;
    this.dead = false;
    this.deathT = 0;
    this.lastHit = 0;
    this.muzzleT = 0;
    this.act = false;
  }

  weapon() {
    return this.weapons[this.wi];
  }

  setWeapon(i) {
    if (i < 0 || i >= this.weapons.length || i === this.wi) return;
    this.wi = i;
    this.reloadT = 0;
  }

  update(g, dt, input) {
    this.fireCd = Math.max(0, this.fireCd - dt);
    this.recoil = Math.max(0, this.recoil - dt * 60);
    this.muzzleT = Math.max(0, this.muzzleT - dt);
    if (this.dead) {
      this.deathT += dt;
      return;
    }

    if (input.wi != null) this.setWeapon(input.wi);
    if (input.reload) this.startReload(g);
    this.act = !!input.interact;

    this.angle = input.aim;

    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        const w = this.weapon();
        const need = w.magSize - w.mag;
        const take = Math.min(need, w.reserve);
        w.mag += take;
        w.reserve -= take;
      }
    }

    this.crouching = !!input.crouch && !input.sprint;
    this.sprinting = !!input.sprint && !this.crouching && (input.mx !== 0 || input.my !== 0);

    let speed = 156;
    if (this.crouching) speed = 82;
    else if (this.sprinting) speed = 238;

    const len = Math.hypot(input.mx, input.my);
    this.moving = len > 0;
    if (this.moving) {
      const mx = (input.mx / len) * speed * dt;
      const my = (input.my / len) * speed * dt;
      const res = moveCircle(g.world, this.x, this.y, this.r, mx, my);
      const moved = Math.hypot(res.x - this.x, res.y - this.y);
      this.x = res.x;
      this.y = res.y;

      this.stepDist += moved;
      this.walkPhase = (this.walkPhase || 0) + moved * 0.1;
      const stepEvery = this.crouching ? 78 : this.sprinting ? 62 : 52;
      if (this.stepDist > stepEvery) {
        this.stepDist = 0;
        g.sound.step(this.sprinting);
        const radius = this.crouching ? 46 : this.sprinting ? 235 : 118;
        g.makeNoise(this.x, this.y, radius, 'step');
      }
    }

    if (input.fire) this.tryFire(g);
  }

  startReload(g) {
    const w = this.weapon();
    if (w.kind !== 'gun' || this.reloadT > 0 || w.mag >= w.magSize || w.reserve <= 0) return;
    this.reloadT = w.reload;
    g.sound.reload();
  }

  tryFire(g) {
    if (this.reloadT > 0 || this.fireCd > 0 || this.dead) return;
    const w = this.weapon();
    if (w.kind === 'melee') {
      this.fireCd = w.rate;
      this.melee(g);
      return;
    }
    if (w.mag <= 0) {
      this.fireCd = 0.3;
      g.sound.dry();
      return;
    }
    w.mag--;
    this.fireCd = w.rate;
    const spread = w.spread * (this.moving ? 1.7 : 1) * (this.crouching ? 0.65 : 1);
    const a = this.angle + (Math.random() - 0.5) * 2 * spread;
    const mx = this.x + Math.cos(this.angle) * 22;
    const my = this.y + Math.sin(this.angle) * 22;
    g.addBullet(new Bullet(mx, my, Math.cos(a) * w.speed, Math.sin(a) * w.speed, w.dmg, true, w.tracer));
    g.sound.shot(w.sound);
    g.fx({ k: 'shot', x: Math.round(mx), y: Math.round(my), a: Math.round(a * 100) / 100, s: w.sound });
    g.makeNoise(this.x, this.y, w.noise, 'shot');
    g.addMuzzle(mx, my, a, w.sound === 'silenced' ? 0.55 : 1);
    g.shake(w.recoil);
    this.recoil = 7;
    this.muzzleT = 0.06;
    g.stats.shots++;
  }

  melee(g) {
    g.sound.knife();
    let target = null;
    let best = 1e9;
    for (const gd of g.guards) {
      if (gd.dead) continue;
      const d = dist(this.x, this.y, gd.x, gd.y);
      if (d > 52) continue;
      const a = Math.atan2(gd.y - this.y, gd.x - this.x);
      if (Math.abs(angleDiff(this.angle, a)) > 1.05) continue;
      if (d < best) { best = d; target = gd; }
    }
    if (target) {
      target.kill(g, true);
      g.stats.takedowns++;
      g.addBlood(target.x, target.y, this.angle);
      g.shake(1.2);
    } else {
      const sx = this.x + Math.cos(this.angle) * 30;
      const sy = this.y + Math.sin(this.angle) * 30;
      g.addSlash(sx, sy, this.angle);
      g.fx({ k: 'knife', x: Math.round(sx), y: Math.round(sy), a: Math.round(this.angle * 100) / 100 });
    }
  }

  damage(g, amount, fromX, fromY) {
    if (this.dead) return;
    this.hp = Math.max(0, this.hp - amount);
    g.onPlayerHurt(this, amount, fromX, fromY);
    if (this.hp <= 0) {
      this.dead = true;
      this.deathT = 0;
      g.onPlayerDeath(this);
    }
  }
}

export const GUARD_TYPES = {
  pistol: { hp: 100, range: 430, fov: 1.9, speed: 74, chaseSpeed: 120, dmg: 12, rate: 1.0, accuracy: 0.1, burst: 1, reaction: 0.55 },
  smg: { hp: 100, range: 460, fov: 1.95, speed: 76, chaseSpeed: 122, dmg: 9, rate: 1.1, accuracy: 0.16, burst: 4, reaction: 0.45 },
  rifle: { hp: 100, range: 560, fov: 1.75, speed: 70, chaseSpeed: 114, dmg: 15, rate: 0.85, accuracy: 0.09, burst: 2, reaction: 0.5 },
  sniper: { hp: 100, range: 980, fov: 0.85, speed: 0, chaseSpeed: 0, dmg: 50, rate: 2.4, accuracy: 0.02, burst: 1, reaction: 0.9 },
};

export class Guard {
  constructor(tx, ty, spec) {
    const st = GUARD_TYPES[spec.type] || GUARD_TYPES.rifle;
    this.type = spec.type || 'rifle';
    Object.assign(this, st);
    this.maxHp = this.hp;
    this.x = (tx + 0.5) * TS;
    this.y = (ty + 0.5) * TS;
    this.r = 11;
    this.angle = spec.face !== undefined ? (spec.face * Math.PI) / 180 : 0;
    this.homeAngle = this.angle;
    this.patrol = spec.path ? spec.path.map((p) => ({ x: p[0], y: p[1] })) : null;
    this.pathIdx = 0;
    this.waitT = 0;
    this.scanT = Math.random() * 2;
    this.state = this.patrol ? 'patrol' : 'idle';
    this.detect = 0;
    this.alertT = 0;
    this.lastSeen = null;
    this.searchT = 0;
    this.route = null;
    this.routeI = 0;
    this.repathT = 0;
    this.moveGoal = null;
    this.fireCd = 0;
    this.burstLeft = 0;
    this.burstT = 0;
    this.reactionT = 0;
    this.stuckT = 0;
    this.dead = false;
    this.stepDist = 0;
    this.wasAlert = false;
    this.hitFlash = 0;
    this.idx = 0;
    this.target = null;
  }

  // Nearest player this guard can actually see right now.
  scanTarget(g) {
    let best = null;
    let bestD = Infinity;
    for (const p of g.players) {
      if (p.dead) continue;
      const d = dist(this.x, this.y, p.x, p.y);
      if (d > this.range || d >= bestD) continue;
      const a = Math.atan2(p.y - this.y, p.x - this.x);
      if (Math.abs(angleDiff(this.angle, a)) > this.fov / 2 && d >= 78) continue;
      if (!g.world.lineOfSight(this.x, this.y, p.x, p.y)) continue;
      best = p;
      bestD = d;
    }
    return best;
  }

  // The player this guard is after: its last target if still alive, else the nearest one.
  tgt(g) {
    if (this.target && !this.target.dead) return this.target;
    let best = this.target || g.player;
    let bestD = Infinity;
    for (const p of g.players) {
      if (p.dead) continue;
      const d = dist(this.x, this.y, p.x, p.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  seesPlayer(g) {
    return this.scanTarget(g) !== null;
  }

  update(g, dt) {
    if (this.dead) return;
    this.hitFlash = Math.max(0, this.hitFlash - dt * 4);
    this.fireCd -= dt;
    this.reactionT = Math.max(0, this.reactionT - dt);
    const seen = this.scanTarget(g);
    if (seen) this.target = seen;
    const p = this.tgt(g);
    const d = dist(this.x, this.y, p.x, p.y);
    const canSee = seen !== null;
    const seenP = seen || p;

    if (canSee) {
      let rate = 2.3 * clamp(1.3 - d / this.range, 0.2, 1);
      if (seenP.crouching) rate *= 0.62;
      if (g.world.concealAt(seenP.x, seenP.y)) rate *= 0.3;
      if (seenP.sprinting) rate *= 1.45;
      if (seenP.weapon().id === 'knife' && d < 160) rate *= 1.4;
      this.detect = Math.min(1, this.detect + rate * dt);
      this.lastSeen = { x: seenP.x, y: seenP.y };
      if (this.reactionT <= 0 && this.state !== 'alert') this.reactionT = this.reaction;
    } else {
      this.detect = Math.max(0, this.detect - 0.4 * dt);
    }

    this.checkCorpses(g, dt);

    if (this.detect >= 1 && this.state !== 'alert') {
      g.alertGuard(this);
    }

    switch (this.state) {
      case 'alert': this.updateAlert(g, dt, d, canSee); break;
      case 'search': this.updateSearch(g, dt); break;
      case 'suspicious': this.updateSuspicious(g, dt, d, canSee); break;
      case 'patrol': this.updatePatrol(g, dt); break;
      default: this.updateIdle(g, dt); break;
    }
  }

  checkCorpses(g, dt) {
    if (this.state === 'alert') return;
    for (const other of g.guards) {
      if (!other.dead) continue;
      const d = dist(this.x, this.y, other.x, other.y);
      if (d > 330) continue;
      const a = Math.atan2(other.y - this.y, other.x - this.x);
      if (Math.abs(angleDiff(this.angle, a)) > this.fov / 2) continue;
      if (!g.world.lineOfSight(this.x, this.y, other.x, other.y)) continue;
      if (this.state !== 'search') {
        this.startSearch(g, { x: other.x, y: other.y }, true);
        this.detect = 1;
        g.alertGuard(this, true);
      }
      return;
    }
  }

  face(x, y, dt, rate = 5) {
    const a = Math.atan2(y - this.y, x - this.x);
    this.angle = turnToward(this.angle, a, rate * dt);
  }

  moveTo(g, tx, ty, speed, dt) {
    const dx = tx - this.x, dy = ty - this.y;
    const d = Math.hypot(dx, dy);
    if (d < 7) return true;
    const a = Math.atan2(dy, dx);
    const step = Math.min(speed * dt, d);
    const res = moveCircle(g.world, this.x, this.y, this.r, Math.cos(a) * step, Math.sin(a) * step);
    const moved = Math.hypot(res.x - this.x, res.y - this.y);
    this.x = res.x;
    this.y = res.y;
    this.angle = turnToward(this.angle, a, 6 * dt);
    if (moved < step * 0.2) this.stuckT += dt; else this.stuckT = Math.max(0, this.stuckT - dt);
    if (this.stuckT > 1.2) { this.stuckT = 0; this.route = null; this.repathT = 0; }
    return false;
  }

  setGoal(g, tx, ty) {
    const sx = Math.floor(this.x / TS), sy = Math.floor(this.y / TS);
    const gx = Math.floor(tx / TS), gy = Math.floor(ty / TS);
    const path = findPath(g.world, sx, sy, gx, gy);
    if (!path) { this.route = null; this.moveGoal = { x: tx, y: ty }; return; }
    this.route = smoothPath(g.world, path).map((n) => ({ x: (n.x + 0.5) * TS, y: (n.y + 0.5) * TS }));
    this.routeI = 0;
    this.moveGoal = { x: tx, y: ty };
  }

  followRoute(g, speed, dt) {
    if (!this.route || this.route.length === 0) return true;
    const node = this.route[this.routeI];
    if (this.moveTo(g, node.x, node.y, speed, dt)) {
      this.routeI++;
      if (this.routeI >= this.route.length) { this.route = null; return true; }
    }
    return false;
  }

  updatePatrol(g, dt) {
    if (!this.patrol || this.patrol.length === 0) { this.updateIdle(g, dt); return; }
    if (this.waitT > 0) {
      this.waitT -= dt;
      this.scanT += dt;
      this.angle = this.homeAngle + Math.sin(this.scanT * 0.9) * 0.85;
      return;
    }
    const node = this.patrol[this.pathIdx];
    if (this.moveTo(g, (node.x + 0.5) * TS, (node.y + 0.5) * TS, this.speed, dt)) {
      this.pathIdx = (this.pathIdx + 1) % this.patrol.length;
      this.waitT = 1.4;
      this.homeAngle = this.angle;
      this.scanT = 0;
    }
  }

  updateIdle(g, dt) {
    this.scanT += dt;
    this.angle = this.homeAngle + Math.sin(this.scanT * 0.55) * 0.7;
    const p = this.tgt(g);
    if (dist(this.x, this.y, p.x, p.y) < 90 && !p.dead && g.world.lineOfSight(this.x, this.y, p.x, p.y)) {
      this.face(p.x, p.y, dt, 4);
    }
  }

  updateSuspicious(g, dt, d, canSee) {
    const p = this.tgt(g);
    if (canSee) {
      this.face(p.x, p.y, dt, 7);
      if (this.detect > 0.97) return;
    } else {
      this.scanT += dt;
      this.angle = this.homeAngle + Math.sin(this.scanT * 2.2) * 0.9;
    }
    if (this.detect < 0.25) {
      this.state = this.patrol ? 'patrol' : 'idle';
      this.homeAngle = this.angle;
    }
  }

  updateSearch(g, dt) {
    if (!this.moveGoal) { this.finishSearch(g); return; }
    this.repathT -= dt;
    if (!this.route && this.repathT <= 0) {
      this.repathT = 0.9;
      this.setGoal(g, this.moveGoal.x, this.moveGoal.y);
      if (!this.route) { this.finishSearch(g); return; }
    }
    const arrived = this.followRoute(g, this.speed * 1.35, dt);
    if (arrived) {
      this.searchT += dt;
      this.scanT += dt;
      this.angle = this.homeAngle + Math.sin(this.scanT * 1.8) * 1.1;
      if (this.searchT > 3.2) this.finishSearch(g);
    }
  }

  finishSearch(g) {
    this.moveGoal = null;
    this.route = null;
    this.searchT = 0;
    this.detect = Math.min(this.detect, 0.15);
    this.state = this.patrol ? 'patrol' : 'idle';
    this.homeAngle = this.angle;
  }

  startSearch(g, point, alarmed = false) {
    if (this.dead || this.state === 'alert') return;
    this.state = 'search';
    this.moveGoal = { x: point.x, y: point.y };
    this.route = null;
    this.repathT = 0;
    this.searchT = 0;
    this.scanT = 0;
    if (alarmed) this.detect = Math.max(this.detect, 0.9);
    this.face(point.x, point.y, 1, 4);
  }

  enterAlert(g) {
    if (this.state === 'alert') return;
    this.state = 'alert';
    this.detect = 1;
    this.alertT = 0;
    this.reactionT = Math.max(this.reactionT, 0.12);
    this.wasAlert = true;
    if (this.moveGoal == null) { const p = this.tgt(g); this.moveGoal = { x: p.x, y: p.y }; }
  }

  updateAlert(g, dt, d, canSee) {
    const p = this.tgt(g);
    if (canSee) {
      this.alertT = 0;
      this.lastSeen = { x: p.x, y: p.y };
      this.face(p.x, p.y, dt, 9);
      if (this.reactionT <= 0 && d < this.range * 0.95) this.tryShoot(g, dt, canSee);
      if (this.chaseSpeed > 0 && d > 210) this.chase(g, dt);
      else { this.route = null; }
    } else {
      this.alertT += dt;
      if (this.chaseSpeed > 0) this.chase(g, dt);
      if (this.alertT > 6) {
        const point = this.lastSeen || { x: p.x, y: p.y };
        this.state = 'search';
        this.startSearch(g, point, true);
      }
    }
  }

  chase(g, dt) {
    this.repathT -= dt;
    const goal = this.lastSeen || { x: this.tgt(g).x, y: this.tgt(g).y };
    if (!this.moveGoal || Math.hypot(this.moveGoal.x - goal.x, this.moveGoal.y - goal.y) > 70 || this.repathT <= 0) {
      this.repathT = 0.9;
      this.setGoal(g, goal.x, goal.y);
    }
    if (this.route) this.followRoute(g, this.chaseSpeed, dt);
    else this.moveTo(g, goal.x, goal.y, this.chaseSpeed, dt);
  }

  tryShoot(g, dt, canSee) {
    if (!canSee) { this.burstLeft = 0; return; }
    if (this.burstLeft > 0) {
      this.burstT -= dt;
      if (this.burstT <= 0) {
        this.shoot(g);
        this.burstLeft--;
        this.burstT = 0.13;
      }
      return;
    }
    if (this.fireCd <= 0) {
      this.burstLeft = this.burst;
      this.fireCd = this.rate;
      this.burstT = 0;
    }
  }

  shoot(g) {
    const p = this.tgt(g);
    if (p.dead) return;
    const d = dist(this.x, this.y, p.x, p.y);
    const base = Math.atan2(p.y - this.y, p.x - this.x);
    const spread = this.accuracy * (0.7 + d / this.range);
    const a = base + (Math.random() - 0.5) * 2 * spread;
    const mx = this.x + Math.cos(a) * 20;
    const my = this.y + Math.sin(a) * 20;
    g.addBullet(new Bullet(mx, my, Math.cos(a) * 1400, Math.sin(a) * 1400, this.dmg, false, '#ffab7c', this));
    g.addMuzzle(mx, my, a, this.type === 'sniper' ? 1.2 : 0.85);
    g.fx({ k: 'shot', x: Math.round(mx), y: Math.round(my), a: Math.round(a * 100) / 100, s: 'rifle' });
    g.makeNoise(this.x, this.y, 520, 'shot');
    if (d < 1100) g.sound.shot(this.type === 'pistol' ? 'pistol' : 'rifle');
    g.shake(0.6);
  }

  hear(g, x, y, kind) {
    if (this.dead || this.state === 'alert') return;
    const d = dist(this.x, this.y, x, y);
    if (kind === 'shot') {
      this.detect = Math.max(this.detect, 0.6);
      this.face(x, y, 1, 5);
      this.startSearch(g, { x, y });
    } else {
      if (d < 260 && this.state === 'patrol') {
        this.face(x, y, 1, 2.4);
        this.detect = Math.max(this.detect, 0.18);
      }
    }
  }

  hit(g, dmg, angle, fromPlayer) {
    if (this.dead) return;
    this.hp -= dmg;
    this.hitFlash = 1;
    g.addBlood(this.x, this.y, angle);
    g.sound.hit();
    if (this.hp <= 0) {
      this.kill(g, false);
      return;
    }
    if (fromPlayer && this.state !== 'alert') {
      g.alertGuard(this);
    }
  }

  kill(g, silent) {
    if (this.dead) return;
    this.dead = true;
    this.hp = 0;
    this.state = 'dead';
    this.deathAngle = this.angle + (Math.random() - 0.5) * 0.5;
    g.stats.kills++;
    if (!silent) g.addBlood(this.x, this.y, this.angle, 14);
    if (Math.random() < 0.35) g.pickups.push(new Pickup('ammo', this.x + (Math.random() - 0.5) * 14, this.y + (Math.random() - 0.5) * 14));
  }
}

export class Bullet {
  constructor(x, y, vx, vy, dmg, fromPlayer, color, owner = null) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.dmg = dmg;
    this.fromPlayer = fromPlayer;
    this.color = color;
    this.owner = owner;
    this.px = x;
    this.py = y;
    this.life = 1.5;
    this.dead = false;
  }

  update(g, dt) {
    const speed = Math.hypot(this.vx, this.vy);
    const total = speed * dt;
    const steps = Math.max(1, Math.ceil(total / 10));
    const sx = (this.vx * dt) / steps;
    const sy = (this.vy * dt) / steps;
    this.px = this.x;
    this.py = this.y;
    for (let i = 0; i < steps; i++) {
      const nx = this.x + sx;
      const ny = this.y + sy;
      if (g.world.blocksSightAt(nx, ny)) {
        this.x = nx; this.y = ny;
        g.addImpact(nx, ny, Math.atan2(this.vy, this.vx));
        if (g.nearPlayer(nx, ny, 900)) g.sound.hit();
        this.dead = true;
        return;
      }
      if (this.fromPlayer) {
        for (const gd of g.guards) {
          if (gd.dead) continue;
          if (segCircle(this.x, this.y, nx, ny, gd.x, gd.y, gd.r + 2)) {
            gd.hit(g, this.dmg, Math.atan2(this.vy, this.vx), true);
            g.addImpact(nx, ny, Math.atan2(this.vy, this.vx));
            this.dead = true;
            return;
          }
        }
      } else {
        for (const p of g.players) {
          if (p.dead) continue;
          if (!segCircle(this.x, this.y, nx, ny, p.x, p.y, p.r + 1)) continue;
          p.damage(g, this.dmg, this.x, this.y);
          g.addImpact(nx, ny, Math.atan2(this.vy, this.vx));
          this.dead = true;
          return;
        }
      }
      this.x = nx;
      this.y = ny;
    }
    this.life -= dt;
    if (this.life <= 0) this.dead = true;
  }
}

export class Particle {
  constructor(x, y, vx, vy, life, color, size, kind = 'dot', drag = 3) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.life = life;
    this.maxLife = life;
    this.color = color;
    this.size = size;
    this.kind = kind;
    this.drag = drag;
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const f = Math.max(0, 1 - this.drag * dt);
    this.vx *= f;
    this.vy *= f;
    this.life -= dt;
  }
}

export class Pickup {
  constructor(type, x, y) {
    this.type = type;
    this.x = x;
    this.y = y;
    this.r = 15;
    this.taken = false;
    this.bob = Math.random() * TAU;
  }
}
