# CrispCAD

A local 3D solid editor for designing parts, editing dimensions and building
models, optionally with code. Run it in a browser or as a native macOS/iPad app, or embed the
same editor and document model in another application.

**Status:** an early working CAD workbench. Geometry uses a mesh-solid kernel
(Manifold); an exact B-rep backend (SMLib) is in qualification and full
constrained sketches remain roadmap work. See the
[convergence roadmap](docs/CRISPCAD-CONVERGENCE.md).

CrispCAD is used in our **Brickwright** App. See the `@brickwright/cad-*` packages;
[BrickWright](docs/INTEGRATION.md).

![CrispCAD workbench](docs/images/workbench.png)

## Modeling

- Searchable shapes with an optional right-hand dock or screen-fitting dialog. Drag shapes onto highlighted
  faces, or tap a shape and then a surface on tablets. Placement previews snap,
  orient to faces and commit as one undoable edit. Existing shapes also snap onto
  highlighted faces while dragging; the magnet or `C` disables this behavior.
- [Retained design dimensions](docs/RETAINED-SHAPES.md) for twelve everyday shape
  families, including linked tube/washer walls and bores, rounded boxes, capsules,
  tapered solids, polygonal prisms and torus rings. Counterbores, countersinks,
  ports, bosses and ribs also retain bore, clearance, angle and support dimensions.
  [Curved shapes and vessels](docs/CURVED-SHAPES.md) retain their profiles, walls,
  floors and seats. [Transitions and sliding profiles](docs/RETAINED-TRANSITIONS.md)
  add editable tube bends, rectangular ducts and dovetail face clearance.
- [LDraw](docs/LDRAW.md): import models (`.ldr`, `.mpd`, `.dat`), insert library parts by number as
  references for fit checks, export bodies as `.dat` parts. CC BY credits stay with the bodies.
- Editable screw/thread generators with seven conventional point styles, including
  cup, dog and tapered ends, plus headless and wood-screw presets.
  [Optional thread redesign](docs/SCREW-REDESIGN.md) after resizing keeps pitch
  or accepts a new pitch/turn count as one undoable rebuild.
- Lettering and name tags with rounded corners, bundled fonts and text that stays
  editable in Properties.
- Solid/Hole cutters and rectangle selection, with retained union, subtraction and
  intersection inputs. Edit source dimensions after
  combining parts, and drive dimensions or transforms with named, unit-aware formulas.
- Rectangle/circle sketches and retained extrusions on principal planes, with a
  visual draft preview and dimension handles.
- Move and rotate through handles or numbers. Resize directly from selection
  corners/sides with live editable millimetre dimensions, grid increments and
  opposite-side anchoring. Proportion/centre toggles and Fine support touch use.
- A numbered workplane with visible spacing linked to snapping or set independently,
  selection outlines, model browser, view cube and
  perspective/orthographic views. New shapes start on the workplane.
- Adjustable metric/inch rulers and saved right-pane order/size preferences.
- English and German interfaces, view colours, desktop menus, clipboard operations,
  project search and an About dialog with build details and offline licence texts.

See [parameters](docs/PARAMETERS.md), [code mode](docs/CODE-MODE.md) and the
[plan](docs/PLAN.md) and [history](docs/HISTORY.md) for examples and current boundaries.
See [surface dragging](docs/SURFACE-DRAGGING.md) for snapping and precision controls.
The [shape-quality audit](docs/SHAPE-AND-UX-QUALITY.md) records geometry checks
and the remaining shape-specific parameter gaps.

## Code and source interchange

**Code an object** provides a code editor for CAD Script, OpenSCAD, JSCAD and
kernelCAD, with parameter fields, a live preview and 34 original examples. Preview does not change the project or its history.
**File → Model source** links coding and manual modeling: GUI edits patch retained
source, and an accepted source edit becomes one undo/history step. The dock stays
open beside the canvas, preserves comments and can merge independent GUI changes
into a pending draft. Generated parts expose their recipes instead of construction
clutter. See [the shared source workflow](docs/UNIFIED-DESIGN-SOURCE.md).

