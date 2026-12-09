# TerraPen bed-mesh importer specification — v1

Status: original measurement exporter implemented. **Export to terraForge** additionally converts a complete hardware mesh into terraForge's machine-config import wrapper (see below). The original `terrapen-bed-mesh` JSON is not a native terraForge document. The lineApart Studio importer remains separate work.

## terraForge profile adapter

`src/terraforge.mjs` exports `{terraForge: "machine-configs", version: 1, configs: [profile]}` for terraForge's existing Import Machine Configs action, checked at upstream commit `5f9917d`. It clones an operator-supplied compatible profile with a new ID/name and `bedMeshEnabled: false`; other profile settings remain intact. The original source mesh and work-zero alignment are retained as `profile.terraProbe` metadata. It never writes the installed settings file.

The native `bedMesh` uses `xPoints=nx`, `yPoints=ny`, `widthMM=xMax-xMin`, `heightMM=yMax-yMin`. Bounds and each point's X/Y are translated by subtracting the confirmed machine coordinates of work zero. Each point's Z is `deltaZ`, in canonical row-major order. No resampling occurs. terraForge supports 2..32 on each axis; every terraProbe grid (2..31) fits. Only complete hardware data and bottom-left 594 × 420 mm profiles with work-coordinate Z commands are accepted.

The operator must establish pen Z zero at the translated first measured point before enabling compensation. terraForge's current interpolator clamps outside the measured bounds; this adapter therefore warns the operator to keep jobs inside them. This does **not** implement the stricter automatic out-of-bounds refusal required of future importers later in this document. Save the wrapper in Downloads, then import through Machine Configurations; do not overwrite `%APPDATA%\terraforge\machine-configs.json` with a wrapper object.

## Format and purpose

UTF-8 JSON, suggested filename `terrapen-hardware-mesh-YYYY-MM-DD.json`. MIME `application/json`. File size ≤ 1 MB, ≤ 961 samples. `format` must equal `terrapen-bed-mesh`, `version` must equal integer `1`, and `units` must equal `mm`. Reject unknown versions and units. Reject nonfinite numbers, numeric strings and duplicate JSON object keys (use a duplicate-aware parser in the importer).

CSV is an inspection export, **not** the compensation interchange format: it omits bed, bounds, search and reference metadata. Never infer a complete JSON mesh from CSV alone.

## Example: complete 2×2 mesh

```json
{
  "format": "terrapen-bed-mesh",
  "version": 1,
  "units": "mm",
  "source": "hardware",
  "complete": true,
  "createdAt": "2026-12-07T22:00:00.000Z",
  "machine": "terrapen-a2-jackpot3",
  "coordinateSystem": {
    "xy": "machine",
    "origin": "bottom-left",
    "zPositive": "up",
    "z": "machine"
  },
  "bed": { "width": 594, "height": 420 },
  "settings": {
    "nx": 2, "ny": 2,
    "xMin": 5, "xMax": 589, "yMin": 5, "yMax": 415,
    "depth": 5, "probeFeed": 60, "travelFeed": 1800, "retractFeed": 300
  },
  "safeZ": 0,
  "reference": { "ix": 0, "iy": 0, "z": -2 },
  "points": [
    { "ix": 0, "iy": 0, "x": 5, "y": 5, "z": -2, "machine": [5, 5, -2], "deltaZ": 0 },
    { "ix": 1, "iy": 0, "x": 589, "y": 5, "z": -1.8, "machine": [589, 5, -1.8], "deltaZ": 0.2 },
    { "ix": 0, "iy": 1, "x": 5, "y": 415, "z": -2.1, "machine": [5, 415, -2.1], "deltaZ": -0.1 },
    { "ix": 1, "iy": 1, "x": 589, "y": 415, "z": -1.9, "machine": [589, 415, -1.9], "deltaZ": 0.1 }
  ]
}
```

## Fields and validation

| Field | Contract |
|---|---|
| `source` | `hardware` or `demo`. A demo can be viewed but must never enable machine compensation. Preserve this flag through every save/export. |
| `complete` | Boolean. True only after all samples and the final clearance retract succeed. False can include all points if the last retract failed; do not reinterpret it as complete. |
| `createdAt` | ISO-8601 UTC timestamp of export snapshot creation, not a calibration expiry policy. |
| `machine` | Exact ID `terrapen-a2-jackpot3`. Ask for explicit alignment if importing for any other profile; v1 compensation should refuse incompatible dimensions/orientation. |
| `coordinateSystem` | Must match the four literal strings in the example. X right, Y away/up on the map, origin bottom-left. Positive Z lifts the head. |
| `bed` | Dimensions exactly 594 × 420 mm. Describes the bed, not necessarily the measured rectangle. |
| `settings.nx`, `ny` | Integers 2 through 31 inclusive. |
| `settings.xMin`, `xMax` | Finite, 0 ≤ xMin < xMax ≤ 594. |
| `settings.yMin`, `yMax` | Finite, 0 ≤ yMin < yMax ≤ 420. |
| `settings.depth` | Finite, 0.1–14 mm downward search from safeZ. Not absolute mechanical travel. |
| `settings.probeFeed` | Finite 5–120 mm/min. |
| `settings.travelFeed` | Finite 50–3000 mm/min. |
| `settings.retractFeed` | Finite 10–600 mm/min. |
| `safeZ` | Finite machine Z recorded after X/Y homing. Z is not homed; this is session-relative machine state. |
| `reference` | Fixed indices (0,0), with Z of that sample. `z: null` only if the reference sample is absent from a partial file. |
| `points` | Sorted by increasing `iy`, then increasing `ix` (canonical row-major). Acquisition is serpentine but export ordering is not. No duplicates. |
| `point.ix`, `iy` | Integer indices within the configured grid. |
| `point.x`, `y` | Target coordinates: xMin + ix × (xMax−xMin)/(nx−1), likewise Y, rounded to six decimals. Accept ≤ 0.000001 mm numeric tolerance. Adjacent rounded coordinates must be distinct; reject collapsed grids. Six decimals describe storage precision, not physical measurement accuracy. |
| `point.machine` | Raw successful PRB [X,Y,Z] machine coordinates. X/Y must match target to ≤ 0.05 mm; Z must equal `point.z`. |
| `point.z` | Finite raw machine Z, within [safeZ−depth−0.01, safeZ+0.01]. Stored without subtraction or plane fitting. |
| `point.deltaZ` | `round(point.z − reference.z, 6)`, or null if reference absent. Recompute and compare with tolerance 0.000001 mm. |

