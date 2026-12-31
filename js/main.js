import { Sound } from './audio.js';
import { Game, LEVELS, formatTime } from './game.js';
import { clamp } from './util.js';
import { initTouch } from './touch.js';
import { Coop, relayUrl } from './net.js';

const sound = new Sound();
const canvas = document.getElementById('game');
const minimap = document.getElementById('minimap');
const game = new Game({ canvas, minimap, sound });
window.__GAME__ = game;
initTouch(game);

const coop = new Coop(game, {
  onLobby: (roster, role) => renderCoopBar(roster, role),
  onStart: (level) => {
    pendingIndex = level;
    show(null);
    coop.startInput();
  },
  onEnd: (phase, stats) => {
    if (phase === 'win') handleWin(stats || game.stats);
    else handleLose();
  },
  onHostLeft: () => {
    coop.leave();
    sound.stopMusic(1.2);
    game.stop();
    setCoopStrip(false);
    renderCards();
    setCoopStatus('HOST LEFT — SESSION CLOSED');
    show('coop');
  },
  onError: (code) => {
    if (connecting) return;
    const msg = code === 'HOST_TAKEN' ? 'A SESSION IS ALREADY RUNNING HERE'
      : code === 'NO_HOST' ? 'NO SESSION ON THAT ADDRESS' : String(code);
    setCoopStatus(msg);
  },
  onDisconnected: () => {
    coop.role = null;
    setCoopStrip(false);
    setCoopStatus('CONNECTION LOST');
  },
});
window.__COOP__ = coop;

const screens = {
  title: document.getElementById('screenTitle'),
  help: document.getElementById('screenHelp'),
  brief: document.getElementById('screenBrief'),
  pause: document.getElementById('screenPause'),
  fail: document.getElementById('screenFail'),
  win: document.getElementById('screenWin'),
  coop: document.getElementById('screenCoop'),
};

function show(name) {
  for (const key of Object.keys(screens)) {
    screens[key].classList.toggle('hidden', key !== name);
  }
}

const PROGRESS_KEY = 'sv-progress';
const UNLOCK_ALL = new URLSearchParams(location.search).has('unlock');
let unlocked = 0;
try {
  const v = parseInt(localStorage.getItem(PROGRESS_KEY) || '0', 10);
  if (Number.isFinite(v)) unlocked = clamp(v, 0, LEVELS.length - 1);
} catch (e) { unlocked = 0; }
if (UNLOCK_ALL) unlocked = LEVELS.length - 1;

let pendingIndex = 0;

function opLabel(lv) {
  return `${lv.code} / ${String(LEVELS.length).padStart(2, '0')}`;
}

function saveProgress() {
  try { localStorage.setItem(PROGRESS_KEY, String(unlocked)); } catch (e) { /* private mode */ }
}

const cards = document.getElementById('missionCards');
cards.addEventListener('wheel', (e) => {
  if (cards.scrollWidth <= cards.clientWidth) return;
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
  cards.scrollLeft += e.deltaY;
  e.preventDefault();
}, { passive: false });

function renderCards() {
  const wrap = document.getElementById('missionCards');
  wrap.innerHTML = '';
  LEVELS.forEach((lv, i) => {
    const b = document.createElement('button');
    const locked = i > unlocked;
    b.className = 'missionCard' + (locked ? ' locked' : '');
    const state = locked ? 'LOCKED' : i < unlocked ? 'COMPLETED' : 'AVAILABLE';
    b.innerHTML = `<div class="num">${opLabel(lv)}</div><div class="name">${lv.name}</div><div class="state">${state}</div>`;
    if (!locked) {
      b.addEventListener('click', () => {
        if (coop.role === 'client') return;
        sound.ensure();
        sound.click();
        openBriefing(i);
      });
    }
    wrap.appendChild(b);
  });
  const cont = document.getElementById('btnContinue');
  cont.style.display = '';
}

function openBriefing(index) {
  pendingIndex = clamp(index, 0, LEVELS.length - 1);
  const lv = LEVELS[pendingIndex];
  document.getElementById('briefCode').textContent = opLabel(lv);
  document.getElementById('briefName').textContent = lv.name;
  const objLines = lv.objectives.map((o) => `<span class="objline">▸ ${o.label}</span>`).join('<br>');
  document.getElementById('briefText').innerHTML =
    `${lv.intro}<br><br>${objLines}<br><span class="warn">▸ Extraction: zone marked on the tacmap</span>`;
  show('brief');
}

