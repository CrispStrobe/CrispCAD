# Plan: open tasks (checkpoint 2026-12-15)

This is the entry point for whoever continues. Read this file, then the repo's `AGENTS.md`. It holds only open, scoped
tasks; finished work, commits and measurements are in [HISTORY.md](HISTORY.md) (a finished task keeps its P-number
there). Details per lane are in the topic docs each task links. Background and the BrickWright sync procedure (task 0):
[CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#handoff-state-and-next-tasks-2026-12-08-state-updated-2026-12-09);
document versions: [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md#document-versions).

## State of the chain

| Repo | Current state |
|---|---|
| crispcad-kernel-lab (`~/code/crispcad-kernel-lab`, branch `develop`) | `develop` at 8250cad0f; released kernel `@crispcad/exact-kernel` **0.1.19** (`removeFillets`, `removeFaces`, exact mitred creased-sheet `thicken`); catalog 2,402 CC0 models; ratchets green. |
| CrispCAD (`~/code/CrispCAD`, `main`) | Document version **82** (one constant: `packages/core/src/document-version.ts`). Full vitest (338/338) and full browser pass (1,062 tests) completed on `6c889f35` (HISTORY.md). |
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
| 1 | P1 BrickWright: pin current CrispCAD | PR #2900 open for `89b674b3` (`#2850` merged for `dbdcf899`) |
| 2 | P44 everyday modeling & UX gaps | P44b 3D ruler → P44c 3D text → P44d prismatic mesh→solid → P44e–h (P44a align/distribute done) |
| 3 | P37 printed joints | waiting for test prints |
| 4 | P26b FreeCAD import | kernel-lab `.brep` healer leftovers |
| 5 | P2 BrickWright `main` gates | other sessions own most of it |
| 6 | P20b, P28b, P29b, P38b | need a person or a printer |
| 7 | P41 small follow-ups | P23 USD BRep upstream items only (P27 self-crossing repair done) |
| later | P6, P8, P9, P10; P33 ideas | |
| owner | P11 owner decisions and device work | |

**Not scheduled** (not approved): CrispMesh integration, see [CRISPMESH-INTEGRATION.md](CRISPMESH-INTEGRATION.md).

### In work and waiting

**P1. Sync BrickWright to current CrispCAD (task 0 of CONVERGENCE).** Recurring sync (PR `#2850` merged 2026-12-19 pinning `dbdcf899`; PR `#2900` open 2026-12-19 pinning `fc0a29ea` with move-drag perf, incremental worker transfer, silent non-exact viewport clicks, SDFormat, CoM gizmo, P27 self-crossing repair, and `0.1.19` identity). **Done when** PR `#2900` merges to BrickWright `main` with green CAD jobs. Method and lessons:
[CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#handoff-state-and-next-tasks-2026-12-08-state-updated-2026-12-09).

**P44. Everyday modeling & UX gaps (GUI + CLI + Code).** Scoped in priority order; update `docs/guide/` + `npm run docs:screenshots` as each lands. (P44a Align & Distribute is done — HISTORY.md.)
- **P44b (S, next):** Interactive 3D Measure / Ruler — pick any two points on geometry or the workplane to display a transient 3D dimension line with Euclidean distance and ΔX/ΔY/ΔZ (no history entry), plus `distance` CLI command.
- **P44c (S):** 1-click 3D Text — add extruded 3D text directly from the Shapes library and `add text "<label>"` CLI command reusing the built-in font engine.
- **P44d (M):** Prismatic triangle-mesh → exact solid converter — detect Z-prismatic imported triangle meshes, extract exact 2D outer/hole contours, and convert into an editable sketch + extrusion solid in one Undo step so exact Round, Bevel, and Hollow work on them.
- **P44e (S):** GUI Coons & curve-network surface picker — expose 4-edge Coons patches inside the interactive `surface-edges` tool when 4 closed edges are selected.
- **P44f (M):** Sketch Loft & Sweep in GUI and CLI — loft across 2+ sketches and sweep a sketch profile along a rail curve directly from GUI, CLI, and MCP.
- **P44g (M):** Reusable datum planes (offset & angled) and declarative 3D exact post-ops (`fillet`, `chamfer`, `shell`) on coded bodies.
- **P44h (L):** Live feature-timeline suppression/reordering, variable-radius fillets (upstream kernel), and cross-body master-sketch projection.

**P37. Joints for printed parts: waiting for test prints.** Snap fit, twist lock (with detent), print-in-place hinge, dovetail, finger and half-lap are built
(version 71; `tests/browser/print-joints.spec.ts` passes on `chromium` and `ipad`). The owner prints the coupons and stores the best play (`printer pick <fit> <mm>`). **Done when** each was printed and
measured on the owner's printer. Details and the other open points: [PRINTING.md](PRINTING.md#joints-p37-built-waiting-for-test-prints).

### Follow-ups of finished tasks

**P26b. FreeCAD import: kernel-lab leftovers (S, kernel lab).** CrispCAD-side items (`App::Link`, datum plane offsets & fixed side-face/datum reporting, per-face colour reporting, and STEP-stabilized round-trip for healed `.brep` solids such as `PartDesignExample`'s `Pozidriv-Bit`) are done (HISTORY.md). Remaining kernel-lab item: one window frame refused by the C++ `.brep` reader. **Done when** that window-frame `.brep` gap is fixed or closed in kernel lab. Gaps: [FREECAD-IMPORT.md](FREECAD-IMPORT.md#known-gaps).

**P2. BrickWright `main` passes its browser gates.** Check whether run 49448611039's failure in
`verify-code-board-example-profiles.mjs` is a regression from #2796 and fix it there. **Done when** `main` passes its browser
gates. Known flaky gates: [CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#handoff-state-and-next-tasks-2026-12-08-state-updated-2026-12-09).

**P20b. First steps with a real first-time user (S, needs a person).** **Done when** someone new to CAD finishes guide 1 without
help, and what they stumbled on is fixed or listed.

**P28b, P29b, P38b. Printing, measured (needs the owner's printer).** Coupons of the fits printed; bed-split pins printed on a real
joint; a real weighed and timed print against the estimate. (Profile export/import, best-orientation button and diagonal bed fit by turning are done — HISTORY.md.) **Done when** each measurement is in the profile or HISTORY.md. List: [PRINTING.md](PRINTING.md).

**P41. Small follow-ups (each S, take along).**
- P23: kernel faults still in USD BRep 1.0.2 (elbow with a ball, refused by the P23a guard; non-square rounded corners up to
  0.24 % off; an outline missing its axis by 0.00001 mm fails to revolve): look again at the next USD BRep release. (P27 localized self-crossing repair, 185-part LDraw STL corpus check, and flush-shell merge are done — HISTORY.md.)

### Later

**P6. IGES: remaining coverage.** Real permissively licensed IGES corpus files; open sheets only if the owner wants them. (Conic arcs 104, parametric splines 112/114, repeated 408 linked instances, and the IGES activity chip are done — HISTORY.md.) [IGES-IMPORT.md](IGES-IMPORT.md).

**P8. Remaining audit gaps (GUI vs MCP/CLI).** A review tool (joint ranges are done — HISTORY.md): scope in CONVERGENCE's audit section, then close
what the owner picks (registry command, thin MCP tool, CLI, GUI tool).

**P9. kernelCAD converter: what is not converted.** Deferred exact-feature-born topology connector origins and smaller items (tree-topology `connect`, `part.connector` with numeric `vec3`, canonical face, and named-feature `@kc[owner/face|edge/slot]` / `owner.slot` / `faceLabels` alias topology origins, `mate` poses, closed kinematic mate loops, long shallow arcs, axial helix sweeps with holes, and CrispCAD `CadJoint` mapping are done — HISTORY.md). [KERNELCAD-COVERAGE.md](KERNELCAD-COVERAGE.md#not-converted-yet-planmd-p9).

**P10. Kernel lab: future upstream merges.** Hand-port each new Python-only model to `.kcad.ts`, accept it with the oracle
(`experiments/python-twin-oracle/`), add the `.py` as a twin. **Done when** a merge leaves every catalog model built natively and
the ratchet green.

**P33. Small ideas.** Take each along with the task it names: [PARAMETRIC-CAD-STRATEGY.md](PARAMETRIC-CAD-STRATEGY.md#small-ideas-from-the-reviews-planmd-p33).

### Owner

**P11. Owner decisions and device work (not for an agent alone).**
- Print the P37 coupons and the UNO case ([PRINTING.md](PRINTING.md#the-uno-r3-case)); optionally a weighed print for P38.
- Try the P12d freeform prototype and answer its four questions ([FREEFORM.md](FREEFORM.md#questions-for-the-owner)).
- A real iPad and pencil test of the tool base and P12's tools; physical iPad measurement (CONVERGENCE task 1).
- BrickWright required status checks (so `--auto` would wait): BrickWright handoff T11.
