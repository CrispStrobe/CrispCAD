# Current integration — 2026-11-16

> Historical record. The product was called Brickwright CAD until 2026-11-24 and
> is now CrispCAD; app paths below such as `Brickwright CAD.app` are now
> `CrispCAD.app`. Brickwright Lite (`brickwright-lite`) was renamed BrickWright
> (`CrispStrobe/brickwright`) on 2026-11-25; the earlier TurboWarp-based repository is now
> `brickwright-legacy`.

The shared CAD SDK is integrated into Brickwright Lite as a default-off workspace
editor. Circuit DC/gearmotors can drive physical CAD hinges and lead-screw sliders;
ideal servos, measured encoders and body-mounted ultrasonic feedback share its
5 ms simulation clock. Lite runs blocks/pseudocode or compiled Uno/ATmega328P
firmware through this bridge. RP2040 firmware coupling remains unimplemented.
The host integration and its limits are documented in Lite's
`docs/CIRCUIT-CAD-CO-SIMULATION.md`; reusable mechanics stay in this repository.

Scout and Atlas are integrated. Kestrel remains on its feature branch because
its gripper failed physical qualification; no threshold was relaxed to admit it.
The fourth qualified LDraw batch adds fourteen unchanged authored originals with
retained licences and provenance. Its measured workflows are recorded below and
in `docs/evidence/ldraw-batch4-qualification-2026-11-16.json`.

Run checks locally. GitHub Actions remains disabled for this private repository.
The delivery entries below are historical checkpoints; their original counts,
source revisions and device-build claims describe those measured deliveries.

# First delivery — 2026-11-12

The scope in SCOPE.md is implemented as a standalone application plus four
reusable BSD-3-Clause packages. This is a mesh-solid MVP, not feature parity
with Layerling. No application integration changes were made in the active
Brickwright checkout.

## Verified

- TypeScript package/application build and production asset generation pass.
- 27 headless tests pass: document validation, future/cyclic/oversized rejection,
  transactional commands, independent histories, retained operands, graph-depth
  bounds, immutable mesh sharing, real Manifold volumes/transforms, STL round-trip,
  3MF structure, worker cancellation/recovery, SB3 preservation and frame conversion.
- 14 browser workflows pass in Chromium and iPad WebKit: create/dimension/edit,
  retained booleans, download/reimport, autosave/reload, invalid-file protection,
  multiple embedded editors, unmount/remount, narrow panel layout, scoped keyboard
  commands, actual touch tap selection and offline editing.
- Offline acceptance stops the actual HTTP origin server after precaching,
  proves Node can no longer fetch it, then reloads the saved design and adds a
  solid in each browser. Static responses vary by Origin to exercise module
  request/precache header differences. The worker ignores Vary for its own static
  program cache. WebKit's network-offline emulator produced an internal navigation
  error; the stopped-server test avoids attributing that tooling failure to the app.
- All four npm tarballs install offline into an independent temporary host. That
  host imports the public APIs and evaluates a real 10×20×30 mm solid, volume 6000.
- A read-only fixture using the real Brickwright SB3 writer and loader preserves
  the driving-base brick model and every original archive entry through CAD attach/
  extract. This verifies the adapter, not the future application's UI wiring.
- The iPad host archives and exports with the existing shared Brickwright
  Distribution certificate. No new Distribution certificate was created.
- Brickwright CAD 0.1.0 build 2 was installed over the paired iPad’s local-network
  tunnel and launched successfully. Physical Files/AirDrop/Pencil acceptance is
  still separate from installation/launch.

The local test browser cache was provisioned on the internal temporary volume
because this Mac's default cache points to an external disk. For a normal build:

```sh
npm ci
npm run build
npm test
npx playwright install chromium webkit
npm run test:e2e
npm run verify:packages
npm run verify:brickwright -- /path/to/brickwright-lite
```

GitHub Actions is configured to build and run package/headless/browser checks;
no remote repository or CI run is claimed. The optional real-Brickwright fixture
is an extra local integration check and is not needed to build this standalone repo.

## Product limits

- Primitives, booleans and imported closed STL meshes; no B-rep/STEP, sketch
  solver, fillet/chamfer or brick mechanism editing in this UI.
- LDraw mesh handoff deliberately requires separately authored connector and
  physics metadata. It must not be represented as an already-qualified robot part.
- The standalone app has one local autosaved workspace; portable .bcad files
  keep independent projects. Browser storage quotas can reject large autosaves;
  the host reports the failure and file export remains available.
- STL and 3MF exports are meshes; 3MF currently has geometry without materials.
- Positive non-shearing transforms are supported. Group transforms that would
  introduce shear are refused. Separating a transformed boolean requires reset.
- Browser tests use emulated iPad/touch environments. Native installation/launch
  does not establish physical Apple Pencil, keyboard, large-file or Files/AirDrop
  round-trip acceptance; these remain device acceptance checks.

Integration steps and lifecycle responsibilities are in INTEGRATION.md. Signing
and direct-device installation are in IPAD.md.

## Workbench UX update — 2026-11-12

- Original grouped icon ribbon and editable design header; collapsible Objects
  and Properties panels and horizontal ribbon scrolling for narrow hosts.
- Camera-synchronized SVG view cube: Top/Front/Right faces and all six exact
  principal views through the view menu. Home/Fit, zoom and perspective/
  orthographic projection operate on the actual viewport camera.
- Numbered 400 × 400 mm workplane with 1 mm minor and 10 mm major lines,
  origin axes, visibility toggle and independent movement snap spacing.
- Persistent touch multi-select and undoable Drop to workplane based on evaluated
  world-space bounds, including rotated bodies.
- Navigation and view choices leave the editable document and history unchanged.
- Production build, 27 headless tests, 18 Chromium/iPad WebKit workflows and
  offline installation of all four packed packages into an independent host pass.
  Browser workflows include actual orbit/cube synchronization, projection,
  document preservation and undo/redo of rotated-body placement.
- Visually reviewed desktop and iPad landscape screenshots. Physical touch,
  Pencil, Files and share-sheet acceptance remain separate from browser checks.
- The possible CrispMesh integration is recorded in CRISPMESH-INTEGRATION.md; no CrispMesh
  source files were changed and no integration is claimed.
- Native version 0.1.0 build 3 archived and exported using the existing
  Brickwright keychain, then installed and launched successfully on the paired
  iPad over its local-network tunnel. No store upload was performed.

## Catalog, simulation boundary and permanent iterations — 2026-11-12

- Implemented 49 searchable, categorized catalog entries with original geometry-
  derived previews, pinning, text/name/QR input and sanitized filled-SVG icons.
  The capsule is a flat-based rounded slot, matching the reference workflow.
  Mechanical parts and generic board/grid/pulley templates are starting designs;
  this does not qualify their manufacturing fit or every parameter variation.
- Added versioned body material/mechanical intent and local hinge/fixed frames.
  A hinge inserts as three independent bodies with two joints. Helpers are excluded
  from exports, mass and simulation. Joint identity/remapping, composite-density
  guards and helper validation survive save/load and editing commands.
- Added the independent headless cad-physics package using the existing MIT
  Brickwright Jolt fork. Actual solid mass/COM/inertia, qualified compound
  preprocessing, SI conversion, fixed steps, source/buffer integrity and native
  small-part contact tolerances are exercised by real debug-build tests.
- The full default-catalog report passes: 48 rigid solids create native shapes,
  simulate one second at 200 Hz, stay finite and pass the floor-surface check;
  one ruler is excluded. Mechanical/elastic behavior remains explicitly separate:
  an unconfigured spring/thread/gear/belt/snap-fit is not called a mechanism.
- Added append-only model revisions, model selection, named iterations, restore
  that preserves later work, content-addressed mesh sharing, and portable history
  backup/import. History has no automatic pruning; its current in-memory backup
  path is capped at 64 MiB and fails without deleting revisions. Native journal
  mirroring and streaming large-history backups remain roadmap work.
- Model changes archive transactionally. Tests cover more than the 100-entry edit
  undo bound, multi-writer serialization, aborted-write rollback, reload, branching
  restore, portable import as a separate model and corrupt-archive refusal.
- Added native/custom-scheme-safe secure UUID generation and an MIT SHA-256
  fallback when randomUUID/WebCrypto are unavailable. Both browser engines verify
  creation, autosave and history restore with those APIs deliberately disabled.
- Validation: production build, 92 headless tests, 24 Chromium/iPad WebKit workflows,
  the full catalog rigid-preview qualification, and independent packed-package
  geometry/real-physics checks pass. Offline SDK verification supplies the pinned
  GitHub Jolt runtime as a local tarball; registry dependencies use the npm cache
  populated during setup. No remote CI run or publishing is claimed.
- Read the owner's linked guide and relevant workflow chapters. The required
  reference-UX acceptance criteria and optional feature/constraint architecture
  are in UX-AND-PARAMETRIC.md. Complete GUI parity, constrained parametric sketches,
  B-rep/STEP and an interactive mechanical/elastic simulation workspace remain
  separate milestones. CrispMesh remains an optional future integration path.
- Signed native version 0.1.0 build 4 and installed it on the paired iPad over
  WLAN. Installation succeeded; automatic launch was denied by iPadOS because
  the device was locked. Physical Files/Pencil and touch acceptance remain pending.

## Native macOS inspection host

- Built an original Swift/AppKit/WebKit host for macOS 14+, with bundled offline
  assets, a loopback-only stable origin, native Open/Save dialogs and native
  confirmation/checkpoint sheets. No desktop runtime dependency was added.
- The arm64 app is locally signed and installed in `~/Applications`. Actual
  native smoke verification passed editor/worker/WASM startup and an iteration
  save using an ephemeral workspace; the regular app was then launched for owner
  inspection. Browser tests pass project/history exports through the desktop
  bridge on Chromium and WebKit. Native dialog acceptance remains manual.
- Added macOS build instructions, contribution guidance and a macOS CI build
  artifact job. Native local signing is not a notarized distribution release.

## Optional named parameters

- Added bounded, unit-aware expressions and transactional primitive/transform
  bindings, including retained boolean operands. Version 2 preserves the design
  graph and evaluated geometry; version 1 direct models remain supported.
- Added a scoped Parameters panel and an editable mounting-plate example. Driven
  numeric fields are marked, invalid expressions leave the prior model intact,
  and revisions/archives retain formulas and both branches after restoring.
- 103 headless tests, 28 Chromium/WebKit workflows, all 48 default rigid solids
  plus the excluded ruler, and native macOS parameter/reload/history smoke checks
  pass. A changed parameter requires fresh Jolt collision qualification.
