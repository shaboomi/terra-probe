# terraProbe

A local Windows web app for measuring an A2 TerraPen bed through a Jackpot3 running FluidNC. Connect over Wi-Fi, check the probe, home X/Y, measure a grid and download the results.

![terraProbe showing a completed synthetic demo surface](review/preview.png)

## Launch

Requires **Node.js 22.4 or newer**. No npm install or cloud service is needed.

From this folder:

```powershell
node server.mjs
```

Open **http://127.0.0.1:4173** in Edge or Chrome. Keep the terminal and browser tab open, and keep Windows awake while measuring. Ctrl+C closes the local server. You can also double-click `Launch.cmd`.

Tests: `npm test` (or `node --test tests/*.test.mjs`).

## Probe design files

The original Fusion 360 design and printable STL files are in [hardware/probe](hardware/probe/README.md):

- [Probe.f3d](hardware/probe/Probe.f3d) — Fusion 360 design.
- [Probe_pen.stl](hardware/probe/Probe_pen.stl)
- [Probe-lower.stl](hardware/probe/Probe-lower.stl)
- [Probe-Mount.stl](hardware/probe/Probe-Mount.stl)

## Current TerraPen setup

- Verified Jackpot3 endpoint: `ws://192.168.0.152/` (port 80).
- Probing search depth defaults to **10 mm downward from the starting clearance**, stopping on switch contact. It remains editable; check that the requested travel is mechanically available.
- The installed probe polarity was changed to `gpio.25:low:pu`. Restart the Jackpot3 after changing pin configuration and repeat the released → pressed → released checks. Match polarity to the actual switch wiring; the generic NC wiring example below uses active-high.
- Homing sends one `$H`, so `after_homing: G91&G0 X-1.5 Y8&G90&G10 L20 P1 X0 Y0` runs after the configured homing cycle rather than between separate axis commands.

## First use

1. Put Windows and Jackpot3 on the same Wi-Fi network. Close other plotter senders and the FluidNC WebUI so they cannot send competing commands.
2. Enter the controller's WebSocket address. Common FluidNC WebUI 2: `ws://fluidnc.local:81/` or `ws://192.168.1.50:81/`. Newer WebUI versions may use `ws://192.168.1.50/ws`. Use the endpoint your firmware exposes; the app does not probe ports or change firmware settings. FluidNC AP mode commonly uses `192.168.0.1`. Private IPv4 addresses and `.local` names are accepted.
3. Wire and configure the probe as below. Use **Connect Wi-Fi**. The app reads `$I`, `$CD` and status to confirm FluidNC, millimetre units and direct machine-position (`MPos`) reporting; these queries do not change settings. If it requests MPos, enter `$10=1` in FluidNC's own console, close that sender, then reconnect. Work-position (`WPos`) reports are refused before homing because their offsets can arrive intermittently.
4. Follow the three switch checks: released, pressed, released. Physically operate the switch for each check. A mismatch invalidates the session; fix the wiring, disconnect, and reconnect.
5. **Manually position Z at a known safe clearance**, above the highest bed point. Confirm the search distance fits the remaining downward travel. Z has no endstop, so the software cannot infer absolute mechanical travel or collision clearance. The saved fixture specifies 14 mm travel; that is the maximum search allowed, not a promise that 14 mm is available at the current position.
6. Confirm clearance, then **Home X / Y**. The app sends one `$H` command, allowing FluidNC to finish its configured homing cycles and run `after_homing` once. It waits for Idle and verifies Z clearance before enabling measurement. Configure X and Y as homing cycles 1 and 2, with Z excluded from homing (as on this TerraPen). The firmware's `after_homing` macro may move XY and set work offsets; the app does not send separate zeroing or offset commands. Measurements remain in machine coordinates.
7. Choose X and Y measurement counts (2–31 each). The bed is 594 × 420 mm. The default grid is 5 mm inside each edge, shown in Area & motion limits; set 0–594 and 0–420 only after confirming the probe can safely reach those exact coordinates. Start with 2×2 and a conservative depth/feed to qualify your switch.
8. Select **Measure bed** and stay beside the plotter. The app moves in a serpentine path, checks actual XY arrival, unchanged Z clearance and released switch, then lowers Z using `G91 G38.2`. It records successful machine-coordinate `[PRB:…:1]` reports and retracts to the starting machine Z before every lateral move. Travel deadlines account for distance and selected feed; missing status has its own short deadline. The screen shows confirmed measurements as they arrive.
9. Download JSON for the original measurement record, CSV for inspection, or use **Export to terraForge** for a compatible machine-profile export. The lineApart importer remains separate; its contract is in [SPEC.md](SPEC.md).

