import { readMesh, round } from './mesh.mjs';

// terraForge main 5f9917d: config:importConfigs accepts this envelope and
// merges by ID/name. Preserve the supplied profile; never overwrite its ID.
export function readForgeProfiles(value) {
  const profiles = Array.isArray(value) ? value : value?.terraForge === 'machine-configs' && value.version === 1 ? value.configs : null;
  if (!Array.isArray(profiles) || !profiles.length || profiles.length > 100) throw Error('Choose a terraForge machine-config export (or machine-configs.json).');
  for (const p of profiles) {
    if (!p || typeof p !== 'object' || typeof p.id !== 'string' || typeof p.name !== 'string' || !p.name.trim() ||
        !Number.isFinite(p.bedWidth) || !Number.isFinite(p.bedHeight) || !p.connection || typeof p.connection !== 'object') throw Error('Invalid terraForge machine profile. Export it again from terraForge.');
  }
  return structuredClone(profiles);
}

export function exportTerraForge(value, profile, { zeroX, zeroY, aligned, id } = {}) {
  const mesh = readMesh(value);
  if (mesh.source !== 'hardware' || !mesh.complete) throw Error('terraForge export requires a complete hardware mesh. Demo and partial results cannot be used.');
  const [base] = readForgeProfiles([profile]);
  if (base.bedWidth !== mesh.bed.width || base.bedHeight !== mesh.bed.height || base.origin !== 'bottom-left') throw Error('Choose a bottom-left TerraPen profile with a 594 × 420 mm bed.');
  if (![base.penUpCommand, base.penDownCommand].every(c => typeof c === 'string' && /Z\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)/i.test(c.split(/[;(]/,1)[0]) && !/G\s*53\b/i.test(c))) throw Error('The profile must use work-coordinate Z pen-up and pen-down commands.');
  if (aligned !== true || ![zeroX,zeroY].every(Number.isFinite) || Math.abs(zeroX)>10000 || Math.abs(zeroY)>10000) throw Error('Enter and confirm the machine X/Y coordinates of terraForge work zero.');
  if (typeof id !== 'string' || !id.trim() || id === base.id) throw Error('A new profile ID is required.');
  const s = mesh.settings;
  const bedMesh = {
    version: 1, name: `terraProbe ${s.nx} × ${s.ny} — ${mesh.createdAt.slice(0,10)}`,
    xPoints: s.nx, yPoints: s.ny,
    xMinMM: round(s.xMin-zeroX), yMinMM: round(s.yMin-zeroY),
    widthMM: round(s.xMax-s.xMin), heightMM: round(s.yMax-s.yMin),
    points: mesh.points.map(p=>({x:round(p.x-zeroX),y:round(p.y-zeroY),z:p.deltaZ})),
    createdAt: mesh.createdAt,
  };
  return { terraForge: 'machine-configs', version: 1, configs: [{
    ...base, id, name: `${base.name} — terraProbe ${mesh.createdAt.slice(0,10)} (${id.slice(0,8)})`,
    bedMesh, bedMeshEnabled: false,
    terraProbe: { version: 1, sourceMesh: mesh, workZeroMachine: {x:zeroX,y:zeroY},
      penZeroAtWork: {x:bedMesh.points[0].x,y:bedMesh.points[0].y},
      note: 'Set pen Z zero on the board at penZeroAtWork before enabling compensation. Keep jobs inside the measured bounds; terraForge clamps outside them.' },
  }] };
}
