// Do the two players actually meet in the mission? Both machines must show the
// same two agents, each moving under its own keyboard.
const puppeteer = require('puppeteer-core');

const URL = process.env.COOP_URL || 'http://127.0.0.1:12021/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function check(name, ok, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function open(browser) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1024, height: 640 });
  await page.setCacheEnabled(false);
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__GAME__ && !!window.__COOP__);
  await sleep(600);
  return page;
}

const state = (p) => p.evaluate(() => window.__GAME__.state);
const roster = (p) => p.evaluate(() => window.__GAME__.players
  .map((q) => ({ id: q.id, name: q.name, x: Math.round(q.x), y: Math.round(q.y) })));
const mine = (p) => p.evaluate(() => window.__GAME__.localId);

const ONLINE = URL.startsWith('https') || URL.includes('online=1');

async function connect(host, cli) {
  const visible = { timeout: 10000, polling: 100 };
  const ready = { timeout: 20000, polling: 100 };
  await host.bringToFront();
  await host.click('[data-action="host"]');
  await host.waitForFunction(() => !document.getElementById('screenCoop').classList.contains('hidden'), visible);
  if (ONLINE) {
    await host.waitForFunction(() => document.getElementById('coopCode').value.length >= 4, visible);
  }
  const ticket = await host.evaluate((online) => (online
    ? document.getElementById('coopCode').value
    : document.getElementById('coopShareAutoVal').textContent), ONLINE);
  await host.click('#coopGo');
  await host.waitForFunction(() => window.__COOP__.myId > 0, ready);

  await cli.bringToFront();
  await cli.click('[data-action="join"]');
  await cli.waitForFunction(() => !document.getElementById('screenCoop').classList.contains('hidden'), visible);
  await cli.evaluate((v, online) => {
    document.getElementById(online ? 'coopCode' : 'coopAddr').value = v;
  }, ticket, ONLINE);
  await cli.click('#coopGo');
  await cli.waitForFunction(() => window.__COOP__.myId > 0, ready);

  for (const page of [host, cli]) {
    await page.waitForFunction(() => window.__COOP__.roster.length === 2, { timeout: 25000, polling: 200 });
  }
  return ticket;
}

(async () => {
  const hostBrowser = await puppeteer.launch({
    executablePath: '/usr/bin/chromium', headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--mute-audio'],
  });
  const cliBrowser = await puppeteer.launch({
    executablePath: '/usr/bin/chromium', headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--mute-audio'],
  });
  const host = await open(hostBrowser);
  const cli = await open(cliBrowser);

  const ticket = await connect(host, cli);
  const snap = async (page) => page.evaluate(() => ({
    role: window.__COOP__.role, myId: window.__COOP__.myId, room: window.__COOP__.room,
    roster: window.__COOP__.roster.map((r) => `${r.id}:${r.name}`).join(','),
    ws: window.__COOP__.ws ? window.__COOP__.ws.readyState : -1,
  }));
  console.log(`ticket ${ticket}`);
  console.log(`host ${JSON.stringify(await snap(host))}`);
  console.log(`cli  ${JSON.stringify(await snap(cli))}`);
  check('both machines are in the session',
    (await host.evaluate(() => window.__COOP__.roster.length)) === 2);

  await host.bringToFront();
  await host.click('.missionCard');
  await sleep(300);
  await host.click('[data-action="deploy"]');
  await sleep(2500);
  check('both machines are playing', (await state(host)) === 'playing' && (await state(cli)) === 'playing',
    `${await state(host)}/${await state(cli)}`);

  const hostView = await roster(host);
  const cliView = await roster(cli);
  check('the host sees two agents', hostView.length === 2, hostView.map((p) => p.name).join(','));
  check('the client sees two agents', cliView.length === 2, cliView.map((p) => p.name).join(','));
  check('both see the same agent ids',
    hostView.map((p) => p.id).sort().join() === cliView.map((p) => p.id).sort().join(),
    `${hostView.map((p) => p.id)} / ${cliView.map((p) => p.id)}`);
  const same = hostView.every((p) => {
    const other = cliView.find((q) => q.id === p.id);
    return other && Math.abs(other.x - p.x) <= 3 && Math.abs(other.y - p.y) <= 3;
  });
  check('both see the agents in the same place', same,
    hostView.map((p) => `${p.name}@${p.x},${p.y}`).join(' '));

  const cliId = await mine(cli);
  const hostId = await mine(host);
  check('each machine knows which agent is its own', cliId !== hostId, `${hostId} vs ${cliId}`);

  const before = (await roster(host)).find((p) => p.id === cliId);
  await cli.bringToFront();
  await cli.keyboard.down('KeyD');
  await sleep(1200);
  await cli.keyboard.up('KeyD');
  await sleep(500);
  const afterHost = (await roster(host)).find((p) => p.id === cliId);
  const cliNow = await roster(cli);
  const afterCli = cliNow.find((p) => p.id === cliId) || { x: NaN };
  if (!cliNow.find((p) => p.id === cliId)) {
    console.log(`  client roster is ${JSON.stringify(cliNow)} for local id ${cliId}`);
  }
  check('the host sees the client move', Math.abs(afterHost.x - before.x) > 20,
    `${before.x} -> ${afterHost.x}`);
  check('the client sees itself in the same spot as the host', Math.abs(afterCli.x - afterHost.x) <= 3,
    `${afterCli.x} vs ${afterHost.x}`);

  const beforeHost = (await roster(cli)).find((p) => p.id === hostId);
  await host.bringToFront();
  await host.keyboard.down('KeyA');
  await sleep(1200);
  await host.keyboard.up('KeyA');
  await sleep(500);
  const afterHostMove = (await roster(cli)).find((p) => p.id === hostId);
  check('the client sees the host move', Math.abs(afterHostMove.x - beforeHost.x) > 20,
    `${beforeHost.x} -> ${afterHostMove.x}`);

  await cli.bringToFront();
  await sleep(300);
  await cli.screenshot({ path: 'media/coop-client-view.png' });
  await host.bringToFront();
  await sleep(300);
  await host.screenshot({ path: 'media/coop-host-view.png' });

  await hostBrowser.close();
  await cliBrowser.close();
  console.log(`\n${failures === 0 ? `${11}/11 checks passed` : `${failures} checks failed`}`);
  process.exit(failures === 0 ? 0 : 1);
})();
