# LDraw: models, library parts, part export

CrispCAD reads LDraw models and parts as mesh bodies, inserts parts of the LDraw library by number
to check printed parts against, and writes bodies as LDraw parts. The core is adapted from
[ldraw-stl](https://github.com/CrispStrobe/ldraw-stl) by its author (see *Licences*).

| | Editor | Command | MCP | CLI |
|---|---|---|---|---|
| Import a model | File › Import LDraw model… | `import ldraw [file] [--by-colour] [--online] [--non-commercial]` | `cad_import_ldraw` | `import p.bcad model.ldr [--by-colour] [--online] [--credits out.txt]` |
| Insert a part | File › Insert LDraw part… | `ldraw part 3001 [--colour 4] [--at X,Y,Z] [--solid] [--online] [--non-commercial]` | `cad_insert_ldraw_part` | `run p.bcad "ldraw part 3001"` |
| Export a part | Export… › LDraw part | `export ldraw [targets] [--title …] [--author …] [--license …] [--edge-angle 30] [--conditional] [--keep-origin]` | `cad_export_ldraw` | `dat p.bcad out.dat [--objects …] [--title …] [--author …] [--license …]` |

Every import is one history step.

## Import

- `.ldr`, `.mpd` and `.dat`. One body per part instance, or per colour. Sub-models beside a file are
  found by the CLI; in the editor and over MCP, put them into one `.mpd`.
- 1 LDU = 0.4 mm, Z up. The whole model stands on the workplane, its middle at the origin (a part:
  the middle of its underside at `--at`).
- Each part is closed into a solid body (next section). One that does not close comes in as a *reference
  surface*: shown and to scale, but without volume, and not printed, exported or checked for
  interference. The report names it.
- Colours come from the library's `LDConfig.ldr`, or direct colours. A body has one colour: a printed
  part takes the one with the largest area. Textures, edge and conditional lines are ignored (the pictures of building
  instructions draw their own outlines).
- Refused as a whole: missing files (named), unreadable numbers, recursion, and more than 16 MiB,
  6,000 files, 3,000 parts or 1.5 million triangles (tablets: 4 MiB, 2,000, 600, 400,000). MCP models
  stay within its 1 MiB model limit.

## Building steps

A model import keeps the order the file gives (document version 66, [BUILDING-INSTRUCTIONS.md](BUILDING-INSTRUCTIONS.md)): each
`0 STEP` or `0 ROTSTEP` ends a step. A sub-model of the model's own with two parts or more is a sub-assembly, built in steps of its own
just before the step that adds it; several uses in one step are one sub-assembly built that many times. A sub-model that is all its
parent holds is the parent itself; smaller sub-models and library shortcuts are parts of the step that uses them. Every body keeps
its part number and colour, so the parts list and the bill of materials count equal parts in one row, open parts included. `ROTSTEP`
turns are not followed; every picture is drawn from one direction. Measured on 32 models of the LDraw OMR (2026-12-15): 23 have steps.

## Closing parts

LDraw parts are drawn for looking at: faces nobody sees are left out, and some are drawn loosely.
`packages/geometry/src/ldraw/mesh.ts` closes them by class, never by part number. No vertex moves beyond the
0.015 mm weld, so a part's size stays what the file says.

| What the file has | What happens |
|---|---|
| Vertices on a neighbour's edge (T-junctions) | the edge is split there |
| Shapes touching along an edge (three or more faces) | faces paired by angle, each shape keeps its own surface |
| An open rim, flat or bent | a lid over the rim's own points, as small as possible |
| A rim bent around a round body (a stub on a tube) | a lid with its middle inside the material, so that it does not cross the bore |
| A tube's end at a slanted or curved ceiling | a ring between its two rims, however many points each has |
| Rims facing each other (a web drawn as its two sides, a ring without its bore) | a wall between them |
| Flat facets attached to nothing: inside the part, on one of its faces, or narrower than 0.1 mm | left out |
| Flat facets attached to nothing that stand free (a flag, a pane) | **thickened to 0.2 mm** |

Then two tests decide, because closing must not change what one sees:

- **Each lid:** every free line of sight to it is followed behind it. If the front of a face or open air is there, the
  lid would cover something, and is taken back. If only the back of a face is there, the author left that side
  open, and it may close.
- **The whole part:** depth pictures of the file and the result from fourteen sides. A lid that changes one is taken
  back and the rest tried again. If more than 0.2 % of a picture still differs, or the size does (0.02 mm, with
  thickened sheets 0.22 mm), the part stays a reference surface.

The import report names, with the part:

- parts that stayed open, and why: closing would cover something one can see, or the gaps bound no surface;
- sides closed where the file leaves them open, and closings inside where nobody sees, with their area: the
  volume is **approximate** there, because the file does not say what is behind;
- sheets that got a thickness;
- how many percent of the volume count twice, where a part is drawn from shapes that overlap (from 0.5 %).

Further instances of a part in the same colour are moved copies of the first, so a model costs one repair per
part and colour.

Measured 2026-12-14 on library update 2026-11-29, each distinct shell once:

| Sample | Shells | Closed |
|---|---|---|
| 300 numbered parts, evenly spread (the rules were made on these) | 319 | 311 (97.5 %) |
| 600 parts drawn at random from the whole library, none of the first (not looked at while making the rules) | 766 | 740 (96.6 %) |

Closing takes 0.08 s for half of the parts, 0.3 s for nine in ten; a track part of 12,500 triangles took 39 s.
All closed shells keep their size; the few with thickened sheets grow by up to 0.2 mm.

What stays open, as a reference surface with its reason: wheels and gears with gaps between their shells that one can
see into (3739, 44772, 86652, 32020, the differential 6573), half shells of animals and figures whose rims run
freely (40391, 60637, 30458), parts marked "Needs Work" in the library, single segments of hoses and strings that
are only drawn to be stacked, and some moulded stickers.

## Library parts as references

`ldraw part` inserts a *reference* body by default: visible and to scale, never printed or exported.
To check a printed part against one, turn on **Include reference parts** in Check interference (CLI
`--references`, MCP `includeReferences: true`). Parts that stay open cannot be checked and are
named in the result. `--solid` inserts an ordinary body. LDraw gives
nominal outlines, not tolerances: printed fits still need a test print.

## Where library files come from

- **Editor:** a picked `complete.zip` (read in place: the official 131 MiB file opens in 0.2 s and adds
  about 6 MiB of memory) or an extracted LDraw folder, kept for the visit.
- **MCP and CLI:** `--ldraw-lib <complete.zip|folder>`, else `$LDRAW_LIB`,
  `~/.cache/ldraw/complete.zip`, `~/ldraw`, or BrickStore's copy.
- **Online, only when asked for** (the *Use the online library* button, `--online`, `online: true`):
  the ldraw-stl mirror at `https://crispstrobe.github.io/ldraw-stl/library/`. It fetches the
  manifest and file index (about 1.6 MB), then the byte ranges of the files a part needs. That server sees
  which files; the model is not sent. If it ignored ranges, whole 8 MiB chunks would be fetched.

No LDraw library file was added to this repository for this; the tests use a made-up library
(`tests/ldraw-fixture-writer.ts`).

## Credits

Library files are CC BY 4.0, or CC BY 2.0 and CC BY 4.0, and a mesh made from them is an adaptation.
Each body made from library files keeps a provenance record (document version 5, the record the
model library uses): title, authors, licence, source address, files, SHA-256 and changes. **No new
saved field or document version was needed.** Consequences:

- STL export of such bodies comes with the attribution file, 3MF carries the credits inside
  (`Metadata/credits.txt`); both ask for a note on changes. OBJ, STEP and `.dat` carry
  them in comments ([MODEL-ATTRIBUTION.md](MODEL-ATTRIBUTION.md)).
- A `.dat` export carries the credits as comment lines. Very long author or file lists are shortened
  in the record ("and 12 more"); the full per-file text is MCP's `credits` and the CLI's `--credits`.
- The record names CC BY 4.0 and mentions CC BY 2.0 in its text where it applies. The "review" field
  states that this was an automatic check of each file's `!LICENSE` line, not a person's.
- A body has one record per licence, so bodies under a free licence export without the question that others
  in the same model need. Sub-models and shortcuts count for the parts they place.

## Licences of LDraw files

Every file an import uses is judged by its `0 !LICENSE` line, with the rules of [LICENCES.md](LICENCES.md):

| Line | What happens |
|---|---|
| CC BY 4.0, or CC BY 2.0 and CC BY 4.0, in an official library file | reviewed record |
| any other Creative Commons licence, MIT, BSD, Apache; "CCAL version 2.0" is CC BY 2.0 | recorded as the file states it, not verified |
| with NC | the same, after the user confirms non-commercial use (one question for all files): the dialog, `--non-commercial`, or `nonCommercial: true`, which only the user may decide |
| with ND | refused: an imported model is editable |
| "Not redistributable", "All rights reserved" | refused: every export or shared project would pass it on |
| any other text | refused: CrispCAD cannot tell what it allows. In a file of your own, change the line |
| no line | imported. Library files are named in the report and get no record; files of the model are taken as yours |

A refusal names the file and its line, and nothing is imported. With two licences in a line the stricter one counts.

## Export

Millimetres to LDU, −Y up, origin in the middle of the underside, `0 BFC CERTIFY CCW` triangles, edge
lines at creases. Several colours become direct colours. No licence line is written unless you give one.
The result is an unofficial part made of triangles, not a hand-authored one with primitives.

## Licences

ldraw-stl is published under MPL-2.0. Its sole author and copyright holder contributed this
adaptation (`packages/geometry/src/ldraw/`, `apps/mcp/ldraw-library.mjs`) to CrispCAD under
BSD-3-Clause; changes made here are BSD-3-Clause too. LDraw™ is a trademark of the Estate of James
Jessiman. LEGO® and Technic are trademarks of the LEGO Group, which does not sponsor, authorize or endorse this project.
