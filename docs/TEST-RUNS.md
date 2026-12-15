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

## Machine load

A browser test that fails with "Geometry exceeded 30 seconds" or a startup timeout is load if `sysctl -n vm.loadavg` is above
~15. Wait, rerun it alone, and only then call it a failure. Keep more than 15 GB free (`df -h ~`); never delete the shared caches.

## Heavy work on a crowded Mac (owner, 2026-12-15)

Several sessions share this Mac; its load reached 200 to 280 and its disk ran full twice on 2026-12-15.
- **Before anything heavy** (full vitest, the browser suite, SDK, GUI or kernel builds): check `sysctl -n vm.loadavg` and
  `df -h ~`. Above a load of about 20, or below about 5 GB free, wait or go elsewhere. One heavy command at a time,
  `caffeinate -i`, few workers (`--maxWorkers=2`).
- **Fast internal disk** for active worktrees, node_modules and builds. **`/Volumes/PortableSSD/agent-work/crispcad`** only for
  things that need no fast access: test outputs and traces kept for later, finished builds that are only read, archives. The
  SSD is slower and shared.
- **Elsewhere:** Colab CPU runtimes (`~/code/colab_usage.md`; `colab run` releases the VM itself; after any `colab new`, always
  `colab stop`, then `colab sessions` must be empty and `colab usage` must show 0.00/hr). Kaggle only as CPU kernels, never GPU
  (`~/code/kaggle_usage.md`, a link to `/Volumes/backups`; copy in `kaggle_usage.vps-copy.md`); its CPU workers have no
  internet, so they suit self-contained jobs only. GitHub CI is free tier and already queued; CrispCAD's own Actions stay off.
  The VPS (`ssh vps`) for builds, with pushes at every checkpoint.
- **Clean up after every job**: worktrees, servers, test-results, traces, downloaded artifacts, remote sessions. Keep scratch
  files in a sub-folder of your own; never delete other agents' or sessions' files.