- Added a native quit hook that commits the focused inspector field and flushes
  saved iterations. Smoke checks use ephemeral storage on their own loopback port.

## Compact workbench and native project library

- Replaced three stacked chrome rows with one application row. Removed redundant
  primitive shortcuts and the embedding-demo link from the product. File contains
  one Export dialog with a format choice; About includes version, author, project
  links, Brickwright-lite provenance and bundled license notices.
- Construction operands are collapsed by default. Object rows, checkboxes and
  cyan scene bounds clearly mark selection. Select is the default; V / Escape
  returns from Move/Rotate/Scale. Objects drag directly in the workplane or the
  corresponding side-view plane. Transform values remain numerically editable,
  with the active mode's fields placed first in Properties.
- Screws, threads and nuts expose pitch, diameter, length, depth, starts and hand;
  screws additionally expose head/slot dimensions, and nuts expose clearance.
  Hearts expose size, thickness, lobes, cleft and bend. Regeneration is preflighted
  and committed once, preserving root identity, placement, material, undo and
  revision history. Other specialized presets still need generator controls.
- Bent hearts retain convex sections as their actual CAD source. Both rendering
  and Jolt qualification use those sections; the earlier coarse warped-cap path
  failed the geometric collision gate and was replaced rather than relaxing it.
- Replaced the full-screen revision list with a paged iteration selector. Projects
  opens the searchable library. Normal .bcad saves include the complete history;
  legacy snapshot and .bcadhistory files remain readable. Mac Settings selects a
  library folder; existing journals migrate to full project files and subsequent
  edits update them automatically. Quit flushes pending writes. Native writes
  refuse damaged files and any update that removes or changes an old revision.
- Validation: 109 headless tests, 32 Chromium/iPad WebKit workflows, 48 default
  rigid-solid qualifications plus the excluded ruler, edited screw/bent-heart
  real-Jolt checks, and the native app/file/anti-pruning smoke check pass.
- Signed and installed macOS 0.1.0 build 3 and relaunched it. Its filesystem
  library was verified to contain the existing project's 66 saved iterations.
- Fresh-runner SDK packaging now supplies exact local runtime tarballs and tests
  an empty-cache offline install. Unused upstream Manifold GLTF/esbuild peers are
  excluded; geometry and real SI Jolt stepping are exercised in the packed host.

## Native menus and body selection follow-up

- Added native macOS File, Edit, View and Object menus with New/Open/Save,
  Import/Export, Cut/Copy/Paste, Duplicate/Delete, selection, principal views,
  projection, transform modes, workplane controls and model parameters. Native
  file commands use AppKit Open panels; Import adds STL geometry to the model.
- The editor exposes a typed command/state API shared by menus and workbench
  actions. Native Edit commands preserve ordinary text editing in focused fields.
  CAD clipboard transfers retain recipes, materials, joints and formula bindings;
  paste remaps identities and resolves parameter-name collisions without baking.
- Objects now contains actual top-level bodies only. Generic boolean sources are
  edited separately in Properties. New objects/copies receive distinct names;
  duplicate legacy names get a visible ordinal. Row selection explicitly focuses
  the canvas, fixing Delete immediately after an Objects click.
- Native runtime verification exercises actual menu handlers and a private Cocoa
  pasteboard for Copy/Paste, Duplicate/Delete/Undo/Redo, while leaving the user's
  system clipboard untouched. Parameter/reload and anti-pruning file checks pass.
- macOS 0.1.0 build 4 was installed and reopened with the current workspace and
  its complete saved iteration journal retained.
- Final follow-up checks: 114 headless tests, 36 Chromium/iPad WebKit workflows,
  empty-cache SDK package installation and real geometry/Jolt stepping pass.


## Parametric definition foundation — 2026-11-13

- Saved document version 3: independently identified rectangle/circle sketches,
  reusable by several versioned extrusion features. Formulas use the existing
  bounded, unit-aware parser and named parameters. Retained booleans recompute
  from definitions rather than replacing them with meshes.
- Exported headless sketch/edit/extrusion APIs, semantic profile/output references,
  deterministic topological graph and transitive invalidation queries. Structured
  sketch/feature diagnostics survive the worker boundary. Future arbitrary
  topology references, a general constraint solver and B-rep remain explicit work.
- A Sketch dialog includes a 2D profile preview, numeric/formula inputs, plane and
  symmetry. Whole-model geometry preflight precedes one atomic undoable commit.
  Invalid drafts stay open. Native Object menu also exposes the action.
- Duplicate/paste retain and remap definitions and expression namespaces. History
  archives keep sketches and formulas; v1/v2 documents remain supported. Includes
  a two-bore mounting plate example sharing one circle sketch.
- The existing Jolt qualification path handles these evaluated solids. Regression
  coverage checks changed mass, rejection of stale collision data and a real
  floor drop after parameter changes.
- See [PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md) for schema, boundaries and next
  implementation sequence. No additional dependencies or reference-app source.


### Rotated-body scaling correction

Mac build 6 aligns the scale gizmo with the selected body's local axes (also
shared by a selection whose bodies have the same orientation). Scaling preserves
the stored rotation and unchanged numeric inputs exactly. Uniform scaling also
works across differently oriented selections; nonuniform scaling that would
actually require shear is still rejected without changing the document.
Regression coverage drags the real local X handle on a rotated, already
nonuniformly scaled screw in Chromium and iPad WebKit, then verifies Undo.
The native smoke test also creates a formula-driven sketch extrusion through
Object → Sketch and Extrude and verifies filesystem history retention.


Final verification for this update: 132 headless tests, 42 Chromium/iPad WebKit
workflows, native macOS menu/clipboard/sketch/library smoke checks, and independent
empty-cache offline installation of all six packed SDKs with real parametric
geometry and SI Jolt physics. Mac build 6 was installed and launched with the
existing project library retained.


## Practical modeling palette and live transform inputs — 2026-11-13

- The default palette is curated by task: Start a part, Build solids, Holes &
  hollow parts, Supports & connections, Motion parts, Labels & outlines. Thirty
  essentials include new retained parametric L bracket, mounting plate and spacer
  definitions; 22 additional presets (including SBC and QR) remain optional and
  searchable. Factory IDs and existing saved models remain valid.
- Properties exposes the selected feature's upstream named design inputs. Changes
  use the existing expression validation, recompute and history path.
- Optional XYZ inputs beside the selection show live position/rotation/scale
  values. The inspector also updates during drags. Numeric edits remain available;
  driven fields are identified and protected. Preview poses do not change model
  storage or add iterations. Release commits once; Escape restores the model.
- The host stores the display preference separately from models. XYZ below the
  workplane, Settings and native View commands control the same option. Embedders
  receive explicit initial/preference callbacks and setters rather than implicit
  shared storage.
- Full catalog qualification: 52 pass/excluded, no blocked entries; this is rigid
  preview qualification, not validation of elastic/mechanism behavior or print fit.
- [PARAMETRIC-CAD-STRATEGY.md](PARAMETRIC-CAD-STRATEGY.md) records a concrete path
  through sketch constraints, scoped parts/features, semantic references and
  exact-backend qualification, plus pinned FluidCAD/Solidcraft reviews. No code,
  assets or dependencies from those projects were incorporated.


Private-repository CI policy: GitHub Actions was disabled in repository settings,
no active runs remained, and the former workflow was archived outside the workflow
directory. Future verification runs locally; see [CI.md](CI.md). Visibility remains
private. The Macad3D architecture review is also recorded in the CAD strategy.


Local verification for build 7: 136 headless tests, all 48 Chromium/iPad WebKit
workflows, all 52 catalog qualification outcomes (51 rigid-preview passes and
one reference helper excluded), native Mac menu/clipboard/sketch/library checks,
independent offline SDK installation, and a separate Settings/reload check that
leaves the model untouched. The existing expensive edited-thread/bent-heart
physics fixture now has a dedicated 30-second test budget instead of the default
5 seconds; its geometric and physical acceptance checks are unchanged.

## Retained coded objects, headless MCP and compact browser — 2026-11-13

The original bounded CAD Script compiler retains source and local input overrides
in document v4. Nested transforms, CSG, named shapes and bounded linear repeats
produce the same evaluated solids in the GUI and headless server. Preview never
adds an iteration; acceptance preflights the full model and creates one edit.
Definition edits preserve object identity/placement and invalidate collision proof.
A new Jolt fixture verifies actual coded CSG, mass, stale-collider rejection,
requalification and floor contact after a local parameter change.

The stdio MCP server provides code help/read/preview/create/update, revision paging,
branch restore and complete project/STL exports. It uses a dedicated headless
session, not a live editor connection. File writes preserve all prior history,
refuse a competing writer/external change, and use atomic replacement. The official
MCP SDK client was tested against the real process. No runtime dependency was added.

The missing Sketch icon is fixed. Compact browser rows distinguish bodies from
expandable authored construction inputs, code-local parameter readouts and sketch
references. Existing model parameters/sketches get real sections. Generated preset
internals remain hidden. [Model browser](MODEL-BROWSER.md) specifies the progression
to constraints, feature editing, datums and assemblies without empty placeholder UI.

[Code mode](CODE-MODE.md) records the OpenSCAD/JSCAD/ImplicitCAD ideas-only review,
current grammar, budget/compatibility limits and optional future implicit-backend
path. No OpenSCAD/ImplicitCAD implementation or Solidcraft interface design was
incorporated. Document versions 1–3 remain readable; older builds refuse v4.

Local verification for build 8: all 149 headless tests, all 56 Chromium/iPad
WebKit workflows plus two final browser/icon checks, native Mac menu/clipboard/
sketch/code/library checks, official MCP SDK stdio interoperability and independent
empty-cache installation of all six SDK packages. The expensive knurl collision
fixture has an explicit 30-second budget after a timeout under concurrent browser
load; its contact and tampered-collider checks are unchanged. The same app build
was installed and launched with existing projects/history retained.

Constraint investigation: pinned dart_csp 13f2b049 and CAD-modeling-app 2a561555;
standalone Dart and dart2js/Node probes verify geometric residuals and demonstrate
nearest-pose/status gaps. Dart analysis passes. This development-only experiment
adds no production dependency. See [CONSTRAINTS.md](CONSTRAINTS.md) for the concrete
entity schema, solver extension and acceptance path. Private Actions remains off.

## Axis annotations, lettering, localization and device delivery — 2026-11-13

- Floating XYZ panel replaced by small numeric-only annotations attached to actual
  projected handles/rings, or visible axis guides in Select. Narrow layouts can
  use the opposite guide end; values preserve numeric editing, live previews,
  driven-field protection and Escape cancellation. Properties shows transformed
  X/Y/Z mesh dimensions in millimetres beside the editable scale factors.
