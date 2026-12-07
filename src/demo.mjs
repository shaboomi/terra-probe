// Deterministic synthetic surface; it never opens a machine connection.
export class DemoWire {
  constructor({ delay = 30 } = {}) { this.delay = delay; this.position = [3, 3, 0]; this.pressed = false; this.closed = false; this.commands = []; this.receive = () => {}; }
  emit(s) { setTimeout(() => { if (!this.closed) this.receive(s); }, this.delay); }
  send(command) {
    if (this.closed) throw Error('Demo disconnected.');
    this.commands.push(command);
    const c = command.trim();
    if (c === '?') return this.emit(`<Idle|MPos:${this.position.join(',')}|FS:0,0${this.pressed ? '|Pn:P' : ''}>\r\n`);
    if (command === '\x18') { this.closed = true; return; }
    if (c === '$I') return this.emit('[VER:3.9:FluidNC demo]\r\nok\r\n');
    if (c === '$CD') return this.emit('report_inches: false\r\nok\r\n');
    if (c === '$HX') this.position[0] = 3;
    else if (c === '$HY') this.position[1] = 3;
    else if (c.includes('G38.2')) {
      const [x, y, z] = this.position, depth = Math.abs(Number(/Z(-?[\d.]+)/.exec(c)[1]));
      const contact = -2.4 + 0.38 * Math.sin(x / 130) + 0.24 * Math.cos(y / 100) + x / 2500;
      if (this.pressed || contact < z - depth || contact > z) return this.emit('[PRB:0,0,0:0]\r\nALARM:5\r\n');
      this.position[2] = Math.round(contact * 1000) / 1000; this.pressed = true;
      return this.emit(`[PRB:${this.position.join(',')}:1]\r\nok\r\n`);
    } else if (c.includes('G53')) {
      for (const [i, axis] of ['X', 'Y', 'Z'].entries()) { const m = new RegExp(`${axis}(-?[\\d.]+)`).exec(c); if (m) this.position[i] = Number(m[1]); }
      if (c.includes('Z')) this.pressed = false;
    }
    this.emit('ok\r\n');
  }
  close() { this.closed = true; }
}
