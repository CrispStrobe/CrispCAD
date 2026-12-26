# Robot catalog engineering log

The scope is the 22 families registered in the editor's Robots category. Each family has an assembly, a layout of printable parts and a fit coupon. These are editable mechanism studies. Slider motors are ideal constraints. Spline sockets model the envelope of a shaft, not its individual teeth. A laid-out part may need reorientation or support. Neither a positive STL volume nor a simulated movement establishes real clearances, strength, or print quality.

## First seven

- **Titan** had stationary jaw guides on a rotating bed. Both slides now reference the rotary bed. Opposed toothed jaws ride twin rails around a bored octagonal workpiece. Driving the original travel with the heavier slides gave only 7.99 mm on one side in the short test. The extended rail travel keeps the jaw faces at the same closed separation.
- **Hermes** had an enclosed gantry and a servo hanging below a block. Splayed legs leave the load visible, and the carriage rides parallel flanges with a twin-bar hoist and forked spreader.
- **Chronos** buried both drives in piers. The new bridge has hollow abutments, a pair of handed leaves with raised trusses, a guided barrier and a wheeled wagon. Interference exposed another 1.18 mm³ at the guide ends during development.
- **Polaris** intersected its pitch motor with its upright. The tracker now has a slotted rail, captured slide, open cheeks, a hollow objective and a separate beacon.
- **Zephyr** had a cross floating above a plate. A through axle, bearing cheeks, finned rotor, slotted bed, braced push shoe and exit blade define the material path.
- **Quasar** had two overlapping pairs in the print layout. The throat now has a column, brace and ram guide. The dial retains its transfer channel and stop. A raised support carries the ejector.
- **Vector** had a stylus passing through the bridge. The rail runs behind the pen, on perforated ways. The carriage supports the servo and a tapered stylus sweeps a recessed puck.

Every old assembly in this group overlapped at least one servo shaft. The old simple collision boxes did not describe the new cuts. These seven use the kernel's measured convex partition. Pilot bores in the shared fit strip now correspond to 5 mm plus 0.15, 0.30 and 0.45 mm. Previously the first was undersize and several rail samples did not match a rail.

## First tool pass

- The CLI opened only history archives although the Scout generator and serializeDocument also produce plain model JSON with a .bcad suffix. Rendering one raised “Unsupported history backup”. The host now validates a plain model and seeds an in-memory revision. Reading does not change the file. The first edit saves both states. Archive handling stays separate.
- Thin rails and angled edges stair-stepped in small renders. Recesses in faces of one colour were difficult to distinguish. The CPU renderer now takes four samples per pixel and darkens the recessed side of a depth jump. Electronics in these views are still physical envelopes. The editor supplies the detailed appearance and harness overlays.