- New name tags have rounded corners and retained text/font/dimensional recipes.
  Droid Sans, Serif and Mono are bundled under Apache-2.0 alongside the original
  block font. Text preserves case/German characters; missing glyphs are refused.
  Text/font changes preserve identity, placement, appearance and history. Older
  labels offer an explicit text-entry/Apply path, preserving their existing solid
  until acceptance. Raised-text depth includes overlap compensation so the measured
  relief height equals the requested value.
- English/German localization covers editor/host/native/MCP UI and diagnostics,
  with 869 catalog messages and 557 checked literal/template references. Language
  changes flush history before reload; user names, code and canonical values stay
  unchanged. System history labels translate for display without rewriting archives.
- Settings stores background/baseplate colours independently of model/history,
  with a reset action and corresponding embedding APIs.
- iPad web-content zoom/scroll bounce is locked while model pinch stays available.
  System Accessibility Zoom remains an OS setting; see WORKBENCH-PREFERENCES.md.
- The Dart constraint experiment now compiles/runs JS and Wasm in browser workers.
  Results expose nonlinear search-budget/recursion limits despite quick linear
  solves. Prioritize a warm-started geometric module, decomposition and bounded
  execution over a language port; see CONSTRAINT-PERFORMANCE.md. No solver dependency
  was added to the production app.

Verification: 152 headless tests; full 66-workflow Chromium/iPad WebKit suite, then
10 focused localization/preferences/legacy-label workflows; one actual CDP pinch/
three-touch workflow passed (WebKit skips that CDP-only case); six Jolt lettering
qualifications across all three bundled fonts; catalog/placeholder audit; native
Mac menu/clipboard/sketch/code/library checks; independent offline SDK installation
including a font-generated name tag. Final exact relief height is covered by a
kernel assertion and repeated font physics qualification.

Device delivery: CAD build 5 was installed/launched over WLAN, followed by build 6
with localization and the new workbench features. Build 7 adds the legacy-label
editing path and exact relief height; its installation succeeded. macOS build 10
is installed/running with existing projects/history retained. The separate latest
Layerling checkout (upstream 42a50d18f, version 1.161.0) was built with the existing
iPad wrapper as build 2 and installed/launched over WLAN. The original modified
Layerling checkout was preserved; its implementation/assets were not incorporated
into this CAD. All builds/checks remain local and private-repository Actions stays off.

## Workspace usability delivery — 2026-11-13

Source commit 893ad7b: independent Objects/canvas columns, outside pointer/focus
menu dismissal, icon-only Shapes/Combine/Edit controls and adaptive selection
shortcuts. Projects moves to File; history moves into the browser footer. New
code/sketch objects start on the workplane. Shift/Fine provides incremental
one-tenth-speed pointer travel and fine snapping/nudging/number steppers.

34 original code examples ship through the core, GUI and MCP help. Every example
passes compile, positive-volume kernel, STL round-trip and floor placement checks.
About follows the owner's Brickwright-lite content structure: version/build/git
receipt, imprint/privacy, local app cards, grouped component credits and full
bundled legal texts, including fonts and native IONFilesystemLib MIT notice.
German additions pass the 933-message catalogue/placeholder audit.

Local validation: 188 headless tests, six-package offline install/geometry/Jolt
smoke, native macOS command/clipboard/project/history smoke and desktop/iPad
browser workflows. An interim broad browser run had 75 passes, one intentional
WebKit/CDP skip and two stale-bundle missing-Copy-icon assertions; the icon was
fixed and the final bundle rechecked with the complete usability/localization
subset, including real fine drag/rotation on both browsers. No cloud CI used.

Mac build 11 is installed and running. iPad build 8 uses the same source and
existing Brickwright keychain/profile. Wireless installation status is recorded
in the delivery follow-up below. No Layerling implementation/assets were used.
Third-party model-library ingestion remains a documented follow-up; see
MODEL-LIBRARY.md for content licence filtering, provenance and hosting boundaries.

WLAN follow-up: signing/archive/export of iPad build 8 succeeded and its receipt
matches clean source 893ad7b. Device pairing/transport is `localNetwork`. iPadOS
rejected installation with IXUserPresentableErrorDomain 11: 5,076,356 bytes needed,
775,808 bytes available, 4,300,548 additional bytes required. No app/data was
removed to force installation. The owner was asked to free storage; installation
is pending that external condition. The signed IPA is apps/ipad/build/adhoc/App.ipa.
Mac build 11 native smoke passed and installation/launch succeeded. The final
16-workflow desktop/iPad usability and localization subset passed completely,
including the previously stale Copy icon assertions and actual fine gestures.

## Mac build 12 and source-converter checkpoint — 2026-11-13

Build 12 is installed and running from clean source 44eb631. Build 11 predates
the native trackpad changes. An AppKit local magnification monitor now intercepts
pinch before WebKit internal views, and routes it to the canvas camera. Native
smoke verifies that this route changes camera distance, keeps page scale at 1,
and leaves project data unchanged; existing native menu/library/history smoke
also passes. Physical user trackpad inspection remains the hardware check.

The VPS library was merged without replacing its immutable source/evidence or
provenance policies. All 384 then-current integrated unit tests passed; reviewed
source checks convert 36/38 sources and keep the slice-extrusion and SCAD-function
gaps explicit. Both archived source/example reproduction checks pass. Optional
research tooling builds a pinned permissive Rust syntax oracle and probes a
research-only dataset outside the repo; see SOURCE-RESEARCH.md. Locale catalogue
conflicts introduced by the concurrent work were consolidated afterward.

## Symbolic source conversion and product README — 2026-11-13

README now describes this editor's modeling workflow, source interchange, projects,
library, navigation, native hosts, SDK packages and limits. Competitor-review
references were removed from the product introduction.

OpenSCAD file-scope modules now expand symbolically with positional/named/default
arguments, lexical globals and propagated special `$fn` arguments. Named vectors,
literal indexing, boolean flags and degree math retain scalar dependencies.
Recursive expansion is bounded before strings can exhaust memory. Native parameter
formulas share the safe math whitelist, including unit/domain validation.
JSCAD adds rectangle/circle/ellipse profiles and planar transforms before extrusion;
independent JSCAD-library geometry checks compare volumes and bounds.

Local validation: production build, 400 unit tests (including the optional external
syntax oracle), 10 desktop/iPad WebKit source-import and camera workflows, and the
1,078-message German catalogue audit pass. The reviewed library remains 36/38
converted; the two known feature gaps stay explicit. The isolated 256-file research
sample improves from 5 to 8 positive-solid conversions without losing previous
successes. No GitHub Actions or protected application implementation was used.
These source changes follow installed Mac build 12; see its separate receipt above.

## Mac build 13; symbolic functions and lexical bindings — 2026-11-13

Mac build 13 was installed and launched from clean checkpoint 5c17d15. Native
magnification/camera isolation and menu/clipboard/library/history smoke passed.
The README rewrite and the first module/profile converter extensions are included.

The next source checkpoint adds original bounded OpenSCAD scalar/vector function
expansion, named/default arguments, generated polygon profiles, implicit `$fn`
arguments, and lazy module/operator-local bindings. Final local assignments apply
throughout their lexical scope; captured bindings retain their defining scope.
Cycles, recursive expansion and deep binding chains are bounded. Anonymous-block
assignment scopes, loops/conditionals, nested definitions and other unsupported
features remain explicit gaps. The importer lives in openscad-import.ts; public
SDK, GUI, CLI and MCP APIs are unchanged.

Validation: production build, 406 unit tests with optional syntax oracle, 10
Chromium/iPad WebKit source-import/camera workflows, 1,079-message German audit,
and all six SDK packages installed offline with an empty npm cache, including
actual geometry/physics checks. The research sample improves to 10/256 positive
solids without losing prior successes. Full language compatibility is not claimed.

Mac build 14 follow-up: built, verified, installed and launched from clean source
ff362ef5595fe59be03ef3ce19863bcafb2d8095. The running app's asset receipt reports
that revision with dirty=false, and its native bundle reports build 14. Native
magnification isolation and the complete native menu/clipboard/library/history
smoke passed. Existing projects and their histories were retained.

## Retained control flow, engine extension and current constraint review

Native CAD Script adds parametric range/value loops, lazy shape choice, empty
geometry, typed boolean/conditional expressions, tapered cylinders and 3D hulls.
OpenSCAD range/list loops and if/else retain their source scalar dependencies;
JSCAD gains circular tapers, 3D hull and empty-geometry interchange. Tessellation
uses the global mesh budget with distinct resource-limit diagnostics. Real Jolt
mass/collision/drop checks cover a regenerated imported hull/taper/loop object.

Local verification: production build, 418 unit tests, 16 desktop/iPad WebKit
code-import/camera/localization workflows, 1,091-message German audit and six
SDK packages installed offline with an empty cache. The fixed research sample
improves 10 -> 38 positive solids without losing previous successes. Reviewed
library coverage remains 36/38, with two explicit feature gaps.

The updated MIT dart_csp 2.4.0 was pinned at 894a11d74dae312ca99578532b27cca0b51fd34f.
Its actual geometry/transaction/linkage examples passed; a new original probe ran
native and in JS/Wasm workers with independent residual/freedom checks. Fresh
results and qualified recommendations supersede the old interval-only assessment.
The solver remains an isolated development experiment pending our sketch/worker
integration; see CONSTRAINTS.md and CONSTRAINT-PERFORMANCE.md.

## Shared GUI/source workflow — 2026-11-14

File → Model source adds a nonmodal source dock on the retained document graph.
GUI edits minimally patch source values/calls; accepted source edits preflight the
whole model and commit once into undo and archived history. Code an object links
directly into this view. Generated parts use compact editable recipes, rebuilding
through the same factory as Properties. Dirty drafts survive GUI changes and can
merge independent edits; conflicts preserve the saved model and draft. Stable-ID
selection follows in both directions. Schema 6 stores source with the graph;
versions 1–5 remain readable, including their complete existing revisions.

Local checks: production build; 433 unit tests passed (one optional external-oracle
test skipped); 42 Chromium/iPad WebKit workflows passed, including source/GUI
round trips, dirty-draft merging, rejected drafts, converter imports, provenance,
parameters and German UI. The 1,155-message German audit passed, and all six SDK
packages installed and ran offline from an empty cache. Unit coverage also checks
source-preserving portable archives, identity remapping, clipboard fragments,
generator guards, template escapes, attribution and reference helpers. MCP gets
read/preview/apply source tools with one saved iteration per accepted edit, using
its existing separate headless project session.

