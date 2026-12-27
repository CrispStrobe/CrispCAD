# Scripted assemblies and engineering review

![Ten scripted mechanisms, including exploded views of the enclosure and lens cell](images/engineering.jpg)

Start in the repository root with Node 22.18 or newer. After a fresh checkout run `npm ci` and `npm run build:packages`. Try the reducer first. Choose new output paths on each run.

```sh
cli=apps/cli/crispcad.mjs
src=examples/engineering
node "$cli" build "$src/planetary.cadcode" /tmp/reducer.bcad --set face=7
node "$cli" validate /tmp/reducer.bcad --mechanical
node "$cli" simulate /tmp/reducer.bcad --scenario reduce --cache /tmp/gear-cache
node "$cli" animate /tmp/reducer.bcad /tmp/reducer-frames --joint input --range 0,120 --frames 36
node "$cli" animate "$src/lift.cadcode" /tmp/lift-frames --scenario raise --frames 15
node "$cli" render "$src/engine.cadcode" /tmp/engine.png --studio --transparent block --perspective
node "$cli" explode "$src/lens.cadcode" /tmp/cell.png --size 768
node "$cli" variants "$src/enclosure.cadcode" --vary wall=1.6,2,2.4 --vary latch=0,1 --mechanical
node "$cli" manufacture "$src/enclosure.cadcode" --printer prusa-mini --min-wall 0.8
node "$cli" export "$src/enclosure.cadcode" --kit --out /tmp/enclosure.zip
```

The variants command includes a deliberate failure. The extended latch clears the walls at rest but catches during straight insertion. An extended latch would need flexibility or another installation route. Read the JSON `issues` and `measurements.sequence` to see which part obstructed it. The default has shorter guide tabs, four insert bosses and a ledge under the display.

Each new command returns JSON. The exit status is 0 for a pass, 1 for an input or execution error and 2 for a failed check. A warning can leave a review inconclusive. Require both `passed` and `conclusive` for a kinematic sweep. Scenario clearance reports sampled poses only. Inspect the warnings even when both are true. Use `--locale de` for German diagnostics. Codes and option names remain stable.

## Author a model

A plain file with `param`, `let` and `return` builds one [CAD Script](CODE-MODE.md) part. The assembly form is JSON around those same programs. Save this example as `wheel.cadcode`.

```json
{
  "format": "crispcad-assembly/1",
  "parameters": {"diameter": 24, "pin": 5, "play": 0.25},
  "functions": {"hub(d)": "@washer($d,pin+2*play,6)"},
  "parts": {
    "spindle": {
      "shape": "@shaft(pin,10)", "static": true, "material": "steel",
      "frames": {"seat": {"point": [0,0,2], "axis": [0,0,1]}}
    },
    "wheel": {"shape": "@hub(diameter)", "at": "spindle.seat", "color": "#e99532"}
  },
  "joints": {
    "axle": {"kind": "hinge", "a": "spindle", "b": "wheel", "at": "spindle.seat", "port": "A"}
  },
  "simulation": {"ground": false},
  "assert": [
    {"expression": "play>0 && diameter>pin+2*play"},
    {"connected": "wheel"}, {"a": "wheel", "b": "spindle", "clearance": 0.2}
  ],
  "scenarios": {
    "spin": {"phases": [{"seconds": 0.5, "motors": {"A": {"speed": 90, "effort": 0.1}}, "expect": {"axle": [40,50]}}]}
  }
}
```

- A part supplies a shape expression or a complete `source` program. Scalar parameters are injected into each part. Expressions can drive dimensions, positions, Euler rotations, frame vectors, joint limits and gear ratios. Use `--set pin=4` on source files. Repeat `--vary` for a Cartesian product of at most 128 combinations. Each variant builds independently and records its issues. Use `--dry-run` with build for a preflight.
- Declare referenced parts first. A frame belongs to the part, with a local point and axis. Every part starts with an `origin` frame at zero pointing along +Z. Position the rotated part's local `origin` vector at the requested world point or named frame, then apply a world `offset`. The point places the part. Set its orientation separately with `rotation` in degrees. A joint uses the frame's axis unless an explicit world axis overrides it.
- A joint connects parts `a` and `b`. Use `fixed`, `hinge`, `slider` or `pivot`. Hinge limits are in degrees and slider travel is in mm. The optional `mesh` names a second hinge and its signed speed relative to the first. Locate bevel gear anchors on their respective pitch planes. The physics adapter computes the contact from these planes and the axes. Parallel spur gears use the existing automatic pitch point. For springs, drives and simulation settings use the existing project fields and units.
- Use `material`, `density` in kg/m³, `friction`, `static`, `name` and `color` for part properties. A program must produce a positive closed solid. Inward shells around cavities are counted separately. List intentional disconnected sets such as bearing balls in `allowMultiple`. Additional assertions can check an expression, clearance, connectivity or sampled wall thickness with `{"body":"wheel","minWall":1.2}`. Diagnostics refer to the expanded part script with parameter declarations. The compiler gives line and column. Kernel diagnostics identify the root operation when a deeper call cannot be isolated.
- The assembly limit is 256 parts. The mechanical review handles up to 64. Use `"use":["drivetrain.cadlib"]` for a relative JSON file containing function signatures and expressions, as in [the examples](../examples/engineering/drivetrain.cadlib). The CLI resolves up to 16 libraries within the source directory including symlink checks. Calls use `@name(...)` and substitute parenthesized scalar arguments for `$formal` tokens. Templates cannot recurse. Per part, expansion stops at 256 invocations or 24 levels. The usual compiler limits still apply. No JavaScript runs from the source.

