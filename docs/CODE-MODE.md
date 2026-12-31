# Code an object

For multi-part files, reusable parts, joint scenarios and batch checks, see the [assembly CLI guide](ENGINEERING.md).

Choose **Code** in the workbench or **Object → Code an Object…** on macOS.
The original CAD Script language describes one retained construction. Preview
builds the solid without changing the model; Create/Update preflights the complete
model and saves one undoable edit. Errors preserve the draft and last valid solid.
Select the object and choose Code again, or expand its **Code & parameters** in
the browser, to reopen the definition. Code operands remain editable after booleans.

The code fills the left side; name, examples, language and the icon buttons are in
one row above it, the preview and the parameters in a column beside it (below it on
a narrow screen). The preview follows after a short typing pause. A parameter field
shows the value in use; its reset icon appears only when that differs from the
script. An error is named once, with line and column, and its line is marked.

| Key | Effect |
| --- | --- |
| Ctrl/Command+Enter | preview now |
| Ctrl+Space | complete functions, parameters and local names |
| Ctrl/Command+/ | comment or uncomment the lines |
| Ctrl/Command+F | find and replace |
| Tab / Shift+Tab | indent / outdent; Shift+Tab leaves an unindented line |

Choosing an example loads it at once. That, opening a file and switching the
language are each one step of the text's own Undo, so the earlier text is never lost.

The language can be CAD Script, OpenSCAD, JSCAD or kernelCAD. The text stays in the
language it is written in and is converted for the preview and on Create; the model
stores CAD Script, and a kernelCAD script with several bodies creates several
objects. Switching converts the text where a converter exists (every language to
CAD Script, OpenSCAD and JSCAD; none writes kernelCAD), and switching straight back
returns the original text. Pasting or opening another language switches to it. When
that is uncertain, a button offers it. Export writes CAD Script, OpenSCAD or JSCAD,
and a kernelCAD text as it is. `packages/core/src/code-functions.ts` lists the
CAD Script functions for highlighting, completion and the language reference;
`tests/code-functions.test.ts` fails when the compiler knows one that is missing.

