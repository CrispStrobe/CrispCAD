# Layerling project import (.lyl)

CrispCAD imports [layerling](https://github.com/henmedia/layerling) project files (`.lyl`, and
`.skf` files from before layerling's rename): `File › Import layerling project…` in the editor
(English and German), the terminal command `import lyl [file]`, the MCP tool `cad_import_lyl`
and the CLI verb `crispcad import <project.bcad> <file.lyl>` (by extension). The objects of the
file's current state come in at their own coordinates as **one history step** ("Import layerling
project"). No new persisted form and no new document version: every object becomes a node kind
CrispCAD already has.

## Provenance (clean room)

Layerling is AGPL-3.0. The reader (`packages/geometry/src/lyl/`) is original CrispCAD code under
BSD-3-Clause, written on 2026-12-11 from layerling's published format description
`docs/LYL_PROJECT_FORMAT.md`, its README, user guide, MCP skill description and CHANGELOG (prose
documentation only) at commit `1ddfbe1beb87f91adf29d1c5d50222186b4bf462`. **No layerling code was
read or used**: nothing under `apps/`, `scripts/`, `tests/` or `docker/`, no `.ts/.js/.py` file,
no `package.json`.

The published description fixes the package (a ZIP with `project.json` and SHA-256-addressed
assets), the top-level sections, the asset kinds, the version rules and the safety checks, but not
the field names of an object node. Those, and the conventions below, were taken as **data** from
`.lyl` files saved by the public layerling.com app (version 1.198.0) for this purpose, together
with the STL and 3MF files the same app exported for the same designs, which show where each
object ends up (black-box comparison). Those files are not part of CrispCAD; the test fixtures are
written from numbers by `tests/lyl-fixture-writer.ts`. The inflate step is fflate's (MIT, already a
dependency); there are no new dependencies and `THIRD-PARTY-NOTICES.md` is unchanged.

## What is read

