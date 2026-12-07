import test from 'node:test';
import assert from 'node:assert/strict';
import { Protocol } from '../src/protocol.mjs';
test('transition: fragmented PRB plus ack resolves exactly one probing command',async()=>{
  const sent=[],p=new Protocol(c=>sent.push(c),{timeout:100});const result=p.command('G91 G38.2 Z-5 F60');
  p.feed('[PR');p.feed('B:5,6,-2.000:1]\r\n');p.feed('o');p.feed('k\r\n');
  assert.equal((await result).report.z,-2);assert.deepEqual(sent,['G91 G38.2 Z-5 F60\n']);assert.equal(p.pending,null);
});
test('invariant: lost, failed, malformed, duplicate PRB and controller resets invalidate the stream',async()=>{
  for(const lines of ['ok\n','[PRB:0,0,0:0]\nok\n','[PRB:0,0,NaN:1]\nok\n','[PRB:0,0,-1:1]\n[PRB:0,0,-1:1]\nok\n','error:20\n','ALARM:5\n','Grbl 3.9 [FluidNC]\n']){
    const p=new Protocol(()=>{},{timeout:100});const task=p.command('G38.2 Z-5 F60');p.feed(lines);await assert.rejects(task);assert.equal(p.dead,true);await assert.rejects(p.command('G0 X10'));
  }
});
test('precondition: one command in flight; status remains independent of acknowledgements',async()=>{
  const p=new Protocol(()=>{},{timeout:100});const cmd=p.command('G90');await assert.rejects(p.command('G0 X10'));
  const status=p.status();p.feed('<Idle|MPos:0,0,0>\nok\n');assert.equal((await status).state,'Idle');await cmd;
});
test('liveness: absent ack and absent fresh status expire without retry',async()=>{
  const sent=[],p=new Protocol(c=>sent.push(c),{timeout:15});await assert.rejects(p.command('G0 X1'),/Timed out/);assert.deepEqual(sent,['G0 X1\n']);
  const q=new Protocol(()=>{},{timeout:15});q.feed('<Idle|MPos:1,2,3>\n');await assert.rejects(q.status(),/fresh/);
});
test('transition: stop rejects pending work and emits only one realtime reset',async()=>{
  const sent=[],p=new Protocol(c=>sent.push(c));const task=p.command('G0 X1');p.stop();await assert.rejects(task);assert.deepEqual(sent,['G0 X1\n','\x18']);await assert.rejects(p.command('G0 X2'));
});
test('state: response buffers are bounded',()=>{const p=new Protocol(()=>{});p.feed('x'.repeat(65537));assert.equal(p.dead,true);});
