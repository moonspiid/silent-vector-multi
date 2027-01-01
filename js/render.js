import { clamp, dist, hash2, TAU } from './util.js';
import { T, TS } from './world.js';

const FLOOR_COLORS = {
  [T.FLOOR]: [62, 68, 66],
  [T.DIRT]: [58, 60, 46],
  [T.ROAD]: [52, 57, 64],
  [T.DOOR]: [72, 80, 76],
  [T.TILE]: [70, 78, 76],
  [T.METAL]: [56, 64, 68],
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function buildMapCanvas(world) {
  const c = document.createElement('canvas');
  c.width = world.w * TS;
  c.height = world.h * TS;
  const ctx = c.getContext('2d');

  const floorAt = (tx, ty) => {
    const t = world.tile(tx, ty);
    if (t === T.CRATE) {
      return world.tile(tx, ty + 1) === T.DIRT || world.tile(tx, ty - 1) === T.DIRT ? T.DIRT : T.FLOOR;
    }
    if (t === T.BUSH || t === T.FENCE) return T.DIRT;
    return t;
  };

  // ground pass
  for (let ty = 0; ty < world.h; ty++) {
    for (let tx = 0; tx < world.w; tx++) {
      const t = world.tile(tx, ty);
      if (t === T.WALL) continue;
      const ft = floorAt(tx, ty);
      const base = FLOOR_COLORS[ft] || FLOOR_COLORS[T.FLOOR];
      const v = (hash2(tx, ty, 3) - 0.5) * 7;
      ctx.fillStyle = `rgb(${base[0] + v | 0},${base[1] + v | 0},${base[2] + v | 0})`;
      ctx.fillRect(tx * TS, ty * TS, TS, TS);
      if (ft === T.TILE || ft === T.FLOOR || ft === T.DOOR) {
        ctx.strokeStyle = 'rgba(0,0,0,0.10)';
        ctx.lineWidth = 1;
        ctx.strokeRect(tx * TS + 0.5, ty * TS + 0.5, TS - 1, TS - 1);
      }
      if (hash2(tx, ty, 11) > 0.86) {
        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        ctx.beginPath();
        ctx.ellipse(tx * TS + 12 + hash2(tx, ty, 5) * 16, ty * TS + 12 + hash2(tx, ty, 6) * 16, 7, 4, hash2(tx, ty, 8) * 3, 0, TAU);
        ctx.fill();
      }
    }
  }

  // wall shadows on adjacent floor
  for (let ty = 0; ty < world.h; ty++) {
    for (let tx = 0; tx < world.w; tx++) {
      if (world.tile(tx, ty) !== T.WALL) continue;
      const px = tx * TS, py = ty * TS;
      const below = world.walkableTile(tx, ty + 1);
      const right = world.walkableTile(tx + 1, ty);
      if (below) {
        const g = ctx.createLinearGradient(0, py + TS, 0, py + TS + 16);
        g.addColorStop(0, 'rgba(0,0,0,0.42)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(px, py + TS, TS, 16);
      }
      if (right) {
        const g = ctx.createLinearGradient(px + TS, 0, px + TS + 14, 0);
        g.addColorStop(0, 'rgba(0,0,0,0.34)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(px + TS, py, 14, TS);
      }
    }
  }

  // walls
  for (let ty = 0; ty < world.h; ty++) {
    for (let tx = 0; tx < world.w; tx++) {
      if (world.tile(tx, ty) !== T.WALL) continue;
      const px = tx * TS, py = ty * TS;
      const v = (hash2(tx, ty, 21) - 0.5) * 6;
      ctx.fillStyle = `rgb(${17 + v | 0},${21 + v | 0},${24 + v | 0})`;
      ctx.fillRect(px, py, TS, TS);
      ctx.strokeStyle = 'rgba(130,175,190,0.05)';
      ctx.strokeRect(px + 0.5, py + 0.5, TS - 1, TS - 1);
      ctx.strokeStyle = 'rgba(255,255,255,0.035)';
      ctx.beginPath();
      ctx.moveTo(px, py + TS / 2 + 0.5);
      ctx.lineTo(px + TS, py + TS / 2 + 0.5);
      ctx.stroke();
      if (hash2(tx, ty, 32) > 0.6) {
        ctx.fillStyle = 'rgba(255,255,255,0.04)';
        ctx.fillRect(px + 6 + hash2(tx, ty, 33) * 20, py + 6 + hash2(tx, ty, 34) * 14, 7, 2);
      }
      if (world.walkableTile(tx - 1, ty)) {
        ctx.fillStyle = 'rgba(150,190,205,0.10)';
        ctx.fillRect(px, py, 2, TS);
      }
      if (world.walkableTile(tx + 1, ty)) {
        ctx.fillStyle = 'rgba(150,190,205,0.06)';
        ctx.fillRect(px + TS - 2, py, 2, TS);
      }
      if (world.walkableTile(tx, ty + 1)) {
        ctx.fillStyle = 'rgba(150,190,205,0.13)';
        ctx.fillRect(px, py + TS - 4, TS, 2);
      }
      if (world.walkableTile(tx, ty - 1)) {
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(px, py, TS, 3);
      }
    }
  }

  // props
  for (let ty = 0; ty < world.h; ty++) {
    for (let tx = 0; tx < world.w; tx++) {
      const t = world.tile(tx, ty);
      const px = tx * TS, py = ty * TS;
      if (t === T.CRATE) {
        ctx.fillStyle = '#4a3a26';
        ctx.fillRect(px + 2, py + 2, TS - 4, TS - 4);
        ctx.strokeStyle = '#6d5636';
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 3, py + 3, TS - 6, TS - 6);
        ctx.strokeStyle = 'rgba(20,14,8,0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px + 3, py + TS / 2);
        ctx.lineTo(px + TS - 3, py + TS / 2);
        ctx.moveTo(px + TS / 2, py + 3);
        ctx.lineTo(px + TS / 2, py + TS - 3);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,210,150,0.10)';
        ctx.fillRect(px + 2, py + 2, TS - 4, 3);
      } else if (t === T.BUSH) {
        for (let i = 0; i < 5; i++) {
          const hx = hash2(tx, ty, 40 + i), hy = hash2(tx, ty, 50 + i), hr = hash2(tx, ty, 60 + i);
          ctx.fillStyle = i % 2 ? 'rgba(38,62,42,0.85)' : 'rgba(30,50,36,0.9)';
          ctx.beginPath();
          ctx.arc(px + 8 + hx * 24, py + 8 + hy * 24, 7 + hr * 6, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(86,130,84,0.35)';
        ctx.beginPath();
        ctx.arc(px + 12 + hash2(tx, ty, 70) * 16, py + 12 + hash2(tx, ty, 71) * 16, 4, 0, TAU);
        ctx.fill();
      } else if (t === T.FENCE) {
        ctx.strokeStyle = 'rgba(120,128,118,0.5)';
        ctx.lineWidth = 1;
        for (let i = 0; i < TS; i += 6) {
          ctx.beginPath();
          ctx.moveTo(px + i, py + 2);
          ctx.lineTo(px + i + 8, py + TS - 2);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(90,96,88,0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px, py + 3);
        ctx.lineTo(px + TS, py + 3);
        ctx.moveTo(px, py + TS - 4);
        ctx.lineTo(px + TS, py + TS - 4);
        ctx.stroke();
        ctx.fillStyle = '#555b50';
        ctx.fillRect(px + 2, py + 2, 4, TS - 4);
        ctx.fillRect(px + TS - 6, py + 2, 4, TS - 4);
      } else if (t === T.DOOR) {
        ctx.fillStyle = 'rgba(120,140,125,0.10)';
        ctx.fillRect(px + 2, py + 2, TS - 4, TS - 4);
        ctx.strokeStyle = 'rgba(150,190,160,0.18)';
        ctx.strokeRect(px + 2.5, py + 2.5, TS - 5, TS - 5);
      }
    }
  }

  return c;
}

export function buildMinimapCanvas(world) {
  const c = document.createElement('canvas');
  c.width = world.w * 3;
  c.height = world.h * 3;
  const ctx = c.getContext('2d');
  for (let ty = 0; ty < world.h; ty++) {
    for (let tx = 0; tx < world.w; tx++) {
      const t = world.tile(tx, ty);
      let col = null;
      if (t === T.WALL) col = '#0a1412';
      else if (t === T.CRATE) col = '#4a3f2a';
      else if (t === T.BUSH) col = '#25452e';
      else if (t === T.FENCE) col = '#334238';
      else if (t === T.ROAD) col = '#2a3640';
      else if (t === T.DIRT) col = '#2c4030';
      else col = '#37473f';
      ctx.fillStyle = col;
      ctx.fillRect(tx * 3, ty * 3, 3, 3);
    }
  }
  return c;
}

function conePoints(world, x, y, angle, fov, range, rays = 24) {
  const pts = [[x, y]];
  for (let i = 0; i <= rays; i++) {
    const a = angle - fov / 2 + (fov * i) / rays;
    const d = world.raycast(x, y, a, range);
    pts.push([x + Math.cos(a) * d, y + Math.sin(a) * d]);
  }
  return pts;
}

export class Renderer {
  constructor(canvas, minimap) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.mini = minimap;
    this.mctx = minimap.getContext('2d');
    this.dpr = 1;
    this.viewW = 0;
    this.viewH = 0;
    this.mapCache = null;
    this.miniCache = null;
    this.levelId = null;
    this.light = document.createElement('canvas');
    this.lctx = this.light.getContext('2d');
    this.vignette = document.createElement('canvas');
    this.redVignette = document.createElement('canvas');
    this.lightSprite = null;
  }

  makeLightSprite() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.78)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    this.lightSprite = c;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    // a 3x phone would rasterise 3 million pixels a frame for no visible gain
    this.dpr = Math.min(w < 760 ? 1.5 : 2, window.devicePixelRatio || 1);
    this.viewW = w;
    this.viewH = h;
    this.zoom = w < 760 ? 0.78 : 1;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.light.width = Math.max(1, Math.floor(w / 2));
    this.light.height = Math.max(1, Math.floor(h / 2));
    this.buildVignette();
  }

  buildVignette() {
    const c = this.vignette;
    c.width = Math.max(1, this.viewW);
    c.height = Math.max(1, this.viewH);
    const x = c.getContext('2d');
    const g = x.createRadialGradient(c.width / 2, c.height / 2, Math.min(c.width, c.height) * 0.32, c.width / 2, c.height / 2, Math.max(c.width, c.height) * 0.72);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.62)');
    x.fillStyle = g;
    x.fillRect(0, 0, c.width, c.height);

    const r = this.redVignette;
    r.width = c.width;
    r.height = c.height;
    const rx = r.getContext('2d');
    const rg = rx.createRadialGradient(r.width / 2, r.height / 2, Math.min(r.width, r.height) * 0.18, r.width / 2, r.height / 2, Math.max(r.width, r.height) * 0.62);
    rg.addColorStop(0, 'rgba(140,10,10,0)');
    rg.addColorStop(0.7, 'rgba(150,15,15,0.35)');
    rg.addColorStop(1, 'rgba(180,20,20,0.8)');
    rx.fillStyle = rg;
    rx.fillRect(0, 0, r.width, r.height);
  }

  setLevel(game) {
    if (this.levelId === game.level.id && this.mapCache) return;
    this.levelId = game.level.id;
    this.mapCache = buildMapCanvas(game.world);
    this.miniCache = buildMinimapCanvas(game.world);
  }

  render(game, alpha = 1) {
    const ctx = this.ctx;
    const { viewW, viewH, dpr } = this;
    // Entities are stepped at 60 Hz. On a faster screen we draw them between
    // the last two steps, then put the real positions back before the next one.
    const moved = [];
    const blend = (e, hasAngle) => {
      if (e.x0 === undefined) return;
      moved.push([e, e.x, e.y, hasAngle ? e.angle : null]);
      e.x = e.x0 + (e.x - e.x0) * alpha;
      e.y = e.y0 + (e.y - e.y0) * alpha;
      if (hasAngle) e.angle = e.a0 + (e.angle - e.a0) * alpha;
    };
    if (alpha < 1) {
      for (const p of game.players || []) blend(p, true);
      for (const gd of game.guards || []) blend(gd, true);
      if (game.cam) blend(game.cam, false);
    }
    try {
      this.paint(game);
    } finally {
      for (const [e, x, y, a] of moved) {
        e.x = x;
        e.y = y;
        if (a !== null) e.angle = a;
      }
    }
  }

  paint(game) {
    const ctx = this.ctx;
    const { viewW, viewH, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, viewW, viewH);
    ctx.fillStyle = '#040806';
    ctx.fillRect(0, 0, viewW, viewH);

    const cam = game.cam;
    const shakeX = game.shakeX;
    const shakeY = game.shakeY;

    const zoom = this.zoom;
    ctx.save();
    if (game.overview) {
      const s = Math.min(viewW / (game.world.w * TS), viewH / (game.world.h * TS));
      ctx.translate((viewW - game.world.w * TS * s) / 2, (viewH - game.world.h * TS * s) / 2);
      ctx.scale(s, s);
    } else {
      ctx.scale(zoom, zoom);
      ctx.translate(-cam.x + shakeX / zoom, -cam.y + shakeY / zoom);
    }

    this.drawMap(ctx, game, cam);
    this.drawZone(ctx, game);
    this.drawObjectives(ctx, game);
    this.drawLight(ctx, game, cam);
    this.drawLamps(ctx, game, cam);
    this.drawCones(ctx, game);
    this.drawFlashlights(ctx, game);
    this.drawPickups(ctx, game);
    this.drawGuards(ctx, game);
    this.drawPlayer(ctx, game);
    this.drawBullets(ctx, game);
    this.drawParticles(ctx, game);
    this.drawAutoTarget(ctx, game);
    ctx.restore();

    if (!game.overview) {
      this.drawCompass(ctx, game);
      this.drawEdgeMarkers(ctx, game);
      if (!game.touch) this.drawCrosshair(ctx, game);
      else this.drawTouchSticks(ctx, game);
    }

    ctx.drawImage(this.vignette, 0, 0);
    const red = Math.min(1, game.damageFlash * 0.7 + game.alertFlash * 0.3);
    if (red > 0.002) {
      ctx.globalAlpha = red;
      ctx.drawImage(this.redVignette, 0, 0);
      ctx.globalAlpha = 1;
    }
    this.drawMinimap(game);
  }

  drawMap(ctx, game, cam) {
    if (!this.mapCache) return;
    if (game.overview) {
      ctx.drawImage(this.mapCache, 0, 0);
      return;
    }
    this.fillOutside(ctx, cam);
    const mw = this.mapCache.width, mh = this.mapCache.height;
    const vw = this.viewW / this.zoom, vh = this.viewH / this.zoom;
    const sx = clamp(Math.floor(cam.x - 4), 0, mw);
    const sy = clamp(Math.floor(cam.y - 4), 0, mh);
    const sw = clamp(Math.ceil(vw + 8), 1, mw - sx);
    const sh = clamp(Math.ceil(vh + 8), 1, mh - sy);
    if (sw <= 0 || sh <= 0) return;
    ctx.drawImage(this.mapCache, sx, sy, sw, sh, sx, sy, sw, sh);
  }

  fillOutside(ctx, cam) {
    if (!this._groundPat) {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const g = c.getContext('2d');
      g.fillStyle = '#2b2e24';
      g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 46; i++) {
        g.fillStyle = `rgba(0,0,0,${0.04 + hash2(i, 7, 97) * 0.09})`;
        g.beginPath();
        g.ellipse(hash2(i, 8, 98) * 128, hash2(i, 9, 99) * 128, 5 + hash2(i, 10, 100) * 18, 3 + hash2(i, 11, 101) * 10, hash2(i, 12, 102) * 3, 0, TAU);
        g.fill();
      }
      this._groundPat = ctx.createPattern(c, 'repeat');
    }
    const vw = this.viewW / this.zoom, vh = this.viewH / this.zoom;
    ctx.save();
    ctx.fillStyle = this._groundPat;
    ctx.fillRect(cam.x - 8, cam.y - 8, vw + 16, vh + 16);
    ctx.restore();
  }

  drawLight(ctx, game, cam) {
    if (game.overview) return;
    const lctx = this.lctx;
    const lw = this.light.width, lh = this.light.height;
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, lw, lh);
    lctx.fillStyle = `rgba(2,6,10,${game.level.ambient})`;
    lctx.fillRect(0, 0, lw, lh);

    if (!this.lightSprite) this.makeLightSprite();
    lctx.globalCompositeOperation = 'destination-out';
    const lights = [];
    for (const l of game.world.lamps) lights.push([l.x, l.y, l.r * 1.15, 0.95]);
    const p = game.player;
    lights.push([p.x, p.y, 155, 1.0]);
    lights.push([p.x + Math.cos(p.angle) * 90, p.y + Math.sin(p.angle) * 90, 200, 0.55]);

    const zoom = this.zoom;
    for (const [lx, ly, r, strength] of lights) {
      const x = ((lx - cam.x) * zoom) / 2;
      const y = ((ly - cam.y) * zoom) / 2;
      const rad = r / 2;
      if (x + rad < 0 || y + rad < 0 || x - rad > lw || y - rad > lh) continue;
      lctx.globalAlpha = strength;
      lctx.drawImage(this.lightSprite, x - rad, y - rad, rad * 2, rad * 2);
    }
    lctx.globalAlpha = 1;
    lctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.light, cam.x, cam.y, this.viewW / zoom, this.viewH / zoom);
  }

  drawZone(ctx, game) {
    const z = game.extraction;
    if (!z) return;
    const active = game.extractionActive;
    const pulse = 0.5 + 0.5 * Math.sin(game.time * 2.4);
    ctx.save();
    ctx.beginPath();
    ctx.rect(z.x, z.y, z.w, z.h);
    ctx.fillStyle = active ? `rgba(90,255,170,${0.05 + pulse * 0.06})` : 'rgba(120,140,130,0.05)';
    ctx.fill();
    ctx.setLineDash([10, 8]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = active ? `rgba(120,255,185,${0.35 + pulse * 0.4})` : 'rgba(140,160,150,0.35)';
    ctx.stroke();
    ctx.setLineDash([]);
    if (active) {
      ctx.fillStyle = 'rgba(150,255,200,0.8)';
      ctx.font = '600 11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('EXTRACTION', z.x + z.w / 2, z.y - 10);
      const cx = z.x + z.w / 2, cy = z.y + z.h / 2;
      for (let i = 0; i < 2; i++) {
        const t = (game.time * 0.8 + i * 0.5) % 1;
        ctx.strokeStyle = `rgba(140,255,190,${0.5 * (1 - t)})`;
        ctx.beginPath();
        ctx.arc(cx, cy, 8 + t * 26, 0, TAU);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawObjectives(ctx, game) {
    const p = game.player;
    ctx.save();
    for (const o of game.objectives) {
      if (o.done) continue;
      const near = dist(p.x, p.y, o.x, o.y) < 300;
      const pulse = 1 + Math.sin(game.time * 3 + o.x * 0.01) * 0.14;
      ctx.strokeStyle = 'rgba(255,190,92,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(o.x, o.y, 17 * pulse, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,190,92,0.25)';
      ctx.beginPath();
      ctx.arc(o.x, o.y, 26 * pulse, 0, TAU);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,200,110,0.95)';
      if (o.type === 'steal') {
        ctx.fillRect(o.x - 7, o.y - 9, 14, 18);
        ctx.strokeStyle = 'rgba(30,22,10,0.9)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(o.x - 4, o.y - 4);
        ctx.lineTo(o.x + 4, o.y - 4);
        ctx.moveTo(o.x - 4, o.y);
        ctx.lineTo(o.x + 4, o.y);
        ctx.moveTo(o.x - 4, o.y + 4);
        ctx.lineTo(o.x + 2, o.y + 4);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(o.x - 8, o.y + 8);
        ctx.lineTo(o.x - 2, o.y - 2);
        ctx.lineTo(o.x + 3, o.y + 3);
        ctx.lineTo(o.x + 8, o.y - 8);
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(255,200,110,0.95)';
        ctx.stroke();
      }

      if (near) {
        ctx.font = '600 11px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,225,180,0.95)';
        ctx.fillText(o.label.toUpperCase(), o.x, o.y - 34);
        if (o.progress <= 0) {
          ctx.font = '600 9.5px ui-monospace, monospace';
          ctx.fillStyle = 'rgba(255,225,180,0.6)';
          ctx.fillText('HOLD [E]', o.x, o.y + 40);
        }
        if (o.progress > 0) {
          ctx.strokeStyle = 'rgba(255,190,92,0.9)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(o.x, o.y, 22, -Math.PI / 2, -Math.PI / 2 + TAU * (o.progress / o.dur));
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  drawLamps(ctx, game, cam) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const l of game.world.lamps) {
      if (l.x < cam.x - 300 || l.x > cam.x + this.viewW / this.zoom + 300 || l.y < cam.y - 300 || l.y > cam.y + this.viewH / this.zoom + 300) continue;
      const g = ctx.createRadialGradient(l.x, l.y, 2, l.x, l.y, l.r * 0.5);
      g.addColorStop(0, `rgba(${l.color},0.16)`);
      g.addColorStop(0.55, `rgba(${l.color},0.07)`);
      g.addColorStop(1, 'rgba(255,180,90,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(l.x, l.y, l.r * 0.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,220,160,0.9)';
      ctx.beginPath();
      ctx.arc(l.x, l.y, 2.5, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  drawCones(ctx, game) {
    const cam = game.cam;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const gd of game.guards) {
      if (gd.dead) continue;
      if (gd.x < cam.x - 700 || gd.x > cam.x + this.viewW / this.zoom + 700 || gd.y < cam.y - 700 || gd.y > cam.y + this.viewH / this.zoom + 700) continue;
      const now = game.time;
      if (!gd._cone || now - (gd._coneT || -1) > 0.07) {
        gd._coneT = now;
        gd._cone = conePoints(game.world, gd.x, gd.y, gd.angle, gd.fov, gd.range, 22);
      }
      const pts = gd._cone;
      let col;
      if (gd.state === 'alert') col = [255, 84, 66];
      else if (gd.state === 'search' || gd.state === 'suspicious') col = [255, 176, 84];
      else col = [255, 214, 150];
      const g = ctx.createRadialGradient(gd.x, gd.y, 0, gd.x, gd.y, gd.range);
      g.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},${gd.state === 'alert' ? 0.10 : 0.055})`);
      g.addColorStop(0.55, `rgba(${col[0]},${col[1]},${col[2]},0.028)`);
      g.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${gd.state === 'alert' ? 0.16 : 0.06})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  }

  drawFlashlights(ctx, game) {
    const p = game.player;
    if (p.dead) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(p.x + Math.cos(p.angle) * 60, p.y + Math.sin(p.angle) * 60, 10, p.x, p.y, 300);
    g.addColorStop(0, 'rgba(150,220,180,0.07)');
    g.addColorStop(0.6, 'rgba(120,200,160,0.035)');
    g.addColorStop(1, 'rgba(90,160,130,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    const half = 0.48;
    ctx.arc(p.x, p.y, 320, p.angle - half, p.angle + half);
    ctx.closePath();
    ctx.fill();
    const rg = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 120);
    rg.addColorStop(0, 'rgba(160,230,190,0.08)');
    rg.addColorStop(1, 'rgba(120,200,160,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 120, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  drawPickups(ctx, game) {
    for (const pk of game.pickups) {
      if (pk.taken) continue;
      const bob = Math.sin(game.time * 3 + pk.bob) * 2;
      ctx.save();
      ctx.translate(pk.x, pk.y + bob);
      if (pk.type === 'ammo') {
        ctx.fillStyle = 'rgba(255,190,90,0.95)';
        ctx.fillRect(-8, -6, 16, 12);
        ctx.fillStyle = 'rgba(40,28,12,0.9)';
        ctx.fillRect(-5, -3, 3, 6);
        ctx.fillRect(0, -3, 3, 6);
        ctx.fillRect(4, -3, 2, 6);
      } else {
        ctx.fillStyle = 'rgba(240,255,248,0.95)';
        ctx.fillRect(-3, -9, 6, 18);
        ctx.fillRect(-9, -3, 18, 6);
      }
      ctx.restore();
    }
  }

  drawGuards(ctx, game) {
    for (const gd of game.guards) {
      if (!gd.dead) this.drawGuard(ctx, gd, game);
    }
    for (const gd of game.guards) {
      if (gd.dead) this.drawCorpse(ctx, gd, game);
    }
  }

  drawGuard(ctx, gd, game) {
    const alert = gd.state === 'alert';
    const searching = gd.state === 'search' || gd.state === 'suspicious';
    ctx.save();
    ctx.translate(gd.x, gd.y);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(2, 4, 12, 8, 0, 0, TAU);
    ctx.fill();
    ctx.rotate(gd.angle);
    // gun
    ctx.fillStyle = '#20241f';
    ctx.fillRect(8, -2.5, gd.type === 'sniper' ? 24 : 18, 5);
    // body
    ctx.fillStyle = alert ? '#7c3b34' : '#5c4a33';
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, TAU);
    ctx.fill();
    ctx.fillStyle = alert ? '#a8493f' : '#755e40';
    ctx.beginPath();
    ctx.arc(0, 0, 8.5, -1.2, 1.2);
    ctx.fill();
    // helmet / head
    ctx.fillStyle = gd.hitFlash > 0 ? '#ffdcdc' : '#3d3527';
    ctx.beginPath();
    ctx.arc(3, 0, 5, 0, TAU);
    ctx.fill();
    // shoulders
    ctx.fillStyle = 'rgba(30,26,20,0.8)';
    ctx.beginPath();
    ctx.arc(-4, -8, 4, 0, TAU);
    ctx.arc(-4, 8, 4, 0, TAU);
    ctx.fill();
    if (gd.hitFlash > 0) {
      ctx.fillStyle = `rgba(255,60,50,${gd.hitFlash * 0.35})`;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // sniper laser telegraph
    if (gd.type === 'sniper' && alert && !game.player.dead && gd.seesPlayer(game)) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,60,60,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gd.x, gd.y);
      ctx.lineTo(game.player.x, game.player.y);
      ctx.stroke();
      ctx.restore();
    }

    // state marker
    if (alert || searching || gd.detect > 0.05) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = '700 15px ui-monospace, monospace';
      if (alert) {
        ctx.fillStyle = '#ff6a5c';
        ctx.fillText('!', gd.x, gd.y - 18);
      } else if (gd.detect > 0.05) {
        ctx.fillStyle = '#ffcf7a';
        ctx.fillText('?', gd.x, gd.y - 18);
      }
      if (!alert && gd.detect > 0.05) {
        const w = 20;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(gd.x - w / 2, gd.y - 12, w, 3);
        ctx.fillStyle = '#ffcf7a';
        ctx.fillRect(gd.x - w / 2, gd.y - 12, w * gd.detect, 3);
      }
      ctx.restore();
    }
    if (gd.hp < gd.maxHp) {
      const w = 24;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(gd.x - w / 2, gd.y + 16, w, 3);
      ctx.fillStyle = '#c94b4b';
      ctx.fillRect(gd.x - w / 2, gd.y + 16, w * (gd.hp / gd.maxHp), 3);
    }
  }

  drawCorpse(ctx, gd, game) {
    ctx.save();
    ctx.translate(gd.x, gd.y);
    ctx.fillStyle = 'rgba(70,10,10,0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 20, 13, gd.deathAngle, 0, TAU);
    ctx.fill();
    ctx.rotate(gd.deathAngle);
    ctx.fillStyle = '#3b3a30';
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 7, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#2c2b23';
    ctx.beginPath();
    ctx.arc(9, 0, 5, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#26261f';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-10, -3);
    ctx.lineTo(-16, -9);
    ctx.moveTo(-10, 3);
    ctx.lineTo(-16, 9);
    ctx.stroke();
    ctx.restore();
  }

  drawAutoTarget(ctx, game) {
    const t = game.autoTarget;
    if (!t || t.dead) return;
    const pulse = 0.55 + Math.sin((game.time || 0) * 8) * 0.25;
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.strokeStyle = `rgba(255,120,90,${pulse.toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, TAU);
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (Math.PI / 2) * i;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 21, Math.sin(a) * 21);
      ctx.lineTo(Math.cos(a) * 28, Math.sin(a) * 28);
      ctx.stroke();
    }
    ctx.fillStyle = `rgba(255,120,90,${(pulse * 0.9).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, -30, 2.2, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  drawPlayer(ctx, game) {
    const list = game.players && game.players.length ? game.players : [game.player];
    for (const p of list) this.drawAgent(ctx, game, p);
    for (const p of list) if (p !== game.player) this.drawNameTag(ctx, p);
  }

  drawNameTag(ctx, p) {
    ctx.save();
    ctx.font = '600 10px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = String(p.name || 'AGENT').toUpperCase();
    const w = ctx.measureText(label).width + 10;
    ctx.fillStyle = 'rgba(3,12,9,0.72)';
    ctx.fillRect(p.x - w / 2, p.y - 34, w, 13);
    ctx.strokeStyle = 'rgba(120,220,255,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(p.x - w / 2, p.y - 34, w, 13);
    ctx.fillStyle = 'rgba(180,240,255,0.92)';
    ctx.fillText(label, p.x, p.y - 27);
    ctx.restore();
  }

  drawAgent(ctx, game, p) {
    if (p.dead) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle + 0.6);
      ctx.fillStyle = 'rgba(60,110,90,0.9)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 13, 8, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.translate(p.x, p.y);
    const pulse = 0.22 + Math.sin((game.time || 0) * 3.2) * 0.06;
    const mate = p !== game.player;
    ctx.strokeStyle = mate ? `rgba(120,215,255,${pulse.toFixed(3)})` : `rgba(125,255,178,${pulse.toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(125,255,178,0.10)';
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(1, 4, 12, 8, 0, 0, TAU);
    ctx.fill();
    ctx.rotate(p.angle);
    const phase = p.walkPhase || 0;
    const swing = p.moving ? Math.sin(phase) * 3.6 : 0;
    const cr = p.crouching ? 0.82 : 1;
    ctx.fillStyle = '#1a2a23';
    ctx.beginPath();
    ctx.ellipse(-11 * cr, -4.6 + swing, 6, 3.4, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-11 * cr, 4.6 - swing, 6, 3.4, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#20302b';
    ctx.beginPath();
    ctx.arc(-9 * cr, 0, 5, 0, TAU);
    ctx.fill();
    this.drawPlayerWeapon(ctx, p.weapon());
    ctx.fillStyle = '#2f6b57';
    ctx.beginPath();
    ctx.ellipse(0, 0, 11.5 * cr, 10 * cr, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#3f8a6f';
    ctx.beginPath();
    ctx.arc(0, 0, 8.4 * cr, -1.2, 1.2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(210,255,235,0.85)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, 11.5 * cr, 10 * cr, 0, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = '#265845';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(2, -6.5 * cr);
    ctx.lineTo(13, -2.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(2, 6.5 * cr);
    ctx.lineTo(13, 2.4);
    ctx.stroke();
    ctx.fillStyle = '#265845';
    ctx.beginPath();
    ctx.arc(1, -7.6 * cr, 3.4, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(1, 7.6 * cr, 3.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#a5f0cd';
    ctx.beginPath();
    ctx.arc(4.2, 0, 4.4 * cr, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#f2fffa';
    ctx.beginPath();
    ctx.arc(5.4, 0, 1.5, 0, TAU);
    ctx.fill();
    if (game.touch && game.touch.hasAim) {
      ctx.strokeStyle = 'rgba(255,190,92,0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 54, -0.22, 0.22);
      ctx.stroke();
    }
    if (p.muzzleT > 0) {
      const w = p.weapon();
      const mx = w.kind === 'melee' ? 16 : (w.id === 'pistol' ? 30 : 36);
      ctx.fillStyle = 'rgba(255,240,190,0.9)';
      ctx.beginPath();
      ctx.arc(mx, 0, w.id === 'smg' ? 6 : 4.4, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    if (game.world.concealAt(p.x, p.y)) {
      ctx.save();
      ctx.fillStyle = 'rgba(30,70,45,0.35)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 17, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(140,220,160,0.35)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 17, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    if (p.recoil > 0) {
      // small aim bloom indicator
      ctx.save();
      ctx.strokeStyle = `rgba(200,255,225,${Math.min(0.5, p.recoil / 12)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 30 + p.recoil, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    // knife prompt
    if (p.weapon().kind === 'melee') {
      let near = null;
      for (const gd of game.guards) {
        if (gd.dead) continue;
        if (dist(p.x, p.y, gd.x, gd.y) < 60) { near = gd; break; }
      }
      if (near) {
        ctx.save();
        ctx.font = '600 10px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,190,92,0.9)';
        ctx.fillText('CLICK · KNIFE', near.x, near.y - 30);
        ctx.restore();
      }
    }
  }

  drawPlayerWeapon(ctx, w) {
    ctx.save();
    if (w.kind === 'melee') {
      ctx.fillStyle = '#0f1514';
      ctx.fillRect(1, -2.6, 9.5, 5.2);
      ctx.fillStyle = '#2f3b38';
      ctx.fillRect(3.4, -2.6, 1.6, 5.2);
      ctx.fillRect(6.2, -2.6, 1.6, 5.2);
      ctx.fillStyle = '#3d4a46';
      ctx.fillRect(10, -4.2, 2, 8.4);
      ctx.fillStyle = '#c9d6d2';
      ctx.beginPath();
      ctx.moveTo(12, -3);
      ctx.lineTo(20, -2.8);
      ctx.lineTo(27, 0.6);
      ctx.lineTo(19.5, 2.8);
      ctx.lineTo(12, 3);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#eef6f3';
      ctx.beginPath();
      ctx.moveTo(12.4, -2.5);
      ctx.lineTo(20, -2.3);
      ctx.lineTo(25.6, 0.3);
      ctx.lineTo(19.5, 0.1);
      ctx.lineTo(12.4, -0.2);
      ctx.closePath();
      ctx.fill();
    } else if (w.id === 'pistol') {
      ctx.fillStyle = '#2b3a35';
      ctx.fillRect(8, 2.4, 5.4, 6.6);
      ctx.fillStyle = '#1d2624';
      ctx.fillRect(7, -3.2, 12, 6.4);
      ctx.fillStyle = '#131b19';
      ctx.fillRect(18.6, -4, 10.6, 8);
      ctx.fillStyle = '#d7eee3';
      ctx.fillRect(26.6, -1.8, 3, 3.6);
    } else {
      ctx.fillStyle = '#141c1a';
      ctx.fillRect(-5, -2.6, 10, 5.2);
      ctx.fillStyle = '#22302c';
      ctx.fillRect(4, -3.4, 16, 6.8);
      ctx.fillStyle = '#0f1614';
      ctx.fillRect(7.4, 2.6, 4.6, 7.2);
      ctx.beginPath();
      ctx.moveTo(13.4, 3);
      ctx.lineTo(18.4, 3);
      ctx.lineTo(20.4, 11.4);
      ctx.lineTo(15, 12.2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2c3d38';
      ctx.fillRect(20, -2.8, 8.6, 5.6);
      ctx.fillStyle = '#1a2422';
      ctx.fillRect(28.6, -1.4, 7.4, 2.8);
      ctx.fillStyle = '#3d4f49';
      ctx.fillRect(6, -4.8, 15, 1.8);
      ctx.fillRect(30.4, -3.6, 1.8, 2.4);
      ctx.fillStyle = '#d7eee3';
      ctx.fillRect(34.4, -1, 2.4, 2);
    }
    ctx.restore();
  }

  drawBullets(ctx, game) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of game.bullets) {
      const len = Math.min(46, Math.hypot(b.vx, b.vy) * 0.022);
      const a = Math.atan2(b.vy, b.vx);
      const x2 = b.x - Math.cos(a) * len;
      const y2 = b.y - Math.sin(a) * len;
      const g = ctx.createLinearGradient(b.x, b.y, x2, y2);
      g.addColorStop(0, b.color);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawParticles(ctx, game) {
    for (const pt of game.particles) {
      const t = Math.max(0, pt.life / pt.maxLife);
      if (pt.kind === 'flash') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, pt.size * 3.2);
        g.addColorStop(0, `rgba(255,240,190,${0.85 * t})`);
        g.addColorStop(1, 'rgba(255,170,60,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * 3.2, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (pt.kind === 'spark') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(${pt.color},${t})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(pt.x - pt.vx * 0.012, pt.y - pt.vy * 0.012);
        ctx.stroke();
        ctx.restore();
      } else if (pt.kind === 'smoke') {
        ctx.fillStyle = `rgba(${pt.color},${0.22 * t})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * (1.6 - t * 0.6), 0, TAU);
        ctx.fill();
      } else if (pt.kind === 'slash') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(220,255,240,${t})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, pt.vx, pt.vx + 1.4);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.fillStyle = `rgba(${pt.color},${Math.min(1, t)})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * (0.5 + t * 0.5), 0, TAU);
        ctx.fill();
      }
    }
  }

  drawEdgeMarkers(ctx, game) {
    const cam = game.cam;
    const margin = 46;
    const viewW = this.viewW, viewH = this.viewH;
    const p = game.player;
    const targets = [];
    for (const o of game.objectives) if (!o.done) targets.push({ x: o.x, y: o.y, color: '255,190,92', label: 'OBJECTIVE' });
    if (game.extractionActive) targets.push({ x: game.extraction.x + game.extraction.w / 2, y: game.extraction.y + game.extraction.h / 2, color: '120,255,185', label: 'EXTRACTION' });
    // a fallen ally stays on the edge of the screen, so the others can reach the body
    for (const mate of game.players || []) {
      if (mate === game.player || !mate.dead) continue;
      targets.push({ x: mate.x, y: mate.y, color: '255,110,110', label: mate.name || 'AGENT', fall: true });
    }

    ctx.save();
    for (const t of targets) {
      const sx = (t.x - cam.x) * this.zoom;
      const sy = (t.y - cam.y) * this.zoom;
      if (sx > margin && sx < viewW - margin && sy > margin && sy < viewH - margin) continue;
      const cx = viewW / 2, cy = viewH / 2;
      const a = Math.atan2(sy - cy, sx - cx);
      const rx = Math.min(viewW / 2 - margin, Math.abs(Math.cos(a)) > 0.0001 ? (viewW / 2 - margin) / Math.abs(Math.cos(a)) : 1e9);
      const ry = Math.min(viewH / 2 - margin, Math.abs(Math.sin(a)) > 0.0001 ? (viewH / 2 - margin) / Math.abs(Math.sin(a)) : 1e9);
      const r = Math.min(rx, ry);
      const ex = cx + Math.cos(a) * r;
      const ey = cy + Math.sin(a) * r;
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(a);
      ctx.fillStyle = `rgba(${t.color},0.9)`;
      if (t.fall) {
        ctx.strokeStyle = 'rgba(255,110,110,0.95)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-4, -4); ctx.lineTo(4, 4);
        ctx.moveTo(4, -4); ctx.lineTo(-4, 4);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(9, 0);
        ctx.lineTo(-4, -6);
        ctx.lineTo(-4, 6);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      const meters = Math.round(dist(p.x, p.y, t.x, t.y) / TS * 2);
      ctx.fillStyle = `rgba(${t.color},0.8)`;
      ctx.font = '600 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(t.fall ? `${t.label} ✝ ${meters} m` : `${meters} m`, ex, ey + 20);
    }
    ctx.restore();
  }

  drawTouchSticks(ctx, game) {
    if (!game.touch || !game.touch.sticks) return;
    for (const s of game.touch.sticks) {
      if (s.cross && !game.touch.aimActive) continue;
      ctx.save();
      if (s.cross) {
        ctx.strokeStyle = `rgba(${s.color},0.9)`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 15, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(s.x - 22, s.y); ctx.lineTo(s.x - 7, s.y);
        ctx.moveTo(s.x + 7, s.y); ctx.lineTo(s.x + 22, s.y);
        ctx.moveTo(s.x, s.y - 22); ctx.lineTo(s.x, s.y - 7);
        ctx.moveTo(s.x, s.y + 7); ctx.lineTo(s.x, s.y + 22);
        ctx.stroke();
        ctx.fillStyle = `rgba(${s.color},0.95)`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 2, 0, TAU);
        ctx.fill();
      } else {
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = `rgba(${s.color},0.85)`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 44, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = `rgba(${s.color},0.45)`;
        ctx.beginPath();
        ctx.arc(s.x + s.dx, s.y + s.dy, 18, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawCrosshair(ctx, game) {
    const m = game.mouse;
    const p = game.player;
    const w = p.weapon();
    const base = w.kind === 'gun' ? 6 + w.spread * 120 + (p.moving ? 4 : 0) : 8;
    const gap = base + p.recoil * 1.4;
    ctx.save();
    ctx.strokeStyle = p.dead ? 'rgba(255,90,90,0.7)' : 'rgba(220,255,238,0.85)';
    ctx.lineWidth = 1.6;
    const len = 7;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.beginPath();
      ctx.moveTo(m.x + dx * gap, m.y + dy * gap);
      ctx.lineTo(m.x + dx * (gap + len), m.y + dy * (gap + len));
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(220,255,238,0.9)';
    ctx.fillRect(m.x - 1, m.y - 1, 2, 2);
    const det = game.detection || 0;
    if (det > 0.03 && !p.dead) {
      const col = det > 0.75 ? '255,90,70' : '255,190,90';
      ctx.strokeStyle = `rgba(${col},0.9)`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 24, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, det));
      ctx.stroke();
    }
    ctx.restore();
  }

  drawCompass(ctx, game) {
    if (!game.player) return;
    const heading = game.compassHeading();
    if (this.viewW >= 760) this.drawCompassStrip(ctx, game, heading);
    else this.drawCompassRose(ctx, game, heading);
  }

  drawCompassStrip(ctx, game, heading) {
    const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const card = names[Math.round(heading / 45) % 8];
    const cx = this.viewW / 2;
    const cy = 40;
    const half = Math.min(178, this.viewW * 0.15);
    const ppd = half / 74;
    ctx.save();
    ctx.fillStyle = 'rgba(6,14,12,0.5)';
    ctx.fillRect(cx - half, cy - 16, half * 2, 32);
    ctx.strokeStyle = 'rgba(125,255,178,0.20)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - half + 0.5, cy - 15.5, half * 2 - 1, 31);
    ctx.beginPath();
    ctx.rect(cx - half, cy - 16, half * 2, 32);
    ctx.clip();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let d = 0; d < 360; d += 5) {
      let rel = d - heading;
      if (rel > 180) rel -= 360;
      if (rel < -180) rel += 360;
      if (Math.abs(rel) > 78) continue;
      const x = cx + rel * ppd;
      const kind = d % 45 === 0 ? 2 : d % 15 === 0 ? 1 : 0;
      ctx.strokeStyle = kind === 2 ? 'rgba(220,255,238,0.75)' : kind === 1 ? 'rgba(170,210,192,0.45)' : 'rgba(140,180,165,0.22)';
      ctx.beginPath();
      ctx.moveTo(x, cy - (kind === 2 ? 8 : kind === 1 ? 5 : 3));
      ctx.lineTo(x, cy);
      ctx.stroke();
      if (kind === 2) {
        ctx.fillStyle = d === 0 ? 'rgba(255,190,92,0.95)' : 'rgba(210,245,230,0.9)';
        ctx.font = d % 90 === 0 ? '600 11px ui-monospace, monospace' : '600 9px ui-monospace, monospace';
        ctx.fillText(names[Math.round(d / 45) % 8], x, cy + 10);
      }
    }
    ctx.strokeStyle = 'rgba(255,190,92,0.45)';
    ctx.beginPath();
    ctx.moveTo(cx + 0.5, cy - 8);
    ctx.lineTo(cx + 0.5, cy + 15);
    ctx.stroke();
    const marks = [];
    for (const o of game.objectives) if (!o.done) marks.push({ x: o.x, y: o.y, color: '255,190,92' });
    if (game.extractionActive) {
      const z = game.extraction;
      marks.push({ x: z.x + z.w / 2, y: z.y + z.h / 2, color: '120,255,185' });
    }
    const p = game.player;
    for (const m of marks) {
      const b = ((Math.atan2(m.y - p.y, m.x - p.x) * 180) / Math.PI + 90 + 360) % 360;
      let rel = b - heading;
      if (rel > 180) rel -= 360;
      if (rel < -180) rel += 360;
      if (Math.abs(rel) > 78) continue;
      const x = cx + rel * ppd;
      ctx.fillStyle = `rgba(${m.color},0.95)`;
      ctx.beginPath();
      ctx.moveTo(x, cy - 15);
      ctx.lineTo(x - 4, cy - 9);
      ctx.lineTo(x + 4, cy - 9);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.save();
    ctx.fillStyle = 'rgba(255,190,92,0.95)';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 16);
    ctx.lineTo(cx - 4, cy - 22);
    ctx.lineTo(cx + 4, cy - 22);
    ctx.closePath();
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = 'rgba(225,255,240,0.9)';
    ctx.fillText(`${card} ${String(Math.round(heading) % 360).padStart(3, '0')}°`, cx, cy + 26);
    ctx.restore();
  }

  drawCompassRose(ctx, game, heading) {
    const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const card = names[Math.round(heading / 45) % 8];
    const r = 28;
    const cx = this.viewW - 68;
    const cy = 172;
    ctx.save();
    ctx.fillStyle = 'rgba(6,14,12,0.72)';
    ctx.strokeStyle = 'rgba(125,255,178,0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 8px ui-monospace, monospace';
    for (const [label, deg] of [['N', 0], ['E', 90], ['S', 180], ['O', 270]]) {
      const a = ((deg - 90) * Math.PI) / 180;
      ctx.fillStyle = deg === 0 ? 'rgba(255,190,92,0.95)' : 'rgba(180,215,200,0.65)';
      ctx.fillText(label, cx + Math.cos(a) * (r - 8), cy + Math.sin(a) * (r - 8));
    }
    for (const o of game.objectives) {
      if (o.done) continue;
      const b = ((Math.atan2(o.y - game.player.y, o.x - game.player.x) * 180) / Math.PI + 90 + 360) % 360;
      const a = ((b - 90) * Math.PI) / 180;
      ctx.fillStyle = 'rgba(255,190,92,0.9)';
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2), 1.6, 0, TAU);
      ctx.fill();
    }
    const a = ((heading - 90) * Math.PI) / 180;
    ctx.strokeStyle = 'rgba(140,255,200,0.95)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(a) * 7, cy - Math.sin(a) * 7);
    ctx.lineTo(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9));
    ctx.stroke();
    ctx.fillStyle = 'rgba(140,255,200,0.95)';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.4, 0, TAU);
    ctx.fill();
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.fillStyle = 'rgba(225,255,240,0.9)';
    ctx.fillText(`HDG ${card} ${String(Math.round(heading) % 360).padStart(3, '0')}°`, cx, cy + r + 13);
    ctx.restore();
  }

  mapTransform(world, W, H, pad) {
    const scale = Math.min((W - pad * 2) / (world.w * TS), (H - pad * 2) / (world.h * TS));
    const mw = world.w * TS * scale, mh = world.h * TS * scale;
    const ox = (W - mw) / 2, oy = (H - mh) / 2;
    return {
      mw, mh, ox, oy,
      x: (wx) => ox + wx * scale,
      y: (wy) => oy + wy * scale,
      s: scale,
    };
  }

  // Where an ally went down: a red cross, kept for the rest of the mission so
  // the others can walk back to the spot.
  drawFallMarker(ctx, x, y, dot, name, withName) {
    const r = Math.max(4, dot * 1.9);
    ctx.save();
    ctx.strokeStyle = '#ff5a5a';
    ctx.shadowColor = 'rgba(255,60,60,0.9)';
    ctx.shadowBlur = dot * 2.5;
    ctx.lineWidth = Math.max(1.5, dot * 0.55);
    ctx.beginPath();
    ctx.moveTo(x - r, y - r);
    ctx.lineTo(x + r, y + r);
    ctx.moveTo(x + r, y - r);
    ctx.lineTo(x - r, y + r);
    ctx.stroke();
    ctx.restore();
    if (withName) {
      ctx.fillStyle = 'rgba(255,150,150,0.9)';
      ctx.font = '600 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(`${name || 'AGENT'} ✝`, x, y + r + 3);
    }
  }

  drawMapMarkers(ctx, game, map, opts) {
    const { s } = map;
    for (const o of game.objectives) {
      if (o.done) continue;
      const x = map.x(o.x), y = map.y(o.y), r = opts.dot * 1.6;
      ctx.fillStyle = '#ffbe5c';
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
      ctx.fill();
    }

    const z = game.extraction;
    ctx.strokeStyle = game.extractionActive ? '#78ffb9' : 'rgba(140,160,150,0.55)';
    ctx.lineWidth = opts.line;
    ctx.setLineDash(game.extractionActive ? [] : [4, 3]);
    ctx.strokeRect(map.x(z.x), map.y(z.y), z.w * s, z.h * s);
    ctx.setLineDash([]);

    for (const gd of game.guards) {
      if (gd.dead) continue;
      const near = dist(game.player.x, game.player.y, gd.x, gd.y) < 520;
      const seen = gd.state === 'alert' || near || opts.all;
      if (!seen) continue;
      const alert = gd.state === 'alert';
      const x = map.x(gd.x), y = map.y(gd.y);
      const r = opts.dot * (alert ? 1.4 : 1.2);
      ctx.save();
      ctx.shadowColor = alert ? 'rgba(255,40,40,1)' : 'rgba(255,70,70,0.85)';
      ctx.shadowBlur = opts.dot * (alert ? 5 : 3);
      ctx.fillStyle = alert ? '#ff1f1f' : '#ff4a4a';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,205,205,0.85)';
      ctx.lineWidth = Math.max(1, opts.dot * 0.28);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.stroke();
    }

    for (const mate of game.players || []) {
      if (mate === game.player) continue;
      if (mate.dead) {
        this.drawFallMarker(ctx, map.x(mate.x), map.y(mate.y), opts.dot, mate.name, !!opts.labels);
        continue;
      }
      ctx.save();
      ctx.translate(map.x(mate.x), map.y(mate.y));
      ctx.rotate(mate.angle);
      ctx.fillStyle = '#9fe4ff';
      ctx.shadowColor = 'rgba(120,210,255,0.8)';
      ctx.shadowBlur = opts.dot * 2;
      ctx.beginPath();
      ctx.moveTo(opts.dot * 2, 0);
      ctx.lineTo(-opts.dot * 1.3, -opts.dot * 1.3);
      ctx.lineTo(-opts.dot * 0.6, 0);
      ctx.lineTo(-opts.dot * 1.3, opts.dot * 1.3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      if (opts.labels) {
        ctx.fillStyle = 'rgba(190,235,255,0.85)';
        ctx.font = '600 10px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(mate.name || 'AGENT', map.x(mate.x), map.y(mate.y) + opts.dot * 3);
      }
    }

    const p = game.player;
    ctx.save();
    ctx.translate(map.x(p.x), map.y(p.y));
    ctx.rotate(p.angle);
    ctx.fillStyle = '#d7ffee';
    ctx.shadowColor = 'rgba(120,255,185,0.9)';
    ctx.shadowBlur = opts.dot * 3;
    ctx.beginPath();
    ctx.moveTo(opts.dot * 2.4, 0);
    ctx.lineTo(-opts.dot * 1.6, -opts.dot * 1.6);
    ctx.lineTo(-opts.dot * 0.7, 0);
    ctx.lineTo(-opts.dot * 1.6, opts.dot * 1.6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawMinimap(game) {
    const ctx = this.mctx;
    const W = this.mini.width, H = this.mini.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#050c0a';
    ctx.fillRect(0, 0, W, H);
    if (!this.miniCache) return;
    const map = this.mapTransform(game.world, W, H, 8);
    ctx.globalAlpha = 0.94;
    ctx.drawImage(this.miniCache, map.ox, map.oy, map.mw, map.mh);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(125,255,178,0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(map.ox + 0.5, map.oy + 0.5, map.mw - 1, map.mh - 1);
    this.drawMapMarkers(ctx, game, map, { dot: 3, line: 1.5, all: false, labels: false });

    ctx.fillStyle = 'rgba(255,190,92,0.8)';
    ctx.font = '600 12px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', 8, 14);
    ctx.beginPath();
    ctx.moveTo(22, 9);
    ctx.lineTo(18, 17);
    ctx.lineTo(26, 17);
    ctx.closePath();
    ctx.fill();
  }

  drawBigMap(game, canvas) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#040a08';
    ctx.fillRect(0, 0, W, H);
    if (!this.miniCache || !game.world) return;
    const world = game.world;
    const map = this.mapTransform(world, W, H, 26);

    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(map.ox - 8, map.oy - 8, map.mw + 16, map.mh + 16);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.miniCache, map.ox, map.oy, map.mw, map.mh);
    ctx.imageSmoothingEnabled = true;

    ctx.strokeStyle = 'rgba(120,255,185,0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let tx = 0; tx <= world.w; tx += 10) {
      const x = Math.round(map.x(tx * TS)) + 0.5;
      ctx.moveTo(x, map.oy);
      ctx.lineTo(x, map.oy + map.mh);
    }
    for (let ty = 0; ty <= world.h; ty += 10) {
      const y = Math.round(map.y(ty * TS)) + 0.5;
      ctx.moveTo(map.ox, y);
      ctx.lineTo(map.ox + map.mw, y);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(120,255,185,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(map.ox + 0.5, map.oy + 0.5, map.mw - 1, map.mh - 1);

    this.drawMapMarkers(ctx, game, map, { dot: Math.max(4, W / 170), line: 2, all: true, labels: true });

    ctx.fillStyle = 'rgba(255,190,92,0.8)';
    ctx.font = '600 13px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', map.ox + map.mw / 2, map.oy - 14);
  }
}
