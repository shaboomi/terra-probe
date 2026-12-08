import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, grid, validateSettings, probeReport, statusReport, acceptSample, makeMesh, readMesh, csv } from '../src/mesh.mjs';
const small = { ...DEFAULTS, nx: 2, ny: 2 };
function fixture() { return makeMesh(small, grid(small).map((t,i)=>({...t,z:-2+i*.1,machine:[t.x,t.y,-2+i*.1]})),{source:'hardware',safeZ:0,complete:true,createdAt:'2026-12-07T22:00:00.000Z'}); }
test('state: grids are finite, bounded, unique and cover all requested edges', () => {
  for (const nx of [2,3,7,16,31]) for (const ny of [2,3,5,17,31]) {
    const s={...DEFAULTS,nx,ny},points=grid(s);
    assert.equal(points.length,nx*ny);assert.equal(new Set(points.map(p=>`${p.ix},${p.iy}`)).size,nx*ny);
    assert.equal(Math.min(...points.map(p=>p.x)),s.xMin);assert.equal(Math.max(...points.map(p=>p.x)),s.xMax);
    assert.equal(Math.min(...points.map(p=>p.y)),s.yMin);assert.equal(Math.max(...points.map(p=>p.y)),s.yMax);
    points.forEach(p=>assert.ok(p.x>=0&&p.x<=594&&p.y>=0&&p.y<=420));
  }
  assert.deepEqual(grid(small).map(p=>[p.ix,p.iy]),[[0,0],[1,0],[1,1],[0,1]]);
});
test('precondition: zero, negative, fraction, excessive and nonfinite inputs are refused',()=>{
  for(const key of ['nx','ny'])for(const value of [0,-1,1,2.5,32,NaN,Infinity,'7',null])assert.throws(()=>grid({...DEFAULTS,[key]:value}));
  for(const [key,values] of Object.entries({xMin:[-1,589,600,NaN],xMax:[5,595],yMin:[-1,415],yMax:[5,421],depth:[0,-1,.09,14.1,NaN],probeFeed:[0,4,121],travelFeed:[0,49,3001],retractFeed:[0,9,601]}))for(const value of values)assert.throws(()=>validateSettings({...DEFAULTS,[key]:value}));
  assert.equal(grid({...small,xMin:0,xMax:594,yMin:0,yMax:420}).length,4);
});
test('postcondition: exports preserve raw Z, canonical order, delta and provenance',()=>{
  const m=fixture();assert.equal(m.source,'hardware');assert.equal(m.complete,true);assert.equal(m.points.length,4);
  assert.deepEqual(m.points.map(p=>[p.ix,p.iy]),[[0,0],[1,0],[0,1],[1,1]]);
  assert.deepEqual(m.points.map(p=>p.deltaZ),[0,.1,.3,.2]);assert.equal(m.reference.z,-2);
  assert.deepEqual(readMesh(JSON.parse(JSON.stringify(m))),m);
  assert.match(csv(m),/^source,complete,ix,iy,x_mm,y_mm,z_machine_mm,delta_z_mm\r\nhardware,true,0,0,5,5,-2,0\r\n/);
  const demo=makeMesh(small,m.points,{source:'demo',safeZ:0,complete:true});assert.equal(readMesh(demo).source,'demo');assert.match(csv(demo),/demo,true/);
});
test('invariant: failed, stale, duplicated or out-of-range contacts never enter a mesh',()=>{
  const t=grid(small)[0],r={x:t.x,y:t.y,z:-2,success:true};
  assert.equal(acceptSample(t,r,0,5,[]).z,-2);
  for(const change of [{success:false},{x:t.x+1},{y:t.y+1},{z:.1},{z:-5.1},{z:NaN}])assert.throws(()=>acceptSample(t,{...r,...change},0,5,[]));
  assert.throws(()=>acceptSample(t,r,0,5,[t]));
  assert.throws(()=>makeMesh(small,[],{source:'hardware',safeZ:0,complete:true}));
});
test('state: partial meshes remain partial even with all samples',()=>{
  const m=fixture();const partial=makeMesh(small,m.points,{source:'hardware',safeZ:0});assert.equal(readMesh(partial).complete,false);
  const missing=makeMesh(small,m.points.slice(1),{source:'hardware',safeZ:0});assert.equal(missing.reference.z,null);assert.ok(missing.points.every(p=>p.deltaZ===null));
});
test('precondition: malformed files fail atomically',()=>{
  const changes=[m=>m.version=2,m=>m.units='inch',m=>m.complete='true',m=>m.source='unknown',m=>m.points.push(m.points[0]),m=>m.points.pop(),m=>m.points[0].deltaZ=5,m=>m.points[0].x=undefined,m=>m.points[0].machine[0]=400,m=>m.points[0].z=NaN,m=>m.reference.z=0,m=>m.coordinateSystem.origin='top-left',m=>m.bed.width=600,m=>m.createdAt='bad',m=>m.points.reverse()];
  for(const change of changes){const m=fixture();change(m);assert.throws(()=>readMesh(m),String(change));}
});
test('state: protocol parsers reject invalid coordinate numbers and expose probe status',()=>{
  assert.deepEqual(probeReport('[PRB:5,10,-2.345:1]'),{x:5,y:10,z:-2.345,success:true});
  assert.equal(probeReport('[PRB:5,10,-2:0]').success,false);
  for(const l of ['[PRB:1,NaN,2:1]','[PRB:1,,2:1]','[PRB:1,2:1]'])assert.throws(()=>probeReport(l));
  assert.equal(probeReport('ok'),null);
  assert.deepEqual(statusReport('<Idle|MPos:1,2,3|Pn:P>'),{state:'Idle',mpos:[1,2,3],positionMode:'machine',probe:true,toolsetter:false});
  assert.deepEqual(statusReport('<Run|WPos:1,2,3|WCO:10,20,30>').mpos,[11,22,33]);
  assert.equal(statusReport('<Idle|MPos:1,,3>').mpos,null);assert.equal(statusReport('<Idle|WPos:1,2,3>').mpos,null);
});
test('precondition: grids cannot collapse at export coordinate precision',()=>{
  assert.throws(()=>grid({...DEFAULTS,nx:31,xMin:5,xMax:5.00000001}),/distinct/);
  assert.throws(()=>grid({...DEFAULTS,ny:31,yMin:5,yMax:5.00000001}),/distinct/);
  assert.equal(new Set(grid({...small,xMin:5,xMax:5.000001}).map(p=>p.x)).size,2);
});
test('postcondition: JSON object order and documented numeric tolerance are accepted',()=>{
  const m=fixture();m.reference={z:m.reference.z,iy:0,ix:0};m.points[1].deltaZ+=0.0000005;
  assert.equal(readMesh(m).points[1].deltaZ,.1);
  m.points[1].deltaZ+=0.00001;assert.throws(()=>readMesh(m));
});
