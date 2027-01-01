# CAD Script & Code Mode

CrispCAD includes a deterministic, sandboxed parametric modeling language (**CAD Script**) that works side-by-side with direct modeling, the CLI, and MCP automation. You can also author or import **OpenSCAD**, **JSCAD**, and **kernelCAD** source directly inside the Code editor.

For multi-part assemblies, reusable libraries, and batch engineering checks, see the [Engineering CLI Guide](ENGINEERING.md). For using scripts alongside direct GUI edits, see [Model Source](UNIFIED-DESIGN-SOURCE.md).

---

## 1. Getting Started

Open the code editor in any of three ways:

- **Code dialog:** Click **Code** in the workbench toolbar (or **Object › Code an Object…** on macOS).
- **Persistent Code Workspace:** Open the command palette (`⌘K` / `Ctrl+K`) and run **Code workspace**, or type `code` in the Terminal dock. The workspace stays open beside the 3D viewport and keeps your draft across edits.
- **Reopen an existing code object:** Select the object and click **Code**, or expand **Code & parameters** in the Objects tree.

Preview updates automatically after a brief typing pause without creating undo history. Clicking **Create** or **Update** validates the entire model and records one undoable edit.

![Code editor with live solid preview and parameter controls](images/code-editor.png)

### Your First Parametric Part

```cad
param width: mm = 60;
param depth: mm = 30;
param thickness: mm = 5;
param bore: mm = 3;

let plate = move([0, 0, thickness / 2], box(width, depth, thickness));
let holes = move([-20, 0, thickness / 2],
  repeat(3, [20, 0, 0], cylinder(bore, thickness * 2)));

return subtract(plate, holes);
```

Every `param` declaration automatically creates a labeled numeric input beside the editor. Override any value to test variations, or clear the field to revert to the script's default.

You can also start from any of the **38 built-in examples** in the editor's Examples dropdown (mounting plates, slotted brackets, flanges, gears, threads, springs, enclosures, and mechanisms), or open [coded-three-bore-plate.bcad](../examples/coded-three-bore-plate.bcad).

### Editor Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+Enter` / `⌘+Enter` | Refresh preview immediately |
| `Ctrl+Space` | Autocomplete functions, parameters, and local names |
| `Ctrl+/` / `⌘+/` | Toggle line comments |
| `Ctrl+F` / `⌘+F` | Find and replace |
| `Tab` / `Shift+Tab` | Indent / outdent selection |

### Direct Face-to-Code Editing

You do not need to reopen the code editor just to tweak a dimension:

1. Select a coded body and tap a face a second time (or press `Enter` and click a face).
2. In the selection bar, pick the dimension label that generated that face (for example, **Height 20** or **Hole Ø 5.1**).
3. Drag the arrow or type a new value and click **Apply**.

CrispCAD updates only the relevant numeric literal or `param` value while keeping comments, formatting, and downstream features intact. The same workflow is available via `script-number` in the terminal and `cad_script_number` over MCP.

---

## 2. Language Fundamentals

### Declarations & Structure

- `param name: unit = expression;` — Public editable input shown in the UI and accepted by CLI/MCP overrides.
- `param name: mm = 4.9 fit "Brick stud";` — Parameter automatically linked to the active printer profile's calibrated fit value (falls back to `4.9` when no printer profile is active). Run `printer fits` to see available fit names (e.g., `Brick stud`, `Brick socket`, `Brick pin hole`, `M3 loose`, `608 bearing press fit`, `3 mm dowel pin`, `Thread clearance`, `Snap fit play`, `Twist lock play`, `Print-in-place gap`, `Dovetail play`).
- `const name = expression;` (or `const name: unit = expression;`) — Private derived expression evaluated lazily when used. Does not add a UI parameter field.
- `let name = shapeOrProfile;` — Names a reusable 3D solid or 2D profile. Forward references are allowed; dependency cycles and duplicate declarations are reported as errors.
- `return shape;` — Required final statement returning the solid built by the script.
- `// comment` — Single-line comment.

### Units & Expressions

