# 1. Basics, Navigation & Transforms

![CrispCAD workspace with a selected solid body and the docked action bar](images/01-workspace-overview.png)

## Viewport & Camera

- **Orbit:** Right-drag, twist two fingers on the trackpad or the screen, or Shift + two-finger scrolling. **Settings › Two-finger swipe** can make a plain swipe turn the view
- **Pan:** Middle-drag, Shift + right-drag, or two-finger scrolling (with the Fusion camera controls). The model follows your fingers; **Settings › Two-finger scrolling** reverses it.
- **Zoom:** Scroll wheel or pinch
- **Standard views:** Click the top-right **View Cube** faces (`Top`, `Front`, `Right`, …) or press `1`–`6`, `Home` (reset), `F` (fit selection)
- **Hide bodies:** The eye beside a body in **Objects** hides or shows it. In the action bar at a selected body: **Hide** (`Ctrl+H`) and **Show only this** (`Shift+I`; once more brings the others back). The yellow eye with a number at the bottom left says how many are hidden; tap it to show all (`Ctrl+Shift+H`). Hidden bodies stay in the model: they are saved, exported and printed.
- **Views and display:** The camera icon in the view bar draws bodies with or without edges, see-through or as lines, and saves views by name: camera, hidden bodies and drawing style. They stay on this device and are not part of the project file.
- **Command Palette:** Press `⌘K` (macOS) / `Ctrl+K` (Windows/Linux) and type any action name — including terms from Fusion 360, FreeCAD, Tinkercad, or SolidWorks (e.g., `fillet`, `pocket`, `pad`, `chamfer`, `shell`, `array`).

## Adding Shapes

- **GUI:** Open the **Shapes** pane on the right and click (or drag onto the build plate) any primitive (**Box**, **Cylinder**, **Sphere**, **Tube**, **Gear**, **Bracket**, …).
- **Terminal / CLI:**
  ```text
  add box 40 30 20 --name Housing
  add cylinder 10 25 --name Pin
  ```
- **CAD Script:**
  ```js
  return box(40, 30, 20);
  ```

## Moving, Rotating & Scaling

- **GUI:**
  - **Select & Drag:** Click any body and drag directly across the workplane or onto another body's surface (magnetic snapping aligns faces and edges automatically).
  - **Precise gizmos:** Switch to **Move** (`G`), **Rotate** (`R`), or **Scale** (`S`) in the top bar, or type exact millimeter/degree values in the right-hand **Properties** pane. On a tablet held upright, open it with **Properties** in the bottom bar.
  - Pure moves, rotations, and positive scales update synchronously in under 1 ms without re-running the geometry worker.
- **Terminal / CLI:**
  ```text
  move "Housing" 20 0 10
  rotate "Housing" 0 0 45
  scale "Housing" 1.25 1 1
  ```
- **Cube or Box:** a **Cube** keeps its edges equal. Click the chain above it to release them; it then resizes like a Box.
- **Undo / Redo:** `⌘Z` / `⇧⌘Z`. Every modeling edit is recorded in portable history; camera moves and temporary drag previews never pollute undo history.

## Colour and finish

- **GUI:** the palette icon beside the colour in **Properties** (or **Objects › Colour and finish…**) sets colour and finish of the body: satin, matt, gloss, metal or glass. For single faces, tap the body, tap it again on a face, add more faces with further taps, then press the palette icon in the bar. The look stays on its face when the body is resized, rounded, cut or joined.
- **Terminal / CLI:**
  ```text
  paint "Housing" #4f93ee gloss
  paint "Housing" top front #e0483f metal
  paint "Housing" none
  ```
- **Files:** 3MF and STEP keep the colours of faces, and STEP and FreeCAD files bring theirs along. OBJ keeps one colour per body. Finishes stay in the project. Two flush faces that are joined become one face with one colour.
- **Soft shadows:** Once the view stands still, corners and the places where bodies meet get a soft shadow. Settings › *Soft shadows* turns it off. On a computer without a graphics chip they are off until you turn them on there.
