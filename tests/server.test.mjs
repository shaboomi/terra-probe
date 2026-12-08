import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp, validateAddress } from '../server.mjs';
import { DEFAULTS } from '../src/mesh.mjs';
import { DemoWire } from '../src/demo.mjs';
async function fixture(t, options={}) {
  const server=createApp(options);await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>{server.stop();server.closeAllConnections();});
  const url=`http://127.0.0.1:${server.address().port}`;let token;
  const post=async(path,body={},extra={})=>{const r=await fetch(`${url}/api/${path}`,{method:'POST',headers:{'Content-Type':'application/json',...(token?{'X-Session':token}:{}),...extra},body:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
  token=(await post('acquire')).data.token;return {server,url,post};
}
test('precondition: only private controller endpoints are accepted',()=>{
  for(const address of ['ws://fluidnc.local:81/','ws://192.168.0.1/ws','ws://10.0.0.2:81/','wss://172.31.1.1/ws'])assert.ok(validateAddress(address));
  for(const address of ['http://192.168.0.1/','ws://example.com/','ws://8.8.8.8/','ws://user:pass@192.168.0.1/','ws://192.168.0.1/?token=secret','ws://172.32.0.1/'])assert.throws(()=>validateAddress(address));
});
test('system: HTTP API completes a demo and retains exported provenance',async t=>{
  const {post}=await fixture(t);
  assert.equal((await post('connect',{source:'demo'})).status,200);
  for(let i=0;i<3;i++)assert.equal((await post('check-switch')).status,200);
  assert.equal((await post('home',{safeConfirmed:true})).status,200);
  assert.equal((await post('run',{settings:{...DEFAULTS,nx:2,ny:2}})).status,200);
  const state=(await post('state')).data;assert.equal(state.phase,'complete');assert.equal(state.mesh.complete,true);assert.equal(state.mesh.points.length,4);assert.equal(state.mesh.source,'demo');
  await post('disconnect');assert.equal((await post('state')).data.mesh.points.length,4);
});
test('precondition: ownership, origins, named actions and static file allowlist',async t=>{
  const {post,url}=await fixture(t);
  assert.equal((await post('acquire')).status,409);
  assert.equal((await post('connect',{source:'demo'},{'X-Session':'other'})).status,409);
  assert.equal((await post('connect',{source:'demo'},{Origin:'https://attacker.example'})).status,403);
  assert.equal((await fetch(`${url}/server.mjs`)).status,404);
  assert.equal((await fetch(`${url}/.git/config`)).status,404);
  assert.equal((await fetch(`${url}/api/state`)).status,405);
  assert.equal((await post('send',{command:'G0 Z-1000'})).status,400);
});
test('precondition: home and scan refusals reach the caller',async t=>{
  const {post}=await fixture(t);await post('connect',{source:'demo'});
  assert.equal((await post('home',{safeConfirmed:true})).status,400);
  assert.equal((await post('run',{settings:DEFAULTS})).status,400);
  assert.equal((await post('state')).data.phase,'connected');
});
test('liveness: missing browser heartbeat releases controller ownership',async t=>{
  const {post}=await fixture(t,{ownerTimeout:50});await post('connect',{source:'demo'});
  await new Promise(r=>setTimeout(r,1100));assert.equal((await post('state')).status,409);assert.equal((await post('acquire')).status,200);
});
test('transition: page release relinquishes ownership immediately',async t=>{
  const {post}=await fixture(t);await post('connect',{source:'demo'});assert.equal((await post('release')).status,200);assert.equal((await post('acquire')).status,200);
});
test('invariant: late connections cannot attach to a new browser owner',async t=>{
  let resolveWire,entered;const started=new Promise(r=>entered=r),commands=[];
  const {post}=await fixture(t,{wireFactory:async()=>{entered();return new Promise(r=>resolveWire=r);}});
  const pending=post('connect',{source:'hardware',address:'ws://192.168.0.1:81/'});await started;
  assert.equal((await post('release')).status,200);assert.equal((await post('acquire')).status,200);
  let closed=false;resolveWire({send:s=>commands.push(s),close:()=>{closed=true;}});
  assert.equal((await pending).status,400);assert.equal(closed,true);assert.deepEqual(commands,[]);
});
test('invariant: cancelled connection callbacks never fault a newer demo session',async t=>{
  let release,oldFault,startedResolve;const started=new Promise(r=>startedResolve=r);
  const {post,url}=await fixture(t,{wireFactory:async(a,r,f)=>{oldFault=f;startedResolve();return new Promise(resolve=>release=resolve);}});
  const pending=post('connect',{source:'hardware',address:'ws://192.168.0.1:81/'});await started;await post('release');
  const acq=await fetch(`${url}/api/acquire`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});const next=(await acq.json()).token;
  assert.equal((await post('connect',{source:'demo'},{'X-Session':next})).status,200);
  const stale=new DemoWire();release(stale);await pending;oldFault(Error('Late close'));
  const s=await post('state',{}, {'X-Session':next});assert.equal(s.data.source,'demo');assert.equal(s.data.phase,'connected');assert.equal(stale.closed,true);
  assert.equal((await post('check-switch',{}, {'X-Session':next})).status,200);
});
