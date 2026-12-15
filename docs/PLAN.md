# Plan: where CrispCAD stands and what to do next (checkpoint 2026-12-15)

This is the entry point for whoever continues. Read this file, then the repo's `AGENTS.md`. The
long history and the reasons behind earlier decisions are in
[CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md) (its "Handoff: state and next tasks" section
of 2026-12-08 explains the recurring BrickWright sync, task 0, in full); the document versions
are in [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md#document-versions).

## State of the chain

| Repo | State at this checkpoint |
|---|---|
| crispcad-kernel-lab (`~/code/crispcad-kernel-lab`, default branch `develop`) | `develop` at fbad21dea. Exact kernel `@crispcad/exact-kernel` **0.1.17** is the released one (0.1.15: USD BRep 1.0.2 with our patches rebased; 0.1.16/0.1.17: `importBrepBodies` for FreeCAD `.brep` shapes). kernelCAD upstream merged up to 8155f8ff1; catalog 2,402 CC0 models; ratchets green. |
| CrispCAD (`~/code/CrispCAD`, `main`) | Document version **71** (the one constant `packages/core/src/document-version.ts`; 64 requirements, 65 one-direction clearance and holes by face, 66 building-instruction steps, 67 hems, 68 partial flanges, 69 printer profiles and fits, 70 corner reliefs and bend table, 71 printed joints). Full vitest on aaadd5d: 3029 pass, 0 fail (Mac, load ~12). Later commits: full vitest on Colab per task, failures only timeouts that pass alone. Full browser suite not yet run on one commit (in work). |
| BrickWright (`~/code/local/lite-work`, `main`) | `main` still pins CrispCAD **3d2cc5f**. #2789 merged (91a2907b31). PR #2786 (pin 0551414, head c637884a5): 54 jobs green, unit 6/8 and browser (heavy) red twice, unrelated to CAD; rerun of only those in progress, merge when green. BrickWright `main` is red since 6b54697e45 (workflow files reformatted; another session fixes the 25 tests): do not merge main into #2786 before that lands. **Next pin** (after #2786): CrispCAD at the current main, so BrickWright gets document versions 60–71 and kernel 0.1.17. Task P1. |

## What landed 2026-12-15 (all on CrispCAD `main` unless marked)

Each line: what a user can do now; commit; what is still open. Details in the task entries below.

- **P23a guard and kernel 0.1.15** (115fe21, 05fbb87): no exact result that contradicts the mesh kernel leaves the app.
- **P12.0 tool base** (a154f9b and following): select first, arrow with a number, panel or sheet, preview, exact result.
- **P12a sheet metal basics** (8bd1e9b, 75299d6, 6b3e3fb) and **P12c complete** (6b7c5bf, 38b1d02, f9cdb0c, 0cb72d8a):
  base, flange, cut-out tool, overlaps red, hems (single, double, rolled, teardrop), 180° folds, partial flanges with reliefs,
  corner reliefs from the bend-line crossing, a bend order called one only when checked, bend table on the drawing.
  Open: round reliefs (refused: the kernel cannot lay them flat), press-brake tooling not checked.
- **P12b surfaces** (2a59bb9, 52e27ba): sheets from points, curves, edges; thicken, join, close, cut with a sheet; self-checks
  of P23a for sheets. Open: picking points and curves in the view, sheet fillet, trimming, surfaces between two bodies' edges.
- **P14 sketch on a face, P40 sketch in the view, P25 snapping** (bb91744, ba1790b, b61ac61, fda12d8): draw on a face with handles
  or typed distances from all four edges; past the edge is hatched and named; snapping remembers points, crossings, extensions,
  parallels, also for moving bodies. Open: snapping for tool arrows and on sloped faces.
- **P13 numbers in scripts from the view** (4ee266f, f5654663): tap a face of a script body, drag the number that made it;
  parameters and printer fits change at their source. Open: arrow placement for hidden bores, arrows for profiles, repeats, resize.
- **P17 delete warning, P22 other apps' names, P24 agents cannot lose parts, P34 requirements** (006b8f6, 6a504a8, 359750b,
  bae2a9b, 7ac36a6): requirements per axis, volume, mass, clearance (also one direction), hole by face, parameter.
- **P16 agent preview, P20 first steps, P21 agents ask by pointing** (8cd41b9, a8a41ab, 9f96649). Open: P20 with a real first-time user.
- **P27 mesh repair, P29 ready to print, P38 filament estimate** (d3bd391, 4292982, f52391d): weight within −6 %…+7 % of Bambu
  Studio for ten parts, time −11 %…+38 %. Open: a real weighed print; pins of bed splits not printed.
- **P28 fits per printer** (a059691): profiles with measured or assumed values; the A1 PLA values measured 2026-12-14
  (stud 4.9, socket 5.1, Technic bore 5.1); the UNO case takes its fits from the profile.
- **P37 printed joints** (32b633a8, version 71): snap fit, twist lock, print-in-place hinge, dovetail, each with checks. **Built,
  waiting for test prints**: coupons in `/Volumes/PortableSSD/agent-work/crispcad/p37-coupons/`; nothing is called done until printed.
  Open: the browser spec to the end; twist-lock detent.
- **P35 building instructions** (b03db37, 11f5929, a1b534f): LDraw steps and sub-models, steps by hand, booklet PDF with parts
  pages and credits. Samples in `/Volumes/PortableSSD/agent-work/crispcad/p35-booklets/`. Open: ROTSTEP views, several steps a page.
- **P26 FreeCAD import** (kernel 0.1.17): bodies, names, colours, parameters; Pad/Pocket/Fillet/Chamfer replayed and kept only
  where they match the stored shape; 28 of 29 real files. Open: five healed bodies only as mesh, App::Link, per-face colours.
- **Browser spec fix** (6ba18a4c): two editor specs used a bare `canvas` locator.
- **UNO R3 case** (e217fc7): stud 4.9, sockets and pins 5.1 as measured on the A1.

**In work at this checkpoint (not on `main`):**
- **P36 STEP to features**: branch `wip/p36-step-features` (58854bb0). Recognises base outline, holes, counterbores, pockets,
  bosses, fillets and chamfers; kept only where it matches. Open: drill-point join, browser specs, docs, full run.
- **P12d freeform prototype**: branch `wip/p12d-freeform` (58b07ea9). Cage → exact B-spline solid. Open: view framing, arrow
  crowding, iPad walkthrough; then **shown to the owner**, who answers four questions before the full build.
- **Full browser suite** on one commit, chromium and ipad, then P15 part two, P18, P19 (draft on `wip/browser-specs`).

**Waiting for the owner:**
- Print the P37 coupons and store the best play (`printer pick <fit> <mm>`).
- Look at the P12d prototype and answer its questions.
- A real iPad/pencil test of the tool base.
- Optional: a real weighed print against the P38 estimate.

## What landed 2026-12-10/11 (all on CrispCAD `main`, tested as noted)

- **Model library: the kernel lab catalog** (bd56298, 646c0ce, 3d2cc5f). 2,402 CC0 models as
  editable CAD Script; loaded only when the user chooses "Kernel lab catalog (CC0)". Volumes within
  1 % of the lab's native build (spheres facet at 48 segments). `library/kcad-catalog/` (4.5 MB).
- **kernelCAD import on the fly** (bd56298): File › Import kernelCAD script…, `crispcad import`,
  MCP `cad_import_kcad` / `cad_convert_code` with `kcad`. Own type stripper, CC0/MIT gate.
  5fd5686 fixed a minified-build bug (class names as dispatch keys); 3d2cc5f added a guard test
  that bundles the converter minified.
- **IGES import** (e499b10): clean-room reader, solids as exact bodies, refuses partial imports.
  See `docs/IGES-IMPORT.md`.
- **Mesh formats** (2daac08): OBJ/PLY/3MF import, OBJ (+MTL, ZIP) and coloured 3MF export.
- **Typed edit commands, faces, mass, BOM, MCP/CLI parity** (a285ecb, ecf6b5a, e2d1b65).
- **Drawing sheets by command** (184200d), **Check interference / Measure (mesh)** (cf27112),
  **Section probe** (71a4a66).
- **Parameter sweep and revision diff** (52b25b0): registry `sweep`/`diff`, MCP
  `cad_parameter_sweep`/`cad_diff`, CLI `crispcad sweep`/`crispcad diff`, two dialogs.
- **Ordinate and baseline dimension sets** (7bf2424, document version 55).
- **Layerling `.lyl` import** (344fd00), clean-room; see P4.
- **Touch**: 44 px File/Edit menu items and Export buttons (5fd5686).
- **Test debt paid**: library manifests' lockfile hash (stale since the 0.1.12 pin), German MCP
  descriptions for every tool (now enforced by `tests/cli-verbs.test.ts`), model-library spec
  fixed (count 115, own licence per source, warm-up before going offline).

Test state at the checkpoint: full vitest run 2566 pass, the 10 failures of that run fixed and
passing alone (4ee17c7). iPad Playwright: model-library (all 39), kcad catalog, IGES, mesh formats,
drawing sheet, geometry checks, editor menus, sweep-diff pass. Not run since 7bf2424/344fd00: the full
vitest suite and the full browser suite (task P0).

## What landed 2026-12-14 (from the UNO R3 chassis session)

