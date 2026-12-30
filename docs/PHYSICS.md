# CAD → Jolt contract and qualification

The editor's **Simulate** control opens a transient assembly preview in both
standalone CAD and the shared Brickwright SDK. Existing hinge joints have speed
(degrees/s), finite torque limit (Nm), and angle readouts. Run, Pause, Stop motors,
and Reset operate in a dedicated worker at 200 Hz. The first body can explicitly
be fixed as a base (enabled by default). Closing/resetting restores the design;
editing invalidates the preview, and simulation never writes document/history.
Projects can save `simulation.fixBase`; the Scout TT rover saves `false` so its
chassis remains mobile when imported into an empty workspace. Existing documents
without this setting keep the prior default, and a manual preview override stays
outside model history.
Manual previews pause on focus loss. Program-driven controls may continue while
the CAD tab is hidden; page hiding stops them.

Collision geometry still passes the qualified adapter below before simulation.
Axle, slider, pivot and fixed connections can be authored in the shared editor.
Brickwright adapts its block/code commands to the same control API; robot-specific
virtual hubs remain host-owned. A running rigid assembly does not establish
manufactured-mechanism accuracy.

## Implementation

- `@brickwright/cad-physics` pins the qualified MIT JoltPhysics.js fork
  (`1.1.0-bw.12`, [release archive](https://github.com/CrispStrobe/JoltPhysics.js/releases/tag/bw.12-qualified-20261230)).
  Both single-thread compatibility builds include the CCD rebound fix.
  The SIMD build prunes disjoint children in compound sweeps against
  boxes and convex hulls. The other variants and declarations come from bw.11.
- Documents remain millimetres, right-handed Z-up. The adapter converts geometry
  to SI once and uses Z-up gravity. It advances in fixed 1/200 s steps. Body
  poses are deltas relative to the evaluated, world-space CAD geometry.
- Coupled distance sensors validate their rays before applying actuator commands.
  Each sensor samples once after the 5 ms physics step and ignores its own rigid
  assembly. Distance readings use the nearest hit fraction. Editor picking also
  resolves the original part ID.
- Body density, friction, restitution, motion type and mechanical intent are
  explicit versioned metadata. The starting density is a generic 1050 kg/m³
  plastic assumption; it is editable and is not a measured material assignment.
- Mass, center of mass and the complete inertia tensor come from signed
  tetrahedral integrals of the actual evaluated solid, not from overlapping
  collision hulls. Jolt receives an explicit COM offset and full mass/inertia.
  The triangle loop reuses coordinate storage and computes each coordinate sum
  once, with the same floating-point accumulation order.
- Parts connected by fixed mates form one native compound rigid body. Their
  evaluated masses and centers are summed, and their inertia tensors are
  combined using the parallel-axis theorem. This prevents solver drift across
  small shafts and much heavier attached wheels. Every original part retains
  its document identity, editable geometry, world-space pose delta, contact
  material and picking/force interface. A static member fixes its whole rigid
  component; initial part velocities are projected onto the component while
  conserving linear and angular momentum.
- Compound leaves retain their original part IDs. Native part-pair filtering
  removes only the intended mate contacts before narrow-phase collision and
  continuous casts. Separate contact materials remain effective for each part;
  heterogeneous assemblies disable manifold reduction so adjacent parts cannot
  inherit one another's friction or restitution.
  A physics world resolves leaf materials once and retains each body's shape
  handle and native default material for contact callbacks. Compound contacts
  still select the leaf by its native token, and the same friction and
  restitution formulas apply to ground and preview objects.
- With internal collisions disabled, a connected mechanism with at least
  two sliders can use a 2 mm speculative window against loose dynamic
  stock. Jolt searches at the wider distance in those worlds. The adapter
  admits separated candidates past 0.1 mm only between the stock and a
  moving body in a qualifying mechanism. It validates each candidate in a
  narrow pair, including the leaves of a compound. Actual impact candidates
  from continuous collision detection (CCD) have nonnegative depth.
  The native broad phase and manifold face clipping use the world-wide
  search distance. The secondary CCD touch query uses the lesser of the
  penetration slop and speculative distance in the compatibility builds.
- Hinge presets contain separate leaves and a pin, local joint frames, angular
  limits, a hinge constraint and a fixed pin connection. Inserting, duplicating,
  deleting, saving and reopening retain/remap the relevant references.
- References such as the ruler are rendered but excluded from printable meshes,
  mass and simulation. Boolean operations cannot silently absorb reference
  helpers or destroy joints. Combining different densities is refused until a
  composite-material mass model is specified.

## Collision preprocessing

Persistent cache restoration requalifies canonical convex hulls and uses the
same SHA-256 addresses even when native WebCrypto is unavailable.

The shared editor runs preprocessing and Jolt in a dedicated simulation worker,
separate from its ordinary geometry worker. Startup has a 60-second budget and
subsequent worker commands a 10-second budget. Disposal terminates pending work;
model edits invalidate the preview. Headless geometric operations remain
synchronous internally, so other hosts should also run them outside their UI
thread. Collision caches are keyed by the complete geometry SHA-256.

Shape-specific sweep/profile candidates use the original geometry samples.
Retained unions keep useful convex pieces; cutters are applied before the final
compound is checked. A bounded, independently authored BSP partitioner uses
Manifold's solid operations where no construction hint applies. Candidate failure
may retry a whole-mesh decomposition, using the same acceptance gate.

A compound is accepted only after comparison with the evaluated source solid:

- Immutable mesh SHA-256 matches; document geometry key rejects stale evaluation.
- Missing **and** extra solid volumes are measured by independent CSG differences.
  Default total relative difference is at most 2%; default outer bounds deviation
  is at most 0.2 mm. These are preview limits, not a Hausdorff-distance proof or a
  guarantee that every small cavity is clear. Fit-critical openings need probes.
- Maximum 64 vertices per hull, 2048 hulls per evaluated source part and 4096
  per world, including all parts aggregated by fixed mates. Difficult
  geometry is rejected rather than silently replaced with a box or convex hull.
- Each Jolt hull is centered and conditioned near unit size, then wrapped in a
  scaled shape to recover SI geometry. Its hull-building tolerance is bounded by
  a quarter of the declared bounds tolerance (at default, at most 0.05 mm), and
  by a normalized 0.005. A convex contact radius of at most 0.02 mm (also limited
  by the hull size) provides stable small-part contacts. This avoids ill-conditioned millimetre-scale input without
  silently changing the model's physical units.

Jolt manifold/contact-cache distances are explicitly tuned for millimetre-scale
geometry in SI. Sleeping and body-pair contact caching are disabled in this
correctness baseline. A knurl-tip regression covers a real missed-contact case
from metre-scale defaults. Interactive performance tuning must retain this test.

For hinge-connected rigid components, a bounded geometric proof can exclude
their whole native body pair early. Every non-mated pair of qualified convex
hulls must have disjoint axial or radial intervals through a full revolution,
with at least 0.25 mm clearance plus a frame/roundoff reserve. Radial minima use
the complete projected convex hull, including axis-crossing interiors. Frame
uncertainty is scaled by the material's lever arm; uncertain frames, potential
future contacts and proof-budget exhaustion retain native part-pair filtering.
This avoids pathological continuous casting between overlapping compound bounds
while preserving the existing continuous collision mode and geometry gates.

The separation proof assumes an ideal hinge. Optimized hinges use 40 position
iterations, and the world checks actual anchor separation plus rotor radius
times normalized-axis skew before and after every 5 ms substep. Reaching
0.249 mm permanently restores native part-pair filtering for that body pair,
leaving a 0.001 mm cushion inside the geometric reserve. External impulse,
velocity and drag APIs restore filtering before changing an affected body;
nonzero authored initial velocities also retain native filtering. These are
sampled safeguards, not a rollback or a guarantee against arbitrary forces
within a completed substep. The stock Scout motor sequence is separately
runtime-qualified on both normal and debug Wasm, with its full anchor-plus-axis
bound measured at every 200 Hz step.

The gate is deliberately fail-closed. A certificate records a geometric preview
qualification; it does not certify fatigue, manufacturing clearance, friction,
contact stresses, or assembly behavior. Never accept a serialized external
certificate without revalidating its content and native shape creation. Runtime proof objects
are immutable and their hull buffers are hashed again before world creation;
serialized or mutated objects are refused. Cached hulls must pass through
preprocessing/qualification again in the receiving worker.

Reviewed STL library selections can explicitly run the optional headless
`qualifyModelLibrarySTL` adapter. It verifies bytes/conversion, reruns mesh screens
in an isolated session, qualifies the evaluated compound, and creates/steps/destroys
the pinned debug Jolt world. Its separate hash/version/policy-bound report is
curation evidence, never a serialized runtime proof. Its complete versioned report
can be retained in catalogue quality and project provenance; the optional
`qualifyModelLibrarySTLAndAttach` helper runs fresh qualification before returning
a new catalogue snapshot. Existing documents and archived revisions are untouched. See
[model library qualification](MODEL-LIBRARY.md#optional-headless-jolt-collision-qualification)
for the trusted-kernel boundary, worker requirements and intentionally limited
one-step rigid-preview scope.

## Actual checks

Headless tests use the fork's **debug** build to catch binding/refcount misuse:
physical box mass/inertia and translated COM, floor settling, stale-data rejection,
a tube's clear bore and solid wall through actual Jolt ray queries, rotating a
hinge leaf about its fixed pivot, explicit rigid-only treatment of a coil, helper
exclusion, and teardown. Coincident collider-seam rays are not used as fit probes.

`node scripts/qualify-catalog-physics.mjs` runs the entire current catalog through
preprocessing, native shape creation, 200 rigid-preview simulation steps (one second) and
teardown, with transformed source vertices checked against the floor rather
than a rotated aggregate bounding box. It emits `artifacts/catalog-physics.json` and exits nonzero if any
entry is blocked. This is an additional qualification report, not a substitute
for mechanism tests or iPad performance acceptance.

## Required next mechanical work

- Surface native update/capacity errors and allocator telemetry before broad
  arbitrary-scene acceptance; the existing Jolt interface exposes a void Step.
  Native aborts require discarding the worker/module rather than continuing.
- Mate placement and frame/clearance validation, fixed/hinge/slider constraints,
  mate authoring and reaction-force/torque measurement.
- Gear, rack, lead-screw and belt coupling contracts, using the existing fork
  where its measured behavior fits. Tooth/belt templates are not already
  dimensionally or dynamically qualified just because their preview runs.
- A spring needs endpoints, rest length and calibrated stiffness/damping. A
  rigid coil is not an elastic spring. A snap-fit requires an appropriate elastic
  model and calibrated material; a rigid clip is not a deformation simulation.
- Critical cavity/engagement probes, interference checks, independent analytical
  or measured fixtures, energy/momentum tests and real-time iPad budgets.
- Qualify real paired fasteners, pulley/belt tooth profiles, template fits and
  actual board footprints. Current nominal Gridfinity/SBC/pulley constructions
  are starter templates with explicit fit verification requirements.

Further C++/binding changes are authorized by the owner if measured fixtures
show a missing solver capability. Make a reproducer first; do not patch a solver
to hide bad collision geometry or an unconfigured mechanical model.

The current catalog-default qualification records 48 rigid solids passing and
one ruler excluded. This covers the supplied default shapes and a one-second
rigid drop, not all edited variants, paired mechanical assemblies, or elastic
behavior. The JSON report is generated by `npm run verify:physics`.


CrispCAD pins Jolt `1.1.0-bw.12`. The CrispWright host engine pin is
tracked with the [SDK sync](PLAN.md#next). Use `verify:brickwright-sync`
to compare engine integrity and SDK provenance across checkouts.

New Model Library collision reports identify package `bw.12`. The
qualifier uses the debug module inherited from bw.11. Reports from
`bw.9`, `bw.10` and `bw.11` remain readable. Simulation revalidates the
native shapes and geometry before use.

## Gear meshes

A hinge may carry `gearMesh: {joint, ratio}` (project version 8): its gear meshes
with the gear of the partner hinge, and angular rates relative to each hinge frame
satisfy `ω(partner) = ratio · ω(this)`; an external spur pair uses `−z1/z2`. The
gear is the hinge body not shared with the partner hinge. The world builds the
qualified fork's `GearMeshConstraint` (tooth contact at the pitch point, reaction on
both axles) and disables collision between the two gears, which the constraint
replaces. Bodies with `gear` intent qualify for mechanism simulation once meshed.
`session.meshGears(first, second, ratio)` and `unmeshGears` edit the link; copying
remaps it to the copied partner, and removing either hinge removes it. The **Gear
pair** shape (Motion parts) creates two parametric CAD Script gears on a fixed
plate with hinge A driving the meshed pair.

Contact-only gears are not qualified: a test of two hinged, unmeshed involute
gears driven by tooth contact alone gave ratios between 0.06 and 1.0 instead of
0.5. The gears' axles stay fixed until the teeth touch, and then drift by several
millimetres, so tooth contact through convex-decomposed hulls (certified to
0.2 mm) does not hold a mesh. With `gearMesh` the measured ratio matches `−z1/z2`
to 1e-3 and the axles drift less than 0.05 mm (`tests/gear-train-physics.test.ts`).
