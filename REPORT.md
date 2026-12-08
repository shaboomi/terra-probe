# TerraPen Bed Mesh — v1 review report

Date: December 8, 2026 (Pacific/Auckland).

**Software workflow implemented and tested; physical TerraPen qualification remains pending.** Final independent review is in progress. No real plotter was connected or moved during development.

## Run locally

From `terrapen-bed-mesh`, run **`node server.mjs`**, then open **http://127.0.0.1:4173**. Or double-click `Launch.cmd`. Requires Node.js 22.4+. No npm install, account, cloud service or external asset is required.

The app connects wirelessly to the Jackpot3's FluidNC WebSocket. Use the same Wi-Fi network and the endpoint your firmware exposes, commonly `ws://fluidnc.local:81/` or `ws://<IP>/ws`. The bridge listens only on this Windows computer.

## Delivered

- GPIO25 wiring guide for NC or NO microswitches, preserving GPIO34/36 end-stops. The saved TerraPen configuration and V1 Engineering documentation informed this recommendation; confirm the installed config before wiring.
- Live switch checks, safe-Z confirmation, X/Y-only homing and a configurable 2–31 by 2–31 grid on the 594 × 420 mm bed. Default edge inset is 5 mm and is editable.
- Bounded downward probing, arrival/clearance checks, successful-PRB measurement capture, retract-before-travel and stop/reset handling.
- A rectangular heatmap with sampled points, exact values, missing regions, canonical measurement table and height range.
- Versioned JSON and CSV downloads, explicit hardware/demo provenance and partial-result exports.
- [SPEC.md](SPEC.md) for separate lineApart Studio and TerraForge importers, including validation, coordinates, interpolation and compensation test cases. Importers themselves are not included.
- Local saved-mesh reopening, daylight/night appearance, synthetic demo and a Windows launcher.

## Tests

`node --test tests/*.test.mjs`: **38 passed, 0 failed**. Tests cover grid limits, duplicate coordinates, malformed files, raw/relative Z, canonical ordering, fragmented PRB responses, failed contacts, stale/missing acknowledgements, deadlines, alarm/reset, stop, retraction, session ownership and native WebSocket binary framing.

`node tools/browser-check.mjs`: passed in muted Chrome. It runs a 35-point demo, reads the downloaded JSON and CSV, checks explicit demo provenance, confirms the phone map and stop control are visible during motion, stops a second scan and validates its partial export, reopens a saved file, refuses an invalid file without replacing the current mesh, and checks four widths. **Zero page errors.** This optional development check uses the locally installed Playwright; it is not a runtime dependency.

Seven targeted single-edit defects were planted in throwaway copies with `100x verify mutate`: **7 caught, 0 survived, 0 invalid, 0 timeouts**. The edits are explicitly listed in `verify/defect-*.json`, not a random sample; no random seed applies. They break grid size, reset, depth bounds, export ordering, successful-contact validation, finite-grid completion and input units. The failing outputs and signed check records are in `verify/red` and `verify/mutation`.

The seven ledger rows are **sampled checks**, not formal proofs or hardware qualification. They call the actual grid, protocol, controller, HTTP and WebSocket code. Assumptions include a responsive simulated device and a working local runtime; they do not establish physical repeatability, switch overtravel or behaviour under arbitrary network/power failures. UI rendering/API glue and development scripts are waived from the property ledger and covered by browser checks instead.

## Independent reviews

Configured review model: **gpt-6.2-astra**, medium reasoning, invoked through the chat's agent harness. The 100x CLI could not independently verify the model from its own app log; that limitation is recorded in the run facts.

One configured visual polish pass ran, against the skill's usual three. Its independent judge ran the phone demo and downloaded the JSON. Findings: 1 major and 2 minor, all fixed:

- Starting measurement now brings the live map into view, with a persistent Stop control during homing/probing.
- The preparation step shows when X/Y homing completed.
- The live status and stop control identify demo mode before the first contact.

The repeated polish matrix checked 938 elements in 6 states across 3 viewports: **0 broken, 0 weak**. Initial weak findings fell from 20 to 0. On-screen copy was checked with the unslop-text UI profile; warning text and numeric placeholders were retained rather than rewritten to satisfy stylistic heuristics.

The first code review found 1 blocker, 3 major and 2 minor issues. All six were accepted and fixed in commit `59bdccc`:

| Finding | Repair and regression evidence |
|---|---|
| Unsafe post-travel state could still trigger a downward stroke | Validate reported XY arrival, unchanged Z and released probe/toolsetter before probing; check clearance before each homing axis. Injected 2 mm Z drop, active switch and wrong XY now prevent the downward command. |
| Slow valid traverse exceeded a fixed 120-second deadline | Deadline derives from distance/feed with 25% plus 15 seconds margin, capped at 30 minutes. Fresh-status timeout remains separate. A 584 mm move at 50 mm/min gets more than 700.8 seconds. |
| A late connection could survive its browser owner | Per-owner generations close cancelled wires and ignore stale callbacks. A new session cannot inherit the old connection. |
| Intermittent WCO caused faults with work-position reports | Refuse WPos reporting at handshake before motion, with `$10=1` setup guidance. No firmware setting is changed automatically. |
| JSON object key order and allowed numeric noise were rejected | Compare reference fields by value and deltaZ within the documented 0.000001 mm tolerance. |
| Rounded coordinates could collapse multiple grid points | Reject grids with duplicate rounded axis coordinates and document storage precision. |

Final ship review and full screenshot matrix: pending at this draft stage.

## Limits and remaining physical check

V1 still needs a supervised 2×2 scan on the actual TerraPen to qualify the installed firmware endpoint, GPIO25 polarity, switch mechanics, Z direction/clearance, homing repeatability and captured heights. Do not treat the demo as a measured calibration.

Z has no endstop. The operator must establish safe clearance and available search travel. A lost Wi-Fi link cannot deliver a stop; keep the physical stop reachable. The app does not automatically unlock alarms, retry motion or resume interrupted scans.

The schema is ready for importer implementation. A demo or partial mesh must not enable compensation, and a full hardware mesh still needs the pen zero/reference alignment described in SPEC.md.

Optional features have small removal points: remove `terrapen.lastMesh.v1` and restore controls in `src/app.mjs` to cut local restore; remove `body.light` and the theme handler to cut daylight mode. Neither changes the measurement engine.

The application is isolated in its own local Git repository. Existing parent lineApart files and uncommitted work were left unchanged. No remote deployment or Git push occurred.