Mac build **15** was built from clean source
`9d000b24f529cc6cd751ff8f8500c1efb787790b`, locally signed, installed in
`~/Applications/Brickwright CAD.app` and launched. The running asset receipt
reports that revision with dirty=false, and the installed bundle reports build
15. Native smoke checks passed for camera magnification at fixed page scale,
menus/clipboard, sketch/code creation, the new Model Source menu/dock without
a model edit, complete library files and refusal to prune existing history.
Four additional desktop-host browser checks passed in Chromium/WebKit, including
registration of the native Model Source command. Existing user projects were
retained during graceful replacement of the previous app.

## Image-led model library and one desktop File menu — 2026-11-14

The library now uses preview cards, compact licence tags, search/type filtering
and a selection/insert panel. All 36 bundled sources have cached PNG thumbnails
rendered from their evaluated geometry, keyed by original source SHA-256. Optional
notes no longer gate insertion; accurate default incorporation/conversion notes
are recorded automatically. Licence text scrolls below Insert; complete technical
and collision records remain available in a collapsed section. Close is an
accessible × control. The macOS native File menu gains Model Library and replaces
the in-window File menu; browser/iPad and ordinary embedded hosts retain theirs.

Verification: production build, 433 unit tests (one optional external oracle
skipped), 1,165-message German audit and 22 Chromium/iPad WebKit workflows. The
20 gallery/desktop cases passed; two collision-report cases were updated to open
the newly collapsed technical section after changing catalogue selections and
passed on rerun. Visual inspection caught and fixed card compression and filter
width before delivery; geometry checks now protect card height/label placement.
Actual image decoding, insertion without notes, cancellation, offline reuse, undo,
attributed exports and native menu command routing are covered.

Mac build **16**, from clean source
`54fef9890fc1501bf58da488c38f05bdbda76217`, passed native smoke checks for the
sole native File menu and gallery thumbnails, model source, clipboard, camera,
geometry creation and preservation of complete library history. It was locally
signed, installed at `~/Applications/Brickwright CAD.app` and launched. The running
asset receipt reports that revision with dirty=false; the installed bundle reports
16. Graceful replacement retained existing user projects and histories.

## Visible New/Open/Save actions — 2026-11-14

All hosts now expose three compact project-action icons using the same underlying
New/Open/Save handlers as menus and shortcuts. On Mac the native File menu remains;
touch/browser hosts retain their in-window File menu. The three icons stay outside
the scrolling modeling toolbar, use 44 px touch targets, and keep Shapes prominent
on narrow screens. Save is labelled as a portable project file including history;
working-project autosave remains unchanged. A host-provided save callback also
enables Save without requiring a second export callback.

Checks: production build and 1,169-message German audit pass. Twelve desktop/file
workflows passed in Chromium and iPad WebKit. After the final Shapes-order change,
all six file-action workflows passed again, covering save/new/reopen, reachable
390 px phone controls during toolbar scrolling, initial Shapes visibility, and
native Open routing with visible file buttons. Desktop and phone screenshots were
inspected before delivery.

Mac build **17** was built from clean source
`dbc3a9a01d4e566ca0024153682cdcf61cf79292`, passed native smoke checks including
the three visible project controls, was locally signed, installed and launched.
The running receipt reports that revision with dirty=false and the installed
bundle reports 17. Existing user projects/history were retained.

## Project import/export and recoverable removal — 2026-11-14

Projects now offers multi-file Import and a per-project ⋯ menu for Export,
Duplicate, Rename and Move to Trash. Export targets that project's entire journal
without opening it; import adds a separate project without changing the editor.
Rename supports current and inactive projects. Trash can restore/export and keeps
every revision, head and snapshot hash. Late appends to trashed projects reject.
Opening an existing project reuses its saved head without appending a restoration
iteration. Close is ×; phone menus are bounded and dismiss on outside click.

Trash is project metadata, mirrored to the native history-inclusive archive.
Recovery retains it and prefers the canonical autosave over stale exported copies
of the same project. Mirrors share the close-time flush queue. Moving the current
project first switches to a new workspace. No permanent purge or expiry exists.

Verification: production build, 435 unit tests (one optional external oracle
skipped), 1,196-message German audit and all six SDKs installed/executed offline.
Sixteen Chromium/iPad WebKit code/parameter/project workflows passed, plus six
file-action workflows. The final eight project workflows were rerun after sync and
Open semantics changes: all pass. They cover complete history on duplicate/export,
active/inactive rename, partial multi-file import failures, current-model retention,
Trash/reload/restore with identical revisions, native folder recovery after IndexedDB
rebuild with a stale duplicate backup, and phone menu bounds/rename cancellation.

Mac build **18**, from clean source
`9d4241f43912ef983b79370fed91aa4c25d6d8ba`, passed native menu, clipboard, camera,
model/source, library-file and history-pruning smoke checks. It was locally signed,
installed in `~/Applications/Brickwright CAD.app` and launched. The running asset
receipt reports that revision with dirty=false; the installed bundle reports 18.
Existing user projects and histories were retained.

## Retained profiles, converter expansion and admitted CC0 models — 2026-11-14

Native CAD Script now retains planar profile trees, holes, 2D Booleans/hulls,
twisted/tapered extrusion and positive-angle revolutions. SCAD/JSCAD import and
snapshot export share that IR; taper export to JSCAD is explicitly unsupported.
Parameter dependencies survive SCAD profile conversion. The independent MIT
JSCAD geometry oracle covers full/partial turns, holes, hulls, intersections and
twist direction. Tests retain a measured coarse-twist triangulation discrepancy;
we do not claim identical upstream meshes. Post-clipping budgets bound profiles
and extrusion/revolution estimates. New diagnostics have German translations.

Three unmodified, pinned CC0 Ghostkeeper files join the offline gallery:
Quarter cylinder, Square pyramid and Nested open frames. All 39 admitted entries
have rendered previews. New entries retain source bytes, licences, author/revision
evidence and reproducible STL screening; independent analytic/cell-integration
volume checks pass. Their editable insertion is tested offline with attribution,
serialization and undo. Research-only files remain outside the shipped library.

Fixed research sample: 38 → 42 positive-solid conversions out of 256 files;
no converted regressions, four newly converted and two newly reaching resource
limits. Final counts are 42 converted / 204 unsupported / 7 limited / 3 failed.
This is a sampled execution outcome, not general compatibility or fidelity.
Aggregate evidence is in `docs/evidence/import-profile-coverage-2026-11-14.json`;
raw reports/sources remain external. Reviewed corpus: 39 converted, two diagnosed
unsupported seeds. See CODE-CONVERTERS.md for remaining language/engine gaps.

Local checks: production build; **447 unit tests pass**, one optional external
syntax-oracle test skipped; **30 Chromium/iPad WebKit workflows pass**;
**1,210 German messages** audited; six SDK packages install and execute offline.
New Jolt tests preserve profile-hole space and partial-revolution space in real
ray queries and verify hits on material. Their collision certificates meet the
existing 2% volume / 0.2 mm bounds policy; these checks are not exact-contact or
reusable library physics certification. Supported-library regeneration passes.
GitHub Actions remain disabled.

Mac build **19** from clean source
`50dda23e742f6a8637adfa1ebf8dcf6e80d8e5b2` passed the native menu, clipboard,
camera, source/parameter and 39-preview gallery smoke checks. It is installed and
running in `~/Applications/Brickwright CAD.app`; the running receipt confirms
that revision, dirty=false, and the installed bundle reports build 19. Existing
projects/history were retained.

The concurrent VPS archival-corpus update was merged without changing its bytes.
Offline validation verifies 21 repositories / 1,440 files / 9,240,831 bytes. Its
8 admission tests also pass locally after canonicalizing the temporary fixture
root for macOS's `/var` alias; internal symlink rejection is preserved. Archival
admission does not add those unqualified sources to the working gallery.

## Typed SCAD and geometry expansion; WLAN delivery — 2026-11-14

The fixed 256-file research sample advances from 42 to **137 positive-solid
conversions**, retaining all 42 previous successes. The final per-file deadline
is 15 seconds versus the historical five; a separate five-second pre-merge replay
produces 134. These counts measure bounded execution, not upstream fidelity or
speed. See `docs/evidence/import-engine-coverage-2026-11-14.json` for hashes,
transitions and limitations. Research-only source and geometry remain external.

Original implementations add typed/lexical SCAD evaluation, module children,
profile control flow, text outlines, round/miter offsets, 2D/3D Minkowski sums,
planar-faced polyhedra, signed scale, reflection, axis rotation and bounded resize.
Parameters remain retained through supported SCAD constructions. Diagnostics carry
resource codes and concise expandable conversion notes. Bundled Apache-2.0 fonts
are shared with the manual lettering editor. Specific geometry has independent
analytic/MIT JSCAD checks; imported lettering counters pass real Jolt ray queries
and stale collision certificates are rejected after edits.

Main includes **113 previewed gallery entries**, including 74 independently
reviewed MIT sources integrated from the concurrent VPS work. The original
walking-stick derivative is retained; corrected scoped-facet geometry uses a new
versioned STL. Source bytes and attribution remain unchanged.

Local verification: **560 unit tests passed**, one optional external syntax
oracle skipped; 1,245 German messages audited; all six SDK packages installed and
executed offline. Browser verification includes 70 Chromium/iPad WebKit workflows
on the 111-entry merge, 26 code/source/German workflows, and four final gallery
checks on the 113-entry build. GitHub Actions remain disabled.

**iPad build 9** was archived, exported, installed in place and launched over WLAN
on iPad (3), device `F0E7765C-F625-51B0-8F56-1E04F3B02B70`. Device details report
`transportType: localNetwork`; the installation receipt confirms bundle version 9.
Its clean source is `231bb20b6e1582fddfbdb31950f8633c49e15221` and it contains
111 gallery entries. The two later gallery additions are in Mac build 20/main.
Existing app data and histories were retained.

**Mac build 20** passed native smoke verification and is installed and running in
`~/Applications/Brickwright CAD.app`. Its running asset receipt confirms clean
source `143a3da98e8a0a0a7e65d9654c6b40a86e0eb092`; it contains 113 gallery entries.
The research release probe fingerprints that same clean source. The main branch
and checkpoint branch `codex/scad-engine-expansion` were pushed to GitHub.


## iPad build 11 — 2026-11-14

Archived and ad hoc signed from clean source
`bd03ee7b76b89cdd3fc4850020a9212bbd4b7575`, version 0.1.0, native build **11**.
Installed in place and launched on paired iPad (3),
`F0E7765C-F625-51B0-8F56-1E04F3B02B70`, over `transportType: localNetwork`.
The device application receipt confirms bundle version 11. Existing application
data was retained; no uninstall or storage reset was performed. This build contains
the retained 2D/3D resize and converter checkpoint with 144 gallery entries.
Later loft and library integration work follows this delivered source.

