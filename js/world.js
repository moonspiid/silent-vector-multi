import { clamp } from './util.js';

export const TS = 40;

export const T = {
  VOID: 0,
  FLOOR: 1, // concrete interior
  DIRT: 2, // outdoor ground
  ROAD: 3, // asphalt
  WALL: 4,
  CRATE: 5,
  BUSH: 6,
  FENCE: 7,
  DOOR: 8,
  TILE: 9, // tiled interior
  METAL: 10,
};

const FLOORS = new Set([T.FLOOR, T.DIRT, T.ROAD, T.DOOR, T.TILE, T.METAL, T.BUSH]);

export function isSolidTileType(t) {
  return t === T.VOID || t === T.WALL || t === T.CRATE || t === T.FENCE;
}

export function blocksSightType(t) {
  return t === T.VOID || t === T.WALL || t === T.CRATE;
}

export function walkableTileType(t) {
  return FLOORS.has(t);
}

export function buildWorld(spec) {
  const w = spec.w, h = spec.h;
  const grid = new Uint8Array(w * h);

  const put = (x, y, v) => {
    x = Math.round(x); y = Math.round(y);
    if (x >= 0 && y >= 0 && x < w && y < h) grid[y * w + x] = v;
  };
  const rect = (x, y, rw, rh, v) => {
    for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) put(x + i, y + j, v);
  };

  for (const op of spec.ops || []) {
    switch (op.t) {
      case 'dirt': rect(op.x, op.y, op.w, op.h, T.DIRT); break;
      case 'road': rect(op.x, op.y, op.w, op.h, T.ROAD); break;
      case 'floor': rect(op.x, op.y, op.w, op.h, op.floor ?? T.FLOOR); break;
      case 'tile': rect(op.x, op.y, op.w, op.h, T.TILE); break;
      case 'wall': rect(op.x, op.y, op.w, op.h, T.WALL); break;
      case 'crate': rect(op.x, op.y, op.w, op.h, T.CRATE); break;
      case 'fence': rect(op.x, op.y, op.w, op.h, T.FENCE); break;
      case 'bush': rect(op.x, op.y, op.w, op.h, T.BUSH); break;
      case 'building': {
        const { x, y, w: bw, h: bh } = op;
        rect(x + 1, y + 1, bw - 2, bh - 2, op.floor ?? T.FLOOR);
        rect(x, y, bw, 1, T.WALL);
        rect(x, y + bh - 1, bw, 1, T.WALL);
        rect(x, y, 1, bh, T.WALL);
        rect(x + bw - 1, y, 1, bh, T.WALL);
        for (const door of op.doors || []) {
          const side = door[0], off = door[1], len = door[2] ?? 1;
          for (let i = 0; i < len; i++) {
            const o = off + i;
            if (side === 'n') put(x + o, y, T.DOOR);
            else if (side === 's') put(x + o, y + bh - 1, T.DOOR);
            else if (side === 'w') put(x, y + o, T.DOOR);
            else put(x + bw - 1, y + o, T.DOOR);
          }
        }
        break;
      }
      default: break;
    }
  }

  // Everything that was never carved becomes solid rock, sealing the map.
  for (let i = 0; i < grid.length; i++) if (grid[i] === T.VOID) grid[i] = T.WALL;

  const world = {
    spec,
    w,
    h,
    grid,
    tile: (tx, ty) => (tx < 0 || ty < 0 || tx >= w || ty >= h ? T.WALL : grid[ty * w + tx]),
    solidTile(tx, ty) { return isSolidTileType(this.tile(tx, ty)); },
    walkableTile(tx, ty) {
      return walkableTileType(this.tile(tx, ty));
    },
    solidAt(px, py) { return this.solidTile(Math.floor(px / TS), Math.floor(py / TS)); },
    blocksSightTile(tx, ty) { return blocksSightType(this.tile(tx, ty)); },
    blocksSightAt(px, py) { return this.blocksSightTile(Math.floor(px / TS), Math.floor(py / TS)); },
    concealAt(px, py) {
      return this.tile(Math.floor(px / TS), Math.floor(py / TS)) === T.BUSH;
    },
    lamps: (spec.lamps || []).map((l) => ({
      x: (l[0] + 0.5) * TS,
      y: (l[1] + 0.5) * TS,
      r: l[2] ?? 190,
      color: l[3] || '255,190,110',
    })),
  };

  world.lineOfSight = (x1, y1, x2, y2) => {
    const dx = x2 - x1, dy = y2 - y1;
    const d = Math.hypot(dx, dy);
    if (d < 1) return true;
    const steps = Math.ceil(d / 8);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (world.blocksSightAt(x1 + dx * t, y1 + dy * t)) return false;
    }
    return true;
  };

  world.raycast = (x, y, angle, maxDist) => {
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const step = 5;
    for (let d = step; d <= maxDist; d += step) {
      if (world.blocksSightAt(x + cos * d, y + sin * d)) return d;
    }
    return maxDist;
  };

  world.bounds = { x: 0, y: 0, w: w * TS, h: h * TS };
  return world;
}

