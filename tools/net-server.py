#!/usr/bin/env python3
"""LAN server for SILENT VECTOR co-op: static files + WebSocket relay.

    python3 tools/net-server.py [port]

The player who runs this is the host: the game simulation runs in their
browser, this server only serves the files and relays messages. Clients open
the printed address in a browser on the same Wi-Fi.

No dependencies, stdlib only.
"""
import base64
import hashlib
import json
import os
import socket
import struct
import sys
import threading
import time
import http.server

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 12000
GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('192.168.255.255', 9))
        return s.getsockname()[0]
    except OSError:
        pass
    finally:
        s.close()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if not ip.startswith('127.'):
                return ip
    except OSError:
        pass
    return '127.0.0.1'


class Peer:
    def __init__(self, sock, rfile):
        self.sock = sock
        self.rfile = rfile
        self.id = 0
        self.name = ''
        self.is_host = False
        self.alive = True
        self.lock = threading.Lock()

    def send(self, obj):
        data = json.dumps(obj, separators=(',', ':')).encode()
        head = bytearray([0x81])
        n = len(data)
        if n < 126:
            head.append(n)
        elif n < 65536:
            head.append(126)
            head += struct.pack('>H', n)
        else:
            head.append(127)
            head += struct.pack('>Q', n)
        with self.lock:
            try:
                self.sock.sendall(bytes(head) + data)
            except OSError:
                self.alive = False

    def send_pong(self, payload):
        head = bytearray([0x8A])
        n = len(payload)
        if n < 126:
            head.append(n)
        else:
            head.append(126)
            head += struct.pack('>H', n)
        with self.lock:
            try:
                self.sock.sendall(bytes(head) + payload)
            except OSError:
                self.alive = False


class Hub:
    def __init__(self):
        self.lock = threading.Lock()
        self.peers = {}
        self.next_id = 1
        self.host = None

    def add(self, peer):
        with self.lock:
            peer.id = self.next_id
            self.next_id += 1
            self.peers[peer.id] = peer
        return peer.id

    def remove(self, peer):
        with self.lock:
            self.peers.pop(peer.id, None)
            was_host = self.host is peer
            if was_host:
                self.host = None
            others = [p for p in self.peers.values()]
        if was_host:
            for p in others:
                p.send({'t': 'host-left'})
        elif self.host:
            self.host.send({'t': 'peer-left', 'id': peer.id})

    def clients(self):
        with self.lock:
            return [p for p in self.peers.values() if not p.is_host]

    def roster(self):
        with self.lock:
            return [{'id': p.id, 'name': p.name} for p in self.peers.values()]


HUB = Hub()


class Handler(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, fmt, *args):
        if '/ws' in self.path:
            return
        sys.stderr.write('%s - %s\n' % (self.address_string(), fmt % args))

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_GET(self):
        if self.path.startswith('/net/info'):
            body = json.dumps({'ip': lan_ip(), 'port': PORT, 'host': HUB.host is not None}).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if self.path.split('?')[0] == '/ws':
            self.do_ws()
            return
        # dotfiles (.git, .secrets) must never leave the machine
        if any(part.startswith('.') for part in self.path.split('?')[0].split('/')):
            self.send_error(404, 'Not Found')
            return
        super().do_GET()

    def do_ws(self):
        key = self.headers.get('Sec-WebSocket-Key')
        if not key:
            self.send_error(400, 'WebSocket only')
            return
        accept = base64.b64encode(hashlib.sha1((key + GUID).encode()).digest()).decode()
        self.send_response(101, 'Switching Protocols')
        self.send_header('Upgrade', 'websocket')
        self.send_header('Connection', 'Upgrade')
        self.send_header('Sec-WebSocket-Accept', accept)
        self.end_headers()
        self.wfile.flush()

        peer = Peer(self.connection, self.rfile)
        HUB.add(peer)
        try:
            self.ws_loop(peer)
        except (OSError, ValueError, struct.error):
            pass
        finally:
            peer.alive = False
            HUB.remove(peer)
            self.close_connection = True

    def ws_loop(self, peer):
        rf = self.rfile
        buf = b''
        while peer.alive:
            head = rf.read(2)
            if len(head) < 2:
                break
            opcode = head[0] & 0x0F
            masked = head[1] & 0x80
            n = head[1] & 0x7F
            if n == 126:
                n = struct.unpack('>H', rf.read(2))[0]
            elif n == 127:
                n = struct.unpack('>Q', rf.read(8))[0]
            mask = rf.read(4) if masked else b'\0\0\0\0'
            data = bytearray(rf.read(n))
            for i in range(n):
                data[i] ^= mask[i & 3]
            if opcode == 0x8:
                break
            if opcode == 0x9:
                peer.send_pong(bytes(data))
                continue
            if opcode not in (0x1, 0x2):
                continue
            buf += bytes(data)
            try:
                msg = json.loads(buf)
                buf = b''
            except ValueError:
                continue
            self.handle_msg(peer, msg)

    def handle_msg(self, peer, msg):
        t = msg.get('t')
        if t == 'host':
            if HUB.host is not None and HUB.host is not peer:
                peer.send({'t': 'error', 'msg': 'HOST_TAKEN'})
                return
            peer.is_host = True
            peer.name = str(msg.get('name') or 'HOST')[:14]
            HUB.host = peer
            peer.send({'t': 'hosted', 'id': peer.id, 'ip': lan_ip(), 'port': PORT,
                       'players': HUB.roster()})
        elif t == 'join':
            peer.name = str(msg.get('name') or 'AGENT')[:14]
            peer.send({'t': 'hello', 'id': peer.id, 'players': HUB.roster()})
            if HUB.host:
                HUB.host.send({'t': 'peer', 'id': peer.id, 'name': peer.name})
            else:
                peer.send({'t': 'error', 'msg': 'NO_HOST'})
        elif t == 'in':
            if HUB.host and HUB.host is not peer:
                msg['from'] = peer.id
                HUB.host.send(msg)
        elif t in ('snap', 'lobby', 'start', 'end', 'say'):
            if peer.is_host:
                for c in HUB.clients():
                    c.send(msg)
        elif t == 'leave':
            peer.alive = False
            try:
                peer.sock.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass


def main():
    os.chdir(ROOT)
    ip = lan_ip()
    print('SILENT VECTOR - LAN co-op server', flush=True)
    print('  open on this computer : http://%s:%d/' % (ip, PORT), flush=True)
    print('  open on the phones    : http://%s:%d/' % (ip, PORT), flush=True)
    print('  keep this window open, Ctrl+C to stop', flush=True)
    srv = http.server.ThreadingHTTPServer(('0.0.0.0', PORT), Handler)
    srv.daemon_threads = True
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print('\nbye')
    finally:
        srv.server_close()


if __name__ == '__main__':
    main()
