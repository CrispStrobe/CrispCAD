# 5. Code Mode, Parameters, Import/Export & 3D Printing

## Code Mode (CAD Script) & Direct Face-to-Code Editing

![CAD Script editor beside a parametric coded solid](images/07-code-mode.png)

CrispCAD's built-in **Code** editor lets you design fully parametric parts in **CAD Script**, or paste and convert **OpenSCAD**, **JSCAD**, and **kernelCAD** scripts.

- **Open the editor:** Click **Code** in the toolbar (`⌘K` → `code`), or open the persistent **Code workspace** beside the 3D viewport.
- **Live parameter fields:** Every `param` line in your script appears as a typed input field beside the preview. Editing overrides previews immediately without cluttering Undo history; clicking **Create / Update** saves one undoable step.
- **Direct face-to-code editing:** Press `Enter` on any coded solid, click a face, and pick **Number in the script** to adjust the exact dimension or parameter that created that face — keeping comments, formatting, and downstream fillets intact.

### Example: Parametric Flange with Mechanical Profiles & Exact Finishing

```cad
param outerR: mm = 26;
param slotLen: mm = 14;
param thickness: mm = 6;
param filletR: mm = 1.5;

let plate = circle2d(outerR, 64);
let slot = slot2d(slotLen, 6, 48);
let boltHoles = polarRepeat2d(6, move2d(outerR - 6 mm, 0, circle2d(2.2, 32)));
let flange = extrudeProfile(thickness, subtract2d(plate, slot, boltHoles));

// Exact B-rep finishing directly inside CAD Script:
return fillet(filletR, flange, "top");
```

You can also use `roundedRectangle2d`, `regularPolygon2d`, `teardrop2d` (support-free horizontal holes), `spurGear2d`, `thread`, `coil`, `sweep`, `loft`, `smoothLoft`, `rib`, `minkowski`, `hull`, `chamfer`, and `shell` directly inside CAD Script. See the full [CAD Script API Reference](../CODE-MODE.md).

---

## Model Parameters & Formulas

Use **Parameters** in the top bar to define project-wide dimensions (such as `wall = 2.4 mm`, `clearance = 0.2 mm`, `boltPitch = 20 mm`) and drive box/cylinder/sphere sizes, positions, sketch constraints, extrusions, fillets, and CAD Script parameters from one place.

```text
param set wall 2.4 mm
param set clearance 0.2 mm
param list
```

See [Parameters & Formulas](../PARAMETERS.md) for all supported units and math functions.

---

## Built-in Terminal, CLI & MCP Automation

![Built-in terminal running modeling and inspection commands](images/08-terminal-and-cli.png)

- **Interactive Terminal:** Open **Terminal** from the top bar (`⌘K` → `terminal`) to run modeling, sketching, inspection, and export commands interactively. Type `help` or `help <command>` for live syntax.
- **Headless CLI:** Automate builds, inspections, and exports from shell scripts:
  ```bash
  node apps/cli/crispcad.mjs import project.bcad part.igs
  node apps/cli/crispcad.mjs run project.bcad "fillet 1.5 Part --face top"
  node apps/cli/crispcad.mjs export project.bcad out.step
  ```
- **MCP Server:** Connect AI coding agents directly to CrispCAD via `apps/mcp/host.mjs` (see the [MCP Server Reference](../MCP.md)).

---

## Importing & Exporting CAD Files

### Supported Import Formats

- **Exact B-Rep CAD:** **STEP** (`.step`/`.stp`), **IGES 5.3** (`.igs`/`.iges` — including B-rep solids, trimmed/ruled/offset/NURBS surfaces, CSG primitives & boolean trees, and assemblies with linked instances; see [Importing IGES Files](../IGES-IMPORT.md)), and **FreeCAD** (`.FCStd`).
- **Meshes & 2D Drawings:** **STL**, **OBJ**, **PLY**, **3MF**, **DXF/DWG** & **SVG** sketches, **KiCad** boards, and **LDraw**.
- **Parametric Scripts:** **CAD Script** (`.cadcode`), **OpenSCAD** (`.scad`), **JSCAD** (`.js`/`.jscad`), and **kernelCAD** (`.kcad.ts`).

### Supported Export Formats

- **CAD & Manufacturing:** **STEP (AP214)** (exact B-rep with colors and assemblies), **STL**, **OBJ**, **3MF** (with per-face colors), **DXF/DWG/SVG/PDF** (2D technical drawings with dimensions, tolerances, hole tables, and sheet-metal flat patterns).
- **Robotics & Simulation:** **URDF**, **MJCF**, and **SDFormat 1.9** with joints, limits, and inertial properties.

---

## 3D Printing & Slicing Workflow

1. **Choose a Printer Profile & Calibrated Fits:** Select your printer and material profile to apply calibrated tolerances automatically (`fit "M3 loose"`, `fit "Thread clearance"`, `fit "Snap fit play"`).
2. **Repair Imported Meshes (if needed):** Select an imported STL/OBJ/3MF mesh and click **Repair mesh** to close holes, fix inverted normals, and heal non-manifold edges. See [Mesh Repair](../MESH-REPAIR.md).
3. **Check Printability & Orient:** Run **Printability** (`printability`) to detect overhangs, thin walls, and build-plate clearance, and use **Lay flat** to seat the best face on the bed. For oversized parts, use **Split for bed** with alignment pins or printed joints.
4. **Slice, Estimate & Send:** Open **Slice & Print** (`estimate`) to preview layer toolpaths, inspect filament weight and print time, save `.gcode` / `.3mf`, or send directly to a Bambu Lab printer on your local network. See the [3D Printing Guide](../PRINTING.md).
