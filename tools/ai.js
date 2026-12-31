const puppeteer = require('puppeteer-core');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/chromium',
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--window-size=1440,900'],
    defaultViewport: { width: 1440, height: 900 },
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('http://127.0.0.1:12000/', { waitUntil: 'networkidle0' });
  await sleep(300);
  await page.evaluate(() => {
    document.querySelectorAll('.screen').forEach((s) => s.classList.add('hidden'));
    window.__GAME__.start(0);
  });
  await sleep(200);

  // noise radius routing
  const noise = await page.evaluate(() => {
    const g = window.__GAME__;
    const gd = g.guards[0];
    const reset = () => g.guards.forEach((x) => { x.state = x.patrol ? 'patrol' : 'idle'; x.detect = 0; x.moveGoal = null; x.route = null; });
    reset();
    g.makeNoise(gd.x, gd.y, 120, 'shot');
    const near = gd.state;
    reset();
    g.makeNoise(gd.x + 400, gd.y, 120, 'shot');
    const far = gd.state;
    return { near, far };
  });
  check('noise only affects guards inside radius', noise.near === 'search' && noise.far !== 'search', JSON.stringify(noise));

  // alert propagation
  const prop = await page.evaluate(() => {
    const g = window.__GAME__;
    g.guards.forEach((x) => { x.state = x.patrol ? 'patrol' : 'idle'; x.detect = 0; x.moveGoal = null; x.route = null; });
    const src = g.guards[0];
    let best = null;
    for (const x of g.guards) {
      if (x === src || x.dead) continue;
      const d = Math.hypot(x.x - src.x, x.y - src.y);
      if (!best || d < best.d) best = { g: x, d };
    }
    g.alertGuard(src);
    return { src: src.state, other: best.g.state, d: Math.round(best.d), alarms: g.stats.alarms };
  });
  check('alert propagates to nearby guards', prop.src === 'alert' && prop.other !== 'patrol' && prop.other !== 'idle', JSON.stringify(prop));

  // chase pathfinding: guard moves toward a player hidden inside a building
  await page.evaluate(() => {
    const g = window.__GAME__;
    g.start(0);
    g.player.hp = 1000;
  });
  const chase = await page.evaluate(() => {
    const g = window.__GAME__;
    const gd = g.guards[0];
    gd.enterAlert(g);
    // player inside the barracks, behind walls
    g.player.x = 10.5 * 40;
    g.player.y = 9.5 * 40;
    gd.lastSeen = { x: g.player.x, y: g.player.y };
    gd.moveGoal = null;
    return { d0: Math.round(Math.hypot(gd.x - g.player.x, gd.y - g.player.y)) };
  });
  await sleep(3500);
  const chase2 = await page.evaluate(() => {
    const g = window.__GAME__;
    const gd = g.guards[0];
    const p = g.player;
    const inside = g.guards.some((x) => !x.dead && g.world.solidAt(x.x, x.y));
    return {
      d1: Math.round(Math.hypot(gd.x - p.x, gd.y - p.y)),
      state: gd.state,
      inside,
    };
  });
  check('alerted guard closes in around walls', chase2.d1 < chase.d0 - 60, JSON.stringify({ chase, chase2 }));
  check('no guard walks inside a wall', chase2.inside === false, JSON.stringify(chase2));

  // guards give up and search/patrol again after losing the player
  await page.evaluate(() => {
    const g = window.__GAME__;
    g.player.dead = false;
    g.player.x = 3.5 * 40; g.player.y = 30.5 * 40;
    g.guards[0].state = 'alert';
    g.guards[0].alertT = 5.55;
    g.guards[0].lastSeen = { x: 10.5 * 40, y: 9.5 * 40 };
  });
  await sleep(800);
  const giveUp = await page.evaluate(() => {
    const gd = window.__GAME__.guards[0];
    return { state: gd.state, alertT: +gd.alertT.toFixed(1) };
  });
  check('guard switches to search after losing the player', giveUp.state === 'search', JSON.stringify(giveUp));

  // A* path validity across every level
  const paths = await page.evaluate(async () => {
    const { findPath } = await import('./js/world.js');
    const g = window.__GAME__;
    const out = [];
    const TS = 40;
    for (let li = 0; li < 3; li++) {
      g.start(li);
      const w = g.world;
      const z = g.extraction;
      const sx = Math.floor(g.player.x / TS), sy = Math.floor(g.player.y / TS);
      const tx = Math.floor(z.x / TS), ty = Math.floor(z.y / TS);
      const path = findPath(w, sx, sy, tx, ty);
      let bad = 0;
      if (!path) bad = -1;
      else for (const n of path) if (!w.walkableTile(n.x, n.y)) bad++;
      out.push({ level: li + 1, nodes: path ? path.length : 0, bad });
    }
    return out;
  });
  paths.forEach((p) => check(`A* path to extraction level ${p.level}`, p.nodes > 0 && p.bad === 0, JSON.stringify(p)));

  // full route with real circle collision (player radius), guards disabled
  const route = await page.evaluate(async () => {
    const { findPath, smoothPath, moveCircle, TS } = await import('./js/world.js');
    const g = window.__GAME__;
    const out = [];
    for (let li = 0; li < 3; li++) {
      g.start(li);
      const w = g.world;
      const z = g.extraction;
      const pts = [
        { x: g.player.x, y: g.player.y },
        ...g.objectives.map((o) => ({ x: o.x, y: o.y })),
        { x: z.x + z.w / 2, y: z.y + z.h / 2 },
      ];
      let px = pts[0].x, py = pts[0].y, stuck = false;
      for (let i = 1; i < pts.length && !stuck; i++) {
        const path = findPath(w, Math.floor(px / TS), Math.floor(py / TS), Math.floor(pts[i].x / TS), Math.floor(pts[i].y / TS));
        if (!path) { stuck = true; break; }
        const sp = smoothPath(w, path);
        for (const n of sp) {
          const tx = (n.x + 0.5) * TS, ty = (n.y + 0.5) * TS;
          for (let k = 0; k < 500; k++) {
            const dx = tx - px, dy = ty - py;
            const d = Math.hypot(dx, dy);
            if (d < 6) break;
            const step = Math.min(4, d);
            const res = moveCircle(w, px, py, 11, (dx / d) * step, (dy / d) * step);
            if (Math.hypot(res.x - px, res.y - py) < 0.1) { stuck = true; break; }
            px = res.x; py = res.y;
          }
          if (stuck) break;
        }
      }
      out.push({ level: li + 1, stuck, end: { x: Math.round(px), y: Math.round(py) } });
    }
    return out;
  });
  route.forEach((r) => check(`level ${r.level} walkable end to end`, r.stuck === false, JSON.stringify(r)));

  check('no runtime errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) process.exitCode = 1;
})().catch((e) => { console.error('CHECK CRASH', e); process.exit(1); });
