#!/usr/bin/env node
// End-to-end check of the ONLINE mode through the public relay: two browsers,
// one room code. Serve the game first:
//   python3 tools/net-server.py 12021
//   COOP_URL=http://127.0.0.1:12021/ NODE_PATH=./node_modules node tools/coop-online.js
const puppeteer = require('puppeteer-core');

const URL = process.env.COOP_URL || 'http://127.0.0.1:12021/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
let fail = 0;
function check(name, ok, detail = '') {
  if (ok) {
    pass++;
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const launch = () => puppeteer.launch({
  executablePath: '/usr/bin/chromium',
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--mute-audio'],
  defaultViewport: { width: 1024, height: 640 },
});

async function openPage(browser, label) {
  const page = await browser.newPage();
  await page.setCacheEnabled(false);
  page.on('pageerror', (e) => console.log(`[${label}] pageerror: ${e.message}`));
  await page.goto(URL, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => !!window.__GAME__, { timeout: 20000 });
  await sleep(300);
  return page;
}

const state = (page) => page.evaluate(() => {
  const g = window.__GAME__;
  return {
    state: g.state,
    players: (g.players || []).length,
    role: window.__COOP__.role,
    room: window.__COOP__.room,
  };
});

async function connect(page, name, code) {
  await page.bringToFront();
  await sleep(150);
  await page.evaluate((n, c) => {
    document.getElementById('coopName').value = n;
    document.getElementById('coopCode').value = c;
  }, name, code);
  await page.click('#coopGo');
  await sleep(1500);
}

(async () => {
  const browsers = [];
  try {
    const bh = await launch();
    const bc = await launch();
    browsers.push(bh, bc);
    const host = await openPage(bh, 'host');
    const cli = await openPage(bc, 'cli');

    await host.click('[data-action="host"]');
    await sleep(250);
    await host.click('#coopSwitch [data-mode="online"]');
    await sleep(250);
    const code = await host.evaluate(() => document.getElementById('coopCode').value);
    check('the host screen offers a room code', /^[A-Z0-9]{4}$/.test(code), code);

    await connect(host, 'VECTOR', code);
    let s = await state(host);
    check('the host opens the room on the relay', s.role === 'host' && s.room === code, `${s.role}/${s.room}`);
    const shown = await host.evaluate(() => document.getElementById('coopShare').textContent);
    check('the strip shows the code', shown === `CODE ${code}`, shown);

    await cli.click('[data-action="join"]');
    await sleep(250);
    await cli.click('#coopSwitch [data-mode="online"]');
    await sleep(250);
    await connect(cli, 'KILO', code);
    s = await state(cli);
    check('a client joins with the code alone', s.role === 'client', s.role);
    const roster = await host.evaluate(() => window.__COOP__.roster.map((r) => r.name).sort().join(','));
    check('the host sees both agents', roster === 'KILO,VECTOR', roster);

    await host.bringToFront();
    await host.click('.missionCard');
    await sleep(400);
    await host.click('[data-action="deploy"]');
    await sleep(2000);
    const [sh, sc] = [await state(host), await state(cli)];
    check('both browsers play the same mission', sh.state === 'playing' && sc.state === 'playing', `${sh.state}/${sc.state}`);
    check('both show two agents', sh.players === 2 && sc.players === 2, `${sh.players}/${sc.players}`);

    await cli.bringToFront();
    await cli.keyboard.press('Escape');
    await sleep(400);
    await cli.click('#btnLeaveCoop');
    await host.waitForFunction(() => window.__COOP__.roster.length === 1, { timeout: 8000 }).catch(() => {});
    check('the host sees a client leave', (await host.evaluate(() => window.__COOP__.roster.length)) === 1);

    // the client comes back before the host leaves, so it is still connected
    await cli.click('[data-action="join"]');
    await sleep(250);
    await cli.click('#coopSwitch [data-mode="online"]');
    await connect(cli, 'KILO', code);
    await host.waitForFunction(() => window.__COOP__.roster.length === 2, { timeout: 8000 }).catch(() => {});
    check('a client can come back into the same room',
      (await host.evaluate(() => window.__COOP__.roster.length)) === 2);
    await sleep(1200);

    await host.bringToFront();
    await host.keyboard.press('Escape');
    await sleep(400);
    await host.click('#btnLeaveCoop');
    await cli.waitForFunction(() => window.__GAME__.state === 'title', { timeout: 8000 }).catch(() => {});
    check('the client returns to the title when the host leaves',
      (await state(cli)).state === 'title');

    // joining a room before the host exists should wait, not fail
    const late = `Z${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    await cli.bringToFront();
    await sleep(300);
    await cli.click('#coopSwitch [data-mode="online"]');
    await cli.evaluate((c) => { document.getElementById('coopCode').value = c; }, late);
    await cli.click('#coopGo');
    await sleep(3000);
    const waiting = await cli.evaluate(() => document.getElementById('coopStatus').textContent);
    check('a client waits when the host is not there yet', /WAITING/.test(waiting), waiting);

    await host.bringToFront();
    await host.click('[data-action="host"]');
    await sleep(250);
    await host.click('#coopSwitch [data-mode="online"]');
    await host.evaluate((c) => { document.getElementById('coopCode').value = c; }, late);
    await host.click('#coopGo');
    await sleep(6000);
    check('the waiting client connects once the host arrives',
      (await state(cli)).role === 'client', await cli.evaluate(() => window.__COOP__.role));
  } finally {
    for (const b of browsers) await b.close();
  }
  console.log(`\n${pass}/${pass + fail} checks passed`);
  process.exit(fail ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