export function circleBlocked(world, x, y, r) {
  const x0 = Math.floor((x - r) / TS), x1 = Math.floor((x + r) / TS);
  const y0 = Math.floor((y - r) / TS), y1 = Math.floor((y + r) / TS);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (!world.solidTile(tx, ty)) continue;
      const rx = tx * TS, ry = ty * TS;
      const cx = clamp(x, rx, rx + TS), cy = clamp(y, ry, ry + TS);
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy < r * r) return true;
    }
  }
  return false;
}

// Axis-separated move so the player slides along walls instead of sticking.
export function moveCircle(world, x, y, r, dx, dy) {
  let nx = x, ny = y;
  if (dx !== 0 && !circleBlocked(world, x + dx, y, r)) nx = x + dx;
  if (dy !== 0 && !circleBlocked(world, nx, y + dy, r)) ny = y + dy;
  return { x: nx, y: ny };
}

class MinHeap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(node) {
    const a = this.a;
    a.push(node);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = i * 2 + 2;
        let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

export function nearestWalkable(world, tx, ty, maxR = 8) {
  if (world.walkableTile(tx, ty)) return { x: tx, y: ty };
  for (let r = 1; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        if (world.walkableTile(tx + dx, ty + dy)) return { x: tx + dx, y: ty + dy };
      }
    }
  }
  return null;
}

export function findPath(world, sx, sy, tx, ty, maxNodes = 6000) {
  const w = world.w;
  if (!world.walkableTile(sx, sy)) {
    const n = nearestWalkable(world, sx, sy);
    if (!n) return null;
    sx = n.x; sy = n.y;
  }
  let gx = tx, gy = ty;
  if (!world.walkableTile(gx, gy)) {
    const n = nearestWalkable(world, gx, gy);
    if (!n) return null;
    gx = n.x; gy = n.y;
  }
  const start = sy * w + sx;
  const goal = gy * w + gx;
  if (start === goal) return [];

  const size = world.w * world.h;
  const gScore = new Float32Array(size).fill(Infinity);
  const came = new Int32Array(size).fill(-1);
  const closed = new Uint8Array(size);
  const open = new MinHeap();
  const hcost = (x, y) => {
    const dx = Math.abs(x - gx), dy = Math.abs(y - gy);
    return (dx + dy) + (Math.SQRT2 - 2) * Math.min(dx, dy);
  };
  gScore[start] = 0;
  open.push({ i: start, x: sx, y: sy, f: hcost(sx, sy) });

  const dirs = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
  ];

  let expanded = 0;
  while (open.size > 0 && expanded < maxNodes) {
    const cur = open.pop();
    if (closed[cur.i]) continue;
    closed[cur.i] = 1;
    expanded++;
    if (cur.i === goal) {
      const path = [];
      let i = goal;
      while (i !== start && i !== -1) {
        path.push({ x: i % w, y: (i / w) | 0 });
        i = came[i];
      }
      path.reverse();
      return path;
    }
    for (const [dx, dy, cost] of dirs) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!world.walkableTile(nx, ny)) continue;
      if (dx !== 0 && dy !== 0) {
        if (world.solidTile(cur.x + dx, cur.y) || world.solidTile(cur.x, cur.y + dy)) continue;
      }
      const ni = ny * w + nx;
      if (closed[ni]) continue;
      const ng = gScore[cur.i] + cost;
      if (ng < gScore[ni]) {
        gScore[ni] = ng;
        came[ni] = cur.i;
        open.push({ i: ni, x: nx, y: ny, f: ng + hcost(nx, ny) });
      }
    }
  }
  return null;
}

// String pulling: keep only the waypoints needed to stay out of walls.
export function smoothPath(world, path) {
  if (!path || path.length < 3) return path;
  const out = [path[0]];
  let anchorIdx = 0;
  const centre = (n) => [(n.x + 0.5) * TS, (n.y + 0.5) * TS];
  for (let i = 2; i < path.length; i++) {
    const [ax, ay] = centre(path[anchorIdx]);
    const [bx, by] = centre(path[i]);
    if (!world.lineOfSight(ax, ay, bx, by)) {
      out.push(path[i - 1]);
      anchorIdx = i - 1;
    }
  }
  out.push(path[path.length - 1]);
  return out;
}
