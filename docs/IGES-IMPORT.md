# IGES import as exact bodies

CrispCAD imports IGES files as exact bodies: `File › Import IGES as exact bodies…` in the editor,
the terminal command `import iges [file]`, the MCP tool `cad_import_iges` and the CLI verb
`crispcad import <project.bcad> <file.igs>`. The IGES reader (`packages/exact/src/iges/`) turns the
file's solids into AP214 STEP text, which the exact kernel's strict STEP reader builds; each body
is then stored exactly as a STEP import stores it (`exact-body`, document version 45, the B-rep as
the kernel's own STEP, its measures and display mesh), with the IGES file (name, sha256, size) as
its origin. No new persisted form and no new document version.

## Provenance (clean room)

The reader is original CrispCAD code under BSD-3-Clause, written on 2026-12-10 from the public
IGES 5.3 specification (US Product Data Association, 1996, distributed by NIST) and general
knowledge of the format, NURBS and analytic geometry. No existing IGES implementation was read or
copied: not OpenCASCADE or occt-import-js (LGPL; a dev dependency of the kernel lab, whose IGES
code was not opened), not FreeCAD, nor any other GPL/LGPL code. It has no dependencies.
`THIRD-PARTY-NOTICES.md` is unchanged. The test fixtures (`tests/fixtures/iges/*.igs`) are original
too, written by `tests/iges-fixture-writer.ts`.

## What it reads

- **File**: the fixed 80-column ASCII form: Start, Global, Directory Entry, Parameter Data and
  Terminate sections; Hollerith strings; custom parameter and record delimiters; the Terminate
  record's counts (a file cut short is refused). The binary and compressed forms are refused.
- **Units**: the Global section's units flag (inch, mm, foot, mile, metre, km, mil, micron, cm,
  microinch, or a named unit with flag 3) and model space scale, applied to every coordinate.
- **Placement**: transformation matrices (124, chained), subfigure definitions (308) placed by
  singular subfigure instances (408: scale, translation and the instance's own matrix, nested).
- **Solids**: manifold solid B-rep objects (186) with their shells, faces, loops, edges and
  vertices (514, 510, 508, 504, 502), void shells included; closed shells (514 form 1) on their own.
- **Surfaces** stitched along shared edges into closed shells: trimmed surfaces (144 with curves
  on surfaces 142), bounded surfaces (143 with boundaries 141), and on their own (by their natural
  boundary) rational B-spline surfaces (128), ruled surfaces (118), surfaces of revolution (120),
  tabulated cylinders (122) and bounded planes (108 form 1). Faces of a B-rep may also lie on
  unbounded planes (108) and the analytic surfaces 190–198 (plane, cylinder, cone, sphere, torus).
- **Curves** bounding faces: lines (110), circular arcs (100), composite curves (102), polylines
  (copious data 106 forms 11–13 and 63) and rational B-spline curves (126). A trimming curve given
  only in parameter space is supported where it is a straight iso-parameter line of a B-spline
  surface.

Surfaces are written as the STEP surface they are: surfaces of revolution as planes, cylinders,
cones, spheres or tori where they are one, else `SURFACE_OF_REVOLUTION`; tabulated cylinders as
planes or cylinders, else `SURFACE_OF_LINEAR_EXTRUSION`; ruled surfaces as rational B-spline
surfaces (exact for two lines, two arcs of equal sweep, or two compatible B-spline curves).

Every face boundary is oriented on its own surface, in the surface's parameters (signed area,
with seams, poles and apexes handled), and neighbouring faces are oriented against each other, so
loops a file writes the wrong way round still give a valid solid. Each face's boundary is checked
to lie on its surface.

## What it refuses or leaves out

- Refused as a whole (nothing is imported; the message names the entity and directory entry):
  text that is not IGES, malformed or cut short; no closed solid; surfaces that do not close into
  a solid (open sheets: the exact kernel stores closed solids only); geometry it cannot carry over
  exactly (conic arcs 104, parametric splines 112/114, offset curves and surfaces 130/140, CSG
  solids 150–184, composite generatrices); a boundary off its surface; and the limits below.
- Left out and listed in the import's output, by entity type and directory entry: wireframe
  curves and points not used by a solid, annotation and structure (2xx, 3xx, 4xx), hidden (blanked)
  and construction geometry, unbounded surfaces on their own, open shells, subfigure definitions
  without an instance.

## Limits

| Limit | Value |
| --- | --- |
| File size | 16 MiB (`MAX_IGES_IMPORT_BYTES`; the device's STEP import limit applies too: 4 MiB on tablets) |
| Directory entries | 200,000 |
| Parameters per entity | 1,000,000 |
| Control points per B-spline curve or surface | 250,000 (degree ≤ 25) |
| Solids per file | 64 (as STEP import) |
| Faces in all solids | 20,000 |
| Subfigure instances | 1,000 |
| Nesting (composites, subfigures, matrix chains) | 16 |
| STEP handed to the kernel | 64 MiB |

## Tests

`tests/iges-import.test.ts` imports the fixtures and checks volume, area and box against analytic
values (box as a 186 B-rep, also with reversed loops and with a cavity; a box in inches turned
and moved by a 124; two 408 instances; cylinders from 120 and 122; a half cylinder whose curved
side is a trimmed rational B-spline patch; sphere, cone, torus, a turned B-spline, a B-spline
prism), the report, the refusals (also in German and over the tablet limit), exact work on an
imported body, registry, MCP and CLI. `tests/browser/iges-import.spec.ts` imports from the File
menu (desktop and `ipad`).