The same modeling compiler is available through the core SDK and a headless MCP server.

The offline model library includes 194 models with previews and retained
licence/provenance information, including CC0 geometric fixtures.

Bounded converters import supported OpenSCAD/JSCAD source, including lexical
modules, child geometry, profile text/offsets and bounded Minkowski operations and export native CAD
Script or evaluated OpenSCAD/JSCAD snapshots. Unsupported constructs produce
explicit diagnostics. Supported OpenSCAD modules, functions and local formulas
retain their scalar parameter dependencies. Importing source is not a promise of complete language
compatibility or preserved foreign parametric behavior.

```sh
npm run convert:code -- part.scad --to jscad --out part.jscad
npm run convert:code -- gear.js --to bcad --parameters '{"numTeeth":20}' --out gear.bcad
```

The `.bcad` converter output preserves separate outputs and flat colours where
available. File conversions also retain original source and conversion details in
a sidecar. See [coverage and converter APIs](docs/CODE-CONVERTERS.md) and
[MCP setup](docs/MCP.md).

## Projects and model library

Projects autosave locally. Editable `.bcad` files contain the model and its complete
saved iteration history. Restoring an older iteration preserves later work.
Projects supports multi-file import and per-project export, duplication, rename
and recoverable removal through Trash. Importing a backup creates a separate
project; exporting includes every saved iteration.
On macOS, Settings selects the project-library folder. Stored iterations are
separate from the bounded editing undo stack; portable history archives currently
have a 64 MiB limit.

Import STL meshes and export STL or 3MF for printing. Mesh exports do not contain
the editable feature graph. 3MF currently exports geometry without materials.
Model-derived exports retain the applicable attribution/provenance sidecars.

