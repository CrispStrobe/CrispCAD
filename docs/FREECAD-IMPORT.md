# Importing FreeCAD Files (`.FCStd`)

CrispCAD imports **FreeCAD** `.FCStd` documents (versions 0.21, 1.0, and 1.1/26.x) directly as editable parametric bodies, linked instances, and exact B-rep solids — preserving names, colors (including per-face colors), assembly groups, and spreadsheet/VarSet parameters.

---

## 1. How to Import a FreeCAD File

- **Editor (GUI):** Open **File › Import FreeCAD file…** and select a `.FCStd` file. Everything is imported as one undoable step.
- **Built-in Terminal:**
  ```text
  import freecad bracket.FCStd
  ```
- **Command-Line Interface (CLI):**
  ```bash
  node apps/cli/crispcad.mjs import project.bcad bracket.FCStd
  ```
- **MCP (Automation / AI Agents):** Call `cad_import_freecad` with `name`, `base64`, `expectedRevision`, and optional `preview: true` to review the import report before committing.

---

## 2. What Gets Imported

| FreeCAD Object | CrispCAD Result |
| --- | --- |
| `PartDesign::Body` | Editable parametric body whose supported PartDesign steps are replayed live and verified against FreeCAD's stored shape (or imported as an exact B-rep body if replay is not possible). |
| `Part::Box`, `Part::Cylinder`, `Part::Sphere` & Booleans (`Cut`, `Fuse`, `Common`, `MultiFuse`, `MultiCommon`) | Editable CrispCAD primitives and retained Booleans when they match FreeCAD's stored shape. |
| Other `Part::Feature` / imported STEP solids | Exact B-rep solid bodies (`exact-body`). |
| `App::Part` & Folders | Nested assembly groups with container placements applied to members. |
| `App::Link` & `App::Link` Arrays (`ElementCount > 0`) | CrispCAD linked `instance` nodes with exact placement (`Placement`, `PlacementList`, `ElementList`, `VisibilityList`, and `LinkTransform`). Arrays are grouped under the array's label. External, scaled, and sub-element links are skipped and listed by name. |
| Hidden bodies | Imported suppressed so they stay available without cluttering the viewport. |
| Labels & Colors (`ShapeAppearance`, `ShapeColor`, `DiffuseColor`) | Preserved as object names, body colors, and per-face colors. |
| `Spreadsheet::Sheet` aliases & `App::VarSet` properties | Imported as named [model parameters](PARAMETERS.md) (`mm`, `deg`, or scalar) with supported arithmetic expressions kept bound to replayed features. |

---

## 3. Parametric Feature Replay

When importing a `PartDesign::Body`, CrispCAD walks the feature chain from the first feature to the Tip (skipping suppressed features, just like FreeCAD) and replays supported steps as live CrispCAD features. **Every replayed step is verified against FreeCAD's own stored shape** (volume, bounding box, and symmetric difference); CrispCAD never silently substitutes a different shape.

| PartDesign Feature | Replayed as |
| --- | --- |
| **Pad & Pocket** | Editable sketch extrusions & Boolean cuts (one-way, symmetric, two-lengths, and through-all), including sketches with multiple islands and parametric end-face or datum-plane offsets. |
| **Fillet** | Editable exact B-rep fillet on FreeCAD's named edges (or all edges). |
| **Chamfer** | Editable exact B-rep chamfer — **equal distance**, **two distances**, and **distance and angle** — on FreeCAD's named edges. |
| **Thickness (Shell)** | Editable exact B-rep shell (inward or outward, arc or sharp intersection corners) with FreeCAD's named open faces. |
| **Draft** | Editable exact B-rep draft (`operation: 'draft'`) on FreeCAD's named faces with neutral plane and draft angle (including parameter expressions). |
| **Other features** *(Revolution, Groove, Hole, Patterns, Mirror, Loft, Pipe, …)* | Kept exact using FreeCAD's stored tool shape (`AddSubShape`) or exact Boolean delta so earlier replayed steps stay editable wherever possible; otherwise falls back cleanly to FreeCAD's stored B-rep shape. |

---

## 4. Import Report, Limits & Troubleshooting

Every import outputs a clear summary showing:
- FreeCAD version, body count, and imported parameters.
- Each PartDesign step and whether it was **replayed**, **kept as an exact tool/delta**, or **taken from FreeCAD's stored shape** (with the exact reason).
- Any skipped objects (standalone sketches, external/scaled links, open surfaces, or unsaved/uncomputed shapes).

### Limits

| Limit | Desktop / CLI / MCP | Tablet |
| --- | ---: | ---: |
| File size | 64 MiB (CLI/MCP: 16 MiB) | 4 MiB |
| Expanded archive size | 512 MiB | 128 MiB |
| Objects per document | 20,000 | 5,000 |
| Sketch loops / corners per outline | 16 / 256 | 16 / 256 |

### Troubleshooting

- **"The file holds no shape for it":** Open the file in FreeCAD, run **Recompute**, and save it again so `.brp` shapes are embedded in the `.FCStd` archive.
- **"No colours":** The file was saved in headless FreeCAD without `GuiDocument.xml`; geometry still imports cleanly with a default color.
- **Open surfaces skipped:** CrispCAD imports closed watertight solids only; solidify open shells in FreeCAD before importing.

---

## 5. Provenance

CrispCAD's FreeCAD reader is an original BSD-3-Clause clean-room implementation built from public format documentation (PKWARE ZIP, W3C XML 1.0, FreeCAD's public `.FCStd` format docs, and OpenCASCADE's public ASCII `.brep` format specification). No LGPL FreeCAD or OpenCASCADE source code was read or copied.
