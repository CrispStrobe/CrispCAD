# FreeCAD import (.FCStd)

CrispCAD imports FreeCAD documents: `File › Import FreeCAD file…` in the editor (English and German),
the terminal command `import freecad [file]`, the MCP tool `cad_import_freecad` and the CLI verb
`crispcad import <project.bcad> <file.FCStd>` (by extension). Everything comes in as **one history
step** ("Import FreeCAD file"). It needs the optional exact kernel (`@crispcad/exact-kernel` 0.1.16 or
later, 0.1.17 recommended, which reads OpenCASCADE `.brep` shapes). No new persisted form and no new document version:
bodies become `exact-body` nodes (document version 45), replayed steps become sketches, extrusions,
Booleans and exact features CrispCAD already has.

## Provenance (clean room)

FreeCAD is LGPL. **No FreeCAD or OpenCASCADE source code was read or used.** The readers are original
CrispCAD code under BSD-3-Clause, written on 2026-12-15 from:

- the ZIP format (PKWARE APPNOTE; the bounded ZIP reader is the one written for `.lyl` files,
  `packages/geometry/src/lyl/zip.ts`);
- FreeCAD's public documentation of its file format (the FreeCAD wiki pages on the FCStd file format,
  properties, placements, spreadsheets and sketches: prose documentation only);
- OpenCASCADE's public description of the ASCII `.brep` format ("BRep Format",
  `dox/specification/brep_format.md` in the OCCT repository: documentation, not code);
- XML 1.0 (W3C) for the small XML reader;
- `.FCStd` files saved by FreeCAD itself, read as **data**: our own test files (below), FreeCAD's
  example files and parts of the FreeCAD-library (read locally, not committed; see Tests).

