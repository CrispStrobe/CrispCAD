# CrispCAD User Guide

A practical, task-oriented manual for modeling in **CrispCAD** across all three workflows: **GUI**, **CLI / Terminal**, and **Code (CAD Script & MCP)**.

Every screenshot in this guide is generated automatically from the live application via Playwright (`npm run docs:screenshots`), so the docs stay in sync whenever the UI changes.

## Chapters

1. [Basics, Navigation & Transforms](01-basics-and-transforms.md) — Camera, primitives, moving/rotating/scaling, snapping, undo/history.
2. [Rounding, Beveling, Hollowing & Holes](02-rounding-beveling-and-hollowing.md) — Exact fillets, chamfers, shells, drafts, ISO holes & fasteners, and why imported triangle meshes differ from solid bodies.
3. [Combining, Patterns, Mirrors & Splits](03-combining-patterns-and-splits.md) — Union, subtract, intersect, mirror, linear/circular patterns, and plane split.
4. [Sketches, Extrusions, Surfaces & Sheet Metal](04-sketches-extrusions-and-surfaces.md) — 2D constrained sketches, extrude/revolve, sketch-on-face, ruled/Coons/Gordon curve-network surfaces, sheet extension, thickening, and sheet-metal flanges/bends.
5. [Code Mode, Parameters, Import/Export & 3D Printing](05-code-parameters-and-printing.md) — CAD Script, design parameters, direct script-number editing, STEP/IGES/FreeCAD/STL/DXF, mesh repair, printability, built-in slicer, and assemblies.

---

## Quick Reference: "How do I…?"

| Task | GUI (1-click / shortcut) | Terminal / CLI | Code / MCP |
|---|---|---|---|
| **Add a box / cylinder / sphere** | Right pane **Shapes** (or drag onto bed) | `add box 40 30 20` | `box(40, 30, 20)` / `cad_add_shape` |
| **Move / Rotate / Scale** | Click-drag in Select, or `G` / `R` / `S` | `move "Box" 10 0 0` / `scale "Box" 1.5 1 1` | `move([10,0,0], s)` / `cad_transform` |
| **Round edges (Fillet)** | Select body → bottom bar **Round** (or `⌘K` → `fillet`) | `fillet 2 "Box"` or `fillet 2 "Box" --face top` | `cad_exact_feature` (`fillet`) |
| **Bevel edges (Chamfer)** | Select body → bottom bar **Bevel** (or `⌘K` → `chamfer`) | `chamfer 1.5 "Box"` | `cad_exact_feature` (`chamfer`) |
| **Hollow a body (Shell)** | Select body → bottom bar **Hollow** | `shell 2 "Box" --open top` | `cad_exact_feature` (`shell`) |
| **Tilt faces (Draft)** | `Enter` on body → pick faces → **Tilt** | `draft 3 "Box" --pull 0,0,1` | `cad_exact_feature` (`draft`) |
| **Drill a standard screw hole** | Select body → bottom bar **Hole** | `hole M3 counterbore "Box" --at 0,0,20` | `cad_hole` |
| **Union / Subtract / Intersect** | Select 2+ bodies → bottom bar **Union / Subtract / Intersect** | `union "A" "B"` / `subtract "A" "B"` | `union(a, b)` / `subtract(a, b)` |
| **Align & Distribute** | Select 2+ bodies → bottom bar **Align** (or `⌘K` → `align`) | `align x center` / `distribute x gaps` | `cad_run_commands` (`align` / `distribute`) |
| **Measure distance (Ruler)** | Drawings & Checks → **Measure distance (Ruler)** (or `⌘K` → `ruler`) | `distance 0,0,0 3,4,0` / `distance "A" "B"` | `cad_run_commands` (`distance`) |
| **Add 3D Text** | Objects → **Add 3D Text** (or `⌘K` → `text`) | `text "CrispCAD" 14 4 --font sans` | `extrudeProfile(4, text2d("CrispCAD", 14))` |
| **Convert flat mesh → solid** | Select prismatic mesh → action bar **Convert to solid** | `convert-solid "Star component 1"` | `cad_run_commands` (`convert-solid`) |
| **Mirror / Pattern / Split** | Select body → bottom bar **Mirror / Pattern / Split** | `mirror "Box" x` / `pattern "Box" linear x 4 20` | `cad_mirror` / `cad_pattern` / `cad_split` |
| **Sketch on a flat face** | Select body → bottom bar **Sketch on face** | `face-sketch extrude "Box" top --width 10 --height 10 --distance 5` | `cad_sketch_on_face` |
| **4-curve Coons surface** | Terminal or MCP | `surface coons --arc "…" ×4` | `cad_surface` (`action: 'coons'`) |
| **Curve-network (Gordon) surface** | Terminal or MCP | `surface network --u-line "…" ×2+ --v-line "…" ×2+` | `cad_surface` (`action: 'network'`) |
| **Extend / Thicken a sheet** | Select sheet → sheet bar **Extend sheet** / **Thicken** | `surface extend 5 "Sheet"` / `surface thicken 2 "Sheet"` | `cad_surface` (`extend` / `thicken`) |
| **Edit a script body** | Select code body → **Edit code** (or tap a face → **Number in the script**) | `script-number list "Gear"` | `cad_script_number` |
| **[Repair an imported STL/OBJ](../MESH-REPAIR.md)** | Select mesh → bottom bar **Repair mesh** | `repair "Mesh"` | `cad_repair_mesh` |
| **Check printability & slice** | **Printability** / **Slice & Print** (or `…` menu) | `printability` / `estimate` | `cad_check_printability` / `cad_print_estimate` |
| **Export STEP / STL / 3MF / DXF** | **Export** (`⌘E`) | `export step out.step` / `export stl out.stl` | `cad_export_step` / `cad_export_stl` |

---

## Regenerating screenshots

Whenever the editor UI changes, rebuild the standalone bundle and regenerate every screenshot in `docs/guide/images/` with one command:

```bash
npm run build
npm run docs:screenshots
```

The generator lives in [scripts/capture-guide-screenshots.mjs](../../scripts/capture-guide-screenshots.mjs) and uses the shared headless Chromium binary (`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`).
