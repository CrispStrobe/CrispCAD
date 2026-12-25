# How modelling tools work in the editor

Binding for new tools (draft, sheet metal, surfaces, freeform) and for moving fillet, chamfer and shell over.
Written 2026-12-14 after comparing public documentation; no source code, icons or layouts of other apps were used.
Solidcraft's interface stays excluded (PARAMETRIC-CAD-STRATEGY.md); layerling is AGPL: its guide only.

## What others do

| App | What it does | What we take from it |
| --- | --- | --- |
| Fusion, sheet metal | One Flange tool; the selection decides: closed sketch = plate, edge = flange, open sketch = bent profile. Distance and angle have handles in the view. A sheet metal rule sets the rest, with an override per flange ([help](https://help.autodesk.com/cloudhelp/ENU/Fusion-Sheet-Metal/files/SM-CREATE-BASE-EDGE-CONTOUR-FLANGE.htm)) | one tool, handles, defaults from the sheet |
| Onshape, sheet metal | Folded model, flat pattern and bend table are open together and update live; selecting a bend marks it in all three ([help](https://cad.onshape.com/help/Content/PartStudio/sheet_metal_table.htm)) | flat pattern beside the model, linked selection |
| Fusion, forms | Move, turn and scale points, edges and faces with one manipulator; box, control frame and smooth display; mirror and circular symmetry ([edit form](https://help.autodesk.com/cloudhelp/ENU/Fusion-Sculpt/files/GUID-DA558854-D0EE-4C36-AD87-AAA743320DB5.htm), [symmetry](https://help.autodesk.com/cloudhelp/ENU/Fusion-Sculpt/files/FRM-SYMMETRY-TOOLS.htm)) | one manipulator, symmetry from the start, two display modes |
| Shapr3D | Push and pull; fillet and chamfer by dragging an arrow; made for the pencil ([product page](https://www.shapr3d.com/product/3d-modeling)) | drag an arrow, pencil as a first-class input |
| layerling | Shapes on a plate as in Tinkercad; edge treatments can be changed or removed later; one click finds the largest size that fits; long press opens the menu ([guide](https://layerling.com/guide/features.html)) | "largest that fits", change and remove later |
| Tinkercad | Shapes, holes, group. No official page on sheet metal or surfaces found | plain words, few choices |
| FreeCAD | Sheet metal is an add-on: base from a sketch, walls on edges, unfold with DXF/SVG export; warns that cutters may cut along bend lines ([wiki](https://wiki.freecad.org/SheetMetal_Workbench)). The Curves add-on calls itself experimental ([source page](https://github.com/easyw/CurvesWB)) | bend lines on their own DXF layer, off by default for cutting |
| CADCraft | 2D drafting with command line, snaps and clickable prompt keywords; no sheet metal or surfaces in its README ([repo](https://github.com/storytold/cadcraft), MIT or Apache-2.0) | prompts that say the next step |

## Where we are

Round, bevel and hollow work by these rules since 2026-12-14. Before, they opened a modal window over the model, edges were
picked in a list, the size was typed, and the result appeared only after Apply. Mirror, pattern, split and holes still open windows.

## Rules

1. **Select first, then act.** A selected edge, face or sketch shows a small bar with the tools that fit it
   (edge: Round, Bevel, Flange; face: Hollow, Draft, Sketch here; closed sketch: Extrude, Sheet). Starting the
   tool from the menu works too and asks for the selection.
2. **The model stays visible.** No modal windows for modelling. Settings sit in the side panel, on narrow screens in a
   low sheet at the bottom. Escape cancels, Enter applies; one undo step per tool.
3. **Drag or type.** The main value has an arrow in the view with its number beside it; tapping the number types it.
   Every value is also in the panel. Values snap to round steps; a formula or parameter is accepted.
4. **Preview while dragging.** A quick mesh preview during the drag, the exact result on release. The old result stays
   until the new one is there. A slow step says what it is doing and can be cancelled.
5. **Few questions.** At most three values are visible at first; the rest is under More, filled with sensible defaults.
6. **Change it where it is.** Tapping a rounding, bend or inner wall opens its tool with its values. Remove is there too. A tilted
   face is a whole side of the part that people also want to choose for other tools, so there the bar offers *Change tilt* instead.
7. **Errors at the place, with a way out.** Mark the edge or face and offer the fix: "Largest that fits: 2.4 mm". Never a dead end:
   when no size fits, say why and offer the next step. What can be known before asking the kernel is said at once.
8. **Plain words** in English and German: Round, Bevel, Hollow, Bend, Flat pattern. The technical term goes in the hint.
9. **Same for mouse, finger and pencil.** Handles have 44 px targets and sit beside the fingertip, not under it. Every
   tool works by keyboard, and everything has the same command for CLI, MCP and scripts.

## Panels and buttons (owner, 2026-12-15)

Binding for every side panel, tool panel, dialog and bar, not only modelling tools. Written after the owner tested the Mac app.

10. **Standard actions are icons.** Close is ×, add is +, remove a row being edited is −, delete a saved item is a bin, edit is
    a pencil: `iconButton(icon, label)` in `packages/editor/src/icons.ts` (our own line icons; no icons from other apps). The words
    ("Close parameters", "Add requirement", "Remove step 2") are the tooltip and the accessible name, in English and German, so
    screen readers and specs still find the button by role and name; the target is 44 px. A dialog's × sits top right in its header,
    not as a "Close" button in the footer. Words stay only where they are the clearest way: a form's commit (*Save*, *Apply*,
    *Cancel*, *Add* in a filled-in form), an action that names a specific thing (*Add controller and power*, *Insert part*, *Run check*,
    freeform's *Add a ring*), an answer to a question (*Delete* in the delete question), a tool named *Close*.
11. **No walls of text.** A panel says what it is in its title. At most one short line under it; the explanation goes into a
    tooltip on the heading or the field, or into the docs. Status and result lines (what just happened) stay, short.
12. **No noise labels.** Don't print what the user can't act on: no "hole"/"peg"/"assumed" per row. A value that is not measured yet
    gets one hollow dot with the tooltip "Not measured yet"; a measured one gets nothing.
13. **Settings live where they belong.** Properties shows the selection only. Model-wide settings have their own button: Parameters
    and **Printer** (profile and fits as a compact table, picking the best size per fit) sit side by side in the bar and in the menu
    (Drawings and checks › Printer and fits…). Things the user inserts are in the shape library: the fit **Test pieces** are a
    category there, made around the active printer profile's values, not a separate button.

## Bodies, edges and faces

Whole bodies stay the default: the first tap selects a body, a drag moves it, as always. A tap on the body that is
already selected goes one step deeper. The status line says so.

| | Whole body | Inside the body |
| --- | --- | --- |
| Mouse, finger, pencil: tap | selects the body; on the selected body: goes in, to the edge or face under the tap | adds an edge or face, or takes it off again |
| Drag | moves the body | turns the view; the body cannot be moved by accident |
| Tap beside the body, × | deselects | back to the whole body |
| Enter | goes in, to the first edge | to the first tool in the bar |
| Arrow keys | move the body | left, right: edges; up, down: faces; with Shift they are added |
| Escape | deselects | back to the whole body |

- Edges or faces are chosen, never both: a tap on the other kind starts over with it.
- A tap on a face means an edge only within 14 px (finger, pencil) or 7 px (mouse) of it; beside the body the full width of
  24 px or 10 px counts. On a face that a tool made it is 4 px, because roundings are narrow. A small face needs a closer view. Hidden edges never take a tap.
- The resize handles of the whole body lie on its edges and faces. Dragged they resize; a tap on one goes to the edge or
  face under it.
- **What lies behind one another.** With the pointer over the body, Tab steps through the edges and faces there, nearest first, also
  faces behind the front one; the bar says "2 of 4 here". On touch a long press lists the same parts. Without a pointer over the
  body Tab moves the focus as usual.
- The same tap adds for every pointer, because a finger has no Shift key. A long press, Shift and Multi-select keep their
  meaning for whole bodies, and the second tap goes in only with the Select tool.
- A tap on a face that a tool made (a rounding, the inside of a hollow body) opens that tool with its values.
- The bar stands above the body, else beside or below it, never on it or on the view's controls. When the body fills the
  view the bar docks at the bottom in place of the workplane controls. It settles when the view comes to rest.
- The first time, going in loads the exact kernel (about 9 MB). Nothing is loaded for whole bodies.

## The tools

**Draft** (*Tilt faces*, done 2026-12-14). Tap the faces, or *All red faces*: red ones still stick in a mould pulled away from the
face that keeps its size. That is the bottom unless another one is chosen (green). Then drag the angle.

**Move faces** (done 2026-12-25, P48). A tap on one face takes the whole hole, pocket or boss: neighbours join unless the line between
them is an opening in the neighbour (`packages/core/src/feature-faces.ts`). One arrow serves three directions: `connect` hands the
tool the session's value, and each direction button keeps its own number. Nothing is saved while nothing has moved.

**Dome and Split face** (done 2026-12-25, P49). Dome: tap flat faces, pull the arrow on the summit up or down. Split face: first tap the face, second tap a flat face beside it (green); the cut starts halfway and shows as a line on the face, the arrow moves it. Along a sketch: *Split the face* beside *Cut* and *Add outward*.

**Replace face** (done 2026-12-25, P49). First tap: the flat face; second tap: the one where it ends (green). The arrow starts at 0 and goes beyond it.

**Sketch on a face** (*Sketch here*, done 2026-12-15, P14, P40). Tap a flat face (second tap); the bar offers *Sketch here*. The view
turns to the face and the sketch lies on it ("On the face: Top"). *Next: extrude or cut* starts *Extrude or cut*: the arrow stands on the sketch and pulls along the face's normal, inward to
cut, outward (*Add outward*) to extrude; *Through the whole body* for a hole. A tap on another flat face moves the sketch there.
A face that a pocket or boss made offers *Change extrusion*; a pocket whose face is gone opens with "The face … is gone. Choose
another face: tap a flat face." Since P40 (2026-12-15) the sketch is drawn in the view, on the face, with no window: the face's outline and its 0, 0 with
X and Y are drawn over the model; the shape (rectangle, circle, outline, or a DXF under More) lies on the face with 44 px handles
(middle, corner or size, each point; arrow keys move them, Shift fine); the panel beside the view takes the sizes. Handles snap to
the face's corners, the middles of its edges, its middle, 0, 0 and its edges, in that order, and a label says what was met
("middle of the edge"); a switch in the panel turns snapping off. A cut that splits the body says so in the tool.

**Number in the script** (P13, done 2026-12-15). A face of a script body offers in the bar the numbers that made it, at
most two: those of the call that made the face first, and of those the one that moves the face along its normal ("Height 20"
on a top, "Hole Ø 5.1" on a bore), else a position of a call around it. The arrow changes that number; the panel names the
call and line, says what changes (the number, a parameter of the script or of the body, a constant) and, in a loop or a
repeated shape, "It changes all 6". The list *Number* switches to another number of the face; one that cannot be changed is
listed with the reason (worked out from a loop variable or from several names, a formula, a parameter a design parameter
drives), and in the bar a tap on it says why. *Show in the script* opens the code workspace with the call marked; with the
workspace open on the body, a tap on a face marks its call there. The preview shows the changed copies of boxes, cylinders,
cones, spheres and extrusions; the exact result is the script built again. Only the digits change: comments and formatting
stay, the face names ignore numbers, so picked edges and features built on the body stay attached. Command `script-number`.
A number that is a parameter naming a printer fit (`param stud_diameter: mm = 4.9 fit "Brick stud"`, P28) changes, while a printer
profile is active, the fit's value in that profile, set by hand with the date (not measured), and the panel says so: "Changes the fit
Brick stud in the profile Bambu Lab A1 PLA: all parts using it change". The script stays as it is; site `fit:brick-stud` by command.
Without a profile it changes the script's default (2026-12-15).

**Sheet metal.** *Sheet* on a closed sketch asks for material and thickness; the inner radius and K-factor follow.
*Flange* on an edge: one arrow for the length, one arc for the angle; the outside size of the plate stays (under More: the bend
starts at the edge and the plate grows). *Bend* on a line across the plate. The flat
pattern sits beside the model, follows every change, and shares the selection. *For cutting* exports the DXF with the
outline only, or with bend lines on their own layer. A flange that collides in the flat is red in both views.
Built 2026-12-14/15. The arrow pulls the length, or (Angle) turns the flange at its free end; turned past 0 it goes to the
other side of the sheet. Up or Down is a choice of its own, Up first. Since P12c (2026-12-15) what lies on each other in the flat is red
on the bent part: in the tool with the exact result ("Flange and Flange 2 lie on each other in the flat"), and while the flat pattern is open.
*Cut-out* on a flat side of the sheet: the tap places its middle, the arrow pulls the diameter (circle) or width (rectangle); X, Y on that
part of the sheet, the height and (under More) the turn are typed; one that reaches into a bend offers the largest that fits. A tap on a
cut-out's wall opens it again. *Hem* on edges, like Flange: Single, Double, Rolled, Teardrop as one segmented choice; the arrow pulls the
length (single, double) or the inside radius (rolled, teardrop); Gap and Angle are numbers in the panel. The outside size stays.
Flange has, under More, *Free at the start* and *Free at the end* (a flange over part of the edge, version 68) and the relief beside the bend. Also under More: *Corner relief* (none, rectangular, tear) and its size (version 70). The flat pattern shows a *Step* column only when the bend order was checked, else a red note says which bend runs into which part; the drawing dialog has *Bend table*.

**Surfaces.** *Surface* with curves or edges selected offers: between, along, fill. *Thicken* has one arrow and can go
to both sides. *Join* marks open edges in red until the body is closed; only then is it a solid that can be printed.
Built 2026-12-15 (document version 63, `packages/editor/src/surface-tools.ts`, `sheet-bar.ts`). *Surface* is on the bar for chosen
edges of a body: one edge or a chain is pulled *Along* a direction (the arrow pulls the distance), two loose edges give *Between*, a
closed loop *Fill*; the three are one segmented choice, with the edges kept. The new sheet is selected. A selected sheet gets a bar
of its own that says what it is ("Open sheet, 4 open edges: never printed or exported as a solid") and offers *Thicken* (one sheet;
the arrow pulls the thickness, past 0 to the other side, or both sides half each), *Join* (several sheets; flat openings can be
closed at once), *Close* (one sheet) and *Cut with it* (a sheet and one body selected; keep above, below or both). Join, Close and Cut
have no value: the exact result shows at once, a join that stays open with its open edges red, and the panel says how many are
open or that it is closed all round. Sheets are drawn from both sides, see-through, with their border. A tap on a thickened or cut
body opens its tool again. Points and curves for *Surface* are picked in the view, also edges of two bodies, and *Change distance*
gives a finished surface its arrow back.

**Meshes from files** (*Repair mesh*, done 2026-12-15, P27). A selected mesh body gets a bar of its own that says what it is ("Mesh from a
file, 4 open edges: not a closed solid, so it is shown and not printed") and offers *Repair mesh*. It has no value: the panel beside the
model lists every change and every refusal at once, the repaired mesh is the preview and the old open edges are red. Apply or Enter keeps it
as one Undo step, Escape leaves. It is not on the tool base: that needs the exact kernel's edges and faces, which a mesh does not have.

**Ready to print** (P29, 2026-12-15). *Put a face down* (mesh bar, menu) waits for a tap on the face that should lie on the bed; a chosen
flat face of an exact body offers *Put this face down* on its bar. *Split to fit the bed* is a panel beside the model: bed size, pin
diameter and clearance at once, pin length and wall under More; the cut planes and pin circles are the preview, the list says each piece
and joint. No value to drag, so not on the tool base.

**Printed joints** (*Printed joint*, P37, built 2026-12-15, waiting for test prints). A flat face of a top-level body offers *Printed
joint* on its bar (also Drawing › Joint for printed parts…). The tool finds the body that lies against the face (along its normal) and
measures both; *Second body* is a choice when it should be another. The kind is one segmented choice: *Snap fit*, *Twist lock*,
*Print-in-place hinge* (one body: it is cut in two), *Dovetail*. The arrow pulls the main size (arm width, boss diameter, hinge length,
neck width); the other few values are under More, sized from what was measured. The panel says the play and where it comes from ("Snap
fit play: play 0.2 mm from the profile Bambu Lab A1 PLA (assumed)") and lists the checks with their numbers, as the parts lie (printed
with world Z up): green, yellow to check, red where it fails, with the limit and the formula in the hint. *Test piece* adds the joint's
coupon with five plays. Apply is one Undo step. A tap on a face of a joint offers *Change joint*: the tool with its values and Remove.
Command `joint`, MCP `cad_joint`.

**Freeform.** Starts from a box, ball, cylinder or an existing surface, never from an empty view. Tap a point, edge or
face; one manipulator moves it. Mirror is one switch, shown as a line. Two displays: smooth and cage. Reach ("how far the
neighbours follow") is one slider. Needs a tested prototype before the build.
*Prototype, 2026-12-15* (Exact › *Freeform (Prototype)*; [FREEFORM.md](FREEFORM.md)): a box or a flat surface as a cage of
44 px points, edges and faces; drag the choice in the plane of the screen or by its X, Y, Z arrows (and *Size* for a box's end),
whose numbers say how far this drag moves it; lit blue preview while dragging, the exact solid on release; *Crease*, *Add a
ring/row/column*, *Mirror*; *Add to model* keeps an exact body. Shown to the owner before the build.

## While a tool runs

- **Keys.** Enter applies, Escape leaves without a change. A digit starts typing the value, the arrow keys step it, Shift makes
  the steps fine. In the field in the panel, Enter first shows a newly typed value; the next Enter applies it. The editor's other
  letter shortcuts rest, so none of them can change the model meanwhile.
- **Preview.** Blue and see-through with a dashed number: quick and approximate. Solid body with a solid number and "Exact result": what
  Apply keeps. While the exact result is worked out the preview stays. After 1.5 s the panel shows the time and a Stop button.
- **A value that does not fit.** The preview goes, because it would show what cannot be. The last result that fitted
  comes back with the chosen edges in red over it, and the arrow waits at that value. The search for the largest that fits narrows the
  gap until it is about 1 %, for at most nine tries or 20 s, and offers only a value the kernel has built.
- **Changing the model** by any other way (undo, terminal, an agent) ends the tool without a change.
- **Edges that belong together.** Beside the last tapped edge the panel offers *Along the line*, *Around* each of its two faces and *Same size*,
  with the number of edges. Pointing at an offer shows them. Since P15 part two (2026-12-15, document version 72) the group is kept as a
  rule when the edges chosen are exactly its edges ("Around Top · 4, kept as a rule"); a tap that adds or takes off an edge makes them
  single edges again. A rule is applied again at every rebuild. When a later change gives it another number of edges, nothing is rebuilt
  and a question stands beside the model ("4 edges around Block top were chosen, now there are 5"): *Take all 5* or *Keep the 4 chosen*
  (command `edge-group … take|keep`). Opened again, the tool shows the edges the rule finds now and says how many were chosen.
- **When no value fits,** the base tries each chosen edge or face alone (up to 16). It then names the one that stands in the way and
  offers to leave it out, or says that each works alone but not together, or that it is not a matter of size, with *Choose others*.
  The kernel's own words are under *Why*. While a smaller value would help, all chosen edges are red together.
- **Tilt** knows before it asks that a face level with the one that keeps its size cannot tilt. Started from the top or the bottom alone,
  that face keeps its size and the sides are offered.

## Adding a tool

The base is in `packages/editor/src`: `part-selection.ts` (second tap, bar), `tool-session.ts` (one running tool),
`tool-handle.ts` (arrow and number), `tool-preview.ts` (quick previews, plain geometry), `body-parts.ts` (edges and faces in world
millimetres). `exact-feature-tools.ts` holds round, bevel and hollow as examples.

1. **Write the command first** in `packages/core`, as for every feature: one function that takes a session, the exact host and the
   settings, and makes one commit. The tool calls that same function, so terminal, MCP, CLI and scripts get the same result.
2. **Describe the tool as a `ToolModel`**: title, hint with the technical term and icon; `value` (label, unit, range, first
   value); `accepts` edges or faces; `chosen`, `tap`, `picks`, `summary` and `missing` for the choice; `spots` (where the arrow sits and
   which way it pulls; `direction` is where the value grows, `perMm` how much per millimetre, for angles); `preview(value)`; `run(target, host, value, signal)`.
   `state()` has to change with every setting except the value: it decides whether a shown result still holds.
3. **`run` is called on a copy** of the model to show the exact result and on the model itself to apply it. It must not read the editor
   or the screen, and it has to use the `host` it is given: that one keeps finished results, so applying does not compute again.
4. **Settings beyond the main value** go into `fields` (at most two, always visible) or `more`. Call the function given to `connect` after a change.
   Opened on an existing feature, keep what the tool does not show (`kept` in `exact-feature-tools.ts`).
5. **Offer it**: an entry in the `tools` of `mountPartSelection` in `index.ts` (`fits` says for which choice), an `editor-menu.ts` entry with
   its command, a palette entry in `command-registry.ts`, German in `de-modelling-tools.ts`. For a face the tool makes, let
   `changeFeature` open it, so that a tap on the result opens the tool. Then `node scripts/generate-mac-menus.mjs`.
6. **Failures**: `failure(error, value)` gives a plain sentence and says whether a smaller value can help (`limit` when one is
   known, `detail` for the kernel's words). Never hand over a kernel message when you know what it means. Give `single` (the command
   on one edge or face) and `drop`, so that the base can say what stands in the way and offer to leave it out.
7. **Test** the preview geometry on real listings (`tests/tool-preview.test.ts`), the command on the exact kernel, and the tool in
   `tests/browser` on `chromium` and `ipad` with `modelling-helpers.ts` (`goInside`, `chooseEdges`, `drag`).

## Order

1. Done 2026-12-14: the shared base (selection bar, handle with number, side panel or bottom sheet, preview, error with fix), with
   fillet, chamfer and shell on it. Their modal window is gone.
2. Draft, then sheet metal, then surfaces, then freeform (PLAN.md P9, P12). Draft, sheet metal and surfaces basics are done.

**Done for a tool means:** usable from selection to result without a menu; German and English; mouse, touch and keyboard
specs on `chromium` and `ipad`; screenshots of each step looked at; the same result by command; undo in one step.
