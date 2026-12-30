# Robot catalog engineering log

The editor's Robots category has 22 families and 68 presets. The original rest poses had body intersections in 21 assemblies and seven print layouts. Each family has an assembly, a layout of printable parts and a fit coupon. These are editable mechanism studies. Slider motors are ideal constraints. Spline sockets approximate the shaft envelope and omit individual teeth. A laid-out part may need reorientation or support. Neither a positive STL volume nor a simulated movement establishes real clearances, strength, or print quality.

## First seven

![Titan, Hermes, Chronos, Polaris, Zephyr, Quasar and Vector](images/robots-a.jpg)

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

## Second seven

![Stratos, Aegis, Boreal, Nova, Kestrel, Apex and Orion](images/robots-b.jpg)

- **Stratos** used radians in a degree transform. The two drives floated above their yokes. A tapered socket pedestal, offset cheeks, nested frames, a trunnion and a vented lens housing meet the three output axes.
- **Aegis** had a floating gate and a print layout that buried the latch in the deck. A hollow tower carries a pierced sweep arm, with a guided ported gate and separate pawl.
- **Boreal** had a roller in the wall and a floating yaw plate. A pierced drum rises through a tapered bridge. Feed cheeks, a concave ram and slotted exit bed leave the puck route visible.
- **Nova** had solid blocks at both drive housings, the bucket pivot and scoop. The new split chassis has a central tie, attached skid and separate drive bays. Lugged wheels flank a toothed, open bucket.
- **Kestrel** had seven overlapping body pairs, including the shoulder motor inside the boom. A drilled conical foot, open turret, pierced link, fixed finger and hinged hook replace the stack.
- **Apex** already cleared the servo envelopes. It now has a tapered column, a full elbow saddle, diamond web, twin elongated forearm windows and a chamfered plunger. The first longer layout overlapped by 552 mm³. Its links are spaced again.
- **Orion** had a solid square slab masking the cargo, overlapping layouts and a boss clipping the rotor. Four radial arms expose the path. Relocated bosses, a second channel wall and relieved pusher clear it. Both Apex and Orion have regenerated convex assets.

## Second tool pass

- The CLI parsed --objects but ignored it for render. Both CLI and cad_render now frame only the requested visible solids and report a missing body. Example using the root IDs in a Stratos assembly

  ```sh
  node apps/cli/crispcad.mjs render stratos.bcad cradle.png --objects pitch-frame,sensor-pod --views iso,front
  ```
- The general convex partition bisected even axis-aligned reentrant steps. For scripted bodies the partitioner also scores planes on the ledge itself, so paired rails can separate in one cut. The source comparison and general fallback still apply. The original order remains available to offline collision generators.
- Motion checks exposed a missed Polaris beacon and Quasar ram contact. The beacon support now leans into the actual sweep. The ram and blank have flat contact faces. The sustained servo test also exceeded its 60 s timeout under load. A rest-pose check alone is insufficient.

## Last eight

![Vortex, Labyrinth, Helios, Cyclone, Mantis, Atlas, Trident and Scout](images/robots-c.jpg)

- **Vortex** had flippers intersecting both servo cases. Both tapered paddles now sit on relieved hubs. A shooter lane, bank and bumpers leave a playable path for the puck. Moving the right flipper in the print layout removed a 960 mm³ overlap.
- **Labyrinth** had the inner drive inside the ring and the gate motor inside the maze. A stepped side frame clears the housing. The tray has a horizontal pivot socket, a new maze and a gate with its socket opening toward the shaft.
- **Helios** had four motor collisions. A tapered stand, pierced throwing arm, open cup and separate target clear the drives. A short drill left an enclosed cavity in the arm and the target had an isolated centre. Extending the drill and making the target recess shallower left one shell per part.
- **Cyclone** had the sweeper inside its drive. The new bridge has angled windows and sliding shoes. The sweeper clears the housing and its trace follows the tip.
- **Mantis** had two intersecting hip bays, a reversed socket and a pendulum cutting into the ballast. Through bays in the spine, angled rockers and separate ballast clearances address these. The trace now uses the local height at the centre of the torso.
- **Atlas** had the mast inside the chassis and the electronics tray inside a cradle. A tapered, vented deck leaves space for the mast, the carriage has a windowed back and the tilt drive and forks share a new pivot. Raising the tray by 2 mm broke its low mounting datum. Narrowing the board support and moving it aft preserves that height. The fork tip trace now uses coordinates local to a tine.
- **Trident** had both pairs of tyres buried in their wheels. It shares a perforated web, two tyre seats and a clamp hub with Atlas. The front wheel uses a free-running hub. A shaped nose and an opening in the upper deck accommodate the steering drive. Both mobile print layouts separate cradles and wheels.
- **Scout** already had qualified gearmotor, clamp and circuit board interfaces. The new chassis and deck keep these datums while adding chamfered corners, ventilation and cable clearance. The rounded gauge, sources, assembly, layout, individual STLs and downloadable kit are regenerated. The separate Brickwright Lite project under `examples/scout-tt-rover/lite` remains a saved SDK compatibility fixture. The collision generator counts 4,053 pieces against a budget of 4,096. Extra circular cuts here are expensive.