The exact solids of the stored shapes are read by the exact kernel (`importBrepBodies`, kernel lab,
MIT + Apache-2.0). There are no new dependencies (inflate is fflate's, MIT, already used);
`THIRD-PARTY-NOTICES.md` is unchanged.

## What is read

| FreeCAD | CrispCAD |
| --- | --- |
| `PartDesign::Body` | one body, its PartDesign steps replayed (below), else its stored result as an exact body |
| `Part::Box`, `Part::Cylinder`, `Part::Sphere` (whole, not partial), and `Part::Cut`, `Fuse`, `Common`, `MultiFuse`, `MultiCommon` of them | a CrispCAD box, cylinder or sphere, or a Boolean of them, kept when it matches the stored shape (as a replayed step), else as below |
| other Part objects (`Part::Cut`, `Part::Feature`, imported STEP …) that are shown, or hidden but not used by another object | an exact body per solid of the stored shape |
| `App::Part` | a group (assembly group), its placement applied to its members; nested parts nest |
| `App::Link` (local single-body link, unscaled, non-array) | a CrispCAD linked `instance` of the target body at the link's placement (`LinkTransform` respected); external, array, scaled and sub-element links are refused by name |
| hidden body (not used by another object) | imported suppressed |
| Label | name |
| colour: `ShapeAppearance` (1.0 and later, the first material's diffuse colour) or `ShapeColor` (0.21 and earlier) | colour; bodies with >1 distinct face colour (`ShapeAppearance` / `DiffuseColor`) keep them on their faces, replayed bodies included; a list that does not fit the shape, or a shape of several solids, keeps the first colour and is named in the report |
| Spreadsheet aliases (`Spreadsheet::Sheet`, the computed value), `App::VarSet` properties | parameters (`mm`, `deg` or plain numbers) |
| expressions binding a pad, pocket, fillet or chamfer length to those (`Params.height`, `<<Params>>.height`, arithmetic, units) | the same expression on the CrispCAD feature |

Placements: a body's stored result (`Body.Shape`) holds the body's own placement; PartDesign features
are stored in the body's frame, so a replayed body gets the body's placement (and its containers') as
its transform. Sketches carry their computed placement (`Placement`), so attachment is not solved.

## Replaying PartDesign steps

A body's steps are followed from the Tip back along `BaseFeature`; suppressed features are left out,
as in FreeCAD. Each step is rebuilt as a CrispCAD feature and **kept only when it matches the shape
FreeCAD stored for that step**: relative volume within 1e-6, box within 1e-4 mm, and the volume of
the difference both ways (computed by the exact kernel) within 1e-6 of the volume. Otherwise the
stored shape of that step is used, as an exact body, the following steps build on it, and the report
says so, with the reason and the measured differences. Steps before such a step are then not part of
the body any more (the body continues from FreeCAD's shape).

| Step | Replayed as | Not replayed (stored shape used) |
| --- | --- | --- |
| Pad | extrusion of the sketch, joined to the body (union) | taper, custom direction, offset, up to a face or shape, sketches with other curves than lines, arcs and circles, outlines that do not close, separate islands |
| Pocket | extrusion subtracted from the body; through all as a long extrusion | as for pads |
| Fillet | exact fillet on the named edges | edges that cannot be found on the replayed body (see below) |
| Chamfer | exact chamfer, equal distances | two distances, distance and angle |
| everything else (Revolution, Groove, Hole, patterns, Mirrored, Loft, Pipe, Thickness, Draft …) | | always |

A sketch of several separate pieces (two rectangles side by side) becomes one extrusion per piece, each an outside
boundary with its holes. A step that is not replayed does not end the replay at once. In this order, each kept only when the
result matches FreeCAD's stored shape:

1. **tool**: for additive and subtractive features (pads, pockets, revolutions, grooves, holes, lofts, pipes, additive
   and subtractive primitives) FreeCAD stores the tool shape of the step (`AddSubShape`); it becomes an exact body joined to
   or cut from the body by a CrispCAD Boolean;
2. **change**: otherwise, what the step added and removed (FreeCAD's shape after it minus the body before it, and the
   other way round, computed by the exact kernel) as exact bodies, joined and cut by CrispCAD Booleans (patterns, mirrors);
3. **stored**: otherwise FreeCAD's whole shape after the step, as an exact body; earlier steps are dropped from the
   body (the report says "replayed, but not kept").

With 1 and 2 the earlier steps stay editable, but the step itself is FreeCAD's fixed shape: change a length before it and
it stays where FreeCAD put it.

FreeCAD's settings for the side of a pad differ between versions (`Midplane` and `Type` up to 1.0,
`SideType` since 1.1/26.x); the reader tries the likely readings (one way, symmetric, two lengths, the
other way) and keeps the first whose result matches the stored shape.

**Edges** are named by FreeCAD as `Edge<n>` on the stored shape of the feature before the fillet: the
n-th distinct edge met walking that shape depth first. The `.brep` topology reader
(`packages/geometry/src/freecad/brep-topology.ts`) numbers them the same way (checked against FreeCAD's
own numbers for all three FreeCAD versions) and gives each edge's ends and middle; the edge of the
replayed body at the same place becomes a stable CrispCAD edge reference.

## Report: nothing is half-imported silently

The output (terminal, MCP and CLI `output`, the editor's status line) lists: the file and FreeCAD
version; each body and whether it was rebuilt from its features or is FreeCAD's stored shape; every
PartDesign step, replayed or not, with the reason and the measured differences; every parameter and
where it came from; FreeCAD expressions that could not be carried over (imported as values); objects
left out and why (a sketch on its own, links, open surfaces, an object without a stored shape); the
number of construction objects; a missing GuiDocument.xml (no colours).

## Refusals and limits

The file is refused as a whole, with a translated message, when it is: not a ZIP; split, ZIP64 or
encrypted; with unsafe paths or duplicate entries; damaged or failing its CRC-32; without
`Document.xml` or not a FreeCAD document; malformed XML (document type declarations and undefined
entities are refused, so nothing expands); objects declared twice or data for undeclared objects; or
when it holds nothing that is a closed solid. A body whose stored shape the kernel cannot read is left
out and named, the rest is imported.

| Limit | Tablet | Desktop, MCP, CLI |
| --- | ---: | ---: |
| File | 4 MiB (exact import limit of the device) | 64 MiB (MCP, CLI: 16 MiB) |
| Expanded, all entries | 128 MiB | 512 MiB |
| One entry | 32 MiB | 128 MiB |
| XML elements | 2,000,000 | 8,000,000 |
| Objects | 5,000 | 20,000 |
| Sketch loops / corners per outline | 16 / 256 | 16 / 256 |

## Tests

`tests/freecad-reader.test.ts` (no kernel) and `tests/freecad-import.test.ts` (exact kernel) on our own files in
`tests/fixtures/freecad/` (`v0.21.2/`, `v1.0.2/`, `v26.3/`): saved by FreeCAD 0.21.2, 1.0.2 and 26.3 (release AppImages,
with the GUI under xvfb so the colours are written) from `make-fixtures.py` (BSD-3-Clause, ours), each with a `.json` of
FreeCAD's own values (volume, area, box, placement, colour, the edges a fillet names). These files are original CrispCAD
test data. Covered, for all three versions: Part primitives and a Boolean with names, colours and FreeCAD's volumes
(within 1e-6) and boxes; pad, fillet on Edge1/Edge2 and chamfer on Edge16 all replayed and matching (volume difference
≤ 2e-16, difference volume 0); spreadsheet aliases as parameters bound to pad and pocket, and the volume following a changed
parameter; a midplane pad, a two-length pad and a reversed pocket replayed, a revolution and a hole as FreeCAD's tool
shapes, a polar pattern as FreeCAD's change; App::Part placements and groups; FreeCAD's edge numbering against FreeCAD's
own; the report in German; refusals (not a ZIP, no Document.xml, malformed XML, DOCTYPE, undefined entities, objects declared
twice); one Undo step; the `import freecad` command, MCP preview and commit, the CLI. `tests/browser/freecad-import.spec.ts`:
File menu (44 px on touch), the picker's accept list, the import and its measure, a refused file, one Undo step.

Checked by hand, not committed (other people's files): FreeCAD's own examples (`data/examples`, LGPL-2.1+, commit
5aedc6263047: PartDesignExample, EngineBlock, AssemblyExample, draft_test_objects) and 25 parts of the FreeCAD-library
(CC-BY-3.0, commit abe9eaf524), saved by FreeCAD 0.14 to 1.1. With exact kernel 0.1.17, 28 of these 29 files import,
288 bodies in all (05-MCP23017 breakout: 183 bodies in 9 s). PartDesign bodies in 8 of them: 13 steps replayed as CrispCAD
features matching FreeCAD's shapes, 7 as FreeCAD's tool shapes or changes, 10 from FreeCAD's whole shapes or not kept. Five
bodies come in as meshes, named in the report (FreeCAD's PartDesign example, a capacitor, two fillets): the kernel reads them
only with its healer, and their exact form does not read back the same from the stored STEP, so exact work on them is
refused rather than inexact. One file (a window frame) is refused: the kernel's `.brep` reader fails on its only solid.
Objects without solids (Draft lines, annotations, sheets) are named in the report.

## Known gaps

- A sketch's place is taken as FreeCAD computed it. A sketch attached to the end face of an earlier replayed pad or pocket
  whose length is a parameter follows that face, and a sketch on a `PartDesign::Plane` datum (or with a parametric
  `AttachmentOffset.Base.z` / `Placement.Base.z`) follows its offset expression along its normal. Any other non-origin
  attachment (side faces, fixed datum planes, offsets that depend on other features) stays where FreeCAD put it and is
  named in the report.
- Booleans of replayed steps are not refined (FreeCAD's `Refine`); a later fillet on an edge FreeCAD merged may then not be
  found, and the step falls back as above.
- Bodies the kernel reads only with its healer whose first `.brep → STEP` normalization stays within `1e-5` volume/area and `1e-4 mm` box and reads back deterministically from STEP now import as exact bodies (e.g. `PartDesignExample`'s `Pozidriv-Bit` imports as an exact Boolean with 30 exact faces); any body whose STEP round-trip still diverges comes in as a mesh (named). One window-frame `.brep` fails in the C++ `.brep` reader (kernel lab).
- External, array, scaled and sub-element `App::Link` objects are refused by name; per-face colours keep the body's first
  colour and report the count by body name; binary `.brep` files with shared sub-shapes and expressions beyond references,
  numbers with units and + − × ÷ are not supported.