- **Units:** `mm`, `cm`, `m`, `in`, `deg`, `rad`, `scalar` (dimensionless). Internal lengths are millimetres and angles are degrees.
- **Dimension checking:** Addition and subtraction require compatible units (`width + 5 mm`, not `width + 5`). Bare numbers in a field adopt that field's expected unit.
- **Operators:** `+`, `-`, `*`, `/`, `%`, `<`, `<=`, `>`, `>=`, `==`, `!=`, `&&`, `||`, `!`, and lazy ternary `cond ? a : b`.

---

## 3. API Reference

### 3D Primitives

| Function | Description |
| --- | --- |
| `box(width, depth, height)` | Centered box (`X × Y × Z`). |
| `cylinder(radius, height[, segments])` | Centered cylinder along Z. |
| `frustum(bottom, top, height[, segments])` | Centered cone or frustum along Z; either radius may be `0`. |
| `sphere(radius[, segments])` | Centered sphere. |
| `torus(radius, tube[, tubeSegments, segments, tubeAngle, sweep, start])` | Ring in XY (`tube < radius`). Angles in degrees; defaults `tubeAngle = 0`, `sweep = 360`, `start = 0`. Partial rings are capped. |
| `ellipsoid(rx, ry, rz[, segments])` | Centered ellipsoid with three semi-axis radii. |
| `roundedCylinder(radius, height, round[, segments])` | Cylinder with elliptical domed end caps (`round < radius` and `round < height / 2`). |
| `ellipticFrustum(bottomX, bottomY, topX, topY, height[, segments, start, end, angularSegments])` | Centered elliptical taper or angular sector (`start`/`end` in degrees, defaults `0`–`360`). |
| `polyhedron([[x, y, z], …], [[i, j, k], …])` | Closed manifold mesh from vertex coordinates and outward-wound (CCW) triangle/polygon face indices. |
| `empty()` | Empty solid, useful in conditional branches (`choose`). |

### Extrusions, Revolutions, Sweeps, Lofts, Threads & Ribs

| Function | Description |
| --- | --- |
| `extrude(height, [[x, y], …])` | Extrudes a simple planar polygon (3–256 points) from `Z = 0` to `height`. |
| `extrudeProfile(height, profile[, twist, steps, topScaleX, topScaleY])` | Extrudes any 2D profile (with holes and arcs) from `Z = 0` to `height`. Positive `twist` (degrees) follows the right-hand rule; `topScaleX`/`topScaleY` taper the top. |
| `revolve(profile[, angle, segments])` | Revolves a 2D profile around its Y axis mapped to world Z (`angle` in degrees, default `360`). Profiles must stay on one side of `X = 0`. |
| `sweep(profile, path[, {twist, scale, segments}])` | Sweeps a 2D profile along a 3D path of `[x, y, z]` points and `arc([via], [to])` segments. Repeating the start point closes the loop; corners are mitred. |
| `loft([section0, section1, …][, {pairing}])` | Builds a ruled loft through ordered planar Z sections of equal vertex count. Pass `{pairing: "closest"}` to align starting vertices automatically instead of using authored indices. |
| `smoothLoft([section0, section1, …][, {pairing}])` | Smooth B-spline loft interpolating matching vertices across ordered Z sections (degree `min(3, sections - 1)`). |
| `thread(diameter, pitch, length[, opts])` | Generates an exact helical V-thread along Z from `0` to `length`. Options: `type` (`"external"` \| `"internal"`), `hand` (`"right"` \| `"left"`), `clearance` (normal gap in mm, default `0`), `ends` (`"both"` \| `"start"` \| `"end"` \| `"none"`), `angle` (included flank angle `25`–`120°`, default `60°`; use `90` for support-free 45° FDM printing), `segments` (default `72`). Max 250 turns. |
| `coil(profile, radius, pitch, turns[, opts])` | Winds a 2D profile helically about Z (springs and flat spirals with `pitch = 0`). Options: `endRadius` (tapered radius), `hand` (`"right"` \| `"left"`), `segments` (default `72`). |
| `rib(body, path, thickness[, {direction, draft}])` | Adds a structural web or gusset wall along a planar open path until it meets `body`. `direction` defaults to `[0, 0, -1]`; `draft` tilts side walls outward in degrees. |