## Third tool pass

- A Vortex comment containing “return” truncated a collision generator's script. Generators now match the return statement at the start of a line. The Atlas and Trident wheel generators share one sectioning routine for the perforated web and thin lips. Every candidate still goes through live mesh comparison. The existing limits are 2% volume difference and 0.2 mm bounds error.
- A 0.00052 mm sliver in the Zephyr rotor produced a zero scale in Jolt. Hull conditioning now bounds the divisor and uses the same factor for the inverse transformation. Original point positions and geometric tolerances are preserved. A rail split also exposed a coplanar cap bridging two disconnected pieces. Orienting the plane toward the supporting solid fixes the split. This optimisation is limited to orthogonal meshes after tangent cuts proved unreliable on cylinders.
- The previous quick thumbnails used independent block models. The review script renders evaluated solids with the editor's appearance meshes and cable paths, then saves small PNGs for the picker. Illustrative wires and component details stay separate from the solids measured for interference, mass and print export.
- The new bed check caught the Nova chassis 6.5 mm above the plate. The skid existed as a variable and was missing from the final union. The loader now starts with its payload in the open scoop. The previous push test could miss the block when lowering the bucket. Kestrel's trace now follows the fixed fingertip in boom coordinates.
- Quasar originally indexed the blank past the die. A second low stop alone was insufficient. Tracing the blank every 250 ms showed it sliding off the dial before the press stroke. The new dial uses separate convex layers for the socket, channel floor, stops and cheeks. The side ports are now pockets. An 11 × 10 mm blank with 0.25 friction leaves room between the stops and the channel walls. In the debug Jolt run the ram stopped after 4.99 mm of travel and the ejector pushed the blank off the dial.
- The catalog no longer promises support-free prints. Check each part's orientation, overhangs, fits and bridge lengths before slicing. The layout groups parts for export and may exceed the size of one build plate.

## Reproduce the review

From the repository root, use a fresh output directory. With no IDs the script checks every Robots preset. Supply individual catalog IDs to inspect a subset. Without an output directory it only prints the checks.

```sh
npm run build:packages
node scripts/review-robots.mjs --out /tmp/robot-check
node apps/cli/crispcad.mjs render /tmp/robot-check/robot-atlas-forklift.bcad /tmp/lift.png --objects mast,carriage,forks --size 768
node scripts/review-robots.mjs --write-previews
```

The output includes each editable project, each evaluated view, the CAD Script source for each scripted root, and a JSON report. Print layouts also have a `*.top.png` view. The isometric view hides the Quasar dial behind the upright and the Cyclone pucks behind the rails. Rebuild packages after updating the preview asset. To edit a mechanism, change the part program in its editor module, update its collision candidates where supplied, then run its motion test and repeat the catalog check. For Scout, also run the kit generator.

The check requires positive volume, a single shell and a closed welded mesh for scripted parts. It checks print bed placement, tracer bounds and interference at the authored pose. It reports separately the original TT casing and shaft intersections in Scout, Atlas and Trident, about 0.076 mm³ on each side. The exception applies only to those exact body pairs below 0.1 mm³. Purchased motor geometry and licence records are retained. The check cannot establish clearance over continuous joint travel. The motion tests exercise specific commands in Jolt. Neither check substitutes for a physical build.

## Dynamic inertia across the catalogue

