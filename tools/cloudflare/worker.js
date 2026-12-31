// Silent Vector relay for Cloudflare Workers + Durable Objects.
//
// The host browser runs the game and sends snapshots; this only relays frames
// between the sockets of one room. One Durable Object per room code, so idle
// rooms cost nothing and players never see another session.

function send(ws, obj) {
  try { ws.send(JSON.stringify(obj)); } catch (e) { /* socket already gone */ }
}

export class Hub {
  constructor(state) {
    this.state = state;
  }

  sockets() { return this.state.getWebSockets(); }
  meta(ws) { return ws.deserializeAttachment() || {}; }
  patch(ws, p) { ws.serializeAttachment({ ...this.meta(ws), ...p }); }

  roster() {
    return this.sockets()
      .map((s) => this.meta(s))
      .filter((m) => m.joined)
      .map((m) => ({ id: m.id, name: m.name || 'AGENT' }))
      .sort((a, b) => a.id - b.id);
  }

  hostSocket() {
    return this.sockets().find((s) => this.meta(s).isHost) || null;
  }

  async fetch(request) {
    if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
      return new Response('websocket only', { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const used = new Set(this.sockets().map((s) => this.meta(s).id));
    let id = 1;
    while (used.has(id)) id++;
    server.serializeAttachment({ id, name: '', isHost: false, joined: false });
    this.state.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, raw) {
    let msg;
    try {
      msg = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw));
    } catch (e) {
      return;
    }
    const me = this.meta(ws);
    const t = msg.t;

    if (t === 'host') {
      const host = this.hostSocket();
      if (host && host !== ws) { send(ws, { t: 'error', msg: 'HOST_TAKEN' }); return; }
      this.patch(ws, { isHost: true, joined: true, name: String(msg.name || 'HOST').slice(0, 14) });
      send(ws, { t: 'hosted', id: me.id, room: msg.room || '', players: this.roster() });
      return;
    }

    if (t === 'join') {
      const host = this.hostSocket();
      if (!host) { send(ws, { t: 'error', msg: 'NO_HOST' }); return; }
      this.patch(ws, { joined: true, name: String(msg.name || 'AGENT').slice(0, 14) });
      send(ws, { t: 'hello', id: me.id, players: this.roster() });
      send(host, { t: 'peer', id: me.id, name: this.meta(ws).name });
      return;
    }

    if (t === 'in') {
      const host = this.hostSocket();
      if (host && host !== ws) {
        msg.from = me.id;
        send(host, msg);
      }
      return;
    }

    if (t === 'snap' || t === 'lobby' || t === 'start' || t === 'end' || t === 'say') {
      if (!me.isHost) return;
      for (const s of this.sockets()) if (s !== ws) send(s, msg);
      return;
    }

    if (t === 'leave') {
      try { ws.close(1000, 'leave'); } catch (e) { /* already closed */ }
    }
  }

  webSocketClose(ws) {
    const me = this.meta(ws);
    if (me.isHost) {
      for (const s of this.sockets()) if (s !== ws) send(s, { t: 'host-left' });
    } else {
      const host = this.hostSocket();
      if (host && host !== ws) send(host, { t: 'peer-left', id: me.id });
    }
    try { ws.close(); } catch (e) { /* already closed */ }
  }

  webSocketError(ws) {
    this.webSocketClose(ws);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/ws') {
      const room = (url.searchParams.get('room') || '')
        .toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      if (!room) return new Response('missing room code', { status: 400 });
      return env.HUB.get(env.HUB.idFromName(room)).fetch(request);
    }
    if (url.pathname === '/health') return new Response('ok');
    return new Response(
      'SILENT VECTOR relay. Open a WebSocket on /ws?room=CODE (4 to 6 letters or digits).\n',
      { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
    );
  },
};