## Export to terraForge

1. Complete a hardware scan, or reopen its saved JSON. Demo and partial meshes cannot be exported as calibration.
2. In terraForge's Machine Configurations settings, export your machine profiles. In terraProbe, click **Export to terraForge**, choose that file, and select the matching profile. Alternatively, choose `%APPDATA%\terraforge\machine-configs.json` as input.
3. Enter the machine X/Y coordinates corresponding to terraForge's work X0 Y0 and confirm alignment. These are **not necessarily your after_homing movement amounts**. Compare machine minus work position in FluidNC if needed. The converter requires a bottom-left 594 × 420 mm profile using work-coordinate Z pen commands.
4. Download `terraforge-terraprobe-machine-config.json` to **Downloads** or any convenient folder. In **terraForge → Settings → Machine Configurations → Import**, select it. Saving the file alone does not load it. Do not replace the live `machine-configs.json` with this wrapper file.
5. Select the newly named terraProbe profile. It preserves your existing profile settings and leaves the original intact. Compensation starts disabled. Set pen Z zero at the first measured point (the exporter shows its work coordinates), then enable Bed Mesh Compensation. Keep the same homed XY/work origin and bed setup.

All measured points are retained: terraProbe supports up to **31 × 31 = 961**, and current terraForge accepts **32 × 32 = 1,024**. A 5 × 4 existing calibration does not limit the imported profile. Height values are relative to the first contact; raw machine Z is not used as compensation. Bounds are translated to work coordinates, including the measured inset. **Keep jobs inside those bounds**: terraForge clamps outside them, unlike the strict no-extrapolation policy for future importers in SPEC.md.

The exporter embeds the original mesh and alignment metadata in the profile. Conversion runs in your browser; it neither edits installed terraForge settings nor sends machine commands. Compatibility was checked against terraForge commit `5f9917d` using its actual mesh validator and interpolator.

Measurement preparation changes motion modes to millimetres, absolute distance and units-per-minute feed (`G21 G90 G94`), then uses incremental distance only during each probe. It finishes in G90. It does not restore the previous modal state. Homing changes machine position, and the configured firmware macro may change work offsets. XY and retract moves use G53 machine coordinates.

## Probe wiring: GPIO25

The supplied TerraPen fixture uses **GPIO36 for X** and **GPIO34 for Y**. GPIO25 is unused in that fixture. Check the actual installed config for any GPIO25 assignment before changing it.

With power off, wire a **normally-closed mechanical switch**: COM to the GPIO25 connector's **GND**, NC to its **signal**. Leave the voltage terminal unconnected. The Jackpot3 input has an external pull-up; the internal pull-up below is also supported on GPIO25. A closed NC switch grounds the input while released; opening it makes the probe active. This also makes an open wire read as active.

Merge these values into the existing FluidNC config using its own interface; do not replace the axis config. `report_inches` is a top-level key, outside `probe`.

```yaml
probe:
  pin: gpio.25:high:pu
  toolsetter_pin: NO_PIN
  check_mode_start: true
  hard_stop: false
  probe_hard_limit: false

report_inches: false
```

