// LAN co-op checks: one host page + two client pages against tools/net-server.py
//
//   python3 tools/net-server.py 12021 &
//   COOP_URL=http://127.0.0.1:12021/ NODE_PATH=./node_modules node tools/coop.js
const puppeteer = require('puppeteer-core');

const URL = process.env.COOP_URL || 'http://127.0.0.1:12021/';
const ADDR = URL.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
const PAGE_HOST = ADDR;

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LAUNCH = {
  executablePath: '/usr/bin/chromium',
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--mute-audio',
    '--window-size=1024,640'],
  defaultViewport: { width: 1024, height: 640 },
};

// One browser per player: a real LAN session has one machine per agent.
async function openPage(label) {
  const browser = await puppeteer.launch(LAUNCH);
  browsers.push(browser);
  const page = await browser.newPage();
  await page.setCacheEnabled(false);
  page.on('pageerror', (e) => console.log(`[${label}] pageerror: ${e.message}`));
  page.on('crash', () => console.log(`[${label}] crashed`));
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await page.goto(URL, { waitUntil: 'load', timeout: 25000 });
      await page.waitForFunction(() => !!window.__GAME__, { timeout: 20000 });
      break;
    } catch (err) {
      console.log(`[${label}] load retry ${attempt + 1}: ${err.message.split('\n')[0]}`);
      if (attempt === 2) throw err;
      await sleep(800);
    }
  }
  await sleep(300);
  return page;
}

const focus = async (page) => { await page.bringToFront(); await sleep(120); };

async function host(page, name) {
  await focus(page);
  await page.click('[data-action="host"]');
  await sleep(200);
  await page.evaluate((n) => { document.getElementById('coopName').value = n; }, name);
  await page.click('#coopGo');
  await sleep(700);
}

async function joinAuto(page, name) {
  await focus(page);
  await page.click('[data-action="join"]');
  await sleep(200);
  const prefill = await page.evaluate(() => document.getElementById('coopAddr').value);
  await page.evaluate((n) => { document.getElementById('coopName').value = n; }, name);
  await page.click('#coopGo');
  await sleep(700);
  return prefill;
}

async function join(page, name, addr) {
  await focus(page);
  await page.click('[data-action="join"]');
  await sleep(200);
  await page.evaluate((n, a) => {
    document.getElementById('coopName').value = n;
    document.getElementById('coopAddr').value = a;
  }, name, addr);
  await page.click('#coopGo');
  await sleep(700);
}

const state = (page) => page.evaluate(() => {
  const g = window.__GAME__;
  return {
    state: g.state,
    mode: g.mode,
    players: (g.players || []).map((p) => ({
      id: p.id, name: p.name, x: Math.round(p.x), y: Math.round(p.y), hp: p.hp, dead: !!p.dead,
    })),
    guards: (g.guards || []).length,
    objectives: (g.objectives || []).map((o) => !!o.done),
    extraction: g.extractionActive,
    localId: g.localId,
    coop: { role: window.__COOP__.role, inMission: window.__COOP__.inMission },
    titleVisible: !document.getElementById('screenTitle').classList.contains('hidden'),
    coopVisible: !document.getElementById('screenCoop').classList.contains('hidden'),
  };
});

const browsers = [];

