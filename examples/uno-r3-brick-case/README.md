# Arduino UNO R3 brick case

A case that takes LEGO®-compatible bricks, plates and Technic-compatible pins. Two printed parts: a base two
bricks high and a lid one plate thick, 11 x 9 studs (87.8 x 71.8 mm). On the computer nothing overlaps: not a
simplified board with its plugs, and not the nominal outlines of LEGO®-compatible pins, bricks and plates (LDraw library).

**Measured fit.** With the three coupons on a Bambu Lab A1 in standard mode (2026-12-14) these diameters
gripped best, and both parts use them:

| | Modelled diameter | Parameter |
| --- | --- | --- |
| Studs | 4.9 mm | `stud_diameter` |
| Gripping sockets | 5.1 mm | `socket_clutch` |
| Brick pin bores | 5.1 mm | `pin_bore` |

With another printer or material, print the coupons first: 0.1 mm decides between loose and stuck.

**From a printer profile** (since 2026-12-15). The base and lid name their fits (`param stud_diameter: mm = 4.9 fit "Brick stud";`,
`"Brick socket"`, `"Brick pin hole"`; scripts written with the former names `"LEGO stud"`, `"LEGO socket"` and `"Technic pin"`
still read the same fits); in a project with an active printer profile they take its values, so another printer needs no
change in the scripts. `build.mjs --printer bambu-a1-pla` (the default) builds with the measured A1 values; `--printer generic-pla`
with the assumed start values. In the editor: Properties › Printer and fits › Test piece, print it, tap the size that fits best.

| | |
| --- | --- |
| `base.cadcode` | Walls with 51 brick pin holes on all four sides, studs on top, sockets underneath |
| `lid.cadcode` | Openings for all GPIO, power and analog pins, both ICSP headers, reset, USB and power |
| `coupon-studs`, `coupon-pins`, `coupon-sockets` | Find the diameters that suit your printer |
| `drawing.txt` | Commands that draw the base with its main dimensions |
| `base.kcad.ts`, `lid.kcad.ts` | The same two parts as kernelCAD scripts |
| `reference.mjs` | Simplified UNO R3 for the fit checks |
| `build.mjs` | Builds STL, 3MF, projects and views, and runs the checks |

```sh
npm run build:packages
node examples/uno-r3-brick-case/build.mjs --out /path/to/folder   # --check only tests the fit
```

## Requirements

`build.mjs` writes four requirements into the open and closed projects (document version 65), which CrispCAD checks after every
change: the base at most 88 × 72 mm (11 × 9 studs), and the board's play sideways at least 0.1 mm and at most `board_fit` + 0.05 mm.
The board rests on the base's posts, so a plain gap between the two is 0; sideways it can move about 0.2 mm (first in +X).

## Drawing

`drawing.txt` makes an A4 sheet of the base at 1:1 with the overall size, the board posts, the pin
holes' pitch, bore and recess. It needs a project whose body is called `base`:

```sh
node apps/cli/crispcad.mjs run case.bcad "$(cat examples/uno-r3-brick-case/drawing.txt)"
node apps/cli/crispcad.mjs drawing case.bcad base.pdf --sheet base-sheet
```

Change a parameter, and the dimensions follow the holes and edges they were placed on; one that cannot be
identified any more is reported as unavailable instead of showing another.

Either language also builds without `build.mjs`, from the command line or, with the tools
`cad_create_code_object` (CAD Script) and `cad_import_kcad` (kernelCAD), over MCP:

```sh
node apps/cli/crispcad.mjs import base.bcad examples/uno-r3-brick-case/base.cadcode   # or base.kcad.ts
node apps/cli/crispcad.mjs printability base.bcad
node apps/cli/crispcad.mjs stl base.bcad base.stl
```

The kernelCAD versions have no parameter fields for the fit; change the constants at the top.

## Assembly

1. Drop the board straight in. The locator enters the hole beside the reset button; ribs and the
   front wall hold the edges (nominal play 0.2 mm or less).
2. Fasten with three M2 x 6 thread-forming screws, heads no wider than 3.8 mm, no washers. The
   head beside the power jack has about 0.4 mm to spare.
3. Press the lid onto the wall studs. Lift it at the connector notches.

Jumper leads plug in through the lid. A shield needs the lid off.

## Printing

Print both parts as modelled, without supports. The web above each pin hole is 0.6 mm, close to the 0.7 mm
on a LEGO® Technic brick, so the 0.8 mm wall check
reports it. On the lid the check reports only the corners of the engraved letters; its thinnest wall is
1.1 mm. A few sockets grip (`socket_clutch`, eight in each part); the rest only clear the studs
(`socket_clear`), so the parts do not jam.

Enter other coupon results in `stud_diameter`, `pin_bore` and `socket_clutch`, in both parts where both have them.
`board_fit` sets
the gap at the board edge and must be the same in both parts.

## Limits

- Board outline, holes and header positions come from Arduino's `UNO-TH_Rev3e.brd`. Component
  heights (USB 11 mm, power jack 10.5 mm) and plug sizes are assumptions. Clones may differ.
- The front wall has one upper pin hole; the USB and power openings take the rest.
- The 15 smaller holes in the floor let air through; a plate underneath closes them.
- Use pins that end flush with the inner wall (2L). Longer ones reach the board.

Not affiliated with Arduino. LEGO® and Technic are trademarks of the LEGO Group, which does not sponsor, authorize or
endorse this project.