function deploy() {
  sound.ensure();
  if (coop.role === 'host') {
    show(null);
    game._wantWeapon = null;
    coop.startMission(pendingIndex);
    return;
  }
  show(null);
  game.start(pendingIndex);
}

function toTitle() {
  sound.stopMusic(1.2);
  if (coop.role && coop.inMission) coop.inMission = false;
  game.stop();
  renderCards();
  show('title');
}

function showBuild() {
  const el = document.getElementById('copyrightLine');
  if (el && !el.textContent.includes(BUILD)) el.insertAdjacentText('beforeend', ` · ${BUILD}`);
}

function updateMuteLabel() {
  const b = document.querySelector('[data-action="mute"]');
  if (b) b.textContent = sound.muted ? 'SOUND: OFF' : 'SOUND: ON';
}

function updateMusicLabel() {
  const b = document.querySelector('[data-action="music"]');
  if (b) b.textContent = sound.musicMuted ? 'MUSIC: OFF' : 'MUSIC: ON';
}


// ---- co-op lobby ---------------------------------------------------------

let coopMode = 'join';

function setCoopStatus(text) {
  const el = document.getElementById('coopStatus');
  if (el) el.textContent = text || '';
}

function setCoopStrip(on) {
  syncLeaveButton();
  const bar = document.getElementById('coopBar');
  if (bar) bar.classList.toggle('hidden', !on);
  document.querySelectorAll('.coopEntry').forEach((b) => b.classList.toggle('hidden', on));
}

function shareText() {
  if (coop.room) return `CODE ${coop.room}`;
  if (coop.shareAddr) return coop.shareAddr;
  if (location.protocol === 'https:') return `wss://${location.host}`;
  return coop.ip ? `http://${coop.ip}:${coop.port}/` : location.host;
}

function renderCoopBar(roster, role) {
  syncLeaveButton();
  setCoopStrip(true);
  const list = roster && roster.length ? roster : [];
  const share = document.getElementById('coopShare');
  if (share) {
    share.textContent = shareText();
    share.title = 'Click to copy';
  }
  const kind = document.getElementById('coopKind');
  if (kind) kind.textContent = coop.room ? 'ONLINE' : 'LAN';
  const box = document.getElementById('coopPlayers');
  if (box) {
    box.innerHTML = list.map((r) => {
      const me = r.id === coop.myId ? ' (YOU)' : '';
      const host = r.id === (list[0] && list[0].id) ? ' ★' : '';
      return `<span class="coopPlayer">${escapeHtml(r.name)}${host}${me}</span>`;
    }).join('');
  }
  const state = document.getElementById('coopState');
  if (state) {
    state.textContent = role === 'host'
      ? `${list.length}/4 AGENTS`
      : 'WAITING FOR THE HOST';
  }
}

