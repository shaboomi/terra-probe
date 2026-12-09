import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, grid, makeMesh } from '../src/mesh.mjs';
import { readForgeProfiles, exportTerraForge } from '../src/terraforge.mjs';

const profile={id:'existing',name:'TerraPen',bedWidth:594,bedHeight:420,origin:'bottom-left',penUpCommand:'G0 Z5',penDownCommand:'G0 Z0',connection:{type:'wifi',host:'192.168.0.152',port:80},inkServiceStations:[{name:'Keep me'}],bedMeshEnabled:true};
const options={zeroX:-1.5,zeroY:8,aligned:true,id:'new-profile'};
function fixture(nx=7,ny=5,source='hardware',complete=true) {
  const s={...DEFAULTS,nx,ny};
  return makeMesh(s,grid(s).map(t=>({...t,z:-2+t.ix*.01+t.iy*.02,machine:[t.x,t.y,-2+t.ix*.01+t.iy*.02]})),{source,safeZ:0,complete,createdAt:'2026-12-09T00:00:00Z'});
}
test('terraForge: full 31x31 grid retained, translated to work coordinates, Z relative to first contact',()=>{
  const m=fixture(31,31), original=structuredClone(profile), result=exportTerraForge(m,profile,options), p=result.configs[0], b=p.bedMesh;
  assert.equal(result.terraForge,'machine-configs');assert.equal(result.version,1);
  assert.equal(b.xPoints,31);assert.equal(b.yPoints,31);assert.equal(b.points.length,961);
  assert.deepEqual(b.points[0],{x:6.5,y:-3,z:0});assert.deepEqual(b.points.at(-1),{x:590.5,y:407,z:.9});
  assert.equal(b.xMinMM,6.5);assert.equal(b.yMinMM,-3);assert.equal(b.widthMM,584);assert.equal(b.heightMM,410);
  assert.equal(b.points[31].x,6.5);assert.equal(b.points[31].z,.02);
  assert.equal(p.bedMeshEnabled,false);assert.notEqual(p.id,profile.id);assert.notEqual(p.name,profile.name);
  assert.deepEqual(p.connection,profile.connection);assert.deepEqual(p.inkServiceStations,profile.inkServiceStations);
  assert.deepEqual(p.terraProbe.sourceMesh,m);assert.deepEqual(profile,original);
});
test('terraForge: demo, partial, unaligned and incompatible profiles cannot export',()=>{
  for(const m of [fixture(7,5,'demo'),fixture(7,5,'hardware',false)])assert.throws(()=>exportTerraForge(m,profile,options),/complete hardware/);
  for(const change of [{aligned:false},{zeroX:NaN},{zeroY:Infinity},{zeroX:''},{id:'existing'}])assert.throws(()=>exportTerraForge(fixture(),profile,{...options,...change}));
  for(const change of [{origin:'center'},{bedWidth:420},{penUpCommand:'M3'},{penDownCommand:'G53 G0 Z0'}])assert.throws(()=>exportTerraForge(fixture(),{...profile,...change},options));
});
test('terraForge: accepts native config array and export wrapper; rejects malformed input without mutation',()=>{
  assert.deepEqual(readForgeProfiles([profile]),[profile]);
  assert.deepEqual(readForgeProfiles({terraForge:'machine-configs',version:1,configs:[profile]}),[profile]);
  for(const v of [null,{},[],{terraForge:'machine-configs',version:2,configs:[profile]},[{}],[{...profile,bedWidth:'594'}]])assert.throws(()=>readForgeProfiles(v));
  const copy=readForgeProfiles([profile]);copy[0].connection.host='changed';assert.equal(profile.connection.host,'192.168.0.152');
});
