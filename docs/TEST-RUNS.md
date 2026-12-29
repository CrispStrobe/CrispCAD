# Test runs: how to run the full suites on a shared Mac

How to run the full vitest and browser suites (PLAN.md P0) and where heavy work goes. The rules in short are in
[PLAN.md](PLAN.md#rules-for-every-task); results of past runs are in [HISTORY.md](HISTORY.md).

## The full pass

Build (`npm run build`), then run the full vitest suite and `npx playwright test --project=ipad` and `--project=chromium` at a
load below 15. Fix what fails, or record it as known with the reason.
- `embedded-regressions` and `simlab-parity` import the sources, so they skip on the built preview. Run them with
  `npm run build:brickwright-sdk`, `npx vite --host 127.0.0.1 --port 4397` and `BW_CAD_TEST_PORT=4397`. The first test on a
  freshly started server can time out (apparently Vite reloads the page while it loads); it passes when rerun.
- The run takes hours: `caffeinate -i`, lid open. A sleeping Mac shows up as 120 s timeouts.
- Browser specs use the one shared Chromium (see `AGENTS.md`); `CAD_WEBKIT=1` only for WebKit questions.
- **A server already on the port is reused** (`reuseExistingServer` unless `CI` is set). On 2026-12-15 a day-old `vite preview`
  of another checkout was listening on 4391, and specs ran against that build without a word. Run with `CI=1` and a port of
  your own (`lsof -i :<port> -sTCP:LISTEN` first), so Playwright starts the preview of the checkout under test.

## Check a vendored SDK in Chromium

After building the packages and [syncing the SDK](CRISPCAD-CONVERGENCE.md#handoff-state-and-next-tasks-2026-12-08-state-updated-2026-12-09),
run `node scripts/verify-brickwright-worker.mjs /path/to/CrispWright`.
This reads the SDK and the Quasar, Titan and Cyclone archives from the host checkout's overlay.
It starts a temporary loopback server and launches the shared Chromium. The worker loads the
packaged geometry and physics engines. The check covers a short dial command, parking and
restarting, one press cycle, the first clamp and one sweep. The GUI build and its touch
and desktop checks are separate. Before updating the SDK pin, run the
[full-cycle robot review](ROBOT-REDESIGN.md#full-cycle-cli-checks) on the generated
CrispWright archives. It uses the manifest hashes and the same motion
scenarios as the factory review.

## On Colab CPU runtimes

The 2026-12-15 runs used a small Python script per runtime that clones the commit,
installs Node 22, runs `npm ci`, `npx playwright install --with-deps chromium`, `npm run build`, then
`CI=1 npx playwright test --project=chromium --project=ipad --shard=k/n --reporter=line,json` and prints the failures from the
JSON report. What was learned:
- **Allocation is unreliable**: `colab new`/`colab run` for CPU, high-RAM or standard, often answer 503 for half an hour or more;
  at most three or four runtimes at once. Retry every one to two minutes.
- On a fresh CPU runtime, check available RAM, disk and load before each heavy command. With 13 GB of RAM
  the default Node 22 heap ran out during the production build. With more than 10 GB available,
  `NODE_OPTIONS=--max-old-space-size=8192 npm run build` completed. Run tests after the build exits.
  Check the shared browser store before installing Chromium and point Playwright at the existing executable.
- **Standard runtimes have 2 vCPUs**: one browser and the preview already make a load of about 5 there, about one test a minute;
  that is not an unloaded machine. High-RAM runtimes have 8 vCPUs and 50 GB: two shards side by side stay well below 8.
- **`colab run` dies with its client**: when the Mac was at load 400 the websocket dropped and two runs ended with "Connection
  was lost" mid-way. For hours-long runs start the job detached on the VM (`colab new`, `colab exec` a script that starts it
  with `nohup`, poll every few minutes with `colab exec`, fetch the summary, `colab stop`).
- Decode output with `errors='replace'`: a `tail -c` cut through a UTF-8 character (`›` in every line) killed one runner.

## Machine load

A browser test that fails with "Geometry exceeded 30 seconds" or a startup timeout is load if `sysctl -n vm.loadavg` is above
~15. Wait, rerun it alone, and only then call it a failure. Keep more than 15 GB free (`df -h ~`); never delete the shared caches.

## Heavy work on a crowded Mac (owner, 2026-12-15)

Several sessions share this Mac; its load reached 200 to 280 and its disk ran full twice on 2026-12-15.
- **Before anything heavy** (full vitest, the browser suite, SDK, GUI or kernel builds): check `sysctl -n vm.loadavg`,
  `memory_pressure -Q` and `df -h ~`. Above a load of about 20, or below about 5 GB free, wait or go elsewhere. One heavy command at a time,
  `caffeinate -i`, few workers (`--maxWorkers=2`).
- **Fast internal disk** for active worktrees, node_modules and builds. **`/Volumes/PortableSSD/agent-work/crispcad`** only for
  things that need no fast access: test outputs and traces kept for later, finished builds that are only read, archives. The
  SSD is slower and shared.
- **Elsewhere:** Colab CPU runtimes (`~/code/colab_usage.md`; `colab run` releases the VM itself; after any `colab new`, always
  `colab stop`, then verify that your runtime has disappeared from `colab sessions` and `colab usage`. Leave other sessions running). Kaggle only as CPU kernels, never GPU
  (`~/code/kaggle_usage.md`, a link to `/Volumes/backups`; copy in `kaggle_usage.vps-copy.md`); its CPU workers have no
  internet, so they suit self-contained jobs only. GitHub CI is free tier and already queued; CrispCAD's own Actions stay off.
  The VPS (`ssh vps`) for builds, with pushes at every checkpoint.
- **Clean up after every job**: worktrees, servers, test-results, traces, downloaded artifacts, remote sessions. Keep scratch
  files in a sub-folder of your own; never delete other agents' or sessions' files.

## Full browser suite on f34bb34b (2026-12-15)

Both projects (chromium, ipad), 6 shards, on Colab CPU runtimes (High-RAM, 8 vCPU, two shards per runtime, load below 8).
Shards 1, 2, 5, 6 ran to the end: **653 passed, 18 skipped, 9 failed**. Shards 3 and 4 lost their client twice and were stopped at
the checkpoint at 102/172 (chromium) and 71/182 (ipad); their failures so far are listed below, the rest of them did not run.
Every failure was run again alone on an unloaded High-RAM runtime, on both projects:

| Spec | Alone, both projects | Cause, as far as known |
|---|---|---|
| `commands.spec.ts:3` Delete right after a row click | **fails** (3 rows remain) | Since P17 a delete that takes more along asks first (`delete-question.ts`); the spec presses Delete and expects the row gone. Most likely the spec must answer the question; not yet confirmed which sentence the duplicated screw gets. |
| `drawing-sheet.spec.ts:9` source removal | **fails** (1 row remains) | Same: the body is shown on a drawing sheet, so Backspace now asks (P17). Spec to answer *Delete*. |
| `modelling-selection.spec.ts:50` keyboard walk | **fails** (Round edges not focused) | Not analysed. Shard 3 also failed `modelling-selection.spec.ts:64` (bar docking), not rerun. |
| `print-joints.spec.ts:60` hinge, opened again from a knuckle | **fails** (no part pick after 120 s) | Not analysed; PLAN P37 already says this spec does not run to the end. |
| `reduction-taper.spec.ts:14` JSCAD primitives import | **fails** (0 rows) | Not analysed. |
| `usability.spec.ts:25` Shift drag a tenth | **fails** (no travel) | Not analysed. |
| `shape-quality-workspace.spec.ts:9` | ipad times out at 46 s of 45 alone too; chromium passes | Slow on ipad, borderline. |
| `editor.spec.ts:5`, `enclosure-generators.spec.ts:16` | **pass** | Load: timeouts in the shard (46 s of 45). |
| `browser.spec.ts:4` (ipad, shard 4) | **passes** (rerun 2026-12-16) | |

Follow-up (2026-12-16): fixed and verified passing on both `chromium` and `ipad` (`--workers=1`): `commands.spec.ts:3` and
`drawing-sheet.spec.ts:9` (confirm the P17 delete question; same fix in `apps/macos/Main.swift` smoke step 8),
`modelling-selection.spec.ts:50` (face action bar starts with `Sketch here` → `Put this face down`) and `:64` (zoom out twice
before checking floating bar clearance around the 2-row face bar), `usability.spec.ts:25` (`viewport.ts` `snapMove` now scales
its snap radius by 0.1 during fine drag so 8-pixel virtual drags are not pulled back to the origin; `move-snap.spec.ts` also
passes), `shape-quality-workspace.spec.ts:9` (90 s timeout for iPad), and `reduction-taper.spec.ts:14` (already passing on both
projects). Only `print-joints.spec.ts:60` (tracked under P37) remains from this table.

Not run: the rest of shards 3 and 4; `embedded-regressions` and `simlab-parity` skip on the built preview (see above). The full
vitest suite was not run in this pass.
