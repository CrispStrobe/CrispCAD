# What CrispCAD can do with kernelCAD scripts, and what it cannot

Measured on 2026-12-14 against the 716 example and test scripts in the kernel lab: 283 convert (220 before
that day's work), and 279 of those build closed solids. The lab's catalog of 2,402 models converts completely.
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
| Features on box and cylinder faces | hole, holes, threadedHole (bore only), counterbore, countersink, drill point, cutout, pad |
| Scripts | parameters and their arithmetic, functions (async too), loops, arrays, maps, array/map/default-export returns |

Display and checking settings (finish, dfmSpec, camera, environment, animation) are ignored and named in the notes.

## Not converted

| Missing | Scripts stopped by it | Why, and what to use instead |
| --- | --- | --- |
| fillet, chamfer, shell, draft | about 105 | need the exact kernel inside the script. After import: `fillet`, `chamfer`, `shell` commands or the Exact menu |
| `lib.from…`, `lib.fetchPart` | 81 | scripts may not read files or the network. Import the file itself |
| joints, mates with a pose, kinematics | about 95 | parts keep their modelled placement. CrispCAD has its own mates and mechanisms |
| face and edge queries, holes on other solids | about 35 | need named faces of the exact model |
| sheet metal, tubes, surfaces, signed distance fields | about 35 | no counterpart in CAD Script (sheet metal and NURBS surfaces: none in CrispCAD) |
| splines, other sections along a rail | about 20 | kernelCAD's spline and orientation rules are not reproduced yet |
| modelled threads | few | the bore is drilled; threaded rods and screws exist as CrispCAD standard parts |