**Exact STEP export and exact measures (opt-in).** `export step` (also the export
dialog's **STEP · exact B-rep** option, MCP `cad_export_step` and `crispcad step`) and
`measure exact` rebuild bodies on an exact B-rep kernel (SMLib, from the
[CrispCAD kernel lab](https://github.com/CrispStrobe/crispcad-kernel-lab), MIT + Apache-2.0).
Manifold stays the default kernel; the exact kernel (9.4 MB WebAssembly) loads only on first
use. Bodies without an exact construction, such as imported meshes, are reported by name
instead of being written as triangles. See [terminal commands](docs/TERMINAL-WORKSPACE.md#exact-kernel-commands).

**Exact fillet, chamfer and shell (opt-in).** `fillet`, `chamfer` and `shell` (terminal,
MCP `cad_run_commands` and `crispcad run`; in the editor **Round edges**, **Bevel edges** and **Hollow**
with an arrow and a number in the view, [how](docs/UX-MODELLING-TOOLS.md)) round or bevel every edge, the edges of one face or chosen edges (tapped
on the model, or `edges` then `fillet <r> <body> edges 3 7`; stable references that survive upstream
edits, document version 44), or hollow a body with open
faces, on the same exact kernel. The result is stored with its exact tessellation, so display,
physics and printing keep using Manifold; STEP and exact measures rebuild it exactly. After an
upstream edit the editor recomputes it as one attributed Undo step; `recompute exact` does it
on request. Projects with exact features are document version 41; others keep their version.
`draft` (**Tilt faces**) tilts faces for moulding, and shells can grow outward (document version 60).
`sheetmetal` makes sheet metal: plates, flanges, bends, cut-outs, and the flat pattern with bend table and DXF (document version 61;
in the editor, by command, MCP and CLI, [how](docs/TERMINAL-WORKSPACE.md#sheet-metal)).
**Sketch here** puts a sketch on a flat face and extrudes it outward or cuts it in, to a depth or through; the sketch follows
the face when the body changes (document version 62; in the editor, by `face-sketch`, MCP and CLI, [how](docs/TERMINAL-WORKSPACE.md#sketches-on-a-face)).
`surface` makes sheets through points, between or along curves and edges, or filling a loop, and solids of them: thickened, joined
until closed, or used to cut a body (document version 63; [how](docs/TERMINAL-WORKSPACE.md#surfaces)). A sheet is never printed as a solid.
See [exact fillet, chamfer and shell](docs/TERMINAL-WORKSPACE.md#exact-fillet-chamfer-and-shell).

**Ruled lofts.** CAD Script's `loft` builds ruled side surfaces between sections turned against
each other, as kernelCAD and the exact kernel do (language revision 2). Saved programs keep
their triangulated lofts until **Upgrade lofts to ruled surfaces** (one Undo step); projects
with ruled lofts are document version 42. See [language revisions](docs/CODE-MODE.md#language-revisions).
`smoothLoft` builds the smooth (cubic) surface through three or more sections, as kernelCAD's
default loft and the exact kernel do; projects that use it are document version 43. See
[smooth lofts](docs/CODE-MODE.md#smooth-lofts).

The reviewed model library keeps original sources, hashes, licence evidence,
unit assumptions and qualification records. Browsing does not qualify a model;
source conversion, mesh screening and collision qualification are separate steps.
Research datasets are handled outside the application catalogue.

```sh
npm run verify:code-corpus
node scripts/check-code-corpus.mjs --library library --report /tmp/library-conversions.json
```

See [library documentation](library/README.md), [provenance](docs/MODEL-ATTRIBUTION.md)
and [source-research tools](docs/SOURCE-RESEARCH.md).

## Printable Scout TT rover

![Scout TT rover and the original PLA electronics carrier](docs/images/scout-tt-electronics-carrier.png)

**Shapes → Robots** includes the Scout TT rover, its PLA print layout, a
five-socket shaft fit gauge and a bolted electronics carrier. The assembly combines two existing Adafruit 3777
TT motor models with twelve original PLA parts and stable **A / left** and
**B / right** joint ports for the shared CAD controls in BrickWright.

Open the [assembled BCAD model](examples/scout-tt-rover/scout-tt-rover.bcad),
download the [PLA build kit](examples/scout-tt-rover/scout-tt-rover-kit.zip), or
load the [runnable Lite project](examples/scout-tt-rover/lite/tt-rover.sb3).
The [Lite example instructions](examples/scout-tt-rover/lite/README.md) explain
how to enable CAD, run the program and verify its embedded source.

The [build guide](docs/PRINTABLE-TT-ROVER.md) covers the concrete dimensions,
print quantities and orientations, hardware BOM, fit checks, assembly, wiring
plan and control example. The physical prototype remains unprinted and untested;
the Lite connection controls CAD simulation, and a physical Adafruit transport
requires separate controller firmware.

```sh
npm run robot:generate
npm run robot:check
```

These local commands create and reproduce `examples/scout-tt-rover/`, including
editable BCAD projects, eight unique screened STLs, CAD Script sources, a manifest,
notices and `scout-tt-rover-kit.zip`. Print the original PLA parts using their listed
quantities; the assembled file also contains purchased-component geometry.
The original carrier provides through-bolt mounting patterns for the pinned
Feather RP2040 Rev B and DRV8833 board revisions, six insulating bosses and
flush deck fasteners. The guide records their source dimensions and assembly order.

## Navigation

Default controls over the modeling canvas:

| Action | Control |
| --- | --- |
| Zoom | Trackpad pinch, wheel/two-finger scroll, or `+` / `−` |
| Pan | `Shift`-scroll, middle drag, `Shift`-right drag, or `Space`-left drag |
| Orbit | Right drag, empty-space drag, or `Alt`-scroll |
| Frame selection | `F` |
| Frame all | `Shift`-`F` or `Home` |
| Select / move / rotate / scale | `V` / `W` / `E` / `R` |
| Proportional resize / resize about centre | `Shift` / `Alt` (`Option`) while resizing |
| Fine control | `Shift` for move/rotate; `Ctrl`/`Command` for resize; or Fine toggle |
| Cancel drag / return to selection | `Esc` / `Esc` again |

Settings → Modeling view → Resize controls keeps the **Classic axis gizmo**
available alongside the default **Dimension handles**. The classic option retains
scale-factor snapping and optional XYZ factor annotations. This view preference
persists without creating a model iteration.

Settings offers alternate camera mappings. Use the view cube for principal views.
Touch uses two fingers to zoom and pan. View changes do not create model iterations.

## Run locally

Requires Node **22.18+** and npm.

```sh
npm ci
npm run build
npm run preview
```

Open http://127.0.0.1:4317/. For development, run `npm run dev`; after changing a
workspace package, rebuild it with `npm run build:packages`, or run `npx tsc -b --watch`.
The production browser app can work offline after its service worker installs.

### Native hosts

macOS requires Xcode command-line tools:

```sh
npm run mac:build
npm run mac:run
```

The installer gracefully refreshes `~/Applications/CrispCAD.app` and retains
project data. See [macOS](docs/MACOS.md) and [iPad](docs/IPAD.md) for native build,
verification, pairing and signing instructions.

## Reusable packages

| Package | Responsibility |
| --- | --- |
| `@brickwright/cad-core` | Versioned documents, parameters, source conversion, commands and undo |
| `@brickwright/cad-geometry` | Headless solid evaluation, mesh import/export and library insertion |
| `@brickwright/cad-exact` | Optional exact B-rep backend (lazy): STEP export, exact measures and exact fillet/chamfer/shell display meshes on `@crispcad/exact-kernel` |
| `@brickwright/cad-editor` | Embeddable editor, renderer and geometry worker |
| `@brickwright/cad-history` | Append-only revisions, ancestry and portable archives |
| `@brickwright/cad-physics` | Qualified collision shapes, mass/inertia and headless Jolt simulation |
| `@brickwright/cad-brickwright` | Host project sidecar, coordinates and part-mesh integration |

Hosts inject file access and persistence. Editor instances own their mount targets
and dispose their resources independently. The shared Simulate panel provides
Jolt rigid-body experiments, motors, connectors, traces and recorded replay in
both the standalone app and Brickwright. Simulation poses stay outside model
history. See
[integration](docs/INTEGRATION.md), [physics](docs/PHYSICS.md) and
[contributing](CONTRIBUTING.md).

## Verification

```sh
npm run check
npm run verify:packages
```

Browser tests use Playwright Chromium and WebKit (`npx playwright install chromium webkit`).
Verification runs locally; GitHub Actions stays disabled until the owner
enables it. See [local checks](docs/CI.md).

## Licensing and data

Original code is [BSD-3-Clause](LICENSE). Runtime components include Three.js (MIT),
Manifold (Apache-2.0), Acorn (MIT), the optional Brickwright Jolt fork (MIT) and the
optional exact kernel `@crispcad/exact-kernel` (MIT AND Apache-2.0: SMLib/USD BRep, smlibwasm).
[Third-party notices](THIRD-PARTY-NOTICES.md) identify the bundled components.
Model content has its own per-asset grants and attribution requirements.

## Trademarks

LEGO® and Technic are trademarks of the LEGO Group, which does not sponsor, authorize or endorse this project.
CrispCAD names them only to say what its LEGO®-compatible parts, printer fits and LDraw import work with; its own
features are called brick studs, brick sockets and brick pin holes. LDraw™ is a trademark of the Estate of James
Jessiman. Other names are trademarks of their owners.

Models stay on your device unless you export or share them. Keep portable backups:
local autosave is not an off-device backup.

The shape browser includes a Cube with a single linked edge length, alongside the
independently sized Box. Hex-head, socket-head, countersunk and pan-head screw
presets retain editable head/drive geometry, thread diameter, pitch, depth,
handedness and flank angle. Existing saved screw definitions are preserved.
