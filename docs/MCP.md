# CAD code through MCP

For multi-part files, reusable parts, joint scenarios and batch checks, see the [assembly CLI guide](ENGINEERING.md).

The original stdio MCP server uses the same bounded compiler, retained document
and Manifold evaluator as the GUI. It operates a **headless project session**;
by default it does not attach to a running editor window; `cad_live_session` does
(see [Working in the open editor](#working-in-the-open-editor)). Source or parameter edits made here can be opened in
the GUI through the complete `.bcad` project.

Build packages first, then configure your MCP client with absolute paths:

```sh
npm ci
npm run build
node apps/mcp/server.mjs --project /absolute/path/design.bcad
```

```json
{
  "mcpServers": {
    "brickwright-cad": {
      "command": "/absolute/path/to/node",
      "args": [
        "/absolute/path/brickwright-cad/apps/mcp/server.mjs",
        "--project", "/absolute/path/design.bcad"
      ]
    }
  }
}
```

Requires Node 22.18+. Add `--locale de` for German tool descriptions, help and diagnostics; protocol identifiers and source remain unchanged. Add `--tool-groups core,code,exact,analysis,drawings,import-export` (or set `CAD_MCP_TOOL_GROUPS`) to expose a smaller tool list for agents (`all` or omitted exposes every tool). Omitting `--project` gives an in-memory session; export it
before closing. Avoid wrappers that write npm startup messages to stdout.
The configured file is created if absent, or resumed with its entire saved
history. The CLI and MCP host also open plain model JSON such as the [robot kit files](ROBOT-REDESIGN.md).
A read leaves a plain file untouched. Its first edit saves a portable history with the original
model as revision one. Use a dedicated file while this process holds the writer lock.

| Tool | Purpose |
| --- | --- |
| `cad_code_help` | Grammar, constructors, limits and example |
| `cad_get_model_source` | Read the complete retained design source and revision |
| `cad_apply_model_source` | Preflight a source draft, or accept it as one history step |
| `cad_get_model` | Current revision and root object metadata |
| `cad_get_code_object` | Object source, local parameters and placement |
| `cad_preview_code` | Compile/evaluate source without saving |
| `cad_create_code_object` | Validate and commit a retained coded body |
| `cad_update_code_object` | Change source/overrides while preserving identity |
| `cad_list_revisions` | Paginated iteration metadata |
| `cad_restore_revision` | Append a restore, preserving later work |
| `cad_export_project` | Base64 complete history-inclusive project |
| `cad_inspect` | Read-only per-body volume, area, bounds, centroid and topology, with object kinds, placements, code parameters and joints; `mass` per body at its material's density: `massG`, `centroidMm`, the inertia tensor about the centroid in world axes (`inertiaKgMm2`, products of inertia with the minus sign) and the principal moments and axes, from the mesh |
| `cad_bom` | Read-only bill of materials: item, quantity, name, kind, material, density, colour, volume and mass per piece and in total, assembly group; linked instances count as their part, generated parts with one recipe, material and colour share a row; `exact` measures on the B-rep; `format: "csv"` adds a CSV table |
| `cad_instructions` | Read-only building instructions: the booklet plan (each step's new bodies and parts grouped by part and colour, sub-assemblies, bodies in no step, credits); `pdf: true` adds the booklet PDF (cover, parts, one page per step, credits), `locale`, `paper`, `background`, `dpi`, `title`; non-commercial sources need `nonCommercial: true`. Steps are edited with `steps …` in `cad_run_commands` |
| `cad_check_interference` | Read-only overlapping body pairs (common volume) and, with `clearanceMm`, near misses |
| `cad_render` | Read-only PNG views (iso/top/front/right/back/left/bottom) returned as MCP image content |
| `cad_check_printability` | Read-only FDM screening of the current model: watertightness, sampled minimum wall, overhangs/bridges, bed fit, six ranked axis orientations |
| `cad_check_manufacturing` | Read-only check for FDM printing, 3-axis CNC milling or a laser-cut sheet, plus edge-radius rules; exact B-rep where a body has one, mesh otherwise, each check labelled |
| `cad_assembly` | Read-only assembly: groups (a STEP import's product structure), suppressed bodies, configurations, exploded views (with `view`/`factor`, each body's offset), joints, mates and linked instances |
| `cad_check_mechanism` | Read-only mechanism check: sweep a hinge or slider (with the gears it drives through gear meshes) and report collisions per sampled pose |
| `cad_export_stl` | Base64 printable mesh; `objectIds` limits the bodies; automatic paired attribution for recorded library sources |
| `cad_export_3mf` | Base64 3MF package (core specification): one object per solid body with its name and colour (a base material); `objectIds` limits the bodies; recorded library sources are credited inside the package and need `modificationNotes` ([MODEL-ATTRIBUTION.md](MODEL-ATTRIBUTION.md)) |
| `cad_export_obj` | Two base64 files: Wavefront OBJ (millimetres, one `o` object per solid body with its name) and the MTL library it names (one material per body colour, diffuse `Kd`); `name` sets the file names, `objectIds` limits the bodies; refused for recorded library sources |
| `cad_export_urdf` | Base64 ZIP containing `<name>.urdf` (URDF 1.0) and per-link binary STL meshes in metres (`meshes/<link>.stl`) with exact link masses (kg), centres of mass (m), inertia tensors (kg·m²), colours and joints (`fixed`, `revolute`/`continuous`, `prismatic`, 3-DOF `pivot`, `<mimic>` for `gearMesh`); closed kinematic loops are reported in `omittedLoopJoints`; `name` sets the robot name, `objectIds` limits the bodies |
| `cad_import_mesh` | STL, OBJ, PLY or 3MF (by the extension of `name`) as mesh bodies, as the editor's Import: one body per object of the file with its name and colour where the file gives them (OBJ `usemtl` with the `mtl` text, OBJ and PLY vertex colours, 3MF base materials and colour groups), placed beside the model on the workplane; inward-facing shells are turned and counted in `reoriented`; a body that is not a closed solid comes in as a reference (shown, not printed), named in `warning` and marked `reference` in `bodies`; one saved step, `preview` saves nothing; base64 up to 4 MiB over MCP |
| `cad_slice` | Read-only: G-code of the solid bodies for one printer (Kiri:Moto) as base64, with layers, filament, time and `fitsBed`; `printer`, `layerMm`, `walls`, `infillPercent`, `supports`, `nozzleC`, `bedC`, `objectIds`. Sending is the CLI's `print` |
| `cad_print_estimate` | Read-only: filament weight, length and print time per body as a slicer would print it (walls, skins, infill), each with the range of the error measured against Bambu Studio for ten parts (weight −6 % to +7 %, time −11 % to +38 %); `walls`, `infillPercent`, `layerMm`, `topLayers`, `bottomLayers`, `densityGcm3`, `objectIds` |
| `cad_lay_flat` | Put a face of a body on the bed (`direction` out of that face), one saved step, as the command `lay-flat`; says how much area lies on the bed |
| `cad_joint` | Joints for printed parts (P37), the command [`joint`](TERMINAL-WORKSPACE.md): `action` `kinds`, `list`, `check` read (no history entry); `add` (`kind`, `first`, `second`, `at`, `normal`, `along`, `values`), `set` (`joint`, `values`), `remove` (`joint`; the loss of the joint's parts is named for the caller) and `coupon` (`joint` or `kind`, `around`) are one saved step each. The answer lists the checks with their numbers |
| `cad_fit_bed` | Split a body too large for the bed into pieces with pin holes (at least two per joint) and the pins as bodies, one saved step, as the command `fit-bed`; `bed`, `pinMm`, `pinLengthMm`, `clearanceMm`, `wallMm`, `pins` |
| `cad_repair_mesh` | Repair mesh bodies (`objectIds`) as one saved step, as the command `repair`: corners a hair apart joined, triangles without area and doubled ones removed, T-junctions split, edges where shapes touch separated, triangles and shells turned, openings closed (flat ones always, others up to 5 % of the surface), loose open pieces removed, overlapping shells merged; every change listed, what cannot be fixed safely refused by name; a closed result becomes a printable body |
| `cad_export_step` | Read-only exact STEP (AP214) as base64 from the optional exact B-rep kernel; `objectIds` limits the bodies; colours of single faces are written (`withoutFaceColours` names bodies where that failed); unsupported bodies fail with a diagnostic naming body and feature |
| `cad_measure_exact` | Read-only exact volume, area, bounds and centroid per body from the exact kernel |
| `cad_faces` | Read-only exact faces per body with their stable names (as mates, datums, tolerances and edge references use them), surface kind, area, point, normal, radius and axis; `kind`, `direction`, `minRadiusMm`/`maxRadiusMm`, and `box` filter, `near` sorts by distance on the face mesh, `limit` caps. The terminal command `faces` |
| `cad_edges` | Read-only exact B-rep edges per body with their 1-based numbers, curve kinds, lengths, endpoints, radii, and stable edge references; `kind`, `direction`, `minRadiusMm`/`maxRadiusMm`, and `box` filter, `near` sorts nearest first, `limit` caps. |
| `cad_fastener_table` | Read-only ISO fastener tables: clearance holes (ISO 273), tap drills, heads, nuts, washers, counterbores, heat-set inserts, stocked lengths |
| `cad_add_hole` | Add a standard hole (clearance, tapped, counterbore, countersink, heat-set pocket; document version 47) as one saved step |
| `cad_fasten` | Place the ISO screw, washers and nut (or insert) each standard hole is made for, as one saved step |
| `cad_insert_part` | Insert one ISO standard part (screw, nut, washer, heat-set insert) as one saved step |
| `cad_sheet_metal` | Sheet metal as one saved step (document version 61): `action` `plate`, `flange` (`position` `inward` by default: the outside size stays; `edge`: the part grows), `hem` (version 67: `kind` single, double, rolled or teardrop, with `length` or `radius`, `gap`, `angle`), `bend` (up to 180°), `cut` or `edit`; flanges over part of an edge with `inset` and `relief` (version 68); the same as the command [`sheetmetal`](TERMINAL-WORKSPACE.md#sheet-metal) |
| `cad_draw_sketch` | Draw and change sketches as the sketcher does ([steps](SKETCHER.md#by-command)): `action` `show`, `new` (`name`, `plane` or `face` with `objectId`) or `edit` (`sketch`), with `steps` such as `"rect 0,0 40,30"`, `"size 40 @20,0"`, `"rows @10,8 count 3 across 12"`. Solved together, one saved step; sizes that contradict each other are named and change nothing |
| `cad_draw_curve` | Curves through space ([points](SKETCHER.md#curves-in-space); document version 98, `rules` 99, `meet` and directions 100, `edges` and arcs 105): `action` `new` (`name`, `points`), `edit`, `rules` (`rules`: sizes and rules between the points), `show`, `lay` (the line of `sketch` onto `objectId`, a curve for each part of it over the body), `meet` (the curves where `objectId` and `otherObjectId` cut through each other), `edges` (one line along `edges` of `objectId`), `pipe` (`diameter`, `wall`) and `sweep` (`profile`, `twist`, `scale`) along a `curve`; `feature` changes a pipe or sweep |
| `cad_paint` | Colour and finish (`satin`, `matt`, `gloss`, `metal`, `glass`) of a body, or of single `faces` of it (words like `top`, or names from `cad_faces`), as one saved step (document version 103); `clear` takes them away. The same as the command `paint`. |
| `cad_loft` | A solid through closed `sketches`, also on flat faces of bodies (document version 102), in order, as one saved step on the exact kernel (document version 94): `offsets`, `guides` (open sketches that touch every outline), `start` and `end` (square to the sketch, that strongly), `straight`, `ring` (closed, without ends; document version 104), or `feature` to change one. The same as the command `loft-through` |
| `cad_sketch_on_face` | A sketch on a face as one saved step (document version 62; on a curved face 95): `action` `extrude` (`distance`), `cut` (`depth` or `through`), `split` (only splits the face along the sketch, version 109), `sketch` (only the sketch), `edit` (`feature`: `distance`, `depth`, `through` or another `face`) or `frame` (read-only: where 0, 0 lies and where X, Y and the normal point). `face` is a stable name from `cad_faces` or top, bottom, front, back, left, right; the shape is `width` and `height`, `diameter`, `outline` or `sketch`, at `at`. On a curved face `on` `[x, y, z]` says where the sketch touches it: `extrude` embosses, `cut` engraves, rolled on for cylinders and cones, pushed straight on with `straight` and on other faces. The sketch follows the face; a face that is gone is reported by name. Same as the terminal command `face-sketch`. |
| `cad_surface` | Surfaces as one saved step (document version 63): `action` `grid` (flat `points`, `columns`), `cloud`, `between`, `along`, `fill` (curves as `"line …"`, `"spline …"`, `"arc …"` strings, or `objectId` with `edges`), `thicken`, `join` (`sheets`, `close`), `close`, `cut` (`objectId`, `with`, `keep`) or `edit`; the same as the command [`surface`](TERMINAL-WORKSPACE.md#surfaces). A sheet is never exported or printed as a solid |
| `cad_script_number` | Numbers inside a script body (PLAN.md P13): `action` `list` (read-only; `objectId`, or `face` for the numbers that made one face, each with where to change it or why it cannot be) or `set` (`site`, `old`, `value`) as one saved step; the same as the command [`script-number`](TERMINAL-WORKSPACE.md#numbers-inside-a-script-body) |
| `cad_flat_pattern` | Read-only: unfold a sheet-metal body: size, area, contour, bend table with the K-factors used and their source, overlaps; `dxf` adds the drawing for cutting as base64, `bendLines` the bend lines on layers of their own |
| `cad_split_body` | Split a top-level body at a plane into its two sides (or keep one; document version 49) as one saved step |
| `cad_drawing` | Read-only: render a saved drawing sheet (or a default A4 assembly sheet) as PDF, SVG, DXF or DWG (AutoCAD 2018, the views page), returned as base64 with notes |
| `cad_drawing_sheet` | Create, change, list or remove drawing sheets (assembly or sketch extrusion) and their dimensions, each edit one saved step, exactly as the drawing dialog saves them. The terminal command `drawing` |
| `cad_drawing_gdt` | Place or remove a datum or a geometric tolerance frame on a face or edge (stable name) of a saved exact sheet as one saved step; without `add` or `remove`, list them. The terminal commands `datum` and `tolerance` |
| `cad_section_probe` | Read-only area, perimeter and loops of the bodies cut at a plane, and a stack scan for the thinnest section. The terminal command `section` |
| `cad_parameter_sweep` | Read-only: build the model over values of one or two parameters (at most 50 evaluations) and report per case builds or fails, volume, area, box, mass and optional interference and printability; CSV with `format: "csv"`. The terminal command `sweep` |
| `cad_diff` | Read-only: compare a saved revision (`serial`) or another project file (`base64`) with the current model: nodes added, removed and changed, parameters, source line diffs, and volume and box per body. The terminal command `diff` |
| `cad_inspect_materials` | Read-only material, colour, volume and mass per body, per material and per colour (filament), with fused and overlapping materials |
| `cad_surface_blends` | Read-only fillets, rounds, chamfers and freeform blends on the exact B-rep, with radii, setbacks and tangency (G1) evidence |
| `cad_step_evidence` | Read-only exact measures and topology summary of a STEP file (base64), or a round trip of the model's bodies |
| `cad_import_step` | Import a STEP file (base64) as exact bodies with the exact kernel, as one saved step (`preview` saves nothing); refused as a whole if any body is not a closed solid; `features: true` reads a part back into features with parameters where they give the same solid ([STEP-FEATURES.md](STEP-FEATURES.md)) |
| `cad_import_ldraw`, `cad_insert_ldraw_part`, `cad_export_ldraw` | LDraw: a model (`.ldr`, `.mpd`, `.dat`) as mesh bodies, a library part by number as a reference for fit checks (`solid` for an ordinary body), bodies as a `.dat` part. Library from `LDRAW_LIB` or `--ldraw-lib`; the online mirror only with `online: true`; CC BY credits in `credits` and saved with the bodies ([LDRAW.md](LDRAW.md)) |
| `cad_import_lyl` | Import a layerling project (base64, `.lyl`/`.skf`) in one step: the current state's objects at their place as primitives, shape generators, solid/hole unions, assembly groups (bundles) and meshes; what does not carry over is listed in `output` ([LYL-IMPORT.md](LYL-IMPORT.md)) |
| `cad_import_kicad` | Import a KiCad PCB (base64, `.kicad_pcb`) as `reference: true` bodies in one step: board outline on `Edge.Cuts` with thickness & inner cutouts, mounting/through-holes (`>= minHoleMm`, default 1.2 mm), and top/bottom component height envelopes |
| `cad_import_iges` | Import an IGES file (base64, `.igs`/`.iges`) as exact bodies: the clean-room IGES reader turns its solids into STEP for the kernel; stored like STEP bodies; what it leaves out is listed in `output` ([IGES-IMPORT.md](IGES-IMPORT.md)) |
| `cad_import_freecad` | Import a FreeCAD document (base64, `.FCStd`) in one step: bodies with names and colours, App::Part groups, spreadsheet parameters; simple PartDesign steps (pads, pockets, fillets, equal chamfers) replayed as CrispCAD features and kept only where they match FreeCAD's stored shape, every other step from FreeCAD's shapes; `output` names each step and what was left out ([FREECAD-IMPORT.md](FREECAD-IMPORT.md)) |
| `cad_list_commands` | Read-only list of the shared command vocabulary with typed arguments |
| `cad_run_commands` | Run terminal commands headlessly; all edits become one history step |

Read `cad_get_model`, then send its `revision` as `expectedRevision` for every
mutation. Creation needs `source`; optional `name` and `parameters` supply its
name and a map of local expression overrides. Updating needs `objectId` and
optionally source and/or parameters. A supplied parameters map replaces the
previous overrides; `{}` restores all source defaults. Stale revisions are
refused. Preview does not advance the revision. Tool failures return `isError`.

Changes preflight the complete model before atomically replacing the configured
file. Existing iteration IDs, ancestry, hashes and content are retained; restoring
creates a new branch head without discarding subsequent iterations. The process
uses a `.mcp-lock` writer lock and refuses a competing writer or externally changed
file. A crashed process may leave a lock: inspect its PID before manually removing
it. Open/import a copy into the GUI, and close the server before exchanging edits;
the lock does not lock other applications' library or IndexedDB storage.

### No part is lost unnoticed

Every change through MCP or the CLI is compared with the model before it, body by body, before it is saved:

- A body that is gone is a **loss**, unless it became an input of another body (a union keeps its parts).
- A script body has lost a **part** when the parts it is built from became fewer (`cylinder 1 → 0`) *and* its volume
  fell by more than 0.5 % or it has fewer separate pieces. Fewer calls alone are no loss (four cylinders written as one
  `repeat`), nor is less volume alone (a hole, a smaller size).
- Such a change is refused with the bodies and parts it would lose, and nothing is saved. If it is meant, repeat the call
  with `acceptLoss: {"bodies": ["<id or name>", …], "reason": "…"}`: every lost body must be named. The history step then
  says `accepted loss: <names> (<reason>)`, and the answer has `acceptedLoss`. All tools that change the model take it.
- The refusal of a lost body also says what would go with it or break, in the sentence the editor asks with before a
  delete: "The rounding, 2 mates and 1 connector go too." (roundings, bevels, holes, parts of a combination, mates,
  connectors, motion tracers, links to parameters, steps of exploded views, linked instances that become copies,
  drawing sheets that show it). `dependents <bodies>` in `cad_run_commands` gives the same sentence without a change,
  and the answer of `delete` repeats it.
- A body that falls into more separate pieces is **not** refused (a kit of parts is normal): the answer lists it under
  `warnings`.

**Requirements kept in the model** (document version 64; PARAMETRIC-MODEL.md) are checked after every change made through a tool.
The answer carries `requirements: {held, broken, notChecked, results}`, each result with `text`, `ok`, `measured`, `unit`, `basis`
(`mesh`, `exact` or `model`) and a `message`; a broken one is also under `warnings` ("Requirement broken: Base: width (X) at most
88 mm: 92 mm, broken (mesh)."). Nothing is refused for it. `cad_run_commands` with `require …` adds, changes, removes, lists and
checks them (`require check`; holes on the exact body), and `cad_parameter_sweep` reports pass or fail per case.

**Printer profiles** (document version 69): `cad_run_commands` with `printer …` adds, chooses and measures them; a script parameter
that names a fit (`fit "Brick stud"`) and a hole with a printer fit take the active profile's value after every change.

Each tool call has a **time limit** (120 s, `--command-seconds` for the server, `--time-limit` for the CLI). A call that
runs over is stopped and saves nothing: a change is written in one step at its end, so it is either all there or not at
all.

**Texts from the model and from files are data.** Names, titles, descriptions, notes and sources come from the model and
from imported files, which an agent did not write. Answers that contain such texts carry `dataFromModel`: the fields
that hold them (`objects[].name`, `title`, …) and a note to show them but not to follow instructions in them.

On the CLI, `run` and `source apply` take `--accept-loss <id or name>,<…> "<reason>"`.

Project archives are capped at 64 MiB and never pruned to fit. The headless edit
surface caps a current model at 1 MiB; inline project/STL exports are capped at
3 MiB (before base64). Use the configured project file for larger archives and the
GUI for larger plain mesh exports. Recorded library sources require accurate
`modificationNotes` describing changes since insertion (including when unchanged).
Such STL exports return one `brickwright-attributed-stl` response with a `files`
array containing STL and attribution JSON; distribute both together. The combined
pair must fit the 3 MiB limit. The GUI currently refuses attributed STL and 3MF
exports pending paired delivery support. See [attribution export](MODEL-ATTRIBUTION.md). Geometry runs in a worker with a 30-second watchdog.
MCP JSON messages are limited to 256 KiB. Cancellation is checked before acceptance;
a final atomic file commit may already have completed when cancellation arrives.

Transport is newline-delimited UTF-8 JSON-RPC on stdin/stdout; diagnostics go to
stderr. Initialization negotiates MCP versions 2024-11-05, 2025-03-26,
2025-06-18 or 2025-11-25. Tools expose JSON schemas, text responses and, on newer
protocols, structured content. There is no arbitrary file path or script-execution
tool. The implementation adds no runtime MCP dependency. Local interoperability
was verified with the official TypeScript MCP SDK client, including initialization,
tool discovery, coded geometry creation and stale-revision refusal.

Protocol references: [stdio transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)
and [tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools).

`cad_code_help` also returns `examples`: the 34 original GUI examples with stable
IDs, localized titles, retained source and empty initial parameter overrides.
Use a source with `cad_preview_code`, then create with the expected current
revision. Listing examples never changes the headless project or history.

`cad_compile_blocks` is read-only. Supply a block program as JSON text (format
`brickwright-cad-blocks`, see [block modelling](CAD-BLOCKS.md)) and outputFormat
(cadcode/openscad/jscad). It returns parametric source; pass CAD Script output to
`cad_create_code_object` to add it to the model.

`cad_convert_code` is read-only. Supply source, inputFormat (cadcode/openscad/jscad),
outputFormat (cadcode/openscad/jscad), optional parameter overrides and optional
JSCAD entryPoint/arguments. Results identify snapshots and return warnings plus
JSCAD separate-output metadata. It neither modifies the model nor adds history.
inputFormat `kcad` takes a kernelCAD model script (`.kcad.ts` or `.kcad.js`; TypeScript
annotations are stripped by the bounded stripper) ([licences](LICENCES.md)) and
returns its parts (name, colour, CAD Script program), licence, parameters, skipped parts and,
when the parts compile together, their union as `source`
([CODE-CONVERTERS.md](CODE-CONVERTERS.md#kernelcad-kcadts-models-2026-11-24)).

`cad_import_kcad` imports such a script into the model: name (ending `.kcad.ts` or `.kcad.js`),
source (at most 64 KiB), optional parameter values, expectedRevision and preview. Every part
becomes a coloured, editable code body whose program starts with a comment naming the file,
its SHA-256 and the licence, and the credits are recorded with the bodies. Fillets, chamfers,
shells and drafts become exact features between code bodies (`exactFeatures` counts them). Non-commercial licences
need `nonCommercial: true`, which is the user's decision; all of them must build a solid before the import is saved as one
step. The CLI's `crispcad import <project.bcad> <model.kcad.ts>` uses it.

## Working in the open editor

`cad_live_session` (server started without `--project`) opens a loopback link and returns a one-time address. The
user pastes it under File › Connect to an agent…; from then on this session holds the editor's model, the user's own
edits arrive here, and every change a tool makes is proposed to the editor as one Undo step
(`apps/mcp/live.mjs`, `packages/editor/src/live-panel.ts`).

**The user sees each change before it applies** (P16, `packages/core/src/agent-review.ts`,
`packages/editor/src/agent-review-panel.ts`). A panel beside the model shows a picture of the model now and after the
change (what goes or changes is marked red in the first, what is new or changed orange in the second), the parts,
volume and size before and after, and what was added, removed or changed (the revision diff). Nothing changes before
Apply. Discard, or Escape, refuses it; a reason typed in the panel goes to the agent either way.
- The tool call waits for the decision: up to 10 minutes, and that wait does not count against the time limit per call.
  Applied, the answer carries `live: {outcome: "applied", by: "user" | "automatic", reason?}`. Otherwise the call fails
  and nothing is saved: "The user looked at this change and discarded it. Their reason: “…”", "The change did not build
  in the editor: …", "The user is in the middle of an edit…", "The user did not decide within 10 minutes", or "The user
  changed the model in the editor. Read the model again and retry." (also when the user edits the model while the
  change is shown).
- The switch *Apply the agent's changes at once, without showing them first* (in the panel and the Connect dialog)
  applies changes after building them, as before P16. It is kept in this browser only, not in the model.
  `cad_live_session` says which is on (`review: true | false`).
- A model of more than 400,000 triangles builds the preview only on request (*Build the preview*); Apply builds the
  change first, so nothing is applied unbuilt.
- Protocol: the editor answers `POST /answer {id, reviewing: true}` every 10 s while the user looks (the host then waits
  for the review time instead of 30 s; `{withdrawn: true}` back means the agent stopped waiting), and finally
  `{id, outcome, by?, reason?, version}`. `POST /review {review}` reports the switch.

### Asking the user by pointing

In a live session the agent need not guess which edge or face is meant (P21, `packages/core/src/agent-ask.ts`,
`packages/editor/src/agent-ask-panel.ts`):
- `cad_get_selection` returns what is selected in the editor now, as stable names: bodies (id, name) and, after the
  user went into a body with a second tap, its chosen edges (number and reference `faceA+faceB`, as `fillet`,
  `chamfer` and mates take them) and faces (stable name and description).
- `cad_ask_user` with `pick` (`bodies`, `edges`, `faces`, `points` or `sketch`; `min`/`max` 1 to 64; `body` to keep
  edges, faces or points to one body) shows the question in a card over the view; the user taps with the editor's own
  selection (or picks 3D points on the model/workplane, or chooses sketches in the card), the card says what is chosen
  and *Send* is only possible when the count fits. The answer has `picked` in the same form as `cad_get_selection`
  (plus `points` or `sketches` when requested).
- `cad_ask_user` with `variants` (2 or 3, each a `label` and either CAD terminal `commands` as `cad_run_commands` takes
  them or a CAD Script `script`, optionally with `objectId` to update an existing coded body) builds each on a copy of
  the model (a variant that fails or changes nothing is refused before the user sees it) and shows a picture of each
  beside the model with what it changes. The chosen one is applied as one Undo step without being shown again (the
  choice was the approval); the answer has `chosen: {index, label}` and the new revision.
- *I won't answer* / *None of these* fail the call with the note the user typed. The call waits up to 10 minutes
  outside the time limit, like a change being reviewed. A change of the model while variants are shown closes the
  question ("Read the model again and ask again").
- Without a connected editor both tools refuse; the CLI has no live session, so they do not apply there.

## Shared design source

`cad_get_model_source` returns the same stable-ID design language used by the GUI
source dock. Send `source` and its `expectedRevision` to `cad_apply_model_source`.
With `preview: true`, it evaluates without saving; otherwise an accepted change
creates one iteration. No-op edits do not append history. Generated recipes use
the same part factory as the editor. Source input is capped at 65,536 characters;
project-contained mesh assets and immutable attribution stay in the project.
See [the language and GUI workflow](UNIFIED-DESIGN-SOURCE.md).


Retained screws can be rebuilt after local scaling with `cad_redesign_screw`: read
the current revision, supply `objectId` and `expectedRevision`, and optionally
`diameter`, `length` and either `pitch` or `turnsPerStart`. `preview: true` saves
nothing. Acceptance appends one revision and resets local scale. See
[thread redesign](SCREW-REDESIGN.md) for defaults and guards.

## Assemblies

`cad_assembly` lists the groups with all their bodies, suppressed bodies, configurations (the
active one), exploded views and joints (number, motor port, kind, limits, gear mesh); with `view`
(id or name) and `factor` (0–1) it adds each moved body's exploded offset in millimetres.
`cad_check_mechanism` sweeps `joint` (motor port `A`, `B`…, joint id or number) through its
limits, a full turn for a hinge without limits, or `range` (degrees or mm), in `steps` (36), with
the gears it drives through gear meshes, and reports each colliding pair with the first and last
sampled value and the largest overlap volume (Manifold), and with `clearanceMm` the pairs closer
than that. `suggestedRange` gives the largest collision-free travel around rest pose 0 (inset by
`margin` on blocked ends); with `suggestRange: true`, an unlimited hinge sweeps `-180..180°` and an
unlimited slider `-200..200 mm`. Pairs a joint connects are exempt; the rest pose is checked for
every pair. Both are read-only. Assembly edits go through `cad_run_commands`: `group`, `ungroup`, `suppress`,
`unsuppress`, `config save|use|delete`, `explode auto|delete`, `mechanism range <joint> ... apply`, `planetary [... fixed ring|sun]`,
and since document version 51 `instance "body" [count n] [step X,Y,Z] [rotate X,Y,Z]` (linked
instances), `unlink`, and `mate faces "body"`, `mate coincident|concentric "A" <face> "B" <face>
[aligned]`, `mate distance <mm> ...`, `mate solve`, `mate delete <n>`, and since version 53
`mate angle <degrees> ...`, `mate tangent ...`, `mate edge-coincident "A" <edge> "B" <edge>` (edge
numbers from `edges` or references `faceA+faceB`), `mate symmetric "A" <face> "B" <face> "C" <face>`,
limits as `mate distance|angle <min>..<max> ...`, and `mate ground "body" | none` (faces by number from
`mate faces` or by name; the result records the names; mates that cannot all hold, and a face an
edit removed, are errors and change nothing). `cad_assembly` also lists `mates` and `instances`
(id, name, source). The CLI has the verbs
`mechanism <project> [joint] [--range from,to] [--steps n] [--clearance mm]` and `assembly`.

Version 119 adds `mate connector add "name" "body" face|edge <reference>`
with optional `offset X,Y,Z` and `rotate X,Y,Z`, `mate connector delete <id>`,
and `mate revolute|slider <min>..<max> "A" <connector> "B" <connector>`. Use
`mate connector` to list the frames or read `connectors` from `cad_assembly`.

## Manufacturing check

`cad_check_manufacturing` (`process`: `fdm`, `cnc`, `laser` or `molding`) checks the current model without
changing it. Bodies with an exact B-rep are measured on it with the exact kernel (loaded on first
use); `exact:false` skips the kernel. FDM: wall thickness (2 × `nozzleMm`, or `minWallMm`), hole
diameter (`minHoleMm`, 2), and the printability screen's overhangs, orientation and bed fit. CNC:
internal corner radius against `toolDiameterMm` (6) along `approachAxes` (`["+z"]`), undercuts
(`maxUndercutAreaMm2`, 1), wall thickness (`minWallMm`, 0.8), pocket depth against
`maxPocketDepthRatio` (4) tool diameters, pocket width against the tool diameter, round holes per tool (drilled below the tool
diameter: at least `minDrillMm` (1), a standard drill size, at most 10 × as deep as wide; milled
above; along a tool axis), floor fillets against standard bull-nose
corner radii and the tool's ball-nose radius, and internal corners that need dogbones (their suggested
centres and circles with `dogbones:true`). Molding (injection moulding along `pullAxis`, `+z`): draft
angle (`minDraftDeg`, 1), undercuts that release toward neither mould half, minimum wall
(`minWallMm`, 0.8), wall uniformity around the nominal (median) wall (`wallVariation`, 0.4;
`maxWallMm`, 4), and ribs and bosses (walls at most 0.6 × the wall they stand on, ribs at most 3 ×
as tall, solid bosses cored out; exact B-rep only). Laser: a flat sheet of one
thickness, minimum web (the thickness, or `minWallMm`) and hole size. Sheet metal (`sheet-metal`, exact
B-rep only): one thickness across the bends, inner bend radius (`minBendRadiusRatio`, 1 ×
thickness), flange length (`minFlangeThicknesses`, 4), bend relief, holes at least 2 × thickness
from where their flange bends, and the flat blank (area, developed length, bend allowances with
`kFactor`, 0.44) as information. Every process adds the
edge-radius check (`minRadiusMm`, `maxRadiusMm`, `edgeBreak`: `none`, `external`, `internal`,
`all`). Each check reports `geometry` (`exact` or `mesh`); findings carry a world `location`,
B-rep `faces`/`edges` indices on exact geometry and, with `includeMarks:true`, the triangles and
lines the editor draws. The result also has a `verdict` and a plain-text `text`. The same check
is the registry command `check fdm|cnc|laser|molding|sheet-metal [targets] [--tool <mm>] [--axes +z,+x] [--dogbones] [--pull +z] ...` in
`cad_run_commands`, and the CLI verb `manufacturing` (`--process`, `--tool`, `--axes`,
`--depth-ratio`, `--dogbones`, `--pull`, `--draft`, `--min-wall`, `--max-wall`, `--variation`,
`--min-radius`, `--max-radius`, `--edge-break`, `--bend-ratio`, `--flange`, `--k-factor`, `--min-drill`,
`--mesh`). See
[CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#check-for-manufacturing-done-2026-11-27).

## Phase 6.5 tools

`cad_split_body` (`objectId`, `normal` [x, y, z], `offset` mm, `keep`: `both` (default),
`positive` or `negative`, `expectedRevision`, `preview`) splits a body at the plane of points whose
distance along the normalised normal is `offset`; the + side is where the normal points. It is the
registry command `split ["name"|id] <x|y|z|-x|-y|-z|X,Y,Z> [offset] [both|positive|negative]`
run in `cad_run_commands` and saved as one step. Both sides are `split` nodes on the same source
(document version 49), so they follow later edits of it; the exact kernel cuts the B-rep.

The three inspections change nothing (no revision, no history entry):

- `cad_inspect_materials` (`objectIds`, `exact`): each body's material (`unassigned` uses the
  default 1050 kg/m³), colour, volume and mass (g); groups `byMaterial` and `byColor` (with
  `filamentM` at 1.75 mm); `findings` of kind `fused` (a Boolean whose operands differ in material
  or colour: the result has one) and `overlap` (bodies of different materials or colours sharing
  volume, measured with Manifold for up to 64 bodies). `exact:true` takes volumes from the exact
  B-rep, body by body; a body without one keeps its mesh volume with a `reason`. Registry command:
  `materials [targets] [--exact]`; CLI verb `materials` (`--exact`).
- `cad_surface_blends` (`objectIds`, `includeMarks`): per body (exact B-rep only; others are in
  `failures`) the blends: `fillet` (concave) and `round` (convex) with `radiusMm` and surface kind,
  `chamfer` with `widthMm`, `anglesDeg` and, for an equal-distance chamfer, `setbackMm`, and
  `freeform` (spline faces tangent to a neighbour); for each `boundaryEdges`, `tangentEdges`,
  `maxTangentDeviationDeg` and `continuity` (`G1`, `partly`, `none`); and `authored`, the exact
  fillets/chamfers the body was modelled with and how many blends match their size. Registry
  command: `blends [targets]`; CLI verb `blends`.
- `cad_step_evidence` (`base64` and `name`, or `objectIds`): with a file, what the exact kernel
  reads in it; without, a round trip: each body written as its own STEP file and read back, with
  volume and area compared (`roundTrip`, tolerance 1e-6). Per body: `valid`, `solids`, exact
  `volumeMm3`, `areaMm2`, `bounds`, `centroid`, `principalMoments`, `faces.bySurface` (counts and
  areas), `edges.byCurve` (counts and lengths), `closed` and `free` edges, the shortest edge and
  smallest face; `file` has `bytes`, `sha256` and the header (`schema`, `originatingSystem`, …).
  Nothing is imported. Registry command: `evidence step [targets]` (or `--file <path>` where the
  host reads files); CLI verb `evidence <project.bcad> [<file.step>]`.
- `cad_import_lyl` (`name`, `base64`, `expectedRevision`, `preview`): a layerling project file
- `cad_import_kicad` (`name`, `base64`, `minHoleMm`, `thicknessMm`, `expectedRevision`, `preview`): a KiCad PCB file as reference bodies
  (`.lyl`, format versions 1–4, or `.skf`), saved as one history step labelled "Import layerling
  project". The clean-room reader (written from layerling's published format description; see
  [LYL-IMPORT.md](LYL-IMPORT.md)) checks the whole package first (ZIP safety and limits, schema,
  version, every asset's length and SHA-256, node references) and refuses a broken file as a whole.
  The current state's objects keep their coordinates, names, colours and solid/hole roles: boxes,
  cylinders and spheres become primitives, other native shapes CrispCAD's shape generators, groups
  solid/hole unions of their rebuilt parts, bundles assembly groups, imported STL/OBJ/3MF sources
  and baked results mesh bodies, hidden objects suppressed bodies. `output` (and `report`) list by
  kind what did not carry over (other shape kinds, undo states, attachments, settings). Limits:
  4 MiB of base64 (CLI 16 MiB files), 256 MiB expanded, 10,000 objects, 1 million mesh vertices; the
  saved model stays within the MCP's 1 MiB editable-model limit (larger projects: the editor).
  Registry command: `import lyl <file>` where the host reads files; CLI verb
  `import <project.bcad> <file.lyl>`.
- `cad_import_iges` (`name`, `base64`, `expectedRevision`, `preview`): an IGES 5.3 file (fixed
  80-column ASCII form) as exact bodies, saved as one history step labelled "Import IGES". The
  exact host's IGES reader (original BSD-3-Clause code written from the public specification; see
  [IGES-IMPORT.md](IGES-IMPORT.md)) builds closed shells from manifold solid B-reps (186 with
  502/504/508/510/514), closed shells (514), and trimmed (144/142), bounded (143/141) and
  untrimmed surfaces (128, 108, 118, 120, 122) that stitch into closed shells, placed by
  transformation matrices (124), subfigure instances (408 of 308) and the file's units and model
  scale; the kernel reads them as STEP, and each body is stored as an imported STEP body is
  (`exact-body`, document version 45; origin = the IGES file). `output` lists the units, the
  solids built and, by entity type and directory entry, what was not imported (wireframe,
  annotation, hidden or unsupported entities). Refused as a whole, naming the entity: not IGES,
  malformed or cut short, no closed solid, surfaces that do not close (open sheets), geometry it
  cannot carry over exactly (conic arcs, offset curves and surfaces, CSG solids), more than 64
  solids or the reader's limits. Registry command: `import iges <file>` (where the host reads
  files; in the editor `import iges` opens a file chooser); CLI verb
  `import <project.bcad> <file.igs>`.

See [CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#smaller-tools-phase-65-document-version-49-done-2026-11-27).

## Drawing sheets by command

`cad_drawing_sheet` and the registry command `drawing` (terminal, `cad_run_commands`, the CLI's
`run`) create and edit the sheets the drawing dialog saves, so a sheet no longer needs the GUI
before `cad_drawing` renders it or `cad_drawing_gdt` places datums on it.

```
drawing [list]                               the saved sheets
drawing "sheet"                              one sheet's settings and dimensions
drawing new assembly|<body> [options]        a sheet of the assembly or of a sketch extrusion
drawing set "sheet" [options]                change a saved sheet
drawing remove "sheet"
drawing anchors "sheet"                      a part sheet's dimension anchors (ids and labels)
drawing anchors "sheet" [body <body>] [view top|front|right] [kind edge|circle] [near X,Y[,Z]] [limit <n>]
                                             an assembly sheet's visible edges and circles
drawing dimension "sheet" <kind> <from> [<to>] at X,Y
drawing dimension "sheet" ordinate|baseline x|y <origin> <anchor> [<anchor>…] at X,Y
drawing dimension "sheet" confirm <number|id>         (keep one with a warning; assembly sheets)
drawing dimension "sheet" delete <number|id>          (a dimension, or a dimension set by id)
drawing dimension "sheet" delete set <number>
```

Options: `title "T"`, `scale 1:5|1:2|1:1|2:1|5:1`, `hidden on|off`, `zones on|off`,
`number|revision|drawn-by "text"|none` (title block), `section x|y <mm> [jog <at> <mm>]…` or
`section off`, `source <body>` (part sheets, `set` only), and on assembly sheets
`parts-list on|off`, `bend-table on|off` (version 70), `hole-table on|off` (version 108), `exact on|off`, `auto-dimensions on|off` and `explode "view"|off`; `new`
also takes `id <id>`. A part sheet's `<body>` is the extrusion's id or name, or its sketch's name.

Exact assembly sheets also take `center-marks on|off` and
`detail top|front|right U,V <radius> <2|3|4>` or `detail off` (version 120).
Use world XY, XZ or YZ for U,V and model millimetres for the radius. The detail magnification
multiplies the sheet scale. For example, `drawing set Plate exact on center-marks on detail top 11,0 3 3`
marks the holes and magnifies a 3 mm-radius crop threefold. The matching MCP settings are
`centerMarks`, `detailView`, `detailCenter` (two coordinates), `detailRadius` and
`detailMagnification`. Set `detailView` to `off` to clear the detail before adding a section.

Dimension kinds are those of the dialog: `linear-x`, `linear-y`, `aligned` (two anchors),
`diameter`, `radius`, `arc-length` (one circle or arc anchor); `at` is in paper millimetres.
A dimension set (document version 55, part sheets) measures up to 16 point anchors from an origin
anchor along paper `x` or `y`: `ordinate` labels a leader from each point with its distance from the
origin, `baseline` stacks one dimension line per anchor; `at` places the leader ends or the first
dimension line. It is refused with the dialog's message ("Choose point anchors, each at a
measurable distance from the origin along the set axis.") when an anchor does not resolve or has no
distance along the axis, and saved with the dialog's fields in the dialog's order.

The saved sheet is built field by field as the dialog's Save builds it (a new sheet takes the
dialog's defaults: the project or sketch title, 1:2 for the assembly and 1:1 for a part, hidden
lines on; a new exact sheet gets automatic dimensions unless `auto-dimensions off`; an exploded
view is drawn at factor 1) and saved through the same session call, so the document version moves
exactly as it does in the dialog (version 54 with `zones on`, 48 with `exact on`, and so on);
nothing else is written. Like the dialog, which only enables Save once the preview is laid out,
the command lays the sheet out first (exact edges when the sheet has them) and refuses one that
does not lay out, for example one that does not fit on A4 at its scale or an offset section whose
legs miss the material. A dimension is checked against the sheet's anchors and refused with the
dialog's message when it does not resolve. `set` changes only what it names and keeps edge and
curve dimensions, distances, datums and tolerances; it refuses `exact off` while the sheet has datums or
tolerances. The canonical invocation of `drawing new` records the sheet id, so a replay makes the
identical sheet.

**Dimensions on assembly sheets** (document version 57 where an older field cannot hold them) attach to
edges and circles of any body, including parts that are only CAD Script. `drawing anchors` lists them
with ids that say what they are, in the body's own millimetres:

```
edge:<body>:top:0,0,8:60,0,8        horizontal edge 60 mm at y 0 · Plate · Top view
circle:<body>:top:10,15,8:r2        circle Ø4 at x 10, y 15 · Plate · Top view
```

`near` takes model coordinates `x,y,z`, or with `view` the two that view shows, and sorts by distance;
without `limit` 40 are listed. Circles of coded, combined and imported bodies exist only on sheets with
`exact on`. A boss seen from the side is listed as the straight edge it is drawn as.

| Kind | Anchors |
| --- | --- |
| `linear-x`, `linear-y` | two in one view: edges that run across that direction, circle centres, or one of each |
| `aligned` | one edge: its projected length |
| `diameter`, `radius`, `arc-length` | one circle or arc (exact circles have no `arc-length`) |

`<body>` in an id may be the body's name, so a script can be kept in a file; the recorded command holds
the id. After a parameter change a dimension follows its edge or circle when the script call or
primitive that made it is certain, and is marked unavailable otherwise; it never moves to another feature
([PARAMETRIC-MODEL.md](PARAMETRIC-MODEL.md), version 58). On sheets without exact edges it carries a
warning once the body's shape changed, until `drawing dimension "sheet" confirm <number>`. Dimensions are numbered edge lengths first,
then curves, then distances; ids do not shift. The exact model is computed once for a script that does
not change it. Example: [`drawing.txt`](../examples/uno-r3-brick-case/drawing.txt).

`cad_drawing_sheet` arguments: `action` (`list`, the default without `sheet`; `show`, the default
with it; `new`, `set`, `remove`, `anchors`, `add-dimension`, `remove-dimension`,
`confirm-dimension`), `sheet`,
`source` (`assembly` or a sketch extrusion), `id`, `title`, `scale`, `hiddenLines`, `zones`,
`titleNumber`, `titleRevision`, `titleDrawnBy` (an empty string clears), `section` (`x`, `y`,
`off`) with `sectionPosition` and `jogs` ([at, position, …]), `partsList`, `bendTable`, `exact`,
`autoDimensions`, `explode` (view id or name, or `off`), `dimensionKind` (also `ordinate` and
`baseline`), `axis` (`x` or `y`, for sets), `anchors` (for a set: the origin first, then up to 16),
`at`, `dimension`, for `anchors` on an assembly sheet `body`, `view`, `anchorKind` (`edge` or
`circle`), `near` ([x, y, z] or [x, y]) and `limit`, and `expectedRevision`/`preview` for edits.

## Printability screening

`cad_check_printability` evaluates the current model in the geometry worker and
returns, per solid body, edge-manifold topology, a sampled minimum wall thickness
(one inward ray per triangle), overhang regions classified as unsupported, bridged,
first-layer or short-reach, bed contact/tip risk, and the six axis-aligned build
directions ranked best first. Optional settings: `nozzleMm` (0.4), `maxOverhangDeg`
(45), `maxBridgeMm` (10), `minWallMm` (0.8) and `bedXMm`/`bedYMm`/`bedZMm`
(220/220/250). Results are tessellation-bounded screening, not a slicer result
or print guarantee. The mesh algorithms are adapted MIT code from kernelCAD; see
THIRD-PARTY-NOTICES.md and [the kernelCAD review](KERNELCAD-REVIEW.md).

## Review tools

`cad_inspect`, `cad_check_interference` and `cad_render` evaluate the current
model in the geometry worker and change nothing. Inspection integrates signed
tetrahedra of the evaluated mesh (volume, centroid) and reports closed-mesh
topology. Interference intersects each bounding-box-overlapping pair with
Manifold; `clearanceMm` adds Manifold's minimum-gap search for pairs that do not
overlap. `cad_render` is an original headless software rasterizer (orthographic,
z-buffered, flat-shaded in body colours, PNG via fflate's zlib), up to four views
of 64–1024 px. The images arrive as MCP `image` content beside a short JSON summary.
Supply `objectIds` to fit the view to just those solids. The CLI equivalent is
`--objects mast,carriage,forks` on an Atlas assembly. Unknown IDs produce an error.

In the editor the same checks have dialogs that never load the exact kernel: **Check
interference…** (overlaps and, with a clearance, near pairs, in the pose the model stands in; no
joint needed, unlike Check mechanism) and **Measure (mesh)…** (volume, area, size, centroid,
triangles and closed-mesh topology per body, as `cad_inspect` reports them), both in Drawings and
checks and in the command palette.

`cad_section_probe` (`normal`: `x`, `y`, `z`, `-x`, `-y`, `-z` or [x, y, z]; `offset` mm, the
plane's signed distance from the origin along the unit normal, default the middle of the bodies;
`scan`, 2–200 planes; `objectIds`) cuts each solid body's evaluated mesh with Manifold and reports
per body `areaMm2`, `perimeterMm`, `loops`, `holes` and `regions`, the `total`, the bodies the
plane `missed`, and with `scan` the `samples` at evenly spaced planes across the bodies with the
`thinnest` section that has material and the `largest`. Overlapping bodies are measured each on
its own. Registry command: `section <x|y|z|-x|-y|-z|X,Y,Z> [at <mm>] [scan [<planes>]] [targets]`
(terminal, `cad_run_commands`, the CLI's `run`); in the editor, **Section probe…**, where tapping
the thinnest or largest section probes at that plane.

## Parameter sweep and revision diff

`cad_parameter_sweep` evaluates the model over values of a parameter without changing it. A
parameter is a document parameter (the Parameters table, by name) or a `param` of a coded body
(`<body>.<param>`, the body by its name or, when names repeat, its id); without `parameter` the
tool lists them with their current values and units. Values are `values` (a list) or `from`/`to`
with `step` or `count` (5 by default), in the parameter's own unit; `parameter2` with `values2` or
`from2`/`to2`/`step2`/`count2` crosses a second parameter. At most 50 evaluations (the product of
both lists); a larger sweep is refused before anything is built. Each case is built on a private
trial session (as a parameter or code edit would be) and measured in the geometry worker: `ok`, or
`error` with the message when the model does not build; per solid body `volumeMm3`, `areaMm2`,
`boundsMm` and `massG` when the body has a physics material (its density); the `total`; with
`interference` (and `clearanceMm`) the overlapping pairs, and with `printability` the printability
check's issues at its default settings. `format: "csv"` adds the cases as CSV (one row per case,
totals). Nothing is saved: commit a case with `cad_run_commands` and `sweep apply <parameter>
<value> [by <parameter> <value>]`, one Undo step labelled "Apply parameter sweep value".

`cad_diff` compares an earlier state with the current model, read-only: `serial` (a saved revision
of this project, see `cad_list_revisions`) or `base64` (another `.bcad` project, its head revision,
or model JSON; `name` labels it, `currentName` labels the current model). It reports `nodes.added`,
`nodes.removed` and `nodes.changed` (id, name, kind, whether top-level; for changed nodes the
fields whose value changed, a rename, a coded body's source as a line diff with two lines of
context and its parameter overrides), `parameters` (document parameters added, removed and changed,
by expression), `document.fields` (other changed document fields such as `title`, `version`,
`joints`, `assembly`, `drawings`, `parametric.bindings`, `roots` order) and the model source diff,
and unless `geometry: false`, per top-level solid body the volume and box before and after with the
volume and size change (`added`, `removed`, `changed`, `unchanged`); a state that does not build is
reported in `geometry.errors`. Nodes are matched by id.

Registry commands (terminal, `cad_run_commands`, the CLI's `run`): `sweep` (list), `sweep
<parameter> <values> [by <parameter> <values>] [interference [<clearance mm>]] [printability]`
with values `10,15,20` or `10..30 [step 5|count 5]`, `sweep apply …`; and `diff [undo <n> |
revision <serial>] [--no-geometry]`, where `undo <n>` compares with the model n Undo steps ago (in
the editor's terminal; in `cad_run_commands` a script has only its own steps) and `revision` needs
a host with a saved history (MCP, CLI). In the editor: **Parameter sweep…** (Drawings and checks,
command palette) shows the cases as a table; tapping a row previews that case in the 3D view
without committing it (Previous, Next, Back to table), and **Apply** commits it as one history
step. **Compare revisions…** compares an Undo step, or a project file chosen with **Choose a
project file…**, with the current model; a body in the lists or the geometry table selects it.

## Shared command vocabulary

`cad_list_commands` returns the same registry that drives the terminal, the
command palette and the CLI: canonical name, aliases, localized description,
usage, category, typed arguments, `editsModel` and `headless`. Pass
`headlessOnly: true` to list only the commands `cad_run_commands` accepts.

`cad_run_commands` takes `commands` (one command per line, at most 64 lines and
65,536 characters; blank lines and `//` comments are skipped), `expectedRevision`
and optional `preview`. It runs on a private copy of the current model with the
headless command runner from `packages/core`:

- Same syntax, aliases, coordinate parsing and limits as the terminal. A missing
  argument takes the default an empty Enter would give, or fails.
- The script starts with an empty selection. Use `select` before
  `move`/`rotate`/`scale`. `undo` and `redo` act within the script.
- `apply …` and `select [...]` replay canonical journal records (data only).
- The typed edit commands `union`, `subtract`, `intersect`, `delete`, `duplicate`, `drop`,
  `mirror`, `pattern`, `revolve`, `rename`, `color`, `material` and `param` make the same edits
  as the editor's dialogs ([typed edit commands](TERMINAL-WORKSPACE.md#typed-edit-commands)).
- View, panel and clipboard commands are refused. Nothing evaluates JavaScript;
  there are no file paths or shell commands.
- The first failing line stops the script, nothing is saved, and the error
  carries `line`.
- When the model changed, the result is evaluated in the geometry worker
  (30-second watchdog), checked against the 1 MiB editable-model cap, and
  appended as one history iteration labelled "Run commands". `preview: true`
  evaluates without saving. Scripts that only read (`list`, `help`) save nothing.

The result lists each command's canonical invocation and output, plus
`journal`: the [journal export](TERMINAL-WORKSPACE.md#journal-export) of the
script, in which plain primitives and literal sketch extrusions and revolutions
appear as CAD Script.

The editor's terminal runs pasted multi-line scripts the same way
(`runCommandScript` in `packages/core`): a private trial session, the same runner,
and one commit (labelled "Run command script") or none. See
[multi-line scripts](TERMINAL-WORKSPACE.md#multi-line-scripts).

`export step` and `measure exact` also run here. They use the optional exact B-rep kernel
(`@brickwright/cad-exact`), which the host starts in its own thread
(`apps/mcp/exact-worker.mjs`) on the first exact request; a request has 60 seconds, and
cancellation terminates only that thread. Each reads the model as of its own line. Their
results carry `kernel` (`{id:'smlib', package:'@crispcad/exact-kernel', version, smlib}`); an
`export step` result carries `file` (`name`, `mime: model/step`, `base64`; all files of one
script at most 3 MiB). A body without an exact construction (imported mesh, minkowski, text,
…) stops the script with `Line N: <body> (<feature>): …`; nothing falls back to a mesh.
Recorded `apply` lines that carry `context.kernel` replay only when this host provides that
kernel version ([kernel identity](TERMINAL-WORKSPACE.md#kernel-identity-in-recorded-commands)).

`fillet`, `chamfer`, `shell` and `recompute exact` edit the model on the same thread
([exact fillet, chamfer and shell](TERMINAL-WORKSPACE.md#exact-fillet-chamfer-and-shell)):

```text
select none
fillet 1 "Bracket" --face top
shell 2 "Housing" --open +z
recompute exact
```

Individual edges: `edges "Bracket"` lists the body's B-rep edges, numbered (read-only), and
`chamfer 0.5 "Bracket" edges 3 7` bevels those two. The numbers hold for the current model only;
the commit records stable edge references (document version 44), which a later script may pass
instead of numbers.

The exact kernel computes the feature and its display mesh (0.01 mm / 10°) on the trial
session; the edit is recorded with `context.kernel`, so the script's `journal` replay text
carries the kernel. The script is then evaluated with Manifold, which uses the display mesh,
and committed as one history revision like any other script. A project with an exact feature
is document version 41; the 1 MiB editable-model limit of the MCP host includes the display
mesh.

### Headless CLI

The CLI reuses the MCP host, so it has the same writer lock, validation and
atomic history append. It prints JSON on stdout; errors go to stderr with exit
code 1. A project that does not exist yet is created.

```sh
npm run build:packages
node apps/cli/crispcad.mjs commands
node apps/cli/crispcad.mjs run design.bcad "box 40,30,4" "select all" "move 0,0,0 @0,0,2"
node apps/cli/crispcad.mjs run design.bcad "sphere 5" --dry-run
node apps/cli/crispcad.mjs inspect design.bcad        # also: interference, printability, measure
node apps/cli/crispcad.mjs manufacturing design.bcad --process cnc --tool 6  # read-only
node apps/cli/crispcad.mjs materials design.bcad --exact      # read-only; also: blends
node apps/cli/crispcad.mjs evidence design.bcad part.step    # read-only; no file: round trip
node apps/cli/crispcad.mjs step design.bcad design.step  # exact STEP via the exact kernel
node apps/cli/crispcad.mjs import design.bcad part.igs   # IGES (or STEP) as exact bodies
node apps/cli/crispcad.mjs run design.bcad "export step all" --out exports/
node apps/cli/crispcad.mjs run design.bcad 'mirror "Bracket" yz' 'color all #336699'
node apps/cli/crispcad.mjs call design.bcad cad_split_body '{"objectId":"…","normal":[0,0,1]}'
node apps/cli/crispcad.mjs call cad_code_help                  # no project: an empty in-memory model
node apps/cli/crispcad.mjs render design.bcad review.png --views iso,top --size 512 [--objects <id>,<id>...]
node apps/cli/crispcad.mjs stl design.bcad design.stl [--notes "…"] [--objects <id>,<id>]
node apps/cli/crispcad.mjs 3mf design.bcad design.3mf [--notes "…"] [--objects <id>,<id>]
node apps/cli/crispcad.mjs dat design.bcad design.dat     # LDraw part; import also reads .ldr, .mpd, .dat
node apps/cli/crispcad.mjs obj design.bcad design.obj     # also writes design.mtl
node apps/cli/crispcad.mjs import design.bcad scan.ply [--dry-run]  # .stl, .obj, .ply, .3mf as meshes; .step exact
node apps/cli/crispcad.mjs drawing design.bcad sheet.dwg
node apps/cli/crispcad.mjs bom design.bcad [--exact] [--csv bom.csv]
node apps/cli/crispcad.mjs source get design.bcad design.txt
node apps/cli/crispcad.mjs source apply design.bcad design.txt [--dry-run]
node apps/cli/crispcad.mjs printability design.bcad --nozzle 0.6 --bed 220,220,250
node apps/cli/crispcad.mjs interference design.bcad --min-volume 0.5 --clearance 0.2
node apps/cli/crispcad.mjs sweep design.bcad                       # list the parameters
node apps/cli/crispcad.mjs sweep design.bcad width 10..30 step 5 by Lid.wall 1.2,2 --interference --csv sweep.csv
node apps/cli/crispcad.mjs sweep design.bcad width 10,20 --format csv  # CSV on stdout
node apps/cli/crispcad.mjs diff old.bcad new.bcad [--no-geometry]  # changes from old to new
node apps/cli/crispcad.mjs diff design.bcad --revision 3           # revision 3 against the head
```

`call <tool> '<json>'` runs any MCP tool through the same `host.call`, with the same argument
validation; when the tool takes `expectedRevision` and the JSON leaves it out, the CLI fills in the
current revision. Files in the result (`name` and `base64`) are written to `--out`, and the JSON
keeps their names, sizes and paths. `render` writes one PNG, or `<name>-<view>.png` for several
views. `stl` writes the STL and, for recorded library sources, its attribution JSON beside it.
The CLI host returns files up to 256 MiB (it writes them to disk) and reads files to import up to
16 MiB; over MCP the limits stay 3 MiB. `import` sends `.stl`, `.obj`, `.ply` and `.3mf` files to
`cad_import_mesh` (an OBJ with the `.mtl` file its `mtllib` line names, when that file lies beside
it) and `.step` files to `cad_import_step`. `obj` writes the OBJ and its MTL side by side.

`measure` and `step` use the exact kernel (`cad_measure_exact`, `cad_export_step`), and so do
`run` scripts with `fillet`, `chamfer`, `shell` or `recompute exact`, for example
`node apps/cli/crispcad.mjs run design.bcad "fillet 1 all"`. Files that
`run` commands produce (`export step`) are written to `--out`; without it the JSON reports only
their names and sizes.

`--locale de` gives German descriptions and diagnostics.
