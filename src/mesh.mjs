export const DEFAULTS = Object.freeze({ nx: 7, ny: 5, xMin: 5, xMax: 589, yMin: 5, yMax: 415, depth: 10, probeFeed: 60, travelFeed: 1800, retractFeed: 300 });
export function validateSettings(input) {
  const s = {};
  for (const k of Object.keys(DEFAULTS)) {
    if (typeof input?.[k] !== 'number' || !Number.isFinite(input[k])) throw Error(`${k} must be a finite number.`);
    s[k] = input[k];
  }
  for (const k of ['nx', 'ny']) if (!Number.isInteger(s[k]) || s[k] < 2 || s[k] > 31) throw Error('Use 2–31 measurements on each axis.');
  if (s.xMin < 0 || s.xMax > 594 || s.xMin >= s.xMax || s.yMin < 0 || s.yMax > 420 || s.yMin >= s.yMax) throw Error('The grid must fit inside X 0–594 and Y 0–420 mm.');
  for (const axis of ['x','y']) {
    const count = s[axis === 'x' ? 'nx' : 'ny'], low = s[`${axis}Min`], high = s[`${axis}Max`];
    const coordinates = Array.from({length:count}, (_, i) => round(low + i * (high-low)/(count-1)));
    if (new Set(coordinates).size !== count) throw Error('Grid points must remain distinct at 0.000001 mm coordinate precision.');
  }
  if (s.depth < 0.1 || s.depth > 14) throw Error('Probe travel must be 0.1–14 mm from the starting clearance.');
  if (s.probeFeed < 5 || s.probeFeed > 120 || s.travelFeed < 50 || s.travelFeed > 3000 || s.retractFeed < 10 || s.retractFeed > 600) throw Error('Feeds outside limits: probe 5–120, travel 50–3000, retract 10–600 mm/min.');
  return s;
}
export const round = n => Math.round(n * 1000000) / 1000000;
export function grid(settings) {
  const s = validateSettings(settings), out = [];
  for (let iy = 0; iy < s.ny; iy++) for (let j = 0; j < s.nx; j++) {
    const ix = iy % 2 ? s.nx - 1 - j : j;
    out.push({ ix, iy, x: round(s.xMin + ix * (s.xMax - s.xMin) / (s.nx - 1)), y: round(s.yMin + iy * (s.yMax - s.yMin) / (s.ny - 1)) });
  }
  return out;
}
export function probeReport(line) {
  const m = /^\[PRB:([^:]+):([01])\]$/.exec(line);
  if (!m) return null;
  const xyz = m[1].split(',').map(Number);
  if (xyz.length !== 3 || xyz.some(n => !Number.isFinite(n)) || m[1].split(',').some(n => !n.trim())) throw Error('Malformed probe coordinates.');
  return { x: xyz[0], y: xyz[1], z: xyz[2], success: m[2] === '1' };
}
export function statusReport(line) {
  if (!line.startsWith('<') || !line.endsWith('>')) return null;
  const fields = line.slice(1, -1).split('|'), state = fields.shift().split(':')[0];
  const kv = Object.fromEntries(fields.map(f => { const i = f.indexOf(':'); return [f.slice(0, i), f.slice(i + 1)]; }));
  const vector = v => v?.split(',').length === 3 && v.split(',').every(n => n.trim() && Number.isFinite(Number(n))) ? v.split(',').map(Number) : null;
  const mpos = vector(kv.MPos), wpos = vector(kv.WPos), wco = vector(kv.WCO);
  return { state, mpos: mpos || (wpos && wco ? wpos.map((v, i) => v + wco[i]) : null), positionMode: mpos ? 'machine' : wpos ? 'work' : 'unknown', probe: (kv.Pn || '').includes('P'), toolsetter: (kv.Pn || '').includes('T') };
}
export function acceptSample(target, report, safeZ, depth, samples) {
  if (!report?.success || ![report.x, report.y, report.z, safeZ, depth].every(Number.isFinite)) throw Error('Probe did not report a successful contact.');
  if (Math.abs(report.x - target.x) > 0.05 || Math.abs(report.y - target.y) > 0.05) throw Error('Probe coordinates do not match the requested point.');
  if (report.z > safeZ + 0.01 || report.z < safeZ - depth - 0.01) throw Error('Probe contact is outside the allowed Z search.');
  if (samples.some(p => p.ix === target.ix && p.iy === target.iy)) throw Error('Duplicate measurement.');
  return { ...target, z: report.z, machine: [report.x, report.y, report.z] };
}
export function makeMesh(settings, samples, { source, safeZ, complete = false, createdAt = new Date().toISOString() }) {
  const s = validateSettings(settings), targets = grid(s);
  if (!['hardware', 'demo'].includes(source) || !Number.isFinite(safeZ)) throw Error('Missing measurement provenance.');
  const checked = [];
  for (const p of samples) {
    const t = targets.find(t => t.ix === p.ix && t.iy === p.iy);
    if (!t || ![p.x,p.y,p.z].every(Number.isFinite) || !Array.isArray(p.machine) || p.machine.length !== 3 || p.z !== p.machine[2] || Math.abs(p.x - t.x) > 1e-6 || Math.abs(p.y - t.y) > 1e-6) throw Error('Invalid sample location.');
    checked.push(acceptSample(t, { x: p.machine[0], y: p.machine[1], z: p.machine[2], success: true }, safeZ, s.depth, checked));
  }
  if (complete && checked.length !== s.nx * s.ny) throw Error('A complete mesh requires every point.');
  checked.sort((a, b) => a.iy - b.iy || a.ix - b.ix);
  const reference = checked.find(p => p.ix === 0 && p.iy === 0)?.z ?? null;
  return { format: 'terrapen-bed-mesh', version: 1, units: 'mm', source, complete,
    createdAt, machine: 'terrapen-a2-jackpot3', coordinateSystem: { xy: 'machine', origin: 'bottom-left', zPositive: 'up', z: 'machine' },
    bed: { width: 594, height: 420 }, settings: s, safeZ,
    reference: { ix: 0, iy: 0, z: reference },
    points: checked.map(p => ({ ...p, deltaZ: reference === null ? null : round(p.z - reference) })) };
}
export function readMesh(value) {
  if (!value || value.format !== 'terrapen-bed-mesh' || value.version !== 1 || value.units !== 'mm' || value.machine !== 'terrapen-a2-jackpot3' || typeof value.complete !== 'boolean' || !Array.isArray(value.points) || value.points.length > 961) throw Error('Not a supported TerraPen mesh v1 file.');
  if (value.coordinateSystem?.xy !== 'machine' || value.coordinateSystem?.origin !== 'bottom-left' || value.coordinateSystem?.zPositive !== 'up' || value.coordinateSystem?.z !== 'machine' || value.bed?.width !== 594 || value.bed?.height !== 420 || typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt))) throw Error('Unsupported coordinates or metadata.');
  const rebuilt = makeMesh(value.settings, value.points, value);
  const close = (a,b) => a === null || b === null ? a === b : Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b) <= 0.000001;
  if (value.reference?.ix !== 0 || value.reference?.iy !== 0 || !close(value.reference?.z,rebuilt.reference.z) || value.points.some((p, i) => p.ix !== rebuilt.points[i].ix || p.iy !== rebuilt.points[i].iy || !close(p.deltaZ,rebuilt.points[i].deltaZ))) throw Error('Mesh ordering or height offsets are inconsistent.');
  return rebuilt;
}
export function csv(mesh) {
  const m = readMesh(mesh);
  return ['source,complete,ix,iy,x_mm,y_mm,z_machine_mm,delta_z_mm', ...m.points.map(p => [m.source, m.complete, p.ix, p.iy, p.x, p.y, p.z, p.deltaZ ?? ''].join(','))].join('\r\n') + '\r\n';
}