function escapeHtml(t) {
  return String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// "192.168.1.20" -> "192.168.1.20:12000", "http://box:8080/x" -> "box:8080"
function cleanShareAddr(raw) {
  let a = String(raw || '').trim();
  if (!a) return '';
  a = a.replace(/^[a-z]+:\/\//i, '').replace(/\/+$/, '');
  a = a.replace(/\/.*$/, '');
  return a;
}

async function refreshNetInfo() {
  const info = await coop.info();
  if (!info) return;
  coop.infoCache = info;
  const live = !!info.host && coop.role !== 'host';
  const btn = document.querySelector('.coopEntry[data-action="join"]');
  if (btn) {
    btn.textContent = live ? 'JOIN LIVE SESSION' : 'JOIN CO-OP';
    btn.classList.toggle('live', live);
  }
}

setInterval(() => {
  if (game.state === 'title' && !coop.role && !document.hidden) refreshNetInfo();
}, 3000);
refreshNetInfo();

// bumped with every release so a stale copy is easy to spot in the footer
const BUILD = '2026-12-31c';
let netMode = location.protocol === 'https:' ? 'online' : 'lan';
let connecting = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomCode() {
  let out = '';
  for (let i = 0; i < 4; i++) out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return out;
}

function applyNetMode() {
  const https = location.protocol === 'https:';
  // a secure page cannot open a socket to the local network: no point offering it
  if (https) netMode = 'online';
  const online = netMode === 'online';
  const lanSeg = document.querySelector('#coopSwitch .seg[data-mode="lan"]');
  if (lanSeg) {
    lanSeg.classList.toggle('off', https);
    lanSeg.setAttribute('aria-disabled', https ? 'true' : 'false');
    lanSeg.title = https ? 'Same Wi-Fi needs the game served by the host machine' : '';
  }
  const isHost = coopMode === 'host';
  document.querySelectorAll('#coopSwitch .seg').forEach((b) => {
    b.classList.toggle('on', b.dataset.mode === netMode);
  });
  document.getElementById('coopCodeRow').classList.toggle('hidden', !online);
  document.getElementById('coopAddrRow').classList.toggle('hidden', online || isHost);
  const stored = localStorage.getItem('sv-coop-share') || '';
  document.getElementById('coopShareAuto').classList.toggle('hidden', online || !isHost || !!stored);
  document.getElementById('coopShareRow').classList.toggle('hidden', online || !isHost || !stored);
  const code = document.getElementById('coopCode');
  if (online && !code.value) code.value = randomCode();
  document.getElementById('coopGo').classList.remove('hidden');
  document.getElementById('coopHint').textContent = online
    ? (isHost
      ? 'A room code is ready: share the page link and the code, up to 4 agents can join.'
      : 'Type the room code the host gave you, then CONNECT.')
    : (isHost
      ? 'This machine hosts the run: share the address below, everyone joins from the same Wi-Fi.'
      : (coop.infoCache && coop.infoCache.host && coop.infoCache.self !== true
        ? 'A session is live on this machine — the address is already filled in.'
        : 'Type the address the host gave you (the IP alone is enough), on the same Wi-Fi.'));
}

function detectedAddr() {
  const info = coop.infoCache;
  if (info && info.ip) return `${info.ip}:${info.port || location.port || 12000}`;
  return location.host;
}

function shareAddress() {
  return localStorage.getItem('sv-coop-share') || detectedAddr();
}

function isLoopback(addr) {
  return /^(localhost|127\.|\[::1\]|0\.0\.0\.0)/i.test(String(addr || ''));
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    game.toast('COPIED', 1200);
  } catch (e) {
    game.toast('COPY FAILED — SELECT IT BY HAND', 2000);
  }
}

function openCoop(mode) {
  coopMode = mode;
  setCoopStatus('');
  document.getElementById('coopTitle').textContent = mode === 'host' ? 'HOST A SESSION' : 'JOIN A SESSION';
  const manual = document.getElementById('coopShareAddr');
  const stored = localStorage.getItem('sv-coop-share') || '';
  document.getElementById('coopShareAutoVal').textContent = shareAddress();
  const warn = document.getElementById('coopShareWarn');
  if (warn) {
    const bad = !coop.room && isLoopback(shareAddress());
    warn.classList.toggle('hidden', !bad);
    warn.textContent = bad
      ? 'That address only works on this computer. Start the game with start-server and share the address it prints.'
      : '';
  }
  if (mode === 'host' && stored && !manual.value) manual.value = stored;
  applyNetMode();
  const addr = document.getElementById('coopAddr');
  if (mode === 'join' && !addr.value) addr.value = location.host;
  const name = document.getElementById('coopName');
  if (!name.value) name.value = localStorage.getItem('sv-coop-name') || (game.touch ? 'AGENT' : 'VECTOR');
  show('coop');
}

async function coopConnect() {
  const name = (document.getElementById('coopName').value || 'AGENT').slice(0, 14);
  const typed = document.getElementById('coopAddr').value.trim();
  const addr = typed || location.host;
  const online = netMode === 'online';
  const room = (document.getElementById('coopCode').value || '')
    .toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (online && room.length < 4) {
    setCoopStatus('TYPE A 4 CHARACTER CODE');
    return;
  }
  const opts = online ? { relay: relayUrl(), room } : {};
  try { localStorage.setItem('sv-coop-name', name); } catch (e) { /* private mode */ }
  const btn = document.getElementById('coopGo');
  btn.disabled = true;
  connecting = true;
  setCoopStatus('CONNECTING…');
  try {
    if (coopMode === 'host') {
      const manual = cleanShareAddr(document.getElementById('coopShareAddr').value);
      const info = await coop.host(name, opts);
      coop.shareAddr = manual
        ? (/:\d+$/.test(manual) || manual.includes('://') ? manual : `${manual}:${location.port || 12000}`)
        : '';
      try {
        if (coop.shareAddr) localStorage.setItem('sv-coop-share', coop.shareAddr);
        else localStorage.removeItem('sv-coop-share');
      } catch (e) { /* private mode */ }
      setCoopStatus('');
      renderCoopBar(info.roster, 'host');
      show('title');
      renderCards();
    } else {
      // a host may still be typing the code: keep trying for a while
      const deadline = Date.now() + 20000;
      for (;;) {
        try {
          await coop.join(name, addr, opts);
          break;
        } catch (err) {
          const code = String(err && err.message);
          coop.leave();
          if (online && code === 'NO_HOST' && Date.now() < deadline) {
            setCoopStatus(`WAITING FOR THE HOST IN ${room}…`);
            await sleep(1500);
            continue;
          }
          throw err;
        }
      }
      renderCoopBar(coop.roster, 'client');
      show('title');
      renderCards();
    }
  } catch (err) {
    coop.leave();
    setCoopStatus(connectError(String(err && err.message), online, room, addr));
  } finally {
    connecting = false;
    btn.disabled = false;
  }
}

function connectError(code, online, room, addr) {
  if (code === 'HOST_TAKEN') return `ROOM ${room} ALREADY HAS A HOST — PICK ANOTHER CODE`;
  if (code === 'NO_HOST') return `NO HOST IN ROOM ${room} — CHECK THE CODE WITH THE HOST`;
  if (online) {
    if (code === 'UNREACHABLE') return 'RELAY UNREACHABLE — CHECK THE INTERNET';
    if (code === 'TIMEOUT') return 'NO ANSWER FROM THE RELAY — TRY AGAIN';
    return `FAILED: ${code}`;
  }
  if (code === 'TIMEOUT') return 'NO ANSWER — IS THE SERVER RUNNING ON THE HOST MACHINE? FIREWALL?';
  if (code === 'UNREACHABLE') {
    return /^(localhost|127\.|\[::1\])/i.test(addr)
      ? 'USE THE HOST IP, NOT LOCALHOST'
      : 'CANNOT REACH THAT ADDRESS — SAME WI-FI? FIREWALL?';
  }
  if (code === 'BAD_ADDRESS') return 'CHECK THE ADDRESS';
  return `FAILED: ${code}`;
}

function syncLeaveButton() {
  const inCoop = !!coop.role;
  const resume = document.getElementById('btnResume');
  const restart = document.getElementById('btnRestart');
  const leave = document.getElementById('btnLeaveCoop');
  if (resume) resume.textContent = inCoop ? 'BACK TO MISSION' : 'RESUME';
  if (restart) restart.classList.toggle('hidden', inCoop);
  if (leave) leave.classList.toggle('hidden', !inCoop);
}

function leaveCoop() {
  coop.leave();
  setCoopStrip(false);
  game.stop();
  renderCards();
  show('title');
}

const mapOverlay = document.getElementById('mapOverlay');
if (game.touch) {
  document.getElementById('minimapLabel').textContent = 'TACMAP';
  document.getElementById('mapHint').textContent = 'TAP TO CLOSE';
}
const bigMap = document.getElementById('bigmap');

function renderBigMap() {
  if (!game.mapOpen || !game.world) return;
  document.getElementById('mapTitle').textContent = `TACMAP — ${LEVELS[pendingIndex].name}`;
  game.renderer.drawBigMap(game, bigMap);
}

game.setCallbacks({
  onMap: (open) => {
    mapOverlay.classList.toggle('hidden', !open);
    if (open) renderBigMap();
  },
  onCoopMenu: () => {
    game.keys.clear();
    syncLeaveButton();
    show('pause');
  },
  onPause: (paused) => {
    if (paused && game.mapOpen) game.toggleMap();
    if (paused) show('pause');
    else show(null);
  },
  onWin: (stats) => handleWin(stats),
  onLose: () => handleLose(),
});

function handleWin(stats) {
  if (game.mapOpen) game.toggleMap();
  {
    if (pendingIndex + 1 > unlocked && pendingIndex + 1 < LEVELS.length) {
      unlocked = pendingIndex + 1;
      saveProgress();
    }
    const wrap = document.getElementById('winStats');
    wrap.innerHTML = `
      <div class="stat"><div class="v">${formatTime(stats.time)}</div><div class="k">TIME</div></div>
      <div class="stat"><div class="v">${stats.kills}</div><div class="k">NEUTRALIZED</div></div>
      <div class="stat"><div class="v">${stats.takedowns}</div><div class="k">STEALTH KILLS</div></div>
      <div class="stat"><div class="v">${stats.alarms}</div><div class="k">ALARMS</div></div>
    `;
    const next = document.querySelector('[data-action="next"]');
    next.style.display = pendingIndex + 1 < LEVELS.length ? '' : 'none';
    show('win');
  }
}

function handleLose() {
  if (game.mapOpen) game.toggleMap();
  document.getElementById('failText').textContent = coop.role
    ? `THE TEAM WAS NEUTRALIZED IN ${LEVELS[pendingIndex].name}.`
    : `VECTOR was neutralized in ${LEVELS[pendingIndex].name}. The enemy is at maximum alert.`;
  show('fail');
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  sound.ensure();
  sound.click();
  const action = btn.dataset.action;
  if (action === 'continue') openBriefing(unlocked);
  else if (action === 'host') openCoop('host');
  else if (action === 'join') openCoop('join');
  else if (action === 'coopConnect') coopConnect();
  else if (action === 'netMode') {
    const wanted = e.target.dataset.mode === 'online' ? 'online' : 'lan';
    if (wanted === 'lan' && location.protocol === 'https:') {
      setCoopStatus('SAME WI-FI NEEDS THE GAME SERVED BY THE HOST PC — start-server, then http://192.168.x.x:12000');
      return;
    }
    netMode = wanted;
    setCoopStatus('');
    applyNetMode();
  }
  else if (action === 'copyShare') copyText(`http://${shareAddress()}/`);
  else if (action === 'editShare') {
    document.getElementById('coopShareAuto').classList.add('hidden');
    const row = document.getElementById('coopShareRow');
    row.classList.remove('hidden');
    document.getElementById('coopShareAddr').focus();
  }
  else if (action === 'coopLeave') leaveCoop();
  else if (action === 'help') show('help');
  else if (action === 'backToTitle') toTitle();
  else if (action === 'deploy') { lockLandscape(); deploy(); }
  else if (action === 'resume') {
    if (coop.role) {
      game.keys.clear();
      show(null);
    } else game.togglePause();
  }
  else if (action === 'restart') deploy();
  else if (action === 'quit') toTitle();
  else if (action === 'next') openBriefing(Math.min(pendingIndex + 1, LEVELS.length - 1));
  else if (action === 'mute') {
    sound.setMuted(!sound.muted);
    updateMuteLabel();
updateMusicLabel();
  }
  else if (action === 'music') {
    sound.setMusicMuted(!sound.musicMuted);
    updateMusicLabel();
  }
});