## Cube and screw families — Mac build 22 / iPad build 12

Both bundles were built from clean source
`7f8b75e6ccccf70d96d49e1c32c89d2e50e8e058`. They include linked Cube edges,
hex-head/socket-head/countersunk/pan-head screw recipes, retained numeric list
extrema and elliptical tapers. Existing version-1 screw geometry is preserved.

**Mac build 22** passed native smoke verification and is installed and running in
`~/Applications/Brickwright CAD.app`; its live asset receipt confirms that source.
Native verification covers trackpad magnification, menus, clipboard, model source,
gallery thumbnails and history retention. Installation retained app data.

**iPad build 12** archived and exported with the existing Brickwright signing
keychain. After two tunnel disconnects, the third attempt installed successfully
in place over WLAN (`transportType: localNetwork`) on device
`F0E7765C-F625-51B0-8F56-1E04F3B02B70`. App data was retained. iPadOS refused
launch because the device was locked; unlocking is still needed to inspect it.
The feature and validation changes are merged in PR #32, main `600619c`.

## Curved primitives and parser checkpoint — Mac build 23

Built from the clean production asset checkpoint
`1680b477ae36b34b9887f3132646364c9401c1c2`, including torus, ellipsoid and rounded
end-cap cylinder constructors, nested numeric extrema, module-depth accounting
and Jolt hull conditioning. The later checkpoint adds browser coverage only.

Native smoke checks passed, including trackpad magnification, menus, clipboard,
model-source, gallery and history retention. **Mac build 23** is installed and
running in `~/Applications/Brickwright CAD.app`; its live asset receipt and bundle
version were verified. Existing app data and model histories were retained.

## Grouped generators and angular tapers — Mac build 24

Built from clean source `c090dd921f7e458b4d913e8959c6b2b85b5052c4`.
Includes grouped OpenSCAD generator bodies/comma continuations and angular
elliptical tapers with retained source-radian tessellation counts. Supported and
refused collision cases remain independently gated and documented.

Native smoke checks passed. **Mac build 24** is installed and running in
`~/Applications/Brickwright CAD.app`; the live asset receipt and bundle version
were verified. Existing projects and model histories were retained. Validation,
reference probes and the 167→168/256 replay are recorded in
`docs/evidence/import-engine-groups-sectors-2026-11-15.json`.

## Shape-palette discoverability — Mac build 25

Built from clean source `a6ee01cdd9befd667c59c7e0a3013812e28a736d`.
The Shapes popup now exposes a readable **Lower right** control, changing to
**Popup** when docked. Existing drag/tap placement and saved layout preference
remain. This is not a dimension-snapping or bounding-handle implementation.

Eight desktop/iPad browser placement checks and the 1,364-message German audit
passed. Native smoke checks passed; **Mac build 25** is installed and running,
with its live asset receipt/bundle version verified and existing data retained.
See `docs/evidence/shape-palette-discoverability-2026-11-15.json`.

## Shape and workspace quality — Mac build 29 / iPad build 15

Mac build 29 is installed and running from clean source
`ebbfe80fcd06506c97066ab7e53b0af2a4262cb2`. Live asset receipt and installed
bundle version agree. Native smoke checks passed. In addition to native precise
scroll/pinch routing, the canvas now suppresses WebKit's secondary-click context
menu independently of temporarily disabled camera controls. A real secondary
pointer drag is covered in Chromium and WebKit.

The same quality pass repairs bent-heart shells and teardrop tangency, adds seven
conventional screw-point choices and headless/wood presets, ruler graduation
properties, a visual sketch draft, snap-linked visible grid spacing and saved
right-pane order/split. iPad build 15 was installed and launched over WLAN from
clean source `2cb8bcd9432d8c4e5abd59a765ac6321b20dc39f`; device listing confirms
build 15. It predates the later Mac context-menu follow-up and concurrent model
library batch. Existing projects and saved histories were retained.

See [validation evidence](evidence/shape-quality-workspace-2026-11-15.json) and
[remaining shape-quality work](SHAPE-AND-UX-QUALITY.md).


## 2026-11-15 — Mac 32 and iPad 18

Both native builds use clean source `38a081251d3b81756f025fd496bb617f8a059891`.
Mac build 32 is installed and running; native smoke checks passed. iPad build 18
installed successfully over WLAN. iPadOS blocked launch while locked; the owner
explicitly chose to open it later. Physical interaction acceptance remains pending.

These builds add 12 retained shape families, default surface contact when dragging
existing objects (magnet button/C toggles it), coalesced drag previews and cached
exact mesh bounds. Select/Resize dimensions and Move/Rotate axis values now appear
as separate compact layers outside the selected footprint.

The source checkpoint `0bcf690` also preserves two concurrent library admissions
and the corner-box origin correction, which arrived after those native builds.
It passed 954 unit tests (one existing skip). The later Italian-flag library
admission is preserved as well, with separate focused library verification. Focused browser runs passed 45 distinct checks
with one platform skip. German validation covers 1,443 messages. The catalogue
audit covers 59 presets, including one excluded reference ruler; 27 shape-specific
parameter gaps remain. Twelve edited retained-family variants passed Jolt checks.
See [validation evidence](evidence/retained-shapes-and-surface-drag-2026-11-15.json)
for exact checkpoints, log hashes, earlier test corrections and limitations.


## 2026-11-15 — Mac 33: retained cutters and enclosure supports

Mac build 33 is installed and running from clean source
`7e71641c18d121be062b72864e8379924b6eb3c4`; the live native asset receipt matches.
Counterbores, countersinks, rounded ports, screw bosses and ribs now retain their
dimensions in Properties, model source, MCP and revisions. The inspector displays
countersink taper depth live from its diameters and seat angle. Invalid design
relationships cannot commit a history entry. The remaining catalogue parameter
gap falls from 27 to 22. See [inputs and origins](RETAINED-SHAPES.md).

Integration caught and fixed a regression in the concurrent cylinder-origin
optimization: valid established CSG triangulations are preserved, with a bounded
equivalent-construction retry for collapsed export coordinates. Existing example
and corpus derivatives remain byte-identical; the newly supported Sign03 stays
closed and an actual gap stays open. The merged source includes the concurrent
Sign03 library admission (172 bundled models, 102 reviewed corpus originals).

Production/native builds and native smoke checks pass. The complete merged suite
passes 984 tests with one existing skip; six focused browser workflows pass in
Chromium/iPad WebKit. German validation covers 1,459 messages. All 59 default
presets qualify or are reference-excluded; ten edited/cut Jolt cases test bores,
ribs, recess shoulders and taper depths. Physical manufacturing/fit qualification
and general constraints remain separate work.

[Validation evidence](evidence/cutting-enclosure-parameters-2026-11-15.json) records
exact checkpoints, log hashes, the initial integration failure and its resolution,
and the scope of browser/physics checks. iPad build 18 remains the prior WLAN
delivery whose launch the owner deferred; this pass updates the Mac installation.


## 2026-11-15 — Mac 34: retained curves and vessels

Mac build 34 is installed and running from clean source
`d6e3f2d77e23f4b1e696785d5647e031b85d4d8c`; the live native receipt matches.
Curved cones, hemispheres, paraboloids, vases, teardrop cutters and finishing
washers now retain their design inputs across Properties, model source, MCP and
revisions. Vases have a smooth profile and explicit radial wall/floor thickness;
washer seats derive live depth from their included angle. Existing saved meshes
remain unchanged until explicit regeneration. The parameter gap is now 16.

The edited-geometry checks found and closed collision issues with long profiles,
microscopic tip pieces and common boundaries between radial collision sectors.
Bounded candidate simplification, qualified sector overlap and an inscribed vase
floor core keep the existing Jolt settings and qualification budgets. See
[definitions and collision boundaries](CURVED-SHAPES.md).

The full suite passes 1,011 tests with one existing skip across 98 files. Six
distinct browser workflows passed across Chromium/iPad WebKit, with initial
Chromium automation/deadline failures and their bounded reruns preserved in
[evidence](evidence/curved-hollow-parameters-2026-11-15.json). German validation
covers 1,473 messages. All 59 catalogue defaults qualify or are reference-excluded,
with zero blocked entries. Eleven edited/cut Jolt cases verify cavities, floor
and rim support, seats and a teardrop passage. Native smoke checks passed.
These are rigid-preview checks, not manufacturing or general mechanical-fit
certification.

After this native delivery, main's concurrent seventeen-component LDraw admission
was preserved in source. The merged catalogue contains 189 models; Mac 34 predates
those data additions. Focused merged-library checks passed 117 distinct tests
across runs. Generic seed tests now check exact cohort membership and uniqueness
instead of an unrelated global catalogue count. No production engine or editor
source changed in that integration.


## 2026-11-15 — Mac 35: retained bends, ducts and dovetails

Mac build 35 is installed and running from clean source
`bd3a0b3d099aa9b400e488422d011d56d9e37c7e`; native smoke checks passed and the live
asset receipt matches. Bent tubes, rectangular-to-round solid/duct transitions
and dovetails now retain their dimensions through Properties, model source, MCP
and portable revisions. Linked bore fields, true rectangular section corners
and normal face clearance are implemented. Legacy geometry remains unchanged
until explicit regeneration. The remaining catalogue parameter gap is 13.

Section-grid collision candidates follow actual vertices rather than fixed pipe
dimensions. An expanding hollow transition initially exceeded the volume-error
gate at 2.36%; exact-kernel section-cell refinement now qualifies it, including
inside a transformed retained union. Jolt settings and the 2% volume, 0.2 mm bounds
and 2,048-hull budgets remain unchanged. See [definitions and format](RETAINED-TRANSITIONS.md).

The clean feature checkpoint passed production build, 1,030 tests (one existing
skip, 100 files), 1,491-message German validation, six GUI workflows across
Chromium/iPad WebKit, and all 59 catalogue collision qualifications or reference
exclusions. Nine edited/cut/transformed Jolt cases check passages, support and
clearance. Preview images of the edited bend and hollow transition were inspected.

Main's subsequent four-model LDraw admission is preserved in source, with 117
focused library tests passing. The source catalogue now has 193 models; Mac 35
predates those four data additions. No production runtime code changed in this
integration. [Evidence](evidence/retained-transitions-2026-11-15.json) retains exact
checkpoints, initial failures/corrections, test scopes, limitations and log hashes.


## 2026-11-15 — Mac 36: optional screw thread redesign

