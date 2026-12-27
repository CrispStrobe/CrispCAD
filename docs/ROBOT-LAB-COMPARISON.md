# Which CrispCAD improvements apply to Robot Lab?

Checked 2026-12-27 against [CrispWright cc930b032a](https://github.com/CrispStrobe/crispwright/tree/cc930b032a) and CrispCAD a899b394. The two editors in CrispWright (BrickWright) use the same Jolt build, 1.1.0-bw.11, through different adapters.

- **LEGO Robot Lab** reads LDraw files. Its own [physics core](https://github.com/CrispStrobe/crispwright/blob/cc930b032a/overlay/scratch-gui/src/lib/bw-sim/physics/jolt-core.js#L511-L531) already repairs Jolt's small-part inertia fallback. It still loses very small angular steps. This is the first fix to port.
- **CAD robots** load saved projects through the [vendored SDK](https://github.com/CrispStrobe/crispwright/blob/cc930b032a/overlay/scratch-gui/static/cad-sdk/manifest.json) at 9040910e. That SDK predates the [inertia repair](../packages/physics/src/native-inertia.ts). Updating it and regenerating the 22 bundled projects are separate tasks. Neither change reaches the LEGO physics core.

## LEGO inertia audit

I loaded the [standard catalogue](https://github.com/CrispStrobe/crispwright/blob/cc930b032a/overlay/scratch-gui/src/lib/bw-sim/model/library-models.js) with `prepareModel` and `createPhysicsCore`, once per distinct file. All 147 files initialized. Multiple programs can use the same model. Experimental models, mats and running the included programs were outside this test.

For each dynamic body I reconstructed the full local tensor from Jolt's inverse principal moments and inertia rotation immediately after creation and again just before adding the body to the world. The reference was the collider tensor scaled to the initial solver mass. The error was the Frobenius norm of the difference divided by the norm of the reference. Then I checked `bodyDynamics` after constraint setup.

| Stage | Dynamic bodies | Distinct files |
| --- | ---: | ---: |
| Measured | 984 | 147 |
| Jolt substituted the inertia of a sphere with 1 m radius | 297 | 90 |
| Robot Lab repaired the substitution | 297 | 90 |
| Intentional inertia adjustments recorded after setup | 278 | 68 |
| Solver mass raised above configured mass | 194 | 45 |

The largest relative error before subsequent tuning was 0.149 parts per million among the repaired bodies and 0.441 ppm across all 984. These measurements establish agreement with the simulated colliders. Physical LEGO parts may have different mass distributions.

The stages overlap. Of the 278 adjusted tensors, 125 had already been repaired. For 226 of the 278, the final tensor norm was at least 10 times the reference, and for 38 it was at least 100 times. For example, `vectorsum.ldr` body b6 went from 0.5 g configured to 20 g solver mass with a tensor norm ratio of 3,964. This ratio alone cannot predict acceleration about a particular shaft or the effect of a motor rotor. The [gear floors](https://github.com/CrispStrobe/crispwright/blob/cc930b032a/overlay/scratch-gui/src/lib/bw-sim/physics/jolt-core.js#L1002-L1058) limit slip and help a driven arm stall at a stop. They raise the principal moments to at least 0.00003 kg·m² and mass to at least 20 g on applicable gears, with gravity compensation.

**Recommendation.** Keep the existing repair. Verify the full tensor and mass before numerical adjustments, reject invalid readbacks and expose the existing repair and adjustment flags separately in the inspector. Use the gearbox (4 repairs, 7 adjusted tensors), excavator (15, 18) and Vector Sum (5, 7) for changes to the floors. Require both unloaded acceleration and loaded stall, slip and reversal checks before changing them.

## The angular step bug is reproducible in LEGO physics

The [session](https://github.com/CrispStrobe/crispwright/blob/cc930b032a/overlay/scratch-gui/src/lib/bw-sim/sim-session.js) passes the core a 5 ms step, or 200 Hz. I ran a 10 mm cube of 1.05 g on a centred, undamped hinge in zero gravity for one second. Its expected moment was 1.75 × 10⁻⁸ kg·m². The solver returned 1.750000035 × 10⁻⁸. Despite that correct inertia, at 0.005°/s the reported speed was 0.005°/s and both body orientation and joint angle stayed fixed.

| Command (°/s) | Stock at 200 Hz | Stock at 400 Hz | Stock at 800 Hz | Stock at 1,600 Hz | With correction at all four rates |
| ---: | ---: | ---: | ---: | ---: | ---: |
| −0.005 | 0° | 0° | 0° | 0° | −0.005° |
| 0 | 0° | 0° | 0° | 0° | 0° |
| 0.005 | 0° | 0° | 0° | 0° | 0.005° |
| 0.010 | 0° | 0° | 0° | 0° | 0.010° |
| 0.012 | 0.012° | 0° | 0° | 0° | 0.012° |
| 0.050 | 0.050° | 0.050° | 0.050° | 0° | 0.050° |
| 1 | 1° | 1° | 1° | 1° | 1° |

Values are final joint angles rounded to 0.001°. Higher solver rates make the increment smaller. At 200 Hz, one microradian per step corresponds to about 0.01146°/s. A temporary in-memory test of the [CrispCAD correction](../packages/physics/src/world.ts) restored all 16 stalled runs. The other 12 were unchanged. Maximum corrected travel error across 28 runs was below 0.000004°. This isolated rig establishes a core bug. Its impact on particular student programs is unmeasured.

**Port with safeguards.** Only integrate if the solved angular increment is tiny and Jolt left every quaternion component unchanged. Preserve the solved centre of mass on offset compound bodies. Include the correction in the admitted simulation step, before reading sensors or recording measurements. Test positive and negative creep, stationary holds, oblique axes, hard stops, sleeping, geared loads, worker retries and replay. Keep the hub and VM clock at 5 ms even for finer physics comparisons.

### Follow-up tests with an initial rotation

The first correction passed on a shaft starting at the identity rotation. On a tilted shaft the four components can each change by less than one float increment. Rounding after every step can lose the entire motion or amplify it. These are one-second Robot Lab runs at 0.005°/s, with quaternions in x, y, z, w order.

| Initial orientation | Rate | Rounded each step | Unrounded orientation carried forward |
| --- | ---: | ---: | ---: |
| Identity | 1,600 Hz | 0.005000° | 0.005000° |
| Quarter turn about Y | 200 Hz | 0.004829° | 0.005000° |
| Quarter turn about Y | 1,600 Hz | 0.007667° | 0.005000° |
| (0.5, 0.5, 0.5, 0.5) | 200 Hz | 0.005464° | 0.005000° |
| (0.5, 0.5, 0.5, 0.5) | 1,600 Hz | 0° | 0.005000° |

CrispCAD's [slow rotation option](MECHANICAL-REVIEW.md#very-slow-rotation) and the Robot Lab draft now carry forward the unrounded orientation only while the native pose agrees. The Robot Lab worker saves it with the other checkpoint state. A regression test rolls back to the first step, when the native pose has yet to change, and verifies that the second step produces the identical rotation after retry.

## CAD projects in the same application

I read the `brickwright/cad.json` member from every project in the [CAD robots manifest](https://github.com/CrispStrobe/crispwright/blob/cc930b032a/overlay/scratch-gui/static/cad-robots/manifest.json). For each one I evaluated the saved solids, combined fixed members, omitted static groups, and replayed the old unscaled native mass transfer and the new checked transfer. This was a numerical replay with the local geometry kernel, separate from a browser run of the pinned SDK.

| Check | Result |
| --- | --- |
| Old transfer on bundled geometry | 36 of 91 dynamic bodies in 18 of 22 projects received the spherical substitute |
| Checked transfer on the same tensors | All 91 passed, maximum tensor error below 0.372 ppm |
| Rest overlaps above 0.1 mm³ | 65 pairs in 20 bundled projects, zero in the 22 [redesigned assemblies](ROBOT-REDESIGN.md) |
| Project interfaces | All 22 retained the same controlled joint IDs, ports and kinds. All 22 changed CAD Script sources. |

Compare the 36 with the [29 of 91](ROBOT-REDESIGN.md#dynamic-inertia-across-the-catalogue) measured on redesigned geometry without conditioning. The inputs differ. Geometry changes alone therefore leave a solver bug. Matching ports and a clean rest pose also leave joint travel, loads, timing and full-cycle contact to check.

**Upgrade in two steps.** Follow the [SDK handoff](CRISPCAD-CONVERGENCE.md#handoff-state-and-next-tasks-2026-12-08-state-updated-2026-12-09) including document 110 compatibility (the current pin supports 109). Exercise the old projects against the new runtime first. Then stage the regenerated catalogue with `scripts/generate-cad-robot-projects.mjs --out DIR` in CrispWright. Check original programs, widget defaults and manual commands, UNO wiring, motor directions and the full Quasar feed and press cycle with `scripts/verify-cad-robot-projects.mjs` and the built-project verifier. Preserve saved user projects and revisions.

## Other changes worth carrying over

| CrispCAD work | Recommendation for LEGO Robot Lab |
| --- | --- |
| [Loaded cycles and rate comparisons](ENGINEERING.md), effort direction, signed work and independent torque predictions | **High value.** Reuse Robot Lab's `jointDynamics` and [completed-step work and phase](https://github.com/CrispStrobe/crispwright/blob/cc930b032a/overlay/scratch-gui/src/lib/bw-sim/measurements/precision.js). Compare matching time windows at 200 and 400 Hz with identical input timing. Check effort signs above a noise floor, peak load, integrated work, anchor drift and gear phase. Include deliberately failing controls. Compare the change in angular momentum with torque × time and a static lever against weight × arm. |
| Ramped loads, target continuity, servo response, spring stiffness, speed clipping and iteration limits | Use smooth starts where the program requests them. Preserve intentional steps and stalls. Keep LEGO's DC motor, rotor, battery and native shock models. Check clipping and solver override ranges before native calls. The existing LEGO slider spring already uses stiffness and damping. |
| Coaxial reductions and planetary contacts | Use angular ratios for ideal shared shafts. Retain the LEGO pitch contact model for meshing teeth and separate chain constraints. Its compiler already has whole-body and individual-part contact filters. Orbit Mixer compiles to one gear pair, a different topology from the [repeated planet contacts](MECHANICAL-REVIEW.md#planetary-preset-contacts) in the CAD preset. Test the actual gear connections before disabling any contact. |
| [Clearance sweeps, prescribed paths and solved poses](MECHANICAL-REVIEW.md) | Check attachment travel against real stops and nearby links. Exempt intentional pin fits, bearings and tooth contact at the part level. Report the first failing pose and any unresolved interval. Use separate checks for soft belts, tyres, payloads and ground. |
| Centred lift guides, revised contact surfaces, hull conditioning and convex splitting | Check paired supports and load paths on cranes and lifts. Run contact and slip tests on proxies. The CAD partitioner helps custom solids. Robot Lab uses authored LEGO colliders and already has containment tests. |
| [CAD Script assemblies, variants and manufacturing](ENGINEERING.md) | Use the CLI for custom mounts, printable adapters, tolerance coupons, hardware lists and exploded instructions. Keep part IDs, connections and programs in the LEGO model. A compiled CAD solid alone lacks that information. |
| [Studio](STUDIO.md), clash views, trajectory plots, APNG and catalogue previews | Generate previews from evaluated geometry and real poses. Carry collision highlights, plots and replay into the live WebGL viewer. Keep CPU rendering, print kits and archive handling in offline tools or the CAD editor. |

For a useful first regression set, run the signed creep probe, a loaded gear against a stop, a slipping excavator turntable and an offset crane lift. The existing Robot Lab physics core, gear trains, effort inspection, rotor inertia, chain and native rotor state/effort tests passed locally (47 tests). No BrickWright source or bundled project was changed in this comparison.
