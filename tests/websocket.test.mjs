import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { connectWire } from '../server.mjs';
import { DemoWire } from '../src/demo.mjs';
import { Protocol } from '../src/protocol.mjs';
import { Controller } from '../src/controller.mjs';
import { DEFAULTS } from '../src/mesh.mjs';
function frame(text,opcode=2){const b=Buffer.from(text);if(b.length>125)throw Error('Test frame too long');return Buffer.concat([Buffer.from([0x80|opcode,b.length]),b]);}
test('system: native WebSocket bridge handles binary chunks, control messages, probing and disconnect',async t=>{
  const demo=new DemoWire({delay:0});let socket;
  const server=http.createServer();server.on('upgrade',(req,s)=>{
    socket=s;const accept=createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    s.write(frame('CURRENT_ID:1',1));s.write(frame('activeID:1',1));
    demo.receive=text=>{if(!s.destroyed){const middle=Math.floor(text.length/2);s.write(frame(text.slice(0,middle)));s.write(frame(text.slice(middle)));}};
    let buf=Buffer.alloc(0);
    s.on('data',chunk=>{buf=Buffer.concat([buf,chunk]);while(buf.length>=2){
      const op=buf[0]&15,masked=!!(buf[1]&128);let len=buf[1]&127,offset=2;
      if(len===126){if(buf.length<4)return;len=buf.readUInt16BE(2);offset=4;}
      if(len===127)throw Error('Oversize test frame');
      const total=offset+(masked?4:0)+len;if(buf.length<total)return;
      const mask=masked?buf.subarray(offset,offset+4):null;if(masked)offset+=4;
      const data=Buffer.from(buf.subarray(offset,total));if(mask)for(let i=0;i<data.length;i++)data[i]^=mask[i%4];buf=buf.subarray(total);
      if(op===8){s.end(frame('',8));return;}if(op===1||op===2)demo.send(data.toString());
    }});
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>{socket?.destroy();server.close();});
  let p;const wire=await connectWire(`ws://127.0.0.1:${server.address().port}/`,s=>p?.feed(s),e=>p?.fail(e));
  p=new Protocol(s=>wire.send(s),{timeout:1000});const c=new Controller(p,'hardware');p.onFault=e=>c.fault(e);
  await c.initialize();await c.checkSwitch();demo.pressed=true;await c.checkSwitch();demo.pressed=false;await c.checkSwitch();await c.home(true);
  const mesh=await c.run({...DEFAULTS,nx:2,ny:2});assert.equal(mesh.points.length,4);assert.equal(mesh.source,'hardware');assert.equal(mesh.complete,true);
  assert.ok(demo.commands.includes('G91 G38.2 Z-10 F60\n'));
  socket.destroy();await new Promise(r=>setTimeout(r,50));assert.equal(p.dead,true);assert.equal(c.state.homed,false);
});