Mac build 36 is installed and running from clean source
`e230585f22a756eb3bec2e05c7adcebd1d2d7db8`; the live asset receipt agrees and
native smoke checks pass. Properties → Redesign thread keeps pitch by default,
or accepts a new pitch/turn count. Apply consumes local resize into the retained
recipe as one undoable edit. Ordinary resize remains available. Opening redesign
replaces the regular generator fields temporarily rather than duplicating them.
The same transaction is available through `cad_redesign_screw` with preview and
revision guards. [Behavior and limits](SCREW-REDESIGN.md).

All 1,047 tests pass (one existing skip, 102 files); the final GUI-only mounting
change additionally passes production build and six browser workflows across
Chromium/iPad WebKit. Four actual Jolt cases cover fine/long redesigned screws;
crest measurements verify pitch for both thread directions and multiple starts.
All 59 catalogue defaults qualify or are reference-excluded, with zero blocked
entries. German validation covers 1,506 messages. The source/native library has
194 models; the concurrent separator admission is preserved.

Long-thread collision metadata is bounded at 4,096 tube-grid segments, with
coarser candidate grouping for long ridges and early compound-budget rejection.
Qualification limits remain 2% volume, 0.2 mm bounds and 2,048 hulls. Existing
recipes retain previous geometry until deliberate regeneration. Nominal turn
counts trim end runouts; circularization uses area-equivalent diameter for unequal
X/Y scales. This does not certify manufacturing fits. Springs/gears remain queued
and 13 catalogue parameter gaps remain. No new native iPad installation was made.
[Evidence and exact source boundaries](evidence/screw-redesign-2026-11-15.json).


## 2026-11-15 — exact LDraw boundary conformity and one authored component

A minimal general converter change handles exact T-junction endpoint incidence without snapping, new coordinates or guard changes. The authored u9558 battery-top component passes all actual source/mesh/topology/editor/preview gates with148triangles and2257/16384work. Normal builds,10focused tests and2browser workflows pass; original310asset hashes and194previews remain exact. Local qualification adds1/1/1 to156/151/195; this is not delivery credit before the owner PR lands. Source/derivative hashes, tested-byte binding, browser attachments and preserved initial failures are recorded in docs/evidence/ldraw-exact-conformity-2026-11-15.json.


## 2026-11-15 — nine authored components, measured browser continuation

Nine retained authored LDraw roots now pass actual native mesh/topology/editor/preview gates under unchanged limits using the landed general endpoint converter. All77focused tests and final app build pass. The original300-second aggregate browser timeout is preserved:9Chromium+4WebKit loops completed, then only the5unfinished WebKit cases ran and passed with durable per-model evidence on the identical build. Local165/160/204 is+9/+9/+9 from main156/151/195; no delivery credit is claimed here. All prior312asset hashes and195previews remain exact. Proof types, original failure and exact source/test/runtime bindings are in evidence/ldraw-repair9-qualification-2026-11-15.json.


## 2026-11-15 — two whole authored LDraw parts

WholeParts54200and3068b qualify under unchanged limits with80/182triangles, closed-positive-volume STL screening, editor/provenance/history and actual preview/browser gates. All19focused tests and final app build pass. A preserved harness parser failure produced zero browser outcomes; only the new durable-metadata binding was corrected. The necessary browser-only continuation passed2/2engines with4actual SHA-bound attachments on47identical built/runtime files, without replaying earlier gates. Local167/162/206 is+2/+2/+2 from main165/160/204; this note does not credit delivery before owner landing. Prior330asset hashes and204previews remain exact;25other actual native refusals stay A/B unresolved. See evidence/ldraw-wholeparts2-qualification-2026-11-15.json.


## 2026-11-15 — Smooth Primitives default and per-asset host binding

One unchanged CC0 authored default passes actual native/strict mesh (5220 triangles), preview, editor and both-engine offline source/provenance/history/restart gates. The general host fix exposes supported bundled sources across family directories and selects original per-asset licence evidence before catalogue normalization. Four focused host tests, the retained 70 focused checks and final changed-host build pass. Only necessary browser gates continued on 41 identical built files; no native/preview/build replay followed the final harness correction. Local FIRST107 is +1/+1/+1 to 168/163/207; main delivery remains a distinct event for the same model. Prior 334 asset hashes and 206 previews remain exact. [Proof, initial failures, runtime and all 15 tested-file commit hashes](evidence/smooth-prim-qualification-2026-11-15.json).


### Circuit Cubes authored pin, 2026-11-16

Philippe Hurbain’s original CC-BY-4.0 `parts/t1098.dat` and complete unchanged 12-file closure qualify with 140 triangles, closed positive volume and 2020/16384 work. The retained native result was not replayed. Four focused checks, one actual preview, final changed-asset build and both Chromium/iPad WebKit offline insertion, exact attribution, undo/redo and restart workflows pass. A general reviewed-source loader reads only declared, hash-verified library paths, with escape, collision and substituted-byte refusals. All 336 prior asset hashes and 207 previews remain exact.

Local qualification FIRST114 adds one record, one unique mesh and one preview: 169/164/208; normal owner delivery is the same cohort. The earlier RAM refusal and two other native NotManifold outcomes remain preserved; the latter are A/B unresolved. The target is 300 genuine editor-usable records. The expanded index is not qualification: full licence and dependency screening precede bounded headless conversion, and only geometry survivors enter editor/browser gates. Experimental outputs never count. See [exact tested source/runtime and gate evidence](evidence/ldraw-expanded-t1098-qualification-2026-11-16.json).


### Twenty-two original archive roots, 2026-11-16

The licence-first archive screen checks all 37,155 original entries and identifies 587 new complete, CC-BY-4.0 authored root closures within unchanged source budgets. The first 30 actual headless attempts yield 22 strict native/STL passes and eight NotManifold refusals; those eight remain A/B unresolved. Only the 22 survivors enter the editor batch. All 22 actual insertion/provenance/history/refusal checks, 22 previews, final changed-asset build and 44 Chromium/iPad WebKit workflows pass. The proven browser assertion/action body is unchanged; two-model chunks retain 240-second tests, 300-second commands and durable per-model outputs. Native successes are reused without replay.

All 44 raw attachments match durable source/mesh/preview records with zero offline/external requests. All 27 changed files and 41 built files remain byte-identical; 70 original/input/licence/tested source files bind to the measured commit. Prior 338 asset hashes and 208 previews remain exact. Local qualification totals 191/186/230, a cohort gain of 22/22/22 from delivered 169/164/208; partial completions are included once. Delivery is separate, under the normal owner path. The target remains 300, with 109 further admissions after this cohort lands. Another 30 complete roots have pinned original bytes ready, not geometry/admission credit. No compiler, dependency, default, source, unit, tolerance or guard change was made. See [exact per-model proof, runtime and commit binding](evidence/ldraw-expanded22-qualification-2026-11-16.json).


### Twenty-one further archive roots and standalone source binding, 2026-11-16

The second staged native batch produces 21 strict mesh survivors, seven NotManifold refusals and two unsupported/missing-texture refusals. Only the 21 survivors enter editor qualification. The initial focused suite stops at catalogue collection: a one-file authored root had an empty optional source bundle, which the unchanged schema correctly rejects. This is a staging representation error, not a 32-file excess. The general correction omits the optional bundle for zero dependencies and binds the exact original directly. The common source reader preserves path/hash/licence checks and the original 32-file/32768-byte ceilings; no schema, compiler, kernel, source, default, unit, dependency or tolerance change is made.

All 22 focused cases pass, including actual insertion/provenance/history for 21 models and standalone/empty-bundle/oversize/path/hash refusal controls. All 21 actual previews, final asset build and 42 Chromium/iPad WebKit workflows pass under the original 240-second test and 300-second command limits. Every raw attachment matches its durable source/mesh/preview record with zero offline/external requests. The 27 changed files, 41 built files and 59 committed source/input/licence bindings are exact. Prior 382 asset hashes and 230 previews remain intact; retained native successes are not replayed.

Local qualification is 212/207/251, a cohort gain of21/21/21 from delivered191/186/230. Partial local completions are included once; owner delivery is separate. The target remains300, leaving88 further admissions after this cohort lands. The source pool is585 after correcting required-data preflight;527 roots remain unconverted. All15 native refusals remain preserved: one scoped source-boundary incompatibility and14 A/B unresolved cases, plus the two missing PNG/unsupported-texture cases. This is no archive-exhaustion or physical-part-defect claim. See [per-model proof, initial failure and exact tested/runtime binding](evidence/ldraw-batch2-qualification-2026-11-16.json).


### Sixteen further authored archive roots, 2026-11-16

The third ranked batch makes 30 actual converter/native attempts: all30convert,16pass strict native/STL screening and14return NotManifold. These14remain A/B unresolved; no source defect or compiler repair is inferred from the error. Only the16survivors enter editor qualification. Their original30-file combined source inventory is captured unchanged with exact per-root CC-BY-4.0 grants and complete default closures. Existing standalone-source handling correctly represents the two zero-dependency originals without empty bundles. No implementation, runtime dependency, authored source/default, units, tolerance or guard change is made.

All16focused real editor/provenance/history/mismatched-byte refusal cases,16actual previews,final asset build and32Chromium/iPad WebKit workflows pass. Eight two-model browser chunks retain the original240-second test and300-second command budgets, exact assertion/action body and durable per-model output. All32raw attachments match durable source/mesh/preview records with zero offline/external requests. All21changed and41built files remain exact;54committed source/input/licence/tested hashes bind to the measured commit. Prior424asset hashes and251previews remain intact. Retained converter/native successes are not replayed.

Local qualification totals228/223/267, a cohort gain of16/16/16 from delivered212/207/251. Partial local completions are included once; normal owner delivery is separate. The target remains300, leaving72further admissions after this cohort lands. The corrected source-fit pool is585, with497unconverted roots; the next30are ranked separately. All29native refusals remain preserved: one scoped source-boundary incompatibility and28A/B unresolved, plus the two missing/unsupported texture cases. This is not an archive-exhaustion or physical-part-defect claim. See [per-model proof and exact source/runtime binding](evidence/ldraw-batch3-qualification-2026-11-16.json).


### Fourteen further authored archive roots, 2026-11-16

The fourth ranked batch converts30 original roots:14pass strict native/STL screening and16return NotManifold, with A/B cause unresolved. Only the14survivors enter editor qualification. Their44original source files and complete CC-BY-4.0 closures remain unchanged. Fresh package compilation on main338428f passes before14actual editor/provenance/history/refusal checks,14previews and the final asset build. All28Chromium/iPad WebKit workflows pass in seven bounded chunks with unchanged assertions and durable per-model results. Converter/native successes are not replayed.

