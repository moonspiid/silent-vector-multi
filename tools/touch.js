const puppeteer = require('puppeteer-core');
const path = require('path');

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
    args: ['--no-sandbox', '--disable-gpu'],
    defaultViewport: { width: 412, height: 892, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('http://127.0.0.1:12000/', { waitUntil: 'networkidle0' });
  await sleep(500);

  check('portrait shows the rotate overlay', await page.evaluate(() => getComputedStyle(document.getElementById('rotateHint')).display === 'flex'));
  const rot = await page.evaluate(() => ({
    name: document.querySelector('#rotateHint .rotGame')?.textContent || '',
    art: !!document.querySelector('#rotateHint .rotArt'),
  }));
  check('rotate screen shows the game name and agent art', rot.name === 'SILENT VECTOR' && rot.art, JSON.stringify(rot));
  const rotGeo = await page.evaluate(() => {
    const a = document.querySelector('#rotateHint .artWrap').getBoundingClientRect();
    return {
      dx: Math.abs(a.x + a.width / 2 - innerWidth / 2),
      beacon: !!document.querySelector('#rotateHint .beacon'),
    };
  });
  check('rotate portrait is centered with its beacon light', rotGeo.dx < 2 && rotGeo.beacon, JSON.stringify(rotGeo));
  check('touch UI hidden on menus', await page.evaluate(() => document.getElementById('touchUI').classList.contains('hidden')));
  check('no load errors', errors.length === 0, errors.join(' | '));

  await page.setViewport({ width: 892, height: 412, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await sleep(500);
  check('landscape hides the rotate overlay', await page.evaluate(() => getComputedStyle(document.getElementById('rotateHint')).display === 'none'));

  await page.evaluate(() => {
    document.querySelectorAll('.screen').forEach((s) => s.classList.add('hidden'));
    window.__GAME__.start(0);
    window.__GAME__.player.hp = 500;
  });
  await sleep(400);
  check('touch UI shown while playing', await page.evaluate(() => !document.getElementById('touchUI').classList.contains('hidden')));
  const center = await page.evaluate(() => {
    const g = window.__GAME__;
    const z = g.renderer.zoom;
    return {
      dx: Math.abs((g.player.x - g.cam.x) * z - window.innerWidth / 2),
      dy: Math.abs((g.player.y - g.cam.y) * z - window.innerHeight / 2),
    };
  });
  check('player stays centered on screen', center.dx < 2 && center.dy < 2, JSON.stringify(center));
  check('mission panel collapsed on phone', await page.evaluate(() => document.getElementById('missionPanel').classList.contains('collapsed')));

  const start = await page.evaluate(() => ({ x: window.__GAME__.player.x, y: window.__GAME__.player.y, touch: !!window.__GAME__.touch }));

  const cdp = await page.createCDPSession();
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
  });

  const scr = await page.evaluate(() => {
    const g = window.__GAME__;
    const z = g.renderer.zoom || 1;
    return { x: (g.player.x - g.cam.x) * z, y: (g.player.y - g.cam.y) * z };
  });
  await touch('touchStart', scr.x + 220, scr.y);
  await sleep(80);
  await touch('touchEnd', 0, 0);
  await sleep(80);
  const tapAngle = await page.evaluate(() => window.__GAME__.player.angle);
  check('tapping the right side aims at that point', Math.abs(Math.atan2(Math.sin(tapAngle), Math.cos(tapAngle))) < 0.3, 'angle=' + tapAngle.toFixed(2));
  await sleep(600);
  const persistAngle = await page.evaluate(() => window.__GAME__.player.angle);
  check('aim stays put after release', Math.abs(Math.atan2(Math.sin(persistAngle), Math.cos(persistAngle))) < 0.3, 'angle=' + persistAngle.toFixed(2));

  const autoPicked = await page.evaluate(() => {
    const g = window.__GAME__;
    const p = g.player;
    const gd = g.guards[0];
    gd.x = p.x + 140; gd.y = p.y; gd.dead = false; gd.hp = 999; gd.detect = 0;
    return g.pickAutoTarget(0) === gd;
  });
  check('auto-target picks the guard in front', autoPicked);

  const fireRect = await page.evaluate(() => {
    const b = document.getElementById('tFire').getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  });
  await touch('touchStart', fireRect.x, fireRect.y);
  await sleep(280);
  const locked = await page.evaluate(() => {
    const g = window.__GAME__;
    return { angle: g.player.angle, target: g.autoTarget === g.guards[0] };
  });
  await touch('touchEnd', 0, 0);
  await sleep(120);
  check('firing auto-aims at the guard', locked.target && Math.abs(Math.atan2(Math.sin(locked.angle), Math.cos(locked.angle))) < 0.35, JSON.stringify(locked));

  // left stick drag upwards
  await touch('touchStart', 160, 300);
  for (let i = 0; i < 12; i++) { await touch('touchMove', 160, 300 - i * 8); await sleep(40); }
  await sleep(500);
  await touch('touchEnd', 0, 0);
  await sleep(150);
  const moved = await page.evaluate(() => ({ x: window.__GAME__.player.x, y: window.__GAME__.player.y }));
  check('left stick moves the player', Math.hypot(moved.x - start.x, moved.y - start.y) > 25, JSON.stringify({ start, moved }));

  const stanceBefore = await page.evaluate(() => document.getElementById('stancePanel').dataset.stance);
  const crouchRect = await page.evaluate(() => {
    const b = document.getElementById('tCrouch').getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  });
  await touch('touchStart', crouchRect.x, crouchRect.y);
  await sleep(90);
  await touch('touchEnd', 0, 0);
  await sleep(350);
  const stanceAfter = await page.evaluate(() => ({
    s: document.getElementById('stancePanel').dataset.stance,
    t: document.getElementById('stanceLabel').textContent,
    crouch: window.__GAME__.player.crouching,
  }));
  await touch('touchStart', crouchRect.x, crouchRect.y);
  await sleep(90);
  await touch('touchEnd', 0, 0);
  await sleep(200);
  check('crouch button flips the stance panel', stanceBefore !== 'crouched' && stanceAfter.s === 'crouched' && stanceAfter.t === 'CROUCHED' && stanceAfter.crouch, JSON.stringify({ stanceBefore, stanceAfter }));

  // walking turns the body toward the walk direction once the aim finger is up
  await page.evaluate(() => { window.__GAME__.player.angle = Math.PI; });
  await touch('touchStart', 160, 300);
  for (let i = 0; i < 10; i++) { await touch('touchMove', 160 + i * 8, 300); await sleep(40); }
  await sleep(300);
  const face = await page.evaluate(() => window.__GAME__.player.angle);
  await touch('touchEnd', 0, 0);
  await sleep(120);
  check('player faces the walk direction', Math.abs(Math.atan2(Math.sin(face), Math.cos(face))) < 0.35, 'angle=' + face.toFixed(2));

  // right stick aims + fires
  const shotsBefore = await page.evaluate(() => window.__GAME__.stats.shots);
  await touch('touchStart', 700, 300);
  for (let i = 0; i < 8; i++) { await touch('touchMove', 700 + i * 8, 300); await sleep(50); }
  await sleep(500);
  await touch('touchEnd', 0, 0);
  await sleep(150);
  const shotsAfter = await page.evaluate(() => window.__GAME__.stats.shots);
  check('right stick fires', shotsAfter > shotsBefore, `${shotsBefore} -> ${shotsAfter}`);

  const fireBtn = await page.evaluate(() => {
    const b = document.getElementById('tFire').getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  });
  const shotsBtnBefore = await page.evaluate(() => window.__GAME__.stats.shots);
  await touch('touchStart', fireBtn.x, fireBtn.y);
  await sleep(400);
  await touch('touchEnd', 0, 0);
  await sleep(120);
  const shotsBtnAfter = await page.evaluate(() => window.__GAME__.stats.shots);
  check('FIRE button fires', shotsBtnAfter > shotsBtnBefore, `${shotsBtnBefore} -> ${shotsBtnAfter}`);

  // interact button holds E
  const btn = await page.evaluate(() => {
    const b = document.getElementById('tInteract').getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  });
  await touch('touchStart', btn.x, btn.y);
  await sleep(200);
  const held = await page.evaluate(() => window.__GAME__.keys.has('KeyE'));
  await touch('touchEnd', 0, 0);
  await sleep(200);
  const released = await page.evaluate(() => window.__GAME__.keys.has('KeyE'));
  check('ACTION button holds E', held === true && released === false, JSON.stringify({ held, released }));

  await page.setViewport({ width: 412, height: 892, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await sleep(500);
  const rotated = await page.evaluate(() => ({
    state: window.__GAME__.state,
    overlay: getComputedStyle(document.getElementById('rotateHint')).display,
  }));
  check('portrait pauses the game and blocks play', rotated.state === 'paused' && rotated.overlay === 'flex', JSON.stringify(rotated));
  await page.setViewport({ width: 892, height: 412, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await sleep(500);
  const back = await page.evaluate(() => ({
    state: window.__GAME__.state,
    overlay: getComputedStyle(document.getElementById('rotateHint')).display,
  }));
  check('landscape resumes the game', back.state === 'playing' && back.overlay === 'none', JSON.stringify(back));

  const fits = await page.evaluate(() => {
    const out = {};
    const show = (id) => {
      document.querySelectorAll('.screen').forEach((s) => s.classList.add('hidden'));
      const el = document.getElementById(id);
      el.classList.remove('hidden');
      const over = el.scrollHeight - el.clientHeight;
      el.classList.add('hidden');
      return over;
    };
    out.help = show('screenHelp');
    out.brief = show('screenBrief');
    out.titleBeacon = !!document.querySelector('#screenTitle .beacon');
    document.getElementById('hud').classList.remove('hidden');
    return out;
  });
  check('menus fit the phone without scrolling', fits.help <= 0 && fits.brief <= 0, JSON.stringify(fits));
  check('title portrait has its beacon light', fits.titleBeacon);

  const miniTap = await page.evaluate(() => {
    const r = document.getElementById('minimap').getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: Math.round(r.width), round: getComputedStyle(document.getElementById('minimap')).borderRadius };
  });
  await page.touchscreen.tap(miniTap.x, miniTap.y);
  await sleep(350);
  const mapState = await page.evaluate(() => ({
    open: window.__GAME__.mapOpen,
    visible: !document.getElementById('mapOverlay').classList.contains('hidden'),
    fits: (() => { const r = document.getElementById('mapPanel').getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight + 1 && r.left >= 0 && r.right <= window.innerWidth + 1; })(),
  }));
  check('tapping the minimap opens the map', (miniTap.round === '0px' || miniTap.round === '') && mapState.open && mapState.visible,
    `size=${miniTap.w} radius=${miniTap.round}`);
  check('the map panel fits the phone', mapState.fits);
  await page.screenshot({ path: path.join(__dirname, 'shots', 'touch-map.png') });
  await page.evaluate(() => window.__GAME__.toggleMap());
  await sleep(200);

  await page.screenshot({ path: path.join(__dirname, 'shots', 'touch.png') });
  check('no runtime errors', errors.length === 0, errors.join(' | '));

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) process.exitCode = 1;
})().catch((e) => { console.error('CHECK CRASH', e); process.exit(1); });
