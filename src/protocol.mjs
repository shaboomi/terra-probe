import { probeReport, statusReport } from './mesh.mjs';
export class Protocol {
  constructor(send, { timeout = 5000, onLine = () => {}, onFault = () => {} } = {}) {
    this.send = send; this.timeout = timeout; this.onLine = onLine; this.onFault = onFault;
    this.buffer = ''; this.pending = null; this.waiter = null; this.dead = false;
  }
  feed(text) {
    this.buffer += text;
    if (this.buffer.length > 65536) return this.fail(Error('Controller response overflow.'));
    let index;
    while ((index = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, index).trim(); this.buffer = this.buffer.slice(index + 1);
      if (!line) continue;
      this.onLine(line);
      if (this.dead) continue;
      try {
        if (/^(ALARM:|error:|Grbl |\[MSG:Reset)/i.test(line)) { this.fail(Error(`Controller: ${line}`)); continue; }
        const status = statusReport(line);
        if (status && this.waiter) { const w = this.waiter; this.waiter = null; clearTimeout(w.timer); w.resolve(status); }
        const p = this.pending;
        if (!p) continue;
        p.lines.push(line);
        if (line.startsWith('[PRB:')) {
          if (!p.probing || p.report) throw Error('Unexpected or duplicate probe report.');
          p.report = probeReport(line);
          if (!p.report?.success) throw Error('Probe failed to contact within the search distance.');
        }
        if (line === 'ok') {
          if (p.probing && !p.report) throw Error('Probe acknowledged without a successful measurement.');
          clearTimeout(p.timer); this.pending = null; p.resolve({ lines: p.lines, report: p.report });
        }
      } catch (e) { this.fail(e); }
    }
  }
  fail(error) {
    if (this.dead) return;
    this.dead = true;
    for (const key of ['pending', 'waiter']) { const p = this[key]; this[key] = null; if (p) { clearTimeout(p.timer); p.reject(error); } }
    this.onFault(error);
  }
  command(command, timeout = this.timeout) {
    if (this.dead) return Promise.reject(Error('Connection invalid. Disconnect and reconnect before moving.'));
    if (this.pending) return Promise.reject(Error('A command is already in progress.'));
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject, lines: [], probing: command.includes('G38.2'), timer: setTimeout(() => this.fail(Error(`Timed out: ${command}. No automatic retry.`)), timeout) };
      try { this.send(command + '\n'); } catch (e) { this.fail(e); }
    });
  }
  status(timeout = this.timeout) {
    if (this.dead) return Promise.reject(Error('Controller connection is invalid.'));
    if (this.waiter) return Promise.reject(Error('Status request already pending.'));
    return new Promise((resolve, reject) => {
      this.waiter = { resolve, reject, timer: setTimeout(() => this.fail(Error('No fresh controller status.')), timeout) };
      try { this.send('?'); } catch (e) { this.fail(e); }
    });
  }
  async idle(timeout = 120000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const s = await this.status();
      if (s.state === 'Idle') return s;
      if (!['Run', 'Home', 'Jog'].includes(s.state)) throw Error(`Controller is ${s.state}; motion stopped.`);
      await new Promise(r => setTimeout(r, 80));
    }
    this.fail(Error('Motion did not finish before its deadline.'));
    throw Error('Motion deadline exceeded.');
  }
  stop(reason = 'Stopped by operator. Reconnect and home again.') {
    try { this.send('\x18'); } catch { /* Physical stop is required if the link is lost. */ }
    this.fail(Error(reason));
  }
}