All28raw attachments match source/mesh/preview hashes with zero offline/external requests. All19tested files,41built files and66committed source/input/licence bindings match. Prior456asset hashes and267previews remain exact. Local qualification is242/237/281, a gain of14/14/14 from delivered228/223/267; owner delivery is separate for this same cohort. Target300 leaves58admissions after delivery. The source-fit pool585 includes467unconverted roots; the next30are pinned separately. Of45cumulative NotManifold refusals, one has scoped source-boundary proof and44remain A/B unresolved; two missing-texture refusals remain blocked. No implementation, source, dependency, default, units, tolerance or limit change is made. See [per-model proof and exact tested/runtime binding](evidence/ldraw-batch4-qualification-2026-11-16.json).

## Embedded robot workspace and Adafruit previews — 2026-11-16

The embedded SDK accepts `embedded` and `toolbarContent` without a framework
runtime dependency. Host controls are slotted into the existing modeling toolbar
from light DOM. Embedded mode omits the duplicate File menu and quick document
icons; hosts must expose the public file commands in their shared menus. The
standalone editor retains its full menus and controls.

The Adafruit archive now has locally bundled thumbnails and selection previews
for all 482 component folders. They are lazy-loaded on first library opening and
need no image download while browsing. The metadata-only root is not a model.
Immutable media revision `bd5c73276191131f3b4b53ce10980c63ef129d05` retains the
482 PNGs, source hashes, transformations and MIT attribution. The source-bound
sync script verifies original identities, every PNG hash/size and image dimensions.
These previews do not certify units, insertion eligibility or collision behavior.

### Nine further authored archive roots, 2026-11-16

The fifth ranked batch passes licence/provenance, dependency closure, original integrity and unchanged source budgets for30roots/118originals. All30convert;9pass native/strict STL topology and21return NotManifold. Those21remain A/B unresolved, without an intrinsic-model or converter-defect claim. Only the9survivors enter full qualification. Their43unique original files are pinned unchanged at2ded870 with exact CC-BY-4.0 author/grant/dependency records. Fresh current-main packages pass before the new native batch; successful native conversion is not replayed.

All9actual editor/provenance/history/substituted-byte refusal cases,9previews,final app build/parser and18Chromium/iPad WebKit workflows pass. Five bounded browser chunks retain the proven assertion/action body and original240-second test/300-second command limits. All18raw attachments equal durable source/mesh/preview records with zero offline/external requests. All14changed and41built files remain exact, with60committed source/input/licence/tested bindings. Prior484asset hashes and281previews are intact. No implementation, dependency, source, default, units, tolerance or guard change is made.

Local qualification is251/246/290, a cohort gain of9/9/9 from delivered242/237/281; normal owner delivery is separate. Target300 leaves49further admissions after delivery. The585source-fit roots include437unconverted; cumulative66NotManifold refusals include one scoped source-boundary proof and65A/B unresolved cases, plus two missing/unsupported texture refusals. Atlas source/integrator identity is bound separately; this cohort does not claim Atlas behavior qualification. See [per-model proof and exact tested/runtime binding](evidence/ldraw-batch5-qualification-2026-11-16.json).


### Twelve further authored archive roots, 2026-11-16

The sixth ranked batch passes licence/provenance, closure, original integrity and unchanged source budgets for30roots/69originals. All30convert;12pass native/strict STL topology and18return NotManifold, with A/B cause unresolved. Only the12survivors enter full qualification. Their38unique original files and complete CC-BY-4.0 author/grant/dependency records are pinned unchanged at a535d2a. An initialPSI8.17%resource refusal starts zero children and proves no model failure. Useful distinct batch007preflight then completes30roots/70originals; the authorized fresh native attempt admits atPSI1.27%. No successful native or package build is replayed.

All12actual editor/provenance/history/substituted-byte refusal cases,12previews,final app build/parser and24Chromium/iPad WebKit workflows pass. Six bounded browser chunks preserve the proven assertion/action body and original240-second test/300-second command limits. Every raw attachment equals its durable source/mesh/preview record with zero offline/external requests. All17changed and41built files remain exact, with58committed source/input/licence/tested bindings. Prior502asset hashes and290previews are intact. No implementation, dependency, source, default, units, tolerance or guard change is made.

Local qualification is263/258/302, a cohort gain of12/12/12 from delivered251/246/290; normal owner delivery is separate. Target300 leaves37further admissions after delivery. The585source-fit roots include407unconverted. Cumulative84NotManifold refusals retain one scoped source-boundary proof and83A/B unresolved cases, plus two missing/unsupported texture refusals. The earlier21refusals have exact source/closure/emitted-converter/native-log bindings; this is not a claim that source/output boundary segments were traced. Batch007is separately source-ready, without geometry or admission credit. See [per-model proof and exact tested/runtime binding](evidence/ldraw-batch6-qualification-2026-11-16.json).


### Thirteen independent archive originals and a general source-selection correction, 2026-11-16

The seventh30-root batch passes licence/closure/integrity and converts all30. Native/STL screening yields17survivors and13NotManifold refusals, with A/B cause unresolved. Source review then exposes four false-positive selections:70793declares Part Alias of shipped70023;89658and35536are identity-only wrappers of shipped99146;572cis explicitly superseded by the identical76065k01. All four are withheld from new records. Their original/native bytes and the interrupted17-root run remain preserved. No count is inferred from native success or shared geometry.

A general source-selection utility rejects those source relationships without source rewriting, new coordinates, tolerance or geometry changes. Five positive/refusal controls pass, preserving transformed references and independent authored scenes even when meshes match. A source-only scan verifies all94previous batch001-006 original hashes and finds zero flags under these specific rules; it does not rewrite prior records, decrement counts or claim broad requalification.

The corrected13originals pass13actual editor/provenance/history/mismatched-byte refusal cases,18focused cases total, necessary final changed-catalogue build/parser and26Chromium/iPad WebKit workflows. Native conversion, packages and preview rendering are not replayed;13retained preview values remain exact. Every raw attachment equals its durable source/mesh/preview record with zero offline/external requests. All20tested and41built files remain exact;59committed source/input/licence/tested bindings match. All526prior asset hashes and302previews are preserved.

Local qualification totals276/271/315, a genuine13/13/13 cohort gain from main263/258/302. The earlier17-record projection is superseded and receives no admission credit. Normal current-main integration/delivery remains separate: host panel/runtime changes landed during the run and are not covered by its old-base proof. Target300 leaves24additional admissions after delivery. The closure-budget pool585includes four now-known non-independent roots and377unconverted roots whose independence still requires review. See [source exclusions, prior audit, actual gate proofs and exact tested/runtime binding](evidence/ldraw-batch7-qualification-2026-11-16.json).

## Sketch usability repair — 2026-11-16

Pointer resizing now clamps every sketch dimension and extrusion height to the
same positive 0.01–100000 mm design range accepted by the kernel. Dragging the
height handle through the base no longer creates a negative extrusion. The
captured viewBox determines pointer scaling throughout a drag. Field names stay
visible, and the dialog explains the two handles and the final Create action.
Definition errors omit internal feature UUIDs in this form. Invalid numeric or
expression input still disables Create; the kernel's validation is unchanged.
The complete draft is evaluated before one history transaction commits it.

The source-derived TT/DC/servo meshes are distinct from Scout's deliberately
simplified PCB and battery clearance envelopes. Screws/nuts are available from
Shapes → Supports & connections but are not present in Scout's assembly. A local
attempt to admit Adafruit 4884 Feather RP2040 retained the pinned source but
failed: an OCP face had no triangulation, and the vendor STL failed closed
positive topology screening even with a proper rotation and positive volume.
No failed source, fabricated face or unsupported qualification is shipped.

## Host-owned complete robot projects — 2026-11-16

`CadEditorOptions.presetProjects` optionally identifies preset IDs whose cards
open a whole host project instead of inserting geometry. Those cards say Open
… project and Complete project, including in docked mode; pointer placement
remains available for ordinary shapes and manufacturing variants. The host
owns confirmation, bundle validation and atomic project replacement. Standalone
CAD keeps its existing model-only behavior and has no dependency on Lite, its
VM, circuits or Widgets. No document or geometry format changes are required.

### Offline library preview integration, 2026-11-16

The current-main integration exposed a shared UI regression: opening Model Library unconditionally imported the optional Adafruit preview module, producing one offline HTTP request. Four actual traces bind the exact local module URL and failed unchanged zero-request assertion. The minimal general correction starts the same revision-checked loader only after explicit archive component selection. A focused negative/positive workflow passes in both Chromium and iPad WebKit: opening/browsing metadata offline makes zero requests; explicit selection loads the actual256x192PNG once, and neither action changes model history.

All26unchanged model workflows then pass on the corrected runtime, matching durable source/mesh/PNG records with zero requests. The36source/42built snapshot binds to commit4f477f1/treefb723586 with75source/input/licence blob matches. The already-passed14unit checks, native outputs and PNG rendering are retained. A later main delta is restricted by source comparison to sketch open handlers, one new sketch CSS class and its locale hint. Fresh packages/build and representative offline insertion/provenance/undo/redo/restart pass in both engines on integratedaf4f8d0/tree6c5f0ce, with38source/42built files and77blob matches. The earlier26-model proof is retained; whole-tree equality to its old runtime is not claimed.

The13independent originals remain local276/271/315 until actual normal owner landing is verified. Four newly identified aliases/wrappers/superseded duplicates stay withheld; the prior94source-only audit has zero flags. All526prior asset hashes and302previews remain exact. No source override, native/PNG replay, precision change, guard weakening or CI-full run occurred. See [full source/runtime proof, preserved failures and exact integration binding](evidence/ldraw-batch7-qualification-2026-11-16.json).


### Seven independent archive originals, 2026-11-16

The eighth ranked batch passes licence/provenance, dependency closure, original integrity and unchanged source budgets for30roots/93originals. After a preserved zero-child projected-reserve refusal and actual root cold-archive terminal, a fresh strict admission passes. All30are attempted:29convert, one returns the unchanged coplanarity/convexity quad refusal for2682; native screening yields7strict survivors and22NotManifold refusals. Their source-versus-converter causes remain unresolved; no blanket intrinsic model defect is claimed. The delivered general independence gate runs before and after native evaluation; all7survivors pass, with7new unique STL hashes.

Only the7survivors enter full editor qualification. Their25unchanged original source files and complete CC-BY-4.0 author/grant/dependency records are pinned at543f6dd. All7actual editor/provenance/history/substituted-byte refusal cases,7previews,final app build/discovery and14Chromium/iPad WebKit workflows pass. Four browser chunks retain original240-second test/300-second command limits and identical assertion/action bodies. Every raw attachment equals its durable source/mesh/PNG record with zero offline/external requests. All12tested and42built files match, with40committed source/input/licence/tested bindings. Prior552asset hashes and315previews remain exact. No implementation, original/default/unit/tolerance/guard change or native/package replay is made.

