import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { Protocol } from './src/protocol.mjs';
import { Controller } from './src/controller.mjs';
import { DemoWire } from './src/demo.mjs';

export function validateAddress(address) {
  let url;
  try { url = new URL(address); } catch { throw Error('Enter a WebSocket address such as ws://192.168.1.50:81/.'); }
  if (!['ws:', 'wss:'].includes(url.protocol) || url.username || url.password || url.hash || url.search || address.length > 250) throw Error('Use a plain ws:// or wss:// controller address without credentials or query parameters.');
  const host = url.hostname.toLowerCase();
  if (!(/^(?:10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(host) || /^[a-z0-9-]+\.local$/.test(host) || ['127.0.0.1','localhost'].includes(host))) throw Error('Use a private LAN IP address, localhost or a .local hostname.');
  return url.href;
}
export async function connectWire(address, receive, fault) {
  const socket = new WebSocket(validateAddress(address));
  socket.binaryType = 'arraybuffer';
  socket.addEventListener('message', event => {
    const text = typeof event.data === 'string' ? event.data : new TextDecoder().decode(event.data);
    // ESP3D WebUI control frames are not part of the newline-delimited G-code stream.
    if (/^(CURRENT_ID|ACTIVE_ID|currentID|activeID|PING):/.test(text)) return;
    receive(text);
  });
  socket.addEventListener('close', () => fault(Error('Wi-Fi connection closed. Use the physical stop if motion continues.')));
  socket.addEventListener('error', () => fault(Error('Wi-Fi connection failed. Check the address and close other senders.')));
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.close(); reject(Error('Connection timed out. Check Wi-Fi, WebSocket port and path.')); }, 7000);
    socket.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
    socket.addEventListener('error', () => { clearTimeout(timer); reject(Error('Cannot reach Jackpot3. Check Wi-Fi and WebSocket address.')); }, { once: true });
  });
  return { send: text => { if (socket.readyState !== WebSocket.OPEN) throw Error('Controller disconnected.'); socket.send(text); }, close: () => socket.close() };
}
export function createApp({ wireFactory = connectWire, ownerTimeout = 10000 } = {}) {
  let owner = null, lastSeen = 0, wire = null, controller = null, connecting = false, generation = 0;
  let snapshot = { phase: 'disconnected', message: 'Connect to your Jackpot3 or explore a demo mesh.', samples: [], mesh: null };
  const log = [];
  const record = line => { log.push(line.slice(0, 400)); if (log.length > 160) log.shift(); };
  const update = state => { snapshot = { ...state }; };
  const disconnect = () => {
    generation++; connecting = false;
    const old = controller; controller = null;
    if (old) {
      const reason = 'Disconnected. Reconnect and home before the next run.';
      if (old.busy && ['homing','probing'].includes(old.state.phase)) old.p.stop(reason);
      else old.p.fail(Error(reason));
    }
    wire?.close(); wire = null;
    snapshot = { ...snapshot, phase: 'disconnected', homed: false, switchStage: 0, message: 'Disconnected. Measurements remain available to export.' };
  };
  const timer = setInterval(() => {
    if (owner && Date.now() - lastSeen > ownerTimeout) { disconnect(); owner = null; }
  }, 1000); timer.unref();
  const server = http.createServer(async (req, res) => {
    const port = server.address()?.port;
    const origins = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
    const json = (code, value) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); };
    if (!origins.some(o => o.slice(7) === req.headers.host) || (req.headers.origin && !origins.includes(req.headers.origin))) return json(403, { error: 'Local app origin required.' });
    const url = new URL(req.url, origins[0]);
    try {
      if (url.pathname.startsWith('/api/')) {
        if (req.method !== 'POST') return json(405, { error: 'POST required.' });
        if (req.headers['content-type'] !== 'application/json') return json(415, { error: 'JSON required.' });
        let body = '';
        for await (const chunk of req) { body += chunk; if (body.length > 8192) throw Error('Request too large.'); }
        const data = JSON.parse(body || '{}');
        if (url.pathname === '/api/acquire') {
          if (owner) return json(409, { error: 'Another tab owns this session. Close it and wait 10 seconds.' });
          owner = randomUUID(); lastSeen = Date.now(); return json(200, { token: owner });
        }
        if (!owner || req.headers['x-session'] !== owner) return json(409, { error: 'Session expired or owned by another tab. Reload to reconnect.' });
        lastSeen = Date.now();
        if (url.pathname === '/api/release') { disconnect(); owner = null; return json(200, { ok: true }); }
        if (url.pathname === '/api/state') return json(200, { ...snapshot, connecting, log });
        if (url.pathname === '/api/stop') { controller?.stop(); return json(200, { ok: true }); }
        if (url.pathname === '/api/disconnect') { if (connecting) throw Error('Connection is in progress.'); disconnect(); return json(200, { ok: true }); }
        if (url.pathname === '/api/connect') {
          if (connecting || controller) throw Error('Disconnect the current session first.');
          if (!['hardware', 'demo'].includes(data.source)) throw Error('Choose Wi-Fi or demo.');
          connecting = true;
          const attempt = ++generation, connectionOwner = owner;
          const current = () => attempt === generation && owner === connectionOwner;
          let attemptWire, p, localController;
          try {
            const fault = error => { if (current()) p?.fail(error); };
            attemptWire = data.source === 'demo' ? new DemoWire() : await wireFactory(data.address, text => { if (current()) p?.feed(text); }, fault);
            if (!current()) { attemptWire.close(); throw Error('Connection cancelled because its browser session ended.'); }
            wire = attemptWire;
            p = new Protocol(text => {
              if (!current() && text !== '\x18') throw Error('Connection session ended.');
              record(`> ${text === '\x18' ? '[soft reset]' : text.trim()}`); attemptWire.send(text);
            }, { onLine: line => { if(current()) record(line); }, onFault: error => { if(current()) {
              const moving = localController?.busy && ['homing','probing'].includes(localController.state.phase);
              localController?.fault(error);
              if(moving) try { attemptWire.send('\x18'); } catch {}
            } } });
            if (data.source === 'demo') attemptWire.receive = text => { if(current()) p.feed(text); };
            localController = new Controller(p, data.source, state => { if(current()) update(state); });
            controller = localController;
            await localController.initialize();
            if (!current()) throw Error('Connection session ended.');
            update(localController.state);
          } catch (error) { if(current()) disconnect(); else attemptWire?.close(); throw error; } finally { if(current()) connecting = false; }
          return json(200, { ok: true });
        }
        if (!controller) throw Error('Connect first.');
        if (url.pathname === '/api/check-switch') {
          if (controller.source === 'demo') wire.pressed = controller.state.switchStage === 1;
          await controller.checkSwitch(); return json(200, { ok: true });
        }
        if (url.pathname === '/api/home') { await controller.home(data.safeConfirmed); return json(200, { ok: true }); }
        if (url.pathname === '/api/run') { await controller.run(data.settings); return json(200, { ok: true }); }
        return json(404, { error: 'Unknown action.' });
      }
      if (req.method !== 'GET') return json(405, { error: 'GET required.' });
      const files = { '/': 'index.html', '/style.css': 'style.css', '/src/app.mjs': 'src/app.mjs', '/src/mesh.mjs': 'src/mesh.mjs', '/src/terraforge.mjs': 'src/terraforge.mjs', '/SPEC.md': 'SPEC.md', '/README.md': 'README.md' };
      const file = files[url.pathname];
      if (!file) return json(404, { error: 'Not found.' });
      const content = await readFile(new URL(file, import.meta.url));
      const type = file.endsWith('.mjs') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.md') ? 'text/plain' : 'text/html';
      res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'" }); res.end(content);
    } catch (e) { json(400, { error: e.message }); }
  });
  server.on('close', () => { clearInterval(timer); disconnect(); });
  server.stop = () => { disconnect(); server.close(); };
  return server;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4173), app = createApp();
  app.listen(port, '127.0.0.1', () => console.log(`TerraPen Bed Mesh → http://127.0.0.1:${app.address().port}\nKeep this window open. Ctrl+C stops the local app.`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { app.stop(); setTimeout(() => process.exit(0), 300).unref(); });
}
