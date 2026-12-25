# Printing: fits, joints, estimates, what waits for a printer

Open work for printed parts (PLAN.md P37, P28b, P29b, P38b, the UNO case). What is built is in [HISTORY.md](HISTORY.md)
(P28, P29, P37, P38); fits in scripts in [CODE-MODE.md](CODE-MODE.md#fits-by-name-document-version-69).

## Joints (P37): built, waiting for test prints

Nothing is called done until it was printed and measured on the owner's printer. Coupons (five plays each, STL and 3MF, with a
README of what to measure): `/Volumes/PortableSSD/agent-work/crispcad/p37-coupons/`. The plays are fits in the printer profile,
all assumed until measured.

| Joint | Print and measure |
|---|---|
| Snap fit | snaps in by hand without breaking, holds when pulled, the play that is neither loose nor stuck: `printer pick snap-fit <mm>` |
| Twist lock | goes on and turns 30° without force, does not pull off, little wobble: `printer pick twist-lock <mm>` |
| Print-in-place hinge | the smallest gap that comes free by hand after printing and turns smoothly: `printer pick print-in-place <mm>` |
| Dovetail | slides in by hand, no rattle, holds at 90° to the slide: `printer pick dovetail <mm>` |

Open beside the prints:
- Strain limit and plays measured, not assumed (PLA limit assumed at 2 % along the layers, 1 % across).
- A joint opened again measures nothing (checks without the walls).
- `joint remove` gives the bodies back under their old ids, so the loss guard asks to name it (MCP names it; CLI `--accept-loss`).

## Fits and profiles (P28)

- The coupons for the fits were not printed in the profile flow.

## Ready to print (P29)

- Pins of bed splits not printed and tried on a real joint in the owner's material.
- Sending to a slicer needs the Mac app (no native builds without the owner).

## Filament and time estimate (P38)

- A real weighed and timed print on the owner's A1 against the estimate (the comparison so far is with Bambu Studio's prediction).
- Other printers, nozzles and settings are uncalibrated; supports, brims and purge are not counted.
- `materials` still reports solid filament (1.5 to 4 times the printed weight).

## The UNO R3 case

`examples/uno-r3-brick-case/`: fits measured (stud 4.9, socket and brick pin bore 5.1 mm on the A1) and entered in base and lid.
Print both parts and report how the lid holds, how the case sits on a LEGO®-compatible plate, whether pins go in from outside, and whether the
real board, screws and plugs fit. Other printers and materials are not measured. The brick holder of the first-steps guide has
sockets that were not printed and tried on a plate either.

LEGO® and Technic are trademarks of the LEGO Group, which does not sponsor, authorize or endorse this project.

## Bambu Lab printers

The Mac and iPad apps send G-code straight to a printer in the same network (**Slice and print → Send to LAN printer → Bambu Lab (LAN)**); a web page cannot, browsers have no FTP or MQTT. Needed: the printer's address and its LAN
access code. The serial number comes from the printer's certificate; only a printer that names none is asked for it, to start a print.

- Only a slice made with Kiri:Moto and a Bambu Lab preset is sent (`bambuSliceProblem` in `packages/core/src/bambu-printer.ts`); the serial number tells the model, so an A1 slice does not go to a P1S.
- One client for both apps, `apps/shared/BambuPrinter.swift`: FTPS on port 990 with an encrypted data connection in the TLS session of the control connection, the stored size compared afterwards, MQTT on port 8883 for the start.
  Secure Transport, because Network.framework cannot carry a TLS session over to another port.
- The file is a `.gcode.3mf` (G-code, picture, time, weight), made by the slicer for the Bambu Lab presets. The printer should list it on its screen, where it can be started without any of the following.
- Starting from CrispCAD: Bambu Lab's newer firmware takes print commands only from its own programs unless **LAN mode with Developer Mode** is on
  ([Bambu Lab](https://blog.bambulab.com/updates-and-third-party-integration-with-bambu-connect)). Without it, send the file and start it on the screen.
- A start first asks what the printer is doing; one at work gets neither file nor job. "Started" is said only when the printer reports `PREPARE` or `RUNNING`.
- The access code is not stored and appears in no process arguments. The printer's certificate is its own and is not checked.
- From the command line, on any system: `node apps/cli/crispcad.mjs slice part.bcad part.gcode` writes G-code (`--printer`, `--layer`, `--walls`, `--infill`, `--supports`, `--nozzle-temp`, `--bed-temp`, `--objects`), and
  `node apps/cli/crispcad.mjs print part.bcad 192.168.1.50` slices and stores it on the printer; only `--start` prints it, so clear the bed first. The serial number is read from the printer. The access code is asked for, or read
  from `--code-file` or `BAMBU_ACCESS_CODE`. The client is `apps/cli/bambu-client.mjs`. MCP has `cad_slice`, but nothing that sends.
- The G-code sets PLA (210 and 60 °C unless told otherwise); the purge at the start stays at the preset's 250 °C.
- Checks: `node scripts/verify-bambu.mjs` (macOS, the client of the apps) and `tests/bambu-client.test.ts`, against the same simulated printer.
