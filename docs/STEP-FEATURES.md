# Recognizing Editable Features in STEP Files

Standard STEP files (`.step`, `.stp`) store exact B-rep geometry without a modeling history. CrispCAD can analyze an imported STEP solid and **rebuild it as editable parametric sketches, extrusions, holes, bosses, pockets, fillets, and chamfers** — automatically generating named [parameters](PARAMETERS.md) you can change right away.

---

## 1. How to Import a STEP File with Feature Recognition

- **Editor (GUI):**
  1. Open **File › Import STEP as exact bodies…** and select a `.step` or `.stp` file.
  2. In the import dialog, turn on **Recognise features** and click **Import**.
  3. Review the list of recognized features and parameter names; click **Parameters…** to edit hole diameters, pocket depths, boss heights, fillet radii, or chamfer sizes immediately.
- **Built-in Terminal:**
  ```text
  import step bracket.step features
  ```
- **Command-Line Interface (CLI):**
  ```bash
  # Preview recognized features without modifying the project
  node apps/cli/crispcad.mjs import project.bcad bracket.step --features --dry-run

  # Import and rebuild editable features
  node apps/cli/crispcad.mjs import project.bcad bracket.step --features
  ```
- **MCP (Automation / AI Agents):** Call `cad_import_step` with `features: true` (add `preview: true` to inspect the report before committing).

All bodies and parameters from the import are saved as one undoable step.

---

## 2. Recognized Features & Generated Parameters

| Geometry in the STEP Solid | Rebuilt in CrispCAD as | Generated Parameters |
| --- | --- | --- |
| Primary prismatic body outline (lines & arcs, including rounded vertical corners) | **Base** sketch & extrusion | Editable extrusion depth on the feature |
| Protruding regions on the base or side faces | **Boss** extrusion (joined) | `bossN_height` |
| Blind recesses open on one side (top, bottom, or side faces) | **Pocket** extrusion (cut) | `pocketN_depth` |
| Open passages through both sides | **Cut-out** extrusion (cut) | Editable sketch outline |
| Coaxial cylindrical/conical holes (plain, blind, drill-point, counterbored, countersunk) | **Hole** features (matching holes share parameters) | `holeN_d`, `holeN_depth`, `holeN_cb_d`, `holeN_cb_depth`, `holeN_cs_d`, `holeN_cs_angle`, `holeN_tip_angle` |
| Cylindrical, toroidal, or rolling-ball fillets (including 3-corner blends) | **Fillet** exact feature (grouped by radius) | `filletN_r` |
| Planar edge bevels (equal-distance and **asymmetric two-distance** chamfers) | **Chamfer** exact feature (grouped by size & reference face) | `chamferN_d` (plus `chamferN_d2` for two-distance chamfers) |

- When a STEP file contains multiple bodies, parameter names are prefixed per body (`b2_hole1_d`).
- Names already present in your project's parameter table are never overwritten (CrispCAD appends `_2`, `_3`, …).

---

## 3. Exact Verification & Partial Fallback

CrispCAD never guesses or silently alters imported geometry. Every rebuilt body is lowered on the exact B-rep kernel and verified against the original STEP solid (volume, bounding box, and symmetric difference):

1. **Fully rebuilt:** Every feature is editable and matches the imported STEP solid to `< 1e-6` relative volume and `< 1e-4 mm` bounds.
2. **Partially rebuilt:** If complex freeform or blended faces prevent rebuilding the outer outline, CrispCAD keeps the imported solid with its holes filled and cuts the recognized holes back out as editable parametric features.
3. **Imported as-is:** If no feature can be proven identical, the body imports unchanged as an exact B-rep solid — which still supports direct **Round**, **Bevel**, **Hollow**, **Hole**, **Move/Replace/Split faces**, and **Sketch on face**.

Every import prints a per-body summary (`rebuilt`, `in part`, or `as imported`) listing each recognized feature, its parameter names, and the reason any complex region stayed as imported.

---

## 4. Provenance

CrispCAD's STEP feature recognition is an independent BSD-3-Clause implementation informed by standard published CAD feature-recognition literature (face adjacency graphs, 2.5D slab decomposition, and blend suppression). No GPL or LGPL feature-recognition code was used.
