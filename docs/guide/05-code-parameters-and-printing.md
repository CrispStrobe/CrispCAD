# 5. Code Mode, Parameters, Import/Export & 3D Printing

## Code Mode (CAD Script) & Direct Number Editing

![CAD Script editor beside a parametric coded solid](images/07-code-mode.png)

- **GUI:** Open **Code** (`⌘K` → `code`) to write deterministic, sandboxed **CAD Script** with a live 3D preview and a field for each `param`. Choose an example to load it, or another language to write or paste **OpenSCAD**, **JSCAD** or **kernelCAD**; Undo brings the earlier text back.
- **Direct face-to-code editing:** Press `Enter` on any script body, click a face, and pick **Number in the script** to edit the exact numeric literal or parameter that created that face — comments, formatting, and downstream exact fillets stay intact.
- **Example CAD Script (with declarative exact `fillet`, `chamfer`, and `shell`):**
  ```js
  param outerR: mm = 20;
  param boreR: mm = 7;
  param height: mm = 10;
  let hub = cylinder(outerR, height, 48);
  let flange = move([0, 0, -height / 2 + 2 mm], cylinder(outerR + 5 mm, 4 mm, 48));
  return subtract(union(hub, flange), cylinder(boreR, height + 6 mm, 32));
  // Declarative exact post-ops (evaluated on the exact B-rep kernel):
  // return shell(2, fillet(2, box(40, 30, 20), "bottom"), "top");
  ```

## Built-in Terminal & Automation (CLI / MCP)

![Built-in terminal running modeling and inspection commands](images/08-terminal-and-cli.png)

- Open the **Terminal** from the top bar (or `⌘K` → `terminal`) to run any command interactively; type `help` or `help surface` for syntax.
- Run headless scripts via `apps/cli/crispcad.mjs`, or connect an AI agent via MCP (`apps/mcp/host.mjs`, with optional `--tool-groups`).

## Import, Export & 3D Printing

- **Import:** **STEP** (`.step`/`.stp`), **IGES** (`.igs`/`.iges`), **FreeCAD** (`.FCStd`, including PartDesign history replay & exact healed B-reps), **STL**, **OBJ**, **PLY**, **3MF**, **DXF/DWG** sketches, **LDraw**, and **kernelCAD (`.kcad.ts`)**.
- **Export:** **STEP (AP214)**, **STL**, **OBJ**, **3MF**, **DXF** (2D drawings & sheet-metal flat patterns), **URDF**, **MJCF**, and **SDFormat 1.9** (for robotics & MBD simulation).
- **3D Printing workflow:**
  1. **Mesh repair:** Select an imported mesh → click **Repair mesh** in the bottom bar to fix holes, flipped normals, non-manifold edges, and localized self-crossings.
  2. **Printability & Lay flat:** Check overhangs, thin walls, and bed fit (`Printability` / `Lay flat`).
  3. **Built-in Slicer & Print:** Open **Slice & Print** to preview toolpaths, estimate filament weight/time, download G-code, open in your external slicer, or send over Bambu LAN.