#### Example: Printable Threaded Bolt & Nut

```cad
param diameter: mm = 14;
param pitch: mm = 2.5;
param gap: mm = 0.2 fit "Thread clearance";

let bolt = thread(diameter, pitch, 20, {angle: 90, clearance: gap});
let nutBlank = cylinder(11, 10, 72);
let nutCut = move([0, 0, -5], thread(diameter, pitch, 10, {type: "internal", angle: 90, clearance: gap}));
let nut = subtract(nutBlank, nutCut);

return union(bolt, move([28, 0, 5], nut));
```

#### Example: Swept Pipe Elbow

```cad
return sweep(
  circle2d(5, 96),
  [[0, 0, 0], [0, 0, 20], arc([5.858, 0, 34.142], [20, 0, 40]), [50, 0, 40]]
);
```

### Booleans, Convex Hull & Minkowski Sum

| Function | Description |
| --- | --- |
| `union(a, b, …)` | Combines two or more solids. |
| `subtract(base, cut, …)` | Cuts one or more tool solids out of `base`. |
| `intersect(a, b, …)` | Keeps only the volume common to all inputs. |
| `hull(a, …)` | 3D convex hull of one or more solids (supports concave inputs). Lowers exactly to analytical B-rep for common cases (such as 8-sphere rounded boxes and convex polyhedra). |
| `minkowski(a, b, …)` | 3D Minkowski sum (e.g., rounding a box or cylinder with a `sphere(r)`). Lowers directly to exact B-rep surfaces for boxes, spheres, parallel cylinders, parallel slabs, and convex polyhedra. |

#### Example: Exact Rounded Box with `minkowski`

```cad
param w: mm = 40;
param d: mm = 24;
param h: mm = 12;
param r: mm = 2;

return minkowski(box(w - 2 * r, d - 2 * r, h - 2 * r), sphere(r, 32));
```

### 3D Transforms & Patterns

Transforms apply inside-out (`move(..., rotate(..., shape))` rotates first, then moves).

| Function | Description |
| --- | --- |
| `move([x, y, z], shape)` | Translates in millimetres. |
| `rotate([rx, ry, rz], shape)` | Rotates in degrees around X, then Y, then Z. |
| `axisRotate([ax, ay, az], angle, shape)` | Rotates `angle` degrees around an arbitrary axis through the origin. |
| `scale([sx, sy, sz], shape)` | Scales along X, Y, Z (negative values mirror). |
| `mirror([nx, ny, nz], shape)` | Reflects across the plane through the origin with normal `[nx, ny, nz]`. |
| `resize([w, d, h][, [autoX, autoY, autoZ]], shape)` | Resizes a solid to target bounding dimensions (`0` preserves an axis unless its `auto` flag is `true`). |
| `affine([m00, m01, m02, tx, m10, m11, m12, ty, m20, m21, m22, tz], shape)` | Applies a 3×4 row-major affine matrix. |
| `repeat(count, [dx, dy, dz], shape)` | Unions `count` (1–64) linear copies spaced by `[dx, dy, dz]`. |
| `polarRepeat(count, [ax, ay, az], shape[, sweep])` | Unions `count` (1–64) rotational copies around `[ax, ay, az]`. Default `sweep = 360°` spaces copies by `360 / count`; partial sweeps span `0°` to `sweep` inclusively (`sweep / (count - 1)`). |

### Exact B-Rep Finishing (`fillet`, `chamfer`, `shell`)

These three functions execute directly on the exact B-rep kernel and stay parametric with the rest of your script:

| Function | Description |
| --- | --- |
| `fillet(radius, shape[, edges])` | Rounds edges by `radius` mm (or `[startR, endR]` for a variable-radius fillet). Optional `edges`: omit for all sharp edges, pass a face name (`"top"`, `"bottom"`, `"front"`, `"back"`, `"left"`, `"right"`), or an array of edge indices (`[0, 2]`). |
| `chamfer(size, shape[, edges])` | Bevels edges by `size` mm using the same optional `edges` selector as `fillet`. |
| `shell(wall, shape[, openFace])` | Hollows `shape` with uniform wall thickness `wall` mm, optionally leaving `openFace` (e.g. `"top"`) open. |

```cad
let body = box(50, 35, 20);
let rounded = fillet(3, body, "bottom");
return shell(2, rounded, "top");
```

### 2D Profiles, Text & Gears

Use 2D profiles inside `extrudeProfile`, `revolve`, `sweep`, and `coil`, or bind them to `let` variables for reuse.

| Function | Description |
| --- | --- |
| `circle2d(radius[, segments])` | Centered circle. |
| `rectangle2d(width, depth[, center])` | Rectangle; centered when `center` is `true` (default `false`, corner at `[0, 0]`). |
| `roundedRectangle2d(width, depth, radius[, segments])` | Centered rectangle with exact quarter-circle corner arcs (`0 ≤ radius ≤ min(width, depth)/2`). |
| `slot2d(length, width[, segments])` | Centered obround/stadium slot along X with exact semicircular end caps (`length ≥ width`). |
| `regularPolygon2d(sides, acrossFlats[, acrossCorners])` | Centered regular polygon (`3`–`64` sides). Sized across flats by default (ideal for hex nut pockets); set `acrossCorners = 1` to size across corners. |
| `teardrop2d(radius[, overhangDeg, segments])` | Horizontal print-friendly circular hole with a tangent gabled roof along `+Y` (default `45°`, range `20°`–`75°`). |
| `polygon2d([[x, y], …][, [paths]])` | Arbitrary 2D polygon with optional index rings for holes. |
| `polygonGenerated2d(points[, [paths]])` | Polygon built from parametric point generators (`pointRange`, `pointValues`, etc.). |
| `path2d([[x, y], arc([via], [to]), …][, segments])` | Closed 2D contour combining straight lines and exact circular arcs. |
| `text2d("text", size[, font, hAlign, vAlign, spacing, curveSteps])` | 2D lettering profile. Fonts: `"sans"` (default), `"serif"`, `"mono"`. `hAlign`: `"left"`, `"center"`, `"right"`. `vAlign`: `"baseline"`, `"center"`, `"top"`, `"bottom"`. |
| `spurGear2d(module, teeth[, pressureAngle, backlash])` | Involute spur gear profile (`6`–`200` teeth, defaults `20°` pressure angle and `0 mm` backlash). Meshes at center distance `module * (z1 + z2) / 2`. |
| `internalSpurGear2d(module, teeth[, pressureAngle, backlash])` | Matching internal ring-gear cutter profile to subtract from a ring blank. |

#### 2D Combinators & Transforms

| Function | Description |
| --- | --- |
| `union2d(a, b, …)` / `subtract2d(base, cut, …)` / `intersect2d(a, b, …)` | Planar Boolean operations. |
| `hull2d(a, …)` / `minkowski2d(a, b, …)` | 2D convex hull and 2D Minkowski sum (exact convex polygon lowering). |
| `offset2d(distance, round, segments, profile)` | Positive expands, negative insets; `round = 1` rounds outer corners, `0` miters. |
| `move2d(x, y, profile)` / `rotate2d(angle, profile)` / `scale2d(sx, sy, profile)` | 2D translate, rotate (degrees), and scale. |
| `mirror2d(nx, ny, profile)` | Reflects across the line through `(0, 0)` perpendicular to `[nx, ny]`, preserving arc geometry. |
| `repeat2d(count, dx, dy, profile)` / `polarRepeat2d(count, profile[, sweep])` | Linear and rotational 2D patterns (`1`–`64` copies). |
| `affine2d(a, b, tx, c, d, ty, profile)` / `resize2d(w, d, autoX, autoY, profile)` | 2D affine matrix and bounding-box resize. |

