# Terminal and code workspace

The optional CAD terminal and the pointer tools operate on the same `CadSession`.
The terminal is a CAD command surface; it does not execute operating-system shell
commands or arbitrary JavaScript. This is an original BSD-3-Clause implementation
with no additional runtime dependency. Cota's documented command-line workflows
informed the interaction requirements; its source and assets were not copied.

## Open the terminal

Choose **Terminal** in the bottom status bar, **CAD terminal** in the command
palette, or press **Ctrl/Command+backtick** inside the editor. The bottom dock
leaves the canvas available. Close it with the same shortcut or its close button.
The standalone app remembers visibility locally; the default is closed.

- **Enter** submits input or accepts a displayed default. With no pending prompt,
  an empty Enter (or `repeat`) repeats the most recent command line, or the most
  recent multi-line script.
- **Pasting several lines** runs them as one script: one Undo step, or no change
  at all (see [multi-line scripts](#multi-line-scripts)).
- **Tab** completes commands, the argument to `help`, body names/IDs for `select`,
  and closed-sketch names/IDs for `extrude`. The same entity choices work at their
  interactive prompts. Repeated Tab cycles matches; Shift+Tab cycles backward.
  Completion never runs a command and preserves later arguments when the caret
  is in the middle of a line.
- **Up/Down** recalls command input and restores the unfinished input at the end
  of the history list. Prompt responses are separate from command history.
- **Escape** cancels a pending command. Partial input creates no model edit.
- **help** lists syntax, and **help move** gives help for one command.
- **list** shows current body and sketch identifiers and names.

Command names and fixed or custom aliases are case-insensitive. Object names use exact
matching; quote names with spaces. Unknown, ambiguous, extra or invalid input
reports an error. Invalid prompt input leaves that prompt available for correction.
Completion inserts quotes and escapes automatically. Duplicate names are offered
by stable ID instead. Quoted `"all"` and `"none"` select objects with those names;
the unquoted words are selection keywords. An exact object or sketch ID takes
precedence over a name that happens to look like that ID.
A model revision made elsewhere cancels a pending command rather than applying
its old input to changed geometry. Changing the selected bodies also cancels a
pending transform, so it cannot act on bodies that are no longer highlighted.

## First commands

Each line below is a separate submission:

```text
box 40,30,10 0,0,5
move 0,0,0 @10,0,0
undo
redo
rect 0,0 40,30
extrude Rectangle 5
code
```

`box` creates and selects a box. `move` moves that selection between the supplied
base and destination points. `rect` creates an editable closed XY sketch;
`extrude` adds a retained extrusion referencing it. If more than one sketch has
the name Rectangle, use its identifier from `list`.

Omitting arguments starts the same command as a sequence of prompts:

```text
box
40,30,10
0,0,5
```

The box is committed only after the center is supplied. At the center prompt,
empty Enter instead places the solid on the XY workplane. Sphere and cylinder
commands use the same placement default.

### Modeling commands

| Command | Arguments | Aliases |
| --- | --- | --- |
| `box` | width,depth,height; center | `b` |
| `sphere` | radius; center | `sp` |
| `cylinder` | radius; height; center | `cyl` |
| `line` | first XY point; second XY point | `l` |
| `rectangle` | first XY corner; opposite XY corner | `rect` |
| `circle` | XY center; radius | `c` |
| `extrude` | closed sketch ID or unique name; height | `ex` |
| `select` | `all`, `none`, body IDs, or quoted exact names | `sel` |
| `move` | base point; destination point | `m` |
| `rotate` | X,Y,Z degree deltas | `ro` |
| `scale` | positive X,Y,Z scale factors | `sc` |
| `code` | opens the persistent CAD Script workspace | `script` |
| `export step` | optional bodies: `all`, IDs or quoted names (default: the selection, else every solid body) | |
| `measure exact` | optional bodies, as for `export step` | |
| `edges` | bodies (default: the selection); lists their exact B-rep edges, numbered for `fillet … edges` | |
| `faces` | bodies (default: every top-level body); `--kind plane\|cylinder\|…`; `--near X,Y,Z`; lists their exact faces with stable names (`node:f2`, as `mate`, `datum` and `tolerance` take them), numbered as `mate` numbers them; `--near` sorts nearest first with the distance measured on the kernel's face mesh. Read-only; MCP `cad_faces` | |
| `fillet` | radius; optional bodies (default: the selection); `--face <normal>`, or one body and `edges <number\|reference> …`, or one body and a group kept as a rule: `group line\|size <number\|reference>` (along the line, or of the same size, from that edge) or `group around <face>` | |
| `chamfer` | distance; optional bodies; `--face <normal>`, or one body and `edges <number\|reference> …`, or one body and `group line\|size <number\|reference>` or `group around <face>` | |
| `shell` | wall thickness; optional bodies; one or more `--open <normal>` | |
| `edge-group` | a fillet or chamfer that keeps a rule for its edges (default: the selection); alone it says what the rule finds now; `take` chooses every edge the rule finds now and keeps the rule, `keep` keeps the edges chosen and drops the rule (one Undo step each) | |
| `remove-feature` | the exact feature by name or ID (default: the selection), also one that others are built on; the body under it takes its place in one Undo step | |
| `recompute exact` | optional bodies (default: all) | |
| `require` | `require [list|check]`; `require size x|y|z max|min <mm> [body]`, `require volume|mass max|min <value> [body]`, `require clearance <body> <body> [sideways|along x|y|z] max|min <mm>` (sideways: how far the first body moves before it hits the second), `require hole <body> face <name>|at X,Y,Z max|min <mm>`, `require param <name> max|min <value>`, each with `--note "text"`; `require set <number> max|min <value>`, `require remove <number>`. Requirements kept in the model (version 64): each result names what it was measured on (mesh, exact body, model); edits are one Undo step |
| `estimate` | `estimate [all|"name"|id ...] [walls <n>] [infill <%>] [layer <mm>] [top <n>] [bottom <n>] [density <g/cm³>]` (aliases `filament`, `print-time`): weight, filament and print time as printed, with the measured error range; read-only |
| `lay-flat` | `lay-flat ["name"|id] <x|-x|y|-y|z|-z|X,Y,Z>` (alias `face-down`): turns the body so that the direction out of a face points down, drops it on the bed and says how much lies on it; one Undo step |
| `fit-bed` | `fit-bed ["name"|id] [bed X,Y,Z] [pin <d>] [pin-length <mm>] [clearance <mm>] [wall <mm>] [no-pins]` (alias `split-to-fit`): pieces that fit the bed, with at least two pin holes per joint and the pins as bodies; one Undo step |
| [`repair`](MESH-REPAIR.md) | `repair ["name"|id ...]` (alias `mend`; default: the selected bodies): repairs mesh bodies from files (P27) and lists every change: corners a hair apart joined, triangles without area and doubled ones removed, T-junctions split, touching edges separated, triangles and shells turned, openings closed (flat ones always, curved ones up to 5 % of the surface), loose open pieces removed, overlapping shells merged. A large curved opening, a one-sided shell and a surface that crosses itself are refused by name. One Undo step; a mesh that is closed afterwards stops being a reference and is printed |
| `steps` | `steps` lists the building steps; `steps new [--per body|group|all]` makes them from the model's order; `steps put <bodies…> in <n>`, `steps add <bodies…> [at <n>]`, `steps move <n> to <m>`, `steps merge <n>`, `steps remove <n>`, `steps clear`. Building instructions (version 66, [BUILDING-INSTRUCTIONS.md](BUILDING-INSTRUCTIONS.md)); each change is one Undo step |
| `joint` | `joint kinds`, `joint list`, `joint add <snap-fit|twist-lock|hinge|dovetail> "first" ["second"] at X,Y,Z normal X,Y,Z [along X,Y,Z] [name "name"] [<value> <number>]…`, `joint set "joint" <value> <number>…`, `joint check "joint"`, `joint remove "joint"`, `joint coupon "joint"|<kind> [around <mm>]`. Joints for printed parts (P37, version 71 when a profile holds a play): on a flat face of a top-level body, into the body against it (found along the normal when not named); values sized to what is measured; checks with numbers as the parts lie (strain of a snap arm, walls, overhangs, bridges, gaps); the play is the active printer profile's fit for the kind. `remove` takes its parts away again; in the CLI name that loss with `--accept-loss` |
| `printer` | `printer [list]`, `printer fits`, `printer add "name" [material <name>] [nozzle <mm>] [from generic-pla|bambu-a1-pla]`, `printer use "name"|none`, `printer remove "name"`, `printer set "fit" <mm> [measured|by-hand|assumed]` (by-hand: not measured, with the date), `printer coupon "fit" [around <mm>]` (adds a test piece made like the real part), `printer pick "fit" <mm>` (the size that fit best, kept as measured). Printer profiles (version 69): scripts that name a fit and holes with a printer fit follow the active one |
| `dependents` | optional bodies: names what a delete would take along (roundings, holes, parts, mates, connectors, requirements, drawing sheets); read-only |
| `upgrade-lofts` | optional bodies: `all`, IDs or quoted names (default: every code object with triangulated lofts); rebuilds CAD Script revision-1 lofts as ruled surfaces in one Undo step ([language revisions](CODE-MODE.md#language-revisions)); also in the command palette, MCP `cad_run_commands` and the CLI | |

Movement acts on the selected top-level bodies in one transaction. Rotation
adds each body's XYZ rotation values; scaling multiplies each body's local scale.
These use the session's existing driven-dimension, generator and document guards.
They do not introduce a separate geometry engine. XY sketch commands retain
editable analytic profiles. Lines remain open paths; they are not directly
extrudable. Rectangle and circle profiles can be extruded or edited using the
existing sketch tools.

Run `select` without arguments, select geometry with the pointer, then press
Enter on the canvas or in the terminal. Selection itself does not add Undo steps.

Existing commands such as `undo`, `redo`, `duplicate`, `delete`, `union`,
`subtract`, `intersect`, `fit`, `top`, `front`, `parameters`, `sketch`, `sketch-path`,
`mirror`, `pattern`, and `model-source` route through the editor's command bridge.
Commands that require their existing editor panel open that panel.

### Typed edit commands

These edits were dialog or toolbar actions only. Typed with arguments they run on every front
end (terminal, MCP `cad_run_commands`, the CLI `run`) through `packages/core/src/edit-commands.ts`,
which calls the same session method the editor action calls: the same commit, the same history
label, no extra persisted fields. Typed without arguments, `union`, `subtract`, `intersect`,
`delete`, `duplicate` and `drop` act on the selection and `mirror`, `pattern` and `revolve` open
their dialog, as before. Bodies are IDs, unique quoted names or `all`; a number may instead be a
quoted parameter expression (`"width / 2"`), as in the dialogs.

| Command | Arguments | History entry |
| --- | --- | --- |
| `union`, `intersect` | bodies (default: the selection) | Union / Intersect |
| `subtract` | base body, then the tools (default: the selection, first selected is the base) | Subtract |
| `delete`, `duplicate` | bodies (default: the selection) | Delete / Duplicate |
| `drop` | bodies (default: the selection); moves each so its lowest point rests on Z = 0, from the evaluated bounds (needs a host with geometry: the editor, MCP, the CLI) | Transform selection |
| `mirror` | optional body (default: the one selected body); plane `yz`, `xz` or `xy`; offset (mm, default 0) | Mirror body |
| `pattern` | optional body; `linear <x\|y\|z> <count> <spacing> [grid <axis> <count> <spacing>]` or `circular <x\|y\|z> <count> [sweep <deg>] [center <a>,<b>]` (defaults: 360°, centre 0,0), or `points <"sketch"> <all\|point-id\|X,Y> …` | Pattern body |
| `revolve` | closed sketch ID or unique name, optional angle (default 360), and optional `axis <offset>` or `line [<curve ID or @X,Y>]` | Revolve sketch |
| `rename` | optional body; new name | Edit object |
| `color` (`colour`) | bodies (default: the selection); `#rrggbb` (one Undo step per body, as the colour swatch) | Edit object |
| `material` | bodies (default: the selection); `plastic`, `wood`, `steel`, `rubber`, `ice` or `foam` | Change physics material |
| `param` (`parameter`) | none: list the parameters; `<name> <expression> [mm\|deg\|scalar]` sets one (unit default: its current unit, else mm); `delete <name>` | Edit parameters |

```text
draw-sketch new "Layout" : point 10,0 30,12 16,26
pattern "Pin" points "Layout" all
draw-sketch "Layout" move-point 30,12 40,12
```

A point pattern places the seed origin at each chosen sketch point. Use
`all` for the whole layout or pass point IDs or sketch-local `X,Y` positions.
`draw-sketch show "Layout"` lists the point IDs. The copies follow point
positions when the sketch is edited.

```text
box 50,40,12
draw-sketch new "Turned profile" --face top --body "Box" : line 4,-3 8,-6 14,2 10,5 close ; line 0,0 3,4 helper
revolve "Turned profile" 90 line @1.5,2
```

The position after `line` is sketch-local. You can also use the curve ID
from `draw-sketch show "Turned profile"`. With no ID or position, `line` takes the first valid
construction line. CrispCAD saves the ID and follows
the line as its endpoints move. Positive angles turn about the line in its
drawn direction using the right-hand rule. Keep the profile entirely on one
side. The default axis runs along the profile's smallest sketch X. A flat-face
revolution creates a separate body and uses the exact kernel to locate the face.

Values are checked before the commit as the dialog's preview checks them (pattern count 2–64,
sweep 0.1–360°, revolved profiles on one side of the axis, parameter cycles and unknown names).
A `param` change that moves constrained sketch outlines needs the outline solver, which runs in
the editor: the command refuses it and names the Parameters panel. Common aliases
include `u`, `re`, `dup`, `erase`/`del`, `join`, and `zoom`. The command palette finds
commands by these aliases too; labels and the default order are unchanged.

**Names from other apps** (P22). The palette also finds our tools by what other CAD apps call them, in English and German:
*push/pull*, *press pull*, *pad*, *extrude* and *Drücken/Ziehen* find Sketch & extrude; *group* and *Gruppieren* find Union;
*pocket* and *Tasche* find Subtract; *hole tool* and *Bohrung* find Standard hole; *fillet*/*Verrundung*, *chamfer*/*Fase*,
*shell*/*Wandstärke*, *draft*/*Formschräge* and *flange*/*Lasche* find Round edges, Bevel edges, Hollow, Tilt faces and Flange;
*array*/*Muster* and *lathe* find Pattern and Revolve. Typed whole, such a name ranks the tool first, and the result shows the
name it was found by ("Union · group"). The list is `otherAppNames` in `packages/core/src/command-registry.ts`: names only, nothing
else of those apps.

### Exact-kernel commands

`export step` and `measure exact` run on the optional exact B-rep kernel
(`@brickwright/cad-exact` on the kernel lab's `@crispcad/exact-kernel`, SMLib). They
read the model and never edit it.

```text
measure exact "Bracket"
export step all
```

- **Loaded on first use.** The first exact command loads the kernel (9.4 MB of
  WebAssembly) in its own instance of the geometry worker; until then nothing of it is
  downloaded. The output ends with `Exact kernel: load … ms · run … ms · WASM memory … MiB`;
  `load` is 0 once the kernel is loaded.
- **No fallback.** A body without an exact construction is an error naming the body and its
  feature, for example `Scan (mesh): Imported meshes have no exact B-rep …` or
  `Rounded (code): minkowski has no exact lowering …`. Nothing is ever exported or measured
  from a Manifold mesh instead.
- `export step` writes one AP214 file with one solid per body, in world millimetres, through
  the host's file export (a download in the browser). Bodies that touch or overlap are refused,
  because one STEP solid would merge them; export them separately or combine them first.
  Reference and hole bodies are never exported. Recorded library sources (STL or
  3MF with attribution) are refused.
- `measure exact` reports volume (mm³), surface area (mm²), bounds and centroid from the
  B-rep, not from a mesh.
- Plain `export` still opens the export dialog, which also offers **STEP · exact B-rep**.
- A request has 60 seconds; cancelling (or the timeout) terminates only the exact worker. The
  Manifold evaluator keeps running.

### Exact fillet, chamfer and shell

`fillet`, `chamfer`, `shell` and `draft` add an exact feature (document version 41, `draft` 60) built by the same
kernel. They edit the model, so each is one Undo step, recorded with the kernel that built it.

```text
fillet 2 "Bracket"                  # round every edge, r = 2 mm
chamfer 1 "Bracket" --face top      # bevel the edges of the top face by 1 mm
edges "Bracket"                     # list its B-rep edges: 1: line · 30 mm · [..] – [..]
fillet 2 "Bracket" edges 3 7        # round edges 3 and 7 only (recorded as stable references)
shell 1.5 "Box" --open +z --open -y # hollow to a 1.5 mm wall, open at the top and front
shell 2 "Box" --open top --outward  # walls around the body, which stays as the cavity
shell 2 "Box" --closed              # a cavity without an opening
chamfer 1 "Bracket" --face top --distance2 3 --on top  # 1 mm back on the top, 3 mm down the sides
draft 2 "Box" --face front --face back --face left --face right  # sides lean in by 2 degrees from the bottom up
recompute exact                     # rebuild out-of-date exact features
```

- **Selectors.** Without `--face`, every edge is used. `--face` takes the edges of one planar
  face, chosen by its outward normal: `+x`, `-x`, `+y`, `-y`, `+z`, `-z`, `top`, `bottom`,
  `front` (−Y), `back`, `left`, `right`, or an explicit `X,Y,Z`. If several faces match, the
  outermost along the normal is used. A shell removes 1 to 6 faces, each `--open <normal>`.
  Face selectors are re-evaluated on the current source.
- **Chosen edges (document version 44).** `edges <body>` lists the body's B-rep edges, numbered
  in kernel order, with their curve kind, length and end points. `fillet <r> <body> edges 3 7`
  (or `chamfer`) takes those edges; the numbers hold only for the listing, so the command
  records each edge as a stable reference, the names of the two faces it bounds
  (`<node>:f<k>+<node>:f<k>`, `@i/n` when several edges bound the same two faces), and the
  recorded line replays with the references. References also work as arguments. They survive
  upstream parameter edits: each recompute resolves them on the new B-rep. A reference whose faces
  no longer meet (or meet at another number of edges) makes the recompute fail with a message
  naming the faces (`stale-edge-reference`); the feature stays stale and no other edge is picked.
  Edges at a round or bevel of an earlier feature can be chosen since document version 60. Edges at
  faces without a name (the corner between three rounds) and seams cannot. The Edit menu's dialog has **Chosen edges (tap to pick)**: a line drawing of the edges
  (Iso, Top, Front, Right) where each edge is tapped on or off; no keyboard is needed.
  [Design](PARAMETRIC-MODEL.md#document-versions).
- **Draft (document version 60).** `draft <angle> <body> --face <face> ... [--keep <face>]` tilts faces so that a
  moulded part comes out of its mould. The `--keep` face keeps its size (the bottom when left out) and the body gets
  narrower away from it; a negative angle makes it wider. Flat faces can be tilted, and round ones whose axis runs
  across the kept face (a pin becomes a cone). In the editor: **Tilt faces**.
- **Pattern along a line (document version 110).** `pattern <body> path "<line>" <count> [spacing <mm>] [start <mm>] [reverse] [upright]` repeats a body along a sketch or
  a curve through space: evenly from end to end (round a closed line without doubling the first), or `spacing` apart. The body stays where it is and counts as the first copy;
  `start` says where on the line that is. Copies turn with the line and do not roll about it; `upright` keeps the direction of the first. What does not fit on the line is refused.
- **Move faces (document version 106).** `move-faces <body> --face <face> ... [--whole] [--by X,Y,Z] [--turn <deg> [--about x|y|z|X,Y,Z] [--through X,Y,Z]]`
  moves and turns a hole, a pocket or a boss; the body closes where it was. With `--whole` one face is enough: the command finds the
  others and records them by name. Without `--through` it turns about its middle. With a rounded foot or rim it moves along its face only.
- **Dome (document version 109).** `dome <height> <body> --face <face> [--face <face> ...]` raises flat faces to a dome, a negative height hollows them.
  A round face becomes part of a ball (at most half of one), a face with three to eight straight sides one smooth hill.
- **Split a face (document version 109).** `split-face <body> --face <face> [--face <face> ...] --by <flat face> [--distance <mm>]` cuts faces along the
  plane that lies that far into the body from the flat face. `face-sketch split <body> --face <face> --circle 16` cuts along a sketch. The body does not
  change; `offset-face`, `dome` and colours then take one piece alone.
- **Replace a face (document version 107).** `replace-face <body> --face <face> --to <face> [--beyond <mm>]` lets a flat face end at the plane of
  another flat face, also a slanted one; `--beyond` goes further (or, negative, less far). It follows when the other face moves.
- **Two legs, outward, closed (document version 60).** `--distance2 <mm>` or `--angle <degrees>` gives a chamfer a
  second leg; the first is measured on the `--on` face, which every edge must touch. `--outward` grows the walls of
  a shell around the body, `--closed` leaves no opening.
- **Faces by name (document version 60).** Where a face is asked for, its stable name works too (from MCP `cad_faces`),
  e.g. `--face 3f2a…:f1`. A name stands for every piece a cut made of the face; if it is gone, nothing is rebuilt and the
  message names it. `--face` of `fillet` and `chamfer` still takes a normal only.
- **Targets** are top-level bodies by ID or exact name, `all`, or (no target) the selection.
  The body becomes the feature's source, under Inputs, and stays editable.
- **How it is stored.** The node keeps the operation, size and selectors, plus the exact
  result tessellated at 0.01 mm / 10° (`display`), so Manifold-only consumers (viewport,
  physics, printability, drawings, STL/3MF, BrickWright) work without the kernel. `export step`
  and `measure exact` never use that mesh; they rebuild the operation on the exact source.
- **Out of date.** The mesh carries the key of the source geometry and settings it was computed
  from. After an upstream change (a source dimension, a parameter it uses, the size) Manifold
  refuses it with `stale-exact`: “… the exact fillet is out of date after an upstream change.
  Recompute it with the exact kernel …”. `recompute exact [targets]` rebuilds every stale
  feature in one Undo step (“Recompute exact features”). Renaming, moving, duplicating or
  pasting a feature keeps its mesh.
- **Replay.** The commit happens inside `session.withKernel(...)`, so its record carries
  `context.kernel`; `apply` refuses it on another kernel version (see
  [GUI actions and exact replay](#gui-actions-and-exact-replay)).
- A radius the kernel cannot realise fails with the kernel's diagnostic and changes nothing.

What the exact lowering covers: boxes, cylinders and spheres (segment counts are display
resolution; the solids are exact), sketch extrusions and revolutions on every plane (rectangles,
circles, outlines with arcs, regions with holes: arcs and circles stay exact), mirror, linear
and circular patterns, Booleans including solid/hole combinations, exact fillets, chamfers and
shells (rebuilt on their exact source), and CAD Script objects (see
[experiments/exact-kernel](../experiments/exact-kernel/README.md#cad-script-lowering)).

### Sheet metal

```text
sheetmetal plate 100x60x2 --radius 3 --k din6935   # or: sheetmetal plate 2 --sketch "Outline" | sheetmetal plate "Body" --radius 3
edges "Sheet"                                 # numbers of the edges
sheetmetal flange 25 edges 2 4                     # 25 mm outside, 90°, the outside size stays
sheetmetal flange 25 --angle 60 --position edge edges 7
sheetmetal bend 90 --line -20,-30,-20,30 --moves left
sheetmetal cut --circle 6 --at 10,15 --on <flange id>:gfo0
sheetmetal hem single 10 --gap 1 edges 3            # folded back flat, 1 mm between the layers (version 67)
sheetmetal hem rolled 3 --angle 180 edges 5         # double <length> --gap; teardrop <radius> --angle 250 --gap 0.5
sheetmetal bend 180 --line 20,-30,20,30             # flat onto itself, the layers twice the inside radius apart
sheetmetal flange 20 --inset 30,30 --relief round edges 3   # over part of the edge, round reliefs (version 68)
sheetmetal edit "Flange" --angle 45 --radius 4
sheetmetal list                                    # the features with their IDs and values
sheetmetal flat                                    # size, bend table, overlaps
sheetmetal flat --dxf                              # for cutting: the contour only; --bend-lines adds BEND_UP and BEND_DOWN
```

- **Where a flange bends.** By default (`--position inward`) the outside size stays: a 100 mm plate with a flange measures 100 mm
  on the outside afterwards, because the sheet is cut back first. `--position edge` starts the bend at the edge; the part grows.
  The answer says which was used, with the inside radius, the K-factor and the bend allowance of the bend.
- **K-factor.** A number, or `din6935`, which gives it from radius and thickness (0.369 at radius 3 and 2 mm, 0.250 at
  radius 1). Without `--k` a plate uses 0.44. STEP does not carry it: `sheetmetal flat` of an imported body says that it is assumed,
  and `--k` sets it.
- **Changes.** `sheetmetal edit` rebuilds the feature and all that stand on it in one Undo step, or changes nothing and says which
  one no longer fits. `--thickness` on the sheet changes its drawn plate. After a change of parameters: `recompute exact`.
- **Hems** (document version 67) keep the outside size: single and double take the length and `--gap`, rolled and teardrop the inside
  radius and `--angle`; a teardrop's `--gap` is how far its end stays above the sheet. `sheetmetal edit "Hem" --kind rolled --radius 3`.
- **Corner reliefs** (document version 70): `--corner-relief rectangular|tear [--corner-size <mm>]` on a flange cuts a relief where its
  bend meets one already there, measured from the point where their bend lines meet (a square of that size on the plate and the bends'
  whole width over that length). Round corner reliefs are refused: the kernel could not lay them flat.
- **Bend order.** `sheetmetal flat` names an order only when it was checked: each bend swung from the flat without the part running into
  itself or an earlier flange ("Bend order, checked: 1, 3, 2"). Otherwise it says which bend runs into which part. The press brake's tools
  are not checked. On an assembly drawing sheet `drawing set "Sheet" bend-table on` adds the bend table with the steps.
- **Over part of an edge** (document version 68): `--inset <start>,<end>` leaves the edge free at its ends. With the outside size kept the
  sheet is cut back in a notch under the flange, with reliefs beside the bend (`--relief rectangular|round|tear`, `--relief-width`,
  `--relief-depth`, both the thickness by default). The inset is also the gap that flanges on both sides of a corner wider than 90° (a
  hexagonal tray) need: `--inset 0.5,0.5`. Full-length flanges with the outside size kept at corners that are not square are still refused.
- **Overlaps.** Parts that lie on each other in the flat are named and no DXF is written. In the editor they are red on the bent part.
- **Ordinary cuts.** A cut on a face (`face-sketch cut … through`) straight through a flat part of the sheet keeps it a sheet. Any other
  cut or extrusion makes it a solid that is no longer one sheet: the next sheet-metal step names that cut and suggests a cut-out.
- CAD Script has no words for sheet metal. A script is one solid that the mesh kernel evaluates too; bends need the exact
  kernel and faces chosen on its result, as fillets do. A script may be the plate: `sheetmetal plate "Script" --radius 3`.
- `remove-feature "Flange"` takes a feature out again. In the editor: *Sheet*, *Flange*, *Hem*, *Bend*, *Cut-out* and *Flat pattern*
  in the Exact menu and on the selection bar.

### Sketches on a face

`face-sketch` (alias `onface`, document version 62) puts a sketch on a flat face and extrudes it outward or cuts it in, as
one Undo step on the exact kernel. `--face` takes a stable face name (`faces` lists them) or top, bottom, front, back, left,
right (the outermost flat face that looks that way); the recorded line holds the name. The sketch's 0, 0 is the origin of
what made the face, dropped onto it (the middle of a box face); see PARAMETRIC-MODEL.md, version 62.

```text
face-sketch cut 5 Block --face top --rect 10x6 --at 4,3     # a pocket 5 mm deep
face-sketch cut through --face top --circle 6               # a hole through the body
face-sketch extrude 3 --face <cut id>:gb --circle 4          # a boss on the pocket's floor
face-sketch sketch Block --face front --outline "0,0 8,0 4,6" --name Mark   # only the sketch
face-sketch cut 2 --sketch Mark                             # a sketch of the model, on its face
face-sketch edit "Cut in Block" --depth 8 | --through | --face back
face-sketch frame Block --face top                          # where 0, 0 lies and where X, Y and the normal point
```

```text
offset-pull -4 "Plate" --face top --offset -3
offset-pull 3 "Plate" --face top --offset 2
```

The first command insets the top face boundary by 3 mm and cuts 4 mm
inward. The second widens the boundary by 2 mm and pulls it 3 mm outward.
The sign of the pull determines whether material is added or removed.
The boundary offset applies to the exterior loop and leaves the hole
profiles in place. Use a face name or direction. A direction resolves to
a saved face name when the command commits.

A face that is gone after a change is named, with "Choose another face"; `face-sketch edit … --face` chooses one.

### Numbers inside a script body

`script-number` (alias `code-number`, PLAN.md P13) reads and changes the numbers of a CAD Script body. `list` names each
number with what a change of it changes: the number itself, a parameter (where its value is set: the object's own
parameters, else the script's `param` line) or a constant, and how many shapes it reaches; or why it cannot be changed.
`--face` lists the numbers that made one face (its own call first, then the calls around it). `set` changes one number:
`<site>` is `@<offset>` from the list or a parameter's name, `<old>` the number as listed there. When the script reads
otherwise there now, nothing changes. Only the digits change, so comments, formatting, face names, picked edges and
features built on the body stay; with the exact kernel those features are computed again in the same Undo step. A parameter that names a printer fit
(`fit "Brick stud"`) is, while a printer profile is active, listed with site `fit:<id>`: `set` changes the fit's value in that
profile, set by hand with the date, and every part that names the fit follows; without a profile it changes the script's default.

```text
script-number list Plate                                    # every number, call by call
script-number list --face <face name>                      # the numbers that made one face
script-number set Plate @63 40 55                           # box(40, …) becomes box(55, …)
script-number set Plate h 20 25                             # the parameter h, where its value is set
```

Refused, with the reason: a value worked out from a loop variable (`j*pitch`), from several names, or from several numbers
that add up; a value that is not in proportion to its parameter; a formula as a parameter's value; a parameter that a
design parameter drives. A number added to a computed value (`floor_z + 10 mm`) is the one changed.
### Surfaces

```text
surface grid "0,0,0 10,0,1 20,0,1 30,0,0; 0,10,1 …"      # rows of points, at least 4 × 4: a smooth surface through them
surface cloud "x,y,z x,y,z …" --tolerance 0.2           # fitted to points; says how far they lie from it
surface between --line "0,0,0 20,0,0" --arc "0,10,0 10,12,3 20,10,0"
surface between "Box" edges 3 7                          # between two edges of a body (numbers from the edges command)
surface along "Box" edges 3 --direction 0,0,1 --distance 15
surface fill "Box" edges 1 2 3 4                         # fill a closed loop
surface thicken 2 "Surface"                              # --both: half to each side; negative: against its normals
surface join "F1" "F2" "F3" --close                      # a solid once closed all round; --close caps flat openings
surface close "Join of F1"                               # cap the flat openings of one sheet
surface cut "Block" --with "Knife" --keep both           # above (where the sheet's normals point), below or both
surface edit "Thickened Surface" --thickness 3 --both on
surface list
```

- **A sheet is open.** It has no inside, so it is never exported, printed or measured as a solid; `export step` leaves it out and names it
  when asked for it. Thicken it, or join sheets until they close: the answer says how many edges are still open.
- **Clouds.** A cloud must be a height field over its best plane; one that wraps round (a tube) fits badly, and the kernel says nothing.
  The command reads the distances and refuses more than `--tolerance` (default 1 % of the size), naming the largest.
- **Curves running the other way** are turned for `between`, or the surface would twist.
- **From edges.** The surface keeps the edges' shape as they are (lines and arcs exactly); it does not follow the body. The journal
  records the curves (`surface between --json …`), since edge numbers change.
- `remove-feature` takes a thickening, join or cut out again; the sheets come back. In the editor: *Surface* on chosen edges, and on
  selected sheets *Thicken*, *Join*, *Close* and *Cut with it* (with a body selected too).

### Custom aliases

Define a shortcut with `alias <name> <command>`, inspect it with `alias <name>`,
list all custom shortcuts with `alias`, and remove one with `unalias <name>`:

```text
alias makeplate b
alias pick sel
makeplate 40,30,10 0,0,5
pick "Box"
help makeplate
alias
unalias makeplate
```

Targets can be command names, fixed aliases, or existing custom aliases. The
mapping stores the resolved canonical command immediately: `makeplate` above
maps to `box`. Removing or redefining another alias cannot break it. Aliases do
not expand arguments or run multiple commands. Built-in names and fixed aliases
cannot be replaced. Names start with an ASCII letter and use 1–32 letters,
digits, hyphens or underscores; up to 64 custom aliases are supported.

Execution, help and argument completion resolve the same mapping. Tab expands
a matching custom alias to its canonical command, just as it does for fixed
aliases. `alias` and `unalias` also complete saved alias names, while the target
argument to `alias` completes commands.

Aliases are preferences shared across projects in a host's storage adapter;
they never add model Undo steps. Standalone retains them on this device. Without
an adapter they last for the mounted editor. Sequential saves merge unrelated
aliases from other editor instances. If storage cannot be read or written, local
changes remain usable, report that saving failed, and retry on the next change.
An unreadable collection is never overwritten. Malformed stored data can be
repaired by a valid save. Simultaneous cross-tab writes still require a future
transaction protocol.

### Coordinates and picking

Coordinates are world millimetres with Z up. Commas separate components even in
a localized interface. Scientific notation is accepted; expressions and unit
suffixes are not part of this first terminal coordinate parser.

| Input | Meaning |
| --- | --- |
| `10,20` or `#10,20` | Absolute `[10,20,0]` |
| `10,20,5` | Absolute three-dimensional point |
| `@10,-5` | Offset from the last accepted point, retaining its Z |
| `@10,-5,2` | Three-dimensional offset from the last accepted point |
| `20<90` | Absolute polar point in XY, measured from +X counterclockwise |
| `@20<90` | Polar offset from the last accepted point, retaining its Z |

A relative point needs a prior point. Coordinates are finite and bounded to
100000 mm from the origin. For XY sketch commands, nonzero Z is rejected.

During a point prompt, click the canvas to provide the same input as typed
coordinates. XY drafting picks intersect the XY workplane and use the existing
grid spacing. Other point prompts can pick a body's surface, falling back to
the XY plane. These initial picks do not implement the full sketch-panel
endpoint/intersection/tangent snapping system. Camera navigation remains
available while choosing points.

## Multi-line scripts

Paste several lines into the command input, or pass text with line breaks to the
controller's `submit`, and the terminal runs them as one script:

```text
// mounting plate
box 40,30,4 0,0,2
rect 50,0 70,20
extrude Rectangle 6
select all
move 0,0,0 @0,0,10
```

- **Atomic.** Every line succeeds and the result commits as one session edit,
  one Undo step labelled **Run command script** (German: *Befehlsskript
  ausführen*), with one action row in the transcript. If a line fails, nothing
  changes and the error names it: `Line 4: Choose one closed sketch by ID or
  unique name. The script changed nothing.`
- **Same runner.** Lines run through the registry's headless runner on a private
  trial session, exactly like MCP `cad_run_commands`; core exposes it as
  `runCommandScript(session, script, options)`. Blank lines and `//` comments are
  skipped; at most 256 commands. Nothing is evaluated as JavaScript.
- **No prompts.** Each command needs its full arguments, or takes the default an
  empty Enter would give (a body's center on the workplane, a move's base at the
  origin); otherwise `Missing arguments`. View, panel and terminal-only commands
  (`fit`, `top`, `clear`, `alias`, `code`, `repeat`) are refused.
- **Context.** The script starts with the current selection. Custom aliases apply
  to the first word of each line. `undo`/`redo` inside a script only reach lines of
  the same script. Relative points refer to earlier points of the same script.
  `export step` files are delivered only after the whole script succeeded.
- **Replay.** The committed record is an ordinary `apply` record, so **Use command**,
  `journal export replay` and the headless runner replay the whole script as one
  step. If the model changes while a script waits for the exact kernel, nothing is
  committed.
- **Repeat.** Empty Enter or `repeat` reruns the last script as another single step
  until a different command is entered. Scripts are not added to the single-line
  input history.

There is no `script`/`run` keyword: `script` is already an alias of `code`, and a
one-line separator would compete with quoted names and JSON replay records. A
pasted block (or the API) is the multi-line form.

## GUI actions and exact replay

The session's central commit boundary emits the accepted result of every
modeling edit while a command subscriber is attached. The terminal subscribes
even while its dock is hidden, so opening it can show recent GUI actions.
Actions include inspector changes, parameter and sketch edits, source edits,
imports, assembly operations and direct transforms. Transient drags and previews
are not commits. Selection and Undo/Redo are separate canonical commands.

An action row shows its human-readable label. **Use command** places its exact
command in the input for inspection or copying; it does not execute it. Most
modeling actions currently use a data form:

```text
apply {"version":1,"kind":"apply","projectId":"...","label":"...","changes":[...],"selection":[...]}
select ["object-id"]
undo
redo
```

An apply record contains structural property changes with both prior and resulting
values. Replay checks all prior values and project identity before changing the
model. It preserves IDs and untouched fields and then runs normal session
validation and derived-model checks. Replaying an already-applied edit therefore
usually reports a stale command. To try a record, Undo its original action and
then replay it. It is not a request to create another independent copy; use
`duplicate` or another creation command for that.

New records that change an existing sketch also carry optional
`context.sketchJoints` read preconditions. These record the joint relationships
of dependent solids, including dependencies through booleans, mirrors and
patterns. Attaching or reconnecting a joint before replay makes the edit stale,
even when its written sketch coordinates are unchanged. Unrelated names, colors
and joints remain untouched. Accepted assembly edits that change a sketch and
its joints together still replay as one transaction. Older version-1 records
without this context keep their original structural checks.

Changed mirror and pattern definitions also capture optional
`context.bodyOperations` preconditions. These retain the operation's ID and kind
plus joint and motion-tracer relationships on it or an enclosing construction
body. Attaching or reconnecting a dependent joint or tracer makes an older
record stale, matching the corresponding GUI edit guard. Unrelated bodies and
connections, joint settings, and tracer positions/colors remain untouched.
Accepted atomic assembly edits can still change an operation and its connections
together in one Undo step. Capturing the read dependencies of every other
editing policy remains follow-up work; older records cannot gain context they
never recorded.

Edits whose result was computed by the exact kernel (`fillet`, `chamfer`, `shell`,
`recompute exact`, the editor's automatic recompute) carry `context.kernel`
(`{id:'smlib', package:'@crispcad/exact-kernel', version}`). Replay needs a host that declares
the same kernel package and version; another version is refused with “Recorded command is
stale: it was built with @crispcad/exact-kernel 0.1.0, but this host has …”, and a host without
the kernel is refused as well. Records without `context.kernel` replay everywhere.

Every successfully completed modeling operation enters the existing Undo stack
once. There is no terminal Undo stack and no saved-document schema migration.
Viewing the transcript, changing visibility, typing, completing, and previewing
source do not create model revisions. Loading another project resets pending
input and the transient transcript and loads that project's input history.

### Current retention and scope

- The transcript is transient: at most 200 entries and approximately 2 MiB of
  text. A single oversized replay payload is explicitly marked as unavailable
  in the terminal. This does not remove its geometry or the project's Undo/archive
  history. The session API still emits the complete record to subscribers.
- Input history is separate: at most 100 command lines per project, up to 4096
  characters each. Large canonical `apply` payloads are not persisted as input
  history. Storage failure falls back to the active session.
- Camera gestures, panel visibility, export dialogs, and other view/host actions
  are not yet captured as a comprehensive replay stream. No-op edits and project
  loads are not recorded as model commands.
- The journal starts when the editor is mounted. It does not reconstruct command
  data from archived history labels. Replay text targets the same project;
  cross-project ID remapping remains future work. `journal export` (below) gives
  a durable export whose portable part is CAD Script.

## Shared command registry

Every command the terminal knows is defined once, in `packages/core`
(`command-registry.ts`). Each entry has its canonical name, fixed aliases, an
i18n description and usage line, typed arguments (point, XY point, vector,
number, sketch, bodies, keyword, JSON record), whether it edits the model, and
whether it runs **headlessly** over a `CadSession` with no DOM. The same entry
also carries the command palette label, search keywords and availability flag.

| Front end | Uses the registry for |
| --- | --- |
| Terminal | Execution of every modeling command (box … select, move/rotate/scale), help, completion, alias targets |
| Command palette | Labels, order, keywords, availability (`requires`), and search by alias (`erase`, `del`, `dup`, `zoom`, `join`, …) |
| MCP | `cad_list_commands` and `cad_run_commands` (see [MCP](MCP.md#shared-command-vocabulary)) |
| CLI | `node apps/cli/crispcad.mjs run <project.bcad> "<command>" …` |
| CLI, printing | `node apps/cli/crispcad.mjs slice <project.bcad> <out.gcode>`, `… print <project.bcad> <printer address>` ([Bambu Lab printers](PRINTING.md#bambu-lab-printers)) |

The terminal still prompts for missing arguments; the shared
`prepareCommand(session, name)` returns those prompts and the executor, so a
typed command and a headless run make the same single commit and the same Undo
step. View, panel and clipboard commands (`fit`, `top`, `sketch`, `copy`, …)
remain editor-side through the command bridge but are described in the same
registry. Headless runs refuse them with a clear error.

```ts
import {createCadSession,createCommandRunner} from '@brickwright/cad-core';
const session=createCadSession();
const runner=createCommandRunner(session);
runner.runScript('box 40,30,10\nselect "Box"\nmove 0,0,0 @10,0,0');
```

The headless runner has no prompts. A missing argument takes the value an
empty Enter would give (a body's center defaults to the workplane; a move's
base defaults to the origin) or fails with `Missing arguments`. Scripts take
one command per line; blank lines and `//` comments are skipped; the first
failing line stops the script and is reported as `Line N: …`. Relative points
(`@dx,dy`) refer to the previous accepted point of the same runner.

### Exact-kernel commands in the registry

`export` and `measure` carry `kernel: 'exact'`. Core parses and resolves their targets and
formats their results (`parseExactCommand`, `formatExactResult`), but has no kernel: a host
passes an `ExactCommandHost` (`run(request, signal)`) and calls `runAsync` / `runScriptAsync`.
The synchronous `run` refuses exact commands. Each exact command reads the model as of its
own script line.

| Host | Exact host |
| --- | --- |
| Editor terminal and export dialog | `createGeometryClient(...).exact`: a lazily created second worker; `cancelExact()` |
| MCP `cad_run_commands`, `cad_export_step`, `cad_measure_exact` | `apps/mcp/exact-worker.mjs`, a thread started on first use |
| CLI | the MCP host: `step <project> <file.step>`, `measure <project>`, `run … --out <dir>` |

### Kernel identity in recorded commands

An `apply` record whose changes were computed by a kernel carries
`context.kernel = {id, package, version}` (for the exact kernel
`{"id":"smlib","package":"@crispcad/exact-kernel","version":"0.1.0"}`). Sessions declare the
kernels their host provides (`createCadSession(document, {kernels})`; the editor's terminal
journal and the MCP host declare the exact kernel through `@brickwright/cad-exact/identity`,
which loads no WebAssembly). Edits made inside `session.withKernel(kernel, run)` are recorded
with it. Replay (`apply …`, the journal's `replay` export) refuses a record whose kernel the
host does not provide, or provides in another package version:

```text
Recorded command is stale: it was built with @crispcad/exact-kernel 0.1.0, but this host has 0.2.0
```

Records without `context.kernel`, including every record made before this field existed, never
depend on a kernel and replay as before. Kernel records are non-portable in the CAD Script
journal export. `export step` and `measure exact` do not edit the model, so they produce no
records; their results name the kernel (`kernel` in `CommandRunResult` and in the MCP results).
The commands that edit the model through the exact kernel are `fillet`, `chamfer`, `shell` and
`recompute exact` (and the editor's dialog and automatic recompute, which run the same code);
their records carry `context.kernel`. See
[exact fillet, chamfer and shell](#exact-fillet-chamfer-and-shell).

## Journal export

The terminal keeps a host-owned journal of every accepted command (typed and
GUI). It is bounded (1000 entries, 8 MiB), lives in memory beside the session,
and resets when another project is loaded. It is never written to the
document, its history or its saved schema, and exporting it adds no revision.

- `journal` prints a summary.
- `journal export` (or `journal export cadscript`) writes the CAD Script export.
- `journal export replay` writes every entry as canonical replay text.

Core exposes the same: `createCommandJournal(session)`, `journal.export(format)`
and `exportCommandJournal(entries, options)`. The terminal controller also has
`exportJournal(format)`.

The CAD Script export turns bodies with a faithful CAD Script equivalent into
`@object` blocks: primitives, extrusions and revolutions of closed sketches (with
their parameters when the sketch is parametric), and Booleans of such bodies. Each
block is a complete CAD Script program that can be pasted
into the code workspace or sent to `cad_create_code_object`. Everything else is
kept in `@replay … non-portable` blocks as canonical replay text, commented out
with `//| `:

```text
// crispcad-journal 1 · cadscript
// Data only. Never evaluate this text as JavaScript.
// project: 3f0c…
// Each "@object" block is a complete CAD Script program for one body.
// "@replay" blocks are non-portable: canonical replay text (prefixed "//| ")
// that only applies to the recorded project.
// 1 selection, undo and redo entries were resolved and omitted.

// @object 1 "Box" color #76b7ce
// from: box 40,30,10 0,0,5; move 0,0,0 10,0,0; rotate 0,0,30
return move([10, 0, 5], rotate([0, 0, 30], box(40, 30, 10)));

// @object 2 "Extrusion" color #eea52b
// from: rectangle 0,0 20,30; extrude 5d1e… 8
return extrudeProfile(8, rectangle2d(20, 30));

// @object 3 "Subtract" color #eea52b
// from: Edit parameters; Add sketch; Extrude sketch; cylinder 4 30 10,0,5; Subtract (first selected is the base)
param w: mm = 30;
param h: mm = w / 4;
return subtract(extrudeProfile(h, rectangle2d(w, 20, true)), move([10, 0, 5], cylinder(4, 30, 48)));

// @replay 4 non-portable: rectangle 50,0 60,10
//| apply {"version":1,"kind":"apply","projectId":"3f0c…",…}
```

Portability rules:

- A body is portable when it was created in the journal as a plain box,
  sphere or cylinder (typed or from the GUI), and every later edit that touched
  it only changed its own properties while it stayed a plain primitive.
  Transforms, renames, colour and size edits fold into its final placement.
  The program is `move(position, rotate(rotation, scale(scale, primitive)))`,
  the same order as the model's own transform, with explicit segment counts.
- An edit that consumes a body (a mirror or pattern, or a boolean that is not
  portable itself), turns it into a reference, or otherwise changes it
  non-portably makes that body non-portable as well, together with every edit it
  depends on.
- An extrusion or revolution is portable when its sketch was created in the
  journal, is closed and lies on the XY, XZ or YZ plane, and its values are
  literals or, for rectangles and circles, expressions of parameters created in
  the journal; the feature's distance, angle and axis offset may be such
  expressions too. Later edits of the sketch, the feature or the parameters fold
  into the program. Rectangles and circles keep their analytic form
  (`rectangle2d`, `move2d(…, circle2d(r, segments))`) with their expressions;
  other closed profiles use the sketch's evaluated polygon (`polygon2d`, with arcs
  tessellated as the model does and holes as index paths), so they must be
  literal. The program follows the feature evaluator: `extrudeProfile(distance,
  profile)`, shifted by `-distance/2` when symmetric, then rotated `[90,0,0]`
  (XZ) or `[90,0,90]` (YZ); `revolve(profile moved by -axisOffset, angle, 128)`,
  rotated `[-90,0,0]` (XY) or `[0,0,90]` (YZ) and moved back along the axis
  offset; then the body's own transform. For a construction line, the
  program rotates the profile into radial coordinates and uses an affine
  placement for the result. A face-sketch revolution has a retained face
  reference and is recorded as replay text.
- A program starts with `param name: unit = expression;` for every parameter it
  uses, directly or through another parameter's expression, in the order they
  were created, with their current expressions. The program stays parametric:
  `parameters` overrides of a code object change it as they change the model.
  A parameter is portable when it was created in the journal (a new design, or a
  new parameter in it) and later only edited; a parameter edit is portable while
  the design has no bindings (bindings drive body properties, so an edit that
  touches them makes it and every body tracked so far replay text).
- A boolean (union, subtract, intersect) is portable when all its inputs are
  portable bodies; the program nests their programs as the evaluator does,
  `subtract(input 1, input 2, …)`, then the boolean's own transform. With hole
  roles it is the union of the solid inputs minus the holes (`subtract(union(…),
  hole, …)`), or the union of the holes when all are holes. Booleans nest, and
  separating one gives its inputs back as bodies of their own. A hole that no
  portable boolean takes has no CAD Script equivalent and stays replay text.
- Tests rebuild every exported program and compare volume and bounding box with
  the original body (primitives, sketch features, parametric profiles and
  booleans alike).
- A sketch or parameter that no portable body uses (for example an open line, a
  closed sketch never extruded, a parameter nothing refers to) has no CAD Script
  equivalent and stays replay text. A sketch is non-portable together with every
  feature on it when one of them is (an expression of a parameter from before the
  journal, a profile kind other than rectangle or circle with expressions,
  joints); one record that creates portable and non-portable things together,
  such as a terminal script or one parameter edit that creates a used and an
  unused parameter, stays replay text as a whole.
- Imports, code objects, mirrors, patterns, exact features, parameter bindings
  and assembly edits are non-portable for now.
- Undo/redo pairs known to the journal cancel out; undone edits are left out.
  Undo or redo of edits made before the journal started stays as replay text.
  Selection entries are omitted: apply records carry their own selection.

The replay format lists canonical commands one per line after `//` header
comments. The headless runner and MCP `cad_run_commands` can run it against the
recorded project. Neither export is ever evaluated as JavaScript: CAD Script
goes through the bounded compiler, and replay text through the data-only
command parser.

## Persistent code workspace

Enter `code`, use the terminal's **Code workspace** button, or choose that command
in the command palette. A selected code object opens for editing; otherwise the
workspace resumes its last applicable draft. **New code draft** opens the
project's retained new-object draft, preserving any unapplied source already
there. Once that draft is applied, the next new draft starts another object.
The original **Code** modal remains available for the established flow.

The workspace keeps source, object name, parameter overrides, target identity and
the source baseline. Its local draft does not change the CAD model. Preview runs
after a 450 ms pause and shows geometry and compiler diagnostics. Ctrl/Command+
Enter explicitly previews, and Ctrl+Space completes functions and declared
parameters. For multiple suggestions, Up/Down changes the highlighted choice,
Enter or Tab inserts it, and Escape dismisses the suggestions. With suggestions
closed, Tab indents and Shift+Tab outdents, or leaves the source field when
the line has no indentation. Explicit build errors
select the compiler's reported source location.

**Create code object** or **Update code object** validates the source and geometry,
commits one edit, and leaves the workspace open. Applying again edits the same
code object. Closing retains the draft. In the standalone app, drafts survive
reload on the same device. Once applied, the source is also stored in the normal
code node and travels with saved projects and their history.

If another action changes the model or the saved source, Apply is blocked.
**Use current model** explicitly refreshes the baseline while retaining the
draft for review. Refreshing also invalidates any preview or Apply already in
flight; accepting the refreshed draft still requires a new explicit Apply.
If the target was removed, restore it with Undo or begin a new
draft. Late previews and file imports from a closed/replaced workspace cannot
overwrite the active editor or commit old input.
When several source files are selected while earlier reads are pending, only
the latest selection can replace the draft or report an import error. Editing
the source, closing, or replacing the workspace invalidates older file reads.
The linked **Apply & show model source** action also checks that the same view,
draft and model are still current after its asynchronous rebuild. Closing or
replacing the workspace suppresses that old navigation callback.

Local draft storage retains up to 16 recently used drafts across projects, with
the CAD Script compiler's existing 32 KiB UTF-8 source limit. It is bounded to
2 million stored characters. Export valuable unapplied source for long-term or
cross-device use. Unavailable/full storage is reported in the workspace, and the
active draft remains available in memory. Embedded hosts choose their storage
adapter; without one, drafts/history remain in memory for that mounted editor.
Each save or removal merges this editor's outstanding changes into the latest
readable stored collection. Sequential editor instances therefore preserve one
another's unrelated drafts, and failed writes remain available for retry.
The synchronous adapter has no cross-tab transaction or conflict-resolution
protocol: simultaneous writes can still race, and the same draft uses the last
successful write.

## Host and core APIs

The shared editor has no implicit storage dependency. A browser host can opt in:

```ts
import {mountCadEditor, browserCodeWorkspaceStorage} from '@brickwright/cad-editor';

const editor = mountCadEditor(host, {
  wasmURL,
  workspaceStorage: browserCodeWorkspaceStorage(),
});
editor.setTerminalVisible(true);
editor.openCodeWorkspace();
await editor.executeCommand('terminal'); // toggles the dock
await editor.executeCommand('code-workspace');
```

`workspaceStorage` accepts synchronous `getItem(key)` and `setItem(key,value)`
methods. The standalone host supplies browser storage. Preferences and drafts
are intentionally outside project history. The code workspace and terminal
release subscriptions, point-picking callbacks and timers when disposed.

Headless applications can consume or replay the same committed action stream:

```ts
import {createCadSession, serializeSessionCommand} from '@brickwright/cad-core';

const session = createCadSession(document);
const unsubscribe = session.subscribeCommands(({command, text, summary}) => {
  // text === serializeSessionCommand(command)
  // Store or present a detached, immutable record in a host-owned journal.
});

session.executeCommand(recordedText); // validates before mutation; throws if stale
unsubscribe();
```

Subscribers receive `{command,text,summary}`. Command generation is skipped if
there are no subscribers. Structural deltas avoid including unchanged mesh
buffers when only transforms change. Parsing accepts data only, with no callbacks
or executable source.

An atomic script commits several command lines as one step:

```ts
import {runCommandScript} from '@brickwright/cad-core';

const {results, edited, invocation, files} = await runCommandScript(session, script, {
  exact,                     // optional ExactCommandHost for export/measure/fillet/…
  record: journal.withInvocation, // attribute the single commit in a journal
});
// On failure it throws `Line N: …` (with `line` and the partial `results`) and the session is unchanged.
```

## Validation and next work

Unit coverage verifies prompt atomicity/cancellation, absolute/relative/polar
points, configurable aliases/completion, selected-body transforms, sketch/extrusion identity,
GUI-to-text-to-replay roundtrips, stale and invalid rejection, source/draft
persistence, and compatibility with existing model history.

Run the focused checks with:

```sh
npm run test:terminal
```

This builds the packages and runs the command, registry, journal, completion,
draft-store, script, palette and panel regressions. `tests/editor-panels.test.ts` mounts the actual terminal and code
panels in a ShadowRoot with real CAD sessions. It checks focus, history, prompt
cancellation, quoted entity completion, one-step Apply, parameter keyboard
navigation, and stale asynchronous callbacks. Geometry evaluation, preview
rendering and pointer hit testing are stubbed; these checks do not qualify
WebGL, layout or touch. The pinned MIT `happy-dom` package is a test-only dependency.
The focused command now also includes alias persistence/failure recovery and
asynchronous source-import regressions.

Browser scenarios in `tests/browser/terminal.spec.ts`,
`tests/browser/terminal-scripts.spec.ts` (a pasted script as one Undo step, repeat,
and a failing line that changes nothing) and
`tests/browser/code-workspace.spec.ts` cover mixed pointer/typed input, focus,
history recall, GUI replay, draft reload, live preview, explicit Apply and stale
source review, including argument completion, custom-alias persistence and
linked-Apply lifecycle changes.
Run them on a machine with Chromium/WebKit installed:

```sh
npx playwright test tests/browser/terminal.spec.ts tests/browser/code-workspace.spec.ts
```

Browser qualification, 2026-11-24: all 20 cases (10 scenarios, each in
Chromium and in iPad WebKit emulation) pass locally on macOS after merging into
`main`. Two test-only fixes were needed:

- The replay scenario now reaches Duplicate through the shared `clickTool`
  helper, because at iPad width the button is in the Edit menu.
- The workspace scenario now targets the Model source panel, not the
  identically labelled toolbar button.

Embedded-host review and qualification on a physical iPad are still open.

Next milestones are completion for further command arguments;
active sketch planes and advanced snaps; continuous paths/arcs and constraint
prompts; more readable action serializers; portable export of parametric regions,
outlines and paths, mirrors and patterns; cross-project replay; complete view-command
capture; and qualified mouse, touch and narrow-layout behavior.

## Design notes from PR #79

PR #79 was a parallel, smaller terminal implementation. It was closed in favour
of this one. These of its decisions still apply:

- The terminal is an application command surface. It is not a shell or a
  JavaScript interpreter, and recorded edits are never evaluated as code.
- Readable, lossless encoders for common actions (add, transform, sketch,
  feature, inspector property edits) should replace generic `apply` records
  where feasible. The generic record remains the fallback for extension actions
  and unusual data.
- Repeat and multi-line scripts need atomic grouping: one Undo step per script,
  with diagnostics that point at the failing line. **Done 2026-11-25**, see
  [multi-line scripts](#multi-line-scripts).
- Model Source (the GUI-synchronised source dock) and the CAD Script workspace
  are different languages with different jobs. Do not merge them.

Convergence with the exact kernel and the shared command registry is planned in
[CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md).

Reference: [Cota command-line documentation](https://mxchristian17.github.io/cota/docs/).
