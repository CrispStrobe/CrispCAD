# Mechanical review from the CLI

Build the packages first. Run these commands from the repository root. They accept an assembly source or a .bcad project. Results are JSON and no model revision is written.

```sh
node apps/cli/crispcad.mjs validate examples/engineering/planetary.cadcode --mechanical
node apps/cli/crispcad.mjs clearance examples/engineering/planetary.cadcode --joint input --range 0,10 --steps 4
node apps/cli/crispcad.mjs clearance lift.bcad --sweep-all --checks lift-checks.json --steps 12
```

For kinematic sweeps, read `passed` and `conclusive` separately. The former means no error was found. The latter says whether the requested sweeps left unresolved intervals or unavailable motion. For an automated clearance gate, require **both** and examine warnings. The analysis uses the evaluated triangle meshes. Geometry tolerances, material assumptions and the selected motion paths matter.

## Travel and clearance

- The default rest-pose check compares positive-volume overlap. Use `--clearance 0.2` to require an additional 0.2 mm gap. Directly joined bodies usually touch. By default they follow the editor's mechanism-check exemption unless their joint sets `collideConnected`. Overlap of an exempt pair at rest still gives a warning. Set `checkConnected` to true to check these contacts too. List any other intentional exclusions explicitly in `ignorePairs`.
- `--joint` moves body B's subtree and any geared links, including gears riding on a rotating carrier. The range is relative to the authored pose, in degrees for hinges or mm for sliders. The default is the saved limits, or a full turn for a free hinge. A slider without limits requires a range. A range exceeding any driven or coupled limit raises `JOINT_LIMIT_EXCEEDED`.
- `--sweep-all` checks the hinges and sliders separately. Gear couplings remain active in each sweep. Pivots have no unique sweep direction. For a closed loop the single-joint sweep reports unavailable motion. Use [a simulated cycle](#check-a-complete-cycle) to check solved poses. The result does not cover simultaneous independent control inputs.
- `--steps` sets the number of initial intervals from 1 to 720, default 36. A motion bound uses the maximum travel of the vertices of each link, including the distances between nested pivots. Endpoint gaps can exclude an interval. Otherwise the checker probes intermediate poses, so it can find a thin obstacle missed by both endpoints. Bodies undergoing identical rigid motion need just the rest test. Each reported `firstAt` and `lastAt` is an observed position. Separate collisions can occur within that span.
- `tolerance` limits the residual relative travel per interval in mm, default 0.05. `budget` bounds additional pair probes per sweep, default 1024 and maximum 10000. A recursion depth limit of 24 also applies. Pairs left uncertain appear in `unresolved` with the largest unresolved travel and its interval. For `PROBE_BUDGET`, narrow the range or increase the budget. For unresolved intervals at the motion tolerance, reduce `tolerance`. Persistent flush contact may require an explicit exemption. The error threshold for positive overlap, `minVolume`, defaults to 0.001 mm³. Neither more steps nor a smaller tolerance resolves features missing from the source mesh.

## Prescribed motion paths

Use a path to move several axes together, check an insertion sequence, or follow a screw thread. All three commands interpolate the same poses. They leave the authored document and history unchanged.

```sh
cli=apps/cli/crispcad.mjs
src=examples/engineering
node "$cli" clearance "$src/differential.cadcode" --path corner
node "$cli" animate "$src/lens.cadcode" /tmp/removal --path remove --frames 48 --fps 12
node "$cli" clearance "$src/enclosure.cadcode" --path install --set latch=1
node "$cli" render "$src/enclosure.cadcode" /tmp/blocked.png --studio --path install --at 0.4 --set latch=1 --transparent tray
```

The third command deliberately tests rigid tabs that catch the tray on the way in. To inspect the worst pose, copy the issue's `fraction` to `--at` and use the same parameter overrides. A value of 0 shows the first pose and 1 shows the last.

An assembly can declare a `paths` object keyed by name. A built project's digest-bound review sidecar carries these definitions. Alternatively, pass a single definition like this one as `--path install.json`.

```json
{
  "steps": 12,
  "tracks": [
    {"body":"lid", "axis":[0,0,1], "values":[24,0,0]},
    {"body":"screen", "axis":[0,0,1], "values":[42,42,0]}
  ]
}
```

All tracks have the same number of equally spaced keyframes (2–101). Values are absolute offsets from the authored pose. The example lowers the lid while the screen waits 42 mm above its seat, then inserts the screen. The tool interpolates linearly between successive keys. Up to 32 tracks can run together.

| Track | Interpretation |
| --- | --- |
| `{"joint":"input","values":[0,20]}` | Hinge degrees or slider millimetres. Follows the moving subtree, including gear ratios and limits. Nested joints turn in their carrier frames. |
| `{"body":"lid","axis":[0,0,1],"values":[24,0]}` | Translate a single body along a world axis, in mm. |
| `{"body":"retainer","axis":[0,0,1],"point":[0,0,17],"pitch":2,"values":[0,1620]}` | Rotate about a world line in right-handed degrees. With `pitch`, advance along that axis by `pitch × degrees / 360` mm. Use the signed lead per turn for a multi-start thread. Omitting `pitch` gives pure rotation. |

A body track prescribes exactly one loose part's pose, even for an installed part with a fixed or limited joint. Other parts stay put unless driven. The planner rejects overlapping body commands, duplicated drives of a gear train and ambiguous joint groups. Use a solver scenario for closed chains, compliance and motor dynamics.

`--steps` sets intervals **per segment**, default 12. The two-segment example checks 25 poses including the shared corner once. Each pose compares every solid pair, including connected parts. The thresholds are 0.001 mm³ of overlap and an optional gap in mm (`gapMm` or `--clearance`). Limits are 64 solids, 12,001 samples and 150,000 pair tests. The report groups hits by pair and kind. It gives the first and last observed sample (zero-based), hit count, and the worst sample's fraction, track values in declaration order and measured overlap or gap. Hits may be intermittent.

**Sampling can miss a collision.** A passing fixed-sample path has `continuous:false`. For repetitive motion, check multiple positions within a tooth pitch or thread turn. Avoid sampling only at equivalent orientations. Animation chooses its own frame count, includes each keyframe, and records the fraction and values per image in `frames.json`. Rendering alone does no collision checking.

## Between path samples

Add `--adaptive` to check the intervals between prescribed poses. This is most useful when a moving feature is small relative to a step, or a full turn brings a part back to its starting orientation.

```sh
cli=apps/cli/crispcad.mjs
src=examples/engineering
node "$cli" clearance "$src/clock.cadcode" --path index --adaptive
node "$cli" clearance "$src/enclosure.cadcode" --path install --steps 1 --adaptive
node scripts/review-mechanisms.mjs --adaptive clock enclosure differential lens planetary
```

For an automated gate require both `passed` and `continuous`. Ordinary sampling stays available and reports `continuous:false`. Adaptive failures exit with status 2. Invalid options exit with status 1.

| Result | Meaning |
| --- | --- |
| `passed:true, continuous:true` | All sampled solid checks passed and every intervening pair interval was stationary or excluded by a geometric bound. |
| `motion-interference` or `motion-clearance` | The solid check found an overlap or gap violation. A refined hit gives a reproducible `fraction` and `values`. Refinement stops after finding a witness for that pair. The witness can be anywhere in the contact interval. |
| `path-unresolved` | The tool could neither exclude contact nor establish a violation within its limits. Both `passed` and `conclusive` are false. For a pair, `from` and `to` identify the largest remaining travel interval in path fractions. |

The initial samples include all pairs and detect solid containment. For each interval, the checker holds one body fixed and cancels any common outer motion, such as a shared carrier. It bounds relative vertex acceleration through each hinge, gear, slide and screw. If the bound is `A` and the interval spans `h` of one linear segment, each vertex stays within `A h² / 8` of its chord. The convex hull of a triangle's two poses, expanded by that error, the requested gap and a 0.000001 mm numerical allowance, encloses the swept face. The checker uses a triangle bounding volume hierarchy and separating planes to exclude contact. It bisects uncertain intervals and checks intermediate poses with the solid kernel.

`refinement` counts excluded intervals, stationary intervals, subdivisions (`splits`) and extra solid checks (`probes`). `--budget` allows 0–10,000 subdivisions across all pairs, default 2,048. `--tolerance` sets the positive residual travel limit in mm, default 0.001. Smaller tolerances allow more subdivision. Persistent tangency can remain unresolved. Other limits include depth 24, 100 million units of mesh work and 900,000 total coordinate and index entries. Missing faces in a spatial index preclude a positive conclusion for the affected motion.

This check covers rigid, piecewise linear commands on the evaluated meshes, subject to the solid thresholds above and floating-point precision. It does not bound solver motion, deformations, machining error or deviations from the tessellation.

### Inspect a blocked pose

The following three clearance commands should fail. The clock uses nine intervals, the thread one half turn, and the enclosure one interval per installation stage. The initial samples miss all three clashes.

```sh
node "$cli" clearance "$src/clock.cadcode" --path "$src/failures/locked.json" --adaptive
node "$cli" clearance "$src/lens.cadcode" --path "$src/failures/wrong.json" --adaptive
node "$cli" clearance "$src/enclosure.cadcode" --path install --set latch=1 --steps 1 --adaptive
```

To inspect an overlap, pass the reported fraction to `--at` and the body IDs to `--clash`. The renderer recomputes the intersection, fits the projected volume and draws it in pink through both parts. The overlay shows the projection of all overlapping material, including buried surfaces. Use an orthographic view without explosion, section or object filters. A gap violation has no overlap volume to render.

```sh
node "$cli" render "$src/clock.cadcode" /tmp/tooth.png --path "$src/failures/locked.json" --at 0.22916666666666666 --clash escape,anchor --views top
node "$cli" render "$src/lens.cadcode" /tmp/thread.png --path "$src/failures/wrong.json" --at 0.5 --clash barrel,retainer --views iso
node "$cli" render "$src/enclosure.cadcode" /tmp/tab.png --path install --set latch=1 --at 0.375 --clash tray,lid --views right
```

| Stationary anchor | Reversed thread | Rigid tabs |
| --- | --- | --- |
| ![Escape tooth clipping a pallet](images/path-locked.png) | ![Helical overlap under the barrel wall](images/path-wrong.png) | ![Tabs catching the tray above the opening](images/path-install.png) |
| 0.00128 mm³ at 1.65° input | 100.22 mm³ at −90° | 16.80 mm³ with the lid 6 mm above its seat |

## Optional checks

Supply a JSON object in `--checks file.json` or the assembly's `checks` field. External checks replace the embedded ones. These examples use hypothetical IDs and world points at the authored pose. Replace those with the IDs and dimensions of your model. Coordinates and lengths are millimetres. Axes are normalised by the tool.

```json
{
  "ranges": {"lift": [0, 48]},
  "floor": 0,
  "supports": ["left-wheel", "right-wheel", "skid"],
  "loads": [{"body":"forks","point":[104,0,14],"massKg":0.05}],
  "minMargin": 2,
  "access": [{"body":"screw","point":[20,0,8],"axis":[0,0,1],"radius":2,"length":40}],
  "fits": [{"shaft":"axle","bearing":"sleeve","point":[0,0,10],"axis":[0,1,0],"minEngagement":5,"clearance":0.1,"maxOffset":0.05}],
  "stops": [{"joint":"lift","at":"max","a":"carriage","b":"stop","maxGap":0.05}],
  "sequence": [{"body":"axle","axis":[0,1,0],"distance":100},{"body":"screw","axis":[0,0,1],"distance":30}],
  "ignorePairs": [["tyre","rim"]]
}
```

| Measurement | Interpretation |
|---|---|
| `constraints` | Checks joint alignment using the editor tolerances of 0.05 mm and 0.5°, flags redundant constraints and compares authored position drives against limits. Reports instantaneous rigid-body degrees of freedom before and after constraining motor ports and drives. Gear ratios enter the velocity equations. Static and grounded bodies, and the base unless `fixBase` is false, are fixed. Unilateral contacts do not remove degrees of freedom. Face mates do not enter the joint rank. Passive links and free payloads can be intentional. |
| `unsupported` | Finds components without a joint or near-contact path (0.001 mm) to the ground plane or a grounded body. This geometric screen does not determine whether contact normals and friction can carry the load. |
| `stability` | Uses signed mesh volume, part densities and explicit mass and centre overrides. Additional loads follow their named links. Projects the combined mass centre along gravity onto the convex hull of support vertices within 0.001 mm of the horizontal floor. The signed edge margin is positive inside. The default floor is the lowest support at each pose. Set `floor` for a fixed datum and a penetration check. The default tipping result is advisory. Explicit `minMargin` requires strictly more margin than the given value. Check the support polygon and select supports carefully on models containing loose objects. This is a quasi-static whole-assembly estimate at the initial samples. A line or point contact gives no area estimate. |
| `access` | Intersects a straight cylindrical tool envelope with every other part. The given axis points outward from the head. A 48-sided circumscribed cross-section conservatively bounds the tool. Unscaled stock ISO socket screws retaining their standard designation get a 30 mm approach check using the hex key's corner radius. Explicit probes override those defaults. Handles, side approaches and turning arcs need separate checks. |
| `fits` | For a solid shaft inside a closed sleeve, 32 axial stations and 24 radial directions sample the real surfaces. The longest contiguous run estimates engagement. The radial gap's first angular harmonic estimates eccentricity for nearly circular fits. `clearance` here is radial. Use `stationPitchMm` to judge resolution. Hollow shafts, open bearings and thread flank engagement require other checks. |
| `stops` | Tests the pair at a saved minimum or maximum joint limit, even when the pair is normally exempt. A gap larger than `maxGap` or excess volume at that pose fails the check. This distinguishes physical contact from a software travel limit. |
| `sequence` | Tests a proposed straight insertion path for each part in order. The axis points outward. The checker reverses the path over the requested distance, with earlier parts and unlisted fixtures in place. Choose a distance that reaches free space. Later parts are absent. An insertion can fail even when the assembled pose clears. Rotational insertion, temporary deformation and handling fixtures require explicit modelling. |

The same pose calculation is available in `apps/cli/mechanical.mjs` as `poseAt(doc, jointId, value)`. It returns an independent document clone for rendering. Runtime checks use the original source geometry and do not write transient poses into history.

## Check a complete cycle

Use a named scenario for a closed linkage, a motor reversal or several axes moving at once. The engine, arm, lift, derailleur and printer each have a `cycle` scenario. The CLI accepts the source, a built project with its review file, or an external JSON scenario. These commands exercise the same CAD Script and physics path as the benchmark runner.

```sh
cli=apps/cli/crispcad.mjs
src=examples/engineering
node "$cli" simulate "$src/engine.cadcode" --scenario cycle --plot /tmp/stroke.svg --cache /tmp/motion-cache
node "$cli" clearance "$src/lift.cadcode" --scenario cycle --every 5 --clearance 0.05
node "$cli" animate "$src/arm.cadcode" /tmp/arm-frames --scenario cycle --frames 29 --size 384
```

Here is a test of the printer's Z drive. Save it as `hold.json` and use `simulate examples/engineering/printer.cadcode --scenario hold.json`. Remove the Z motor command to reproduce the unpowered bed dropping under gravity while the X carriage still reaches its target.

```json
{
  "maxAnchorErrorMm": 0.06,
  "clearance": {"every": 5},
  "phases": [
    {
      "seconds": 0.3,
      "motors": {"xHead":{"speed":60,"effort":5}, "zBed":{"speed":0,"effort":15}},
      "during": {"zBed":[-0.05,0.05]},
      "expect": {"xHead":[17.8,18.2]}
    }
  ]
}
```

For a speed command, add `"acceleration":400` to change the requested speed by at most 400 degrees/s² for hinges or 400 mm/s² for sliders. The first ramp starts at zero. A new ramp starts at the last requested speed, even when changing from port to joint ID. A ramp continues through phases that omit the motor. A servo target or `"stop"` cancels it and clears the previous velocity request. To slow down gradually, request zero speed with an acceleration. For each tick the motor receives the mean speed over the interval. This integrates the ramp even if it ends partway through the tick. The solver limits torque or force independently. Each phase's `commandedSpeeds` records the requested speeds at its end. See [the derailleur reversal](../examples/engineering/derailleur.cadcode).

### Loads, motor limits and settling

Use `simulate` for load tests. A scenario can apply forces to moving parts, retain a position target across load changes and check whether an axis settled by a deadline. The [loaded examples](ENGINEERING.md#loaded-motion) cover five mechanisms.

```sh
cli=apps/cli/crispcad.mjs
src=examples/engineering
node "$cli" simulate "$src/arm.cadcode" --scenario loaded --plot /tmp/reach-loaded.svg
node "$cli" simulate "$src/printer.cadcode" --scenario loaded --trace-every 1
node scripts/review-mechanisms.mjs --scenario loaded --out /tmp/loaded
```

This printer example raises the bed with a 4 N downward load. The second phase retains the target and increases the downward load to 8 N.

```json
{
  "phases": [
    {
      "seconds": 0.55,
      "motors": {"zBed": {"distance": 5, "effort": 15}},
      "forces": [{"body":"bed", "localPoint":[0,0,4], "forceN":[0,0,-4]}],
      "settle": {"zBed":{"range":[4.95,5.05], "by":0.42}}
    },
    {
      "seconds": 0.2,
      "forces": [{"body":"bed", "localPoint":[0,0,4], "forceN":[0,0,-8]}],
      "effortLimits": {"zBed":{"peak":10, "rms":9.5, "atLimitSeconds":0}},
      "during": {"zBed":[4.95,5.05]}
    }
  ]
}
```

- **Position control.** Set one of `angle` (hinge degrees relative to the starting pose), `distance` (slider mm) or `speed`. The position controller updates every solver step (5 ms by default), using unwrapped hinge travel. For an immediate target the velocity request is 12 times the position error per second, capped at 300°/s or 1,000 mm/s. Targets must respect the joint limits, with an absolute maximum of 360° or 100,000 mm. The positive `effort` cap is at most 100 N·m or 10,000 N.
- **Smooth moves.** Add `"moveSeconds":0.55` to a position command to interpolate from the current measurement using a fifth-degree minimum-jerk curve. This sets the time for the requested position to reach its target. The trace shows the target at the end of each tick. For the motor command the controller samples the curve at the midpoint and applies the first-order response over the tick. At rate `h` in Hz the speed request is `h × (1 − exp(−12/h))` times the midpoint position error, subject to the same speed caps. Allow additional time for the mechanism to settle. The move continues through phases that omit the motor. `"stop"` brakes at zero requested speed and `"coast"` releases the motor. Both cancel a running position or speed ramp.
- **Continuous targets.** A move normally starts from measured travel (`"moveFrom":"measured"`). To start from the previous position command, add `"moveFrom":"target"` alongside `moveSeconds`. This preserves the servo error when the mechanism still lags its target. An interrupted move starts at the old curve's value at the boundary, even across phases without commands. The new curve starts with zero slope, so the target position is continuous but its velocity may change. The previous command must still be a position target on the same joint. A speed, stop or coast command clears that reference. The actuator summary includes `origin` and `startTime` for smooth moves.
- **Force.** Each phase accepts up to 32 `forceN` vectors in world axes. Use `point` in the authored world coordinates or `localPoint` in the part's local axes, in mm. The point moves with the part. Omitting both applies the force at the part origin, which can differ from its mass centre. The load ends with the phase. It adds no mass or inertia. For a payload whose mass matters, model a rigidly attached part.
- **Load transfer.** By default the force is constant. To ramp linearly, supply both `fromN` and `rampSeconds` on a load. For example, `{"body":"jockey","fromN":[0,0,0],"forceN":[0.12,0,0],"rampSeconds":0.05}` reaches 0.12 N over 50 ms and holds until the phase ends. A release ramp ends at zero. The duration must span at least one solver tick and fit within the phase. The solver receives the interval mean vector, preserving total applied impulse even for a fractional final tick. The JSON trace lists the vectors actually sent in `appliedForcesN`, in the order of the phase’s `forces`. These can differ from the motor reactions recorded in `efforts`.
- **Smooth force ramps.** Add `"rampProfile":"smooth"` to a ramped load for a fifth-degree curve with zero slope and curvature at both ends. The default is `"linear"`. Both deliver the same total impulse for the same endpoints and duration. The smooth curve changes force more rapidly near the midpoint. Three-point Gauss quadrature integrates the curved portion of each step, including a partial final step.
- **Settling.** `settle` checks any joint or point probe. The inclusive band must hold from the deadline in seconds through the end of the phase. `settledAfter` measures the time from the phase start to the start of the final uninterrupted stay in the band. It is zero if always in range and null if outside at the end. An early visit followed by an excursion can still give `late-settling`.
- **Motor measurements.** Each phase's `actuators` lists the motors commanded by the scenario under their joint IDs. The solver's signed motor impulse divided by the step duration in seconds gives mean torque or force over each tick. `peak` is the maximum absolute value, `peakTime` is in seconds from simulation start and `rms` is the root mean square. `atLimitSeconds` counts time at or above 99.9% of the effort cap. Any subset of these three magnitudes can be checked in `effortLimits` using joint IDs. Exceeding one gives `motor-effort`. Plot rows show signed effort and actual position, with dashed position targets. JSON trace samples carry `efforts` and `targets` where applicable.
- **Work.** `deliveredJ` and `absorbedJ` sum positive work and the magnitude of negative work separately, using measured motor effort times travel per tick in radians or metres. These are mechanical estimates affected by integration and constraint correction. They omit electrical losses and do not predict recovered energy.
- **Reliability.** `loadVelocityRatios` estimates the free velocity after the accumulated load and gravity, before joint reactions. A ratio above one risks clipping at the solver's native speed cap and fails the run with `force-velocity-limit`. A passive spring uses native stiffness and damping. A spring on an actively driven joint uses a separate impulse approximation, so verify its response under load independently. A passing run applies to that simulation and its stated thresholds.

### Check motion against an equation

A scenario's `relations` compare measured positions with predictions at every solver step, including the initial pose. This is useful when an incorrect mechanism can still reach both endpoints. A relation observes motion without driving a joint. Both runs of a convergence check evaluate it against their own measured inputs.

For example, the [lift](../examples/engineering/lift.cadcode) uses a right triangle to predict platform height from slider travel. Add the following fields alongside `phases`.

```json
{
  "probes": {"height":{"body":"platform","axis":"z"}},
  "relations": {
    "height": {
      "expression":"18 mm + sqrt(pow(80 mm,2) - pow(64 mm + slideshoe,2))",
      "tolerance":0.03
    }
  }
}
```

- The key names an existing joint or probe. The expression can read other joint IDs or probe names, including channels with their own checks. All inputs are measured values. Direct self-reference is invalid, even inside an inactive branch. Use names that are valid CAD parameter identifiers.
- A probe measures one world axis. Set `localPoint` in part coordinates or `point` in the assembled starting pose. Both use mm and follow the moving part. Omit both to track the part origin.
- CAD parameter arithmetic checks dimensions. Use length literals such as `18 mm` and angle literals such as `65 deg`. Trigonometric functions use degrees. The result must have the target dimension. Use a numeric absolute tolerance in mm or degrees. Invalid operations such as a square root of a negative number stop the run and identify the channel and time.
- Each scenario accepts up to 16 relations of up to 512 characters. Range reductions are unavailable in these per-step expressions.
- `motion.relations` reports the peak absolute error, measured and predicted values, phase and time. A peak above tolerance gives `motion-relation`. Each trace entry includes signed `residuals` (measured minus predicted). In the SVG, each error row has a green tolerance band. A circle marks the largest absolute deviation, and a diamond marks the second run's largest deviation if requested.

To try a known error, change the 80 mm link length to 81 mm in the expression alone. The real mechanism still moves the same way, but the predicted height changes. A wrong equation can fail just as a wrong model can. See the [five comparisons](ENGINEERING.md#checking-motion-against-geometry).

### Check sensitivity to the time step

Use `solverHz` on a scenario or `--solver-hz` on `simulate`, `clearance --scenario` or `animate --scenario`. The command line overrides the scenario. The allowed rates are 200 (default), 400, 800 and 1,600 Hz. The step size is fixed for the duration of a run. Feedback, ramps, applied loads, spring response, timing checks and motor measurements all use this rate. Iteration counts control the work *within* a step.

Each phase must last a whole number of steps. A run can have at most 12,000 steps, so 800 Hz allows 15 seconds. The default JSON trace interval remains 0.1 s. Explicit `--trace-every`, `--every` and `clearance.every` count solver steps. For example, 40 steps at 800 Hz give 0.05 s between mesh checks. Scale the interval with the rate to keep mesh sampling times unchanged.

A smaller step can reduce drift in a loaded linkage. To check how much the result still changes, add a `convergence` block. Here is a fragment from the [lift study](ENGINEERING.md#lift-time-step-study).

```json
{
  "solverHz": 800,
  "convergence": {
    "travel": {"height":0.06, "slideshoe":0.06},
    "peak": {"slideshoe":0.1},
    "rms": {"slideshoe":0.05}
  }
}
```

CrispCAD repeats the scenario in a fresh world at twice the rate. Both runs must fit the step and mesh budgets. The highest starting rate for this check is 800 Hz. Both runs must also pass the ordinary motion, effort, drift and clearance checks. The second run keeps the same mesh interval in **steps**, so it samples additional poses. A failure there produces `refined-run-failed` and details in `convergence.reference.issues`.

- `travel` sets the largest allowed absolute difference at any shared instant. Use joint IDs or probe names. Angles are in degrees and distances in mm. The comparison includes every primary reading, regardless of trace interval. `convergence.channels` reports the two readings, time and difference at the worst instant.
- `peak` and `rms` limit differences in motor effort, in N·m or N. Use joint IDs. Each active phase is checked independently. Both runs use all their own steps, so a force spike between shared instants still counts. `convergence.efforts` reports each comparison. For peaks, `time` and `refinedTime` locate the two absolute maxima.
- `effort` checks signed force or torque over matching time intervals. For example, `"effort":{"yaw":0.002}` allows a 0.002 N·m difference on the yaw hinge. The primary reading is the motor impulse divided by the time step. Its counterpart is the mean of the two finer readings covering exactly that step. This catches transient differences and opposite signs that a phase summary can miss. Keep `peak` to check spikes within an interval.
- `direction` sets a noise floor in N·m or N. The check fails if the primary and refined mean efforts have opposite signs and **both** magnitudes exceed the floor. Set `"direction":{"yaw":0.0001}` to check yaw above 0.1 mN·m. The `delta` in this entry is the smaller magnitude of the strongest opposing pair within the phase. It is zero with no interval fields if no pair disagrees. A circle marks the refined reading on the plot. Use `effort` as well to check the size of the difference regardless of sign.
- Supply any nonempty subset of these checks. Limits are absolute, finite and nonnegative. Excess differences give `step-sensitivity` and exit status 2. A trace, plot or animation shows the primary motion. The SVG also labels the maximum differences and the second run's issue count.

For each active phase and joint, the `effort` entry in `convergence.efforts` gives the worst interval in seconds (`from`, `time`), its primary reading (`value`), the pair of signed readings (`refinedSteps`), their mean (`refined`) and the absolute difference (`delta`). Coasting phases have no motor effort. The SVG marks each worst interval with a diamond at the refined mean. The marker tooltip gives both readings. The comparisons use all steps even when `--trace-every` leaves only endpoints in the JSON trace.

Agreement at two rates is a sensitivity test. It cannot establish physical accuracy or rule out a shared modelling error. For a closed chain, compare the result with an independent geometric calculation when available.

### Very slow rotation

A rotation of less than about one microradian per step can leave the orientation unchanged in the bundled solver even with a nonzero angular velocity. On a centred hinge at 1,600 Hz, 0.05°/s produced zero travel. Raising the solver rate makes a given angular step smaller.

Set `"smallRotations":true` on a scenario to integrate these increments. For each dynamic rigid assembly the world checks the post-solve angular velocity and orientation. If every quaternion component is unchanged and the increment is between 10⁻¹² and 10⁻⁶ rad, the solver applies a normalized quaternion update about the solved centre of mass before clearance checks. The option uses the solved velocity, including the effects of torque limits and loads. It leaves native angular updates intact. `motion.smallRotationSteps` counts corrections across all moving bodies. The refined run reports its own count.

After a quarter turn, a slow increment may be smaller than the spacing between successive single-precision quaternion values. Rounding each update independently caused a 0.00264° error in one second of motion at 0.005°/s and 1,600 Hz. The world now carries the unrounded orientation into the next slow step while its rounded components still match the active body's pose. It drops this extra precision when the solver moves the body, the body sleeps or the angular step leaves the range above. Several increments can contribute to one visible change. The counter records only actual writes to the solver.

This opt-in correction adds pose reads and runs after the native constraint and contact solve. It cannot distinguish an ignored increment from a constraint that restores exactly the starting orientation. Use it for slow free motion or drives with clearance. Check anchor error and mesh clearance, especially near stops. Individual recorded poses still have single-precision resolution. With the option omitted, existing simulations keep the native integrator.

### Transfer the weight of an assembly

The default simulation applies the full gravity vector immediately. For a test that starts with external support, set `gravityRampSeconds` on the scenario. It must span at least one primary step and fit in the first phase. For example, the [rapid arm cycle](ENGINEERING.md#rapid-arm-cycle) uses 0.1 s. Each dynamic body starts fully supported and takes up its weight linearly over that interval. This assumes uniform support through the centre of mass of every moving body. Use the default for an abrupt release or explicit point forces for a physical support at a specific location.

The solver scales the authored gravity vector for this run only. External forces keep their own profiles. The initial reading reports `gravityScale` zero. Later readings give the mean scale during the preceding step, integrating any fractional last step exactly. Subsequent phases use full gravity. The report and SVG identify the ramp duration. All startup samples count towards the limits.


### Check the simulated inertia

Every dynamic rigid body has a row in `inertia` with its identifier (`body`), live `massKg`, three principal moments (`principalKgM2`) and `relativeError`. A fixed group shares one row. The three moments follow the solver’s principal axes, which need not be in XYZ order. The CLI reports the primary run. Both rates verify the properties before activation.

Small SI moments used to trigger a silent spherical approximation in the native solver. For instance, a 10 mm cube at 1,050 kg/m³ has a principal moment of 1.75 × 10⁻⁸ kg·m². CrispCAD now scales mass and inertia together by a power of two for decomposition, then restores kilograms before adding the body. It reconstructs the tensor from the live principal moments and rotation and compares it with the requested tensor about the centre of mass, including any authored override. `relativeError` is the Frobenius norm of the difference divided by the norm of the requested tensor. Error above 0.0001, relative mass error above 0.00001 or an invalid moment stops world creation. See the [wrist check](ENGINEERING.md#wrist-inertia) for a separate experiment that predicts torque from the geometry.

### Read the result

- A phase's `expect` checks its final position. `during` checks the same named joint or probe at **every solver tick**, including both ends. Two phases share a boundary reading. Each range is inclusive. A violation names the phase (starting at zero), signal, value and time in seconds.
- `motion.ranges` gives every minimum, maximum and their times per phase. Hinge travel is in degrees, slider travel and world-point probes are in mm. `--trace-every 1` writes every step into the JSON trace. The default writes every 0.1 s within each phase, plus the start and phase ends. The checks and optional `--plot file.svg` always use solver frequency. The plot is a self-contained SVG for 1 to 64 signals. Each row has its own vertical scale. Effort rows use one unit for all labels and tooltips, with m or µ for small forces and torques. JSON stays in N and N·m.
- `motion.peakAnchor` measures distance between corresponding hinge anchors. For sliders it measures the distance perpendicular to the moving guide axis. Use `maxAnchorErrorMm` to fail on excess drift. This checks anchor position only. Play, axis skew and material strength require separate analysis.
- `motion.peakGear` tracks the largest absolute difference between the partner hinge's accumulated travel and the driving travel times the signed mesh ratio. Use `maxGearErrorDeg` to reject a run even when the ratio recovers by the last sample. For coaxial gears with both hinge supports fixed, the solver couples the two angular velocities by the signed ratio. This also covers axially separated bearings on the same line. Offset shafts retain the tooth contact constraint, which transmits forces to the bearings.
- `jointIterations` sets the joint velocity iteration override from 1 to 255 and requests up to 80 position iterations. Higher values can improve long-chain convergence and increase runtime. It is optional and scoped to the run. The separate `gearIterations` option applies to mesh constraints with the same range. The live solver stores these overrides in eight bits. Older values above 255 wrapped silently and now produce an error. The benchmark runner shares the qualified body shapes across a project's scenarios and starts each in a fresh physics world.

### Mesh clearance during simulation

`clearance --scenario` requests a mesh check in simulation. Alternatively put `clearance` in the scenario to include the checks in simulate, scenario animation and the benchmark run. At the selected ticks, CrispCAD transforms the original evaluated meshes by their solved poses and measures common volume and requested gaps. It includes jointed neighbours and runs independently of the physics engine's contact filters. This lets a constrained mechanism with internal contact disabled expose geometric clashes.

```json
{"clearance":{"every":5,"gapMm":0.1,"minVolumeMm3":0.001,"ignorePairs":[["pin","bushing"]]}}
```

The check includes the starting pose, every Nth solver tick within each phase and each phase end. The default is every tick. `--every` and `--clearance` override the scenario's interval and gap in mm. The default gap is zero. Only named exemptions are skipped. The limit is 64 solid bodies and 150,000 sampled pair comparisons, counted before exemptions. For larger jobs shorten the path or explicitly choose a coarser interval.

`motion.clearance` records the sampling interval, pose count, checked pair count per pose and exclusions. Each failing pair reports first and last observed time, number of failing samples, and the time and phase of the worst overlap or smallest offending gap. Disjoint episodes can lie inside that interval. **A passing run covers only the sampled poses.** Intersections between ticks can be missed. The ordinary `--joint` command still uses the adaptive geometric sweep above.

## Planetary preset contacts

The editor's `planetary` command builds an ideal gear train. Every planet follows the sun. The ring follows the first planet, which fixes the phase of the remaining ring contacts through the sun. The solver already filters the directly geared pairs. Letting it resolve the other planets' convex tooth contacts against the ring duplicates that constraint. In a local fixed-ring profile the first 151 steps at 200 Hz took 41.3 s with those contacts and 0.145 s without them. The timings exclude collision preparation and vary with machine load.

New sets record only the extra ring–planet pairs in the existing version 80 simulation exclusions. Inserting a set remaps its pairs to the copied bodies and preserves the host's world settings. The geometric mechanism check still detects teeth rotated out of phase. If you disengage a planet or want physical tooth contact, revisit the corresponding pair exclusions and ideal gearing together. Older projects retain their saved settings. The [scripted reducer](../examples/engineering/planetary.cadcode) uses a separate assembly definition.