document.getElementById('coopShare').addEventListener('click', async () => {
  const text = coop.room
    ? `${location.origin}${location.pathname} — room code ${coop.room}`
    : shareText();
  try {
    await navigator.clipboard.writeText(text);
    game.toast('ADDRESS COPIED', 1200);
  } catch (e) {
    game.toast('COPY FAILED — SELECT IT', 1600);
  }
});

document.getElementById('minimapWrap').addEventListener('click', (e) => {
  e.stopPropagation();
  game.toggleMap();
});
document.getElementById('minimapWrap').addEventListener('keydown', (e) => {
  if (e.code === 'Enter' || e.code === 'Space') {
    e.preventDefault();
    game.toggleMap();
  }
});
document.getElementById('mapClose').addEventListener('click', (e) => {
  e.stopPropagation();
  if (game.mapOpen) game.toggleMap();
});
mapOverlay.addEventListener('click', (e) => {
  if (e.target === mapOverlay && game.mapOpen) game.toggleMap();
});
window.addEventListener('resize', () => { if (game.mapOpen) renderBigMap(); });

const missionPanel = document.getElementById('missionPanel');
document.getElementById('missionHeader').addEventListener('click', (e) => {
  e.stopPropagation();
  missionPanel.classList.toggle('collapsed');
});

