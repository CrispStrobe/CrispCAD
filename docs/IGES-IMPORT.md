# Importing IGES Files

CrispCAD imports **IGES 5.3** (`.igs`, `.iges`) files directly as **exact B-rep solid bodies** — with full support for subsequent fillets, chamfers, shells, holes, exact measurements, and STEP/STL/3MF export. Repeated rigid placements in IGES assemblies and arrays automatically become linked CrispCAD instances.

---

## 1. How to Import an IGES File

- **Editor (GUI):** Open **File › Import IGES as exact bodies…** and select a `.igs` or `.iges` file. All solids from the file are added as one undoable step.
- **Built-in Terminal:**
  ```text
  import iges bracket.igs
  ```
- **Command-Line Interface (CLI):**
  ```bash
  node apps/cli/crispcad.mjs import project.bcad bracket.igs
  ```
- **MCP (Automation / AI Agents):** Call `cad_import_iges` with `name`, `base64`, `expectedRevision`, and optional `preview: true` to inspect the import report before committing.

### Working with Imported IGES Solids

Imported IGES bodies behave identically to imported STEP bodies:

- **Exact modeling:** Apply **Round (Fillet)**, **Bevel (Chamfer)**, **Hollow (Shell)**, **Hole**, **Draft**, **Sketch on face**, **Split**, and Boolean operations directly on the imported B-rep.
- **Measurements & Drawings:** Inspect exact volume, surface area, and bounding box, or generate exact 2D technical drawings (PDF/SVG/DXF).
- **Import report:** Every import prints a summary of file units, scaling, imported closed solids, and any non-solid entities (such as annotations or stray wireframe curves) that were skipped, identified by entity type and directory entry number.

---

## 2. Supported IGES 5.3 Entities

CrispCAD reads the fixed 80-column ASCII IGES format (including custom delimiters, Hollerith strings, unit conversion to millimetres, model space scale, and entity colors).

| Category | Supported IGES Entities | Notes |
| --- | --- | --- |
| **B-Rep Solids & Shells** | `186` Manifold Solid B-Rep, `514` Shell (form 1 closed), `510` Face, `508` Loop, `504` Edge List, `502` Vertex List | Supports internal void shells and automatic face/loop orientation repair. |
| **CSG Primitives** | `150` Block, `152` Right Angular Wedge, `154` Cylinder, `156` Cone Frustum, `158` Sphere, `160` Torus, `162` Solid of Revolution, `164` Solid of Linear Extrusion, `168` Ellipsoid | Both triangular and trapezoidal `152` wedges; pointed and frustum `156` cones; full and partial `162` revolutions; exact rational NURBS `168` ellipsoids (including non-uniform scaling). |
| **CSG Boolean Trees** | `180` Boolean Tree | Postfix union (`1`), intersection (`2`), and difference (`3`) over primitives, B-reps, closed shells, solid instances, and nested boolean trees — evaluated directly on the exact B-rep kernel. |
| **Assemblies & Instances** | `124` Transformation Matrix (chained), `308` Subfigure Definition, `408` Subfigure Instance, `412` Rectangular Array, `414` Circular Array, `430` Solid Instance, `184` Solid Assembly | Supports DO/DON'T array lists, nested placement chains, and automatic linked CrispCAD instance deduplication for repeated rigid placements. |
| **Surfaces (Stitched to Solids)** | `144` Trimmed Surface (`142` curve on surface), `143` Bounded Surface (`141` boundary), `128` NURBS Surface, `114` Parametric Spline Surface, `118` Ruled Surface, `120` Surface of Revolution, `122` Tabulated Cylinder, `108` Plane, `190`–`198` Analytic Surfaces, `140` Offset Surface | Surfaces are stitched along shared edges into watertight closed solids. `118` rules any two supported curves exactly (automatic degree elevation & knot refinement). `120`/`122` expand composite/polyline profiles. `140` offsets analytic planes, cylinders, cones, spheres, and tori exactly. |
| **Boundary Curves** | `110` Line, `100` Circular Arc, `104` Conic Arc (ellipse, parabola, hyperbola), `102` Composite Curve, `106` Polyline (forms 11–13, 63), `112` Parametric Spline Curve, `126` NURBS Curve, `130` Offset Curve (`flag 1`) | `130` supports constant-distance offsets of coplanar lines, circular arcs, and composites/polylines (with exact corner mitering and optional `TT1`/`TT2` trimming). Parameter-space-only `142` trims work on `190` planes (any 2D curve) and `128`/`192`–`198` (iso-parameter lines). |

---

## 3. Units, Limits & Troubleshooting

### Units

All standard IGES unit flags are converted accurately to millimetres: `inch`, `mm`, `foot`, `mile`, `metre`, `km`, `mil`, `micron`, `cm`, `microinch`, and named custom units (flag `3`), together with the Global section's model space scale.

### Import Limits

| Limit | Value |
| --- | --- |
| File size | 16 MiB (4 MiB on tablets; 3 MiB over MCP) |
| Directory entries | 200,000 |
| Solids per file | 64 |
| Total faces across all solids | 20,000 |
| Control points per B-spline curve or surface | 250,000 (degree ≤ 25) |
| Subfigure / array instances | 1,000 |
| Nesting depth (composites, subfigures, matrices, boolean trees) | 16 |

### Common Refusals & How to Fix Them

CrispCAD validates the entire IGES file before modifying your project — if a file cannot be imported as watertight solids, nothing is partially added and the error names the exact entity and directory entry.

- **"Surfaces do not close into a solid" (open sheet):** CrispCAD imports closed solids only. In your source CAD tool, knit/stitch open surfaces into a closed solid or export as a Manifold Solid B-Rep (`186`) or STEP AP214/AP242 instead.
- **"Binary or compressed form":** Re-export the file using standard ASCII IGES (80-column fixed format).
- **"Boundary lies off its surface" or disconnected edge:** The exported IGES file has a trim gap larger than its declared tolerance. Re-export with tighter geometry tolerance or use STEP format, which preserves explicit B-rep topology.
- **Unsupported geometry:** Variable-distance or spline offset curves (`130` flag 2/3), non-analytic offset surfaces (`140` on general NURBS), and composite generatrices on trimmed faces are explicitly refused rather than approximated.
- **Skipped non-solid items (informational):** Wireframe curves, points, dimensions, notes (`2xx`), hidden (blanked) entities, construction geometry, and unplaced subfigure definitions (`308`) are ignored and listed in the import report.

---

## 4. Provenance

CrispCAD's IGES reader is an independent, zero-dependency, BSD-3-Clause implementation written directly from the public IGES 5.3 specification (US Product Data Association / NIST) without reading or copying any GPL/LGPL CAD code. The included external test sample `sample-plate-with-holes.igs` (SHA-256 `94527f4a0faadbd9f03b24599442dae61d0f400f69d82ee2a1fa6b57a70a8743`) is sourced from [SampleFiles.com](https://samplefiles.com/3d/iges/) under CC0 1.0.
