# CrispCAD convergence roadmap

**Continuing this work? Start at [Handoff: state and next tasks (2026-12-08)](#handoff-state-and-next-tasks-2026-12-08).**

Started 2026-11-24. This plan brings together two lines of work:

1. **One command layer** in this repository. The terminal, the code workspace and
   replayable session commands landed in PR #78
   (see [TERMINAL-WORKSPACE.md](TERMINAL-WORKSPACE.md)).
2. **An exact kernel without OpenCASCADE.** The CrispCAD kernel lab
   ([`CrispStrobe/crispcad-kernel-lab`](https://github.com/CrispStrobe/crispcad-kernel-lab),
   a fork of kernelCAD-web; renamed from `kernelCAD-web` on 2026-11-24) built a native SMLib kernel
   (`smlib-native`, via `@classcad/smlibwasm`). It builds 2,344 of 2,402 catalog
   models with OpenCASCADE blocked (see its `docs/kernels.md`).

The product is **CrispCAD**: this repository, renamed from Brickwright CAD on
2026-11-24. The kernelCAD fork stays a separate MIT repository, used as the
**kernel lab** where kernel coverage is measured against its 2,402-model
catalog. CrispCAD consumes its kernel package, not its application. This keeps the
decision in [KERNELCAD-REVIEW.md](KERNELCAD-REVIEW.md#fork-recommendation-defer)
and step 4 of [PARAMETRIC-CAD-STRATEGY.md](PARAMETRIC-CAD-STRATEGY.md#delivery-order-and-acceptance).

## Dependency chain

```
crispcad-kernel-lab ──(exact-kernel package, MIT + Apache-2.0 only)──▶ CrispCAD
CrispCAD ──(packaged CAD SDK, @brickwright/cad-*)──▶ BrickWright (`CrispStrobe/brickwright`, formerly brickwright-lite)
```

- **The lab owns the exact kernel.** The OpenCASCADE-free SMLib kernel and its
  `ExactKernel` interface live in the lab as a standalone package. The lab qualifies
  it against its catalog and its own OpenCASCADE reference path. The package's
  dependency closure is only `@classcad/smlibwasm`, prebundled with the OFL Lato
  font aliased to an empty module, so every shipped file is MIT or Apache-2.0.
  A licence test in the lab enforces this.
- **CrispCAD pins a released build.** It depends on a release tarball attached to
  a tagged lab release, pinned by version and lockfile integrity. It never
  depends on the lab's application or on `replicad-opencascadejs`.
- **BrickWright consumes CrispCAD's SDK as before**
  (`npm run build:brickwright-sdk`, `scripts/sync-cad-sdk.mjs`; see
  [INTEGRATION.md](INTEGRATION.md#keeping-standalone-and-brickwright-synchronized)).
  The exact kernel reaches BrickWright only through CrispCAD, once CrispCAD ships it.

## Architecture

```
        terminal · code workspace · command palette · MCP · CLI
                              │
                 one command registry (packages/core)
           canonical records at the session commit boundary
                              │
          ┌───────────────────┴────────────────────┐
   Manifold (default)                   SMLib exact backend (optional)
   mesh solids: display, physics,       B-rep: STEP export, exact fillet,
   printing, interference               chamfer, shell, analytic measures
```

- **Manifold stays the default.** The exact backend is opt-in, and each feature
  enters the product only after passing its acceptance gate.
- **No silent fallback.** A feature the exact backend cannot build gives an
  explicit "unsupported" diagnostic. Both codebases already follow this rule.
- **Replay depends on the kernel.** A recorded command that relied on exact
  geometry stores the kernel that built it. Replay rejects the command if the
  kernel changed, using the same precondition checks that #78 introduced.

## Phases

### Phase 0: land the terminal, clean up branches. **Done 2026-11-24**

- Merged #78 (`ba5ca67`) after qualifying it in browsers: all 20 browser cases
  pass in Chromium and iPad WebKit. Two test-only fixes made the specs work
  regardless of layout.
- Closed #79 as superseded. Its unique design notes are in
  [TERMINAL-WORKSPACE.md](TERMINAL-WORKSPACE.md#design-notes-from-pr-79).
- Deleted the merged or superseded branches. Their commits are kept as tags:
  `archive/cad-command-terminal`, `archive/atlas-forklift-20261116`,
  `archive/cad-sim-optimization-20261116`.
- Renamed the product to CrispCAD. Identifiers that existing data depends on
  were deliberately kept (see the README).
- Repository made public after secret scans of the full history (gitleaks,
  trufflehog and pattern greps; every hit was a false positive) and a review of
  library and vendored licences.
- Still open: 18 unit tests were already failing on `main` before #78. They are
  tolerance misses (about 8.7e-9 against a 5e-9 limit) and timeouts in heavy
  rover, physics and library tests. #78 adds no failures.

### Phase 1: finish the kernel in the lab. **Done 2026-11-25**

Results, on lab branch `ccr-f42f1bfe-3ekdio` (head `c4bea5b93`):

- **Catalog coverage:** **2,391/2,402 (99.5%)** build natively with
  OpenCASCADE blocked, up from 2,344. The reproducible harness is
  `experiments/kernel-qualification/catalogCoverage.ts`. 11 models still fail:
  - 3 sweeps along curved rails;
  - 2 holes on side faces;
  - 1 sketch with several loops;
  - 1 loft with sections off the XY plane;
  - 4 SMLib extrude errors.

  **Update, lab release `exact-kernel-v0.1.1` (2026-11-25): 2,402/2,402.** All 11 build
  now (side-face holes, multi-loop sketches, YZ/XZ and apex lofts, helical sweeps,
  self-touching outlines). The harness also writes per-model volume, area and exact box
  (`experiments/kernel-qualification/results-catalog-native-volumes.json` in the lab) in
  the cross-check's `--native` format. Still refused natively, with an explicit error:
  `'smooth'` sweeps, smooth lofts to a point, rotated loft sections, twisted or tapered
  extrusions, countersinks.
- **Native mates:** these work, reusing the solver, which does not depend on the
  kernel. On all 35 mated catalog models (594 parts), placements are identical
  to OpenCASCADE's and volumes agree to within 8.7e-6. Still needing
  OpenCASCADE:
  - connectors placed by face or edge queries;
  - `solvedModel(poses)` assemblies.

  No catalog model uses either.
- **Upstream `develop`:** merged (31 commits).
- **Test suite:** typecheck, lint, ratchets and the licence audit pass. The fork
  introduced two regressions, both now fixed. A clean full-suite count was
  impossible on the shared machine (load average 130–320). Failures were
  compared file by file against upstream instead, and the remaining
  differences are timeouts and environment problems.

Original scope:


Done in the kernel lab, on branch `ccr-f42f1bfe-3ekdio`:

1. Run the full test suite on the branch and compare it with upstream's
   baseline (10,276 pass, 34 fail).
2. Re-measure native catalog coverage now that negative box dimensions are
   accepted.
3. Merge upstream `develop`, which is 24 commits ahead (merge, never rebase).
4. Native mates: 34 of the 58 failing models use them.

Exit criterion: the suite has no new failures against the upstream baseline,
and the coverage numbers in `docs/kernels.md` are measured.

### Phase 2: exact backend experiment in CrispCAD. **Qualified in Node 2026-11-24; in the product (opt-in) 2026-11-25**

Results (details in [experiments/exact-kernel/README.md](../experiments/exact-kernel/README.md)):

- **Reference parts:** 27/27 within 1e-6. Worst relative errors are 1.4e-15 on
  volume and 1.2e-11 on area; bounding boxes are within 3.2e-13 mm.
- **Fillet, chamfer and shell:** within 1e-8 of the closed forms.
- **STEP read back by SMLib:** 27/27 exact.
- **STEP read back by our own `step-tessellator.wasm` importer:**
  - 26/27 parts. Flat-faced parts come back identical; curved parts are within
    6.4e-3 on volume.
  - It cannot mesh a full torus. That is an importer gap: SMLib reads the same
    file exactly.
- **Malformed input:** rejected before the kernel runs. Failures inside the
  kernel come back as clean errors.
- **Speed and memory (Node):**
  - build: 0.85 s CPU for all 27 parts;
  - mesh: 2.2 s CPU for all 27 parts;
  - WASM memory peaks at 92 MiB.
  - Meshing a face with many holes grows roughly with the square of the hole
    count: 3.8 s for a plate with 48 holes (display meshes avoid it since 2026-11-26, see below).
- **Not supported yet** (each raises an explicit error):
  - minkowski, text, twisted or tapered extrusion;
  - most hulls;
  - circles with fewer than 16 segments;
  - large tessellated constructors.

Remaining work for this phase:

- ~~product entry (iPad WebKit measurements, the geometry worker, cancellation)~~:
  **done 2026-11-25**, see [Phase 3](#phase-3-one-command-vocabulary) steps 1–2;
- the importer's torus gap;
- ~~faster meshing of faces with many holes~~: **done 2026-11-26** (rounded and bevelled rims:
  [Phase 5.3](#phase-5-the-exact-kernel-as-a-modeling-path), 2026-11-27). Exact features' display
  meshes are the exact kernel's tessellation, so it mattered after all. SMLib's mesher is
  superlinear in the loops of one planar face (0.85 s CPU for one face with 51 loops, 6.9 s with
  201). A body with a planar face of 8 or more loops is now meshed face by face
  (`packages/exact/src/face-mesh.ts`): SMLib meshes the curved faces one by one, plain hole walls
  become bands, and planar faces are triangulated in JavaScript from the same boundary points,
  with a fallback to SMLib if anything does not close. Display of a plate with 200 holes: 0.39 s
  CPU instead of 9.8 s; shelled, 0.90 s instead of 15.8 s; with 50 holes, shelled, 0.23 s instead
  of 1.8 s. Filleted hole rims stay bound by the kernel: rounding 200 of them takes 21 s and grows
  linear memory to 1 GiB (display 14.6 s instead of 23.3 s). Details
  and the full table: [experiments/exact-kernel](../experiments/exact-kernel/README.md#faces-with-many-holes-2026-11-26);
- iPad WebKit measurements for fillet, chamfer, shell, memory and the main thread: **done
  2026-11-26 on Playwright WebKit (iPad Pro 11 profile); a physical iPad is still unmeasured.**
  WebKit 26.5 on a shared Apple M1:
  - first use (fetch and compile 9.4 MB, then `measure exact` of a box): load 146–173 ms in the
    worker; in the editor, the first fillet took 1.17 s wall (load 390 ms, kernel 325 ms);
  - kernel time per display mesh, cold / warm: fillet r 2 of a 20×30×10 box 291 / 161 ms,
    chamfer 35 / 18 ms, shell 188 / 27 ms; chamfer on a plate with 48 holes 1.1 / 1.0 s; fillet
    of that plate's 48 hole rims 4.3 s (110 948 triangles);
  - memory: linear memory stays at its 64 MiB reservation for all of these;
    `measureUserAgentSpecificMemory` does not exist in WebKit (Chromium, cross-origin isolated:
    142 MiB for page and worker after the run);
  - main thread: with the kernel in the worker, the longest main-thread gap during any request is
    9–22 ms (in the editor 53–66 ms, including the scene update). The same requests on the main
    thread block it for their whole duration: 241 ms for the fillet, 1.06 s for the 48-hole
    chamfer, 4.2 s for the rim fillet (Chromium reports each as one Long Task of that length).
  Raw data and method: [experiments/exact-kernel](../experiments/exact-kernel/README.md#browser-features-memory-and-the-main-thread-2026-11-26).
  Not measured: iOS's slower WebAssembly compile, its per-tab memory limit and cold load over a
  real network (the 1 GiB rim-fillet case above turned out to be SMLib's whole-body mesh, which
  the product no longer uses for it; see the next item);
- heavy jobs on iPad (limits, memory ceiling, recycling, Cancel): **done 2026-11-26**, see
  [Heavy exact jobs on iPad](#heavy-exact-jobs-on-ipad-2026-11-26) below;
- the geometry worker for every exact request: **done** (2026-11-25, extended 2026-11-26). Feature
  recompute, STEP export and exact measures all run in the lazily created exact worker through
  one `runExactRequest` (shared with the MCP exact thread). Hosts that cannot start a worker can
  pass `exactFallback` (for example `createInThreadExactHost()`), which runs on the calling thread
  with the blocking measured above.

#### Heavy exact jobs on iPad (2026-11-26)

Goal: a heavy exact job either finishes within sane limits or is refused or stopped with a clear,
translated message; the editor never crashes and the model and its history are never harmed.
Measurements: [experiments/exact-kernel](../experiments/exact-kernel/README.md#heavy-jobs-limits-memory-ceiling-and-recycling-2026-11-26).

What the measurements changed:

- **Memory is no longer the problem for the measured jobs.** On the product path (face-wise
  display mesh; in the browser editor smlibwasm has no probe worker, because the page is not
  cross-origin isolated) the 200-hole rim fillet, chamfer and shell end at 64–111 MiB of
  WebAssembly memory. The 1 GiB measured earlier was SMLib's whole-body mesh of the result, which
  the product uses only as a fallback.
- **Time is.** The 200-hole rim fillet takes about 74 s CPU end to end on the loaded M1 (roughly
  35 s unloaded), the shell about 39 s; both grow faster than linearly. Fillet and chamfer of
  natively built bodies have no kernel deadline at all, and the kernel's guard (`shell`
  only, and only part of it) is not a reliable stop: in an ordinary Web Worker SMLib checks it
  only inside long intersection loops. Since kernel 0.1.6 CrispCAD sets it (`guardSeconds`, half
  the request budget), but the editor's own budget is what ends a slow job.
- **A straight edge costs about a quarter of a curved one** (fillet and display of 100 straight
  edges 6.4 s CPU, of 100 hole rims 27 s; 400 straight edges 37 s).
- **The kernel's shell guard is wall-clock.** Under heavy load, shells of a 50-tooth prism failed
  with "did not finish within 20 s" after 2.5 s of CPU; the kernel stayed usable. On a slow iPad
  the same can happen to shells that would finish; the editor now says so in a translated message
  ("stopped this step at its own 20 s limit… The model was not changed").

Design (`packages/exact/src/limits.ts`, `feature-cost.ts`;
`packages/editor/src/geometry-client.ts`, `geometry.worker.ts`, `exact-activity.ts`):

1. **Pre-flight.** Before the kernel runs a fillet, chamfer or shell (also when STEP export or a
   measure rebuilds one), the source solid's selected edges are counted, a curved edge as four
   straight ones, or for shell its faces. Over the host's limit the job is refused with a
   translated message that names the counts and the limit; the kernel never starts.
2. **Memory ceiling.** The exact worker loads the kernel with `maxMemoryBytes` from the limits
   (`exactKernelOptions`; smlibwasm's memory starts at 64 MiB and may grow to 4 GiB, and since
   kernel 0.1.6 the kernel holds the ceiling at instantiation without changing the module's
   bytes; until then CrispCAD rewrote the memory maximum in the bytes). Past the ceiling SMLib
   reports `SM_ERR_OUT_OF_MEMORY` cleanly (`bad_alloc` is caught, measured), and the editor says
   the kernel ran out of memory for this job. The ceiling is set once per worker, so recycling
   (3.) is still how memory returns to its baseline.
3. **Recycling.** After a job that left the kernel's memory above `recycleAboveBytes`, and after
   any memory exhaustion or WebAssembly trap, the client ends the exact worker (its memory goes
   back to the page) and starts a new one lazily on the next request; requests queued behind a
   broken kernel are rerun in the new worker.
4. **Time.** The request budget comes from the limits (60 s tablet, 120 s desktop); then the
   worker is terminated, since the kernel cannot be interrupted mid-call, and the message says
   the model was not changed. The kernel's own guard for shell-like steps is loaded as half that
   budget (`guardSeconds`, 30 s / 60 s), so where it takes, the kernel answers first with a
   translated "stopped this step at its own … s limit"; it is a courtesy, not the stop.
5. **UI.** The status bar shows the running exact job, its elapsed seconds and a Cancel button
   for every exact request (terminal, recompute, measure, STEP export); the Fillet, chamfer, shell
   dialog, which is modal, has its own Cancel and elapsed time. Cancel terminates the exact
   worker. That is safe: exact output is committed only after the kernel answered and the model's
   revision is unchanged, so a cancelled, refused, failed or timed-out job leaves the model and its
   history as they were. An exact feature whose recompute did not finish stays stale, and the
   viewport keeps showing the previous geometry with the stale message.

Thresholds (`EXACT_LIMITS_TABLET` is the default for every host that passes nothing; the
standalone app uses `EXACT_LIMITS_DESKTOP` in the macOS app and on computers without touch):

| Limit | Tablet | Desktop | Evidence |
| --- | ---: | ---: | --- |
| Fillet/chamfer edges (curved × 4) | 400 (≈ 100 hole rims) | 1000 | 100 rims: 27 s CPU loaded, ≈ 14 s unloaded, fillet and display. 200 rims (804) refused on tablet. A box filleted on every edge is 12, a plate with 25 holes 104. |
| Shell faces | 160 | 500 | 156 faces: 25 s CPU loaded; 206 faces (200 holes) refused on tablet. |
| Memory ceiling | 512 MiB | 2 GiB | Heaviest measured product job 111 MiB; iPad tabs die at roughly 1–1.5 GB for the whole page. |
| Recycle above | 192 MiB | 512 MiB | Normal jobs stay at the 64 MiB starting memory, so they never recycle. |
| Request budget | 60 s | 120 s | Includes the first load (0.1–0.4 s measured). |

Before and after, the 200-hole plate. Node: product path, loaded M1. Browser: the editor on the
exact-check page in Chromium with the iPad profile, load average 90–150
([`results/browser-guards-ipad.json`](../experiments/exact-kernel/results/browser-guards-ipad.json)):

| Job | Before (no limits) | After, tablet limits |
| --- | --- | --- |
| Rim fillet | Node 74 s CPU; browser: kernel run 90.7 s, 111 MiB, 461 764-triangle display (with SMLib's whole-body mesh it reached 1 GiB in Node) | refused before the kernel runs: "Rounding 204 edges (200 of them curved)…"; 13.4 s wall in the browser, almost all of it loading the kernel and lowering the 200 cylinders; longest main-thread gap 236 ms |
| Shell, open top | Node, extruded plate: 35 s; Node, the same plate from CAD Script: stopped by the kernel's 20 s guard after 40 s wall; browser: no answer within 15 min (nothing stopped it with `exact-limits=none`) | refused: "Shelling a body with 206 faces…", 11.0 s wall |
| Any job needing more memory than the ceiling | grows until the job ends (or the tab dies) | fails with "ran out of memory", worker ended, model unchanged. Browser: the 100-hole shell (92 MiB unlimited) under a 70 MiB ceiling failed so after 19.7 s, the exact worker was gone, and the next `measure exact` ran in a fresh one (load 202 ms, 64 MiB) |

Accepted on tablet, in the browser: a 25-hole rim fillet (run 6.2 s, 64 MiB) and a 100-hole shell
(run 26.7 s, 92 MiB) built normally. The longest main-thread gaps there (5.8–7.2 s) are the
viewport rebuilding the result with software WebGL on the loaded machine, not the kernel, which
runs in its worker. The unanswered browser shell is why the request budget matters: in the browser
the kernel's own guard did not end it, and only terminating the worker does.

**A physical iPad is still unmeasured.** Every number here is from an Apple M1 (Node, Chromium
with the iPad profile, and the WebKit figures above). Recipe for the owner, on a real iPad:

1. On the Mac: `npm ci && npm run build && npx vite preview --host 0.0.0.0 --port 4317`, and note
   the Mac's LAN address (System Settings › Wi-Fi › Details). Mac and iPad on the same network.
2. On the iPad, in Safari: `http://<mac-address>:4317/exact-check.html?holes=200`. The page
   mounts the editor on a 200-hole plate in memory only (nothing is saved; the stored project is
   untouched) and shows the limits in force and a heartbeat with the longest main-thread stall.
3. With the default (tablet) limits, run the listed terminal commands (`fillet 0.5 Plate --face +z`,
   `shell 0.5 Plate --open +z`). Expected: both refused within seconds.
4. Then `…/exact-check.html?holes=100` (accepted on tablet): run the fillet and note the terminal's
   `run … ms · WASM memory … MiB` line and the wall time.
5. Then `…/exact-check.html?holes=200&exact-limits=none`: run the fillet, then reload and run the
   shell. Note the times and memory, whether the tab survived (a reload or "A problem repeatedly
   occurred" means Safari killed it), and the longest stall. Use the status bar's Cancel once to
   check that the editor stays usable.
6. Optional: `&memory-mib=80` with `chamfer 0.5 Plate --face +z` on 200 holes shows the memory
   ceiling ending a job ("ran out of memory").

The same page runs in the Chromium `ipad` project: `EXACT_BENCH=1 npx playwright test
tests/browser/exact-kernel-bench.spec.ts --project ipad -g heavy`.

Original scope of the phase:

Lives in `experiments/exact-kernel/` with its own `package.json`. It is not a
runtime dependency.

- A narrow `ExactKernel` interface:
  - primitives, profile extrude and revolve;
  - booleans and transforms;
  - fillet, chamfer and shell;
  - volume, area and bounding box;
  - tessellation and STEP export.
- An SMLib implementation that reuses the lab's `nativeLowerer.ts` logic, with
  its MIT headers kept.
- A lowering from our own CAD Script feature output for the subset that maps
  cleanly. Everything else is an explicit "unsupported" error.
- Acceptance gate:
  - the 27 reference parts at 1e-6 relative error;
  - STEP export reopened with our own `tools/step-wasm` importer, with volume
    and bounding box compared;
  - malformed input rejected cleanly;
  - Node timing and WASM memory measured.

Product entry additionally needs:

- iPad WebKit memory and latency measurements;
- running in the geometry worker;
- consuming the kernel as the lab's package instead of the experiment's copy
  (Phase 2b, done 2026-11-25).

### Phase 2b: move the exact kernel into the lab as a package. **Done 2026-11-25**

Release: [`exact-kernel-v0.1.17`](https://github.com/CrispStrobe/crispcad-kernel-lab/releases/tag/exact-kernel-v0.1.17)
of the kernel lab, tarball `crispcad-exact-kernel-0.1.17.tgz`, SHA-256
`7139a08bb58a407aeceef68f8424fb8e0cf1009086ac39c757ea6186af7db8b4`, integrity
`sha512-ZcdxPTNjrioV7kxARd5LyJyvzj4LSUVX+z0VPk/UGxXvsowAn12XK5xW57cm7sm2uhwMOjn1i2JtCZTOj/R7uQ==`.

0.1.17 replaced 0.1.16 (SHA-256 `9f4b4232…ea863`) on 2026-12-15 (lab `develop` fbad21de). `importBrepBodies` writes every
location into the geometry (0.1.16 composed composite locations the wrong way round and refused shapes smlibwasm's reader
alone reads) and reads again with the kernel's healer where the reader alone gives shells, invalid solids or a broken shape.
Of 252 FreeCAD-library and FreeCAD-example shapes FreeCAD reads as solids, 241 match FreeCAD's volume within 1e-5. Same
module and interface; 0.1.16 recordings replay as stale.

0.1.16 replaced 0.1.15 (SHA-256 `c38d2366…6e118`) on 2026-12-15 (lab `develop` ed846d00). New: `importBrepBodies`, strict
import of OpenCASCADE `.brep` files (ASCII V1 to V3 and binary) for the FreeCAD import (P26, docs/FREECAD-IMPORT.md); shared
sub-shapes placed by locations are written out once per place before smlibwasm's reader reads them. The module is the 0.1.15
build, byte for byte; nothing else changed. 0.1.15 recordings replay as stale.

0.1.15 replaced 0.1.14 (SHA-256 `e2e521e3…1405f`) on 2026-12-15 (lab `develop` dc1b37d3). The interface is the same; the
kernel is USD BRep 1.0.2 instead of 1.0.0, with smlibpy's kernel patches rebased onto it (lab `kernel-patches/`), and the
module is no longer the npm package's (two identical builds, recorded in its `BUILD-PROVENANCE.json`). 218 saved and
converted documents and the 717 scripts measure as before; details in PLAN.md, P23. 0.1.14 recordings replay as stale.

0.1.14 replaced 0.1.13 (SHA-256 `697fcc5e…c7bf1e`) on 2026-12-14 (lab `develop` c8bface2). New: `draft`, chamfers with two
legs, outward shells, sweeps along curved rails, sheet metal (`k.sheetMetal`) and surfaces (`k.sheet`, with a handle type
of their own). Existing calls and the WebAssembly module are unchanged; 195 package tests, licence test green. CrispCAD uses
`draft`, the chamfer and the shell options so far. 0.1.13 recordings replay as stale, as designed.

0.1.13 replaced 0.1.12 (SHA-256 `2586383f…99f03c`) on 2026-12-14 (lab `develop` 06b10dbb3). Its
`nameFaces` copies the solid once instead of once per named face (276 faces: 0.16 s instead of
32.6 s), which kept exact drawings of parts with many faces near or over the 60 s request limit.
Names and interface are unchanged. Built from the smlibwasm source build (all 119 files identical
to the pins and to npm), 162 package tests, licence test green. Recorded commands carry kernel
0.1.13; 0.1.12 recordings replay as stale, as designed.

0.1.12 replaced 0.1.11 (SHA-256 `24ce04fc…ea6716`) on 2026-12-09 (lab `develop` 47bed0b93). Its
`importStepBodies` marks the further occurrences of a repeated part (`instanceOf`, `placement`),
and `exportStep` bodies with a `placement` are written as an assembly (handoff task 8). It also
ships `step-structure.d.ts`, which 0.1.11's types imported but its tarball lacked. Built from the
smlibwasm source build (Emscripten 6.0.12; all 119 files identical to the pins and to npm), 161
package tests, licence test green. Recorded commands carry kernel 0.1.12; 0.1.11 recordings replay
as stale, as designed. The lab's agent instructions now name this GitHub release as the one thing
the lab publishes.

0.1.11 replaced 0.1.10 (SHA-256 `ffe86ae0…9b7d`) on 2026-11-27 (lab `develop` df3498a8c). Its
`importStepBodies` reports the file's product structure: each body's `occurrence` (products and
occurrence names from the top product down) and the import's `structure` (`assembly`, `flat`,
`unknown`), read from the STEP text in the reader's own traversal order and kept only when it
matches the reader's bodies one for one in count and names (see
[Assemblies](#assemblies-document-version-50-done-2026-11-27)). Built from the smlibwasm source
build (all 119 files identical to the pins and to npm), 158 package tests, licence test green.
Recorded commands carry kernel 0.1.11; 0.1.10 recordings replay as stale, as designed.


0.1.10 replaced 0.1.9 (SHA-256 `ad1e6064…faf710`) on 2026-11-27 (lab `develop` 5560590bb). It adds
`exportStep([{solid, name, color}], {product})`: one product, one solid per body under the body's
name and colour, read back by `importStepBodies` in order; `exportStep(solid)` is unchanged. CrispCAD
uses it so STEP export writes body names instead of `part` (see
[STEP import as exact bodies](#step-import-as-exact-bodies-document-version-45-done-2026-11-27)).
Built from the smlibwasm source build (all 119 files identical to the pins and to npm), 155 package
tests. Recorded commands carry kernel 0.1.10; 0.1.9 recordings replay as stale, as designed.

0.1.9 replaced 0.1.7 on 2026-11-27 (lab `develop` 790f2ba93). It adds `topology(solid)`,
`nameFaces(solid, names)` and `fillet`/`chamfer` with `{edgeIndices}` for
[Phase 5.1](#phase-5-the-exact-kernel-as-a-modeling-path), and contains 0.1.8 (`importStepBodies`,
a strict STEP import for Phase 5.2, released by a parallel lab change the same day). Built from
the smlibwasm source build (all 119 files identical to the pins and to npm), 151 package tests.
Recorded commands carry kernel 0.1.9; 0.1.7 recordings replay as stale, as designed.


0.1.7 replaced 0.1.6 (SHA-256 `2f928537…deaa3`) on 2026-11-26:

- **Memory ceiling without name lookup (0.1.7).** The kernel takes the loader's heap-resize import
  by its keys in the module's import table, which minifiers keep, instead of by the function's
  name. The app and SDK builds no longer need `preserveExactKernelNames` (removed);
  `tests/exact-kernel-names.test.ts` now builds the kernel with Vite, minified, checks the
  loader's names are gone and runs an 80 MiB ceiling on the result.
- **`pairing:'closest'` with curved sections (0.1.7).** It re-starts sections with arcs, and
  refuses (`unsupported`) what it cannot pair as OCCT does instead of silently leaving it as
  drawn. CrispCAD passes no pairing, so its lofts are unchanged.

0.1.6 replaced 0.1.4 (SHA-256 `ee3f5351…6b8e`) on 2026-11-26; 0.1.5 was skipped. What the two
releases changed:

- **Own smlibwasm build (0.1.5).** The bundled smlibwasm 0.6.2 is now compiled by the lab from
  source (smlibpy v0.6.2, USD BRep `c9c5979f`, Emscripten 6.0.12, TypeScript 5.9.3), reproducibly:
  the shipped `BUILD-PROVENANCE.json` records the sources, the build and the sha256 of every file,
  and each file is byte-identical to the npm release. `@classcad/smlibwasm` is no longer a
  dependency of the package (its lockfile entry has none).
- **Loft pairing (0.1.5, made opt-in in 0.1.6).** 0.1.5 re-started straight-edged sections with
  equal vertex counts as OpenCASCADE's `BRepOffsetAPI_ThruSections` does and built polygon
  sections as wires; that broke CAD Script's ruled and smooth lofts (`tests/ruled-loft.test.ts`,
  `tests/smooth-loft.test.ts` failed on 0.1.5), so CrispCAD skipped it. In 0.1.6
  `k.loft(sections,{ruled,pairing})` defaults to `pairing:'authored'` (vertex i joins vertex i, as
  in 0.1.4), and the OCCT-compatible rule is opt-in as `pairing:'closest'`. CrispCAD passes no
  pairing: its lowering already authors the correspondence. Sections with different vertex counts
  get OCCT's polar vertex insertion with either pairing.
- **Kernel options (0.1.6).** `createSmlibKernel({maxMemoryBytes,guardSeconds})`, read back as
  `k.maxMemoryBytes`, `k.guardSeconds()` and changed with `k.setGuardSeconds(s)`, all per process
  or worker. The memory ceiling is applied at instantiation through Emscripten's
  `instantiateWasm` hook (the wasm bytes are unchanged); past it a job fails with
  `kernel-failure` "ran out of memory", and loading again with another ceiling is an error. CrispCAD
  now uses both (see [Heavy exact jobs on iPad](#heavy-exact-jobs-on-ipad-2026-11-26)): the
  editor's exact worker passes `maxMemoryBytes` from its limits instead of rewriting the module's
  memory maximum in the bytes (`memory-cap.ts` is gone), and `guardSeconds` derived from the
  request budget (half of it: 30 s tablet, 60 s desktop) instead of the fixed 20 s. The kernel
  finds the loader's `_emscripten_resize_heap` import by its function name; Vite's minifier
  renamed it, and in the built app the kernel then refused to load with a ceiling ("the loader has
  no _emscripten_resize_heap import"), so every exact job failed in the browser while Node tests
  passed. The app and SDK builds keep the kernel modules' names (`preserveExactKernelNames` in
  `scripts/exact-kernel-assets.js`, checked by `tests/exact-kernel-names.test.ts` and the
  `exact-guards` browser spec) until 0.1.7 stopped finding the import by name.

Recorded commands carried kernel 0.1.7 from then; 0.1.6 and older recordings replay as stale, as designed.

0.1.4 replaced 0.1.3 (SHA-256 `f9cfc354…3b8f`) on 2026-11-26. `profile.path` lofts now keep
each section's outline as authored; SMLib's face construction had re-picked the start vertex
of outlines with collinear points, so a ruled loft joined the wrong vertices (an 8-point square
lofted to an octagon came out at 113.4e6 instead of 224.1e6 mm³). CrispCAD's own lowering
passes sections to `k.loft` directly and was not affected; the lab's native build had the same
bug (catalog `hill-tile`, `ground-tile`) and is fixed in the same lab change. The lab also
documents a byte-identical rebuild of the bundled smlibwasm from source
(`packages/exact-kernel/BUILD-WASM.md`); 0.1.4 still shipped the npm binary.

0.1.3 replaced 0.1.2 (SHA-256 `f025cd79…3823`) on 2026-11-26. `profile.polygon` and
`profile.path` now refuse self-crossing outlines (bow ties, pentagrams) with `invalid-input`;
0.1.2 built them as solids with signed, partly negative volume. CAD Script refuses
self-crossing loft sections and `extrude` outlines itself; a self-crossing profile that reaches
the exact lowering another way now fails there with `invalid-input` instead of building a
wrong solid. Recorded commands carry kernel 0.1.3;
0.1.2 recordings replay as stale, as designed.

0.1.2 replaced 0.1.1 (SHA-256 `a4852c58…08a7`) on 2026-11-25. It fixes the 0.1.1 bounding
box's speed on trimmed curved bodies, with identical boxes (largest difference 1.8e-12 mm on
243 catalog models): 0.1.1 sampled B-spline edges with SMLib's `Edge.pointAt`, which
recomputes the arc length on every call (0.2–0.4 s per point); 0.1.2 evaluates the edge's
own NURBS in JavaScript. The catalog's slowest boxes went from 38–576 s to 9–24 ms.

0.1.1 replaced 0.1.0 (SHA-256 `1de74c8d…0027`) on 2026-11-25. It fixes three things the
cross-check found: SMLib's own bounding box misses interior extremes of rotated curved
solids (the package now measures the box from surface points); the exact convex hull kept
near-coplanar faces, which inflated loft areas (a hexagonal frustum by 73 %) and made long
multi-section lofts fail to stitch; and the hull limit rises from 64 to 1,024 points.
Commands recorded with 0.1.0 are refused on replay as stale, by design; saved exact
features keep their display and recompute only when their model changes. An upstream
report for the bounding-box and `xor` orientation bugs is drafted, not sent, in the lab's
`docs/smlibwasm-upstream-report.md`.

- **Package:** `@crispcad/exact-kernel` in the lab's
  [`packages/exact-kernel`](https://github.com/CrispStrobe/crispcad-kernel-lab/tree/ccr-f42f1bfe-3ekdio/packages/exact-kernel)
  (MIT). It holds the experiment's `ExactKernel` interface, SMLib implementation and exact
  convex hull, relicensed MIT, plus what the lab's native SMLib backend uses: path
  profiles, loft, sweep, split, components, mass properties, vertex normals and STL.
- **Licence closure: MIT + Apache-2.0.** `@classcad/smlibwasm` 0.6.2 is prebundled
  (esbuild) with its font module aliased to an empty one. The tarball has no runtime
  dependencies; 23 files, 10.7 MiB. The lab's licence test packs and unpacks it and
  fails on any file that is not MIT or Apache-2.0.
- **Qualification in the lab, on the built bundle:**
  - the 27 reference parts at 1e-6 (worst relative volume error 2.5e-15, area 1.2e-11);
  - exact STEP round trips;
  - fillet, chamfer and shell against closed forms;
  - `Text()` fails cleanly without a font.
- **Here:** [`experiments/exact-kernel`](../experiments/exact-kernel/README.md) depends on the
  release tarball, pinned by URL and lockfile integrity. The copied interface and
  implementation are deleted. The CAD Script lowering stays here. All 99 experiment
  tests pass with unchanged results: 27/27 reference parts, STEP round trip with the
  known torus importer gap, malformed input, and licence.
- **Lab rename:** the lab's product text is "CrispCAD kernel lab", and its CLI is
  `crispcad-lab`. `crispcad` remains as a deprecated alias, so it no longer collides
  with this repository's CLI.

Next: product entry, as Phase 3 steps 1 and 2. **Done 2026-11-25** (branch
`feat/exact-kernel-product`); exact `fillet`/`chamfer`/`shell`, which needed a document-model
change, followed on branch `feat/exact-features-v41` (see
[exact features](#exact-features-document-version-41-done-2026-11-25)):

- the geometry worker: a second, lazily created instance of the same worker script loads the
  kernel on the first exact request (the kernel's own `new URL('smlibwasm.wasm')` is resolved
  by Vite; compiled-module reuse across worker restarts is not needed while the exact worker
  lives until cancelled);
- iPad WebKit (Playwright) and Chromium measurements; a physical iPad was not available (extended
  2026-11-26 to fillet, chamfer, shell, memory and main-thread blocking, see "Remaining work" above);
- cancellation: `AbortSignal`, `cancelExact()` and a 60 s budget terminate only the exact worker;
- `export step` and `measure exact` route to the exact kernel.

The lab's own `smlib-native` backend does not use the package yet.

### Phase 3: one command vocabulary

1. Commands such as `fillet`, `shell` and `export step` check whether the exact
   backend can handle the request and route to it. Otherwise they fail with a
   clear diagnostic. **`export step` and `measure exact` done 2026-11-25**
   (branch `feat/exact-kernel-product`):
   - `packages/exact` (`@brickwright/cad-exact`) depends on the lab release tarball, pinned by
     URL and lockfile integrity. It is a separate package so that the 10.7 MiB dependency stays
     out of `@brickwright/cad-geometry` (and so out of every SDK consumer that never asks for
     it), and so the lazy boundary is one dynamic `import()`. It holds the CAD Script lowering
     (moved from `experiments/exact-kernel`, whose 99 tests now run against it) and a document
     lowering: boxes, cylinders, spheres, sketch extrusions and revolutions on every plane
     (exact arcs, circles and region holes), mirror, linear and circular patterns, Booleans
     with hole roles, and code objects. Imported meshes, minkowski, text and the other
     CAD Script gaps fail with `ExactLoweringError`, whose diagnostic names the body, the node
     and its feature kind. All lowered features agree with Manifold within faceting
     (`tests/exact-backend.test.ts`).
   - Loading: the editor's geometry client runs exact requests in a second worker instance that
     imports the exact chunk on demand. Vite emits that chunk, its probe workers and
     `smlibwasm.wasm` under `assets/exact/`; the service worker leaves them out of the eager
     precache and caches them on first use in a versioned cache (`bw-cad-exact-*`). Users who
     never run an exact command never download it (checked in Playwright).
   - Registry: `export [step [targets]]` and `measure exact [targets]` (`kernel: 'exact'`).
     Core parses and formats; hosts supply an `ExactCommandHost` and use
     `runAsync`/`runScriptAsync`. Terminal, export dialog (**STEP · exact B-rep**), MCP
     (`cad_export_step`, `cad_measure_exact`, `cad_run_commands`) and CLI (`step`, `measure`,
     `run … --out`). One STEP file holds one solid per body; touching bodies are refused rather
     than merged. No Manifold mesh is ever written as STEP.
   - Licences: THIRD-PARTY-NOTICES.md, `packages/exact/NOTICE.md`, the editor NOTICE, the
     offline `cad-assets/notices.txt` (the kernel's NOTICE, LICENSE and bundled licence texts)
     and the About dialog list the kernel and its MIT + Apache-2.0 closure.
   - Exact `fillet`, `chamfer` and `shell`: **done 2026-11-25** (branch
     `feat/exact-features-v41`), see
     [exact features](#exact-features-document-version-41-done-2026-11-25).
2. Recorded commands carry the kernel that built them. Replay rejects a kernel
   change. **Done 2026-11-25** (mechanism): `apply` records may carry
   `context.kernel = {id, package, version}`; edits made in `session.withKernel(kernel, …)`
   record it; sessions declare the kernels their host provides
   (`createCadSession(doc, {kernels})`; the editor and MCP host declare
   `@brickwright/cad-exact/identity`, which loads no WebAssembly). Replay refuses a missing
   kernel or another package version with a clear message, and re-records a replayed edit with
   its kernel. Old records have no kernel and replay unchanged. `export step` and
   `measure exact` only read the model; their results carry the kernel identity instead. The
   producers are the exact features below (`fillet`, `chamfer`, `shell`, `recompute exact`).
3. One registry in `packages/core`, used by four front ends: the terminal, the
   MCP server (`cad_inspect`, `cad_check_interference`, `cad_render`,
   `cad_check_printability`), a headless CLI, and the command palette. The lab's
   CLI verbs (`evaluate`, `export`, `dfm`, `interference`) are the reference for
   the CLI. **Done 2026-11-24** (branch `feat/command-registry`):
   - `packages/core/src/command-registry.ts`: names, aliases, i18n descriptions,
     typed arguments, `editsModel`, `headless`, palette label/availability;
     shared prompts and executors (`prepareCommand`) and a headless runner
     (`createCommandRunner`). The coordinate parser moved to
     `command-arguments.ts`.
   - Terminal: execution, help and completion come from the registry, with no
     change in behaviour, aliases or Undo.
   - Command palette: labels, order, keywords and availability come from it.
   - MCP: `cad_list_commands` and `cad_run_commands` (a script commits as one
     validated history step).
   - CLI: `apps/cli/crispcad.mjs` with `commands`, `run`, `inspect`,
     `interference`, `printability`, on top of the MCP host.
   - View/camera commands stay editor-side but are described in the registry.
   - Terminal scripts and palette aliases: **done 2026-11-25** (branch
     `feat/terminal-scripts-journal`). Pasted multi-line input runs through the
     headless runner on a trial session (`runCommandScript`, the `cad_run_commands`
     approach) and commits as one Undo step labelled "Run command script", or changes
     nothing and names the failing line. Empty Enter or `repeat` reruns the last
     command or script. The palette searches registry aliases (`erase`, `del`, `dup`,
     `zoom`, …) without changing labels or order. See
     [multi-line scripts](TERMINAL-WORKSPACE.md#multi-line-scripts).
4. Durable journal export as CAD Script, the language of the code workspace.
   This closes the "portable multi-command scripts" item from #78.
   **Done 2026-11-24**: `journal export [cadscript|replay]` in the terminal and
   `createCommandJournal` / `exportCommandJournal` in core. Plain primitives
   and their later edits become CAD Script programs; everything else stays as
   marked non-portable replay text. The journal is outside document history.
   Portable export of sketches and extrusions: **done 2026-11-25** (branch
   `feat/terminal-scripts-journal`). Closed literal sketches on XY, XZ or YZ that are
   extruded or revolved become `extrudeProfile`/`revolve` programs, checked by
   rebuilding each one and comparing volume and bounding box. Unused, parametric or
   consumed sketches stay `@replay` text.
   Parametric profiles and booleans of portable bodies: **done 2026-11-27**, see
   [Phase 5.5](#phase-5-the-exact-kernel-as-a-modeling-path).

### Exact features (document version 41). **Done 2026-11-25**

Branch `feat/exact-features-v41`; the owner approved the format change on 2026-11-25. This
implements the design note that stood here (kept in git history), with these results:

1. **Node and version.** `{kind:'exact-feature', featureVersion:1, source, operation:
   'fillet'|'chamfer'|'shell', size, edges?:'all'|{faceNormal, outermost?}, openFaces?,
   display?:{sourceKey, positions, indices}}` (`packages/core/src/exact-feature.ts`).
   `checkDocument` requires version 41, an existing source, selectors as the kernel interface
   defines them (all edges or one planar face; 1–6 distinct open faces; no topological naming)
   and a display bounded like a `mesh` node. `constructionInputs`, copy/paste, duplicate,
   regeneration, the design graph and model source (`exactFeature(id, {...}, asset(id))`) treat
   `source` like a mirror source.
   - **Versioning decision.** The document version stays "the oldest schema that holds this
     document", as for every earlier bump: only adding an exact feature raises a document to 41.
     Documents without one keep their version and still open in older builds, including
     BrickWright on its current SDK. Purely additive: no migration, old projects and history
     revisions load unchanged.
   - `display` is optional: a node without one (for example written by hand or through model
     source) is valid and stale.
2. **Display and stale detection.** The Manifold evaluator builds the node from `display` only
   when `display.sourceKey === exactFeatureKey(doc, id)`: a signature of the settings, the
   source subtree's geometry (IDs, names, colours, physics, provenance and other displays
   ignored) and the values of the parameters its expressions name. Otherwise it raises
   `FeatureEvaluationError` code `stale-exact` naming the node: "*Name*: the exact fillet is out
   of date after an upstream change. Recompute it with the exact kernel (Recompute exact, or the
   terminal command recompute exact)." Renaming, moving, duplicating or pasting a feature keeps
   the mesh. The exact backend (`packages/exact/src/display.ts`) tessellates at 0.01 mm / 10°,
   welds, and refuses a surface that is not closed and consistently oriented. Hosts with the
   kernel (editor exact worker, MCP exact thread, CLI) commit displays only inside
   `session.withKernel(...)`, and the session refuses a display whose key does not match the
   model it commits to.
   - **Recompute policy (editor).** After a committed user edit (never a drag preview, Undo,
     Redo or load) leaves an exact feature stale, the editor recomputes it once and commits the
     mesh as its own step, "Recompute exact features", recorded with `context.kernel`. A drag
     only previews and commits once at the end, so it adds at most that one follow-up step.
     Undoing the recompute returns to the stale state without recomputing again (otherwise Redo
     would be lost); the inspector's **Recompute exact** and `recompute exact` do it on request.
     Explicit-only recompute was rejected: one stale feature blocks the whole Manifold
     evaluation, so every upstream edit would leave the viewport showing an error.
3. **STEP and exact measures** lower the node as `fillet`/`chamfer`/`shell` of the lowered
   source on `@crispcad/exact-kernel`; the display is never used.
4. **Commands** in the shared registry: `fillet <radius> [targets] [--face <normal>]`,
   `chamfer <distance> [targets] [--face <normal>]`, `shell <thickness> [targets] --open <normal>
   …`, `recompute exact [targets]` (normals `+x`…`-z`, `top`/`bottom`/`front`/`back`/`left`/
   `right` or `X,Y,Z`; the outermost matching face is used). Terminal, MCP `cad_run_commands`,
   CLI `run`, the command palette ("Fillet, chamfer or shell"), and the Edit menu's **Fillet,
   chamfer, shell** dialog, which builds the same command. The inspector of an exact feature has
   **Edit exact feature** and **Recompute exact**. German translations for every string.
5. **Acceptance gate** (`tests/exact-features.test.ts`, `tests/browser/exact-features.spec.ts`),
   20×30×10 mm box:

   | Operation | Exact vs closed form | Display (Manifold) vs exact | Display mesh | Command |
   | --- | --- | --- | --- | --- |
   | `fillet 2` (all edges) | 9.4e-16 | 1.9e-4 (inside: chordal 0.01 mm) | 2,064 vertices, 4,124 triangles | 3.3 s |
   | `chamfer 2 --face top` | 0 | 0 | 12 vertices, 20 triangles | 0.4 s |
   | `shell 2 --open top` | 6.8e-16 | 6.8e-16 | 16 vertices, 28 triangles | 1.0 s |

   Command times are Node wall times including the first kernel load, on the shared machine at
   load average 130. Also covered: save/load, Undo/Redo, the history archive (old revisions
   restore unchanged; the display is one shared content object across revisions, so moving a
   feature stores no copy) and model source round trips; stale detection after an upstream edit
   and a parameter change, then recompute (new volume within 1e-8 of the closed form); replay
   refused for another kernel version or a host without the kernel, accepted for the same one;
   collision preparation (convex decomposition and certificate) on the display mesh of a shell;
   every shipped `.bcad` project and every revision of the shipped history archive load
   unchanged below version 41; `npm run verify:brickwright` with a version 41 document.
   In Chromium, `tests/browser/exact-features.spec.ts` builds a chamfer from the Edit menu
   (the kernel chunk is fetched only then), checks the exact volume, edits the source height
   and sees exactly one "Recompute exact features" step follow, then Undo shows the stale
   diagnostic and Redo restores it. Full `npx vitest run`: 2,125 tests, 19 failures, every one
   of which also fails on `main` under the same load (34 there); `test:terminal` 167/167, the
   exact experiment 99/99.

Left open: an exact display path for many-hole faces (meshing cost, Phase 2); a parameter
renamed on paste (`width` → `width_2`) makes a pasted feature stale until it is recomputed;
fillets of individual edges need topological naming and are out of scope.

### Phase 4: cross-checking with the catalog. **Done 2026-11-25 (exact kernel 0.1.1); rerun 2026-11-26 with ruled lofts and then smooth lofts on 0.1.3; rerun 2026-11-27 on 0.1.9, and with loft pairing "closest"**

1. Convert the lab's catalog with `scripts/convert-kcad.mjs` (98.7% convert, 93.6% before
   the 2026-11-25 converter fixes).
2. Build each converted model with Manifold and with the exact backend.
3. Compare both against the lab's native SMLib volumes. Three independent
   results let us tell converter errors apart from kernel errors.
4. Record the results next to
   [CODE-CONVERTERS.md](CODE-CONVERTERS.md#kernelcad-kcadts-models-2026-11-24).

**Fourth rerun 2026-11-27: loft pairing "closest" (document version 46), exact kernel 0.1.9, same
catalog and native volumes.** Owner-approved: CAD Script's `loft` and `smoothLoft` take an opt-in
`{pairing: "closest"}` ([CODE-MODE.md](CODE-MODE.md#loft-pairing)) that re-starts each section at
the vertex and direction closest to the previous one, as ThruSections does. The exact lowering
passes the authored sections to the kernel's `pairing:'closest'`; the Manifold mesh applies the
same rule (`closestLoftOrders`, the kernel's computation operation for operation, ties included)
before meshing, and the exact solid is refused unless its volume equals the mesh's ruled volume or
the smooth surface's exact volume. The default stays authored, and programs and documents without
the option evaluate byte-identically (no program revision bump was needed; a document holding the
option is version 46). The .kcad.ts converter writes the option on every loft.
[Details](../experiments/catalog-crosscheck/README.md#results-loft-pairing-closest-2026-11-27-second-run-on-019).

| Full catalog | 0.1.9, authored | **0.1.9, pairing "closest"** |
| --- | ---: | ---: |
| Three-way all-agree | 2,336 | **2,360** |
| Converter-error | 24 | **0** |
| Converter-partial / -failed | 11 / 31 | 11 / 31 |
| Native-failed | 0 | 0 |
| Manifold vs exact: models agree / disagree | 2,353 / 18 | 2,353 / 18 |

- **The 21 pairing errors agree** with native to 2.4e-9 or better (tumbleweed 2.5e-10, was
  −4.7e-3), and so do **the 3 wind turbines** (to 3.4e-10): with `"closest"` the kernel lofts line
  wires whose smooth curves close at the last vertex, which is what the lab's native build does
  since `6005ce246`; our `smoothLoft` with the option uses the same seam.
- `interior/bean-bag` showed that rounding converted coordinates to 1e-6 mm can tip an exact tie
  (twelve-gons turned by half a step); the converter now writes such sections with every digit,
  and it agrees to 6.9e-11.
- Every converted model now agrees with native wherever it converts completely; what is left are
  the 11 partial and 31 refused conversions.

**Third rerun 2026-11-27: exact kernel 0.1.9, catalog from lab `4bd3ee9c9`, native volumes
2,402 of 2,402** (Phase 5.4). Three workers, 21.5 min wall.
[Details](../experiments/catalog-crosscheck/README.md#results-exact-kernel-019-native-catalog-2402-of-2402-2026-11-27).

| Full catalog | 0.1.3, smooth lofts | **0.1.9** |
| --- | ---: | ---: |
| Three-way all-agree | 2,358 | **2,336** |
| Converter-error | 2 | **24** |
| Converter-partial / -failed | 11 / 31 | 11 / 31 |
| Native-failed | 0 | 0 |
| Manifold vs exact: models agree / disagree | 2,353 / 18 | 2,353 / 18 |

- **Our builds did not change.** Manifold and exact give the same model totals and classes as on
  0.1.3; a 0.1.7 run the same day equals the 0.1.9 run in all 138,640 part builds.
- **All 24 converter errors come from the lab's native column now following OpenCASCADE's loft
  pairing.** 21 models (`nature/tumbleweed` −4.7e-3, `interior/hanging-planter` −3.2e-3 …
  `terrain/rocky-ground-tile` −2.7e-5, and `nature/hill-tile`) loft sections of equal vertex count
  that ThruSections re-starts at the vertex closest to the previous section; the lab's native
  build does the same since `88eeb9123` and matches OCCT to 5.7e-10, while CAD Script's `loft`
  joins vertices as written (kernel `pairing:'authored'`). `nature/ground-tile` now agrees.
  Matching them would take a CAD Script loft option that pairs as ThruSections does, in both the
  exact lowering (`pairing:'closest'`) and the Manifold mesh, for converted programs only, as a
  new language revision; not done here (done as an opt-in option in the fourth rerun, above).
- **3 wind-turbine models** (smooth lofts, +1.1e-4, +7.1e-5, +6.2e-4): our exact volume is
  unchanged and equals the lab's native build before `6005ce246`; the lab now lofts the airfoils
  as wires instead of faces and SMLib's smooth skin comes out slightly smaller. OCCT differs from
  both by more (up to 4.5e-2 per blade part), so neither is the reference.

**Second rerun 2026-11-26: smooth lofts, catalog and native volumes from lab `587e964cd`**
(2,402 of 2,402 built natively; the lab fixed its 8 self-crossing models in `ef07c30bf`). CAD
Script gained `smoothLoft`, SMLib's smooth loft through three or more sections (cubic B-spline
through each vertex, chord-length parameters; document version 43, see
[CODE-MODE.md](CODE-MODE.md#smooth-lofts)), and the converter writes kernelCAD's smooth lofts with
it. The harness's loft allowance now counts a twisted or smooth quad's gap only where a Boolean
operand can reach it, plus a cut-face area term (median allowance 2.6 % → 1e-6 of the volume).
[Details](../experiments/catalog-crosscheck/README.md#results-smooth-lofts-exact-kernel-013-2026-11-26-second-run).

| Full catalog | 0.1.3, ruled | **0.1.3, smooth lofts** |
| --- | ---: | ---: |
| Three-way all-agree | 2,347 | **2,358** |
| Converter-error | 5 | **2** |
| Converter-partial / -failed | 11 / 31 | 11 / 31 |
| Native-failed | 8 | **0** |
| Manifold vs exact: models agree / disagree | 2,354 / 17 | 2,353 / 18 |

- The three wind-turbine models with smooth lofts agree with native to 1e-9 (were −3.6 % to
  −0.60 %); the 8 fixed models agree in all three builds.
- The 2 converter errors left (`nature/hill-tile` +31 %, `nature/ground-tile` +7 %) are ruled
  lofts, not smooth ones, and the native build is the odd one out: its wire-built sections
  re-seam a square drawn with collinear edge midpoints, joining the wrong vertices. Reported to
  the lab.
- Manifold vs exact: 49 parts in 18 models, all planar float32 numerics; the toilet `bowl` agrees
  under the new cut-face term, and three thin parts 600 mm from the origin that the loose
  ruled-loft allowance had hidden now show at 1.1e-6 to 1.2e-6.

**Rerun 2026-11-26: ruled lofts (CAD Script revision 2), exact kernel 0.1.3, native volumes
from lab `5ea9d18f3`** (2,394 of 2,402 built natively). Owner-approved: `loft` now builds ruled
side surfaces in new and converted programs, version-gated so saved programs keep their
triangulated lofts (per-program language revision, document version 42; see
[CODE-MODE.md](CODE-MODE.md#language-revisions) and
[PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md#document-versions)). The mesh fans each twisted side
quad around its centre (exactly the ruled volume); the exact backend builds SMLib's ruled loft
(ruled volume and area). Both full runs use the same converted programs, once at revision 1:

| Full catalog | 0.1.1, triangulated | 0.1.3, triangulated | **0.1.3, ruled** |
| --- | ---: | ---: | ---: |
| Three-way all-agree | 2,215 | 2,214 | **2,347** |
| Converter-error | 137 | 137 | **5** (smooth lofts) |
| Exact-failed | 1 (tumbleweed) | 1 | **0** |
| Converter-partial / -failed | 18 / 31 | 11 / 31 | 11 / 31 |
| Native-failed (self-crossing source outlines) | – | 8 | 8 |
| Manifold vs exact: models agree / disagree | 2,350 / 20 | 2,350 / 20 | 2,354 / 17 |

- 132 of the 137 converter errors and tumbleweed now agree with native to 1e-6 (beacon lamp
  model 2.0e-9); no model got worse. Exact areas equal native areas to 1e-6 for all 2,347
  (triangulated: 2,198), boxes to 1e-3 mm.
- **What is left is only smooth lofts, partial and refused conversions, and source problems:**
  5 smooth lofts converted as ruled (`nature/hill-tile` +31 % … `wind-energy/offshore-wind-turbine`
  −0.60 %), 11 partial conversions, 31 refused conversions, and 8 models with self-crossing
  outlines that the lab's native build (and exact kernel 0.1.3, and OCCT) refuse. Our converter
  skips exactly those self-crossing parts and the rest of each model agrees in both kernels.
- The 0.1.1 → 0.1.3 kernel step changed no model class; exact CPU 1,753 → 1,310 s, slowest part
  187 → 5.2 s (the 0.1.2 bbox fix).
- One new Manifold-vs-exact disagreement: `interior/toilet` `bowl`, a Boolean cutting twisted loft
  quads (area 51 mm² over the allowance; the exact build equals native).

Earlier results, full catalog, 2,402 models, 69,367 converted parts, `@crispcad/exact-kernel` 0.1.1, catalog
and native volumes at lab `2566debd9` / `e6ff5d3fc`:

- **Where both kernels build a part, they agree.** 69,307 of the 69,363 parts built by both
  agree within a tolerance derived from each part's segment counts; planar parts to 9.7e-7
  relative volume. The other 56 are Manifold numerics (float32 vertices and mesh area far from
  the origin, faces of exactly touching operands kept).
- **Models:** 2,350 agree, 0 exact-unsupported, 1 exact-kernel failure, 20 disagree, 31 do not
  convert (0.1.0: 2,223 / 5 / 119 / 24 / 31; before the converter fixes 989 / 1,127 / 115 / 18 /
  153).
- **0.1.1 cleared every exact-kernel gap the 0.1.0 run found:** rotated-sphere boxes (57 parts),
  the hexagonal frustum area (chandelier `canopy` 47,342.285 mm², closed form 47,342.29; was
  81,727), the long multi-section lofts that did not stitch (445 parts, all build and agree) and
  the 64-point hull limit (30 parts). Our polyhedron budget went from 256 to 2,048 faces (38
  parts; the lab builds them as the same polygonal lofts, volumes agree to 6e-10).
- **Native column (lab `smlib-native`, all 2,402 models built):** 2,215 models agree in all
  three (exact = native to 1e-6; area to 1e-6 for 2,198 of them, boxes to 1e-3 mm for 2,214);
  137 converter errors; 18 partial conversions; 31 converter failures; 1 exact failure
  (tumbleweed, a converter triangulation). **No model is an exact-kernel or Manifold error
  against native**; every disagreement is the converted program.
- **The remaining converter error was CAD Script's `loft`** (fixed 2026-11-26, above): it splits each side quad along one
  diagonal, while kernelCAD and the lab build a ruled surface. Between sections turned against
  each other the two differ (beacon lamp: 2,678,272 vs 2,772,520 mm³, closed form). A probe that
  splits such quads through their centre (exact ruled volume) makes 139 of the 147 converter
  errors and exact failures agree with native to 1e-6. Not merged: it changes `loft` for every
  document, an owner decision. The rest: 5 smooth lofts converted as ruled (up to +31 %), 3 at
  ≤ 6.5e-6. Path arcs were not the cause in the models checked.
- **Fixed in the converter:** `for (let …)` closures shared one binding (`roll-cage-trolley`'s
  wire grid all at the last row; found by the native box).
- **Reported:** the exact kernel's 0.1.1 `bbox()` takes up to 3 min on trimmed NURBS
  bodies (ellipsoid heaps; exact CPU 806 → 1,753 s for the catalog), **fixed in 0.1.2** (9–24 ms,
  same boxes); the lab's native build gave
  a self-intersecting outline (helmet chin straps) zero volume but nonzero area; since lab
  `5ea9d18f3` it refuses such outlines, as exact kernel 0.1.3 does.

### Status on 2026-11-27

(Superseded for planning by [Handoff: state and next tasks (2026-12-08)](#handoff-state-and-next-tasks-2026-12-08), which lists what is open and how to continue.)

(Since Phase 5.1, CrispCAD pins exact kernel 0.1.9, since the STEP body names 0.1.10; BrickWright was not synced.) The chain ran on exact kernel 0.1.7: lab `develop` 4bd3ee9c9, CrispCAD 68666ce, BrickWright
fb1f4f93f (pinned to 68666ce). Every BrickWright browser check passes, including the CAD-off
build. Taken over from kernelCAD so far: the OpenCASCADE-free exact kernel, STEP export, exact
measures, whole-body/face fillet, chamfer and shell, gears, FDM printability, the 27-part
scorecard, the catalog converter and cross-check, the MCP review tools and one command registry.
What follows is the plan for the rest.

### Phase 5: the exact kernel as a modeling path

1. **Fillet and chamfer of individual edges. Done 2026-11-27** (document version 44, exact kernel
   0.1.9). Design after the generated/modified naming of the lab's
   `docs/internals/STABLE_NAMING.md` (original code, `packages/core/src/exact-edge-references.ts`):
   - **Faces are named where they are made, and the kernel carries the names.** When the exact
     backend lowers the source of a feature that holds edge references, every face of every leaf
     construction (box, cylinder, sphere, extrusion, revolution, CAD Script object) is named
     `<leaf node id>:f<k>` on the freshly built leaf, and each pattern copy prefixes its faces with
     `<pattern id>#<copy>/`. SMLib keeps a face's name on the face and on its pieces through
     Booleans, transforms, mirrors and nested fillets/chamfers/shells; new faces (a fillet's round)
     have none. Kernel 0.1.8 added what this needs: `topology(solid)` (faces with names and
     surfaces, edges with adjacency, curve kind and sample points), `nameFaces(solid, names)` and
     `fillet`/`chamfer` with `{edgeIndices}`.
   - **An edge is the sorted pair of names of the two faces it bounds**, plus `index`/`of` where
     several edges bound the same two faces (order: sample centroid by x, then y, then z). The
     node stores `edges: {references: [{faces, index?, of?}]}`.
   - **Resolution at every recompute** on the current B-rep. Parameter edits move faces but keep
     their names, so the reference finds its edge again (tested: box resized three times, hole
     radius changed, Undo). If the two faces no longer meet, or meet at another number of edges
     than `of`, the recompute fails with `stale-edge-reference` naming the faces ("1 of 1 selected
     edges no longer exist after an upstream change (the faces Plate face 5 / Hole face 1 no longer
     meet). Choose the edges again; nothing was rebuilt.") and the feature stays `stale-exact`; no
     other edge is ever picked. Edges on unnamed faces and seams cannot be chosen.
   - **Version 44 only for features with references.** All-edge and face features stay 41 and are
     lowered exactly as before (no face is named; a test proves `nameFaces`/`topology` are never
     called for them, so their displays, STEP and measures are unchanged). Older builds refuse 44.
   - **Paste, duplicate, regenerate** rewrite node ids inside face names; `exactFeatureKey`
     replaces them by subtree position, so a duplicated or pasted feature keeps its display.
   - **Commands:** `edges [bodies]` (read-only, exact) lists the B-rep edges numbered with kind,
     length and ends; `fillet <r> <body> edges 3 7` / `chamfer …` take numbers or references, and
     the recorded invocation always holds the references (numbers are resolved through an
     `edges` request first), committed inside `withKernel` as before. Terminal, command palette
     usage, MCP `cad_run_commands`, CLI `run` share the registry. Host protocol: new exact
     operation `edges` (editor worker, MCP exact thread, in-thread host via `runExactRequest`).
   - **Editor** (as it was then; since 2026-12-14 the tools in [UX-MODELLING-TOOLS.md](UX-MODELLING-TOOLS.md) replace this dialog):
     the Fillet, chamfer, shell dialog has **Chosen edges (tap to pick)**: the exact
     kernel lists the body's edges and the dialog draws them as an SVG line drawing (Iso, Top,
     Front, Right; 44 px buttons) where each edge has a 22 px invisible hit stroke and toggles
     on tap; no keyboard needed. Edit exact feature reopens it with the chosen edges marked and
     says how many previously chosen edges no longer exist.
   - **Limits:** the tablet pre-flight counts exactly the chosen edges (curved × 4).
   - German strings for everything (`check:i18n` passes, 2,804 messages).
   - Tests: `tests/exact-edge-references.test.ts` (16: pure resolution incl. stale and ambiguous
     cases, closed forms for one rounded/bevelled edge at 1e-9, resolution after three box
     resizes, hole rim through a radius change and a stale rim after the hole stops below the
     face, pattern copies, version gate, no naming for old features, duplicate/paste, limits,
     argument errors, unnamed round edges); `tests/browser/exact-edge-fillet.spec.ts` on `ipad`
     (tap two edges, chamfer, upstream edit, recompute, edit dialog): passes (5.1 min at load
     average 100–200; two earlier runs failed only on the editor's 30 s geometry limit for the
     initial model under that load). Run with the installed Google Chrome as
     `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`: the shared Playwright Chromium store was empty.
     Full vitest of the exact, terminal and MCP files: all pass except 4 load timeouts that
     do not touch this code (exact-backend lowering, face-mesh bridging, shipped-project
     loading, headless CLI vocabulary).
   **Picking in the 3D view. Done 2026-11-27.** The dialog's **Pick in the 3D view** sets the
   dialog aside, fills the view with the body and draws the same listed edges over it (`packages/editor/src/viewport-edge-pick.ts`:
   3 px lines in front, faint ones through the body; chosen edges amber). A tap or click toggles
   the nearest pickable edge within 24 px for touch and pen, 10 px for a mouse; an edge behind the
   surface the tap meets is never picked (its depth along the tap's ray is compared with the
   surface's, with a slack of 1.5 tap radii in model size), and edges without a reference
   (rounds, seams) are drawn dimmed and never picked. One-finger orbit and two-finger pan/zoom keep
   working; a tap only toggles edges (no selection, no move, the gizmo is off). A bar over the view
   counts the choice (Clear edges, Done; 44 px buttons; Escape on a keyboard); Done brings the dialog
   back with the same edges marked in its drawing, so both toggle one choice and the recorded
   command holds the same stable references. Edges of an exact feature's source (Edit exact
   feature) are placed by the transforms of the nodes above it. The canvas publishes the edges'
   screen midpoints as `data-edge-pick-targets` for tests and assistive tools. The line drawing
   stays as the fallback. Tests: `tests/viewport-edge-pick.test.ts` (5: polyline distance, nearest
   pickable edge, touch vs mouse radius, hidden edges never picked, projection, world placement),
   `tests/browser/exact-edge-pick-viewport.spec.ts` on `ipad` (tap two 30 mm edges on the canvas,
   untap and retap one, Done, the dialog shows them, chamfer volume 5880 mm³) passes in 31 s, and
   so do `exact-edge-fillet.spec.ts` and `step-import-exact.spec.ts` (run with the installed Google
   Chrome: the shared Playwright Chromium store was empty again).
   **Visible edges first (2026-11-28).** The hidden-edge test compared each edge with the surface
   *under the tap*, with a slack of 1.5 tap radii (several millimetres at a fitted zoom), so the far
   edges of a thin part, a few pixels from the near ones, could take the tap, and off the silhouette
   (no surface under the tap) nothing was hidden at all. Now visibility is tested at each candidate
   edge's own point: the edge's closest point to the tap (mapped back to the world perspective-
   correctly, `worldParameter`) is cast from the camera against the rendered meshes, and it is
   seen unless a surface lies more than 3 px (at its depth) + 0.05 mm in front of it. The nearest
   *visible* edge within the radius wins (`pickVisibleEdgeAt`), for mouse (10 px) and touch or pen
   (24 px) alike; a hidden edge alone is not picked. `data-edge-pick-targets` gives each target a
   `visible` flag. Tests: `tests/viewport-edge-pick.test.ts` (+2: a nearer hidden edge never wins,
   the old test would pick it; perspective-correct world point), and in
   `exact-edge-pick-viewport.spec.ts` a 0.8 mm plate: tapping each hidden edge's midpoint picks the
   visible edge next to it (or nothing), on `chromium` (mouse) and `ipad` (touch). That spec fails on
   both projects with the old picking and passes with the new.
   Not done: a stale reference is not offered a repair (the user picks again); faces of imported meshes
   have no names (imported exact STEP bodies, Phase 5.2, are named like any leaf construction).
2. **STEP import as exact bodies.** **Done 2026-11-27** (exact kernel 0.1.8, pinned as 0.1.9; document
   version 45; see [STEP import as exact bodies](#step-import-as-exact-bodies-document-version-45-done-2026-11-27)).
   First confirm that SMLib's STEP reader works in the
   wasm build. Then an imported STEP solid becomes an exact body with a Manifold mesh
   for display, physics and printing, so STEP round-trips both ways. Refuse what cannot
   be read with a clear diagnostic.
3. **Exact display for faces with many holes. Done 2026-11-27** (CrispCAD only; the kernel did not
   need a change). After Phase 2's face-wise mesher, a fillet or chamfer of a many-hole plate was
   still displayed slowly: every rounded rim (SMLib's surface of revolution of an arc), bevelled rim
   (cone) and the hole wall under it was meshed by SMLib face by face, 20–35 ms each, so the display
   of 200 rounded rims took 28 s CPU, as long as the fillet itself.
   - **Faces of revolution are meshed in CrispCAD** (`packages/exact/src/face-mesh.ts`,
     `revolutionMeshes`): a cylinder, cone, torus or surface of revolution between two full coaxial
     circles gets rows of points around its axis at its profile's positions (a line, or an arc found
     through the two circles and the face's middle and checked against seven points of the face),
     as many rows as the 0.01 mm chordal tolerance and 10° need along an arc. Faces whose circles
     connect share one point count, so a rim, its wall and the planar faces around them meet point
     for point; a chain any of whose faces fails a check is left to SMLib. Welding in `displayMesh`
     no longer builds string keys (0.66 → 0.2 s for 40 000 triangles).
   - **Measured** (Node, product path, shared M1 at load 20–40; plate with n holes, top edges
     filleted or chamfered 0.5 mm, or shelled; display CPU before → after, triangles):

     | Holes | Fillet | Chamfer | Shell | Plain |
     | ---: | --- | --- | --- | --- |
     | 50 | 7.20 → **1.00 s** (115 564 → 39 964) | 3.33 → **0.38 s** | 0.61 → **0.42 s** | 0.43 → 0.35 s |
     | 100 | 15.52 → **1.33 s** (230 964 → 79 764) | 5.63 → **0.77 s** | 1.17 → **0.77 s** | 0.78 → 0.76 s |
     | 200 | 28.13 → **2.04 s** (461 764 → 159 364) | 10.93 → **1.20 s** | 2.08 → **1.25 s** | 1.43 → 1.13 s |

     Display is now linear in the holes and a fraction of the kernel operation it follows (fillet of
     100 rims 11 s, of 200 rims 37 s). Under the tablet limits (at most 100 rounded rims or 160 shell
     faces) every display above takes at most about 1.3 s CPU on the M1, against 15.5 s before; the
     200-hole jobs on the debug page stay refused on tablets by the pre-flight, as designed, and their
     display (desktop or `exact-limits=none`) is about 2 s instead of 28 s. Display volume error
     1.9e-3–2.6e-3 (the chordal tolerance's, 36 points on a 2 mm hole instead of SMLib's 64).
     Bench: `experiments/exact-kernel/display-bench.ts`, raw data and details in
     [experiments/exact-kernel](../experiments/exact-kernel/README.md#rounded-and-bevelled-rims-phase-53-2026-11-27).
   - Tests: `tests/exact-face-mesh.test.ts` (a 25-hole fillet and chamfer: closed, counts pinned,
     every face of revolution meshed here, volume within 5e-3 of the exact one and of SMLib's mesh,
     every rounded-rim point on the exact rim to 1e-6 mm).
   Not done: the kernel operations themselves (`round_edges`, shell) stay superlinear and are what
   the tablet limits bound; faces of revolution bounded by anything but full circles (a hole that
   breaks through an edge) and free-form faces are still SMLib's, face by face; the browser page was
   not re-measured (the Node numbers are the display step the exact worker runs).
4. **Close the lab's last 11 catalog gaps. Done** (lab `b24fe9b95`, 2026-11-25; confirmed
   2026-11-27): sweeps along curved rails (3), holes drilled into side faces (2), a multi-loop
   sketch (1), lofts on non-XY planes (1), SMLib extrude errors (4). All 2,402 of 2,402 build on
   `smlib-native` with OpenCASCADE blocked, re-measured on lab `4bd3ee9c9` (every volume, area
   and box equal to the `763f97d2d` run to 1.1e-15). Root causes and fixes, all in the lab's
   native lowerer: the four extrude errors were outlines that touch themselves (a chevron meeting
   in one vertex, a closing edge running back along the first, two zero-width slits), which
   SMLib's `Polygon` rejects; they are split into simple loops. Side-face holes are drilled in
   OCCT's (u, v) face frame; a `moveTo` after drawn edges starts another loop (even-odd fill);
   loft sections on YZ and XZ use replicad's plane frames; `spine: 'helix'` sweeps are SMLib's
   twist deformation (transverse) or a 48-section-per-turn loft (axial). Against OCCT per part:
   volume within 2.7e-11 for eight of them, 1.5e-8 for the two transverse helices and 7.2e-6 for
   the axial one; the self-touching outlines lose OCCT's zero-thickness fins and slit walls (area
   −1.4e-3 to −7.2e-3, the merchandiser's box 40 mm, the fin's length). The table is in the lab's
   `docs/kernels.md`, "The last 11 catalog models". Nothing needed an `unsupported-feature`
   refusal, and the exact-kernel package did not change (its only part, the region order of the
   even-odd polygon profile, shipped in 0.1.1), so there is no new release to pin. The catalog
   cross-check was rerun on 0.1.9 (Phase 4, 2026-11-27). On our side, only the tram engine of
   the 11 converts completely; 8 use features CAD Script does not have (`helix` sweeps, side
   holes, several `moveTo` in one path, a YZ loft, a box over the limits) and stay converter
   failures.
5. **CAD Script journal export of parametric profiles and Booleans. Done 2026-11-27**
   (`packages/core/src/command-journal.ts`, rules in
   [TERMINAL-WORKSPACE.md](TERMINAL-WORKSPACE.md#journal-export)):
   - **Parameters** created in the journal (a new design, or new parameters in it) are tracked like
     bodies; later edits fold in. Rectangles and circles whose values are expressions of them, and
     extrusion distances, revolution angles and axis offsets, are exported with their expressions;
     each program begins with `param name: unit = expression;` for every parameter it uses
     (directly or through another parameter, in creation order), so the exported code object stays
     parametric (`parameters` overrides change it). Bindings make a parameter edit and every tracked
     body replay text; a parameter nothing exports stays replay text with its record.
   - **Booleans** (union, subtract, intersect) of portable bodies nest their inputs' programs as the
     Manifold evaluator does, then the boolean's transform; hole roles become
     `subtract(union(solids…), holes…)` (or `union(holes…)`); Booleans of Booleans nest, and
     separating one gives its inputs back as bodies of their own. A non-portable input or a later
     non-portable edit (reference, exact feature, a code object operand) makes the Boolean and all its
     inputs replay text; a hole that no portable Boolean takes stays replay text.
   - Checked as the sketch export is: every exported program is rebuilt with Manifold and compared
     with the recorded body in volume (1e-6 relative) and bounding box (1e-4 mm), for primitives,
     sketch features, parametric profiles on XY/XZ/YZ (extrusions, symmetric ones, revolutions with
     default and parametric axes) and Booleans (nested, transformed, hole roles, parametric hole
     cutter). `tests/command-journal.test.ts`: 13 tests (4 new, 2 rewritten for the new rules).
   Not done: parametric regions, outlines and paths (their polygons are only exported literal),
   mirrors, patterns, parameter bindings.

#### STEP import as exact bodies (document version 45). **Done 2026-11-27**

**Feasibility (step 1).** SMLib's STEP reader works in the wasm build, in Node and in the editor's
exact worker. Already in 0.1.7 `importStep` read every file tried; but it is lenient (a body it
cannot build is left out with a warning the package silenced) and joins several bodies into one
solid (fusing the 97-body pocket-watch assembly took 170 s, and the two touching bodies of the
Adafruit battery holder came back as one). Files read (Node, loaded M1, exact kernel 0.1.7/0.1.8):

| File (licence) | Writer | KiB | Bodies | Read | Re-exported STEP reads back |
| --- | --- | ---: | ---: | ---: | --- |
| Our own exports: box, filleted box, drilled plate, revolve, rotated sphere, shell+chamfer | CrispCAD/SMLib | 4–112 | 1–3 | 0.1–1.5 s | identical volume and area (1e-9), box (1e-6 mm) |
| Lab seed parts: M2 screw, NEMA 17/23, heat-set insert, SG90 horn and servo (MIT) | OpenCASCADE 7.6 | 9–1,437 | 1 | 0.1–10.4 s | yes, 0 to 2.4e-14 |
| SO-100 passive horn and moving jaw (Apache-2.0) | AP242 (Onshape) | 9–572 | 1 | 0.4–10.8 s | yes, ≤ 1.2e-12 |
| Adafruit battery holder 4×AA, DC toy motor (MIT) | AP214 (Fusion) | 85–217 | 2 | 2.8–3.7 s | yes, ≤ 3.3e-16 |
| Lab pocket watch (MIT) | OpenCASCADE 7.6 | 2,368 | 97 | 170 s (with the 0.1.7 fuse) | not tried |

Units are converted (an inch file reads as 25.4³ × the volume), assembly placements are applied,
names and colours are kept. Nothing needed OpenCASCADE.

**Kernel (lab, exact kernel 0.1.8).** `importStepBodies(data, {maxBodies})`: strict (smlibwasm's
`strict` mode), one solid per body in file order, nothing joined, names, colours and the reader's
repair notes; the whole file is refused for text that is not STEP, malformed or cut short
(`invalid-input`), no solid, an unreadable body, an open surface, a body still invalid after repair,
too many bodies (`unsupported`). Refusals leave no kernel objects behind. `importStep` is
unchanged. Lab `tests/step-import.test.ts` (14), 144 package tests, licence test green.

**Document (version 45).** `exact-body` nodes keep the body's B-rep as one-solid AP214 STEP text
written by the kernel (≤ 8 MiB; checked at import to read back with the same volume, area and
box to 1e-7 and 1e-6 mm), its exact measures at import and the kernel's display mesh (0.01 mm / 10°, closed, bounded
like a `mesh` node), plus the file's name, sha256, size and the body's index as `origin`. So a
document opens, displays, simulates and prints without the kernel (Manifold builds the stored
mesh), and exact work reads the B-rep. Documents reach 45 only by importing one; Undo returns to
the earlier version; older documents are unchanged. History archives store the B-rep (content
kind `brep`) and the display once, shared across revisions; model source writes
`exactBody(id, {...}, asset(id))`. Details: [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md#document-versions).

**Product.**
- Editor: **File › Import STEP as exact bodies…** and the palette entry; the generic **Import STL or
  STEP…** still imports STEP as reference surface meshes (assemblies, PCBs). The kernel chunk is
  fetched only then. Bodies keep the file's coordinates; the inspector names the file and body.
- Terminal and registry: `import step` (the editor asks for the file); headless runners take
  `import step <file>` where the host reads files (`CommandRunnerOptions.readFile`, the CLI).
- MCP `cad_import_step` (`name`, `base64`, `expectedRevision`, `preview`; one saved step) and CLI
  `crispcad import <project.bcad> <file.step>`.
- Exact `export step`, `measure exact`, `fillet`, `chamfer`, `shell` work on imported bodies, and
  so do Phase 5.1's `edges` and fillets/chamfers of chosen edges: an imported body is a leaf
  construction whose faces are named `<id>:f<k>` (stable, since its B-rep never changes). The exact
  backend caches read B-reps between requests (16 bodies, least recently used dropped; since
  2026-11-27 never one the current request needs).
- Kernel pin: the API came in lab release 0.1.8; CrispCAD pins 0.1.9 (Phase 5.1's release, which
  contains it). Document version 45, because 5.1 merged first with version 44.
- Limits: `maxStepImportBytes` (tablet 4 MiB, desktop 16 MiB) refuses a file before the kernel
  reads it; the request budget (60 s / 120 s) and the memory ceiling apply as for every exact job.
  Import cost about 1–3 s CPU per 100 KiB of STEP on the M1 (the 2.4 MB, 58-body Adafruit Feather
  board: 44 s CPU, a 4.9 MB document; [bench](../experiments/exact-kernel/README.md#step-import-2026-11-27));
  half of that since the speed-up below.
  At most 64 bodies per file. German translations for every message, the kernel's refusals included.

**Tests.** `tests/step-import-exact.test.ts`: export → import of a filleted box, a drilled plate and a
rotated cylinder agrees per body in volume and area (1e-9) and box (1e-6 mm), the Manifold display
within 2e-3, and a second export → import again; the Adafruit battery holder (two bodies, names,
colours); fillet, chamfer and shell of an imported block at the closed forms (1e-8); transform;
save/load, model source, history archive with shared B-rep and mesh, Undo; refusals (not STEP,
malformed, cut short, no solid, unknown surface entity, sheet, missing face, empty, wrong
extension, tablet size limit, in German) leave the model unchanged; registry with and without a
file reader, MCP preview/commit/refusal and the CLI verb. Browser:
`tests/browser/step-import-exact.spec.ts` on the `ipad` project.

**Body names in STEP export. Done 2026-11-27** (exact kernel 0.1.10). Export wrote every body as the
kernel's `part`, so a round trip lost the names. CrispCAD now passes each body's solid with its name
and colour to the kernel's new `exportStep([{solid, name, color}], {product})`: one product (the
document title when there are several bodies, else the body's name) with one named, coloured solid
per body. The touching-bodies check is unchanged. Import reads the names and colours back, so
export → import → export keeps them (`tests/step-import-exact.test.ts`). Stored exact bodies keep
their B-rep exactly as before (`storedBody` still writes the single-solid form, `part`), so saved
geometry does not change.

**Import speed (2026-11-27).** Profiled phase by phase in CPU time
(`experiments/exact-kernel/step-import-profile.ts`, before and after measured in one run on the same
bodies; M1 at load average 70–300, so CPU, not wall time). The Feather board's 38.5 s went to the
kernel's read of the file 7.4 s, measures 1.5 s (almost all the exact box), the stored STEP written
3.9 s, that STEP read back for the check 11.1 s, display tessellation 14.5 s (one 337-face USB
connector alone 9.6 s at 10°). Changes, all in CrispCAD (`packages/exact`):
- **No read-back at import.** The check that the stored STEP rebuilds the body moved to where the
  stored B-rep is read: every read (`readStoredBody`, behind the B-rep cache) compares the solid with
  the measures stored at import (volume and area 1e-7, box 1e-6 mm, as before) and refuses exact work
  on a body that differs, naming it (German too). The import's read was repeated by the first exact
  request anyway; now that request's read is the check. Documents are unchanged; it also catches a
  stored B-rep that was edited by hand. The cache is keyed by B-rep and measures.
- **Display of new imports at 0.01 mm / 30°** (`STEP_IMPORT_DISPLAY_TOLERANCE`; exact features keep
  0.01 mm / 10°). SMLib keeps the 0.01 mm chord at any angle (measured on cylinders of radius 0.3, 1
  and 5 mm: 16, 32 and 64 sides, sagitta ≤ 0.0067 mm); the 10° only multiplied the triangles of small
  round features. Feather: 68,994 → 23,036 triangles, display 14.5 → 6.7 s. Bodies imported earlier
  keep their stored display.
- **The B-rep cache keeps every body of a request.** Measuring the 58-body board with 16 kept read
  42 bodies twice per request.

| File (MIT, Adafruit) | KiB | Bodies | Import CPU before | after | Display triangles before → after |
| --- | ---: | ---: | ---: | ---: | ---: |
| 830 battery holder 4×AA | 217 | 2 | 3.96 s | 2.86 s | 2,276 → 2,068 |
| 711 DC toy motor | 85 | 2 | 2.50 s | 1.44 s | 9,808 → 4,804 |
| 3777 TT motor | 110 | 8 | 2.63 s | 1.73 s | 12,006 → 8,696 |
| 4884 Feather RP2040 | 2,386 | 58 | 38.5 s | 19.5 s | 68,994 → 23,036 |

The rest is the kernel's own work: reading the file (SMLib's STEP reader, the smlibwasm JavaScript
and WebAssembly that the lab pins byte for byte to the npm package and its source build, so it is
not changed here; it already builds a repeated body once and places copies), writing the stored
STEP and the exact box. A strict and a lenient read of the stored STEP cost the same (8.5 s for the
58 bodies). No lab release was needed. Not done: parallel import (one exact worker per tablet; a
second SMLib instance would double the memory the ceiling allows); a 19.5 s CPU import is still
over a tablet's request budget under heavy load, but within it on an idle M1-class device.

**STEP import on tablets (2026-11-28).** Measured in the built editor in the shared Chromium with the
iPad Pro 11 emulation and CDP `Emulation.setCPUThrottlingRate` 4
(`experiments/exact-kernel/browser-step-import.mjs`, results in
`results/browser-step-import-throttled.json`). Chromium applies the throttle to the page only: for
the exact (and geometry) worker it answers "Operation is only supported for pages, not workers", so
the worker's numbers below are an unthrottled M1's, and a tablet-class CPU at a quarter of that
speed would take about four times as long. Honest numbers, M1 at load average 8–11:

| File (MIT, Adafruit) | Bodies | Worker run (unthrottled) | Choose → bodies on screen | Main thread blocked, total (longest), before → after |
| --- | ---: | ---: | ---: | --- |
| 4739 MPM3610 5V buck | 23 | 0.8–1.1 s | 1.8–2.6 s | 0.88 s (0.57 s) → 0.73–1.16 s (0.39–0.87 s): no change beyond noise |
| 4884 Feather RP2040 | 58 | 5.0–7.0 s | 6.9–9.7 s | 2.29 s (0.96 s) → 1.58–1.86 s (0.61–0.69 s) |

Node, same files (CPU, load 8): MPM3610 2.7 s (the kernel's read of the file 1.6 s, exact boxes
0.3 s, stored STEP 0.6 s, display 0.3 s); Feather 9.5 s (read 3.7, boxes 0.7, stored STEP 1.8,
display 3.3 s, 2.5 s of it one USB connector). Under heavy load the same import took 19.5 s CPU
(the figure above). What changed:
- **Progress and cancel.** The worker reports the read and each body as it is stored and meshed
  (`ExactRunOptions.progress`, posted as `{request,progress}` while the kernel keeps working); the
  status bar's exact chip says "STEP import on the exact kernel: body 12 of 58… 8 s" (German too)
  and keeps its Cancel, now a 44 px target on touch screens (it was 20 px). Cancel ends the worker;
  nothing is imported and the history is unchanged (`tests/browser/step-import-progress.spec.ts`,
  desktop and `ipad`: cancel the Feather board by touch mid-way, then import the MPM3610's 23
  bodies). While the worker ran the page stayed responsive: after one task of up to 0.7 s at 4× when the file
  is handed over (the test harness building the 2.4 MB file in the page, hashing it and posting it
  to the worker), no long task until the result arrives.
- **Main thread after the result.** Saving the document (`serializeDocument`, run for the autosave)
  replaced every display buffer's token with one `replace` over the whole text, 116 scans of a
  3.7 MB document for the Feather board; one pass now, the same text byte for byte (Node: 175 →
  48 ms, MPM3610 16 → 7 ms; test against the old serializer on two real imports). At 4× that is
  the drop in main-thread time above. What remains on the main thread is the commit (document
  check and copy, ~0.35 s at 1×), outline edges and, in this software-rendered Chromium, shader
  compilation for the first frame (`getProgramInfoLog`, 0.4–2 s, up to 10 s at load 140), which a
  real GPU does far faster.
- The worker's own time is SMLib's (read, exact box, STEP writer, tessellation), pinned byte for
  byte; it was not changed. Repeated bodies are already cheap (26 copies of one 44-triangle part
  on the Feather board cost 0.3 s together); the cost is in a few large unique bodies.

Not done: throttling the worker itself (Chromium does not allow it; measure on an iPad, Phase
7.3), a second worker for parallel import, a lighter commit for many-body imports.

Left open: ~~assemblies import as separate bodies without their product structure~~ (done
2026-11-27 with exact kernel 0.1.11 and document version 50: the file's assembly becomes named
groups, see [Assemblies](#assemblies-document-version-50-done-2026-11-27)); files with surfaces only (no solid) are refused,
not imported as reference surfaces (the mesh importer does that); faces of many holes in imported
bodies use the same display path as exact features.

### Phase 6: kernelCAD's engineering layers

Each is reimplemented or ported from MIT plain TypeScript, never through OpenCASCADE,
with headers kept and listed in THIRD-PARTY-NOTICES.md. The lab's guides are the
reference for each.

1. **Drawings from exact edges:** dimensions, measurements and drafting review (lab
   guides `dimensions-measure-drawings*`, `drafting-review*`). Hidden-line views
   computed from the exact B-rep, not from the mesh. Coordinate with
   [DRAFTING-ROADMAP.md](DRAFTING-ROADMAP.md). **Hidden-line views and exact measures done
   2026-11-27** (exact kernel 0.1.9, no new kernel release; see
   [Drawings from exact edges](#drawings-from-exact-edges-done-2026-11-27)). **Automatic
   dimensions, hole callouts, ellipses, exact sections, cone and torus outlines, SVG and DXF export,
   MCP and CLI access done 2026-11-27** (document version 48; see
   [Exact drawings: dimensions, sections and exchange](#exact-drawings-dimensions-sections-and-exchange-document-version-48-done-2026-11-27)).
   **Datums and geometric tolerances on exact faces and edges, cosmetic threads and thread callouts,
   and DXF `DIMENSION` entities done 2026-11-28** (document version 52; see
   [Datums, tolerances, thread symbols and DXF dimensions](#datums-tolerances-thread-symbols-and-dxf-dimensions-document-version-52-done-2026-11-28)).
   Annotation IDs, ordinate and chain dimensioning styles and DWG export are still open.
2. **Hole-driven fastening:** metric clearance holes and a standard parts library
   (screws, nuts, washers) with ISO thread tables as data (`hole-driven-fastening`,
   `metric-clearance-holes`, `standard-parts-library`). **Done 2026-11-27** (document version 47; see
   [Hole-driven fastening](#hole-driven-fastening-document-version-47-done-2026-11-27)).
3. **Manufacturing checks beyond FDM:** CNC internal corner radius, edge-radius
   check, wall thickness measured on the exact body (`cnc-internal-corner-radius`,
   `edge-radius-check`, `fdm-design-rules`). **Done 2026-11-27** (exact kernel 0.1.10, no new kernel
   release; see [Check for manufacturing](#check-for-manufacturing-done-2026-11-27)).
4. **Assemblies:** configurations, exploded view, mechanism validation and the
   planetary/ring-gear preset from [KERNELCAD-REVIEW.md](KERNELCAD-REVIEW.md#remaining-backlog-from-the-plan);
   step 5 of [PARAMETRIC-CAD-STRATEGY.md](PARAMETRIC-CAD-STRATEGY.md#delivery-order-and-acceptance). **Done 2026-11-27** (document version 50, exact
   kernel 0.1.11; see [Assemblies](#assemblies-document-version-50-done-2026-11-27)). **Linked
   instances, mates, a turning planetary carrier and exact edges on exploded sheets done 2026-11-28**
   (document version 51, no new kernel release; see
   [Linked instances and mates](#linked-instances-and-mates-document-version-51-done-2026-11-28)).
5. **Smaller tools:** split by plane, multi-material inspection, MCP STEP evidence and
   surface-blend tools. **Done 2026-11-27** (document version 49 for split; see
   [Smaller tools](#smaller-tools-phase-65-document-version-49-done-2026-11-27)).

#### Drawings from exact edges. **Done 2026-11-27**

**What it is.** An assembly drawing sheet can take its lines from the exact B-rep instead of the
display meshes: **Exact edges (B-rep)** in the drawing dialog. The top, front and right views then
show each body's B-rep edges and the silhouettes of its curved faces, with hidden-line removal; a
hole is one circle of its exact radius (drawn as a true circle or arc in the preview and as Bézier
arcs in the PDF), not the chords of its display mesh, and a cylinder's outline lies on its exact
radius. The sheet adds an isometric view in the free top-right corner (visible lines; at the
sheet's scale when it fits, otherwise smaller and marked "not to scale"; none when a section uses
that corner), and two notes from exact geometry: which bodies were drawn from exact edges, and the
exact overall size with the full cylindrical holes grouped by diameter ("Holes 2 × Ø5 mm"). Model
edge dimensions measure exact straight edges, and curve dimensions (radius, diameter, arc length)
match the authored circle or arc to an exact arc of the same centre and radius; dimensions saved on
mesh sheets resolve on exact sheets and back.

**No silent fallback.** A body the exact kernel cannot build (an imported mesh, a feature it
refuses, a body over the limits below) is projected from its display mesh in the same hidden-line
pass, so it still hides and is hidden by the others, and the sheet names it: "Edges: exact B-rep
for 2 of 3 bodies; from the mesh: Bracket scan". If the kernel itself fails to load or run, the
dialog shows "Exact edges are unavailable: …" and draws nothing exact. Without the checkbox the
mesh projection is unchanged and the kernel is never fetched.

**Design.**
- Kernel side (`packages/exact/src/drawing.ts`, exact request `drawing`): per top-level body, the
  kernel's `topology(solid)` (curve kinds, sample points, circle centre/radius/axis, the faces each
  edge bounds; surface kinds with cylinder/sphere radius and axis), the exact bounding box, and a
  face-wise mesh whose triangles know their face (`facewiseMesh(…, {faces: true})`, the same path as
  the many-hole display mesh) at a chord tolerance of max(0.01, 2e-4 × diagonal) ≤ 0.05 mm. Each
  body is built in its own scope; a body that fails becomes `{id, name, code, message}`; fatal kernel
  errors are rethrown. Types are plain data in core (`exact-drawing.ts`).
- Projection (`packages/editor/src/exact-drawing-projection.ts`, original code, in the assembly
  projection worker): candidates are exact edges (lines as two points; circles resampled from their
  exact centre, radius and axis with the view's extreme points added), skipping edges between
  coplanar planes, plus silhouettes: mesh sides inside one curved face where it turns from facing
  the viewer to facing away, moved onto the exact generator (cylinders) or the exact outline circle
  (spheres); cones, tori and splines keep the mesh's chord tolerance and are counted in the
  projection report. Occlusion is tested chord by chord against all triangles in a 48 × 48 grid
  with a depth tolerance of twice the chord tolerance. A triangle side along a curved B-rep edge
  hides nothing within twice the chord tolerance (the exact curve bulges past the chords); along a
  straight edge (two planes) the margin is 1e-6 mm, so occlusion boundaries of planar parts are
  exact. Along each line, hidden or visible runs shorter than three margins next to the other kind
  are merged (tangent-edge grazing, hidden lines meeting the face that hides them). Coincident lines
  are drawn once (nearest first), hidden pieces along visible lines are dropped, and arcs of one
  circle are merged, visible over hidden. Face-on circles and sphere outlines come out as arcs
  (centre, radius, start, sweep), edge-on and oblique curves as polylines.
- Sheet (`exact-drawing-layout.ts`, called from `layoutAssemblyDrawing`): arcs become
  `DrawingCircle`s with optional `arc` and `hidden` (PDF: Bézier quarter-turn segments, dashed when
  hidden; preview: SVG arcs). The editor keeps the exact data per document (one `drawing` request
  per model state), the projection client caches by it, and **Export drawing set (PDF)** uses the
  same choice.
- Not persisted: the choice is a preference of the editor session (a view setting, not model
  history), so no document version changes and saved sheets are unchanged.
- Kernel API: `topology()` and the smlibwasm part's per-face meshes (already used by the display
  path) were enough, so the lab needed no exact HLR or silhouette API and no release; CrispCAD stays
  on 0.1.9.

**Limits.** At most 2,000 faces and 6,000 edges per body and 400,000 triangles per drawing (more:
that body from its mesh, named); bodies drawn from the mesh keep the mesh path's 100,000-triangle
limit; the projection has the mesh path's visit budget ("exceeds the drawing detail limit"). The
request runs in the exact worker under the tablet limits (memory ceiling, 60 s budget). Measured on
the M1 under load: a filleted block (26 faces) 0.6–1.0 s in the kernel and 0.2–0.9 s projecting four
views; a 200 × 100 plate with 50 holes 1.1–2.0 s and 0.7 s.

**Tests.** `tests/exact-drawing.test.ts` (8): a plate with a through and a blind hole (circle
radii, visible and hidden circles in the top view, hole walls as hidden lines at exactly x ± r,
no dashes along the outline, measures); a 12-segment cylinder whose outline is at r on the exact
path and at r cos 15° on the mesh path; a rotated sphere as one outline circle in every view; an
edge clipped behind another body at exact positions; an imported mesh drawn from its mesh and named,
in English and German; the sheet (circles, dashed hidden circle, notes, isometric view, PDF arcs
and dashes, no hidden lines when switched off); edge and curve dimensions on exact geometry, also
read back on the mesh path; a filleted block with four quarter arcs of radius 2 per view and its
outline on the exact extent. Browser: `tests/browser/exact-drawing.spec.ts` on the `ipad` project
(kernel fetched only on the checkbox, circle of radius 5 at 1:1, notes, isometric view, hidden lines,
PDF with arcs, back to the mesh projection).

**Left open** (most of it closed by the follow-ups below). Drafting review (annotation IDs,
overrides, datums and tolerances, baseline/chain/symmetry styles); exact edges on sketch-extrusion
sheets (their lines already come from the authored sketch); exact silhouettes of spline surfaces
and surfaces of revolution (at the chord tolerance today).

#### Exact drawings: dimensions, sections and exchange (document version 48). **Done 2026-11-27**

**What it is.** Follow-ups to the exact drawing above, in the order they were asked for:

1. **Automatic dimensions** (the sheet's **Automatic dimensions** checkbox, on by default for a
   new exact sheet): the exact overall size (X under the front view, Z beside the right view, Y
   under the right view or beside the top view), hole positions as baseline dimensions from the
   left and bottom edges of the view that sees the hole end-on (extension lines from the outline,
   the hole's centre line run out to it, centre marks on every hole), diameters of the remaining
   full circles and radii of arcs (fillets), grouped and counted ("4× R2"). Vertical dimensions
   are written turned. Values come from the B-rep (axis origins, radii, the exact bounding box) and
   carry no unit: the sheet states millimetres.
2. **Hole callouts** for standard holes (document version 47), in ISO 129-1 order and in words,
   since the sheet font has no counterbore or depth symbols: `4× M5 clearance Ø5.5 thru`,
   `M4 clearance (close fit) Ø4.3 × 6 deep`, `2× M6 tapped, drill Ø5 × 12 deep`,
   `M5 counterbore Ø5.5 thru` / `c'bore Ø10 × 5.4 deep`, `M5 countersink Ø5.5 thru` /
   `c'sink Ø10.4 × 90°`, `M3 heat-set insert pocket Ø4 × 6.7 deep`. A hole node is matched to its
   circle by its world mouth (`nodeWorldFrame`), axis and bore; equal holes are counted; a hole
   inside a pattern or mirror is called out by its diameter. German: `4× M5 Durchgangsbohrung
   Ø5.5 durchgehend`, `Flachsenkung`, `Kegelsenkung`, `Gewinde … Kernloch`.
3. **True ellipses**: circles seen at an angle (in the three views and the isometric view) and the
   ellipses where a plane cuts a cylinder (a B-rep `ellipse` edge between a plane and a cylinder,
   rebuilt from the cylinder's axis and radius and checked against the kernel's samples to 1e-6)
   are elliptical arcs: SVG elliptical arcs and DXF `ELLIPSE` entities (exact), PDF Bézier curves
   as the affine image of the circle's (within 2.7e-4 of the major semi-axis), R12 DXF polylines
   within 0.01 mm. Hidden and visible parts of one ellipse are merged like circular arcs.
4. **Exact sections**: with exact edges a section view (straight or with up to four jogs) is drawn
   from the exact cut faces: every body is split by each leg's plane in the kernel
   (`splitByPlane`), and the cut face's edges come back as lines, circles (exact centre and radius)
   and plane–cylinder ellipses. They are clipped to the leg's span along the section (circles and
   ellipses solved exactly at the jog coordinates), hatched against the curves sampled within
   0.001 mm, and the jog line is drawn only where one leg has material and the other has none. A
   body the kernel cannot build or cut is drawn from the mesh slice in the same view.
5. **SVG and DXF export** of a sheet (its views page; parts list pages stay in the PDF): **Export
   drawing SVG** (millimetre paper, 297 × 210 mm at actual size) and **Export drawing DXF** with
   **DXF version** R2000 (AC1015, handles, owners, subclass markers, `$INSUNITS` 4) or R12
   (AC1009), both in paper millimetres at 1:1, so the views keep the sheet's scale. Circles and arcs
   are `CIRCLE` and `ARC`, ellipses `ELLIPSE` (R2000), text `TEXT` (turned where the sheet turns
   it, code page 1252, `\U+` escapes in R2000), and each line kind has a layer with the PDF's
   linetype and weight (`VISIBLE`, `HIDDEN` dashed, `CENTER`, `DIMENSIONS`, `SECTION`, `HATCH`,
   `CUTTING_PLANE`, `BORDER`, `TEXT`). The writer is ours (`drawing-dxf.ts`), no dependency.
6. **Cone and torus outlines on the exact surface**: a cone's silhouette points are moved onto the
   exact generator through its apex (the apex and half-angle follow from the face's point, normal
   and axis); a torus's onto the exact outline point of the tube circle through them, choosing
   between the outline at the point's angle around the axis and at its angle around the tube (the
   tube circles that are outline as a whole when the axis lies across the view); seen along its
   axis a torus's outlines are the circles R ± r, drawn as arcs. The report's count of
   tessellated silhouettes now covers only surfaces of revolution and splines.
7. **MCP and CLI**: the read-only MCP tool `cad_drawing` (`format` pdf, svg or dxf; `sheet` by id
   or title, or a default A4 assembly sheet at the largest scale that fits; `exact`,
   `autoDimensions`, `scale`, `hiddenLines`, `zones`, `dxfVersion`) returns the file as base64 with notes
   (bodies drawn from exact edges or meshes, dimensions placed and left off), and the CLI verb
   `drawing <project.bcad> <out.pdf|out.svg|out.dxf> [--sheet …] [--scale 1:2] [--mesh]
   [--no-dimensions] [--dxf r12|r2000] [--no-hidden] [--zones]` writes it.
8. **Saved choice** (document version 48): an assembly sheet stores `exactEdges` and
   `autoDimensions` (see [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md#document-versions)), so a
   saved exact sheet opens exact and **Export drawing set (PDF)** projects each sheet the way it
   was saved (exact sheets and mesh sheets in one set). A new sheet starts from the editor's last
   choice; a sheet saved without it keeps the earlier document version.
9. **Menu**: **Export drawing (PDF, SVG or DXF)…** in the shared editor menu (section "Drawings and
   checks") opens the first exact (else the first) saved sheet, or a new exact assembly sheet,
   with the export controls in view.

**Placement without overlaps.** Each dimension is tried on its view's sides in a preferred order
(for holes, the side nearer the hole first), in tiers 8 mm from the view and 7 mm apart; leaders
(callouts, diameters, radii) try ten directions and five lengths, first off the view, then within
their own view but never across its outline. A place is taken only if the text touches nothing
already there (views, the isometric and section views, the cutting line, saved dimensions, other
texts and dimensions, the frame and title block) and no line crosses a text. View labels and the
notes are placed after the dimensions (labels above the view and its dimensions, else below; the
notes block where the old notes stood, else top right or under the title). What finds no room is
left off and counted on the sheet ("Automatic dimensions: 2 left off for lack of room"), never
drawn over something else. The unit test checks that no two texts on a dimensioned sheet overlap.

**Design.**
- Projection (`exact-drawing-projection.ts`): edge conics carry U and V (circle: U ⟂ V, both r;
  plane–cylinder ellipse: semi-axes r / |cos| and r); face-on circles stay arcs, others are
  converted to the canonical form DXF uses (`drawing-conic.ts`: major semi-axis, ratio, parameter
  counter-clockwise on paper) and merged per ellipse. The projection also reports, per view, the
  cylindrical holes seen end-on (centre, radius, visible rim) for the dimensions.
- Sheet: `DrawingLayout.ellipses`, `DrawingText.angle`, `DrawingLayout.autoDimensions` (the
  placement report); `drawing-auto-dimensions.ts` (placement, callouts), `exact-section-view.ts`
  (exact section curves, clipping, jog lines, hatching), `drawing-svg.ts`, `drawing-dxf.ts`.
- Kernel side: the exact request `section` (`packages/exact/src/section.ts`; at most five planes
  and 4,000 cut-face edges per body; a body that fails is reported with the reason). The editor
  caches the cut faces per document and cut, as it caches the drawing data. Kernel 0.1.10 needed
  no change (`splitByPlane` and `topology`).
- Headless: `@brickwright/cad-editor/drawing` (`drawing-render.ts`: the sheet a request names, its
  section, layout with fitting, and the writers) is what the MCP tool and the CLI use; the MCP
  geometry worker slices the section mesh (`slice` analysis).

**Tests.** `tests/exact-drawing-followups.test.ts` (8): the drilled plate (four M5 clearance holes
and an M5 counterbore) with overall size, positions 10/40/70 and 7.5/25/42.5, both callouts,
turned vertical text, no overlapping texts, and German; callouts for every hole type; a cylinder
tilted 30° with ellipses of ratio cos 30° (top) and sin 30° (front), iso ellipses of ratio 1/√3,
the canonical form against the conjugate form, PDF Bézier error, SVG arcs, R2000 `ELLIPSE`
entities and R12 polylines within 0.01 mm; cone generators to 1e-9 and torus outlines (circles 15
and 9 seen along the axis, tube circles and tangent lines from the side); exact sections (cut-face
lines at the hole walls, ellipses of semi-axes 6 and 3 for a hole at 60° to the plane, hatching that
stops at the hole, a stepped cut with no jog line where both legs are solid); DXF R2000 and R12
parsed back (version, units, handle seed, `CIRCLE` radii, layers, turned and Latin text) and read by
acad-ts with the same entities, and SVG; version 48 (save, parse, Undo, refusals) and the menu
entry; MCP `cad_drawing` (default sheet at 2:1, notes, DXF circle and callout; mesh SVG; unknown
sheet) and the CLI verb. The exact-drawing tests above still pass. DXF R2000 and R12 files from the
CLI also pass ezdxf 1.x's strict reader and audit with no errors or fixes (checked by hand, not a
dependency). Browser: `tests/browser/exact-drawing-export.spec.ts` on `ipad` (automatic dimensions
in the preview, turned text, SVG and R12 DXF downloads read back, the choice saved with the sheet).

**Left open.** Ordinate and chain dimensioning styles; dimensions on sketch-extrusion sheets from
exact edges; spline-surface outlines; DWG export of sheets; layouts in the DXF (the reading
application creates them); several pages in one SVG or DXF (parts lists are in the PDF only).
Tolerances and datums, thread symbols and DXF `DIMENSION` entities were done next (document version
52, below).

#### Datums, tolerances, thread symbols and DXF dimensions (document version 52). **Done 2026-11-28**

**What it is.**
1. **Datums and geometric tolerances** on exact assembly sheets: in the drawing dialog,
   **Datums and tolerances** › **Add datum or tolerance**, tap a face or edge in a view (the nearest
   outline; a face seen edge-on first, then an edge, then other faces; everything near the tap is
   offered in **Attached to**), then tap where the symbol goes. A datum is an ISO 5459 datum feature
   symbol (the letter in a square frame, a leader and the datum triangle standing on the feature);
   a tolerance is an ISO 1101 feature control frame: one of the 14 characteristics (straightness,
   flatness, circularity, cylindricity, profile of a line and of a surface, parallelism,
   perpendicularity, angularity, position, concentricity, symmetry, circular and total run-out),
   the tolerance with an optional Ø zone and Ⓜ/Ⓛ modifier, and up to three datum letters. Form
   tolerances take no datum; orientation, location (except position and profiles, where datums are
   optional) and run-out need one. The leader ends on the face's projected outline (or on the edge)
   in the chosen view, at the point nearest the symbol. German for everything.
2. **Stable references, never re-bound.** A datum or frame stores its target by stable name
   (`<node>:f<k>` for a face, `faceA+faceB[@k/n]` for the edge two faces share, the document
   version 44 naming of [exact-edge-references.ts](../packages/core/src/exact-edge-references.ts)).
   Every drawing resolves the name on the exact B-rep as it is now, so a parameter edit or a moved
   hole moves the leader with its face. A name that does not resolve (the face is gone, the two faces
   no longer meet or meet at another number of edges, or the body is drawn from its mesh) is drawn
   crossed out on the `REFERENCE_ERRORS` line kind with the reason ("Datum B: reference lost (Hole
   face 3 no longer exists)"), the list marks it **Reference lost**, and the sheet cannot be exported
   until it is placed again or removed. It is never attached to another face or edge.
3. **Thread symbols for standard tapped holes** (document version 47 `hole` nodes), ISO 6410-1:
   seen along the axis, a thin 3/4 circle of the major diameter around the tap drill circle (open in
   the upper right quadrant; dashed where the drill's rim is hidden); from the side, two hidden thin
   lines of the major diameter along the thread and, for a blind hole, a hidden line across its end.
   The callout is the ISO 965-1 designation and the thread depth with the depth symbol, then the tap
   drill: `M4×0.7 - 6H ↧ 8` / `tap drill Ø3.3 ↧ 8`, through holes `M6×1 - 6H thru`. The depth symbol
   (and the characteristic symbols and modifier circles) are drawn as lines, since the sheet font
   (Helvetica, WinAnsi) has none; text either side is placed with Helvetica's advance widths.
4. **DXF `DIMENSION` entities** (R2000): every dimension the sheet draws (automatic overall size and
   hole positions, diameters and radii of non-hole circles and arcs, saved model edge and curve
   dimensions, sketch-sheet view sizes and saved sketch dimensions) is a `DIMENSION` entity (rotated,
   aligned, diameter or radius) with its definition points, the text as drawn, the model value as
   its measurement and a DIMLFAC override (1 / scale, XDATA `ACAD`/`DSTYLE`), and its lines and text
   are the geometry of its own anonymous block `*D1`, `*D2`, … (block record, `BLOCK` with flag 1),
   not repeated in `ENTITIES`. Arc lengths (no R2000 entity), hole callouts, datums and frames stay
   lines and text. R12 files keep dimensions as lines and text.

**Design.**
- Core (`drawing-sheet.ts`): `DrawingDatum`, `DrawingToleranceFrame`, `gdtCharacteristics` and the
  rules above; `checkDrawingSheets` accepts `datums`/`tolerances` only in version 52 on assembly
  sheets with `exactEdges`. `saveDrawingSheet` raises the document to 52 only for such a sheet.
- Exact side: the `drawing` request now lowers every body with face names (the same naming as edge
  references) and reports each face's `name`; geometry, meshes and every other field are unchanged.
  The projection carries the bodies' named faces and edges (`topology`) back to the sheet.
- Editor: `drawing-gdt.ts` (resolution, anchors, symbols, crossed-out markers, picking candidates),
  `drawing-gdt-controls.ts` (the dialog section, 44 px controls, touch first),
  `drawing-symbols.ts` (Helvetica widths, depth symbol, the 14 characteristic symbols),
  `drawing-threads.ts`, and `DrawingLayout.dimensions` (each dimension's kind, points, value and
  the very path and text objects that draw it) used by `drawing-dxf.ts`. Two line kinds only some
  sheets have (`THREAD`, `REFERENCE_ERRORS`) enter the DXF layer table and SVG style only when used.
- Unchanged files: a sheet without dimensions exports byte for byte as before (R2000 and R12; the
  test pins the SHA-256 of the drilled plate's exact and mesh sheets and of a mesh sheet with a
  tapped hole, taken before the change), and every R12 file without tapped holes is unchanged.

**Tests.** `tests/drawing-gdt.test.ts` (5): datums A and B and a flatness and a position frame
(Ø0.1 Ⓜ A B) on the drilled plate by face name, the datum triangle on the top face's line in the
front view, frame cells, picking order (the edge-on face first, edge references offered), an edge
reference resolving to one edge, the leader following a moved hole, PDF/SVG/DXF; a deleted hole's
datum and frame crossed out with the reason (English and German), no leader drawn, export refused,
a stale edge reference; version 52 save, parse, Undo, unchanged nodes, and twelve refusals; thread
callouts (English and German) and the thread's 3/4 circle (radius 2, around the Ø3.3 drill), hidden
side lines at x = 15 ± 2 from z = 5 to −3 and the end line, the THREAD layer arc in DXF; nine
`DIMENSION` entities with blocks `*D1…*D9`, measurements 7.5…80, DIMLFAC 1, block records, lines and
texts moved into blocks (none lost against R12), read by acad-ts; sketch sheets with rotated,
aligned, diameter and radius dimensions; the byte-identical SHA-256 checks. The v48 tests were
updated for the new tapped-hole callout and for turned dimension text now inside `DIMENSION`
entities (R2000). DXF files with dimensions, datums and frames pass ezdxf 1.4.5's strict reader and
audit with no errors or fixes (checked by hand in a throwaway venv, not a dependency). Browser:
`tests/browser/drawing-gdt.spec.ts` on `ipad` (tap the top face, datum A, flatness 0.05, DXF R2000
with `DIMENSION` entities, saved and drawn again on reopening). `npm run verify:brickwright` has a
version 52 case.

**Left open.** DWG export of sheets. An MIT route exists: acad-ts 3.9.0 (MIT, already a
dependency) has the `DwgWriter` the sketch DWG export uses (`encode-sketch-dwg.ts`, AC1032, in a
worker); a sheet writer would map the layout's lines, arcs, ellipses and text onto it the way
`drawing-dxf.ts` does. Not done here, and it could only be read back by acad-ts itself (no independent
MIT/BSD DWG reader is at hand). Also open: the DXF `TOLERANCE` entity (frames are lines and text: its
`gdt` font codes render differently per application) and `ARC_DIMENSION` (needs R2004+); datums
and tolerances on sketch-extrusion and mesh sheets (they need exact names); placing them from the
terminal, MCP or CLI was added later (handoff task 7); thread lengths shorter than the hole (the node stores none) and modelled threads; datum
targets, composite frames, projected zones and all-around symbols; automatic placement that keeps
other annotations clear of a datum or frame placed later (automatic dimensions avoid them, but a
datum placed on top of a dimension is drawn there).

#### Hole-driven fastening (document version 47). **Done 2026-11-27**

**What it is.** A **standard hole** is a `hole` node (a cutter with the hole role) made from the
ISO tables: clearance (ISO 273 close, normal or loose), tapped (the coarse-thread tap drill),
counterbore (DIN 974-1 seat for ISO 4762 heads), countersink (90°, to the ISO 10642 head) and a
heat-set insert pocket. It cuts the body it is drilled into (joining an existing solid/hole union
or forming one), along any axis. **Fasten** reads a hole's standard and places the stack it is made
for: counterbore → ISO 4762 socket head on the counterbore floor; countersink → ISO 10642 flush
with the face; through clearance → ISO 4017 hex bolt with ISO 7089 washers and an ISO 4032 nut;
tapped → the longest stocked screw the hole takes; heat-set pocket → the insert, flush. Bolts take
the shortest stocked length reaching two pitches past the nut (the lab guide's M5 lap joint, 12 mm
grip, gives M5 × 25 with 6.3 mm out; its flange, M6 × 20). A family or mode that does not fit the
hole is refused with the reason; a grip no stocked length reaches names the length it needed.
**Standard parts** (socket head, button head, countersunk, hex head, set screw, hex nut, washer,
heat-set insert; M2–M20 where stocked; stocked lengths per thread) are inserted with ISO
dimensions anywhere.

**Design.**
- Tables as data: `packages/core/src/fastener-tables.ts` (ISO 261 pitch, ISO 273, tap drills,
  ISO 4762/7380-1/10642/4017/4026 heads, ISO 4032 nuts, ISO 7089 washers, stocked lengths: rows
  ported from the lab's `fastenerStockTables`/`fastenerIsoDims`/`holeInsert` with headers kept,
  THIRD-PARTY-NOTICES.md; counterbores and heat-set inserts added. Heat-set inserts have no ISO
  standard: typical catalogue pockets, labelled so). Nominal values, not certified geometry.
- `packages/core/src/fasteners.ts` (original): `standardHole` resolves the dimensions, which are
  stored on the node, so a later table change never moves saved geometry. The cutter's profile
  (`holeProfile`, mouth at the origin, axis -Z, 0.2 mm past the mouth and past the far face of a
  through hole) is revolved by **both** kernels: Manifold for display, SMLib for the exact path,
  where the walls are true cylinders and the countersink a true cone (tested on the topology).
  `planFastening` picks the stack; `nodeWorldFrame` composes the hole's transform with the
  unions above it (refused when scaled, or inside a mirror/pattern/exact feature) and the parts are
  placed in that frame (`insertPlaced`, one Undo step).
- Standard screws build on the shape library's screw generator ([SCREW-REDESIGN.md](SCREW-REDESIGN.md)):
  the ISO head (dk, k), socket (s, t) and coarse pitch go into a version-2 screw recipe (ISO 68
  thread depth 0.61343 P, root overlap 0.15 P), so a fastened screw is an ordinary threaded,
  redesignable screw. Where the generator does not reach (M2 and M2.5 pitches under 0.5 mm, more
  than 64 turns) and for nuts, washers and inserts, the part is an **envelope** CAD Script object
  (nominal head, shank, hexagon, bores; no thread), which Manifold and the exact kernel both build;
  `envelope` asks for envelopes everywhere (fast, exact-exportable).
- Document version 47 for `hole` nodes only (`checkHoleShape`: the hole role, bounded sizes, a
  seat shallower than the hole); older documents and every other node are unchanged. Model
  source writes `hole(id, {...})`; history, Undo, paste and duplicate need nothing special.
  Details: [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md#document-versions).
- Commands (registry, terminal, palette, MCP `cad_run_commands`, CLI `run`): `hole <type> <thread>
  [fit] [<depth>|through <thickness>] [at X,Y,Z] [axis X,Y,Z] [in body]`, `fasten [hole|body|M3 …]
  [family] [screw|bolt] [length <mm>] [envelope]`, `part <family> <thread> [length] [at] [axis]`,
  and read-only `fasteners [M3]`. The journal records the canonical invocations. MCP tools:
  `cad_fastener_table` (read-only), `cad_add_hole`, `cad_fasten`, `cad_insert_part` (one saved
  step each, `preview`, `expectedRevision`; thin wrappers over the commands).
- Editor (`packages/editor/src/fastening-panel.ts`): **Standard hole**, **Standard parts** and
  **Fasten holes** in the command palette (typing `hole` or `part` alone in the terminal opens
  them); the inspector of a hole shows its standard with **Edit standard hole** and **Fasten this
  hole**, a body with holes **Fasten holes (n)**. **Pick on a face** steps the dialog aside; one
  tap places the mouth on the tapped face, drills along its normal into the tapped body, and reads
  the wall thickness under the tap from the evaluated mesh for a through hole. Selects, number
  fields and buttons are at least 44 px; no keyboard is needed. German for everything
  (`check:i18n`: 3,008 messages).

**Tests.** `tests/hole-fastening.test.ts` (17): ISO table values (ISO 273, 261, tap drills,
heads, nuts, washers, counterbores; 90° heads k = (dk − d)/2), fit read-back (Ø5 is the M6 tap
drill, not a clearance hole); every hole type cuts the closed-form volume in the exact kernel to
1e-6 with only planes, cylinders of the table radii and cones, and Manifold agrees within 2e-4 at
256 segments; side holes and joining a union; validation and version gate; stacks against the
lab guide's worked examples; ISO → screw-generator recipes pass the generator's checks; a threaded
bolt stack placed on the plate with the head on its washer and the nut under the plate, no clash
between plate, washers and nut; fastening sideways and in a rotated union; envelope parts' ISO
sizes in Manifold and exactly (ISO 7089 M6 washer to 1e-6); model source, history archive,
journal and Undo; German; MCP tools (preview, commit, refusals). Browser:
`tests/browser/hole-fastening.spec.ts` on `ipad` (palette, tap on the plate's top, through depth
read from the mesh, exact volume of the counterbored plate, fasten, standard nut; 50 s).

**Left open.** Threads are cosmetic in holes (a tapped hole is its tap drill; no modelled internal
thread; since document version 52 work, drawings show the cosmetic thread and its callout) and nuts and inserts are envelopes; detecting bores in bodies that were not made as
standard holes (imported or plain cylinders: `classifyClearanceBore` exists, the fasten UI does
not offer it); fastening across several bodies (a grip is one hole's depth; two plates need one
hole through both); no fastener metadata on placed parts beyond their names (a later Fasten
places a second stack); drill points on blind holes; lock nuts, lock
washers, threaded rod and ISO 4014 partial-thread bolts (lab tables have them).

#### Check for manufacturing. **Done 2026-11-27**

**What it is.** File › **Check for manufacturing…** (also the macOS File menu, the command
palette, the terminal command `check`, the MCP tool `cad_check_manufacturing` and the CLI verb
`manufacturing`) checks the bodies for one process and lists what it found:

- **FDM printing:** wall thickness (2 × nozzle), hole diameter (2 mm), and the printability
  screen's watertightness, overhangs as modelled, best orientation and bed fit.
- **3-axis CNC milling:** internal corner radius against the end mill (Ø6 by default) along the
  setups' approach directions (`+z` by default): sharp vertical corners (radius 0, with their
  length) and corner fillets below the tool radius fail; corners deeper than three times their
  radius warn (the guide's "radius ≥ ⅓ of the depth"). Undercuts: surface no setup reaches, per
  face with its area (more than 1 mm² fails). Wall thickness (0.8 mm).
- **Laser-cut sheet:** a flat sheet of one thickness (every face one of its two sides or
  perpendicular to them; the faces that are not are named), the minimum web between cuts and
  hole size, both against the sheet thickness.
- **Edge radius**, for every process: fillets and rounds with their radii, chamfers, sharp
  external and internal edges; with a minimum and/or maximum fillet radius and a rule refusing
  sharp external, internal or all edges (the lab's `require_edge_break`).

Each body says whether it was measured on its **exact B-rep** or on its **mesh** and why ("no
exact B-rep: …" for an imported mesh or a feature the kernel refuses, "exact kernel unavailable:
…", "exact geometry not requested"), and each check says which it used: the FDM orientation rows
are always the mesh screen. Mesh fallbacks are reduced on purpose: on a mesh, corners are creases
sharper than 60° (no radii), and hole sizes and the edge-radius check are "not checked". A
finding is a button: it sets the dialog aside and marks its faces (a translucent patch), edges or
measuring line in the 3D view, with a bar to step through the findings (Previous, Next, Back to
report, Done). Everything is tappable (44 px targets), so it works on an iPad without a keyboard.
Settings (process, tool, setups, limits, exact on/off, selected bodies only) are this editor's;
the check reads the model, adds no history entry and changes no document version.

**Design.**
- Kernel side: none new. The check asks the exact worker for the same data as an exact drawing
  (`drawing` request, cached per document and shared with the drawing workspace): per body the
  kernel's `topology()` (surface kind, radius and axis of each face, its outward normal at a
  point; curve kind, samples and the two faces of each edge) and the face-wise mesh whose
  triangles know their face. No exact kernel API was missing, so the lab needed no release.
- Analysis (`packages/geometry/src/analysis/manufacturing.ts`, original code; the rules and
  numbers follow the lab's guides `cnc-internal-corner-radius`, `edge-radius-check` and
  `fdm-design-rules`, not its implementation): runs beside the meshes in the geometry worker (the
  editor) or thread (MCP). Exact surface normals for planes, cylinders, cones, spheres and tori;
  edges are tangent below 0.5° between the exact normals (12° where a freeform face's normal comes
  from the mesh, and the report says so), otherwise convex or concave by which side of the other
  face each lies on. Cylinders of one surface are grouped (SMLib can split a bore) and are full
  bores or bosses when their triangles cover the whole turn. Blends are curved faces (cylinder,
  torus, sphere) tangent to a neighbour that are not full bores; chamfers are planar strips
  between two parallel convex rails at 10–80° (B-spline rails that are straight count as lines),
  narrower than half their length, or cone rings between bevelled circles; mitre edges between two
  chamfer faces belong to the bevel.
- Wall thickness on the exact body: points spread over the faces (at most 40,000 per body), each
  moved onto its exact face; the inward ray against the exact normal ends on the exact surface it
  meets (plane, cylinder or sphere, solved in closed form next to the mesh hit); a hop whose middle
  lies outside the solid is an air gap. One finding per pair of faces, then the thinnest spot of a
  pair is replaced by the closed-form minimum where there is one (parallel planes, a plane and a
  bore whose axis is parallel to it, two parallel bores), after checking that both closest points
  lie on the two faces. So a 0.6 mm rib measures 0.600000 and a 2 mm web next to a Ø10 hole
  2.000000; elsewhere the value is sampled. Undercut reachability is a ray along each approach
  axis from every triangle (the face resting on the vice excepted), grouped by B-rep face.
- Plain data in core (`manufacturing.ts`): settings with defaults and validation, the report
  (checks with `geometry`, status, value/limit/unit, findings with world location, B-rep
  face/edge indices and marks to draw), the `check` command's parser (canonical invocation) and
  a text formatter for the terminal and CLI. Hosts implement `ManufacturingHost`; the command
  runner, command scripts and the terminal take it as `manufacturing`.
- Lazy kernel and tablet limits: the kernel loads only when "Exact B-rep where available" is on
  (the default) and a check runs; the request runs in the exact worker under the editor's limits
  (EXACT_LIMITS_TABLET on an iPad: memory ceiling, 60 s budget, Cancel). The drawing data's own
  caps apply (2,000 faces and 6,000 edges per body, 400,000 triangles per request); a larger body
  is checked on its mesh and named.

**Tests.** `tests/manufacturing.test.ts` (14): a pocket with R2.5 corners fails a Ø6 end mill
with four findings at the corners, warns at Ø4 (10 mm deep) and passes R4 at Ø4; a square pocket
has four sharp corners 10 mm long and its floor edges are not flagged; a side groove 10 deep is
1,300 mm² of undercut (faces of 500, 500 and 300 mm²) from `+z` and passes with `+z,+x`; a 1.5 mm
wall is exact between its two faces; a box filleted R2 lists its rounds and fails a minimum of R3
and a maximum of R1; a plain box with external edge breaks required has 12 sharp edges, a pocket
with internal ones 8; an exact chamfer of the top face is recognised as 4 chamfers; a 0.6 mm rib
and a Ø1.5 hole fail FDM, the Manifold mesh check measures the same rib within 1e-3 mm, and the
fixed part passes; a 3 mm plate with a Ø2 hole and a 2 mm web warns, and a pocket block is not a
sheet; an imported mesh is checked on its mesh with the reason, in English and German; the
command's parser and a headless read-only run. `tests/mcp-manufacturing.test.ts` (2): the MCP tool
(exact, mesh, marks on request, revision unchanged), the registry command in `cad_run_commands`
and the CLI verb, also in German. Browser: `tests/browser/manufacturing.spec.ts` on the `ipad`
project (by touch: mesh first with no kernel fetched, then exact, a finding marked in the 3D view
and stepped through, a smaller tool, no history entry).

**Left open (2026-11-27).** Pocket depth against width (≤ 4 × width) and tool length; floor-to-wall radii
against standard tools; dogbone recognition; minimum hole size per tool for CNC; chamfer widths on
cone rings and bevels that are not strips; draft and sheet-metal checks (the lab's `sheet-metal`
and `injection-molding` processes); bridges measured on the exact body; a per-document saved
choice of process (would need a document version); laser kerf and part size against the bed.

#### Pocket depth, dogbones and injection moulding. **Done 2026-11-28**

Analysis only, like the rest of the check: no document version, no history entry, no geometry
change (`packages/geometry/src/analysis/manufacturing.ts`, original code).

- **CNC pocket depth** (`cnc.pocket-depth`). A pocket floor is a planar face facing a setup axis,
  open to the tool along it, whose *outer* boundary loop (its edges joined end to end; the loop
  with the largest extent in the face's plane) rises into walls all round (concave edges, or
  tangent into a floor fillet). An outer loop with a convex edge is an open side, a step, and is
  not a pocket; holes, islands and deeper pockets inside the floor do not matter. The walls are the
  faces joined to the floor through concave or tangent edges, and the pocket's own depth is their
  height above it. A pocket in the floor of another pocket adds that pocket's depth, so the depth is
  what the tool must reach from the top of the outermost pocket. Above `maxPocketDepthRatio` (4)
  tool diameters it fails ("use a larger or long-reach tool, or a shallower pocket"). Mesh bodies:
  not checked.
- **Dogbones** (`cnc.dogbones`). The internal corners along the tool axes the corner check finds
  (sharp vertical corners, and corner fillets below the tool radius) are listed as needing a
  relief cut where a square-cornered part must fit (warn). With **Suggest dogbones** (`--dogbones`,
  MCP `dogbones:true`) each finding gives the classic dogbone: a hole of the tool's diameter
  centred on the corner's bisector one tool radius from the corner, so its edge passes through the
  corner; for a fillet the corner is reconstructed from the fillet's axis, radius and the angle it
  covers (r / cos(span / 2)). The mark draws the circles at floor and rim and the axis. Corners
  already relieved (a concave cylinder of at least the tool radius covering half a turn or more,
  which is what a dogbone cut leaves) are counted, not listed. This is the dogbone recognition the
  previous list left open.
- **Injection moulding** (process `molding`, a fourth choice in the dialog, the command, MCP and
  CLI). Settings: the direction the mould opens (`pullAxis`, `+z`), minimum draft (`minDraftDeg`,
  1°), minimum wall (0.8 mm), maximum wall (`maxWallMm`, 4 mm), tolerated variation around the
  nominal wall (`wallVariation`, 40 %).
  - `mold.draft`: draft = asin |n · pull| per triangle, with each B-rep face's exact normal at the
    triangle (planes, cylinders, cones, spheres, tori); findings per face with the area below the
    minimum and its least draft (a cone's half angle comes out exactly).
  - `mold.undercuts`: the undercut ray test along both +pull and −pull (each face must release
    toward one mould half), without the vice's resting-face exception; fails over the tolerated area
    ("needs a side action (slide or lifter)").
  - `mold.min-wall`: the exact wall check.
  - `mold.wall-uniformity`: the wall sampled as for the minimum wall, but each sample is the
    diameter of the ball that fits at the middle of its hop (a rim's ray that runs down its own
    wall would otherwise read the wall's height); nominal = area-weighted median; a B-rep face
    (exact) or a spot (mesh) whose median wall exceeds `maxWallMm` or differs from the nominal by
    more than the variation is listed (warn: sink marks, voids, warping).
- German for every message (`check:i18n` passes).

Tests: `tests/manufacturing-pockets-molding.test.ts` (12): a 10 mm pocket passes Ø6 (limit 24) and
fails Ø2 ("5 × the Ø2 end mill"); a filleted pocket, a 35 mm pocket in a 50 mm block, a stepped
pocket (inner floor 20 mm below the top: 10 + 10), a side step (no pocket) and a through hole in
a floor; mesh not checked; four dogbones of a square pocket on the bisector at exactly R from
(±15, ±15), four for R2.5 fillets at the reconstructed corners (±20, ±15), none for a Ø4 tool,
four already-relieved corners; a 2° drafted cup passes 1° (draft measured 2°) and fails 3°, the
pocket block's 8 vertical faces fail; the side groove's 1,300 mm² undercut along z and none along
x; a 2 mm cup is even, a 2 mm plate with a 12 mm block on it is uneven with nominal 2 mm (exact and
mesh); the check list for moulding; the parser's canonical invocation and refusals; German. The
MCP/CLI test lists the two new CNC rows. Browser: `manufacturing.spec.ts` (ipad) now also turns on
Suggest dogbones, marks a dogbone in the 3D view and runs moulding.

Left open: pocket width against the tool and floor-to-wall radii against standard tools (**done
2026-12-09**, `cnc.pocket-width` and `cnc.floor-radius`, see task 9), minimum hole size per tool for CNC (**done
2026-12-09**, `cnc.holes`), chamfer widths on cone rings and bevels
that are not strips, ribs and bosses for moulding (**done 2026-12-09**, `mold.ribs`),
gates, parting-line choice (the pull axis is given, not found), bridges on the exact body, a
saved per-document process, laser kerf and part size against the bed. (The sheet-metal checks
were added on 2026-12-09; see the next section.)

#### Bent sheet metal. **Done 2026-12-09**

A fifth process, `sheet-metal` ("Bent sheet metal"), for parts bent on a press brake. The
lab's sheet-metal guide (after Fabcon's DFM guide) supplies the rules; the measuring is CrispCAD's own,
on the exact B-rep (`sheetMetalChecks` in `packages/geometry/src/analysis/manufacturing.ts`).

- **Bends**: a concave partial cylinder (the inside of the bend, radius r) with a coaxial convex
  partial cylinder of larger radius (the outside, r + t). The sheet thickness t is their
  difference. A milled fillet has no coaxial outside, so a block is refused as "not a sheet-metal
  part". A part without bends that is one flat thickness passes as a flat sheet.
- `sheet.sheet`: one thickness across all bends (fail otherwise).
- `sheet.bend-radius`: inner radius at least `minBendRadiusRatio` × t (default 1; fail).
- `sheet.flange`: for each bend and side, the longest plane face tangent to the bend; its length
  away from the bend plus r + t, at least `minFlangeThicknesses` × t (default 4; fail).
- `sheet.relief`: at each end of a bend, the leg faces' outline within t of the tangent line
  is clipped against the bend's axial extent. Material closer than t to the end of the bend is a
  missing or too-narrow relief (warn, with a finding at that end).
- Mesh-only bodies report all four as not checked.

Surfaces: the process choice and two fields in the checks panel; `check sheet-metal [targets]
[--bend-ratio <n>] [--flange <n>]`; MCP `cad_check_manufacturing` with `process:'sheet-metal'`,
`minBendRadiusRatio`, `minFlangeThicknesses`; the CLI `manufacturing --process sheet-metal`.
Tests: `tests/manufacturing-sheet-metal.test.ts` (L-brackets built from two boxes and a quarter
tube, with and without relief slots), `tests/mcp-manufacturing.test.ts`, and the second walkthrough
in `tests/browser/manufacturing.spec.ts` (iPad). Not covered yet: K-factor and flat-pattern length,
hole-to-bend and hole-to-edge distances (the lab's other rules), and bends that are not made of
cylinders (a sharp-cornered "bend" is two plane faces and is not recognised).

#### DXF import from kernelCAD upstream. **Done 2026-12-09**

The sketch DXF import (`packages/editor/src/import-sketch-dxf.ts`, outline and path, also behind
DWG import) now reads what kernelCAD's upstream reader reads, as far as a 2D sketch can hold it.
Ported from the lab's `upstream/develop` (7c53fcde2), MIT headers kept, listed in
THIRD-PARTY-NOTICES.md:

- **Binary DXF** (0ed1cc9d7, a71d7ae3c): `dxf-binary.ts`. The import controls now read DXF files
  as bytes; binary files are recognised by their sentinel, everything else is UTF-8 text.
- **SPLINE and ELLIPSE**: control-net splines (rational, unclamped and periodic ones evaluated on
  their knot domain) and fit-point-only cubics (`dxf-spline-fit.ts`, Piegl & Tiller interpolation);
  full and partial ellipses with the counter-clockwise span convention. A sketch stores only lines
  and bulge arcs, so both become tangent-continuous arc pairs (biarcs) within 0.005 mm
  (`dxf-curves.ts`, original); an ellipse with equal axes stays an exact circle.
- **HATCH boundaries** (2629e5150 spline weights default to 1, 4165253a4 elliptic edges with both
  angle conventions, the ambiguous case refused): `dxf-hatch.ts`. Polyline and edge paths (line,
  arc, elliptic arc, spline edges) become loops of one region; the outer and ignore styles drop
  nested paths as upstream does.
- **INSERT and MINSERT** (33bddb714): `dxf-blocks.ts`. Base point, rotation, X/Y scale, grids,
  nesting and the -Z mirror; a non-uniform scale turns arcs into ellipses (then biarcs). Missing,
  external and self-referencing blocks are refused, and so is block geometry off the block plane.
  Text and other annotation inside a block is skipped; the inserted geometry takes the INSERT's layer.
- **SOLID** (36da5338e) and **legacy POLYLINE** including flat 3D polylines (574d1f83a,
  0ced80bdc); polygon and polyface meshes are refused.
- Paper space and application data (43a84c50e, 89aa8088d, d670dc1ba) were already handled by
  `dxf-model-space.ts`; elevations (dee97662f, 1b8117655, 7a9c44a5c) are unfolded onto the sketch
  plane as before instead of being refused, and only non-coplanar geometry is refused.

Left out: exact NURBS (sketch profiles have no spline segment); upstream's tolerant contour
assembly that closes gaps and drops duplicates (CrispCAD keeps its strict 1e-6 mm join and refuses
duplicates); HATCH islands inside holes, which upstream returns as extra profiles (a sketch region is
one boundary with holes, so they are refused); widths of legacy POLYLINEs and of polylines inside
blocks (only top-level LWPOLYLINE keeps `dxfWidths`); skipping annotation at the top level (it is still
refused per layer, and the layer picker excludes it); the extra unit codes (yd, um, dm) and byte
offsets in binary error messages. Tests: `tests/sketch-dxf-entities.test.ts` (cases adapted from
upstream's `importDxf.test.ts` and `dxfBinary.test.ts`), `tests/sketch-dxf.test.ts`, and
`tests/browser/sketch-dxf-entities.spec.ts` (iPad: a binary DXF with an ellipse and a block of holes).

#### STL voids and the ISO 5457 zone grid from kernelCAD upstream. **Done 2026-12-09/10**

- **STL voids** (upstream's mesh-import fix): `importSTL` orients each closed shell by its nesting
  (even-odd ray parity), so a sealed void stays a void even when the exporter wrote its shell facing
  outward; the editor reports how many shells it turned. `tests/stl-voids.test.ts`.
- **Zone grid** (upstream 57cf804f7, `zoneGridSvg`): a sheet's `zones` (document version 54) draws
  the ISO 5457 grid in a 5 mm band outside the A4 frame, columns 1–6 and rows A–D on all four sides,
  on every page, in the preview, PDF, SVG and DXF. **Zone grid (ISO 5457)** in the drawing panel,
  `zones` on the MCP tool `cad_drawing` and `--zones` on the CLI verb `drawing` (for one rendering),
  `drawingZoneAt` for a point's zone. `tests/drawing-sheet.test.ts`, the `ipad` walkthrough in
  `tests/browser/drawing-sheet.spec.ts`, and `verify:brickwright`'s version 54 case.
- **Ordinate and baseline dimension sets** (same upstream commit, `drawingDimensionSets.ts`; done
  2026-12-11, document version 55): a part sheet's `dimensionSets`, a new sheet annotation that
  refers to several anchors at once (an origin and up to 16 point anchors, one paper axis, a place on
  the sheet). Ordinate sets label each leader with its distance from the origin and spread close
  labels with jogged leaders (upstream's `spreadOrdinateCoords`, ported with its MIT header as
  `packages/editor/src/drawing-ordinate-spread.ts`); baseline sets stack one dimension line per
  anchor from a shared origin extension line (DXF DIMENSION entities). Drawn in the preview, PDF,
  SVG, DXF and DWG; sets follow their anchors and block export when one disappears, as single
  dimensions do. **Dimension sets** in the drawing dialog (pick type, axis, origin, a 44 px checkbox
  per anchor, type or tap the place; edit and remove in its list), and
  `drawing dimension "sheet" ordinate|baseline x|y <origin> <anchor>… at X,Y` /
  `delete set <n>` in the command layer (terminal, `cad_run_commands`, MCP `cad_drawing_sheet`, CLI
  `run`), which saves the dialog's fields byte for byte. Assembly sheets have no sets (their
  dimensions are placed on projected edges). Tests: `tests/drawing-sheet.test.ts` (version gating,
  layout, follow and refusal, exports), `tests/drawing-sheet-commands.test.ts` (command, MCP, CLI,
  parity), `tests/browser/drawing-dimension-sets.spec.ts` (`ipad`), `verify:brickwright`'s version
  55 case.

#### Smaller tools (Phase 6.5, document version 49). **Done 2026-11-27**

Four tools after the lab guides `split-by-plane`, `multi-material-inspection`, `mcp-step-evidence`
and `mcp-surface-blends`; all original code (nothing ported, so no new notices). Each is in the
editor (touch-sized dialogs; palette and the shared menu definition), the terminal and registry,
MCP and the CLI, in English and German.

- **Split body** (`split` nodes, document version 49). Object › Split body… (palette, toolbar Edit
  › Split, terminal `split ["name"|id] <x|y|z|-x|…|X,Y,Z> [offset] [both|positive|negative]`, MCP
  `cad_split_body`). The plane is `dot(p, n) = offset` with `n` the normalised normal, so the
  offset is a signed distance in mm; the + side is where the normal points. "Pick the plane on a
  face" puts the plane through a tapped point along the tapped face's normal. A split replaces the
  body with two `split` nodes on the **same source** (the first shared input in the model graph;
  `checkDocument`, pruning, copy/paste and the exact-feature key already walk graphs with `seen`
  sets), so both sides follow every edit of the source, and editing one side's plane moves the
  other's. Manifold keeps a side with `trimByPlane`; the exact kernel cuts the B-rep with its
  `splitByPlane` (kernel 0.1.10 already had it; no lab release), so the cut face is an exact plane
  and the other faces keep their surfaces (a Ø10 bore stays a cylinder of radius 5). A side with
  nothing in it is an error in both kernels ("Nothing of the body lies on the + side…"), never an
  empty body. The offset can be a parameter expression. Names: "Block (+ side)", "Block (− side)".
  Details in [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md#document-versions).
- **Materials and mass** (read-only). File › Drawings and checks › Materials and mass…, terminal
  `materials [targets] [--exact]`, MCP `cad_inspect_materials`, CLI `materials`. Per body: material
  preset (or "No material set", the default 1050 kg/m³), colour, volume and mass; per material;
  per colour with filament length at 1.75 mm (for multi-colour printing). Findings: **fused**, a
  Boolean whose printing operands differ in material or colour (the result has one material; the
  lab's diagnostic) and **overlap**, bodies of different materials or colours sharing volume
  (Manifold intersections in the geometry worker, up to 64 bodies; a slicer would give the volume
  to one of them). "Exact volumes" takes each body's volume from the exact B-rep (a body without
  one keeps its mesh volume and says why). Core: `materials.ts`; measures:
  `geometry/analysis/materials.ts`.
- **Inspect surface blends** (read-only, exact only). File › Exact modeling › Inspect surface
  blends…, terminal `blends [targets]`, MCP `cad_surface_blends`, CLI `blends`. On the exact
  `drawing` data (cached per document, shared with drawings and the manufacturing check) and the
  manufacturing check's exact model (`edgeBreaks`, now exported), per body: fillets (concave) and
  rounds (convex) with surface kind and exact radius; chamfers with width, the two rail angles and,
  for an equal-distance chamfer, the setback (width / 2 sin(φ/2)); freeform blends (spline faces
  tangent to a neighbour). Evidence per blend: boundary edges, how many are tangent, the largest
  angle between the exact normals across them, and `continuity` G1 / partly / none. The exact
  fillets and chamfers a body was modelled with are compared with the B-rep ("Modelled fillet R2:
  20 matching blends"). Each blend is a button that marks it in the 3D view, with the finding bar
  (Previous, Next, Back to report, Done). Bodies without an exact B-rep are listed as not inspected:
  a tessellation cannot give a radius. Analysis: `geometry/analysis/blends.ts`.
- **STEP evidence** (read-only). File › STEP evidence…, terminal `evidence step [targets]`, MCP
  `cad_step_evidence`, CLI `evidence <project> [<file.step>]`. New exact request `step-evidence`
  (`exact/src/step-evidence.ts`): a file is read strictly as by STEP import (refused whole if a body
  cannot be read) and summarised per body: kernel validity, solid count, exact volume, area,
  bounding box, centroid, principal moments, faces by surface kind with areas, edges by curve kind
  with lengths, closed and free edges, shortest edge, smallest face; for the file its bytes,
  SHA-256 and header (schema, originating system, time stamp). Without a file it is a **round
  trip**: each body written as its own STEP file (the two sides of a split touch, and one file
  would merge them) and read back, volume and area compared to the model within 1e-6. Nothing is
  imported.

**Tests.** `tests/split-body.test.ts` (7): exact halves of a bored block at z = 8 (12 and 8 mm of
(40·30 − 25π)), Manifold halves summing to the whole; the cut face is one exact plane of the
cut area and the bore stays a cylinder; an oblique normal; an empty side refused by both kernels;
both halves following a source edit and a plane edit, Undo; validation and the version gate; the
registry command, journal, model source, history archive, German names.
`tests/inspections-6-5.test.ts` (10): masses per body/material/colour and filament length; fused
and overlapping materials; exact volumes and the command; German; rounds R2 with G1 evidence
matching the modelled fillet; chamfer setback 1.5 at 45°/45°; a mesh body listed as not
inspected; STEP evidence of a file (7 faces, cylinder area, no free edges), round trip, refusal of
a non-STEP file, header reader. `tests/mcp-phase-6-5.test.ts` (3): `cad_split_body` (preview,
commit, stale revision, empty side), the three inspections leaving the revision unchanged, the
registry commands in `cad_run_commands`, and the CLI verbs (German too).
`tests/editor-menu.test.ts` covers the new menu items. Browser:
`tests/browser/phase-6-5-tools.spec.ts` on the `ipad` project (palette › Split body, plane picked
by a tap on the top face, exact halves; materials table with the 7.8 g steel insert; a round
marked in the 3D view; STEP evidence round trip and a chosen file; no history entries from the
inspections).

**Left open.** Split by a sketch line or a face other than a plane (the lab's `split(other)`);
splitting a body inside a union (only top-level bodies); per-face materials of a fused body
(inlays still need separate bodies, as in the lab); infill and support in the mass estimate;
freeform blend radii (curvature of spline faces) and G2 evidence; STEP evidence of assemblies'
product structure and of files over the import limits (16 MiB; 3 MiB through MCP).
#### Assemblies (document version 50). **Done 2026-11-27**

**What it is.** An **Assembly** dialog (palette, the editor's Assemblies menu section that
BrickWright's File menu picks up, terminal `groups`) with four tabs, and the same functions as
terminal, MCP and CLI commands:

- **Groups and suppression.** Top-level bodies grouped under a name, nested (`group "Housing"
  Base Lid`, `ungroup`). A body is in at most one group; tapping a group selects its bodies.
  **Suppress** leaves bodies out of the model (not built, displayed, exported, simulated,
  checked or drawn) until **Unsuppress**.
- **STEP product structure.** Import STEP as exact bodies keeps the file's assembly: each
  occurrence holding several bodies or sub-occurrences becomes a group named after the occurrence
  (else its product), nested as in the file, with `source:{kind:'step',product,instance}`; a body
  alone in its occurrence joins the parent group and takes the occurrence's name (the three
  instances of one standoff are `standoff_0`, `_1`, `_2`, not three "standoff"; the Adafruit
  MPM3610's 0805 and 0603 parts are `0805-NO:C1`, … rather than six "Body2"). Files without
  assemblies import as before, without groups and at version 45.
- **Configurations.** `config save "Wide"` keeps every parameter's expression and the suppressed
  bodies under a name; `config use` applies them in one Undo step (refused, with the reason, when
  the parameters drive constrained outlines that need the solver); `config delete`.
- **Exploded views.** `explode auto [axis|radial] [+z|X,Y,Z] [spacing <mm>] [group "name"]`
  plans one step per item (each subgroup, each ungrouped body; the lowest along the axis stays,
  each next one moves one gap further; radial: away from the centre). Steps run one after another
  as the explosion goes from 0 to 1. **Show** puts a bar over the 3D view with a slider and
  **Play** (2.5 s); only the displayed meshes move, never the model. An assembly drawing sheet can
  be drawn in an exploded view (the drawing dialog's **Exploded view**; the projection moves the
  bodies' meshes by the view's offsets).
- **Mechanism check.** `mechanism A [range 0 90] [steps 36] [clearance 0.2]` sweeps one hinge or
  slider through its limits (a full turn for a hinge without limits; a slider needs limits or a
  range), with the hinges it drives through gear meshes turning at their ratios, and measures every
  pair of bodies at each sampled pose with Manifold. It reports each colliding pair with the first
  and last sampled value, the number of poses and the largest overlap volume (and pairs closer
  than the clearance); the rest pose is checked for every pair, each sweep pose for pairs with a
  moving body. Pairs a joint connects are exempt unless the joint sets `collideConnected`. A
  collision in the dialog shows that pose on the slider bar; **Move on a slider** poses the joint
  by hand. Read-only. **Refined between samples (2026-12-09, from kernelCAD upstream's swept-overlap refinement,
  `src/kinematic/sweptOverlapRefine.ts`, issues #1680/#1965/#1986, reimplemented):** where a pair
  starts or stops overlapping between two samples the step is bisected 6 times measuring that pair
  alone, so the first and last values and each separate overlap stretch (`stretches`) are found to
  within the reported `resolution` (a 5° step: 0.08°; at most 2,000 extra poses). Gears turned
  through meshes more than 45° between samples are listed (`coarse`) with a warning to use more
  steps, in the terminal and the dialog. Tests in `tests/assembly.test.ts` (the arm meets the stop
  at 81.88°, as its geometry gives; two stretches of a full turn; the coarse planets) and
  `tests/browser/assembly.spec.ts`.
- **Planetary gear set.** `planetary [sun 12] [planet 12] [planets 3] [module 2] [width 6]
  [backlash 0.2]` (palette, Assemblies menu, the Mechanism tab of an empty design) inserts sun,
  planets and an internal ring gear as editable CAD Script gears (the ported involute profiles,
  `spurGear2d`/`internalSpurGear2d`) on hinges over a fixed carrier plate, with gear meshes
  (each planet follows the sun at −zp/zs, the ring follows planet 1 at zr/zp), so the simulation
  turns them together and the ring runs at −zs/zr of the sun (motor A). The ring has zs + 2 zp
  teeth; equal spacing needs (zs + zr) divisible by the number of planets, and neighbouring
  planets must clear each other's tips (both refused with the reason). Each planet's phase follows
  from rolling the sun–planet pair around the sun (φ·(1 + zs/zp) plus the pair's half-tooth
  alignment), the ring's from planet 1. The set comes grouped, with an exploded view.

**Design.**
- Kernel (lab, exact kernel 0.1.11): `importStepBodies` returns each body's `occurrence` chain
  and the import's `structure`. smlibwasm's reader places bodies through the assembly
  (`NEXT_ASSEMBLY_USAGE_OCCURRENCE` with its `CONTEXT_DEPENDENT_SHAPE_REPRESENTATION` and
  `REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION`, `MAPPED_ITEM`) but returns only each body's
  own name, and the pinned smlibwasm stays byte for byte the npm build, so the package reads the
  product entities from the text again (`step-structure.ts`, original code, a small Part 21
  reader that parses only the entities it needs) and walks the representation graph in the
  reader's order: each solid in file order, placed by every path up through placed and plain
  representation relationships, duplicate paths dropped. The result is kept only when it lists
  the reader's bodies one for one with the same names; otherwise `structure` is `unknown`, every
  `occurrence` null and a note says so (CrispCAD then imports without groups and says why), so a
  file the walk reads differently is never grouped wrongly. Matched on an OpenCASCADE 7.6 panel
  (9 bodies; the three standoff instances at the placements the reader used) and Fusion files
  (MPM3610 23 bodies, Feather RP2040 58, Metro Mini 55, SO-100 arm 19). No measurable cost next to
  the reader (a fraction of a second for 2.4 MB).
- Document (version 50, `packages/core/src/assembly.ts`): one optional `assembly` block (groups,
  views, configurations, `active`, `suppressed`; see
  [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md#document-versions)) and `explode` on assembly sheets.
  Every commit prunes references to bodies that are no longer top-level, so delete, combine and
  model-source edits never leave a dangling group. Copy and paste carry groups (renumbered);
  inserting a fragment carries its groups and exploded views. `activeRoots`/`configuredDocument`
  are where suppression is applied: the Manifold evaluation, exact targets (export, measure,
  drawing data, manufacturing) and the simulation start (joints and tracers of suppressed bodies
  dropped). The geometry key includes the suppression list only when it is not empty, so every
  existing document keeps its key.
- Kinematics (`planMechanism`, `mechanismPose`): the swept joint's world frame from body A; its
  moving side is body B and everything reached through the other joints (a loop back to body A is
  refused: it cannot be swept alone); hinges coupled through gear meshes (either direction, in
  chains) turn their own side at the product of the ratios. The sweep (`packages/geometry/src/
  analysis/mechanism.ts`) moves the evaluated meshes rigidly per pose and calls the kernel's
  pairwise `interference` (bounding-box prefilter, Manifold intersection, optional `minGap`); in
  the editor it runs in the geometry worker, over MCP in the geometry thread.
- Presentation: `viewport.setPresentation(map)` sets display matrices only (reapplied after a
  rebuild, cleared by the simulation), and the canvas reports `data-presented`. Exploded and pose
  views are a view state, not history; saving an exploded view or a configuration is.
- Commands: `group`, `ungroup`, `groups`, `suppress`, `unsuppress`, `config`, `explode`,
  `mechanism`, `planetary` in the registry (terminal, palette, MCP `cad_run_commands`, CLI `run`),
  each edit one Undo step with a canonical invocation in the journal. `explode auto` and
  `mechanism` take an `AssemblyHost` (bounds, mechanism check) that the editor, MCP and CLI
  provide. MCP tools `cad_assembly` and `cad_check_mechanism` (read-only); CLI verbs `assembly` and
  `mechanism`. Editor menu: section **Assemblies** (`assembly`, `explode-view`, `configurations`,
  `mechanism-check`, `planetary-gear`) in `editor-menu.ts`, so BrickWright's menus list them; the
  standalone toolbar shows them in its Edit menu. German for everything
  (`locales/de-assembly.ts`).

**Tests.** `tests/assembly.test.ts` (16): groups at version 50 with save/load, model source,
history archive and Undo back to the earlier version; pruning on delete, copy and paste with
groups, validation (a body in two groups, a group cycle, the version gate); terminal commands and
journal; the MPM3610 STEP import grouped as the file nests it (top product, the IC as a subgroup
with its product and instance, single-body components named after their occurrence) and a file
without assemblies imported without groups; `stepImportGroups` on hand-made chains; suppression
through geometry, the geometry key, `configuredDocument` and exact STEP export; configurations
with parameters and suppression switched and undone; exploded views planned along an axis,
radially and per group, offsets per step, never moving the model; an assembly sheet in an exploded
view and the sheet's view dropped with the view; a swinging arm hitting a stop from 85° to 95°
(3 of 37 poses) and a clear range; closed loops, fixed joints and a slider without limits refused;
the planetary layout rules, its ratios (planets −1, ring −1/3 for 12/12/36), no tooth interference
over one tooth pitch of the sun in 2.5° steps and over a full turn, and planets turned half a tooth
colliding with sun and ring at rest; `planetary` inserted from the terminal with its group and view;
German; MCP `cad_run_commands` (`planetary`, `explode auto`), `cad_assembly` and
`cad_check_mechanism` (read-only, revision unchanged). Lab: `tests/step-structure.test.ts` (3).
Browser: `tests/browser/assembly.spec.ts` on the `ipad` project, by touch.

**Left open.** ~~Linked versus independent instances~~ and ~~mates with stable frames~~ (done
2026-11-28, version 51; a repeated STEP part is still stored once per instance, see below);
suppression of construction inside a body (configurations suppress top-level bodies
only); configurations of a part used by several assemblies (the lab's `configurations()` per part
file) and a bill of materials grouped by configuration; exploded-view trails and per-step
directions edited by dragging; ~~exact edges on exploded drawing sheets~~ (done 2026-11-28);
a continuous swept-volume or exact-distance check between samples, joint-limit suggestion from
geometry and the lab's rest-pose mate-gap diagnostics; ~~carrier-driven (planet carrier turning)
planetary sets~~ (done 2026-11-28 for the mechanism check; simulated since 2026-12-08); ~~macOS native menus for
the new items~~ (done 2026-11-27, generated from the menu definition).

#### Linked instances and mates (document version 51). **Done 2026-11-28**

**What it is.**
- **Linked instances.** `instance "Bracket" [count 3] [step X,Y,Z] [rotate X,Y,Z]` (terminal,
  palette, MCP `cad_run_commands`, CLI `run`; in the Assembly dialog's Groups tab **Linked copies of
  the selected body**, side by side one body width apart) places copies that share the part's
  definition: one `instance` node per placement points at the part, nothing of its construction is
  copied. Changing the part (its size, sketch, code, parameters, a fillet or holes made on it)
  changes every instance; moving or turning the part moves only the part. `unlink` (or **Unlink**
  on the instance's row) makes an instance an independent copy, same shape and place. Deleting or
  combining the part leaves its instances as independent copies of it as it was (Undo links them
  again). An instance is placed by rotation and position only (scale belongs to the part) and is
  never combined itself. Instances display, simulate, print, export STEP, measure, check and draw
  like any body; the exact kernel lowers the part once per request and places it per instance.
- **Mates.** `mate coincident|concentric "A" <face> "B" <face> [aligned]`, `mate distance <mm> ...`
  relate a named face of one body to one of another; `mate faces "body"` lists a body's faces
  (number, name, surface kind, area, normal or axis); `mate solve` places the bodies again after an
  edit; `mate delete <n>`; `mate` lists them. The Assembly dialog has a **Mates** tab (touch):
  **Load faces**, two bodies and a face of each from lists, the kind, a distance and **Aligned**
  (version 53 adds angle, tangent, edge-coincident and symmetric mates, limits and **Stays in
  place**; task 4 below),
  then **Add mate**; each mate has **Delete**, and **Solve mates** re-solves. **Pick faces in the
  view** (2026-12-08) fills the two faces by tapping them on the model instead (see task 3 below). Coincident and
  distance take two planar faces (opposed by default: the faces touch; `aligned`: their normals
  point the same way), concentric two faces with an axis (cylinders, cones). Adding a mate solves
  all mates and moves the bodies into place in one Undo step; the body of the first mate's first
  face (or a body with static physics) stays where it is. Mates that cannot all hold are refused
  with the first mate that conflicts with the ones before it ("Mate 3 (distance) conflicts with
  the mates before it: they cannot all hold (over-constrained …)"), a mate that adds nothing to the
  others is refused as redundant, and in both cases nothing moves. Degrees of freedom the mates
  leave are reported, not refused. A face that an edit removed is reported with the mate and the
  face ("Mate 1 (concentric): Base has no face … any more"); no other face is ever taken.
- **Planetary set with a turning carrier.** `planetary … fixed ring|sun` (default `fixed
  carrier`, the version 50 set unchanged): the carrier plate turns on its own hinge (motor A) over a
  fixed frame, and sun, planets and ring hinge on the carrier. With the ring fixed the sun runs at
  (zs + zr)/zs of the carrier (4 × for 12/12/36: the carrier turns at a quarter of the sun); with
  the sun fixed the ring runs at (zs + zr)/zr (4/3 ×). The mechanism check sweeps the carrier with
  everything it carries; the set meshes without tooth interference over one tooth pitch and a full
  turn, and planets half a tooth out of phase collide at rest. The simulation turns it too (task 5,
  2026-12-08).
- **Exploded drawing sheets with exact edges.** An assembly sheet drawn in an exploded view now
  takes its lines from the exact B-rep too: each body's edges, faces and face-wise mesh move by the
  view's offset (`explodedExactDrawing`), as its display mesh does. An exploded sheet with a
  section cuts the moved meshes (the exact cut faces are not moved).
- **Group rename** in the Assembly dialog is a field in the group's row with **Save** and
  **Cancel** (Enter and Escape with a keyboard), no browser prompt, so it works on an iPad.

**Design.**
- Document (version 51): the `instance` node kind (`packages/core/src/instances.ts`) and
  `assembly.mates` (`packages/core/src/mates.ts`); see
  [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md#document-versions). Both are accepted only at version
  51, and a document reaches 51 only when an instance or a mate is added; documents up to 50 load,
  build and save byte for byte as before.
- Instance geometry (Manifold, `packages/geometry/src/kernel.ts`): the evaluator keeps each node's
  construction before its own transform (`buildLocal`, cached), so a part and all its instances
  share one build; an instance scales it by the part's scale and applies its own rotation and
  position. Exact (`lower-document.ts`): the part is lowered once per request without its
  placement, faces named as for edge references when asked. `modelInputs` adds an instance's source
  to `constructionInputs` for suppression (`configuredDocument` turns instances of a suppressed part
  into copies so the configured model stays valid) and the B-rep cache.
- Every commit runs `followInstanceSources`: a source that is no longer top-level is followed when
  the node that replaced it was built on it in place (an exact feature on it; a subtraction or a
  solid/hole union with it as the solid), with the instance's placement composed with the inverse
  of the part's rigid placement; otherwise `materializeInstance` copies the part's construction (from
  the document before the edit when the edit deleted it), sketches and parameter bindings with new
  ids into the instance's node, and the face names of its mates follow the copy. Copy and paste,
  duplicate, model source and the history archive carry instances and mates.
- Faces: a new exact request `faces` lowers each body in world space with its faces named
  (`<leaf>:f<k>`, kept through Booleans, transforms and features by the kernel) and returns each
  named face's surface kind, area, point, normal and axis (pieces of one face merged). An
  instance's faces carry its part's leaf names; the mate's body says which placement is meant.
- Solver (`solveMates`, original code): bodies in each connected set of mated bodies move rigidly;
  a constructive pass turns each body (smallest rotation onto its first mate's direction, then
  about that direction for the second) and shifts it (least squares over the planar distances and
  axis offsets) onto the mates it has with placed bodies; then a damped Gauss-Newton solve over
  all moved bodies (rotation vector and translation each) makes every mate hold together
  (tolerance 1e-7). Residuals: normals `nA + nB` (or `nA − nB` aligned) and `(pB − pA)·nA − d` for
  planar mates, `dA × dB` and `(oB − oA) × dA` for concentric ones. If the mates cannot hold, the
  solve is repeated on growing prefixes to name the first conflicting mate; at a solution the
  Jacobian's rows per mate are orthogonalised in order, and a mate adding no independent row is
  redundant; the rank gives the freedom left. Then the new transforms are committed with the mates.
- Mechanism kinematics: a hinge driven through a gear mesh is now followed outward (from its body
  A to its body B) when the sides are collected, and poses compose inner joints before the joints
  that carry them, so a planet turns on its pin and goes round with the carrier. Gear trains whose
  hinges all sit on one fixed base (the version 50 set, gear pairs) pose exactly as before.
- The fixed member of a turning planetary set is held by one more gear mesh, ω(fixed member's
  hinge) = −ω(carrier hinge), so in the carrier's frame all meshes keep the ratios of the held set.
- Commands `instance`, `unlink`, `mate` in the registry and `ASSEMBLY_COMMANDS` (assembly commands
  now receive the exact host); `mate` records the canonical form with face names in the journal, so
  a replay finds the same faces whatever their numbers. MCP `cad_assembly` lists `mates` and
  `instances`. German for everything (`locales/de-assembly-v51.ts`).

**Tests.** `tests/assembly-v51.test.ts` (16): instances at version 51 following edits of the part
and not its placement, one stored definition, Undo back to the earlier version; refusals (a scaled
instance, an instance as an operand, a chain, version 50); save/load, model source and the history
archive, and a version 50 document byte for byte; following a fillet and a subtraction on the part
in place, independent copies after delete (Undo relinks) and union; exact measure and STEP export
of instances; copy and paste with and without the part, duplicate; `instance` and `unlink` with
journal lines; a suppressed part with its instances (geometry and `configuredDocument`); coincident,
concentric and distance (aligned) mates solved onto a base with a bore, one Undo step each,
`mate solve` after a manual move; over-constrained (conflicting distance, a duplicate, parallel
planes) refused with the mate named and nothing moved; a stale face after the bore leaves the
body, a plane given to a concentric mate, a face number that does not exist, and the solver never
binding another face; mates on a linked instance by the part's face names, renamed when unlinked;
the turning planetary set's Willis ratios (layout, poses, planets orbiting), no tooth interference
over a tooth pitch and a full carrier turn for ring and sun fixed, out-of-phase clash; terminal
insertion with the canonical invocation; exploded exact drawing data moved per body; German; MCP
`cad_run_commands` with `instance` and `mate`, `cad_assembly`. Browser:
`tests/browser/assembly-v51.spec.ts` on the `ipad` project, by touch: a group renamed in place
(no `window.prompt`), two linked copies placed and one unlinked, a coincident mate added from
the faces the exact kernel lists. `npm run verify:brickwright` has a version 51 case: two
instances and two mates through the real BrickWright SB3 writer and loader.

**Left open.**
- ~~The physics simulation of a turning carrier~~ (done 2026-12-08, task 5 of the handoff).
- STEP import still stores a repeated part once per occurrence (the reader returns each occurrence
  placed, as its own B-rep); importing repeated parts as one part with linked instances needs the
  occurrence's placement from the kernel.
- Mates: faces are chosen from lists (number, kind, area, normal), not by tapping a face in the 3D
  view; only coincident, concentric and distance between faces (no edge, point, angle, tangent or
  symmetric mates, no limits); mates and simulation joints are separate (moving a body by a mate
  does not move a joint's anchor on the other body); grounding is the first body of each set (or a
  static one), not chosen per mate; the solver is numeric, so a set started far from a solution
  may need the faces chosen in another order.
- Linked instances are placed rigidly (no per-instance scale or parameter overrides) and only as
  top-level bodies (no instances inside a combination, no pattern of instances); the part is a
  top-level body of the same document (no external part files).
- Exact cut faces of a section on an exploded sheet stay where the bodies were (the mesh slice of
  the moved bodies is drawn instead).

### Phase 7: delivery and qualification

1. Exact features in BrickWright's CAD tab UI, not only through commands, behind the
   same tablet limits. **Done 2026-11-27** (see below): the editor's menu is data
   (`editor-menu.ts`, `editor.menuItems()`), and BrickWright's File menu lists it.
2. A catalog cross-check rerun with every exact-kernel release.
3. Measure the heavy-job limits on a physical iPad (recipe in
   [heavy exact jobs on iPad](#heavy-exact-jobs-on-ipad-2026-11-26)); needs the owner.

Order: 5.1, 5.2 and 5.4 first (5.4 in the lab, alongside), then 6.1 with the drafting
work (hidden-line views from exact edges done 2026-11-27), then the rest of Phase 6 by demand
(6.3, manufacturing checks, done 2026-11-27; 6.4, assemblies, done 2026-11-27; 6.5, smaller tools, done 2026-11-27).

### Handoff: state and next tasks (2026-12-08, state updated 2026-12-09)

> **Superseded as the entry point by [PLAN.md](PLAN.md) (checkpoint 2026-12-11).** The state table
> below is from 2026-12-09; the rules and task 0 (BrickWright sync) still apply.

Phases 5 and 6 and item 7.1 are done; so are the follow-ups recorded above as document
versions 51 (linked instances, mates, turning planetary carrier) and 52 (datums, geometric
tolerances, thread symbols, DXF `DIMENSION` entities), the manufacturing checks of 2026-11-28 and
the edge-picking and STEP-import-progress fixes. This section is the entry point for whoever
continues: each task says what to build, where, how to check it and when it is done.

**State of the chain**

| Repo | State |
|---|---|
| crispcad-kernel-lab | Exact kernel `@crispcad/exact-kernel` 0.1.12 released 2026-12-09 (repeated STEP parts; `develop` 47bed0b93, which also names this GitHub release as the one thing the lab publishes), default branch `develop`. No open PRs. The branches with commits not on `develop` (`fix/*`, `polyfork/*`, `release`, `split/prune`, …, all from before 2026-11-24) came with the kernelCAD fork and are not ours to merge; the `work/exact-kernel-*` branches are fully merged and can be deleted. |
| CrispCAD | `main` at 1e2081c (task 8, repeated STEP parts as linked instances; task 9's sheet-metal checks in b07bdf8; the flaky Objects/Properties specs fixed in 03edf0b; task 7, datums and tolerances by command, in 9fc1ab4; task 6, DWG export of drawing sheets; task 5, a planetary set with a turning carrier in the simulation; task 4, mate kinds, limits and grounded bodies, document version 53; task 3, picking mate faces in the 3D view, in 55e957f; task 2's menu entries in 3e6887f; `transform-math` and `touch-gestures` re-vendored from BrickWright in 64c47b4 and 12dc760); no open PRs; the only other branch, `exp/exact-kernel-smlib`, is fully merged. Pins exact kernel 0.1.12. Highest document version 53 (`MATE_KINDS_DOCUMENT_VERSION`, task 4); the next feature that saves new data takes **54**. The iPad app (build 19) was built from 1c21666 with `npm run ipad:archive` and installed with `npm run ipad:install` ([IPAD.md](IPAD.md)). |
| BrickWright | `main` pins CrispCAD 1e2081c (PR #2625, merged 2026-12-09 as da62fe89; before it #2604 pinned c79218f), so it is current with CrispCAD. Nothing CAD-related is open there. |

**Rules that hold for every task** (besides the repo's AGENTS.md)

- New saved data takes the next document version (54, then 55, …), gated so that older documents
  open and save byte for byte as before; never change the saved geometry of an existing version.
  Add a case to `scripts/verify-brickwright.mjs` for each new version (see the version 51 and 52
  cases) and describe the version in [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md#document-versions).
- References to faces or edges use the stable names (`<node>:f<k>`, edges as `faceA+faceB`,
  document version 44). A name that no longer resolves is an error naming it; it never binds to
  another face or edge.
- Menus come from one definition, `packages/editor/src/editor-menu.ts` (`editor.menuItems()`).
  BrickWright's CAD tab, the standalone toolbar and the macOS menus are generated from it
  (`node scripts/generate-mac-menus.mjs` regenerates `apps/macos/EditorMenu.generated.swift`). A
  new user-facing command gets an entry there, not a host-specific menu item.
- Every user-facing string in English and German (`npm run check:i18n`); touch-sized controls; a
  browser spec on the `ipad` project for anything touched by hand.
- Never rename persisted identifiers (`brickwright-cad-*` format tags, `@brickwright/cad-*` package
  names, the bundle id, the STL header). Never call anything of ours "kernelCAD" beyond the one
  provenance line. Dependencies MIT/Apache/BSD only, including their transitive closure.
- Commits go straight to `main` (rebase, run the tests, `git push origin HEAD:main`; check
  `git log origin/main..HEAD` first). No AI attribution lines. Tests time out on a loaded
  machine: rerun a failing file alone before calling it a failure, and say which was which.
- After changes land in CrispCAD, sync BrickWright with the method of task 0.

**Task 0. Sync BrickWright after every CrispCAD change (recurring).**
BrickWright `main` is integrated by several sessions at once: before merging there, check its open
PRs and recent `main` history, and put the sync on its own branch and PR
(`chore/cad-sdk-<CrispCAD short sha>`, cut from current `main`), merged when no large integration
is running on `main`. In a BrickWright worktree, link dependencies with
`node scripts/worktree-deps.mjs link` (never `npm install` in a worktree). The method, as in
#1877 and the syncs before it (BrickWright's `docs/CAD-EDITOR-INTEGRATION.md` records each):
in CrispCAD, `npm run build:brickwright-sdk`; in BrickWright,
`node scripts/sync-cad-sdk.mjs <CrispCAD checkout>` (updates `overlay/scratch-gui/static/cad-sdk`,
including `manifest.json`). Set the manifest hash, commit and the three carriers' names and hashes in
`scripts/lib/cad-sdk-fetch-pins.mjs` after reviewing the changes. Update `cadSdk.commit` in
`test/fixtures/cad/browser/provenance.json` on **every** pin, including pins with the same DWG
worker. See the DWG procedure below when the worker changes. Rerun the sync to resolve conflicts
in generated files. Before building, run `npm run integrate`: the GUI build reads
`packages/scratch-gui/static`, which keeps the previous SDK until the overlay is applied again.
`verify:brickwright-sync` also fails whenever BrickWright changes one of the four shared
interaction files (`transform-math`, `touch-gestures`, `box-selection`, `camera-pointer`):
re-vendor with `node scripts/sync-editor-interaction.mjs <BrickWright checkout>` in CrispCAD and
record a commit that is on BrickWright `main` in `docs/brickwright-provenance.json`.

1. In CrispCAD, point `npm run verify:brickwright` (one case per document version, 41 to the
   newest) and `npm run verify:brickwright-sync` at the BrickWright checkout.
2. In BrickWright, run `node scripts/sync-cad-sdk.mjs <CrispCAD checkout> --check` and
   `npm run gen:cad-robots -- <CrispCAD checkout> --check`. The explicit path checks the
   live factories. If an intentional change needs new projects, regenerate with the same
   command without `--check` and review the changed archive entries. Run
   `npm run gen:cad-robots:check` separately to test repackaging the embedded documents.
3. Run `node --test test/cad-sdk-fetch-pins.test.mjs test/cad-browser-fixtures.test.mjs`
   and `npm run prove:pins`.
4. After the build run `node scripts/verify-built-cad-sdk.mjs` and all seven
   `scripts/verify-cad-editor.mjs` variants (default, `--sdk-only`, `--ipad`, `--shapes-ui`,
   `--sdk-only --shapes-ui`, `--robots`, `--robots --ipad`). Build again with `BW_ENABLE_CAD=0`
   and run `node scripts/verify-cad-editor.mjs --expect-absent`.

Under load, `prove:pins` has failed only in an unrelated i80386 font test whose python helper timed
out: rerun it alone. Done when BrickWright `main` pins the new CrispCAD commit with those checks
passing, and a dated note in `docs/CAD-EDITOR-INTEGRATION.md` says so.

**Lessons from #2663 and #2786 (moved from PLAN.md P1 and P2, 2026-12-15).**
- The pin must also update `scripts/gen-cad-browser-dwg-fixture.mjs` and
  `test/fixtures/cad/browser/provenance.json` whenever the DWG worker's hashed file name changes
  (regenerate with `TZ=UTC node scripts/gen-cad-browser-dwg-fixture.mjs`; the `.dwg` must stay
  byte-identical; record the old worker as `previousWorker`). Grep `test/` and `scripts/` for any
  other hashed `cad-sdk/` file names.
- CrispWright `main` requires the GitHub Actions check `full CI requested` (verified 2026-12-30).
  Mark the PR ready and verify that this check succeeds on the candidate commit. The check reports
  the result of the selected CI tier. PRs run source checks by default. `ci:build` adds integrated
  checks, `ci:browser` adds browser checks, and `ci:full` selects both and every browser shard.
- Coordinate with whoever is integrating BrickWright `main` (check open PRs and the handoff file
  there). Wait for the active main Build to finish deploying before merging. Use
  `gh pr merge --merge --match-head-commit <verified-head>` after the CI and deployment checks pass.
- A pin must contain the fixes after 0f57f95 (version 59): edits refused in version-59 projects while
  Model source is on (8f80179), and copied fillets or chamfers whose edge is told apart by its ends
  (fc311ac); also the tool base, the guard P23a and a full test pass.
- "Connect to an agent…" stays in BrickWright's File menu (owner, 2026-12-14).
- BrickWright `main`'s own browser gates (state 2026-12-15): light2, lightartwork, robotbench2 and
  robotlab were red after #2759 (run 49360772353) and repaired in #2790 to #2795 and #2796. Run
  49448611039 failed at `verify-code-board-example-profiles.mjs` after #2796 (examples of the newly
  chosen board do not appear), probably a regression from it. Seen as chance, not a fault: two waits
  in `sim-lab-measurement-experiments-gate.mjs`; `heavy` on #2786 (passes three of three against the
  same build, and on `main`); robotaddon24 on #2789 (failed once, passed once on the same commit).

**Task 1. Physical iPad measurement (Phase 7.3; needs the owner and a device).**
Follow [heavy exact jobs on iPad](#heavy-exact-jobs-on-ipad-2026-11-26). Also time a STEP import of
the 58-body Feather board and the 23-body MPM3610 on the device (desktop worker time 5–7 s and
0.8–1.1 s; see the 2026-11-28 notes). Record the numbers here and adjust the tablet limits in
the exact-kernel guard if they are wrong. Done when the measured times and any changed limits are
recorded.

**Task 2. Direct menu entries for the version 51/52 features.** **Done 2026-12-08.**
Mates, linked copies and datums are reachable only inside existing dialogs (File › Assemblies ›
Groups and suppression…, and the exact assembly sheet). Add entries to `editor-menu.ts`: "Mates…"
and "Linked copy" under Assemblies (opening the Assembly dialog on its Mates or Groups tab, or
placing a linked copy of the selection), and "Add datum…" / "Add tolerance frame…" under Drawings
and checks (disabled without an exact sheet). Regenerate the macOS menus, update the menu tests,
and check the iPad File menu still scrolls. Then sync BrickWright (task 0); its CAD tab picks the
entries up with no BrickWright-side code. Done when the entries work on desktop and iPad in
CrispCAD and in BrickWright.
*In CrispCAD 2026-12-08:* Assemblies › "Mates…" (Mates tab) and "Linked copy" (one linked instance
of the one selected body, placed beside it: the Groups tab's code, `assemblyPanel.placeLinkedCopies`);
Drawings and checks › "Add datum…" and "Add tolerance frame…", enabled by the new menu requirement
`hasExactSheet` (the document has an exact assembly sheet), open the first such sheet with the
datums panel open and picking once its exact layout is ready (`drawingPanel.open({sheetId,gdt})`).
macOS menus regenerated; `tests/editor-menu.test.ts` and `tests/browser/editor-menu-assembly.spec.ts`
(`ipad`, by touch, including the File menu scrolling to its last item). BrickWright pins 12dc760
(#2584): the four entries run from its CAD tab's File menu on desktop and iPad; checks in its
`docs/CAD-EDITOR-INTEGRATION.md` note of 2026-12-08.

**Task 3. Pick mate faces by tapping them in the 3D view.** **Done 2026-12-08.**
Today the Mates tab lists faces (number, kind, area, normal). Reuse the exact face picking that
datums already use on sheets and the viewport edge picking (`5db89fe`, visibility at each
element's own point): tap a face on instance A, then on instance B, and fill the mate's two face
names. Keep the list as a fallback. Browser spec on `ipad` by touch. Done when a coincident mate
can be made with two taps and the stale-name error still fires.
*Done:* the exact `faces` operation takes `faceMesh: true` and then returns each body's faces as
triangles in world millimetres, each tagged with its face's place in the named-face list (-1 for a
face without one of our names, such as a fillet's round); the same face-wise tessellation exact
drawings use, at most 400 000 triangles over all bodies (`MAX_PICK_TRIANGLES`; a body past that
comes without triangles and its faces are chosen from the list). The terminal, MCP and CLI never
ask for it. The Mates tab's **Pick faces in the view** sets the dialog aside and the viewport's
`pickFaces` (`viewport-face-pick.ts`) casts the tap's ray against those triangles: the nearest hit
over every body names the face, so a face hidden by another body or by the body's own front never
takes the tap. The first tap names the first body's face (another tap on the same body changes it),
the second a face of another body; the picked faces are drawn over the model, the dialog comes back
with both lists set, and **Add mate** solves as before (stale names are refused by the solver, as
the unit tests check). Escape or **Cancel** ends picking with nothing chosen; the lists stay as the
fallback. The canvas publishes a tap point on each visible face in `data-face-pick-targets` for
tests and assistive tools. `tests/mate-face-pick.test.ts` (kernel meshes, ray hits, a fillet's round
as -1) and `tests/browser/mate-face-pick.spec.ts` (`ipad`, by touch: two taps, a coincident mate
that turns the lid over onto the base). No document version: nothing new is saved. BrickWright pins
55e957f (#2593): the two-tap mate works in its CAD tab on desktop and iPad.

**Task 4. More mate kinds.** **Done 2026-12-08 (document version 53).**
Add angle, tangent (plane–cylinder), edge-coincident and symmetric mates, plus distance/angle
limits, in `packages/core/src/mates.ts` and its solver; let the user choose the grounded body per
assembly instead of "first body of the first mate". This saves new data, so it takes the next
document version. Done when each kind has a unit test (solved placement, refused over-constraint,
stale name) and a `verify:brickwright` case.
*Done:* `mates.ts` has the kinds `angle` (two planes, `angle` in degrees between the outward
normals, more than 0 and less than 180), `tangent` (a plane and a cylinder in either order: the
axis parallel to the plane at the radius on its outer side), `edge-coincident` (two named lines made
collinear, or two named circles with their centres together and axes parallel; the sides hold
`edge: "faceA+faceB[@k/n]"`, the version 44 edge references) and `symmetric` (face b is face a
mirrored in `plane`, a planar face of any top-level body). Distance and angle mates take `min` and
`max` instead of one value: a limit asks for nothing while the value lies inside and holds the nearer
bound otherwise. `assembly.grounded` lists the bodies the mates never move; without it each set
keeps its static bodies or the first body of its first mate, as before. The exact `faces` operation
also returns each body's named lines and circles (`edges`, numbered as the `edges` command lists
them). Commands: `mate angle <deg>|<min>..<max>`, `mate distance <min>..<max>`, `mate tangent`,
`mate edge-coincident "A" <edge> "B" <edge>`, `mate symmetric "A" <face> "B" <face> "C" <face>`,
`mate ground "body" … | none`. The Mates tab shows the fields each kind needs (an edge list for
edge-coincident, the mirror plane for symmetric, Limit with least and greatest values) and a
**Stays in place** choice. The solver: the constructive pass also shifts a body to a limit's
nearer bound and turns an angle mate's body when its faces start parallel (the cosine has no slope
there); limits are solved as an active set (left out, then held at a bound that was crossed); each
iteration tries the plain Gauss-Newton step before damped ones, and finite-difference noise is
dropped from the Jacobian. Both fixes came from the browser spec, where a grounded second body and
bodies far apart made the damped solver stall; version 51 results are unchanged in the tests.
Model source accepts project versions up to 53 (it stopped at 51, so version 52 documents could not
be compiled from source either). `tests/assembly-v53.test.ts` (13 tests: each kind solved, refused
over-constrained, stale face or edge; limits; grounded bodies; the saved form; copies and unlinking
rename edge references), `tests/browser/mate-kinds.spec.ts` (`ipad`), and the version 53 case of
`verify:brickwright`. BrickWright pins a55ccb8 (#2595).

**Task 5. Simulate a turning planetary carrier.** ~~Done 2026-12-08.~~
The physics gear constraint relates hinge rates in each hinge's frame and ignores the carrier's
own speed, so the simulation refuses such a set and points to the mechanism check. Either add the
carrier term (planet rate relative to the carrier) to the gear coupling in the simulation worker,
or drive the planets through a custom constraint. Done when the planetary preset with `fixed ring`
and `fixed sun` turns in the simulation with the ratios the mechanism check gives (4× and 4/3× for
the preset) and the refusal is removed.

*Done.* The meshes inside the carrier stay Jolt gear-mesh constraints (they already hold their
ratios in the carrier's frame). Only the mesh between the hinge that turns the carrier and a hinge
on the carrier needed the carrier term: with the carrier turning on a fixed body, ω(inner) =
k·ω(carrier) in hinge rates is, in world rates, ω_X·a − (s + k)·ω_P·c = 0 (X the inner gear, P
the carrier, a and c their hinge axes, s = a·c = ±1), which is Jolt's two-body gear constraint
with ratio −(s + k) (`packages/physics/src/world.ts`). A carrier turning on a moving body, or
on a hinge whose axis is not parallel to the inner hinge's, is still refused, with its own reason;
the old blanket refusal is gone. No document change (no new version). The coupling is
velocity-level only (Jolt's position correction needs both hinge angles in one frame), so a fixed
member can creep over long runs (measured: the fixed ring moved about 0.26° while the carrier made
two-thirds of a turn).
`tests/planetary-physics.test.ts` (the preset with the ring and with the sun fixed turns at 4× and
4/3× the carrier, the ring or sun stays still and planet 1 stays on its orbit; a plain arm-and-block
rig with k = 1, ½ meshed from the inner hinge, and −3, so the carrier term's sign is checked; the
refusal on a moving base) and `tests/browser/planetary-simulation.spec.ts` (`ipad`: motor A turns
the carrier in the Simulate panel, and the sun and ring hinges read 3× and −1× the carrier).
BrickWright pins fd498bd (#2601).

**Task 6. DWG export of drawing sheets.** ~~Done 2026-12-08.~~
acad-ts 3.9.0 (MIT, already a dependency) writes the sketch DWG export (`encode-sketch-dwg.ts`).
Write a sheet writer that maps the sheet layout's lines, arcs, ellipses, text and dimensions onto
its `DwgWriter`, the way `drawing-dxf.ts` does for DXF, in a worker. Offer it next to PDF/SVG/DXF
in Export drawing. No independent MIT/BSD DWG reader is known, so check by round trip through
acad-ts and by comparing entity counts with the DXF export. Done when a sheet with views,
dimensions and a datum exports as DWG and reads back with the same entities.

*Done.* `packages/editor/src/drawing-dwg.ts` writes the views page as an AutoCAD 2018 (AC1032) DWG
with acad-ts's `DwgWriter`, entity for entity as the DXF R2000 export: its layers and linetypes
(now exported from `drawing-dxf.ts`), LINE/LWPOLYLINE, CIRCLE, ARC, ELLIPSE, TEXT, and each
recorded dimension as a DIMENSION (linear, aligned, diameter, radius) whose lines and text form its
own anonymous block, the text where the sheet put it. Instead of the DXF's per-dimension DIMLFAC
override, one dimension style "Sheet" carries DIMLFAC = 1 / sheet scale. It runs in the existing DWG
worker (`sketch-dwg.worker.ts`, request `sheet`), so acad-ts is bundled once; **Export drawing DWG**
sits beside DXF in the Drawing sheet dialog, and the menu entry reads **Export drawing (PDF, SVG,
DXF or DWG)…** (macOS menus regenerated). acad-ts names anonymous blocks by handle (`*D181`), not
`*D1`. The MCP tool and the CLI do not write DWG (they would load acad-ts outside a worker).
`tests/drawing-dwg.test.ts` (an exact sheet with nine automatic dimensions, a datum and a flatness
frame, and a 2:1 sketch sheet with all four dimension kinds: read back through acad-ts, the same
model-space entity counts, geometry and dimension blocks as the DXF read by acad-ts, measurements
times DIMLFAC equal to the model values; a hand-made sheet with arcs both ways round, part ellipses,
hidden and thread circles and the error layer) and `tests/browser/drawing-dwg.spec.ts` (`ipad`: the
button exports an AC1032 file with the DXF download's entity counts). No document change.
BrickWright pins c79218f (#2604); its `verify-cad-editor.mjs` follows the new menu label.
Flaky before this task (they fail at fd498bd as well, on alternate runs): the iPad specs that
open the Objects panel to reach **Create assembly drawing** or **Create drawing sheet**
(`exact-drawing-export`, `drawing-gdt`, `exact-drawing`, and three tests in `drawing-sheet`).
The button is sometimes not there after Objects is opened. **Fixed 2026-12-09**: the Objects and
Properties buttons toggle, and the specs tapped them whenever the target was not yet visible,
which closed a panel that was already open (on the iPad layout Objects is open at start). The
helper `reveal()` in `tests/browser/panels.ts` taps only while the panel's heading is hidden and
polls for the target; every spec uses it. `drawing-sheet.spec.ts` runs with a 240 s test timeout.
Under a load average above 100, a test can still time out because the test worker gets no CPU (the
trace shows the browser done with a tap and the next command not sent for minutes). Each such test
passes when run alone.

**Task 7. Datums and tolerances outside the dialog.**
Add terminal, MCP and CLI commands to place and remove datums and tolerance frames on a saved
exact sheet (by face name), alongside `cad_drawing`. Done when the three surfaces can add a datum
and the result matches one placed in the dialog. **Done 2026-12-09.** The registry commands `datum` and `tolerance`
(`packages/core/src/drawing-gdt-commands.ts`) place by stable face name or edge reference, move a
datum given its letter again, and remove them with `delete` (a datum a frame uses stays until the
frame goes). A drawing host lays the sheet out on the exact model and refuses a name that does not
resolve; without a view or `at X,Y` it takes the view showing the face edge-on (else drawn longest)
and a free place beside it (`packages/editor/src/drawing-gdt-place.ts`). The canonical invocation
records the view and place. Surfaces: the editor terminal (the dialog's projection, on the
script's own model), `cad_run_commands` and the new MCP tool `cad_drawing_gdt`, and the CLI's
`run`. `renderDrawingSheet` (MCP `cad_drawing`, CLI `drawing`) now draws a sheet saved in an
exploded view exploded, as the dialog does. It used to draw the bodies in place. No document version: the data is
version 52's. Checks: `tests/drawing-gdt-commands.test.ts` (the same datum by command and by the
dialog's data: equal saved item and identical paths and text; automatic placement in range and
without overlaps; refusals; replay of the canonical lines; MCP and CLI on a `.bcad`) and
`tests/browser/drawing-gdt-terminal.spec.ts` (iPad: the terminal places datum A, the dialog draws
it, the same datum tapped by hand saves the same face, view and place).

**Task 8. STEP import of repeated parts as linked instances.**
The kernel's STEP reader returns each occurrence placed as its own B-rep, so a repeated part is
stored once per occurrence. In the lab, return each occurrence's placement together with a shared
part id (a new kernel release); in CrispCAD, import one body per part and an `instance` node
(version 51) per further occurrence. Done when a STEP file with a repeated part opens with one
body and linked instances, and its exported STEP matches the original's product structure.
**Done 2026-12-09.** Kernel release `exact-kernel-v0.1.12` (lab `develop` 47bed0b93): `importStepBodies` gives each further occurrence of a repeated solid `instanceOf` and a
rigid `placement`, fitted to the vertices and centroid and kept only when every vertex, the
volume, the centroid and the inertia tensor agree (a mirror image stays a body of its own);
`exportStep` bodies with a `placement` are written as an assembly, one product per solid and one
named, placed occurrence per body. It also ships the `step-structure.d.ts` that 0.1.11's types
import but its tarball lacked. Fusion files: Feather RP2040 58 bodies in 24 parts, Metro Mini 55
in 42, MPM3610 23 in 20, SO-100 arm 19 in 15, no refusals. In CrispCAD: a copy is neither stored nor meshed; it becomes an `instance` node of the
first occurrence at the kernel's placement (version 51; Euler angles from the rotation matrix);
`export step` of a part and its instances passes the part's solid with each instance's relative
placement, so the file is an assembly again, and bodies that touch are then not refused (they are
separate products). Tests: `tests/step-import-instances.test.ts` (import, export round trip of
products, occurrence names and copies, German), `tests/assembly.test.ts` (MPM3610 now version 51
with 3 instances), `tests/step-import-progress.test.ts`, `tests/browser/step-import-instances.spec.ts`
(iPad). Recorded exact commands from 0.1.11 replay as stale, as with every kernel bump.

**Task 9. Manufacturing gaps.**
In order of use: sheet-metal checks (**done 2026-12-09**, see "Bent sheet metal": bend radius,
bend relief, flange length; hole-to-bend distance is the natural next rule); pocket width against
the tool (**done 2026-12-09**: `cnc.pocket-width` in `packages/geometry/src/analysis/manufacturing.ts`.
The pockets are the depth check's, now found by `findPockets`. In the floor's plane, rays from
points along every wall, at most half a tool diameter apart, cross to the first facing wall within
45° of parallel; islands (inner loops rising into walls) count, holes through the floor do not. A
pocket narrower than the tool diameter fails, with the narrowest span marked. Tapering ends and
corners stay the internal-corner check's. Tests `tests/manufacturing-pocket-width.test.ts` (square,
R2.5 corners, a slot, an island, a hole, mesh), the MCP row list, the `manufacturing.spec.ts`
walkthrough); floor-to-wall radii (**done 2026-12-09**: `cnc.floor-radius`. A floor fillet is a
concave cylinder along the floor, or the blend round a corner that joins such cylinders, tangent to a
pocket floor. It passes when it is a standard bull-nose corner radius (`STANDARD_CORNER_RADII`,
0.2 to 6 mm) up to the tool's half diameter, or exactly that (the tool's ball-nose), and warns
otherwise: larger than the tool's ball-nose (a larger ball-nose or 3D finishing) or not a standard
radius (a special tool). The pocket width is now measured wall to wall above floor fillets. Tests
`tests/manufacturing-floor-radius.test.ts`); minimum hole size per tool (**done 2026-12-09**: `cnc.holes`. A
full concave cylinder along a tool axis narrower than the end mill is drilled, a wider one milled
round. Drilled holes fail below the new setting `minDrillMm` (1 mm; `--min-drill`, "Smallest drill
(mm)" in the CNC fieldset, MCP `minDrillMm`) and warn when not a standard metric drill size (0.1 mm
steps to Ø13, 0.5 mm above) or deeper than 10 × their diameter; a hole along no tool axis warns
that it needs another setup. Tests `tests/manufacturing-cnc-holes.test.ts`); ribs and bosses for moulding (**done 2026-12-09**:
`mold.ribs`. A rib is two opposite planar faces, material between them, that both meet one base
face concavely and one top face convexly; a boss a full convex cylinder whose foot meets a planar
base concavely, with a coaxial bore or solid. Each is measured against the wall under its base face
(median of sampled thicknesses): a rib or boss wall above 0.6 × that wall, a rib taller than 3 × it
and a solid boss wider than 0.6 × it warn (1 % allowance, since the wall is sampled). Ribs with a
filleted root are not recognised yet; drafted sides are, measured between the two faces'
reference points. Tests `tests/manufacturing-ribs-bosses.test.ts`).
Sheet-metal additions (2026-12-09): **holes near bends** (`sheet.hole-bend`, warn: a hole through a flange,
a full concave cylinder along the flange normal sharing an edge with it, whose edge is closer than
2 × thickness to the bend's tangent line) and the **flat blank** (`sheet.flat`, information: the
mid-surface area, volume over thickness from the exact body's mesh, corrected per bend by
θ·t·(K − 0.5)·width for the new setting `kFactor` (0.44; `--k-factor`, "K-factor" field, MCP), each
bend's allowance θ·(r + K·t), and the developed length when all bends are parallel and equally wide;
the method from kernelCAD upstream's sheet-metal flattening, d313602ab). **Task 9 is done.** Analysis only (no document
version) unless a saved per-document process is added. Done per check: a row in the checks panel,
the `check` command, MCP and CLI, German, unit tests and the `manufacturing.spec.ts` walkthrough.

**Task 10. Faster STEP import (optional, after task 1).**
Worker time is the exact kernel's (read, boxes, STEP write, meshing). Options: split bodies across
two workers, skip the STEP write for bodies that already carry their source text, mesh lazily.
Measure before and after on the Feather board; done when the device time from task 1 drops.

### Exact features in BrickWright's menus (Phase 7.1, 2026-11-27)

BrickWright's CAD tab hid the editor's File group (embedded editors leave File to the host), so
STEP import as exact bodies, STEP export, exact measure and drawings from exact edges were
reachable there only through the terminal. Now:

- **One menu definition.** `packages/editor/src/editor-menu.ts` lists every menu item (command,
  label, section, separators, availability, whether it loads the exact kernel); the editor
  resolves it per state with `editor.menuItems()` (translated, enabled or not), and the SDK
  exports it. A host shows those items and runs `executeCommand(item.command)`.
- **New editor commands** behind it: `export-step`, `exact-edges` (Fillet, chamfer, shell on
  "Chosen edges", going straight to picking in the 3D view once the kernel has listed them),
  `measure-exact` (a dialog with the kernel's volume, area, bounds and centroid for the selection,
  or all bodies), `recompute-exact`, `drawing` and `drawing-exact` (assembly drawing with "Exact
  edges (B-rep)" set). The standalone toolbar shows the same items in its File and Edit menus.
- **BrickWright** (host wiring only): its File menu, at the left of the CAD tab's bar, gains
  "Import STEP as exact bodies…" (a `.step,.stp` chooser: `requestImport` now receives
  `{accept, purpose:'exact-step'}`) and "Export STEP (exact B-rep)…", and the submenus "Exact
  modeling (B-rep)" (fillet/chamfer/shell, chosen edges with 3D picking, measure, recompute),
  "Holes and fasteners" (Phase 6.2's standard hole, fasten holes, standard parts) and "Drawings and checks" (assembly drawing, from exact edges); the remaining editor commands join
  Edit > CAD tools. With the compact chrome on narrow windows and iPads, the File menu sits in the
  CAD bar and the rest of the menu bar behind the "..." toggle; submenus open on tap.
- Same tablet limits and lazy loading: every item runs through the same exact worker, so nothing
  under `assets/exact/` is fetched until one runs.
- German: `locales/de-editor-menu.ts`; `tests/editor-menu.test.ts` fails on an untranslated item
  and on a macOS menu command the definition lacks. Browser: `tests/browser/editor-menu-exact.spec.ts`
  (desktop and `ipad`).

Fixed on the way: a mouse could not pick the edges of a box's top face in the 3D view (touch
could). The hidden-edge test interpolated an edge's depth linearly in screen position, which in
perspective puts the point under the cursor of a receding edge millimetres behind the face it
lies on, beyond the mouse's narrower slack; depth is now interpolated perspective-correctly
(`depthAlong`), and `exact-edge-pick-viewport.spec.ts` passes with a mouse as well.

Since then (2026-11-27) no host keeps its own copy: the macOS app's native menus are generated
from the definition at build time (`scripts/generate-mac-menus.mjs` writes
`apps/macos/EditorMenu.generated.swift`; File gains the exact STEP items and one submenu per
further section ("Exact modeling (B-rep)", "Holes and fasteners", "Assemblies", "Drawings and
checks", and any section added later), Object a "CAD tools" submenu;
enablement comes from `editor.menuItems()`; see [MACOS.md](MACOS.md#native-menus-and-shortcuts)),
and the standalone toolbar's File and Edit dropdowns are rendered from it (`editorToolbarMenu`:
Edit takes the object items marked for it and the exact, assembly and edit sections, File the
rest; an entry's optional `toolbar`, `short` and `hint` say where and how it appears). A
command added to the definition reaches every host's menus; `tests/editor-menu.test.ts` checks
the generated Swift table is current.

### Layerling project import (2026-12-11)

Layerling (`.lyl`) projects import as one history step through `File › Import layerling project…`,
`import lyl`, `cad_import_lyl` and the CLI. The reader (`packages/geometry/src/lyl/`) is clean-room
BSD-3-Clause code written from layerling's published format description at `1ddfbe1b`, with the
node field names observed as data in files saved by the public app; no layerling (AGPL) code was
read. No new persisted form or document version: objects become primitives, shape generators,
solid/hole unions, assembly groups (version 50, existing) and meshes; hidden objects use the
existing `assembly.suppressed` (the session's `insert` gained a `keepSuppressed` option so a paste
is unchanged). Everything else is listed in the report by kind. Checked against layerling's own
STL/3MF exports of the same designs: bounding boxes agree exactly for every mapped shape (turned,
lifted, on faces, in a turned group with a hole, an imported STL), volumes within tessellation
(≤ 1.2 %). No `.lyl` export: the node schema is not specified, so a valid file cannot be checked.
Details, limits and coverage: [LYL-IMPORT.md](LYL-IMPORT.md).

### IGES import as exact bodies (2026-12-10)

IGES files import as exact bodies through the same path as STEP, with no new persisted form and
no new document version: a clean-room IGES reader (`packages/exact/src/iges/`, original
BSD-3-Clause code written from the public IGES 5.3 specification only; no OpenCASCADE,
occt-import-js, FreeCAD or other GPL/LGPL code read; no dependencies) turns the file's solids into
AP214 STEP text in memory, the kernel's strict `importStepBodies` builds them, and each body is
stored like an imported STEP body (`exact-body`, version 45, the kernel's own STEP, measures,
display mesh; `origin` the IGES file). The exact kernel is unchanged (0.1.12).

- **Reader**: fixed 80-column ASCII form (sections, Hollerith strings, delimiters, Terminate
  counts), Global units flag and model scale, 124 matrices (chained), 308/408 subfigures.
- **Geometry**: 186 B-reps (502/504/508/510/514, voids), closed 514 shells, and 144/142, 143/141,
  128, 108, 118, 120, 122 surfaces stitched along shared edges into closed shells; faces of a B-rep
  may lie on 108 or 190–198; boundaries from 110, 100, 102, 106 (polylines) and 126. Surfaces of
  revolution and tabulated cylinders become planes, cylinders, cones, spheres or tori where they
  are one (else `SURFACE_OF_REVOLUTION`/`SURFACE_OF_LINEAR_EXTRUSION`), ruled surfaces rational
  B-spline surfaces. Every loop is oriented on its surface in parameter space (seams, poles and
  apexes handled) and faces against their neighbours; boundaries must lie on their surfaces.
- **Report and refusals**: entities it leaves out (wireframe, annotation, hidden, unbounded,
  unsupported) are listed in the import's output by type and directory entry; anything that would
  make the import partial or inexact refuses the whole file, naming the entity (open sheets too:
  the kernel stores closed solids only). Limits: 16 MiB (4 MiB on tablets through the existing
  `maxStepImportBytes`), 200,000 entities, 250,000 control points per B-spline, 64 solids, 20,000
  faces, 1,000 subfigure instances, nesting 16.
- **Wiring**: `runIgesImport` (core; `import iges [file]` in the registry and terminal), File ›
  "Import IGES as exact bodies…" (editor menu, toolbar, generated macOS menu; the macOS open panel
  now also offers `.igs`/`.iges`), MCP `cad_import_iges`, CLI `import <project> <file.igs>`
  (chosen by extension), history label "Import IGES", German in `locales/de-iges-import.ts`.
- **Checks**: `tests/iges-import.test.ts` (17 original fixtures from `tests/iges-fixture-writer.ts`:
  volume, area and box against analytic values for a 186 box, with reversed loops and with a
  cavity, inches with a 124, two 408 instances, cylinders from 120 and 122, a trimmed rational
  B-spline patch, sphere, cone, torus, a turned B-spline, a B-spline prism; report; refusals;
  German; tablet limit; fillet on an imported body; registry, MCP, CLI) and
  `tests/browser/iges-import.spec.ts` (desktop and `ipad`). Details: [IGES-IMPORT.md](IGES-IMPORT.md).
- **Open**: qualification on real-world IGES exports (trimmed-surface files with T-junctions
  between faces are refused as open today; splitting edges at such vertices is the next step),
  conic arcs (104) and parametric splines (112/114), open sheets (needs a sheet form in the
  kernel and the document), placed copies for repeated 408 instances (they are separate bodies).

### Kernel lab catalog in the model library, kernelCAD import on the fly (2026-12-10)

All 2,402 CC0 catalog models of the kernel lab at `c847a2212` are browsable and insertable in the
model library ([MODEL-LIBRARY.md](MODEL-LIBRARY.md#kernel-lab-catalog)), so BrickWright's CAD editor gets
them with the SDK. They convert completely (none partial or refused) and every part builds
([CODE-CONVERTERS.md](CODE-CONVERTERS.md#on-the-fly-and-the-whole-catalog-2026-12-10)).

- **Shipping.** `library/kcad-catalog/`: one catalog file (268 KB), one gzipped script bundle per
  kit (50, 2.2 MB) and one WebP sprite of 128 px previews per kit (50, 2.2 MB); 4.7 MB in all, built by
  `scripts/build-kcad-catalog.mjs` from lab git objects and pinned by SHA-256. Startup loads none of it;
  opening the library loads the catalog file, a kit's sprite and bundle load when that kit is shown.
- **Library UI.** Kits are categories; search covers title, tags, description and kit; parameters and
  presets; insertion as editable CAD Script parts with one provenance record (source URL at the commit,
  SHA-256, CC0-1.0). English and German, 44 px controls.
- **Import on the fly.** File → Import kernelCAD script… (`.kcad.ts`/`.kcad.js`), `crispcad import
  <project.bcad> <model.kcad.ts>`, MCP `cad_import_kcad` and `cad_convert_code` with inputFormat
  `kcad`. A bounded type stripper of our own (7.1 KB minified, 2.5 KB gzipped) replaces the
  TypeScript compiler in the browser. Licence gate CC0-1.0/MIT; the file name, SHA-256 and licence
  are written at the head of each program (no new persisted field, document version unchanged).
- **Converter.** Holes, helix sweeps, lofts with different section counts (the polar rule, ported
  from the lab under MIT), lofts that turn back or end in points, self-touching outlines and long
  outlines are converted.
- **Tests.** `tests/kcad-catalog.test.ts` (bundle format, loader, hashes, search, parameters,
  provenance, insertion from the committed bundle), `tests/kcad-strip-types.test.ts`,
  `tests/mcp-kcad.test.ts`, `tests/kcad-import.test.ts`, and the `ipad` spec
  `tests/browser/model-library-kcad-catalog.spec.ts` (open, filter a kit, search, insert, check the
  bodies, then import a `.kcad.ts` from the File menu).
- **Updating.** Rerun the build at a new lab commit and commit `library/kcad-catalog/`; the
  committed-bundle test pins the model count.

### Audit follow-ups (2026-12-10)

An audit found features reachable from only one side (GUI or MCP/CLI). Closed here:

**Drawing sheets by command.** Sheets could be rendered (`cad_drawing`) and given datums and
tolerances (`cad_drawing_gdt`) without the GUI, but not created or edited. The registry command
`drawing` (`drawing [list]`, `drawing "sheet"`, `drawing new assembly|<body> [options]`,
`drawing set "sheet" [options]`, `drawing remove "sheet"`, `drawing anchors "sheet"`,
`drawing dimension "sheet" <kind> <from> [<to>] at X,Y`, `drawing dimension "sheet" delete <n>`)
and the MCP tool `cad_drawing_sheet` (a thin wrapper over it) cover title, scale, hidden lines,
zone grid, title block, section with jogs, and on assembly sheets parts list, exact edges,
automatic dimensions and exploded view; on part sheets the dialog's six dimension kinds by anchor
id and (2026-12-11, version 55) ordinate and baseline dimension sets.
`packages/core/src/drawing-sheet-commands.ts` builds the saved sheet as the dialog's `read()` does
(same fields and key order, no others; the dialog's defaults for a new sheet) and saves it with
`session.saveDrawingSheet`, so validation and the document version (55 with dimension sets, 54 with
zones, 48 with exact edges, …) are the dialog's. It shares the `datum`/`tolerance` dispatch and
host: `DrawingGdtHost.layout` (new, optional; `createDrawingGdtHost` provides it in the editor and
the MCP host) lays the sheet out first, so a sheet the dialog would not let you save (does not
fit, section legs miss the material) is refused, and a dimension whose anchors do not resolve is
refused with the dialog's message. Not covered: edge and curve dimensions on assembly sheets
(picked on the projected edges in the dialog). Tests `tests/drawing-sheet-commands.test.ts`
(dialog parity byte for byte, defaults, version, refusals, replay, MCP and CLI).

**Check interference and Measure (mesh) in the GUI.** Static interference with a clearance
(`cad_check_interference`, the CLI's `interference`) was in the GUI only inside Check mechanism,
which needs a joint; and the mesh measures of `cad_inspect` had no dialog (Measure exactly loads
the exact kernel, heavy on an iPad). Two dialogs in Drawings and checks and the command palette
(`packages/editor/src/inspection-panels.ts`): **Check interference…** (clearance and smallest
overlap; each overlapping or near pair selects its bodies) and **Measure (mesh)…** (volume, area,
size, centroid, triangles and closed-mesh topology per body, selected bodies only optional). Both
run in the geometry worker (new requests `interference` and `inspect`; meshes stay there) and
never load the exact kernel; neither saves anything.

**Section probe.** Area, perimeter and loops of the model cut at a plane, with a stack scan for
the thinnest section: `packages/geometry/src/analysis/section-probe.ts` turns each body's mesh so
the normal is +Z (a proper rotation, so Manifold's outer and hole loops keep their orientation)
and slices it; data, parser and formatter in `packages/core/src/section-probe.ts`. Registry
command `section <x|y|z|-x|-y|-z|X,Y,Z> [at <mm>] [scan [<planes>]] [targets]` (terminal,
`cad_run_commands`, the CLI's `run`), MCP `cad_section_probe`, and **Section probe…** in the
inspection menu (tapping the thinnest or largest section probes at that plane). Read-only, no
document version. Tests `tests/section-probe.test.ts` and the browser walkthrough
`tests/browser/geometry-checks.spec.ts` (`ipad` project: the three dialogs, 44 px targets, no
history entry, no exact-kernel request).

**Parameter sweep.** Evaluating the model over a range of parameter values had no tool on any side
(configurations store named value sets, one at a time). `packages/core/src/parameter-sweep.ts`
lists the sweepable parameters (document parameters by name, coded bodies' `param`s as
`<body>.<param>`), parses ranges and lists, builds each case on a private trial session through the
ordinary `setParametric`/`updateCode` edits (so a value the editor would refuse fails the same
way, and is reported per case with its message) and measures it through a `DesignMeasureHost`:
one evaluation per case in the geometry worker (`packages/geometry/src/analysis/design-measure.ts`:
volume, area, bounds per solid body; optional interference and printability issues). Mass is
volume × the body's physics density, reported only where a body has one. At most 50 evaluations
(`SWEEP_MAX_EVALUATIONS`, the product of both axes), refused before anything is built. Registry
command `sweep` (list; `sweep <parameter> <values> [by <parameter> <values>] [interference
[<mm>]] [printability]`; `sweep apply …` commits values as one Undo step "Apply parameter sweep
value" through `createDocumentCommand`), MCP `cad_parameter_sweep` (JSON, `format: "csv"`), CLI
`sweep` (JSON, `--format csv`, `--csv <file>`), and **Parameter sweep…** in Drawings and checks and
the command palette (`packages/editor/src/sweep-diff-panels.ts`): a table of cases; tapping a row
closes the dialog and shows that case in the 3D view (an evaluated variant, never committed) with
Previous/Next/Back to table/Apply/Done; Apply commits it as one history step, a model change ends
the preview. No persisted data and no document version.

**Revision diff.** Comparing two states of a project was not possible anywhere (history could be
listed and restored, not compared). `packages/core/src/revision-diff.ts` diffs two documents by
node id: added, removed and changed nodes (changed fields by a key-order-independent comparison,
renames, coded bodies' sources as an LCS line diff with two lines of context and their parameter
overrides), document parameters (by expression), other document fields (`parametric.bindings`,
`roots` order, model source as a line diff), and with a measure host the volume and box of each
top-level body before and after. Registry command `diff [undo <n> | revision <serial>]
[--no-geometry]`; the Undo steps come from a new read-only `session.pastDocument(steps)` (the
undo snapshots the session already keeps), saved revisions from a `RevisionSourceHost` (the MCP
host's history archive). MCP `cad_diff` (`serial`, or `base64` of another `.bcad` or model JSON),
CLI `crispcad diff a.bcad b.bcad` and `diff p.bcad --revision <n>` (neither file is written), and
**Compare revisions…** (an Undo step, or a project file through the host's `requestImport` with
purpose `compare-project` or a file input; tapping a body selects it). Read-only, no document
version. Not covered: the standalone app's saved iterations (IndexedDB history) are not offered in
the dialog (use a saved `.bcad` file, or the MCP/CLI `revision` form), and generator presets' own
parameters (shape generators) are not sweepable, only document parameters and code `param`s.
Tests `tests/sweep-diff.test.ts` (registry, MCP, CLI, German) and the browser walkthrough
`tests/browser/sweep-diff.spec.ts` (`ipad` project: both dialogs, preview, Apply as one step, file
comparison, 44 px targets, no exact-kernel request).

## Owner decisions (2026-11-24)

- **Licence of the exact kernel: MIT + Apache-2.0 only.** `@classcad/smlibwasm`
  is `MIT AND Apache-2.0 AND OFL-1.1`, and its only OFL items are the Lato font
  (`dist/_fonts.js`, `dist/_fonts.d.ts`) and `fonts/OFL.txt`. The kernel package
  aliases the font to an empty module. Modeling and STEP are unaffected, and
  `Text()` without a font fails cleanly. Tree-shaking alone does not remove the
  font, so the alias is required.
- **Kernel lab name.** The fork is `CrispStrobe/crispcad-kernel-lab`. Product
  branding inside the lab moves from "CrispCAD" to "CrispCAD kernel lab".
- **Downstream direction.** The chain is crispcad-kernel-lab → CrispCAD →
  BrickWright (see [Dependency chain](#dependency-chain)).
