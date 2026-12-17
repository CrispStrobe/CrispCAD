# STEP part to features (P36)

A STEP file carries no history: only the exact solid. CrispCAD reads a STEP part back into editable features where it can
prove that they give the same solid. To use it:

- in the editor, File › Import STEP as exact bodies…, then **Recognise features** in the dialog that follows;
- in the terminal, `import step [file] features`;
- over MCP, `cad_import_step` with `features: true` (and `preview: true` for the report alone);
- on the CLI, `crispcad import <project.bcad> <part.step> --features` (`--dry-run` for the report alone).

The dialog lists what was recognised, body by body and feature by feature, with the parameter names. Its
**Parameters…** button opens the model's parameters, where for example a hole's diameter is edited. The whole import
is **one history step**. No new persisted form and no new document version: the features are sketches, extrusions,
Booleans and exact features (fillets, chamfers) that CrispCAD already has, and the parameters are ordinary parameters.

## What is recognised

| In the solid | Rebuilt as | Parameters |
| --- | --- | --- |
| The outline that runs through most of the part along one direction | **Base**: extrusion of that outline (lines and arcs; rounded vertical corners are arcs in the sketch) | (the extrusion's length is editable on the feature) |
| An outline that stands on the base, or on another boss | **Boss**: extrusion, joined | `bossN_height` |
| A hole in the section, open on one side | **Pocket**: extrusion from that side, cut | `pocketN_depth` |
| A hole in the section, open on both sides | **Cut-out**: extrusion through, cut | |
| Coaxial concave cylinders and cones, closed all the way round, open on one or both ends | **Hole**: circle extrusions from the mouth (plus parametric revolution cones for drill points and countersinks); equal holes share their parameters | `holeN_d`, `holeN_depth` (blind), counterbores `holeN_cb_d`, `holeN_cb_depth`, countersinks `holeN_cs_d`, `holeN_cs_angle`, drill points `holeN_tip_angle` |
| A cylinder face tangent to two flat faces along a straight edge | **Fillet**: exact fillet on that edge of the rebuilt part; one feature per radius | `filletN_r` |
| A flat face between two flat faces along a straight edge, equal distances | **Chamfer**: exact chamfer; one feature per size | `chamferN_d` |

Holes that widen inward (undercuts) are recognised and named but keep their imported shape as the cutter. Bosses and
pockets protruding from or cut into faces perpendicular to the main direction are also recognised and rebuilt with
parameters (`bossN_height`, `pocketN_depth`). In a file of several bodies the parameter names carry the body's number
(`b2_hole1_d`); names the model already has are avoided.

## How it works, and the check

For each body (`packages/exact/src/step-features.ts`):

1. **Holes.** Faces of revolution that are concave and close all the way round form stacks along one line; an end is
   closed by a flat floor (a disc) or a drill point, else open. Each hole is filled (cylinders and cones over its
   segments) and cut again by the cutters CrispCAD would rebuild it with; the holes are kept only if that gives the
   imported solid back, all together first, else one by one for at most 60 s per body.
2. **Direction and blends.** On the filled solid, every flat face's normal and every cylinder's axis is a candidate
   direction; the one with no faces of other kinds, the fewest blends and the fewest levels wins. Faces that are
   neither caps across it nor walls along it must be fillets or chamfers of straight edges between two flat faces;
   each is filled back to its sharp edge (the cross-section of corner, ends and arc, extruded along the edge).
3. **Slabs.** The sharp solid is split at the middle of every slab between two levels of flat caps (the kernel's
   `splitByPlane`); the cut face's edges give the slab's outlines (lines and arcs, chained into loops). The base is the
   largest outline and the slabs that have it; other outlines over neighbouring slabs are bosses; holes in the section
   over neighbouring slabs are pockets (open to one side) or cut-outs (open to both).
4. **Rebuild and check.** Base and bosses are joined, pockets and cut-outs cut, bosses standing in pockets joined
   after; the fillets and chamfers go on the rebuilt part's edges that lie on the sharp edges (by stable edge names);
   the holes are cut last. The result is lowered like any CrispCAD model and compared with the imported solid by the
   **same check as the FreeCAD import** (`packages/exact/src/solid-compare.ts`): relative volume within 1e-6, box within
   1e-4 mm, and the volume of the difference both ways within 1e-6 of the volume.

When the check fails, CrispCAD steps back rather than import something different: if the outline does not hold, the
body comes in as **the imported shape with its holes filled** (an exact body, named "… (imported shape, holes filled)")
and the holes are cut from it as editable features; if that fails too, the body comes in as imported. The report gives
the reason and the measured difference of every body.

## Report

`Read <file> into features: n bodies, r rebuilt from features, p in part, i as imported.` Then per body: rebuilt (with
the measured volume, box and difference), in part (how many faces stay the imported shape, and why), or imported as it
is (why). Then per feature: what it is, its sizes, its parameters, or why it stays the imported shape. English and
German.

## Tests and files

`tests/step-features.test.ts` (exact kernel):

- `tests/fixtures/step-features/lab-plate.step`: the kernel lab's demo plate (MIT; source and SHA-256 in the README
  there): base outline with R5 corners and 4 × Ø6.6 through holes rebuilt, difference 0 mm³; `hole1_d` = 8 mm removes
  exactly 4 · π · (4² − 3.3²) · 10 mm³ more.
