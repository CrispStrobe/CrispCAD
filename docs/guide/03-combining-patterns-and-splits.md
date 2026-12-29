# 3. Combining, Patterns, Mirrors & Splits

## Boolean Operations (Union, Subtract, Intersect)

![Two overlapping solids selected showing the multi-body Union, Subtract, and Intersect bar](images/04-multi-body-combine.png)

- **GUI:**
  1. Select two or more solid bodies (`Shift+Click` in the viewport or Objects tree).
  2. Click **Union**, **Subtract**, or **Intersect** directly in the **action bar** (icons at the left of the view).
  - For **Subtract**, the first selected body is kept and all subsequently selected bodies are cut out of it.
  - **Keep the tool** (icon, stays on until pressed again): the body that cuts stays. Change its size and the cut changes with it; move it away and the cut stays where it is.
  - **Split by body:** Select the body to split, then the one that cuts it. You get the part outside and the part inside.
  - **Align & Distribute:** With 2+ bodies selected, click **Align** in the action bar to line up **Left / Center / Right** (X), **Front / Center / Back** (Y), or **Bottom / Center / Top** (Z), or **Distribute** 3+ bodies with equal gaps.
- **Terminal / CLI:**
  ```text
  union "Base" "Boss"
  subtract "Base" "Cutout"
  intersect "BlockA" "BlockB"
  subtract "Block" "Pin" --keep-tool
  split "Block" by "Pin" inside --keep-tool
  align z min "Base" "Boss"
  distribute x gaps "A" "B" "C"
  ```
- **CAD Script:**
  ```js
  return subtract(
    union(box(40, 30, 10), move([0, 0, 8], cylinder(8, 12, 32))),
    cylinder(4, 24, 24)
  );
  ```

## Mirror, Linear & Circular Patterns, and Plane Split

![Circular pattern and mirrored bodies in the viewport](images/05-pattern-and-mirror.png)

- **GUI:** Select a body → click **Mirror**, **Pattern**, or **Split** in the **action bar** (icons at the left of the view).
  - **Mirror:** Pick the reflection plane (`XY`, `XZ`, `YZ`, or custom offset) and whether to keep the original.
  - **Pattern:** Choose **Linear** (count + spacing from centre to centre, or the gap between copies) or **Circular** (count + axis + total angle), or **Along a line**: the copies follow a sketch or a curve through space, evenly over all of it or at a distance, and turn with it if you like. They move along when the line changes.
    Under **Linear**, turn on **Second direction** to make a grid. Choose a different axis and set its count and spacing. A grid can contain up to 64 instances.
    Choose **At sketch points** for an irregular layout. Pick a drawn sketch and choose 2 to 64 points. The copies place the seed origin on each point and follow its edits.
  - **Split:** Choose X, Y or Z, then drag the handle along the coloured rail, type the position, or tap a flat face. The yellow outline shows where the body is cut. Keep both halves or one of them.
  - All three are parametric — select the result and click **Edit mirror / Edit pattern / Edit split** in **Properties** at any time.
- **Terminal / CLI:**
  ```text
  mirror "Bracket" x --keep
  pattern "Pin" linear x 4 15
  pattern "Pin" linear x 3 12 grid y 2 -14
  pattern "Lug" circular z 6 sweep 360
  pattern "Post" path "Way" 8
  pattern "Post" path "Way" 5 spacing 20 upright
  draw-sketch new "Layout" : point 10,0 30,12 16,26
  pattern "Pin" points "Layout" all
  split "Housing" z 10 --both
  ```

## Overlaps, moving joints and the parts list

- **Check interference** (command palette or menu) lists bodies that overlap. The deepest come first. Tap a pair to see the shared part, pale yellow where it is shallow (0.05 mm), pink at half a millimetre, dark red from 5 mm; the arrows go to the next pair. The bar of an exploded view and of a joint has a switch that marks overlaps in the same colours while the parts move.
- **Assembly › Mechanism › Move on a slider** moves a joint. Overlaps show in red while it moves; the button with the two squares turns that off. Play goes on until you press Pause.
- **Assembly › Parts list** shows quantity, material and mass, and saves CSV or Markdown. In the terminal: `bom`, `bom csv`, `bom md`.
