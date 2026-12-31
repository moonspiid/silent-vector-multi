const puppeteer = require('puppeteer-core');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const URL = process.env.GAME_URL || 'http://127.0.0.1:12000/';
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/chromium',
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--window-size=1440,900'],
    defaultViewport: { width: 1440, height: 900 },
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(URL, { waitUntil: 'networkidle0' });
  await sleep(400);
  check('page loads without errors', errors.length === 0, errors.join(' | '));

  const titleVisible = await page.evaluate(() => !document.getElementById('screenTitle').classList.contains('hidden'));
  check('title screen visible', titleVisible);
  const cardCount = await page.evaluate(() => document.querySelectorAll('.missionCard').length);
  check('mission cards rendered', cardCount === 6, 'count=' + cardCount);

  await page.evaluate(() => document.querySelectorAll('.missionCard')[0].click());
  await sleep(150);
  check('briefing opens', await page.evaluate(() => !document.getElementById('screenBrief').classList.contains('hidden')));
  await page.evaluate(() => document.querySelector('[data-action="deploy"]').click());
  await sleep(900);
  check('mission starts', (await page.evaluate(() => window.__GAME__.state)) === 'playing');

  const info = await page.evaluate(() => {
    const g = window.__GAME__;
    return {
      guards: g.guards.length, objectives: g.objectives.length,
      w: g.world.w, h: g.world.h, px: g.player.x, py: g.player.y,
      hud: !document.getElementById('hud').classList.contains('hidden'),
    };
  });
  check('level 1 loaded', info.guards === 9 && info.objectives === 2 && info.w === 52, JSON.stringify(info));
  check('hud visible', info.hud);

  const panel = await page.evaluate(() => {
    const p = document.getElementById('missionPanel');
    const before = p.classList.contains('collapsed');
    document.getElementById('missionHeader').click();
    const after = p.classList.contains('collapsed');
    document.getElementById('missionHeader').click();
    return { before, after, back: p.classList.contains('collapsed') };
  });
  check('objectives panel collapses and expands', panel.before === false && panel.after === true && panel.back === false, JSON.stringify(panel));
  await page.screenshot({ path: path.join(SHOTS, 'play-1.png') });

  await page.keyboard.down('w');
  await sleep(600);
  await page.keyboard.up('w');
  await sleep(120);
  const moved = await page.evaluate(() => ({ x: window.__GAME__.player.x, y: window.__GAME__.player.y }));
  check('player moves with W', Math.hypot(moved.x - info.px, moved.y - info.py) > 30, 'dist=' + Math.hypot(moved.x - info.px, moved.y - info.py).toFixed(1));

  const before = await page.evaluate(() => ({ mag: window.__GAME__.player.weapon().mag, shots: window.__GAME__.stats.shots }));
  await page.mouse.move(900, 400);
  await page.mouse.down();
  await sleep(400);
  await page.mouse.up();
  await sleep(100);
  const after = await page.evaluate(() => ({ mag: window.__GAME__.player.weapon().mag, shots: window.__GAME__.stats.shots }));
  check('weapon fires', after.shots > before.shots && after.mag < before.mag, JSON.stringify({ before, after }));

  await page.evaluate(() => window.__GAME__.player.startReload(window.__GAME__));
  await sleep(1500);
  const reloaded = await page.evaluate(() => ({ mag: window.__GAME__.player.weapon().mag }));
  check('reload refills magazine', reloaded.mag === 12, JSON.stringify(reloaded));

  await page.evaluate(() => {
    const g = window.__GAME__;
    g.player.hp = 100;
    g.guards.forEach((gd) => { gd.dead = true; gd.state = 'dead'; });
    const o = g.objectives[1];
    g.player.x = o.x; g.player.y = o.y - 40;
  });
  await page.keyboard.down('e');
  await sleep(4200);
  await page.keyboard.up('e');
  const objAfter = await page.evaluate(() => {
    const g = window.__GAME__;
    return { done: g.objectives[1].done, p: +g.objectives[1].progress.toFixed(2), alldone: g.objectives.every((o) => o.done) };
  });
  check('objective completes by holding E', objAfter.done === true, JSON.stringify(objAfter));
  await page.screenshot({ path: path.join(SHOTS, 'objective.png') });

  await page.evaluate(() => { window.__GAME__.start(0); });
  await sleep(300);
  const knife = await page.evaluate(() => {
    const g = window.__GAME__;
    const gd = g.guards[2];
    g.player.x = gd.x - 30; g.player.y = gd.y;
    g.player.wi = 0;
    g.player.angle = Math.atan2(gd.y - g.player.y, gd.x - g.player.x);
    const before = gd.dead;
    g.player.tryFire(g);
    return { before, after: gd.dead, takedowns: g.stats.takedowns };
  });
  check('knife takedown works', knife.after === true && knife.takedowns === 1, JSON.stringify(knife));

  await page.keyboard.press('Escape');
  await sleep(200);
  const paused = await page.evaluate(() => ({ state: window.__GAME__.state, screen: !document.getElementById('screenPause').classList.contains('hidden') }));
  await page.keyboard.press('Escape');
  await sleep(200);
  const resumed = await page.evaluate(() => window.__GAME__.state);
  check('escape pauses and resumes', paused.state === 'paused' && paused.screen && resumed === 'playing', JSON.stringify({ paused, resumed }));

  const head = await page.evaluate(() => {
    const g = window.__GAME__;
    const read = (a) => {
      g.player.angle = a;
      return Math.round(g.compassHeading());
    };
    return { n: read(-Math.PI / 2), e: read(0), s: read(Math.PI / 2), o: read(Math.PI) };
  });
  check('compass heading N/E/S/O', head.n === 0 && head.e === 90 && head.s === 180 && head.o === 270, JSON.stringify(head));

  await page.evaluate(() => { window.__GAME__.start(0); });
  await sleep(300);
  await page.evaluate(() => {
    const g = window.__GAME__;
    g.player.hp = 500;
    const gd = g.guards.find((x) => x.state === 'patrol');
    const a = gd.angle;
    g.player.x = gd.x + Math.cos(a) * 100;
    g.player.y = gd.y + Math.sin(a) * 100;
  });
  await sleep(1600);
  const guardAfter = await page.evaluate(() => {
    const g = window.__GAME__;
    return {
      alerted: g.guards.filter((x) => x.state === 'alert' && !x.dead).length,
      alarms: g.stats.alarms,
      hp: Math.round(g.player.hp),
      banner: document.getElementById('alertBanner').classList.contains('on'),
    };
  });
  check('guard detects player and raises alarm', guardAfter.alerted > 0 && guardAfter.alarms > 0, JSON.stringify(guardAfter));
  check('guard fire damages player', guardAfter.hp < 500, 'hp=' + guardAfter.hp);
  await page.screenshot({ path: path.join(SHOTS, 'play-alert.png') });

  await page.evaluate(() => { window.__GAME__.start(0); });
  await sleep(200);
  await page.evaluate(() => {
    const g = window.__GAME__;
    g.objectives.forEach((o) => { o.done = true; });
    g.extractionActive = true;
    const z = g.extraction;
    g.player.x = z.x + z.w / 2;
    g.player.y = z.y + z.h / 2;
  });
  await sleep(400);
  const win = await page.evaluate(() => ({ state: window.__GAME__.state, screen: !document.getElementById('screenWin').classList.contains('hidden') }));
  check('extraction wins the mission', win.state === 'won' && win.screen, JSON.stringify(win));

  await page.evaluate(() => document.querySelector('[data-action="next"]').click());
  await sleep(250);
  const brief2 = await page.evaluate(() => ({
    visible: !document.getElementById('screenBrief').classList.contains('hidden'),
    name: document.getElementById('briefName').textContent,
  }));
  check('next opens briefing for mission 2', brief2.visible && brief2.name.includes('RADAR'), JSON.stringify(brief2));
  await page.evaluate(() => document.querySelector('[data-action="deploy"]').click());
  await sleep(500);
  const lvl2 = await page.evaluate(() => ({ idx: window.__GAME__.levelIndex, state: window.__GAME__.state }));
  check('mission 2 deploys', lvl2.idx === 1 && lvl2.state === 'playing', JSON.stringify(lvl2));
  await page.screenshot({ path: path.join(SHOTS, 'play-2.png') });

  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(400);
  const unlock = await page.evaluate(() => !document.querySelectorAll('.missionCard')[1].classList.contains('locked'));
  check('progress unlocks mission 2 after reload', unlock === true);
  await page.evaluate(() => {
    document.querySelectorAll('.screen').forEach((s) => s.classList.add('hidden'));
  });

  const conn = await page.evaluate(() => {
    const g = window.__GAME__;
    const out = [];
    const TS = 40;
    for (let li = 0; li < 3; li++) {
      g.start(li);
      const w = g.world;
      const startX = Math.floor(g.player.x / TS), startY = Math.floor(g.player.y / TS);
      const seen = new Set();
      const q = [[startX, startY]];
      seen.add(startX + ',' + startY);
      while (q.length) {
        const [x, y] = q.shift();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = (x + dx) + ',' + (y + dy);
          if (seen.has(k)) continue;
          if (!w.walkableTile(x + dx, y + dy)) continue;
          seen.add(k);
          q.push([x + dx, y + dy]);
        }
      }
      const targets = g.objectives.map((o) => ({ label: o.label, x: Math.floor(o.x / TS), y: Math.floor(o.y / TS) }));
      const z = g.extraction;
      targets.push({ label: 'extraction', x: Math.floor((z.x + z.w / 2) / TS), y: Math.floor((z.y + z.h / 2) / TS) });
      const unreachable = targets.filter((t) => !seen.has(t.x + ',' + t.y));
      const badGuards = g.guards.filter((gd) => {
        if (gd.patrol) return gd.patrol.some((n) => !w.walkableTile(n.x, n.y));
        return !w.walkableTile(Math.floor(gd.x / TS), Math.floor(gd.y / TS));
      }).length;
      const badSpot = g.pickups.filter((pk) => !w.walkableTile(Math.floor(pk.x / TS), Math.floor(pk.y / TS))).length;
      out.push({ level: li + 1, reachable: seen.size, unreachable: unreachable.length, badGuards, badSpot, guards: g.guards.length });
    }
    return out;
  });
  conn.forEach((c) => check(`level ${c.level} reachable + guards placed`, c.unreachable === 0 && c.badGuards === 0 && c.badSpot === 0, JSON.stringify(c)));

  await page.evaluate(() => { window.__GAME__.overview = true; });
  for (let li = 0; li < 3; li++) {
    await page.evaluate((i) => { window.__GAME__.start(i); }, li);
    await sleep(400);
    await page.screenshot({ path: path.join(SHOTS, `overview-${li + 1}.png`) });
  }
  await page.evaluate(() => { window.__GAME__.overview = false; });

  await page.evaluate(() => {
    document.querySelectorAll('.screen').forEach((s) => s.classList.add('hidden'));
    window.__GAME__.start(0);
  });
  await sleep(300);
  const fpsIdle = await page.evaluate(() => new Promise((resolve) => {
    let frames = 0;
    const t0 = performance.now();
    function tick() { frames++; if (performance.now() - t0 > 1000) resolve(frames); else requestAnimationFrame(tick); }
    requestAnimationFrame(tick);
  }));
  check('renders above 45 fps while playing', fpsIdle >= 45, 'fps=' + fpsIdle);

  await page.evaluate(() => {
    const g = window.__GAME__;
    g.player.hp = 500;
    g.guards.forEach((gd) => { gd.detect = 1; gd.enterAlert(g); });
  });
  await page.keyboard.down('d');
  await sleep(1500);
  await page.keyboard.up('d');
  const fpsCombat = await page.evaluate(() => new Promise((resolve) => {
    let frames = 0;
    const t0 = performance.now();
    function tick() { frames++; if (performance.now() - t0 > 1000) resolve(frames); else requestAnimationFrame(tick); }
    requestAnimationFrame(tick);
  }));
  check('renders above 40 fps in combat', fpsCombat >= 40, 'fps=' + fpsCombat);

  const miniShape = await page.evaluate(() => {
    const s = getComputedStyle(document.getElementById('minimap'));
    return { radius: s.borderRadius, w: parseFloat(s.width), h: parseFloat(s.height) };
  });
  check('minimap is a rectangle', (miniShape.radius === '0px' || miniShape.radius === '') && miniShape.w > miniShape.h,
    `${miniShape.w}x${miniShape.h} r=${miniShape.radius}`);

  await page.click('#minimapWrap');
  await sleep(300);
  const mapOpen = await page.evaluate(() => {
    const c = document.getElementById('bigmap');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let lit = 0;
    for (let i = 0; i < d.length; i += 4 * 89) if (d[i] + d[i + 1] + d[i + 2] > 40) lit++;
    return {
      open: window.__GAME__.mapOpen,
      visible: !document.getElementById('mapOverlay').classList.contains('hidden'),
      title: document.getElementById('mapTitle').textContent,
      lit,
      frozen: window.__GAME__.time,
    };
  });
  check('clicking the minimap opens the big map', mapOpen.open && mapOpen.visible && mapOpen.lit > 500,
    `painted=${mapOpen.lit} title=${mapOpen.title}`);
  await sleep(400);
  const frozen = await page.evaluate(() => window.__GAME__.time);
  check('the run is frozen while the map is open', Math.abs(frozen - mapOpen.frozen) < 0.001,
    `dt=${(frozen - mapOpen.frozen).toFixed(3)}`);

  await page.keyboard.press('Escape');
  await sleep(250);
  check('Esc closes the big map and resumes', await page.evaluate(() =>
    !window.__GAME__.mapOpen && document.getElementById('mapOverlay').classList.contains('hidden')));

  await page.keyboard.press('KeyT');
  await sleep(250);
  const viaKey = await page.evaluate(() => window.__GAME__.mapOpen);
  await page.click('#mapClose');
  await sleep(250);
  check('T toggles the map and CLOSE dismisses it', viaKey && await page.evaluate(() =>
    !window.__GAME__.mapOpen && document.getElementById('mapOverlay').classList.contains('hidden')));

  await page.evaluate(() => {
    const g = window.__GAME__;
    g.update = () => {};
    g.step = () => {};
    g.particles.length = 0;
    g.bullets.length = 0;
    g.player.angle = 0;
  });
  const weaponClip = { x: 720 - 70, y: 450 - 50, width: 140, height: 100 };
  const weaponShot = async (i) => {
    await page.evaluate((idx) => { window.__GAME__.player.wi = idx; }, i);
    await sleep(200);
    const buf = await page.screenshot({ clip: weaponClip });
    return crypto.createHash('sha1').update(buf).digest('hex').slice(0, 10);
  };
  const same = await weaponShot(1);
  const repeat = await weaponShot(1);
  const knifeShot = await weaponShot(0);
  const smgShot = await weaponShot(2);
  check('the agent draws a different gun per weapon',
    same === repeat && new Set([repeat, knifeShot, smgShot]).size === 3,
    `still=${same === repeat} knife=${knifeShot} smg=${smgShot}`);

  check('no runtime errors after play', errors.length === 0, errors.join(' | '));

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) process.exitCode = 1;
})().catch((e) => {
  console.error('CHECK CRASH', e);
  process.exit(1);
});
