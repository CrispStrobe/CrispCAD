# Freeform modelling (P12d): the prototype

Status 2026-12-15: a **prototype**, on `main` behind its marking (menu Exact › *Freeform (Prototype)*, badge "Prototype" in the
panel). It is there for the owner to try and judge before the full build (PLAN.md P12d). Nothing of the cage is saved; with the
menu entry not chosen, none of it runs. The interaction rules it follows are in
[UX-MODELLING-TOOLS.md](UX-MODELLING-TOOLS.md#the-tools) (*Freeform*).

## What can be tried

- **Start:** a *Box* (a tube of 8 × 3 control points with flat ends: a closed solid) or a *Flat surface* (4 × 4 points, thickened
  into a solid, *Thickness* in the panel). It opens at the origin and the view frames it.
- **Choose:** points, edges and faces of the cage are 44 px targets drawn over the view; the end of a box (a ring) is chosen by
  the square in its middle.
- **Move:** drag the choice (it moves in the plane of the screen), or one of its arrows: X (red), Y (green), Z (blue), and *Size*
  (violet) for a ring. An arrow's number is how far this drag moves the choice (0 mm at rest, *Size* 100 %); typing a number
  moves by that much. Where two axes look alike from the current side, one arrow stands further out, so none covers another.
- **Live preview:** the smooth surface follows as a lit, see-through blue mesh; on release the exact solid is built and shown
  as a grey body, with the checks it passed under *What was checked*.
- **Crease** (an edge): a sharp edge along the whole cage line it lies on; *Make smooth* undoes it. **Add a ring / row / column**
  (a face): a new loop of points halfway through it. **Mirror** (switch): the partner across X = 0 moves along.
- **Undo** in the panel takes back cage changes; **Add to model** keeps the exact solid as an exact body (one Undo step);
  **Cancel** or Escape leaves with no change.

## Technique

The cage is the control net of a uniform bicubic B-spline surface (Catmull–Clark's limit on a regular cage). Each piece between
creases is one exact NURBS face of the exact kernel (`k.sheet.nurbs`); a crease is a whole cage line. A box's faces are sewn and
its ends filled; a smooth sheet is thickened by the kernel's exact offset. A creased sheet cannot be offset by the kernel, so
the cage is moved along its normals by the thickness and the two layers are closed by ruled walls ("two layers": the thickness
is close to, not exactly, the value). The result is stored as an exact body (document version 45, as a STEP import), so no new
document version. Code: `packages/core/src/freeform-cage.ts`, `packages/exact/src/freeform.ts`,
`packages/editor/src/freeform-prototype.ts`.

Checks before a result is shown: each face passes the kernel's checks and lies on the preview's surface; one closed valid
solid; its volume against its own fine mesh; a box against the preview (flat ends); a sheet against area × thickness (2 %,
8 % for two layers); written as STEP and read back with the same volume, area and box. The STEP import's check for a damaged
file (kernel volume against the coarse display mesh) is not used for the cage's own solid: it refused a sound 2 mm domed
sheet by 0.02 mm³ in 5800.

## Measured (2026-12-15)

Browser walkthrough `tests/browser/freeform-prototype.spec.ts` (all four pass), headless Chromium with software rendering
(SwiftShader), on a Mac shared with other sessions (load about 190 during the final run). The quick preview is the smooth mesh
worked out and handed to the view; the exact time is from release to the shown result.

| | Preview update, mean (max) | Frame while dragging | Exact solid on release (build + checks) |
| --- | --- | --- | --- |
| Box, desktop 1280 × 720, mouse | 1.1 ms (3.0 ms), 2048–3072 triangles | 160 ms | 0.8 s (0.55 + 0.21 s) |
| Box, iPad Pro 11 emulated, finger | 0.8 ms (2.0 ms) | 71 ms | 0.9 s (0.65 + 0.20 s) |
| Sheet, desktop | 0.6 ms (1.2 ms), 1152 triangles | 79 ms | 2.1 s (1.1 + 0.8 s) |
| Sheet, iPad | 0.7 ms (1.6 ms) | 119 ms | 0.9 s (0.65 + 0.21 s) |

The frame time is the software renderer's, not the preview's: the preview takes about 1 % of a frame. On a real GPU it
should draw at the display's rate; a real iPad has not been measured.

## Limits seen

- A creased sheet domed steeply (four middle points up 10 mm, thickness 2 mm) is refused: its two layers are 10 % off the
  thickness. At 6 mm it passes. A full build needs a real offset across creases (or a mitred one, as the cage is moved now).
- With a box's end (a ring) chosen, *Size* stands at the ring's edge and can still lie near X or Y, with its number over one of
  them (seen on the iPad view); X, Y and Z alone stand apart.
- On the iPad the view frames the cage smaller than on the desktop (portrait view, room kept for the arrows).
- After *Add a ring*, points of neighbouring rows can lie on each other from some sides; the one drawn last takes the tap.
- The cage always starts at the origin, beside (not around) the model; no start from an existing body or surface.
- No reach slider, no smooth/cage display switch, no curvature display, no pencil-specific input, no saving of the cage.

## Questions for the owner

1. **Crease along a whole line:** a crease runs across the whole cage line, not just between two points. Acceptable for a
   first build, or must a crease stop at a point?
2. **Box tops:** the top and bottom of a box round over smoothly into its sides (only the very edge where they meet the flat
   end is sharp). Is that the expected look, or should a box keep crisper top edges unless rounded on purpose?
3. **Two layers:** a creased sheet is thickened as two layers of the cage joined by walls, so its thickness is close to, not
   exactly, the value (within 8 %, else refused). Acceptable, or must the thickness be exact everywhere?
4. **Arrow layout:** X, Y and Z hang back from the chosen point along their axes with the number beside each; *Size* sits at
   the ring's edge. Is this readable, or would one combined manipulator (as in other sculpting tools) be better?
