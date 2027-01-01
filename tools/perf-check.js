// How heavy is the game, alone and in co-op? Measures display frame rate, main
// thread script time and the bytes a client receives per second.
const puppeteer = require('puppeteer-core');

const URL = process.env.COOP_URL || 'http://127.0.0.1:12021/';
const ONLINE = URL.startsWith('https') || URL.includes('online=1');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(browser, viewport, scale = 1) {
  const page = await browser.newPage();
  await page.setViewport({ width: viewport[0], height: viewport[1], deviceScaleFactor: scale });
  await page.setCacheEnabled(false);
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__GAME__ && !!window.__COOP__);
  await sleep(600);
  return page;
}

const install = (page) => page.evaluate(() => {
  window.__PERF__ = { frames: 0, worst: 0, bytes: 0, msgs: 0 };
  let last = performance.now();
  const tick = (t) => {
    const d = t - last;
    last = t;
    if (d > 0 && d < 2000) {
      window.__PERF__.frames++;
      if (d > window.__PERF__.worst) window.__PERF__.worst = d;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  // wrap the constructor so the socket is counted wherever the game creates it
  const Orig = window.WebSocket;
  const Wrapped = function (...args) {
    const ws = new Orig(...args);
    ws.addEventListener('message', (ev) => {
      window.__PERF__.msgs++;
      window.__PERF__.bytes += typeof ev.data === 'string' ? ev.data.length : (ev.data.size || 0);
    });
    ws.addEventListener('close', () => { window.__PERF__.closed = true; });
    const send = ws.send.bind(ws);
    ws.send = (d) => {
      window.__PERF__.sent = (window.__PERF__.sent || 0) + 1;
      return send(d);
    };
    return ws;
  };
  Wrapped.prototype = Orig.prototype;
  Object.setPrototypeOf(Wrapped, Orig);
  window.WebSocket = Wrapped;
});

async function measure(page, cdp, seconds = 5) {
  await page.evaluate(() => { window.__PERF__.frames = 0; window.__PERF__.worst = 0; window.__PERF__.bytes = 0; window.__PERF__.msgs = 0; window.__PERF__.sent = 0; });
  const m0 = await cdp.send('Performance.getMetrics');
  const t0 = Date.now();
  await sleep(seconds * 1000);
  const m1 = await cdp.send('Performance.getMetrics');
  const secs = (Date.now() - t0) / 1000;
  const pick = (m, n) => (m.metrics.find((x) => x.name === n) || { value: 0 }).value;
  const p = await page.evaluate(() => window.__PERF__);
  return {
    fps: Math.round((p.frames / secs) * 10) / 10,
    worst: Math.round(p.worst),
    script: Math.round(((pick(m1, 'ScriptDuration') - pick(m0, 'ScriptDuration')) / secs) * 100),
    task: Math.round(((pick(m1, 'TaskDuration') - pick(m0, 'TaskDuration')) / secs) * 100),
    kb: Math.round(((p.bytes / secs) / 1024) * 10) / 10,
    msgs: Math.round(p.msgs / secs),
    sent: Math.round((p.sent || 0) / secs),
    heap: Math.round(pick(m1, 'JSHeapUsedSize') / 1048576),
  };
}

const row = (label, m) => console.log(
  `${label.padEnd(26)} ${String(m.fps).padStart(6)} fps  worst ${String(m.worst).padStart(4)} ms  `
  + `script ${String(m.script).padStart(3)}%  task ${String(m.task).padStart(3)}%  `
  + `in ${String(m.kb).padStart(6)} KB/s  ${String(m.msgs).padStart(3)} in/s  `
  + `${String(m.sent).padStart(3)} out/s  heap ${m.heap} MB`,
);

(async () => {
  const b1 = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--disable-gpu', '--mute-audio', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] });
  const solo = await open(b1, [1280, 720]);
  const cdp1 = await solo.createCDPSession();
  await cdp1.send('Performance.enable');
  await install(solo);
  await solo.click('.missionCard');
  await sleep(300);
  await solo.click('[data-action="deploy"]');
  await sleep(2500);
  row('solo 1280x720', await measure(solo, cdp1));

  const phone = await open(b1, [390, 844], 3);
  const cdpP = await phone.createCDPSession();
  await cdpP.send('Performance.enable');
  await install(phone);
  await phone.click('.missionCard');
  await sleep(300);
  await phone.click('[data-action="deploy"]');
  await sleep(2500);
  row('solo phone 390x844@3x', await measure(phone, cdpP));
  await phone.close();

  const b2 = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--disable-gpu', '--mute-audio', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] });
  const host = await open(b1, [1280, 720]);
  const cli = await open(b2, [1280, 720]);
  const cdpH = await host.createCDPSession();
  const cdpC = await cli.createCDPSession();
  await cdpH.send('Performance.enable');
  await cdpC.send('Performance.enable');
  await install(host);
  await install(cli);

  await host.bringToFront();
  await host.click('[data-action="host"]');
  await sleep(300);
  await host.click('#coopGo');
  await host.waitForFunction(() => !!window.__COOP__.room || window.__COOP__.role === 'host',
    { timeout: 15000, polling: 200 });
  const ticket = await host.evaluate((online) => (online
    ? window.__COOP__.room
    : document.getElementById('coopShareAutoVal').textContent), ONLINE);
  await sleep(1500);
  await cli.bringToFront();
  await cli.click('[data-action="join"]');
  await sleep(300);
  await cli.evaluate((v, online) => {
    document.getElementById(online ? 'coopCode' : 'coopAddr').value = v;
  }, ticket, ONLINE);
  await cli.click('#coopGo');
  // polling by timer: a background page never fires requestAnimationFrame
  const wait2 = { timeout: 25000, polling: 200 };
  try {
    await host.waitForFunction(() => window.__COOP__.roster.length === 2, wait2);
    await cli.waitForFunction(() => window.__COOP__.roster.length === 2, wait2);
  } catch (e) {
    const h = await host.evaluate(() => [document.getElementById('coopStatus').textContent, window.__COOP__.roster.length]);
    const c = await cli.evaluate(() => [document.getElementById('coopStatus').textContent, window.__COOP__.roster.length, document.getElementById('coopCode').value]);
    throw new Error(`no session: host ${JSON.stringify(h)} client ${JSON.stringify(c)}`);
  }
  await host.bringToFront();
  await host.click('.missionCard');
  await sleep(300);
  await host.click('[data-action="deploy"]');
  await sleep(2500);

  // measured together: one page in front would starve the other of frames
  const roster = await host.evaluate(() => window.__COOP__.roster.length);
  console.log(`session roster: ${roster} agents`);
  const [mh, mc] = await Promise.all([measure(host, cdpH), measure(cli, cdpC)]);
  row('co-op host 1280x720', mh);
  row('co-op client 1280x720', mc);

  const snap = await host.evaluate(() => JSON.stringify(window.__GAME__.snapshot()).length);
  console.log(`snapshot size ${snap} bytes, 20/s => ${Math.round((snap * 20) / 1024)} KB/s per client, ${Math.round((snap * 20 * 3) / 1024)} KB/s for 4 players`);

  await b1.close();
  await b2.close();
})();
