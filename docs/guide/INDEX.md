# CrispCAD User Guide

A practical, task-oriented manual for designing parts and assemblies in **CrispCAD** across all three workflows: **GUI**, **Terminal / CLI**, and **Code (CAD Script & MCP)**.

Every screenshot in this guide is generated automatically from the live application (`npm run docs:screenshots`), keeping the guide in sync with the interface.

## Chapters

1. [Basics, Navigation & Transforms](01-basics-and-transforms.md) — Camera controls, adding primitives, moving/rotating/scaling, snapping, color & finish, and undo history.
2. [Rounding, Beveling, Hollowing & Holes](02-rounding-beveling-and-hollowing.md) — Exact fillets (including variable radius), chamfers, shells, drafts, ISO holes & fasteners, threads, springs, face edits, and converting meshes to solids.
3. [Combining, Patterns, Mirrors & Splits](03-combining-patterns-and-splits.md) — Union, subtract, intersect, align/distribute, mirror, linear/grid/circular/path/point patterns, plane & body splits, interference checks, and parts lists (BOM).
4. [Sketches, Extrusions, Surfaces & Sheet Metal](04-sketches-extrusions-and-surfaces.md) — 2D constrained sketches (including centered slots, curves, text-on-curve), extrude/revolve/loft/sweep, sketch-on-face (flat & curved), 3D curves, open surfaces, and sheet metal.
5. [Code Mode, Parameters, Import/Export & 3D Printing](05-code-parameters-and-printing.md) — Parametric CAD Script, exact `fillet`/`chamfer`/`shell`/`minkowski`/`hull`, model parameters & formulas, STEP/IGES/FreeCAD/STL/DXF import & export, mesh repair, printability, and slicing.

## Deep-Dive Reference Docs

| Guide | What you will learn |
| --- | --- |
| [CAD Script & Code Mode API](../CODE-MODE.md) | Complete function reference (3D primitives, 2D mechanical profiles, gears, threads, coils, ribs, sweeps, lofts, exact `fillet`/`chamfer`/`shell`, `minkowski`, `hull`, patterns, and math). |
| [Sketching & 3D Curves](../SKETCHER.md) | Every 2D drawing tool, constraints, curved-face sketching, 3D space curves, and full `draw-sketch` / `draw-curve` CLI syntax. |
| [Parameters & Formulas](../PARAMETERS.md) | Named model parameters, unit-checked expressions, property bindings, and formula functions. |
| [Importing IGES Files](../IGES-IMPORT.md) | Importing IGES 5.3 B-rep solids, CSG primitives & boolean trees, assemblies, and trimmed surfaces as exact editable bodies. |
| [Terminal & CLI Workspace](../TERMINAL-WORKSPACE.md) | Interactive terminal commands, batch CLI scripts, and persistent Code workspace workflows. |
| [Engineering Assembly CLI](../ENGINEERING.md) | Multi-part scripted assemblies, motion checks, studio views, and print kits. |
| [MCP Server Reference](../MCP.md) | Connecting AI agents and automation tools to CrispCAD over MCP. |
| [3D Printing & Fits](../PRINTING.md) | Printer profiles, calibrated fits, printed joints, bed splitting, and Bambu LAN printing. |

---

## Quick Reference: "How do I…?"

