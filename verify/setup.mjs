import { x } from '../tools/facts.mjs';
const all='src/mesh.mjs,src/protocol.mjs,src/controller.mjs,src/demo.mjs,server.mjs';
const claims={
  state:'Grid and measurement state are finite, bounded and unique; partial data stays partial.',
  transition:'Each scan point moves XY, probes down, retracts before advancing; stop rejects pending work.',
  precondition:'Only owned sessions with confirmed switch and safe clearance can home or probe; invalid files and settings are refused.',
  postcondition:'Complete output has the full canonical grid; failed final retract remains partial.',
  invariant:'Failed or mismatched contacts never become samples; faults prevent subsequent motion.',
  liveness:'Commands time out without retry; a responsive synthetic controller finishes finite grids.'
};
for(const [kind,property] of Object.entries(claims))x('verify','add',kind,'--kind',kind,'--property',property,'--covers',all,'--command',`node --test --test-name-pattern=${kind}: tests/*.test.mjs`,'--level','sampled');
x('verify','add','system','--kind','invariant','--property','Real grid, protocol, controller and HTTP/WebSocket bridge compose into a complete, provenance-preserving finite scan.','--covers',all,'--command','node --test --test-name-pattern=system: tests/*.test.mjs','--level','sampled');
x('verify','waive','src/app.mjs','--why','Presentation and API glue; all motion and interchange rules are enforced in covered modules. Browser flow and screenshot checks cover UI behaviour separately.');
x('verify','waive','tools','--why','Development-only CLI adapters and evidence scripts, no product rules.');
x('verify','waive','tests','--why','Executable checks of production functions, not additional production behaviour.');
x('verify','waive','verify/setup.mjs','--why','One-time ledger registration script, not product logic.');
