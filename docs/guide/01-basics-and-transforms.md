# 1. Basics, Navigation & Transforms

![CrispCAD workspace with a selected solid body and the docked Body Quick-Action Bar](images/01-workspace-overview.png)

## Viewport & Camera

- **Orbit:** Right-drag, twist two fingers on the trackpad or the screen, or Shift + two-finger scrolling. **Settings › Two-finger swipe** can make a plain swipe turn the view
- **Pan:** Middle-drag, Shift + right-drag, or two-finger scrolling (with the Fusion camera controls). The model follows your fingers; **Settings › Two-finger scrolling** reverses it.
- **Zoom:** Scroll wheel or pinch
- **Standard views:** Click the top-right **View Cube** faces (`Top`, `Front`, `Right`, …) or press `1`–`6`, `Home` (reset), `F` (fit selection)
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
  - **Precise gizmos:** Switch to **Move** (`G`), **Rotate** (`R`), or **Scale** (`S`) in the top bar, or type exact millimeter/degree values in the right-hand **Properties** pane.
  - Pure moves, rotations, and positive scales update synchronously in under 1 ms without re-running the geometry worker.
- **Terminal / CLI:**
  ```text
  move "Housing" 20 0 10
  rotate "Housing" 0 0 45
  scale "Housing" 1.25 1 1
  ```
- **Cube or Box:** a **Cube** keeps its edges equal. Click the chain above it to release them; it then resizes like a Box.
- **Undo / Redo:** `⌘Z` / `⇧⌘Z`. Every modeling edit is recorded in portable history; camera moves and temporary drag previews never pollute undo history.
