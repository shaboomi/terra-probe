# Final software review

## F1 [minor] The point inspector retains a reading from the previous mesh

Where: src/app.mjs, showLocal and pointReadout.

Evidence: In Chrome I selected point 4.3 on the 35-point demo. I opened another mesh with every Z at −1 and every delta zero. The inspector still said “Point 4.3 · X 297.00 / Y 210.00 · Z -2.115 · Δ 0.029 mm”. Screenshot: .100x/review/saved-mesh.png.

Fix: Derive the inspector text from the active mesh and current selection. Clear the selection when switching mesh or starting a run.

## F2 [major] A saved-file viewer leaves the live machine armed

Where: src/app.mjs, showLocal, render and start handler.

Evidence: I opened a saved demo while the demo controller was homed. Chrome reported runEnabled true while the status said Saved demo mesh. showLocal also copies all file settings, including depth, bounds and feeds, into the same inputs read by the live run handler. The handler uses the current controller regardless of the file source. Opening a synthetic file with a homed hardware session would therefore display a demo view beside a button that starts a physical run using the file's parameters. The live hardware consequence follows from code inspection. The browser test used the simulator only.

Fix: Require disconnect before viewing a saved mesh and keep file settings separate from live settings, or provide an explicit transition back to live setup that restores live settings and makes the destination clear before motion can start.

## Earlier findings check

Round 1 F1 - fixed, unsafe XY arrival and between-axis homing clearance tests passed.
Round 1 F2 - fixed, the slow-traverse deadline regression and separate status-loss test passed.
Round 1 F3 - fixed, late connections and old callbacks could not attach to or fault the next session.
Round 1 F4 - fixed, work-position reporting was refused during setup.
Round 1 F5 - fixed, reordered reference keys and tolerated numeric noise were accepted.
Round 1 F6 - fixed, the precision-collapse regression rejected duplicate rounded coordinates.

## What is good

- All 38 automated tests passed. The fake controller tests cover successful probing, failed contacts, clearance loss and interrupted ownership.
- In a muted Chrome session I completed all three switch checks, homed the simulated axes and exported 35 samples. JSON reported complete and demo. CSV contained a header and 35 data rows.
- I inspected the contact sheet, narrow phone, landscape phone and ultrawide desktop, plus a fresh landscape capture at .100x/review/landscape-live.png. The rectangular map, axes, points and visible synthetic labels communicate the result.
- FluidNC's own console offers direct diagnostic feedback for first-machine setup. This app adds a reproducible grid, measurement provenance and an importer contract. Keep the console available for firmware setup.
- Accounts, payment and public deployment are outside this local utility's scope. Physical machine qualification remains outstanding.

## Verdict before fixes

Ready to ship: no
Would the owner keep going: Yes, after the saved-file viewer and live motion controls are separated.
Single most valuable change: Stop a saved demo mesh from sharing armed hardware controls and supplying their motion parameters.
What I would cut first: Saved-file restore if necessary to deliver a clearly identified live workflow.

## Independent retest after fixes

F1 fixed. In a fresh muted Chrome session, point 4.3 initially read Z −2.115, delta 0.029 mm. Opening a flat saved mesh cleared the selection. Selecting point 4.3 again read Z −1.234, delta 0.000 mm, matching the second file. Connecting a new demo cleared the selection again.

F2 fixed. While the demo controller was homed, Open and Restore were disabled. Forcing the file-input change produced the disconnect instruction and left the active mesh intact. After disconnect, the file opened with Measure bed disabled. Its 192 mm/min travel feed never replaced the live 1800 mm/min setting. Reconnection retained 1800 mm/min and required fresh setup before Measure bed could run.

The check used an ephemeral localhost port and the simulator. Both the server and browser closed. Physical hardware qualification remains outstanding.

## Verdict

Ready to ship: yes
Would the owner keep going: Yes, to supervised first hardware qualification.
Single most valuable change: The saved-file viewer now keeps its measurements and motion settings separate from the live controller.
What I would cut first: Daylight appearance if future maintenance requires reducing scope.