- A bracket written by the exact kernel in the test (60 × 40 × 8 plate, Ø12 boss, 20 × 10 × 3 pocket, counterbored Ø4.4
  through hole, Ø3 blind hole), also with R2 fillets on the top edges and 1 mm chamfers on the bottom edges: every feature
  rebuilt with its parameters, difference 0 mm³; a deeper pocket removes exactly 200 mm³ more.
- Our own round trip: a plate with a pin and two holes built in CrispCAD (box, cylinders, Booleans), exported as STEP and
  read back: base, boss and 2 × Ø5 holes with the same volume; the rebuilt part exported and read again gives the same
  features and parameters.
- A plate with chamfered through holes and a drilled blind hole (bore and 118° point): the rim chamfers rebuilt with a
  parameter, the drilled hole one hole, named, its cutter the imported shape; the faces it leaves are counted.
- A plate whose hole has a rounded rim (a torus face): the body comes in part, the rest as the imported shape, the hole
  rebuilt, the result the imported solid.
- Parameter names the model already has are avoided; the report in German; `import step <file> features`; MCP preview
  and commit; the CLI `--features`.

`tests/browser/step-features.spec.ts` (chromium and ipad): the dialog, the checkbox (44 px on touch), the list of
recognised features, Parameters… and a hole's diameter changed, one history step each.

