# Plan: open tasks (checkpoint 2026-12-15)

This is the entry point for whoever continues. Read this file, then the repo's `AGENTS.md`. It holds only open, scoped
tasks; finished work, commits and measurements are in [HISTORY.md](HISTORY.md) (a finished task keeps its P-number
there). Details per lane are in the topic docs each task links. Background and the BrickWright sync procedure (task 0):
[CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#handoff-state-and-next-tasks-2026-12-08-state-updated-2026-12-09);
document versions: [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md#document-versions).

## State of the chain

| Repo | Current state |
|---|---|
| crispcad-kernel-lab (`~/code/crispcad-kernel-lab`, branch `develop`) | `develop` at fbad21dea; released kernel `@crispcad/exact-kernel` **0.1.17**; catalog 2,402 CC0 models; ratchets green. |
| CrispCAD (`~/code/CrispCAD`, `main`) | Document version **73** (one constant: `packages/core/src/document-version.ts`). Full browser suite not yet run on one commit (P0). |
| BrickWright (`~/code/local/lite-work`, `main`) | Pins CrispCAD **0551414** (#2786, merged as dc956cffd6). `main` is red since 6b54697e45 (workflow files reformatted; another session fixes the tests). |

## Rules for every task

Everything in `AGENTS.md` and in CRISPCAD-CONVERGENCE's handoff rules, in short:
- Work in your own worktree under `~/code/local` (`git worktree add ~/code/local/<name> origin/main`, `npm ci`); remove it
  when pushed. Commit straight to `main` (`git fetch && git rebase origin/main && git push origin HEAD:main`), staging files
  by explicit path. **No AI attribution lines.** No bare `git stash`.
- New saved data → next document version (74, …), gated; a `scripts/verify-brickwright.mjs` case per version; never rename
  persisted identifiers or spread extra fields into persisted nodes.
- English and German for every string (`node scripts/check-i18n.mjs`; MCP tool descriptions too); 44 px touch targets; an
  `ipad` Playwright spec for anything used by hand.
- Dependencies MIT/Apache/BSD only. kernelCAD (MIT) may be ported with attribution in `THIRD-PARTY-NOTICES.md`.
  **Layerling (AGPL), OpenSCAD, ImplicitCAD: ideas and published docs only, never their code.**
- No Tauri/native builds (owner decision); browser tests suffice.
- When a task is finished, remove it here and add its entry (commits, numbers, tests) to [HISTORY.md](HISTORY.md).

## Heavy work on a crowded Mac (owner, 2026-12-15)

- Before anything heavy (full vitest, browser suite, SDK, GUI or kernel builds) check `sysctl -n vm.loadavg` and `df -h ~`:
  above a load of ~20 or below ~5 GB free, wait or go elsewhere (Colab CPU, Kaggle CPU, the VPS). One heavy command at a
  time, `caffeinate -i`, `--maxWorkers=2`. A browser timeout at a load above ~15 is load: rerun alone before calling it a failure.
- Fast internal disk for worktrees and builds; `/Volumes/PortableSSD/agent-work/crispcad` only for cold files. Clean up after
  every job; never delete other sessions' files or the shared caches.
- Details: [TEST-RUNS.md](TEST-RUNS.md).

## Tasks (in order of priority)

The owner approved the tasks from comparing other apps (P13 to P40) and their order on 2026-12-14. A task starts when an
agent is free; independent ones may run side by side. Effort: S = days, M = 1–2 weeks, L = several weeks.

| Order | Task | Note |
|---|---|---|
| 1 | P1 BrickWright: pin current CrispCAD | recurring sync |
| 2 | P0 full browser pass on one commit (results so far in TEST-RUNS.md); then P15c, P18, P19 | |
| 3 | P12d freeform | prototype on `main`; owner answers first ([FREEFORM.md](FREEFORM.md)) |
| 4 | P37 printed joints | waiting for test prints |
| 5 | P39 remaining windows onto the tool base | |
| 6 | P13b script numbers, P25b snapping | follow-ups |
| 7 | P35b building instructions, P26b FreeCAD import, P36b STEP to features | follow-ups |
| 8 | P12b2 surfaces, P12c2 sheet metal | follow-ups |
| 9 | P2 BrickWright `main` gates | other sessions own most of it |
| 10 | P20b, P28b, P29b, P38b | need a person or a printer |
| 11 | P41 small follow-ups | take along |
| later | P3, P4, P5, P6, P8, P9, P10, P30, P31, P32; P33 ideas | |
| owner | P11 owner decisions and device work | |

**Not scheduled** (not approved): CrispMesh integration, see [CRISPMESH-INTEGRATION.md](CRISPMESH-INTEGRATION.md).

### In work and waiting

**P0. Full test pass on one commit.** Browser suite on f34bb34b: 4 of 6 shards complete; the non-P37 failures from that pass
and the Mac smoke test step 8 are now fixed and verified on `chromium` and `ipad` ([TEST-RUNS.md](TEST-RUNS.md#full-browser-suite-on-f34bb34b-2026-12-15)).
Next: run a full browser pass (or shards 3 and 4 detached on Colab) and full vitest on one commit. **Done when** both suites pass
on one commit (or every failure is listed with its cause) and that commit is named in HISTORY.md.

**P1. Sync BrickWright to current CrispCAD (task 0 of CONVERGENCE).** Once BrickWright `main` is green again, branch `chore/cad-sdk-<sha>` for the current CrispCAD `main` (versions 60–73, kernel
0.1.17), one PR, labels `ci:build` and `ci:browser`. **Done when** BrickWright `main` pins the new commit, the CAD jobs are green
and `docs/CAD-EDITOR-INTEGRATION.md` there has the dated note. Method and lessons:
[CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#handoff-state-and-next-tasks-2026-12-08-state-updated-2026-12-09).

**P12d. Freeform modelling (L).** The prototype is on `main` (Exact › *Freeform (Prototype)*); the owner tries it and answers
the four questions in [FREEFORM.md](FREEFORM.md#questions-for-the-owner). Then: interaction design written first, the full build in
slices. **Done when** the owner has answered and the first slice is scoped here.

**P37. Joints for printed parts: waiting for test prints.** Snap fit, twist lock, print-in-place hinge, dovetail are built
(version 71). The owner prints the coupons and stores the best play (`printer pick <fit> <mm>`). **Done when** each was printed and
measured on the owner's printer, `tests/browser/print-joints.spec.ts` runs to the end on chromium and ipad, and the twist lock has
a detent. Details and the other open points: [PRINTING.md](PRINTING.md#joints-p37-built-waiting-for-test-prints).

**P15c. Edge rules through kernel-aware edits (S).** A rule for edges (P15 part two, version 72) asks when its count changes after
an ordinary edit, but an edit that recomputes the features above it in the same step (another exact feature's tool, `script-number`)
is refused as a whole with the rule's message. **Done when** such an edit goes through and the same question follows, with a test.

**P18. More sketch constraints (L).** Limits measured and refusals named (worker status per cause, the relations that do not
hold together; [CONSTRAINT-PERFORMANCE.md](CONSTRAINT-PERFORMANCE.md#limits-of-the-shipped-outline-solver--measured-2026-12-15-p18-step-one)).
Next: angle, concentric, symmetric, midpoint and equal on free geometry (entity sketch schema, [CONSTRAINTS.md](CONSTRAINTS.md)), then
DXF and SVG import as constrained geometry. **Done when** each kind works by tool and command on chromium and ipad.

**P19. Change an earlier step (L).** Design written: [CHANGE-EARLIER-STEP.md](CHANGE-EARLIER-STEP.md) ("go back to here" as a view
state, "insert before" as a splice tried on a copy). **Done when** the owner agrees; then its three build steps become tasks here.

### Follow-ups of finished tasks

**P39. The remaining modelling windows move onto the tool base (M).** Mirror, pattern, split and holes still open a window
(rule 2 of [UX-MODELLING-TOOLS.md](UX-MODELLING-TOOLS.md)). Holes first: tap a face, pull the depth, choose the screw by name.
When a changed feature fits nowhere, name the edge in the way. **Done when** no modelling tool opens a window, with browser tests by
mouse, finger and keyboard, and the commands stay the same.

**P13b. Script numbers from the view: what is left (S–M).** Arrows per point for point lists and profile numbers, the repeat
spacing on copy 0, changing the design parameter that drives a parameter, arrow placement for hidden bores and finer steps for
small values. **Done when** each has an arrow (or a named refusal) with unit and browser tests. List: [CODE-MODE.md](CODE-MODE.md#numbers-changed-from-the-view).

**P25b. Snapping for tool arrows and sloped faces (S–M).** `snapPoint` (`packages/core/src/point-snap.ts`) also for the arrow of a
tool and for moving across a face that is not level. **Done when** both snap with a label, with `tests/point-snap.test.ts` cases
and a browser spec on chromium and ipad.

**P35b. Building instructions: what is left (M).** ROTSTEP and per-step views, several steps a page, arrows or callouts, larger
models over MCP/CLI, part numbers for hand-inserted parts. **Done when** each item has a test and a looked-at booklet. List:
[BUILDING-INSTRUCTIONS.md](BUILDING-INSTRUCTIONS.md#open-planmd-p35b).

**P26b. FreeCAD import: what is left (M).** Five healed bodies come in only as meshes (kernel lab), one window frame is refused by
the `.brep` reader; sketches on side faces or datums do not follow changes; `App::Link`; per-face colours. **Done when** each is
fixed or refused by name with a fixture test. Gaps: [FREECAD-IMPORT.md](FREECAD-IMPORT.md#known-gaps).

**P36b. STEP to features: what is left (M).** Drill points and countersinks as parametric cutters (kept as imported cutters now;
the T8 housing bracket would then come back whole); blends on curved edges and corners where three meet (needs the kernel's
`removeFillets` exposed, kernel lab); pockets and bosses along a second direction. **Done when** each is rebuilt and checked like
the rest, with a test, and the corpus table is measured again. Gaps and table: [STEP-FEATURES.md](STEP-FEATURES.md#known-gaps).

**P12b2. Surfaces, second slice (M).** Pick points and curves in the view for *Surface* (command only now); change a surface's
distance by its arrow afterwards; surfaces between edges of two bodies; fillet between sheets (kernel `fillet`); trim a sheet by a
solid (`trim`). **Done when** each works from the GUI and the command with a unit test and an `ipad` spec.

**P12c2. Sheet metal leftovers (S).** Round corner reliefs (refused: the kernel cannot lay them flat); bend order checked against
press-brake tooling; the other app's corner volume (20069.492, ours 20088.566). **Done when** each is built or recorded as refused
with its reason in [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md).

**P2. BrickWright `main` passes its browser gates.** Check whether run 49448611039's failure in
`verify-code-board-example-profiles.mjs` is a regression from #2796 and fix it there. **Done when** `main` passes its browser
gates. Known flaky gates: [CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#handoff-state-and-next-tasks-2026-12-08-state-updated-2026-12-09).

**P20b. First steps with a real first-time user (S, needs a person).** **Done when** someone new to CAD finishes guide 1 without
help, and what they stumbled on is fixed or listed.

**P28b, P29b, P38b. Printing, measured (needs the owner's printer).** Coupons of the fits printed; bed-split pins printed on a real
joint; a real weighed and timed print against the estimate; profile sharing between projects; best-orientation button; fit by
turning on the bed. **Done when** each measurement is in the profile or HISTORY.md. List: [PRINTING.md](PRINTING.md).

**P41. Small follow-ups (each S, take along).**
- P16: test the large-model preview path (above 400,000 triangles) in the browser.
- P21: a pick that asks for points or a sketch; variants given as scripts.
- P27: run the LDraw corpus through `repair`; self-crossing inside one shell is only found, not fixed; two shells touching in a face stay two.
- P34: the sweep does not check holes.
- P14: BrickWright's plane picker offers faces through the SDK (with the next pin, P1).
- P4b: a ring or fill for the gaps in wheels and gears (3739, 6573); the time for parts with a thousand rims (u9221) ([LDRAW.md](LDRAW.md#closing-parts)).
- P23: kernel faults still in USD BRep 1.0.2 (elbow with a ball, refused by the P23a guard; non-square rounded corners up to
  0.24 % off; an outline missing its axis by 0.00001 mm fails to revolve): look again at the next USD BRep release.
- iPad top bar crowding: the last icons overlap on iPad (already tight before, and Printer added one more icon).

### Later

**P3. Dimension sets: open items.** Rerun `tests/browser/drawing-dimension-sets.spec.ts --project=ipad` alone (last step changed,
not rerun; if the new hole keeps the `hole` loop id, delete a corner point and use a vertex anchor) and `tests/assembly-drawing.test.ts`
alone. **Done when** both pass. Optional: sets on assembly sheets, an edit-in-place command.

**P4. `.lyl` import: optional.** Round roofs, other pyramids, text, each within 0.01 mm (box) and 2 % (volume) of layerling's 3MF
export, with fixture tests; export only if layerling publishes the format. Clean-room rule: [LYL-IMPORT.md](LYL-IMPORT.md).

**P5. Revision diff and sweep: gaps.** Saved iterations of the standalone app in Compare revisions; BrickWright's
`readHistoryFile` for `.bcad`; sweep over shape-generator presets and solver-driven parameters. **Done when** each works from the
GUI with a unit test and an `ipad` spec.

**P6. IGES: remaining coverage.** Conic arcs (104), parametric splines (112/114), repeated 408 instances as linked instances, the
activity chip naming IGES, tests with real permissively licensed files; open sheets only if the owner wants them. **Done when**
each has a fixture test. [IGES-IMPORT.md](IGES-IMPORT.md).

**P8. Remaining audit gaps (GUI vs MCP/CLI).** A review tool, joint ranges: scope each in CONVERGENCE's audit section, then close
the ones the owner picks (registry command, thin MCP tool, CLI, GUI tool).

**P9. kernelCAD converter: what is not converted.** Assemblies (about 95 scripts, L), smaller items, and an **Update** that may
duplicate a part (reproduce first). **Done when** placements match the lab within 1e-6 mm. [KERNELCAD-COVERAGE.md](KERNELCAD-COVERAGE.md#not-converted-yet-planmd-p9).

**P10. Kernel lab: future upstream merges.** Hand-port each new Python-only model to `.kcad.ts`, accept it with the oracle
(`experiments/python-twin-oracle/`), add the `.py` as a twin. **Done when** a merge leaves every catalog model built natively and
the ratchet green.

**P30. KiCad board as a reference body (M–L).** Own reader: outline, holes, component heights.

**P31. Finger and half-lap joints between two bodies (M).** With the play as a value; for laser-cut boxes.

**P32. Export mechanisms for robot simulators (M).** URDF from our joints, with masses and meshes.

**P33. Small ideas.** Take each along with the task it names: [PARAMETRIC-CAD-STRATEGY.md](PARAMETRIC-CAD-STRATEGY.md#small-ideas-from-the-reviews-planmd-p33).

### Owner

**P11. Owner decisions and device work (not for an agent alone).**
- Print the P37 coupons and the UNO case ([PRINTING.md](PRINTING.md#the-uno-r3-case)); optionally a weighed print for P38.
- Try the P12d freeform prototype and answer its four questions ([FREEFORM.md](FREEFORM.md#questions-for-the-owner)).
- A real iPad and pencil test of the tool base and P12's tools; physical iPad measurement (CONVERGENCE task 1).
- macOS app: `.igs`/`.iges` in `Main.swift` and new menu entries were never built; build and smoke-test when the owner allows.
- BrickWright required status checks (so `--auto` would wait): BrickWright handoff T11.