#### Example: Slotted Mounting Flange with Bolt Circle

```cad
param outerR: mm = 32;
param boltR: mm = 24;
param thickness: mm = 5;

let flange = circle2d(outerR, 64);
let centerSlot = slot2d(18, 8, 48);
let boltHoles = polarRepeat2d(6, move2d(boltR, 0, circle2d(2.2, 32)));

return extrudeProfile(thickness, subtract2d(flange, centerSlot, boltHoles));
```

### Control Flow, Point Generators, Assertions & Math

- **3D & 2D Control Flow:**
  - `choose(cond, a, b)` / `choose2d(cond, a, b)` — Evaluates only the chosen branch.
  - `forRange(i, start, end, step, shape)` / `forRange2d(…)` — Bounded parametric loop (up to 256 iterations).
  - `forValues(i, [v1, v2, …], shape)` / `forValues2d(…)` — Loops over an explicit list of values.
  - `assertShape(cond, shape)`, `assertCode(cond, "msg", shape)`, `assert2d(cond, "msg", profile)`, `assertValue(cond, value[, "msg"])` — Guards parameter ranges with custom messages (use `formatText("w=", w)` or `formatSCAD("w=", w)` to include values).
- **Point Generators (for `polygonGenerated2d`):** `point(x, y)`, `pointRange(i, start, end, step, points)`, `pointValues(i, [values], points)`, `pointConcat(p1, p2, …)`, `pointChoose(cond, a, b)`.
- **Math & Reductions:** `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `atan2` (degrees), `sqrt`, `pow`, `exp`, `ln`, `log`, `abs`, `floor`, `ceil`, `round`, `min`, `max`, `minRange(i, start, end, step[, cond], expr)`, `maxRange(…)`, `sumRange(i, start, end, step, expr)`, `filterAt(i, start, end, step, cond, index)`, `pick(index, a, …)`, `rangeAt(start, end, step, index)`, `rangeCount(start, end, step)`, `randomValue(min, max, seed, index)`, `isNumber(x)`, `formatLength(x)`, `formatLengthSCAD(x)`.

---

## 4. Multi-Language Support (OpenSCAD, JSCAD & kernelCAD)

Use the language selector in the Code editor to author, paste, or import **CAD Script**, **OpenSCAD** (`.scad`), **JSCAD** (`.js`/`.jscad`), or **kernelCAD** (`.ts`).

- Switching languages converts the script automatically where a converter exists; Undo restores your previous source.
- A kernelCAD script that returns multiple parts creates separate editable objects in your model.
- CLI batch conversion:
  ```bash
  npm run convert:code -- part.scad --to jscad --out part.jscad
  npm run convert:code -- gear.js --to bcad --parameters '{"numTeeth":20}' --out gear.bcad
  ```
- See [Code Converters](CODE-CONVERTERS.md) and [kernelCAD Coverage](KERNELCAD-COVERAGE.md) for detailed language-specific notes.

---

## 5. Sandbox & Resource Limits

CAD Script runs completely offline with no filesystem, network, or arbitrary code execution. Built-in safety limits keep previews responsive:

| Resource | Limit |
| --- | --- |
| Source size | 32 KiB UTF-8 |
| Tokens / statements | 8,192 tokens / 256 statements |
| Nesting depth | 32 |
| Loop / repeat iterations | 256 per `forRange` / 64 per `repeat` or `polarRepeat` |
| Expanded shape nodes / faces | 4,096 nodes / 200,000 estimated faces |
| Curve segments | Up to 4,096 (default 48) |
| Loft sections / vertices | 128 sections / 256 vertices per section |

---

## 6. Provenance & Notices

CAD Script is an independent BSD-3-Clause implementation by CrispCAD. OpenSCAD, JSCAD, and ImplicitCAD are referenced only through their public documentation and language concepts; no GPL/AGPL code is used. Involute gear profile math is adapted from MIT-licensed kernelCAD code.

*LEGO® and Technic are trademarks of the LEGO Group, which does not sponsor, authorize, or endorse this project.*