### Standard parts

See [the exact expressions](../apps/cli/library.mjs). Most solids start at Z = 0 and extend up. Diameters, lengths, gear module and pitch are in mm.

| Family | Calls |
| --- | --- |
| General | `@shaft(d,h)`, `@washer(od,id,h)`, `@hingeLeaf(od,bore,h,width,thickness)` |
| Fasteners | `@socketHead(d,length,head,height)` with a smooth shank, `@threadedScrew(d,pitch,length,head,height)`, `@hexNut(flats,id,h)`, `@insert(od,id,h)` |
| Bearing components | `@bearingOuter(od,id,h)`, `@bearingInner(od,id,h)`, `@bearingBalls(od,id,h,count)` |
| Drive | `@spur(module,teeth,h,bore,play)`, `@ring(module,teeth,h,rim,play)`, `@pulley(od,bore,h,lip)`, `@coupler(od,d1,d2,h)` |
| Through-cut tools | `@boltCircle(count,pcd,d,h)`, `@mountGrid(nx,ny,dx,dy,d,h)` |

These are dimensional models. Check purchased parts against their drawings. The bearing model has simplified races. The nut and insert have smooth bores.

### Projects and revisions

Build writes editable code nodes and joints to a new project using existing document fields. Each part retains expanded source. Keep the assembly source and libraries for changes across parts. In the editor, Code opens the individual program. Open the entire project to keep its joints. Assembly templates, global edits and batch processing currently live in the CLI.

For named paths, scenarios, gauges or checks, build also writes `project.bcad.review.json`. Its digest ties those inputs to the project. After editing a project, supply updated `--checks`, `--gauges` or a scenario JSON file explicitly, or rebuild from updated assembly source into a new path. Ordinary rendering ignores stale review settings. Reviews read the head of portable histories without appending revisions. Commands refuse to overwrite outputs.

## Motion and manufacturing

