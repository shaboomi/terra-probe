# Responses
- Major, phone map/stop visibility: accepted. src/app.mjs scrolls the map into view on start; index.html headerStop remains in a sticky header throughout probing and homing. tools/browser-check.mjs asserts both are in the 390px viewport during a scan.
- Minor, homing cue: accepted. The step button now reads X / Y homed after a successful home and resets on faults.
- Minor, demo status: accepted. The run heading and sticky stop control explicitly name Demo, including before the first measurement.
- Remaining screenshot warnings: fixed minimum checkbox label height and legend font size. Repeated .100x/shots/pass-1/matrix.md: 938 elements, 6 states, 0 broken and 0 weak.
