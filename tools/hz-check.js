// The simulation runs at 60 Hz. A 120 Hz screen should still see motion on
// every frame, so the renderer draws between the last two steps.
const puppeteer = require('puppeteer-core');

const URL = process.env.GAME_URL || 'http://127.0.0.1:12021/';
const STEP = 1 / 60;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ARGS = ['--no-sandbox', '--disable-gpu', '--mute-audio', '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'];

let failed = 0;
const check = (name, ok, info = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? ` — ${info}` : ''}`);
  if (!ok) failed++;
};

(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ARGS });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720 });
  await page.setCacheEnabled(false);
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__GAME__, { polling: 200 });
  await sleep(500);
  await page.click('.missionCard');
  await sleep(300);
  await page.click('[data-action="deploy"]');
  await page.waitForFunction(() => window.__GAME__.state === 'playing', { polling: 100 });
  await sleep(800);

  // record the position the renderer actually uses
  await page.evaluate(() => {
    const g = window.__GAME__;
    window.__DRAWN__ = [];
    const orig = g.renderer.drawAgent.bind(g.renderer);
    g.renderer.drawAgent = (ctx, game, p, ...rest) => {
      if (p === game.player) window.__DRAWN__.push(Math.round(p.x * 100) / 100);
      return orig(ctx, game, p, ...rest);
    };
  });

  const half = await page.evaluate(() => {
    const g = window.__GAME__;
    const p = g.player;
    const simX = p.x;
    p.x0 = simX - 40;
    p.y0 = p.y;
    p.a0 = p.angle;
    window.__DRAWN__.length = 0;
    g.renderer.render(g, 0.5);
    return { drawn: window.__DRAWN__[0], simX, after: p.x };
  });
  check('half way between two steps is drawn half way',
    Math.abs(half.drawn - (half.simX - 20)) < 0.6, `${half.drawn} vs ${half.simX - 20}`);
  check('the real position is put back after the draw', half.after === half.simX, `${half.after} vs ${half.simX}`);

  const plumbed = await page.evaluate(() => {
    const g = window.__GAME__;
    const p = g.player;
    const simX = p.x;
    p.x0 = simX - 40;
    p.y0 = p.y;
    p.a0 = p.angle;
    g.acc = 1 / 120; // half a step of leftover time
    window.__DRAWN__.length = 0;
    g.frame(0);
    return { drawn: window.__DRAWN__[0], simX };
  });
  check('the frame loop passes the leftover time to the renderer',
    Math.abs(plumbed.drawn - (plumbed.simX - 20)) < 0.6, `${plumbed.drawn} vs ${plumbed.simX - 20}`);

  // drive the real loop by hand at 120 Hz: every frame should show new motion
  const smooth = await page.evaluate(() => {
    const g = window.__GAME__;
    const real = g.frame.bind(g);
    g.frame = () => {}; // silence the rAF loop, we own the clock now
    window.__DRAWN__.length = 0;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD' }));
    for (let i = 0; i < 240; i++) real(1 / 120);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyD' }));
    const drawn = window.__DRAWN__.slice();
    const distinct = new Set(drawn).size;
    return { frames: drawn.length, distinct, first: drawn[0], last: drawn[drawn.length - 1] };
  });
  check('a 120 Hz clock draws 240 frames for 120 steps',
    smooth.frames >= 240 && smooth.distinct > 180,
    `${smooth.frames} frames, ${smooth.distinct} distinct positions, ${smooth.first} -> ${smooth.last}`);

  console.log(`\n${failed === 0 ? 'all checks passed' : `${failed} check(s) failed`}`);
  await browser.close();
  process.exit(failed === 0 ? 0 : 1);
})();
