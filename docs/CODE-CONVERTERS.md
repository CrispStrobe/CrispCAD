# OpenSCAD and JSCAD converters

The converters are independent BSD code. OpenSCAD syntax was implemented from
published language documentation. JSCAD uses the MIT Acorn 8.17.0 syntax parser,
with no transitive runtime dependencies, and an original bounded AST interpreter.
Submitted JavaScript is never passed to eval, Function, Node require or a host JS
runtime. @jscad/modeling 2.13.0 is a **test-only** independent geometry reference.
The GUI, SDK, CLI and MCP share the converters.

## Current coverage

| Input | Supported |
| --- | --- |
| OpenSCAD | Typed scalar/vector/string values; final file/block assignments and forward references; lexical nested modules/functions and defaults; `children()` and indexed children; parameter-driven conditionals and multi-binding range/list loops; vector arithmetic/components/indexing; primitives including planar-faced polyhedra; reflections, signed scale, arbitrary-axis rotation, affine matrices and automatic 2D/3D resize; hull and bounded 2D/3D Minkowski sums; profile Booleans, holes, loops, modules, text and round/sharp offsets; twisted/tapered linear extrusion and signed revolution. |
| JSCAD | Bounded CommonJS/ES modeling imports, helper functions, destructuring, arrays, loops and scalar input parameters; existing primitives plus indexed polyhedra; 2D/3D Booleans/hulls/hullChain; planar profiles and twisted extrusion; positive-angle rotational extrusion and affine transforms; 3D reflection and transforms; evaluated snapshots and flat output-colour metadata. |
| Native CAD Script | Retained CSG including Minkowski, indexed planar-faced polyhedra, signed scale, mirror, arbitrary-axis rotation and resize; typed 2D construction trees with holes, text, offsets and profile loops/choices; extrusion/taper/twist/revolution; existing numeric parameters, patterns and lazy branches. |

Cylinder/taper tessellation supports 3–4096 segments and sphere tessellation
4–4096, subject to the 200,000 estimated-face budget. Small sphere counts may be
rounded by Manifold; triangle layout is not promised. OpenSCAD uses 48 segments
if all fragment controls are absent, differing from OpenSCAD adaptive defaults. Explicit
$fa/$fs use radius-dependent fragment calculations for circles and cylinders;
$fn takes precedence. Small sphere meshes still use native tessellation. Extrusion profiles retain
a bounded generated-point path as well as literal polygons. Zero-sized boxes/cylinders/spheres contribute empty geometry;
a whole code object must still produce a printable solid for insertion.

OpenSCAD `color()` accepts validated named/hex strings, constant RGB/RGBA
vectors in [0,1], and optional constant alpha. Appearance is omitted and disclosed
in conversion notes. Strings remain distinct from numeric expressions; they cannot
supply dimensions. Typed palettes and vectors may flow through lexical bindings,
module/function arguments, loops, and computed or parameter-driven indices.
Indices must resolve to valid integers; boolean indices are refused. Numeric
selectors retain lazy choices rather than flattening parametric geometry.
Immutable binding evaluation is memoized, with a shared 16,384-value visit guard.
`assert(condition[, message])` supports standalone statements, solid/profile child
chains and expression chains. Failed assertions abort the whole code object;
they do not discard just the asserted solid. Parameter-dependent conditions remain
in native assertion guards and are checked again on edits. Expression guards
support numeric scalars and nonempty nested numeric vectors, including structural
inspection and helper arguments. Constant successful assertions can return other
typed values. Parameter-dependent empty/string results and asserted loop
or comprehension input vectors, and assertions inside omitted `echo()` output,
and combinations with the `!` root modifier are rejected rather than losing
their checks.
Literal and parameter-driven messages are retained in statement and expression
assertions. Diagnostic text is parsed data, never executed as JavaScript. The existing resource limits also bound assertion
expansion. Exported geometry is an already validated snapshot.

Simple fixed-cardinality comprehensions can also appear among literal list
members, for example `[[0,0], for(i=[0:2]) points[i]]`; their generated elements
are flattened into that list. Each generator retains the 256-iteration bound and
the complete resulting list retains the 256-item bound. Up to eight sequential
bindings per generator and chained `for` generators are supported; inner binding
ranges can depend on already resolved outer values. One-level `each` accepts
fixed vectors (or a single scalar) and preserves contained assertion guards.
Filters retain numeric dependencies; C-style generators remain unsupported.

OpenSCAD strings remain typed values, separate from numeric CAD expressions.
Global settings, local bindings, module/function results, string indexing and
bounded string helpers can feed colour selectors or geometry conditions. Numeric
selectors may retain choices between string, vector and profile values; numeric
coordinates keep their parameter dependencies. Strings are never coerced into
numeric dimensions or interpolated as executable native source. Array indexing
accepts supported scalar expressions, including global/local parameters, loop
bindings and function results. Missing or out-of-range entries produce undefined
values that can be guarded with `is_undef`; an unhandled undefined numeric
dimension is rejected. Mixed typed arrays are supported without making their
string members numeric.

