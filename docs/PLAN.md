# Plan: where CrispCAD stands and what to do next (checkpoint 2026-12-11)

This is the entry point for whoever continues. Read this file, then the repo's `AGENTS.md`. The
long history and the reasons behind earlier decisions are in
[CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md) (its "Handoff: state and next tasks" section
of 2026-12-08 explains the recurring BrickWright sync, task 0, in full); the document versions
are in [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md#document-versions).

## State of the chain

| Repo | State at this checkpoint |
|---|---|
| crispcad-kernel-lab (`~/code/crispcad-kernel-lab`, default branch `develop`) | `develop` at 2214c81be. kernelCAD upstream merged up to 8155f8ff1 (c847a2212, which the model library bundles). The quality and cycle ratchets are green. Catalog: 2,402 CC0 models in 50 kits, all built natively; 74 upstream build123d `.py` files kept as **Python twins** next to our `.kcad.ts` and used as an oracle (`experiments/python-twin-oracle/`, `catalog/python-twins.json`). Exact kernel `@crispcad/exact-kernel` 0.1.13 is the released one. |
| CrispCAD (`~/code/brickwright-cad`, `main`) | `main` at 344fd00 or later. Document version **55** (ordinate and baseline dimension sets). See "What landed" below. |
| BrickWright (`~/code/local/lite-work`, `main`) | `main` pins CrispCAD **3d2cc5f** (PR #2663, merge e04fd2d38, 2026-12-11). It does **not** yet have 52b25b0 (sweep/diff), 7bf2424 (dimension sets) or 344fd00 (`.lyl` import): task P1. BrickWright's own integration handoff is `docs/HANDOFF-2026-12-11-MAIN-GREEN.md` (PR #2665) in that repo. |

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

## Tasks (in order of priority)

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
Brings sweep/diff (52b25b0), dimension sets (7bf2424, version 55), `.lyl` import (344fd00) and whatever lands later. Branch
`chore/cad-sdk-<sha>` from BrickWright `main`, one PR. Lessons from #2663:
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

**P2. Confirm BrickWright `main` after #2663.** (BrickWright's handoff lists it as T9.)
#2663 merged before its last CI run finished. Check main's Build after e04fd2d38: unit shard 4/8
(`test/cad-browser-fixtures.test.mjs`) must pass; the `light3` GIF-costume test failure seen on
the PR must be shown to be unrelated to CAD (does it fail on main without the pin?). **Done when**
both are confirmed, or a fix-forward PR is merged.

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
Not yet scoped in detail: a review tool, attaching MCP/CLI to a live GUI session, joint ranges,
flat-pattern DXF export for sheet metal. Scope each in CONVERGENCE's audit section first (what
exists on which side), then close it with the pattern used there: one registry command, a thin
MCP tool, the CLI, a dialog. **Done when** each has a scoped entry, and the ones the owner picks
are closed.

**P9. kernelCAD converter: features the catalog doesn't use.**
Fillets, chamfers, shells and drafts convert since 2026-12-14 ([coverage](KERNELCAD-COVERAGE.md)). `draft` is an exact feature
of document version 60 with a command; its interface comes with the shared tool base (P12, step 0). Open: features on labelled
faces (hole walls and rims, about 20 scripts), finer sampling of long shallow arcs, `connect` of assembly parts; sweeps along rails other than a
Z helix; smooth lofts with point ends or sections out of order; axial helix sweeps of profiles with holes. Only when a user model needs
them. **Done when** each has a test against the lab's native build.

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
- **0. Shared tool base in the editor** (binding rules: [UX-MODELLING-TOOLS.md](UX-MODELLING-TOOLS.md)): selection bar, handle with
  number, side panel or bottom sheet, preview, error with a fix. Fillet, chamfer and shell move onto it; no modal window.
- **a. Sheet metal, basics.** Base plate from a sketch, flanges, folds at a line, cut-outs, K-factor; flat pattern with
  bend lines as DXF, bent part as STEP. Editable features with undo; command, MCP/CLI, dialog, converter
  (`sheetMetal().bend()`). The existing `check sheet-metal` runs on the result. **Done when** flat lengths match the
  formula within 1e-6 mm, and cut-outs stay on their flange when a bend changes.
- **b. Surfaces, basics.** Surface through points, between curves, filled boundary; thicken, join, cut a solid with one.
  Open sheets are a kind of their own: never exported or printed as solids. **Done when** a thickened and a stitched
  closed body pass the watertight check and STEP round trip.
- **c. Sheet metal, complete.** Corner and bend reliefs, hems, bend table on the drawing sheet, bends of imported parts.
- **d. Freeform modelling.** Control points dragged in 3D (mouse, touch, pencil) with live preview, symmetry, G1/G2
  transitions, curvature display. Several weeks; write the interaction design into docs first and ship in slices.
New saved data: one gated document version per step. Solidcraft has sheet metal too: its UI and look stay excluded.

**P11. Owner decisions and device work (not for an agent alone).**
- Physical iPad measurement (CONVERGENCE task 1).
- macOS app: `Main.swift` accepts `.igs`/`.iges`, and the generated menus gained entries; none of
  it was built (no native builds). Build and smoke-test when the owner allows.
- BrickWright required status checks (so `--auto` would wait) — BrickWright handoff T11.