A design session built an Arduino chassis with CrispCAD and logged eight obstacles (CAD-01 to 08).
Its failing models are in `tests/fixtures/uno-chassis/`. Full vitest at 972a862: 2606 pass.
- **CAD-01, non-manifold unions: fixed.** Touching parts an ulp apart became 4-use edges in
  Float32. Bodies with collapsed vertices are evaluated again with touching union parts welded
  (`weldTouching` in `packages/geometry/src/kernel.ts`); used per body, only when it closes the mesh.
- **CAD-02, inspect and export disagree: fixed.** Inspection judges the welded mesh, as
  printability does. STL/3MF/OBJ exports name bodies that are not closed (`meshIssues`, `warning`;
  status line in the editor). The file is still written.
- **CAD-05, hidden unsupported regions: fixed.** They are listed first, with `unsupportedRegions`
  and `overhangsOmitted`. `allOverhangs` (MCP), `--all-overhangs` (CLI) list all.
- **CAD-04, exact drawing over 60 s: fixed** by exact-kernel 0.1.13 (`nameFaces` copied the solid once per
  face). `tests/exact-drawing-many-faces.test.ts` holds the old chassis under 30 s.
- **CAD-03, dimensions on code bodies: done.** By command, MCP and dialog, document version 57 (P7);
  `examples/uno-r3-lego-case/drawing.txt` dimensions the base by commands only.
- **CAD-06, live session: done.** `cad_live_session` (MCP) opens a loopback link, the user pastes its address
  under File › Connect to an agent…; tool edits arrive as single Undo steps and are refused when the user
  changed the model meanwhile (`apps/mcp/live.mjs`, `packages/editor/src/live-panel.ts`).
- **CAD-08, shared configuration: done.** A design parameter can drive parameters of several scripts and the
  position of other bodies (`param drive`, Parameters panel; document version 56).
- **CAD-07, templates:** `examples/uno-r3-lego-case/` for the UNO, LDraw parts for LEGO. A general library of
  board templates is not planned until a second board needs one.
- **Licences** ([LICENCES.md](LICENCES.md)): any Creative Commons licence except -ND, confirmation of
  non-commercial use at import and at every export, `licence` command and dialog (document version 56).
- **kernelCAD script workspace** in the editor (language switch of the code workspace, command `kcad`).
  The code workspaces used to grow past the window and hide Apply; fixed and tested.
- BrickWright gets all of this with the next pin (P1).
- The case itself is **not printed yet**: coupons first, then diameters into the three scripts.

## Rules for every task

Everything in `AGENTS.md` and in CRISPCAD-CONVERGENCE's handoff rules, in short:
- Work in your own worktree under `~/code/local` (`git worktree add ~/code/local/<name> origin/main`,
  `npm ci`); remove it when pushed. Commit straight to `main` (`git fetch && git rebase origin/main
  && git push origin HEAD:main`), staging files by explicit path. **No AI attribution lines.** No
  bare `git stash`.
- New saved data → next document version (56, …), gated; a `scripts/verify-brickwright.mjs` case
  per version; never rename persisted identifiers or spread extra fields into persisted nodes.
- English and German for every string (`node scripts/check-i18n.mjs`; MCP tool descriptions too);
  44 px touch targets; an `ipad` Playwright spec for anything used by hand.
- Dependencies MIT/Apache/BSD only. kernelCAD (MIT) may be ported with attribution in
  `THIRD-PARTY-NOTICES.md`. **Layerling (AGPL), OpenSCAD, ImplicitCAD: ideas and published docs
  only, never their code.**
- No Tauri/native builds (owner decision); browser tests suffice.
- Machine load: a browser test that fails with "Geometry exceeded 30 seconds" or a startup timeout
  is load if `sysctl -n vm.loadavg` is above ~15. Wait, rerun it alone, and only then call it a
  failure. Keep more than 15 GB free (`df -h ~`); never delete the shared caches.

## Heavy work on a crowded Mac (owner, 2026-12-15)

Several sessions share this Mac; its load reached 200 to 280 and its disk ran full twice on 2026-12-15.
- **Before anything heavy** (full vitest, the browser suite, SDK, GUI or kernel builds): check `sysctl -n vm.loadavg` and `df -h ~`. Above a load of
  about 20, or below about 5 GB free, wait or go elsewhere. One heavy command at a time, `caffeinate -i`, few workers (`--maxWorkers=2`).
- **Fast internal disk** for active worktrees, node_modules and builds. **`/Volumes/PortableSSD/agent-work/crispcad`** only for things that need
  no fast access: test outputs and traces kept for later, finished builds that are only read, archives. The SSD is slower and shared.
- **Elsewhere:** Colab CPU runtimes (`~/code/colab_usage.md`; `colab run` releases the VM itself; after any `colab new`, always `colab stop`,
  then `colab sessions` must be empty and `colab usage` must show 0.00/hr). Kaggle only as CPU kernels, never GPU (`~/code/kaggle_usage.md`,
  a link to `/Volumes/backups`; copy in `kaggle_usage.vps-copy.md`); its CPU workers have no internet, so they suit self-contained jobs only.
  GitHub CI is free tier and already queued; CrispCAD's own Actions stay off. The VPS (`ssh vps`) for builds, with pushes at every checkpoint.
- **Clean up after every job**: worktrees, servers, test-results, traces, downloaded artifacts, remote sessions. Keep scratch files in a
  sub-folder of your own; never delete other agents' or sessions' files.

## Tasks (in order of priority)

| Order | Task | State (2026-12-14) |
|---|---|---|
| **0** | **P23a guard: no exact result that contradicts the model leaves the app**; then P23 | both done 2026-12-15: guard 115fe21, kernel 0.1.15 on USD BRep 1.0.2 |
| 1 | P1 BrickWright: #2789, then #2786 with pin 0551414 | #2789 final run in CI; #2786 being moved. 0551414: full vitest 2884 pass at load ~200, the 35 timeouts all pass when rerun at low load |
| 2 | P12.0 shared tool base in the editor | done: vitest 2878 pass on 18c1786; browser 958 tests, 925 pass, 32 skipped, 1 fixed (0551414) |
| 3 | P9 labelled faces and queries, splines | done (fc311ac, 67a1a5b): 435 of 717 scripts; assemblies (c) open |
| 4 | P12a sheet metal, basics | done (8bd1e9b, 75299d6, 6b3e3fb): commands, MCP, editor tools, flat pattern, DXF; 16 kernelCAD scripts |
| 5 | P12b surfaces, basics | done (2a59bb9, 52e27ba; version 63) |
| 6 | P12c sheet metal, complete | done (6b7c5bf, 38b1d02, f9cdb0c, 0cb72d8a; versions 67, 68, 70): cut-out tool, overlaps, hems, 180° folds, partial flanges, corner reliefs, checked bend order, bend table; round reliefs refused |
| 7 | P12d freeform: prototype shown to the owner first | prototype on branch wip/p12d-freeform (58b07ea9): cage → B-spline, exact solid, desktop screenshots; iPad walkthrough and owner questions open |
| 8 to 15 | P13 to P38, from comparing other CAD apps, in the order below | approved 2026-12-14 |

The owner approved all proposals and this order on 2026-12-14. A step starts when an agent is free; independent ones may run side by side.

| Order | Tasks | Why here |
|---|---|---|
| 8 | P23 newer kernel base: moved to the front, see above | fixes faults under everything else |
| 9 | P24, P34 (version 64), P17, P22: done (359750b, bae2a9b, 006b8f6, 6a504a8) | |
| 10 | P14 sketch on a face (done, bb91744, version 62); P40 sketch in the view, next; P39 the remaining windows | needed for almost every part |
| 11 | P13 numbers in scripts from the view (done, 4ee266f); P25 snapping (done, fda12d8) | follow-ups: arrow near the hole and finer steps for small values; arrows for profile numbers, repeat spacing, resize; snapping for tool arrows and sloped faces |
| 12 | P28, P27, P29, P38: done; P37 joints: built (32b633a8, version 71), waiting for test prints | coupons in /Volumes/PortableSSD/agent-work/crispcad/p37-coupons; print-joints browser spec not run to the end |
| 13 | P35 building instructions: done (b03db37, 11f5929, a1b534f; version 66) | open: ROTSTEP views, several steps per page, arrows, large models over MCP/CLI, part numbers for hand-inserted parts |
| 14 | P26 FreeCAD import: done; P36 STEP to features: on branch wip/p36-step-features (58854bb0), not on main | open: drill-point join, browser specs, docs, full run |
| 15 | P16, P20, P21: done; browser spec fix 6ba18a4c; P15 part two, P18, P19 not started (draft on wip/browser-specs, may be dropped) | full browser suite on 6ba18a4c+ still to run |

P33 holds small ideas that go along with the task they name. P15 part one is in P12.0.

Effort: S = days, M = 1–2 weeks, L = several weeks.

**P0. Full test pass on current `main`.**
State 2026-12-14, app code 0f57f95 (document version 59): vitest 2725 pass, 1 skipped (290 files). Every
`chromium` spec file ran that day and passes, over several runs on 674e051 to 0f57f95 rather than one run on
one commit. **Still open:** the full `ipad` project; only the drawing, planetary and printability specs ran there.
- `embedded-regressions` and `simlab-parity` import the sources, so they skip on the built preview. Run them
  with `npm run build:brickwright-sdk`, `npx vite --host 127.0.0.1 --port 4397` and `BW_CAD_TEST_PORT=4397`.
  The first test on a freshly started server can time out (apparently Vite reloads the page while it
  loads); it passes when rerun.