[Mechanical review](MECHANICAL-REVIEW.md) covers joint travel, adaptive clearance, hard stops, axis fit and engagement, tool access, straight insertion, mass, stability with loads and constraint rank. In a separate check, `simulate` runs Jolt at 200 Hz by default for up to 60 seconds and 100 phases. [Finer steps and convergence checks](MECHANICAL-REVIEW.md#check-sensitivity-to-the-time-step) share the same 12,000-step limit per run. Use a named scenario or a JSON file with `phases`. Motor keys are joint IDs or ports. Hinge speed is degrees/s, hinge `angle` a servo target in degrees, slider speed mm/s. Effort limits are N·m or N. Motors continue until replaced, braked with `"stop"` or released with `"coast"`. Hinge travel is unwrapped from the initial pose. A probe such as `{"height":{"body":"platform","axis":"z"}}` tracks the chosen coordinate of the part origin or a material point set by a rest-world `point` or part-local `localPoint`. Expectations are inclusive ranges at each phase end. The trace also records samples every 0.1 s within a phase. For coupled gears, the optional scenario field `gearIterations` sets 1 to 255 velocity iterations. Higher values cost solver time. The reducer uses 240 and checks all three planet angles as well as input and output.

Use `--cache directory` to reuse convex candidates. Flat extrusions can use a convex partition of a triangulated cap. Translated copies with the same normalized mesh reuse their partition. Every run qualifies candidates against the current solid by CSG. Serialized proof data cannot authorize a collider. `--analytic` opts into smooth cylinders and capsules for qualifying axis-aligned solid meshes. It still requires the certified compound and reports the extra volume. Bores and cutouts generally require the compound. The collision report lists the prepared hull budget, independent of smooth substitution.

[Studio rendering](STUDIO.md) supports sections, translucent housings, exploded views and perspective. Animation writes numbered PNGs, a looping animated PNG named `motion.png` and `frames.json`. One frame of reference covers the full travel. Choose either a planned joint range or a simulated scenario. Only the latter solves closed linkages. `--fps` controls playback, independent of simulation time. For a negative lower limit use `--range=-30,30`.

Manufacturing checks the six axis orientations, sampled wall thickness, unsupported and bridged regions, sealed cavities, loose shells, tip risk and bed fit. Set `--printer`, `--nozzle`, `--max-overhang`, `--max-bridge`, `--min-wall` and `--spacing` as needed. The selected orientation prefers stable contact. Rectangular projected envelopes can turn 90° and spill onto additional plates. The printer selects the bed envelope. Filament and time use the existing PLA estimate calibrated on an A1, excluding support material. Slice before relying on the estimates.

A gauge tests a cylinder from a world point along the axis for a given depth. The smaller cylinder must enter and the larger must encounter material. See the [insert and screw checks](../examples/engineering/enclosure.cadcode). They check geometry and cannot predict thermal insertion, shrinkage or thread strength.

Kit export includes the plate and individual STLs, selected code sources where available, credits, the print report, project BOM, assembly text and PDF. `--objects` restricts manufactured parts. The booklet and BOM describe the complete assembly. Without saved steps, the booklet uses model order and needs human review. Review warnings before printing. Kit export can write diagnostic files even when a wall or gauge fails. A part without an eligible bed orientation blocks the kit.

### Verify motion between endpoints

Run `node apps/cli/crispcad.mjs simulate examples/engineering/arm.cadcode --scenario cycle --plot /tmp/reach.svg` for a complete out-and-back test. The arm, engine, printer, lift and derailleur also support `clearance --scenario cycle`. See [the cycle guide](MECHANICAL-REVIEW.md#check-a-complete-cycle) for trace frequency, interval checks, solver settings, mesh sampling and an example of a Z drive losing position.

## Repeat the benchmark

```sh
node scripts/review-mechanisms.mjs --out /tmp/mechanisms --paths --simulate --cache /tmp/gear-cache
```

Append one or more names to select cases. Use `--paths` for the [prescribed motion tests](MECHANICAL-REVIEW.md#prescribed-motion-paths). Use `--simulate` for all scenarios or `--scenario name` to run a single named scenario. It runs serially, checks every pair at rest including jointed neighbours, evaluates the authored checks, and writes projects, previews and `review.json`. With `--simulate` it also writes one SVG plot per scenario. The two assemblies without motor scenarios exercise fit and installation. Eight scenarios test short motions, five longer cycles check travel and mesh clearance, and five [loaded scenarios](#loaded-motion) check motor effort and response. All five also have a [payload scenario](#checking-motion-against-geometry) that checks two solver rates and independent equations.

| Source | Exercise | Scope |
| --- | --- | --- |
| planetary | `reduce`, 18/18/54 teeth, three planets | Ideal 4:1 reduction with a turning carrier |
| arm | `reach`, six serial hinge motors | Coordinated travel with a rigid gripper |
| engine | `turn`, four slider cranks | Opposed piston travel on one crankshaft |
| differential | `split`, rotating cage | Opposite side-gear motion using tapered spur profiles |
| lift | `raise`, crossed arms and two sliders | Closed linkage, measured platform height |
| clock | `wind`, compound train | Two ratios and a sprung anchor, no timekeeping test |
| enclosure | Insertion, driver access, gauges and packing | Rigid tab test, no flex model |
| lens | Matched threads, lens and cell | Thread extraction at 2 mm per revolution |
| printer | `traverse`, X and Y drives | Belt geometry is illustrative |
| derailleur | `shift`, parallelogram and tension spring | Linked travel without chain contact |

These are mechanism benchmarks. Some pivots and mounts are idealized. Static supports, passive axes and redundant loop constraints can produce warnings. The lift, engine, derailleur and reducer disable internal contact for their constrained motion tests. Rest checks and short scenarios do not certify full-travel clearance, durability or fabrication.

## Findings from the first run

| Observation | Change and remaining limits |
| --- | --- |
| The first clock train intersected at rest. | Corrected the compound wheel phase. A rest check now includes the gears even if a joint would normally exclude contact. The short drive checks the gear ratio only. |
| A crossed-axis differential drove its carrier backwards. | The physics adapter had omitted the pitch point required for crossed shafts. The revised differential moved its carrier 9.61° with side gears at +4.78° and −4.39° relative to the cage. A translated test rig guards against silently using the world origin. Skew gear contact remains an estimate based on shaft spacing and ratio. |
| The reducer could pass an output check with one planet off by several degrees. After the inertia correction the sun turned 45° with the carrier stationary. | The sun and carrier share a shaft line. A pitch point between their centres cannot represent this reduction. The solver now couples [coaxial fixed bearings](MECHANICAL-REVIEW.md#read-the-result) by angular speed. The carrier reached 11.25000° and all three planets turned −33.75002° relative to it. The largest ratio error across all steps was 0.0000094° against a new 0.001° limit. |
| Repeated extrusions used many hulls and repeated partition work. | The CLI reuses translated candidates and reports certificate errors and remaining capacity. The inline four still requires 2,819 of 4,096 hulls. Larger assemblies can exceed this budget. |
| A shell count treated sealed pockets as detached solids. | Check signed volumes to distinguish inward shells. Manufacturing warns about trapped volumes. Open the pocket or design for the intended process. |
| A rigid lid could fit yet block during insertion. | Keep the obstructed variant as a negative example. At 1.6, 2 and 2.4 mm walls, the guide tabs passed and the extended latch failed. The preferred print orientation now avoids balancing the lid on its thin edge. Tray and lid still have support warnings. |
| Kit creation failed when the document had no building steps. | Generate steps on a temporary copy. Check the sequence before sharing instructions with a builder. |
| Automatically framing each pose can change camera scale as the mechanism moves. | Frame the union of the whole path and preserve the original pose for each transform. The lift platform origin moved from 66 to 75.43 mm in the simulated test. |

The robot catalog has a [separate engineering log](ROBOT-REDESIGN.md). The studio render of Atlas uses the editor's equipment meshes and wire paths. The two small overlaps in its purchased motor meshes remain visible to the geometry review.

## Motion review after the first pass

An endpoint can hide a fault between readings. The next batch exercised five complete paths, including reversals, with the original CAD meshes placed at solved poses. The tests include directly connected pairs. Each cycle has a 0.06 mm limit on anchor drift. A passing result means no configured threshold was exceeded at the sampled times.

| Model | What the longer test found | Revised check | Peak drift | Poses checked |
| --- | --- | --- | ---: | ---: |
| Six-axis arm | During reversal the upper and lower links overlapped by up to 6.35 mm³. With tighter joint solves the tool still cut into the wrist. | Replaced the butt joint with a clevis, pin and bored tool mount. Check six driven axes outward and back. | 0.0246 mm | 29 |
| Derailleur | The inner pin drifted 0.090 mm during instantaneous reversal. The final position looked correct. | Ramp the velocity command at 400°/s², solve with 240 joint iterations and check the return and tensioner travel. | 0.0130 mm | 53 |
| Inline four | The second rod briefly overlapped the crank by 0.0023 mm³ with the default iteration count. | A tighter solve carries the crank through 360°. Check all four pistons at the opposing stroke and again at the end. | 0.0132 mm | 42 |
| Scissor lift | The initial return left the platform about 1.1 mm below its starting height. | Check both end blocks and the platform throughout the stroke. It returns to 66.08 mm from a 66 mm start. | 0.0076 mm | 45 |
| Printer | The unpowered Z bed dropped 20 mm while the X and Y motors met their targets. | Hold the Z axis with a finite force limit and require its position to stay within ±0.05 mm on both legs. | 0.0017 mm | 53 |

The five cycles cover 1,288 solver readings and 222 poses for geometric checks. Each position check uses the body's actual solved rotation and translation. Mesh sampling is every 25 ms except for the inline four at 50 ms, plus phase endpoints. The [motion review guide](MECHANICAL-REVIEW.md#check-a-complete-cycle) describes increasing resolution, inspecting failures and reproducing the printer fault.

## Path review after the cycle tests

The next five studies use the [path commands](MECHANICAL-REVIEW.md#prescribed-motion-paths). Run just this batch with the following command.

```sh
node scripts/review-mechanisms.mjs --paths --out /tmp/paths clock differential enclosure lens planetary
```

| Path | Poses | Exercise |
| --- | ---: | --- |
| `clock / index` | 49 | Advance the escape wheel 24° while swinging the anchor through −3° and +3°. Check a minimum 0.02 mm gap. |
| `differential / corner` | 24 | Turn the cage 60° and drive the two side gears ±18° in the cage frame. |
| `enclosure / install` | 25 | Lower the lid 24 mm, then lower the screen 42 mm. |
| `lens / remove` | 48 | Unscrew the ring 4½ turns at 2 mm per turn, lifting it 9 mm. |
| `planetary / mesh` | 20 | Advance the carrier one ring tooth pitch. The input travels 26⅔° and each planet turns −20° on its pin. |

The initial clock test held the anchor still. Nine intervals missed a tooth clipping a pallet. With 29 intervals the overlap measured 0.001284 mm³ at sample 17, with 4.22° of input rotation. Replaying that exact input with a coordinated anchor swing clears the pallet. The prescribed path checks geometry. It cannot establish that the spring will produce this timing under load.

The [regressions](../tests/motion-path.test.ts) preserve that blocked pose and exercise two other failure cases. A rigid latch can fit at rest while snagging the wall during assembly. A reversed thread can look correct at half turns because the opposing rotations coincide. Checking the quarter turn with equal axial travel exposes the wrong hand.

The [adaptive interval check](MECHANICAL-REVIEW.md#between-path-samples) also found the other pallet clipping a tooth at 1.65° on the original nine intervals. Run `node scripts/review-mechanisms.mjs --adaptive` to include checks between poses for all five paths. The [blocked poses](MECHANICAL-REVIEW.md#inspect-a-blocked-pose) include reproducible failure cases and close-ups of the intersecting material.

## Loaded motion

Run `node scripts/review-mechanisms.mjs --scenario loaded --out /tmp/load-review` for the five tests below. The scenario filter selects every example with the named scenario. An explicitly selected example must contain it. The output includes projects, review settings, images, plots and a JSON report. See the [force, actuator and settling fields](MECHANICAL-REVIEW.md#loads-motor-limits-and-settling) for units and assumptions.

| Assembly | Applied load | Measured response |
| --- | --- | --- |
| Arm | Downward force at a jaw point, 0.15 N during approach and 0.30 N while holding | At 400 Hz the peak shoulder torque during hold is 0.0667 N·m. Maximum anchor drift is 0.00018 mm. |
| Derailleur | 0.12 N at the jockey wheel, followed by release | The cage reached 8.21° under load and returned within 0.01° of zero. |
| Inline four | 2 N opposing the second piston on the rising stroke | The crank advanced 180.00° and the piston rose 14.00 mm. The motor delivered about 0.028 J. |
| Lift | 1 N down on the platform, increased to 2 N at the top | The platform reached 78.784 mm. The largest anchor error was 0.01151 mm. |
| Printer | 4 N during travel, 8 N while holding | The bed held within 0.01 mm of the 5 mm target at about 9.03 N including bed weight. |

The five runs covered 1,735 readings and 73 sampled mesh checks. The loads are test inputs. Equipment ratings require separate validation. The arm and lift show why the motion profile and solver settings matter. Keep the 0.06 mm anchor check active when changing either.

### Failures found during load testing

- An angle command updated velocity only at the phase boundary. A 15° target reached roughly 90° after half a second on a free hinge. Feedback now uses the measured angle every solver tick and follows it through a wrap.
- A six-axis chain requested 320 solver iterations. Reading back the live constraint showed 64. The solver stores the override in eight bits. Automatic tuning now respects a supplied iteration count and caps its own choice at 255.
- The previous spring impulse approximation reduced effective stiffness under sustained load. The derailleur deflected 21.83°. Using the native passive spring constraint gave 8.20°, consistent with 0.05 N·m/rad and the loaded lever arm.
- An off-centre 2 N load on a small calibration beam produced 0.183 N·m instead of the expected 0.200 N·m. The estimated free angular speed reached 120% of the solver cap. The run now fails that check. At 0.2 N the same lever measured 0.020 N·m.
- The old lift exceeded its drift limit under the higher load. Its new paired supports pass the same input (exit 0). The printer’s 3 N drive still cannot hold the loaded bed (exit 2).

```sh
src=examples/engineering
node apps/cli/crispcad.mjs simulate "$src/lift.cadcode" --scenario "$src/controls/lift-high-force.json"
node apps/cli/crispcad.mjs simulate "$src/printer.cadcode" --scenario "$src/failures/printer-weak-drive.json"
```

## Lift time step study

The original sliding blocks each sat 11 mm to one side of the guide. After [correcting inertia](#wrist-inertia) the loaded lift had 0.824 mm of joint drift and mesh interference. In the 800 Hz payload run, drift reached 0.180 mm and drive force peaked at 10.24 N. All four lift scenarios failed. The new `@slide()` supports each pin between two blocks at ±11 mm. This centres the moving mass on the guide and keeps the original travel and loads. All four cases pass. In the payload run the peak anchor error fell to 0.00218 mm or less.

The original [high force case](../examples/engineering/controls/lift-high-force.json) puts 5 N on the platform during travel and 8 N during the hold. It keeps the same 240 joint iterations and 0.060 mm drift limit at every rate. With the original supports the reported drift at 200 Hz was 0.143 mm. All four rates now pass the drift check. Two questions remain. Does the computed motion follow the linkage geometry? Is the reported peak force stable enough to use?

| Solver rate | Peak joint drift (mm) | Largest height error from link geometry (mm) | Peak drive force (N) |
| ---: | ---: | ---: | ---: |
| 200 Hz | 0.03795 | 0.04511 | 8.17 |
| 400 Hz | 0.01079 | 0.01411 | 9.67 |
| 800 Hz | 0.00345 | 0.00456 | 12.65 |
| 1,600 Hz | 0.00123 | 0.00171 | 18.62 |

Each link spans 80 mm between pins. At slider travel `x` the ideal horizontal span is `64 + x` mm. Adding the two end offsets gives the predicted height `18 + sqrt(80² − (64 + x)²)` mm. The table uses the **measured** bottom slider travel at every solver step, so the geometric error excludes failure to reach the commanded position. At the requested −12 mm travel the ideal platform height is 78.795 mm.

The height histories at 800 and 1,600 Hz differ by at most 0.0201 mm. Peak drive force still differs by 5.97 N. The initial position command requests a step from rest to −144 mm/s. At the finer rate the solver has half as much time to supply the initial impulse. The [abrupt start regression](../examples/engineering/failures/lift-step.json) checks the two runs together and fails the peak force comparison.

The [lift's payload scenario](../examples/engineering/lift.cadcode) uses a 0.25 s smooth position ramp in each direction and allows 0.70 s per stroke. It retains the 5 N and 8 N forces, 25 N drive limit, iteration count and drift threshold. With midpoint control, the 800 and 1,600 Hz runs agree within 0.0123 mm on height and 0.0079 mm on slider travel. The peak forces are 7.357 and 7.352 N. The worst height error from link geometry falls from 0.00267 to 0.00070 mm as the rate doubles. These results apply to the model's rigid joints and scripted motion. They do not establish a safe payload.

### Replay the lift

The first command runs both rates and checks convergence. The second deliberately exits with status 2. The loop reproduces the four individual measurements. All four individual runs should exit 0. Use a fresh directory for plots.

```sh
cli=apps/cli/crispcad.mjs
src=examples/engineering
out=$(mktemp -d)
node "$cli" simulate "$src/lift.cadcode" --scenario payload --plot "$out/payload.svg" --trace-every 1 > "$out/payload.json"
node "$cli" simulate "$src/lift.cadcode" --scenario "$src/failures/lift-step.json" --plot "$out/step.svg"
for hz in 200 400 800 1600
do
  node "$cli" simulate "$src/lift.cadcode" --scenario "$src/controls/lift-high-force.json" --solver-hz "$hz" --trace-every 1 > "$out/$hz.json"
done
```

To reproduce the geometric error for one run from a full trace, use the following command.

```sh
node -e 'const r = require(process.argv[1])
const errors = r.trace.map(({values:v}) => Math.abs(v.height - 18 - Math.sqrt(80**2 - (64 + v.slideshoe)**2)))
console.log(Math.max(...errors))' "$out/800.json"
```

See [time step sensitivity](MECHANICAL-REVIEW.md#check-sensitivity-to-the-time-step) for configuration and limits.

## Checking motion against geometry

Run the five `payload` scenarios to test geometry, motion, effort, settling and sensitivity to the time step. Each runs in two fresh physics worlds and checks the original meshes at sampled poses. The [equations](MECHANICAL-REVIEW.md#check-motion-against-an-equation) use measured travel as input. They can detect geometric errors even if both solvers agree.

```sh
out=$(mktemp -d)
node scripts/review-mechanisms.mjs --scenario payload --cache "$out/cache" --out "$out/results"
```

| Model | Independent check |
| --- | --- |
| [Arm](../examples/engineering/arm.cadcode) | Predict tool pivot height from the three pitch angles, the shoulder height and the 74, 65 and 37 mm reaches. The load transfers to both jaws over 50 ms. |
| [Derailleur](../examples/engineering/derailleur.cadcode) | Check parallel motion of the two links and predict the jockey wheel's X coordinate from the 40 mm link and 65 mm cage. The wheel takes 0.12 N over 50 ms and releases over the same interval. |
| [Engine](../examples/engineering/engine.cadcode) | For all four pistons, project the 7 mm crank throw onto the cylinder axis and add the vertical projection of the 42 mm connecting rod. The outer pair starts at the top and the inner pair at the bottom. |
| [Lift](../examples/engineering/lift.cadcode) | Compare the platform height with the [80 mm link calculation](#lift-time-step-study) during the whole stroke. |
| [Printer](../examples/engineering/printer.cadcode) | Move the head, gantry and bed together. Compare a nozzle point and one corner of the bed with their expected world coordinates from the slide positions. This detects drift away from the guide axes. |

### What changed after comparing rates

- Before correcting the wrist inertia, the arm reached its target with a 0.55 s ramp, but the yaw motor's peak torque during the hold differed by 0.00358 N·m between rates. Raising the joint iteration count from 240 to 255 left a difference of 0.00249 N·m. The new cycle uses the original 240 iterations and a 0.80 s ramp with 1.25 s per stroke. The largest yaw peak difference across the three phases is now 0.0000672 N·m, below the unchanged 0.002 N·m threshold. This result applies to the slower reach. The [rapid cycle](#rapid-arm-cycle) below revisits the faster motion with a steel turret.
- The printer's original `loaded` case went from a 6.28 N startup peak at 200 Hz to 10.05 N at 800 Hz and reached its 15 N cap at 1,600 Hz. In the new run the Z drive uses a 0.25 s ramp. Its highest force occurs while holding the 8 N load, at about 9.03 N including gravity.
- The X controller used the end target for the entire step. A 24 mm move gave a 0.1084 mm difference at 400 and 800 Hz. Sampling smooth targets at the midpoint and integrating the proportional response reduced this difference to 0.00051 mm with the same commands.
- The engine's original 180°/s speed step exceeded its 0.03 N·m test limit at 400 Hz. The new drive accelerates and decelerates at 1,800°/s². With mean speeds and the corrected piston and rod inertias, the largest 800 versus 1,600 Hz crank angle difference was 0.000246°. The test limit is 0.15°. The maximum piston travel error from the crank calculation was 0.000119 mm.
- The derailleur cage reached 8.21° and returned within 0.002° of its start. At 800 Hz the largest jockey wheel position error was 0.00101 mm.

### A wrong rod length that passes the endpoints

The [short rod regression](../examples/engineering/failures/engine-short-rod.json) deliberately substitutes 40 mm for 42 mm in the prediction for piston two. The actual rod still spans 42 mm. At either dead centre the rod is vertical, so its length cancels when calculating travel from the start. Both endpoint errors were below 0.0001 mm. At 0.5 s the error reached 0.02972 mm, exceeding the 0.02 mm tolerance. The following command should exit with status 2. Its JSON trace includes only the endpoints and its SVG retains every solver sample.

```sh
src=examples/engineering
out=$(mktemp -d)
node apps/cli/crispcad.mjs simulate "$src/engine.cadcode" --scenario "$src/failures/engine-short-rod.json" --plot "$out/rod.svg" --trace-every 1000
```

## Rapid arm cycle

The [six-axis arm](../examples/engineering/arm.cadcode) now has a steel turret and a `rapid` test. The arm moves through the same angles as `payload` in 0.55 s, settles by 0.9 s, holds a 0.30 N load across two jaws and returns. Each stroke lasts 1 s including settling. This brings the cycle from 2.65 s to 2.15 s. Both runs keep the 240 joint iterations, 0.06 mm anchor limit, 0.03 mm tool height tolerance, 2 mN·m peak and 1 mN·m RMS difference limits. The rapid test adds a 2 mN·m [signed effort check](MECHANICAL-REVIEW.md#check-sensitivity-to-the-time-step) on every motor over every 1.25 ms interval.

```sh
out=$(mktemp -d)
node scripts/review-mechanisms.mjs arm --simulate --cache "$out/cache" --out "$out/arm"
node scripts/check-arm-hold.mjs "$out/arm"
node scripts/check-arm-roll.mjs "$out/arm"
```

**Historical measurements.** The original turret and reversal experiments below predate the [wrist inertia correction](#wrist-inertia). Their motor readings include an incorrect native inertia for three small parts. Use the corrected measurements below for the current model.

The original turret study used the same fast commands at 800 and 1,600 Hz, with native rotation integration and linear jaw release. Each column gives an absolute difference between rates in mN·m. The yaw column compares peak magnitudes during the hold. The shoulder column compares signed effort over matching intervals throughout the outward stroke.

| Turret | Initial weight transfer | Yaw peak difference | Worst shoulder interval |
| --- | --- | ---: | ---: |
| Plastic | Immediate | 3.5775 | 14.4934 |
| Steel | Immediate | 0.0177 | 7.6108 |
| Steel | 100 ms | 0.0074 | 0.7683 |

The plastic version oscillated through the hold even while the tool followed its geometric prediction. Turning off solver warm starting reduced the oscillation but gave a 0.432 mm tool height error at 1,600 Hz. The final model retains warm starting. Changing the turret from 1,050 to 7,800 kg/m³ increases its mass and rotational inertia by a factor of 7.43. The new turret weighs 105.37 g and has 1.390 × 10⁻⁵ kg·m² of inertia about yaw. The original plastic design showed sensitivity at this speed in that study.

The steel turret alone passes the phase checks at the fast speed. The interval check exposed a second problem during the first 10 ms. The rapid test models a [gradual transfer of weight](MECHANICAL-REVIEW.md#transfer-the-weight-of-an-assembly) to the motors. Full gravity applies well before the hold. In that first version the largest interval difference was 1.297 mN·m on yaw at 1.1625 s, during the return. The readings had opposite signs there (−0.432 and +0.865 mN·m). The [reversal study](#reversing-a-loaded-arm) below isolates this error. These are simulation comparisons for a specific loading sequence. They do not establish actuator ratings.

### Check the hold against static equilibrium

The [hold check](../scripts/check-arm-hold.mjs) reads the saved project and the matching review. At 1.15 s it reconstructs the ideal chain from the six measured angles. For each hinge it sums the moments of downstream body weights and the two jaw forces about the rotated hinge axis. The predicted motor torque opposes this moment. The calculation uses CAD volumes and centres of mass, independently of the solver's motor impulses. It assumes negligible acceleration at the end of the hold.

Before the wrist correction, at 800 Hz the predicted shoulder torque was −64.374 mN·m and the simulated torque was −64.367 mN·m. The largest error across all six motors was 0.0406 mN·m on roll at 800 Hz and 0.0091 mN·m on roll at 1,600 Hz. This benchmark uses a 0.1 mN·m absolute error limit. Reversing the recorded shoulder torque in the original turret study gave 128.736 mN·m error and exit status 2.

### Abrupt start regression

The [startup control](../examples/engineering/controls/arm-start.json) repeats the first 100 ms of the steel arm motion with full gravity from the first step. Its original shoulder peak and RMS differences were only 0.0404 and 0.0278 mN·m. Between 7.5 and 8.75 ms the two runs disagreed by 7.61 mN·m. With the corrected inertia the worst interval is the first 1.25 ms at 0.746 mN·m. The same 2 mN·m limit now passes (exit 0).

```sh
src=examples/engineering
out=$(mktemp -d)
node apps/cli/crispcad.mjs simulate "$src/arm.cadcode" --scenario "$src/controls/arm-start.json" --plot "$out/start.svg" --trace-every 1000
```

### Reversing a loaded arm

The [reversal control](../examples/engineering/controls/arm-reversal.json) keeps the original motion through the first 100 ms of return. The primary and refined yaw torques had opposite signs over six consecutive intervals. In five of these both magnitudes exceeded 0.1 mN·m. The largest signed difference passed the existing 2 mN·m tolerance. A [direction check](MECHANICAL-REVIEW.md#check-sensitivity-to-the-time-step) with a 0.1 mN·m noise floor caught the conflict. From 1.16000 to 1.16125 s the readings were −0.469 and +0.731 mN·m. With corrected inertia the same command exits 0. During return the largest difference is 0.191 mN·m and the smaller reading of the strongest opposing pair is only 0.0162 mN·m, below the original noise floor.

```sh
out=$(mktemp -d)
src=examples/engineering
node apps/cli/crispcad.mjs simulate "$src/arm.cadcode" --scenario "$src/controls/arm-reversal.json" --plot "$out/reversal.svg" --trace-every 1000
```

Three effects mattered during the change of direction.

1. The yaw command was 12° at the end of the hold. The measured positions were 11.99635° and 11.99273°. Starting a new move at each measured position abruptly removed a different servo error in each run. With `"moveFrom":"target"` the six return curves start at the preceding commands. That change alone removed the conflicting yaw signs in the first 100 ms of return.
2. The old angles stayed constant for many ticks while the turret still had nonzero angular velocity. On a centred hinge, 0.05°/s produced the requested travel at 800 Hz and zero travel at 1,600 Hz. With [small rotation integration](MECHANICAL-REVIEW.md#very-slow-rotation), the rapid test reached 11.99929° and 11.99932°. With linear release the two rates still gave +0.108 and −0.340 mN·m at 1.1675 s.
3. The jaw load began falling at a constant rate right at reversal. The new `"rampProfile":"smooth"` release keeps the same 50 ms and 0.0075 N·s combined downward impulse. The largest yaw discrepancy during return fell to 0.393 mN·m. At the strongest opposing pair during return, the smaller magnitude was just 0.0019 mN·m.

The earlier `rapid` test passed at 800 and 1,600 Hz with 5,162 readings and 67 sampled mesh checks. Maximum tool height error was below 0.00111 mm and maximum joint anchor drift was under 0.00020 mm. The direction check applied to yaw. **Roll direction was inconsistent.** At 1.20375 s the two rates measured +0.646 and −0.263 mN·m on `rollAxis`. The 0.910 mN·m difference is within its 2 mN·m effort tolerance. Adding `"rollAxis":0.0001` to `convergence.direction` exposed the discrepancy.

### Wrist inertia

The live inverse inertia for the wrist, roll and tool was isotropic. Its diagonal multiplied by mass was 2.5 on all three axes, consistent with a solid sphere of radius 1 m. The 2.782 g roll part alone had 0.001113 kg·m² about X in the solver. Its CAD geometry gives 8.2964 × 10⁻⁸ kg·m², a factor of about 13,400 smaller. Checking the meshes or repeating the run at higher frequency could miss that substitution. CrispCAD now [conditions and verifies the native tensor](MECHANICAL-REVIEW.md#check-the-simulated-inertia) on every dynamic body.

The commands, materials and jaw forces stayed the same in the comparison. The table uses **µN·m** and compares the 800 Hz reading ending at 1.20375 s with the mean of the corresponding two 1,600 Hz steps.

| Roll torque | 800 Hz | 1,600 Hz mean |
| --- | ---: | ---: |
| Original transfer | +646.49689 | −263.49076 |
| Corrected transfer | −0.03020 | −0.03024 |

These corrected readings are close to zero. The `rapid` scenario checks direction on all six motors, with noise floors of 1 µN·m for roll and tool yaw and 100 µN·m elsewhere.

The [roll check](../scripts/check-arm-roll.mjs) tests a larger, predictable signal. In `rollCalibration` five motors brake at zero speed. After 0.15 s of settling the roll motor ramps from rest to 120°/s, stops, reverses and returns to rest. Each ramp lasts 0.1 s. A 10 ms constant-speed stretch separates acceleration from braking in each direction. The expected angles at the four ramp ends are 6°, 13.2°, 7.2° and 0°. Both centres of mass lie on the roll axis, so gravity produces no torque about that axis in the ideal configuration. The check integrates the CAD solids again, projects both inertia tensors onto the hinge axis, applies the parallel-axis theorem and multiplies by the angular acceleration in rad/s². It compares the final step inside each ramp against that prediction, independently of the native tensor readback. The first step at a speed breakpoint can span a change in acceleration because the drive applies interval mean speeds.

The combined inertia is 2.5526 × 10⁻⁷ kg·m². Predicted roll torque is ±5.3461 µN·m. The maximum relative error over eight readings at 800 and 1,600 Hz was 0.2641% against a 2% limit. The largest interval difference was 1.343 µN·m. In the loaded `rapid` test the worst roll interval differed by 0.09741 µN·m. The [static check](#check-the-hold-against-static-equilibrium) now gives −64.37442 mN·m predicted and −64.37454 mN·m measured on the shoulder at 800 Hz. Maximum absolute error across the six motors at both rates was under 0.0004 mN·m.

Two [failure cases](../examples/engineering/failures/) retain the original commands. Each should exit 2.

- `arm-load-200.json` applies the whole jaw load at one point at 200 Hz. The angular speed estimate reached 121.5% of the solver limit at 1.01 s. The current `loaded` test runs at 400 Hz with the same 0.1 s mesh sampling interval. The ratio fell to 60.8%.
- `arm-roll-braking.json` switches from acceleration to braking without a constant-speed stretch. At the speed peak the two neighbouring interval means are equal, so the first braking step reports almost zero torque. Two half steps give a mean near −2.676 µN·m, outside the 2 µN·m difference limit. The same effect occurs in reverse. The 10 ms stretches in `rollCalibration` separate the two changes of slope while preserving the original acceleration, top speed and difference limit.

```sh
src=examples/engineering
for test in arm-load-200 arm-roll-braking; do
  node apps/cli/crispcad.mjs simulate "$src/arm.cadcode" --scenario "$src/failures/$test.json"
done
```