See the [Robot Lab comparison](ROBOT-LAB-COMPARISON.md) for the separate LEGO physics core and the 22 CAD projects bundled with CrispWright.

A [wrist torque discrepancy](ENGINEERING.md#wrist-inertia) exposed a silent substitution in the native solver. In 17 of the 22 robot assemblies, at least one moving body received the inertia of a one-metre-radius sphere of the same mass. Examples include Kestrel’s gripper shaft, Cyclone’s pucks and the Labyrinth marble. This changes their response to impulses even when a rest view looks correct.

For the comparison we evaluated each CAD Script preset, applied density and mass overrides, grouped fixed mates and omitted static assemblies. We passed each remaining tensor through native mass decomposition with and without [scaling](MECHANICAL-REVIEW.md#check-the-simulated-inertia). The old value had three identical principal moments of 0.4 times mass in SI units. The corrected error below compares all nine tensor entries with the CAD calculation.

| Presets | Dynamic bodies | Old spherical substitutions | Maximum corrected relative error |
| --- | ---: | ---: | ---: |
| 22 robot assemblies | 91 | 29 | 0.395 ppm |
| All 68 robot presets, including layouts | 244 | 63 | 0.485 ppm |

Counts include repeated parts in different presets. The comparison isolates mass transfer. It does not evaluate motion or qualify collisions.

## Motion after the inertia correction

The 28 December test run exposed three mechanisms whose contacts changed with the corrected inertia. The first checks used the standard 5 ms Jolt step. A reported pose rotates the original world coordinates and then adds a translation. Tracking the translation alone can mistake spin for travel. The Titan and Cyclone tests now transform a point on the moving part at its actual starting position.

- **Quasar** (`726fb9d2`). The ejector stopped at 59.04 mm. The square lower edge of the blank caught the exit detent. A CAD Script hull bevels both lower edges by 2 mm across the 11 mm width. The blank retains a flat top and has a volume of 1,056 mm³. The test requires the full 80 mm stroke, checks the blank centre against the dial edge before reversing and checks the return.
- **Titan** (`1324bc78`). The stock moved off the pilot during indexing. The bed now uses convex prisms sliced at the socket ceiling, deck face and rail tops. The 76 bed pieces and 24 stock pieces preserve the pin and bore. Run `node scripts/generate-titan-vise-collisions.mjs --check` after rebuilding packages. The old test stopped short of contact. At 250 ms each jaw had travelled 16.81 mm from the 50 mm opening around 16 mm stock. The test checks the stock throughout that interval.
- **Cyclone** (`ed9ba1ae`). The old puck used 135 convex pieces and the paddle stalled at 1.02°. The new CAD Script puck tapers from a 20 mm diameter to 16 mm at the top and needs one convex body. At 250 ms the paddle had turned 51.33° and the tracked point moved from 24 to 44.53 mm along Y. Run `node scripts/generate-cyclone-sorter-collisions.mjs --check` to verify the remaining custom shapes.

### Sustained contact at two solver rates

The first Titan check ended at 250 ms. With the indexer still turning at 4.5 rad/s and both jaws commanded to close at 120 mm/s with a 25 N limit, the stock left the pilot at 260 ms at 200 Hz and by 250 ms at 400 Hz. On Cyclone the issue was visible before the end of the sweep. In the 200 Hz trace the reported paddle contact depth jumped from about 0.005 to 12.13 mm in one step at 90 ms. The puck centre rose from 6 to 10.28 mm despite nearly zero vertical velocity. That jump is consistent with the solver correcting a deep overlap.

Increasing solver iterations, adjusting convex radii and taking smaller steps did not reliably resolve both problems. In `5205377e` the solver looks for approaching contacts within 2 mm in scenes with self-collision disabled, at least two sliders and a loose dynamic part. Two closing jaws alone can cover 1.2 mm relative to one another in 5 ms. This is a world-wide prediction distance. It also applies to custom scenes matching those conditions. See the
[later pair filter](#contact-prediction-outside-the-mechanism) for
how the adapter limits admitted contacts. Continuous collision
detection uses the 0.02 mm penetration allowance.

Titan and Cyclone were the two scenes tested in that solver change.
The catalogue audit for the full-cycle review found four matches for the
predicate, including Hermes and Vector. Titan also needed a continuous bearing surface. Grooves across the pad divided the contact into narrow edges, and even grooves near the ends made the result sensitive to the prediction distance. Both jaws now use the same CAD Script with flat pads and a rail clearance parameter of 0.25 mm per side. Saved designs retain their original scripts.

Peak errors in millimetres, sampled at every solver step with the release WASM build. The stock centre is measured from the pilot axis and the puck height from its initial 6 mm.

| Measurement | 200 Hz before | 200 Hz after | 400 Hz before | 400 Hz after |
| --- | ---: | ---: | ---: | ---: |
| Titan radial offset through 600 ms | 5.976 | 0.105 | 16.277 | 0.106 |
| Titan vertical error from 50 mm | 12.675 | 0.070 | 18.297 | 0.139 |
| Cyclone absolute height change through 250 ms | 13.714 | 0.009 | 15.877 | 0.016 |

At both rates Titan reached its 120° stop with a 16.00 mm opening. Cyclone moved the puck 20.13 and 20.60 mm along Y. Run `tests/titan-vise.test.ts` and `tests/cyclone-sorter.test.ts` to repeat the checks. The tests sample position and slide limits throughout, check the opening continuously from 250 ms and compare the two puck paths every 5 ms within 1.5 mm. These checks cover the specified motions in simulation. Printed tolerances, motor performance and other loads still need physical testing.

## Full-cycle CLI checks

Build the packages, then run the six assembly cycles with a fresh output directory.

```sh
npm run build:packages
node scripts/review-robots.mjs --cycles --out /tmp/robot-cycles
```

Append one or more preset IDs to run a subset. Without `--cycles` the
review checks geometry and previews as before. Each cycle uses a JSON
[scenario](../examples/robot-cycles) with the normal CLI motor commands
and probes. A single scenario also works with `simulate <project> --scenario <file.json>`.

| Robot | Checked outcome |
| --- | --- |
| Atlas | Settle on the floor, lift the pallet, tilt and carry it, set it down and back away |
| Cyclone | Sweep the puck without lifting it, let it settle and return the gantry and paddle |
| Hermes | Lower clear of the crate, push it along the apron, back away, raise, swivel and reset |
| Kestrel | Reach, cycle the jaw, lift and yaw with 0.2 N applied at the tip, then return home |
| Quasar | Index a blank, press it, retract the ram, eject the blank and return the ejector |
| Titan | Index while clamping, retain the stock on the pilot, open the jaws and return home |

The five contact-driven checks run at 200 and 400 Hz. Both rates must
pass the specified ranges. The shared-time comparisons cover the
entire cycle, including travel between phase boundaries. Kestrel's
applied-load cycle runs at 200 Hz. Cyclone's two rates differed by
1.54 mm in puck X after the sweep ended. The full-cycle X limit is
2 mm. The existing 250 ms regression still compares the 3D puck
path within 1.5 mm.

`review.json` lists each failure's measured value, bounds or allowed
difference, affected part IDs and time. A probe lists its body and a
reference part. A joint lists the two connected parts. Each
`*.motion.json` contains the solver readings, phase summaries and
refinement results. With `--out`, the tool renders the failing solver
pose to a PNG named for its rate and step. Multiple failures at one
step share the image. The review exits with status 1 when a check fails.

For an SDK update, run the same checks on the robot archives generated
by CrispWright. The review verifies the archive bytes against the
manifest before extracting the CAD document.

```sh
node scripts/review-robots.mjs --cycles \
  --archives /path/to/crispwright/overlay/scratch-gui/static/cad-robots \
  --out /tmp/robot-cycles-vendored
```

These scenarios drive the CAD mechanics directly. The packaged browser
worker and the host's Widgets and Circuit program have their own checks
in [TEST-RUNS.md](TEST-RUNS.md#check-a-vendored-sdk-in-chromium).

### Atlas pallet lift

At 1.1 s the original lift joint travelled 17.92 mm, but the fork tip
was only 3.83 mm above the floor. The front of the chassis pitched down
after the initial wait, and the pallet rose just 0.24 mm. The existing
rear skid supports pitch in the other direction.

Two CAD Script skids beneath the mast give the rolling chassis front
support with 0.5 mm nominal ground clearance. The collision generator
includes both pads. At 200 Hz the lift raised the fork tip to 27.35 mm
and the pallet probe rose 15.00 mm. At 400 Hz those measurements were
27.43 and 15.05 mm. The same chassis program is used for the assembly
and the print layout. The generator also re-triangulated five wheel
hulls over the same vertices, with the same shape qualification.

### Hermes crate clearance

Lowering at the home position put the spreader over the crate rim.
At 400 Hz the crate ended at 15.5 mm instead of its original 6 mm
height. Backing away before the descent avoids the rim. A second
retreat before raising and swivelling keeps the spreader clear of
the crate after pushing it. Both rates ended with the crate at
6.0 mm and moved it more than 21 mm along the apron. The largest
vertical difference during the cycle was 0.98 mm.

### Contact prediction outside the mechanism

Run `node scripts/probe-speculative-contact.mjs --check` to compare
an isolated box and wall with and without a qualifying two-slider
mechanism 500 mm away. The direct hit aims at the centre of the wall.
The graze clears the wall's side before closing the forward gap.
The free-path control moves the wall away. The report retains all
24 cases and their position and velocity samples at 200 and 400 Hz.

With the original world-wide policy, a 0.8 mm forward gap led to a
false contact at 200 Hz, although the graze had 1.44 mm of side
clearance when its forward edge would reach the wall. The wider
window slowed the box from 260 to 162.2 mm/s along X and changed its
path by 3.16 mm over 30 ms. The same effect occurred at a 0.2 mm
gap at both rates.

The adapter now allows the longer speculative contacts only between
loose stock and moving bodies in a connected mechanism with at least
two sliders. Unrelated pairs reject separated contact candidates
beyond 0.1 mm. This takes place before Jolt builds the manifold.
Titan, Cyclone and Hermes still pass their loaded cycles at both
rates. Hermes's largest cross-rate crate height difference in that
cycle fell from 0.98 to 0.12 mm.

The gate checks that the graze and free-path controls follow their
analytic paths, the direct hits rebound at about 26 mm/s, and
changing the distant mechanism's policy preserves the traces within
0.02 mm and 1 mm/s. In bw.11, the native search, face clipping and secondary CCD touch
query all used the scene-wide distance. In a separate
2,400 mm/s direct hit with a parallel wall 1 mm away, the secondary
query delayed the bounce by one step when the distant mechanism
enabled the wider search. See the
[Jolt adapter contract](PHYSICS.md#implementation).

### Checking CCD rebound timing

A box hitting a wall at 2,400 mm/s should rebound at about 240 mm/s
when restitution is 0.1. In the published bw.11 build, a parallel wall
1 mm away caused that rebound to wait an extra step when the search
distance was 2 mm. The second wall carries no impact load.

The bw.12 compatibility builds cap the secondary CCD query at the lesser of the
contact slop and the speculative distance. Two surfaces at the impact
pose still share the rebound through the following discrete solve.
The same rule applies to the patched single-thread scalar and SIMD
modules, each built from its corresponding bw.11 source base. See
the [scalar patch](https://github.com/CrispStrobe/JoltPhysics/commit/278fed6fc0ee7462a37fea2a20ffb44cb368b549)
and the [SIMD patch](https://github.com/CrispStrobe/JoltPhysics/commit/a5e1440a07b80bcaff216ea3a88cfc64d87c5cf9).

```sh
node scripts/probe-ccd-rebound.mjs --check
node scripts/probe-ccd-rebound.mjs --engine /path/to/jolt-physics.wasm-compat.js --check
```

The first command checks the installed engine. The second checks an
explicit engine module. The report includes first- and second-step
velocities for 16 wall impacts at 200 and 400 Hz, plus eight drop trials
with one floor or two equal-height supports and two contact slops.
The wall fixture uses the CAD adapter's 0.1 mm candidate filter to
isolate the native query. The two-support drop checks rebound speed,
height and spin.

The [bw.12 release](https://github.com/CrispStrobe/JoltPhysics.js/releases/tag/bw.12-qualified-20261230)
uses the tested single-thread scalar and SIMD modules from the candidate
`1.1.0-bw.11-ccd.1`. Each retains all 5,702 runtime export names, passes
all 16 wall checks and reproduces all eight drop measurements from
bw.11 exactly. The debug, multithread, external WASM and asm.js modules
are inherited from bw.11.
