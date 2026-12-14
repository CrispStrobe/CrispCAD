# What CrispCAD can do with kernelCAD scripts, and what it cannot

Measured on 2026-12-14 against the 717 example and test scripts in the kernel lab: 334 convert (220 before
that day's work), 52 of them with fillets, chamfers, shells or drafts. The lab's catalog of 2,402 models converts completely.
The script API changes often; run the survey again before relying on the numbers.

## Converted

| Area | Operations |
| --- | --- |
| Solids | box, cylinder, sphere, torus, the `extrude…` and `prism…` helpers, rib, spurGear |
| Booleans | union, subtract, intersect, split (one side), splitByPlane |
| Placement | translate, rotate, alongAxis, scale, reflect, mirror about any plane, recenter, seatOnFloor, linear, grid and circular patterns |
| Paths | lines, all arc forms, tangent arcs, Bézier, ellipses, circles, slots; text (in CrispCAD's font) |
| Sketches | move, turn, scale, reflect, offset, booleans; extrude (taper, twist, symmetric), revolve, ruled and smooth loft |
| Sweeps | exact helix; round pipes along straight legs, mitred or with bends |
| Fillet, chamfer, shell, draft | computed by the exact kernel and kept as editable features between code bodies; edges chosen by nothing (all sharp ones), direction, position, box, convex/concave, curve type, named side, or a face by normal, height, area, surface or extreme; groups with different radii; moves, turns, scales, mirrors and copies afterwards |
| Features on box and cylinder faces | hole, holes, threadedHole (bore only), counterbore, countersink, drill point, cutout, pad |
| Scripts | parameters and their arithmetic, functions (async too), loops, arrays, maps, array/map/default-export returns; assembly parts placed with `at` |

Display and checking settings (finish, dfmSpec, camera, environment, animation) are ignored and named in the notes.

## Not converted

| Missing | Scripts stopped by it | Why, and what to use instead |
| --- | --- | --- |
| fillets, chamfers and shells on labelled faces (`'wall'`, `'rim'`, `'hole1.wall'`), by `q` or `selectEdges`, with two distances, outward or closed shells, or on edges at an earlier fillet | about 30 | the label or edge cannot be found with certainty. After import: `fillet`, `chamfer`, `shell` commands or the Exact menu |
| drafts at rounded edges | 2 | the round has no name of its own yet, or the kernel cannot build a later fillet's corner |
| `lib.from…`, `lib.fetchPart` | 81 | scripts may not read files or the network. Import the file itself |
| joints, mates with a pose, kinematics | about 95 | parts keep their modelled placement; a part placed by `connect` is refused. CrispCAD has its own mates and mechanisms |
| face and edge queries, holes on other solids | about 35 | need named faces of the exact model |
| sheet metal, tubes, surfaces, signed distance fields | about 35 | no counterpart in CAD Script (sheet metal and NURBS surfaces: none in CrispCAD) |
| splines, other sections along a rail | about 20 | kernelCAD's spline and orientation rules are not reproduced yet |
| modelled threads | few | the bore is drilled; threaded rods and screws exist as CrispCAD standard parts |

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
- Remaining differences: text uses CrispCAD's font. Arcs in paths become short straight sides (48 or 32 per turn), so
  a long shallow arc loses up to a few tenths of a millimetre (1 % of the volume in the worst script, a computer mouse).
  kernelCAD's own box is sometimes too large for turned or smoothly lofted parts and slightly too small for spheres.
