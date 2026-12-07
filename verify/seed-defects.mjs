import { writeFileSync } from 'node:fs';
import { x } from '../tools/facts.mjs';
const defects={
  state:{file:'src/mesh.mjs',find:'j < s.nx;',replace:'j <= s.nx;',why:'Generate an extra column outside grid indices.'},
  transition:{file:'src/protocol.mjs',find:"this.send('\\x18');",replace:"this.send('?');",why:'Stop no longer sends reset.'},
  precondition:{file:'src/mesh.mjs',find:'s.depth < 0.1',replace:'s.depth < 0',why:'Allow a zero-length search.'},
  postcondition:{file:'src/mesh.mjs',find:'a.iy - b.iy || a.ix - b.ix',replace:'b.iy - a.iy || b.ix - a.ix',why:'Reverse canonical export ordering.'},
  invariant:{file:'src/mesh.mjs',find:'!report?.success ||',replace:'false ||',why:'Allow a failed contact to enter the mesh.'},
  liveness:{file:'src/controller.mjs',find:'const targets = grid(s), samples = [];',replace:'const targets = grid(s).slice(1), samples = [];',why:'A responsive controller no longer completes every requested point.'},
  system:{file:'src/controller.mjs',find:"this.p.command('G21 G90 G94')",replace:"this.p.command('G20 G90 G94')",why:'Send inch mode to a millimetre scan.'}
};
for(const [id,defect] of Object.entries(defects)){
  const file=`verify/defect-${id}.json`;writeFileSync(file,JSON.stringify([defect],null,2)+'\n');
  x('verify','mutate',id,'--edits',file,'--timeout','15','--min','100');
}
