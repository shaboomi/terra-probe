# Independent code and behaviour review

## F1 [blocker] The controller sends the downward stroke after an unsafe travel status

Where: src/controller.mjs:58. The same unchecked transition exists between X and Y homing at line 37.
Evidence: I ran Controller.run against a recording mock. It reported safe Z=0 before travel and Idle at [5,5,-2] with the probe pressed after travel. The recorded commands still ended with G91 G38.2 Z-5 F60. An unexpectedly lowered head with a released switch would also get the full incremental search. The PRB validator runs after the downward command. Homing likewise issues $HY after an Idle response without checking the probe or Z.
Fix: Validate machine XY arrival, starting Z and released probe/toolsetter immediately before each downward command. Check clearance and input state before each homing axis, retaining support for the initial homing alarm.

## F2 [major] Slow, valid A2 traverses hit a two-minute deadline

Where: src/controller.mjs:58 and src/protocol.mjs:57.
Evidence: The accepted 2×2 grid with bounds X=5..589 and travelFeed=50 needs 700.8 seconds for one 584 mm traverse, before acceleration. The idle deadline for that move is 120 seconds. A working machine still travelling at the selected feed will be reset.
Fix: Give the move a bounded deadline derived from its measured starting position, destination and feed with a margin. Keep a separate deadline for loss of status.

## F3 [major] Closing the tab while connecting can leave its controller open for another owner

Where: server.mjs:69 and server.mjs:80.
Evidence: I delayed a local mock wire factory, released the original browser session, acquired a new token, then resolved the pending factory. The original request returned { ok: true }. The new session reported connected hardware and recorded $I, $CD and ? despite never connecting. Without a new owner, the heartbeat condition also skips cleanup.
Fix: Bind each pending connection and its callbacks to the owner generation. Invalidate on release/timeout, close any late wire, and suppress stale state updates.

## F4 [major] A valid FluidNC work-position report can interrupt setup or probing

Where: src/mesh.mjs:32 and src/controller.mjs:39.
Evidence: The parser computes machine position from WPos only if the same report contains WCO. FluidNC v3.9.7 can report WPos every time while emitting WCO periodically. A normal Idle frame with only WPos and FS therefore produces no machine position. The app accepts the handshake, homes axes and can fault on the next otherwise healthy frame. [FluidNC position and offset reporting](https://github.com/bdring/FluidNC/blob/v3.9.7/FluidNC/src/Report.cpp#L478-L534).
Fix: Require a verified machine-position reporting configuration at handshake, with setup guidance, or obtain a fresh coherent WPos/WCO pair at each safety checkpoint before accepting the position.

## F5 [minor] Valid interchange files fail to reopen when object keys are reordered

Where: src/mesh.mjs:67.
Evidence: I generated a complete 2×2 mesh and reordered only the reference fields to z, iy, ix. readMesh returned “Mesh ordering or height offsets are inconsistent.” JSON objects have no key-order semantics. The same line also compares deltaZ exactly despite SPEC.md allowing a numeric tolerance.
Fix: Validate the three reference field values individually and compare numeric offsets with the documented tolerance, retaining explicit null handling.

## F6 [minor] A rounded grid can measure one position under multiple indices

Where: src/mesh.mjs:19.
Evidence: grid accepted nx=31 with xMin=5 and xMax=5.00000001. The 31 nominal columns produced one distinct X after rounding. Index-based checks allow a complete result for this collapsed grid.
Fix: Reject a grid whose adjacent rounded coordinates coincide. State the usable precision in the importer contract.

## What is good

- All 30 stock tests passed, including loopback WebSocket integration, interrupted probing and failed final retract.
- The independent muted Chrome run completed a 2×2 demo at 844×390 and displayed 4 / 4 points. I inspected the supplied full-size phone and desktop captures and the new landscape capture in landscape.png.
- Keep explicit source and completeness in the JSON, raw PRB machine coordinates, local-only binding, released/pressed/released switch verification and partial results.

Scope: I checked the requested workflow, fault path, file validation, tab ownership, local HTTP controls, startup, tests and browser operation. Physical qualification was excluded as agreed. Paid features, cloud services and installer/deployment checks do not apply. The development server and review browser were stopped.

## Verdict

Ready to ship: no
Would the owner keep going: Yes, after the movement checks and connection issues are fixed.
Single most valuable change: Validate the actual arrival position and switch state before every downward stroke.
What I would cut first: Daylight mode if repair time is constrained.