The package is checked as a whole before anything is translated (see Refusals). Then the scene
state (`sceneStateId`, else the history's current entry) is translated:

| Layerling | CrispCAD | Editable |
| --- | --- | --- |
| `box` | box primitive (`size` = width, depth, height) | yes |
| `cylinder` (round) | cylinder primitive, 64 segments | yes |
| `cylinder` (oval), `ellipse` | `ellipse` shape generator | yes |
| `sphere` | sphere primitive, scaled to its box | yes |
| `cone` | `cone` or `frustum` generator (`baseRadius`, `topRadius`) | yes |
| `halfSphere`, `paraboloid` | `hemisphere`, `paraboloid` generators | yes |
| `torus` | `torus` generator (tube = height / 2) | yes |
| `tube` | `tube` generator (wall = `bevel`) | yes |
| `polygon` (3–32 sides; roof) | `polygon` generator, scaled to the box | yes |
| `pyramid` (4 sides, pointed) | `pyramid` generator | yes |
| `pyramid` (3–32 sides or flat top `topWidth`/`topDepth`) | closed pyramid/frustum mesh | mesh |
| `roundRoof` | closed half-cylinder round roof mesh | mesh |
| `text` | `text` generator (`textHeight`, `textDepth`, scaled to box) | yes |
| `wedge`, `slot` (capsule) | `wedge`, `capsule` generators | yes |
| `roundedBox` | prism mesh of the rounded outline (layerling rounds the upright edges only; CrispCAD's rounded-box generator rounds all) | mesh |
| group (`groupOperation: group`) | boolean union of its rebuilt parts, holes as hole roles (`useHoleRoles`) | yes |
| intersection group | boolean intersection | yes |
| bundle (`groupOperation: bundle`) | assembly group (document version 50) of its parts as bodies; nested bundles nest | yes |
| imported object with an STL, OBJ or 3MF source (`importedMesh.sourceAssetId`) | mesh body, read from the original file, fitted to the object's size | mesh |
| baked result (`importedMesh.meshAssetId`, `LYLMSH1`/`SKFMSH1` asset) | mesh body | mesh |
| group whose parts cannot all be rebuilt, or with a baked edge treatment | mesh body from its baked result | mesh |
| name, colour, solid/hole (`hole`) | name, colour, role | |
| hidden top-level object | imported suppressed (`assembly.suppressed`) | |

Placement: `x` and `z` are the middle of the object's box, `elevation` its bottom before turning,
`width`, `height`, `depth` its size along x, y (up) and z; it turns about the middle of its box by
Rx(`rotationX`)·Ry(`rotation`)·Rz(`rotationZ`), degrees. Group members are placed in the group's
frame (from the middle of its bottom, turned with it) and scaled with it when it was resized
(`width` / `groupedBaseWidth`, …). CrispCAD is z up, so (x, y, z) becomes (x, −z, y), a proper
rotation that keeps every turn's sense. The mesh asset layout is an 8-byte magic, the coordinate
count, a second count (0), then little-endian doubles (a y-up triangle soup, x and z centred,
bottom at 0); the display-edge asset (`SKFEDG1`) is not needed.

## Report: what does not carry over

Nothing is dropped silently. The import's output (`output` over MCP and the CLI, the terminal,
the editor's status line) lists by kind, with counts and the first object names:

- **Not carried over**: shape kinds without a counterpart (threads, gears, Gridfinity,
  sketch extrusions and the other generated parts), STEP/SVG/DXF sources without a baked mesh,
  undo states, sketch records, exact B-rep records, attachments, offset workplanes, and editor state
  (tape measurements, saved views, framing square, notes).
- **Carried over, but without**: object locks, the hidden state of group members, rounded or
  bevelled edges of boxes, cylinders and capsules, and every other setting the reader does not
  read whose value is not neutral (`setting <name>`, e.g. taper or twist), with the objects.

## Refusals

The file is refused as a whole, with a translated message, and nothing is imported, when it is:
not a ZIP (or a plain-JSON version 0 prototype), split, ZIP64, encrypted or compressed with
anything but stored or deflate; has unsafe entry paths (absolute, `..`, backslashes, drive
letters) or duplicate entries; an entry damaged, cut short or failing its CRC-32; not a layerling
schema (`com.layerling.project` or `com.sketchforge.project`); a `formatVersion` or
`minimumReaderVersion` above 4; an asset missing, outside `assets/`, of the wrong length or not
matching its SHA-256 (every asset is checked, used or not); attachments in a package older than
version 3; no current state; duplicate or dangling node references, an object in two groups,
cyclic or too deeply nested groups; a non-finite or out-of-range placement; or nothing importable.

## Limits

| Limit | Tablet (default) | Desktop, MCP, CLI |
| --- | ---: | ---: |
| File | 16 MiB | 64 MiB (MCP: 4 MiB of base64, CLI: 16 MiB files) |
| Expanded, all entries | 64 MiB | 256 MiB |
| One entry / `project.json` | 16 MiB | 64 MiB |
| Archive entries | 4,096 | 4,096 |
| Compression ratio (entries over 1 MiB) | 1000 : 1 | 1000 : 1 |
| Objects in the current state | 2,000 | 10,000 |
| Undo states listed | 5,001 | 5,001 |
| Group nesting | 16 | 32 |
| Mesh vertices, all meshes | 250,000 | 1,000,000 |

Zip bombs are stopped before expansion: sizes come from the central directory and are checked
first, and each entry is inflated into a buffer of its declared size plus one byte, so a stream
longer than declared is refused instead of expanded. The editor uses the tablet limits unless the
host chose desktop exact limits (`exactLimits.maxStepImportBytes` above 4 MiB).

## Export

CrispCAD does **not** write `.lyl`. The published description does not define the object node
(field names, kinds, the mesh asset), which was only observed from files; a file CrispCAD writes
could not be checked against a specification, and a layerling that misreads it would not say so.
A faithful, valid file is therefore not straightforward. To move a CrispCAD design to layerling,
export 3MF (one object per body with its colour), which layerling imports.

## Tests

`tests/lyl-import.test.ts` on fixtures written by `tests/lyl-fixture-writer.ts`: every mapped
kind, colours, placements (a box turned about all three axes, members of a turned, lifted group),
groups with holes, bundles as assembly groups, an imported STL, a baked group, the report, every
refusal above (also in German), the limits (zip bomb, entry count, entry size on tablets, object
count, nesting, mesh vertices), one Undo step and suppression, the registry command, MCP preview
and commit, and the CLI. `tests/browser/lyl-import.spec.ts`: the File menu item (44 px on touch),
the picker's accept list, the import, its report and one Undo step on the iPad profile.

Checked once by hand against layerling (not part of the test suite, since layerling's files are
not committed): designs made in the public app with every shape in the table above (on the plate,
turned about all three axes, lifted, placed on faces of other shapes), a group with a hole turned
and lifted after grouping, a bundle, an imported STL, hidden and locked objects. CrispCAD's 3MF and
STL exports of the imported designs have the same bounding box per object as layerling's own
exports (to 0.001 mm) and volumes within tessellation (≤ 1.2 %).

Not covered: shapes the reader does not map, and settings it lists as left out (tapered or
twisted shapes, edge treatments on native shapes, sketch-based bodies), were not compared. Over
MCP and the CLI the whole model must stay below the MCP's 1 MiB editable-model limit (shape
generators store their mesh), so a project with many generated shapes imports in the editor only.
