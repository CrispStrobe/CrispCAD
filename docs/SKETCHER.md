# Sketching & 3D Curves

CrispCAD provides one unified sketcher for every 2D drawing task — whether you sketch on a primary plane (`XY`, `XZ`, `YZ`), a custom datum plane, a flat face of a solid body, or a curved face. You can also draw 3D curves directly in space or extract curves from existing bodies for pipes and sweeps.

---

## 1. Starting a 2D Sketch

- **On a plane:** Click **Sketch** in the toolbar. Use the plane button at the start of the sketch bar to choose `XY`, `XZ`, `YZ`, or any named datum plane.
- **On a flat face:** Select a solid body and click **Sketch on face** in the action bar (or press `Enter`, tap a flat face, and click **Sketch here**). When you finish, pull the arrow out to add material (extrude) or push it in to cut a pocket or through-hole.
- **On a curved face:** Enter a body, tap a cylinder, cone, sphere, or freeform face where your sketch belongs, and click **Sketch here**. Draw or add text, press `Enter`, and choose:
  - **Rolled on** *(cylinders and cones)*: wraps sketch lengths accurately around the wall with walls normal to the surface.
  - **Straight on** *(any curved face)*: projects straight along the surface normal at the tapped spot, spanning smoothly across adjacent faces.
- **From typed coordinates:** Click the arrow beside **Sketch** › **Sketch by numbers**, or use the `draw-sketch` terminal command.

---

## 2. Drawing Tools

| Tool | How to use it |
| --- | --- |
| **Line & Arc** | Click point to point to draw connected segments. Press `A` mid-chain to toggle between straight lines and tangent arcs. Click the starting point to close a loop; press `Esc` once to end the chain and again to exit the tool. |
| **Spline Curve** | Click control points along the path and press `Enter` (or ✓). Select the curve to drag its tangent handles (hold `Shift` to bend one side independently), double-click a handle to reset it, or double-click the curve to insert another point. |
| **Rectangle** | Draw corner-to-corner, **from its middle**, or with **rounded corners** via the rectangle flyout. |
| **Circle** | Click the center, then a point on the circumference (or type the diameter). |
| **Slot** | Open the slot flyout to draw **Slot from ends** (end-to-end centerline + width) or **Slot from its middle** (center point → one end → width, automatically symmetric around the center). |
| **Polygon, Star & Ellipse** | Click center and outer corner (or semi-axis), then enter side count or minor radius. |
| **Text & Text along a curve** | Enter your text, height, angle, and font (`sans`, `serif`, `mono`), then click to place it. Click a line, arc, circle, or curve to flow the lettering along it; flip sides or straighten it again at any time. Text remains editable. |
| **Reference Edges** | Click **Use edges of bodies** to project edges from the current face or any other body into your sketch. Projected edges update automatically when the referenced body changes. |
| **Helper (Construction) Lines** | Mark any line or circle as a helper line to guide constraints, mirror axes, or revolution axes without closing or splitting solid profiles. |

### Typing Exact Sizes & Snapping

- **Type while drawing:** Enter dimensions on the fly — for example `25`, `Tab`, `10`, `Enter`. Named [model parameters and formulas](PARAMETERS.md) work directly in dimension boxes. Click any dimension label later to edit it.
- **Snapping:** Snaps automatically to endpoints, midpoints, circle centers, intersections, horizontal/vertical alignment, tangency, perpendicularity, body edges, and the grid. Hold `Ctrl` (or `⌘`) to temporarily disable snapping.
- **Crossings from other sketches:** When sketching on a plane, an `×` marks every point where a line from another sketch pierces the active plane — snap to these markers to connect loft guide curves accurately.
- **Keyboard drawing:** Use arrow keys to nudge the cursor and `Space` to place a point.

---

## 3. Editing, Constraints & Patterns

Closed regions highlight automatically (including regions formed by crossing lines; nested regions become holes unless you pick specific areas).

- **Constrained dragging:** Drag points or curves while existing geometric rules stay satisfied. **Blue** geometry can still move; **dark** geometry is fully constrained.
- **Constraint rules:** Select one or more points or curves to reveal matching rules in the secondary bar — horizontal, vertical, equal length/radius, parallel, perpendicular, tangent, coincident, concentric, midpoint, symmetric, fixed, length, X/Y distance, diameter/radius, and angle.
- **Modify tools:** Trim, split, offset, fillet corners, bevel (chamfer) corners, mirror, rotate, scale, flip, and copy.
- **Live sketch patterns:** Create linear grids (`rows`) or circular arrays (`round`). A pattern displays its count badge (for example `× 4`); click the badge to change count or spacing using numbers or parameter formulas. Use **Take apart into lines** to convert a pattern, text, or spline into plain editable lines before trimming individual segments.
- **DXF & SVG import:** Import 2D outlines (including open curves from DXF) straight into your active sketch.

---

## 4. 3D Curves & Sweeps

Open **Objects** (or the arrow beside **Sketch**) to create 3D curves for pipes, cables, weld beads, and loft rails:

- **Curve through space:** Tap points in 3D space. Near `X`, `Y`, or `Z`, the segment locks to that axis (press `X`/`Y`/`Z` to hold the axis, or `Ctrl`/`⌘` to turn snapping off). Type a length or `X,Y,Z` coordinates (formulas supported). Switch between straight segments (with optional corner bend radius) and smooth curves; click the first point again to close into a ring.
  - **Edit & constrain 3D curves:** Switch to **Select** to drag points (or pull the dot between two points to insert a new point). Apply 3D rules (`length`, `x`/`y`/`z` distance, `angle`, `along`, `equal`, `parallel`, `square`, `fix`) and set tangent directions at smooth points or ends with the `X`/`Y`/`Z` buttons or orange direction handle.
