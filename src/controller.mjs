import { grid, validateSettings, acceptSample, makeMesh } from './mesh.mjs';
export function motionDeadline(from, to, feed) {
  if (![...from,...to,feed].every(Number.isFinite) || feed <= 0) throw Error('Invalid move deadline inputs.');
  return Math.min(1800000, Math.ceil(Math.hypot(...to.map((v,i)=>v-from[i])) / feed * 60000 * 1.25 + 15000));
}
function clearance(status, safeZ, { target = null, allowAlarm = false } = {}) {
  if ((!allowAlarm || status.state !== 'Alarm') && status.state !== 'Idle') throw Error(`Controller is ${status.state}; clearance is not confirmed.`);
  if (!status.mpos || status.positionMode !== 'machine') throw Error('Machine position required. Set FluidNC status reporting to MPos ($10=1), then reconnect.');
  if (Math.abs(status.mpos[2]-safeZ)>0.02 || status.probe || status.toolsetter) throw Error('Z clearance changed or a probe input is active. No next motion sent.');
  if (target && (Math.abs(status.mpos[0]-target.x)>0.05 || Math.abs(status.mpos[1]-target.y)>0.05)) throw Error('XY travel did not reach the requested measurement point.');
}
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
    const status = await this.p.status();
    if (!status.mpos || status.positionMode !== 'machine') throw Error('Machine position reporting is required. Set FluidNC $10=1 in its own console, then reconnect. No motion sent.');
    if (!['Idle','Alarm'].includes(status.state)) throw Error(`Controller is ${status.state}. Stop other jobs before connecting.`);
    return status;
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
      const before = await this.p.status();
      if (!before.mpos) throw Error('No machine position for safe homing.');
      const safeZ = before.mpos[2]; clearance(before,safeZ,{allowAlarm:true});
      await this.p.command('$HX', 120000); clearance(await this.p.idle(),safeZ);
      clearance(await this.p.status(),safeZ);
      await this.p.command('$HY', 120000); const s = await this.p.idle();
      clearance(s,safeZ);
      this.emit({ phase: 'ready', homed: true, safeZ: s.mpos[2], message: 'X/Y homed. Current Z is the clearance height for this session.' });
    });
  }
  async run(settings) {
    const s = validateSettings(settings);
    if (!this.state.homed || this.state.switchStage !== 3 || !Number.isFinite(this.state.safeZ)) throw Error('Check the switch and home X/Y first.');
    return this.exclusive(async () => {
      const safeZ = this.state.safeZ, initial = await this.p.status();
      clearance(initial,safeZ);
      this.emit({ phase: 'probing', settings: s, samples: [], mesh: null, progress: 0, message: 'Preparing millimetres and bounded probe moves.' });
      // Machine-coordinate XY/retract ignore work offsets; the probe move is incremental.
      await this.p.command('G21 G90 G94');
      const targets = grid(s), samples = [];
      for (const target of targets) {
        const before = await this.p.status();
        clearance(before,safeZ);
        this.emit({ current: target, message: `Measuring point ${samples.length + 1} of ${targets.length}.` });
        await this.p.command(`G90 G53 G1 X${target.x} Y${target.y} F${s.travelFeed}`);
        const arrival = await this.p.idle(motionDeadline(before.mpos,[target.x,target.y,safeZ],s.travelFeed));
        clearance(arrival,safeZ,{target});
        const result = await this.p.command(`G91 G38.2 Z-${s.depth} F${s.probeFeed}`, Math.ceil(s.depth / s.probeFeed * 60000 + 15000));
        const sample = acceptSample(target, result.report, safeZ, s.depth, samples);
        // Save the contact before retract, but never call the mesh complete until final clearance.
        samples.push(sample);
        this.emit({ samples: [...samples], progress: samples.length / targets.length, mesh: makeMesh(s, samples, { source: this.source, safeZ }) });
        await this.p.command(`G90 G53 G1 Z${safeZ} F${s.retractFeed}`);
        const after = await this.p.idle(motionDeadline([target.x,target.y,safeZ-s.depth],[target.x,target.y,safeZ],s.retractFeed));
        clearance(after,safeZ,{target});
      }
      const mesh = makeMesh(s, samples, { source: this.source, safeZ, complete: true });
      this.emit({ phase: 'complete', current: null, mesh, message: `${samples.length} measurements complete. Z is back at clearance. Export your mesh.` });
      return mesh;
    });
  }
  stop() { this.p.stop(); this.fault(Error('Stopped. Partial measurements retained. Reconnect, check the switch and home again.')); }
}