Unknown fields may be preserved but never interpreted as executable content. Reject contradictory metadata, missing required fields and inconsistent derived heights. Parse and validate into temporary state; on any error leave the current project and existing calibration unchanged. A complete mesh has exactly nx×ny unique samples; a partial mesh may have 0…nx×ny. A filename is not evidence of provenance or completeness.

## Import interaction

Show machine ID, date, bed size, measured bounds, grid dimensions, source, completeness and peak-to-valley height. Render the same bottom-left rectangular heatmap with actual samples. Missing cells remain blank. Show partial/demo files for inspection with compensation disabled.

For a complete hardware file, require the operator to align the plotting coordinate system with the same machine origin and establish the pen's contact height at a chosen reference XY. Changing pen, switch mounting, bed attachment or homing offsets can invalidate the mapping. A mesh measures surface shape relative to a constant switch offset; it does not set the new pen's absolute Z zero.

Associate a validated mesh with the specific machine and bed setup, not globally with all machines. Keep the original JSON and its provenance in the project. Enable/disable compensation explicitly and show its state in job preview/export. Opening a file alone must never move the machine or silently enable compensation.

## Interpolation and compensation

Use the measured rectangle, not full bed dimensions, to locate cells. For `(x,y)` inside it:

1. `gx = (x−xMin)/(xMax−xMin) × (nx−1)`, likewise `gy`.
2. `ix = min(floor(gx), nx−2)`, `iy = min(floor(gy), ny−2)`. At maximum edges, the final cell uses u or v equal to 1.
3. `u = gx−ix`, `v = gy−iy`.
4. `H(x,y) = (1−v)((1−u)d00+u*d10) + v((1−u)d01+u*d11)` using the four corner deltaZ values.
5. If the pen was zeroed at reference position `(xr,yr)`, `correction = H(x,y)−H(xr,yr)`.
6. `Zcommand = Znominal + correction`. A higher surface has positive correction because positive Z lifts the TerraPen. Apply the machine's work-to-machine transform once; never reinterpret PRB as work coordinates or apply the correction twice.

For the example mesh, H at the rectangle centre (297,210) is **0.05 mm**. If pen zero was at the centre, the bottom-left correction is **−0.05 mm**, the bottom-right **+0.15 mm**. A nominal Z=0.2 at bottom-right becomes Z=0.35. These are normative importer test cases.

**Do not extrapolate** outside the sampled rectangle, fill missing points, smooth raw data or fit/remove a plane silently. Refuse compensation for a job segment outside bounds and identify its first offending XY. The default 5 mm margin means outer-edge strokes are outside the measured area. Offer a new measurement or explicit job crop; never silently clamp to the nearest edge.

Split paths at mesh cell boundaries and further until the Z deviation of the interpolated segment is below the application's stated tolerance (suggested 0.02 mm) and segment length ≤ 5 mm. Subdivide arcs before applying varying Z unless the exporter has a proven equivalent. Apply checks to the whole path, not just endpoints. After compensation, validate Z mechanical/pen limits, XYZ speeds and acceleration, travel clearance and the job's bounding box. Raise travel clearance enough for the highest compensated surface; do not blindly bend rapid moves through the mesh. Refuse impossible jobs with the affected segment and limit.

No machine motion is part of importing, and no G-code is embedded in the interchange file.

## Required importer tests

- Round-trip the example, preserving provenance and all raw positions.
- Centre/corner interpolation and alternative zero-reference results above; flat and tilted-plane fixtures; positive-Z sign test.
- Bottom-left orientation and conversion to an application's top-left canvas without flipping machine coordinates.
- Exact maximum edges, points on cell boundaries, paths crossing boundaries and paths partly outside bounds.
- Reject unknown version/units, duplicate keys/indices, missing points marked complete, NaN/infinity/string numbers, invalid indices, excessive file size, bad dimensions, stale deltaZ and inconsistent PRB XY.
- Display but refuse compensation for partial and demo files, including partial files containing nx×ny samples.
- Atomic failure leaves the previous project unchanged; re-import does not double-apply compensation.
- Pen reference at (0,0) outside a 5mm-inset measured rectangle must be refused or require a measured in-bounds reference.
- Compensated moves that cross Z or speed limits fail before any job is sent.

## CSV companion

RFC-4180-compatible comma-separated numeric rows with CRLF line endings; columns:

`source,complete,ix,iy,x_mm,y_mm,z_machine_mm,delta_z_mm`

Same canonical order and provenance as JSON. No locale commas, thousands separators or unit suffixes in numeric cells. Empty delta only when a partial mesh lacks its reference.