- **Curve where two bodies meet:** Select two intersecting bodies and choose **Curve where two bodies meet** to generate associative intersection curves (for example, to sweep a weld bead along a joint).
- **Along edges of a body:** Enter a body, select connected edges, and click **Along edges** to extract a continuous associative curve that updates when the body's dimensions change.
- **Lay a line onto a body:** Project a 2D sketch curve onto curved faces of a solid body (`Objects › Lay a line onto a body`).
- **Pipe or Sweep along a curve:** Click **Pipe along it** to create a round solid or hollow tube, or open **Objects › Sweep along path…** to sweep any closed 2D profile sketch with optional twist and end scaling.

---

## 5. Terminal, CLI & MCP Reference

Every sketch and 3D curve operation is scriptable via `draw-sketch` / `draw-curve` in the Terminal and CLI, and via `cad_draw_sketch` / `cad_draw_curve` over MCP. Multiple semicolon-separated steps solve together as one undoable edit.

### `draw-sketch` Syntax

- **Create or edit:** `draw-sketch new "<Name>" [--plane XY|XZ|YZ|<Datum>] [--face <face> --body "<Body>"] [--on X,Y,Z] : <steps>`
- **Inspect existing geometry:** `draw-sketch show "<Name>"` (prints coordinates, curve IDs, and maker IDs)
- **Points & curve references:** Write points as `X,Y`; reference existing curves by `@X,Y` (a point on the curve) or by ID from `draw-sketch show`.

| Subcommand | Syntax |
| --- | --- |
| Line / polygon chain | `line X1,Y1 X2,Y2 [X3,Y3 …] [close] [helper]` |
| Three-point arc | `arc X1,Y1 Xmid,Ymid X2,Y2` |
| Circle | `circle CX,CY <diameter>` |
| Rectangle | `rect X1,Y1 X2,Y2` · `middle-rect CX,CY cornerX,cornerY` · `rounded-rect X1,Y1 X2,Y2 <radius>` |
| Slot (ends / centered) | `slot X1,Y1 X2,Y2 <width>` · `center-slot CX,CY endX,endY <width>` |
| Polygon / Star / Ellipse | `polygon CX,CY cornerX,cornerY <sides>` · `star CX,CY tipX,tipY <points>` · `ellipse CX,CY majorEndX,majorEndY <minorRadius>` |
| Spline curve | `curve X1,Y1 X2,Y2 X3,Y3 [close]` |
| Text | `text X,Y "Label" height <mm> [angle <deg>] [font sans\|serif\|mono] [along @X,Y] [flip]` |
| Patterns | `rows @X,Y count <n> across <mm> [rows <m> up <mm>]` · `round @X,Y about CX,CY count <n> [angle <deg>]` |
| Projected edges | `edges @X,Y …` · `edges all of "<Body>"` |
| Constraints & dimensions | `rule <kind> <refs…>` · `size [x\|y] <valueOrFormula> <refs…>` |
| Modify | `fillet <r> X,Y …` · `chamfer <d> X,Y …` · `trim @X,Y …` · `split @X,Y …` · `offset <d> @X,Y` · `mirror @axis @target …` · `move dx,dy @target …` · `helper @X,Y …` · `set <makerId> count <n>` · `apart <makerId>` · `remove <refs…>` |

#### Examples

```text
# Parametric plate with a centered slot and bolt row
draw-sketch new "Bracket" : rect 0,0 60,30 ; rule fix 0,0 ; size width @30,0 ; center-slot 30,15 42,15 8 ; circle 8,8 5 ; rows @10.5,8 count 3 across 16

# Sketch on a body's top face using projected edges
draw-sketch new "Pocket" --face top --body "Block" : edges @20,0 @0,15 ; line 20,5 10,15

# Text engraved on a curved cylinder wall
draw-sketch new "Mark" --face <face> --body "Cup" --on 0,-20,0 : text -10,-4 "Cup 8" height 8
face-sketch cut 1 --sketch "Mark"

# Update an existing sketch pattern and add corner fillets
draw-sketch show "Bracket"
draw-sketch "Bracket" set 4k2m9x count 5 ; fillet 3 60,0 60,30
```

### `draw-curve` Syntax

```text
# Create a 3D curve with rounded bends and smooth spline points, then sweep a hollow tube
draw-curve new "Lead" : 0,0,0 ; @0,0,20 radius 5 ; @30,0,0 straight ; @20,10,0 smooth ; @0,20,10 smooth
pipe "Lead" 4 --wall 1 --name "Tube"

# Apply 3D geometric constraints (points numbered from 1)
draw-curve rules "Lead" : fix 1 ; along 1 2 z ; length 1 2 20 ; x 1 3 30

# Extract curves from existing bodies
draw-curve lay "Line" on "Bottle" --name "Seam"
draw-curve meet "Post" "Bar" --name "Weld"
draw-curve edges "Post" 1 --name "Rim"
```

Point modifiers for `draw-curve`: absolute `X,Y,Z` or relative `@X,Y,Z`, followed by optional `smooth`, `radius <mm>`, `way <0,0,1|x|y|z|-x|-y|-z>`, `straight`, or `through X,Y,Z` (3-point circular arc). Add `--smooth` to smooth all points or `--closed` to form a closed ring.
