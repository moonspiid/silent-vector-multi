// Phone-to-phone LAN check: two touch devices, host creates, client joins.
//
//   python3 tools/net-server.py 12021 &
//   COOP_URL=http://127.0.0.1:12021/ NODE_PATH=./node_modules node tools/coop-mobile.js
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

const URL = process.env.COOP_URL || 'http://127.0.0.1:12021/';
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PHONE = {
  executablePath: '/usr/bin/chromium',
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--mute-audio'],
  defaultViewport: { width: 869, height: 412, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};

const browsers = [];

async function openPhone(label) {
  const browser = await puppeteer.launch(PHONE);
  browsers.push(browser);
  const page = await browser.newPage();
  await page.setCacheEnabled(false);
  page.on('pageerror', (e) => console.log(`[${label}] pageerror: ${e.message}`));
  await page.goto(URL, { waitUntil: 'load', timeout: 25000 });
  await page.waitForFunction(() => !!window.__GAME__, { timeout: 20000 });
  await sleep(400);
  return page;
}

const state = (page) => page.evaluate(() => {
  const g = window.__GAME__;
  return {
    state: g.state,
    players: (g.players || []).map((p) => ({ id: p.id, name: p.name, x: Math.round(p.x) })),
    localId: g.localId,
    guards: (g.guards || []).length,
    touchUI: !document.getElementById('touchUI').classList.contains('hidden'),
    shots: g.stats ? g.stats.shots : 0,
    role: window.__COOP__.role,
  };
});

(async () => {
  try {
    const host = await openPhone('phone-host');
    const cli = await openPhone('phone-client');

    await host.tap('[data-action="host"]');
    await sleep(250);
    await host.evaluate(() => document.querySelector('[data-action="editShare"]').click());
    await sleep(200);
    await host.type('#coopShareAddr', '10.1.2.3:9999');
    await host.tap('#coopGo');
    await sleep(900);
    check('a phone can host', await host.evaluate(() => window.__COOP__.role === 'host'));
    const shown = await host.evaluate(() => document.getElementById('coopShare').textContent);
    check('a typed address replaces the detected one', shown === '10.1.2.3:9999', shown);
    await host.screenshot({ path: path.join(SHOTS, 'coop-host-phone.png') });

    await cli.tap('[data-action="join"]');
    await sleep(250);
    await cli.evaluate(() => {
      // IP alone: the page port is used
      document.getElementById('coopAddr').value = '127.0.0.1';
      document.getElementById('coopName').value = 'KILO';
    });
    await cli.tap('#coopGo');
    await sleep(900);
    const roster = await host.evaluate(() => window.__COOP__.roster.length);
    check('a phone can join with the IP alone', roster === 2, `roster=${roster}`);
    await host.screenshot({ path: path.join(SHOTS, 'coop-lobby-phone.png') });

    await host.tap('.missionCard');
    await sleep(300);
    await host.tap('[data-action="deploy"]');
    await sleep(1400);

    const hs = await state(host);
    const cs = await state(cli);
    check('both phones are in the mission', hs.state === 'playing' && cs.state === 'playing',
      `${hs.state}/${cs.state}`);
    check('both phones show two agents', hs.players.length === 2 && cs.players.length === 2,
      `${hs.players.length}/${cs.players.length}`);
    check('touch controls are live on both', hs.touchUI && cs.touchUI, `${hs.touchUI}/${cs.touchUI}`);
    check('same garrison on both phones', hs.guards === cs.guards, `${hs.guards}/${cs.guards}`);
    await host.screenshot({ path: path.join(SHOTS, 'coop-mission-phone-host.png') });
    await cli.screenshot({ path: path.join(SHOTS, 'coop-mission-phone.png') });

    // tap the FIRE button on the client phone: the host must count the shot
    const before = hs.shots;
    const fire = await cli.evaluate(() => {
      const b = document.getElementById('tFire');
      const r = b.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await cli.touchscreen.touchStart(fire.x, fire.y);
    await sleep(600);
    await cli.touchscreen.touchEnd();
    await sleep(300);
    const after = await host.evaluate(() => window.__GAME__.stats.shots);
    check('a phone shot reaches the host', after > before, `${before} -> ${after}`);

    // drag on the left half = move stick
    const startX = cs.players.find((p) => p.id === cs.localId).x;
    await cli.touchscreen.touchStart(120, 300);
    await cli.touchscreen.touchMove(200, 300);
    await sleep(800);
    await cli.touchscreen.touchEnd();
    await sleep(400);
    const moved = await host.evaluate((id) => {
      const p = window.__GAME__.players.find((q) => q.id === id);
      return p ? Math.round(p.x) : 0;
    }, cs.localId);
    check('a phone drag moves its agent on the host', Math.abs(moved - startX) > 20, `${startX} -> ${moved}`);
  } finally {
    for (const b of browsers) {
      try { await b.close(); } catch (e) { /* already gone */ }
    }
  }

  const bad = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - bad}/${results.length} checks passed`);
  process.exit(bad ? 1 : 0);
})();
