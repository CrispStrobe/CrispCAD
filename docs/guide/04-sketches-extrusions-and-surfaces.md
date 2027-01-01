# 4. Sketches, Extrusions, Surfaces & Sheet Metal

## 2D Sketches & Sketch-on-Face

- **GUI:**
  - **New sketch:** Press **Sketch** in the toolbar and draw in the 3D view: lines, arcs, spline curves, rectangles (corner, centered, or rounded), circles, polygons, stars, ellipses, and slots (**Slot from ends** or **Slot from its middle** in the slot flyout). Type sizes while you draw (`25`, Tab, `10`, Enter) and click a size to change it later. Closed areas fill; click one to choose it. **Extrude** (Enter) or **Revolve** makes the body. The first bar button chooses `XY`, `XZ`, `YZ`, or any named datum plane. See the full [Sketching & 3D Curves Guide](../SKETCHER.md). To sketch from typed coordinates, open the arrow beside **Sketch** › **Sketch by numbers**.
  - **Revolve a profile:** Draw a straight construction line and choose it in **Revolve**. Its drawing direction sets the sweep direction. Or use the profile's left edge as the axis. For a flat-face sketch, open **Extrude or cut** and choose **Revolve instead** to create a separate body. Select the result and use **Edit sketch & revolution** to change its axis or angle.
  - **Patterns, curves, text:** A pattern shows its count (`× 4`); click it to change count and spacing. A chosen curve has handles to pull. **Text** stays text: **Change the text** edits words, height, angle and font. Put on a circle or curve, it follows it. While you draw, rest the pointer on another body and its corners, middles, centres and edges are met too. **Use edges of bodies** adds lines that follow the body, or another body you point at, also from edges beside or below the face. **Take apart into lines** makes any of these plain lines.
  - **Reusable Datum Planes (offset & angled):** Open **Objects › Datum plane…** (or `⌘K` → `Datum plane`) to create named construction planes offset from `XY`/`XZ`/`YZ` and tilted in X/Y/Z, then pick any datum plane with **Choose the plane** in the sketcher.
  - **Cross-Body Master-Sketch Projection:** Open **Objects › Project master sketch…** (`project-sketch <sketch> <plane|datum> [--offset <mm>] [--extrude <mm>]`) to project any closed sketch onto another plane or datum plane with optional mating clearance offset, or share one sketch across multiple bodies (`extrude-sketch <sketch> <distance>`).
  - **Steps bar:** Select a body with more than one step: its steps stand as icons at the bottom of the view. Drag a step to another place (on a touch screen tap it first), use the eye to switch it off, the pencil to change its values. Drag the upright marker to see the body as it was after an earlier step. In the terminal: `step move <id> to 2`.
  - **Live Feature-Timeline Suppression & Reordering:** In the **Objects** tree, expand **Steps** on any multi-step body to **Suppress / Unsuppress** or reorder (**↑ / ↓**) wrapper steps non-destructively (CLI: `step list`, `step suppress`, `step unsuppress`, `step move <id> earlier|later`).
  - **Emboss and engrave a curved face:** Go into the body, tap its round wall where the sketch or lettering belongs, click **Sketch here**, draw or type, press Enter. The arrow pulls it out of the wall or pushes it in. On cylinders and cones it is rolled round the wall; **Straight on, not rolled round** pushes it on flat instead. A tap on another place of the wall moves it.
  - **Sketch on a flat face:** Select any solid body → click **Sketch on face** in the bottom bar (or press `Enter`, tap a flat face, and click **Sketch here**). Draw with the same tools, press Enter and pull the arrow out of the face (add material) or into it (pocket / through-hole). Several closed shapes are one step. The sketch stays attached to that face when upstream dimensions change.
- **Terminal / CLI:**
  ```text
  datum-plane add XY --offset 25 --tilt-x 15 --name AngledDeck
  draw-sketch new "Plate" : rect 0,0 50,30 ; rule fix 0,0 ; size 50 @25,0 ; center-slot 25,15 35,15 6 ; circle 8,8 5 ; rows @10.5,8 count 3 across 14
  draw-sketch show Plate
  face-sketch extrude "Housing" top --width 12 --height 8 --distance 6
  face-sketch cut "Housing" top --diameter 6 --through
  ```

## Sketch Loft & Path Sweep

