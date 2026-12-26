# CrispCAD

A local 3D solid editor for designing parts, editing dimensions and building
models, optionally with code. Run it in a browser or as a native macOS/iPad app, or embed the
same editor and document model in another application.

**[Open CrispCAD in the browser](https://crispstrobe.github.io/CrispCAD/)** · [Download for macOS](https://github.com/CrispStrobe/CrispCAD/releases/latest) · [User guide](docs/guide/INDEX.md)

| Platform | How |
| --- | --- |
| Browser (Windows, Linux, macOS, ChromeOS) | The [web app](https://crispstrobe.github.io/CrispCAD/). Works offline after the first visit and can be installed as an app. |
| macOS 14 or later, Apple silicon and Intel | The disk image of the [latest release](https://github.com/CrispStrobe/CrispCAD/releases/latest) |
| iPad | TestFlight, by invitation |
| Terminal and AI agents | [Command line](docs/TERMINAL-WORKSPACE.md) and [MCP server](docs/MCP.md), from a checkout |
| Your own application | The [packages](#reusable-packages), also attached to each release |

Models stay on your device: there is no account and no server.

CrispCAD is also the CAD editor of our **CrispWright** app ([integration](docs/INTEGRATION.md)).

![CrispCAD workbench](docs/images/workbench.png)

## Modeling

- **Shapes** to drag onto the workplane or onto faces, with their dimensions kept: boxes, tubes, vessels, screws and threads, standard
  holes, springs, gears, text ([dimensions](docs/RETAINED-SHAPES.md), [curved shapes](docs/CURVED-SHAPES.md)).
- **Sketches** with sizes and rules, on planes, on flat and on curved faces, that snap to other bodies and follow the edges they were taken from;
  extrude, cut, revolve, loft and rib ([sketcher](docs/SKETCHER.md)).
- **Curves in space**, laid onto a body, where two bodies meet, or along the edges of a body, with pipes and outlines swept along them.
- **Exact features**: round, bevel and hollow; tilt, push, pull, split, dome, replace and remove faces; move finished holes and pockets, by
  tapping edges and faces and pulling an arrow ([tools](docs/UX-MODELLING-TOOLS.md)). They follow when an earlier step changes.
- **Surfaces and sheet metal**: sheets through points, curves and edges, thickened or joined to solids; flanges, bends, hems and flat patterns.
- **Combine**, mirror, repeat and split bodies; the parts stay editable. Sizes and positions take formulas with named
  [parameters](docs/PARAMETERS.md), and earlier steps can be [changed or moved](docs/CHANGE-EARLIER-STEP.md).
- **Assemblies**: mates, linked copies, configurations, exploded views, interference checks, parts lists and a [simulation](docs/PHYSICS.md) with motors.
- **Drawings** with views from exact edges, dimensions, tolerances and a hole table, as PDF, SVG, DXF or DWG.
- **3D printing**: printability check, printer profiles and fits, joints for printed parts, splitting to fit the bed, filament and time,
  and sending to Bambu Lab printers on the local network from the Mac and iPad apps and the command line, not yet tried on a real printer ([printing](docs/PRINTING.md)).
- **Files**: STEP, IGES, FreeCAD, STL, 3MF, KiCad boards, [LDraw](docs/LDRAW.md), OpenSCAD and JSCAD. Exports carry the credits of the models in them.
- In English and German, with mouse, trackpad, touch and Pencil.

Everything can also be done by [command](docs/TERMINAL-WORKSPACE.md), from [CAD Script](docs/CODE-MODE.md) and over [MCP](docs/MCP.md). What is
being worked on is in the [plan](docs/PLAN.md), what was finished in the [history](docs/HISTORY.md).

**Two kernels.** Manifold makes the meshes that are shown, printed and simulated. An exact B-rep kernel (SMLib, from the
[CrispCAD kernel lab](https://github.com/CrispStrobe/crispcad-kernel-lab), MIT and Apache-2.0) does roundings, faces, surfaces, STEP and exact
measures. It loads on first use. What it cannot build is said by name and never replaced by an approximation.

## Code and source interchange

**Code an object** provides a code editor for CAD Script, OpenSCAD, JSCAD and
kernelCAD, with parameter fields, a live preview and 34 original examples. Preview does not change the project or its history.
**File → Model source** links coding and manual modeling: GUI edits patch retained
source, and an accepted source edit becomes one undo/history step. The dock stays
open beside the canvas, preserves comments and can merge independent GUI changes
into a pending draft. Generated parts expose their recipes instead of construction
clutter. See [the shared source workflow](docs/UNIFIED-DESIGN-SOURCE.md).

The same modeling compiler is available through the core SDK and a headless MCP server.

The [engineering CLI](docs/ENGINEERING.md) builds editable assemblies from CAD Script, checks travel and fit,
runs motor scenarios and exports studio views, moving mechanisms and print kits. Try one of the
[ten scripted mechanisms](examples/engineering).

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

Mesh exports (STL, 3MF) do not contain the editable steps; 3MF
keeps the colours. Model-derived exports retain the applicable attribution/provenance sidecars.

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
**B / right** joint ports for the shared CAD controls in CrispWright.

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
both the standalone app and CrispWright. Simulation poses stay outside model
history. See
[integration](docs/INTEGRATION.md), [physics](docs/PHYSICS.md) and
[contributing](CONTRIBUTING.md).

## Verification

```sh
npm run check
npm run verify:packages
```

Browser tests use Playwright with Chromium. Checks, builds, [releases](docs/RELEASING.md) and the web app are made
locally; see [local checks](docs/CI.md).

## Licensing and data

Original code is [BSD-3-Clause](LICENSE). Runtime components include Three.js (MIT),
Manifold (Apache-2.0), Acorn (MIT), the optional CrispWright Jolt fork (MIT) and the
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
