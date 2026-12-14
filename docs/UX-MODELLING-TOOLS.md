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

Fillet, chamfer and shell open a modal window over the model. Edges are picked in a list, or the window steps aside
and comes back. The size is typed; the result appears only after Apply. That is what these rules replace.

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
6. **Change it where it is.** Tapping a rounding, bend or drafted face opens its tool with its values. Remove is there too.
7. **Errors at the place, with a way out.** Mark the edge or face and offer the fix: "Largest that fits: 2.4 mm".
8. **Plain words** in English and German: Round, Bevel, Hollow, Bend, Flat pattern. The technical term goes in the hint.
9. **Same for mouse, finger and pencil.** Handles have 44 px targets and sit beside the fingertip, not under it. Every
   tool works by keyboard, and everything has the same command for CLI, MCP and scripts.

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
  24 px or 10 px counts. A small face needs a closer view. Hidden edges never take a tap.
- The same tap adds for every pointer, because a finger has no Shift key. A long press, Shift and Multi-select keep their
  meaning for whole bodies, and the second tap goes in only with the Select tool.
- A tap on a face that a tool made (a rounding, the inside of a hollow body) opens that tool with its values.
- The bar stands above the body, else beside or below it, never on it or on the view's controls. When the body fills the
  view the bar docks at the bottom in place of the workplane controls. It settles when the view comes to rest.
- The first time, going in loads the exact kernel (about 9 MB). Nothing is loaded for whole bodies.

## The tools

**Draft.** Tap the faces, tap the face that keeps its size, drag the angle. Faces that still stick in the mould are red.

**Sheet metal.** *Sheet* on a closed sketch asks for material and thickness; the inner radius and K-factor follow.
*Flange* on an edge: one arrow for the length, one arc for the angle; the outside size of the plate stays (under More: the bend
starts at the edge and the plate grows). *Bend* on a line across the plate. The flat
pattern sits beside the model, follows every change, and shares the selection. *For cutting* exports the DXF with the
outline only, or with bend lines on their own layer. A flange that collides in the flat is red in both views.

**Surfaces.** *Surface* with curves or edges selected offers: between, along, fill. *Thicken* has one arrow and can go
to both sides. *Join* marks open edges in red until the body is closed; only then is it a solid that can be printed.

**Freeform.** Starts from a box, ball, cylinder or an existing surface, never from an empty view. Tap a point, edge or
face; one manipulator moves it. Mirror is one switch, shown as a line. Two displays: smooth and cage. Reach ("how far the
neighbours follow") is one slider. Needs a tested prototype before the build.

## Order

1. The shared base: selection bar, handle with number, side panel or bottom sheet, preview, error with fix. Fillet,
   chamfer and shell move onto it first; their modal window goes.
2. Draft, then sheet metal, then surfaces, then freeform (PLAN.md P9, P12).

**Done for a tool means:** usable from selection to result without a menu; German and English; mouse, touch and keyboard
specs on `chromium` and `ipad`; screenshots of each step looked at; the same result by command; undo in one step.
