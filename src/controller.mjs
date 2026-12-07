import { grid, validateSettings, acceptSample, makeMesh } from './mesh.mjs';
export class Controller {
  constructor(protocol, source, update = () => {}) {
    this.p = protocol; this.source = source; this.update = update; this.busy = false;
    this.state = { phase: 'connected', source, message: 'Connected. Check the probe switch before homing.', switchStage: 0, homed: false, samples: [], settings: null, safeZ: null, mesh: null, progress: 0 };
  }
  emit(patch) { Object.assign(this.state, patch); this.update(this.state); }
  fault(error) { this.emit({ phase: 'fault', homed: false, switchStage: 0, message: error.message }); }
  async exclusive(fn) {
    if (this.busy) throw Error('Another operation is running.');
    if (this.p.dead) throw Error('Reconnect before continuing.');
    this.busy = true;
    try { return await fn(); } catch (e) { this.p.stop(e.message); this.fault(e); throw e; } finally { this.busy = false; }
  }
  async initialize() {
    const info = await this.p.command('$I');
    if (!info.lines.some(l => /FluidNC/i.test(l))) throw Error('This app requires FluidNC firmware.');
    const config = await this.p.command('$CD', 15000);
    if (!config.lines.some(l => /^report_inches:\s*false\s*$/i.test(l))) throw Error('Set report_inches: false in FluidNC before connecting. Units could not be confirmed.');
    return this.p.status();
  }
  async checkSwitch() {
    return this.exclusive(async () => {
      const s = await this.p.status();
      if (!['Idle', 'Alarm'].includes(s.state)) throw Error(`Switch check requires Idle or Alarm; controller is ${s.state}.`);
      if (s.toolsetter) throw Error('Toolsetter is active. Use only the configured probe input.');
      const expected = this.state.switchStage === 1;
      if (s.probe !== expected) throw Error(expected ? 'Probe did not trigger. Check wiring and press the switch.' : 'Probe is active while released. Check wiring or polarity.');
      const stage = this.state.switchStage + 1;
      this.emit({ switchStage: Math.min(stage, 3), message: stage === 1 ? 'Now press and hold the switch, then check again.' : stage === 2 ? 'Release the switch, then check again.' : 'Switch checked: released → pressed → released. Ready to home X/Y.' });
    });
  }
  async home(safeConfirmed) {
    if (this.state.switchStage !== 3 || safeConfirmed !== true) throw Error('Check the probe and confirm physical Z clearance first.');
    return this.exclusive(async () => {
      this.emit({ phase: 'homing', homed: false, message: 'Homing X, then Y. Z is not homed.' });
      await this.p.command('$HX', 120000); await this.p.idle();
      await this.p.command('$HY', 120000); const s = await this.p.idle();
      if (!s.mpos || s.probe || s.toolsetter) throw Error('Homing finished without a safe, released probe and machine position.');
      this.emit({ phase: 'ready', homed: true, safeZ: s.mpos[2], message: 'X/Y homed. Current Z is the clearance height for this session.' });
    });
  }
  async run(settings) {
    const s = validateSettings(settings);
    if (!this.state.homed || this.state.switchStage !== 3 || !Number.isFinite(this.state.safeZ)) throw Error('Check the switch and home X/Y first.');
    return this.exclusive(async () => {
      const safeZ = this.state.safeZ, initial = await this.p.status();
      if (initial.state !== 'Idle' || !initial.mpos || Math.abs(initial.mpos[2] - safeZ) > 0.02 || initial.probe || initial.toolsetter) throw Error('Clearance position changed or probe is active. Reconnect and set up again.');
      this.emit({ phase: 'probing', settings: s, samples: [], mesh: null, progress: 0, message: 'Preparing millimetres and bounded probe moves.' });
      // Machine-coordinate XY/retract ignore work offsets; the probe move is incremental.
      await this.p.command('G21 G90 G94');
      const targets = grid(s), samples = [];
      for (const target of targets) {
        const before = await this.p.status();
        if (before.state !== 'Idle' || !before.mpos || Math.abs(before.mpos[2] - safeZ) > 0.02 || before.probe || before.toolsetter) throw Error('Probe did not release at clearance. No lateral move sent.');
        this.emit({ current: target, message: `Measuring point ${samples.length + 1} of ${targets.length}.` });
        await this.p.command(`G90 G53 G1 X${target.x} Y${target.y} F${s.travelFeed}`);
        await this.p.idle();
        const result = await this.p.command(`G91 G38.2 Z-${s.depth} F${s.probeFeed}`, Math.ceil(s.depth / s.probeFeed * 60000 + 15000));
        const sample = acceptSample(target, result.report, safeZ, s.depth, samples);
        // Save the contact before retract, but never call the mesh complete until final clearance.
        samples.push(sample);
        this.emit({ samples: [...samples], progress: samples.length / targets.length, mesh: makeMesh(s, samples, { source: this.source, safeZ }) });
        await this.p.command(`G90 G53 G1 Z${safeZ} F${s.retractFeed}`);
        const after = await this.p.idle();
        if (!after.mpos || Math.abs(after.mpos[2] - safeZ) > 0.02 || after.probe || after.toolsetter) throw Error('Retract did not reach clear, released Z.');
      }
      const mesh = makeMesh(s, samples, { source: this.source, safeZ, complete: true });
      this.emit({ phase: 'complete', current: null, mesh, message: `${samples.length} measurements complete. Z is back at clearance. Export your mesh.` });
      return mesh;
    });
  }
  stop() { this.p.stop(); this.fault(Error('Stopped. Partial measurements retained. Reconnect, check the switch and home again.')); }
}
