# Mechanical review from the CLI

Build the packages first. Run these commands from the repository root. They accept an assembly source or a .bcad project. Results are JSON and no model revision is written.

```sh
node apps/cli/crispcad.mjs validate examples/engineering/planetary.cadcode --mechanical
node apps/cli/crispcad.mjs clearance examples/engineering/planetary.cadcode --joint input --range 0,10 --steps 4
node apps/cli/crispcad.mjs clearance lift.bcad --sweep-all --checks lift-checks.json --steps 12
```

Read `passed` and `conclusive` separately. The former means no error was found. The latter says whether the requested sweeps left unresolved intervals or unavailable motion. For an automated clearance gate, require **both** and examine warnings. The analysis uses the evaluated triangle meshes. Geometry tolerances, material assumptions and the selected motion paths matter.

## Travel and clearance

- The default rest-pose check compares positive-volume overlap. Use `--clearance 0.2` to require an additional 0.2 mm gap. Directly joined bodies usually touch. By default they follow the editor's mechanism-check exemption unless their joint sets `collideConnected`. Overlap of an exempt pair at rest still gives a warning. Set `checkConnected` to true to check these contacts too. List any other intentional exclusions explicitly in `ignorePairs`.
- `--joint` moves body B's subtree and any geared links, including gears riding on a rotating carrier. The range is relative to the authored pose, in degrees for hinges or mm for sliders. The default is the saved limits, or a full turn for a free hinge. A slider without limits requires a range. A range exceeding any driven or coupled limit raises `JOINT_LIMIT_EXCEEDED`.
- `--sweep-all` checks the hinges and sliders separately. Gear couplings remain active in each sweep. Pivots have no unique sweep direction. Closed loops require a path solver and the review reports an unavailable sweep. The result does not cover simultaneous independent control inputs.
- `--steps` sets the number of initial intervals from 1 to 720, default 36. A motion bound uses the maximum travel of the vertices of each link, including the distances between nested pivots. Endpoint gaps can exclude an interval. Otherwise the checker probes intermediate poses, so it can find a thin obstacle missed by both endpoints. Bodies undergoing identical rigid motion need just the rest test. Each reported `firstAt` and `lastAt` is an observed position. Separate collisions can occur within that span.
- `tolerance` limits the residual relative travel per interval in mm, default 0.05. `budget` bounds additional pair probes per sweep, default 1024 and maximum 10000. A recursion depth limit of 24 also applies. Pairs left uncertain appear in `unresolved` with the largest unresolved travel and its interval. For `PROBE_BUDGET`, narrow the range or increase the budget. For unresolved intervals at the motion tolerance, reduce `tolerance`. Persistent flush contact may require an explicit exemption. The error threshold for positive overlap, `minVolume`, defaults to 0.001 mm³. Neither more steps nor a smaller tolerance resolves features missing from the source mesh.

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