function updateOrientation() {
  const portrait = window.innerHeight > window.innerWidth;
  document.documentElement.classList.toggle('portrait', portrait);
  if (!game.touch) return;
  if (portrait && game.state === 'playing') {
    game.togglePause();
    game.pausedByRotate = true;
  } else if (!portrait && game.state === 'paused' && game.pausedByRotate) {
    game.pausedByRotate = false;
    game.togglePause();
  }
}

function lockLandscape() {
  if (!game.touch) return;
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!req) return;
  try {
    Promise.resolve(req.call(el, { navigationUI: 'hide' })).then(() => {
      if (screen.orientation && screen.orientation.lock) {
        return screen.orientation.lock('landscape').catch(() => {});
      }
    }).catch(() => {});
  } catch (e) { /* fullscreen refused */ }
}

document.getElementById('btnRotate').addEventListener('click', (e) => {
  e.stopPropagation();
  lockLandscape();
});
window.addEventListener('resize', updateOrientation);
window.addEventListener('orientationchange', () => setTimeout(updateOrientation, 150));

window.addEventListener('pointerdown', () => sound.ensure(), { once: false });
window.addEventListener('keydown', () => sound.ensure(), { once: false });

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  coop.tick(dt);
  game.frame(dt);
  requestAnimationFrame(loop);
}

renderCards();
updateMuteLabel();
showBuild();
show('title');
updateOrientation();
requestAnimationFrame(loop);
