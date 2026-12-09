# TerraPen Bed Mesh — v1 review report

## December 10 — terraForge export

Added **Export to terraForge**, producing the machine-config import wrapper from a complete hardware mesh and a supplied profile. The new profile preserves settings, uses a distinct ID/name, retains all samples and original measurement metadata, and starts with compensation disabled. Explicit machine-to-work XY alignment is required. The UI explains saving to Downloads, importing through terraForge Machine Configurations, and setting pen Z zero at the first measured point. No installed profile is overwritten automatically.

Validation: **43 Node tests passed**, including all 961 points of a 31 × 31 mesh, relative-Z conversion, coordinate translation, preserved settings, and refusal of demo/partial/incompatible data. The actual terraForge `isValidBedMesh` and `interpolateBedMesh` from commit `5f9917d` accepted the 961-point output and returned the expected 0.45 mm at the translated centre of a test surface. Browser checks exercised the download, alignment requirement, malformed profile refusal and four widths. Test data were synthetic; no hardware or installed terraForge settings were changed. Current terraForge accepts up to 32 × 32 points and clamps outside mesh bounds; the UI tells users to keep jobs inside the measured rectangle.

## Single-command homing update

Home X / Y now sends one `$H` instead of separate `$HX` and `$HY` commands. FluidNC owns the complete sequence, including its configured `after_homing` macro. The saved TerraPen config assigns X to cycle 1, Y to cycle 2 and no homing cycle to Z. Configure other machines accordingly before using this app. Z clearance and released-probe checks remain before and after the full cycle; a homing alarm leaves measurement disabled. The combined command deadline is four minutes, retaining the previous two-minute budget per axis.

All **40 Node tests passed**, including a simulated one-time XY after-homing offset and refusal to probe after a homing alarm. The demo browser workflow also passed. No physical homing was performed for this change.

## December 9 UI update — terraProbe

Renamed the application to **terraProbe**. Matched terraForge's navy panels, pink accents, compact toolbar, system typography, light theme and theme-aware blue heatmap using its [design tokens](https://github.com/theworkisthework/terraForge/blob/5f9917d5428cf6750d10b9ed99c77529419badda/src/renderer/src/index.css). The address field now defaults to the previously verified `ws://192.168.0.152/` endpoint. Export schema and motion controls are unchanged.

Validation: all 38 Node tests passed; Chrome completed the 35-point demo, downloaded JSON/CSV, verified stop/partial export and saved-file isolation, and checked widths 320, 390, 768 and 1440 with no page errors or horizontal overflow. Dark desktop and light phone screenshots were inspected. No hardware was contacted during this UI update. The independent review below describes the original v1; this visual update was checked by the implementing agent.

Current screenshots: [desktop](review/preview.png), [light phone](review/terraProbe-light-phone.png).

Date: December 8, 2026 (Pacific/Auckland).

**Software workflow implemented, tested and independently reviewed; physical TerraPen qualification remains pending.** No real plotter was connected or moved during development.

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

The final review found one major and one minor issue, both fixed and independently retested in Chrome. Saved files now require disconnection and never copy motion settings into live controls. The point inspector clears across meshes and connections and reads the active mesh. The expanded browser regression passes. Both configured review rounds are closed, with no open findings. The final reviewer approved the software for supervised first hardware qualification. See [ship review](review/ship-review.md) and [repairs](review/ship-fixes.md).

## Limits and remaining physical check

The final screenshot matrix inspected **4,745 elements across 30 states and 15 viewports: 0 broken, 6 weak**. The remaining warnings concern 11 px secondary machine-identity labels on tablet and landscape-phone layouts. They are retained as a minor visual limitation; controls and measurement values pass. The contact sheet and desktop result were visually inspected. [Preview](review/preview.png).

V1 still needs a supervised 2×2 scan on the actual TerraPen to qualify the installed firmware endpoint, GPIO25 polarity, switch mechanics, Z direction/clearance, homing repeatability and captured heights. Do not treat the demo as a measured calibration.

Z has no endstop. The operator must establish safe clearance and available search travel. A lost Wi-Fi link cannot deliver a stop; keep the physical stop reachable. The app does not automatically unlock alarms, retry motion or resume interrupted scans.

The schema is ready for importer implementation. A demo or partial mesh must not enable compensation, and a full hardware mesh still needs the pen zero/reference alignment described in SPEC.md.

Optional features have small removal points: remove `terrapen.lastMesh.v1` and restore controls in `src/app.mjs` to cut local restore; remove `body.light` and the theme handler to cut daylight mode. Neither changes the measurement engine.

The application is isolated in its own local Git repository. Existing parent lineApart files and uncommitted work were left unchanged. No remote deployment or Git push occurred.

