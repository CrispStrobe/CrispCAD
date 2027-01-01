# History: what was finished, and when

This file records finished work: what landed, commits, measured numbers and test results. The open
tasks are in [PLAN.md](PLAN.md), which holds only actionable, scoped tasks (owner's rule, 2026-12-15).
A finished task keeps its P-number here, so references such as "PLAN.md P13" in code comments and
other docs are found under that number in this file. Older history and the reasons behind earlier
decisions are in [CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md); document versions in
[PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md#document-versions).

Newest first.

## 2027-01-01

### FreeCAD `PartDesign::Draft` replay, asymmetric STEP chamfer recognition & user docs (P66)

- **FreeCAD `PartDesign::Draft` replay (`packages/geometry/src/freecad/plan.ts`, `packages/exact/src/freecad-import.ts`, `de-freecad-import.ts`, `tests/freecad-import.test.ts`):**
  Parsed `PartDesign::Draft` (`Base` faces, `NeutralPlane`, `Angle`, `Reversed`), extracted a shared
  `matchFace` helper reusing `.brep` `faceEdges`, and replayed drafts as live `exact-feature`
  `operation: 'draft'` steps verified against FreeCAD's stored shape via `compareSolids` (falling
  back cleanly to the stored shape if a draft uses an unsupported pull direction or geometry).
- **STEP asymmetric two-distance chamfer recognition (`packages/exact/src/step-features.ts`, `de-step-features.ts`, `tests/step-features.test.ts`):**
  Extended `findBlend` / `blendNodes` to detect asymmetric planar bevels (`da !== db`), group them
  by `(size, size2, measuredNormal)` so every edge in a chamfer shares a consistent `measuredOn`
  face reference, and rebuild them with editable `chamferN_d` and `chamferN_d2` parameters. Zero
  schema bump.
- **User-facing documentation (`docs/STEP-FEATURES.md`, `docs/CHANGE-EARLIER-STEP.md`, `docs/FREECAD-IMPORT.md`):**
  Rewrote `STEP-FEATURES.md` and `CHANGE-EARLIER-STEP.md` into clean user How-To and Reference
  guides and documented `PartDesign::Draft` replay in `FREECAD-IMPORT.md`.

Verified locally: `npm run check:i18n` (8,907 German messages, 10,100 references),
`npm run build:packages`, full `tests/freecad-import.test.ts` (24/24 passed) and
`tests/step-features.test.ts` (12/12 passed), and markdown link checks on all updated docs.

### FreeCAD `App::Link` arrays, asymmetric chamfers, `PartDesign::Thickness` shells & user docs (P65)

- **FreeCAD `App::Link` arrays (`packages/geometry/src/freecad/document.ts`, `plan.ts`):**
  Added XML readers (`placementListValue`, `boolListValue`, `vectorListValue`) and expanded
  unscaled `App::Link` arrays (`ElementCount > 0`, `PlacementList`, `ElementList`,
  `VisibilityList`, `LinkTransform`) into grouped CrispCAD linked `instance` nodes, skipping
  owned `App::LinkElement` entries from unshaped-object counts and refusing scaled arrays cleanly.
- **Asymmetric `PartDesign::Chamfer` & `PartDesign::Thickness` replay (`brep-topology.ts`, `plan.ts`, `packages/exact/src/freecad-import.ts`, `de-freecad-import.ts`):**
  Recorded per-face 1-based edge lists (`faceEdges`) during `.brep` topology traversal to map
  FreeCAD `Face<n>` sub-elements to stable CrispCAD face references. Replayed `PartDesign::Chamfer`
  two-distance (`distance2` + `measuredOn`) and distance-and-angle (`angle` + `measuredOn`), and
  `PartDesign::Thickness` (`operation: 'shell'`, open faces, inward/outward, arc/sharp corners),
  every step verified against FreeCAD's stored shape via `compareSolids`. Zero schema bump.
- **User-facing documentation (`docs/FREECAD-IMPORT.md`, `docs/PRINTING.md`, `docs/MESH-REPAIR.md`):**
  Rewrote all three guides into clean, user-oriented How-To and Reference documentation without
  internal developer notes.

Verified locally: `npm run check:i18n` (8,897 German messages, 10,088 references),
`npm run build:packages`, full `tests/freecad-import.test.ts` (24/24 passed), and markdown link
verification across updated docs.

### IGES `130` parameter-range trimming and user-facing documentation overhaul (P64)

- **IGES `130` `TT1`/`TT2` trimming (`packages/exact/src/iges/translate.ts`, `tests/iges-import.test.ts`):**
  Honored optional `TT1` / `TT2` start/end parameter bounds (parameters 13–14) on single-segment
  constant-distance offset lines (`110`) and circular arcs (`100`), with Vitest verification
  (`offset-trim-130.igs`, exact volume/area `< 1e-8`).
- **Professional user-facing How-To & API documentation (`docs/`):**
  Rewrote `docs/CODE-MODE.md` (complete CAD Script API reference covering all 85+ functions in
  `packages/core/src/code-functions.ts`, units, exact `fillet`/`chamfer`/`shell`/`minkowski`/`hull`,
  mechanical 2D profiles, threads/coils/sweeps/lofts/ribs, limits, and runnable examples),
  `docs/SKETCHER.md` (unified 2D/3D sketching & curves guide + full `draw-sketch`/`draw-curve`
  command reference including `center-slot`), `docs/PARAMETERS.md` (named parameters & unit-checked
  formulas), `docs/IGES-IMPORT.md` (user import guide & IGES 5.3 entity/troubleshooting reference),
  `docs/guide/INDEX.md`, `docs/guide/04-sketches-extrusions-and-surfaces.md`,
  `docs/guide/05-code-parameters-and-printing.md`, and `README.md`, removing internal developer
  version notes in favor of clear user workflows and API references.

Verified locally: `npm run check:i18n`, `npm run build:packages`, and 31/31 Vitest across
`tests/code-functions.test.ts` (6/6) and `tests/iges-import.test.ts` (25/25).

### IGES 5.3 ellipsoids (`168`), offset curves (`130`), and CSG boolean trees (`180`) (P63)

- **Exact rational NURBS ellipsoids (`168`) (`packages/exact/src/iges/translate.ts`):**
  Added `168` (Ellipsoid) to `csgPrimitiveFaces`, lowering arbitrary local frames and non-uniform
  `124` transforms into two exact rational degree-(2,2) NURBS `180°` lune patches sharing two exact
  meridian edges (zero degenerate pole edges, exact volume `(4/3)π·LX·LY·LZ`).
- **Constant-distance offset curves (`130` flag 1) (`packages/exact/src/iges/translate.ts`):**
  Added `130` (Offset Curve) lowering for `FLAG = 1` coplanar lines (`110`), circular arcs (`100`),
  and composites/polylines (`102`/`106`, with tangent-continuous joins and exact coplanar line-line
  mitering at sharp corners), with clean refusal of variable-distance (`FLAG ≠ 1`) or spline/non-planar
  offset curves.
- **CSG boolean trees (`180`) (`packages/exact/src/iges/translate.ts`, `packages/exact/src/iges-import.ts`):**
  Parsed IGES `180` postfix (RPN) boolean expressions (`1` union, `2` intersection, `3` difference)
  over primitives `150`–`168`, B-reps (`186`), closed shells (`514` form 1), solid instances (`430`),
  and nested `180` trees, emitting leaf shells in `step` plus an `IgesCsgNode` plan evaluated on the
  exact kernel (`k.union`, `k.intersect`, `k.subtract`) in `importIgesBodies`, preserving linked
  `instance` deduplication when placed repeatedly via `184`/`408`/`412`/`414`/`430`. Updated
  `roots()`, `docs/IGES-IMPORT.md`, and German translations in `de-iges-import.ts`. Zero schema bump.

Verified locally: `npm run check:i18n` (8,885 German messages, 10,069 references),
`npm run build:packages`, and 25/25 Vitest in `tests/iges-import.test.ts` (rotated & non-uniformly
scaled `168` ellipsoids, outward/inward circle and mitered rectangle `130` offset curves, `180`
difference/intersection/compound/assembly-instanced boolean trees to `< 1e-8`, plus refusals).

### IGES 5.3 CSG primitive solids (`150`–`164`) and solid assemblies (`184`) (P62)

- **Exact standalone CSG primitives (`packages/exact/src/iges/translate.ts`, `docs/IGES-IMPORT.md`, `de-iges-import.ts`):**
  Added direct exact closed-shell translation (`csgPrimitiveFaces`) for IGES `150` (Block),
  `152` (Right Angular Wedge, both triangular `LTX = 0` and trapezoidal `0 < LTX < LX`),
  `154` (Right Circular Cylinder), `156` (Right Circular Cone Frustum, both frustum `R2 > 0`
  and pointed cone `R2 = 0`), `158` (Sphere), `160` (Torus), `162` (Solid of Revolution, full
  with axis-segment filtering and partial `0 < F < 1` with Newell-fitted planar end caps), and
  `164` (Solid of Linear Extrusion with Newell-fitted planar end caps), with German error
  translations and zero document schema bump.
- **Solid assemblies (`184`) with per-child transforms (`packages/exact/src/iges/translate.ts`):**
  Extracted reusable `matrixEntity()` for chained `124` transform lookups, added `184`
  Solid Assembly traversal applying each child's `M_i` matrix pointer, updated `roots()` to mark
  referenced children of `162`, `164`, and `184`, and deduplicated repeated rigid placements into
  one `exact-body` plus linked CrispCAD `instance` nodes.

Verified locally: `npm run check:i18n` (8,880 German messages, 10,052 references),
`npm run build:packages`, and 24/24 Vitest in `tests/iges-import.test.ts` (all 8 primitive types
`150`–`164` verified to `< 1e-8` on analytical volume and surface area, plus `184` assembly with
`124` transforms and linked `instance` deduplication).

## 2026-12-31

### IGES 5.3 array subfigure instances (`412`/`414`), solid instances (`430`), and analytic offset surfaces (`140`) (P61)

- **Assembly arrays & solid instancing (`packages/exact/src/iges/translate.ts`):**
  Implemented IGES `412` (Rectangular Array Subfigure Instance: scale, origin, column/row grid,
  Z rotation, DO/DON'T position list), `414` (Circular Array Subfigure Instance: center, radius,
  start/delta angles, DO/DON'T position list), and `430` (Solid Instance with `124` placement).
  Updated `roots()` to mark referenced targets of `140`, `412`, `414`, and `430`. Repeated rigid
  placements automatically deduplicate into one `exact-body` plus linked CrispCAD `instance` nodes.
- **Exact analytic offset surfaces (`packages/exact/src/iges/translate.ts`, `docs/IGES-IMPORT.md`, `de-iges-import.ts`):**
  Added IGES `140` (Offset Surface) lowering for analytic planes (`108`/`190`), cylinders (`192`),
  cones (`194`, radius offset `Δ / cos α`), spheres (`196`), and tori (`198`) using the offset
  indicator vector `(NX, NY, NZ)` and scaled offset distance `D`, with clean refusal for non-analytic
  base surfaces and full German error translations. No document schema bump.

Verified locally: `npm run check:i18n` (8,877 German messages, 10,032 references),
`npm run build:packages`, and 23/23 Vitest in `tests/iges-import.test.ts` (including 3×2 `412`
rectangular array with DON'T list, 6-position `414` circular array with DO list, `430` solid
instances with `124` transforms, and `140` offset cylinder + offset plane to `< 1e-8`).

### IGES 5.3 universal ruled surfaces (`118`), composite `120`/`122` profiles, and analytic `190`–`198` parameter-space trims (`142`) (P60)

- **Clean-room NURBS compatibility & universal ruled surfaces (`packages/exact/src/iges/geometry.ts`, `translate.ts`):**
  Added exact homogeneous-coordinate `nurbsClampRange`, `nurbsElevateDegree`, and
  `nurbsMakeCompatible` (Boehm knot insertion + piecewise Bézier degree elevation + knot-vector
  unification). IGES entity `118` (Ruled Surface) now lowers any pair of supported curves
  (line-to-arc, unequal-sweep arcs, and B-splines of differing degrees, knot vectors, or trimmed
  ranges) to an exact rational B-spline surface.
- **Composite generatrix/directrix expansion (`packages/exact/src/iges/translate.ts`):**
  Added `facesOf()` expansion for untrimmed surfaces of revolution (`120`) and tabulated
  cylinders (`122`) driven by `102` composite curves or `106` polylines, emitting one smooth
  analytic/revolved/extruded face per segment for closed-shell stitching (e.g., multi-step shafts
  and extruded rounded slots).
- **Analytic parameter-space-only `142` trimming (`packages/exact/src/iges/translate.ts`, `docs/IGES-IMPORT.md`, `de-iges-import.ts`):**
  Extended `boundaryCurve()` for `142` curves with `CPTR = 0, BPTR ≠ 0` to lift any 2D trimming
  curve exactly onto `190` plane surfaces (honoring global unit and transform scale) and straight
  iso-parameter lines onto analytic `192`–`198` cylinders, cones, spheres, and tori (in addition
  to B-spline surfaces). Updated `docs/IGES-IMPORT.md` and German IGES translations. No document
  schema bump.

Verified locally: `npm run check:i18n` (8,874 German messages, 10,021 references),
`npm run build:packages`, and 22/22 Vitest in `tests/iges-import.test.ts` (including incompatible
deg-2↔deg-3 ruled B-splines, quarter-circle-to-line duct transition, composite `120` stepped
shaft, composite `122` extruded slot, and inch-scaled `190`/`192` parameter-space-only `142`
cylinder to `< 1e-8`).

### Exact 3D `minkowski`, convex-polygon `minkowski2d`, oriented 8-sphere box `hull`, and Manifold off-origin `minkowskiSum` fix (P59)

- **Exact 3D `minkowski(...)` lowering (`packages/exact/src/lower-cad-script.ts`):**
  Implemented `lowerMinkowski` with nested `minkowski` flattening and affine transform tracking:
  - Spheres → summed-radius `k.sphere` at summed center.
  - Same-orientation boxes + optional spheres → `k.box` or all-edge filleted rounded box
    (`k.fillet(k.box([W+2r, D+2r, H+2r]), r, 'all')`, 6 planes + 12 cylinders + 8 spheres).
  - Parallel cylinders + optional spheres → `k.cylinder` or exact 360° `k.revolve` rounded-edge
    cylinder (2 planes + 1 cylinder + 2 tori, verified STEP round-trip).
  - Parallel-axis slabs (boxes, cylinders, untapered/untwisted prisms) → `k.extrude` of exact
    `minkowski2d` over projected cross-sections across summed Z extents.
  - Pure convex polyhedra (including arbitrarily rotated boxes) → 3D `convexHull` of pairwise
    vertex sums + `k.polyhedron` (bounded by vertex-pair budget and `MAX_POLYHEDRON_FACES`).
- **Convex-polygon `minkowski2d` & oriented 8-sphere box `hull` (`packages/exact/src/lower-cad-script.ts`):**
  Added 2D monotone-chain `convexHull2d` so `minkowski2d` lowers arbitrary sums of convex
  polygons plus optional circular disks (with nested `minkowski2d` flattening). Generalized
  `lowerHull` of equal spheres to detect arbitrarily oriented 8-corner boxes (via 3D convex hull
  orthogonal-triple search) in addition to axis-aligned boxes.
- **Manifold off-origin `minkowskiSum` bug fix & additive faceting bounds (`packages/geometry/src/kernel.ts`, `faceting.ts`):**
  Caught via exact-vs-Manifold cross-checking: `manifold-3d`'s `minkowskiSum` erroneously extends
  results back to the origin when the second operand does not contain `(0, 0, 0)` (~5.5–6.1%
  volume inflation). Fixed in `kernel.ts` by centering both operands around their bounding-box
  centers before `minkowskiSum` and translating back by `ca + cb`. Separated `minkowski` from
  `hull` in `faceting.ts` so operand sag tolerances sum additively rather than taking `max`.
  No document schema bump.

Verified locally: `npm run build:packages`, `npm run check:i18n`, and 90/90 Vitest across
`tests/exact-script-lowering.test.ts` (6/6), `tests/exact-backend.test.ts` (8/8),
`tests/mcp-exact.test.ts` (3/3), `tests/openscad-language.test.ts` (34/34), and
`tests/code-examples.test.ts` (39/39), plus `tests/reference-parts.test.ts`.

### Centered slot (`Slot from its middle`) UI/CLI/MCP parity and 44 px coarse touch targets (P58)

- **Core & MCP (`packages/core/src/sketch-edit.ts`, `draw-commands.ts`, `command-registry.ts`, `apps/mcp/host.mjs`):**
  Updated `SketchDraft.slot()` to return `{ curves, centerline }` and added
  `SketchDraft.centredSlot(m, end, r)`, placing a symmetric slot about `m` with a `midpoint`
  constraint on its centerline. Exposed `center-slot X,Y X,Y <width>` in `draw-sketch` and
  `cad_draw_sketch`.
- **Interactive 2D sketcher & touch targets (`packages/editor/src/icons.ts`, `sketcher.ts`, `style.ts`):**
  Added `'Draw slot from middle'` icon and the `'center-slot'` (`'Slot from its middle'`) tool
  inside the `Slot` flyout (3-click flow: midpoint → end center with full center-to-center
  `Length` live input → `Width` live input with `line-distance` constraint). Bumped coarse-pointer
  (`.curve-row` buttons and `.sketch-live input`) touch targets from `40px` to `44px`. Updated
  German translations (`packages/core/src/locales/de-editor.ts`). No document schema bump.

Verified locally: `npm run check:i18n` (8,872 German messages, 10,021 references), `npm run build`,
42/42 Vitest (`tests/p56-sketch-mcp-parity.test.ts` + `tests/sketch-drawing.test.ts`), and 6/6
Playwright E2E on both `chromium` and `ipad` (`tests/browser/sketch-shapes-parity.spec.ts`,
verifying 44 px touch targets, 7-curve/1-area/0-open-ends topology, and exact extruded volume).

### Exact B-rep 2-sphere capsules, polygonal pyramids/wedges, and mechanical CAD Script examples (P57)

- **Exact 2-sphere & collinear-sphere capsules (`packages/exact/src/lower-cad-script.ts`):**
  Extended `lowerHull` to drop strictly contained spheres and lower any 2-sphere hull (equal
  or unequal radii, arbitrary 3D orientation) and collinear equal-sphere hulls via a single
  exact 360° meridian `k.revolve` (producing 2 true spherical caps + 1 true cylinder or cone,
  exact STEP round-trip). Fixed `slabBasis` handedness when `axis` points along `-Z` so
  `[u, v, axis]` is always right-handed.
- **Exact polygonal pyramids & convex wedges (`packages/exact/src/lower-cad-script.ts`):**
  Extended `lowerProfileExtrude` to lower `scaleTop = [0, 0]` on any simple straight-edged
  polygon (centered, oblique, or concave) as an exact pyramid polyhedron, and single-axis
  zero tapers (`[sx, 0]` / `[0, sy]`) on convex polygons as exact wedge/ridge polyhedra via
  `convexHull` + `k.polyhedron`. Verified negative-X full and partial `revolveProfile` parity
  against Manifold.
- **Four new mechanical CAD Script examples (`packages/core/src/code-examples.ts`, `docs/CODE-MODE.md`):**
  Added bilingual (EN/DE) examples `slotted-plate` (`roundedRectangle2d`, `slot2d`,
  `regularPolygon2d`), `bolt-flange` (`polarRepeat2d`, `polarRepeat`), `symmetric-bracket`
  (`repeat2d`, `mirror2d`), and `horizontal-bore-block` (`teardrop2d`), bringing shipped
  examples from 34 to 38. No document schema bump.

Verified locally: `npm run build:packages`, `npm run check:i18n` (8,871 German messages,
10,020 references), and 80/80 Vitest across `tests/exact-script-lowering.test.ts` (5/5,
including Exact vs Manifold verification of all 4 new examples), `tests/code-examples.test.ts`
(39/39), `tests/exact-backend.test.ts` (8/8), and `tests/reference-parts.test.ts` (28/28).

### IGES/MCP soundness fixes and rounded-rectangle / across-flats CLI & MCP parity (P56)

- **IGES `roots()` reference scanning (`packages/exact/src/iges/translate.ts`, `docs/IGES-IMPORT.md`):**
  Follow-up to `2503ddc` and `754d1c7`: extended `roots()` to scan `141` Boundary model-space
  and parameter-space curve pointers (`CRVPTR_j`, `PSCPTR`), `504` Edge List curve/vertex-list
  pointers (`CURV`, `SVLP`, `TVLP`), and `508` Loop edge-list and p-curve pointers so logically
  grouped (`subordinate = 2`) or independent curves owned by a B-rep solid or bounded surface no
  longer leak into `roots()` as spurious wireframe skip warnings. Updated `docs/IGES-IMPORT.md`
  to remove already-supported entities 104, 112, and 114 from the refused list.
- **Consistent CLI/MCP time limit on geometry worker (`apps/mcp/host.mjs`, `de-mcp.ts`):**
  Follow-up to `63587cb`: passed `seconds` (`options.commandSeconds ?? DEFAULT_COMMAND_SECONDS`)
  into `createWorkerClient(seconds)` so `--command-seconds` raises the geometry worker timeout
  alongside the exact worker timeout (preserving `'Geometry exceeded 30 seconds'` at 30 s).
- **Rounded-rectangle & across-flats/across-corners parity (`packages/core/src/face-sketch-commands.ts`, `draw-commands.ts`, `command-registry.ts`, `apps/mcp/host.mjs`, German locales):**
  Added `--corner-radius <mm>` (MCP `cornerRadius`) for `--rect` in `face-sketch` /
  `cad_sketch_on_face` (using `createRoundedRectangleProfile` for exact 4-arc cylindrical corners),
  `--across-corners` (MCP `acrossCorners`) for `--polygon`, and `rounded-rect X,Y X,Y <radius>`
  plus `polygon X,Y X,Y <sides> [across-flats]` in `draw-sketch` / `cad_draw_sketch`, with full
  German translations (`npm run check:i18n`: 8,871 messages, 10,020 references). No document schema bump.

Verified locally: `npm run build:packages`, `npm run check:i18n`, and 30/30 Vitest across
`tests/iges-import.test.ts` (21/21, including new logically grouped 504/141 test),
`tests/p56-sketch-mcp-parity.test.ts` (3/3), `tests/code-2d-handles-and-mcp.test.ts` (3/3),
and `tests/mcp-face-sketch.test.ts` (3/3).

## 2026-12-30

### P51. Land the v122 SDK on CrispWright main

[CrispWright #3057](https://github.com/CrispStrobe/crispwright/pull/3057) pins CrispCAD `2e771b35`
and the 22 refreshed robot projects. The required source gate and the production browser check
passed. The landed merge tree matches the verified candidate. The earlier web qualification
checked all 957 SDK assets, 22 archives, desktop CAD, emulated iPad touch, Quasar's full program
and Stop/Reset, and the CAD-disabled build.

### Honor the CLI and MCP time limit for exact work

The exact worker previously stopped after 60 seconds even when the command had a longer time
limit. Its timer now uses the same resolved budget as the CLI or MCP command. The CLI saved the
663-face NIST CTC 02 B-rep as one exact body with a 120-second limit. The kernel reported 68.6 s
and 823 MiB of WASM memory on the VPS. A short-limit import stopped with the saved project
byte-for-byte unchanged. The package build, translation check and 11 exact and loss-guard tests passed.

### P6. Keep scalar surface parameters out of IGES references

In NIST CTC 02, the solid was at directory entry 3 and several conical surfaces used a 3°
semi-angle. The root scan mistook the angle for a reference to the solid. It now reads only
the pointer positions for each analytic surface type and form.

Six of the ten generated IGES files produce one exact solid, including CTC 02 in B-rep mode.
Against the independent STEP measurements, the recovered solids agree within 0.0021% on volume,
0.0001% on area and 0.000001 mm on bounds. The build, translation check and 20 IGES tests passed.
See [the corpus notes](IGES-IMPORT.md#nist-combined-test-cases) for the other four inputs.

### P6. Import logically grouped IGES solids

An Open CASCADE 7.7 export put its type 186 solid in a type 402 group and marked the solid as
logically dependent. The IGES reader skipped the solid because it accepted only independent
entities as roots. Standalone geometry with logical-dependence status 02 now qualifies as a root.
Physical-dependence and topology references still prevent duplicate imports.

The unmodified CC0 plate fixture imports as one exact 80 × 50 × 10 mm body with two through-holes.
It measures 35,978.761 mm³ in volume and 10,801.062 mm² in surface area, matching the analytic
values. All 19 IGES tests passed, including registry and MCP coverage. The CLI saved the plate
and reproduced those measures on reopening. [Fixture source and checksum](IGES-IMPORT.md#provenance-clean-room)

### P41. Recheck USD BRep 1.1.0 and 2.0.0

Ran the elbow union from `tests/exact-kernel-base.test.ts` and the rounded tetrahedron from
`tests/exact-cross-check.test.ts` against the upstream Linux x86-64 Python wheels for 1.0.2,
[1.1.0](https://github.com/NVIDIA-Omniverse/usd-brep/releases/tag/v1.1.0) and
[2.0.0](https://github.com/NVIDIA-Omniverse/usd-brep/releases/tag/v2.0.0). Intersecting a box with
a tilted box produced the same four face planes as the tetrahedron fixture. Its unrounded volume
was 4,500 mm³ in all three wheels.

- The elbow loses 5.099% of the reference volume in one multi-part union and 98.737% when
  joined pairwise in the same order. The multi-part result reports two manifold solids and is
  smaller than the control with the ball omitted. Rotating the ball around its center yields
  one solid within 0.01% of the reference in every wheel.
- For a 2 mm fillet on the tetrahedron, the inner offset tetrahedron expanded by a 2 mm sphere
  gives a reference volume of 4,047.047 mm³. The kernel reports 4,049.057 mm³ in 1.0.2
  (+0.050%) and 4,042.261 mm³ in the newer wheels (−0.118%). All three yield the same
  4,039.430 mm³ tessellated volume at 0.001 mm chord tolerance. The 0.5 mm fillet's kernel
  volume is within 0.002% of its reference. The rounded box control agrees to 0.00005 mm³.

The probe measured upstream behavior. CrispCAD keeps its existing WASM pin and P23a checks.

### P2. Verify the CrispWright browser gates

[Run 49448611039](https://github.com/CrispStrobe/crispwright/actions/runs/49448611039) timed out
waiting for the RISC-V `Average decimal readings` example. The log shows the exact wait that
failed and leaves attribution to #2796 unconfirmed. CrispWright `acb11928a` waits for the compiler
selector to enable and reach the server route. `3325a675b` also waits for the applied board,
rendered profile and loaded examples catalog. The exact browser verifier passed in the production
job in [run 52771647393](https://github.com/CrispStrobe/crispwright/actions/runs/52771647393).

The soft-shadow build `6251542c3e` passed and deployed to Pages in
[run 51983368768](https://github.com/CrispStrobe/crispwright/actions/runs/51983368768). The later
`5643134172` passed all 41 browser shards and deployed to Pages in
[run 52771647270](https://github.com/CrispStrobe/crispwright/actions/runs/52771647270). At the time
of this check, Pages had published `5643134172` and Vercel had deployed `ed4f1b4203` in
[run 52800255321](https://github.com/CrispStrobe/crispwright/actions/runs/52800255321).

### Correct the CrispWright release handoff

Verified that `main` requires `full CI requested` and that the workflow uses it to report the
selected PR checks. The handoff records the required check, the optional CI labels and the wait
for the active production build before merging the verified commit.

### Correct the v122 flange round-trip check

The flange and four polar-patterned lugs overlap at the rim. The
round-trip check added both volumes without subtracting the shared
134.98 mm³. Its analytic union volume is 10,879.51 mm³. The faceted
CAD result is 10,869.20 mm³. The check now accounts for the shared
volume and allows 20 mm³ for circle faceting.

All 83 checks passed against the real CrispWright project writer and
loader, including the v122 polar patterns.

### Release and adopt Jolt bw.12

The [bw.12 release](https://github.com/CrispStrobe/JoltPhysics.js/releases/tag/bw.12-qualified-20261230)
ships the qualified CCD fix in the scalar and SIMD single-thread
compatibility modules. The packed archive passed nine export
initialization checks, the 16 wall impacts and eight support drops,
gear, rotor, motor-block and exact rope trajectory checks on both
compatibility modules. The other runtime payloads come from bw.11.

CrispCAD pins the public release URL and SHA-512. A clean install
produced a 957-file BrickWright SDK at `72009435`. Its worker passed
Quasar, Titan and Cyclone in the shared Chromium with both bundled
engine payloads verified against the release. All six full robot cycles,
99 focused tests, 24 speculative-contact cases and eight fast-impact
comparisons passed. Model Library reports from bw.9 through bw.11
still load and new reports record bw.12.

### Qualify a native CCD rebound fix

A parallel wall 1 mm away delayed restitution by one solver step in
four fast-impact trials on bw.11. The native candidate limits the
secondary touch query to the lesser of the penetration slop and
speculative distance. The four impacts now reverse from 2.4 m/s to
about −0.24 m/s on the first step.

Both production compat modules in the candidate pack passed all 16
[wall cases and eight support drops](ROBOT-REDESIGN.md#checking-ccd-rebound-timing)
at 200 and 400 Hz. The eight drop measurements were identical on bw.11
and the candidate. The fork regressions retained the non-gear hash
`f7b0121879392938`. All nine exports initialized.

CrispCAD at `a3f18260` built against the packed candidate and passed the
24-case speculative-contact probe, eight fast-impact comparisons, and
all six full robot cycles. A worker-only build using the production
Vite settings passed the Quasar, Titan and Cyclone checks in Chromium.
Both engine payloads in the bundle matched the candidate byte for
byte. The candidate version is `1.1.0-bw.11-ccd.1`. The current
CrispCAD dependency is bw.11.

### Exact B-rep lowering for disk `minkowski2d`, tapered/twisted `extrudeProfile`, and co-planar prism `hull`

- **Exact `minkowski2d` (`packages/exact/src/lower-cad-script.ts`, `face-names.ts`):**
  Lowered planar Minkowski sums with disk (`circle2d`, optionally moved/rotated/uniformly
  scaled) and axis-aligned rectangle operands to exact B-rep profiles via `k.profile.offset(..., true)`
  and exact translation/summed rectangles, producing true cylindrical corner faces and stable
  offset/corner face names (`profileSource` `case 'minkowski'`). General polygon+polygon
  Minkowski sums still refuse cleanly.
- **Exact tapered & twisted `extrudeProfile` (`packages/exact/src/lower-cad-script.ts`):**
  Lowered uniformly tapered extrusions (`k.cone` analytical cone frustums for centered circles,
  `k.sweep` with scale for general/curved/off-center/holed profiles), non-uniform positive tapers
  (`k.loft` ruled loft, splitting top-level `subtract2d`/`union2d`), point-apex circle cones
  (`scale = 0`), and twisted / twisted+tapered extrusions (`k.sweep` with twist + scale).
- **Exact co-planar-slab prism `hull` (`packages/exact/src/lower-cad-script.ts`):**
  Lowered `hull(...)` of parallel right prisms sharing the same start and end planes (equal or
  unequal cylinders, mixed boxes + cylinders, and curved `extrudeProfile` prisms, in any
  orientation) via `k.profile.hull(...)` + `k.extrude(...)` + `rigid(...)`, preserving true
  cylindrical faces, tangent planes, and stable face names. Pure polyhedral hulls of differing
  heights continue via 3D `convexHull`, and uneven-height cylinder hulls still refuse cleanly.
- **Cross-check faceting bounds (`packages/geometry/src/faceting.ts`):**
  Added `minkowski` to `profileFaceting`, delegated twisted `profile-extrude` faceting to
  `sweepFaceting`, and refined twisted `steps` in `finerShape` so Exact vs Manifold cross-checks
  bound chord/twist discretization accurately. No document schema bump.

Verified locally: `npm run build:packages`, `npm run check:i18n`, and 9/9 Vitest suites
(91 passed, 4 expected fail) including new `tests/exact-script-lowering.test.ts` (3/3 with live
Exact vs Manifold cross-check and STEP round-trip), `tests/exact-cross-check.test.ts` (30/30),
`tests/reference-parts.test.ts` (28/28), `tests/sweep.test.ts` (10/10),
`tests/exact-backend.test.ts` (8/8), and `tests/mcp-exact.test.ts` (3/3).

### Interactive 2D sketcher & face-sketch shape UI parity (P55)

- **Core rounded-rectangle profile (`packages/core/src/sketch-modify.ts`, `index.ts`):**
  Added `createRoundedRectangleProfile(width, depth, radius, center, angleDeg)` producing
  exact 4-arc filleted profiles (`bulge = sqrt(2) - 1`), cleanly handling sharp, stadium,
  circle, and rotated degeneracies while validating positive dimensions and corner radius bounds.
- **Interactive 2D sketcher (`packages/editor/src/sketcher.ts`, `icons.ts`, `style.ts`):**
  Added `Rounded rectangle` as a variant in the `Rectangle` toolbar flyout (persistent
  `Corner radius` field visible before click 1, default `3 mm`, clamped fillet preview,
  exact 8-curve closed profile) and `Measure across flats` toggle on the `Polygon` tool
  (live `Across flats` input computing `r = (flat / 2) / cos(pi / n)` for exact wrench/nut
  pockets on planes and 3D faces). Updated `.sketch-live button.icon-button` on
  `@media(pointer:coarse)` from `42px` to `44px` (`min-width`/`min-height: 44px`).
- **Sketch panel parity & German i18n (`packages/editor/src/sketch-panel.ts`, `packages/core/src/locales/de-editor.ts`):**
  Added `Make rounded rectangle` (`Width`, `Depth`, `Corner radius`), slot `Angle (°)`,
  and polygon `Across flats` + `Angle (°)` inputs, plus all German translations
  (`npm run check:i18n`: 8,867 messages, 10,013 references). No document schema bump.

Verified locally: `npm run build`, `npm run check:i18n`, 67/67 Vitest across
`tests/sketch-rounded-rect.test.ts` (3/3, including Manifold + Exact B-rep 4-cylinder
check), `tests/sketch-modify.test.ts`, `tests/sketch-made.test.ts`, and
`tests/sketch-drawing.test.ts`, plus 4/4 Playwright in
`tests/browser/sketch-shapes-parity.spec.ts` on `chromium` and `ipad` (verifying 44 px
touch targets, exact 8-curve rounded-rectangle extrusion, and exact 7 mm across-flats
hex nut pocket cut on a 3D face).

### Scope speculative contact admission to slider mechanisms

Jolt can still find candidates within 2 mm in a qualifying world.
The CAD adapter only admits the wider candidates between moving
parts in a connected mechanism with two or more sliders and loose
dynamic stock. It admits unrelated speculative candidates up to
0.1 mm and retains real CCD hits. Compound material tests now cover
both ordinary and wide-search worlds.

The [24-case probe](ROBOT-REDESIGN.md#contact-prediction-outside-the-mechanism)
failed 28 checks on the old adapter and passed with both scalar and
SIMD Jolt after filtering. All six full robot cycles and 135 focused
tests passed. The focused set includes Vector at 200 and 400 Hz.
Hermes's largest paired crate height difference fell from 0.98 to
0.12 mm. A separate fast-impact control reproduced the native
secondary-touch query's one-step restitution delay when a nearby
wall is within the world-wide search window.

## 2026-12-29

### CAD Script pattern & symmetry combinators (`polarRepeat`, `polarRepeat2d`, `repeat2d`, `mirror2d`) & exact reflected-profile orientation fix (v122, P54)

- **Native 3D & 2D pattern/symmetry combinators (`packages/core/src/code.ts`, `code-profiles.ts`, `code-functions.ts`, `code-numbers.ts`):**
  Added `polarRepeat(count, [ax, ay, az], shape[, sweep])`, `polarRepeat2d(count, profile[, sweep])`,
  `repeat2d(count, dx, dy, profile)`, and `mirror2d(nx, ny, profile)`, matching feature-level
  circular sweep spacing (`360 / count` for full turns, `sweep / (count - 1)` for partial sweeps)
  and exposing `Count`, `Sweep angle`, `Spacing X`, and `Spacing Y` direct-edit slots.
- **Exact B-rep reflected 2D profile orientation fix (`packages/exact/src/lower-cad-script.ts`):**
  Fixed a pre-existing bug where negative-determinant 2D `scale` / `affine` transforms
  (including `scale2d(-1, 1, …)` and `mirror2d`) inverted the planar face normal to `-Z`,
  causing `extrudeProfile` to extrude downward (`z = -h..0`) and fail cross-check against
  Manifold; added `orientProfileUp` to re-orient reflected 2D profiles back to `+Z` while
  preserving exact analytical arcs and cylindrical faces.
- **Document version 122 gating (`CAD_SCRIPT_PATTERNS_DOCUMENT_VERSION`):** Added v122 upgrade
  in `code-revision.ts`, refusal at v121 or below in `document.ts`, German translations
  (`npm run check:i18n`: 8,862 messages, 9,996 references), a v122 round-trip case in
  `scripts/verify-brickwright.mjs`, and full Manifold + Exact B-rep + export + v121 refusal
  coverage in `tests/code-patterns-2d-3d.test.ts`.

Verified locally: `npm run build`, `npm run check:i18n`, `node --check scripts/verify-brickwright.mjs`,
and 21/21 Vitest across `tests/code-patterns-2d-3d.test.ts`, `tests/code-functions.test.ts`,
`tests/code-2d-shapes.test.ts`, and `tests/code-2d-handles-and-mcp.test.ts` (plus 12/12 on
incoming `tests/atlas-forklift.test.ts`).

### Six robot cycle checks and Atlas front support

`review-robots.mjs --cycles` runs the six [motion
scenarios](ROBOT-REDESIGN.md#full-cycle-cli-checks) from catalog factories
or manifest-verified CrispWright archives. Failed checks report the
part IDs, reading, threshold and time, and render the solved pose.
The 11 solver runs on the generated archives reproduced the factory
motion reports byte for byte. The original Atlas archive failed the
new gate and produced a render for the 1.1 s fork-height error.

Two CAD Script pads beneath the Atlas mast support the chassis after
it settles. At 1.1 s the fork tip rose from 3.83 mm in the original
model to 27.35 mm at 200 Hz and 27.43 mm at 400 Hz. The pallet rose
15.00 and 15.05 mm in the supported runs. Regenerated the chassis
collision asset and the two Atlas previews. The focused Atlas test
holds the tilt while settling and measures the crate's lowest point.

The isolated [contact probe](ROBOT-REDESIGN.md#contact-prediction-outside-the-mechanism)
measured a 3.16 mm path change at 200 Hz under 2 mm contact prediction
even though the moving box's free path clears the wall. The catalogue
audit identified Titan, Cyclone, Hermes and Vector as scenes where the
wider window applies.

The package build, Atlas collision generator and all 68 static presets
passed. Across the focused run and the Atlas rerun, all 94 tests in
eight suites passed. CrispWright's packager generated all 22 project
archives. The SB3 compatibility proof passed 82 checks through
document version 121. The translation check passed.

### Direct-edit 3D handles for v112/v121 2D profiles (`let` bindings) & MCP `cad_sketch_on_face` parity (no schema bump)

- **CAD Script direct-edit handles & named `let` profile traversal (`packages/core/src/code.ts`, `code-numbers.ts`):**
  Exposed `CodeSourceMap.profile(name)` and `CodeSourceMap.profiles`, added
  `PROFILE_SLOTS` and localized labels (`Teardrop radius`, `Overhang angle`,
  `Slot length`, `Slot width`, `Corner radius`, `Sides`, `Across flats`,
  `Across corners`) for `teardrop2d`, `slot2d`, `roundedRectangle2d`, and
  `regularPolygon2d`, resolved named 2D profile `let` bindings in
  `profileArguments` (deduplicating reused scalars by source offset), and
  included `map.profiles` in `editScriptNumber` scalar validation so both
  viewport 3D drag handles (`scriptNumberMotion`) and `script-number set` work
  directly on `let`-bound 2D profiles.
- **MCP `cad_sketch_on_face` parity (`apps/mcp/host.mjs`):**
  Extended `cad_sketch_on_face` with `slot: [length, width]` (`--slot`),
  `polygon: [sides, acrossFlats]` (`--polygon`), `angle` (`--angle`), and
  `upTo` / `offset` (`up-to <face> --offset <mm>` on `extrude`/`cut` and
  `--up-to` / `--offset` on `edit`), bringing MCP into full parity with
  `face-sketch`.

Verified locally: `npm run build`, `npm run check:i18n` (8,859 German messages,
9,990 literal/template references), and 28/28 Vitest across
`tests/code-2d-handles-and-mcp.test.ts`, `tests/code-numbers.test.ts`,
`tests/mcp-face-sketch.test.ts`, and `tests/code-2d-shapes.test.ts`.

### CAD Script 2D shape primitives (`slot2d`, `roundedRectangle2d`, `regularPolygon2d`) (v121)

- **Native 2D mechanical profiles (`packages/core/src/code-profiles.ts`, `code-functions.ts`):**
  Added `slot2d(length, width[, segments])` (centered obround/stadium slot along X),
  `roundedRectangle2d(width, depth, radius[, segments])` (centered rounded rectangle
  with exact quarter-circle corners and clean degeneracies to rectangle, stadium, or
  circle), and `regularPolygon2d(sides, acrossFlats[, acrossCorners])` (centered 3–64-gon
  sized across flats by default for hex nut traps, or across corners when `acrossCorners = 1`).
  `slot2d` and `roundedRectangle2d` attach `ProfileArcs` so exact B-rep extrusions,
  STEP exports, and exact 2D technical drawings retain true cylindrical faces and circular
  arcs with zero kernel changes.
- **Empty profile collapse (`packages/core/src/code.ts`):** Collapsed `extrudeProfile`
  and `revolve` on empty 2D profiles (e.g. zero-size `slot2d`, `circle2d`, `rectangle2d`)
  to `{kind: 'empty'}` after argument validation, matching `sweep` and `coil` so
  downstream CSG unions stay manifold.
- **Document version 121 gating (`CAD_SCRIPT_2D_SHAPES_DOCUMENT_VERSION`):** Added
  version 121 upgrade in `code-revision.ts`, refusal at version 120 or below in
  `document.ts`, German translations (`npm run check:i18n`: 8,853 messages, 9,982
  references), a v121 round-trip case in `scripts/verify-brickwright.mjs`, and unit/exact
  B-rep/drawing-arc coverage in `tests/code-2d-shapes.test.ts`.

Verified locally: `npm run build`, `npm run check:i18n`, `node --check scripts/verify-brickwright.mjs`,
and 37/37 Vitest across `tests/code-2d-shapes.test.ts`, `tests/code-functions.test.ts`,
`tests/profile-engine.test.ts`, and `tests/code.test.ts`.

### v110–v120 regression sweep, detail-view centerlines, and P53 face-sketch / clash CLI

- **v110–v120 regression sweep & menu fix:** Ran all 48 Vitest suites added or
  modified since release 0.2.0 (`560901b8..01bcb89`, 429 tests) on document
  version 120; 47/48 passed immediately and `tests/editor-menu.test.ts` caught
  a stale `apps/macos/EditorMenu.generated.swift` (missing `offset-pull`,
  `toggle-guides`, and `clear-guides`) and a missing `offset-pull` entry in the
  expected exact-menu list. Regenerated `EditorMenu.generated.swift` via
  `node scripts/generate-mac-menus.mjs` and updated `tests/editor-menu.test.ts`
  (9/9 passed; 48/48 suites green).
- **Detail-view clipped centerlines & seam merge (`drawing-detail.ts`,
  `drawing-hole-centers.ts`):** Aligned angled bolt-circle hole center marks
  radially toward the pitch-circle center (preserving axis-aligned cardinal
  marks), clipped hole center marks and bolt-circle pitch arcs analytically into
  magnified `Detail A` views across PDF, SVG, DXF, and DWG, and fixed a
  parameter-seam split in `clipEllipse` where full circles/ellipses straddling
  the `0 / 2π` seam previously broke into two separate arcs.
- **P53 face-sketch shapes & headless `clash` command (no schema bump):**
  Added `--slot <length>x<width>` (exact semicircular-arc bulges `[0, 1, 0, 1]`),
  `--polygon <sides>x<across-flats>` (regular N-gon / hex nut traps), and
  `--angle <deg>` rotation to `face-sketch` (`packages/core/src/face-sketch-commands.ts`),
  plus a read-only headless `clash` (alias `overlaps`) interference and
  clearance command (`clash [clearance <mm>] [min-volume <mm3>]`) wired into
  `DesignMeasureHost` (`packages/core/src/command-registry.ts`,
  `packages/geometry/src/analysis/design-measure.ts`).

Verified locally: full build (`npm run build`), German translations
(`npm run check:i18n`: 8,850 messages, 9,979 references), 44/44 Vitest across 8
suites (`tests/face-sketch-shapes-and-clash.test.ts`, `tests/face-sketch.test.ts`,
`tests/editor-menu.test.ts`, `tests/command-palette.test.ts`,
`tests/drawing-detail.test.ts`, `tests/drawing-hole-centers.test.ts`,
`tests/drawing-dwg.test.ts`, `tests/drawing-sheet-commands.test.ts`), and 2/2
Playwright E2E (`tests/browser/drawing-detail.spec.ts` on `chromium` and `ipad`).

### Circular drawing detail views and hole center marks (v120, P52)

Exact assembly sheets save a circular crop in a top, front or right view.
The editor and the drawing command accept world coordinates and a crop radius
in model millimetres. A touch picker can set the center from the parent view.
The 2×, 3× or 4× detail replaces the isometric view and uses the same corner
as the section. The caption gives the resulting paper scale.

Center marks use visible end-on cylindrical holes. A counterbore shares one
cross with its bore. A complete evenly spaced group of at least four same-size
holes on one body gets a dash-dot bolt circle. DXF and DWG retain that circle
as a native circle on the CENTER layer. Lines, arcs and ellipses are clipped to the detail
circle before export, with clipped arcs and ellipses retaining their conics.

Two drawing problems came up in the workflow. A crop that missed all edges
initially cleared the parent preview and left the picker unavailable. The
editor now keeps the parent preview available for moving the crop. DXF
extents previously used the full radius of clipped arcs and skipped
ellipses. They now follow the visible conic intervals, even when a cropped
arc's center sits off the page.

The VPS passed 43 focused checks, the German translation checker, all 80
CrispWright SB3 version round-trips and the standalone build. The new browser
case passed in desktop Chromium and emulated iPad, including touch-sized
controls, picking a bore, saving the sheet and reopening it. The existing
iPad test for automatic dimensions and SVG/DXF export also passed.
The CLI example draws four Ø4 bores on a Ø20 bolt circle and saves
a 4:1 detail plus PDF, SVG, DXF and DWG exports.

### 3D tape-measure construction guides (P52)

Added toggleable 3D construction guide lines and guide points as a pure view
and sketch layout aid (no dummy bodies, no document version bump, and no undo
history entries). `packages/editor/src/construction-guides.ts` provides pure
edge-offset and face-offset builders (`nearestFaceEdge`,
`guideLineOffsetFromEdge`, `guidePointOffsetFromFace`, `guidePointAlong`,
`guideLineFromPoints`), 3D coplanar guide-line intersection detection, plane
and sketch-frame projections (`guidesForPlane`, `guidesForSketchFrame`), and
prioritized 3D pick snapping (`snap3DPickPoint`).

The upgraded Tape Measure & Guides overlay (`packages/editor/src/ruler-panel.ts`,
docked beside the model with 44 px coarse-pointer touch targets) supports three
modes — **Measure** (two-point measurement with guide point / guide line
creation), **Offset edge** (parallel guide line shifted inward/outward across a
flat face from its nearest straight boundary edge), and **Offset face** (guide
point offset along the face normal) — plus a persistent visibility toggle,
per-guide removal, and Clear action. `toggle-guides` and `clear-guides` are
also exposed in the View menu and Command Palette. Visible guides render as
dashed cyan lines and amber 3D crosshairs with leader tails in the viewport and
participate in 3D tape-measure picking, body drag move-snapping (workplane and
sloped faces), 1D tool-handle axis snapping, and plane/face sketcher snapping.

Verified locally: full build (`npm run build`), German translations
(`npm run check:i18n`: 8,734 messages, 9,852 references), 12/12 unit tests
(`tests/construction-guides.test.ts` and `tests/point-snap.test.ts`), 2/2
Playwright E2E tests (`tests/browser/construction-guides.spec.ts`) on desktop
`chromium` and emulated `ipad`, plus 3/3 regression checks in
`tests/browser/move-snap.spec.ts`.

### Named mate connectors and motion preview (v119, P52)

Named connectors attach to planar, cylindrical or conical faces, straight
edges and circular edges. Their offsets and angles are local to the anchor.
Revolute and slider mates fit the two frames and retain their signed travel
limits. The exact kernel resolves the anchor again after upstream changes.
A resize and a fillet both preserved the test connector, and paste remapped
the owning bodies, anchors and connector IDs together.

The live slider fits the current assembly and displays a pose in the saved
range. It checks overlaps as parts move and restores the saved placement on
close. Grounded bodies stay fixed. The single-mate control works on open chains.

The CLI created a pair of named face connectors and a slider with 0–15 mm
of travel. The saved pose has the shoe centre at Z = 27 mm. The preview
moves it to Z = 12 mm at the other endpoint. The qualified source passed 64
focused checks, all 79 CrispWright SB3 version round-trips and the German
translation check. Four Chromium cases passed across desktop and emulated
iPad, including overlap marks at both types of motion and save-state checks.
Test setup exposed an initialization-order dependency
when importing connector internals directly. The fixture verifies the
public package entry point used by the editor and CLI.

### Revolve scripting and retained edits (v118, P52)

`revolve … line @X,Y` finds a straight construction line using a point
in sketch coordinates, then saves its curve ID. This lets a CLI script
draw and revolve a profile without reading generated IDs. A principal-plane
revolution about that line now exports to CAD Script with the same profile
and placement. A face-sketch revolution retains its face reference in the
command journal.

Properties edits the axis and sweep of drawn and face-sketch revolutions.
The face frame and sketch ID are carried through the edit. On a flat face,
**Revolve instead** turns a newly drawn profile into a separate body without
a separate save of the sketch.

The exact cross-check caught an 8% volume difference in an independent
prototype: its profile rotated in the wrong direction before the sweep.
Both the shipped kernel lowering and the exported script use the tested
rotation. The CLI example measured 589.049 mm³ for a 90° turn. The
combined source passed 38 focused unit checks, the German translation
check and 78 CrispWright SB3 round-trips. Eight desktop and emulated iPad
browser cases passed. The numeric-form test now opens Revolve from the
command palette. The toolbar opens the in-view sketcher. The VPS browser
needed the shared Chromium headless shell with its GPU in-process to start
WebGL.

### Construction-line revolve axes and face-sketch revolutions (v118, P52)

Revolutions can now turn around any construction line inside a drawn sketch
(`axisCurve`, vertical, horizontal, or angled, on principal planes, datum
planes, or flat faces) and can revolve a closed sketch drawn on a flat face of
a body. `evaluateRevolution` validates the one-side rule against the chosen
construction line and derives an orthonormal 3D `revolveFrame` shared by both
the Manifold display evaluator (`packages/geometry`) and the exact B-rep
lowering (`packages/exact`), keeping both kernels aligned while preserving
legacy v12 `axisOffset` revolutions unchanged. Face-attached sketches track
host body rigid moves and rotations immediately via `worldFaceFrame` and
refresh via `recomputeExactFeatures` after host shape edits; single Undo
reverts both the revolution and cached `plane.frame`.

The `Revolve` in-view tool lists valid construction lines in a `Revolve axis`
dropdown alongside the profile-edge fallback, renders live axis-aware previews
and drag handles, and opens directly from a `Revolve sketch` action on closed
flat face sketches in the Sketches list. The CLI extends `revolve` to
`revolve <sketch> [angle] [axis <offset>|line [<curveId>]]` with asynchronous
face-frame resolution.

Verified locally on the rebased v118 tree: production build (`npm run build`),
German translations (`npm run check:i18n`: 8,684 messages, 9,785 references),
`node --check scripts/verify-brickwright.mjs` (v118 round-trip fixture added),
51/51 focused Vitest checks across 7 suites (`revolve-axis-face`, `revolution`,
`offset-pull`, `face-path`, `face-sketch`, `edit-commands`, `model-source`),
and 4/4 Playwright E2E checks (`tests/browser/revolve-axis-face.spec.ts`) on
both `chromium` and emulated `ipad`.

Implementation commit `c2365a9`.

### Offset and pull a flat face (v117, P52)

The in-view tool and the `offset-pull` command retain one named flat
face, its signed boundary offset and its signed pull distance. The
outside loop moves, and the hole profiles stay in place. The exact
kernel recovers straight and circular edges from the current source
before rebuilding the feature. Both dimensions can use formulas.

A 40 × 30 × 10 mm plate with a 3 mm inset and a 4 mm recess measured
8,736 mm³. Widening the same face by 2 mm and pulling it 3 mm outward
measured 16,488 mm³ and matched a separate Manifold CAD Script model.
The additional checks covered a circular bore, mixed straight and
rounded boundaries, a resized source and rejection of a collapsed
offset before commit.

All 26 focused checks and all four desktop and emulated iPad Chromium
cases passed. The CLI saved the v117 recess, and the real CrispWright
SB3 writer and loader preserved the 77 version fixtures from 41 to 117.
The first package build caught the new operation missing from the
deletion-impact table. The corrected build includes it. The initial browser
spec also waited for a redundant selection command. The rerun edited the
already-selected feature through Properties.

The rebase incorporated the parameter cache fix for patterns, mirrors,
splits and ribs. A warm-cache check found the same stale-mesh problem
with exact-feature formulas. Now changing a formula invalidates that
cache entry, so the exact mesh is marked out of date until recompute.
The combined source passed 32 focused checks, the CLI smoke test and
all 77 SB3 fixtures.

Implementation commit `50e7387a`. Exact formula cache fix `853a325c`.

### Body patterns at sketch points (v116, P52)

Choose 2 to 64 points of a drawn sketch. The pattern puts the seed body’s
origin at each point and keeps its rotation and scale.
The drawing can lie on a principal plane, a datum plane or a flat face.
Moving a point moves its copy, and removing or adding other points
preserves the surviving copy face references. The sketcher can save
standalone points. The terminal and CLI accept point IDs, local X,Y
positions or `all`.

The CLI placed three 4 × 6 × 8 mm blocks, moved a point and saved the
retained v116 pattern. Both kernels measured 576 mm³. Its final bounds
were [8, -3, -4] to [42, 29, 4] mm. All 43 focused checks and all eight
desktop and emulated iPad Chromium cases passed. The real CrispWright
SB3 writer and loader preserved the 76 version fixtures from 41 to 116.

Warming the mesh cache before moving a sketch's supporting body exposed
stale Manifold placements in both the existing face-path pattern and
the new point pattern. The cache key now includes the face frame in the
pattern's construction coordinates. Both kernels agreed after the
support moved. The point case also agreed after Undo.

Implementation commit `5d5bdf92`.

### Two-axis linear body patterns (v115, P52)

The Pattern tool, terminal and CLI can create a retained grid on two
distinct axes. The two counts include the original position, and the
grid supports up to 64 instances. Each count and spacing accepts a
formula. The grid retains face references by row and column when an
axis count changes. Single rows keep their existing document version
and face names.

The sample `pattern "Pin" linear x 3 12 grid y 2 -14` produced six
4 × 6 × 8 mm blocks in both kernels. The bounds were
[-2, -17, -4] to [26, 3, 4] mm, and the volume was 1,152 mm³.
All 45 focused unit and CLI tests passed. The CLI saved the v115
grid, and the real CrispWright SB3 writer and loader preserved the 75
document versions from 41 to 115. The production standalone build and
all ten pattern scenarios on desktop and emulated iPad Chromium passed.

The first package checks caught a missing v115 type entry and a
circular import in face naming. The build needed a larger Node heap on
the verification server. The first browser run passed the eight
existing cases. Both new grid cases passed after the spec selected the
second-axis combobox by its accessible role and name.

Implementation commit `d534fec0`.

### CrispWright document 114 integration (P51)

The CAD SDK draft pinned CrispCAD `cd826f7e` with 957 verified assets.
The Robot Lab draft uses that SDK. The real SB3 writer and loader
preserved all 74 document versions from 41 to 114. All four shared
interaction source files and the Jolt pin matched. The 22 programmed
robots reproduced byte for byte from the factories and from their
embedded documents. The DWG worker reproduced the 6,448-byte reference
drawing exactly.

The SDK passed 29 focused tests. The host regression used the embedded
CAD terminal to make a cut ending 2 mm above the bottom face. On desktop
and emulated iPad the saved document was v114, the part measured
22,200 mm³ and host Undo restored the saved block and 24,000 mm³.

The SDK draft is `9b18ba41f8` and the Robot Lab draft is `c2ea21d7eb`.

The full production build on CrispWright `ce3726efcd` (tree
`7eeb561db2`) passed 57 focused tests, all 19 pin mutations, the
boot and service-worker checks, seven CAD browser variants and both
LEGO touch checks. Quasar, Titan and Cyclone passed their programs and
Stop and Reset. The CAD-disabled build ignored a saved opt-in.
Kaggle built the SDK. Colab qualified the app after Kaggle rate-limited
the production build launch. Webpack reported asset and entrypoint
size warnings.

The follow-up on CrispWright `592a304499` (tree
`95a072bda0`) verified the new Board pin and
passed the wired 386DX verifier. The built app preserved all assets.
Robots-to-CAD with the v114 cut passed in desktop and emulated iPad
Chromium. All three programs and the CAD-disabled browser check passed
again. The later `513b5a5578` commit adds a lane claim.
Both PRs remain drafts while CrispWright production qualification is queued.

### Up-to-face extrusion and cut end condition (v114, P52)

- **Document model & recompute (`UP_TO_FACE_DOCUMENT_VERSION = 114`):** `FaceSketchSettings` and `exact-feature` nodes now support `upTo?: ExactFaceChoice` with a signed offset in `size` (mm; `0` = flush, negative stops short of the target face, positive extends past it), gated to document version 114 and validated against invalid combinations (`through` + `upTo`, `projected` + `upTo`, `mark` + `upTo`). `upToFaceBody` and `exactFeatureKey` track both same-body and cross-body flat target faces (hashing the target body's follow key and relative transform) so resizing, moving, or rotating the target body marks the feature stale and recomputes cleanly; `kept-solids.ts` bypasses the single-body cache when `upTo` references another body.
- **Exact B-rep geometry:** `upToPrism` in `packages/exact/src/face-sketch.ts` builds an exact-height prism for parallel target faces and trims an overlong prism with `halfSpace` for angled/sloped target faces, preserving sheet-metal detection and volume/touch checks while cleanly refusing same-face, parallel-to-direction, behind-sketch, and curved-face targets. `lower-document.ts` resolves both same-body and cross-body faces into the source body's local frame (including inverse-transpose normal transform).
- **Commands, editor & i18n:** Added `face-sketch extrude up-to <face> … [--offset <mm>]`, `face-sketch cut up-to <face> … [--offset <mm>]`, and `face-sketch edit <feature> --up-to <face> [--offset <mm>]` (resolving direction words like `bottom` to stable face names), updated `faceSketchTool` with `End at face` and `Offset from face (mm)` controls alongside the existing `"Through the whole body"` checkbox, added all German translations (`npm run check:i18n` green), and added a v114 round-trip case in `scripts/verify-brickwright.mjs`.
- **Tests:** `tests/up-to-face.test.ts` (5/5 dual-kernel tests covering pocket-with-floor-offset + height tracking + edit transitions, same-body stepped extrude flush & offset, cross-body target tracking across moves/resizes, angled/sloped miter cap, and v114 gating/refusals), `tests/face-sketch.test.ts` (10/10), `tests/face-path.test.ts` (5/5), `tests/replace-face.test.ts` (10/10), `tests/exact-features.test.ts` (12/12), `tests/tool-session.test.ts` (6/6), `tests/mcp-face-sketch.test.ts` (3/3), and Playwright `tests/browser/face-sketch.spec.ts` (10/10 on `chromium` + `ipad`).

### Requalify CrispWright after the Controller and service-worker updates (P51)

The CAD SDK and Robot Lab drafts were tested together with CrispWright
`main` at `33d5df9269`. The merged tree was `d6dcf2a146`. The CPU build
used the previous locked install, the 47 changed files and the two
updated supplier packages. The tree and supplier fingerprints matched.

All 56 focused tests passed. The wired 386DX verifier passed, and the pin
checker detected all 19 mutations. The full service-worker check made
every deliberate regression fail, including a stale chunk in the HTTP
cache. Boot checks passed. The app retained all 957 SDK assets and 22
robot projects.

Desktop and emulated iPad passed the seven CAD variants and the LEGO
hoist and motion touch tests. With the exported production build,
Quasar, Titan and Cyclone ran their programs and passed Stop and Reset.
The CAD-disabled build ignored a saved opt-in. The first attempt to
launch the three programs passed environment assignments to `timeout`
as an executable. The rerun used `env` and the same verified build.

The next candidate included the CrispBASIC update on `7bd15e7812`
and produced tree `50482fc3a2`. Its packaging checks verified 30 C99
compiler files and 341 interpreter assets. The same 56 tests, 19 pin
mutations, service-worker scenarios, boot checks, seven CAD browser
variants and two LEGO touch tests passed. The verification server
ran the three programs and the CAD-disabled browser check against
that candidate's own exported files. Both builds reported webpack
asset and entrypoint size warnings.

Up to `8d85433ea0`, the only later change was the Alarm Sounder lane
note. The two CrispWright PRs remain drafts while production deployments
on `main` are pending.

### Publish the standalone web editor with document 113 (P51)

The [web app](https://crispstrobe.github.io/CrispCAD/) serves CrispCAD
`7c46e3a9` from Pages commit `7da8091e`. Kaggle CPU built the 993-file
snapshot. The German catalogue check and 40 focused tests passed.
The build reported warnings about chunk sizes and modules imported both
statically and dynamically.

A single shared Chromium worker on the verification server passed all
22 desktop and emulated iPad checks for mesh repair, build plates,
face sketches, exact STEP, offline editing and WebGL recovery. The editor
and service worker also passed under the `/CrispCAD/` path.
The public HTML, service worker and main JavaScript matched the staged
files byte for byte. Chromium opened the live editor with its service
worker active. The previous Pages snapshot is saved on PortableSSD.

### CrispWright document 113 integration (P51)

[CrispWright draft #3057](https://github.com/CrispStrobe/crispwright/pull/3057)
pinned CrispCAD `6ffc8892` in `3cc627972c`.
[Robot Lab draft #3058](https://github.com/CrispStrobe/crispwright/pull/3058)
picked it up in `d23e463ea5`. The real SB3 writer and loader preserved
all 73 document versions from 41 to 113 and the existing LEGO model.
The Jolt pin and all four interaction files matched. All 22 robot archives
and their manifest matched both the current factories and a separate
repackaging of the embedded documents.

The browser fixture still pointed at `f3776939` after the previous SDK
update. The sync instructions now include the fixture commit on every pin
and both test files. All 13 tests passed. The new DWG worker reproduced
the 6,448-byte reference drawing exactly. In Chromium, the packaged
simulation worker moved the Quasar ejector 80 mm, held the Titan jaws
16 mm apart and turned the Cyclone paddle 49.39° in 250 ms.

The combined tree `78cb4bf144` included CrispWright `main` at
`8e06b63f07`. The app preserved all 957 assets and 22 projects. The boot
check passed and the pin checker caught all 19 mutations, restoring nine
files exactly. Both builds reported asset and entrypoint size warnings.

Chromium initially failed to create WebGL on the build worker. On the
verification server the GPU process could not read its GLES library.
Running the shared browser with `--in-process-gpu` worked without changing
permissions. All seven CAD variants passed. On desktop and emulated iPad,
the host exported a box from the build plate preview, read back a single
3MF build item with triangles, and preserved the saved design and Undo.
The LEGO hoist and motion touch checks passed.
Quasar, Titan and Cyclone ran from their original widget defaults
through the circuit and CAD joints, including Stop and Reset. The
CAD-disabled build omitted the SDK and ignored a saved opt-in.
The only later change through `245bab7fc9` was a coordination note.

### Robot Lab replay sampling and the integrated editor (P51)

[CrispWright draft #3058](https://github.com/CrispStrobe/crispwright/pull/3058)
adds `--compare-steps` to `scripts/review-robot-replay.mjs --scenario FILE`
in `c741366991`. It compares the selected recording with every 5 ms
pose in one simulation. The edited crane's default preview came
1.521 ms later than the every-step preview. At 1 Hz the difference
grew to 588.204 ms.

The long 200 Hz excavator run exposed two exhausted body pairs and
three ground contacts with uncertain start times. In `ce875bb7a8`
the checker reuses interval proofs at endpoints and checks round
parts against fixed box faces. All ten stock recordings matched
independent 200 Hz runs with zero unresolved checks. The long
standard scan fell from 221,878 probes to 111,039. All observed
hit times and part identities were preserved within each schedule.

Production verification used CrispWright `main` at `62ae77582c`
and the SDK from CrispCAD `5205377e` (document version 110).
The rebuilt editor passed 131 focused checks, four worker tests,
both touch runs, dependency scope, boot payload, 957 SDK file
digests and 22 project hashes. The first desktop Robots-to-CAD
run timed out. After `2d4c590d82` added a wait for Code to mount
and checked preference persistence, desktop and iPad emulation
both passed. The other five CAD variants and the Quasar, Titan and
Cyclone programs passed on the first build. Both builds reported
webpack size warnings. The later 386DX drive update was outside
the tested tree.

## 2026-12-28

### Patterns, pipes and sweeps along lines drawn on a face (v113), and P52 parity audit

- **Face-attached sketch paths (`FACE_PATH_DOCUMENT_VERSION = 113`):** Flat face sketches (`SketchFacePlane`) now store a resolved local `frame?: SketchFaceFrame` (`body`, `origin`, `u`, `v`, `n`, `was`) when used as a path for `pattern ... path`, `pipe`, or `sweep-path` (curved faces remain refused cleanly). Rigid moves and rotations of the face's body (or a parent union) follow synchronously on both kernels via `worldFaceFrame` / `relativeBodyPlacement` (without double-transforming inside combined bodies or self-patterns). Shape, parameter, and exact-feature edits (such as box resize or `offset-faces`) mark the face sketch behind via `faceSketchBehind` / `behindPlaneSketches`, evaluate live on the exact B-rep kernel (`liveFacePathFrame` in `packages/exact/src/lower-document.ts`), and sync back to Manifold via `followFaceEdges` / `recomputeExactFeatures`.
- **Editor & commands:** `pipe`, `sweep-path`, and `pattern ... path` resolve unframed or behind flat face sketches via `resolveFaceSketchFrame` and commit `plane.frame` alongside the feature in one Undo step. `patternTool`, `mountLoftSweepPanel`, `saved-curves.ts`, and the inspector Sketches list (`Pipe along it`) all support flat face paths with live preview and German translations (`npm run check:i18n` green). Added `FACE_PATH_DOCUMENT_VERSION` round-trip verification in `scripts/verify-brickwright.mjs`.
- **Tests:** `tests/face-path.test.ts` (5/5 dual-kernel tests), `tests/path-pattern.test.ts` (14/14), `tests/face-sketch.test.ts` (10/10), `tests/face-loft.test.ts` (10/10), and Playwright `tests/browser/path-pattern.spec.ts` + `tests/browser/sweep.spec.ts` (8/8 on `chromium` + `ipad`).
- **P52 parity audit:** Audited CrispCAD (v113) against Onshape, SketchUp, and CrispWright; replaced the finished P52 items in `docs/PLAN.md` with seven scoped next parity items.

### Saved view section planes, pattern auto-framing, tool status hints, and Command palette audit (P52)

- **Saved views keep the section plane:** `SavedView` in `packages/editor/src/view-state.ts` now stores an optional validated `SectionPlaneState` (`normal`, `offset`, `showPlane`). `mountSectionAnalysisPanel` exposes `state` and `restore(spec)`, and `mountViewsPanel` captures the active section plane when saving a view and restores or clears it when recalling one (never touching model undo history). Covered in `tests/view-state.test.ts` and `tests/browser/views.spec.ts` (`chromium` + `ipad`).
- **Pattern zoom-out and accurate tool status hints:** `viewport.ensureVisible(bounds)` zooms out without zooming in or changing the view angle when a tool marked `fitResult` (`patternTool`) produces preview or exact copies outside the viewport. `mountToolSession` computes its status line dynamically from `missing()`, `value.hidden`, and `spots().length` so tools without a drag arrow never say `"Drag the arrow…"`. Covered in `tests/browser/path-pattern.spec.ts` (`chromium` + `ipad`).
- **Command palette fixes:** Fixed `dome-face` → `dome-faces` (`Dome`), added `defeature-faces`, `offset-faces`, `move-faces`, `replace-face`, `workplane-face`, `section-analysis`, `slice-print`, and `open-in-slicer` to `command-registry.ts`, and added a validity regression test in `tests/command-palette.test.ts`.

### Printable threads (v111), 2D profile `let` & `teardrop2d` (v112), Arrange on build plate, CLI workflow, and chemical laboratory toolkit

- Rebased onto `origin/main` (`023dd6b`, past upstream `v0.2.0` v109 domes/split-faces and v110 path patterns): `PRINTABLE_THREAD_DOCUMENT_VERSION = 111` (custom thread flank `angle` 25°–120° + `thread-clearance` printer fit & coupon), `PROFILE_LET_AND_TEARDROP_DOCUMENT_VERSION = 112` (reusable 2D `let` profile bindings + `teardrop2d`), `bevelFirstLayer` polyline simplification, `arrange` / `cad_arrange_bed` / `mountArrangeBedPanel` (MaxRects 2D packing with centered per-plate 3MF export and printer-aware bed/slicer defaults), idempotent `place`, batch `cad_create_code_objects`, CLI `run --file`, `import --name/--param/--manifest`, `stl`/`3mf --per-object`, `--strict` exit code 2, and the All-PLA `examples/chem-lab-stand/` toolkit (17 parts, 3 reference glassware models, `build.sh`, `chem-lab-stand-stl.zip`, `tests/chem-lab-stand.test.ts`).

### Robot Lab contact times for slow box motion (P51)

[CrispWright draft #3058](https://github.com/CrispStrobe/crispwright/pull/3058)
at `8562b9cfb3` uses the Build editor's box overlap threshold on a face
whose orientation stays fixed. The replay check accounts separately
for rounding in world coordinates and in local rotations. The travel
suite now brackets all 5,292 calculated arm crossings, including the
1,884 previously unresolved cases. The 16 nanoradian example gives
74.829–74.854 ms. A moving inclined floor added 6,912 bounded cases
through 100 m. At a 10 km offset the check found all 1,728 contacts
and withheld 380 uncertain lower bounds.

Both replay lengths on five standard robots covered 598 pairs with
zero unresolved checks. The scripted crane's 200 Hz contact interval
narrowed from 4.88 to 0.61 microseconds. The motor and line readings
were unchanged at all five sampling rates. All 82 focused tests,
four worker checks, the dependency scope check and two isolated
Chromium touch checks passed. The previous integrated GUI build
predates this change.

### Robot Lab replay timing and slow contacts (P51)

In [CrispWright #3058](https://github.com/CrispStrobe/crispwright/pull/3058),
`1a74a89917` timestamps the recorded pose at the last completed
physics step. The VM clock still controls sampling. A backed-up worker
keeps the fractional step when dropping excess time.

The replay CLI accepts `sampleHz` from 1 through 200. At 30 Hz the
right front foot of the crane crossed the overlap allowance between
341.689 and 341.694 ms, down from a preview at 344.47 ms. At 200 Hz
the bounds were 341.967 to 341.973 ms. Each range covers interpolation
between the poses in that recording. Motor and rope readings agreed
at every shared time across five schedules. The default 35 ms trace
was byte-identical to the previous run.

A tighter bound against fixed box faces resolved four uncertain
checks in the 200 Hz run. Measuring the quaternion chord kept a
16 nanoradian turn from looking stationary. The five standard robots
kept all their findings and time ranges with zero unresolved checks
over 598 pairs per run, including 87 exclusions.

All 106 focused tests, four worker checks and both production Chromium
touch runs passed. The 30 Hz browser preview matched the CLI. The
production build preserved all 957 SDK assets and 22 projects. A
separate test of 5,292 known arm crossings found all the overlaps.
All 3,408 reported time ranges contained the calculated crossing.
The other 1,884 cases retained an explicit warning about the onset.

### Robot Lab contact times in the integrated editor (P51)

The crane's two front feet crossed the 0.2 mm floor allowance in one
recording interval. In [CrispWright #3058](https://github.com/CrispStrobe/crispwright/pull/3058),
`6b4c448833` narrowed the first overlap across all candidate parts.
The CLI and worker initially agreed on the left foot. The production
browser showed the right. Build preserved twelve decimal places in
edited transforms and the Plain mat changed the starting pose.

`4eea8d5e9d` corrected the search near the ends of perpendicular
shafts and along fixed box faces. All 2,352 calculated shaft crossings
fell within the revised bounds. The previous bounds missed 1,176. Both
replay lengths on the five standard models covered 598 body pairs
including 87 exclusions, with zero unresolved checks. The LEGO
checker runs independently of CrispCAD’s mesh checks and CAD solver.

`462d9b4bd0` matches Build precision and accepts an optional `mat` in
replay scripts. With the Plain mat and 35 ms samples, all eleven poses
through 350 ms agreed between Node and Chromium. The right front
foot crossed first between 343.480 and 343.494 ms on the interpolated
path. The 36 mm hoist replay covered all 91 pairs, including 14
exclusions, with zero unresolved checks.

All 101 focused tests and two worker checks passed. The two CPU
hosts produced byte-identical traces for the 194 samples. The rebuilt
production GUI passed both hoist and motion checks with emulated touch
in Chromium. The build preserved all 957 SDK assets and 22 robot
projects and passed the startup payload check.

### CrispWright production GUI and touch checks (P51)

The production GUI built on the stacked branch at `f195664b7b` with
CrispCAD `5205377e`. All 957 SDK assets and 22 robot archives matched.
All seven CAD browser variants passed in Chromium, including emulated
iPad touch. The CAD-disabled build kept the controls hidden and made
no SDK requests even with a saved opt-in. The pin check caught all
19 mutations and restored all nine files byte for byte.

Quasar, Titan and Cyclone ran their shipped programs with the original
widget defaults through Stop and Reset. A screenshot could span the
entire Quasar press. [#3057](https://github.com/CrispStrobe/crispwright/pull/3057)
(`3f5210b818`) checks the recorded motion even when the live capture
misses a phase. The ram was below −3 mm in 66 samples and reached
−5.03 mm. The ejector reached 80.27 mm and returned.

Robot Lab [#3058](https://github.com/CrispStrobe/crispwright/pull/3058)
(`09c2b0c204`, integrated at `8ffec957f8`) passed both emulated touch
runs. Driving the crane directly prevented the example program from
holding the winch during the test. The 350 ms contact selected the
correct pose and 85.11 mm free line. At 30 Hz the pose fell between
frames and the labelled reading came from the preceding sample.
Both runs preserved the live stop and reversed successfully. That run
reported two unresolved checks for the outriggers against the floor.
All 92 focused tests, the separate edited crane worker check and both
lesson tests passed. The generator reproduced 314 lessons including
the updated English and German crane instructions.

### Sustained clamping and puck contact (P53)

[5205377e](https://github.com/CrispStrobe/CrispCAD/commit/5205377e77278ba00f76131d4c0c13e3eaff83bc) gives Titan two flat CAD Script jaw pads and adjusts contact prediction in worlds with at least two sliders, self-collision off and loose stock. The motion checks in that change covered Titan and Cyclone. The [motion report](ROBOT-REDESIGN.md#sustained-contact-at-two-solver-rates) records the failed experiments, scope and measurements. At 200 and 400 Hz the peak stock offset stayed below 0.11 mm through 600 ms and the puck stayed within 0.017 mm of its starting height through 250 ms.

The package and standalone TypeScript checks passed, as did 58 focused tests and a rerun of 18 with stronger motion assertions. Both collision generators reproduced their data and all 68 catalog checks passed. Only the Titan assembly and print layout previews changed.

The clean 957-file SDK passed the Jolt and shared interaction checks, nine fetch pin tests and 71 project compatibility checks through version 110. All 22 projects reproduced from source and embedded documents. Compared with `ed9ba1ae`, only the two jaw scripts inside Titan changed. The packaged worker ran Quasar's full stroke and return in Chromium. Titan reached 120° with a 16.00 mm opening and Cyclone moved the puck 20.13 mm along Y.

CrispWright draft [#3057](https://github.com/CrispStrobe/crispwright/pull/3057) (`2b68b54410`) and the stacked Robot Lab draft [#3058](https://github.com/CrispStrobe/crispwright/pull/3058) (`f195664b7b`) contain the same SDK and projects.

### SDK and catalog checks (P50, P51)

The TypeScript packages, standalone web app, offline bundle and
957-file browser SDK built on `ed9ba1ae`. Both collision generators
reproduced their assets. All 68 robot presets passed the catalog checks
with the documented TT motor exceptions. Regenerating the thumbnails
left the file unchanged. `review-robots.mjs --out` also renders print
layouts from above to expose parts hidden by the frame.

All 71 CrispWright compatibility checks passed through document 110.
Both source regeneration and repackaging the embedded documents reproduced
the 22 projects and manifest exactly. Compared with the previous draft
SDK update, only the CAD entries in Quasar, Titan and Cyclone changed.
All nine pin tests and the Jolt, SDK and shared interaction checks passed.

The [packaged worker check](TEST-RUNS.md#check-a-vendored-sdk-in-chromium)
loaded the three archives in Chromium. Quasar parked, restarted and completed
the 80 mm ejection and return. At 250 ms Titan’s opening measured 16.38 mm
and Cyclone’s puck had travelled 20.53 mm along Y. The SDK and project
changes are in draft [#3057](https://github.com/CrispStrobe/crispwright/pull/3057)
and the stacked [#3058](https://github.com/CrispStrobe/crispwright/pull/3058).

### Robot contact and sketch performance (P50)

The full CPU run on `13d29d1f` passed 425 of 432 files. Three motion
failures after the inertia correction led to [changes in Quasar, Titan and
Cyclone](ROBOT-REDESIGN.md#motion-after-the-inertia-correction). They affect
new models and their bundled projects. No project history was migrated.

The remaining failures were time limits. `071f0cd5` bounds a partial arc
by its endpoints and the cardinal directions it crosses. A long sketch
with 2,270 curves took 676 ms to find enclosed areas on the earlier
isolated Kaggle run and 369 ms with the tighter bounds. Tests include
major arcs in both directions. On `726fb9d2`, all 75 sketch and Quasar
cases passed and all ten Helios checks passed in isolation. The launch
took 125 seconds with the original 180 second timeout.

On `ed9ba1ae` the 117 focused tests passed on one Colab worker, including
the two UNO drawings, all three revised mechanisms and all 22 electronics
checks. The chassis test took 16.56 s, and the complete case script took
64.51 s with the original 60 s limit on each exact request. These are
targeted reruns of every failed file across two builds. The complete suite
was run once before those fixes.

### Startup recovery, views and mesh inspection (P50)

A failed WebGL mount left a shadow root in front of the recovery controls.
`eeef7e53` makes them visible and separates a corrupt autosave from a renderer
failure. With a valid autosave the user can download the exact saved bytes
and retry. The editor no longer offers to replace the project on that path.

The first browser pass found two faulty checks. The wall reading shared a
class with the deviation controls and navigation. The face toolbar test
required a vertical stack even when the bars could only fit side by side.
Screenshot review also found pale icons and an almost invisible next action
in light mode. `eb165a94` uses the theme palette and tests the contrast,
the 720 and 1,200 px layouts and restoration of the repair camera.

Across the initial run and targeted reruns, 43 desktop and emulated iPad
checks passed in Chromium. The keyboard-only shortcut case skips on touch.
The local 3,214-triangle sample passed Next, Previous, Return to view, both
deviation maps and the 1.2 mm wall screen. Apply produced 3,212 triangles.
One Undo restored 3,214. Neither STL left the Mac.

### Inspect repaired surfaces and catch empty toolpaths (P27, P42)

In `4f7de031` [mesh repair](MESH-REPAIR.md) measures sampled surface
distances in both directions. The CLI compares the original to the reopened
STL. The editor shows the deviation on each face and can focus on individual
defects, wall samples and the worst gap. Camera changes stay out of history.
The 3,214-triangle local sample again produced the same 3,212-triangle file
byte for byte. Its largest sampled gap was below 0.000001 mm.

The [offline benchmark](REPAIR-BENCHMARK.md) processed 185 bundled parts
and 549 variants with a missing, duplicated or reversed triangle. All 734
were closed on reinspection and exported identically on the next pass.
On one low-priority build server core, repair took 3.10 ms at the median
and 13.78 ms at the 95th percentile. Including slicing, the run took 31.12 s
and the process peaked at 318 MiB RSS.

The first run found 11 parts and 33 variants with layers but no model
extrusion. The built-in slicer now refuses empty, skirt-only and brim-only
jobs. The editor clears the previous result on retry and close. On rerun
690 cases generated paths and all 44 empty cases gave a specific warning
at 0.42 mm line width. No automatic changes to orientation or line width.

### Views and verification (P50)

The same commit gives Views its own space beside or below the canvas.
Line colours follow the background and baseplate. The Show only this icon
and compact desktop toolbar spacing changed. TypeScript, German message
checks and 64 distinct focused Vitest cases passed across nine files.
The local shared-browser check of the preceding repair UI verified the
sample's markers, wall screening, Apply and Undo. The [subsequent browser pass](#startup-recovery-views-and-mesh-inspection-p50)
covered the new controls and layout.

## 2026-12-27

### Review and repair STL files (P27)

[Mesh repair](MESH-REPAIR.md) in `351905f8` adds a direct, coordinate-preserving
STL command, batch processing, dry runs and JSON reports. The command checks
the actual output triangles again before publishing a file. The editor shows
before and after counts, selectable operations and individual caps. The
print screen uses the existing wall and orientation checks. These settings
are transient. Project history and the document version are unchanged.

A local 3,214-triangle file had two nearly collinear, opposite-facing
duplicates on an edge shared by four triangles. Removing just those two
preserved all other vertices and winding. The CLI reproduced the independently
checked repair byte for byte. The editor showed the same counts, applied the
repair and restored the original mesh on Undo. Synthetic tests cover this
case without committing the downloaded file.

The German catalogue check and 41 focused tests passed, including 185 bundled
LDraw STLs and the large mesh. Six browser cases passed on the development
server. The first iPad keyboard run assumed the palette
was always on the toolbar. Using the existing More tools helper fixed that
test, and both remaining iPad cases passed on rerun in shared Chromium.

The small edge was hard to see on a gold body. In `19b69ea0` small marks
received contrasting rings and the preview retained sharp edges between
facets. The editor type check passed again.

### Slow travel after a quarter turn

In `96f6aabb` the [slow rotation option](MECHANICAL-REVIEW.md#very-slow-rotation)
keeps the unrounded orientation across consecutive small increments.
At 1,600 Hz the error after a quarter turn followed by one second at
0.005°/s fell from 0.00264° to below 0.00001°. The physics package
type check and three focused tests passed, including a stationary hold,
reversal, the offset assembly and the native angular cutoff. The
[Robot Lab comparison](ROBOT-LAB-COMPARISON.md#follow-up-tests-with-an-initial-rotation)
records the corresponding tilted hinge experiments.

### Planetary contacts and Robot Lab comparison

The [planetary preset](MECHANICAL-REVIEW.md#planetary-preset-contacts) in
`7bac5676` now filters the ring contacts already constrained through the
sun. New sets use version 80 pair exclusions. Inserting a fragment
remaps its pairs and keeps host settings. Previously the first insertion
could copy stale body IDs and later insertions lost the exclusions.
A fixed-ring profile went from 41.3 to 0.145 seconds for the first 151
steps. All six planetary physics tests completed, including the three
left pending in the last run. Nine selected assembly tests and three
collision proxy tests passed. The core TypeScript build passed.

The [Robot Lab comparison](ROBOT-LAB-COMPARISON.md) in the same commit
covered 147 unique LEGO models in CrispWright cc930b032a. Its adapter
repaired all 297 inertia substitutions. A separate slow hinge test lost
motion in 16 of 28 cases. An in-memory correction recovered all 16.
The six selected Robot Lab test files passed (47 tests). Replaying the
older CAD transfer on the 22 bundled CAD projects reproduced the inertia
substitution on 36 of 91 dynamic bodies. No CrispWright files changed.

### Small-part inertia, wrist calibration and coaxial reduction

The [wrist study](ENGINEERING.md#wrist-inertia) (`3c0a9efc`) traced opposing
torques to a spherical inertia substitution affecting 29 of 91 dynamic
bodies in the 22 robot assemblies. Across all 68 presets, 63 of 244
bodies were affected. After conditioning the tensor before native
decomposition and verifying the live mass and inertia, the largest
[relative error](ROBOT-REDESIGN.md#dynamic-inertia-across-the-catalogue)
was under 0.485 ppm. The CLI reports live moments and scales effort units
in plots. The eight accelerating and braking readings matched the CAD
prediction within 0.265%. Reversing one torque failed the independent check.

Centred pairs of sliding blocks reduced loaded lift drift from 0.824 to
0.0115 mm. A grounded coaxial angular constraint restored the planetary
carrier's 11.25° travel for 45° at the sun. The largest gear error over the
whole run was below 0.00001°. The three former failures that now pass
are preserved in `examples/engineering/controls`. Two new arm cases
reproduce velocity clipping risk and time step sensitivity under braking.

All 25 scripted scenarios passed across eight mechanisms, including
reruns of the affected cases. Five negative scenarios exited 2. Physics
TypeScript, translations and 111 distinct focused tests passed across
local runs. High machine load curtailed the longer run, leaving three
editor planetary tests unverified. Full unit and browser suites were skipped.

### Slow rotations and the loaded arm reversal

The [reversal study](ENGINEERING.md#reversing-a-loaded-arm) (`af3a1891`) found
six consecutive intervals with opposing yaw signs in the original return.
The new direction check rejected five of them above 0.1 mN·m and reported
the strongest pair at 1.16125 s. A centred 0.05°/s hinge stalled at
1,600 Hz. [Optional small rotation integration](MECHANICAL-REVIEW.md#very-slow-rotation)
restored travel. The rapid cycle now continues the previous position
targets and releases the load smoothly over the original 50 ms.

The largest return yaw discrepancy fell from 1.297 to 0.393 mN·m. The
direction check passed on yaw. Roll still showed conflicting signs at
1.20375 s within its absolute effort tolerance. The 2.15 s cycle passed
at both rates over 5,162 readings and 67 sampled mesh checks. All six
hold torques were within 0.041 mN·m of static equilibrium. Physics built,
68 tests in six focused files and the translation check passed. The full
unit and browser suites were skipped under high machine load.

### Fast loaded arm and signed torque comparisons

The [rapid arm cycle](ENGINEERING.md#rapid-arm-cycle) (`a2fa81aa`) takes
2.15 s with a 105.37 g steel turret and 100 ms weight transfer. At 800 and
1,600 Hz the plastic turret gave a 3.58 mN·m difference in peak yaw torque
during the fast hold. The steel turret alone reduced that to 0.018 mN·m.
The [interval comparison](MECHANICAL-REVIEW.md#check-sensitivity-to-the-time-step)
caught a 7.61 mN·m shoulder discrepancy that passed the peak and RMS checks.
Transferring the weight gradually reduced that startup difference to 0.77 mN·m.
The largest remaining difference was 1.30 mN·m on yaw during reversal.

All five arm scenarios passed over 12,147 readings and 202 mesh checks.
At the loaded hold all six motors were within 0.042 mN·m of static equilibrium.
The abrupt start and a reversed shoulder torque each triggered the expected
failure. Physics compiled, 47 focused tests and the translation check passed.
The 19 loaded scenario tests passed again after plot and assertion changes.
High machine load ruled out the full browser and unit suites.

### Motion equations and load transfer

The [five payload scenarios](ENGINEERING.md#checking-motion-against-geometry)
(`339c17bf`) check 11 dimensioned equations at each solver step. The controller
integrates speed ramps and samples smooth position targets at the midpoint.
The printer's X discrepancy between 400 and 800 Hz fell from 0.1084 to
0.00051 mm. The arm needed a longer ramp to pass its yaw torque check.
[Load ramps and residual plots](MECHANICAL-REVIEW.md#check-motion-against-an-equation)
show commanded forces separately from motor reactions and geometric errors.

All five scenarios passed at both rates over 16,690 readings, 5,565 shared
times and 248 mesh checks. Substituting a 40 mm rod for the actual 42 mm
length in the piston equation left both endpoints within tolerance but
produced 0.02805 mm error mid-stroke. Physics compiled and 45 tests in five targeted files
and the translation check passed. The browser suite was skipped under high load.

### Solver rate comparisons and the loaded scissor lift

The [time step study](ENGINEERING.md#lift-time-step-study) (`14407c0a`) adds
200, 400, 800 and 1,600 Hz scenario rates. An optional [convergence check](MECHANICAL-REVIEW.md#check-sensitivity-to-the-time-step)
compares travel at all shared times and peak and RMS effort in each active phase.
Both simulations run the authored checks, including independent mesh samples.

At 800 and 1,600 Hz the abrupt 8 N lift case passed its joint drift check but
the startup force peaks differed by 5.22 N. The new comparison rejected it.
With a 0.25 s target ramp, the peaks agreed within 0.010 N and platform height
within 0.0365 mm over 1,241 shared readings. The two runs checked 49 poses.
Core and physics compiled, all 40 tests in five targeted files passed and
the translation check passed. High machine load precluded the browser suite.

### Loaded mechanism cycles and motor effort

The [five loaded scenarios](ENGINEERING.md#loaded-motion) (`af94de7c`) exercise
world forces at moving points, smooth position targets, motor force and torque,
mechanical work and settling deadlines. They exposed a one-shot angle command,
an eight-bit iteration overflow and excessive passive spring deflection. The
[measurement notes](MECHANICAL-REVIEW.md#loads-motor-limits-and-settling) cover
these corrections and the check for solver velocity clipping.

All five passed across 1,305 readings and 73 sampled mesh checks. Peak joint
drift reached 0.050 mm on the lift. The 8 N lift case exceeded the 0.060 mm
limit and the 3 N printer drive saturated. Both failure examples exited with
status 2 as expected. The physics build, all 34 tests in five targeted files,
the clock winding scenario and the translation check passed. The full browser
suite was skipped under high machine load.

### Adaptive path clearance and clash close-ups

The [adaptive check](MECHANICAL-REVIEW.md#between-path-samples) (`fe6e9cee`) bounds
motion between poses using relative rigid transforms, swept triangles and a curvature
allowance. Exhausted budgets and unresolved contact fail the check. Studio can now
project the measured overlap through a pair of parts.

All five prescribed paths cleared 1,349 initial pair intervals. The lens needed
192 subdivisions and 14 extra solid checks. No intervals remained unresolved.
With the anchor held still, the original nine intervals now reveal a pallet strike
at 1.65° input. The [three blocked cases](MECHANICAL-REVIEW.md#inspect-a-blocked-pose)
replayed the same intersection volumes in Studio. All 42 tests across six targeted
files and the translation check passed. The full browser suite was skipped under
high machine load.

### Prescribed assembly paths and pose replay

The [path planner](MECHANICAL-REVIEW.md#prescribed-motion-paths) (`f253fbcd`) coordinates
geared and nested joints, insertion stages and screw motion. Clearance reports, Studio
stills and animated PNGs use the same poses. Named paths travel in the review sidecar.

The [five studies](ENGINEERING.md#path-review-after-the-cycle-tests) passed at 166 poses
covering 1,393 body-pair comparisons. A stationary clock anchor clipped a tooth at 4.22°
of input rotation. Driving the anchor separately cleared 0.02 mm across 49 samples.
The test checks prescribed motion only. Other regressions catch the reversed thread
and a rigid latch that blocks assembly. All 35 tests in five targeted files passed.
The translation check passed. All five animated PNGs had the expected frame counts
and valid chunk checksums. The full browser suite was skipped under high machine load.

## 2026-12-26

### Scenario clearance, motion plots and five cycle tests

The [cycle review](MECHANICAL-REVIEW.md#check-a-complete-cycle) (`3e6f2324`) measures every solver tick, peak anchor and gear drift, phase extrema and
optional intersections of the original meshes at solved poses. Velocity commands can ramp through
reversals. Reusing the prepared shapes across scenarios preserves a fresh world for each run.
The [benchmark notes](ENGINEERING.md#motion-review-after-the-first-pass) cover the arm clevis,
printer bed hold, crank and lift convergence and derailleur reversal.

All five short runs and five longer cycles passed. The cycles checked 1,288 solver readings and
222 sampled poses, including jointed pairs. Maximum anchor error across those five cycles was
0.0247 mm rounded up, below the 0.06 mm test threshold. All 25 tests in four targeted files,
the physics type check, German string check and ten SVG parses passed. The full browser and
unit suites were deferred under high machine load. No physical builds or continuous collision
proofs were attempted.

### CAD Script assemblies, engineering checks and studio views

The [assembly CLI and ten examples](ENGINEERING.md) in `72cfa391` add reusable templates, named frames,
checks, variants, [mechanical review](MECHANICAL-REVIEW.md), Jolt scenarios, [studio views](STUDIO.md),
joint and scenario animations, and manufacturing kits. Crossed shafts now supply a pitch contact.
The reducer checks every planet and can request more gear solver iterations. CLI scripts lower to
editable project nodes. Optional review inputs stay in a digest-bound sidecar. No revision migration.

All ten examples passed rest checks including jointed pairs (65 parts, 62 joints) and eight short motor
scenarios passed after rerunning the revised cases. Three extended-latch variants caught the intended
insertion failure. Three guide-tab variants passed. The enclosure produced one plate, two passing gauges
and a six-page booklet, with support warnings for the lid and tray. Checked the 15-frame animated PNG,
the Atlas studio view, the physics type check, German strings and 38 tests across eight targeted files.
The crowded machine ruled out a full suite or browser pass. These are digital checks only.

### Robot catalog and CAD Script review
Rebuilt the 22 robot families in batches of seven, seven and eight (`be5c6685`, `4788a57e`, `55fc607e`).
The [engineering log and gallery](ROBOT-REDESIGN.md) covers each mechanism, the press contact fix
(`5e8f9254`), the Scout kit, CLI opening of plain projects, selected-body rendering, collision
preparation and the repeatable catalog check. Existing project definitions and revisions stay intact.

All 68 presets passed the rest-pose review. It reports six small TT motor casing/shaft intersections
in the purchased meshes separately. Across 30 targeted test files, 253 tests passed after reruns,
including the 22 mechanism simulations and 136 individual STL checks. The Scout kit and the Quasar
collision candidates reproduced exactly. These are digital checks. No physical builds were tested.

### Hidden bodies, saved views and drawing styles
Bodies can be hidden (eye in **Objects**, action bar, `Ctrl+H`), shown alone (`Shift+I`, as Onshape's isolate) and all shown again (`Ctrl+Shift+H` or the chip that counts the hidden ones). **Views and display** draws bodies with edges,
without, see-through or as lines, and saves views by name with camera, hidden bodies and style (SketchUp's scenes). All of it is a matter of the view (`packages/editor/src/view-state.ts`, `views-panel.ts`): kept per project on this
device, never in the project file, in history or in exports. Hidden bodies are not picked, framed, snapped to or taken by Select all.
Tests: `tests/view-state.test.ts` (12), `tests/browser/views.spec.ts`.

### Patterns along a line (document version 110)
**Pattern** has a third type, **Along a line**: copies follow a sketch or a curve through space, evenly over all of it or at a distance, turning with it or keeping their direction (Onshape's curve pattern). A new one takes the line
nearest to the body and starts at the end where the body is. It follows the line, its parameters and Undo; what no longer fits is refused with the numbers. Both kernels use the same places (`packages/core/src/pattern-path.ts`): the
frame is carried along lines and arcs without rolling. Command `pattern <body> path "<line>" <count> …`. A pattern that is edited shows its copies from the first one, circular ones too.
Tests: `tests/path-pattern.test.ts` (14), `tests/browser/path-pattern.spec.ts` on `chromium` and `ipad`, round trip for version 110. The unused old pattern dialog is gone.

### P1: CrispWright without the soft-shadow slowdown
[#3023](https://github.com/CrispStrobe/crispwright/pull/3023) merged as `40a261ba21` with all checks green, browser gates included: `9040910e`, document version 109. The three robot project steps took 175, 204 and 154 s
(with `560901b8`: 340, 392 and 264 s; one run each, so the runner's speed plays a part). CrispWright's CAD browser gates only run when the pull request has the label `ci:browser`; without it everything is green and they were skipped.

### P1: CrispWright has CrispCAD 0.2.0
[#3016](https://github.com/CrispStrobe/crispwright/pull/3016) merged as `2618a7a7e3` with all checks green: `560901b8`, document version 109 (before: `5b8bd75a`).

### No soft shadows without a graphics chip; sheets and surfaces have their own menu
Found when CrispWright took release 0.2.0: its robot checks, which draw in software (SwiftShader), needed about 16 % more computing time
than with `5b8bd75a`. With a graphics chip (Apple M1) loading a robot shows no difference between the two.
- Drawn in software, making the shadows holds up whatever next asks the graphics side something, for seconds. They are now off there
  unless chosen in the settings (`drawsInSoftware`; the option `softShadows` left out means this). Building the shadow programs in the
  background, or waiting for a WebGL fence first, only moved the wait elsewhere and was dropped.
- On a slow device more than 180 ms pass between two pictures of a moving model, which counted as standing still: shadows were made
  and thrown away again. During a simulation they now wait for 1.4 s of rest, and after vain attempts the wait doubles up to that.

**Exact modeling** had 30 entries, more than fit in a window of 750 px: the 15 for sheet metal and surfaces are a submenu of their
own, **Sheets and surfaces** (section `sheet` of `editor-menu.ts`; hosts show it by themselves).

## 2026-12-25

### Release 0.2.0
`560901b8`: [release](https://github.com/CrispStrobe/CrispCAD/releases/tag/v0.2.0) with the Mac disk image (Apple silicon and Intel, signed and notarized), web app and SDK packages; the [web app](https://crispstrobe.github.io/CrispCAD/) is deployed
from the same commit and was checked online and offline. Document version 109. Full vitest on `5a03a8fe`: 3,866 passed, 13 failed (12 time limits under a load above 100, one old checksum in the library manifests); all 13 pass rerun after the fix.

### P47: the package Bambu Lab printers list (`.gcode.3mf`)
The apps and `print` send the G-code as a `.gcode.3mf` with a picture of the part, print time and weight, the format Bambu Studio sends, instead of plain G-code; `slice part.bcad part.gcode.3mf` writes it.
`packages/geometry/src/slicer/bambu-package.ts`, file list after Kiri:Moto's MIT export. A start names the plate (`project_file`), without AMS and with the bed levelled first. The apps read the serial number from the printer, as the command line does, so the field for it is gone. Checked against the simulated printer only.

### P47: slicing and Bambu Lab printers from the command line, and Kiri:Moto presets repaired
`slice <project> <out.gcode>` (MCP `cad_slice`, read-only) and `print <project> <address>`: slices for the printer, sends the file, and starts it only with `--start`. The client is `apps/cli/bambu-client.mjs`, Node's own TLS and no new
dependency, with the rules of the Swift client of the apps; both run against one simulated printer (`scripts/lib/bambu-simulator.mjs`). The serial number comes from the printer's certificate, so the check that a slice fits the model
always applies. The access code is typed unseen, or read from a file or the environment, never an argument. MCP can slice but not send. Not tried on a real printer yet.
Found on the way, in the apps too, and fixed in `packages/editor/src/kiri-slicer.ts`: the **generic Marlin and Klipper presets** wrote `NaN` for every coordinate and neither homed nor heated; the **A1 preset** ignored the chosen
temperatures (always 220 and 65 °C); reference, hole and sheet bodies were printed as well. G-code with an invalid number is now refused. Checks: `tests/bambu-client.test.ts`, `tests/fdm-slicer.test.ts` (every preset), `scripts/verify-bambu.mjs`.

### P49, last part: domes and split faces (document version 109)
Both on the kernel as it is (0.1.25). **Dome** (`dome-faces`, `packages/exact/src/dome-faces.ts`): a round face gets a cap of a sphere, up to half a ball; a face between three to eight straight sides gets the product of
the distances to its sides, an exact Bezier surface that is zero on every side and has one summit. A negative height hollows. Holes and rounded corners go through the dome. Refused with the reason: corners that point inward,
more than eight sides, hollows through the body. **Split face** (`split-faces` along a plane measured from a flat face, `mark` along a sketch on the face; `packages/exact/src/split-faces.ts`): the face is taken out as a
sheet, trimmed inside and outside the cutting body and sewn back in; the volume stays the same to 1e-6. The inner piece gets a name of its own, the rest keeps the face's name. Push-pull moves a piece alone (the kernel
would move the whole plane). By hand, commands `dome`, `split-face`, `face-sketch split`, MCP. Properties names push-pull and the other face steps properly (it said "Change hollow"). Checks: `tests/dome-split.test.ts`
(20 cases, most against calculated volumes), `tests/mcp-face-sketch.test.ts`, `tests/browser/dome-split.spec.ts` on `chromium` and `ipad`, round trip for version 109.
A smooth surface shows no crease, so the exact display lists the seams (`display.seams`, polylines) and the view draws them. Fillets, chamfers and Booleans join faces of one plane:
`keepPieces` cuts them again after every later step, and a face chosen by its direction (`--face 0,0,1`) is the whole face with all its pieces.

### P49, second part: hole table on drawings (document version 108)
An assembly sheet with *Hole table* gets a page with place, axis, size and depth of every round hole, and the same label (A1, A2, B1 …) beside it in the view that looks along it. The holes come from the exact
faces (`packages/core/src/hole-table.ts`), so holes of any origin count: standard, combined, scripted, imported. Counterbore, countersink and drill tip belong to one hole; bosses, slots, rounded corners and closed
cavities are left out. An exploded sheet has the table without the labels. In the dialog, `drawing set … hole-table on`, MCP `holeTable`. Checks: `tests/hole-table.test.ts` (10 cases),
`tests/browser/hole-table.spec.ts` on `chromium` and `ipad`, round trip for version 108.

### P49, first part: replace a face (document version 107)
`replace-faces` lets a flat face end at the plane of another face (or a free plane), also slanted, with a distance beyond it; it follows when the other face moves. The body is made too long at the face and the part past
the plane is cut off; where a neighbour would be swallowed on the way, a straight column is added instead (`packages/exact/src/replace-faces.ts`). What does not belong to the face keeps its height. Refused with the reason:
planes that stand too steeply, a face that would vanish, growing past a neighbour with leaning sides. By hand, command and MCP. Checks: `tests/replace-face.test.ts` (10 cases against calculated volumes),
`tests/browser/replace-face.spec.ts` on `chromium` and `ipad`, round trip for version 107.

### P48: move and turn a hole, a pocket or a boss of a finished body (document version 106)
`move-faces` on an exact feature: distance along X, Y, Z (numbers or formulas) and a turn about an axis. The kernel closes the body without the feature, moves the cut-out or added part, makes it long enough to
reach the body again and joins the two; face names stay, so later rounds and bevels follow (`packages/exact/src/move-faces.ts`). Refused with the reason: off the body, through the body, turned too far, a rounded foot
or rim that would leave its face. By hand (*Move* in the face bar), by command (`--whole` finds the other faces) and over MCP. Checks: `tests/move-faces.test.ts` (20 cases against calculated volumes),
`tests/browser/move-faces.spec.ts` on `chromium` and `ipad`, round trip through CrispWright's project files for version 106.

### Bambu Lab printers from the Mac and the iPad, only with G-code made for them
Sending to a Bambu Lab printer also works in the iPad app, with one native client for both (before: `curl` in the Mac app, the file itself unencrypted, the access code in the process arguments, "started" without an answer).
G-code for another machine is refused. Checks: `scripts/verify-bambu.mjs` 11 cases against a simulated printer, `tests/bambu-printer.test.ts`, the panel at desktop and iPad size, the plugin in the iPad simulator. Not
tried on a real printer (P47). How it works: [PRINTING.md](PRINTING.md#bambu-lab-printers).

### CrispCAD 0.1.0: first release, web app online
Release [v0.1.0](https://github.com/CrispStrobe/CrispCAD/releases/tag/v0.1.0) from `54b89e08`: Mac app for Apple silicon and Intel (Developer ID, notarized), web app, SDK packages, checksums. The web app runs at
<https://crispstrobe.github.io/CrispCAD/>, checked there with a box, an exact fillet and an offline reload; publishing the `gh-pages` branch works with Actions off. iPad build 43 is on TestFlight. Unit tests:
3,813 passed; `model-library-arc.test.ts` ran into its 5 s limit under load and passes alone. How: [RELEASING.md](RELEASING.md).

### Copy, paste, duplicate and delete in the main bar

- The four icons have a fixed place left of Undo at every width, grey while nothing is selected. Before, copy, duplicate and delete vanished from the bar on an iPad and only the menus had them. Rarer tools move
  into **…** instead (`contextActions` in `packages/editor/src/index.ts`; `tests/browser/usability.spec.ts` at four widths).

### Web app on GitHub Pages, first release

- https://crispstrobe.github.io/CrispCAD/ is the built web app, put on the branch `gh-pages` by `npm run deploy:pages`. Release 0.1.0 has the Mac app for Apple silicon and Intel, the web app and the SDK packages
  (`scripts/release-assets.mjs`, [RELEASING.md](RELEASING.md)). Everything is built locally. The README was brought up to date.

### Pipes and sweeps along edges of a body

- Chosen edges of a body become a line in space that carries a pipe or an outline (document version 105): **Along edges** in the bar for edges, `draw-curve edges "body" <number|reference> …`, `cad_draw_curve` with
  action `edges`. Edges that go on from one another are one line; round edges are true arcs, so a bead round a rim is an exact torus (volume within 0.001 mm³ of Pappus). The line follows the size of its body with
  everything made along it, in one step, and says so when its edges are gone (`curvesOf`, `edgeCurvesOf` in `packages/exact/src/meet-curves.ts`; `readEdgeLines`, `turnedLine` in `packages/core/src/laid-curve.ts`;
  `through` in `space-curve.ts`; `tests/edge-lines.test.ts`, `tests/mcp-curve.test.ts`, `tests/browser/edge-lines.spec.ts` at both sizes; Brickwright round trip).
- The editor and the MCP server each copied the fields of an exact request by hand, and a new one was lost on the way to the kernel. Both use `exactRequestMessage` now.

### Sketches snap to the edges of other bodies

- While drawing or dragging, the edges of a body the pointer rests on for 0.18 s (within 8 px), or that a finger touches, are read and shown. Corners, middles, centres and the edges themselves are met,
  with the body's name beside the pointer. Nothing is tied to the body and no area is closed by it; "Use edges of bodies" stays the way to lines that follow. Bodies with more than 1,500 edges are left
  out (`snapsOfOther` in `packages/core/src/sketch-infer.ts`, `restOn` and `snapsNear` in `packages/editor/src/sketcher.ts`; `tests/sketch-other-snaps.test.ts`, `tests/browser/sketch-makers.spec.ts`).
- Lines taken from a body stay with it as it was before a round added later. That is the order of features, not a gap, and is written down so in [SKETCHER.md](SKETCHER.md).

### Short sizes on the model

- The size fields beside a body show two decimals ("46.3" instead of "46.30127"), more only below 1 mm. In the field the size is there in full and selected, so typing replaces it; leaving it unchanged
  changes nothing (`sizeLabel` in `packages/editor/src/resize-controls.ts`; `tests/resize-label-layout.test.ts`, `tests/browser/dimension-resize.spec.ts`).
- **Knurled grip, measured, nothing changed.** Processor time of the first build: 11.4 s, of which 8.7 s are the one join of the cylinder and 24 ridges. One hand of ridges joins in 1.0 s; the
  rest is their crossings. Other orders are slower: first one hand, then the other 9.6 s, crossing pairs first 10.5 s, each hand by itself 12.3 s, four groups not done after 280 s. The ridges take about 45 ms each once the
  kernel is warm, so making one and turning it would save about 1 s.

### TestFlight build 42; guide pictures

- Build 42 from `9ff7e1d7`: validated, launched on a simulator, processed by Apple. The Mac app is the same commit.
- All eight pictures of the guide are made again with `scripts/capture-guide-screenshots.mjs`; the code editor and the bar for several bodies were still the old ones.

### Pipes along slightly bulging arcs are taken; named solids are not read twice

- **Fixed: a right pipe was refused** as "reaches 0.0036 mm further than the model", for example along `[[0,0,0],[30,0,0],arc([40,4,0],[44,14,0]),[44,40,0]]`. Where an arc goes a little past the
  direction of the next line, its outside bulges micrometres past the end. The mesh that the exact box is widened by was coarser than the limit of the comparison. Before a body is refused for its box, that is
  measured once more to half the limit (`compareWithMesh` in `packages/exact/src/cross-check.ts`, `tests/sweep-arc-corners.test.ts`).
- **Named solids.** Naming the faces of a solid made the kernel read faces, edges, volume and box again. They are carried over (`packages/exact/src/kept-solids.ts`; the test compares with the kernel's own
  answer). A hollow pipe with two corners at arcs: 5.4 to 5.9 → 5.1 to 5.5 s of processor time, 8 s for the first body after the start. The rest is spread over nine steps of the kernel; pieces
  revolved and extruded instead of swept are not quicker once they are sewn.

### Tablets held upright; the name CrispWright

- **Panels.** On a view 721 to 900 px wide (an iPad held upright) Objects and Properties start closed and open one at a time; in landscape both are as they were before
  (`fitPanels` in `packages/editor/src/index.ts`, `tests/browser/upright-tablet.spec.ts`). The model has 834 px of 834 instead of 414, on an iPad mini 744 instead of 324. Embedded editors
  are unchanged.
- **Toolbar.** "Drop to workplane" moves to the … menu when there is no room, instead of lying half under Undo; the fade beside Undo shows only when the bar scrolls; the project name has room for
  "Untitled design".
- **Shape library opens without a stall.** Its pictures are drawn on a canvas kept on the processor (`evaluatedPreview` in `packages/editor/src/shapes.ts`). Writing them out took 890 to 1,130 ms of the page's
  thread while the library opened, now 11 to 21 ms (software graphics, three runs each; less to gain with a real graphics card).
- **Browser specs.** The `ipad` project is landscape, where both panels show. Specs that read the saved copy wait for it (`saved` in `tests/browser/ui.ts`): it is written one timer after an edit.
- **Names.** Visible text says CrispWright for the other app and CrispCAD for this one, except in the header of exported STL files, which the
  byte-for-byte checks of the library need. The records of the model library are pinned by checksum and unchanged, licence texts included; its panel shows the author and the notes with today's name (`ownName`). Identifiers stay: packages `@brickwright/*`, bundle ID, file types, storage keys. The Mac app uses `~/Documents/CrispCAD` for new users and
  keeps `~/Documents/Brickwright CAD` where that exists.

### Sweeps and pipes round corners at arcs

- A path may have a corner where an arc meets a line or another arc (`packages/core/src/code-sweep.ts`, `sweepSections`; `tests/sweep-arc-corners.test.ts`). It was refused, which also hit
  lines drawn by hand and curves where a ball comes out over the edge of a box. The arc runs on straight to the mitre plane and both sides are cut there, by a box no larger than
  needed, because a path such as a D crosses that plane again. Both kernels and the export to OpenSCAD and JSCAD use this one description.
- **Exact kernel** (`corneredSweep`, `sewCorners` in `packages/exact/src/lower-cad-script.ts`). Its union does not manage the cut ends of round profiles, which touch along curves that part
  tangentially. They are sewn along their outlines, with the flat crescent on the inside of the corner ruled between them. Volume of a hollow pipe along three arcs: 636.8061 mm³, 636.8060 by
  integration. The kernel gives the volume of a part cut across a bent surface to 0.05 % only, so joins of such parts are checked to 0.2 %.

## 2026-12-24

### Long exact steps are built once; lettering in scripts has exact edges

- **Solids are kept between requests** (`packages/exact/src/kept-solids.ts`, `tests/kept-solids.test.ts`). Listing the edges of a body, building a bevel
  on it and measuring it are three requests, and each built the whole body again. Now up to six solids that took more than 250 ms stay in the kernel
  until a part of them changes; the faces and edges of a solid are read once. A step that something is joined to is not kept, because the check against
  the mesh kernel needs the drawing made while it is built. Nothing is
  kept for documents that count faces as before version 59: there the kernel's order in each evaluation decides what a number means. Processor seconds before and after, knurled grip: bevel on the rim 22 → 8, measuring it
  26 → 8, a second bevel 5. The first build stays at 20 s, 11–12 s of it one join; the order of joining makes no difference.
- **A round or bevel too large for its edges** is refused at once. The body was built again with flat outlines first (name tag: 11 → 4 s).
- **Fixed: text in a script had no exact edges.** The check against the mesh kernel took letters for straight ones, so every text with a round letter was
  refused as “0.0014 % larger than the model”. `textOutlineLoss` in `packages/geometry/src/font-profile.ts` says what the straight sides of the letters
  lose (`tests/text-cross-check.test.ts`).

### Face colours in STEP and FreeCAD files, soft shadows (P45j; the feature-parity wave is complete)

- **STEP.** `packages/exact/src/step-colours.ts` reads the colours of faces from the file's text and adds them to what the kernel writes, which knows
  body colours only. It relies on the kernel keeping the order of the shell: true for all 152 bodies of seven Adafruit files, and checked on
  every import and export by number and kind of the faces. Where it does not hold, the body keeps one colour and is named. Bodies rebuilt from features
  take the colours by place (`coloursByPlace`). A linked instance with face colours of its own is written as a part of its own.
- **FreeCAD.** The colour list of a shape (`ShapeAppearance`, `DiffuseColor`) goes to its faces, also on replayed bodies and primitives. Shapes of
  several solids keep one colour, because the kernel orders their solids differently.
- **Soft shadows.** `packages/editor/src/contact-shadows.ts`: ambient occlusion of the bodies alone, made 180 ms after the view comes to rest and kept
  until something moves, so turning costs nothing extra. Settings › Soft shadows turns it off.

### Overlaps coloured by depth, also in an exploded view (P45k, last part)

- **Depth.** `packages/geometry/src/analysis/overlap-depth.ts` measures an overlap by the largest ball that fits inside the shared solid (its diameter, in mm).
  `interference` returns it as `depthMm` with `shapes` or `depth`; the MCP tool `cad_check_interference` gives it as well.
- **Colours.** Pale yellow up to 0.05 mm (a press fit), pink at 0.5 mm, dark red from 5 mm, on a logarithmic scale (`overlapColour`). One orange was hard to
  see on the default body colour. The report names the depth, deepest pair first, with a dot in the colour of the view.
- **Exploded view.** The overlap switch of the assembly panel also works for exploded views, live while they play.
- **Browser specs.** Nine specs waited for a toolbar button "Command palette" that has moved into the … menu; they use `toolbarButton` now. A click in a
  browser spec gives up after 60 s instead of using up the time limit of the whole test.

### Nuts, large QR codes and the knurled grip (P46, sixth and last part)

- **Nut.** The ridge that cuts a nut's thread has 962 flat faces, too few for `meshForm` to read it as wound. `smoothMeshForm` now does, under the
  same safeguard as smooth outlines (a mesh whose faces are named by number keeps them). The nut has 31 faces instead of 781 and takes 1.2 s instead of 9.
  Faces of a wound mesh are named `<mesh>:gl<half turn>.s0.<side>.<sides>`, `gb`, `gt`.
- **Ends of threaded holes.** `packages/exact/src/edge-bevel.ts` looks at each outline of the end face: a thread is turned from its crest inwards, a
  threaded hole from the bore outwards, all else goes to the kernel. Before, the turned cut went round the outermost edge only: a nut would have lost its
  six corners and nothing else. Holes made with `thread(…)` in a script, refused until now, take it too. The tool of a round leaves
  the tangent by a thousandth of the radius, and is turned about its axis where the kernel does not get the cut.
- **QR code.** `packages/exact/src/box-union.ts` finds the surface of eight or more joined boxes on the grid of their sides and hands it to the kernel
  complete. The large code (285 nodes, 808 faces): 14 s before, about 2 s now, same faces and volume. Names: `<box>:gp<side>.6`. Boxes that touch
  along an edge only, or whose faces are named by number, are joined as before. Checked against the kernel on boxes thrown together at random.
- **Knurled grip.** New ones have triangular ridges of both hands that begin half a step apart and stop 2 mm before the ends. One solid whose rims take a
  bevel and a round; the 24 crossing ridges take the kernel 12 to 15 s. Grips in existing projects stay as they were and are refused at once.
- **Name tag.** Since outlines are smooth, its plate has 8 rim edges and takes 0.5 and 1 mm; the whole front face is still refused, because the letters
  have edges 0.06 mm apart.
- Tests: `tests/thread-rims.test.ts`, `tests/box-union.test.ts`, `tests/library-solids.test.ts`; a nut beveled in the browser in `tests/browser/view-bars.spec.ts`.

### Smooth outlines of meshes (P46, fifth part)

- `packages/core/src/mesh-curves.ts`: arcs and free curves in the outlines of straight layers. A curve turns by no more than a circle of 16 sides
  from side to side (at least 4 sides for an arc, 8 for a free curve); where many curve-like sides are left over, the outline stays as it is (gear).
  Teardrop 68 → 5 faces, heart 66 → 4, crescent 98 → 4, port 132 → 6, lettering “ABC” 541 → under 60, built in half the time.
- **Saved projects keep their edges.** Mesh faces were named by number. `numberedMeshes(document)` finds every mesh whose faces are named that way
  anywhere (rounds, mates, drawings, sketches on faces, copies); such a mesh keeps the form it had. Smooth bodies name their faces after the curve
  that made them (`<mesh>:gs<outline>.<curve>.<curves>`, `gb`, `gt`), so the two can never be mistaken for each other.
- Where the kernel fails on the smooth form, or gets another volume than the straight sides allow, the older form is used, then the flat faces.
- **Gear.** The library gear had almost no steps in its root fillets. New ones (`evenSpurGearPolygon`) space them evenly along each curve and
  get one face per fillet, flank, tip and root (123 instead of over 600), so the rim takes a 0.3 mm bevel, which was refused before. It costs
  about 5 s of processor time. Gears in scripts and in existing projects are as they were.
- Tests: `tests/mesh-curves.test.ts`; a heart rounded in the browser in `tests/browser/view-bars.spec.ts`.

### Rounds on straight lofts and on the end of a thread (P46, fourth part)

- `packages/exact/src/flat-seams.ts`: where flat faces lie side by side in one plane (the top of a straight loft), the kernel's
  round over the seam had a face it could not turn into triangles, or failed. Then the faces in one plane are made one and the
  round or bevel is built on that. Chosen edges and face names are carried over. Only where the direct way fails, so what was
  built before keeps its edges and names. In the kernel alone, 14 of 14 rings work this way (3 to 6 sections, even and uneven).
- `filletEdges` (`packages/exact/src/edge-bevel.ts`): the end of a thread is rounded with a turned cut, as its bevel is.
- Tests: `tests/flat-seams.test.ts`, `tests/wound-mesh.test.ts`.

### QR codes as exact solids, quick answers where there is none (P46, third part)

- `packages/exact/src/corner-touch.ts`: boxes joined into one body that touch along an edge only (the squares of a QR code) are
  no solid. The exact kernel builds them 0.0001 mm larger, and the mesh kernel's body it is compared with likewise, so the check
  is as strict as before. The model does not change. 0.00001 mm is too little for the kernel.
- `crowdedMeshes` (`packages/core/src/mesh-form.ts`): combinations whose flat faces could cross more often than those of two
  meshes of the largest size are refused before the kernel starts. The knurled grip took two minutes to fail (6.5 million possible
  crossings, the limit is 4.2 million); the next library shape has 25,000.
- The ruler is a reference body: it has no action bar, so there is no Round to offer.
- Tests: `tests/library-solids.test.ts`.

### Shortcuts after a dialog from the … menu (P41)

- A dialog opened from a menu left the focus nowhere when it closed, and no shortcut worked until the next tap. The view takes the
  focus then. `tests/browser/command-palette.spec.ts` opens the palette from the menu on narrow screens and checks it.

### Playback with overlaps, measured

- 22 bodies, a hinge on Play, overlaps shown, in Chromium on an M1: 60 frames per second, the marking follows about 8 times a second.
- The marking was drawn with new materials each time, so its shaders were compiled again at every update (3 of 6 seconds in the
  software renderer). `createFindingOverlay` keeps them now; `tests/finding-overlay.test.ts`.

### Lofts closed into a ring (P45e2, document version 104)

- `loft-through … --ring`, **Closed ring** in the Loft panel, `ring` in `cad_loft`: the loft runs on from the last sketch to the
  first, without ends; smooth or with straight sides, three sketches or more, no guides or end directions.
- Exact kernel 0.1.25: `loft` takes `closed`. The skin is a closed cubic, one face per side all the way round. Volumes agree with
  that curve's closed form to 1e-5 (3 to 12 sections of a torus). Split in two halves the ring looked the same, but the kernel rounded no
  edge across the joints.
- The kernel took the direction of a loft from where the sections' planes are placed. Sketches on planes through one origin (four
  round Z on XZ and YZ) were therefore refused or turned inside out, open lofts too. It now takes the middles of the outlines.
- Tests: `tests/ring-loft.test.ts`, in the kernel package `tests/closed-loft.test.ts`.

### Round and Bevel on screws, threads, springs and bent tubes (P46, second part)

- `packages/core/src/mesh-wound.ts` (`woundForm`) reads from the points of a mesh that it is one section wound about Z: a thread's
  ridge, a wire, a bent tube. It asks for equal rows, each turned and moved up alike, and for the volume that follows from them.
  Only meshes with more than 2,048 flat faces are asked, so bodies that could be rounded before keep their edges. Saved documents
  do not change and need no new version.
- `packages/exact/src/mesh-solid.ts` builds these with `exactCoil` or a partial revolve. Spring ends are cut square to the wire,
  as in the mesh: along the slanted rim of a plain coil no bevel has one width.
- `packages/exact/src/edge-bevel.ts` bevels the end of a thread with a turned ring when the kernel cannot close the corner at the tip
  of the ridge. Only where all edges of the end are chosen and its curves are the spirals of a helical flank; a flat cam is not touched.
- Tests: `tests/wound-mesh.test.ts`. Round on the end of a thread is still refused (PLAN.md P46).

### Overlaps drawn in the view, joints that keep moving, parts list (P45k, second part)

- `interference(..., {shapes:true})` returns the solid that two bodies share as triangles; `overlapsInPose` does it for bodies moved
  as a joint moves them (pairs a joint connects are left out).
- Check interference: tap a pair to see its overlap in red, previous/next, or all at once. A joint on its slider shows overlaps
  live, asking only for the newest pose; Play goes on until stopped (round for a full turn, else there and back).
- Parts list: a tab of the Assembly window (menu Assembly) with CSV and Markdown, and `bom [csv|md]` in the terminal.

### Steps of a body as a bar (P45k, first part)

- `step-bar.ts`: the selected body's steps as icons, docked at the bottom (its grip moves it to another side). Drag a step to
  another place (Alt+arrow keys), switch it off, open its values, or drag the marker to see the body after an earlier step.
- `moveBodyStep` moves a step over several places at once. The body's place, colour, finish, material, joints, mates, bound
  position and linked copies stay with the body; before, moving the last step lost them. `step move <id> to <number>`.
- `changeStepWithKernel` computes the exact steps that follow before anything is changed, in one Undo step.
- Fixed: "Go back to here" failed with "orphaned nodes" on bodies with exact steps and kept showing the finished body.

## 2026-12-23

- **P45j, colours and finishes, also of single faces** (document version 103; `packages/core/src/{face-looks,paint-commands}.ts`, `packages/editor/src/{face-looks-view,look-panel}.ts`, `packages/geometry/src/face-colours.ts`; `tests/face-looks{,-export}.test.ts`, `tests/browser/face-looks.spec.ts`): satin, matt, gloss, metal and glass (glass for whole bodies), and a colour or finish per face, kept by the stable name of the face, so that it stays there when the body is resized, rounded, cut, joined or copied. Studio light only where something shines. `paint`, `cad_paint`; 3MF holds face colours, OBJ and STEP those of bodies.
- **P45e2, loft from a sketch on a face** (document version 102; `packages/core/src/loft-feature.ts`, `packages/exact/src/loft.ts`; `tests/face-loft.test.ts`, `tests/browser/face-loft.spec.ts`): a loft starts from, ends on or runs through sketches on flat faces, also from one body to another. The kernel finds the face each time the loft is built, so that it follows the body's shape and place. The body cannot be deleted from under it.
- **P45j, Keep Tool and Split by Body** (document version 101; `packages/core/src/{instances,session,split}.ts`, `packages/editor/src/body-bar.ts`; `tests/keep-tool.test.ts`, `tests/browser/keep-tool.spec.ts`): a body can cut or intersect another and stay. The cut holds a linked instance of it, so it follows the tool's shape and not its place; deleting the tool leaves the cut as it was, and names of cut faces go over to the copy. A body is split by another into what lies outside and inside. As icons for two chosen bodies, `subtract … --keep-tool`, `split "A" by "B" [outside|inside] [--keep-tool]`, and `cad_split_body` with `otherObjectId`.
- **Curves where two bodies meet, and directions at points** (document version 100; `packages/exact/src/{meet-curves,fit-curve}.ts`, `packages/core/src/{laid-curve,space-curve,curve-commands}.ts`, `packages/editor/src/{lay-panel,curve-tool}.ts`; `tests/{meet-curves,meeting-curves-core}.test.ts`, `tests/browser/meet-curves.spec.ts`): the rings and lines in which two bodies cut through each other, as curves that follow both; checked against the formulas of crossing cylinders, balls and boxes. A curve through space can be told which way to run at a smooth point or an end. In the view, with `draw-curve meet` and `way`, and over MCP.
- **Sweeps round rings that leave their plane** (`packages/core/src/code-sweep.ts`, `packages/exact/src/lower-cad-script.ts`; `tests/sweep.test.ts`): they were refused. Any profile goes round smooth ones, round ones also round corners; what would be left over of the profile's turn is spread along the way, the same on both kernels. Hollow pipes close to rings too.
- **P41, the tests that failed since P44/P45**: 26 texts that had no German, `step` as a second name of `steps`, and lists in tests that newer commands had outgrown.
- **Sizes and rules in space, lines laid on in parts, saved curves in the view** (document version 99; `packages/core/src/{space-rules,laid-curve,curve-commands}.ts`, `tools/sketch-constraints/space.dart`, `packages/exact/src/lay-curve.ts`, `packages/editor/src/{curve-tool,saved-curves}.ts`; `tests/{space-rules,space-rules-commands,laid-parts,saved-curves}.test.ts`, `tests/browser/space-rules.spec.ts`): the points of a curve through space take lengths, distances along an axis, angles, directions, equal, parallel, square and fixed, in the view, with `draw-curve rules` and over MCP; they follow parameters and hold while pulling. A line that leaves the body and comes back is laid on as a curve for each part. Curves that nothing is made of yet show in the view, each with an eye.
- **Pipes along smooth curves can be rounded, bevelled and are kept** (`packages/exact/src/{lower-cad-script,step-import,cross-check}.ts`; `tests/long-sweep.test.ts`): rounding the ends of a pipe along a long smooth curve was refused (the kernel's result was wrong), and a flat profile was refused altogether, because the kernel turned it by 0.2°. The ends are now surfaces of their own, flat profiles go in short pieces. A pipe of 42 arcs on a busy Mac: Measure again 1.4 s → 0.3 s, Fillet refused after 8.4 s → done in 3.4 s.
- **Curves through space, laid lines, and sweeps that follow** (P45i; document version 98; `packages/core/src/{space-curve,sweep-feature,laid-curve,curve-commands}.ts`, `packages/exact/src/lay-curve.ts`, `packages/editor/src/{curve-tool,loft-panel,lay-panel}.ts`; `tests/{space-curve,mcp-curve}.test.ts`, `tests/browser/space-curve.spec.ts`): lines and smooth curves are drawn in the 3D view along X, Y, Z, on corners and faces of bodies, with typed lengths and corner radii ([SKETCHER.md](SKETCHER.md#curves-in-space)). The line of a sketch can be laid onto a body and follows both. Pipes and sweeps follow their line, outline and parameters, can be changed later, and show while they are set up. Curves with handles work as paths as well (from P45e2). `draw-curve`, `pipe edit`, `sweep-path edit`, `cad_draw_curve` over MCP. Measured: a pipe's volume agrees with length times cross-section to 6 digits; a line laid onto a cylinder stays within 0.015 mm of it.
- **Edges of other bodies in a sketch** (P45g2, finished; document version 97; `packages/core/src/{followed-bodies,face-edges,exact-feature,draw-commands}.ts`, `packages/editor/src/{sketcher,index}.ts`; `tests/sketch-other-edges.test.ts`, `tests/browser/sketch-makers.spec.ts`): **Use edges of bodies** offers the edges of every body the pointer comes to, dropped straight onto the sketch, on faces and now on planes too. The lines follow the body's shape, also from body to body in one step, but not its place, so that parts can be laid out. A body cannot use edges of what is made from it. `draw-sketch … edges all|@X,Y of "body"`, also over MCP.
- **No more lags in the sketcher and the view** (`packages/editor/src/{viewport,sketcher,transform-readout}.ts`, `packages/core/src/sketch-{edit,made,drawing}.ts`): the page was asked for its size at every projected point, which made it lay itself out again each time; the size is now kept. Pointer moves and camera turns are drawn once per picture, and lines, areas and letters that did not change are not worked out again. Time per picture before and after, on a busy Mac: 112 holes, moving the pointer 212 → 17 ms, turning the view 488 → 19 ms, dragging a point 259 → 16 ms; a text of 26 letters 171 → 17, 318 → 18 and 371 → 17 ms. 120 bodies: 17 ms while turning, hovering and dragging a body (while dragging, one picture in twenty takes 38 ms or more).
- **Text along a line, arc, circle or curve** (P45g2; document version 96; `packages/core/src/{sketch-made,sketch-edit,draw-commands}.ts`, `packages/editor/src/sketcher.ts`; `tests/{sketch-made,draw-commands}.test.ts`, `tests/browser/sketch-makers.spec.ts`): text put on a line follows it, stays text, and moves along when the line changes; it starts upright, and can be put on the other side or made straight. `draw-sketch … text X,Y "words" along @X,Y [flip]`, `set <text> along none`, also over MCP.
- **Edges that are not on the face, in a sketch** (P45g2; `packages/core/src/{face-edges,sketch-infer}.ts`; `tests/sketch-face-edges.test.ts`): **Use edges of the body** also offers the body's other edges, dropped straight onto the sketch. They follow the body like the edges of the face. `draw-sketch … edges x,y` finds them too; `edges all` still means those of the face.
- **Exact Measure on a ball** (P45h2; `packages/exact/src/cross-check.ts`; `tests/exact-cross-check.test.ts`): the check first compares with a coarse mesh corrected for its curvature, and only measures against the fine mesh when that does not fit. A ball with a hole took about 28 s and now 0.3 s. Volumes that are 0.1 % off are still refused.
- **Emboss and engrave on curved faces** (P45h; document version 95; `packages/core/src/{curved-sketch,face-sketch-commands,draw-commands}.ts`, `packages/exact/src/curved-sketch.ts`, `packages/editor/src/face-sketch-tool.ts`; `tests/{curved-sketch,mcp-face-sketch}.test.ts`, `tests/browser/curved-sketch.spec.ts`): **Sketch here** also takes a curved face; the sketch touches it where it was tapped, and Extrude or cut raises or sinks it. On cylinders, cones and in bores it is rolled on with its lengths kept, else (or with **Straight on**) pushed straight on; also across the joints of a lofted skin and on balls. The result is an exact solid: a rolled rectangle has its exact volume, its edges take a fillet, and it follows the body when the radius changes. `face-sketch … --on X,Y,Z [--straight]`, `draw-sketch new … --face … --on`, `cad_sketch_on_face` and `cad_draw_sketch` with `on`. Eight letters take about 5 s in the kernel. Limits: a sketch may not go once round completely or over the tip of a cone, and edges of a curved face cannot be used as lines.
- **Exact loft through sketches, along guide curves** (P45e; document version 94; `packages/core/src/{loft-feature,loft-commands,sketch-crossings}.ts`, `packages/exact/src/loft.ts`, `packages/editor/src/loft-through-panel.ts`; `tests/loft-through.test.ts`, `tests/browser/loft.spec.ts`): true circles and arcs, sketches on tilted planes, holes, guide curves, ends square to their sketch, straight sides. The body follows its sketches, takes fillets, can be edited, and shows exactly while choosing. `loft-through` in the terminal and CLI, `cad_loft` over MCP. The sketcher marks where lines of other sketches run through its plane. Not possible: sketches on a face, a loft closed into a ring.
- **`cad_draw_sketch` can change a sketch that exact features use**: they are rebuilt in the same step; before, the change was refused.
- **Datum planes can be moved again**: changing a datum plane, or adding or deleting a further one, failed. Exact features on bodies drawn on a datum plane now notice when it moves; those in saved models count as out of date once and are recomputed.

- **The sketcher keeps what was made changeable** (P45g2; document version 93; [SKETCHER.md](SKETCHER.md); `packages/core/src/{sketch-made,face-edges,draw-commands}.ts`, `packages/editor/src/{sketcher,drawing-solve,import-sketch-dxf}.ts`, `apps/shared/sketch-solver.mjs`; `tests/{sketch-made,sketch-face-edges,draw-commands}.test.ts`, `tests/browser/sketch-makers.spec.ts`): patterns with a count and spacing that can be changed, curves with handles, text that stays text, edges of the face that follow the body, DXF files with open lines. `draw-sketch` and `cad_draw_sketch` draw, size and change sketches in the terminal, the CLI and MCP, where the solver now runs too (`constraint add` needed it as well).
- **Parameters in drawn sketches**: a parameter used in one can be changed; angles read formulas as degrees.
- **Copies keep their sketches**: copying a body with a sketch on its face, or one whose sketch lies on a datum plane, into the same or another design failed; the sketch and the plane now come along.

## 2026-12-22

- **The sketcher** (document version 92; [SKETCHER.md](SKETCHER.md); `packages/core/src/sketch-{drawing,curves,edit,rules,infer}.ts`, `packages/editor/src/{sketcher,plane-sketch-tool,drawing-solve}.ts`, `tools/sketch-constraints/drawing.dart`; `tests/sketch-{drawing,drawing-kernels,drawing-exchange,edit,infer}.test.ts`, `tests/browser/face-sketch.spec.ts`): one sketcher in the 3D view for faces, planes and saved sketches, in place of the rectangle/circle/outline panel. Line and arc chains, curves, shapes, sizes typed on the way and changed by a click, snapping, rules solved with `dart_csp`, areas chosen by a click, trim, offset, round, mirror, patterns. Dragging a sketch of 48 points takes about 5 ms per step, of 120 points about 18 ms. DXF, DWG, drilling template and drawing sheets take drawn sketches; SVG import there takes every shape. The old dialog is **Sketch by numbers**. The pressed state of icon bar buttons is visible again.

- **Exact edges for lettering and for every closed mesh** (`packages/core/src/{mesh-faces,mesh-form}.ts`, `packages/exact/src/{mesh-solid,lower-cad-script,lower-document}.ts`, `packages/geometry/src/font-profile.ts`; exact kernel 0.1.24; `tests/{mesh-faces,exact-text}.test.ts`): `text2d` is built from the bundled outlines with one Bézier edge per curve, so numbered test pieces (also split ones) take Round, Bevel and Hollow. The triangles of a closed mesh that lie in one plane become one flat face, with holes, and the body is an exact solid of these faces; before, about 50 of the 60 library parts (Dovetail, washer, gear, ...) were refused. Bodies turned about an axis and straight layers with round loops (16 sides or more, evenly spaced) become true round bodies: a library washer has 4 edges and not 384; where a Boolean of such bodies fails, their flat faces are used. Otherwise up to 2,048 faces. STEP, measuring and manufacturing checks take such bodies too.
- **Action bar and view controls as icon bars that dock at any side** (`packages/editor/src/{bar-dock,body-bar}.ts`; `tests/browser/view-bars.spec.ts`): the actions for a body, for chosen faces and edges, and for sheets stand in one place under the view controls, and what is chosen is said in the status line; each bar has a grip (drag, or arrow keys) and remembers its side in the browser. What a body cannot take is grey and says why. **Convert to solid** is offered for straight extrusions only, **Repair mesh** only where a mesh is not a closed solid.
- **Design inputs** (`packages/editor/src/{design-inputs,number-drag}.ts`): two in a row, the value once, its unit as a list. Every number field in Properties can be dragged sideways with mouse or finger (Shift: finer, Escape: back); design inputs show the model while they move, and one Undo takes it back.
- **Owner's findings in Split, the selection bar, the alert, the shape library** (`packages/editor/src/{split-tool,tool-session,tool-handle,viewport-tool-preview,viewport,body-bar,index,shapes,shape-picker}.ts`; `tests/browser/split-tool.spec.ts`): the split wall is as large as the body and stands in it, with the body's own section drawn on it; it is there from the start and stays beside the exact result; the handle runs on a rail in the axis' colour at the body's top, limited to the body; the direction is X, Y or Z (left/right, front/back, bottom/top) or a vector. Editing a split chooses the plane on the uncut body, also when the half was moved since, and a direction that is not a unit vector is previewed where it cuts. The former wall was a square of 0.6 × the diagonal, reached under the floor and vanished once the exact result was there. **Apply before the result was known saved a split that could not be built** and left its alert for good: every tool now builds such a value first and saves nothing that fails; the alert has Undo and ×. The selection bar stayed on the screen while a tool ran (the tool reported its start before it counted as active); it is hidden now and has a ×. X, Y and Z are drawn on the view cube, and across the workplane while a tool runs. The shape library begins with solids and ends with complete models; text, font, QR content and tag icon are set in Properties. On a touch screen two fingers move, zoom and turn the view also when the first one lands on a body (the camera heard of the second only and turned the view).
- **Two-finger rotation of the view** (`packages/editor/src/{camera-input,viewport}.ts`, `apps/macos/Main.swift`, `apps/standalone/src/{main,app-dialogs}.ts`; `tests/camera-input.test.ts`, `tests/browser/two-finger-turn.spec.ts`): twisting two fingers on the trackpad (macOS app, Safari) or the screen turns the view about the vertical, with the fingers. On touch it starts after 8 degrees, so pinching stays steady. **Settings › Two-finger swipe** can make a swipe move the view, turn it or zoom.
- **Limits of sweeps and bevels lifted** (document version 89 for `path2d`; `packages/core/src/{code-path,sweep-export,code-sweep,loft-sweep}.ts`, `packages/exact/src/{lower-cad-script,edge-bevel}.ts`; `tests/sweep.test.ts`, `tests/edge-bevel.test.ts`): sketch outlines are swept with true arcs (CAD Script `path2d`), paths with corners may leave their plane, sweeps export to OpenSCAD and JSCAD as polyhedra, and the bevel below a rounded corner takes two widths or a width and an angle.
- **The Code dialog, redesigned** (`packages/editor/src/code-{panel,field,editor-cm,languages,completions,parameters,preview,controls,workspace-style}.ts`, `packages/editor/src/kcad-panel.ts`, `packages/core/src/code-functions.ts`; `tests/{code-languages,code-functions}.test.ts`, `tests/browser/code-dialog.spec.ts`; [how it works](CODE-MODE.md)):
  - The code takes about three quarters of a nearly full-window dialog, under one row of fields and icon buttons; the preview and one-line parameters stand beside it, or below on a narrow screen. The paragraphs, the repeated values and *Load example* are gone: choosing an example loads it, and one Undo of the text brings the earlier text back.
  - The text field is CodeMirror 6 (MIT, with its MIT dependencies), as in BrickWright's Code tab: highlighting, line numbers, brackets, find, comments, folding and completion of functions, parameters and local names. It loads when a code dialog opens (523 kB, 176 kB compressed, part of the offline bundle); the plain field stays if it cannot.
  - CAD Script, OpenSCAD, JSCAD and kernelCAD are written, pasted, opened and exported in the same dialog. The text stays in its language and is converted for the preview and on Create.
  - The docked code workspace and the kernelCAD workspace use the same parts.
- **Owner's findings in the Bevel tool: an edge below a rounded corner, numbered edges, a stuttering view** (`packages/exact/src/edge-bevel.ts`, `packages/editor/src/{viewport-edge-numbers,viewport,tool-handle,tool-session}.ts`; `tests/edge-bevel.test.ts`, `tests/browser/edge-numbers.spec.ts`):
  - An upright edge that ends where two rounded edges meet could not be bevelled at any width. The kernel followed the crease between the roundings as part of the edge. When it refuses, such an edge (straight, between flat faces) is now cut with a prism, so the bevel runs out in the rounding. The volume matches the closed form on a 40 mm cube with 3 mm roundings.
  - Edge tools show each visible edge's number at the edge, the same number as in the *More* list. Chosen edges are listed by number in the panel, and a tap takes one off.
  - Moving the view while an edge tool was open asked in every frame, against every triangle of every body, whether the arrow's edge was visible. This is now asked once the view rests, in steps of about 6 ms, and only as far as the edge. Five detailed rings behind a cube, 40 pan steps: 2,517 ms of work before, 96 ms after; the worst frame went from 143 to 18 ms.
- **P45g — ribs, webs and gussets (document version 91)** (`packages/core/src/{rib,rib-feature,code,loft-sweep,session}.ts`, `packages/{geometry,exact}/src/rib.ts`, `packages/editor/src/rib-panel.ts`; `tests/rib.test.ts`, `tests/browser/rib.spec.ts`): an open sketch line becomes a wall that runs on to the walls of its body, with thickness and draft. The `rib` feature follows its line and its body (command `rib`, dialog **Rib**), CAD Script has `rib(body, line, thickness, {direction, draft})`.
  - Both kernels draw the wall out past the body, take the body away and join the pieces the line runs through. A piece that reaches past the body was not closed in and is refused.
- **P45f — modelled screw threads and springs (document version 90)** (`packages/core/src/{code-helix,helix-commands,code,fastener-tables,session}.ts`, `packages/geometry/src/helix.ts`, `packages/exact/src/helix.ts`, `packages/editor/src/fastening-panel.ts`; `tests/helix.test.ts`, `tests/browser/helix.spec.ts`): CAD Script `thread(diameter, pitch, length, {type, hand, clearance, ends})` (ISO metric 60°, external and internal, coarse and fine table) and `coil(profile, radius, pitch, turns, {endRadius, hand})`, the commands `thread` and `coil`, and the dialogs **Screw thread** and **Spring**.
  - The exact kernel's own twisted sweep (0.1.22) returned open bodies for most thread outlines. The helical faces are therefore made as NURBS strips, trimmed at the ends and sewn; the volume agrees with the closed form to a few 1e-6. A strip covers half a turn: with strips that wound round many times, a plane along the axis (half a thread, a flat on a bolt) made the kernel fail. All 120 combinations of M2 to M20, coarse and fine, external and internal, short and long gave one valid solid, and every nut cut with them did too.
  - An M10 × 20 has 14,392 triangles at the default tolerance.
- **P45e, first part — exact path sweep and pipe (document version 88)** (`packages/core/src/{code-sweep,code,loft-sweep,edit-commands}.ts`, `packages/geometry/src/sweep.ts`, `packages/exact/src/lower-cad-script.ts`, `packages/editor/src/loft-panel.ts`; `tests/sweep.test.ts`, `tests/browser/sweep.spec.ts`): CAD Script `sweep(profile, path, {twist, scale, segments})` along lines, arcs, mitred corners and closed paths, with true surfaces on the exact kernel and the same shape on the mesh kernel. `sweep-path` uses it in place of its facets (`--twist`, `--scale`; `--steps` in recorded commands is accepted and ignored), and `pipe "PathSketch" <diameter> [--wall <mm>]` is new. A sweep that would run through itself is refused. Guide-rail and tangent lofts stay in PLAN.md.
- **Owner's findings on a plain Cube: proportions lock, two-finger panning, Undo, pattern spacing, exact tools after an update** (`packages/editor/src/{camera-input,resize-controls,resize-math,viewport,pattern-tool,text-edits,index}.ts`, `packages/core/src/session.ts`, `apps/standalone/src/{main,desktop,app-dialogs}.ts`, `apps/macos/Main.swift`; `tests/ux-fixes.test.ts`, `tests/browser/ux-fixes.spec.ts`):
  - *Keep proportions* was pressed and disabled for good on a Cube, whose edges are linked. Clicking it now releases them (`session.unlinkCubes`, one Undo step): the Cube becomes a Box.
  - Two-finger scrolling moved the model against the fingers without host gestures; it follows them now, with **Settings › Two-finger scrolling** to reverse it.
  - Round, Bevel, Hollow and Hole failed in an app whose bundle had been replaced while it ran: the exact kernel loads on first use, and its hashed files were gone. The macOS app now serves a copy taken at launch, and the editor says so when a part cannot be loaded.
  - Undo: a field that kept the focus after its value was applied swallowed ⌘Z, and the automatic *Recompute exact features* needed an Undo of its own. Undo now reaches the model in both cases, and only leaves a tool that is open.
  - A new linear pattern started 20 mm from centre to centre, inside a 30 mm Cube. It starts with 5 mm between the copies, and the gap can be typed.
  - A Cube's *Edge length* follows scaling again.
- **P45d — Interactive 2D sketch primitives & modification tools (Slot, Regular Polygon, Corner Fillet & Chamfer, 2D Mirror, Linear & Circular 2D Patterns)** (`packages/core/src/sketch-modify.ts`, `packages/core/src/index.ts`, `packages/editor/src/sketch-panel.ts`, `packages/core/src/locales/de-editor.ts`, `tests/sketch-modify.test.ts`, `docs/PLAN.md`):
  Added pure 2D profile generators and modifiers (`createSlotProfile`, `createRegularPolygonProfile`, `filletSketchProfile`, `chamferSketchProfile`, `mirrorSketchProfile`, `patternSketchProfileLinear`, `patternSketchProfileCircular`) producing standard `SketchProfile` outlines/regions with exact circular arc bulges (zero persisted-format changes; works natively on both Manifold and `@crispcad/exact-kernel`), and mounted them in a collapsible **2D sketch tools** section inside `sketch-panel.ts` alongside the existing **Trim by line** and **Offset profile** tools with English + German i18n. Verified with `tsc -b`, standalone `tsc`, `node scripts/check-i18n.mjs` PASS, and `tests/sketch-modify.test.ts` (5/5 PASS).
- **P45c — Direct manipulation speedups (Smart Duplicate `⌘D`, 1-click temporary face workplane `Shift+W`, live on-canvas drag/resize dimension pill)** (`b9e32af1`;`packages/core/src/session.ts`, `packages/editor/src/smart-duplicate.ts`, `packages/editor/src/viewport.ts`, `packages/editor/src/transform-readout.ts`, `packages/editor/src/editor-menu.ts`, `packages/editor/src/index.ts`, `packages/editor/src/style.ts`, `packages/core/src/locales/de-editor.ts`, `tests/smart-duplicate.test.ts`, `docs/PLAN.md`):
  Added three direct-manipulation speedups with zero persisted-format changes: (1) **Smart Duplicate (`⌘D` / Edit › Duplicate)** via `createSmartDuplicate()` and optional `offset` on `session.duplicate(ids, offset)` — duplicating a body, transforming it (move/rotate/scale), and pressing `⌘D` again repeats the exact `(Δpos, Δrot, scaleRatio)` delta in one Undo step each; (2) **1-click temporary workplane on any face (`Shift+W` / View › Workplane on face)** via `viewport.setWorkplaneFrame(frame)` and plane-aware `dropSelection()` (pure transient view state, amber highlight border when active, invoke again or click empty space to reset to ground); and (3) a non-blocking **live on-canvas dimension pill** (`.drag-dimension-pill`, `pointer-events: none`) showing live `ΔX, ΔY, ΔZ mm`, `W × D × H mm`, or rotation angles while dragging or resizing. Verified with `tsc -b`, standalone `tsc`, `node scripts/check-i18n.mjs` (7,592 German messages PASS), and `tests/smart-duplicate.test.ts` (1/1 PASS).

## 2026-12-21

- **P45b-2 — Direct Face Push-Pull (`offset-faces`, `@crispcad/exact-kernel@0.1.22`, document version 87)** (`CrispStrobe/crispcad-kernel-lab` `e5ed8800` / release `exact-kernel-v0.1.22`; `packages/exact/package.json`, `packages/exact/src/identity.ts`, `packages/exact/src/lower-document.ts`, `packages/exact/src/cross-check.ts`, `packages/core/src/document-version.ts`, `packages/core/src/document.ts`, `packages/core/src/index.ts`, `packages/core/src/exact-feature.ts`, `packages/core/src/session.ts`, `packages/core/src/deletion-impact.ts`, `packages/core/src/exact-commands.ts`, `packages/core/src/command-registry.ts`, `packages/core/src/locales/de-exact-features.ts`, `packages/editor/src/exact-feature-tools.ts`, `packages/editor/src/editor-menu.ts`, `packages/editor/src/index.ts`, `scripts/verify-brickwright.mjs`, `tests/direct-face-defeature.test.ts`, `tests/exact-backend.test.ts`, `docs/PLAN.md`):
  Exposed `offsetFaces(solid, faces, distance)` in `@crispcad/exact-kernel@0.1.22` (226/226 tests PASS) and raised `LATEST_DOCUMENT_VERSION` to **87** (`OFFSET_FACE_DOCUMENT_VERSION = 87`), wiring signed push/pull face offsetting (`offset-faces`, positive outward / negative inward, supporting planar faces and cylindrical hole resizing) across core, exact lowering, CLI (`offset-face <distance> <body|"name"> --face <face>...`, alias `push-pull`), and GUI (**Exact › Push-Pull face** with face tapping and normal-aligned drag handles, English + German i18n). Verified with `tsc -b`, standalone `tsc`, `node scripts/check-i18n.mjs` (7,586 German messages PASS), `tests/direct-face-defeature.test.ts` (4/4 PASS), `tests/exact-backend.test.ts` (8/8 PASS), and `scripts/verify-brickwright.mjs` (v87 round-trip PASS). (Completes P45b.)
- **P45b-1 — Direct Face Defeature (`remove-faces` & `remove-fillets`, document version 86)** (`1251f6d0`;`packages/core/src/document-version.ts`, `packages/core/src/document.ts`, `packages/core/src/index.ts`, `packages/core/src/exact-feature.ts`, `packages/core/src/session.ts`, `packages/core/src/deletion-impact.ts`, `packages/core/src/exact-commands.ts`, `packages/core/src/command-registry.ts`, `packages/core/src/locales/de-exact-features.ts`, `packages/exact/src/lower-document.ts`, `packages/exact/src/cross-check.ts`, `packages/editor/src/exact-feature-tools.ts`, `packages/editor/src/editor-menu.ts`, `packages/editor/src/index.ts`, `scripts/verify-brickwright.mjs`, `tests/direct-face-defeature.test.ts`, `docs/PLAN.md`):
  Raised `LATEST_DOCUMENT_VERSION` to **86** (`DIRECT_FACE_DOCUMENT_VERSION = 86`), adding exact-kernel direct face defeaturing (`remove-faces` to delete holes/pockets/bosses and heal surrounding faces; `remove-fillets` to strip blend fillets back to sharp edges) across `@brickwright/cad-core`, `@brickwright/cad-exact` (`k.removeFaces` / `k.removeFillets` + cross-check validation), CLI (`defeature <body|"name"> --face <name>... | --fillets`), and GUI (**Exact › Defeature faces** interactive face-tap tool with *Remove all fillets on this body* toggle, English + German i18n). Verified with `tsc -b`, standalone `tsc`, `node scripts/check-i18n.mjs` (7,570 German messages PASS), `tests/direct-face-defeature.test.ts` (3/3 PASS), and `scripts/verify-brickwright.mjs` (v86 round-trip PASS).
- **P45a — Live 3D Viewport Section Analysis (interactive clipping plane)** (`packages/editor/src/section-analysis-panel.ts`, `packages/editor/src/viewport.ts`, `packages/editor/src/editor-menu.ts`, `packages/editor/src/index.ts`, `packages/editor/src/style.ts`, `packages/core/src/locales/de-editor.ts`, `tests/section-analysis.test.ts`, `docs/PLAN.md`):
  Added live Three.js local clipping (`renderer.localClippingEnabled = true`, `viewport.setSectionPlane`, `viewport.modelBounds`, double-sided interior rendering while sliced, translucent plane helper) and a non-blocking **View › Section analysis…** / Command Palette floating panel with X/Y/Z axis buttons, **Pick face** alignment, live offset slider + numeric mm input, **Flip side**, **Show plane** toggle, and **Turn off** (pure transient view preference, zero history entry, 44 px coarse-pointer touch targets, English + German i18n). Verified with `tsc -b`, standalone `tsc`, `check-i18n.mjs` (7,551 German messages PASS), and `tests/section-analysis.test.ts` (1/1 PASS).
- **P33 (P12b) — Split point-grid surfaces at sharp interior creases before meshing** (`packages/exact/src/surfaces.ts`, `packages/exact/src/index.ts`, `tests/surfaces.test.ts`, `docs/PARAMETRIC-CAD-STRATEGY.md`):
  Added `detectGridCreases` and `buildGridSheet` in `packages/exact/src/surfaces.ts`: point grids (`from: 'grid'`) whose interior rows or columns turn sharply (`>= 45°` across every valid cross-section) are split into smooth sub-grids along the crease lines and stitched into a multi-face `ExactSheet` before meshing. Crease ridges stay exact B-rep edges with zero smooth-spline overshoot and thicken cleanly via the exact mitred creased-sheet thickener (`@crispcad/exact-kernel@0.1.19+`). Smooth grids follow the unchanged single-face fast path. Verified with `tests/surfaces.test.ts`.
- **P26b — C++ `.brep` shared-face cross-component fix (`CrispStrobe/smlibpy@f50fda97`, `@crispcad/exact-kernel@0.1.21`)** (`CrispStrobe/crispcad-kernel-lab` `15eaf822` / release `exact-kernel-v0.1.21`, `packages/exact/package.json`, `docs/PLAN.md`):
  Isolated per-solid OCCT vertex/edge deduplication maps in `OcctStagingDriver::DriveSolid` (`ClearSourceDedupMaps()` + clearing `m_mEdgeIndexByKey` / `m_mVertexIndexByKey` per component) and replaced raw `vidx.at(...)` / `eidx.at(...)` calls in `src/cpp/ext.cpp` (`make_brep_dump`) with safe on-demand registration. OpenCASCADE `.brep` compounds/compsolids whose solids share faces or edges (such as multi-cell merged parts and shared-face FreeCAD window frames) now import cleanly with zero radial-pair errors and zero `unordered_map::at: key not found` crashes. Verified with `shared-face-cells.brep` regression test (223/223 `exact-kernel` tests PASS) and consumed via `@crispcad/exact-kernel@0.1.21` in CrispCAD.

## 2026-12-20

- **P44h — Owned `CrispStrobe/smlibpy` fork, `@crispcad/exact-kernel@0.1.20`, and Variable-Radius Exact Fillets (document version 85)** (`CrispStrobe/smlibpy` `crispcad-main`, `CrispStrobe/crispcad-kernel-lab` `be592fed` / release `exact-kernel-v0.1.20`; `packages/exact/package.json`, `packages/core/src/document-version.ts`, `packages/core/src/document.ts`, `packages/core/src/exact-feature.ts`, `packages/core/src/session.ts`, `packages/core/src/code.ts`, `packages/core/src/exact-commands.ts`, `packages/core/src/command-registry.ts`, `packages/core/src/model-source.ts`, `packages/core/src/sheet-metal.ts`, `packages/core/src/surfaces.ts`, `packages/core/src/locales/de-exact-features.ts`, `packages/exact/src/lower-document.ts`, `packages/exact/src/lower-cad-script.ts`, `packages/exact/src/cross-check.ts`, `packages/editor/src/exact-feature-tools.ts`, `scripts/verify-brickwright.mjs`, `tests/variable-fillet.test.ts`, `docs/guide/02-rounding-beveling-and-hollowing.md`, `docs/PLAN.md`):
  Forked `awv-informatik/smlibpy` (MIT) to `CrispStrobe/smlibpy`, wired `crispcad-kernel-lab`'s `build-smlibwasm.sh` to build from our fork (verified byte-identical `smlibwasm.wasm` against `BUILD-PROVENANCE.json`), exposed variable-radius `{ start, end }` and blend options (`continuity`, `corners`, `setback`) in `@crispcad/exact-kernel@0.1.20` (222/222 tests PASS), and wired `endSize` (document version 85, `VARIABLE_FILLET_DOCUMENT_VERSION = 85`, parametric formulas supported) through CrispCAD's exact lowering, CLI (`fillet <r1> ... --end <r2>`), CAD Script (`fillet([r1, r2], shape, edgeIndex | [edgeIndices])`), and GUI Round-edges panel (**Radius › Variable radius › End radius (mm)**) with German i18n (`check-i18n.mjs` PASS) and unit tests (`tests/variable-fillet.test.ts` 5/5 PASS).
- **P9 — kernelCAD exact-feature-born topology connector origins & `scriptShape` cross-check fix** (`packages/core/src/kcad-import.ts`, `packages/geometry/src/kernel.ts`, `tests/kcad-semantics.test.ts`, `docs/KERNELCAD-COVERAGE.md`, `docs/PLAN.md`):
  Added `unwrapFeatures` in `kcad-import.ts` so `resolveTopologyOrigin` unwraps `kcadFeature_N` chains on filleted, chamfered, shelled, and drafted parts to resolve both canonical face origins (`top`/`bottom`/`front`/`back`/`left`/`right`/`center`, adjusted for outward shells) and shell-born cavity origins (`inner-bottom`, `inner-top`, `inner-front`, `inner-back`, `inner-left`, `inner-right`, `cavity`, `inner-floor`). Also restored `buildCode(scriptShape(node))` in `packages/geometry/src/kernel.ts` so `probe.finer` cross-check refinement stays active for non-post-op CAD Scripts. Verified with `tsc -b` and `tests/kcad-semantics.test.ts` (16/16 PASS) + `tests/kcad-operations.test.ts` (16/16 PASS).
- **P8 — Model Review & Health Check (GUI + CLI `review` + MCP `cad_review_model`)** (`efd902b6`, `c1058df4`; `packages/core/src/model-review.ts`, `packages/core/src/edit-commands.ts`, `packages/core/src/command-registry.ts`, `packages/core/src/index.ts`, `packages/core/src/locales/de-editor.ts`, `packages/editor/src/review-panel.ts`, `packages/editor/src/editor-menu.ts`, `packages/editor/src/index.ts`, `apps/mcp/host.mjs`, `tests/model-review.test.ts`, `docs/PLAN.md`):
  Added read-only structural model review (`reviewDocument`, `formatModelReview`) reporting stale exact features, open unthickened sheets, imported triangle meshes, suppressed feature-timeline steps, duplicate root body names, and unused sketches or datum planes with actionable suggestions. Wired identically across **Drawings & Checks › Model review…** (`review-panel.ts` with clickable body-selection cards), CLI/Terminal (`review`), Command Palette (`Model review…`), and MCP (`cad_review_model`, `analysis` tool group). Verified with `tsc -b`, `check-i18n.mjs` (7,537 German messages PASS), and `tests/model-review.test.ts` (1/1 PASS).
- **P44h-1 & P44h-2 — Live Feature-Timeline Suppression/Reordering (document version 84) & Cross-Body Master-Sketch Projection** (`a4bc507c`, `aa608e1c`, `165f292a`; `packages/core/src/document-version.ts`, `packages/core/src/document.ts`, `packages/core/src/body-steps.ts`, `packages/core/src/exact-feature.ts`, `packages/core/src/sketch-project.ts`, `packages/core/src/session.ts`, `packages/core/src/edit-commands.ts`, `packages/core/src/command-registry.ts`, `packages/core/src/index.ts`, `packages/core/src/locales/de-editor.ts`, `packages/geometry/src/kernel.ts`, `packages/exact/src/lower-document.ts`, `packages/editor/src/project-panel.ts`, `packages/editor/src/editor-menu.ts`, `packages/editor/src/index.ts`, `scripts/verify-brickwright.mjs`, `tests/timeline-and-project.test.ts`, `docs/PLAN.md`, `docs/guide/04-sketches-extrusions-and-surfaces.md`):
  Added `FEATURE_TIMELINE_DOCUMENT_VERSION = 84` supporting non-destructive `suppressed?: true` on single-input wrapper steps (`mirror`, `pattern`, `split`, `exact-feature`) and adjacent wrapper reordering (`reorderStep`), passing suppressed steps straight through on both Manifold and `@crispcad/exact-kernel`, with **Suppress / Unsuppress** and **↑ / ↓** controls in the Objects **Steps** timeline and `step list|suppress|unsuppress|move` CLI/Terminal commands. Also added cross-body master-sketch projection (`buildProjectedSketchProfile` with mitered 2D clearance offset onto any principal or datum plane) and shared master-sketch extrusions (`extrude-sketch`, `project-sketch`, and **Objects › Project master sketch…**). Verified with `tsc -b`, `check-i18n.mjs` (7,510 German messages PASS), and `tests/timeline-and-project.test.ts` (2/2 PASS, including v84 gating).
- **P44g — Reusable Datum Planes (offset & angled) and Declarative 3D Exact Post-Ops (`fillet`, `chamfer`, `shell`) in CAD Script (document version 83)** (`13b15af7`, `0d4c0d87`; `packages/core/src/document-version.ts`, `packages/core/src/features.ts`, `packages/core/src/code.ts`, `packages/core/src/code-interchange.ts`, `packages/core/src/exact-feature.ts`, `packages/core/src/document.ts`, `packages/core/src/session.ts`, `packages/core/src/edit-commands.ts`, `packages/core/src/command-registry.ts`, `packages/core/src/face-sketch-commands.ts`, `packages/core/src/index.ts`, `packages/core/src/locales/de-editor.ts`, `packages/geometry/src/kernel.ts`, `packages/exact/src/lower-cad-script.ts`, `packages/exact/src/lower-document.ts`, `packages/exact/src/display.ts`, `packages/exact/src/cross-check.ts`, `packages/exact/src/face-sketch.ts`, `packages/exact/src/index.ts`, `packages/editor/src/datum-panel.ts`, `packages/editor/src/sketch-panel.ts`, `packages/editor/src/editor-menu.ts`, `packages/editor/src/index.ts`, `packages/editor/src/agent-ask-panel.ts`, `packages/editor/src/costume-refresh.ts`, `packages/editor/src/face-sketch-tool.ts`, `scripts/verify-brickwright.mjs`, `tests/datum-and-code-postops.test.ts`, `docs/PLAN.md`, `docs/guide/`):
  Added `DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION = 83` with two capabilities: (1) reusable parametric `DatumPlane`s (`doc.datumPlanes`, `base`, `offset`, `angleX`/`angleY`/`angleZ`) that sketches can reference via `plane: { datum: id }` with identical rigid transforms on both Manifold and `@crispcad/exact-kernel`, wired into `datum-plane add|list|delete` CLI/Terminal commands, **Objects › Datum plane…** (`datum-panel.ts`), and the Sketch plane selector (`sketch-panel.ts`); and (2) declarative 3D exact post-operations `fillet(radius, shape[, face])`, `chamfer(size, shape[, face])`, and `shell(thickness, shape[, face])` directly inside CAD Script (with optional `"top"|"bottom"|"front"|"back"|"left"|"right"` face selectors), lowered natively on `@crispcad/exact-kernel` and cached into `node.display` via `recomputeExactFeatures` so Manifold renders the exact B-rep without mismatch. Verified with `tsc -b`, `node scripts/check-i18n.mjs` (7,478 German messages PASS), and `tests/datum-and-code-postops.test.ts` (2/2 PASS, including version-83 gating).
- **P44f — Sketch Loft & Path Sweep (GUI + CLI)** (`859ac37b`; `packages/core/src/loft-sweep.ts`, `packages/core/src/index.ts`, `packages/core/src/session.ts`, `packages/core/src/edit-commands.ts`, `packages/core/src/command-registry.ts`, `packages/editor/src/loft-panel.ts`, `packages/editor/src/editor-menu.ts`, `packages/editor/src/index.ts`, `packages/core/src/locales/de-editor.ts`, `tests/loft-sweep.test.ts`, `docs/PLAN.md`, `docs/guide/04-sketches-extrusions-and-surfaces.md`):
  Added `resampleClosed2D` (uniform arc-length CCW resampling with `+X` seam alignment to prevent twist), `buildSketchLoftSource` (emitting CAD Script `loft`/`smoothLoft` across 2+ closed sketches at explicit or stepped Z heights), and `buildSketchSweepSource` (sweeping a closed profile sketch along a path sketch using rotation-minimizing Bishop frames into a watertight ear-clipped `polyhedron`). Wired into `loft` and `sweep-path` CLI/Terminal commands, Objects menu (**Loft sketches…**, **Sweep along path…**), Command Palette, and `loft-panel.ts` dialog (44 px touch targets, English + German i18n). Verified with `npx tsc -b`, `node scripts/check-i18n.mjs` (7,451 German messages PASS), and `tests/loft-sweep.test.ts` (2/2 PASS).
- **P44e — GUI 4-edge Coons surface picker** (`0f85d713`; `packages/editor/src/surface-tools.ts`, `packages/core/src/locales/de-surfaces.ts`, `docs/PLAN.md`):
  Added **Coons** mode (`from: 'coons'`, doc version 81) directly inside the interactive `surfaceTool` edge picker alongside Between / Along / Fill, validating 4 closed edges and running `surface coons` with live preview and German i18n.
- **P44d — Prismatic triangle-mesh → exact solid converter (`convert-solid`, GUI **Convert to solid**)** (`5ec64174`, `610037ff`; `packages/core/src/prismatic-mesh.ts`, `packages/core/src/session.ts`, `packages/core/src/edit-commands.ts`, `packages/core/src/command-registry.ts`, `packages/core/src/index.ts`, `packages/editor/src/body-bar.ts`, `packages/editor/src/editor-menu.ts`, `packages/editor/src/index.ts`, `packages/core/src/locales/de-editor.ts`, `tests/prismatic-mesh.test.ts`, `docs/PLAN.md`, `docs/guide/`):
  Added `extractPrismaticProfile` (detecting flat Z-extruded triangle meshes, cancelling interior top-cap half-edges to recover exact outer + up to 15 hole 2D contours with collinear simplification, and refusing non-prismatic meshes honestly) and `session.convertMeshToSolid(id)` (replacing the mesh with an editable XY `PlanarSketch` + `ExtrusionFeature` in one Undo step). Wired into `convert-solid ["name"|id]` CLI/Terminal command, the mesh Body Quick-Action Bar (**Convert to solid**), Objects menu, and Command Palette (`Convert mesh to solid`). Verified with `npx tsc -b`, `node scripts/check-i18n.mjs` (7,423 German messages PASS), and `tests/prismatic-mesh.test.ts` (2/2 PASS, converting a 5-pointed star triangle mesh and exact-filleting its top edges on `@crispcad/exact-kernel`).
- **P44c — 1-click 3D Text (CLI `text` + Menu/Command Palette `Add 3D Text`)** (`178e9a65`; `packages/core/src/edit-commands.ts`, `packages/core/src/command-registry.ts`, `packages/editor/src/editor-menu.ts`, `packages/editor/src/index.ts`, `packages/core/src/locales/de-editor.ts`, `tests/align-distribute.test.ts`, `docs/PLAN.md`):
  Added `text "<label>" [size] [height] [--font sans|serif|mono] [--name "name"]` CLI/Terminal command (extruding `text2d(...)` via the built-in font engine in one Undo step) and 1-click **Add 3D Text** in the Objects menu and Command Palette (`Add 3D Text`, opening Properties for immediate text/font/size/thickness edits). Verified with `npx tsc -b`, `node scripts/check-i18n.mjs` (7,407 German messages PASS), and `tests/align-distribute.test.ts` (5/5 PASS).
- **P44b — Interactive 3D Measure / Ruler (GUI + CLI `distance`)** (`2412a65c`; `packages/core/src/align.ts`, `packages/core/src/edit-commands.ts`, `packages/core/src/command-registry.ts`, `packages/core/src/index.ts`, `packages/editor/src/viewport.ts`, `packages/editor/src/ruler-panel.ts`, `packages/editor/src/editor-menu.ts`, `packages/editor/src/index.ts`, `packages/core/src/locales/de-editor.ts`, `tests/align-distribute.test.ts`, `docs/PLAN.md`):
  Added `measurePointDistance` and `measureBoxDistance`, read-only `distance <x1,y1,z1> <x2,y2,z2> | distance "bodyA" "bodyB"` CLI/Terminal command (reporting Euclidean distance, ΔX/ΔY/ΔZ, and bounding-box clearance), transient Three.js ruler overlay (`viewport.setRulerOverlay`), and interactive 2-point `ruler-panel.ts` reachable via Drawings & Checks menu and Command Palette (`Measure distance (Ruler)`, zero history entry, 44 px touch targets, English + German i18n). Verified with `npx tsc -b`, `node scripts/check-i18n.mjs` (7,404 German messages PASS), and `tests/align-distribute.test.ts` (4/4 PASS).
- **P44a — Align & Distribute (GUI + CLI + Terminal)** (`d1aec802`; `packages/core/src/align.ts`, `packages/core/src/edit-commands.ts`, `packages/core/src/command-registry.ts`, `packages/core/src/index.ts`, `packages/editor/src/align-panel.ts`, `packages/editor/src/body-bar.ts`, `packages/editor/src/editor-menu.ts`, `packages/editor/src/index.ts`, `packages/editor/src/style.ts`, `packages/core/src/locales/de-editor.ts`, `tests/align-distribute.test.ts`, `docs/PLAN.md`):
  Added `computeAlignOffsets` (min/center/max on X, Y, Z for 2+ bodies) and `computeDistributeOffsets` (equal gaps or equal center spacing along X, Y, Z for 3+ bodies, keeping outer bodies fixed), wired into `align` and `distribute` CLI/Terminal commands (one Undo step via `session.transform`), the multi-body Body Quick-Action Bar (**Align**), Objects menu, Command Palette (`Align & Distribute`), and compact non-blocking `align-panel.ts` popover (44 px touch targets on coarse pointers, English + German i18n). Verified with `npx tsc -b`, `node scripts/check-i18n.mjs` (7,394 German messages PASS), and `tests/align-distribute.test.ts` (3/3 PASS).
- **Illustrated User Guide (`docs/guide/`) & scripted screenshot generator (`scripts/capture-guide-screenshots.mjs`, `npm run docs:screenshots`)** (`239fe496`; `docs/guide/INDEX.md`, `docs/guide/01-basics-and-transforms.md` … `05-code-parameters-and-printing.md`, `docs/guide/images/01-…08-*.png`, `scripts/capture-guide-screenshots.mjs`, `package.json`):
  Added a task-oriented User Guide covering 25+ everyday CAD tasks across GUI, CLI/Terminal, and Code/MCP, backed by a deterministic Playwright screenshot generator (`npm run docs:screenshots`) that builds each scene with the exact kernel and captures 8 Retina PNG screenshots of the live editor in ~39 s.
- **Docked Body Quick-Action Bar & non-blocking mesh hint** (`35fa6a74`, `cd554b9c`; `packages/editor/src/body-bar.ts`, `packages/editor/src/index.ts`, `packages/editor/src/style.ts`, `packages/core/src/locales/de-editor.ts`):
  Added a bottom-docked `.body-bar` toolbar in the viewport whenever one or more solid/mesh bodies are selected in Select mode (never floating over the 3D object, so click-and-drag stays unobstructed; 44 px touch targets on coarse pointers, arrow-key navigation, English + German i18n). Selecting one exact-capable solid exposes 1-click **Round**, **Bevel**, **Hollow**, **Sketch on face**, **Hole**, **Mirror**, **Pattern**, and **Split**; selecting one imported triangle mesh exposes **Mirror**, **Pattern**, **Split**, **Repair mesh**, and **Lay flat** (plus a non-blocking 1-line mesh hint in Properties explaining that exact Round/Bevel/Hollow require a solid body); selecting 2+ solids exposes **Union**, **Subtract**, and **Intersect**. Verified with `npx tsc -b` and `node scripts/check-i18n.mjs` (7,372 German messages PASS).
- **P33 / P12b–P12d — curve-network (Gordon) surface (`from: 'network'`) and sheet extension (`operation: 'extend'`, document version 82)** (`e75e55c7`, `15a02c27`; `packages/core/src/document-version.ts`, `packages/core/src/document.ts`, `packages/core/src/surfaces.ts`, `packages/core/src/exact-feature.ts`, `packages/core/src/deletion-impact.ts`, `packages/core/src/session.ts`, `packages/core/src/surface-commands.ts`, `packages/core/src/command-registry.ts`, `packages/core/src/index.ts`, `packages/core/src/locales/de-surfaces.ts`, `packages/exact/src/surfaces.ts`, `packages/editor/src/surface-tools.ts`, `packages/editor/src/sheet-bar.ts`, `packages/editor/src/editor-menu.ts`, `packages/editor/src/index.ts`, `apps/mcp/host.mjs`, `scripts/verify-brickwright.mjs`, `tests/surfaces.test.ts`, `docs/PARAMETRIC-CAD-STRATEGY.md`, `docs/PLAN.md`):
  Added `SURFACE_NETWORK_EXTEND_DOCUMENT_VERSION = 82` with two exact-kernel surfacing features: (1) `from: 'network'` (`surface network`, MCP `cad_surface` `action: 'network'`) building a Gordon surface (`S = L_v + L_u - T` via natural cubic spline interpolation across intersecting U and V curve families, lowered to `k.sheet.grid`), and (2) `operation: 'extend'` (`surface extend <mm> ["sheet"] [--side all|u0|u1|v0|v1]`, MCP `action: 'extend'`, and editor `sheetTool` edit support) extending any single-face sheet along its boundary tangents via general rational Cox–de Boor NURBS evaluation (`k.sheet.nurbsOf`) and tangent-continuous boundary extrapolation (`k.sheet.grid`). Verified with `npx tsc -b`, `node scripts/check-i18n.mjs` (7,358 German messages PASS), `scripts/verify-brickwright.mjs` (version 82 case added), and `tests/surfaces.test.ts` (18/18 PASS, including thickening into a watertight solid with `< 1e-5` STEP round-trip deviation and version-82 gating).
- **P33 / P12b — four-boundary-curve Coons surface patch (`from: 'coons'`, document version 81)** (`89b674b3`; `packages/core/src/document-version.ts`, `packages/core/src/document.ts`, `packages/core/src/surfaces.ts`, `packages/core/src/index.ts`, `packages/core/src/session.ts`, `packages/core/src/surface-commands.ts`, `packages/core/src/command-registry.ts`, `packages/core/src/locales/de-surfaces.ts`, `packages/exact/src/surfaces.ts`, `apps/mcp/host.mjs`, `scripts/verify-brickwright.mjs`, `tests/surfaces.test.ts`, `docs/PARAMETRIC-CAD-STRATEGY.md`, `docs/PLAN.md`):
  Added `COONS_SURFACE_DOCUMENT_VERSION = 81` and `from: 'coons'` surface sheets built from 4 boundary curves (lines, 3-point circular arcs, or centripetal Catmull-Rom splines, or 4 edges of a body) forming a closed loop, evaluated as a bilinearly blended Coons patch (`buildCoonsGrid`) lowered to an exact-kernel bicubic NURBS sheet (`k.sheet.grid`). Wired into `surface coons`, MCP `cad_surface` (`action: 'coons'`), German i18n (`check-i18n.mjs`: 7,335 German messages PASS), and `scripts/verify-brickwright.mjs` (version 81). Verified with `npx tsc -b` and `tests/surfaces.test.ts` (17/17 PASS, including thickening into a watertight solid with `< 1e-5` STEP round-trip volume deviation and version-81 gating).
- **Performance pass 3 — unscaled body cache, positive-scale fast path & mesh reuse, `WeakMap`-cached `documentGeometryKey`** (`101cb1ea`; `packages/core/src/document.ts`, `packages/core/src/index.ts`, `packages/geometry/src/kernel.ts`, `packages/editor/src/rigid-transform-fastpath.ts`, `packages/editor/src/viewport.ts`, `tests/rigid-transform-fastpath.test.ts`):
  Exported `bodyLocalShapeKey` (independent of a root body's own `transform.scale`) and switched the mesh kernel's `bodyCache` to cache unscaled `buildLocal`/`construct` solids, applying positive `scale` + `rotation` + `position` in `transformCachedBody` (scaling a 12-tooth CAD-Script gear in a 16-body scene dropped from `16.94 ms` to `1.48 ms` CPU in kernel evaluation). Extended `tryRigidTransformResult` and `viewport.ts` mesh/outline reuse to handle positive scale via affine matrix delta (`0.66 ms` CPU, zero worker round-trip, zero `surfaceAndEdges` rebuild). Cached `documentGeometryKey` in a `WeakMap` on frozen `CadDocument`s (`0.0004 ms` warm vs `10.77 ms` cold on Kestrel Arm) and replaced per-float closure validation in `checkDocument` with a tight loop. Verified with `npx tsc -b`, `tests/rigid-transform-fastpath.test.ts` (2/2 PASS), and `tests/incremental-evaluate.test.ts` (1/1 PASS).
- **P26b — exact B-rep preservation for healed FreeCAD `.brep` solids (`stabilizeStoredBody`)** (`packages/exact/src/freecad-import.ts`, `docs/FREECAD-IMPORT.md`, `docs/PLAN.md`):
  Replaced strict pre-STEP `readsBack` refusal with `stabilizeStoredBody`: when a healed FreeCAD `.brep` normalizes slightly (`<= 1e-5` relative volume/area, `<= 1e-4 mm` box) on its first `.brep → STEP` export and reads back deterministically (`0` drift) from the resulting STEP as a single valid solid, CrispCAD adopts the stabilized STEP measures so the body stays an editable exact B-rep instead of falling back to a mesh. Verified on FreeCAD's `PartDesignExample.FCStd` (`Pozidriv-Bit` now imports as an exact Boolean with 2 exact tool steps and 30 exact faces, `difference 0 mm³`) and `tests/freecad-import.test.ts` (22/22 PASS).

## 2026-12-19

- **P33 / P12.0 — tappable next-step status prompt** (`packages/editor/src/index.ts`, `packages/editor/src/style.ts`, `packages/core/src/locales/de-editor.ts`, `docs/PARAMETRIC-CAD-STRATEGY.md`):
  Added a contextual tappable `.status-next-step` action pill (44 px tall on coarse pointers) beside the editor status message: **Add a shape** when empty, **Choose edge or face** when one enterable body is selected, and **Combine** when two or more root bodies are selected, with English + German i18n.
- **P9 — kernelCAD named-feature topology connector origins (`@kc[owner/face|edge/slot]`, `owner.slot`, `faceLabels` aliases)** (`packages/core/src/kcad-features.ts`, `packages/core/src/kcad-import.ts`, `tests/kcad-semantics.test.ts`, `docs/KERNELCAD-COVERAGE.md`, `docs/PLAN.md`):
  Exported `labelsIn` from `kcad-features.ts` and extended `resolveTopologyOrigin` in `kcad-import.ts` to resolve named-feature topology connector origins (holes, cutouts, edge rims, and `faceLabels` aliases transformed through the part's lineage) into `{ origin, axis }` frames. Verified with `tests/kcad-semantics.test.ts` (15/15 PASS) and `tests/kcad-operations.test.ts` (16/16 PASS).
- **Performance pass (rigid-transform fast path, incremental worker evaluation/transfer, O(1) drag loop) & silent non-exact viewport clicks** (`b7a100e9`, `538babf5`, `fc0a29ea`; `packages/editor/src/part-selection.ts`, `packages/editor/src/kestrel-arm.ts`, `packages/editor/src/rigid-transform-fastpath.ts`, `packages/editor/src/index.ts`, `packages/editor/src/viewport.ts`, `packages/editor/src/surface-placement.ts`, `packages/editor/src/geometry-client.ts`, `packages/editor/src/geometry.worker.ts`, `packages/geometry/src/kernel.ts`, `apps/standalone/src/main.ts`, `tests/rigid-transform-fastpath.test.ts`, `tests/incremental-evaluate.test.ts`):
  Silenced blocking `"Edges and faces cannot be read"` banners on viewport taps (per-revision `nonExact` cache; compact `(!)` indicator only on explicit `Enter`) and raised Kestrel spline gauge bore to 16 segments. Added synchronous `< 1 ms` rigid-transform fast path (`tryRigidTransformResult`) + 150 ms delayed `"Building solid…"` banner, deferred `localStorage` snapshot serialization, O(1) `meshBounds`-driven selection boxes, cached inspector `<input>` refs, AABB broad-phase raycast pre-filter, diffed move-snap guides, O(1) `measureResizeFrame`, and incremental worker evaluation/transfer (`skipBodies` + `primeBodies`). Opened CrispWright sync PR `#2900` (`chore/cad-sdk-fc0a29ea`). Verified with `rigid-transform-fastpath` (2/2), `incremental-evaluate` (1/1), `existing-surface-drag` (4/4), `surface-placement` (4/4), `mac:verify` (3/3), and CrispWright `cad-sdk-fetch-pins` (9/9).
- **P1 (BrickWright PR `#2850` merged) & P8 (GUI Export parity for MJCF and SDFormat)** (`packages/editor/src/export-policy.ts`, `packages/editor/src/index.ts`, `packages/core/src/locales/de-simulation.ts`, `docs/PLAN.md`):
  BrickWright PR `#2850` (`3b454b5723`) merged into `CrispStrobe/crispwright` `main`, pinning CrispCAD `dbdcf899` (document version 80, kernel `0.1.19`, P42 slicer, P9 closed loops, P43a–P43e). Added **MJCF (`.mjcf.zip`)** and **SDFormat (`.sdf.zip`)** to the editor's Export dialog (`prepareMeshExport` + `exportFormat` selector with German i18n), closing GUI vs MCP/CLI parity for all mechanism exporters.
- **P41 / P27 — localized self-crossing mesh repair inside a single closed shell (`resolved-self-crossing`)** (`67f98a60`; `packages/core/src/mesh-repair.ts`, `packages/core/src/locales/de-printing.ts`, `packages/geometry/src/analysis/mesh-repair.ts`, `tests/mesh-repair.test.ts`, `docs/PLAN.md`):
  Extended `repairMesh` step 9 so localized self-crossing triangle pairs inside a closed shell (`< 25%` of shell faces) are excised, recapped with `capLoops`, re-oriented, and accepted only when verified closed, positive-volume, and crossing-free (`resolved-self-crossing` with English + German messages), while global/unrepairable self-crossings (like `crossedCube`) still honestly refuse with `crosses-itself`. Verified with `tests/mesh-repair.test.ts` (16/16, including pinched sphere repair and the 185-part LDraw STL corpus) and `node scripts/check-i18n.mjs` (7,325 German messages).
- **P43 follow-up polish & baseline hygiene — SDFormat 1.9 (`.sdf`) exporter, 3D CoM/inertia-axes gizmo, P43 Playwright `chromium`+`ipad` spec, and 0.1.19 manifest pin** (`456f57a1`, `5971af22`, `01bff990`; `packages/geometry/src/sdf.ts`, `packages/geometry/src/index.ts`, `packages/core/src/attributed-export.ts`, `packages/editor/src/viewport.ts`, `packages/editor/src/index.ts`, `apps/mcp/host.mjs`, `apps/cli/crispcad.mjs`, `packages/exact/src/identity.ts`, `library/*-manifest.json`, `tests/sdf-export.test.ts`, `tests/browser/mbd-workflow.spec.ts`, `docs/PLAN.md`):
  Added clean-room SDFormat 1.9 (`exportSDF`, `exportSDFArchive`) supporting closed kinematic loops natively, P43b `massOverride`, P43c joint springs, and P43d collision proxies, surfaced via MCP `cad_export_sdf` (`import-export` group) and CLI `sdf`. Added transient 3D viewport CoM sphere + RGB principal inertia axes gizmo (`viewport.setInertiaOverlay`, **Show CoM & inertia axes** toggle in Properties). Added `tests/browser/mbd-workflow.spec.ts` (2/2 PASS on `chromium` + `ipad`, 44 px touch targets verified) and pinned `EXACT_KERNEL_VERSION` to `0.1.19` + refreshed `packageLockSha256` across the 9 library manifests so all 349 Vitest suites are green (`sdf-export` 2/2, `cli-verbs` 3/3, `mcp-tool-groups` 3/3, `check-i18n` 7,323 German messages).
- **P43e — closed-loop MJCF (MuJoCo XML) exporter, joint telemetry sparkline plotter & CSV export** (`28110b38`; `packages/geometry/src/mjcf.ts`, `packages/geometry/src/index.ts`, `packages/core/src/attributed-export.ts`, `packages/core/src/locales/de-simulation.ts`, `packages/core/src/locales/de-mcp.ts`, `packages/editor/src/simulation-replay.ts`, `packages/editor/src/simulation-controller.ts`, `packages/editor/src/simulation-panel.ts`, `apps/mcp/host.mjs`, `apps/cli/crispcad.mjs`, `tests/mjcf-export.test.ts`, `docs/PLAN.md`):
  Added clean-room BSD-3-Clause `exportMJCF` and `exportMJCFArchive` (`<name>.xml` + per-body binary STL meshes in metres) supporting closed kinematic loops (`<equality><connect>` / `<weld>`), gear couplers (`<equality><joint polycoef="..."/>`), P43b `massOverride`, P43c joint springs & actuators (`<position>` / `<velocity>` / `<motor>`), and P43d collision proxies & `<contact><exclude>` pairs, surfaced via MCP `cad_export_mjcf` (`import-export` group) and CLI `mjcf`. Added `replayFrames()` / `jointHistoryCSV()` and a zero-dependency inline SVG **Joint telemetry** sparkline plotter synced to the replay playhead + 44 px **Export joint CSV** button in `simulation-panel.ts` with English + German i18n. Verified with `tests/mjcf-export.test.ts` (2/2), `tests/mcp-tool-groups.test.ts` (3/3), `node scripts/check-i18n.mjs` (7,313 German messages), and `npm run build:packages`. (Completes P43a–P43e.)
- **P43d — per-body collision proxy modes and explicit/jointed-pair collision filtering (document version 80)** (`4423e442`; `packages/core/src/document-version.ts`, `packages/core/src/document.ts`, `packages/core/src/physics.ts`, `packages/core/src/simulation.ts`, `packages/core/src/session.ts`, `packages/core/src/locales/de-simulation.ts`, `packages/physics/src/world.ts`, `packages/geometry/src/urdf.ts`, `packages/editor/src/index.ts`, `packages/editor/src/simulation-authoring.ts`, `scripts/verify-brickwright.mjs`, `tests/collision-proxies.test.ts`, `docs/PLAN.md`):
  Raised `LATEST_DOCUMENT_VERSION` to **80** with `COLLISION_PROXY_DOCUMENT_VERSION = 80`, adding `collisionMode` (`'compound' | 'convex-hull' | 'box' | 'none'`) on `PartPhysics` and `ignoreJointedCollisions` + `collisionExclusions` (`[bodyA, bodyB][]`, automatically pruned when bodies are deleted) on `SimulationSettings`. Wired into Jolt Physics (`packages/physics/src/world.ts`: `BoxShapeSettings`, single-hull `ConvexHullShapeSettings`, `GroupFilterTable` including ground and strict upper-triangular `other !== idx` filtering for `none` and explicit pairs) and URDF export (`<box>` / omitted `<collision>`). Added **Collision proxy** selector in Properties and **Ignore collisions between jointed bodies** + 44 px **Exclude selected pair from collision** controls in `simulation-authoring.ts` with German i18n and a v80 case in `scripts/verify-brickwright.mjs`. Verified with `tests/collision-proxies.test.ts` (3/3), `tests/urdf-export.test.ts` (3/3), `node scripts/check-i18n.mjs` (7,308 German messages), and `npm run build:packages`.
- **P43c — joint spring-dampers, actuators, and time-varying motion profiles (document version 79)** (`69be464d`; `packages/core/src/document-version.ts`, `packages/core/src/document.ts`, `packages/core/src/physics.ts`, `packages/core/src/session.ts`, `packages/core/src/locales/de-simulation.ts`, `packages/physics/src/world.ts`, `packages/editor/src/simulation-authoring.ts`, `scripts/verify-brickwright.mjs`, `tests/joint-drives.test.ts`, `docs/PLAN.md`):
  Raised `LATEST_DOCUMENT_VERSION` to **79** with `JOINT_DRIVE_DOCUMENT_VERSION = 79`, adding optional `spring` (`JointSpringDamper`: stiffness, damping, rest) and `drive` (`JointDrive`: `position` / `velocity` / `torque` mode, `constant` / `sine` / `ramp` `JointMotionProfile`, `maxEffort`) on hinge and slider `CadJoint`s, `evaluateJointProfile(profile, timeS)`, validation in `checkPhysics`, and version-upgrading `session.updateJoint`. Mapped both into Jolt Physics (`packages/physics/src/world.ts`) with unconditionally stable implicit-regularized spring-damper impulses (querying Jolt's live `GetInverseInertia` + parallel-axis theorem) and profile-driven actuators that yield cleanly to runtime motor commands. Added 44 px **Spring & actuator** controls in `simulation-authoring.ts` with German i18n and a v79 case in `scripts/verify-brickwright.mjs`. Verified with `tests/joint-drives.test.ts` (3/3: v79 gating/round-trip/profiles, Jolt spring-loaded latch settling to $\pi/4$, Jolt sine-velocity crank reversing), `node scripts/check-i18n.mjs` (7,297 German messages), and `npm run build:packages`.
- **P43b — per-body mass, centre-of-mass, and diagonal inertia overrides (document version 78)** (`b0c39a54`; `packages/core/src/document-version.ts`, `packages/core/src/document.ts`, `packages/core/src/physics.ts`, `packages/core/src/session.ts`, `packages/physics/src/mass.ts`, `packages/physics/src/world.ts`, `packages/geometry/src/urdf.ts`, `packages/editor/src/index.ts`, `packages/core/src/locales/de-simulation.ts`, `packages/core/src/locales/de-history.ts`, `scripts/verify-brickwright.mjs`, `tests/mass-override.test.ts`, `docs/PLAN.md`):
  Raised `LATEST_DOCUMENT_VERSION` to **78** with `MASS_OVERRIDE_DOCUMENT_VERSION = 78` and `PartMassOverride` (`massKg`, `centerOfMassMm`, `inertiaKgMm2`), validated in `checkPhysics` (version gating, bounds, rigid-body triangle inequality) and authored via `session.setMassOverride(bodyId, override | undefined)`. Added `applyMassOverride` in `@brickwright/cad-physics` (proportional inertia scaling for mass-only overrides, local→world CoM transform, and rotated diagonal inertia $R D R^T$) wired into Jolt (`world.ts`) and URDF `<inertial>` export (`urdf.ts`), plus 44 px **Mass & inertia override** controls (*Apply mass override*, *Reset to geometry*) in the Properties inspector with English + German i18n and a version-78 case in `scripts/verify-brickwright.mjs`. Verified with `tests/mass-override.test.ts` (2/2), `tests/urdf-export.test.ts` (3/3), `node scripts/check-i18n.mjs` (7,269 German messages), and `npm run build:packages`.
- **P43a — pre-solve mechanism diagnostics (Grübler–Kutzbach DOF, $t=0$ anchor/axis alignment, and constraint Jacobian rank / redundancy)** (`89c9b895`; `packages/core/src/mechanism-diagnostics.ts`, `packages/core/src/assembly-commands.ts`, `packages/core/src/locales/de-assembly.ts`, `packages/editor/src/assembly-panel.ts`, `apps/mcp/host.mjs`, `tests/mechanism-diagnostics.test.ts`, `docs/PLAN.md`):
  Added `diagnoseMechanism` and `formatMechanismDiagnostics` computing connected components, Grübler–Kutzbach 3D topological mobility, $t=0$ world anchor gap & axis misalignment, and double-pass modified Gram-Schmidt rank analysis of the centered/scaled linearized constraint Jacobian $\Phi_q$ (attributing redundant constraints to specific joints and detecting locked 0-DOF mechanisms). Surfaced via `mechanism diagnostics` (terminal), read-only MCP tool `cad_mechanism_diagnostics` (`analysis` group), and the 44 px **Diagnose DOF** button in Assembly › Mechanism with English + German i18n. Verified with `tests/mechanism-diagnostics.test.ts` (3/3: 4-bar linkage 1 DOF / 3 redundant, coaxial vs. skewed double-hinged door, misaligned joint + terminal + MCP), `tests/mcp-tool-groups.test.ts` (3/3), and `node scripts/check-i18n.mjs` (7,250 German messages).
- **P9 — closed kinematic mate loop solver in kernelCAD assemblies (`solveKernelCADAssembly`)** (`1b009059`; `packages/core/src/kcad-assembly.ts`, `tests/kcad-assemblies.test.ts`, `docs/KERNELCAD-COVERAGE.md`, `docs/PLAN.md`):
  Extended `solveKernelCADAssembly` with a damped Levenberg-Marquardt loop-closure solver over passive unposed tree joints (`revolute`, `cylindrical`, `pin_slot`, `prismatic`) and axis-aware prismatic/pin-slot residuals, solving closed 4-bar linkages and slider-crank mechanisms to `< 1e-3 mm` while still refusing geometrically unclosable loops. Verified with `tests/kcad-assemblies.test.ts` (6/6).
- **P9 — axial helix sweeps of profiles with holes, circles, and hollow rings (`screwProfile`)** (`beb72a77`; `packages/core/src/kcad-import.ts`, `tests/kcad-import.test.ts`, `docs/KERNELCAD-COVERAGE.md`):
  Added `screwProfile` with even-odd contour classification (sweeping outer contours minus end-extended hole contours for clean non-coplanar end-cap subtraction), 2D ear-clipping end-cap triangulation in `screwPolyhedra` (so every end-cap face is guaranteed planar even for rounded/concave profiles), adaptive turn sampling within CAD Script's token budget, and support for `Sketch.circle` and `Sketch.ring` (`outer.subtract(inner)`) axial helix sweeps. Verified with `tests/kcad-import.test.ts` (23/23) and `tests/kcad-assemblies.test.ts` (5/5).
- **P9 — sagitta-bounded sampling for long shallow arcs in kernelCAD paths (`arcSegmentCount`)** (`73c3e95f`; `packages/core/src/kcad-outline.ts`, `packages/core/src/kcad-import.ts`, `tests/kcad-import.test.ts`, `docs/KERNELCAD-COVERAGE.md`):
  Replaced angle-only arc sampling (`Math.max(2, ceil(PER_HALF_TURN * |sweep| / π))`) with `arcSegmentCount(radius, sweep, perHalfTurn, 0.01, 64)` across `threePointsArc`, `sagittaArc`, `bulgeArc`, `radiusArc`, `tangentArc`, and `ellipseArc`, preventing long large-radius shallow arcs from collapsing to 2 flat chords and keeping chord sagitta error within 0.01 mm. Verified with `tests/kcad-import.test.ts` (22/22) and `tests/kcad-assemblies.test.ts` (5/5).
- **P42 (complete) — lazy MIT Kiri:Moto 4.7.0 headless FDM engine (supports, gyroid/hex/cubic infill, curated printer presets) and native macOS Bambu Lab LAN FTPS+MQTT print upload** (`6570e984`; `scripts/build-kiri-fdm-vendor.mjs`, `packages/editor/vendor/kiri-fdm-engine.mjs`, `packages/editor/vendor/kiri-fdm-profiles.json`, `packages/editor/src/kiri-slicer.ts`, `packages/editor/src/geometry.worker.ts`, `packages/editor/src/slicer-panel.ts`, `packages/editor/src/index.ts`, `packages/core/src/locales/de-printing.ts`, `apps/standalone/src/files.ts`, `apps/standalone/src/main.ts`, `apps/macos/Main.swift`, `THIRD-PARTY-NOTICES.md`, `tests/fdm-slicer.test.ts`, `tests/browser/printer-fits.spec.ts`):
  Bundled Kiri:Moto 4.7.0's headless FDM engine (MIT + Clipper 6.4.2 / JSPoly BSL-1.0, 509.6 KB minified + 67.8 KB curated profiles for Generic Marlin/Klipper, Bambu A1/P1S, Prusa MK3S+/MINI, Creality Ender 3) into a lazy Worker chunk (`kiri-fdm-engine-*.js`, 0 KB startup cost) alongside the fast clean-room Manifold slicer, adding Gyroid/Hex/Cubic infill, overhang support generation, and 3D layer preview for both engines. Added pure-Swift **Bambu Lab (LAN)** upload (`bambu-lan-print` in `apps/macos/Main.swift`: implicit FTPS upload on port 990 + minimal MQTT 3.1.1 over TLS on port 8883 to start prints on `device/<serial>/request`). Verified with `tests/fdm-slicer.test.ts` (5/5), `tests/browser/printer-fits.spec.ts` (`slicer:` 2/2 on `chromium` and `ipad`), `node scripts/check-i18n.mjs` (7,241 German messages), and `npm run build`.
- **P42 (Slice 1) — clean-room built-in FDM G-code slicer, 3D layer preview, and LAN printer upload (Moonraker/OctoPrint/PrusaLink)** (`859e59c1`, `3b7e0fd5`; `packages/geometry/src/slicer/fdm-slicer.ts`, `packages/geometry/src/kernel.ts`, `packages/core/src/lan-printer.ts`, `packages/editor/src/slicer-panel.ts`, `packages/editor/src/geometry-client.ts`, `packages/editor/src/geometry.worker.ts`, `packages/editor/src/index.ts`, `packages/editor/src/editor-menu.ts`, `packages/core/src/locales/de-printing.ts`, `tests/fdm-slicer.test.ts`, `tests/browser/printer-fits.spec.ts`):
  Added a zero-new-dependency, BSD-3-Clause FDM G-code slicer built on Manifold's Apache-2.0 `CrossSection` (`slice`, `offset`, `add`, `subtract`, `intersect`, `hull`) supporting configurable layer height, walls (inner-first, outer-last), top/bottom solid skins, grid/rectilinear/lines infill, skirt/brim, retraction + Z-hop, Marlin/Klipper/Bambu relative-E (`M83`) G-code, bed-fit warnings, filament/time estimates, and per-layer 3D preview polylines. Added `uploadGcodeToLanPrinter` for Moonraker/Klipper (`POST /server/files/upload`), OctoPrint (`POST /api/files/local`), and PrusaLink (`PUT /api/v1/files/usb/<file>`), plus the non-modal **Slice and print** panel (44 px controls, interactive layer slider, *Download G-code*, *Open in slicer*, and *Send to LAN printer*) under **File** and **More tools (`…`)** with full English + German i18n. Verified with `tests/fdm-slicer.test.ts` (4/4), `tests/browser/printer-fits.spec.ts` (4/4 on `chromium` and `ipad`), `node scripts/check-i18n.mjs` (7,229 German messages), and `npm run build`.
- **UX — drag/resize snap-back flash fix, imported-mesh tap fix, `…` More tools dynamic overflow, and *Open in slicer…* `.3mf` handoff** (`d028a42d`, `91abe656`, `5d0712f5`, `648bee8c`, `de606d98`; `packages/editor/src/viewport.ts`, `packages/editor/src/part-selection.ts`, `packages/editor/src/index.ts`, `packages/editor/src/style.ts`, `apps/macos/Main.swift`, `apps/standalone/src/files.ts`, `apps/standalone/src/main.ts`, `tests/browser/printer-fits.spec.ts`, `tests/browser/usability.spec.ts`):
  Made `viewport.setSimulationPoses(null)` and `setPresentation(null)` no-ops when already idle (fixing the drag/resize snap-back flash), excluded imported mesh bodies from `enterable()` in `part-selection.ts` (removing the spurious "Edges and faces cannot be read" error on mesh taps), added the **`…` (`More tools`)** dropdown with dynamic narrow-viewport toolbar overflow (`updateToolbarLayout`), and added one-click *Open in slicer…* `.3mf` handoff on macOS (`NSWorkspace` targeting Bambu Studio → OrcaSlicer → PrusaSlicer → Cura → default `.3mf` app). Verified with `tests/browser/printer-fits.spec.ts` and `tests/browser/usability.spec.ts` on `chromium` and `ipad`.

## 2026-12-18

- **UX & macOS build/smoke-test — Properties-panel mesh bar, drag/resize flicker fixes, and `CrispCAD.app` smoke test green** (`0a8a61e1`, `7070cfcb`; `packages/editor/src/mesh-tools.ts`, `packages/editor/src/index.ts`, `packages/editor/src/style.ts`, `packages/editor/src/viewport.ts`, `packages/editor/src/resize-controls.ts`, `packages/editor/src/surface-placement.ts`, `apps/macos/EditorMenu.generated.swift`):
  Moved `.mesh-bar` (*Mesh from a file / Repair mesh / Put a face down*) out of the floating 3D viewport overlay into the right-hand **Properties** panel. Eliminated drag/resize flickering by enabling `preserveDrawingBuffer: true` on the on-demand `WebGLRenderer`, coalescing `previewTransform()` into `requestAnimationFrame`, fixing `resize-controls.ts` stale-frame double updates, updating `resizeFrame` immediately on drag release, and hiding the z-fighting `baseHighlight` plane during surface-snap drags over the empty workplane. Verified with `tests/browser/mesh-repair.spec.ts` + `tests/browser/usability.spec.ts` (20/20 on `chromium` and `ipad`), rebuilt & installed `~/Applications/CrispCAD.app` (including `.igs`/`.iges` and *Import KiCad board…* in `EditorMenu.generated.swift`), and passed `npm run mac:verify` (`--smoke-test`, 14 s).
- **P33 (with P24) — every MCP tool error carries an actionable `fix` hint (`suggestMcpFix`)** (`5e7a7a21`; `apps/mcp/host.mjs`, `apps/mcp/server.mjs`, `packages/core/src/locales/de-mcp.ts`, `tests/mcp-tool-groups.test.ts`, `docs/PARAMETRIC-CAD-STRATEGY.md`):
  Added `suggestMcpFix(toolName, error)` in `apps/mcp/host.mjs` and wired it into `apps/mcp/server.mjs` so every MCP tool error includes a concrete, localized `fix` hint in both `content[0].text` (`Fix:` / `Lösung:`) and `structuredContent.fix` (covering CAD Script line/column syntax errors, revision mismatches, `acceptLoss` refusals, timeouts, stale exact features, missing IDs, invalid arguments, file/format errors, and a general fallback). Verified with `tests/mcp-tool-groups.test.ts`, `tests/mcp.test.ts`, and `node scripts/check-i18n.mjs`.
- **Performance rounds 3–7 — viewport, code preview, repair cache, read-only document validation, and 12× faster creased normals / crease edges** (`8c64b09a`, `5831dd92`, `05cd0f0d`, `7da32ab4`, `665a8ba2`; `packages/core/src/document.ts`, `packages/core/src/exact-body.ts`, `packages/core/src/exact-feature.ts`, `packages/geometry/src/kernel.ts`, `packages/editor/src/index.ts`, `packages/editor/src/viewport.ts`, `packages/editor/src/surface-placement.ts`, `packages/editor/src/code-panel.ts`, `packages/editor/src/surface-geometry.ts`, `tests/ruler-grid-rendering.test.ts`):
  Eliminated duplicate `refreshButtons()` reflow/IPC on revision changes, added O(1) `meshBounds.read(mesh)` and fast `cloneTransform` in `viewport.ts`, zero-allocation scratch vectors and cached raycast candidates in `surface-placement.ts`, and isolated root-body preview in `code-panel.ts` (`8c64b09a`); cached repaired/cleaned scaled meshes per body in `kernel.ts` (`5831dd92`, `screw` `eval2` 323.0 ms → 5.6 ms); replaced full `structuredClone` `validateDocument` in `evaluateDocument` and `serializeDocument` with read-only `checkDocument` + `WeakMap`-cached 64-bit numeric `hashNumberArray` and cached frozen mesh/exact-display validation (`05cd0f0d`, `7da32ab4`; `text` `eval2` 88.08 ms → 0.20 ms [440×], `gear` 9.63 ms → 0.23 ms [42×], `screw` 7.49 ms → 1.41 ms [229× overall]); replaced Three.js string-hashed `toCreasedNormals` + `EdgesGeometry` with direct flat typed-array `surfaceGeometry`, `creaseEdgesGeometry`, and single-pass `surfaceAndEdges` (`665a8ba2`, 12–13× faster on 6k–12k triangle meshes with 1-ULP identical normals and exact edge counts). Verified with `tests/geometry.test.ts`, `tests/exact-features.test.ts`, `tests/surface-placement.test.ts`, `tests/ruler-grid-rendering.test.ts`, `tests/model-provenance.test.ts`, and `tests/code.test.ts`.
- **P9 — canonical face topology connector origins in kernelCAD assemblies** (`be30f158`; `packages/core/src/kcad-import.ts`, `tests/kcad-assemblies.test.ts`):
  Resolved `top`, `bottom`, `front`, `back`, `left`, `right`, `center` and `@kc[…/face/<side>]` (plus `{ kind: 'topology', ref }`) connector origins from exact `shapeBoundsBySide` bounds with default outward face normals, while still refusing arbitrary named-feature refs (`@kc[hole1/face/wall]`). Verified with `tests/kcad-assemblies.test.ts` (5/5) and `tests/kcad-import.test.ts` (21/21).
- **P33 (with P19) — auto-undo a move that breaks a working exact feature, naming the feature** (`3f10ec03`; `packages/core/src/exact-commands.ts`, `packages/editor/src/index.ts`, `packages/core/src/locales/de-exact-features.ts`, `tests/exact-features.test.ts`, `docs/PARAMETRIC-CAD-STRATEGY.md`):
  Added `undoBrokenMove` in `exact-commands.ts` and wired it into `recomputeExact(true)` in `packages/editor/src/index.ts`: when a committed `Transform selection` move leaves a previously working exact feature stale and automatic recomputation fails (excluding edge-group count questions), the move is undone and a localized error names the broken feature and reason. Verified with `tests/exact-features.test.ts` and `node scripts/check-i18n.mjs`.
- **P33 — MCP tool groups (`MCP_TOOL_GROUPS`, `selectToolDefinitions`, `--tool-groups` / `CAD_MCP_TOOL_GROUPS`)** (`apps/mcp/host.mjs`, `apps/mcp/server.mjs`, `packages/core/src/locales/de-mcp.ts`, `docs/MCP.md`, `docs/PARAMETRIC-CAD-STRATEGY.md`, `tests/mcp-tool-groups.test.ts`):
  Grouped all MCP tools into six named groups (`core`, `code`, `exact`, `analysis`, `drawings`, `import-export`) in `MCP_TOOL_GROUPS` with `selectToolDefinitions(toolGroups)`, `createCodeHost({ toolGroups })`, and `--tool-groups` / `CAD_MCP_TOOL_GROUPS` in `apps/mcp/server.mjs` (defaulting to `all` for full backwards compatibility while letting agents load a compact tool list such as `core` = 14 tools). Verified with `tests/mcp-tool-groups.test.ts` (2/2, zero orphaned or unknown tool names) and `node scripts/check-i18n.mjs` (7,173 German messages).
- **UX & performance — select-and-drag snap-back fix and move / code-generation optimizations** (`packages/core/src/code.ts`, `packages/geometry/src/kernel.ts`, `packages/editor/src/code-panel.ts`, `packages/editor/src/viewport.ts`, `packages/editor/src/style.ts`, `tests/geometry.test.ts`, `tests/browser/usability.spec.ts`):
  Fixed click-hold-drag-release snap-back in **Select and drag** mode (`6e378c76`): `onDown` now prevents default, stops propagation to `OrbitControls`, disables `orbit.enabled`, attaches `window` capture listeners for `pointermove`/`pointerup`/`pointercancel` (committing even over overlays or after lost capture), decouples `processDirectMove` from shared `down` (4 px mouse slop), preserves active drags across background `viewport.update`, and adds `-webkit-user-select: none; user-select: none; -webkit-user-drag: none` on `.viewport canvas`. Added multi-layer performance optimizations (`e54d54d8` + follow-up): bounded per-body LRU mesh cache (64 entries / 32 MiB, keyed by `bodyShapeKey`) with fast typed-array rigid transforms in `createGeometryKernel`, zero-allocation `Uint32Array` `hasCollapsedVertices`, bounded LRU `compileCode` memoization + O(N) sticky-regex lexer in `code.ts`, isolated single-body preview & single-compile apply in `code-panel.ts`, and `THREE.Mesh`/`EdgesGeometry` reuse + in-place rigid `applyMatrix4` on moved/rotated bodies in `viewport.ts` (skipping `toCreasedNormals` and `EdgesGeometry`). Verified with `tests/geometry.test.ts` (11/11), `tests/exact-features.test.ts` (12/12), `tests/code-numbers.test.ts` (16/16), `tests/parameters.test.ts`, `tests/mesh-repair.test.ts` (15/15), and `tests/browser/usability.spec.ts` on `chromium` and `ipad`.
- **P8 — joint-range suggestions (`suggestJointRangeFromReport`, `mechanism range`, `cad_check_mechanism`, *Apply safe limits*)** (`packages/core/src/assembly.ts`, `packages/core/src/assembly-commands.ts`, `packages/core/src/command-registry.ts`, `packages/geometry/src/analysis/mechanism.ts`, `packages/editor/src/assembly-panel.ts`, `apps/mcp/host.mjs`, `packages/core/src/locales/de-assembly.ts`, `packages/core/src/locales/de-machine-control.ts`, `docs/MCP.md`, `tests/assembly.test.ts`, `docs/PLAN.md`):
  Added `MechanismRangeSuggestion`, `defaultSuggestRange`, `suggestJointRangeFromReport` and `formatJointRangeSuggestion` in `assembly.ts`, computing the largest collision-free travel around rest pose 0 (inset by `margin` on blocked ends, naming the blocking body pairs or reporting rest-pose collisions) from `checkMechanism`'s bisected collision stretches and attaching `suggestedRange` to every `MechanismReport`. Added `mechanism range <joint> [range <from> <to>] [steps <n>] [clearance <mm>] [margin <v>] [apply]` (defaulting unlimited hinges to `-180..180°` and sliders to `-200..200 mm`, and writing joint limits in one Undo step when `apply` is passed), `suggestRange`/`margin` options on MCP `cad_check_mechanism`, and a 44 px **Apply safe limits** button in the Assembly › Mechanism panel with English + German i18n. Verified with `tests/assembly.test.ts` (18/18) and `node scripts/check-i18n.mjs` (7,172 German messages).
- **P33 — laser-cut kerf compensation in *For cutting (DXF)* (`sheetmetal flat --kerf`, `cad_flat_pattern`)** (`packages/core/src/sheet-metal.ts`, `packages/core/src/sheet-metal-commands.ts`, `packages/exact/src/sheet-metal.ts`, `packages/editor/src/flat-pattern-panel.ts`, `apps/mcp/host.mjs`, `packages/core/src/locales/de-sheet-metal.ts`, `tests/sheet-metal.test.ts`, `docs/PARAMETRIC-CAD-STRATEGY.md`):
  Added `kerfMm` (0–5 mm) to `FlatPatternRequest`, `sheetmetal flat --dxf --kerf <mm>`, MCP `cad_flat_pattern`, and the Flat pattern panel's *For cutting (DXF)* controls (`Kerf (mm)` input, English + German). When `kerfMm > 0`, `flatPatternOf` offsets `flat.outline` outward by `kerfMm / 2` (`k.profile.offset(..., false)`) before writing the DXF so outer contours grow and inner cutouts shrink by half the laser kerf. Verified with `tests/sheet-metal.test.ts` (outer DXF span grows by `+0.2 mm` and hole radius shrinks by `-0.1 mm` for `--kerf 0.2`) and `node scripts/check-i18n.mjs`.
- **P28b non-printer item — Printer profile export/import for sharing between projects** (`packages/core/src/printer-fits.ts`, `packages/editor/src/printer-panel.ts`, `packages/core/src/locales/de-printing.ts`, `tests/printer-fits.test.ts`, `docs/PRINTING.md`, `docs/PLAN.md`):
  Added `serializePrinterProfile` and `parsePrinterProfileJson` (`crispcad-printer-profile` v1 JSON, validating all fields and canonicalizing former fit IDs) in `printer-fits.ts`, and wired 44 px **Export profile…** / **Import profile…** buttons in `printer-panel.ts` with English + German i18n so calibrated printer profiles can be shared between projects in one click (one Undo step on import). Verified with `tests/printer-fits.test.ts` and `node scripts/check-i18n.mjs`.
- **P29b non-printer items — diagonal bed-fit turn in `fit-bed` and *Use best orientation* button in Printability** (`packages/core/src/print-prep.ts`, `packages/editor/src/printability-panel.ts`, `packages/editor/src/index.ts`, `packages/core/src/locales/de-printing.ts`, `tests/print-prep.test.ts`, `docs/PRINTING.md`, `docs/PLAN.md`):
  Added `findBedRotationZ` (2D convex hull + 0.1°-refined Z-angle search) and `turnToFitBedTransform` in `print-prep.ts` so `fit-bed` turns a part diagonally about Z in one Undo step when it fits the bed in one piece instead of cutting it (e.g. a 260 × 20 × 10 mm bar on a 220 × 220 mm bed). Added `bestDown` to `summarizePrintability` and a 44 px **Use best orientation** button in `printability-panel.ts`, wired in `packages/editor/src/index.ts` to `runLayFlatCommand` (one Undo step + automatic re-check). Verified with `tests/print-prep.test.ts`, `tests/printability.test.ts`, and `node scripts/check-i18n.mjs`.
- **P33 — face and edge list filtering by kind, direction, radius and world box (`faces`, `cad_faces`, `cad_edges`)** (`packages/core/src/face-listing.ts`, `packages/core/src/locales/de-machine-control.ts`, `apps/mcp/host.mjs`, `tests/face-listing.test.ts`, `docs/PARAMETRIC-CAD-STRATEGY.md`):
  Extended `FaceQuery` / `listFaces` / `parseFacesCommand` and MCP `cad_faces` with `direction` (`+x`/`-z` or `[dx,dy,dz]`, matching plane normals or round-face axes), `minRadiusMm`/`maxRadiusMm`, and `box` (`[minX,minY,minZ,maxX,maxY,maxZ]`). Added `listEdges` / `formatEdgeListing` and read-only MCP tool `cad_edges` with the same `kind`, `direction`, `minRadiusMm`/`maxRadiusMm`, `box`, `near`, and `limit` filters. Verified with `tests/face-listing.test.ts` (4/4, including MCP `cad_faces` and `cad_edges`) and `node scripts/check-i18n.mjs`.
- **P33 — `sweep bounds` parameter range-end check** (`packages/core/src/parameter-sweep.ts`, `packages/core/src/locales/de-sweep-diff.ts`, `tests/sweep-diff.test.ts`, `docs/PARAMETRIC-CAD-STRATEGY.md`):
  Added `sweep bounds [<pct>%] [interference [<mm>]] [printability]` (`runParameterBoundsCheck`, `formatParameterBoundsReport`) on top of the parameter sweep: evaluates the model at both ends of every sweepable parameter (declared `min`/`max` on shape-generator fields, or `±10 %` / custom `<pct>%` on document and coded-body parameters), reporting pass/fail, volumes, requirement/interference/printability issues, or build errors without mutating the document. Verified with `tests/sweep-diff.test.ts` (11/11) and `node scripts/check-i18n.mjs`.
- **P9 assemblies — kernelCAD `connect`, `part.connector`, spanning-tree `mate` FK (zero & nonzero poses), and CrispCAD `CadJoint` mapping** (`packages/core/src/kcad-assembly.ts`, `packages/core/src/kcad-import.ts`, `packages/core/src/kcad-file.ts`, `packages/core/src/locales/de-kcad.ts`, `tests/kcad-assemblies.test.ts`, `docs/KERNELCAD-COVERAGE.md`, `docs/PLAN.md`):
  Added `kcad-assembly.ts` implementing kernelCAD's v0.5/v0.6 connector placement (`opts.connectors`, `part.connector(name)` / `part.connector(name, opts)`, `opts.connect`, `arm.connect`) and spanning-tree SE(3) mate forward kinematics (`fastened`, `planar`, `revolute`, `prismatic`, `cylindrical`, `pin_slot`, `ball`, both zero and nonzero poses, propagating `connect` children and refusing non-fastened closed mate loops and topology connector origins). Mapped solved mates and connections onto CrispCAD `CadJoint`s (`fixed`, `hinge`, `slider`, `pivot`) with limits in `kernelCADFragment` (raising document version to 6/8 as required). Verified with `tests/kcad-assemblies.test.ts` (4/4, placements within `1e-6 mm` on `two-link-connector-arm`, `two-link-arm-usd-isaac`, `glb-rig-hinge`, prismatic slider, and refusals), `tests/kcad-import.test.ts` (21/21), `tests/kcad-operations.test.ts` (16/16), and `node scripts/check-i18n.mjs` (7,143 German messages).
- **P9 bugfix — kernelCAD workspace *Update parts* no longer duplicates wrapped or reopened parts** (`packages/editor/src/kcad-panel.ts`, `tests/kcad-panel-update.test.ts`, `docs/KERNELCAD-COVERAGE.md`, `docs/PLAN.md`):
  Added `enclosingRoots` (walking `constructionInputs`) so parts wrapped in Booleans, exact features (fillet/chamfer/shell/draft), mirrors, patterns, or splits are still traced to their enclosing root and replaced on **Update parts**, and persisted `inserted` root IDs in the workspace draft (`host.storage`) so reopening a project restores **Update parts** instead of creating duplicate copies. Verified with `tests/kcad-panel-update.test.ts` (2/2) and `node scripts/check-i18n.mjs`.
- **P41 / P27 partial — coplanar touching-shell union in `repairMesh` and 185-part LDraw STL corpus verification** (`packages/geometry/src/analysis/mesh-repair.ts`, `tests/mesh-repair.test.ts`, `docs/PLAN.md`):
  Added clean-room coplanar opposite-facing touching-triangle detection (`trianglesTouchCoplanar` / `touchingShells`, 2D Sutherland-Hodgman overlap clipping on a spatial hash grid) to `repairMesh` so distinct closed shells touching flush in a planar face are merged into one closed solid shell via `unionShells` (e.g. two side-by-side cubes merge from 2 shells to 1 with exact volume `2000 mm³`). Ran all 185 bundled LDraw corpus STLs (`library/meshes/ldraw/`) through `repairMesh` + Manifold evaluation in `tests/mesh-repair.test.ts`: 185/185 produce valid closed solids with zero refusals (`7930.stl` merges 2 flush-touching shells into 1 at unchanged `514.09 mm³`; `98369.stl` Minifig Cleaver flips its inverted handle shell and merges blade + handle into 1 solid of `223.84 mm³`; the other 183 are untouched). Verified with `tests/mesh-repair.test.ts` (15/15) and `tests/mesh-repair-cli.test.ts` (1/1).
- **P37 non-printer follow-ups — twist-lock detent, post-apply root selection, and `print-joints.spec.ts` green on `chromium` and `ipad`** (`packages/core/src/print-joints.ts`, `packages/core/src/locales/de-print-joints.ts`, `tests/print-joints.test.ts`, `tests/browser/print-joints.spec.ts`, `docs/PLAN.md`, `docs/PRINTING.md`):
  Added `detent` (0–1 mm, default 0.3 mm) to `twist-lock` joints (lug underside nib + matching detent pocket at the locked `turn` angle in the cap's L-slot, with German i18n and unit coverage verifying both the mid-groove floor and locked-end pocket). Fixed `parseJointCommand` (`add`) to remap `target.state.selection` to the newly wrapped top-level root body(s) instead of leaving selection on the buried child operand (`<Body> before <Joint>`). Updated `tests/browser/print-joints.spec.ts` for the 6 joint kinds and verified `tests/print-joints.test.ts` (11/11), `node scripts/check-i18n.mjs`, and `tests/browser/print-joints.spec.ts` on both `chromium` and `ipad` (4/4 passed). P37 now waits only on the owner's physical test prints.
- **P30 completed — KiCad `.kicad_pcb` board reader as reference bodies** (`packages/geometry/src/kicad/pcb.ts`, `packages/geometry/src/kicad/index.ts`, `packages/geometry/src/index.ts`, `packages/editor/src/editor-menu.ts`, `packages/editor/src/index.ts`, `apps/mcp/host.mjs`, `apps/cli/crispcad.mjs`, `packages/core/src/locales/de-machine-control.ts`, `docs/MCP.md`, `tests/kicad-import.test.ts`):
  Added a clean-room KiCad S-expression `.kicad_pcb` reader (`kicadImport`, `formatKicadReport`) importing a PCB as CrispCAD `reference: true` bodies (zero dependencies, no new document version): parses board thickness from `(general (thickness ...))`, stitches `Edge.Cuts` outlines (`gr_rect`, `gr_circle`, `gr_poly`, `gr_line`, 3-point & KiCad-5 `gr_arc`) with inner cutouts, cuts circular and oval/slotted mounting and through-holes (`>= minHoleMm`, default 1.2 mm) with footprint rotation in Y-up coordinates, and builds top (`F.Cu`) and bottom (`B.Cu`) component height envelopes from courtyards/Fab/pads using explicit `(property "Height" ...)` when present or sensible prefix-based height estimates. Wired into File › *Import KiCad board…*, MCP `cad_import_kicad`, CLI `import <project.bcad> <board.kicad_pcb>`, and German i18n. Verified with `tests/kicad-import.test.ts` (4/4, exact Manifold PCB volume with holes/cutouts/arcs, component heights & side placement, refusals, MCP and CLI) and `node scripts/check-i18n.mjs`.
- **P31 completed — finger (box) and half-lap joints between two bodies with play/kerf as a value** (`packages/core/src/print-joints.ts`, `packages/editor/src/joint-tool.ts`, `apps/mcp/host.mjs`, `packages/core/src/locales/de-print-joints.ts`, `tests/print-joints.test.ts`):
  Added `finger` (alternating box-joint tabs on body 1 interlocking with `play`-widened slots in body 2) and `half-lap` (two-cut interlocking half-depth notches subtracted from two crossing bodies with `play` clearance on mating faces and shoulders) to the parametric CAD-Script joint system (`print-joints.ts`, no new document version). Extended `applyJoint` to support per-part `union`/`subtract` operations and added explicit `play <mm>` override (0–2 mm) to `joint add` and `joint set` (defaulting to the active printer profile fit when omitted), with live checks, 5-play test coupons, GUI tool handle (`joint-tool.ts`), MCP `cad_joint`, and German i18n. Verified with `tests/print-joints.test.ts` (including exact volume and zero-interference Manifold checks on interlocking laser-cut panels and crossing beams) and `node scripts/check-i18n.mjs`.
- **P32 completed — URDF 1.0 mechanism export for robot simulators** (`packages/core/src/attributed-export.ts`, `packages/core/src/locales/de-machine-control.ts`, `packages/geometry/src/urdf.ts`, `packages/geometry/src/index.ts`, `packages/editor/src/export-policy.ts`, `packages/editor/src/index.ts`, `apps/mcp/host.mjs`, `apps/cli/crispcad.mjs`, `docs/MCP.md`, `tests/urdf-export.test.ts`):
  Added clean-room URDF 1.0 export (`exportURDF`, `exportURDFArchive`) writing `<robot>.urdf` and per-link binary STL meshes in metres (`meshes/<link>.stl`) into one ZIP archive. Each solid root body becomes a `<link>` with exact mass (kg), centre of mass (m) and 3×3 inertia tensor (kg·m²) computed from its evaluated mesh and physics density, plus visual/collision meshes and sRGB `<material>` colour, expressed in a world-aligned link frame anchored at its parent joint so `q = 0` matches CrispCAD's world pose. Maps `fixed` → `fixed`, `hinge` → `revolute` (with limits) / `continuous`, `slider` → `prismatic` (mm → m), `pivot` → 3 orthogonal revolute/continuous joints with `±coneAngle`, and `gearMesh` → `<mimic>`; attaches disconnected components via `<link name="world"/>` and reports closed kinematic loops in `omittedLoopJoints` and XML comments. Wired into the editor's Export dialog (with German i18n and attribution comments), MCP `cad_export_urdf`, and CLI `urdf <project.bcad> <out.urdf.zip>`. Verified with `tests/urdf-export.test.ts` (3/3, analytical mass/inertia, link-local STL bounds, loop reporting, MCP and CLI) and `node scripts/check-i18n.mjs`.

## 2026-12-17

- **P12d completed & `@crispcad/exact-kernel` 0.1.19 adopted — exact mitred offset across creased sheets** (`packages/exact/package.json`, `package-lock.json`, `tests/freeform-prototype.test.ts`, `docs/FREEFORM.md`, `docs/PLAN.md`):
  Released `@crispcad/exact-kernel@0.1.19` in `CrispStrobe/crispcad-kernel-lab` (`8250cad0f`, tag `exact-kernel-v0.1.19`) adding an exact mitred thickening fallback (`src/mitre-thicken.ts`) in `sheet.thicken(sheet, thickness, { both? })` when SMLib's native extended offset fails across sharp creases on a multi-face open sheet: each face keeps its exact offset surface, convex creases are bridged with exact ruled mitre strips and least-squares/3-plane corner pyramids, and `both: true` stitches the positive and negative halves without coincident curved-face Booleans (221/221 kernel-lab tests pass). Upgraded CrispCAD to `0.1.19`; `buildFreeform` now thickens both the 15 mm single-creased dome and the steep 10 mm all-inner-creased domed sheet (previously refused at 10 % off) as exact offsets within 0.02 % of area × thickness. Verified with `tests/freeform-prototype.test.ts` (13/13) and `node scripts/check-i18n.mjs`.
- **P4 completed — `.lyl` import: round roofs, N-sided & truncated pyramids, and text** (`packages/geometry/src/lyl/translate.ts`, `tests/lyl-import.test.ts`, `docs/LYL-IMPORT.md`, `docs/PLAN.md`):
  Added clean-room `.lyl` shape support for `roundRoof` (closed manifold half-cylinder mesh, exact box `w × d × h` and volume `(π/4) w h d`), N-sided (`3–32`) and flat-topped (`topWidth`/`topDepth`) `pyramid` frustums (closed outward-wound mesh), and `text` (CrispCAD's editable `text` generator scaled to `depth`/`height`). Verified with `tests/lyl-import.test.ts` (8/8, Manifold evaluation checking exact box within 0.01 mm and volume within 1% on round roof, 0.1% on truncated pyramid, plus 6-sided pyramid and text) and `node scripts/check-i18n.mjs` (7,083 German messages).
- **P5 completed — saved iterations in Compare revisions, shape-generator preset sweeps, solver-driven parameter sweeps, and SDK `readHistoryFile` for `.bcad`** (`packages/core/src/parameter-sweep.ts`, `packages/core/src/command-registry.ts`, `packages/core/src/locales/de-sweep-diff.ts`, `packages/editor/src/sweep-diff-panels.ts`, `packages/editor/src/terminal-controller.ts`, `packages/editor/src/index.ts`, `apps/standalone/src/main.ts`, `apps/brickwright/sdk.ts`, `apps/mcp/host.mjs`, `tests/sweep-diff.test.ts`, `tests/browser/sweep-diff.spec.ts`):
  Extended `sweepParameters` and `sweepVariantAsync` / `applySweepValuesAsync` to list, preview, sweep, and apply numeric parameters of shape-generator presets (`kind: 'generator'`, regenerated via `createPresetDocument` + `session.replaceGenerated`) and to re-solve constrained sketch outlines (`session.setParametricWithOutlineSolve`) when a swept document parameter drives sketch constraints. Added `savedRevisions` to `CadEditorOptions` and `mountRevisionDiffPanel`, wired to the standalone app's `historyStore` in `apps/standalone/src/main.ts`, so Compare revisions lists and diffs saved project iterations under *Saved iterations*. Defaulted `readHistoryFile` in `apps/brickwright/sdk.ts` to lazily load `@brickwright/cad-history` (`readPortableHistory`), giving BrickWright `.bcad` history comparison in Compare revisions automatically. Verified with `tests/sweep-diff.test.ts` (10/10), `node scripts/check-i18n.mjs` (7,083 German messages), `npm run build`, and `tests/browser/sweep-diff.spec.ts` on `chromium` and `ipad` (2/2 in 1.0 m).
- **P1 + P14 completed — BrickWright CAD SDK sync to `75c519f9` and Send-to-CAD face plane picker** (`CrispStrobe/brickwright#2847`, merged 2026-12-17):
  Pinned CrispCAD SDK `75c519f9` (doc v77, `@crispcad/exact-kernel@0.1.18`, P12d slice 2, P36b, P21) in BrickWright (`verify:brickwright-sync` green) and wired P14 in `overlay/scratch-gui/src/components/gui/costume-precision.jsx` so the *Sketch plane* picker offers the tapped flat face (`editor.sketchFaceTarget()`) and flat faces of the selected body (`editor.sketchFaces()`) alongside `XY`, `XZ`, `YZ`.
- **P6 IGES coverage landed — conic arcs (104), parametric splines (112/114), repeated 408 linked instances, and IGES activity chip** (`packages/exact/src/iges/translate.ts`, `packages/exact/src/iges-import.ts`, `packages/core/src/exact-commands.ts`, `packages/exact/src/index.ts`, `packages/editor/src/exact-activity.ts`, `packages/editor/src/kernels.ts`, `packages/core/src/locales/de-iges-import.ts`, `tests/iges-import.test.ts`, `docs/IGES-IMPORT.md`):
  Added clean-room IGES 5.3 support for conic arcs (entity 104: ellipses, hyperbolas, parabolas as exact rational quadratic NURBS), parametric spline curves (entity 112: piecewise cubic power-to-Bernstein → degree-3 NURBS), and parametric spline surfaces (entity 114: piecewise bicubic tensor-product power-to-Bernstein → degree-(3, 3) NURBS with natural boundary); emitted repeated rigid `408` subfigure instances of a `308` solid as CrispCAD linked `instance` nodes (`copyOf`) without duplicating the solid in STEP; and added `'import-iges'` to `ExactOperation` so the status bar activity chip names *IGES import* / *IGES-Import*. Verified with `tests/iges-import.test.ts` (18/18, exact volumes on 104 elliptical cylinder, 112 cubic arch prism, 114 spline surface box, and 408 linked instances) and `node scripts/check-i18n.mjs` (7,079 German messages).
- **P41 (P4b follow-up) completed — LDraw concentric wheel/gear ring gap fill & fast multi-rim closing** (`packages/geometry/src/ldraw/mesh.ts`, `tests/ldraw.test.ts`):
  Added coaxial opposite-wound concentric ring bridging up to `WHEEL_RING_MM = 12` mm in `settleCaps` (pairing a refused inner bore rim with its coaxial outer rim, replacing the full outer disc with the annulus so the bore stays open while the flange closes watertight, verified by `judge` + 14-direction `lookChange`). Eliminated O(N²) bottlenecks on parts with hundreds/thousands of rims (`u9221` class): AABB-culled and ascending-index `capLoops` ring nesting, precomputed `ownByRoot` and `sliver` grouped by loop vertex count in `settleCaps`, and sorted `min[0]` binary-search sweep for slanted tube ring pairing. Verified with `tests/ldraw.test.ts` (17/17, including 800-rim speed test and 6 mm radial wheel flange test), `tests/ldraw-licences.test.ts` (7/7), and `tests/model-library-ldraw.test.ts` (3/3).
- **P41 (P21 follow-up) completed — `cad_ask_user` picks for points and sketches, and variants given as CAD Scripts** (`packages/core/src/agent-ask.ts`, `packages/core/src/locales/de-agent-ask.ts`, `packages/editor/src/agent-ask-panel.ts`, `packages/editor/src/index.ts`, `packages/editor/src/style.ts`, `apps/mcp/host.mjs`, `tests/agent-ask.test.ts`, `tests/browser/agent-ask.spec.ts`, `docs/MCP.md`):
  Extended `cad_ask_user` `pick` with `points` (continuous 3D point picking on body surfaces or the workplane via `viewport.pickPoint` / `viewport.pickDraftPoint`, with a Clear button) and `sketch` (44 px sketch toggle buttons in the pick card), and extended `variants` to accept CAD Script `script` (optionally updating an existing `objectId` or adding a new coded body) alongside terminal `commands`. Verified with `tests/agent-ask.test.ts` (4/4), `tests/mcp-live.test.ts` (8/8), `node scripts/check-i18n.mjs` (7,070 German messages), `npm run build`, and `tests/browser/agent-ask.spec.ts` on `chromium` and `ipad` (2/2 in 29.1 s).
- **P36b completed & `@crispcad/exact-kernel` 0.1.18 adopted — STEP to features defeaturing of 3-corner and curved-edge fillets** (`packages/exact/package.json`, `package-lock.json`, `packages/exact/src/step-features.ts`, `tests/step-features.test.ts`, `docs/STEP-FEATURES.md`, `docs/PLAN.md`):
  Released `@crispcad/exact-kernel@0.1.18` in `CrispStrobe/crispcad-kernel-lab` (`d716375c5`, tag `exact-kernel-v0.1.18`) exposing `removeFillets(solid, faces?, { partial? })` and `removeFaces(solid, faces, { partial? })` on top of the already-compiled SMLib WASM (`a90e1127...`, 119/119 provenance-verified files, 220/220 kernel-lab tests). Upgraded CrispCAD to `0.1.18` and wired `defeatureFillets` + `defeaturedFilletNodes` as pass 2b in `packages/exact/src/step-features.ts`, recognising 3-corner fillet patches (12-edge filleted box) and curved-edge rolling-ball / torus rim fillets (filleted cylinder) back to parametric `filletN_r` `exact-feature` nodes (both straight and circular stable edge references). Verified with `tests/step-features.test.ts` (11/11, 0 leftover faces and `< 1e-6 mm³` mismatch on 3-corner box and filleted cylinder), `tests/freecad-import.test.ts`, and `node scripts/check-i18n.mjs` (7,062 German messages).
- **P12d slice 2 completed — freeform modelling: start from selection, reach slider, curvature display, cage visibility toggle** (`packages/core/src/freeform-cage.ts`, `packages/core/src/locales/de-freeform.ts`, `packages/editor/src/tool-preview.ts`, `packages/editor/src/viewport-tool-preview.ts`, `packages/editor/src/freeform-prototype.ts`, `packages/editor/src/index.ts`, `tests/freeform-prototype.test.ts`, `tests/browser/freeform-prototype.spec.ts`):
  Added `cageFromBounds` (*From selection* button fitting a crisp box or flat sheet cage around the selected body's world bounds), `moveCagePointsWithReach` (*Reach* 0–3 ring soft-selection cosine falloff, wrapping across closed tubes and respecting mirror), `cageCurvatureColors` (*Curvature* toggle rendering discrete umbrella-Laplacian mean curvature via per-vertex RGB colours on the Three.js preview mesh), and *Show cage* toggle (no new document version). Verified with `tests/freeform-prototype.test.ts` (13/13), `node scripts/check-i18n.mjs` (7,062 German messages), `npm run build`, and `tests/browser/freeform-prototype.spec.ts` (`P12d slice 2`) on `chromium` and `ipad` (2/2 in 21.0 s). Only the kernel-lab exact mitred creased-sheet offset remains in `PLAN.md`.
- **P41 (P34 & P16 follow-ups) completed — parameter sweep checks hole requirements on the exact body; large-model (>400,000 triangles) agent preview browser test** (`packages/core/src/parameter-sweep.ts`, `packages/core/src/command-registry.ts`, `packages/editor/src/terminal-controller.ts`, `packages/editor/src/index.ts`, `apps/mcp/host.mjs`, `tests/requirements.test.ts`, `tests/browser/agent-review.spec.ts`):
  Wired optional `exact` host into `runParameterSweep` and `runParameterSweepCommand` (passed from command registry, terminal controller, sweep panel, and MCP `cad_parameter_sweep`) so hole requirements are measured on the exact body during sweeps instead of staying unchecked (`tests/requirements.test.ts` 7/7, `tests/sweep-diff.test.ts` 9/9). Added the >400,000-triangle large-model on-demand preview browser test (`Build the preview` → `Built. Look at it` → `Apply`) in `tests/browser/agent-review.spec.ts` and verified on both `chromium` and `ipad` (2/2 in 24.3 s).
- **P0 & P3 completed — full vitest + full browser pass on `6c889f35` and stale browser spec fixes** (`tests/browser/exact-kernel.spec.ts`, `tests/browser/model-library-adafruit.spec.ts`, `tests/browser/model-library-flag.spec.ts`, `tests/browser/model-library-ldraw.spec.ts`, `tests/browser/model-library-sign03.spec.ts`):
  Ran both full suites on commit `6c889f35`:
  - Full `vitest --maxWorkers=2`: **338/338 files passed** (3,184 passed, 6 expected fail, 1 skipped, 0 failed, 9m19s), including `tests/assembly-drawing.test.ts` (closing P3).
  - Full Playwright `chromium` + `ipad` (`CI=1`, `--workers=2`): **1,013 passed, 32 skipped, 17 failed** (2.9h), including `tests/browser/drawing-dimension-sets.spec.ts` on both `chromium` and `ipad` (closing P3).
  - Of the 17 browser failures: 2 are the known P37 failure (`print-joints.spec.ts:60`, both projects, tracked under P37); 4 were stale UI-cleanup text assertions (`exact-kernel.spec.ts:30` and `model-library-adafruit.spec.ts:6`, both projects) — fixed and verified passing; 3 were `img.complete` decode races after `toBeVisible()` on `ipad` (`model-library-{flag,ldraw,sign03}.spec.ts`) — fixed with `expect.poll` and verified passing (4/4 in 27.5s); 6 were load timeouts (`model-source`, `shape-quality-workspace`, `surface-placement`, `workbench` during an external load spike to 90.9) — all 6 passed when rerun alone (`--workers=1`); 2 were 900 s load timeouts on `model-library-ldraw-batch.spec.ts` (still steadily qualifying parts at timeout under load 90.9).
- **P36b CrispCAD-side completed — STEP to features: parametric drill points & countersinks, bosses and pockets along a second direction** (`packages/exact/src/step-features.ts`, `packages/core/src/locales/de-step-features.ts`, `tests/step-features.test.ts`, `docs/STEP-FEATURES.md`):
  Rebuilt drilled blind holes (bore + conical drill point) and countersunk holes (mouth cone + bore) as parametric CrispCAD `extrusion` + `revolution` cutters driven by `holeN_d`, `holeN_depth`, `holeN_tip_angle`, `holeN_cs_d`, and `holeN_cs_angle` via `parametric.bindings` (no new document version; also fixed cone end-radius reading when a Boolean writes a B-spline circle edge); added `findSideFeatures` to recognise and peel/fill prismatic bosses and pockets along directions perpendicular to the primary extrusion axis, verified by exact `compareSolids` and rebuilt with `bossN_height` / `pocketN_depth` parameters. Verified with `tests/step-features.test.ts` (10/10, 0 leftover faces and `< 1e-6 mm³` mismatch on drilled, 82° countersunk, and two-direction boss+pocket parts) and `node scripts/check-i18n.mjs` (7,057 German messages). Remaining kernel-lab `removeFillets` item stays in `PLAN.md`.
- **P26b CrispCAD-side completed — FreeCAD import: `App::Link`, datum plane offsets & fixed-attachment reporting, per-face colour reporting** (`packages/geometry/src/freecad/document.ts`, `packages/geometry/src/freecad/plan.ts`, `packages/geometry/src/freecad/index.ts`, `packages/exact/src/freecad-import.ts`, `packages/core/src/locales/de-freecad-import.ts`, `docs/FREECAD-IMPORT.md`):
  Added local single-body `App::Link` import as CrispCAD linked `instance` nodes (respecting `LinkTransform`, `App::Part` container placements, and stored-shape vs primitive vs replayed local frames) with named refusals for external, array, scaled, sub-element, and missing-target links; added `PartDesign::Plane` datum support with parametric `AttachmentOffset.Base.z` / `Placement.Base.z` binding plus named reporting when a sketch on a side face or fixed datum stays where FreeCAD placed it; and added per-face colour detection (`ShapeAppearance` `MaterialList` in 1.0+ and `DiffuseColor` `ColorList` in 0.21) reporting bodies with >1 face colour by name while keeping the first colour. Verified with `tests/freecad-reader.test.ts` (23/23), `tests/freecad-import.test.ts` (22/22), and `node scripts/check-i18n.mjs` (7,050 German messages). Remaining kernel-lab `.brep` healer items stay in `PLAN.md`.
- **P12d slice 1 completed — freeform modelling: crisp box default, non-overlapping Size handle, optional combined manipulator, saved cage (document version 77)** (`packages/core/src/document-version.ts`, `packages/core/src/document.ts`, `packages/core/src/freeform-cage.ts`, `packages/core/src/exact-body.ts`, `packages/core/src/session.ts`, `packages/core/src/locales/de-freeform.ts`, `packages/editor/src/freeform-prototype.ts`, `packages/editor/src/index.ts`, `scripts/verify-brickwright.mjs`, `docs/PARAMETRIC-MODEL.md`):
  Implemented all four owner-approved P12d slice 1 items: crisp box starter (`boxCage(..., { crisp: true })` with creased corners `[0, 2, 4, 6]`, smoothable per edge in one tap via *Make smooth*), non-overlapping *Size* handle (`bestSizeCorner` chooses the ring corner furthest in screen pixels from X/Y/Z arrow knobs), optional *Combined manipulator* user setting (persisted in `localStorage`, never in model history, switching between separate arrows and a compact combined 3D gizmo), and saved freeform control cage on `exact-body` (`FREEFORM_DOCUMENT_VERSION = 77`, `session.updateExactBody`, and *Edit freeform cage* in the Inspector). Verified with `tests/freeform-prototype.test.ts`, `node scripts/check-i18n.mjs`, `scripts/verify-brickwright.mjs` (versions 41–77), `npm run build`, and `tests/browser/freeform-prototype.spec.ts` on `chromium` (35.8s) and `ipad` (37.9s).
- **P19 completed — change an earlier step (steps of a body, go back to here, insert before)** (`packages/core/src/body-steps.ts`, `packages/core/src/session.ts`, `packages/core/src/exact-commands.ts`, `packages/core/src/command-registry.ts`, `packages/core/src/locales/de-body-steps.ts`, `packages/editor/src/index.ts`, `packages/editor/src/style.ts`, `packages/editor/src/terminal-controller.ts`):
  Added `bodySteps` (walks a body's DAG trunk leaf-to-root as numbered steps with Boolean/multi-input branches indented), `documentAtStep` (view-only rollback, never saved), and `spliceStepBefore` / `session.insertExactFeatureBefore` (no new document version). Wired numbered *Steps · N* with *Go back to here*, greyed *After this point*, and *Back to the end* banner in the editor; added `rollback <step>` / `rollback end` interactive view commands; and added `--before <step>` / `--anyway` with trial-on-copy downstream breakage detection to `fillet`, `chamfer`, `shell`, and `draft`. Verified with `tests/body-steps.test.ts` (4/4), `node scripts/check-i18n.mjs` (7,030 German messages), `npm run build`, and `tests/browser/body-steps.spec.ts` on `chromium` (6.5s) and `ipad` (6.7s).
- **P18 completed — DXF and SVG import as constrained geometry** (`packages/core/src/outline-relations.ts`, `packages/editor/src/import-sketch-svg.ts`, `packages/editor/src/outline-constraint-controls.ts`, `packages/editor/src/dxf-import-controls.ts`, `packages/editor/src/sketch-panel.ts`, `packages/core/src/locales/de-sketch-constraints.ts`):
  Added `inferOutlineConstraints` (infers non-conflicting horizontal, vertical, parallel, perpendicular, equal-length, and concentric-arc constraints verified against `outlineSatisfiesRelations`), `importSketchSvg` (parses closed SVG outlines into XY mm with duplicate/collinear simplification), and an opt-in *Infer geometric constraints* toggle + *Choose SVG file* picker in the sketch import panel (`outlineConstraints.load` populates the panel directly on import). Verified with `tests/outline-constraints.test.ts` (3/3), `node scripts/check-i18n.mjs` (7,014 German messages), `npm run build`, and `tests/browser/outline-constraints.spec.ts` on `chromium` (8.5s) and `ipad` (13.6s).
- **P18 slice 1 completed — extended sketch constraints: angle, concentric, midpoint, symmetric, equal (document version 76)** (`tools/sketch-constraints/solver.dart`, `packages/editor/assets/sketch-constraints.dart.js`, `packages/core/src/document-version.ts`, `packages/core/src/document.ts`, `packages/core/src/outline-relations.ts`, `packages/core/src/features.ts`, `packages/core/src/session.ts`, `packages/core/src/constraint-commands.ts`, `packages/core/src/command-registry.ts`, `packages/core/src/locales/de-sketch-constraints.ts`, `packages/editor/src/outline-constraint-solve.ts`, `packages/editor/src/outline-constraint-controls.ts`, `packages/editor/src/terminal-controller.ts`, `scripts/verify-brickwright.mjs`, `docs/PARAMETRIC-MODEL.md`):
  Added `angle` (0.01–179.99°, supporting parameter expressions), `concentric` (two curved/arc segments sharing a center), `midpoint` (vertex at segment midpoint), and `symmetric` (two vertices mirrored across an axis segment) alongside `equal` in the `dart_csp` solver (rebuilt with Dart 3.13.7), document schema & validation (gated at document version 76), sketch panel UI, and a new `constraint add|list|remove|clear` command. Verified with `tests/outline-constraints.test.ts` (2/2), `node scripts/check-i18n.mjs` (7,006 German messages), `scripts/verify-brickwright.mjs` (versions 41–76), `npm run build`, and `tests/browser/outline-constraints.spec.ts` (P18) on `chromium` and `ipad` (2/2).
- **P12b2 completed — surfaces second slice (document version 75)** (`packages/core/src/document-version.ts`,
  `packages/core/src/document.ts`, `packages/core/src/surfaces.ts`, `packages/core/src/exact-feature.ts`,
  `packages/core/src/session.ts`, `packages/core/src/deletion-impact.ts`, `packages/core/src/surface-commands.ts`,
  `packages/core/src/locales/de-surfaces.ts`, `packages/exact/src/surfaces.ts`, `packages/editor/src/tool-session.ts`,
  `packages/editor/src/surface-tools.ts`, `packages/editor/src/sheet-bar.ts`, `packages/editor/src/editor-menu.ts`,
  `packages/editor/src/index.ts`, `scripts/verify-brickwright.mjs`, `docs/PARAMETRIC-MODEL.md`):
  Added sheet-to-sheet fillet (`operation: 'sheet-fillet'`, `surface fillet <radius> ["sheetA" "sheetB"]`, automatic
  normal-side selection, *Fillet sheets* on the sheet bar and Exact menu) and trimming a sheet by a solid (`operation: 'trim'`,
  `surface trim ["sheet"] --with "solid" [--keep outside|inside]`, *Trim sheet* on the sheet bar and Exact menu), gated at
  document version 75; added two-body `surface between "bodyA" edge <a> "bodyB" edge <b>` (command and GUI via
  `combineBodyParts`); added `editSurfaceTool` (*Change distance* on the sheet bar and inspector) to change an `along`
  surface's distance by its 3D arrow afterwards; added `surfacePointsTool` (*Surface from points* in the Exact menu) to pick
  points and curves directly in the 3D view (`between`, `along`, `fill`). Verified with `tests/surfaces.test.ts` (16/16),
  `node scripts/check-i18n.mjs` (6978 German messages), `scripts/verify-brickwright.mjs` (versions 41–75), `npm run build`,
  and `tests/browser/surfaces.spec.ts` (P12b2) on `chromium` and `ipad` (2/2).

## 2026-12-16

- **P12c2 completed — sheet metal leftovers** (`packages/exact/src/bend-order.ts`, `docs/PARAMETRIC-MODEL.md`):
  Added straight press-brake punch clearance checks along each bend's inside normal in `checkBendOrder` (detecting
  overhanging return-lip punch collisions and automatically reordering to a punch-clear sequence, while noting gooseneck
  punches and operator holding as unmodelled); recorded the kernel refusal reason for round corner reliefs and the
  unspecified gap-definition difference for the other app's corner volume (20069.492 vs our exact 20088.566 mm³, matching
  flat 126.524 mm) in `docs/PARAMETRIC-MODEL.md`. Verified with `tests/sheet-metal-finish.test.ts` (including new press-brake
  punch reordering test).
- **P35b completed — building instructions follow-ups (document version 74)** (`packages/core/src/document-version.ts`,
  `packages/core/src/document.ts`, `packages/core/src/instructions.ts`, `packages/core/src/session.ts`,
  `packages/geometry/src/ldraw/parse.ts`, `packages/geometry/src/ldraw/import.ts`, `packages/geometry/src/instructions/pdf.ts`,
  `packages/geometry/src/instructions/raster.ts`, `packages/geometry/src/instructions/booklet.ts`,
  `packages/editor/src/instructions-panel.ts`, `apps/mcp/host.mjs`, `apps/cli/crispcad.mjs`,
  `scripts/verify-brickwright.mjs`):
  Added per-step viewing directions (`BuildStep.view`, document version 74) from LDraw `0 ROTSTEP` (`REL`/`ABS`/`ADD`/`END`)
  and `steps view <n> …`, with a `Turned` badge on rotated steps and live dialog preview; 2-up compact pages
  (`stepsPerPage: 1 | 2 | 'auto'`, CLI `--per-page`, editor selector); orange placement arrows pointing onto new parts
  (`projectToImage` + `PdfPage.arrow`) and framed sub-assembly callout cards with picture and copy count beside the step;
  raised MCP/CLI editable model limit from 1 MiB to `MAX_DOCUMENT_BYTES` (16 MiB); preserved LDraw `instructions.parts`
  for hand-inserted single library parts. Verified with `tests/instructions.test.ts` (12/12), `node scripts/check-i18n.mjs`,
  `scripts/verify-brickwright.mjs` (versions 41–74), visually inspected a 5-page 2-up/rotated/arrowed booklet PDF, and
  `tests/browser/instructions.spec.ts` on `chromium` and `ipad` (2/2).
- **P13b completed — script numbers from the view: point lists, profiles, repeat copy 0, design parameters, hidden bores, small steps** (`packages/core/src/code-numbers.ts`, `packages/core/src/code-number-commands.ts`, `packages/core/src/session.ts`, `packages/core/src/locales/de-script-numbers.ts`, `packages/editor/src/script-number-tool.ts`, `packages/editor/src/tool-handle.ts`):
  Point lists (`extrude`, `revolve`, `polyhedron`, `loft`, `polygon2d`) and profile numbers (`circle2d`, `rectangle2d`,
  `move2d`, `rotate2d`, `offset2d`, `text2d`, `spurGear2d`) now expose per-point/profile arguments and arrows via
  `scriptNumberMotions`; `repeat` spacing on copy 0 places its arrow on copy 1; script parameters driven by a single
  plain-literal design parameter map to `kind: 'design-parameter'` (`site: 'param:<name>'`) and update `doc.parametric` in
  one Undo step (refusing multi-parameter/formula expressions by name); hidden bores offer multiple rim candidates around
  both ends so `tool-handle.ts` picks a visible spot; `handleStep` uses finer steps for small values (< 2 mm drag / < 1 mm
  nudge). Verified with `tests/code-numbers.test.ts` (16/16), `tests/mcp-script-number.test.ts`, `node scripts/check-i18n.mjs`,
  and `tests/browser/script-number.spec.ts` (P13b) on `chromium` and `ipad` (2/2).
- **P25b completed — snapping for tool arrows and sloped faces** (`packages/core/src/point-snap.ts`,
  `packages/editor/src/move-snap.ts`, `packages/editor/src/tool-handle.ts`, `packages/editor/src/surface-placement.ts`,
  `packages/editor/src/viewport.ts`, `packages/editor/src/style.ts`):
  `snapAlongAxis` projects 3D body corners/middles and the origin onto a tool arrow's line and delegates to `snapPoint`,
  showing a `.tool-handle-snap` label (`data-snap`) and 3D guide line while pulling length arrows (respecting Shift-fine and
  Alt/Snap-off). Moving a body across any non-level face extracts the face's clean boundary polygon (`coplanarFaceBoundary`)
  in the face's local frame (`placementFrame`) and snaps with `snapPoint` (corners, side middles, middle, edges, memory,
  guides and `.move-snap-label`), fixing `bodyBox` to read untransformed `meshBounds.read(mesh)`. Verified with
  `tests/point-snap.test.ts` (6/6), `node scripts/check-i18n.mjs`, and `tests/browser/move-snap.spec.ts` on `chromium` and
  `ipad` (6/6).
- **P39 completed — blocking edge named when changing an existing feature** (`packages/editor/src/exact-feature-tools.ts`):
  `single()` is now provided when editing an existing fillet, chamfer or draft (`edit: {node}`), reusing `run()` so `tool-session.ts`
  names the edge/face that stands in the way and offers *Leave out* when no size fits. Verified with `tests/tool-session.test.ts` (6/6).
- **P39 slice 3, Mirror and Pattern on the tool base** (`packages/editor/src/mirror-tool.ts`, `packages/editor/src/pattern-tool.ts`):
  Mirror body / Edit mirror and Pattern body / Edit pattern moved off modal windows onto `tool-session.ts` — no modelling tool
  opens a window anymore. Mirror has a plane-offset arrow and translucent mirror-plane preview; Pattern has a spacing (linear) or
  sweep-angle (circular) arrow, live wireframe instance previews, and preserves values when switching Linear ↔ Circular; both
  commit as one Undo step. Verified with `tests/browser/mirror.spec.ts`, `tests/browser/pattern.spec.ts` and
  `tests/browser/command-palette.spec.ts` on `chromium` and `ipad`.
- **P39 slice 2, Split body on the tool base** (`packages/editor/src/split-tool.ts`): Split body and Edit split moved off the
  modal window onto `tool-session.ts`. Pull the arrow along the normal or type an offset/formula, tap any flat face in the view
  to align the plane to it, see the translucent cutting plane live while dragging and the real split on release, choose Keep
  (both / + / −), one Undo step. Verified with `tests/browser/phase-6-5-tools.spec.ts` on `chromium` and `ipad` (2/2).
- **P39 slice 1, Standard hole on the tool base** (`packages/editor/src/hole-tool.ts`): Standard hole moved off the modal window
  onto `tool-session.ts`. Offered in the face bar (*Hole*), from the menu/palette (*Standard hole*), and when editing an existing
  hole (*Edit standard hole*). Tap a flat face to place the hole and read wall thickness, pull the depth arrow or type depth, choose
  hole type and metric thread, live cylinder + counterbore/countersink preview while dragging and real Boolean result on release,
  one Undo step. Verified with `tests/browser/hole-fastening.spec.ts` (palette + face tap + fasten + standard part, and face bar +
  keyboard depth + Enter apply) and `tests/browser/modelling-selection.spec.ts` on `chromium` and `ipad`.
- **iPad top bar overlap**: `.toolbar` (`packages/editor/src/style.ts`) now uses `overflow-x: auto` at all widths; sticky
  `.toolbar-undo`/`.toolbar-redo` use `var(--cad-header, #14212b)` (fixing the undefined `--cad-header` mask), keep `opacity: 1`
  when `:disabled` while dimming only the `svg`, and align `right: 37px` (>1100 px) / `32px` (≤1100 px) so scrolled icons never
  bleed through behind them. Verified visually and with `tests/browser/usability.spec.ts` on `chromium` and `ipad`.
- **P15c, edge rules through kernel-aware edits**: `edgeGroupChangedOn` (`packages/core/src/edge-group-rule.ts`) lets
  `editExactFeatureWithKernel`, `runScriptNumberCommand`, `removeExactFeatureWithKernel` and `runSurfaceCommand` (edit) commit
  their own change and leave downstream edge-group features stale when an edge-group count changes, returning the rule question
  in command output and triggering the editor's plain-words question (`autoRecomputeRevision` in `packages/editor/src/index.ts`).
  Also fixed `exactFeatureKey` (`packages/core/src/exact-feature.ts`) to hash `sketchId` for upstream face-sketch exact features
  so downstream features are marked stale when a face sketch changes. Verified with `tests/edge-group-rule.test.ts` (5/5),
  `tests/face-sketch.test.ts` (10/10), and `tests/browser/edge-group-rule.spec.ts` on `chromium` and `ipad` (4/4).
- **P0 non-P37 browser failures and Mac smoke test step 8** (`a0dc2f40`): fixed Shift fine-drag snap radius in
  `packages/editor/src/viewport.ts` (`snapMove` scales its tolerance by 0.1 when `gizmo.isFine()`), confirmed the P17 delete
  question in `commands.spec.ts:3`, `drawing-sheet.spec.ts:9` and `apps/macos/Main.swift` smoke step 8, updated
  `modelling-selection.spec.ts:50` & `:64` for the expanded face action bar, and raised `shape-quality-workspace.spec.ts:9`
  timeout to 90 s; verified all on `chromium` and `ipad` (plus `reduction-taper.spec.ts:14` and `browser.spec.ts:4`).

## 2026-12-15 (night): UI cleanup after the owner tested the Mac app

Rules now in [UX-MODELLING-TOOLS.md](UX-MODELLING-TOOLS.md#panels-and-buttons-owner-2026-12-15) (10 to 13).
- **Icons for standard actions**: `iconButton` (`packages/editor/src/icons.ts`, new line icons Close, Add, Remove, Printer); every
  written-out Close/Add/Remove/Delete/Edit button in the editor's panels, dialogs and bars is ×, +, −, bin or pencil with the words
  as tooltip and accessible name (44 px). Dialog footers' *Close* moved to a × in the header.
- **No walls of text**: explanatory paragraphs cut to one line or moved into tooltips.
- **Test pieces in the shape library** (`test-pieces.ts`): one card per fit and joint play in the category *Test pieces*, made around
  the active printer profile's value.
- **Printer, its own panel** beside Parameters (bar button, menu Drawings and checks › Printer and fits…; no longer under
  Properties): profile with + and bin, the fits as a table (value, a hollow dot for "Not measured yet", *Best size* per fit from
  the test piece in the model). No "hole"/"peg"/"assumed" per row, no *Print a test piece* button.

## 2026-12-15 (night): Brick names
- **Brick names for our own things** (owner's rule, 2026-12-15; document version 73). The printer fits are `brick-stud` "Brick stud",
  `brick-socket` "Brick socket" and `brick-pin` "Brick pin hole"; the former ids and names (`lego-stud`, `lego-socket`, `technic-pin`,
  "LEGO stud", "LEGO socket", "Technic pin" and the German ones) are read forever in profiles, holes, scripts and commands
  (tests/printer-fits.test.ts, tests/code-numbers.test.ts). New ids need version 73; a verify-brickwright case covers it. The first
  steps guide is "A holder for brick plates" (`brick-holder`; the stored `lego-holder` still resumes). The example is
  `examples/uno-r3-brick-case/` ("Arduino UNO R3 brick case"). One trademark notice in README, the NOTICE files, About, the LDraw
  credits and the building-instructions booklet: "LEGO® and Technic are trademarks of the LEGO Group, which does not sponsor,
  authorize or endorse this project."

## 2026-12-15 (evening)

- **P15 part two, edge groups kept as a rule** (document version 72; `packages/core/src/edge-group-rule.ts`): a fillet or chamfer
  keeps "along the line", "same size" or "around a face" when its edges are exactly the group's; rebuilt by the rule; another
  count asks beside the model (*Take all 5* / *Keep the 4 chosen*), command `edge-group … take|keep`, `fillet|chamfer … group …`.
  Unit tests (tests/edge-group-rule.test.ts), verify-brickwright v72, browser spec edge-group-rule on chromium and ipad (passed
  locally, own preview server, load ~170). Started from the draft on `wip/browser-specs` (branch deleted).
- **P18 first steps**: the shipped outline solver measured (32 points / 48 relations refused before solving, contradictions take
  ~2 s to refuse, 60–740 ms per solve from 8 points; experiments/constraints/limits); the worker now says why it refuses and which
  relations do not hold together, shown in the editor (tests/outline-constraints.test.ts).
- **P19 design** written: [CHANGE-EARLIER-STEP.md](CHANGE-EARLIER-STEP.md); waits for the owner.
- **P0, browser suite on f34bb34b**: see [TEST-RUNS.md](TEST-RUNS.md#full-browser-suite-on-f34bb34b-2026-12-15).

- **P1, BrickWright pin 0551414**: PR #2786 merged as dc956cffd6 after a full run (54 jobs green; unit 6/8 and browser (heavy), both unrelated to CAD, green on rerun). BrickWright now reads document versions up to 59 and the Model source fix.

## 2026-12-15

### Summary (all on CrispCAD `main` unless marked)

- **P12d freeform prototype** (menu Exact › *Freeform (Prototype)*): a cage over a bicubic B-spline surface, exact solid on
  release, crease, loops, mirror, Add to model; walkthrough on chromium and ipad; waits for the owner's answers
  ([FREEFORM.md](FREEFORM.md)).
- **P23a guard and kernel 0.1.15** (115fe21, 05fbb87): no exact result that contradicts the mesh kernel leaves the app.
- **P12.0 tool base** (a154f9b and following): select first, arrow with a number, panel or sheet, preview, exact result.
- **P12a sheet metal basics** (8bd1e9b, 75299d6, 6b3e3fb) and **P12c complete** (6b7c5bf, 38b1d02, f9cdb0c, 0cb72d8a): base,
  flange, cut-out tool, overlaps red, hems (single, double, rolled, teardrop), 180° folds, partial flanges with reliefs, corner
  reliefs from the bend-line crossing, a bend order called one only when checked, bend table on the drawing.
- **P12b surfaces** (2a59bb9, 52e27ba): sheets from points, curves, edges; thicken, join, close, cut with a sheet; P23a self-checks
  for sheets.
- **P14 sketch on a face, P40 sketch in the view, P25 snapping** (bb91744, ba1790b, b61ac61, fda12d8): draw on a face with handles
  or typed distances from all four edges; past the edge is hatched and named; snapping remembers points, crossings, extensions,
  parallels, also for moving bodies.
- **P13 numbers in scripts from the view** (4ee266f, f5654663): tap a face of a script body, drag the number that made it;
  parameters and printer fits change at their source.
- **P17 delete warning, P22 other apps' names, P24 agents cannot lose parts, P34 requirements** (006b8f6, 6a504a8, 359750b,
  bae2a9b, 7ac36a6): requirements per axis, volume, mass, clearance (also one direction), hole by face, parameter.
- **P16 agent preview, P20 first steps, P21 agents ask by pointing** (8cd41b9, a8a41ab, 9f96649).
- **P27 mesh repair, P29 ready to print, P38 filament estimate** (d3bd391, 4292982, f52391d): weight within −6 %…+7 % of Bambu
  Studio for ten parts, time −11 %…+38 %.
- **P28 fits per printer** (a059691): profiles with measured or assumed values; A1 PLA values measured 2026-12-14 (stud 4.9,
  socket 5.1, brick pin bore 5.1); the UNO case takes its fits from the profile.
- **P37 printed joints** (32b633a8, version 71): snap fit, twist lock, print-in-place hinge, dovetail, each with checks. Built,
  not done: waiting for test prints (open task P37 in PLAN.md).
- **P35 building instructions** (b03db37, 11f5929, a1b534f): LDraw steps and sub-models, steps by hand, booklet PDF with parts
  pages and credits. Samples in `/Volumes/PortableSSD/agent-work/crispcad/p35-booklets/`.
- **P26 FreeCAD import** (kernel 0.1.17): bodies, names, colours, parameters; Pad/Pocket/Fillet/Chamfer replayed and kept only
  where they match the stored shape; 28 of 29 real files.
- **P36 STEP to features** (1dd3e625): a STEP part read back into base outline, bosses, pockets, cut-outs, holes, fillets and
  chamfers with parameters, kept only where the rebuilt part is the imported solid; 6 of 20 readable real files entirely, 9 in part.
- **Browser spec fix** (6ba18a4c): two editor specs used a bare `canvas` locator.
- **UNO R3 case** (e217fc7): stud 4.9, sockets and pins 5.1 as measured on the A1.
- **Kernel lab**: `@crispcad/exact-kernel` 0.1.15 (USD BRep 1.0.2 with our patches rebased), 0.1.16 and 0.1.17 (`importBrepBodies`
  for FreeCAD `.brep` shapes).
- **BrickWright**: #2790 to #2795 repaired the red browser gates of `main` (four faults in the app, two in the gates; combined run
  on #2789, 49414801888, confirmed them); #2796 fixed a board chosen in Code within about a second of loading an example with a
  circuit being dropped silently. #2789 merged (91a2907b31).

Test state: full vitest on aaadd5d: 3029 pass, 0 fail (Mac, load ~12). Later commits: full vitest on Colab per task, failures only
timeouts that pass alone. Pin candidate 0551414: full vitest 2884 pass at load ~200, the 35 timeouts all pass when rerun at low
load; browser 958 tests, 925 pass, 32 skipped, 1 fixed (on the P12.0 tool base; vitest 2878 pass on 18c1786).

### P23a. Guard against wrong exact results (115fe21)

Kernel 0.1.14 joined a pipe elbow with a ball of the same radius, a flange and a body into a "valid" result of 22,094,535 mm³ and 2
solids; without the ball (which can only add material) it is 24,273,674 mm³ and 1 solid, so at least 9 % was missing. Every exact
result that is exported, shown as a measure or built on is now compared with the mesh kernel's (volume, box, number of solids) within
what faceting explains, and refused by name otherwise: [how it works and what it can miss](PRECISION-AND-WORKSPACE.md#every-exact-result-is-checked).
Of 717 scripts and 2,402 catalog models only the dome is newly refused. Cost: 1.1 s on 3.8 s for building the UNO case's base exactly;
repeated requests reuse the check.

### P23. Kernel on USD BRep 1.0.2: `@crispcad/exact-kernel` 0.1.15

Lab `develop` dc1b37d3, release `exact-kernel-v0.1.15`. smlibwasm 0.6.2 built on USD BRep c9c5979 (before 1.0.1/1.0.2).
- Changelog cases as tests (`tests/exact-kernel-base.test.ts`), also run on USD BRep's own 1.0.0 and 1.0.2 (Python package). Right in
  0.1.14 already: crossing cylinder pairs at any angle and seam, mitres, mirrored unions (also lofts and splines), tori and thin discs
  moved and through STEP, inward shells, the closed rim of a rounded open shell, fillets down to 0.001. Wrong in 0.1.14 and repaired by
  1.0.2: three equal cylinders through one point (0 of 20 seam positions right in 1.0.0, 20 of 20 in 1.0.2); a fillet of radius 0.0001
  took 58 s (now under a second). **Not** repaired by 1.0.2: the elbow with a ball in its corner (5.1 % or 98.7 % too small; a ball
  turned about its centre gives the right body; stays refused by P23a); rounded corners that are not square, volume integrated up to
  0.24 % wrong (mostly refused as not closed already); a ball across a pipe's end is still refused by smlibwasm's own check; an
  outline that misses its axis by 0.00001 mm fails to revolve by a quarter turn or more (one that touches it is fine).
- Patches: 29 smlibpy kernel files rebased onto 1.0.2 as diffs in the lab's `kernel-patches/` (estimate beforehand: 24 merge
  cleanly, 5 with 19 conflicts: SmProtoTopology 8, SmOffsetExecutive 5, SmVertex 3, SmFace 2, SmMerge 1). Every time limit and guard
  kept. Dropped because 1.0.2 has them: the whole `SmVertex.cpp` copy, and in parts `SmFace::HasSeamProblem`, the cone's end curves,
  `Imprint` for Brep 1, `CombineProtoEdge`, the ProtoTopology destructor, `GlueCoincidentBrepVertices`, `ResolveOverlappingProtoEdges`,
  `RemoveExcessFaces`. Combined: `SmMerge::ManifoldBoolean`. Two clean merges had to be corrected by hand.
- Provenance: built from source on Linux x86_64, twice, same bytes; no longer the npm module (only the loader and JavaScript are).
- Before and after (`EXACT_KERNEL_VERSION` 0.1.15): 218 documents (107 converted scripts with exact features, 101 catalog models,
  8 saved projects and fixtures, the UNO case), 3,109 bodies, 179 exact features. Volumes, areas, boxes and solids agree within 1e-7;
  all features rebuild; STEP files read back with the same volume (469 list their entities in another order). Four bodies have faces
  with other names where two operands coincide: the honeycomb bracket (2) and the scout rover's electronics carrier (5, in three
  projects); nothing refers to them. All 717 scripts: the same 435 convert, 3,709 bodies the same volume. Commands recorded with
  0.1.14 replay as stale.

### P12.0 – P12c. Tool base, sheet metal, surfaces

- **P12.0 shared tool base** (done 2026-12-14; [UX-MODELLING-TOOLS.md](UX-MODELLING-TOOLS.md)): a second tap chooses edges and faces,
  a bar offers the tools, the tool runs in the view and the side panel. Round, bevel, hollow and tilt (draft) on it, for new and
  existing features, with edge groups (P15 part one); the modal window gone. `remove-feature` in terminal, MCP and CLI.
- **P12a sheet metal, basics** (done 2026-12-14): command [`sheetmetal`](TERMINAL-WORKSPACE.md#sheet-metal), MCP `cad_sheet_metal`
  and `cad_flat_pattern`; Sheet, Flange, Bend and the flat pattern beside the model with linked selection and *For cutting*
  (`sheet-metal-tools.ts`, `sheet-plate-panel.ts`, `flat-pattern-panel.ts`); 16 kernelCAD scripts convert. Owner decision 2026-12-14:
  a flange keeps the outside size by default; "bend starts at the edge" is the other choice, stored per flange. Kernel trial
  2026-12-14: a 100×60×2 plate with two 25 mm flanges (inner radius 3, K 0.44) unfolds to 152.18937949592842 mm, the formula gives
  152.1893794959284; a surface through 7×7 points thickened by 2 mm is one part after 1.6 s. Tests: `tests/sheet-metal*.test.ts`,
  `mcp-sheet-metal`, `kcad-sheet-metal`, `tests/browser/sheet-metal.spec.ts`. Since 2026-12-15 the arrow also turns the flange.
- **P12b surfaces, basics** (2a59bb9, 52e27ba; version 63): command [`surface`](TERMINAL-WORKSPACE.md#surfaces), MCP `cad_surface`;
  `surface` nodes, exact-feature `thicken`, `join`, `split` with `others`; checks for sheets in
  [PRECISION-AND-WORKSPACE.md](PRECISION-AND-WORKSPACE.md#every-exact-result-is-checked). Editor: *Surface* on chosen edges (Between,
  Along, Fill), a bar on sheets with *Thicken*, *Join* (open edges red), *Close*, *Cut with it* (`surface-tools.ts`, `sheet-bar.ts`).
  Measured: a 7 × 7 point dome over 60 × 60 mm thickened by 2 mm is 7402.2612 mm³, watertight and the same after STEP; six faces of
  20 × 10 × 5 join into 1000 mm³, five closed by *Close* too; a 50 × 50 × 30 block split by a dome is 29442.615 + 45557.385 mm³.
  Tests: `tests/surfaces.test.ts`, `mcp-surfaces`, `surface-tools`, `tests/browser/surfaces.spec.ts`.
- **P12c sheet metal, complete** (versions 67, 68, 70): Cut-out tool; overlaps red on the bent part; an ordinary cut through a flat
  part keeps the sheet; a K-factor field for imported bends; hems (single, double, rolled, teardrop; reference values: single, rolled,
  teardrop match the other app's, double is 15884.956 / 78.671, theirs 0.5 mm longer); 180° folds (built by us where the kernel's fold
  is invalid); flanges over part of an edge (`--inset`); reliefs rectangular, round and tear (0.1 mm) beside the bend; flanges on both
  sides of corners wider than 90° with an inset of 0.05 mm or more (a hexagonal tray unfolds); corner reliefs (rectangular, tear;
  round refused, the kernel cannot lay it flat); a bend order named only when checked; the bend table on assembly drawing sheets. The
  other app's corner value: flat 126.524 matches two inward flanges; its volume 20069.492 needs a gap definition we could not
  reconstruct (ours 20088.566). Tests: `tests/sheet-metal-complete.test.ts`, `mcp-sheet-metal`,
  `tests/browser/sheet-metal-complete.spec.ts` (chromium, ipad).

### P13. Change numbers inside a script body from the view (4ee266f, f5654663)

No new document version. Parser: `codeSourceMap`. Core: `packages/core/src/code-numbers.ts` (face → call, the numbers that made a
face, mapping to a literal, a parameter or a constant; refusals with the reason; the guarded edit; reach; the arrow's motion), command
`script-number list|set` (`code-number-commands.ts`), MCP `cad_script_number`, CLI `run … "script-number …"`. Editor:
`script-number-tool.ts` (bar entries such as "Height 20", "Hole Ø 5.1", preview of changed copies, *Number* list, *Show in the
script*); a tap on a face marks its call in the code workspace. Exact features on the body are recomputed in the same Undo step.
Fit-bound numbers change the fit in the active printer profile, else the script's default. Tests: `tests/code-numbers.test.ts`,
`tests/mcp-script-number.test.ts`, `tests/browser/script-number.spec.ts` (plate and UNO base, chromium and ipad).

### P14. Sketch on a face (bb91744, version 62) and P40. Sketch in the view

- P14: rule for the face's frame, data, `face-sketch`, MCP `cad_sketch_on_face`, CLI, STEP, *Sketch here* and *Extrude or cut*;
  SVG, DXF and linked costumes land on a face (`editor.sketchFaceTarget()`, `editor.sketchFaces()`,
  `session.addSketch(profile, {plane: {face}})`, `editor.openSketchExtrusion(id)`). Tests: `tests/face-sketch*.test.ts`,
  `tests/mcp-face-sketch.test.ts`, `tests/browser/face-sketch.spec.ts`.
- P40: drawn in the view (`packages/editor/src/face-sketch-view.ts`) with the face's outline, 0, 0, X and Y, handles (44 px
  targets, one moves the whole outline), typed sizes and distances from all four edges; past the outline hatched and named ("5 mm past
  the lower edge: this makes a notch"); snapping in `packages/core/src/face-snap.ts` (corner, middle of an edge, middle of the face,
  on an edge; a label says which); a split by a cut is reported; the lost-face way out runs in the browser.

### P25. Snapping that remembers (fda12d8)

`packages/core/src/point-snap.ts` (`snapPoint`, one pure function with memory), used while moving bodies on the workplane
(`packages/editor/src/move-snap.ts`; Snap switch, Alt moves freely) and in the in-view sketch on a face. Tests:
`tests/point-snap.test.ts`, `tests/browser/move-snap.spec.ts`.

### P16. See an agent's change before it applies (8cd41b9)

[MCP.md](MCP.md#working-in-the-open-editor): panel with pictures now and after, parts, volume, size and the diff; Apply, Discard with
a reason; "apply at once" switch (browser preference); above 400,000 triangles the preview on request. The tool call waits up to 10
minutes and gets `live.outcome` or the reason. A change that does not build is refused as such. Tests: `tests/agent-review.test.ts`,
`tests/mcp-live.test.ts`, `tests/browser/agent-review.spec.ts` (chromium, ipad, German).

### P17. Name what depends on a part before deleting it (006b8f6)

The delete is tried on a copy and compared, so the sentence names what really goes (features, parts, mates, connectors, tracers,
parameter links, exploded-view steps, requirements; linked instances become copies; drawing sheets that show it). Delete or Cancel
before Delete and Cut, only when more goes; `dependents`, `delete`'s answer, the MCP/CLI refusal.

### P20. First steps inside the app (a8a41ab)

`packages/core/src/first-steps.ts`, `packages/editor/src/first-steps-panel.ts`: File › First steps…, the palette ("tutorial",
"anleitung") and a button on the empty model open three guides (6, 4 and 7 steps: box with a hole, name tag, brick holder).
*Show me* rings the real control; a step is done when the document shows it; × leaves and the guide resumes (browser preference);
offline. Tests: `tests/first-steps.test.ts` (8 sockets of 4.9 mm and the pen pocket measured), `tests/browser/first-steps.spec.ts`
(chromium and ipad). Not yet shown with a real first-time user (open task P20b).

### P21. Agents ask by pointing (9f96649)

[MCP.md](MCP.md#asking-the-user-by-pointing): `cad_get_selection` (the P33 slice: selection as stable names), `cad_ask_user` with
`pick` (bodies, edges or faces, a count, a body) or `variants` (2 or 3 built from terminal commands on copies; the chosen one applies
as one Undo step). Declining carries the user's note. Tests: `tests/agent-ask.test.ts`, `tests/mcp-live.test.ts`,
`tests/browser/agent-ask.spec.ts` (chromium and ipad).

### P22. Tool names of other apps (6a504a8)

`otherAppNames` in `command-registry.ts`, English and German; a whole name ranks the tool first ("Sketch & extrude · push/pull").

### P24. Agents cannot lose parts unnoticed (359750b)

[MCP.md](MCP.md#no-part-is-lost-unnoticed), `tests/mcp-loss-guard.test.ts`: every MCP/CLI change is compared with the model before
it (bodies, volume, separate pieces, the parts a script is built from); a loss not named in `acceptLoss` is refused, a named one
recorded; more loose pieces are a warning; a time limit per command (120 s) stops a call without a change (a P33 idea); answers mark
texts from the model and files as data.

### P36. Read a STEP part back into features (1dd3e625)

`import step <file> features`, MCP `cad_import_step` with `features: true`, CLI `import … --features`, File › Import STEP with
*Recognise features* and the list of what was recognised ([STEP-FEATURES.md](STEP-FEATURES.md); clean room, BSD-3). Base outline,
bosses, pockets, cut-outs, plain, counterbored and rim-chamfered holes, fillets and equal chamfers on straight edges, each with
parameters; one history step; no new document version. The check is the FreeCAD import's (`packages/exact/src/solid-compare.ts`);
where it fails, the rest of the body stays the imported shape (holes filled) with editable holes, or the body comes in as imported,
with the reason and the faces left over. Drill points are found as part of their hole but keep the imported cutter (P36b). Real
files (not committed): FreeCAD-library Mountings and NIST CTC/FTC, 20 readable: 6 entirely as features, 9 in part, 5 as imported;
720 of 2,258 faces rebuilt (table in STEP-FEATURES.md). Tests: full vitest on Colab CPU (09a8b45, the code of this commit): 335 files, 3148 pass, 6 expected fail, 1 skipped;
`tests/browser/step-features.spec.ts`, the three STEP import specs, `editor-menu-exact` and `freecad-import` on chromium and ipad:
11 pass, 1 skipped (a touch-only spec on chromium). Screenshots of the dialog and the list, desktop and iPad:
`/Volumes/PortableSSD/agent-work/crispcad/p36-step-features/`.

### P26. Import FreeCAD files, first slice (exact kernel 0.1.17)

`import freecad`, MCP `cad_import_freecad`, CLI `crispcad import <project> <file.FCStd>`, File › Import FreeCAD file…
([FREECAD-IMPORT.md](FREECAD-IMPORT.md); clean room). PartDesign bodies and shown Part objects become bodies with names and colours
(the P33 idea), Part primitives and their Booleans editable, App::Part as groups, spreadsheet aliases and variable sets as parameters.
Pads, pockets, fillets and equal chamfers replayed and kept only where they match the stored shape; other steps use FreeCAD's shape,
named in the report. Kernel `importBrepBodies` (0.1.16, 0.1.17); own `.brep` topology reader numbers edges as FreeCAD does. Tests:
files from FreeCAD 0.21.2, 1.0.2 and 26.3 (`tests/fixtures/freecad/`), replayed steps match to 1e-15. Real files: 28 of 29 (FreeCAD
examples, FreeCAD-library), 288 bodies.

### P27. Repair a downloaded mesh (d3bd391)

`repair` (terminal, MCP `cad_repair_mesh`, CLI), *Repair mesh* on the bar and in Drawings and checks, a panel with the list and a
preview (`packages/geometry/src/analysis/mesh-repair.ts`, `packages/core/src/mesh-repair.ts`, `packages/editor/src/mesh-tools.ts`).
A mesh file that is not a closed solid imports as a reference. Fixed: near corners, zero-area and doubled triangles, inner walls,
T-junctions, edges with more than two triangles, flipped triangles and shells, openings (flat: any size; curved: up to 5 % of the
surface), loose debris, overlapping shells. Refused by name: large curved openings, one-sided shells, self-crossing surfaces. 82 000
triangles with faults: about 2 s. Tests: `tests/mesh-repair*.test.ts`, `tests/browser/mesh-repair.spec.ts` (chromium, ipad).

### P28. Fits by name, measured per printer (a059691, version 69)

Profiles with name, material, nozzle, date and per-fit measured or assumed values; `param d: mm = 4.9 fit "Brick stud";` and
`hole clearance M3 fit "M3 loose"`; fits Brick stud and 3 mm dowel (pegs), Brick socket, Brick pin hole, M3 loose, 608 bearing press fit
(the brick fits were called "LEGO stud", "LEGO socket" and "Technic pin" until version 73; those names are still read);
`printer` in terminal, MCP, CLI; Printer and fits panel with *Test piece*. The UNO base and lid name their three fits;
`build.mjs --printer generic-pla` builds from the same scripts (base 42420 instead of 42188 mm³). Coupons were corrected on
2026-12-14 to match the part (48 circle sides, not 64).

### P29. Ready to print (4292982)

`packages/core/src/print-prep.ts`, `packages/editor/src/print-tools.ts`, no new document version. `lay-flat` (MCP `cad_lay_flat`,
*Put a face down*, *Put this face down*); `fit-bed` (MCP `cad_fit_bed`, panel *Split to fit the bed…*): evenly spaced cuts as split
nodes, at least two pin holes per joint (one more per 80 mm, at most six), pins as bodies, thin joints named and left to glue;
clearance 0.3 mm on the diameter (from P28's brick pin hole measurement); bed default 220 × 220 × 250 mm. First-layer bevel as an export
option (STL/3MF dialog, MCP `firstLayerBevelMm`, CLI `--first-layer-bevel <mm>`), 45° in 0.1 mm steps.

### P34. Requirements kept in the model (bae2a9b, version 64) and follow-ups (7ac36a6, version 65; 0fd8102)

Size per axis, volume, mass, clearance, hole diameter (exact body), parameter; `require` in terminal, MCP and CLI; edits report them;
sweep cases pass or fail; Requirements list with a red box on the body. Follow-ups: `require clearance A B sideways|along x|y|z
min|max` measured as free travel; `require hole <body> face <name>`; the delete question asked also when it cannot be worked out. UNO
case: 87.8 × 71.8 mm fits 88 × 72; the board rests on the posts (so "at least 0.2 mm between board and base" is broken, which is
right); it moves about 0.2 mm sideways, so the example keeps at least 0.1 and at most board_fit + 0.05 mm.

### P35. Building instructions (b03db37, 11f5929, a1b534f; version 66)

[BUILDING-INSTRUCTIONS.md](BUILDING-INSTRUCTIONS.md): 23 of 32 OMR models have `0 STEP`; all 32 import with steps, sub-models as
sub-assemblies, part numbers and colours. Parts list and BOM grouped by part and colour, open parts counted. `steps`, Assembly ›
Building instructions…, `cad_instructions`, CLI `instructions`; booklets checked for a 25-part car, the 621-part fire truck 5590-1
(German) and the UNO case by hand.

### P37. Joints for printed parts: built (32b633a8, version 71), not done

`packages/core/src/print-joints.ts` (constant-section cantilever, bayonet with L slots, knuckles held by 45° cones, 15° dovetail
flanks), command `joint`, MCP `cad_joint`, CLI, tool *Printed joint* (`packages/editor/src/joint-tool.ts`). A joint is a CAD Script
with two or three code objects. Fits added (assumed): Snap fit play 0.2, Twist lock play 0.25, Print-in-place gap 0.3, Dovetail play
0.15 mm per side. Checks: snap-arm strain ε = 1.5·t·y/L² against an assumed PLA limit of 2 % along and 1 % across the layers, hook and
lug engagement, walls ≥ 1.2 mm, overhangs, bridges (10 mm), hinge gaps, fold range; `crispcad printability` agrees. Coupons (five
plays each, STL and 3MF, README): `/Volumes/PortableSSD/agent-work/crispcad/p37-coupons/`. Tests: `tests/print-joints.test.ts`,
BrickWright case for version 71; full vitest on Colab 3113 of 3114 (a 5 s timeout in `model-library-source-seed` passes alone);
`tests/browser/print-joints.spec.ts`: snap fit passes on chromium.

### P38. Filament and time estimate (f52391d)

`packages/core/src/print-estimate.ts`: `estimate` (MCP `cad_print_estimate`, CLI), panel *Filament and time…*. Layers, walls, skins,
infill; time from paths at effective speeds, at least 6 s per layer, plus a start. Compared with Bambu Studio 02.09.01.70 (A1 0.4,
0.20 mm Standard, PLA Basic, supports off; predicted time, not a real print):

| Part | Solid (g) | Estimate (g) | Slicer (g) | Weight error | Estimate (min) | Slicer (min) |
|---|---|---|---|---|---|---|
| cube 20 | 10.1 | 3.58 | 3.65 | −1.9 % | 12 | 12 |
| cube 40 | 80.6 | 20.63 | 20.32 | +1.5 % | 29 | 28 |
| cylinder Ø30 × 10 | 8.9 | 3.29 | 3.35 | −1.9 % | 8 | 7 |
| plate 80 × 60 × 3 | 18.1 | 11.32 | 11.57 | −2.2 % | 15 | 15 |
| tower 15 × 15 × 80 | 22.7 | 8.22 | 8.25 | −0.4 % | 42 | 43 |
| open box 60 × 40 × 30 | 19.6 | 17.09 | 18.22 | −6.2 % | 25 | 25 |
| sphere Ø40 | 41.9 | 12.09 | 11.30 | +7.0 % | 22 | 25 |
| L-bracket | 14.2 | 6.94 | 6.86 | +1.2 % | 20 | 21 |
| tube Ø30/24 × 40 | 12.8 | 8.49 | 8.53 | −0.4 % | 22 | 24 |
| washer Ø50/20 × 4 | 8.3 | 4.56 | 4.69 | −2.6 % | 8 | 8 |

Weight has no fitted constant: −6.2 % to +7.0 % is its measured error and the range shown. The four time constants were fitted to
these parts; leave-one-out gives −11 % to +38 % (in-sample −10 % to +9 %). The solid volume is 1.5 to 4 times the printed weight.

## 2026-12-14

### From the UNO R3 chassis session

A design session built an Arduino chassis and logged eight obstacles (CAD-01 to 08); failing models in
`tests/fixtures/uno-chassis/`. Full vitest at 972a862: 2606 pass.
- **CAD-01 non-manifold unions, fixed**: bodies with collapsed vertices are evaluated again with touching union parts welded
  (`weldTouching` in `packages/geometry/src/kernel.ts`), per body, only when it closes the mesh.
- **CAD-02 inspect and export disagree, fixed**: inspection judges the welded mesh; STL/3MF/OBJ exports name bodies that are not
  closed (`meshIssues`, `warning`; status line); the file is still written.
- **CAD-05 hidden unsupported regions, fixed**: listed first, `unsupportedRegions`, `overhangsOmitted`; `allOverhangs` (MCP),
  `--all-overhangs` (CLI).
- **CAD-04 exact drawing over 60 s, fixed** by exact-kernel 0.1.13; `tests/exact-drawing-many-faces.test.ts` holds it under 30 s.
- **CAD-03 dimensions on code bodies, done** (P7, version 57); `examples/uno-r3-brick-case/drawing.txt`.
- **CAD-06 live session, done**: `cad_live_session`, File › Connect to an agent…; edits as single Undo steps, refused when the user
  changed the model meanwhile (`apps/mcp/live.mjs`, `packages/editor/src/live-panel.ts`).
- **CAD-08 shared configuration, done**: `param drive`, Parameters panel (version 56).
- **CAD-07 templates**: `examples/uno-r3-brick-case/`, LDraw parts for LEGO®-compatible bricks; a board-template library waits for a second board.
- **Licences** ([LICENCES.md](LICENCES.md)): any CC licence except -ND, non-commercial confirmation at import and every export,
  `licence` command and dialog (version 56).
- **kernelCAD script workspace** in the editor (command `kcad`); code workspaces no longer hide Apply.
- Fits measured on the owner's Bambu Lab A1 (standard mode, coupons of `examples/uno-r3-brick-case/`), as modelled diameters: stud
  **4.9 mm** (assumed 4.8), socket **5.1 mm** (4.9), brick pin bore **5.1 mm** (5.0); entered in base and lid.

### Finished tasks

- **P0 state**: app code 0f57f95 (version 59): vitest 2725 pass, 1 skipped (290 files); every `chromium` spec file passed over several
  runs on 674e051 to 0f57f95; of `ipad` only the drawing, planetary and printability specs ran.
- **P4 item 1**: the `.lyl` iPad spec passes; the import report is written after the build. Landed earlier in 344fd00
  (`packages/geometry/src/lyl/`, [LYL-IMPORT.md](LYL-IMPORT.md)), clean-room, no new document version.
- **P4b LDraw** (`packages/geometry/src/ldraw/`, [LDRAW.md](LDRAW.md)): model import, library parts as fit references, `.dat` export;
  no new document version. Parts such as 2780 import as closed solids; Check interference can include references; 3MF export carries
  recorded sources ([MODEL-ATTRIBUTION.md](MODEL-ATTRIBUTION.md)); the official `complete.zip` works in editor and CLI. 311 of 319
  shells of the first sample and 740 of 766 of a second one close. Licences of LDraw files and credits of re-imported 3MF
  ([LICENCES.md](LICENCES.md)).
- **P7 edge and curve dimensions on assembly sheets by command** (version 57): `drawing anchors`, `drawing dimension`, MCP
  `cad_drawing_sheet`, also for coded bodies; saved data equals the dialog's byte for byte (`tests/drawing-assembly-dimensions.test.ts`).
  Since version 58 a dimension follows a hole or edge whose call or primitive is certain; sheets without exact edges warn after a
  change; linear dimension text runs along its line (ISO 129-1); hidden lines no longer show beside curved edges
  (`tests/exact-drawing-hidden-gaps.test.ts`).
- **P9 a. Labelled faces and queries** (fc311ac, 67a1a5b; 64 scripts; version 60): `'wall'`, `'rim'`, `'hole1.wall'`, `q`,
  `selectEdges`; a query is answered once and stored as names. `tests/kcad-labels.test.ts`.
- **P9 b. Splines and sections along a rail** (21 scripts): OpenCASCADE's control points; straight rails, mitred, rounded or bent;
  springs, tubes, turned loft sections, lathe axes. Refused: smooth rails, rails away from the origin. `tests/kcad-curves.test.ts`.
  435 of 717 lab scripts convert ([coverage](KERNELCAD-COVERAGE.md)).
- **P9b. Face names that follow the construction** (version 59): [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md);
  `tests/face-names.test.ts`, `tests/face-numbers-old-documents.test.ts`. Known weaker: faces that coincide in a union go to either
  body (kernel); pieces and edges with equal surroundings are told apart by position; a structural edit of the call that made a face
  loses its references (reported).
- **P10**: the kernel lab's quality ratchet is green since 2214c81be.
- **P12.0, P12a**: see 2026-12-15 above. `@crispcad/exact-kernel` 0.1.14 exposed `k.sheetMetal`, `k.sheet` and `draft`.

### Decisions

- The owner approved all proposals from comparing other CAD apps (P13 to P40) and their order. Sources in
  [PARAMETRIC-CAD-STRATEGY.md](PARAMETRIC-CAD-STRATEGY.md#fluidcad).
- "Connect to an agent…" stays in BrickWright's File menu.
- **Considered and left out:** JavaScript as the model (opening a file would run its code); a hub for packages that run code;
  FluidCAD's kernel and feature SDK (OpenCascade, LGPL); a node graph; a push/pull mesh model (would cost exact bodies and names);
  steel frames, welding, plate nesting and milling (InventCraft); plugins that run code.

## 2026-12-10/11

All on CrispCAD `main`.
- **Model library: the kernel lab catalog** (bd56298, 646c0ce, 3d2cc5f): 2,402 CC0 models as editable CAD Script, loaded only on
  "Kernel lab catalog (CC0)"; volumes within 1 % of the lab's build (spheres at 48 segments). `library/kcad-catalog/` (4.5 MB).
- **kernelCAD import on the fly** (bd56298): File › Import kernelCAD script…, `crispcad import`, MCP `cad_import_kcad` /
  `cad_convert_code` with `kcad`; own type stripper, CC0/MIT gate. 5fd5686 fixed a minified-build bug; 3d2cc5f added a guard test.
- **IGES import** (e499b10): clean-room reader, solids as exact bodies, refuses partial imports ([IGES-IMPORT.md](IGES-IMPORT.md)).
- **Mesh formats** (2daac08): OBJ/PLY/3MF import, OBJ (+MTL, ZIP) and coloured 3MF export.
- **Typed edit commands, faces, mass, BOM, MCP/CLI parity** (a285ecb, ecf6b5a, e2d1b65).
- **Drawing sheets by command** (184200d), **Check interference / Measure (mesh)** (cf27112), **Section probe** (71a4a66).
- **Parameter sweep and revision diff** (52b25b0): `sweep`/`diff`, MCP `cad_parameter_sweep`/`cad_diff`, CLI, two dialogs.
- **Ordinate and baseline dimension sets** (7bf2424, version 55; ordinate label spreading ported from kernelCAD, MIT).
- **Layerling `.lyl` import** (344fd00), clean-room.
- **Touch**: 44 px File/Edit menu items and Export buttons (5fd5686).
- **Test debt paid**: library manifests' lockfile hash, German MCP descriptions for every tool (enforced by
  `tests/cli-verbs.test.ts`), model-library spec fixed.

Test state: full vitest 2566 pass, the 10 failures fixed and passing alone (4ee17c7). iPad Playwright: model-library (all 39), kcad
catalog, IGES, mesh formats, drawing sheet, geometry checks, editor menus, sweep-diff pass.

## 2026-11 milestones (from the former ROADMAP.md)

ROADMAP.md was retired on 2026-12-15 (open tasks: [PLAN.md](PLAN.md)); its milestone record follows as it stood. The earlier
plan of 2026-11-24 is [CrispCAD convergence](CRISPCAD-CONVERGENCE.md) (terminal and command layer, the optional exact SMLib
backend, the catalog cross-check). Its possible CrispMesh path is in [CRISPMESH-INTEGRATION.md](CRISPMESH-INTEGRATION.md).
"Next" lines below are the plans of that time, not current tasks.

### Now: a usable standalone CAD workbench

Implemented in the current workbench update: labeled tool groups, a camera-synchronized front/right/top view cube, other principal views, a millimetre baseplate, framing and zoom, perspective/orthographic projection, snap controls, and placing bodies on the workplane. Keep navigation and view preferences outside the CAD document and undo history. Keep the editor embeddable with instance-local events and complete disposal.

The Layerling screenshot supplied by the owner is a visual workflow reference. Implement our own UI and interaction code; do not copy its implementation, assets, or translations. That navigation milestone did not add advanced modeling operations. The sketch-template/extrusion foundation below is now implemented; general sketch constraints, fillets and STEP remain ahead.

### Shared Brickwright editor and simulation

The Brickwright integration now packages the same editor, geometry and simulation
workers used by the standalone app. Host-owned sessions retain undo across mounts;
SB3 sidecars retain the full versioned design. Shared simulation includes worlds,
materials, motors, axle/slider/pivot connections, traces, live interaction and
bounded replay. The native app and host SDK use the same qualified Jolt release.
See [coverage and limits](SIMLAB-PARITY.md).

Keep releases synchronized with `build:brickwright-sdk`, Brickwright's
`sync-cad-sdk.mjs`, and `verify:brickwright-sync`. Host visibility, persistence and
program controls remain in Brickwright. Brick-specific geometry/connectors and
custom-part mechanical qualification are still explicit host responsibilities.
General spring deformation, gear/belt/thread mates, runtime assembly fitting and
hosted collaboration remain separate work. See [integration](INTEGRATION.md).

### Required product direction: UX, parametrics and iterations

The finished editor must meet or exceed the reference's usability and versatility,
with independent implementation and permissively licensed dependencies. See
[UX-AND-PARAMETRIC.md](UX-AND-PARAMETRIC.md) for workflow acceptance, optional
parametric architecture, persistent revision semantics and the remaining work.

Current milestone adds the full category catalog and persistent model iterations.
The next delivered milestone adds a native macOS host and optional named parameters,
unit-aware formulas and primitive/transform bindings, including retained boolean
operands; see [PARAMETERS.md](PARAMETERS.md).
Full parametric sketches/B-rep and complete mechanical/elastic simulation are
separate implementation milestones with explicit qualification requirements.

### Workbench revision after owner inspection

Implemented: a single application row, one Shapes entry, consolidated File/Export,
About and Settings, project library, compact iteration selector, stronger selection
indicators, default Select/drag with V/Escape, and visible numeric transform fields.
Screw/thread/nut and heart recipes are editable and regenerate transactionally;
other catalog generators still need their specific controls. Normal saved `.bcad`
files include history. macOS mirrors the library to a configurable filesystem
folder and refuses file updates that discard or rewrite saved iterations.

### Parametric foundation: implemented 2026-11-13

Document version 3 retains separately identified analytic sketches and versioned
extrusion features, with unit-aware expressions and deterministic dependency
analysis. A shared sketch can drive several extrusions and retained booleans.
The Sketch dialog preflights the whole solid and commits one undoable edit;
reopen, archive history, duplicate, paste and Jolt collision invalidation retain
the definition. Existing version 1/2 projects remain supported.

The concrete schema, headless APIs, reference boundaries and next implementation
order are in [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md). Prioritize headless catalog
features and sketch entity/constraint contracts next, then further solid features,
semantic attachments/mates and incremental recomputation. The current profiles
are rectangle/circle templates, not a freehand constrained sketch editor.

### Parametric CAD strategy and practical modeling workflow

The cross-application comparison, pinned FluidCAD/Solidcraft/Macad3D source reviews,
licensing boundary and implementation order are in
[PARAMETRIC-CAD-STRATEGY.md](PARAMETRIC-CAD-STRATEGY.md). Prioritize constrained
sketches, scoped part inputs, stable outputs and datum-based references over
copying another editor's preset list. Solidcore is an experimental permissive
exact-backend candidate to benchmark; no new kernel has been adopted.

The current library presents 30 essentials by task, including retained parametric
L bracket, mounting plate and spacer templates. The other 22 constructions,
including SBC and QR, are discoverable through Additional shapes or search.
Existing models and factory IDs remain supported. XYZ values are optionally
shown beside the selection and update during transform/direct drags, as do the
inspector values. Preview frames are not history entries; accepted release is one
edit. The preference belongs to the host/view, not the saved CAD definition.

### Code-defined parts and model browser: implemented 2026-11-13

Document v4 retains original CAD Script source and scoped overrides. GUI preview
and accepted edits share the same core compiler/kernel as the headless stdio MCP
server. Full archives retain all iterations. See [Code mode](CODE-MODE.md) and
[MCP](MCP.md) for the supported subset and the headless/live-window boundary.
Next: live host transport with revision guards, reusable parameterized functions,
2D code profiles and constrained sketch integration. An implicit field backend is
an optional research path, inspired only by ImplicitCAD documentation; no AGPL
implementation or new kernel is adopted. Require explicit tolerance and mesh/
collision qualification before such a backend can produce printable bodies.

The model browser now uses compact body rows, collapsible authored boolean inputs,
code parameters, sketch/extrusion inputs, and model parameter/sketch sections when
present. Generated preset internals remain hidden. Preserve selection and keyboard
editing when browsing inputs. Saved iterations remain in the existing selector;
construction dependencies are not a second chronological history. Add constraints,
datums, assemblies and feature suppression/rollback only with their real data
models and editing tools. Do not add empty categories or imply a solver exists.

Browser interaction and staged UX acceptance are in [Model browser](MODEL-BROWSER.md).

[Constraint solving](CONSTRAINTS.md) pins the CAD-modeling-app/dart_csp review,
records executable Dart/JS probes, and specifies the retained entity model and
optional geometric solver extension. This is the next constrained-sketch path,
not a claim that a general sketch solver is already integrated.

The updated [constraint performance](CONSTRAINT-PERFORMANCE.md) probes qualify
current dart_csp geometric sessions in JS/Wasm workers. Production integration
still needs our retained sketch entities, worker adapter and coupled-sketch acceptance. [Localization](LOCALIZATION.md) and
[workbench preferences](WORKBENCH-PREFERENCES.md) record the current English/German,
editable lettering, projected numbers, transformed dimensions and appearance APIs.

### Workspace and library follow-up (2026-11-13)

Delivered compact dismissible menus, independent browser/canvas columns, browser
history footer, Projects in File, adaptive selection actions, Shift/Fine controls,
34 tested original code examples, new-code/sketch workplane placement and expanded
About with offline notices. STL import/export remain mesh workflows.

Next library milestone: per-asset provenance in documents, a validated catalogue
manifest, attributed export sidecars and hash-checked local cache before remote
catalogue insertion. Start with original code examples and CC0 calibration parts;
review native FreeCAD assets and individual Thingi10K grants. Storage and content
licence boundaries are in MODEL-LIBRARY.md. No mass dataset import or new remote
library repository is implied by this plan.

### Shared GUI and source milestone (2026-11-14)

File → Model source now provides a nonmodal projection of the retained model. GUI
actions patch source fields/calls; an accepted source Apply is one normal modeling
transaction with undo and saved history. Source recipes reconstruct generated parts
through the same factory as Properties. Draft conflict checks, semantic merging,
project-contained assets and complete source/history round trips are implemented.
See [the workflow and schema](UNIFIED-DESIGN-SOURCE.md).

Next: integrate constrained sketch entities and the qualified geometric worker
through these same transactions; add feature suppression/rollback and richer
source mapping only with their retained dependency models. Existing source-backed
primitives, sketches, booleans and generators provide the shared foundation.

### Fast construction follow-up (2026-11-14)

Delivered: optional lower-right shapes dock, drag/tap onto highlighted faces,
editable oriented placement previews, fine snapping, safe cancellation, Solid/Hole
cutters and rectangle selection. Existing popup insertion and transform workflows
remain available. See [workflow acceptance](UX-AND-PARAMETRIC.md#fast-construction-workflows-2026-11-14).

Next priorities: previewed alignment, persistent face workplanes, duplicate-repeat,
lock/hide/isolate and direct dimension handles. Keep these contextual and usable
without a keyboard; do not add another permanent ribbon or explanatory text wall.

### Everyday generator retention — 2026-11-15

Twelve additional shape families now retain numeric design recipes shared by
Properties, Model source and MCP. Linked hollow-part dimensions and separate
surface-detail controls are implemented. The catalogue parameter gap is now 27
presets. See [RETAINED-SHAPES.md](RETAINED-SHAPES.md) for the exact scope,
legacy handling and the remaining formula/constraint boundary. Cutting tools and
enclosure parts are next; functional mechanical parts follow with fit and
collision evidence.

### Existing-object surface dragging — 2026-11-15

Existing selections now have default-on surface contact dragging, a magnet/`C`
opt-out, visible face targets and temporary Alt bypass. Relative geometry and
scales are preserved; one release creates one transform/history step. Exact
source-buffer bounds are cached, input is coalesced per frame, and the shape
palette no longer blurs the canvas. See [SURFACE-DRAGGING.md](SURFACE-DRAGGING.md)
for behavior and the limits of the performance evidence.

### Cutting/enclosure generator retention — 2026-11-15

Counterbores, countersinks, rounded ports, screw bosses and ribs now retain their
design inputs across Properties, model source, MCP and revisions. Countersink
seat depth is derived from the angle and displayed live; clearance is diametral.
Edited bores, support ribs and recesses have actual-geometry collision tests.
The remaining shape-parameter gap is 22. Curves/vessels and mechanical parts
remain ahead; this does not add constrained sketches or certified fastener fits.

### Curved/hollow generator retention — 2026-11-15

Six more shapes retain profile and section inputs across GUI, model source, MCP
and saved revisions. Vases use a smooth profile with a separate floor; finishing
washers derive seat depth from their angle. Collision construction handles dense
radial profiles, small tips and compound-sector seams without changing Jolt or
loosening qualification limits. The parameter gap is now 16; bent tubes, lofts,
mechanical constructions and decorative templates remain. See
[CURVED-SHAPES.md](CURVED-SHAPES.md) for formulas and boundaries.

### Retained transition/sliding templates — 2026-11-15

Bent tubes, rectangular-to-round solid/duct transitions and dovetails now retain
their dimensions through GUI, source, MCP and revisions. Section-grid collision
metadata follows actual geometry; warped hollow cells have a bounded exact-kernel
refinement path. Dovetail clearance offsets profile planes rather than scaling a
key. The catalogue parameter gap is 13. Hinges, springs, gears, pulleys and other
mechanical constructions remain next with explicit fit/clearance acceptance.
See [RETAINED-TRANSITIONS.md](RETAINED-TRANSITIONS.md).

### Optional screw thread redesign — 2026-11-15

Owner steering prioritizes **Redesign thread** after local resizing. Pitch is
kept by default; pitch or nominal turns per start can be chosen explicitly. The
shared core/GUI/MCP transaction rebuilds physical dimensions, resets local scale
and preserves undo/history and appearance. Fine/long thread support retains
legacy defaults and actual-geometry collision gates. See
[SCREW-REDESIGN.md](SCREW-REDESIGN.md). The catalogue parameter gap remains 13;
springs and gears are still queued as the next retained mechanical templates.

### Precision drafting and CAD exchange

See [the drafting roadmap](DRAFTING-ROADMAP.md) for the TT motor plate acceptance workflow, linked drawing sheets, DXF and DWG, and the Sketch & Extrude changes.

LEGO® and Technic are trademarks of the LEGO Group, which does not sponsor, authorize or endorse this project.
