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
  part takes the one with the largest area. Textures, edge and conditional lines are ignored.
- Refused as a whole: missing files (named), unreadable numbers, recursion, and more than 16 MiB,
  6,000 files, 3,000 parts or 1.5 million triangles (tablets: 4 MiB, 2,000, 600, 400,000). MCP models
  stay within its 1 MiB model limit.

## Closing parts

LDraw parts are drawn for looking at: faces nobody sees are left out. `packages/geometry/src/ldraw/mesh.ts`
closes them without moving a vertex beyond the 0.015 mm weld, so a part's size stays what the file says:

1. Weld, and split edges at vertices lying on them (T-junctions).
2. Where shapes touch along an edge (more than two faces), pair the faces around it so that each shape
   keeps its own surface.
3. Cap every open rim (a rim inside another in the same plane bounds a ring with it): flat ones flat, bent ones (a friction rib on a round pin, 2780) with the smallest
   surface over the rim's own points.
4. Judge each cap. Inside the part or on one of its surfaces, it changes nothing that shows. One that shows
   stays only if the file's own faces already enclose the space under it (their winding number there): an
   open box gets its missing side, a tyre's bore is not filled.
5. Join rims left over in facing pairs with a wall (a web drawn as its two sides, a ring without its bore),
   by the same test. Whatever remains leaves the part open.
6. Where rims can be read in more than one way, try each reading and keep the one that closes and shows least.
7. If caps show over more than 2 % of the surface, compare the closed part with the file's own faces. Where
   the inside changed by more than 4 %, the opening is real: the part stays a reference surface (6573, 40687).

Further instances of a part in the same colour are moved copies of the first, so a model costs one repair
per part and colour.

The report says when a volume is **approximate**: an opening was closed where it shows (with its area in
mm²; small slits, up to 0.25 % of the surface, are always closed), or the part is drawn from shapes that
run into each other, whose overlap counts twice (6536, 32013).

Measured 2026-12-14 on library update 2026-11-29: the common parts 2780, 3673, 4274, 6558, 32062, 3700, 3701,
3702, 3023, 3024, 32316, 32524, 3749, 3001, 4459, 43093, 11214, 32013, 6536 and 41678 all close. Of 316
shells of 300 parts spread evenly over the numbered library parts, 266 close (182 before this repair), none
with another size. Checked against the winding number of the file's own faces at random points, three of
the 266 differ in more than 3 % of their inside (44874 and 65826 by 6 %, and 4716b, a sliver of 0.8 mm³).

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
BSD-3-Clause; changes made here are BSD-3-Clause too. LDraw is a trademark of the Estate of James
Jessiman, LEGO of the LEGO Group; neither endorses this project.
