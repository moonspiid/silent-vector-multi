const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');

const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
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
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('http://127.0.0.1:12000/', { waitUntil: 'networkidle0' });
  await sleep(300);
  await page.screenshot({ path: path.join(SHOTS, 'menu.png') });

  await page.evaluate(() => {
    document.querySelectorAll('.screen').forEach((s) => s.classList.add('hidden'));
    window.__GAME__.start(0);
  });
  await sleep(500);
  await page.screenshot({ path: path.join(SHOTS, 'game-1-start.png') });

  // walk to a spot with guards in view, no alert
  await page.evaluate(() => {
    const g = window.__GAME__;
    g.player.x = 24.5 * 40; g.player.y = 15.5 * 40;
    g.player.angle = 0;
    g.mouse.x = 1100; g.mouse.y = 380;
    g.world.lineOfSight = () => false;
  });
  await sleep(700);
  await page.screenshot({ path: path.join(SHOTS, 'game-1-guards.png') });

  await page.evaluate(() => { window.__GAME__.start(1); });
  await sleep(500);
  await page.evaluate(() => {
    const g = window.__GAME__;
    g.player.x = 31 * 40; g.player.y = 24 * 40;
    g.world.lineOfSight = () => false;
  });
  await sleep(700);
  await page.screenshot({ path: path.join(SHOTS, 'game-2.png') });

  await page.evaluate(() => { window.__GAME__.start(2); });
  await sleep(500);
  await page.evaluate(() => {
    const g = window.__GAME__;
    g.player.x = 28 * 40; g.player.y = 34 * 40;
    g.world.lineOfSight = () => false;
  });
  await sleep(700);
  await page.screenshot({ path: path.join(SHOTS, 'game-3.png') });

  await page.evaluate(() => { window.__GAME__.overview = true; });
  for (let i = 0; i < 3; i++) {
    await page.evaluate((n) => { window.__GAME__.start(n); }, i);
    await sleep(600);
    await page.screenshot({ path: path.join(SHOTS, `map-${i + 1}.png`) });
  }
  await page.evaluate(() => { window.__GAME__.overview = false; });

  console.log('errors:', errors);
  await browser.close();
})();