For a persistent editor, choose **Code workspace** in the command palette or
enter `code` in the optional **Terminal** dock. The workspace stays beside the
canvas, previews after a short typing pause, and keeps its draft on close.
Standalone saves drafts on the device, scoped to the project and code object.
Create/Update is still explicit and
uses the same Undo history; preview and typing do not create model revisions.
If the model changes while editing, **Use current model** keeps the draft and
explicitly refreshes its baseline before another preview or Apply. **New code
draft** starts another object while retaining the previous draft. See the
[workspace guide](TERMINAL-WORKSPACE.md#persistent-code-workspace) for storage
limits and embedding options.

```text
param width: mm = 60;
param depth: mm = 30;
param thickness: mm = 5;
param bore: mm = 3;
let plate = move([0, 0, thickness / 2], box(width, depth, thickness));
let holes = move([-20, 0, thickness / 2],
                 repeat(3, [20, 0, 0], cylinder(bore, thickness * 2)));
return subtract(plate, holes);
```

Open the [example project](../examples/coded-three-bore-plate.bcad), or copy
the [example source](../examples/three-bore-plate.cadcode).

Parameters appear beside the source. Enter expression overrides, or clear a field
to use its source default. Inputs are scoped to this object, independently of
model parameters; copying an object retains independent local inputs. Updating
source preserves object ID, placement, appearance and physics settings. Units
are millimetres/degrees; scalar means dimensionless. Expressions support named
parameters, `+ - * / %`, comparisons, &&/||/!, lazy ternaries, parentheses and explicit mm/cm/m/in/deg/rad units.
The final `return` is required. Named shapes support forward references; cycles
and duplicate declarations are errors. `//` starts a comment.

| Function | Meaning |
| --- | --- |
| `box(width, depth, height)` | Centred box |
| `cylinder(radius, height[, segments])` | Centred cylinder along Z |
| `frustum(bottom, top, height[, segments])` | Centred taper; one radius can be zero |
| `hull(a, ...)` | 3D convex hull, including a single concave input |
| `empty()` | No solid, useful in branches |
| `choose(condition, a, b)` | Resolve only the selected branch |
| `forRange(i,start,end,step,shape)` | Parametric directed range, at most 256 values |
| `forValues(i,[values],shape)` | Parametric scalar-list instances |
| `sphere(radius[, segments])` | Centred sphere |
| `union(a, b, ...)` | Combine solids |
| `subtract(base, cutter, ...)` | Remove cutters from base |
| `intersect(a, b, ...)` | Common solid |
| `move([x,y,z], shape)` | Translate in millimetres |
| `rotate([x,y,z], shape)` | Rotate in degrees |
| `scale([x,y,z], shape)` | Signed axis scale |
| `repeat(count, [dx,dy,dz], shape)` | Union a bounded linear repetition |

Nested transforms execute from the inside out. Each returned construction is
one rigid body, including disconnected components; make separate objects for
separate simulation bodies. Code regenerates actual Manifold mesh solids and
uses the existing Jolt collision qualification/invalidation pipeline. Changing
source or overrides invalidates old collision preparation. This does not create
mechanical joints or flexible material simulation automatically.

Source and overrides live in document version **4** and are included in the normal
history-inclusive `.bcad` archive. Existing v1–3 projects still open. Older app
versions reject v4 rather than flattening or silently losing code. Preview creates
no saved iteration. Restoring an iteration retains later work.

The interpreter accepts a bounded modeling language, not JavaScript, Haskell or
`.scad` files. There is no `eval`, arbitrary imports, filesystem or network access.
Current limits: 32 KiB UTF-8 source, 8,192 tokens, 256 statements, depth 32,
4,096 expanded shape nodes, 200,000 estimated faces, repeat count 64 and curve
segments up to 4,096 (default 48), additionally bounded by the face budget. The normal expression and document limits also apply.
The supported conditional, loop and profile operations remain bounded. General
user-defined native functions, arbitrary loops and implicit surfaces remain ahead.

![Independent source editor, solid preview and local parameter controls](images/code-editor.png)

## Reference ideas and implementation boundary

These comparisons concern public documentation, not copied implementation:

- [OpenSCAD](https://github.com/openscad/openscad): retained declarative source,
  parameter-driven reuse, CSG and nested transforms. Its implementation was not
  used. Our language is independent and does not promise OpenSCAD compatibility.
- [JSCAD](https://github.com/jscad/OpenJSCAD.org): separate reusable modeling
  modules from browser and command-line hosts. Its MIT project is a potential
  permissive ecosystem reference; no JSCAD code or dependency was added here.
- [ImplicitCAD](https://github.com/Haskell-Things/ImplicitCAD): programmatic reuse,
  rounded constructions, twisted extrusion and implicit functions whose zero
  boundary describes a surface. This AGPL project is an ideas-only reference;
  no implementation was read or incorporated. An optional future implicit backend
  must specify field units, bounds, meshing tolerance and collision validation.
  It must retain the source definition rather than pretending a sampled mesh is
  an exact B-rep. No implicit backend has been adopted.

The first milestone uses our existing BSD core and Apache-licensed Manifold;
there are no new production dependencies. See [CAD strategy](PARAMETRIC-CAD-STRATEGY.md)
and the [MCP interface](MCP.md) for the shared headless path.

The Code an object dialog now includes 38 original examples: primitives, units,
forward references, mounting plates, slotted plates, polar bolt flanges, symmetric vented plates,
support-free horizontal bores, washers, spacers, sleeves, brackets, trays,
lids, handles, clips, guides, patterns and Boolean constructions. Choosing one
replaces only the current draft; Preview is noncommitting. New created code bodies
are placed on the workplane; subsequent definition edits preserve their pose.
The core exports `codeExamples` and `codeExampleProgram(id)`; MCP `cad_code_help`
returns the same sources with locale-specific titles. Every shipped example is
compiled, evaluated and STL-round-tripped as a positive-volume solid in tests.

Source interchange now supports the documented OpenSCAD/JSCAD subsets. Code Import
accepts .scad, .js, .jscad, .cadcode and kernelCAD's .ts. Source Export offers native editable source
or evaluated OpenSCAD/JSCAD snapshots. `extrude(height, [[x,y], ...])` builds a
simple planar polygon, with 3–256 points. See [converter coverage](CODE-CONVERTERS.md)
for exact limits, parameter semantics, provenance and the VPS ingestion interface.

## Numbers changed from the view

A face of a code object offers the numbers that made it in the selection bar (second tap on the body): "Height 20",
"Hole Ø 5.1". The arrow changes one; Apply is one Undo step. A number written in the call changes there; a value worked out
from one parameter or constant (`pin_bore/2`, `wall_top/2`) changes that parameter or constant, a parameter where its value
is set (the object's own parameters, else the `param` line); a number added to a computed value (`floor_z + 10 mm`) changes
itself. What cannot be mapped is offered with the reason instead. Only the digits change, so comments and formatting
stay. The parser keeps the text range of each call and argument (`codeSourceMap`), and the compiler which call and loop
pass made each shape, so a face's name (which ignores numbers) leads back to its call. The same by command
(`script-number`, see the [terminal guide](TERMINAL-WORKSPACE.md#numbers-inside-a-script-body)), over MCP
(`cad_script_number`) and in the CLI. Structural edits (new calls, moving code) stay in the code workspace.
Also supported (P13b): point lists (`extrude`, `revolve`, `polyhedron`, `loft`, `polygon2d`) and profile numbers
(`circle2d`, `rectangle2d`, `move2d`, `rotate2d`, `offset2d`, `text2d`, `spurGear2d`), repeat spacing arrows on copy 0
(placed on copy 1), changing a design parameter that drives a script parameter (`param:<name>`), multi-spot rim placement
for hidden bores, and finer handle steps for small values.

## Blocks and pseudocode

[Block modelling](CAD-BLOCKS.md) compiles nesting block programs into
this language, with parametric OpenSCAD/JSCAD exports from the same tree.

## Code alongside manual modeling

[Model source](UNIFIED-DESIGN-SOURCE.md) is the design-level companion to Code an
object. It keeps GUI edits and retained source synchronized, embeds native code
bodies as multiline templates and applies an accepted source change as one saved
modeling step. It does not require exporting/reimporting the project.

## Retained planar profiles

Profiles can contain holes, planar Booleans and hulls before extrusion or
revolution. Their scalar expressions remain driven by code parameters:

```text
param width: mm = 40;
param bore: mm = 5;
param height: mm = 8;
return extrudeProfile(height,
  subtract2d(rectangle2d(width, 30, true), circle2d(bore, 48)));
```

`extrudeProfile(height, profile[, twistDegrees, steps, topScaleX, topScaleY])`
starts at Z=0; positive twist follows the right-hand convention.
`revolve(profile[, angleDegrees, segmentsPerFullTurn])` revolves one-sided radial
X coordinates around the profile Y axis and maps that axis to world Z.
Complete 360-degree turns also accept wholly nonpositive radial profiles,
reflected before revolution; crossing-axis and negative partial-turn profiles
remain refused.
Use `move2d`, `rotate2d`, `scale2d`, `union2d`, `subtract2d`, `intersect2d`,
`hull2d`, `polygon2d(points[, indexPaths])` and `teardrop2d(radius[, overhangDeg, segments])`
for profiles. `teardrop2d` creates a circular hole profile with a tangent gabled
roof along `+Y` (default 45° from vertical, 20°–75° allowed) so horizontal holes
print cleanly without supports (use `43` for strict margin below 45°). Starting
in document version 112, `let` statements may also bind reusable 2D profiles
(e.g. `let bore = teardrop2d(7.4, 43);`) and reference them inside `extrudeProfile`,
`revolve`, `sweep`, `coil`, and 2D profile combinators (`union2d`, `move2d`, `offset2d`, …).
Starting in document version 121, three mechanical 2D profile primitives are also
built in: `slot2d(length, width[, segments])` creates a centered stadium/obround
slot along X with semicircular end caps (`length >= width`),
`roundedRectangle2d(width, depth, radius[, segments])` creates a centered
rectangle with quarter-circle corner arcs (`0 <= radius <= min(width, depth)/2`),
and `regularPolygon2d(sides, acrossFlats[, acrossCorners])` creates a centered
regular 3–64-sided polygon sized across flats by default (flat top and bottom
edges, e.g. hex nut pockets) or across corners when `acrossCorners` is `1`.
Both `slot2d` and `roundedRectangle2d` attach exact arc metadata (`ProfileArcs`),
so exact B-rep builds, STEP exports, and exact 2D technical drawings preserve
true cylindrical faces and circular arcs rather than polygon facets.
Starting in document version 122, four pattern and symmetry combinators are also
built in: `polarRepeat(count, [ax, ay, az], shape[, sweep])` repeats a 3D shape
around an axis through the origin (`1..64` copies; default `sweep = 360` deg with
equal spacing `360 / count`, or endpoint-inclusive spacing `sweep / (count - 1)`
for partial sweeps), `polarRepeat2d(count, profile[, sweep])` repeats a 2D profile
around `(0, 0)` with the same sweep rule, `repeat2d(count, dx, dy, profile)`
repeats a 2D profile linearly (`1..64` copies), and `mirror2d(nx, ny, profile)`
reflects a 2D profile across the line through the origin perpendicular to
`[nx, ny]` while preserving exact arc geometry and `+Z` extrusion orientation.
See [converter coverage](CODE-CONVERTERS.md#profile-engine-and-measured-coverage--2026-11-14)
for tessellation differences, resource limits and export gaps.

`spurGear2d(module, teeth[, pressureAngleDeg, backlash])` returns an involute
spur-gear profile generated by a standard basic rack (addendum 1·m, dedendum
1.25·m), including trochoidal root fillets and low-tooth-count undercut. Tooth 0
is centred on +X. Defaults are 20° and 0 mm; teeth are 6–200. Gears of equal
module and pressure angle mesh at centre distance `module*(z1+z2)/2`; turn an
even-toothed driven gear by `180/z2` degrees so a tooth space faces the driver.
`internalSpurGear2d(...)` returns the matching ring-gear tooth-space cutter to
subtract from a disc. Both resolve to ordinary polygons, so OpenSCAD/JSCAD export
is an evaluated snapshot. Profile generation is adapted MIT code from kernelCAD.

The native profile language also supports `text2d("label", size, "sans", "center",
"baseline", spacing, curveSteps)`, `offset2d(distance, roundFlag, segments, profile)`,
`minkowski2d`, `choose2d`, `forRange2d` and `forValues2d`. Fonts are `sans`, `serif`
or `mono`; alignment strings and text remain literal source values. Numbers and
profile choices can depend on code parameters. New 3D operations are
`minkowski(a,b,...)`, `polyhedron(points,faces)` (native faces counterclockwise from
outside), `mirror([nx,ny,nz],shape)`, `axisRotate([nx,ny,nz],angle,shape)` and
`resize([width,depth,height],shape)` (zero preserves an axis). These use actual solid
geometry and existing worker/preflight/history/collision boundaries. Unsupported
foreign export operations fail explicitly; see CODE-CONVERTERS.md.

## Derived expressions and additional construction

`const span: scalar = i * width;` declares a bounded derived numeric expression.
It resolves when consumed, including inside a loop binding `i`, and does not add
an editable GUI parameter. `param` declarations remain the public input controls.
Syntax trees are cached separately from values; dependency cycles and work budgets
still apply.

`affine([m00,m01,m02,tx,m10,m11,m12,ty,m20,m21,m22,tz], shape)`
retains a row-major affine transform. `affine2d(a,b,tx,c,d,ty,profile)` applies its
planar counterpart. `resize([x,y,z],[true,true,false],shape)` optionally scales
zero target axes by the largest scale factor among specified target dimensions. Existing two-argument
resize keeps its previous behavior.

`polygonGenerated2d(pointRange(i,start,end,step,point(x,y)))` retains generated
vertices. `pointValues`, `pointConcat` and `pointChoose` also compose point lists.
Native scalar `sumRange` and `filterAt` provide bounded reductions/filtered indices.
These are produced by supported SCAD comprehensions and remain parametric.

`assertCode(condition, "message", shape)` and `assert2d` retain source assertions.
A message can use `formatSCAD("width=",width)` for reference-compatible numeric
lettering/diagnostics; existing `formatText` keeps native number formatting.
Signed revolutions and wholly negative radial profiles are supported. A profile
crossing the radial axis is diagnosed rather than replaced with a solid.

### Lazy scalar aliases

`const name = expression;` names a scalar expression without exposing another
editable parameter. Aliases may read parameters and other aliases; parameter
definitions can read aliases in their global scope. They resolve only when used in the active
shape/profile branch, so inactive assertions and invalid numeric domains stay
inactive. In a loop, resolution and caching use that iteration's binding scope.

```cad
param width: mm = 20;
const half = width / 2;
return box(width, half, 2);
```

Aliases share the existing source, token and 256-statement budgets. Every
expression remains limited to 1,024 characters; alias cycles and dependency
chains beyond 32 are refused, and resolution uses a 65,536 scalar-work guard in addition to the 16,384-step
shape evaluation budget. The importer uses aliases to avoid repeating large
symbolic formulas. No source defaults or geometry limits are changed.

Named shapes are also resolved in the consuming loop scope. Their active declaration
graph is checked for unknown names/cycles; inactive conditional branches and
loop-dependent references are checked when consumed. `assertValue(condition,value[,message])`
checks lazily, including an optional literal or `formatSCAD` diagnostic message.
Text in this expression form is diagnostic data; it cannot supply a numeric
modeling argument or execute code.

## Evaluated profile resize

`resize2d(width,depth,autoX,autoY,profile)` resizes the evaluated profile, including
its boolean cuts and offsets. Zero targets keep their size unless the matching
auto flag is true. Automatic axes follow the largest specified scale factor;
all-zero targets are an identity. Empty input stays empty. The existing
`resize([x,y,z],[autoX,autoY,autoZ],shape)` follows the same rule in 3D.

SCAD import/export retains these operations and parameter dependencies. JSCAD
export of resize remains explicitly unsupported until it has evaluated bounds;
conservative profile bounds must not be used to guess the scaling of a cut body.

OpenSCAD Boolean options such as `center` use actual Boolean values; numeric
`center=1` means the default false. Numeric entries inside a resize auto vector
use their nonzero values, while a numeric scalar `auto` is ignored. Explicit
fractional extrusion slices are truncated. Nonpositive slice counts for straight,
untwisted, untapered extrusions use an equivalent one-step construction. Automatic
slices for twisted/tapered profiles remain part of the tessellation gap.


## Matched-section lofts

`loft([section0, section1, ...])` constructs a capped solid from matching closed
XY rings, each a list of `[x,y,z]` points. Coordinates may reference native numeric
parameters. Each section lies on one Z plane; section heights must be strictly
ordered, vertex counts must match, and winding must be consistent. Consistently
clockwise or descending sections are normalized. Concave rings are supported;
self-crossing rings, repeated edges and mixed winding are rejected. The constructor
retains authored vertex correspondence: vertex *i* of a section is joined to vertex *i*
of the next.

**Side surfaces are ruled (CAD Script revision 2, 2026-11-26).** Each side quad between
two sections is the ruled (bilinear) surface through its four corners, the surface
kernelCAD's `loft(…, { ruled: true })` and the exact kernel's ruled loft build. Where
the quad is planar (sections that are scaled or shifted, not turned) that is two
triangles. Where one section is turned against the next the quad is twisted: the mesh
then fans four triangles around the mean of its corners, which has exactly the ruled
surface's volume (its area is the ruled area to about 1e-3), and the exact backend
builds the ruled surface itself (volume and area exact). For a 10-gon of radius 82 at
z 0 and a 10-gon of radius 77.9 turned by π/10 at z 150 the volume is
h/6 · (A₀ + 4A½ + A₁) = 2,772,519.67 mm³.

Programs saved before revision 2 keep **revision 1** lofts: every side quad is split
along the diagonal from vertex *j* of a section to vertex *j*+1 of the next (as JSCAD's
`extrudeFromSlices` does), 2,678,272.48 mm³ for the example above; the other diagonal
would give 2,866,766.86. See [Language revisions](#language-revisions) for which
programs use which, and how to upgrade.

### Smooth lofts

`smoothLoft([section0, section1, ...])` (2026-11-26) takes the same sections as `loft` and
joins them with one smooth surface instead of ruled sides: kernelCAD's default
(`loft(…, { ruled: false })`) and the exact kernel's smooth loft. Vertex *i* of every section
lies on one curve, a B-spline that interpolates vertex *i* of each section:

- degree min(3, sections − 1): two sections give exactly the ruled `loft`, three a quadratic;
- section parameters by chord length: for each vertex, the cumulative 3D distance from
  section to section, normalized to 0..1; the parameters are the mean over the vertices, with
  the vertex before the last (authored index *count* − 2, where the kernel's section curve starts
  and closes) counted twice;
- knots by averaging those parameters (Piegl & Tiller, eq. 9.8), clamped at both ends;
- global interpolation: each curve passes through its vertex of every section.

Every side face is straight across (between the curves of vertex *i* and *i* + 1 at the same
parameter) and curved along the loft, and every slice of constant parameter is a planar polygon
at one Z. This is the surface SMLib (and so the lab's native kernelCAD build) produces, checked
control point by control point against the kernel's STEP output; the exact backend builds it
with the kernel's smooth loft and refuses the solid if its volume differs from the surface's
exact volume (`smoothLoftVolume`, the integral of slice area times dz, exact by Gauss-Legendre)
by more than 1e-7.

The mesh slices the surface at every section, at every knot and in between, so that along each
vertex curve the chord sag is at most **1e-4 of the smallest section's XY diagonal**
(`SMOOTH_LOFT_TOLERANCE`; per polynomial piece h²/8 · max |C″|, at most 256 slices per piece).
Consecutive slices are joined like ruled loft sections (planar quads as two triangles, twisted
ones as a fan around their centre), so the mesh is closed and manifold and passes through every
authored section. Volumes are typically within 1e-4 of the exact surface's (for the catalog's
wind turbine blades, 3.7e-6 to 6.3e-5).

The surface must rise along Z everywhere: sections close together in Z but far apart in XY can
make the interpolating curves turn back, which is refused ("Smooth loft folds back along Z").
A slice that would cross itself is refused too. Booleans, transforms and every other function
treat a smooth loft like any other solid.

`smoothLoft` is the same in both [language revisions](#language-revisions). A document that
holds a program calling `smoothLoft` is **document version 43**; `checkDocument` refuses
`smoothLoft` below 43, and SDKs that predate it refuse version 43 ("unsupported format, version
or units") as well as the function itself ("Unknown modeling function"). Documents without
`smoothLoft` keep their version.

### Loft pairing

`loft([section0, ...], {pairing: "closest"})` and `smoothLoft([...], {pairing: "closest"})`
(2026-11-27) choose which vertices of neighbouring sections are joined. The default,
`{pairing: "authored"}` or no option, joins vertex *i* to vertex *i* as written (everything
above). `"closest"` pairs sections the way OpenCASCADE's `BRepOffsetAPI_ThruSections` does, for
programs converted from models written against that loft:

- the first section keeps its start and direction;
- each following section is re-started at the vertex, and run in the direction (forward or
  backward), that minimizes the sum of distances from its vertices to the previous section's
  (as re-started), after shifting it in the first section's plane so that the two outlines'
  centroids (length-weighted, of the outline as a curve) line up;
- a tie keeps the first candidate in the order start 0 forward, start 0 backward, start 1
  forward, and so on.

A section drawn the other way round is turned to match, so `"closest"` accepts sections of mixed
winding that an authored loft refuses; after re-starting, the sections must pass the same checks
as authored ones (one winding, simple, ordered along Z), otherwise the loft is refused. Side
surfaces (ruled, triangulated in revision 1, or smooth) are then built exactly as for authored
sections. The mesh and the exact backend use one rule: the exact backend passes the authored
sections to the exact kernel's `loft(…, {pairing: 'closest'})`, and the mesh applies the same
computation (`closestLoftOrders`, operation for operation) before meshing; the exact solid is
refused unless its volume equals the mesh's ruled volume (1e-7) or, for `smoothLoft`, the
smooth surface's exact volume. A re-started smooth loft's section curves start and close at the
last vertex (the kernel builds the re-started sections as wires of lines), so its surface can
differ slightly from the authored one even where no section moves. CAD Script sections are
always straight-edged single outlines, so none of the kernel's refusals for curved or
multi-outline sections apply. Example: a square drawn from its second corner on top of one drawn
from its first gives a prism with `"closest"`, and a twisted solid as authored.

The [.kcad.ts converter](CODE-CONVERTERS.md#kernelcad-kcadts-models-2026-11-24) writes
`{pairing: "closest"}` on every loft it converts. Where two starts are (nearly) equally close, as
for outlines turned by half a step, rounding the coordinates to the converter's usual 1e-6 mm could
pick the other one, so the sections of such a loft are written with every digit. A document that holds a program with a pairing
option (either value) is **document version 46**; `checkDocument` refuses it below 46, and SDKs
that predate it refuse version 46 ("unsupported format, version or units") as well as the option
itself. Programs without the option, and documents without such programs, are unchanged and keep
their version; the option changes no program revision.

### Sweeps

`sweep(profile, path, {twist: 90, scale: 0.5, segments: 96})` (2026-12-22) moves a 2D profile along a path. The path is a
list of points; `arc([via], [to])` in place of a point is a circular arc through `via` that ends at `to`:

```text
return sweep(circle2d(5, 96), [[0,0,0], [0,0,20], arc([5.857864376,0,34.142135624], [20,0,40]), [50,0,40]]);
```

The profile's origin runs on the path. Its Y axis points up at the start, or along +Y where the path rises steeper than
about 65 degrees, and from there turns only as much as the path does. Lines and arcs may meet in a corner, which is mitred. An
arc runs on straight past its corner as far as the mitre plane; where its inside does not fit the other side there, a small flat step stays. A path that ends where it starts closes. The path may turn in any
direction, corners included; round a ring that leaves its plane the profile is turned a little, evenly, so that its end fits its
start, and only round profiles go round such a ring with corners. Paths with corners and closed paths cannot twist or change size. `twist` (degrees) and `scale` (size at the end) change evenly
along the length; `segments` (16 to 2,048) is how finely the triangle mesh follows the path. A sweep that would run through
itself is refused.

The exact kernel makes true surfaces from lines and arcs, not facets. A path with corners that leaves its plane or has one at an arc, is swept part
by part, cut at the mitre planes and joined; the parts of round profiles are sewn along their outlines, which gives their faces lines along the pipe. Splines are not available as paths.
OpenSCAD and JSCAD get a sweep as polyhedra; one of text, or of an offset, resized or hulled outline, is refused there. A document that holds a program calling `sweep` is **document version 88**;
`checkDocument` refuses it below 88.

### Outlines with arcs

`path2d([[x, y], ..., arc([via], [to]), ...], segments)` (2026-12-22) is a closed outline of lines and circular arcs, for every
place that takes a profile. It starts with a point; the last entry is joined to it by a line, unless it ends there:

```text
return extrudeProfile(10, path2d([[-5,-5], [5,-5], arc([10,0],[5,5]), [-5,5], arc([-10,0],[-5,-5])]));
```

The exact kernel builds true arcs. The mesh kernel and the exports draw them with `segments` steps of a full turn (8 to 2,048,
96 when left out). `sweep-path` writes sketch outlines this way, so that their arcs stay round. A document that holds a program
calling `path2d` is **document version 89**; `checkDocument` refuses it below 89.

For `loft` and `smoothLoft`, the existing source/token/mesh budgets still apply. Additional loft limits are
128 sections, 256 vertices per section, 4,096 total vertices and 131,072 section
intersection comparisons. No input is resampled to fit. Native edits retain their
parameters and history. SCAD/JSCAD exports are evaluated polyhedron snapshots;
the existing polyhedron import budgets can reject large exported snapshots.

The JSCAD converter supports bounded `extrudeFromSlices` procedures with explicit
callbacks returning `slice.fromPoints` or `null` for intermediate sections.
`slice.transform`, 2D/3D point input, translation/scaling matrices and safe record
spread are supported. Both caps are required; inside-out JSCAD shells are rejected rather than silently
reoriented. General tilted sections, changing
vertex counts, section holes, default callbacks and open/closed sweep modes remain
gaps. The full archived nuts-and-bolts demonstration still exceeds existing work
or generated-source budgets; its authored resolution is not reduced silently.

### Threads and coils

`thread(diameter, pitch, length, {type: "internal", hand: "left", clearance: 0.1, ends: "start", angle: 90, segments: 72})`
(2026-12-22; custom `angle` in document version 111) is a V-thread (default 60 degrees ISO metric) about Z, from z = 0 to `length`; every option may be left out:

```text
param gap: mm = 0.2 fit "Thread clearance";
let bolt = thread(14, 2.5, 20, {angle: 90, clearance: gap});
let nut = subtract(cylinder(11, 10, 72), move([0, 0, -5], thread(14, 2.5, 10, {type: "internal", angle: 90, clearance: gap})));
return union(bolt, move([28, 0, 5], nut));
```

- An external thread is a solid rod: crest at the diameter, root 0.61343 pitches further in for 60° ISO 724 (d3), both flat.
- `type: "internal"` is the solid to take away from a body: 0.54127 pitches deep for 60° (D1).
- `angle` is the included flank angle in degrees (25 to 120, default 60). `angle: 90` gives 45-degree flanks that print cleanly on FDM printers without overhangs; using `angle` makes the document version 111.
- `clearance` is the gap to the ideal thread, measured square to its faces and all round; a bolt and a nut that both have
  0.1 mm are 0.2 mm apart. A clearance that would leave too little thread depth is refused.
- `ends` says which ends have a lead-in of 45 degrees: `"both"` (the default), `"start"` (z = 0), `"end"` or `"none"`. An
  external thread is bevelled there, down to its root, which also serves as run-out before a head. An internal one is
  widened, and reaches a tenth of a pitch past the face so that the cut runs cleanly through it.
- The middle of the crest is at angle 0 where z = 0, so threads of one size mesh when they start whole pitches apart.
- At most 250 turns.

`coil(profile, radius, pitch, turns, {endRadius: 5, hand: "left", segments: 72})` winds a 2D profile about Z: a spring. The
profile stands upright, x outwards and y up, its origin `radius` from the axis (at the end `endRadius`, changing evenly). It is
measured square to the wire, so `circle2d(1, 48)` gives a round wire of 2 mm. The first section's middle is at z = 0, the
ends are cut square. Turns that would touch, and coils that reach their axis, are refused; with `pitch` 0 and an `endRadius` a
coil is a flat spiral.

```text
return coil(circle2d(1, 48), 10, 4, 6, {endRadius: 6});
```

Both are true helical surfaces on the exact kernel, splines within 3e-7 of the radius, not facets. The exact kernel winds
profiles of straight lines and circular arcs; others (a scaled circle) are refused there, and the mesh kernel builds them.
A document that uses either is version 90 (version 111 when `angle` is given). OpenSCAD and JSCAD exports refuse them.

In the terminal: `thread M8 20 gap 0.1`, `thread 14x2.5 20 gap 0.2 printable`, `thread M8x1 through 10 at 0,0,5 in Block`, `coil 10 wire 2 turns 6 pitch 4 end 6`.

### Ribs

`rib(body, line, thickness, {direction: [0, 0, -1], draft: 1})` (2026-12-22) is the body with a wall along an open line. The
wall runs on to the walls of the body at both ends and to whatever lies in its direction, and stops there:

```text
let tray = subtract(move([0, 0, 15], box(60, 40, 30)), move([0, 0, 23], box(54, 34, 40)));
return rib(tray, [[-5, 3, 20], [5, 3, 20]], 2, {draft: 1});
```

- The line is written like the path of `sweep`: points, and `arc(via, to)`. It lies in one plane. Its thickness is spread
  evenly to both sides.
- `direction` (default down) points from the line to the body. Square to the plane of the line it makes a web, in that
  plane a gusset. Beside one straight line it may point anywhere but along it.
- `draft` in degrees leans both sides outwards on the way from the line.
- Only the rooms of the body that the drawn part of the line runs through are filled.

Refused on both kernels: a wall that the body does not close in (it would run past the body), a line inside the body, a
draft with arcs or with a bent gusset, and a gusset with arcs. A document with `rib` is version 91. OpenSCAD and JSCAD
exports refuse it.

The `rib` feature does the same with a sketch: `rib "Tray" "Middle" 2 back draft 1`. It follows the line and the body. The
side is `back` or `front` of the sketch plane (a web), or `left` or `right` of the line in it (a gusset).

### Fits by name (document version 69)

A parameter in mm can name a printer fit: `param stud_diameter: mm = 4.9 fit "Brick stud";`. Alone, the script uses its default
(4.9). In a model with an active printer profile (`printer`, PARAMETRIC-MODEL.md) the body takes the profile's value for that
fit as the parameter's override after every change, so another printer needs no change in the script; setting it by hand is
refused with where to change it. Fits: Brick stud, Brick socket, Brick pin hole, M3 loose, 608 bearing press fit, 3 mm dowel pin
(`printer fits`). A document with such a script is version 69. The plays of printed joints are fits too (Snap fit play, Twist lock
play, Print-in-place gap, Dovetail play, P37): the scripts `joint add` writes name them, and a profile that holds one is version 71.
The brick fits' former names ("LEGO stud", "LEGO socket", "Technic pin", and the German ones) still name the same fits, so older
scripts build unchanged; a script that names a brick fit by its new name makes the document version 73.
With a profile active, the arrow on a fit-bound number in the view (P13) changes the fit in the profile, set by hand with the date.

### Language revisions

A code object stores `program.version`, the CAD Script revision it is written in.
Revision 2 changed only `loft` (above); every other function is the same in both.

| Revision | `loft` side quads | Written by |
| --- | --- | --- |
| 1 | two triangles along a fixed diagonal | programs saved before 2026-11-26; JSCAD slice imports (JSCAD triangulates the same way); every program without a `loft` call |
| 2 | ruled surfaces | new or edited programs that call `loft`, the kernelCAD converter |

The revision belongs to the program, not to the document, so old and new lofts can sit
in one document without either changing. The session applies these rules on every edit:

- A program that does not call `loft` (anywhere in its source, whatever its parameters
  choose) is stored as revision 1, where both revisions agree. Projects without lofts
  therefore keep their document version and stay readable by older SDKs.
- New code (the code panel and workspace, `.cadcode` imports, the MCP tools,
  `scripts/convert-code.mjs`, the kernelCAD converter) is written in
  `CAD_SCRIPT_REVISION` (2). Copy, paste, duplicate and JSCAD imports keep the revision
  they have.
- Editing a program never introduces revision-1 lofts: adding a `loft` to a program that
  had none gives a ruled loft. A program that already called `loft` at revision 1 keeps
  revision 1 when edited, so its geometry only changes where its source does.
- A document that holds a revision-2 program is document version 42
  ([PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md#document-versions)); `checkDocument` refuses
  revision 2 below 42. SDKs from before revision 2 refuse version 42 ("unsupported format,
  version or units") and revision-2 programs ("Unsupported code program schema"); they never
  build a ruled loft along the diagonal.

Opening a project never changes a program's revision. To rebuild saved lofts as ruled
surfaces, open the code object and choose **Upgrade lofts to ruled surfaces** (shown only
for revision-1 programs with a `loft`), run the shared command `upgrade-lofts [all|"name"|id ...]` (terminal, command palette, MCP
`cad_run_commands`, CLI), or call `session.upgradeLofts(ids?)`: one Undo step
labelled "Upgrade lofts to ruled surfaces" that sets the selected (or every) such program to
revision 2 and raises the document to version 42; Undo restores the triangulated lofts and
the document version. Model source writes a revision-2 program as
`code(id, {...}, source, overrides, 2)`; four arguments mean revision 1.

### Bounded extrema and elliptical tapers

`minRange(i,start,end,step,value)` and `maxRange(...)` retain an extrema reduction.
The six-argument form inserts a predicate before `value`. Reductions preserve the
value's units, bind the index only inside the predicate/value, and visit at most
256 inputs under the expression work budget. Empty native reductions fail;
OpenSCAD list reductions retain undefined/guard behavior for empty results.

`ellipticFrustum(rx0,ry0,rx1,ry1,height[,segments,startAngle,endAngle,angularSegments])` retains the dimensions of an
elliptical taper. It uses centered Z placement and 4–4096 segments, subject to the
normal face budget. Ends accept two positive radii or a point `[0,0]`; line ends
are not supported. Construction produces an indexed mesh in linear space/time,
without expanding thousands of coordinates into the source. Large evaluated
polyhedron exports may exceed the existing reimport source/point budgets.

### Curved solid constructors

- `torus(majorRadius, tubeRadius [, tubeSegments, ringSegments, tubeRotation,
  sweep, start])` retains ring dimensions and angles. Angles use degrees; default
  angles are 0/360/0. Tube radius must be smaller than major radius. Segment
  defaults are 48; sweep zero contributes empty geometry. Partial rings are capped.
- `ellipsoid(radiusX, radiusY, radiusZ [, segments])` retains three radii with
  explicit latitude/longitude tessellation. A zero radius contributes empty
  geometry. It differs from the historical native `sphere` mesh, which is unchanged.
- `roundedCylinder(radius, height, capHeight [, segments])` retains a cylinder
  with elliptical rounded end caps. This is a capsule-like cap, not an edge fillet.
  Cap height must be smaller than the radius and half the total height. Zero cap
  height gives a straight cylinder using the requested segment count.

All constructors lower to existing shape/profile representations and remain under
normal source, expression, face and evaluated-geometry budgets. Ellipsoid face
cost is checked before mesh allocation. Source and parameter definitions survive
history; large evaluated polyhedron exports can still exceed reimport text limits.

### Elliptical angular sectors

`ellipticFrustum` accepts optional start/end angles in degrees after the segment
count. Defaults remain 0 and 360. Endpoints wrap; equal endpoints denote a full
turn. The count describes a full turn, with angular sectors using its proportional
integer part. At least one side segment is required; increase the count for a
very narrow sector. Caps and radial cut faces are triangulated explicitly,
including cases where changing ellipse proportions twist a radial face.

Full-turn calls keep their existing sampling/order. Angular dimensions and radii
remain editable source parameters; normal source, face and evaluation budgets
are unchanged. Collision preparation remains separately qualified and can refuse
a valid rendered construction when no accurate collider is available.

An optional final `angularSegments` overrides the number of sector intervals
directly (1–4096). JSCAD snapshots supply this count calculated in source radians,
so conversion to degrees cannot change tessellation at integer boundaries.
Native parametric models can omit it to retain density-based angular refinement.

### Reviewed archive package namespaces

`scripts/lib/openscad-bundle-namespace.mjs` assembles supplied originals beneath
one explicit checkout-directory name. For a source containing
`include <openscad-new-dimensions/constants.scad>`, retain virtual file keys such
as `openscad-new-dimensions/demo/demo.scad` and
`openscad-new-dimensions/constants.scad`. The existing bundle importer first
checks a relative candidate, then an exact supplied bundle-root candidate.
There is no suffix search, prefix stripping, ambient filesystem or URL loading.

The assembly helper rejects escaped package/file paths, normalized collisions
and accessor records. It preserves every source string and declared SHA256;
the result still requires `importOpenSCADBundle` verification of all originals,
including unused files, and unchanged byte/depth/work guards. Archive licence
review remains separate from bundle assembly and from actual mesh qualification.

The reviewed new-dimensions demo now clears its misassembled package paths,
but actual conversion refuses unsupported `parent_module(2)` at
`label.scad:21:32`. Mesh/editor/preview gates do not run after that refusal;
this correction adds no admitted model. See
`docs/evidence/package-namespace-and-wall01-trace-2026-11-15.json` for the exact
source hashes, safety tests and independent Wall01 source-to-output contact trace.


LEGO® and Technic are trademarks of the LEGO Group, which does not sponsor, authorize or endorse this project.