(async () => {
  try {
    console.log('opening pages…');
    const hostPage = await openPage('host');
    const c1 = await openPage('c1');
    const c2 = await openPage('c2');

    console.log('hosting…');
    await host(hostPage, 'VECTOR');
    console.log('host ready');
    let s = await state(hostPage);
    check('host connects and sees the lobby address', s.coop.role === 'host', s.coop.role);
    const shareText = await hostPage.evaluate(() => document.getElementById('coopShare').textContent);
    check('host shows a shareable address', /^http:\/\/[\d.]+:\d+\/$/.test(shareText), shareText);

    console.log('joining…');
    await sleep(3400);
    const live = await c1.evaluate(() => document.querySelector('.coopButtons [data-action="join"]').textContent);
    check('a client spots the live session on the title', live === 'JOIN LIVE SESSION', live);
    const prefill = await joinAuto(c1, 'KILO');
    check('the address fills itself in', prefill === PAGE_HOST, prefill);
    await join(c2, 'ECHO', ADDR);
    console.log('joined');
    await sleep(600);

    const roster = await hostPage.evaluate(() => window.__COOP__.roster.map((r) => r.name).sort().join(','));
    check('host roster has three agents', roster === 'ECHO,KILO,VECTOR', roster);
    const clientRoster = await c1.evaluate(() => window.__COOP__.roster.length);
    check('client sees the same roster', clientRoster === 3, `count=${clientRoster}`);

    s = await state(c1);
    check('client waits on the title screen', s.state === 'title' && s.coop.role === 'client',
      `${s.state}/${s.coop.role}`);
    await focus(c1);
    const blocked = await c1.evaluate(() => {
      document.querySelectorAll('.missionCard')[0].click();
      return !document.getElementById('screenBrief').classList.contains('hidden');
    });
    check('clients cannot start a mission themselves', blocked === false);

    // host picks mission 1
    await focus(hostPage);
    await hostPage.click('.missionCard');
    await sleep(250);
    await hostPage.click('[data-action="deploy"]');
    await sleep(1200);

    const hs = await state(hostPage);
    const c1s = await state(c1);
    const c2s = await state(c2);
    check('all three are in the mission', hs.state === 'playing' && c1s.state === 'playing' && c2s.state === 'playing',
      `${hs.state}/${c1s.state}/${c2s.state}`);
    check('host simulates three players', hs.players.length === 3, `n=${hs.players.length}`);
    check('clients render three players', c1s.players.length === 3 && c2s.players.length === 3,
      `${c1s.players.length}/${c2s.players.length}`);
    const names = c2s.players.map((p) => p.name).sort().join(',');
    check('player names travel', names === 'ECHO,KILO,VECTOR', names);
    check('everyone has its own local player', hs.localId !== c1s.localId && c1s.localId !== c2s.localId,
      `${hs.localId}/${c1s.localId}/${c2s.localId}`);
    check('guard count is identical on host and clients', hs.guards === c1s.guards && hs.guards === c2s.guards,
      `${hs.guards}/${c1s.guards}/${c2s.guards}`);
    check('garrison is scaled for three players', hs.guards > 9, `guards=${hs.guards}`);

    // client 1 walks right, everyone must see it
    const startX = c1s.players.find((p) => p.id === c1s.localId).x;
    await focus(c1);
    await c1.keyboard.down('KeyD');
    await sleep(700);
    await c1.keyboard.up('KeyD');
    await sleep(400);

    const hs2 = await state(hostPage);
    const c1b = await state(c1);
    const c2b = await state(c2);
    const hostSees = hs2.players.find((p) => p.id === c1s.localId).x;
    const selfSees = c1b.players.find((p) => p.id === c1s.localId).x;
    const mateSees = c2b.players.find((p) => p.id === c1s.localId).x;
    check('the client input moves its agent on the host', hostSees > startX + 20, `${startX} -> ${hostSees}`);
    check('the client sees itself move', selfSees > startX + 20, `${startX} -> ${selfSees}`);
    check('the other client sees the move too', Math.abs(mateSees - hostSees) <= 12,
      `host=${hostSees} mate=${mateSees}`);

    // aim + fire travels
    const shotsBefore = await hostPage.evaluate(() => window.__GAME__.stats.shots);
    await focus(c1);
    await c1.mouse.move(760, 320);
    await c1.mouse.down();
    await sleep(400);
    await c1.mouse.up();
    await sleep(300);
    const shotsAfter = await hostPage.evaluate(() => window.__GAME__.stats.shots);
    check('client fire reaches the host simulation', shotsAfter > shotsBefore,
      `${shotsBefore} -> ${shotsAfter}`);
    const bullets = await c2.evaluate(() => window.__GAME__.stats.shots);
    check('shot counter is shared with the other client', bullets === shotsAfter, `${bullets}`);

    // objectives are shared state
    const objSame = JSON.stringify(hs2.objectives) === JSON.stringify(c2b.objectives);
    check('objectives are identical everywhere', objSame,
      `${JSON.stringify(hs2.objectives)} / ${JSON.stringify(c2b.objectives)}`);

    // extraction point is shared, and the host's win reaches every screen
    const zones = await Promise.all([hostPage, c1, c2].map((pg) => pg.evaluate(() => {
      const g = window.__GAME__;
      return g.extraction ? `${Math.round(g.extraction.x)},${Math.round(g.extraction.y)}` : 'none';
    })));
    check('all players meet at the same extraction point', zones[0] !== 'none' && zones.every((z) => z === zones[0]),
      zones.join(' / '));

    const wounded = await c1.evaluate(() => {
      const g = window.__GAME__;
      const p = g.players.find((q) => q.id === g.localId);
      return p ? p.hp : 0;
    });
    await hostPage.evaluate(() => {
      const g = window.__GAME__;
      const p = g.players.find((q) => q.id !== g.localId);
      if (p) p.hp = Math.max(35, p.hp - 60);
    });
    await sleep(500);
    const woundedAfter = await c1.evaluate(() => {
      const g = window.__GAME__;
      const p = g.players.find((q) => q.id === g.localId);
      return p ? p.hp : 0;
    });
    check('damage on a client agent is synced', woundedAfter < wounded,
      `${Math.round(wounded)} -> ${Math.round(woundedAfter)}`);

    await hostPage.evaluate(() => {
      const g = window.__GAME__;
      g.extractionActive = true;
      for (const p of g.players) {
        p.x = g.extraction.x + g.extraction.w / 2;
        p.y = g.extraction.y + g.extraction.h / 2;
      }
    });
    await sleep(1600);
    const ends = await Promise.all([hostPage, c1, c2].map((pg) => pg.evaluate(() => window.__GAME__.state)));
    check('the extraction win is shared with the clients', ends.every((e) => e === 'won'), ends.join('/'));
    const winScreens = await Promise.all([hostPage, c1, c2].map((pg) => pg.evaluate(() =>
      !document.getElementById('screenWin').classList.contains('hidden'))));
    check('every client gets the victory screen', winScreens.every(Boolean), winScreens.join('/'));

    // the host chains into mission 2 and the clients follow
    await focus(hostPage);
    await hostPage.click('[data-action="next"]');
    await sleep(300);
    await hostPage.click('[data-action="deploy"]');
    await sleep(1400);
    const next = await Promise.all([hostPage, c1, c2].map((pg) => pg.evaluate(() => {
      const g = window.__GAME__;
      return `${g.state}:${g.guards.length}`;
    })));
    check('the host can chain into the next mission', next.every((v) => v.startsWith('playing')),
      next.join(' / '));
    check('the new mission has the same garrison everywhere', new Set(next).size === 1, next.join(' / '));

    // host disconnects -> clients fall back to the title
    await hostPage.close();
    await sleep(900);
    const afterClose = await state(c1);
    check('clients are told when the host leaves',
      afterClose.state !== 'playing' && afterClose.coopVisible,
      `${afterClose.state}/${afterClose.coopVisible}`);
  } finally {
    for (const b of browsers) {
      try { await b.close(); } catch (e) { /* already gone */ }
    }
  }

  const bad = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - bad}/${results.length} checks passed`);
  process.exit(bad ? 1 : 0);
})();