| Task | GUI (1-click / shortcut) | Terminal / CLI | Code / MCP |
| --- | --- | --- | --- |
| **Add a box / cylinder / sphere** | Right pane **Shapes** (or drag onto bed) | `add box 40 30 20` | `box(40, 30, 20)` / `cad_add_shape` |
| **Move / Rotate / Scale** | Click-drag in Select, or `G` / `R` / `S` | `move "Box" 10 0 0` / `scale "Box" 1.5 1 1` | `move([10,0,0], s)` / `cad_transform` |
| **Draw a centered slot** | **Sketch** › Slot flyout › **Slot from its middle** | `draw-sketch new "S" : center-slot 0,0 12,0 8` | `slot2d(24, 8)` / `cad_draw_sketch` |
| **Round edges (Fillet)** | Select body → **Round** (or `⌘K` → `fillet`) | `fillet 2 "Box"` or `fillet 2 "Box" --face top` | `fillet(2, s, "top")` / `cad_exact_feature` |
| **Bevel edges (Chamfer)** | Select body → **Bevel** (or `⌘K` → `chamfer`) | `chamfer 1.5 "Box"` | `chamfer(1.5, s)` / `cad_exact_feature` |
| **Hollow a body (Shell)** | Select body → **Hollow** | `shell 2 "Box" --open top` | `shell(2, s, "top")` / `cad_exact_feature` |
| **Tilt faces (Draft)** | `Enter` on body → pick faces → **Tilt** | `draft 3 "Box" --pull 0,0,1` | `cad_exact_feature` (`draft`) |
| **Drill a standard screw hole** | Select body → **Hole** | `hole M3 counterbore "Box" --at 0,0,20` | `cad_hole` |
| **Union / Subtract / Intersect** | Select 2+ bodies → **Union / Subtract / Intersect** | `union "A" "B"` / `subtract "A" "B"` | `union(a, b)` / `subtract(a, b)` |
| **3D Minkowski / Convex Hull** | **Code** editor | `code` | `minkowski(box(20,14,8), sphere(2))` / `hull(…)` |
| **Align & Distribute** | Select 2+ bodies → **Align** (or `⌘K` → `align`) | `align x center` / `distribute x gaps` | `cad_run_commands` (`align` / `distribute`) |
| **Measure distance (Ruler)** | Drawings & Checks → **Measure distance (Ruler)** | `distance 0,0,0 3,4,0` / `distance "A" "B"` | `cad_run_commands` (`distance`) |
| **Add 3D Text** | Objects → **Add 3D Text** (or `⌘K` → `text`) | `text "CrispCAD" 14 4 --font sans` | `extrudeProfile(4, text2d("CrispCAD", 14))` |
| **Convert flat mesh → solid** | Select prismatic mesh → **Convert to solid** | `convert-solid "Star component 1"` | `cad_run_commands` (`convert-solid`) |
| **Mirror / Pattern / Split** | Select body → **Mirror / Pattern / Split** | `mirror "Box" x` / `pattern "Box" linear x 4 20` | `cad_mirror` / `cad_pattern` / `cad_split` |
| **Sketch on a flat face** | Select body → **Sketch on face** | `face-sketch extrude "Box" top --width 10 --height 10 --distance 5` | `cad_sketch_on_face` |
| **4-curve Coons / Gordon surface** | Terminal or MCP | `surface coons …` / `surface network …` | `cad_surface` (`coons` / `network`) |
| **Extend / Thicken a sheet** | Select sheet → **Extend sheet** / **Thicken** | `surface extend 5 "Sheet"` / `surface thicken 2 "Sheet"` | `cad_surface` (`extend` / `thicken`) |
| **Edit a script body** | Select code body → **Edit code** (or tap a face → **Number in the script**) | `script-number list "Gear"` | `cad_script_number` |
| **Import STEP / IGES / FreeCAD** | **File › Import STEP / IGES / FreeCAD…** | `import step a.stp` / `import iges b.igs` | `cad_import_step` / `cad_import_iges` |
| **[Repair an imported STL/OBJ](../MESH-REPAIR.md)** | Select mesh → **Repair mesh** | `repair "Mesh"` | `cad_repair_mesh` |
| **Check printability & slice** | **Printability** / **Slice & Print** | `printability` / `estimate` | `cad_check_printability` / `cad_print_estimate` |
| **Export STEP / STL / 3MF / DXF** | **Export** (`⌘E`) | `export step out.step` / `export stl out.stl` | `cad_export_step` / `cad_export_stl` |

---

## Regenerating Guide Screenshots

To refresh every screenshot in `docs/guide/images/` from the current editor UI:

```bash
npm run build
npm run docs:screenshots
```
