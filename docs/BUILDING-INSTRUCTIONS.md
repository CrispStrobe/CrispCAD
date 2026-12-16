# Building instructions

A booklet for building a model by hand: a cover, the parts, one page per step with the step's new parts highlighted and its
parts in a box, and the credits of every file the model is made of. Made for models of LEGO®-compatible parts from LDraw files and for kits of
your own (the UNO case: base, board, lid). Task P35 of [PLAN.md](PLAN.md).

| | Editor | Command | MCP | CLI |
|---|---|---|---|---|
| List, make and order steps | Assembly › Building instructions… (also in the command palette) | `steps …` | `cad_run_commands` with `steps …` | `run p.bcad "steps new"` |
| The booklet | the same dialog: Export PDF | | `cad_instructions` (`pdf: true`) | `instructions p.bcad out.pdf [--locale de] [--paper a5] [--white] [--dpi 150] [--title …]` |

## Steps

- **LDraw models** keep the steps their file gives ([LDRAW.md](LDRAW.md#building-steps)): `0 STEP` ends a step, sub-models of
  two parts or more become sub-assemblies built just before the step that adds them, as often as the step uses them.
- **Models without steps** get one step with everything (an LDraw file without `0 STEP`) or none (own models). `steps new` makes
  one step per body in the model's order (`--per group`: per assembly group, `--per all`: one step); then order them by hand.
  The order is a start, not a building order: CrispCAD does not work out what can be built first.
- By hand: `steps move 3 to 1`, `steps put "Lid" in 2` (selected bodies when none are named), `steps add "Screw" at 4` (a new
  step), `steps merge 2` (with the next one), `steps remove 2` (its bodies are then in no step), `steps clear`. Each is one Undo step.
- Bodies in no step are not in the booklet; `steps` names them.
- In the editor the dialog lists the steps with what each adds: ↑ and ↓ move a step, *Join with next*, *Remove*, *Show in the
  model* (selects the step's bodies and closes the dialog); bodies selected before opening it go into a step with *Put the
  selected bodies into this step* or *New step from the selected bodies*. Tapping a step's number draws its picture. The PDF is
  drawn in a worker of its own, page by page, and can be cancelled.

Saved in the model, document version 66 ([PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md)): the steps, the sub-assemblies and the LDraw
part number and colour of each body.

## The parts list

Bodies are the same part when they have the same LDraw part number and colour, wherever and however they stand; other bodies as
in the bill of materials (linked instances, the same recipe or script and colour). LDraw parts that did not close on import (open
surfaces) are counted too; the bill of materials lists them without a volume (`open surface, volume unknown`).

## The booklet

- A step's picture shows what is built so far of the model or the sub-assembly; the new parts have an orange rim, earlier
  ones are a little paler, and an orange placement arrow points onto where the new part(s) go. Outlines are drawn where faces
  meet at more than 32°, where parts meet and around the outline; they come from the picture, not from the LDraw edge lines,
  so they work for every body.
- Per-step views (document version 74): LDraw `0 ROTSTEP` turns (`REL`, `ABS`, `ADD`, `END`) and `steps view <n> …` store a
  step's viewing direction; when a step turns the model, a `Turned` badge appears beside the step number.
- Several small steps on one page (`stepsPerPage: 2 | 'auto'`, CLI `--per-page`, editor selector *Steps per page*): packs two
  consecutive small non-sub-assembly steps side by side with a vertical divider.
- A sub-assembly's steps are framed; the step that adds it shows its picture and copy count both in the parts box and in a
  framed callout card beside the step picture.
- Single LDraw library parts inserted by hand keep their part number and colour (`instructions.parts`), so own kits of inserted
  parts group by part and colour.
- MCP and the CLI support models up to 16 MiB (`MAX_DOCUMENT_BYTES`); MCP PDF answers stay under 3 MiB (CLI up to 256 MiB).
- Parts are drawn at one scale; small ones up to four times larger.
- Words in English or German (`--locale`); A4, A5 or Letter, landscape; light blue pages or white ones for less ink.
- The credits page names the model's files (title, authors, licence) and the LDraw.org Parts Library with every author of
  the parts used, the licence obligations, and the trademark notice ("LEGO® and Technic are trademarks of the LEGO Group, which does not sponsor,
  authorize or endorse this project. LDraw™ is a trademark of the Estate of James Jessiman."). Sources that allow non-commercial use only
  need the same confirmation as every export.

Measured 2026-12-15 on a busy Mac: a 25-part car (10 steps) takes 8 s, a 621-part fire truck (45 steps, 14 sub-assemblies)
40 s at 150 dpi (2.6 MiB). MCP and the CLI keep a model under 1 MiB (an LDraw model of a few dozen parts) and MCP answers
under 3 MiB, so large LDraw models are for the editor.

Original layout and code: a step number, a parts box and a large picture are what printed building instructions have in common;
no layout, artwork or code of any publisher or program (LPub3D and other LDraw tools included) was used.
