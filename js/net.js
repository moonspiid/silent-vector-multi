// LAN co-op transport: the host browser runs the simulation, this server-side
// relay (tools/net-server.py) only forwards messages between browsers.

export const MAX_PLAYERS = 4;

function wsUrl(addr) {
  let a = String(addr || '').trim();
  if (!a) return null;
  // on an https page a plain ws:// socket is blocked: default to wss://
  const hadScheme = /^[a-z]+:\/\//i.test(a);
  // on an https page a plain ws:// socket is blocked: default to wss://
  if (!/^wss?:\/\//i.test(a)) a = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${a}`;
  a = a.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://');
  const m = a.match(/^(wss?:\/\/[^/]+)(.*)$/i);
  if (!m) return null;
  let origin = m[1];
  const bare = origin.replace(/^wss?:\/\//i, '');
  // "192.168.1.20" alone: assume the same port as the page, else the default
  if (!hadScheme && !/^\[[^\]]+\](:\d+)?$/.test(bare) && !/:\d+$/.test(bare)) {
    const port = location.port && location.port !== '443' && location.port !== '80'
      ? location.port : (location.protocol === 'https:' ? '' : '12000');
    if (port) origin += `:${port}`;
  }
  let path = m[2];
  if (!path || path === '/') path = '/ws';
  return origin + path;
}

// Public relay (Cloudflare Worker + Durable Object) used by the ONLINE mode.
// ?relay=wss://your-own-relay/ws overrides it.
const RELAY = 'wss://silent-vector-multi.moonspiid-gmail-com-e9135a.workers.dev/ws';

export function relayUrl() {
  const custom = new URLSearchParams(location.search).get('relay');
  return custom ? wsUrl(custom) : RELAY;
}

export class Coop {
  constructor(game, cb = {}) {
    this.game = game;
    this.cb = cb;
    this.ws = null;
    this.role = null;
    this.shareAddr = '';
    this.room = '';
    this.infoCache = null;
    this.myId = 0;
    this.name = 'AGENT';
    this.roster = [];
    this.ip = '';
    this.port = 0;
    this.inMission = false;
    this.waiters = {};
    this.snapT = 0;
    this.inputTimer = null;
    this.seq = 0;
    this.lastPhase = 'play';
  }

  get connected() {
    return !!this.ws && this.ws.readyState === 1;
  }

  wait(type, ms = 7000) {
    return new Promise((resolve, reject) => {
      const done = () => {
        clearTimeout(t);
        delete this.waiters[type];
        delete this.waiters.error;
      };
      const t = setTimeout(() => {
        done();
        reject(new Error('TIMEOUT'));
      }, ms);
      this.waiters.error = (msg) => {
        done();
        reject(new Error(msg.msg || 'ERROR'));
      };
      this.waiters[type] = (msg) => {
        done();
        resolve(msg);
      };
    });
  }

  send(msg) {
    if (!this.connected) return;
    try {
      this.ws.send(JSON.stringify(msg));
    } catch (e) { /* socket died */ }
  }

  async open(url) {
    const target = wsUrl(url);
    if (!target) throw new Error('BAD_ADDRESS');
    const ws = new WebSocket(target);
    this.ws = ws;
    ws.onmessage = (ev) => this.onMessage(ev.data);
    ws.onclose = () => this.onClose();
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('TIMEOUT')), 7000);
      ws.onopen = () => { clearTimeout(t); resolve(); };
      ws.onerror = () => { clearTimeout(t); reject(new Error('UNREACHABLE')); };
    });
  }

  // What this machine's LAN server says about itself (ip, port, live session).
  async info() {
    try {
      const res = await fetch('/net/info', { cache: 'no-store' });
      if (!res.ok) return null;
      return await res.json();
    } catch (e) {
      return null;
    }
  }

  async host(name, opts = {}) {
    this.role = 'host';
    this.name = (name || 'VECTOR').slice(0, 14);
    await this.open(opts.room ? `${opts.relay}?room=${opts.room}` : location.host);
    const reply = this.wait('hosted');
    this.send({ t: 'host', name: this.name, room: opts.room || '' });
    const msg = await reply;
    this.myId = msg.id;
    this.ip = msg.ip;
    this.port = msg.port;
    this.room = msg.room || opts.room || '';
    this.roster = msg.players || [{ id: this.myId, name: this.name }];
    return { ip: this.ip, port: this.port, roster: this.roster };
  }

  async join(name, addr, opts = {}) {
    this.role = 'client';
    this.name = (name || 'AGENT').slice(0, 14);
    await this.open(opts.room ? `${opts.relay}?room=${opts.room}` : addr);
    const reply = this.wait('hello');
    this.send({ t: 'join', name: this.name });
    const msg = await reply;
    this.myId = msg.id;
    this.room = opts.room || '';
    this.roster = msg.players || [];
    return { id: this.myId, roster: this.roster };
  }

  startMission(levelIndex) {
    const players = this.roster.length ? this.roster : [{ id: this.myId, name: this.name }];
    this.game.start(levelIndex, { mode: 'host', players, localId: this.myId });
    this.inMission = true;
    this.lastPhase = 'play';
    this.send({ t: 'start', level: levelIndex, players, guards: this.game.guardRoster() });
  }

  tick(dt) {
    if (this.role !== 'host' || this.game.mode !== 'host') return;
    if (this.game.phase !== this.lastPhase) {
      this.lastPhase = this.game.phase;
      if (this.game.phase !== 'play') {
        this.send({ t: 'end', ph: this.game.phase, st: this.game.stats });
      }
    }
    if (this.game.state !== 'playing') return;
    this.snapT += dt;
    if (this.snapT >= 0.05) {
      this.snapT = 0;
      this.send(this.game.snapshot());
    }
  }

  leave() {
    this.stopInput();
    this.send({ t: 'leave' });
    if (this.ws) {
      this.ws.onclose = null;
      try { this.ws.close(); } catch (e) { /* already closed */ }
    }
    this.ws = null;
    this.role = null;
    this.inMission = false;
    this.roster = [];
    this.myId = 0;
  }

  stopInput() {
    if (this.inputTimer) clearInterval(this.inputTimer);
    this.inputTimer = null;
  }

  startInput() {
    this.stopInput();
    this.inputTimer = setInterval(() => {
      if (this.game.state !== 'playing' || !this.game.player) return;
      const d = this.game.readLocalInput();
      this.seq++;
      this.send({ t: 'in', seq: this.seq, d });
    }, 33);
  }

  onMessage(raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    const waiter = this.waiters[msg.t];
    if (waiter) waiter(msg);
    switch (msg.t) {
      case 'peer':
        if (!this.roster.some((r) => r.id === msg.id)) {
          this.roster.push({ id: msg.id, name: msg.name });
        }
        this.send({ t: 'lobby', players: this.roster });
        // someone arriving mid-mission gets the running world, not a lobby
        if (this.inMission && this.game.state === 'playing') {
          this.send({
            t: 'start',
            level: this.game.levelIndex,
            players: this.roster,
            guards: this.game.guardRoster(),
          });
        }
        this.cb.onLobby && this.cb.onLobby(this.roster, 'host');
        break;
      case 'peer-left':
        this.roster = this.roster.filter((r) => r.id !== msg.id);
        this.game.remoteInputs.delete(msg.id);
        this.send({ t: 'lobby', players: this.roster });
        this.cb.onLobby && this.cb.onLobby(this.roster, 'host');
        break;
      case 'lobby':
        this.roster = msg.players || [];
        this.cb.onLobby && this.cb.onLobby(this.roster, 'client');
        break;
      case 'in':
        if (this.role === 'host' && msg.d) this.game.remoteInputs.set(msg.from, msg.d);
        break;
      case 'snap':
        if (this.role === 'client' && this.inMission) this.game.applySnapshot(msg);
        break;
      case 'start':
        if (this.role === 'client') {
          this.inMission = true;
          this.game.roster = msg.players || [];
          this.game.startClient(msg.level, {
            players: msg.players || [],
            localId: this.myId,
            name: this.name,
            guards: msg.guards || [],
          });
          this.cb.onStart && this.cb.onStart(msg.level);
        }
        break;
      case 'end':
        if (this.role === 'client') {
          this.game.phase = msg.ph;
          this.game.state = msg.ph === 'win' ? 'won' : 'dead';
          this.cb.onEnd && this.cb.onEnd(msg.ph, msg.st);
        }
        break;
      case 'host-left':
        this.inMission = false;
        this.cb.onHostLeft && this.cb.onHostLeft();
        break;
      case 'error':
        this.cb.onError && this.cb.onError(msg.msg);
        break;
      default:
        break;
    }
  }

  onClose() {
    const role = this.role;
    this.ws = null;
    this.stopInput();
    if (role === 'host') {
      this.cb.onDisconnected && this.cb.onDisconnected();
    } else if (role === 'client') {
      this.cb.onHostLeft && this.cb.onHostLeft();
    }
  }
}
