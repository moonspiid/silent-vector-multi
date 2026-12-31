// Loads every operation, deploys into it and checks the world boots with the
// right objective count and its own music track.
const puppeteer = require('puppeteer-core');

const URL = process.env.GAME_URL || 'http://127.0.0.1:12000/';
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
    args: ['--no-sandbox', '--disable-gpu'],
    defaultViewport: { width: 1280, height: 800 },
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(URL + '?unlock', { waitUntil: 'networkidle0' });
  await sleep(400);
  const levels = await page.evaluate(() => window.__GAME__.constructor ? window.__LEVELS__ : null).catch(() => null);

  const levelInfo = await page.evaluate(async () => {
    const mod = await import('./js/levels.js');
    return mod.LEVELS.map((l) => ({
      name: l.name, code: l.code, w: l.w, h: l.h,
      objectives: l.objectives.length, guards: l.guards.length, id: l.id,
    }));
  });

  const cards = await page.evaluate(() => document.querySelectorAll('.missionCard').length);
  check('six operation cards', cards === 6, 'count=' + cards);

  let prevGuards = 0;
  for (let i = 0; i < levelInfo.length; i++) {
    const lv = levelInfo[i];
    if (i > 0) {
      await page.reload({ waitUntil: 'networkidle0' });
      await sleep(300);
    }
    await page.goto(URL + '?unlock', { waitUntil: 'networkidle0' });
    await sleep(300);
    await page.evaluate((idx) => document.querySelectorAll('.missionCard')[idx].click(), i);
    await sleep(200);
    const briefName = await page.evaluate(() => document.getElementById('screenBrief').innerText.split('\n')[0]);
    await page.evaluate(() => document.querySelector('[data-action="deploy"]').click());
    await sleep(900);
    const info = await page.evaluate(() => {
      const g = window.__GAME__;
      return {
        state: g.state,
        objectives: g.objectives.length,
        guards: g.guards.length,
        w: g.world.w,
        h: g.world.h,
        name: g.el.missionName.textContent,
        track: g.sound.musicEl.src,
        musicOn: !!g.sound.music,
        startSolid: g.world.solidAt(g.player.x, g.player.y),
        objSolid: g.objectives.filter((o) => g.world.solidAt(o.x, o.y)).length,
        badGuards: g.guards.filter((gd) => g.world.solidAt(gd.x, gd.y)).length,
      };
    });
    const expectedTrack = i === 0 ? 'mission.mp3' : 'stage' + (i + 1) + '.mp3';
    check(`${lv.code} loads`, info.state === 'playing' && info.w === lv.w && info.h === lv.h, JSON.stringify({ state: info.state, w: info.w, h: info.h }));
    check(`${lv.code} objectives`, info.objectives === lv.objectives, `${info.objectives}/${lv.objectives}`);
    const expectedGuards = lv.guards + i * 6;
    check(`${lv.code} guards`, info.guards === expectedGuards, `${info.guards}/${expectedGuards}`);
    if (i > 0) check(`${lv.code} adds a garrison over the previous stage`, info.guards > prevGuards, `${prevGuards} -> ${info.guards}`);
    prevGuards = info.guards;
    check(`${lv.code} name on HUD`, info.name === lv.name, info.name);
    check(`${lv.code} player not inside a wall`, !info.startSolid);
    check(`${lv.code} soldiers stand on open floor`, info.badGuards === 0, 'bad=' + info.badGuards);
    check(`${lv.code} objectives stand on open floor`, info.objSolid === 0, 'solid=' + info.objSolid);
    check(`${lv.code} music track`, info.track.endsWith(expectedTrack) && info.musicOn, info.track.split('/').pop());
  }
  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
