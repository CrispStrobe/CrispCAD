# Plan: open tasks (checkpoint 2026-12-15)

This is the entry point for whoever continues. Read this file, then the repo's `AGENTS.md`. It holds only open, scoped
tasks; finished work, commits and measurements are in [HISTORY.md](HISTORY.md) (a finished task keeps its P-number
there). Details per lane are in the topic docs each task links. Background and the BrickWright sync procedure (task 0):
[CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#handoff-state-and-next-tasks-2026-12-08-state-updated-2026-12-09);
document versions: [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md#document-versions).

## State of the chain

| Repo | Current state |
|---|---|
| crispcad-kernel-lab (`~/code/crispcad-kernel-lab`, branch `develop`) | `develop` at `15eaf822`; released kernel `@crispcad/exact-kernel` **0.1.21** (built from `CrispStrobe/smlibpy@f50fda97`, variable-radius fillets, P26b `.brep` shared-face fix, exact mitred creased-sheet `thicken`); catalog 2,402 CC0 models; ratchets green. |
| CrispCAD (`~/code/CrispCAD`, `main`) | Document version **85** (one constant: `packages/core/src/document-version.ts`). Full vitest (338/338) and full browser pass (1,062 tests) completed on `6c889f35` (HISTORY.md). |
| BrickWright (`~/code/local/lite-work`, `main`) | Pins CrispCAD **dbdcf899** (#2850, merged 2026-12-19; includes doc versions 75–80, kernel 0.1.19, P42 built-in & lazy Kiri:Moto slicer, P9 closed kinematic mate loops, and P43a–P43e MBD preprocessor workflow). |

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
| 1 | P45 feature-parity wave | P45a live 3D section analysis (in progress); P45b–k direct modeling, 2D sketch tools, exact sweep/loft, threads/helix, rib, emboss, 3D sketch, PBR/materials, bottom timeline, assembly BOM/interference |
| 2 | P1 BrickWright: pin current CrispCAD | PR #2900 open at `cb74b25431` for `5b8bd75a` (v85 + `0.1.21` P26b + P33 crease-split) |
| 3 | P37 printed joints | waiting for test prints |
| 4 | P2 BrickWright `main` gates | other sessions own most of it |
| 5 | P20b, P28b, P29b, P38b | need a person or a printer |
| 6 | P41 small follow-ups | P23 USD BRep upstream items only |
| later | P6, P9, P10 | |
| owner | P11 owner decisions and device work | |

**Not scheduled** (not approved): CrispMesh integration, see [CRISPMESH-INTEGRATION.md](CRISPMESH-INTEGRATION.md).

### In work and waiting

**P45. Feature-parity wave (direct modeling, 2D sketching, exact B-rep features, surfaces & UX).** Scoped in priority / ROI order (GUI + CLI + Code where applicable; update `docs/guide/` as each lands):
- **P45a (S, in progress):** Live 3D viewport section analysis (interactive clipping plane along X/Y/Z or picked face normal, offset slider, flip, translucent plane helper, zero history entry).
- **P45b (S):** Direct face modeling — GUI & CLI **Defeature / Delete Face** (`removeFillets` / `removeFaces`) and **Push-Pull / Offset Face** via `CrispStrobe/smlibpy` + `@crispcad/exact-kernel`.
- **P45c (S):** Direct manipulation speedups — **Smart Duplicate (`⌘D`)** repeating the last transform delta, **1-click temporary workplane on any face**, and live on-canvas dimension pill while dragging/resizing.
- **P45d (M):** Interactive 2D sketch modification tools — in-sketch **2D Offset**, **2D Corner Fillet & Chamfer**, **Trim / Extend**, **Mirror**, **Linear & Circular Sketch Patterns**, and **Slot / Regular Polygon** primitives.
- **P45e (M):** Exact B-rep **Path Sweep / Pipe** and **Guide-Rail / Tangent Loft** via `CrispStrobe/smlibpy` + `@crispcad/exact-kernel`.
- **P45f (M):** Physical modelled **Screw Threads** (ISO/metric/custom with printable clearance) and **3D Helix / Coil** generator.
- **P45g (S):** **Rib / Web / Gusset** feature (auto-extruding open sketch lines to enclosing body walls with thickness and draft).
- **P45h (M):** **Emboss / Deboss** on curved faces (wrapping 2D sketches or 3D text onto cylinders, cones, and curved surfaces).
- **P45i (M):** **3D Sketching** (3D polylines, splines, and curves projected onto faces/surfaces).
- **P45j (M):** **Per-Face Appearance & PBR Material Presets** (roughness/metalness presets + studio lighting/ambient occlusion) and **Boolean `Keep Tool` / `Split Body by Body`**.
- **P45k (M):** **Visual Bottom Feature Timeline Bar** (horizontal icon bar with drag-to-reorder and drag rollback scrubber) and **Assembly Interference Heat-Map / CSV-MD BOM Export / Animated Exploded & Mate Playback**.

**P1. Sync BrickWright to current CrispCAD (task 0 of CONVERGENCE).** Recurring sync (PR `#2900` open at `cb74b25431` pinning `5b8bd75a` / v85 with green CAD gates). **Done when** PR `#2900` merges to BrickWright `main` with green CAD jobs. Method and lessons:
[CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#handoff-state-and-next-tasks-2026-12-08-state-updated-2026-12-09).

**P37. Joints for printed parts: waiting for test prints.** Snap fit, twist lock (with detent), print-in-place hinge, dovetail, finger and half-lap are built
(version 71; `tests/browser/print-joints.spec.ts` passes on `chromium` and `ipad`). The owner prints the coupons and stores the best play (`printer pick <fit> <mm>`). **Done when** each was printed and
measured on the owner's printer. Details and the other open points: [PRINTING.md](PRINTING.md#joints-p37-built-waiting-for-test-prints).

### Follow-ups of finished tasks

**P2. BrickWright `main` passes its browser gates.** Check whether run 49448611039's failure in
`verify-code-board-example-profiles.mjs` is a regression from #2796 and fix it there. **Done when** `main` passes its browser
gates. Known flaky gates: [CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#handoff-state-and-next-tasks-2026-12-08-state-updated-2026-12-09).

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
- Try the P12d freeform prototype and answer its four questions ([FREEFORM.md](FREEFORM.md#questions-for-the-owner)).
- A real iPad and pencil test of the tool base and P12's tools; physical iPad measurement (CONVERGENCE task 1).
- BrickWright required status checks (so `--auto` would wait): BrickWright handoff T11.
