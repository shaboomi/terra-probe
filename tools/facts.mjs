// Structured CLI arguments avoid Windows cmd.exe stripping JSON quotes.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
const cli=path.join(process.env.USERPROFILE,'AppData/Roaming/npm/node_modules/100x-engineer-skill/bin/100x.mjs');
export function x(...args){const r=spawnSync(process.execPath,[cli,...args.map(a=>typeof a==='string'?a:JSON.stringify(a))],{stdio:'inherit'});if(r.status)throw Error(`100x failed: ${args[0]}`);}
if(process.argv.includes('--features')){
  x('run','set','features',[{name:'Local mesh restore',cutHint:'Remove restore controls and terrapen.lastMesh.v1 storage in src/app.mjs'},{name:'Daylight appearance',cutHint:'Remove body.light CSS and the theme button handler'}]);
}
if(process.argv.includes('--ready')){
  x('run','set','pitch','Measure a TerraPen bed over Wi-Fi and export its surface heights.');
  x('run','set','url','http://127.0.0.1:4173');
  x('run','set','verdict','fine');
  x('run','set','verdictWhy','The complete workflow passes simulated controller and browser checks. Physical probing still needs supervised qualification on your machine.');
  x('run','set','polishPasses',1);
  x('run','set','mustNotBreak',[{kind:'properties',status:'pass',summary:'30 tests pass across grid, protocol, scan and HTTP/WebSocket integration. Seven targeted defects caught, zero survivors or timeouts. Sampled checks; real hardware untested.'}]);
  x('run','set','tryFirst',['Run node server.mjs and open http://127.0.0.1:4173.','Choose demo, check the switch three times, confirm clearance and home X/Y.','Measure the bed, inspect a point and download JSON.']);
  x('run','set','nextAsks',['Supervised GPIO25 and 2x2 probing qualification on the real TerraPen.','Build lineApart Studio and TerraForge importers from SPEC.md.']);
  x('run','set','ship',{note:'Local-only by user request. No remote deployment.'});
}