- **GUI:**
  - **Loft:** Open **Objects › Loft…** (or `⌘K` → `Loft…`). Sketches on flat faces count too: a loft can grow out of one body and end on another. The closed sketches are listed in order; add others, move one up, take one out with ×, or give one an offset from its plane. With three or more sketches in order round a middle, **Closed ring** runs on from the last to the first, without ends. The exact shape shows in the view while you choose. **Create loft** makes a body that follows its sketches; **Edit loft** in the inspector changes it later.
    - **Guide curves:** draw an open line that runs from outline to outline, for instance on the XZ plane. In the sketcher an × marks each place where a line of another sketch runs through the plane, and the pointer catches it. Choose the curve under **Guide curves** and the sides follow it. It has to touch every outline.
    - **Square at the start / end:** the sides leave the sketch at a right angle; the strength (0.05–10) says how far that reaches.
    - **Straight sides** for three or more sketches: flat from one to the next, not smooth.
  - **Sweep along path:** Open **Objects › Sweep along path…** (or `⌘K` → `Sweep along path`), pick **Round pipe** (diameter, and a wall for a hollow one) or a closed profile sketch, then the path sketch, and click **Create sweep**. A profile sketch can also twist and change its size along the path. The profile's origin runs on the path. The sweep follows its sketches; the pipe icon in Properties changes it.
  - **Curve through space:** Open **Objects › Curve through space** and tap points in the view. Near X, Y or Z the line follows that direction; type a length and press Enter. **Smooth** draws curves, **Pipe along it** makes the tube.
    - **Sizes and rules:** With **Select**, tap a line or point; Shift adds more, by finger just tap on. The icons give a length, X, Y or Z as direction, an angle, equal, parallel, square, fixed. Click a size to change it.
    - **Direction:** Tap a smooth point or an end; X, Y or Z sets the way the curve runs there, or pull the orange dot.
    - **In the view:** The eye beside the curve in **Objects** shows or hides it.
  - **Curve where two bodies meet:** Select two bodies that cut through each other and open **Objects › Curve where two bodies meet**. **Pipe along it** puts a bead round the joint. It follows when you move or change a body.
  - **Along edges:** Go into a body, choose edges that go on from one another and tap **Along edges**. Give the pipe its diameter or choose an outline. It follows when the size of the body changes.
  - **Lay a line onto a body:** Draw the line as a sketch, open **Objects › Lay a line onto a body**, choose both, then **Create curve** or **Pipe along it**. Over a gap it becomes one curve on each side.
- **Terminal / CLI:**
  ```text
  loft-through "Low" "High" --guide "Side" --name "Handle"
  loft-through "Low" --offset 5 "High" --start 1 --end 0.5
  loft-through edit "Handle" "Low" "High"
  loft-through "East" "North" "West" "South" --ring --name "Bracelet"
  loft BaseRect MidCircle TopCircle --heights 0,15,30 --smooth --name Vase
  sweep-path PipeProfile PipeRail --name Elbow
  sweep-path Slot Straight --twist 90 --scale 0.5
  pipe PipeRail 10 --wall 1 --name Tube
  ```
  `loft-through` makes the exact loft of the panel; `loft` stacks polygons at heights as CAD Script.

## Ribs, Webs & Gussets

- **GUI:** Draw an open line with **Sketch path** (on a datum plane at the height of the rib's top, or from the side for a gusset). Select the body, open **Rib** (Object menu or `⌘K`), choose the line, the thickness and the side it grows to, and a draft if the part is to be moulded. The line need not reach the walls. **Edit rib** changes it later; the rib follows its line and its body.
- **Terminal / CLI:**
  ```text
  rib Tray Middle 2 draft 1
  rib Angle Slant 3 right
  ```

## Offset and Pull a Face

Select a flat face and choose **Offset and pull**. Set **Boundary
offset** to a negative number for an inset or a positive number to
widen the outline. Drag the normal arrow or type **Pull distance**.
Positive adds material and negative cuts a recess. One **Apply**
saves the feature, and one **Undo** restores the starting body.

```text
offset-pull -4 "Plate" --face top --offset -3
```

## Open Surfaces (Grid, Ruled, Coons, Gordon Curve Network & Extend)

![Curved Coons and curve-network surface thickened into a printable solid](images/06-coons-and-network-surfaces.png)

Surfaces are open B-rep sheets (never exported or printed as solids until thickened or joined into a closed volume). When you select a sheet, the **Sheet Toolbar** appears automatically with **Thicken**, **Extend sheet**, **Join**, **Fillet sheets**, **Close**, **Cut with it**, and **Trim sheet**.

- **Four-boundary-curve Coons patch (`surface coons`):**
  ```text
  surface coons \
    --arc "0,0,0 15,0,4 30,0,0" \
    --spline "30,0,0 30,10,-2 30,20,0" \
    --arc "30,20,0 15,20,4 0,20,0" \
    --spline "0,20,0 0,10,-2 0,0,0" --name Roof
  ```
- **Curve-network (Gordon) surface (`surface network`):**
  ```text
  surface network \
    --u-line "0,0,0 30,0,0" --u-arc "0,10,0 15,10,5 30,10,0" --u-line "0,20,0 30,20,0" \
    --v-line "0,0,0 0,20,0" --v-arc "15,0,0 15,10,5 15,20,0" --v-line "30,0,0 30,20,0" \
    --name Canopy
  ```
- **Extend & Thicken:**
  - **GUI:** Select the sheet → click **Extend sheet** (choose distance in mm and side `All`, `u0`, `u1`, `v0`, or `v1`) → click **Thicken** to turn it into a watertight printable solid.
  - **Terminal / CLI:**
    ```text
    surface extend 5 Canopy --side all
    surface thicken 2 "Canopy extended"
    ```

## Sheet Metal

- Start from a flat plate (`sheet plate 80 50 1.5`) or **Exact › Sheet plate**, then select straight edges to add **Flanges** (with reliefs & partial insets), **Hems**, **Bends**, and **Cut-outs**, and export the unfolded **Flat Pattern (DXF)** with automatic bend-order collision checking.