For a normally-open switch, use COM + NO with `gpio.25:low:pu`. Restart FluidNC after saving and pass the three switch checks. `check_mode_start` concerns firmware dry-run mode; it does **not** replace the live switch check. Fit the switch so it triggers before the pen hits the bed, allowing for mechanical overtravel/deceleration. This app does not use a toolsetter input.

Sources consulted December 8, 2026: [V1 Engineering Jackpot3 documentation](https://docs.v1e.com/electronics/jackpot3/), [FluidNC config dump](https://github.com/bdring/FluidNC/wiki/FluidNC-Config-File-Overview), [FluidNC probe source](https://github.com/bdring/FluidNC/blob/main/FluidNC/src/Probe.cpp), [report source](https://github.com/bdring/FluidNC/blob/main/FluidNC/src/Report.cpp), [WebSocket channel source](https://github.com/bdring/FluidNC/blob/main/FluidNC/src/WebUI/WSChannel.cpp). Firmware versions differ; the live handshake refuses unknown units instead of guessing.

## Stops and interruptions

**Stop / reset** sends FluidNC's real-time soft reset (Ctrl-X). Errors, alarms, missing probe reports, mismatched coordinates, timeout or connection loss invalidate the session and stop subsequent commands. There is no automatic retry or resume. Reconnect, repeat switch checks and home again.

**A Wi-Fi stop is not an emergency stop.** A lost wireless link cannot deliver a reset. Keep the physical stop/power control reachable; use it if motion continues. At most one normal command is in flight, and each downward search has a finite distance, but neither property makes unattended probing safe. Closing the browser stops the session after the local server's ten-second heartbeat deadline; a frozen or killed local server cannot guarantee that stop.

Partial results remain downloadable and are labelled `complete: false`. They cannot be used for compensation without filling the missing measurements in a new, coherent scan. The browser also stores the latest mesh locally; **Restore last local mesh** only views data, and never restores homing or resumes motion. Export a file for durable storage. A new scan replaces the displayed result.

## Demo and display

**Explore with demo measurements** runs the same protocol and scan code against a deterministic synthetic surface. Its switch checks simulate the requested switch action. Files contain `source: "demo"`, and the UI and filenames identify them as synthetic. They are never measurements of your machine.

The heatmap keeps the A2 aspect ratio and bottom-left origin. Colours show Z relative to the first grid point; the range is max minus min, not an accuracy estimate. Filled regions use bilinear interpolation only between four measured corners. Dots are actual samples; unmeasured areas remain empty. Click a dot for exact values or open the measurement table. Dense grids omit on-map value labels to keep them readable.

Light mode / Dark mode switches appearance. No external fonts, analytics or remote assets are loaded.

## Limits and qualification

This version is **software-tested with a simulated FluidNC controller**. No real TerraPen/Jackpot3 was moved during development, so switch mechanics, actual firmware endpoint, homing behaviour, repeatability and measurement accuracy need supervised qualification on your machine. See REPORT.md for actual test and review evidence.

Use one operator and one sender. The app owns one local browser session; another tab cannot control it. The bridge binds only to loopback, validates Host/Origin, requires a session token, and exposes named operations rather than arbitrary G-code. There are no accounts, cloud sync or remote-control listeners. The device's own Wi-Fi security remains its responsibility.

## Files

Disconnect before opening or restoring saved measurements. Saved files never replace live motion settings. Connecting again requires fresh switch checks and homing.

- `server.mjs`: localhost API and Wi-Fi bridge.
- `src/protocol.mjs`: line framing, command pairing and deadlines.
- `src/controller.mjs`: switch checks, homing and scan state machine.
- `src/mesh.mjs`: grid, sample validation and export schema.
- `src/demo.mjs`: synthetic wire implementation.
- `SPEC.md`: independently implementable importer contract.
- `verify/ledger.tsv`: sampled property checks and fault evidence.

Optional conveniences can be removed independently: local restore is in `src/app.mjs` (`terrapen.lastMesh.v1`); the daylight theme is `body.light` in `style.css` plus its button handler. Neither changes the probing engine or exported measurements.