- The run takes hours: `caffeinate -i`, lid open. A sleeping Mac shows up as 120 s timeouts.

Build (`npm run build`), then run the full vitest suite and `npx playwright test --project=ipad`
and `--project=chromium` at load below 15. Fix what fails, or record it here as known with the
reason. **Done when** both suites pass on one commit (or every failure is listed here with cause),
and that commit is named in this file.

**P1. Sync BrickWright to current CrispCAD (task 0 of CONVERGENCE).**
State: #2789 (SDK commit in the address of `sdk.js` and `manifold.wasm`, so the first visit after an update works) merges first.
**#2786 must not merge with pin 0f57f95** (document version 59). Two faults are fixed after it: edits are refused in version-59 projects
while Model source is on (8f80179), and a copied fillet or chamfer whose edge is told apart by its ends cannot be rebuilt, which stays in the
saved file until the edge is chosen again (fc311ac). Move the pin to a commit that has both, the tool base, the guard P23a, and a full
test pass (P0).
"Connect to an agent…" stays in BrickWright's File menu (owner, 2026-12-14). BrickWright `main` fails browser gates of its own since
#2759 (light2, lightartwork, robotbench2 in run 49360772353): repaired separately, compare against them.
Branch `chore/cad-sdk-<sha>` from BrickWright `main`, one PR. Lessons from #2663:
- The pin must also update `scripts/gen-cad-browser-dwg-fixture.mjs` and
  `test/fixtures/cad/browser/provenance.json` whenever the DWG worker's hashed file name changes
  (regenerate with `TZ=UTC node scripts/gen-cad-browser-dwg-fixture.mjs`; the `.dwg` must stay
  byte-identical; record the old worker as `previousWorker`). Grep `test/` and `scripts/` for any
  other hashed `cad-sdk/` file names.
- PRs run only source checks unless labelled: add `ci:build` and `ci:browser`.
- BrickWright has **no required status checks**, so `gh pr merge --auto` merges at once. Wait for
  green yourself, then `gh pr merge --merge`.
- Coordinate with whoever is integrating BrickWright `main` (check open PRs and the handoff file
  there); don't merge while their main Build is the deploy candidate.
**Done when** BrickWright `main` pins the new CrispCAD commit, CI's CAD jobs (unit shard with
`cad-browser-fixtures`, the CAD browser groups) are green, and `docs/CAD-EDITOR-INTEGRATION.md`
there has the dated note.

**P2. BrickWright `main` after #2663 and #2759.**
The GIF-costume test (`light3`) passes on #2786 (run 49361078772), as do the CAD gates lightcad1 to 3, all unit shards and the first full build with
the new SDK. Red on `main` itself (run 49360772353): light2, lightartwork, robotbench2, robotlab. Repaired and merged on 2026-12-15 (#2790 to #2795:
four faults in the app, two in the gates); the combined run on #2789 (49414801888) confirmed them. It found one more: a board chosen in Code within
about a second of loading an example with a circuit was dropped silently (app fault, older than these repairs), fixed in #2796. But run
49448611039 fails at `verify-code-board-example-profiles.mjs` after #2796 (examples of the newly chosen board do not appear): probably a
regression from it, being checked; #2789 waits. Two waits in `sim-lab-measurement-experiments-gate.mjs` can still fail now and then. Chance, not a fault, as far as seen:
`heavy` on #2786 (passes three of three against the same build, and on `main`) and robotaddon24 on #2789 (failed once, passed once on the
same commit). **Done when** `main` passes its browser gates.

**P3. Ordinate/baseline dimension sets: open items.**
Landed in 7bf2424 (version 55; `dimensionSets` on part sheets; ordinate label spreading ported
from kernelCAD, MIT). Unit tests, i18n, typecheck and the v55 `verify:brickwright` case pass.
1. Run `tests/browser/drawing-dimension-sets.spec.ts --project=ipad` alone at load < 15. Its last
   run passed everything up to the final step; that step was changed (swap the round hole for a
   square one instead of removing the only hole) and not rerun. If it fails because the new hole
   keeps the `hole` loop id, delete a corner point instead and use a vertex anchor in the set.
   **Done when** it passes.
2. Rerun `tests/assembly-drawing.test.ts` alone on a quiet machine (failed once, presumed load).
   **Done when** it passes.
3. Optional: dimension sets on assembly sheets (part sheets only today); an edit-in-place command
   (today delete and re-add). **Done when** the owner wants them and they have tests.

**P4. `.lyl` (Layerling project) import: open items.**
Landed in 344fd00 (`packages/geometry/src/lyl/`, `docs/LYL-IMPORT.md`): File › Import layerling
project…, `import lyl`, MCP `cad_import_lyl`, CLI by extension; primitives and shape generators
editable, groups/bundles/meshes, unsupported content reported, broken packages refused whole,
bounded (lower limits on tablets), one history step, no new document version. No export (the
object format is not published; documented). **Clean-room rule stays:** Layerling's prose docs
and `.lyl` files as data only, never its code; field names were taken from files saved by the
public layerling.com app, not from its code; none of those files are committed (tests build
fixtures with `tests/lyl-fixture-writer.ts`). Unit tests (`tests/lyl-import.test.ts`), menu,
CLI-verbs and i18n pass.
1. Done 2026-12-14: the iPad spec passes. The import report is written after the build, which used to
   overwrite it.
2. Optional: round roofs, other pyramids, text. **Done when** each matches layerling's own 3MF
   export within 0.01 mm (bounding box) and 2 % (volume), with fixture tests.
3. Optional, owner's call: `.lyl` export, only if layerling publishes the object format.

**P4b. LDraw: done; what could follow.** Landed 2026-12-14 (`packages/geometry/src/ldraw/`,
[LDRAW.md](LDRAW.md)): model import, library parts as fit references, `.dat` export on every side; no new
document version (credits are version 5 provenance records). All four open items are closed: parts such
as 2780 import as closed solids (mesh repair, "Closing parts" in LDRAW.md), Check interference can include
references, 3MF export carries recorded sources ([MODEL-ATTRIBUTION.md](MODEL-ATTRIBUTION.md), one policy
function for every host), and the official `complete.zip` works in the editor and the CLI.
1. Done 2026-12-14: 311 of 319 shells of the first sample and 740 of 766 of a second one close, judged by what one
   can see ("Closing parts" in LDRAW.md). What stays open has its reason in the import report. Optional next: a ring
   or fill for the gaps in wheels and gears (3739, 6573), and the time for parts with a thousand rims (u9221).
2. Done 2026-12-14: licences of LDraw files and the credits of re-imported 3MF ([LICENCES.md](LICENCES.md)).
`tests/browser/ldraw-official.spec.ts` runs only with `LDRAW_COMPLETE_ZIP` set.

**P5. Revision diff and sweep: gaps.**
- Offer the standalone app's saved iterations (its in-browser history) in Compare revisions.
- BrickWright: provide the editor option `readHistoryFile` so Compare revisions accepts `.bcad`
  files there (today model JSON only). This is a BrickWright host change (in its CAD tab host).
- Sweep: shape-generator presets' parameters; document parameters that need the sketch solver
  currently show as failed cases.
**Done when** each works from the GUI with a unit test and an `ipad` spec.

**P6. IGES: remaining coverage.**
Conic arcs (104), parametric splines (112/114), repeated 408 instances as linked instances, the
exact-activity chip naming IGES (not "STEP import"), and tests against real-world IGES exports
(collect a few permissively licensed files). Open sheets need a sheet form in kernel and document
(new document version) — only if the owner wants it. **Done when** each item has a fixture test.

**P7. Drawings: edge and curve dimensions on assembly sheets by command. Done 2026-12-14.**
`drawing anchors` lists an assembly sheet's visible edges and circles, `drawing dimension` and MCP
`cad_drawing_sheet` place distances, edge lengths, diameters and radii on them, for coded bodies too
(document version 57). The saved data equals the dialog's byte for byte
(`tests/drawing-assembly-dimensions.test.ts`). Since version 58 a dimension follows
a hole or edge whose script call or primitive is certain, and is reported otherwise; sheets without exact
edges warn after a change; linear dimension text runs along its line (ISO 129-1); hidden lines no longer
show through beside curved edges (`tests/exact-drawing-hidden-gaps.test.ts`).

**P8. Remaining audit gaps (GUI vs MCP/CLI).**
Live sessions are done (`cad_live_session`), flat-pattern DXF moved to P12a. Not yet scoped: a review tool, joint ranges. Scope each in
CONVERGENCE's audit section first, then close it with the pattern used there: one registry command, a thin MCP tool, the CLI,
a tool in the GUI. **Done when** both have a scoped entry, and the ones the owner picks are closed.

**P9. kernelCAD converter: features the catalog doesn't use.**
Fillets, chamfers, shells, drafts, labels, queries, splines, sweeps and bent sheet metal convert since 2026-12-14; 435 of 717 lab scripts do ([coverage](KERNELCAD-COVERAGE.md)). Script counts
below overlap. Every newly converting script is compared with kernelCAD itself in volume and box; what cannot be found with
certainty is refused by name.
- **a. Labelled faces and queries: done 2026-12-14** (64 scripts). `'wall'`, `'rim'`, `'hole1.wall'`, `q`, `selectEdges`; holes on other solids;
  chamfers with two legs; outward and closed shells; edges at an earlier fillet (exact features name the faces they make,
  document version 60). A query is answered once and stored as names. Tests: `tests/kcad-labels.test.ts`.
