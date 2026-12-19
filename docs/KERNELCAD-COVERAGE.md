# What CrispCAD can do with kernelCAD scripts, and what it cannot

Measured on 2026-12-14 against the 717 example and test scripts in the kernel lab: 435 convert (220 before
that day's work), 107 of them with fillets, chamfers, shells or drafts. A script counts when at least one of its parts converts;
parts that do not are named with the reason. The lab's catalog of 2,402 models converts completely.
The script API changes often; run the survey again before relying on the numbers.

## Converted

| Area | Operations |
| --- | --- |
| Solids | box, cylinder, sphere, torus, the `extrude…` and `prism…` helpers, rib, spurGear |
| Booleans | union, subtract, intersect, split (one side), splitByPlane |
| Placement | translate, rotate, alongAxis, scale, reflect, mirror about any plane, recenter, seatOnFloor, linear, grid and circular patterns |
| Paths | lines, all arc forms, tangent arcs, Bézier, splines through points (with or without end directions), smooth splines, control-point curves, ellipses, circles, slots; text (in CrispCAD's font) |
| Sketches | move, turn, scale, reflect, offset, booleans; extrude (taper, twist, symmetric), revolve (also about a line of the sketch), ruled and smooth loft (sections turned in their planes; rings) |
| Sweeps | exact helix; springs; any outline along straight legs, mitred, rounded or with bends; tubes |
| Fillet, chamfer, shell, draft | computed by the exact kernel and kept as editable features between code bodies; edges chosen by nothing (all sharp ones), direction, position, box, convex/concave, curve type, named side, or a face by normal, height, area, surface or extreme; groups with different radii; moves, turns, scales, mirrors and copies afterwards |
| Labels and queries | `faceLabels`, named outline segments, what holes and cutouts call their parts (`'bolt.wall'`, `'hole1.entry-rim'`, `'floor'`, also as `@kc[…]`), a box's `corner` and `top-perimeter` edges; `q`/`kc.q` by label, `createdBy`, `derivedFrom`, `closestTo`, `containsPoint`, type and set operations; `selectEdges` on the same shape |
| Features on faces | hole, holes, threadedHole (bore only), counterbore, countersink, drill point, cutout, pad; on box and cylinder sides directly, on any other solid where the exact kernel finds one face for the choice: u, v from its middle, a point, or an angle and height on a round face; through, to a depth or up to a face |
| Chamfers and shells | two distances or a distance and an angle; shells inward, outward and closed |
| Sheet metal | `sheetMetal` with `.bend({ atX \| atY }, angle, radius)`, chained, up and down: editable sheet metal; all 16 scripts that use it |
| Scripts | parameters and their arithmetic, functions (async too), loops, arrays, maps, array/map/default-export returns; assembly parts placed with `at`, `connect`, and tree-topology `mate` (zero and nonzero poses for `fastened`, `planar`, `revolute`, `prismatic`, `cylindrical`, `pin_slot`, `ball`), mapped to CrispCAD `CadJoint`s (`fixed`, `hinge`, `slider`, `pivot`) with limits |

Display and checking settings (finish, dfmSpec, camera, environment, animation) are ignored and named in the notes.

## Not converted

| Missing | Scripts stopped by it | Why, and what to use instead |
| --- | --- | --- |
| a face choice that fits several faces, or might mean a round one; a label that is gone | few | kernelCAD takes the first in an order of its own. Refused by name |
| fillets whose radius changes along the edge, some fillets our kernel cannot build | 2 | the message names the place. After import: `fillet` with another size |
| `lib.from…`, `lib.fetchPart` | 81 | scripts may not read files or the network. Import the file itself |
| closed kinematic mate loops, topology connector origins | some | non-fastened closed mate loops and `@kc[…]` topology connector origins are refused by name; tree-topology `connect` and `mate` convert with exact SE(3) placement and CrispCAD `CadJoint`s |
| tubes, surfaces, signed distance fields | about 20 | no counterpart in CAD Script (NURBS surfaces: none in CrispCAD) |
| sheet metal: bends at a face, bends that cross, `flattenPattern()` in a script | none seen | `sheetmetal flat` unfolds the converted part |
| smooth rails, rails that do not start at the origin, outlines with holes led sideways, springs whose coils touch | few | kernelCAD moves or even reverses the body where a rail starts elsewhere; its rule for smooth rails is not reproduced |
| very large bodies | 2 | one body's source may hold 32 KiB. The hatchback loses its body, glass and tail lamps this way; they are named |
| modelled threads | 3 | the bore is drilled; threaded rods and screws exist as CrispCAD standard parts |

## Checked against kernelCAD itself

On 2026-12-14 the converted scripts were also evaluated in kernelCAD (lab `develop` 2214c81be, OpenCASCADE) and
compared part by part in volume and bounding box: the 283 without exact features and all 47 with them.

- With fillets, chamfers or shells: volumes agree within 1e-8 where our exact kernel can measure the part, and
  within 0.03 % where a part is measured as a mesh. All boxes agree.
- Without: agreement up to the faceting of curves. On the exact kernel, parts without converted arcs agree within
  1e-7; the UNO case's base within 1.2e-10.
- Found and corrected: the assembly part option `at` was ignored; `connect` was ignored (now refused); `spurGear`
  had no play unless the script named one (kernelCAD: 0.05 × module); lofts between curved outlines were paired by
  points instead of by edges (up to 9 % in volume).
- Drafts (5 of the 8 scripts that use them): volumes agree within 3e-10, boxes within 1e-6 mm. One of the other three asks
  for 90 degrees and fails in kernelCAD too.
- Labels, queries, holes on other solids, two-legged chamfers, outward and closed shells (64 scripts): 62 agree within
  1e-4 in volume, most within 1e-9, and all boxes within 1e-4 mm. Two differ by 1.1e-4 and 1.4e-4 because arcs become
  short straight sides.
- Sheet metal (2026-12-14, lab c8bface2): 15 bent scripts and 9 of our own with chained bends on both axes. Volumes agree within
  1e-12, boxes and flat sizes within 1e-12 mm, and kernelCAD's flat area where nothing is round. One blank with rounded corners differs
  by 0.015 % because arcs become short sides. kernelCAD's `bend()` leaves the flat blank as it is, as our `bend` does.
- Splines, sweeps, springs and turned lofts (21 scripts): 13 agree within 1e-4 in volume. Control points of splines are the ones OpenCASCADE
  computes (within 1e-7 mm). Further off: the instrument lid (5.0e-4, an older faceted window), the spring (4.4e-4), the wing
  (2.8e-4), two spectacle frames (1.5e-4 and 1.6e-4), the twisted blade (1.7e-4; its box by 0.1 mm at the sharp trailing edge).
  The rocket engine is 0.15 % off in total, from arcs that become straight sides; the hatchback converts in part.
- Where kernelCAD's own numbers are wrong: its volumes of bodies with spline faces (up to 20 % for the wing), so these were compared with
  its fine mesh instead; its box of the twisted vase ends 1 mm above the vase.
- Remaining differences: text uses CrispCAD's font. Arcs in paths become short straight sides (48 or 32 per turn), so
  a long shallow arc loses up to a few tenths of a millimetre (1 % of the volume in the worst script, a computer mouse).
  kernelCAD's own box is sometimes too large for turned or smoothly lofted parts and slightly too small for spheres.

## Not converted yet (PLAN.md P9)

- **Assemblies:** tree-topology `connect`, `part.connector` (numeric `vec3`, canonical face origins `top`/`bottom`/`front`/`back`/`left`/`right`/`center`, and named-feature `@kc[owner/face|edge/slot]`, `owner.slot`, and `faceLabels` alias topology origins), `mate` (zero and nonzero poses + CrispCAD `CadJoint` mapping), and **closed kinematic mate loops** (4-bar linkages, slider-cranks, revolute/prismatic/ball loops via Levenberg-Marquardt) are done (HISTORY.md). Remaining: deferred exact-feature-born topology origins that only exist after an exact fillet/chamfer/shell runs.
- **Smaller:** smooth lofts with point ends or sections out of order, modelled threads. (Sagitta-bounded sampling for long shallow arcs and axial helix sweeps of profiles with holes, circles, and hollow rings are done — HISTORY.md.) Only when a user's model needs them.
- **Not planned:** `lib.from…` and `lib.fetchPart` (81): scripts may not read files or the network. Signed distance fields.
