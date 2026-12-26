# Plan: open tasks (checkpoint 2026-12-26)

This is the entry point for whoever continues. Read this file, then the repo's `AGENTS.md`. It holds only open, scoped
tasks; finished work, commits and measurements are in [HISTORY.md](HISTORY.md) (a finished task keeps its P-number
there). Details per lane are in the topic docs each task links. Background and the BrickWright sync procedure (task 0):
[CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#handoff-state-and-next-tasks-2026-12-08-state-updated-2026-12-09);
document versions: [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md#document-versions).

## State of the chain

| Repo | Current state |
|---|---|
| crispcad-kernel-lab (`~/code/crispcad-kernel-lab`, branch `develop`) | `develop` at `bc774ba5`; released kernel `@crispcad/exact-kernel` **0.1.25** (built from `CrispStrobe/smlibpy@f50fda97`, `offsetFaces`, variable-radius fillets, P26b `.brep` shared-face fix, exact mitred creased-sheet `thicken`); catalog 2,402 CC0 models; ratchets green. |
| CrispCAD (`~/code/CrispCAD`, `main`) | Release **0.2.0** (`560901b8`, document version 109); `main` has document version **110** (one constant: `packages/core/src/document-version.ts`). TestFlight has build 48 (`9040910e`, version 0.2.0, document version 109). Full vitest (338/338) and full browser pass (1,062 tests) completed on `6c889f35` (HISTORY.md). |
| CrispWright (`~/code/local/lite-work`, `main`) | Pins CrispCAD **9040910e** (after release 0.2.0, document version 109, #3023, merged 2026-12-26). It cannot open projects of version 110. |

## Rules for every task

Everything in `AGENTS.md` and in CRISPCAD-CONVERGENCE's handoff rules, in short:
- Work in your own worktree under `~/code/local` (`git worktree add ~/code/local/<name> origin/main`, `npm ci`); remove it
  when pushed. Commit straight to `main` (`git fetch && git rebase origin/main && git push origin HEAD:main`), staging files
  by explicit path. **No AI attribution lines.** No bare `git stash`.
- New saved data → next document version (80, …), gated; a `scripts/verify-brickwright.mjs` case per version; never rename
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
| 1 | P50 finish hidden bodies, views and drawing styles | first, S |
| 2 | P51 the current `main` to TestFlight, the web app and CrispWright | after P50, S |
| 3 | P52 parity: next gaps to Onshape and SketchUp | S to M each |
| 4 | P47 Bambu Lab printers: try it on the A1 | needs the owner's printer |
| 5 | P37 printed joints | waiting for test prints |
| 6 | P2 BrickWright `main` gates | other sessions own most of it |
| 7 | P20b, P28b, P29b, P38b | need a person or a printer |
| 8 | P41 small follow-ups | P23 USD BRep upstream items only |
| later | P6, P9, P10 | |
| owner | P11 owner decisions and device work | |

**Not scheduled** (not approved): CrispMesh integration, see [CRISPMESH-INTEGRATION.md](CRISPMESH-INTEGRATION.md).

### Next

**P50. Hidden bodies, saved views and drawing styles: finish (S).** On `main` since `650cbf30`; code in `packages/editor/src/view-state.ts`, `views-panel.ts`, `viewport.ts` (`applyStyle`, `setHidden`).
- *Seen in screenshots, to fix:* with **Lines only** the edges of bodies that are not selected are nearly invisible on the dark background (outline colour `#172a36` in `viewport.ts`; needs a light one in this style and dark ones in
  light mode; `setSelection` sets the colour too). The panel covers part of the model at 1280 × 720. The icon **Show only this** looks almost like **Fit**. With the longer action bar the two left bars stand side by side at that size.
- *Browser specs, not yet passed:* `views.spec.ts` has never passed (at a load of 70 to 150 it timed out at different clicks, and a page did not load; not run on `ipad`). The same steps with direct clicks on desktop all gave the right state, at a steady frame rate.
  `split-tool.spec.ts:17` (`chromium`: a value stayed empty instead of 86) and `keep-tool.spec.ts:10` (`ipad`: a screenshot timed out) failed once at that load; whether load or this change is the reason is open.
  `keep-tool` and `move-snap` passed on `chromium`, `move-snap` on `ipad`; `view-bars.spec.ts` did not run.
- *To do:* fix the above, `npx tsc -b && npm run -s build`, then `views`, `view-bars`, `keep-tool`, `split-tool` and `move-snap` on `chromium` and `ipad` when the load is below about 20, and the full vitest suite once (only the four files concerned have run).

**Done when** all pass and the screenshots of `views.spec.ts` look right on both.

**P51. Publish the current `main` (S, after P50).** Three independent parts; 0.2.0, build 48 and CrispWright have neither patterns along a line nor P50.
- *TestFlight build 49:* [IPAD.md](IPAD.md#testflight). Build number 48 is used. Sign only with the brickwright keychain, never the login keychain; launch it once in the simulator before uploading. **Done when** the build is `VALID`; submitting for App Review stays with the owner.
- *Web app:* `npm run deploy:pages` ([RELEASING.md](RELEASING.md)).
- *CrispWright:* new SDK by pull request ([sync procedure](CRISPCAD-CONVERGENCE.md#handoff-state-and-next-tasks-2026-12-08-state-updated-2026-12-09)); round trip with `scripts/verify-brickwright.mjs`. Label `ci:browser`, or its CAD browser gates are skipped while everything is green. **Done when** merged and the pin is in the table above.

**P52. Parity: next gaps (S to M each, independent).** Owner's goal: at least what CrispWright, Onshape and SketchUp can do.
- Patterns along a line drawn on a face of a body, and pipes along one (both refuse it today). **Done when** both kernels follow the line and a change of the face, with tests.
- The view does not zoom out to pattern copies that land outside it; the status line says "Drag the arrow…" in tools that have none.
- Saved views do not keep the section plane (SketchUp's scenes do): `CameraState`/`SavedView` in `view-state.ts`, `section-analysis-panel.ts`.
- Compare the tools of the three apps again and list what is still missing here, scoped, before building more.

### In work and waiting

**P47. Bambu Lab printers: try it on the A1.** Sending works from the Mac and iPad apps and the command line (`print`) against a simulated printer; no real printer has been tried. The owner first sends a part without
starting it; nothing is sent to the printer without the owner's clear yes, and the access code goes into a file, not into a chat. Unknown until then: whether the A1 takes the `.gcode.3mf`, lists it on its screen, and starts it over MQTT (`project_file`; newer firmware needs Developer Mode).
**Done when** a part sent from both apps has been printed. Details: [PRINTING.md](PRINTING.md#bambu-lab-printers).

**P37. Joints for printed parts: waiting for test prints.** Snap fit, twist lock (with detent), print-in-place hinge, dovetail, finger and half-lap are built
(version 71; `tests/browser/print-joints.spec.ts` passes on `chromium` and `ipad`). The owner prints the coupons and stores the best play (`printer pick <fit> <mm>`). **Done when** each was printed and
measured on the owner's printer. Details and the other open points: [PRINTING.md](PRINTING.md#joints-p37-built-waiting-for-test-prints).

### Follow-ups of finished tasks

**P2. BrickWright `main` passes its browser gates.** Check whether run 49448611039's failure in
`verify-code-board-example-profiles.mjs` is a regression from #2796 and fix it there. **Done when** `main` passes its browser
gates. Since 2026-12-23 nearly every `main` run was cancelled a minute or two after the next merge, although the workflow says active main runs should finish (cause unknown), so the live sites may lag behind:
check whether run 51983368768 (`6251542c3e`, has the soft-shadow fix) completed and what Vercel and Pages serve. Known flaky gates: [CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#handoff-state-and-next-tasks-2026-12-08-state-updated-2026-12-09).

**P20b. First steps with a real first-time user (S, needs a person).** **Done when** someone new to CAD finishes guide 1 without
help, and what they stumbled on is fixed or listed.

**P28b, P29b, P38b. Printing, measured (needs the owner's printer).** Coupons of the fits printed; bed-split pins printed on a real
joint; a real weighed and timed print against the estimate. **Done when** each measurement is in the profile or HISTORY.md. List: [PRINTING.md](PRINTING.md).

**P41. Small follow-ups (each S, take along).**
- P23: kernel faults still in USD BRep 1.0.2 (elbow with a ball, refused by the P23a guard; non-square rounded corners up to
  0.24 % off): look again at the next USD BRep release.

### Later

**P6. IGES: remaining coverage.** Real permissively licensed IGES corpus files; open sheets only if the owner wants them. [IGES-IMPORT.md](IGES-IMPORT.md).

**P9. kernelCAD converter: what is not converted.** Smaller edge cases only (smooth lofts with point ends or sections out of order, modelled threads — only when a user's model needs them). [KERNELCAD-COVERAGE.md](KERNELCAD-COVERAGE.md#not-converted-yet-planmd-p9).

**P10. Kernel lab: future upstream merges.** Hand-port each new Python-only model to `.kcad.ts`, accept it with the oracle
(`experiments/python-twin-oracle/`), add the `.py` as a twin. **Done when** a merge leaves every catalog model built natively and
the ratchet green.

### Owner

**P11. Owner decisions and device work (not for an agent alone).**
- Print the P37 coupons and the UNO case ([PRINTING.md](PRINTING.md#the-uno-r3-case)); optionally a weighed print for P38.
- Whether to cut release 0.2.1 (recommended after P47), and whether CrispWright's CrispBASIC `production` job gets 40 instead of 30 minutes.
- Is build 48 smooth on the real iPad? Splitting a face, domes and seams have not been tried by finger either.
- The installed Mac app is build 43, older than `main`.
- Try the P12d freeform prototype and answer its four questions ([FREEFORM.md](FREEFORM.md#questions-for-the-owner)).
- A real iPad and pencil test of the tool base and P12's tools; physical iPad measurement (CONVERGENCE task 1).
- BrickWright required status checks (so `--auto` would wait): BrickWright handoff T11.
