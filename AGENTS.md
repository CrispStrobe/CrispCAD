# Project instructions

- What to do next: docs/PLAN.md, kept small: open, scoped tasks only, each linking its topic doc in
  docs/ for details; read PLAN.md plus the one topic doc of your lane. Finished work goes to
  docs/HISTORY.md, never into PLAN.md (no "what landed" or "done" notes there). Background and the
  BrickWright sync procedure: the "Handoff: state and next tasks" section of docs/CRISPCAD-CONVERGENCE.md.
- Keep this CAD implementation independent and BSD-3-Clause. New runtime dependencies
  must meet the owner's MIT/Apache/BSD-like license requirement, including their
  transitive/native/WASM dependency closure.
- Reference applications are learning sources. Do not copy Layerling implementation
  or assets. Solidcraft's UI kit, look, theme, branding and interface design are
  excluded; see docs/PARAMETRIC-CAD-STRATEGY.md for the reviewed boundaries.
- OpenSCAD and ImplicitCAD are ideas-only references: consult documentation,
  not their GPL/AGPL implementations. Keep our CAD Script compiler original;
  see docs/CODE-MODE.md for the implemented language and reference boundary.
- The repository is public since 2026-11-24 (it was private until then). The
  owner asked on 2026-11-13 not to run GitHub Actions. Actions stays disabled and
  the old workflow is archived outside .github/workflows. Run checks and builds
  locally, and do not enable cloud workflows unless the owner says so.
- Preserve saved project definitions and every existing history revision. UI/view
  preferences and transient drag previews do not belong in model history.

## Browser tests: one shared browser

Browser specs run in one shared Chromium. Never download WebKit, Firefox or a per-worktree
browser copy. `PLAYWRIGHT_BROWSERS_PATH` and `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` (set in
the shell profile) point every checkout at the same store and binary, whatever Playwright
version a checkout pins. The `ipad` project emulates iPad Pro 11 (viewport, touch, user agent)
in that Chromium; real WebKit (`ipad-webkit`) runs only with `CAD_WEBKIT=1`, and only when a
WebKit-specific question needs it. Delete any browser you download for that afterwards.