Conversion uses a full-render context: read-only `$preview` is `false`, with a
note only when it is read. Source assignments and argument/parameter overrides
of `$preview` are refused. Supported fragment controls pass through module,
transform and extrusion scopes; nested scopes restore the enclosing values and
explicit primitive counts take precedence. Export snapshots resolve facet counts.
The `#` modifier retains geometry with an omitted-appearance note; `%` and `*`
exclude their child geometry from the rendered solid; `!` selects a 3D root.
These semantics follow the official language documentation for
[special variables](https://files.openscad.org/documentation/manual/The_OpenSCAD_Language.html#Special_variables)
and [modifiers](https://files.openscad.org/documentation/manual/The_OpenSCAD_Language.html#Debug_Modifier).

SCAD source is bounded to 32 KiB / 8,192 tokens, construction translation to
4,096 visits and recursion to 32 levels. Native execution permits 256 statements,
4,096 expanded nodes and 16,384 evaluation steps; expressions permit 1,024
characters / 512 tokens. The 200,000 estimated-face budget remains in force.

Source limit is 32 KiB. JSCAD has 20,000 interpreter steps, 64 iterations per loop,
256 array items and call depth 32. The parsed AST is bounded to 8,192 nodes
and depth 128. Existing native expansion/mesh budgets also apply.
Errors carry a source location and machine-readable diagnostic code. Native
construction validation errors from SCAD imports point to the originating
top-level construction call; they do not claim an exact inner-expression span. Resource
limits are distinct from unsupported features and malformed input.

Known gaps, deliberately diagnosed:

- External `include`/`use`, library resolution (including BOSL2), C-style comprehensions, unrestricted recursion, some dynamic searches and list operations,
  anonymous-block assignment semantics, external meshes,
  surface/image geometry and automatic resize with multiple specified target dimensions.
  Parameter-dependent recursive functions remain bounded rather than becoming an
  unrestricted evaluator. Cross-axis rotational profiles remain refused; wholly negative radial profiles and clockwise sweeps are supported.
- Ambient library resolution (including BOSL2); explicit local
  `include` and file-scope `use` bundles are supported. Comprehension filters/C-style and
  variable-cardinality generators, symbolic random arguments, search outside fixed tables,
  symbolic numeric-to-string formatting,
  general matrix arithmetic, anonymous-block assignment semantics, external meshes,
  surface/image geometry, automatic resize axes and arbitrary-axis profile rotations.
  Parameter-dependent recursive functions remain bounded rather than becoming an
  unrestricted evaluator. Negative partial-turn and cross-axis rotational profiles
  remain refused; wholly left-side complete turns are supported.
- JSCAD slice/callback extrusion, general lofts/sweeps, external/local modules and
  host APIs remain unsupported. Export to JSCAD refuses native Minkowski/resize,
  text/offset profiles and tapered-profile extrusion where no supported lowering
  exists. No flattening or substitute bounding solid is emitted.

This is a tested subset, not a full OpenSCAD or JSCAD implementation. The goal is
to make missing capabilities reproducible, then extend coverage from real files.

## Retained parameters and outputs

OpenSCAD numeric assignments become editable native parameters. Modules and
functions expand symbolically, retaining dependencies. Nested definitions capture
their declaring variable/function/module environments; defaults use the definition
scope. Duplicate definitions and assignments use the final declaration in that
scope. `children()` evaluates caller geometry in the dimensional context of its
consumer. String, vector and component/index expressions retain supported numeric
selectors. Missing values can be guarded with `is_undef`; unselected constant
branches are not evaluated. `$fn` and other supported special controls pass through
module and transform scopes. `$preview` is a read-only full-render false value.

Module and operator block assignments use lexical scope. The final assignment
applies throughout that scope, so geometry can precede its local declarations.
Captured bindings resolve in their defining scope even when an inner scope shadows
the same name. Cycles and dependency chains deeper than 32 are diagnosed. Anonymous
blocks have different scope behavior in OpenSCAD: assignments there are explicitly
rejected until scope flattening is implemented. File assignments are hoisted and their final definitions apply even after geometry. Unused declarations/definitions need
not produce geometry; a library-only file is not an instantiable solid.

Range and scalar-list loops lower to native forRange/forValues templates and
recompute their instance counts, positions and dimensions after parameter edits.
Fixed vector-list loops expand symbolically. SCAD/native geometry loops allow at most 256 values each; native repeat remains capped at 64,
with global expansion/node/face budgets and a 16,384-evaluation guard against nested
explosion. Two-component descending ranges retain the documented legacy OpenSCAD
endpoint-swapping behavior; explicit stepped ranges remain directional.

Native choose resolves only the selected shape branch. Scalar conditions use an
AST with short-circuit &&/|| and lazy ternary evaluation, retaining native parameter
dependencies. Inactive numerical domains do not fail. Booleans retain their type
for equality (true is not the number 1). Dimensions are checked; shape dimensions
must be numeric. Recursive source functions still expand symbolically and hit
explicit recursion limits rather than implementing general recursive execution.

Math functions include degree-based sin/cos/tan and inverse trigonometry, atan2,
sqrt, abs, floor/ceil/round, exp/ln/log, pow and min/max. This bounded whitelist is
also available to native parameter formulas. Invalid domains/nonfinite results
fail; inverse trigonometry returns scalar degree values. Symbolic expressions
are capped at 1,024 characters, preventing recursive argument expansion from
exhausting memory. Construction depth and statement limits also apply.

JSCAD is converted at selected parameter values into an **evaluated snapshot**. Its interpreter
honours declared numeric ranges/integers; numeric/boolean string overrides can be
normalized from MCP input. Keep the original source for JSCAD parametric changes.

- Native .cadcode export applies local overrides as source defaults and preserves
  dependent expressions. It remains editable native code.
- OpenSCAD/JSCAD export resolves parameter values but retains procedural CSG,
  transform order and profile extrusion. It is explicitly labelled a snapshot.
- importJSCAD returns separate outputs, flat colours, input values and warnings.
  The code editor imports a single combined rigid body and explains this choice.
- CLI --to bcad preserves separate roots and flat colours, verifies geometry, and
  writes a new history-inclusive project. It keeps original source coordinates;
  the GUI's new-object workplane placement is a separate interaction.
- CLI file exports include a .conversion.json sidecar with exact original source,
  its hash, conversion inputs and warnings. Existing files are not overwritten.
  These sidecars do not invent a licence grant: retain upstream licence files and
  author/provenance metadata from the library manifest alongside converted assets.

## CLI

Build the workspace packages first. Commands emit one JSON result; exit 2 means
conversion failed. They make no source-requested file/network calls.

```sh
npm ci
npm run build:packages
node scripts/convert-code.mjs part.scad --to jscad --out part.jscad
node scripts/convert-code.mjs gear.js --to bcad --parameters '{"numTeeth":20}' --out gear.bcad
node scripts/convert-code.mjs mountPlate.js --entry create --args '[25]' --to cadcode
```

--from openscad|jscad|cadcode overrides extension detection. --locale de localizes
human diagnostics; JSON field names stay stable. Without --out the JSON result
includes converted source. .bcad files contain a new complete history archive;
the converter never modifies an existing model or prunes existing revisions.

## VPS library handoff

Use core APIs importOpenSCAD(source), importJSCAD(source, parameters,
{entryPoint, arguments}), exportOpenSCAD(program), exportJSCAD(program) or
exportCodeSource(program). importJSCAD exposes both a combined program and its
individual outputs. The script module exports convertSource for Node consumers.
MCP cad_convert_code accepts input/output formats, source, parameter overrides and
optional JSCAD entryPoint/arguments, without changing its model/history session.

For batch bring-up:

```sh
node scripts/check-code-corpus.mjs --manifest /path/library/manifest.json --report /tmp/conversion-report.json
```

Manifest shape (paths are relative to the manifest):

```json
{"models":[{"id":"part-001","file":"parts/part.scad","format":"openscad","sha256":"...","license":"MIT","licenseFile":"LICENSE","expected":"converted"}]}
```

Optional per-file fields: parameters, entryPoint and arguments. For a tracked gap,
use expected:"unsupported" and expectedGap:"extrusions.extrudeFromSlices" (or the
appropriate stable API/feature identifier). Leave expectations absent for discovery.
Reports separate converted, unsupported, limited, failed and unexpected outcomes,
with source locations, actual geometry volume/bounds/triangles and elapsed time.
--strict also fails for known unsupported/limited entries. A changed declared
source hash is an integrity failure, not an unsupported feature.

The small local seed corpus has nine pinned files, exact hashes and full MIT/BSD
licences: three JSCAD components, one slice-extrusion gap, three OpenSCAD transform
fixtures, and two BOSL2 include gaps. No large library is being built here; the VPS
agent owns collection and curation. Use source hash + converter revision + entry
and parameter values as the conversion cache key. Fresh .bcad project IDs/history
timestamps make raw archive bytes unsuitable as a deterministic geometry key.
Successful conversion is not a Jolt qualification; keep that pipeline separate.

## Evidence and next extensions

Six of nine upstream fixtures convert to evaluated positive-volume solids; three
are explicit known gaps. The involute gear matches JSCAD volume and bounds and
also works at 20 teeth. The module-design component works via create(25), and
Basic Booleans retains five output records and flat colour metadata. All 34 native
examples round-trip via the supported OpenSCAD and JSCAD syntax. Exported JSCAD is
checked against the actual MIT modeling library for volume and bounds.

Next valuable work is typed source-expression/list handling, anonymous-scope flattening,
callback/slice loft IR and 2D profile operations. Add a small pinned failing fixture with exact
licence/provenance for each capability before changing the converter. Never turn
an unsupported operation into an unreported approximation or execute source JS.

Historical checkpoint: d946a9b was pushed while the extrusion work was in progress.
Current validation and delivery notes are recorded in DELIVERY.md.

Language behavior references: [OpenSCAD modules and functions](https://files.openscad.org/documentation/manual/User-Defined_Functions_and_Modules.html),
[mathematical functions](https://files.openscad.org/documentation/manual/Mathematical_Functions.html) and
[variable scope](https://files.openscad.org/documentation/manual/General.html#Scope_of_variables).
The installed MIT JSCAD 2.13.0 API and independent test geometry establish the
profile defaults, centering and radian transform behavior. No GPL implementation
was used.

## Profile engine and measured coverage — 2026-11-14

Profiles now remain a native 2D construction tree through parameter recomputation.
`rectangle2d`, `circle2d`, `polygon2d(points, paths)`, planar transforms and
`union2d`/`subtract2d`/`intersect2d`/`hull2d` evaluate through Manifold CrossSection.
Polygon contours use even/odd filling, including holes. Each contour must be simple;
self-intersection is rejected. Extrusions have 1–4,096 steps. Evaluated profiles are
capped at 16,384 vertices and post-clipping extrusion/revolution estimates at
200,000 faces, in addition to source and expansion budgets. Profile-local named
references, loops, module calls and local bindings are not implemented yet.

SCAD twist uses its documented left-hand convention; the native kernel and JSCAD
use right-hand angles. Conversion changes the sign. Revolution segment counts
refer to a complete turn and are proportionally reduced for a partial turn.
Complete 360-degree revolutions accept profiles wholly on either side of the
radial axis. Left-side profiles are reflected radially before evaluation.
Negative partial-turn and crossing-axis profiles remain refused. JSCAD export
uses an explicit planar radial mirror for a wholly left-side full turn;
conservative profile bounds may refuse an export when the side is uncertain.
This implements the documented [OpenSCAD half-plane rule](https://files.openscad.org/documentation/manual/2D_to_3D_Extrusion.html)
for full turns without inspecting the upstream implementation.
`convexity` is preview-only and does not affect our rendered solid.

Curved meshes are **not bit-identical upstream reproductions**. Manifold and JSCAD
triangulate nonplanar twisted side faces differently. The checked off-axis 2×1 mm
rectangle, height 10 mm, twist 90°, eight steps has native volume 18.246149 mm³
versus JSCAD 21.497655 mm³. At 128 steps both are within 0.6% of the ideal
20 mm³ volume, but differ by about 1.03% relative to native. Tests preserve this
limitation explicitly; JSCAD conversion warns and SCAD-generated source comments
identify native tessellation. Use adequate resolution and verify critical parts.
This is tessellation loss, not retained exact B-rep CAD.

The fixed research sample improves from **38/256 to 42/256** positive-solid
conversions, with no previously converted file regressing. Four unsupported files
now convert; two now reach explicit resource limits. Final counts: 42 converted,
204 unsupported, 7 limited, 3 failed. This is a deterministic evenly spaced sample
of deduplicated files, **not** a general compatibility percentage or fidelity score.
Sources, raw reports and generated research geometry remain outside the repository.
Reviewed local corpus: **39 converted, two explicitly unsupported seeds**. The GUI
admits those 39 working sources, including three new CC0 files with independently
checked volumes, exact source hashes, licence evidence and previews.

The remaining research blockers include strings, colour/echo operators, library
include/use, module children, reassignment, profile-local constructs and mesh/sweep
features. The underlying kernel can already perform many operations; converter
language semantics and the exposed construction IR remain the larger coverage gap.
JSCAD parameters still become evaluated snapshots; per-face colours and original
foreign feature identities are not retained. Tapered profiles round-trip through
native CAD/SCAD; JSCAD export refuses them until slice extrusion is supported.

## Expanded language and engine pass — 2026-11-14

The independent translator now uses a typed value parser rather than treating
all input as numeric text. Literal strings remain distinct from scalar expressions;
no string can inject native source. Numeric parameter dependencies remain editable.
String settings resolve at conversion and are reported as such; numeric selectors
can retain choices between string/profile branches. Unknown/missing values can be
tested with `is_undef`. Inactive constant branches and boolean guards are lazy.
File-scope assignments use the final declaration even after geometry. Module input
normalization reads the incoming value instead of creating a false cycle.

Local bindings are immutable and memoized within their lexical invocation. Their
captured module/function environments do not change under inner shadowing. A
16,384-value-visit budget bounds actual expansion; shared alias DAGs can be indexed
without expanding every branch. Source is still limited to 32 KiB / 8,192 tokens,
call/nesting depth 32, 256 values per geometry loop, and 4,096 translator construction visits.
Native limits are 256 statements, 4,096 expanded nodes, 16,384 evaluation steps and
200,000 estimated/evaluated faces. Scalar expressions allow 1,024 characters and
512 tokens; these are finite execution limits, not complete-language promises.

Text profiles use the existing unmodified Apache-2.0 Droid vector fonts, shared
with manual lettering. An original bounded outline decoder feeds CrossSection;
Three's independent font/shape path supplies the test reference. Font metrics,
style and kerning may differ from the foreign source and are disclosed. Supported
text is left-to-right, at most 128 printable glyphs, with explicit missing-glyph
errors. Profile offsets support round or sharp miter joins; chamfer joins remain
refused. Planar Minkowski uses convex/triangle decomposition and union of actual
pair sums, with a pair budget, rather than substituting a hull of the whole input.
Polyhedron faces are planar, simple and triangulated with original bounded ear
clipping; SCAD winding is reversed into the native convention.

Conversion notices survive in generated code and are exposed through
`getOpenSCADImportWarnings` to GUI, CLI, MCP and insertion provenance. The GUI
shows a brief status and collapsed notes. Source colours/transparency and preview
highlights are omitted explicitly; render-disabled/background geometry is excluded.
Actual kernel resource refusals carry `resource-limit` through feature diagnostics.

The integrated offline library includes the VPS agent's 74 reviewed MIT source
models alongside the existing 39 entries. A corrected scoped-$fn walking-stick
mesh uses a new derivative path; the previous file remains byte-identical for
historical provenance. Archived sources are unchanged and qualification is
separate from admission and runtime collision checks.

## Measured engine expansion — 2026-11-14

The frozen 256-file research sample now yields **137 positive solids**, versus
42 before this pass: 95 newly successful, all 42 previous successes retained.
Remaining outcomes are 74 unsupported, 29 resource-limited, 15 failures and one
15-second process timeout. The final run uses a 15-second per-file deadline;
the baseline used five seconds with no timeouts. A separate five-second replay
on the pre-merge implementation produced 134 positive solids and four timeouts.
These are execution outcomes, not semantic-equivalence or speed claims.

The main remaining blockers include external `use`/`include` dependencies,
comprehensions, `rands`/`search`, matrix/vector operations outside the supported
subset, source/expansion/mesh budgets, and empty or invalid constructions.
Aggregate hashes, transitions and caveats are recorded in
[evidence/import-engine-coverage-2026-11-14.json](evidence/import-engine-coverage-2026-11-14.json).
Original analytic fixtures, MIT JSCAD comparisons and real Jolt hole queries
validate specific operations independently; the corpus itself has no geometry
oracle. No research models are admitted through this measurement.

## Retained arrays, transforms and notice gaps — current continuation

Generated polygon points retain nested range/list generators, filters, let bindings,
indexing and supported reductions. Native derived scalar `const` expressions can
resolve in their consuming loop scope; generated aliases are hidden from editable
parameter controls. Matrix products, affine transforms, profile projection,
clockwise/negative-side revolution, one-target automatic resize and assertions
share the retained native engine. Signed revolution snapshots lower to reflected
positive sweeps for JSCAD; uncertain radial bounds are explicitly diagnosed.

Native geometry loops permit 256 values, with 4,096 expanded nodes and the unchanged
200,000 estimated/evaluated face cap. Scalar AST caching stores syntax only, never
lookup values or host callbacks. Font complexity metadata improves work estimates;
it does not fix font substitution. Extra harmless argument names are disclosed;
known unsupported geometry arguments are still refused.

Notices are now stable records retrievable through `getCodeImportNotices`. The
[gap register](CONVERTER-GAPS.md) covers every notice and its acceptance work.
Numeric lettering now follows executable-tested SCAD formatting, and custom
assertion messages survive parameter edits in both solids and profiles. Original
saved native programs retain their earlier formatting. Random streams, exact
fonts/shaping, materials, string parameters and JSCAD source-backed parameters
remain explicit work rather than being hidden behind successful-solid counts.

Concurrent reviewed-library work adds an explicit unbound `$t=0` notice, scalar
fragment defaults and distinct construction-depth diagnostics. These are merged
with retained comprehensions; fixed-cardinality lists materialize symbolically,
while supported parameter-dependent polygon generators remain live. The animation
notice is tracked separately from mechanical simulation in CONVERTER-GAPS.md.

### Bounded function values and SCON defaults — 2026-11-14

Function literals (`function(x) expression`) can be stored in variables, passed
as arguments and returned by functions. Calling a named function-valued variable
uses the existing bounded function evaluator and a captured lexical environment.
Numeric dimensions can remain symbolic through closure calls. Expression-level
`let` evaluates bindings sequentially; `is_function` distinguishes function values.
Immediate chained calls and parameter-dependent choices between callable values
remain unsupported. Function values never become executable JavaScript or new
runtime geometry kinds. Assertions on unsupported typed returns are refused.

`search` supports a fixed needle list and a fixed list/table, optional constant
match count (zero means all), and an optional constant column. Only matches that
resolve during conversion are accepted; parameter-dependent match membership is
refused. Every comparison consumes the existing evaluation budget. Existing
32-level function/construction depth and source, token and array limits remain.
These semantics were implemented from published language documentation, without
reading the GPL implementation:
[function literals](https://files.openscad.org/documentation/manual/User-Defined_Functions_and_Modules.html),
[search](https://files.openscad.org/documentation/manual/Other_Language_Features.html).

The six unchanged SCON example roots improved from 0/6 to 5/6 strict STL passes.
`ex1`, `ex2`, `ex3`, `ex4` and `tldr` are admitted separately; `ex5` reaches the
unchanged construction-depth limit of 32 and remains excluded. This does not
qualify arbitrary SCON configuration edits, JSON import or unused helpers.


### Generated-list cohort and warned text argument — 2026-11-14

The authored `dinther--pathbuilder/meshbuilder.scad` default now parses its
multi-binding and `each` syntax, then hits the unchanged 16,384-step value-work
limit. It remains excluded. `thehans--FunctionalOpenSCAD/functional.scad` first
requires unsupported `version_num` and also remains excluded. This pass changes
no source, iteration, output-list, depth, token or work limits, and does not claim
that either generated-list demo produces a qualified solid.

The unchanged Angelo `Coin_02.scad` default does pass after accepting the
nonstandard `text(center=...)` argument as a warned ignored argument. Default
left/baseline alignment is retained; `center` is not converted into text alignment.
Its argument assertion checks are retained even though the argument value is not
used. Other unknown text arguments remain refused. The existing bundled Droid
font fallback and font-metric warning still apply. The authored `Sign_03.scad`
remains a strict topology failure. Outcomes and runtime identities are retained in
`library/corpus-audit/editor-screening-cycle20.json`.


### Symbolic choices and shared scalar expressions — 2026-11-14

Arithmetic can retain undefined alternatives from symbolic vector indexing;
string arithmetic stays refused. Type predicates with identical results in all
alternatives resolve without retaining a redundant type branch. `len` of a
non-list/non-string value remains undefined. Assertions on conditional values
and undefined results retain explicit guards through type inspection, arithmetic
and otherwise unused arguments; failing edits remain atomic.

Long scalar formulas can be shared as lazy native `const` aliases. The importer
still refuses an individual generated expression above 1,024 characters and the
native source, token, statement, dependency and work limits still apply. Aliases
do not become editable parameters or eagerly evaluate inactive branches.

The two unchanged A2D defaults measured in `editor-screening-cycle21.json`
improved from 0/2 to 1/2 strict STL passes. `GrillCircle` passes at 3,372 triangles
and 80×80×2mm. `ParametricBoxWithLid` now reaches the unchanged importer work
limit and stays excluded; this transition is not an admission gain. No further
retries of that over-budget default are part of this cohort.

## Scoped local `use` bundles (cycle 23)

`importOpenSCADBundle` resolves both `include` and file-scope `use` only from
explicit, SHA-256-verified in-memory originals. Existing path, aggregate byte/token,
occurrence, cycle and depth guards remain unchanged. `use` imports only direct
module/function declarations. Library assignments remain lazy in an isolated file
scope and do not become caller parameters. Library root geometry and assertions
are retained as original text but never evaluated. Nested `use` stays within the
containing library; textual `include` declarations remain exportable. Caller
`children()` retain their original lexical environment. Ambient loading remains
unsupported. The implementation follows the published
[include/use documentation](https://files.openscad.org/documentation/manual/Include_Statement.html),
without consulting upstream compiler implementation.

The exact archived `Scene_House.scad` and its four dependencies now produce
26.810686449 mm³ of geometry and a 2,284-triangle STL. Direct editor insertion,
serialization and undo/redo pass. Strict STL topology fails: 44 invalid edges and
54 invalid vertex fans, including an edge with four incident faces. The source
remains excluded: **0/1 qualified before, 0/1 after; no new admission**. See
`library/corpus-audit/editor-screening-cycle23.json`. No source repair or limit
change was applied. Seven other ranked `use` roots retain independent blockers
and receive no expected admission credit.

## Reconciled retained evaluator

Typed `const name: unit = expression` and inferred `const name = expression`
are lazy, unit-checked declarations. Constants and named shapes resolve in the
consuming loop scope. Reduction cache keys include bound values, and memoized
function calls distinguish captured closures. Unused numeric domains remain
inactive; shape names, reference cycles and dependency limits are still checked.

Fixed vector-valued comprehensions, mixed literal/generated lists and scalar
sharing preserve parameter dependencies. Expression assertions retain formatted
messages and checks on default/ignored arguments. Root modifiers combined with
assertions are refused until their evaluation ordering is modeled fully.

JSCAD snapshot export lowers signed scale to positive scale plus reflections.
Entirely negative radial profiles and clockwise turns retain placement; profiles
crossing the axis are refused. Source bundles remain bounded, hash-checked,
in-memory dependency sets with lexical `use` and original provenance.

The official 2021.01 executable accepts only text, size and font positionally.
Other text options are named; extra positional arguments are diagnosed and
ignored. Numeric formatting and each-scalar fixtures also have executable probes.

Mixed positional/named call arguments retain source order. Unnamed arguments
count positional slots independently of named ones, and the later assignment
wins when both target the same parameter. Function memoization includes this
order; a guard on an overwritten argument is still checked. Repeated explicit
keyword names remain diagnosed rather than guessed.

Explicit bundles now try a second, deterministic candidate when a relative
`include`/`use` target is absent: the exact same path at the supplied bundle root.
Relative files take precedence. Paths containing `..` remain relative-only;
escaped/absolute/URL paths still fail. Both candidates are restricted to the
hash-verified input files. No filesystem lookup, dependency alias, source rewrite
or library-root geometry execution is introduced. Fallback occurrences record
`resolution: "bundle-root"` in bundle provenance.

This resolves one measured authored default, Angelo `Projects/Scene_City_Street.scad`,
with its five exact Street dependencies: **0/1 → 1/1 strict passes**, 842 triangles,
9.927364671 mm³ of evaluated volume. Offline editor insertion, native code edits,
atomic invalid edits, provenance, serialization and undo/redo pass. The five
shared dependencies are not counted as additional admissions. The `lookup` and
`version_num` cohorts have no confirmed admission-ready default; their existing
refusals are unchanged. See `library/corpus-audit/editor-screening-cycle25.json`.

## Resize and extrusion option semantics

Retained 3D automatic resize supports several target dimensions and all-zero
targets. A new retained `resize2d` operator handles profile resizing before
extrusion/revolution, using the bounds of the evaluated boolean/offset result.
Automatic axes follow the largest requested scale, not the first target.

Boolean option handling now matches executable probes: primitive/extrusion
`center` accepts actual Booleans, scalar numeric `auto` is ignored, and numeric
entries in auto vectors retain their documented nonzero behavior. Explicit
fractional slice counts truncate; nonpositive straight-extrusion counts use one
geometrically equivalent step. Twisted/tapered automatic slicing is not guessed.

Original synthetic probes against the official 2021.01 executable are recorded
in [the resize/extrusion evidence](evidence/resize-extrusion-oracle-2026-11-14.json). New sources use corrected
option lowering; existing saved native programs keep their existing instructions.
JSCAD export of resize is still an explicit gap; SCAD and native round trips,
parameter/history edits and resized Jolt cutouts have regression coverage.

The same frozen 256-file replay yields **166 positive solids** (previously 165):
two newly supported files, 37 unsupported, 33 limited, 18 failed and two timeouts.
One previous positive hit the unchanged 15-second deadline. Its native program is
identical before/after; alternating old/new engine rechecks both pass and time out.
Successful rechecks retain its previous volume, bounds and triangle count. The
other 164 previous positives retain volume and bounds at 1e-6 tolerance. The frozen
result is kept as measured; retries do not replace its timeout with a pass.
73 of the 166 positives still have conversion notices. This is execution coverage,
not upstream fidelity certification. See the [aggregate replay and validation](evidence/import-engine-resize-2026-11-14.json).

## Bounded random import snapshots (cycle 26)

Constant calls with at most 64 samples use bounded imported snapshots, charging
every draw to the existing work budget. Larger lists, retained seeded lists and
parameter-dependent calls keep their native symbolic path and work/expansion
limits (including lazy length queries); they are not frozen into
constant snapshots. Known reversed ranges and fractional/negative counts fail.
Explicit seeds reproduce their own independent streams. Unseeded calls use a
source-derived stream: FNV-1a over exact UTF-8 source initializes an independent
xorshift32 generator; sampled values are resolved into the imported native code.
Conversion warnings and library provenance disclose this policy. These are valid
bounded sample snapshots, not a claim to reproduce OpenSCAD's random sequence or
all possible stochastic outputs. Source declarations and seed arguments are not
rewritten. The original compiler implementation follows the published
[`rands` argument documentation](https://files.openscad.org/documentation/manual/Mathematical_Functions.html);
no upstream generator implementation is used.

Constant nonnegative fractional list/string indices now select their integer
part; negative indices remain undefined. Symbolic indices retain the existing
exact-index matching subset, and booleans/strings are not numeric indices. This
allows the authored Bricks palette sample without weakening colour validation.

One exact authored root, `Asset_SCAD/Bricks.scad`, improves **0/1 → 1/1 strict STL
and editor passes**. Its reproducible snapshot consists of two separate boxes,
24 triangles and 264.357610779 mm³. Both planar dimensions of each box remain
within the authored 5–10 mm range; height 3 mm and second origin [10,0,0] are retained.
See `library/corpus-audit/editor-screening-cycle26.json`.

Cycle 28 adds no converter behavior. Four exact archived JSCAD examples/SCAD
transformation fixtures are newly packaged for offline library insertion using
the existing converters. Their baseline and editor-export STL identities agree.
The attempted Round-Anything filter/sign/format/memoization changes were reverted;
construction/work and other resource limits, random snapshot semantics and all
historical refusals remain unchanged. Admission measurements and distinct
compiler-versus-library outcomes are recorded in
`library/corpus-audit/editor-screening-cycle28.json`.

## Matched-section loft construction and integration

Native `loft` keeps parameter-driven matching XY sections and lowers them to a
bounded watertight polyhedron. JSCAD imports can use explicit `extrudeFromSlices`
callbacks, `slice.fromPoints`, affine slice transforms, translation/scaling matrices
and safe record spread. Concave profiles, intermediate skipped sections and CSG
cuts are supported. Inside-out JSCAD shells are refused. Open shells, changing
vertex counts, tilted sections, section holes and the full authored nuts/bolts
workload remain gaps. See [CAD Script lofts](CODE-MODE.md#matched-section-lofts).

Unseeded snapshot effects now prevent direct/transitive function memoization from
reusing a consumed draw. Pure calls keep the existing cache. Existing live random
parameters and large lazy length queries remain supported; no production work or
source budget was increased.

The final frozen replay remains **166/256**: 37 unsupported, 33 limited, 18 failed,
two timeouts. 165 common positives retain volume/bounds at 1e-6 tolerance. One
prior timeout recovers and another model misses the deadline; its identical native
program/kernel and four matching paired rechecks are recorded without replacing
the timeout. This batch claims new native/JSCAD capabilities, not a frozen SCAD
coverage gain. The [complete aggregate evidence](evidence/import-engine-loft-2026-11-14.json)
records the 787-test full run, 79 final follow-up checks, 14 platform checks, SDK
and Jolt checks, harness deadlines, limitations and iPad build 11 receipt.

## Linked primitives and reductions — 2026-11-14

Numeric `min`/`max` reductions now retain bounded ranges, simple scalar list
comprehensions, filters and joined numeric lists. Empty imported reductions retain
undefined guards; units and lexical loop bindings survive parameter edits.
Boolean and nested-vector extrema are refused rather than silently coerced.

JSCAD elliptical cylinders now retain a compact `ellipticFrustum` constructor,
including point tips. Axis scale/mirror aliases, nested transform target arrays
and short scale vectors are covered against the independent MIT JSCAD runtime.
Line ends, partial angular intervals and nested/vector extrema remain gaps.
Cube recipes and four editable screw families are available through GUI and
model source/MCP; their contracts are in [the model documentation](PARAMETRIC-MODEL.md#cube-and-fastener-recipes).

The frozen replay produced **167/256** solids: 37 unsupported, 34 limited,
17 failed and one timeout. All 166 prior positives retain volume and bounds at
1e-6 tolerance. The extra positive was a previous timeout, so this is not evidence
of a new semantic coverage gain. One extrema failure advances to the construction
budget. No production limit was raised and no research model was shipped.
[Aggregate evidence](evidence/import-engine-cube-extrema-2026-11-14.json) records
820 full-suite passes plus 29 overlapping final checks, 16 desktop/iPad browser
checks, real Jolt recess/bore tests, the 1,358-message German audit, and offline
installation/execution of all six SDK packages. GitHub Actions remain disabled.

## Curved solids and nested reductions

JSCAD `torus`, `ellipsoid` without custom axes, and `roundedCylinder` now lower to
compact native constructors. Supported torus options include tube/ring resolution,
tube rotation, sweep and start angle. Independent installed MIT JSCAD comparisons
cover volumes and bounds, partial rings, off-centre parts and coarse/odd segment
counts. The reference rounded-cylinder zero-rounding branch uses a 32-segment
straight cylinder even when another segment count was supplied; import retains
that observed behavior. Native zero-rounding uses its explicit segment argument.

OpenSCAD numeric extrema now support nested scalar comprehensions, `each` lists,
filters and joined lists, retaining parameter changes and guarded empty results.
Vector/lexicographic extrema remain refused. Original probes against the official
2021.01 executable confirm nested/filter/empty/each/negative results. Module
invocation no longer adds an emitted-shape depth level by itself; a separate
32-call module-recursion bound and the existing 32-level construction/compiler
bounds remain enforced. This avoids charging a macro dispatch as a shape.

A new real-Jolt regression exposed a ray-query crack on axis-aligned seams between
rounded-part collision hulls. Each hull is now conditioned to unit size per axis
before Jolt construction, preserving shared axis-aligned bounds more precisely
when converting back to SI units. Rays on the former seam, away from it, and
through the actual torus opening are checked. This does not certify arbitrary
oblique seams or full mechanism/thread-contact behavior.

The unchanged, archived CC0 `smooth-prim` demo previously stopped at the module
construction-depth guard. It now compiles and produces a strictly checked,
closed positive-volume STL: 5,220 triangles, 31,972.73095 mm³, bounds
[-22,-72,0]–[100,22,18]. The historical cycle-16 refusal report is retained;
`tests/model-library-fragment-screening.test.ts` distinguishes it from current
execution. This is a qualified candidate, not an implicit gallery admission.

Final frozen replay: **167/256** successful solids, all 167 prior successes
matching volume and bounds at 1e-6 tolerance. There are 37 unsupported results,
32 resource limits, 19 failures and one timeout. Two former depth refusals advance
to later diagnostics; neither counts as a new conversion. One exposed gap is a
parenthesized generator expression accepted by the official executable, which our
parser currently misclassifies as invalid source. It is recorded for the next
parser pass rather than dismissed as a malformed author file.

[Aggregate evidence](evidence/import-engine-curved-2026-11-14.json) records the
844 passing tests, one optional skip, 28 desktop/iPad browser checks, offline SDK
execution, independent geometry probes and the 56 rigid-preview preset passes
plus one reference exclusion. No research geometry is shipped.

## Grouped generators and angular tapers — 2026-11-15

OpenSCAD grouped generator bodies now retain nested `for`, `if`, `each` and
`let` scopes, including comma-continuation positions. The grammar distinguishes
these from ordinary parenthesized arithmetic and from extra wrapping rejected
by the official executable. Original conformance probes cover order, filtering,
scoping, empty inputs and later numeric parameter edits. No source is repaired.

JSCAD `cylinderElliptic` now accepts start/end angles, including wrapped intervals,
full turns at equal endpoints and point tips. Explicit triangle diagonals preserve
the twisted radial cut faces when the two ellipses have different proportions.
Independent MIT JSCAD measurements and export/reimport checks cover the supported
subset. Zero-side angular intervals, line ends and fractional tessellation remain
refused. Existing full-turn native calls keep their historical sampling order.

Physics is a separate gate: the quarter-taper/bore fixture at 24 segments passes
qualification and Jolt void/material rays. At 32 segments it remains refused at
2.87% volume disagreement. Both outcomes are regression tests; no error threshold
or hull budget is increased. Partition/CSG robustness remains a tracked gap.

JSCAD snapshots retain the interval count computed from source radians explicitly.
An 84-case boundary matrix covers three resolutions, four start angles and seven
turn fractions; this prevents a radians-to-degrees rounding step from dropping a
sector interval. The native constructor also exposes an optional explicit angular
interval count while keeping density-based refinement available to native models.

The final frozen replay improves **167 → 168/256** successful solids. All 167
previous positives retain volume and bounds at 1e-6 tolerance. One previous parser
failure now converts; the remaining results are 37 unsupported, 32 limited,
18 failed and one timeout. Existing randomness and other fidelity notices remain
visible; no research source or generated research model is shipped.

[Aggregate evidence](evidence/import-engine-groups-sectors-2026-11-15.json) records
865 full-suite passes (one optional skip), 19 overlapping final localization
checks, 32 desktop/iPad browser checks, offline SDK execution, the nine original
OpenSCAD grammar probes, and the independent angular-tessellation matrix.

## kernelCAD `.kcad.ts` models (2026-11-24)

What converts and what does not, with counts: [KERNELCAD-COVERAGE.md](KERNELCAD-COVERAGE.md).

`importKernelCAD(javascript, overrides)` in `@brickwright/cad-core` is an original
bounded interpreter (Acorn parse, nothing executed) for a subset of the
[kernelCAD](https://github.com/w1ne/kernelCAD-web) model API. It returns an
evaluated snapshot: one CAD Script program per assembly part, with the part's
colour. `scripts/convert-kcad.mjs <file|dir> [--out dir] [--report r.json]
[--evaluate]` strips TypeScript annotations with the TypeScript compiler (a
development dependency) and converts files or whole catalog folders.

Licence policy since 2026-12-14: the licence in `meta()` (kernelCAD's default CC-BY-4.0 when it names
none) is kept with the parts, see [LICENCES.md](LICENCES.md). Until then only CC0-1.0 and MIT were accepted. The
generated `.cad` files record the source path, SHA-256 and licence.

Supported: `box` (corner-anchored unless centred; a negative size spans [size, 0] as in
OCCT), `cylinder` (base at z = 0), `sphere`, `torus`, `extrudePolygon/Rect/Circle`,
`extrudeRoundedRect` (with `axis` `x`/`y`/`z`; the radius is clamped below half the shorter
side as upstream), `filletPolygon`, `path()` with `moveTo/lineTo/threePointsArc/circle/close`,
sketch `extrude/revolve/loft` (XY planes, `spacing`, `ruled`), shape
`translate/rotate/rotateX/Y/Z/alongAxis/scale/mirror/color/union/subtract/intersect`,
`await shape.boundingBox({ exact: true })`, `assembly().part()/model()`,
`param/params/presets/meta`, and the JavaScript used by helper functions (closures, loops,
`switch`, template strings, array/Map/string methods, `Object.entries`, `in`,
regular-expression `.test`). kernelCAD's `mirror` keeps the source and its reflection, as
upstream does. `mate` (at pose 0, the as-built pose), `place` and `connector` are reported and
skipped; a mate at another pose is refused. Exact-B-rep operations (fillet, chamfer, shell)
are refused with their names; holes, helix sweeps and lofts whose sections have different point
counts are converted since 2026-12-10 (see [On the fly and the whole catalog](#on-the-fly-and-the-whole-catalog-2026-12-10)).

Circular primitives keep the source format's meaning. `cylinder(h, r, n)` ignores *n*
(kernelCAD's cylinder is always exact) and becomes CAD Script's `cylinder(r, h)`, whose
default 48 segments are a faceting hint: Manifold builds a 48-gon, the exact lowering a true
cylinder. `torus(R, r)` is an exact torus; `torus(R, r, n)` facets only the tube, so it becomes
`revolve(polygon2d(n-gon), 360)`: an *n*-gon tube revolved exactly. `path().circle(cx, cy, r)`
without a count stays a `circle2d`; with a count it is the *n*-gon polygon kernelCAD draws.
`threePointsArc` arcs are still converted to polygons (16 segments per half turn).
`boundingBox({ exact: true })` is evaluated at conversion time from support functions of the
converted part (exact for true circles, cylinders, spheres, revolutions, transforms, unions and
hulls); a side that a cut or intersection could change is refused only if the script reads it,
and resolves in `Math.min/max` when another operand is certainly beyond it (the catalog's
"rest the lowest part on the floor" idiom).

Measured on all 2,402 catalog models at kernel-lab `d09cda7f6` (all declare CC0-1.0, 2026-11-25):
2,352 converted completely and 19 partially (a part over CAD Script limits, a
self-intersecting extrusion profile or an unordered loft); 25 use unsupported features (top:
lofts with different section point counts 12, holes 4, `helix` 3, `boundingBox` of a part
over the CAD Script limits 3) and 6 fail (catalog helper names the converter does not know).
That is 98.7 % (97.9 % completely), up from 93.6 % (2,230 + 19) at kernel-lab `964fa6c`
before the fixes. Converted reference parts match their analytic volumes to about 3e-3 with
Manifold (48 segments) and exactly with the exact kernel
(`tests/kcad-import.test.ts`, `tests/kcad-semantics.test.ts`).

Cross-check with Manifold, the exact kernel (0.1.1) and the lab's native SMLib build on all
2,402 models (2026-11-25, Phase 4,
[experiments/catalog-crosscheck](../experiments/catalog-crosscheck/README.md)): where both
kernels build a converted part they agree (69,307 of 69,363; the rest are Manifold float32
numerics and touching faces), and every model whose parts all build is within 1.0 % of the exact volume (faceting
of 48 segments). Against the native build of the original source, 2,215 models agree to 1e-6;
the 137 that do not are conversion errors, all in models with lofts: CAD Script's `loft` triangulates the
side quads between sections turned against each other where kernelCAD builds a ruled surface
(129 models, up to 8.7 %), smooth lofts are converted as ruled (5 models, up to 31 %), and 3 are left at
≤ 6.5e-6.

**Ruled lofts (2026-11-26).** The converter writes programs with a `loft` in CAD Script
revision 2, whose lofts are ruled surfaces like kernelCAD's
([CODE-MODE.md](CODE-MODE.md#language-revisions)); parts without a loft stay revision 1. Rerun on
exact kernel 0.1.3 against the lab's refreshed native volumes (lab `5ea9d18f3`): 2,347 models
agree in all three builds (was 2,214 with the same programs triangulated); the 5 converter
errors left are the smooth lofts, `nature/tumbleweed` builds and agrees, and the exact area equals
the native area to 1e-6 wherever the volumes agree. The 8 models the lab now refuses for
self-crossing outlines are skipped part by part here (reported as partial).

**Smooth lofts (2026-11-26).** kernelCAD lofts through more than two sections without
`ruled: true` are smooth; the converter now writes them as CAD Script `smoothLoft`
([CODE-MODE.md](CODE-MODE.md#smooth-lofts)), the same surface SMLib builds, instead of ruled lofts
with a warning. Against lab `587e964cd` (native 2,402 of 2,402): 2,358 models agree in all three
builds; the smooth-loft wind turbines agree with native to 1e-9; the 2 converter errors left are
ruled lofts that the lab's native build joins at the wrong vertices (see
[the cross-check](../experiments/catalog-crosscheck/README.md#results-smooth-lofts-exact-kernel-013-2026-11-26-second-run)).
`for (let …)` closures now get a fresh loop binding per iteration, as in JavaScript.

**Loft pairing (2026-11-27).** The source format's loft pairs sections as OpenCASCADE's
ThruSections does (each section re-started at the vertex and direction closest to the previous
one), so the converter writes every loft and smooth loft with `{pairing: "closest"}`
([CODE-MODE.md](CODE-MODE.md#loft-pairing); document version 46). Sections whose pairing is a tie
that rounding to 1e-6 mm would decide differently are written with every digit. Against lab
`4bd3ee9c9`: 2,360 models agree in all three builds and no converted model is a converter error
([the cross-check](../experiments/catalog-crosscheck/README.md#results-loft-pairing-closest-2026-11-27-second-run-on-019)).

### On the fly and the whole catalog (2026-12-10)

**Import in the editor, CLI and MCP.** File → Import kernelCAD script… (command `import-kcad`, also in
the macOS menus) reads a `.kcad.ts` or `.kcad.js` file of at most 64 KiB and inserts its parts as
coloured, editable code bodies in one undoable step. `crispcad import <project.bcad> <model.kcad.ts>`
and the MCP tool `cad_import_kcad` do the same after checking that every part builds a solid;
`cad_convert_code` accepts inputFormat `kcad` read-only ([MCP.md](MCP.md)). Each program starts with a comment naming
the file, its SHA-256, the licence and any parameter values. A licence that asks for credit also becomes a
provenance record of the parts (document version 56, [LICENCES.md](LICENCES.md)), so exports carry it. Catalog models inserted from the model library carry
a full provenance record ([MODEL-LIBRARY.md](MODEL-LIBRARY.md#kernel-lab-catalog)).

**Fillets, chamfers and shells (2026-12-14).** A part whose script uses one becomes a small tree instead of one
program: code bodies, `exact-feature` nodes on them (document version 44, with stable edge references) and
`boolean`, `mirror` and transform nodes for what the script does afterwards (`packages/core/src/kcad-features.ts`). The
converter writes a placeholder where a feature's result goes; the host's exact kernel then names the faces and edges
of the source, the script's selection is answered on them with kernelCAD's rules (positions within 1 mm, directions within
10°, an edge's middle and direction are its chord's), and the display mesh is computed. What cannot be
named or matched with certainty is refused with its line. Other parts are converted exactly as before, and the
kernel is only asked (in the browser: loaded) when a script needs it. `cad_convert_code` returns programs, so it
still refuses these scripts. Coverage and the comparison with kernelCAD:
[KERNELCAD-COVERAGE.md](KERNELCAD-COVERAGE.md).

**Type stripping without the TypeScript compiler.** `stripKcadTypes` (`packages/core/src/kcad-strip-types.ts`)
is a bounded tokenizer that blanks TypeScript syntax with spaces, so line and column numbers of
errors stay those of the file: `type` aliases, `interface` declarations, annotations on every
declarator of a `let/const/var` list and on parameters (with `?` and defaults), return types, `as`,
`as const`, `satisfies`, non-null `!`, and type arguments of calls, `new` and generic functions.
Anything else that is not JavaScript fails with the parser's error. It is 7.1 KB minified
(2.5 KB gzipped); the TypeScript compiler it replaces in the browser is about 9 MB. On all 2,402
catalog files at lab `c61e505eb` (and the 15 changed at `13c378e8d`) the conversion after `stripKcadTypes` equals the conversion after
the TypeScript compiler (parts, parameters and skipped parts) for 2,402 of 2,402. With the converter
(13.6 KB gzipped) and the file import (1 KB), import on the fly adds about 17 KB gzipped to the
editor; Acorn was already in it. `scripts/convert-kcad.mjs`
and the catalog build keep the compiler (development dependency).

**Closing the gaps.** Since the 2026-11-25 measurement the converter also handles:

- `Shape.hole(face, {u, v, diameter, depth})` and `holes(face, {positions, diameter, depth})`
  (`depth` a number or `'through'`) on boxes and cylinders and their translations, cut from 1 mm
  outside the entry face;
- `prismSide`, `prismSideY`, `prismFront`, `prismPlan`; a mutable `path()` whose second `moveTo`
  starts an inner loop; `Array(n)`, `void`, number methods of parameters, `toFixed`;
- union and subtract chains written as one flat call (exactly equivalent), so long chains stay
  under the nesting limit of 32;
- lofts whose sections have different point counts, matched by the polar rule of OpenCASCADE's
  ThruSections (`packages/core/src/kcad-compatible-sections.ts`, ported from the lab, MIT), and
  lofts on YZ and XZ planes;
- ruled lofts whose sections are not stacked in one direction (a lathed rim that turns back) or that
  end in `startPoint`/`endPoint`: written as the ruled surface's `polyhedron`, the same faces the
  loft would have (twisted quads split around their mean point);
- `helix()` rails swept with `{spine: 'helix'}`: a `transverse` section is a twisted
  `extrudeProfile` (360 slices a turn), an `axial` one the swept polyhedron (24 steps a turn, in
  pieces within the polyhedron limits);
- outlines that touch themselves (a vertex on another edge or visited twice: keyhole bands, spikes
  back along an edge): split into simple loops at the touching points, which enclose the same
  region; CAD Script refuses touching outlines, OpenCASCADE builds them;
- outlines over 256 points: written as `polygonGenerated2d(pointConcat(...))` (up to 4,096 points).

Measured at lab `c61e505eb` (2,402 models, all CC0) and again for the 15 models changed at `13c378e8d`
and the one changed at `c847a2212`, the commit the library bundles: all 2,402 convert completely (before these
changes, on the lab's working tree that day: 2,351 completely, 12 partially, 27 unsupported, 12
failed), and all 71,112 parts build
solid bodies with Manifold. Against the lab's native OpenCASCADE volumes (lab `5a182bfc1`) every model is within
1.0 % (2,399 within 1 %, 1,877 within 0.1 %, 1,027 within 1e-6); the largest differences are
spheres faceted at 48 segments. Nothing in the catalog is left that CAD Script cannot express; what
the converter still refuses is outside the catalog: exact-B-rep operations (fillet, chamfer,
shell), sweeps along rails other than an exact Z helix, smooth lofts with point ends or unordered
sections, and axial helix sweeps of profiles with holes.
