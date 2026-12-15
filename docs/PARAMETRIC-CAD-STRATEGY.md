# From a solid editor to parametric CAD

Owner direction, 2026-11-13: learn from Fusion, Onshape, SolidWorks, OpenSCAD,
FreeCAD, SketchUp, FluidCAD, Solidcraft and Macad3D. Preserve an independently designed
interface and permissive dependencies. This is an engineering plan, not a claim
of parity with those products. The implemented v3 schema is specified separately
in [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md).

## What to learn from the established workflows

| Reference | Documented approach | Decision for CrispCAD |
| --- | --- | --- |
| [Fusion: modeling modes](https://help.autodesk.com/cloudhelp/ENU/Fusion-Designs/files/ASM-DESIGN-MODELING-MODES.htm) and [parameters](https://help.autodesk.com/cloudhelp/ENU/Fusion-Model/files/SLD-MODIFY-PARAMETERS.htm) | Retained feature timeline and dimensions that recompute downstream operations; a distinct direct mode | Keep editable inputs and a dependency graph. Direct interaction must update an input or create a deliberate feature, without silently removing a formula. |
| [Onshape: feature lists](https://cad.onshape.com/help/Content/PartStudio/features_and_parts_lists.htm) and [variables](https://cad.onshape.com/help/Content/PartStudio/variable.htm) | Features, sketches and variables participate in the Part Studio workflow | A construction view should expose dependencies, editing and suppression. Our current global parameter DAG allows forward references; do not accidentally import ordered-variable semantics into it. |
| [SolidWorks: fundamentals](https://www.solidworks.com/sites/default/filesd10/2025-04/SOLIDWORKS_Fundamentals_3D_Design_Simulation.pdf) | Sketch/feature design intent and rebuilding parts from it | Verify what happens when an early dimension changes, not merely whether a tool produced a mesh once. |
| [OpenSCAD: modules](https://files.openscad.org/documentation/manual/User-Defined_Functions_and_Modules.html) | Reusable, parameterized constructions expressed in code | Support a bounded declarative modeling API over the same definitions as the GUI. Code should be optional; do not execute arbitrary scripts merely by opening a project. |
| [FreeCAD: sketches](https://www.freecad.org/manual/a-freecad-manual.pdf) and [feature editing](https://github.com/FreeCAD/FreeCAD-documentation/blob/main/wiki/Feature_editing.md) | Geometric entities plus constraints; downstream features; care with sketch support and topology changes | Add a real constraint model and datum-based attachments. Triangle indexes and incidental face order cannot be persistent references. |
| [SketchUp: components](https://help.sketchup.com/en/sketchup/components) and [dynamic components](https://help.sketchup.com/en/sketchup/making-dynamic-component) | Reusable component definitions and configurable attributes | Keep quick selection and manipulation, then add explicit definition/instance ownership and editable exposed parameters. |

These are complementary ideas. A scripted CSG model, an unconstrained push/pull
model and a constrained mechanical feature model are not interchangeable just
because all display an editable number.

## The common model we need

```mermaid
flowchart LR
  P[Scoped parameters and equations] --> S[Sketch entities and constraints]
  P --> F[Versioned feature definitions]
  D[Datum planes and semantic references] --> S
  S --> F
  F --> O[Stable named body outputs]
  O --> I[Component instances and mates]
  O --> E[Evaluated geometry]
  E --> V[Viewport and print export]
  E --> Q[Fresh collision and mass qualification]
  Q --> J[Jolt runtime]
```

Design inputs, evaluated results, saved iterations and runtime simulation state
must remain distinct. A feature tree describes construction in one version;
the compact iteration selector restores complete versions. Neither replaces the
other. A physical simulation must not write thousands of solver steps into the
CAD definition or its saved history.

Before a general feature timeline is shipped, extend our definitions with:

- **Parameter identity and scope:** stable IDs independent of labels, project and
  part scopes, types/units, expressions, bounds and exposed controls. Renaming
  must preserve references. Copy-as-independent and shared-definition instances
  must be explicit. Our current global symbols and paste namespaces are an initial
  implementation, not a complete component parameter system.
- **Sketch entities and constraints:** stable point/line/arc/circle IDs, explicit
  construction geometry, dimensional and geometric constraints, driving versus
  reference measurements, profile regions and a defined plane/frame. A rectangle
  template is useful but is not a general sketch solver.
- **Features and outputs:** kind and evaluator version, typed inputs, explicit
  dependencies, suppression, output identities, local placements and structured
  errors. Keep body identity distinct from the last operation producing it before
  implementing multi-output operations and persistent assemblies.
- **References:** semantic datum/profile/feature-output references with an explicit
  resolver and ambiguity diagnostics. Extend to exact faces/edges only with a
  naming/lineage strategy and repair workflow. A numeric face or triangle index is
  insufficient.
- **Recompute:** deterministic dependency order, content identities, cancellation,
  incremental invalidation and last-good results clearly marked stale. A failed
  feature blocks downstream output, printing and simulation; it must not silently
  fall back to unrelated geometry.
- **Components and configurations:** immutable definitions, instances with parameter
  overrides and rigid placements, optional variant tables, and mates attached to
  persistent frames. Nonuniform part scaling changes geometry; it cannot be treated
  as a rigid assembly placement.

Saved versions continue to contain complete definitions and external asset
identities. New schemas need explicit validation/migration and older-file fixtures;
old snapshots are not rewritten or baked to meshes as a convenience.

## Solver and kernel responsibilities

The sketch solver solves relationships, not tessellation. Its interface needs
remaining degrees of freedom, violated and redundant constraints, residuals,
orientation/branch continuity, deterministic budgets and cancellation. Dragging a
constrained point uses a temporary target while preserving its constraints. Only
an accepted result becomes a document edit. Numerical convergence alone is not a
proof that the intended branch or orientation was retained.

A geometry backend builds solids from the solved profiles and features. Rendering
uses a tessellation; exact features must retain exact definitions and topology.
Our current Manifold backend is useful for mesh solids and print workflows, but
does not become an exact B-rep/STEP kernel by adding a feature list.

Keep a backend adapter and capability contract. An exact-kernel experiment must
pass independent volume/bounds/analytic fixtures, fillet and shell edge cases,
STEP reopen, semantic-reference rebuilds, malformed inputs, cancellation, memory
limits and native/iPad WebAssembly tests. Do not replace the working mesh backend
or promise support for every operation based on upstream feature lists.

Physics consumes the evaluated output with an explicit tolerance and source key.
Changing a design requires fresh qualification. Mechanical fit, elastic behavior
and manufacturing tolerances require additional evidence beyond a successful
rigid-body drop test.

## Source review: FluidCAD and Solidcraft

Reviewed 2026-11-13. No source or assets from either repository were incorporated
in this update. Existing/new UI remains independently authored.

### FluidCAD

Pinned review: [5b8e897](https://github.com/Fluid-CAD/FluidCAD/tree/5b8e897b4a06ec1e5fe0647527f7f40808d7de18).
The [README](https://github.com/Fluid-CAD/FluidCAD/blob/5b8e897b4a06ec1e5fe0647527f7f40808d7de18/README.md)
describes a shared graphical/code model. The inspected
[part API](https://github.com/Fluid-CAD/FluidCAD/blob/5b8e897b4a06ec1e5fe0647527f7f40808d7de18/lib/core/part.ts),
[parameter API](https://github.com/Fluid-CAD/FluidCAD/blob/5b8e897b4a06ec1e5fe0647527f7f40808d7de18/lib/core/param.ts)
and [registry](https://github.com/Fluid-CAD/FluidCAD/blob/5b8e897b4a06ec1e5fe0647527f7f40808d7de18/lib/param-registry.ts)
make part interfaces, scoped values, instance overrides and configurations explicit.
The lesson for us is to expose meaningful part inputs and keep assembly instances
separate from definitions. Source-location tracking is useful for a future code
view, but our canonical document should remain validated data initially.

Its [top-level license](https://github.com/Fluid-CAD/FluidCAD/blob/5b8e897b4a06ec1e5fe0647527f7f40808d7de18/LICENSE.txt)
is MIT; [its package](https://github.com/Fluid-CAD/FluidCAD/blob/5b8e897b4a06ec1e5fe0647527f7f40808d7de18/package.json)
depends on `ocjs-fluidcad`, and its README identifies OpenCascade as the kernel.
[OCCT's own license statement](https://github.com/Open-Cascade-SAS/OCCT/blob/master/README.md)
specifies LGPL 2.1 with an exception. That does not satisfy the owner's current
MIT/Apache/BSD-like dependency requirement. FluidCAD is an architecture reference;
its MIT wrapper is not approval to adopt that entire runtime.

**Second review, 2026-12-14**, commit [6829477](https://github.com/Fluid-CAD/FluidCAD/tree/68294772bfa409402e537e6a6509dec1f479322e) (v0.1.0). Read in
source, nothing was run; no code, text or assets were taken.

- **Its JavaScript file is the model.** A tool finds the statement that made a feature by file and line, replaces only that text and refuses
  when the text is not what it expects ([statement edits](https://github.com/Fluid-CAD/FluidCAD/blob/68294772bfa409402e537e6a6509dec1f479322e/server/src/apply-feature-edit)). Edits it cannot map, such as a sketch line
  drawn in a loop, are refused with the reason. We take the guarded edit of one literal (PLAN.md P13), not the model as a program.
- **References** are groups (`endEdges`), indexes or geometric filters, evaluated again after each change
  ([selection](https://github.com/Fluid-CAD/FluidCAD/blob/68294772bfa409402e537e6a6509dec1f479322e/lib/selection/selection-groups.ts)). They adapt when the number of edges changes, but can match other edges without saying
  so. Our names report a loss instead; we keep that, and take the edge groups for picking (P15).
- **Ahead of us:** sketches on faces, 18 constraint types, rolling back and inserting in the history, before/after pictures of
  agent changes, agents asking by pointing, tutorials (P14, P16, P18 to P21).
- **Not found there:** printability checks, 3MF, dimensioned drawings, IGES/DWG/LDraw, simulation, offline use in the browser without a
  server, German, touch handling for modelling.
- Its kernel stays unsuitable for us (OpenCascade, LGPL with exception).

### Solidcraft

Pinned review: [9686f93](https://github.com/tangency-labs/solidcraft/tree/9686f9314ad587c52b832f045fcd7208931bf131).
The inspected [architecture](https://github.com/tangency-labs/solidcraft/blob/9686f9314ad587c52b832f045fcd7208931bf131/docs/architecture.md)
separates modeling, document evaluation, I/O and commands from the front end.
Its [reference walker](https://github.com/tangency-labs/solidcraft/blob/9686f9314ad587c52b832f045fcd7208931bf131/crates/doc/src/feature_refs.rs)
centralizes dependency/remapping behavior; some reference kinds still use names.
Our lesson is to make remapping a shared contract and use stable IDs consistently,
not duplicate reference handling across clipboard, rename, deletion and assembly.
Its [model-cache implementation](https://github.com/tangency-labs/solidcraft/blob/9686f9314ad587c52b832f045fcd7208931bf131/crates/doc/src/model_cache.rs)
illustrates shared evaluated states and separate kernel bodies. Such caches are
rebuildable acceleration data, distinct from permanent user revision retention.

The inspected [solver](https://github.com/tangency-labs/solidcraft/blob/9686f9314ad587c52b832f045fcd7208931bf131/crates/sketch/src/solver.rs)
uses connected systems, numerical solving, rank/DOF analysis and continuity/error
reporting. A future solver evaluation must include these behaviors, not just a
few constraints that happen to converge. The
[sketch crate](https://github.com/tangency-labs/solidcraft/blob/9686f9314ad587c52b832f045fcd7208931bf131/crates/sketch/Cargo.toml)
is separate, but its full dependency closure still needs qualification before reuse.

The [NOTICE](https://github.com/tangency-labs/solidcraft/blob/9686f9314ad587c52b832f045fcd7208931bf131/NOTICE)
separates MIT/Apache modeling code from protected interface material.
[LICENSE-BRAND](https://github.com/tangency-labs/solidcraft/blob/9686f9314ad587c52b832f045fcd7208931bf131/LICENSE-BRAND)
places the UI kit, look, theme and brand under separate restrictions. Those modules,
design tokens, assets and visual design are excluded from our implementation.

The vendored [Solidcore README](https://github.com/tangency-labs/solidcraft/blob/9686f9314ad587c52b832f045fcd7208931bf131/solidcore/README.md)
identifies an Apache-2.0 Rust B-rep kernel derived from NVIDIA's SMLib, with a
WebAssembly target. It also calls out experimental APIs and deferred coverage.
This is a concrete exact-backend candidate for a separate benchmark and dependency
audit, not a kernel adopted or certified by this update.

### Macad3D

Pinned review: [72ee7d1](https://github.com/Macad3D/Macad3D/tree/72ee7d12abc5c346c2df02c1f711145abd213d15).
Its [README](https://github.com/Macad3D/Macad3D/blob/72ee7d12abc5c346c2df02c1f711145abd213d15/Readme.md)
describes model-making workflows and its .NET/C#/C++/CLI/OCCT stack; the
[top-level license](https://github.com/Macad3D/Macad3D/blob/72ee7d12abc5c346c2df02c1f711145abd213d15/License.txt)
is MIT. As with FluidCAD, an MIT application layer does not make OCCT a
permissively licensed backend under the owner's dependency policy. The Windows
host stack is also not a drop-in shared Mac/iPad editor.

The inspected [Shape](https://github.com/Macad3D/Macad3D/blob/72ee7d12abc5c346c2df02c1f711145abd213d15/Source/Macad.Core/Shapes/Shape.cs)
model retains body ownership, predecessor and suppression state, separate local
and transformed geometry, and invalidation/rebuild behavior.
[ModifierBase](https://github.com/Macad3D/Macad3D/blob/72ee7d12abc5c346c2df02c1f711145abd213d15/Source/Macad.Core/Shapes/ModifierBase.cs)
tracks operands/dependants and handles different body coordinate systems.
[SubshapeReference](https://github.com/Macad3D/Macad3D/blob/72ee7d12abc5c346c2df02c1f711145abd213d15/Source/Macad.Core/Shapes/SubshapeReference.cs)
records owning shape identity plus semantic/index information and source
references for derived subshapes. This reinforces the need for operation lineage
and a resolver, rather than treating a triangle index as persistent identity.

The inspected [Body](https://github.com/Macad3D/Macad3D/blob/72ee7d12abc5c346c2df02c1f711145abd213d15/Source/Macad.Core/Topology/Model/Body.cs)
keeps placement separate from its root/current construction. Its
[UndoHandler](https://github.com/Macad3D/Macad3D/blob/72ee7d12abc5c346c2df02c1f711145abd213d15/Source/Macad.Core/Framework/Undo/UndoHandler.cs)
groups pending changes at commit. The useful behavior is one accepted user action
per undo step; a bounded editing undo stack must remain separate from our
permanent saved iteration journal.

For us the concrete priorities are a distinct body/output ownership model,
explicit cross-part frames, common dependency invalidation, retained suppression
and undoable editing. Its model/interaction separation is a useful reference;
no Macad3D code or interface has been transplanted.

## Delivery order and acceptance

1. **Usable direct interaction and exposed inputs — this update.** Practical
   bracket/plate/spacer starting parts, curated everyday shapes, optional extras,
   visible design inputs and live XYZ transform readouts. Dragging previews one
   change; release commits one edit; Escape restores the committed definition.
2. **Sketch/entity/solver contract and bounded prototype.** Points, lines, circles
   and arcs; coincidence, horizontal/vertical, distance, radius, angle, parallel
   and perpendicular constraints. Report DOF/conflicts/redundancy and preserve
   branches during drag. Compare an independently implemented prototype with
   permissively licensed solver candidates before choosing a production backend.
3. **Part ownership and feature editing.** Scoped parameter IDs, named body outputs,
   datum planes, an editable construction view with suppression/rollback, hole,
   revolve, mirror and linear/circular pattern features. Add align/measure/snap
   workflows before exotic decorative presets.
4. **Exact-backend qualification in parallel.** Evaluate Solidcore behind a narrow
   adapter with independent fixtures and WASM memory/latency measurements. STEP,
   fillet, chamfer and shell enter the product only after their capabilities and
   failure handling pass those tests. SMLib WASM and WASMLib are further
   candidates; kernelCAD's reference-part scorecard is a suitable gate. See
   [the kernelCAD review](KERNELCAD-REVIEW.md) for what was adopted (MIT gear
   and mesh-printability code) and why a kernelCAD fork is deferred.
   SMLib (`@classcad/smlibwasm`) standalone qualification: [experiments/exact-kernel](../experiments/exact-kernel/README.md).
   Product entry (2026-11-25): STEP export and exact measures passed this gate and ship
   opt-in through `@brickwright/cad-exact` (the kernel lab's `@crispcad/exact-kernel`);
   exact fillet, chamfer and shell followed the same day as the `exact-feature` node of
   document version 41, see
   [exact features](CRISPCAD-CONVERGENCE.md#exact-features-document-version-41-done-2026-11-25).
5. **Components, configurations and assembly.** Explicit linked versus independent
   instances, parameter variants, stable mate frames and qualified Jolt actuators.
   Share the same headless command layer with Brickwright and CrispMesh.
   Started 2026-11-27 (document version 50): named groups (a STEP file's product structure kept as
   groups), configurations (named parameter values and suppressed bodies), exploded views and a
   mechanism check over the existing Jolt joints and gear meshes, in the shared command layer
   ([assemblies](CRISPCAD-CONVERGENCE.md#assemblies-document-version-50-done-2026-11-27)). Linked
   versus independent instances and stable mate frames are still open.
6. **Optional code view.** A bounded declarative representation and command API over
   the same model. Opening a saved project must not require executing arbitrary JS.

Acceptance fixture: build a dimensioned bracket with a constrained hole pattern,
change wall thickness and hole spacing, reopen an earlier saved iteration, create
several parameter variants, mate a pin/hinge, export/reopen, and qualify the resulting
rigid geometry. Complete the basic modeling task on an iPad without a keyboard.
Pass analytic dimension/volume checks and retain reference identities throughout.
A broad feature list or screenshots alone do not demonstrate this acceptance.

## Source review: MiniCAD, Mitcad, SketchCraft, Procedura, Macad3D, CoffeeSCad

Reviewed 2026-12-14, nothing was run; no code, text or assets were taken. All are MIT at the top level, several bundle parts with other
licences. Tasks in [PLAN.md](PLAN.md) (P23 to P32).

| Project, commit | What it is | What we take |
| --- | --- | --- |
| [MiniCAD](https://github.com/CHMOSE023/MiniCAD/tree/9740e7fbc288f1ea5a71af2b89503fce1496389c) | 2D/3D CAD on SMLib 1.0.1, compiled in directly | newer kernel base (P23), closing openings (P12b), Tab through overlapping edges |
| [Mitcad](https://github.com/mitcad/Mitcad/tree/bbde65584081c4cb64347ad2813cd462f0a371b8) | large desktop CAD (Qt, OpenCascade); replays the history of FreeCAD, Fusion and Inventor files by its own documentation | every replayed step is checked against the stored body (P26); named fits (P28); relief rules (P12c) |
| [SketchCraft](https://github.com/jasonsutter87/sketchcraft/tree/93a7114e82a00c79df330b22e2ca996e290f994d) | SketchUp-like, flat-faced meshes, one month old | snapping with memory and a label (P25), repair with a report (P27) |
| [Procedura](https://github.com/SpatiaOS/Procedura/tree/2bbbbccb891a4c53a96de24750b7b366eebee574) | research pipeline, prompt to OpenSCAD | a rewrite may not lose parts silently (P24) |
| [Macad3D](https://github.com/Macad3D/Macad3D/tree/ed314a9e04480f2c76ebeab9a4bac7a6b90410f8) | mature Windows CAD on OpenCascade, reviewed before | flange handles (P12a), handles that survive an error (P12.0), box joints (P31) |
| [CoffeeSCad](https://github.com/kaosat-dev/CoffeeSCad/tree/5c991d82f3be1b078c278411f1d205540f557a34) | discontinued 2017 | linking view and code matters (P13) |

Mitcad's import success is not published, and its decoder was read in its documentation, not line by line.

## Source review: InventCraft

Reviewed 2026-12-14, commit [731ec54](https://github.com/Artis-98/inventcraft/tree/731ec543ca8e0679fa6ed421c2a412a0896187c4), MIT; read in source, nothing was run, no code,
text or assets were taken. A desktop app modelled on Autodesk Inventor (Python, Qt, OpenCASCADE, the latter LGPL and not adoptable), three months
old, about 174,000 lines, mostly written with an AI assistant but with 302 test files.

- **Taken:** requirements stored in the part (P34), picture instructions from an assembly (P35), recognising features in a STEP part
  with a check against the original (P36), joints for printed parts (P37), filament estimate (P38), reference numbers and cases for sheet
  metal (P12a, P12c).
- **Better here:** scripts cannot run foreign code (its agent code runs Python), a lost face is reported instead of replaced by a similar
  one, at most three values at first in a tool, bend lines left out of the cutting file by default.
- **Not taken:** its interface, frames and cut lists, plate nesting (rows by bounding box in its code), Python plugins.

## Small ideas from the reviews (PLAN.md P33)

Each small; take it along with the task named. Done ones are in [HISTORY.md](HISTORY.md) (selection as stable names with P21,
pegs and material in the printer profile with P28, pins per pair and the first-layer bevel with P29, a time limit per agent
command with P24, FreeCAD colours and names with P26).
- With P19: "go back to here" is a view state, not saved; a move that breaks a working feature is undone, naming the feature.
- With P24: tasks for agents judged from the saved file only, including "every parameter +10 % still builds". MCP tools in groups,
  so that the default list is shorter; errors always carry a fix. Face and edge lists for agents filtered by kind, direction,
  radius and box.
- With P12.0: tap a finished rounding to remove just that edge; prompts that say the next step and can be tapped.
- With P12b: surface through a network of curves and from four boundary curves; extend a surface (P12d); split at creases before
  meshing.
- With P12a and P31: *For cutting* knows the width of the laser cut.
- With P16: an agent's edit counts as done only after it was built and looked at.
- Parameters: check a part at both ends of each parameter's range, as one command on top of the sweep.
