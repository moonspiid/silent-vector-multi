// Checks that every synthesized sound actually produces signal (no silent or
// broken node graphs) and that the audio context runs without page errors.
const path = require('path');
const puppeteer = require('puppeteer-core');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = process.env.BASE_URL || 'http://127.0.0.1:12000/';

(async () => {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/chromium',
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport({ width: 1200, height: 700 });
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await sleep(400);

  await page.click('[data-action="music"]');
  const musicOff = await page.evaluate(() => document.querySelector('[data-action="music"]').textContent);
  await page.click('[data-action="music"]');
  const musicOn = await page.evaluate(() => document.querySelector('[data-action="music"]').textContent);
  const labelOk = musicOff === 'MUSIC: OFF' && musicOn === 'MUSIC: ON';
  console.log(`${labelOk ? 'PASS' : 'FAIL'}  music button toggles — ${musicOff} / ${musicOn}`);
  let failed = labelOk ? 0 : 1;

  await page.evaluate(async () => {
    document.querySelectorAll('.screen').forEach((s) => s.classList.add('hidden'));
    window.__GAME__.start(0);
    const s = window.__GAME__.sound;
    s.ensure();
    if (s.ctx.state === 'suspended') await s.ctx.resume();
    window.__AN = s.ctx.createAnalyser();
    window.__AN.fftSize = 2048;
    s.master.connect(window.__AN);
  });
  await sleep(200);

  const sounds = [
    ['pistol shot', "s.shot('pistol')"],
    ['rifle shot', "s.shot('rifle')"],
    ['silenced shot', "s.shot('silenced')"],
    ['dry fire', 's.dry()'],
    ['reload', 's.reload()'],
    ['knife', 's.knife()'],
    ['bullet hit', 's.hit()'],
    ['player hurt', 's.hurt()'],
    ['footstep', 's.step(false)'],
    ['pickup', 's.pickup()'],
    ['objective', 's.objective()'],
    ['explosion', 's.explode()'],
    ['alert', 's.alert()'],
    ['detected', 's.detected()'],
    ['alarm', 's.alarm()'],
    ['win', 's.win()'],
    ['lose', 's.lose()'],
    ['ui click', 's.click()'],
  ];

  for (const [name, code] of sounds) {
    const peak = await page.evaluate(async (c) => {
      const s = window.__GAME__.sound;
      // eslint-disable-next-line no-eval
      eval(c);
      let peak = 0;
      const data = new Float32Array(window.__AN.fftSize);
      for (let k = 0; k < 12; k++) {
        await new Promise((r) => setTimeout(r, 20));
        window.__AN.getFloatTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
        peak = Math.max(peak, Math.sqrt(sum / data.length));
      }
      return peak;
    }, code);
    const ok = peak > 0.002;
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} — peak rms ${peak.toFixed(4)}`);
    await sleep(1100);
  }

  const musicPeak = await page.evaluate(async () => {
    const s = window.__GAME__.sound;
    s.startMusic();
    await new Promise((r) => setTimeout(r, 2600));
    const data = new Float32Array(window.__AN.fftSize);
    let peak = 0;
    for (let k = 0; k < 24; k++) {
      await new Promise((r) => setTimeout(r, 50));
      window.__AN.getFloatTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
      peak = Math.max(peak, Math.sqrt(sum / data.length));
    }
    return peak;
  });
  const musicOk = musicPeak > 0.0005;
  if (!musicOk) failed++;
  console.log(`${musicOk ? 'PASS' : 'FAIL'}  background music plays — peak rms ${musicPeak.toFixed(4)}`);
  const musicStopped = await page.evaluate(() => {
    const s = window.__GAME__.sound;
    s.stopMusic(0.1);
    return s.music === null;
  });
  if (!musicStopped) failed++;
  console.log(`${musicStopped ? 'PASS' : 'FAIL'}  music stops cleanly`);

  const state = await page.evaluate(() => window.__GAME__.sound.ctx.state);
  console.log(`${state === 'running' ? 'PASS' : 'FAIL'}  audio context running — ${state}`);
  if (state !== 'running') failed++;
  console.log(`${errors.length === 0 ? 'PASS' : 'FAIL'}  no page errors${errors.length ? ' — ' + errors.join(' | ') : ''}`);
  if (errors.length) failed++;

  await page.screenshot({ path: path.join(__dirname, 'shots', 'audio.png') });
  await browser.close();
  const total = sounds.length + 5;
  console.log(`\n${failed === 0 ? 'OK' : 'FAILURES'}: ${total - failed}/${total} checks passed`);
  process.exit(failed === 0 ? 0 : 1);
})();
