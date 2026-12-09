import test from 'node:test';
import assert from 'node:assert/strict';
import { Controller, motionDeadline } from '../src/controller.mjs';
import { Protocol } from '../src/protocol.mjs';
import { DemoWire } from '../src/demo.mjs';
import { DEFAULTS, readMesh } from '../src/mesh.mjs';
const small={...DEFAULTS,nx:3,ny:3};
function setup(transform = s=>s) {
  const wire=new DemoWire({delay:0}),p=new Protocol(c=>wire.send(c),{timeout:60}),c=new Controller(p,'demo');
  wire.receive=text=>p.feed(transform(text));p.onFault=e=>c.fault(e);return {wire,p,c};
}
async function ready(c,wire){await c.initialize();await c.checkSwitch();wire.pressed=true;await c.checkSwitch();wire.pressed=false;await c.checkSwitch();await c.home(true);}
test('system: switch, homing, scan and export complete through the real protocol',async()=>{
  const {c,wire}=setup();await ready(c,wire);const m=await c.run(small);assert.equal(c.state.phase,'complete');assert.equal(m.points.length,9);assert.equal(m.source,'demo');assert.deepEqual(readMesh(m),m);
  const cmds=wire.commands.filter(s=>s!=='?');assert.deepEqual(cmds.slice(0,4),['$I\n','$CD\n','$H\n','G21 G90 G94\n']);
  const motion=cmds.slice(4);assert.equal(motion.length,27);
  for(let i=0;i<motion.length;i+=3){assert.match(motion[i],/^G90 G53 G1 X/);assert.match(motion[i+1],/^G91 G38.2 Z-10 F60/);assert.equal(motion[i+2],'G90 G53 G1 Z0 F300\n');}
  assert.equal(wire.position[2],0);assert.equal(wire.pressed,false);
});
test('precondition: switch and safe-Z confirmation gate all homing and probing',async()=>{
  const {c,wire}=setup();await assert.rejects(c.home(true));await assert.rejects(c.run(small));assert.equal(wire.commands.length,0);
  await c.initialize();await c.checkSwitch();wire.pressed=true;await c.checkSwitch();wire.pressed=false;await c.checkSwitch();
  await assert.rejects(c.home(false));assert.ok(!wire.commands.includes('$H\n'));
});
test('precondition: mismatched switch or inch reporting refuses setup',async()=>{
  const a=setup();await a.c.initialize();a.wire.pressed=true;await assert.rejects(a.c.checkSwitch(),/active/);assert.equal(a.p.dead,true);
  const b=setup(s=>s.replace('report_inches: false','report_inches: true'));await assert.rejects(b.c.initialize(),/Units/);assert.ok(!b.wire.commands.includes('$H\n'));
});
test('invariant: bad PRB coordinates stop before another move and create no sample',async()=>{
  const {c,wire,p}=setup(s=>s.startsWith('[PRB:')?s.replace('[PRB:5,5,','[PRB:500,5,'):s);await ready(c,wire);await assert.rejects(c.run(small),/coordinates/);assert.equal(c.state.samples.length,0);assert.equal(c.state.homed,false);assert.equal(p.dead,true);assert.equal(wire.commands.filter(s=>s.includes('G38.2')).length,1);
});
test('invariant: failed probe keeps earlier samples but never completes or advances',async()=>{
  let probes=0;const {c,wire}=setup(s=>s.startsWith('[PRB:')&&++probes===2?'[PRB:0,0,0:0]\nALARM:5\n':s);await ready(c,wire);await assert.rejects(c.run(small));assert.equal(c.state.samples.length,1);assert.equal(c.state.mesh.complete,false);assert.equal(wire.commands.filter(s=>s.includes('G38.2')).length,2);
});
test('postcondition: failed final retract leaves all samples labelled partial',async()=>{
  const {c,wire}=setup();await ready(c,wire);const send=wire.send.bind(wire);let retracts=0;wire.send=s=>{if(s.includes('G53 G1 Z')&&++retracts===9)wire.emit('ALARM:1\n');else send(s);};
  await assert.rejects(c.run(small));assert.equal(c.state.samples.length,9);assert.equal(c.state.mesh.complete,false);
});
test('transition: operator stop prevents all later moves and invalidates homing',async()=>{
  const {c,wire}=setup();await ready(c,wire);let stopped=false;c.update=state=>{if(state.samples.length===1&&!stopped){stopped=true;c.stop();}};
  await assert.rejects(c.run(small));assert.equal(c.state.samples.length,1);assert.equal(c.state.homed,false);assert.equal(wire.commands.filter(s=>s.includes('G38.2')).length,1);await assert.rejects(c.run(small));
});
test('invariant: changed clearance or stuck probe prohibits lateral movement',async()=>{
  for(const change of [w=>w.position[2]=1,w=>w.pressed=true]){const {c,wire}=setup();await ready(c,wire);change(wire);await assert.rejects(c.run(small));assert.equal(wire.commands.filter(s=>s.includes('G53')).length,0);}
});
test('liveness: responsive controller terminates a 7x5 scan with 35 confirmed contacts',async()=>{
  const {c,wire}=setup();await ready(c,wire);assert.equal((await c.run(DEFAULTS)).points.length,35);
});
test('liveness: disconnect settles an in-flight probe and blocks retries',async()=>{
  const {c,wire,p}=setup();await ready(c,wire);const send=wire.send.bind(wire);wire.send=s=>{if(s.includes('G38.2'))p.fail(Error('Injected Wi-Fi loss'));else send(s);};
  await assert.rejects(c.run(small),/Wi-Fi loss/);assert.equal(c.state.samples.length,0);assert.equal(c.state.phase,'fault');await assert.rejects(c.run(small));
});
test('invariant: unsafe XY arrival blocks the downward stroke before it is sent',async()=>{
  for(const change of [w=>w.pressed=true,w=>w.position[2]=-2,w=>w.position[0]+=1]){
    const {c,wire}=setup();await ready(c,wire);const send=wire.send.bind(wire);
    wire.send=s=>{send(s);if(s.includes('G53 G1 X'))change(wire);};
    await assert.rejects(c.run(small));assert.equal(wire.commands.filter(s=>s.includes('G38.2')).length,0);assert.equal(c.state.samples.length,0);
  }
});
test('invariant: the combined homing cycle checks clearance before and after, including initial Alarm state',async()=>{
  for(const when of ['before','afterHome']){
    const {c,wire}=setup();await c.initialize();await c.checkSwitch();wire.pressed=true;await c.checkSwitch();wire.pressed=false;await c.checkSwitch();
    if(when==='before')wire.pressed=true;
    else {const send=wire.send.bind(wire);wire.send=s=>{send(s);if(s.trim()==='$H')wire.position[2]-=2;};}
    await assert.rejects(c.home(true));assert.equal(wire.commands.includes('$HY\n'),false);if(when==='before')assert.equal(wire.commands.includes('$H\n'),false);
  }
  const {c,wire}=setup();await ready(c,wire);const send=wire.send.bind(wire);let once=true;
  wire.send=s=>{if(s==='?'&&once){once=false;wire.emit('<Alarm|MPos:3,3,0>\n');}else send(s);};
  await c.home(true);assert.equal(c.state.homed,true);
});
test('precondition: work-position reporting is refused before any homing',async()=>{
  for(const suffix of ['', '|WCO:0,0,0']){
    const {c,wire}=setup(s=>s.replace('MPos:3,3,0','WPos:3,3,0'+suffix));
    await assert.rejects(c.initialize(),/\$10=1/);assert.equal(wire.commands.includes('$H\n'),false);
  }
});
test('transition: one home command runs the XY after-homing sequence once before ready',async()=>{
  const {c,wire}=setup();const send=wire.send.bind(wire);let macros=0;
  wire.send=s=>{
    if(s.trim()==='$HX'||s.trim()==='$HY')return wire.emit('ALARM:2\n');
    send(s);
    if(s.trim()==='$H'){macros++;wire.position[0]-=1.5;wire.position[1]+=8;}
  };
  await ready(c,wire);
  assert.equal(macros,1);assert.equal(c.state.homed,true);assert.equal(c.state.safeZ,0);
  assert.deepEqual(wire.position,[1.5,11,0]);
  assert.deepEqual(wire.commands.filter(s=>s.startsWith('$H')),['$H\n']);
  assert.equal(wire.commands.some(s=>s.includes('G10')),false);
  assert.equal((await c.run(small)).complete,true);
});
test('invariant: a failed combined homing cycle cannot enable probing',async()=>{
  const {c,wire}=setup();const send=wire.send.bind(wire);
  wire.send=s=>s.trim()==='$H'?wire.emit('ALARM:2\n'):send(s);
  await assert.rejects(ready(c,wire),/ALARM/);
  assert.equal(c.state.homed,false);await assert.rejects(c.run(small));
  assert.equal(wire.commands.some(s=>s.includes('G38.2')),false);
});
test('liveness: deadlines cover valid slow traverses while status loss keeps its own deadline',async()=>{
  const duration=584/50*60000,deadline=motionDeadline([5,5,0],[589,5,0],50);assert.ok(deadline>duration+15000);assert.ok(deadline<=1800000);
  assert.equal(motionDeadline([0,0,0],[0,0,0],50),15000);assert.throws(()=>motionDeadline([0,0,0],[1,1,1],0));
  const {c,p,wire}=setup();await ready(c,wire);const idle=p.idle.bind(p),deadlines=[];
  p.idle=timeout=>{deadlines.push(timeout);return idle(timeout);};await c.run({...small,nx:2,ny:2,travelFeed:50});
  assert.ok(deadlines.some(ms=>ms>=deadline));assert.equal(p.timeout,60);
});