- **b. Splines and sections along a rail: done 2026-12-14** (21 scripts). Splines have OpenCASCADE's control points; outlines follow straight rails with
  kernelCAD's turn and place, mitred, rounded or bent; springs, tubes, turned loft sections, lathe axes. Refused: smooth rails, rails that start
  away from the origin. Tests: `tests/kcad-curves.test.ts`.
- **c. Assemblies** (about 95, not started, L): `connect`, joints and poses. First slice: place parts by `connect` in their zero pose; then map
  joints to our mates and mechanisms. **Done when** placements match the lab within 1e-6 mm.
- **d. Smaller:** long shallow arcs (finer sampling; two scripts are refused because their rounded corner turns into narrow flat faces), smooth lofts with point ends or sections out of order, axial helix sweeps of
  profiles with holes, modelled threads. Only when a user's model needs them.
- **Not planned:** `lib.from…` and `lib.fetchPart` (81): scripts may not read files or the network. Signed distance fields.
- **Check:** a kernelCAD part that was filleted or combined, or a reopened project, may get a second copy on **Update** in the script
  workspace (`kcad-panel.ts`, read in the code, not tested). Reproduce first; then keep the link in the document.

**P9b. Face names that follow the construction: done 2026-12-14 (document version 59).**
Rules and what is weaker: [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md). Tests: `tests/face-names.test.ts`, and
`tests/face-numbers-old-documents.test.ts` with files written by the last version before it. Open: faces that coincide in a
union go to either body (kernel); pieces and edges with equal surroundings are told apart by position; a structural edit of
the call that made a face loses its references (reported).

**P10. Kernel lab: future upstream merges.**
For each Python-only model upstream adds: hand-port it to `.kcad.ts` (20–40 min each), accept it
with the oracle (`experiments/python-twin-oracle/`, build123d venv recreated as described in its
README), add the `.py` as a twin. A translator only pays off above ~30 new models per merge. The quality
ratchet has been green since 2214c81be (2026-12-14); keep it so.
**Done when** a merge leaves every catalog model built natively and the
ratchet green.

**P12. Sheet metal and freeform surfaces (approved by the owner 2026-12-14).**
smlibwasm 0.6.2, already in our bundle, has the geometry: `fold`, `flange`, `unfold`, `flatPattern`, `surface`,
`nurbsSurface`, `ruled`, `thicken`, `stitch`, `fill`, `surfaceFillet`. Tried on the raw kernel on 2026-12-14: a 100×60×2 plate
with two 25 mm flanges (inner radius 3, K 0.44) unfolds to 152.18937949592842 mm, the formula gives 152.1893794959284;
a surface through 7×7 points thickened by 2 mm is one part after 1.6 s. `@crispcad/exact-kernel` 0.1.14 (2026-12-14) exposes
them as `k.sheetMetal` and `k.sheet`, with `draft`. Steps, each shipped on its own, in this order:
- **0. Shared tool base in the editor: done 2026-12-14** (rules, keys and how to add a tool: [UX-MODELLING-TOOLS.md](UX-MODELLING-TOOLS.md)).
  A second tap chooses edges and faces, a bar offers the tools, the tool runs in the view and the side panel. Round, bevel, hollow
  and tilt (draft) are on it, for new and existing features, with edge groups (P15 part one); the modal window is gone. `remove-feature`
  takes a feature out again in terminal, MCP and CLI. Open: mirror, pattern, split and holes still use windows; a physical iPad and pencil.