Checked by hand, not committed (other people's files, read as data):

Measured on 2026-12-15 with `runStepFeatureImport` on this branch (exact kernel 0.1.17), at a machine load of 17 to 35.
Columns: bodies; rebuilt / in part / as imported; features rebuilt with parameters; features named but kept as the imported
shape; faces that stay the imported shape, of all faces. Every body that came in, rebuilt or in part, matched the imported
solid (difference 0 mm³, volume within 7e-9). The files are not committed: FreeCAD-library `Mechanical Parts/Mountings`
(CC-BY 3.0, commit abe9eaf524, the 16 STEP files under 1.3 MB) and the NIST CAD models CTC-01 to 05 and FTC-06 to 10 (public
domain, from the cadmpeg corpus v0.6.12, FTC-06 from the kernel lab's fixtures; FTC-08 and FTC-11 not taken).

| File | Bodies | Rebuilt / in part / imported | Features / kept | Faces left | Time | Why the rest stays |
|---|---|---|---|---|---|---|
| 2020x50 V-slot profile | 1 | 1 / 0 / 0 | 2 / 0 | 0 of 63 | 7 s | |
| Gantry plate 20 mm V-slot | 2 | 2 / 0 / 0 | 22 / 0 | 0 of 114 | 45 s | |
| L-shaped 5 holes plate | 1 | 1 / 0 / 0 | 3 / 0 | 0 of 27 | 8 s | |
| T-shaped 5 holes plate | 1 | 1 / 0 / 0 | 2 / 0 | 0 of 23 | 15 s | |
| DIN rail EN 60715 | 1 | 1 / 0 / 0 | 9 / 0 | 0 of 30 | 4 s | |
| T8 housing bracket | 1 | 0 / 1 / 0 | 2 / 2 | 16 of 23 | 6 s | 8 holes with drill points keep their imported cutters |
| SHF08 shaft support | 1 | 0 / 1 / 0 | 3 / 0 | 15 of 31 | 21 s | 2 faces neither flat nor along one direction; its 5 chamfered holes rebuilt |
| LM8UU linear bearing | 2 | 1 / 0 / 1 | 2 / 0 | 14 of 18 | 4 s | the metal sleeve has 2 faces of revolution across the axis |
| KFL08 flange bearing | 35 | 2 / 15 / 18 | 19 / 0 | 288 of 324 | 171 s | 18 balls (no flat face); cages and rings are not prismatic |
| KP08 pillow block | 35 | 2 / 15 / 18 | 19 / 0 | 296 of 332 | 85 s | as KFL08 |
| 2020 corner bracket | 1 | 0 / 0 / 1 | 0 / 0 | 40 of 40 | 4 s | 30 sloped faces (ribs) |
| SK08 shaft support | 1 | 0 / 0 / 1 | 0 / 0 | 23 of 23 | 3 s | the rebuilt part fails the check against the mesh kernel (1 solid against 3) |
| T8 flange nut | 1 | 0 / 0 / 1 | 0 / 0 | 68 of 68 | 29 s | its filled shape cannot be tessellated closed |
| T-slot nut 20S M5 / 30S M6 | 1 each | 0 / 0 / 1 | 0 / 0 | 48 of 48, 47 of 47 | 20 s | 22 and 21 thread or sloped faces |
| SC8UU bearing block | | refused | | | 20 s | the kernel cannot tessellate it (plain `import step` refuses it too) |
| NIST FTC-09 | 1 | 1 / 0 / 0 | 15 / 0 | 0 of 158 | 49 s | base, 5 cut-outs, 2 pockets, 14 holes (4 with rim chamfers) |
| NIST CTC-01 | 1 | 0 / 1 / 0 | 2 / 1 | 93 of 117 | 29 s | its R10 fillets fail in the kernel on the rebuilt corners; 8 holes rebuilt, 2 drilled holes kept |
| NIST CTC-03 | 2 | 0 / 2 / 0 | 12 / 0 | 180 of 240 | 59 s | 42 faces curved or sloped per body; 15 holes per body rebuilt |
| NIST CTC-05 | 1 | 0 / 1 / 0 | 2 / 2 | 114 of 156 | 153 s | 16 faces not along one direction; a counterbored and a chamfered blind hole rebuilt, 10 drilled holes kept |
| NIST FTC-06 | 2 | 0 / 2 / 0 | 4 / 2 | 296 of 376 | 228 s | 29 faces not along one direction; counterbored holes rebuilt, 4 stepped tapped holes kept |
| NIST CTC-02, CTC-04, FTC-07 | | refused | | | | each holds an open surface (`Fill.1`), not a closed solid; plain `import step` refuses them too |
| NIST FTC-10 | | refused | | | | 247 bodies, more than the 64 an import takes |

## What share of real parts this covers

Of the 25 files, 20 are read (the other five are refused by plain `import step` as well). Of those 20:

- **6 files (30 %) come back entirely as features** with parameters: the flat plates, profiles and rails of the Mountings
  folder and NIST FTC-09, a sheet-metal-like test part with pockets, cut-outs and chamfered holes;
- **9 files (45 %) in part**: their holes (plain, counterbored, chamfered at the rim, blind) are editable features on the
  imported shape, or some of their bodies are rebuilt; what is left is named with its reason;
- **5 files (25 %) as imported**: sloped ribs, threads and the SK08 clamp.

By faces: 720 of 2,258 faces of the readable files are rebuilt as features (32 %; 29 % of the Mountings files, 35 % of the NIST
ones). By bodies: 12 of 92 bodies fully rebuilt, 38 in part, 42 as imported (most of those are bearing balls). The share is
highest for what the method was made for: plates and profiles made of extrusions, holes and straight-edge blends.
Machined parts with sloped faces, blends on curved edges or drilled holes keep a large imported remainder, and their
holes are what becomes editable.

## Provenance

Original CrispCAD code under BSD-3-Clause, written on 2026-12-15. No code of FreeCAD, OpenCASCADE or any GPL/LGPL
feature-recognition project was read or used. Ideas only from published work: recognising machined features by face
adjacency and concave edges (Joshi and Chang, "Graph-based heuristics for recognition of machined features from a 3D
solid model", Computer-Aided Design 20(2), 1988); decomposing 2.5D parts along an extrusion direction (Shah and Mäntylä,
"Parametric and Feature-Based CAD/CAM", Wiley 1995); removing blends before recognising the features they hide
(Venkataraman, Sohoni and Kulkarni, "A graph-based framework for feature recognition", ACM Symposium on Solid Modeling
2001). The exact kernel (`@crispcad/exact-kernel` 0.1.17, MIT + Apache-2.0) is unchanged; no new dependencies.

## Known gaps

- Corners where three roundings meet (a ball-shaped patch), roundings of curved edges (tori), fillets that run into
  other fillets, and blends on edges that are not straight are not filled; such bodies come in part. The kernel's own
  defeaturing (`removeFillets`, `removeFaces` in smlibwasm) would remove them; the kernel package does not expose it yet
  (a kernel lab release).
- Holes that widen inward (undercuts) or countersinks whose virtual apex would extend past a shallow flat floor keep
  their imported shape as the cutter.
- The base outline's sizes are the sketch's numbers, not parameters; pockets and bosses do not follow a changed base
  length.
- Drafts, sloped walls, sweeps and freeform faces are not recognised (only prismatic parts and secondary-direction
  prismatic bosses/pockets).
- Large parts take time: NIST FTC-06 (two bodies of 188 faces) 228 s and CTC-05 153 s at a machine load of about 30.
- A body whose rebuilt part fails the check against the mesh kernel (P23a; SK08: one solid against three) comes in as
  imported, with that reason.
- Fillets the kernel cannot rebuild on the rebuilt corners (NIST CTC-01's R10) leave the outline as the imported shape.
