# LDraw: models, library parts, part export

CrispCAD reads LDraw models and parts as mesh bodies, inserts parts of the LDraw library by number
to check printed parts against, and writes bodies as LDraw parts. The core is adapted from
[ldraw-stl](https://github.com/CrispStrobe/ldraw-stl) by its author (see *Licences*).

| | Editor | Command | MCP | CLI |
|---|---|---|---|---|
| Import a model | File › Import LDraw model… | `import ldraw [file] [--by-colour] [--online]` | `cad_import_ldraw` | `import p.bcad model.ldr [--by-colour] [--online] [--credits out.txt]` |
| Insert a part | File › Insert LDraw part… | `ldraw part 3001 [--colour 4] [--at X,Y,Z] [--solid] [--online]` | `cad_insert_ldraw_part` | `run p.bcad "ldraw part 3001"` |
| Export a part | Export… › LDraw part | `export ldraw [targets] [--title …] [--author …] [--license …] [--edge-angle 30] [--conditional] [--keep-origin]` | `cad_export_ldraw` | `dat p.bcad out.dat [--objects …] [--title …] [--author …] [--license …]` |

Every import is one history step.

## Import

- `.ldr`, `.mpd` and `.dat`. One body per part instance, or per colour. Sub-models beside a file are
  found by the CLI; in the editor and over MCP, put them into one `.mpd`.
- 1 LDU = 0.4 mm, Z up. The whole model stands on the workplane, its middle at the origin (a part:
  the middle of its underside at `--at`).
- Each part is welded (0.015 mm), its T-junctions are split and open flat loops (studs standing on a
  face) capped. A part that is then closed and consistently oriented is a solid body. One that is not,
  for example the friction pin **2780**, comes in as a *reference surface*: shown and to scale, but
  without volume, and not printed, exported or checked for interference. The report names it.
- Colours come from the library's `LDConfig.ldr`, or direct colours. A body has one colour: a printed
  part takes the one with the largest area. Textures, edge and conditional lines are ignored.
- Refused as a whole: missing files (named), unreadable numbers, recursion, and more than 16 MiB,
  6,000 files, 3,000 parts or 1.5 million triangles (tablets: 4 MiB, 2,000, 600, 400,000). MCP models
  stay within its 1 MiB model limit.

## Library parts as references

`ldraw part` inserts a *reference* body by default: visible and to scale, never printed or exported.
To check a printed part against one, turn on **Include reference parts** in Check interference (CLI
`--references`, MCP `includeReferences: true`). Parts that are not closed solids, such as the pin
2780, cannot be checked and are named in the result. `--solid` inserts an ordinary body. LDraw gives
nominal outlines, not tolerances: printed fits still need a test print.

## Where library files come from

- **Editor:** a picked `complete.zip` (read in place) or an extracted LDraw folder, kept for the visit.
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

- STL export of such bodies comes with the attribution file and asks for a note on changes; 3MF, OBJ
  and STEP refuse them, as for every recorded source. ldraw-stl's 3MF with `Metadata/credits.txt` is
  not carried over: it needs attribution in the 3MF exporter for all recorded sources.
- A `.dat` export carries the credits as comment lines. Very long author or file lists are shortened
  in the record ("and 12 more"); the full per-file text is MCP's `credits` and the CLI's `--credits`.
- The record names CC BY 4.0 and mentions CC BY 2.0 in its text where it applies. The "review" field
  states that this was an automatic check of each file's `!LICENSE` line, not a person's.
- Files without a CC BY 4.0 line (some unofficial parts) get no record; the report names them. Your own
  files are never credited to the library.

## Export

Millimetres to LDU, −Y up, origin in the middle of the underside, `0 BFC CERTIFY CCW` triangles, edge
lines at creases. Several colours become direct colours. No licence line is written unless you give one.
The result is an unofficial part made of triangles, not a hand-authored one with primitives.

## Licences

ldraw-stl is published under MPL-2.0. Its sole author and copyright holder contributed this
adaptation (`packages/geometry/src/ldraw/`, `apps/mcp/ldraw-library.mjs`) to CrispCAD under
BSD-3-Clause; changes made here are BSD-3-Clause too. LDraw is a trademark of the Estate of James
Jessiman, LEGO of the LEGO Group; neither endorses this project.
