// When an ally dies, the others should see where the body fell: on the map,
// on the minimap and as a marker on the edge of the screen.
const puppeteer = require('puppeteer-core');

const URL = process.env.COOP_URL || 'http://127.0.0.1:12021/';
const ONLINE = URL.startsWith('https') || URL.includes('online=1');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ARGS = ['--no-sandbox', '--disable-gpu', '--mute-audio', '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'];

let failed = 0;
const check = (name, ok, info = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? ` — ${info}` : ''}`);
  if (!ok) failed++;
};

async function open(browser, viewport = [1280, 720]) {
  const page = await browser.newPage();
  await page.setViewport({ width: viewport[0], height: viewport[1], deviceScaleFactor: 1 });
  await page.setCacheEnabled(false);
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__GAME__ && !!window.__COOP__, { polling: 200 });
  await sleep(600);
  return page;
}

async function connect(host, cli) {
  const visible = { timeout: 10000, polling: 100 };
  const ready = { timeout: 20000, polling: 100 };
  await host.bringToFront();
  await host.click('[data-action="host"]');
  await host.waitForFunction(() => !document.getElementById('screenCoop').classList.contains('hidden'), visible);
  if (ONLINE) await host.waitForFunction(() => document.getElementById('coopCode').value.length >= 4, visible);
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
}

// counts the fall markers the renderer actually paints
const watchMarkers = (page) => page.evaluate(() => {
  const r = window.__GAME__.renderer;
  window.__FALLS__ = 0;
  const orig = r.drawFallMarker.bind(r);
  r.drawFallMarker = (...a) => { window.__FALLS__++; return orig(...a); };
  const edges = r.drawEdgeMarkers.bind(r);
  window.__EDGE__ = 0;
  r.drawEdgeMarkers = (...a) => { window.__EDGE__++; return edges(...a); };
});

(async () => {
  const hostBrowser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ARGS });
  const cliBrowser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ARGS });
  const host = await open(hostBrowser);
  const cli = await open(cliBrowser);

  await connect(host, cli);
  await host.bringToFront();
  await host.click('.missionCard');
  await sleep(300);
  await host.click('[data-action="deploy"]');
  await sleep(2500);
  check('both machines are playing',
    (await host.evaluate(() => window.__GAME__.state)) === 'playing'
    && (await cli.evaluate(() => window.__GAME__.state)) === 'playing');

  await watchMarkers(host);
  await watchMarkers(cli);

  // walk away first, so the body ends up off screen and the edge marker shows
  await cli.bringToFront();
  await cli.keyboard.down('KeyD');
  await sleep(1800);
  await cli.keyboard.up('KeyD');
  await sleep(400);

  // the host owns the simulation: kill its own agent, so the client loses an ally
  const killed = await host.evaluate(() => {
    const g = window.__GAME__;
    const mate = g.player;
    if (!mate) return null;
    mate.damage(g, 999);
    return { id: mate.id, name: mate.name, x: Math.round(mate.x), y: Math.round(mate.y) };
  });
  check('the host agent can be killed', !!killed && killed.id > 0, JSON.stringify(killed));
  await sleep(1200);

  const cliDead = await cli.evaluate((id) => {
    const g = window.__GAME__;
    const mate = g.players.find((p) => p.id === id);
    return mate ? { dead: !!mate.dead, x: Math.round(mate.x), y: Math.round(mate.y) } : null;
  }, killed.id);
  check('the client sees its ally dead', !!cliDead && cliDead.dead, JSON.stringify(cliDead));
  check('the body stays where it fell',
    !!cliDead && Math.abs(cliDead.x - killed.x) <= 6 && Math.abs(cliDead.y - killed.y) <= 6,
    `${cliDead && cliDead.x},${cliDead && cliDead.y} vs ${killed.x},${killed.y}`);

  const cliFalls = await cli.evaluate(() => window.__FALLS__);
  check('the client draws the fall marker', cliFalls > 0, `${cliFalls} draws`);

  const edges = await cli.evaluate(() => {
    const g = window.__GAME__;
    const fallen = (g.players || []).filter((p) => p !== g.player && p.dead);
    return fallen.length;
  });
  check('the fallen ally is listed for the edge marker', edges === 1, `${edges} fallen`);

  // walk the surviving agent far away so the body leaves the screen
  await host.evaluate(() => {
    const g = window.__GAME__;
    const alive = g.players.find((p) => p !== g.player);
    if (alive) alive.x += 1600;
  });
  await sleep(1500);
  const offscreen = await cli.evaluate(() => {
    const g = window.__GAME__;
    const body = (g.players || []).find((p) => p !== g.player && p.dead);
    const cam = g.cam;
    const sx = (body.x - cam.x) * g.renderer.zoom;
    const sy = (body.y - cam.y) * g.renderer.zoom;
    return { sx: Math.round(sx), sy: Math.round(sy), w: window.innerWidth, h: window.innerHeight };
  });
  check('the body is off screen once the ally walks away',
    offscreen.sx < 0 || offscreen.sx > offscreen.w || offscreen.sy < 0 || offscreen.sy > offscreen.h,
    JSON.stringify(offscreen));

  // the map and the edge marker are visible in a screenshot
  await cli.bringToFront();
  await cli.keyboard.press('KeyT');
  await sleep(600);
  await cli.screenshot({ path: 'media/coop-fall-map.png' });
  await cli.keyboard.press('KeyT');
  await sleep(600);
  await cli.screenshot({ path: 'media/coop-fall-edge.png' });

  console.log(`\n${failed === 0 ? 'all checks passed' : `${failed} check(s) failed`}`);
  await hostBrowser.close();
  await cliBrowser.close();
  process.exit(failed === 0 ? 0 : 1);
})();