Local qualification is283/278/322, a cohort gain of7/7/7 from delivered276/271/315; normal owner delivery remains separate. Target300 leaves17additional admissions after delivery. The closure-budget pool585includes347unconverted roots,119native NotManifold refusals, one converter quad refusal and four known non-independent roots. One native refusal has scoped source-boundary proof;118remain A/B unresolved. Prior four withheld sources, the zero-flag prior94source-only audit and all historical refusals remain preserved. The next30roots/118originals are source-ready only. ActualPR299native-artifact qualification has the next heavy priority; no CAD009heavy work runs before its actualterminal. See [per-model actual gates and exact source/runtime binding](evidence/ldraw-batch8-qualification-2026-11-16.json).


### Five independent archive originals, 2026-11-16

The ninth ranked batch verifies licence/provenance, complete dependency closures, original hashes and unchanged source budgets for30roots/118originals. All30convert; strict native/STL topology screening yields5independent survivors and25NotManifold refusals. The25source-versus-converter causes remain unresolved. The earlier2682quad refusal is traced to authored source line58: its2.752/2.756-degree warp exceeds the unchanged1-degree guarded import policy, with no transform-introduced divergence or physical-part defect claim. No converter, source, unit, default, tolerance or limit change is made.

The5survivors—24246,3496,u9208,33234,u9473—retain27exact originals atc42ac7b. Five actual editor/provenance/history/substituted-byte refusal cases,5actual PNGs and the final app build pass. A preserved harness capture failure treated the closed cold-proof directory symlink as a source file; the scoped correction excludes only that exact verified directory and refuses any other non-file source. After the preserved zero-child PSI veto and PR299 lock contention, the scheduled parser/browser-only continuation matches10source/42built hashes and passes all10Chromium/iPad WebKit workflows in three bounded chunks. All raw attachments equal durable source/mesh/PNG records with zero offline/external requests. The raw receipt retains the earlier no-child pre-parser capture row; an exact projection accounts for all7successful child phases, without test replay or removal of an executed failure.

Measured commit27b9338/treeb33f2faa binds all40source/input/licence/tested files and23validation artifacts. All566prior source/mesh hashes and322previews remain exact. Local qualification is288/283/327, a gain of5/5/5 from delivered283/278/322; main delivery remains separate until verified owner landing. Target300 leaves12additional admissions after this cohort. No native, focused editor, PNG, build or package replay occurred in the browser continuation. The next30source-ready roots/117originals remain unconverted. The585closure-budget pool has317unconverted roots,144native NotManifold refusals, one converter quad refusal and four withheld non-independent roots; geometry yield remains unknown, so no numerical source deficit or archive exhaustion is asserted. See [per-model gates, preserved failures and exact commit/runtime binding](evidence/ldraw-batch9-qualification-2026-11-16.json).

## Robot simulation responsiveness — 2026-11-17

New robot documents explicitly turn off self collisions inside each joint-connected
robot. Ground and loose-object contacts remain enabled; connector travel limits
remain authoritative. This is an interactive articulated-robot model, not an
internal clearance qualification. World settings exposes the choice; re-enabling
it restores the prior detailed behavior. Existing documents retain their previous
default. Individual connected-link contact exclusion is also explicit and editable.
No mesh, convex certificate tolerance, solver impulse limit or time budget changed.

The fixed-assembly/physics/hinge suite passes49 controls, including a loose obstacle
and ground with robot self-collisions disabled and the legacy contact behavior.
The Lite host must regenerate whole-project examples and verify every robot SB3
hash in its final build; otherwise its static mirror can ship old electrical models.

### Shared motor collision preprocessing, 2026-11-17

The TT motor, micro servo and DC toy motor now share deterministic compact
collision candidates for both casing and shaft. They retain the full visual
source meshes and mass properties; each candidate must pass the existing
full-resolution CSG check (2% volume, 0.2 mm bounds) again at runtime. Old saved
projects retain their serialized geometry. Reopen a complete robot example to
use the new candidates. The rover specializations reuse the common motor
candidates rather than replacing them with older, larger compounds.

`npm run motor:collisions:generate` intentionally regenerates the six candidate
sets; `npm run motor:collisions:check` reproduces the asset byte for byte. The
original source and MIT provenance remain recorded. Coarse candidates that fail
qualification are rejected; no tolerance, timestep or solver guard is widened.

A consecutive isolated Atlas comparison reduced convex pieces from 3,624 to
1,811, collision preprocessing from 8.38 to 3.63 seconds, and one simulated second
from 1.92 to 0.96 wall seconds. These measurements exclude the electrical solver
and GUI. The Lite receipt records the separate built-app browser measurements.

Serial bounded servo axes now receive a higher native joint-iteration budget on
first position control (80 per bounded axis, capped at 320), scoped to their
connected mechanism. Independent/star-topology actuators and contact iterations
retain the existing settings. This addresses under-converged coupled axes without
changing the position gain, speed/torque bounds or 200 Hz timestep. Polaris has a
six-second rail-drive/pan/tilt regression requiring under 0.5 degrees late error;
the release-backend diagnostic improved from about 43 degrees to 0.06 degrees.


### Five further source-bound LDraw originals, 2026-11-17

The resumed ranked30-root/123-original handover is bound by SHA-256 de5ee3bfdd9dd7395183c91cf97c25f69e328ca070afa5ac5de8ba4e78543d55. Full origin/main48694e4 is merged before execution. Licence/provenance, exact original closure bytes and unchanged source budgets pass first. Fresh atomic-lock admission follows the prior admitted Sim2 chain's release; the current headless core/geometry build passes in6.85seconds and the bounded two-worker/single-CPU native screen completes in15.77seconds. All30convert; five pass native/STL topology and source independence, while25return NotManifold. Those25source-versus-converter causes remain unresolved; no intrinsic physical-part defect or general converter repair is claimed.

Only98369,3840,1126,86996 and2453a enter remaining qualification. Their32unchanged original closure files and complete author/CC-BY-4.0 notices are pinned ata36e297. After Hubs' actual zero-child terminal releases its opportunity, a fresh original guard admits the remaining chain. Current full packages, five editor/provenance/history/substituted-byte refusal cases, five actual PNGs, final app build and parser pass. All10Chromium/iPad WebKit workflows then pass in five model-sized chunks, keeping original240-second test and300-second command caps. Every raw attachment equals its durable source/mesh/PNG record, with zero offline/external requests and actual undo/redo/restart. The source-capture exception remains limited to the exact closed-proof directory symlink; every real source file stays bound. No converter/native, batch010 or delivered-model replay occurs.

Tested commite98cad2/tree49579096 binds all45committed source/input/licence/test files and30validation artifacts. The final10source/data/test and42built file hashes match; all576prior asset hashes and327previews remain exact. Local qualification is293records/288uniqueSTLs/332previews, a five-model cohort gain from delivered288/283/327. Main credit requires verified normal owner delivery of the exact measured-source projection; it is not a second local qualification. Seven further admissions remain to300 after this cohort lands. Original bytes, defaults, units, licences, source independence, work/array/triangle/extent/topology limits and all prior refusals remain intact. No new acquisition, implementation patch, cloud Actions or ci:full run is introduced. See [per-model source/runtime/browser and commit bindings](evidence/ldraw-batch11-qualification-2026-11-17.json).


### Six authored archive originals: measured qualification, delivery pending (2026-11-17)

Six independent default roots (30385,95195,50231,99464,384,65384) passed strict native/STL topology, focused editor checks, actual PNG previews and twelve Chromium/WebKit offline insertion/provenance/licence/layout/undo-redo/restart outcomes. Tested commit 42bbb01c56b06f49e19d8c81013a9b5972acfe64 / tree 610a55c03580639af8bc1ffe7a044281c2b60b73 binds 33 committed source/input/licence/data/test files and 42 built files; 37 validation artifacts preserve actual outcomes and earlier harness/resource failures. All 586 prior source/mesh hashes and 332 previews remain exact.

This cohort raises local qualification from delivered293/288/332 to299/294/338; main delivery is pending exact current-main integration and normal owner merge. It is not a second credit on landing. One further genuine admission remains to300 afterward. The fifty-root screen retained42 native NotManifold refusals as A/B unresolved and two exact authored-default quad-angle guard incompatibilities, without physical-defect claims. No original bytes, licences, defaults, units, guards or assertions changed; no native/package/focused replay or new acquisition occurred. See [per-root qualification and binding](evidence/ldraw-batch12-qualification-2026-11-17.json).


The full origin/main merge through e803d8f was measured on integration head9c57a377/tree0ef24219: package build, all8 shared-controller tests, final app build, parser and both representative offline browser engines passed. All364 runtime source hashes,42 final built files,33 cohort committed bindings and598 current source/mesh hashes match; all586 prior assets and332 prior previews remain exact. The earlier overbroad robot-suite collection OOM at768MiB remains unqualified and preserved; no robot physics result is claimed by this CAD cohort. The integration smoke retains every offline/provenance/history/restart assertion; no cohort native, PNG or passed twelve-case replay was needed. See [actual integration receipts and source scope](evidence/ldraw-batch12-integration-2026-11-17.json).


### Authored door7930: final target cohort qualified, delivery pending (2026-11-17)

James Jessiman's original door7930 and its13file reviewed CC-BY-4.0 closure passed the unchanged source, byte, dependency and native limits:14747 original bytes,26788 expanded bytes,1749 converter work,256 triangles and514.0931112098003mm³ closed positive native volume. Its focused editor test rejects substituted bytes before insertion and preserves canonical provenance and undo/redo. Actual PNG, final current-main host build, parser and both offline Chromium/WebKit insertion/licence/layout/history/restart cases passed.

Tested commit e9218fcb87debff44a5cc363206a0aef4029c22c / tree 3efcac0e995d9ac797c839c15d4b942f556235eb binds22 source/input/licence/data/test files and42 built files, with24 validation artifacts. All598 prior source/mesh hashes and338 previews remain exact. Local qualification is300records/295uniqueSTLs/339previews; delivered main remains299/294/338 until normal exact-head owner landing. This one-model cohort is not credited again on delivery. The20root screen retains18 native NotManifold refusals and one quad-guard refusal as A/B unresolved, with exact source closures and no physical-defect claim. No source defaults, guards, limits, dependencies, units or original bytes changed; no delivered/native/package replay occurred. See [per-root all-gate proof and tested binding](evidence/ldraw-batch13-qualification-2026-11-17.json).