- **a. Sheet metal, basics.** Base plate from a sketch, flanges, folds at a line, cut-outs, K-factor; flat pattern with
  bend lines as DXF, bent part as STEP. Editable features with undo; command, MCP/CLI, dialog, converter
  (`sheetMetal().bend()`). **Owner decision 2026-12-14:** a flange keeps the outside size by default (a 100 mm plate stays 100 mm, the
  bend moves inward); "bend starts at the edge" is the other choice. Each flange stores which one it uses. The existing
  `check sheet-metal` runs on the result. **Done when** flat lengths match the
  formula within 1e-6 mm, and cut-outs stay on their flange when a bend changes.
  **Done 2026-12-14:** command [`sheetmetal`](TERMINAL-WORKSPACE.md#sheet-metal), MCP `cad_sheet_metal` and `cad_flat_pattern`, model in
  [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md); in the editor Sheet, Flange, Bend and the flat pattern beside the model with linked
  selection and *For cutting* (`packages/editor/src/sheet-metal-tools.ts`, `sheet-plate-panel.ts`, `flat-pattern-panel.ts`). Tests:
  `tests/sheet-metal*.test.ts`, `mcp-sheet-metal`, `kcad-sheet-metal`, `tests/browser/sheet-metal.spec.ts`. Since 2026-12-15 the arrow also turns the flange (Angle);
  past 0 it moves to the other side of the sheet. Left: overlaps marked red on the bent part; cut-outs have a command, no tool.
- **b. Surfaces, basics.** Surface through points, between curves, filled boundary; thicken, join, cut a solid with one.
  "Close this" caps flat openings and sews. Check volume as well as closedness. Open sheets are a kind of their own: never exported or
  printed as solids. **Done when** a thickened and a stitched
  closed body pass the watertight check and STEP round trip.
  **Done 2026-12-15:** command [`surface`](TERMINAL-WORKSPACE.md#surfaces), MCP `cad_surface`, model in [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md)
  (version 63: `surface` nodes, exact-feature `thicken`, `join`, `split` with `others`); what is checked for sheets, which have no mesh-kernel
  twin: [PRECISION-AND-WORKSPACE.md](PRECISION-AND-WORKSPACE.md#every-exact-result-is-checked). In the editor *Surface* on chosen edges (Between,
  Along, Fill) and a bar on selected sheets: *Thicken*, *Join* (open edges red until closed), *Close*, *Cut with it*
  (`packages/editor/src/surface-tools.ts`, `sheet-bar.ts`). Measured: a 7 × 7 point dome over 60 × 60 mm thickened by 2 mm is 7402.2612 mm³,
  watertight and the same after STEP; six faces of 20 × 10 × 5 join into 1000 mm³, five closed by *Close* too; a 50 × 50 × 30 block split by a
  dome is 29442.615 + 45557.385 mm³. Tests: `tests/surfaces.test.ts`, `mcp-surfaces`, `surface-tools`, `tests/browser/surfaces.spec.ts`.
  Left: points and curves picked in the view for *Surface* (command only now), a surface's distance changed by its arrow afterwards,
  surfaces between edges of two bodies, surfaces that follow the edges they came from (they keep the edges' shape), network of curves
  and four-boundary surfaces (P33), filleting between sheets (kernel has `fillet`), trimming a sheet by a solid (`trim`), splitting at creases.
- **c. Sheet metal, complete.** Left from a: a cut-out tool in the editor; flanges that overlap in the flat marked red on the bent part;
  flanges on both sides of a corner wider than 90° and 180° folds (kernel limits, need another way). Partial flanges, reliefs (tear, rectangular, round; measured from where the bend lines meet), hems, a bend order that is called one only if it is checked, bend table on the drawing sheet, bends of imported parts (K-factor asked for, STEP has none).
  Also: flanges with the outside size kept at corners that are not square (refused today), flanges on both sides
  of a corner wider than 90° (a hexagonal tray; the kernel's check of the bend zone looks along the whole line, past its ends), and folds of 180°
  (the kernel folds an extruded plate into a solid its own check rejects, while the same box passes).
  **State 2026-12-15:** done: the Cut-out tool; overlaps red on the bent part (in the tool and with the flat pattern open); an ordinary cut
  straight through a flat part keeps the sheet, any other is named by the next sheet-metal step; a K-factor field for imported bends in the flat
  pattern; hems (document version 67: single, double, rolled, teardrop, command, MCP and the *Hem* tool); folds of 180° (built by us where the
  kernel's fold is not valid). Reference values recomputed: single, rolled and teardrop match the other app's; double is 15884.956 / 78.671
  (third layer flush with the fold; theirs is 0.5 mm longer). Tests: `tests/sheet-metal-complete.test.ts`, `mcp-sheet-metal`,
  `tests/browser/sheet-metal-complete.spec.ts` (chromium, ipad). Also done (version 68): flanges over part of an edge (`--inset`, built from
  their section), reliefs rectangular, round and tear (0.1 mm: the kernel cannot lay narrower slits flat) beside the bend, flanges on both sides
  of corners wider than 90° with an inset of 0.05 mm or more (a hexagonal tray unfolds), lips on a tray that stop short of each other.
  Finished 2026-12-15 (version 70): corner reliefs (rectangular, tear; round refused, the kernel cannot lay it flat), a bend order
  named only when checked (each bend swung from the flat; which bend runs into which part otherwise; not the press brake's tools), the bend
  table on assembly drawing sheets. Left: the other app's corner value (flat 126.524 matches two inward flanges; its volume 20069.492
  needs a gap definition we could not reconstruct: ours with the flanges meeting gives 20088.566).
- **d. Freeform modelling.** Control points dragged in 3D (mouse, touch, pencil) with live preview, symmetry, G1/G2
  transitions, curvature display. Several weeks; write the interaction design into docs first and ship in slices.
New saved data: one gated document version per step. Solidcraft has sheet metal too: its UI and look stay excluded.

**Tasks from comparing other apps (approved 2026-12-14).** Ideas only, built on our own model; sources and evidence in
[PARAMETRIC-CAD-STRATEGY.md](PARAMETRIC-CAD-STRATEGY.md#fluidcad). GUI work follows [UX-MODELLING-TOOLS.md](UX-MODELLING-TOOLS.md).

**P13. Change numbers inside a script body from the view (M).**
Today the GUI can place a script body, set its parameters and build on it, not change a number in it. The compiler already knows
each shape's call and loop pass (`packages/core/src/code.ts`), and face names carry a hash of the call that ignores number literals.
1. The parser returns the text range of each call and argument; tapping a face marks its line in the code workspace.
2. One command changes one literal and sends the old text it expects; a mismatch is refused. A parameter's value changes the parameter.
3. The handle of the tool base drives that command. In a loop it says "changes all 6"; what cannot be mapped is refused with the reason.
Structural edits (new calls, moving code) are out of scope. **Done when** a hole's diameter, an extrusion's height and a position can
be dragged in a script body, comments and formatting survive, undo is one step, and picked edges stay attached.
**Done 2026-12-15** (no new saved data, no document version). Parser: `codeSourceMap` (call and argument ranges, `param`/`const`,
which call and loop values made each shape). Core: `packages/core/src/code-numbers.ts` (face → call by its name, the numbers that
made a face, mapping to a literal, a parameter where its value is set, or a constant; refusals with the reason; the guarded edit;
how many shapes a change reaches; the arrow's motion), command `script-number list|set` (`code-number-commands.ts`), MCP
`cad_script_number`, CLI `run … "script-number …"`. Editor: `script-number-tool.ts` (bar entries such as "Height 20", "Hole Ø 5.1",
the tool on the arrow with preview of the changed copies, *Number* list, *Show in the script*), a tap on a face marks its call in
the code workspace. Exact features on the body are computed again in the same Undo step. Tests: `tests/code-numbers.test.ts`,
`tests/mcp-script-number.test.ts`, `tests/browser/script-number.spec.ts` (plate and UNO base, chromium and ipad). Open: point
lists (polygons, polyhedra, lofts) and profile numbers are listed but get no arrow per point; a repeat's spacing has no arrow
on copy 0; a parameter a design parameter drives is refused rather than changing the design parameter.

**P14. Sketch on a face (M–L). Done 2026-12-15 (document version 62).** Rule for the face's frame, data, commands
(`face-sketch`), MCP (`cad_sketch_on_face`), CLI, STEP, the bar's *Sketch here* and the *Extrude or cut* tool; SVG, DXF and linked
costumes land on a face (`editor.sketchFaceTarget()`, `editor.sketchFaces()`, `session.addSketch(profile, {plane: {face}})`,
`editor.openSketchExtrusion(id)`). Tests: `tests/face-sketch*.test.ts`, `tests/mcp-face-sketch.test.ts`,
`tests/browser/face-sketch.spec.ts`. Open: drawing on the face in the view (the sketch panel is still a window), snapping to the
face's edges (P25), BrickWright's picker offering faces. The original task:
`PlanarSketch.plane` knows XY, XZ and YZ only. Add a flat face by its version-59 name, with a fixed rule for origin and direction, in a new
document version. The sketch follows the face; a lost face is reported with "choose another face". Extrude up, or cut to a depth or
through. **Done when** a pocket on the top of a box stays there as the box grows, by GUI, command, MCP and script, and in STEP.
The existing ways into a sketch must reach a face too: BrickWright's "Send to CAD" from a vector costume (artwork-linked sketches, versions 39–40,
`costume-profiles.ts`, `costume-refresh.ts`; a refresh keeps the face), SVG icons, DXF/DWG import and lettering. BrickWright's plane picker gets a face
option through the SDK in the next pin.

**P15. Edge groups (S, first part goes into P12.0).**
"Along the rounding line", "all edges of this face", "same size", with the number of edges. Part one stores the edges' names. Part two
may store the rule, only if it matches exactly the edges picked, and asks when the count changes ("6 edges, now 8").

**P16. See an agent's change before it applies (M).**
In a live session (`packages/editor/src/live-panel.ts`) an edit waits for Apply or Discard, with pictures, size, volume and part count before
and after, using the existing diff. A switch applies automatically; large models build the preview on request. **Done when** the
agent gets "applied" or "discarded" with the reason the user typed, and nothing changes before Apply.
**Done 2026-12-15** ([MCP.md](MCP.md#working-in-the-open-editor)): a panel beside the model with pictures now and after (changes marked),
parts, volume, size and the diff; Apply, Discard with a reason; the switch "apply at once" (browser preference); above 400,000 triangles
the preview on request. The tool call waits up to 10 minutes outside the time limit and gets `live.outcome` or the reason. A change
that does not build is refused as such (it used to be reported as "the user changed the model"). Tests: `tests/agent-review.test.ts`,
`tests/mcp-live.test.ts`, `tests/browser/agent-review.spec.ts` (chromium, ipad, German). Not tested in the browser: the large-model path.

**P17. Name what depends on a part before deleting it (S).**
Use the dependency graph: "The rounding and 2 mates go too". Delete, or cancel; undo as today. Same text in command, MCP and CLI.
**Done 2026-12-15 (006b8f6)**: the delete is tried on a copy and compared, so the sentence names what really goes (features, parts,
mates, connectors, tracers, parameter links, exploded-view steps, requirements; linked instances become copies; drawing sheets that
show it). Editor: Delete or Cancel before Delete and Cut, only when more goes; `dependents`, `delete`'s answer, the MCP/CLI refusal.

**P18. More sketch constraints (L).**
Angle, concentric, symmetric, midpoint and equal on free geometry, beyond closed outlines of up to 32 points; then DXF and SVG import as
constrained sketch geometry. Start with a measurement of the present solver's limits (CONSTRAINTS.md, CONSTRAINT-PERFORMANCE.md).

**P19. Change an earlier step (L, needs a design first).**
We keep a graph of features, not a sequence. Write down what "go back to here" and "insert before" mean in it, before any code.

**P20. First steps inside the app (S–M).**
Three short guided builds in German and English: a box with a hole, a name tag, a LEGO-compatible holder. They run on the real
tools, can be left at any time and also work offline. **Done when** someone new to CAD finishes the first one without help.
**Built 2026-12-15** (`packages/core/src/first-steps.ts`, `packages/editor/src/first-steps-panel.ts`): File › First steps…, the
palette ("tutorial", "anleitung") and a button on the empty model open a card over the view with the three guides (6, 4 and 7 steps).
Each step names the real control; *Show me* opens Properties or the menu and rings the control; the step is done when the model shows
it (checked from the document, so any way of doing it counts) and the card moves on. × leaves; the guide is offered again where it was
(a browser preference, nothing in the model). The end offers Export and the next guide. Offline: nothing is fetched. Tests:
`tests/first-steps.test.ts` (each guide done with session commands, each check false before and true after its step, the finished
parts measured: 8 sockets of 4.9 mm and the pen pocket), `tests/browser/first-steps.spec.ts` (guide 1 by hand with leave and resume,
guide 2's own settings, German; chromium and ipad). **Not yet shown:** that someone new to CAD finishes guide 1 without help (needs a
person); the LEGO holder's sockets are not printed and tried on a plate.

**P21. Agents ask by pointing (M, after P16).**
An agent can ask "which edge?" and the user taps it, or offers up to three variants to choose from.
**Done 2026-12-15** ([MCP.md](MCP.md#asking-the-user-by-pointing)): `cad_get_selection` (the P33 slice: the selection as stable
names), `cad_ask_user` with `pick` (bodies, edges or faces, a count, a body; a card over the view, Send when it fits) or `variants`
(2 or 3 built from terminal commands on copies, pictures and what each changes beside the model; the chosen one applies as one Undo
step). Declining carries the user's note. Tests: `tests/agent-ask.test.ts`, `tests/mcp-live.test.ts`, `tests/browser/agent-ask.spec.ts`
(face, two edges, decline, variants; chromium and ipad). Open: a pick that asks for points or a sketch; variants given as scripts.

**P22. Find tools by the names other apps use (S).**
"Push/pull", "press pull", "group", "pocket", "hole tool" and their German names in the command palette's aliases.
**Done 2026-12-15 (6a504a8)**: `otherAppNames` in `command-registry.ts`, English and German; a whole name ranks the tool first and
the result shows it ("Sketch & extrude · push/pull").

**P23a. Guard against wrong exact results (S, before everything else).**
Kernel 0.1.14 can join bodies into a result that counts as valid but lacks material: a pipe elbow with a ball of the same radius, a
flange and a body in one union has 22,094,535 mm³ and 2 solids. Without the ball, which can only add material, it is already 24,273,674
and 1 solid, so at least 9 % are missing. STEP, exact
measures and features built on it are wrong without a word. Every exact result that is exported, shown as a measure or built on is
compared with the mesh kernel's result (volume, box, number of solids) within what faceting explains; beyond that it is refused by name
with a way out. **Done when** the case is refused everywhere, and no script or catalog model is refused that was right.
**Done 2026-12-15 (115fe21)**: [how it works and what it can miss](PRECISION-AND-WORKSPACE.md#every-exact-result-is-checked). Of 717 scripts and 2,402
catalog models only the dome is newly refused. Cost: 1.1 s on 3.8 s for building the UNO case's base exactly; repeated requests reuse the check.

**P23. Kernel on USD BRep 1.0.2 (M, kernel lab).**
`@classcad/smlibwasm` 0.6.2, still its newest release, builds on USD BRep commit c9c5979 from before 1.0.1 and 1.0.2, which fix Booleans,
fillets, shells and tolerances. It also carries its own kernel patches (time limits, crash fixes) that must stay.
1. Turn the cases from both changelogs into tests against our 0.1.14, to learn which ones affect us: mirrored unions, crossing equal
   cylinders, inward shells, a moved torus, three-sided fillet corners, shells that are not solids, stitched solids with zero volume.
   **Done 2026-12-15:** `tests/exact-kernel-base.test.ts`; the same cases ran on USD BRep's own 1.0.0 and 1.0.2 (its Python package).
   Right in 0.1.14 already: crossing pairs of cylinders at any angle and seam, mitres, mirrored unions (also lofts and splines), tori and
   thin discs moved and through STEP, inward shells, the closed rim of a rounded open shell, fillets down to 0.001.
   Wrong in 0.1.14 and repaired by 1.0.2: three equal cylinders through one point (0 of 20 seam positions right in 1.0.0, 20 of 20 in 1.0.2);
   a fillet of radius 0.0001 takes 58 s (0.2 s). **Not** repaired by 1.0.2: the elbow with a ball in its corner (5.1 % or 98.7 %
   too small there too; a ball turned about its centre gives the right body in both); rounded corners that are not square, whose
   volume is integrated up to 0.24 % wrong (1.0.2 the same; such bodies are mostly refused as not closed already).
   Estimate for step 2: smlibpy, which builds our kernel, is still on 1.0.0. Of its 29 patched kernel files 24 merge onto 1.0.2
   without conflict, 5 have 19 conflicts (SmProtoTopology 8, SmOffsetExecutive 5, SmVertex 3, SmFace 2, SmMerge 1); some patches are
   upstream now (`GetVertexuseOfFace`). The build is then no longer the npm package's bytes, so the provenance changes. About 2 to 3
   days with tests, survey and catalog.
2. If some do: move the submodule, rebase the patches, release a new `@crispcad/exact-kernel`.
   Found in 0.1.14 while converting kernelCAD scripts: a pipe elbow made of two cylinders and a ball of the same radius, joined to a body
   with a flange, comes out 10 % too small **and counts as valid** (two solids; the mesh kernel has it right), so a STEP file of such
   a body would be wrong (refused since 2026-12-15: every exact result is [checked against the mesh kernel](PRECISION-AND-WORKSPACE.md#every-exact-result-is-checked);
   of the 717 scripts only this one was wrong); an outline that misses its axis by 0.00001 mm fails
   to revolve by a quarter turn or more (one that touches it is fine).
3. Compare saved documents before and after: face names, volumes, STEP. Face order and seams may move.
**Done when** the cases pass, no old document loses a reference without a report, and the package keeps its limits.
**Done 2026-12-15: `@crispcad/exact-kernel` 0.1.15** (lab `develop` dc1b37d3, release `exact-kernel-v0.1.15`).
- Patches: 29 smlibpy kernel files rebased onto 1.0.2 as diffs in the lab's `kernel-patches/`. Every time limit and guard is kept.
  Dropped because 1.0.2 has them: the whole `SmVertex.cpp` copy (face tests), and in parts `SmFace::HasSeamProblem`, the cone's
  end curves, `Imprint` for Brep 1, `CombineProtoEdge`, the ProtoTopology destructor, `GlueCoincidentBrepVertices`,
  `ResolveOverlappingProtoEdges`, `RemoveExcessFaces`. Combined: `SmMerge::ManifoldBoolean` (1.0.2 lists what a successful
  `CloseIntersectionLoop` deletes, smlibpy's test also catches a failed one). Every function changed on both sides was compared by
  hand; two clean merges had to be corrected (lines placed into 1.0.2's new cone function, helpers defined twice).
- Provenance: built from source on Linux x86_64, twice, same bytes; no longer the npm module (only the loader and JavaScript are).
- Changelog cases (`tests/exact-kernel-base.test.ts`): three equal cylinders through one point now right, a fillet of 0.0001
  in under a second; the elbow is still wrong in 1.0.2 and stays refused by P23a; a ball across a pipe's end is still refused
  by smlibwasm's own check.
- Before and after (`EXACT_KERNEL_VERSION` 0.1.15): 218 documents (107 converted scripts with exact features, 101 catalog models,
  8 saved projects and fixtures, the UNO case), 3,109 bodies and 179 exact features. Volumes, areas, boxes and solids agree within
  1e-7 for all; all features rebuild; STEP files read back with the same volume (469 list their entities in another order). Four
  bodies have faces with other names, all faces where two operands coincide (which of them a face belongs to changed): the
  honeycomb bracket (2) and the scout rover's electronics carrier (5, in three projects). Nothing in these documents refers to
  them; a feature that did would report the face as gone. All 717 scripts: the same 435 convert, 3,709 bodies the same volume.
- Commands recorded with 0.1.14 replay as stale, as at every kernel release.


**P24. Agents cannot lose parts unnoticed (S).**
Where a script body is replaced by MCP or CLI (`cad_update_code_object`), compare bodies, volume and calls before and after. A loss the
agent did not name is refused, with a recorded override. Report loose pieces as a warning, not an error: separate bodies are normal here.
Mark names and texts from files as data in MCP answers. Later: a small set of tasks for agents, scored by the resulting geometry.
**Done 2026-12-15** ([MCP.md](MCP.md#no-part-is-lost-unnoticed), `tests/mcp-loss-guard.test.ts`): every change through MCP or the CLI is
compared with the model before it (bodies, volume, separate pieces, the parts a script is built from); a loss not named in
`acceptLoss` is refused and a named one recorded in the history step; more loose pieces are a warning; a time limit per command
(120 s) stops a call without a change; answers mark texts from the model and files as data. Open from P33: tasks for agents scored
from the saved file, MCP tools in groups.

**P25. Snapping that remembers (M). Done 2026-12-15:** `packages/core/src/point-snap.ts` (`snapPoint`, one pure function with
memory), used while moving bodies on the workplane (`packages/editor/src/move-snap.ts`; the Snap switch turns it off, Alt moves
freely) and in the in-view sketch on a face. Tests: `tests/point-snap.test.ts`, `tests/browser/move-snap.spec.ts`. Not yet: the
arrow of a tool, and moving across a face that is not level. The original task:
Rest on two points, then land where their lines cross; also parallel to, or on the extension of, an edge. A label says what was met ("middle
of the edge"). One pure function from points, edges and pointer to position, reason and guide lines; first for moving, then for P14.
Fixed priority and one switch, so that it does not get in the way.

**P26. Import FreeCAD files (M, then L).**
First bodies and parameters: own reader for the ZIP, `Document.xml` and the stored shapes as exact bodies (`importBrep` is in smlibwasm, our
kernel package does not expose it yet). Then replay pads, pockets and fillets, and keep a step only if it matches the shape stored in the
file; otherwise use that shape and say so. Test with real files first. Not planned: `.f3d`, `.ipt`, `.sldprt` (undocumented formats; the legal
side would be the owner's decision).
**Done 2026-12-15 (first slice, exact kernel 0.1.17):** `import freecad` (terminal), MCP `cad_import_freecad`, CLI `crispcad import
<project> <file.FCStd>`, File › Import FreeCAD file… ([FREECAD-IMPORT.md](FREECAD-IMPORT.md); clean room from the file format, FreeCAD's
and OpenCASCADE's public documentation and files read as data). PartDesign bodies and shown Part objects become bodies with names and
colours (P33), Part boxes, cylinders, spheres and their Booleans editable primitives, App::Part as groups with their placements, spreadsheet aliases and variable sets as parameters. Pads, pockets (sketches
of lines, arcs and circles), fillets and equal chamfers are replayed and kept only where they match FreeCAD's stored shape (volume,
box, difference both ways); other steps use FreeCAD's tool shape, its change, or its whole shape, each named in the report. Kernel:
`importBrepBodies` (lab 0.1.16, 0.1.17: locations written into the geometry, the healer where needed); our own `.brep` topology reader numbers edges as FreeCAD does.
Tests: our files from FreeCAD 0.21.2, 1.0.2 and 26.3 (`tests/fixtures/freecad/`), all replayed steps match to 1e-15. **Open:** real
files: 28 of 29 (FreeCAD examples, FreeCAD-library) import, 288 bodies; 5 bodies only as meshes (healed shapes that do not
survive STEP storage, kernel lab), one window frame refused by the `.brep` reader; sketches attached to side faces or datums do
not follow changes; links, per-face colours; then P36.

**P27. Repair a downloaded mesh (M).**
One command and tool that closes, turns and cleans an STL, lists every change, and is one undo step. We have parts of it for unions and LDraw.
**Done 2026-12-15:** `repair` (terminal, MCP `cad_repair_mesh`, CLI `run … repair`), *Repair mesh* on the bar of a selected mesh body and
in Drawings and checks, a panel beside the model with the list and the repaired mesh as preview (`packages/geometry/src/analysis/mesh-repair.ts`,
`packages/core/src/mesh-repair.ts`, `packages/editor/src/mesh-tools.ts`). A mesh file that is not a closed solid now imports as a
reference (it used to fail with "Not manifold"). Fixed: corners a hair apart, triangles without area, doubled triangles, inner walls
(pairs facing each other), T-junctions, edges with more than two triangles, flipped triangles and shells, openings (flat: any size;
curved: up to 5 % of the surface), loose debris, overlapping shells (merged by Manifold). Refused by name: large curved openings,
one-sided shells, a surface that crosses itself (named and left; a slicer usually copes). 82 000 triangles with faults: about 2 s.
Tests: `tests/mesh-repair*.test.ts` (made faults), `tests/browser/mesh-repair.spec.ts` (chromium, ipad). Open: the LDraw corpus
was not run through it; self-crossing inside one shell is only found, not fixed; two shells touching in a face stay two shells.

**P28. Fits by name, measured per printer (S–M).**
First measured values (owner, 2026-12-14, Bambu Lab A1, standard mode, coupons of `examples/uno-r3-lego-case/`), as modelled diameters:

| Fit | Best, as modelled | Assumed before |
|---|---|---|
| Stud that holds a brick | **4.9 mm** | 4.8 |
| Socket that grips a stud | **5.1 mm** | 4.9 |
| Bore for a Technic pin | **5.1 mm** | 5.0 |

1. A printer profile holds such values (name, material, nozzle, date, measured or assumed). Built-in start values are marked as assumed.
2. Script bodies and shapes take a fit by name ("LEGO stud", "LEGO socket", "Technic pin", "M3 loose", "bearing press fit") from the profile.
3. *Print a test piece* makes the coupon for one fit; the user taps the one that fits best, and the value goes into the profile.
4. A coupon must be made like the real part: same number of circle sides, same depth, same print direction. The case had 48 sides
   where its coupons had 64; corrected 2026-12-14.
**Done when** the UNO case takes its three values from a profile, and a second printer needs no change in the scripts.
**Done 2026-12-15 (a059691, document version 69)**: profiles with name, material, nozzle, date and per fit measured or assumed values;
`param d: mm = 4.9 fit "LEGO stud";` in scripts and `hole clearance M3 fit "M3 loose"`; fits LEGO stud and 3 mm dowel (pegs), LEGO socket,
Technic pin, M3 loose, 608 bearing press fit; `printer` in terminal, MCP, CLI; Printer and fits in the side panel with *Test piece* and a tap
on the best size. The UNO base and lid name their three fits; `build.mjs --printer generic-pla` builds other parts from the same scripts
(base 42420 instead of 42188 mm³). Dragging a fit-bound number in the view (P13) changes, with a profile active, the fit in the profile (set by hand, with
the date; an assumed value with a date, so no new document version), else the script's default (2026-12-15). **Open:** the coupons were not printed; a profile cannot yet be shared between projects other than by command.

**P29. Ready to print (M).**
Choose the face that lies on the bed; split a part that is too large, with pins for alignment. Sending to a slicer needs the Mac app.
**Done 2026-12-15** (`packages/core/src/print-prep.ts`, `packages/editor/src/print-tools.ts`), no new document version:
- `lay-flat ["name"|id] <direction>` (MCP `cad_lay_flat`): turns the body about its middle so that the direction out of a face points
  down and drops it on the bed; says how much lies on the bed, or that only an edge or a point does. In the editor: *Put a face down* on the
  mesh bar and *Put a face on the bed…* (tap the face), and *Put this face down* on the bar of a chosen flat face. One Undo step.
- `fit-bed ["name"|id] [bed X,Y,Z] [pin d] [pin-length mm] [clearance mm] [wall mm] [no-pins]` (MCP `cad_fit_bed`), panel *Split to fit
  the bed…* with the cuts and pins as a preview: evenly spaced cuts per axis as split nodes (pieces follow later edits), at every joint at
  least two pin holes where the material is deepest and farthest apart (one more per 80 mm, at most six), the pins as bodies lying beside
  the model. A joint too thin for two pins is named and left to glue. Clearance: 0.3 mm on the diameter by default, from the owner's
  Technic-pin measurement (P28); P28's printer profiles had not landed, so it is a parameter. Bed default 220 × 220 × 250 mm.
- First-layer bevel as an export option (STL and 3MF dialog, MCP `firstLayerBevelMm`, CLI `--first-layer-bevel <mm>`): the lowest
  millimetres of each body bevelled inward at 45° in 0.1 mm steps; the model is not changed.
Not done: sending to a slicer (needs the Mac app); a best-orientation button (cad_check_printability ranks the six axes); fit by turning
on the bed (a part that fits diagonally is still cut); pins printed in the owner's material not yet tested on a real joint.

**P30. KiCad board as a reference body (M–L).** Own reader: outline, holes, component heights; for cases around one's own boards.

**P31. Finger and half-lap joints between two bodies (M).** With the play as a value; for laser-cut boxes, after P12a.

**P32. Export mechanisms for robot simulators (M).** URDF from our joints, with masses and meshes.

**P34. Requirements kept in the model (S–M).**
"At most 88 mm wide", "under 40 g", "0.2 mm clearance to the board", "M3 hole stays 3.2": a list in the document (new version), checked
after every edit with the values `cad_inspect` and the sweep already compute. **Done when** GUI, MCP and CLI name the broken one, and
the sweep shows pass or fail per case. Each result says whether it used the mesh or the exact body; slow checks do not block a drag.
**Done 2026-12-15 (bae2a9b, document version 64)**: size per axis, volume, mass, clearance, hole diameter (exact body), parameter;
`require` in terminal, MCP and CLI; answers of edits report them; sweep cases pass or fail; Requirements list in the side panel with a
red box on the body. UNO case: 87.8 × 71.8 mm fits 88 × 72; the board rests on the base's posts, so "at least 0.2 mm between board and
base" is broken (they touch). **Open:** a clearance along one direction only (the board's 0.35 mm lateral fit cannot be asked for
today); holes are found by a point, not by a face name; the sweep does not check holes.

**P34 follow-ups (S).** A clearance limited to one direction (the UNO board's 0.35 mm sideways fit; "board clearance at least 0.2 mm"
is broken because the board rests on the posts, which is right); holes chosen by face name instead of a nearby point; when the delete
question cannot be worked out, ask anyway instead of deleting.
**Done 2026-12-15 (7ac36a6, document version 65; 0fd8102 faster)**: `require clearance A B sideways|along x|y|z min|max`, measured as free
travel; `require hole <body> face <name>`, the panel lists the body's holes; the delete question also when it cannot be worked out. The UNO
board moves about 0.2 mm sideways (first in +X), so "sideways at least 0.3 mm" is broken; the example keeps at least 0.1 and at most
board_fit + 0.05 mm, as its own build check does.

**P35. Building instructions (M, first slice about a week).**
A PDF with a parts page and one page per step, new parts highlighted; for LEGO models and own kits.
1. Try about 20 real `.mpd` files: how many contain `0 STEP`? Our reader (`packages/geometry/src/ldraw/parse.ts`) skips it, and the edge lines.
2. Keep step, part number and colour per body on import; group the parts list (ten equal bricks are ten rows today, open parts are missing).
3. Pages from the steps; reorder steps by hand; German and English; print the authors' credits from the files.
**Done when** a model with steps gives a correct booklet. Models without steps need ordering by hand; no promise of automatic order.
State 2026-12-15 ([BUILDING-INSTRUCTIONS.md](BUILDING-INSTRUCTIONS.md)): 23 of 32 OMR models have `0 STEP`; all 32 import with
their steps, sub-models as sub-assemblies, part numbers and colours (version 66). Parts list and bill of materials grouped by part
and colour, open parts counted. `steps` command, the Assembly › Building instructions… dialog, `cad_instructions`, CLI
`instructions`; booklets looked at for a 25-part car, the 621-part fire truck 5590-1 (German) and the UNO case by hand.
Open: `ROTSTEP` turns and per-step views; several small steps on one page; arrows or callouts where a part goes; a picture of
each sub-assembly copy count beside the step; MCP and CLI stop at 1 MiB models (a few dozen LDraw parts); single library parts
inserted by hand carry no part number (kept at version 5), so own kits of inserted parts group by body.

**P36. Read a STEP part back into features (L, after or with P26).**
First a read-only report of plates, holes, roundings and bevels from what `check` and `cad_surface_blends` find. Then simple prismatic
parts become editable if they match the original in volume, box and difference; everything else is refused, showing the faces left over.

**P37. Joints for printed parts (M, one at a time, after P28).**
Snap fit, then twist lock, print-in-place hinge, dovetail; the play comes from the printer profile. **Done when** each one was printed
and measured on the owner's printer; nothing ships on looks alone.
**State 2026-12-15: all four built, waiting for a test print; none is done** (document version 71: the plays as fits in a profile).
`packages/core/src/print-joints.ts` (geometry from textbook formulas and our own design: a constant-section cantilever, a bayonet with
L slots, knuckles held by 45° cones, 15° dovetail flanks), command `joint`, MCP `cad_joint`, CLI `run … "joint …"`, the tool *Printed
joint* on the tool base (`packages/editor/src/joint-tool.ts`), German and English. A joint is a CAD Script with its few values as two or
three code objects (no node kind of its own); each body becomes a Boolean of itself and its parts. Fits added: Snap fit play 0.2, Twist
lock play 0.25, Print-in-place gap 0.3, Dovetail play 0.15 mm per side, all assumed. Checks with numbers: strain of a snap arm
ε = 1.5·t·y/L² against an assumed PLA limit of 2 % along the layers and 1 % across them (an upright arm), hook and lug engagement, walls
(at least 1.2 mm, three lines), overhangs (45°, or 1 mm wide), bridges (10 mm), hinge gaps equal to the profile's play, fold range; the
printability check (`crispcad printability`) agrees on the parts and coupons: closed solids, no unsupported region beyond the 0.6 mm hook
underside, the 1 mm lug undersides and, as modelled, the twist lock's 12.5 mm socket roof and the dovetail's 8.4 mm groove bridge.
Test pieces (five plays each) as STL and 3MF with a README of what to measure: `/Volumes/PortableSSD/agent-work/crispcad/p37-coupons/`.
| Joint | State | Print and measure |
|---|---|---|
| Snap fit | built, waiting for a test print | snaps in by hand without breaking, holds when pulled, the play that is neither loose nor stuck: `printer pick snap-fit <mm>` |
| Twist lock | built, waiting for a test print | goes on and turns 30° without force, does not pull off, little wobble: `printer pick twist-lock <mm>` |
| Print-in-place hinge | built, waiting for a test print | the smallest gap that comes free by hand after printing and turns smoothly: `printer pick print-in-place <mm>` |
| Dovetail | built, waiting for a test print | slides in by hand, no rattle, holds at 90° to the slide: `printer pick dovetail <mm>` |
Tests: `tests/print-joints.test.ts` (each kind on real bodies through the command and MCP, no overlap, pieces, rays through the
holds, exact bodies, test pieces), BrickWright case for version 71; full vitest on Colab 3113 of 3114 (the one, a 5 s timeout in
`model-library-source-seed`, passes alone). Browser `tests/browser/print-joints.spec.ts`: the snap fit passes on `chromium`; the
hinge case and the `ipad` project were not run to the end (owner's checkpoint). **Open:** run that spec on both projects; detent for the twist lock; strain and play measured, not assumed; a joint opened again measures nothing (checks without the
walls); `joint remove` gives the bodies back under their old ids, so the loss guard asks to name it (MCP names it; CLI `--accept-loss`).

**P38. Filament and time estimate (S, with P29).**
Walls and infill instead of solid bodies in `filamentM` (`packages/core/src/materials.ts`). **Done when** it was compared with the slicer for ten parts
and shows a range with the measured error. Time is far less certain than weight: say so.
**Done 2026-12-15** (`packages/core/src/print-estimate.ts`): `estimate [bodies] [walls n] [infill %] [layer mm] [top n] [bottom n]
[density g/cm³]` (MCP `cad_print_estimate`, CLI `run … estimate`), panel *Filament and time…* (Drawings and checks). Each body is cut
into layers; walls along the outline, solid top and bottom skins where the layers above or below differ, infill at its density. Time:
the paths at effective speeds, at least 6 s per layer (the filament's cooling slow-down), plus a start. Compared with Bambu Studio
02.09.01.70 through its command line (read-only: a scratch `--datadir`, flattened copies of its A1 profiles; A1 0.4 nozzle, 0.20 mm
Standard, PLA Basic, supports off), net extrusion without the start sequence, the slicer's predicted time (not a real print):

| Part | Solid (g) | Estimate (g) | Slicer (g) | Weight error | Estimate (min) | Slicer (min) |
|---|---|---|---|---|---|---|
| cube 20 | 10.1 | 3.58 | 3.65 | −1.9 % | 12 | 12 |
| cube 40 | 80.6 | 20.63 | 20.32 | +1.5 % | 29 | 28 |
| cylinder Ø30 × 10 | 8.9 | 3.29 | 3.35 | −1.9 % | 8 | 7 |
| plate 80 × 60 × 3 | 18.1 | 11.32 | 11.57 | −2.2 % | 15 | 15 |
| tower 15 × 15 × 80 | 22.7 | 8.22 | 8.25 | −0.4 % | 42 | 43 |
| open box 60 × 40 × 30 | 19.6 | 17.09 | 18.22 | −6.2 % | 25 | 25 |
| sphere Ø40 | 41.9 | 12.09 | 11.30 | +7.0 % | 22 | 25 |
| L-bracket | 14.2 | 6.94 | 6.86 | +1.2 % | 20 | 21 |
| tube Ø30/24 × 40 | 12.8 | 8.49 | 8.53 | −0.4 % | 22 | 24 |
| washer Ø50/20 × 4 | 8.3 | 4.56 | 4.69 | −2.6 % | 8 | 8 |

Weight has no fitted constant: −6.2 % to +7.0 % is its measured error and the range shown. The four time constants were fitted to
these parts; leaving each part out once gives −11 % to +38 %, which is the range shown (in-sample −10 % to +9 %). The solid volume
(what `materials` reports) is 1.5 to 4 times the printed weight. Open: weighed and timed on the owner's A1; other printers, nozzles and
settings are uncalibrated; supports, brims and purge are not counted; `materials` still reports solid filament.

**P39. The remaining modelling windows move onto the tool base (M, one tool at a time).**
Mirror, pattern, split and holes still open a window over the model (rule 2 of UX-MODELLING-TOOLS.md). Holes first: tap a face, pull the
depth, choose the screw by name. Also: when an existing feature is changed and nothing fits, name the edge in the way, as for new ones.
**Done when** no modelling tool opens a window, with browser tests by mouse, finger and keyboard, and the commands stay the same.

**P40. Sketch in the view, on the face (M, right after P14).** Since 2026-12-15 also: a sketch past the face's outline is hatched and named ("5 mm past the lower edge: this makes a notch"), distances from all four edges, small handle marks with 44 px targets, and a handle that moves the whole outline.
P14 (bb91744) puts sketches on faces, but the sketch itself is still drawn in a window that covers the model, without the face's edges, its
middle or any reference to where the shape lands. Draw directly on the face in the 3D view instead: the face's outline and frame (0, 0, X, Y)
shown, rectangle, circle and outline with handles and typed sizes, snapping to the face's edges and middle (first part of P25), the window gone.
Also from P14: a cut through the whole body that splits it into pieces says so; the lost-face way out tested in the browser.
**Done when** a pocket can be placed 5 mm from two edges of a face by mouse, finger and keyboard without a window, on chromium and ipad.
State 2026-12-15: drawn in the view (`packages/editor/src/face-sketch-view.ts`) with the face's outline, 0, 0, X and Y, handles, typed
sizes and the distances from the face's edges; snapping in `packages/core/src/face-snap.ts` (corner, middle of an edge, middle of the
face, 0, 0, on an edge; a label says which); a split by a cut is reported; the lost-face way out runs in the browser.

**P33. Small ideas from the same reviews (each S, take them along with the task named).**
- With P21: the agent can read what the user has selected, as stable names. Cheapest first slice.
- With P19: "go back to here" is a view state, not saved; a move that breaks a working feature is undone, naming the feature.
- With P24: tasks for agents are judged from the saved file only, including "every parameter +10 % still builds". MCP tools in groups,
  so that the default list is shorter; errors always carry a fix.
- With P28: coupons for pegs as well as holes; the material is part of the profile. With P29: pins are placed per pair of pieces, two at
  least; a first-layer bevel as an export option.
- With P12.0: tap a finished rounding to remove just that edge; prompts that say the next step and can be tapped.
- With P12b: surface through a network of curves and from four boundary curves; extend a surface (P12d); split at creases before meshing.
- With P12a and P31: *For cutting* knows the width of the laser cut.
- With P24: time limit per agent command with a full rollback; face and edge lists for agents filtered by kind, direction, radius and box.
- With P16: an agent's edit counts as done only after it was built and looked at.
- Parameters: check a part at both ends of each parameter's range, as one command on top of the sweep.
- With P26: colours and names of the FreeCAD bodies.

**Considered and left out:** JavaScript as the model (opening a file would run its code; our bounded language is safer for shared
files and schools); a hub for packages that run code; FluidCAD's kernel and feature SDK (OpenCascade, LGPL); a node graph (we have
script, blocks and parameters); a push/pull mesh model (would cost exact bodies and names); steel frames, welding, plate nesting and
milling (InventCraft; not our users); plugins that run code.

**P11. Owner decisions and device work (not for an agent alone).**
- Physical iPad measurement (CONVERGENCE task 1).
- macOS app: `Main.swift` accepts `.igs`/`.iges`, and the generated menus gained entries; none of
  it was built (no native builds). Build and smoke-test when the owner allows.
- BrickWright required status checks (so `--auto` would wait) — BrickWright handoff T11.
- The tools of P12 were tried in an emulated iPad only: try tap, long press, arrow and pencil on a real one.
- UNO case (`examples/uno-r3-lego-case/`): the fit is measured (P28) and entered in base and lid on 2026-12-14. Open: print both parts
  with these values and report how the lid holds, how the case sits on a LEGO plate, whether pins go in from outside, and whether the
  real board, screws and plugs fit. Other printers and materials are not measured.
