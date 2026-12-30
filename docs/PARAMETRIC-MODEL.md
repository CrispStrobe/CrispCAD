# Parametric modeling contract

Implemented milestone, 2026-11-13. This is the shared model for the standalone
app and future Brickwright/CrispMesh hosts. The BSD core owns definitions and
validation; the geometry worker evaluates them. No new dependency was added.

## Definitions, evaluated geometry and saved iterations

These are three different things:

1. **Design definitions** are canonical: named dimensions, bounded arithmetic
   expressions, analytic sketches, feature inputs, transforms and retained boolean
   operands. IDs identify constructions, not their current tessellation.
2. **Evaluated meshes** are disposable output. Manifold evaluates a validated
   definition; rendering, STL/3MF and Jolt preparation consume that output. A mesh
   must not become the only source of an editable sketch or feature.
3. **Model iterations** are immutable snapshots of the complete definition. They
   preserve design inputs and branches. The feature dependency graph describes
   one snapshot; it is not the user's undo list or their saved iteration list.

Existing primitives and booleans remain editable and can coexist with sketch
features. Parametric modeling stays optional. Importing an STL does not infer a
sketch or recover the author's dimensions.

## Saved schema

Document **version 3** adds `sketches` and the `extrusion` node kind. Versions 1
and 2 remain readable without conversion to meshes. Merely opening an old model
does not change its version. Adding a sketch upgrades only the current document;
old history snapshots remain in their original format. Older applications reject
version 3 rather than opening a damaged approximation.

```ts
type FeatureScalar = number | string; // literal mm, or a unit-aware expression
interface PlanarSketch {
  version: 1;
  id: string;
  name: string;
  plane: 'XY' | 'XZ' | 'YZ' | { face: string };  // a flat face by its stable name: version 62, below
  profile:
    | { kind: 'rectangle'; id: string; width: FeatureScalar; depth: FeatureScalar }
    | { kind: 'circle'; id: string; radius: FeatureScalar; segments: number };
}
interface ExtrusionFeature {
  kind: 'extrusion';
  featureVersion: 1;
  sketchId: string;
  distance: FeatureScalar;
  symmetric: boolean;
  // Normal SolidNode identity, name, color, transform and physics also apply.
}
```

Sketch/profile and feature IDs survive editing and recomputation. One sketch may
feed multiple extrusion features. Its ID is independent of the feature's ID.
The current model has one solid output per solid node; the feature output uses
that node's stable ID. A boolean retains its input nodes and gains its own output
ID. Combining articulated bodies still requires detaching their joints.

A rectangle is centered about the sketch origin and stays closed and orthogonal
by construction. A circle stays centered and closed, with an analytic radius and
explicit 12–256 segment tessellation. These are constrained profile templates,
not a general sketch constraint solver. Local `(u,v,n)` maps to `(x,y,z)` as:

| Plane | Mapping | Positive extrusion |
| --- | --- | --- |
| XY | `(u,v,n)` | +Z |
| XZ | `(u,-n,v)` | −Y |
| YZ | `(n,u,v)` | +X |

Extrusion distance is positive. Symmetric extrusion spans `−distance/2` to
`+distance/2`; otherwise it starts at the sketch plane. Normal node transforms
apply afterwards. Position/rotation/scale can use existing expression bindings.

Sketch dimensions and extrusion distance accept numbers or the same expressions
as named parameters, such as `plateWidth / 2` or `thickness + 2 mm`. Bare numbers
use mm. Expressions never execute JavaScript. Units, bounds and all referenced
parameters are validated before committing. See [PARAMETERS.md](PARAMETERS.md)
for expression syntax and limits. Up to 256 sketches are supported within the
existing 16 MiB snapshot and 2000 solid-node budgets.

### Document versions

The document `version` is the oldest schema that can represent the document, not the version
of the application that saved it. Opening or saving never changes it; an edit raises it only
when it adds something an older schema cannot hold (a sketch: 3, a mirror: 13, a pattern: 14,
an artwork-linked sketch: 39–40, …). Older applications refuse versions they do not know
instead of opening an approximation, and nothing is ever downgraded. So a project keeps opening
in older builds until it uses a newer feature.

**Version 41 (2026-11-25) adds `exact-feature` nodes**: exact fillet, chamfer and shell built
by the optional exact B-rep kernel. A project that has none keeps its version (40 or lower) and
stays readable by builds that predate 41; adding the first exact feature raises it to 41. Undo
returns to the earlier version, and history revisions keep the version they were saved with.

**Version 42 (2026-11-26) adds CAD Script revision 2: ruled lofts.** A code object's
`program.version` may be 2, which builds `loft` side quads as ruled surfaces instead of two
triangles along a fixed diagonal ([CODE-MODE.md](CODE-MODE.md#language-revisions)).
`checkDocument` accepts revision 2 only in version 42 documents. A document reaches 42 only
when it holds a revision-2 program, that is a program that calls `loft` and was created or
edited since revision 2, or whose lofts were upgraded with **Upgrade lofts to ruled
surfaces** (one Undo step). Programs without `loft` are stored as revision 1, so projects
without lofts keep their version, and saved revision-1 lofts keep their triangulated
geometry, byte for byte, until the user upgrades them. Builds that predate 42 refuse such a
document rather than building its lofts along the diagonal.

**Version 43 (2026-11-26) adds CAD Script `smoothLoft`**, the smooth (cubic) surface through
three or more loft sections ([CODE-MODE.md](CODE-MODE.md#smooth-lofts)). `checkDocument` accepts
a program that calls `smoothLoft` only in version 43 documents; a document reaches 43 only when
such a program is added or edited in, and Undo returns to the earlier version. `smoothLoft` is
the same in both CAD Script revisions, so it changes no program revision and no saved geometry.
Builds that predate 43 refuse such a document (and the function).

**Version 44 (2026-11-27) adds edge references to exact features**: a fillet or chamfer may
round or bevel chosen edges, `edges: {references: [...]}`, instead of every edge or one face's
edges. `checkDocument` accepts references only in version 44 documents; a document reaches 44
only when such a feature is added or edited in (Undo returns to the earlier version). Features
with `'all'` or a face selector keep version 41 and are lowered exactly as before: faces are named
only for features that hold references. Builds that predate 44 refuse such a document.

```ts
interface ExactFaceSelector { faceNormal: [number, number, number]; outermost?: true }
// Version 44. Face names: `<leaf node id>:f<k>`, since version 59 also `<leaf node id>:g<token>` (below),
// prefixed `<pattern id>#<copy>/` per pattern copy.
interface ExactEdgeReference { faces: [string, string]; index?: number; of?: number; ends?: string /* 59 */ }
// Version 60: a face by its name stands for every piece a later cut made of it.
type ExactFaceChoice = ExactFaceSelector | { face: string };
interface ExactFeature {
  kind: 'exact-feature';
  featureVersion: 1;
  source: string;                       // the body it rounds, bevels or hollows
  operation: 'fillet' | 'chamfer' | 'shell' | 'draft' /* 60 */ | 'sheet' | 'flange' | 'bend' | 'cutout' /* 61, below */ | 'hem' /* 65, below */ | 'thicken' | 'join' | 'cut' /* 62, 63, below */;
  size: FeatureScalar;                  // radius, distance or wall thickness (mm), draft angle (degrees)
  edges?: 'all' | ExactFaceSelector     // fillet and chamfer only
    | { references: ExactEdgeReference[] };  // version 44: chosen edges
  openFaces?: ExactFaceChoice[];        // shell only: 1–6 removed faces; none (60): a closed shell
  direction?: 'outward';                // 60, shell: walls around the source, which stays as the cavity
  corners?: 'round' | 'sharp';          // 60, shell: the new side where faces grow apart (default: the kernel's choice)
  distance2?: FeatureScalar;            // 60, chamfer: the other leg, or
  angle?: FeatureScalar;                //   the angle between the bevel and the measuredOn faces
  measuredOn?: ExactFaceChoice[];       //   the faces `size` is measured on (every edge lies on one)
  faces?: ExactFaceChoice[];            // 60, draft: 1–64 faces to tilt
  neutral?: ExactFaceChoice | { origin: Vec3; normal: Vec3 };  // 60, draft: where they keep their size
  display?: { sourceKey: string; positions: number[]; indices: number[] };
  // Normal SolidNode identity, name, color, transform and physics also apply.
}
```

- Selectors follow the kernel interface: every edge, or the edges of one planar face chosen by
  outward normal (`outermost` takes the furthest matching face); shell faces are removed by
  outward normal. Normals are in the frame the source is placed in.
- Edge references (version 44, `packages/core/src/exact-edge-references.ts`): when the exact
  backend lowers the source of a feature that holds references, every face of every leaf
  construction (box, cylinder, sphere, extrusion, revolution, code object) is named
  `<leaf id>:f<k>` (k: the face's position on the freshly built leaf), and each pattern copy
  prefixes its faces with `<pattern id>#<copy>/`. The exact kernel keeps a name on the face and on
  its pieces through Booleans, transforms, mirrors and nested exact features; faces an operation
  makes anew (a fillet's round) have none. An edge is named by the sorted names of the two faces
  it bounds; where several edges bound the same two faces, `index` of `of` records which one, in
  the order of their sample centroids (x, then y, then z). Each recompute resolves the references
  on the current B-rep. Parameter edits move faces but keep their names, so the reference finds
  its edge again. If the two faces no longer meet, or meet at another number of edges than `of`,
  the recompute fails with `stale-edge-reference` (the message names the faces) and the feature
  stays stale; no other edge is picked. Paste, duplicate and regenerate rewrite the node ids in
  face names, and `exactFeatureKey` replaces them by their position in the source subtree, so a
  pasted feature keeps its display mesh.
- **Version 59 (2026-12-14) names faces after what made them** (`packages/exact/src/face-names.ts`). Until then `f<k>` was
  the kernel's own order, and for anything extruded that order depends on the kernel's memory: one block gave
  five orders in 81 evaluations. Boxes, cylinders, spheres and imported exact bodies always have the same faces in the
  same order and keep `f<k>`. All other leaves use `g<token>`:
  - extrusion: `b` and `t` (its ends), `s<i>.<n>` (outline side i of n), `c` (a circle), `l<loop>.<loops>.` before them for a
    sketch region; revolutions and holes the same by their profile;
  - code objects: `<call>.` first, a hash of the call that made the shape: its function and arguments without number
    literals, the functions, `let` name, loop pass and `choose` branch around it; `x<i>.<n>` after it where n calls read the
    same. Then `<k>.<n>` (primitives), the extrusion and revolution names, `p<k>.`/`o.`/`v.`/`h…` for operands, offset
    sides, offset corners and tangents of 2D profiles, `p<i>.<n>` (polyhedron), `l<section>.<i>.<n>` (loft), `h<hash>`
    (hull, after the points a face spans), `~<copy>` for `repeat`.
  - Faces of one name are pieces of one face that was cut apart: `~<hash>` of their neighbours' names tells them apart.
  So a name survives changed parameters and number literals, and other calls added or removed elsewhere. It is lost (and
  the reference reported) when its own call is written differently, when the number of calls that read the same changes,
  when a range starts at another value, or when an outline gets more or fewer points.
- Where two faces meet at several edges, version 59 stores `ends`, a hash of the names of the faces at the edge's two
  ends (`@~<ends>` in text), instead of its number by position, which changed when the part was turned.
- **Weaker names.** By position still, so another face can take the name after a change: pieces with the same
  neighbours (`~w<i>.<n>`), faces nothing is known about (`w<i>.<n>`), and edges whose ends read the same (`@k/n`).
  Unions whose faces coincide: the kernel gives a shared face to either body, so such a reference may be reported as lost.
- **Numbers of older documents.** Files are not changed on opening. A number `f<k>` is followed where the order is
  certain (scripts without extrusions, unions, intersections, hulls or `repeat`; revolutions; holes). Elsewhere it needs proof:
  a feature's edges must give exactly the stored display mesh, else the edges missing from that mesh are taken if they do; a
  mate's faces must be the only ones with which it holds in place; a dimension must still have the same place and size.
  The proof is taken from the document, or from the last state in this session before the edit. Recomputing, solving or
  confirming stores the new names. Without proof, features and mates are refused, and dimensions, datums and tolerances are
  drawn with a warning until confirmed (`drawing dimension … confirm`, `datum confirm`, `tolerance confirm`, or Keep).
- **Version 60 (2026-12-14) adds drafts**, faces chosen by name, chamfers with two different legs, and outward or
  closed shells. `checkDocument` accepts these fields only in version 60 documents; a document reaches 60 only when
  such a feature is added or edited in, and Undo returns to the earlier version. Features without them keep their version
  and are lowered as before. A draft turns each face about the line where it meets the neutral plane. A positive
  angle makes the body narrower away from the neutral face (or along the normal of a plane). A face that ran smoothly into a
  tilted one has to be tilted with it. A named face that is gone, a normal that several faces or none share, and a
  neutral face that is not flat are errors that name the face; no other face is taken. Builds that predate 60 refuse such a document.
- **Version 60 also names the faces an exact feature makes.** `<feature id>:g(a!b)` is the face a fillet or chamfer puts
  where the faces a, b, … were (every named face it touches), `<feature id>:go(a)` the side a shell gives its wall along
  face a. The names inside are written out, with `=`, `*` and `|` for `:`, `#` and `/`, not hashed: a copy's ids can follow,
  and another face never gets the name. A face has none where two would share one, where it touches fewer than two named
  faces (the corner between three rounds), or where the name would pass 940 characters. So edges at an earlier round can
  be chosen. Writing such a name raises the document to 60.
- `ends` is written out the same way since version 60, `(a!b;c)`. The hash of version 59 is still read, but a copy made
  by an older build cannot be rebuilt from it: the loss is reported, and choosing the edge again repairs it.
- **Version 61 (2026-12-14) adds sheet metal** (`packages/core/src/sheet-metal.ts`, built by `packages/exact/src/sheet-metal.ts`): a chain
  of exact features on a flat plate. Every number may be a formula.

  | Operation | `size` | Other fields |
  | --- | --- | --- |
  | `sheet` | inside radius its bends use | `kFactor` (a number from 0 to 1, or `'din6935'`) |
  | `flange` | length, outside, from where the outside planes meet | `edges` (references, 1 to 32, whole edges), `bendPosition` (**always stored**: `'inward'` or `'edge'`), `angle` (1 to 179°), `radius?`, `kFactor?` |
  | `bend` | angle (1 to 179°) | `line` [x1, y1, x2, y2], `moves` (`'left'`/`'right'` of the line, seen from above `on`), `on?`, `radius?`, `kFactor?` |
  | `cutout` | diameter, width, or scale of `loops` | `at` [x, y], `height?` (a rectangle) or `loops?` (a drawn shape), `angle?` (turn), `on?` |

  - The source of `sheet` must be a flat plate of one thickness. The thickness is the plate's own (for a drawn plate the distance of
    its extrusion); it is not stored twice. A bend or flange without `radius` or `kFactor` takes the sheet's.
  - `bendPosition` `inward` keeps the outside size: the sheet is cut back by (radius + thickness) × tan(angle / 2), so the outside
    planes meet where the edge was. At a right angle that is the outside size. Beyond 90° the corner lies in the air and the round of
    the bend stays behind it. Flanges on the sides next to the edge get shorter too, as if both edges had been moved first. `edge` starts
    the bend at the edge and the part grows. A flange without the field is an invalid document.
  - `line` and `at` are places on the flat part they lie on, so they do not move when a bend changes: on the plate the
    coordinates of its sketch; on a flange X along the edge, going on from the plate (0 beside its 0), and Y from the outside corner
    towards the free end; beyond a fold the plate's coordinates go on.
  - New faces are named: `fi`/`fo` inside and outside, `fe` free edge, `fs`/`fz` the two ends, `fbi`/`fbo`/`fbs`/`fbz` the same of the bend,
    each with the number of the edge (from 0); `go(a)`/`g(a)` the pieces of another face a that a fold moved or bent. Cut-outs name their
    walls as a sketch extrusion does.
  - Refused, with what to do: a flange no longer than its bend; radii under 0.11 mm; bends between standing sheet without slots; a line
    that does not divide the sheet; flanges and folds that would run through the part; cut-outs that miss the sheet, reach into
    a bend or cut it apart; cut-outs lost to an `inward` flange; `inward` at corners that are not square; flanges on both sides of a corner wider than 90° (a limit of the kernel). Results are checked
    against the volume the formula gives. Folds of 180° are refused because the kernel returns solids its own check rejects.
  - The flat pattern is computed, never stored. Other features may follow (holes by Boolean, rounded corners); a body that
    can no longer be laid flat names the feature that did it.
- **Version 62 (2026-12-15) puts sketches on faces** (`packages/core/src/face-sketch.ts`, built by
  `packages/exact/src/face-sketch.ts`). A sketch's `plane` may be `{face: <stable face name>}` (the names of versions 59 and 60),
  and two more exact-feature operations make it solid on the body that has the face:

  | Operation | `size` | Other fields |
  | --- | --- | --- |
  | `extrude` | how far the sketch is pulled outward from the face (0.01 to 100000 mm) | `sketchId` |
  | `cut` | how deep it is cut into the body | `sketchId`, `through?: true` (through the whole body; `size` is kept, not used) |

  - **The frame of a face** (`faceSketchFrame`) depends only on the face's plane and on the frame of the construction that made
    the face (its leaf: box, cylinder, extrusion, script, or the feature that made the face), so it does not jump when the body
    grows, turns or is rounded. `n` is the outward normal. The directions are chosen in the leaf's own frame: on a face within
    40° of the leaf's up or down, `u` is the leaf's X laid onto the face and `v` = n × u; on any other face `v` is the leaf's Z
    laid onto the face (up) and `u` = v × n. Then they are placed with the leaf, through every transform, mirror and pattern copy
    above it. The origin is the leaf's own 0, 0, 0, placed, dropped straight onto the face. So on a centred box the sketch's
    0, 0 is the middle of the face; on the top X and Y are the box's, on the front X runs along X and Y up, on the back X runs
    along −X. `face-sketch frame` and `cad_sketch_on_face` `frame` report it.
  - Every piece the name stands for must be flat and in one plane. A face that is gone, no longer flat or cut into two planes is an
    error that names it and says "Choose another face"; no other face is taken. Choosing another face changes the sketch's `plane`
    in the same Undo step as the feature (`face-sketch edit … --face`, or a tap in the tool).
  - The cutting prism starts at the face, the extrusion ends at it; a cut through goes 1 mm beyond the far side of the body's box.
    Results are held against the most the sketch can add or take (its area × the distance) and must touch the body.
  - The faces the prism makes are named like an extrusion's, after the feature: `<feature>:gb` is the floor of a cut (the far end
    of an extrusion), `<feature>:gt` the other end, `<feature>:gs<i>.<n>` the walls. A sketch can lie on those too.
  - `exactFeatureKey` holds the sketch's face (by its place in the subtree) and shape, so a changed sketch or face makes the
    feature stale. A sketch on a face is not extruded as a body of its own (`extrude` refuses it); copies and pastes take the
    sketch with them and rename the ids in its face name. `checkDocument` accepts face planes and the two operations only in
    version 62 documents; adding the first raises the document to 62, and Undo returns to the earlier version.
  - CAD Script has no faces to name: a script body is one self-contained construction, so a pocket "on the top of" another body
    cannot be written in it. A script body's faces can be sketched on like any other, and a script can of course cut its own
    pocket from its own parameters.
- **Version 63 (2026-12-15) adds surfaces** (`packages/core/src/surfaces.ts`, built by `packages/exact/src/surfaces.ts`). A **sheet** is an
  open surface with no inside: a body of its own kind, always a reference body (`reference: true`), so exports, printing, measures,
  BOM and physics leave it out; `exportStep` and `measure` refuse it by name when asked for it.
  - A `surface` node is a sheet made from what it stores (`surfaceVersion: 1`):

    | `from` | Fields | Kernel |
    | --- | --- | --- |
    | `grid` | `rows`: points [x, y, z], rows of equal length, 4 × 4 to 100 × 100 | a bicubic surface through them |
    | `cloud` | `points` (16 to 20 000, any order), `controls?` (4–64), `smoothing?` (0–1), `tolerance?` (mm) | fitted; refused when a point lies further from it than `tolerance` (default 1 % of the size, at least 0.05 mm) |
    | `between` | `curves`: two | the ruled surface; the second curve is turned to run the way the first does |
    | `along` | `curves`: one, `direction` [x, y, z] (stored as a unit vector), `distance` (mm, may be a formula) | the curve and its copy moved by distance × direction, ruled |
    | `fill` | `curves`: a closed loop, each starting where the one before ends | a filled surface, not tangent to anything |

    A curve is `{start, segments}`, segments `{kind:'line', to}`, `{kind:'arc', via, to}` or `{kind:'spline', through}` (at most 4 096
    points per surface). Curves are in the node's own frame. A surface made from edges of a body stores their shape (lines and circular
    arcs exactly, other edges as splines through their listed points): it does not follow the body afterwards.
  - Three operations of `exact-feature` make solids of sheets; `others` (new, an input like `source`, remapped on copy and paste) lists further inputs:

    | Operation | `size` | Other fields |
    | --- | --- | --- |
    | `thicken` | thickness, along the sheet's normals; negative against them | `both?: true` (half to each side) |
    | `join` | the widest gap sewn shut (mm, up to 10) | `others`: further sheets; `close?: true` caps flat openings first; with no `others` it must close |
    | `split` | 0 | `others`: [the sheet]; `keep`: `'above'` (where its normals point) or `'below'`. Both sides are two nodes on the same source and sheet |

    The inputs leave the top level, like the operands of a combination. A join that does not close stays a sheet: its display says
    `sheet: true`, lists the open edges (`openEdges`, polylines [x, y, z, …] in the feature's frame) and the node is a reference body.
  - Displays of sheets are open meshes (`sheet: true`, at least one triangle); a fitted cloud keeps `fit: {maxDistance, rmsDistance}`.
    `sourceKey` is `surfaceKey(doc, id)` for a surface (its definition and the value of a formula) and `exactFeatureKey` for the operations,
    which now include `others`. The mesh kernel shows a sheet with its open edges and refuses to build anything from it.
  - Model source writes `surface(id, {...}, asset(id))`; history archives keep `sheet`, `openEdges` and `fit` next to the shared mesh.
  - Refused, with what to do: a cloud that is no height field (it names the distance); sheets that close around no volume (two faces on each
    other read as a solid of 0.0001 mm³); a closed join used as a sheet; an opening that is not flat for `close`; a sheet that does not cut through.
    What the exact results are checked against: [PRECISION-AND-WORKSPACE.md](PRECISION-AND-WORKSPACE.md#every-exact-result-is-checked).
- **Version 64 (2026-12-15) keeps requirements in the model** (`packages/core/src/requirements.ts`). `requirements` is a list
  (1 to 64) of bounds the model must keep, each `{id, kind, bound: 'max'|'min', value, note?}`:

  | `kind` | Fields | Measured on | Unit |
  | --- | --- | --- | --- |
  | `size` | `axis: 'x'|'y'|'z'`, `body?` (absent: all solid bodies together) | mesh: the extent of its box | mm |
  | `volume` | `body?` | mesh | mm³ |
  | `mass` | `body?` | mesh volume × the body's material density (`bodyMaterial`) | g |
  | `clearance` | `body`, `other` | mesh: Manifold's smallest gap, 0 when they touch, overlap named | mm |
  | `hole` | `body`, `at: [x, y, z]` | exact body: the cylindrical face nearest the point, within its radius or 2 mm | mm (diameter) |
  | `parameter` | `parameter`: a document parameter's name or `<body id>.<param>` | the model's own value | its unit |

  Every result says what it used (`basis`: `mesh`, `exact` or `model`) and is `ok: true`, `false`, or `null` when it could not be
  checked (no geometry yet, no hole near the point). Bodies named by a requirement must be top-level; deleting one takes its
  requirements along, and the delete question names them (P17). They are checked with what the sweep and the interference check
  already compute (`DesignMeasureRequest.gaps` asks for the gaps of named pairs). The editor checks after every change, the mesh at
  once and holes on the exact body after, never during a drag, and marks a body with a broken one with a red box; `require` lists,
  checks, adds, changes and removes them in the terminal, over MCP and in the CLI; every MCP or CLI answer that changes a model with
  requirements reports them (`requirements`, broken ones also under `warnings`); each sweep case shows pass or fail. Nothing is
  refused for a broken requirement: it is named.
- **Version 65 (2026-12-15)**: a clearance may carry `direction: 'x'|'y'|'z'|'xy'`: then it is how far `body` can move along ±that axis
  (`xy`: ±X and ±Y, "sideways") before it runs into `other`, found by moving its mesh (one test at the full distance, then halving eight
  times, rounded down to 0.001 mm); resting on it is no collision (common volume below 0.001 mm³). A hole may name its round face
  (`face`, as `faces <body> --kind cylinder` lists it) instead of a point (`at`); exactly one of the two. The UNO case's board moves
  about 0.2 mm sideways (0.196 to 0.199 by machine; first in +X); its own build check finds 0.15 mm in 0.05 mm steps.
- **Version 66 (2026-12-15) keeps building instructions** (`packages/core/src/instructions.ts`, [BUILDING-INSTRUCTIONS.md](BUILDING-INSTRUCTIONS.md)).
  `instructions: {version: 1, steps, subassemblies?, parts?}`. A step is `{id, bodies, sub?, add?}`: the top-level bodies it adds, the
  sub-assembly it builds (absent: the model) and the sub-assemblies it adds whole. A sub-assembly is `{id, name, count?, copies?}`: built
  `count` times (2 to 999); its own steps hold one build, `copies` the bodies of the others. `parts` maps a body id to
  `{part, colour, colourName?, title?}`, the LDraw part number and colour an LDraw model import found. A body is in at most one step;
  sub-assemblies do not contain each other; bodies that leave the model leave their steps, and empty steps and sub-assemblies go
  (every commit). LDraw model imports write it; inserting a single library part does not, and keeps version 5.
- **Version 67 (2026-12-15) adds hems and folds of 180°** (P12c, `packages/core/src/sheet-metal.ts`, built by `packages/exact/src/sheet-metal.ts`).
  - `operation: 'hem'` stands on whole straight edges of a sheet, like a flange (`edges`, at most 32), with `hem`: `'single'`, `'double'`,
    `'rolled'` or `'teardrop'`, and `kFactor?`. Single and double: `size` is the length, outside, from the folded edge; `gap` (required, at least
    0.22 mm) lies between the layers, the fold's inside radius is half of it; a double hem folds back a second time, its third layer ends where
    the first fold is outside. Rolled: `size` is the inside radius, `angle` 90 to 359 (default 180). Teardrop: `size` the inside radius, `angle`
    181 to 359 (default 250), and a straight leg back towards the sheet that stops `gap` above it. A hem always keeps the outside size: the
    sheet is cut back by inside radius + thickness, as far as its fold reaches out, and flanges beside it get shorter as for a flange.
  - The hem is built as its cross-section (arcs and legs) extruded along the edge and joined to the sheet, not by the kernel's flange (which
    stops below 180°). Each leg is a flat part of the sheet (faces `<feature>:ghr<edge>.<piece>`, `ghr` on the side of the edge, `gho` the
    other), each fold a bend (`ghbi`, `ghbo`, inside and outside), the free end `ghe<edge>`; the flat pattern, overlaps and the bend table see them.
  - A `bend` may now fold by 180° (a numeric size above 179 needs version 67). At exactly 180° the kernel's own fold is sometimes not a valid
    solid (it depends on radius and thickness: 1 mm on 2 mm, 0.5 mm on 1 mm): such folds are built the same way as hems, the far part turned
    over onto the near one with a half ring between, and need the sheet whole across the bend.
  - Reference values, recomputed from the formulas (100 × 60 × 2 plate, radius 2, K 0.44, hem on the 100 mm edge): single gap 1, length 10:
    13942.478 mm³, flat 69.335 mm; double gap 1, length 10: 15884.956 mm³, 78.671 mm (another app's test has 15984.956 / 79.171: its third layer
    is 0.5 mm longer); rolled radius 3, 180°: 13513.274 mm³, 67.189 mm; teardrop radius 2, 250°, gap 0.5: 14282.835 mm³, 70.891 mm.
- **Version 68 (2026-12-15) adds flanges over part of an edge** (P12c). A flange may carry `inset: [start, end]` (mm, may be formulas): the
  edge stays free that far from its two ends, counted the way the coordinates of the part it stands on grow. Such a flange is built from its
  section (arc and leg) like a hem, not by the kernel's flange. Bent at the edge nothing else changes; with the outside size kept the sheet is
  cut back only in a notch under the flange, and `relief?: {kind: 'rectangular'|'round'|'tear', width?, depth?}` shapes the slots at the notch's
  ends, beside the bend: `width` (default the thickness) wide, `depth` (default the thickness) past where the bend starts, a round one with a
  round end; a tear is a slit 0.1 mm wide, no deeper than the bend (the kernel cannot lay narrower slits flat). An end with inset 0 gets no relief.
  The inset is also the gap that flanges on both sides of a corner wider than 90° need (0.05 mm at least; the kernel's own flange refuses them)
  and lets lips folded inward on a tray stop short of each other.
- **Version 69 (2026-12-15) adds printer profiles and fits by name** (`packages/core/src/printer-fits.ts`, P28). `printers: {active?,
  profiles}` holds up to 16 profiles `{id, name, material, nozzleMm, date, fits, note?}`; `fits` maps a fit id to `{value, source:
  'measured'|'assumed', date?}` (a fit not listed has its assumed start value). A CAD Script parameter names a fit
  (`fit "Brick stud"`, CODE-MODE.md) and a clearance hole may carry `standard.printerFit` (`hole clearance M3 fit "M3 loose"`); after
  every change the active profile's values go into those parameters' overrides and those bores. No active profile: scripts keep their
  defaults, holes their last size. A test piece (`printer coupon`, or a card of the shape library's *Test pieces*) is made like the real part (the fit's
  circle sides, depth, print direction and, for brick pin holes, the 6.4 × 0.8 mm recess at both mouths); `printer pick` keeps the size
  that fits best as measured, with the date. An `assumed` value with a `date` was set by hand that day (the arrow of a fit-bound
  number in a script, P13, or `printer set … by-hand`); without a date it is a start value. This reading needs no new version.
- **Version 70 (2026-12-15) adds corner reliefs and the bend table on drawing sheets** (P12c).
  - A flange may carry `cornerRelief: {kind: 'rectangular'|'tear', size?}`: where one of its bends meets a bend already there on the same flat
    part (their start lines meet at the bends' ends), a relief measured from the point where those lines meet: in the flat a square `size`
    (default the thickness) along both lines, and each bend over its whole width for `size` along its line; tear is 0.1 mm. On the bent part the
    bends are cut as exact ring sectors, square to the sheet. A round one is refused: wrapped onto a bend the kernel cannot lay it flat, and
    neither a cut that leaves a bend's round face L-shaped (so the relief takes the bend's whole width).
  - Assembly sheets may carry `bendTable: true`: pages after the views (and parts list) with each sheet-metal body's bends (angle, direction,
    inside radius, K-factor, allowance, length) and the step of each where the order was checked. The flat patterns come with the projection
    (`drawingBendTables` on the exact host); without the exact kernel the sheet says it needs it.
  - Not saved, computed: the flat pattern's `order`. Bending from the flat, bend by bend, each step swings its far side (with everything
    beyond it) about that bend's screw axis and checks both self-collision and straight press-brake punch clearance along the bend's
    inside normal (P12c2; specialised gooseneck punches and operator holding are not modelled). Corner volume comparison (P12c2):
    CrispCAD's exact ring-sector corner relief gives 20088.566 mm³ and matches the reference flat length 126.524 mm; the other app's
    20069.492 mm³ depends on an unspecified corner-gap definition and is recorded as an intentional difference.
    beyond) from flat to bent in steps of about a thickness; flat parts are slabs of the sheet's thickness. `steps` lists an order only when
    every step passed (the order the features were made in first, else a search); `blocked` names which bend runs into which part. Only the
    part is checked, not the press brake's tools.
- **Version 71 (2026-12-15) adds the plays of printed joints as fits** (`packages/core/src/print-joints.ts`, P37). A profile's `fits` may hold
  `snap-fit`, `twist-lock`, `print-in-place` and `dovetail` (kind `play`: per side, 0.05 to 1 mm; assumed 0.2, 0.25, 0.3 and 0.15 mm);
  a profile that holds one needs version 71, and an edit that stores one raises the document to it. The joints themselves use existing
  node kinds only: one CAD Script with the joint's few parameters, whose play parameter names the fit (`param play: mm = 0.2 fit "Snap fit
  play";`), as two or three code objects that differ only in their `part` override (0 added to the first body, 1 cut from the second or,
  for a hinge, from the same body, 2 cut from the first), each body wrapped in a Boolean that keeps its name. The script's first line
  `// CrispCAD joint <kind> <id>` is how `joint …` and the editor find the parts again; a script whose first line was edited is a plain script. Built-in starts: assumed values, and the Bambu Lab A1 in PLA measured 2026-12-14 (stud
  4.9, socket 5.1, brick pin bore 5.1). The UNO case's base and lid name these three fits.
- **Version 72 (2026-12-15) lets a fillet or chamfer keep the rule its edges were chosen by** (`packages/core/src/edge-group-rule.ts`, P15
  part two). Next to `references`, `edges` may hold `group`: `{kind:'line'|'size', edge:<edge reference>, count}` (along the line the edge
  runs on into without a corner, or every edge of its kind and length) or `{kind:'face', face:<face name>, count}` (every edge around the
  face). `count` must equal the number of `references`: the rule is kept only when the edges chosen are exactly its edges. Other features
  refuse a `group`. At every rebuild the rule is applied again on the exact B-rep; while it finds `count` edges those are the edges. When
  it finds another number the feature is not rebuilt and says both numbers (`edge-group-changed`, with `counts` in the diagnostic);
  `edge-group … take` chooses every edge found and stores the new count, `edge-group … keep` keeps `references` and drops the rule.
  A fillet or chamfer with a group needs version 72, and an edit that stores one raises the document to it.
- **Version 73 (2026-12-15) gives the brick fits their own ids** (`packages/core/src/printer-fits.ts`). `brick-stud` "Brick stud",
  `brick-socket` "Brick socket" and `brick-pin` "Brick pin hole" were `lego-stud`, `lego-socket` and `technic-pin` ("LEGO stud",
  "LEGO socket", "Technic pin"). The former ids and names are read forever: in a profile's `fits`, in a hole's
  `standard.printerFit`, in a script's `fit "…"` and in commands (`printer pick technic-pin`, `script-number … fit:lego-stud`), and a
  document that holds only them keeps its version. What is written is the new id: an edit that stores a brick fit's value moves it
  from the former key to the new one, and a profile, a hole or a script that names a brick fit by its new id or name needs version
  73, so a reader that knows only the former ids refuses the document as too new. A profile may not hold one fit under both ids.
- **Version 74 (2026-12-16) adds per-step viewing directions in building instructions** (`packages/core/src/instructions.ts`,
  `INSTRUCTIONS_VIEW_DOCUMENT_VERSION`). A `BuildStep` may carry `view: { eye, up? }` (world millimetres, Z up), populated
  from LDraw `0 ROTSTEP <x> <y> <z> [REL|ABS|ADD]` / `0 ROTSTEP END` or `steps view <n> …`. Documents without per-step
  views keep their earlier version.
- **Version 75 (2026-12-17) adds sheet-to-sheet fillet and trimming a sheet by a solid** (`packages/core/src/surfaces.ts`,
  `SURFACE_ADVANCED_DOCUMENT_VERSION`). An `exact-feature` node may carry `operation: 'sheet-fillet'` (`source` and
  `others: [sheetB]`, `size` radius in mm, `reference: true`, open sheet display) or `operation: 'trim'` (`source` sheet,
  `others: [solid]`, `size: 0`, `keep: 'outside' | 'inside'`, `reference: true`, open sheet display). Documents without
  these operations keep their earlier version.
- **Version 76 (2026-12-17) adds extended sketch outline constraints** (`packages/core/src/outline-relations.ts`,
  `EXTENDED_SKETCH_CONSTRAINTS_DOCUMENT_VERSION`). An outline's `relations` may include `angle` (two segments and an angle
  expression in degrees, `0.01..179.99°`), `concentric` (two curved/arc segments sharing a center), `midpoint` (a vertex at
  the midpoint of a segment), and `symmetric` (two vertices mirrored across an axis segment), solved by `dart_csp` in
  `tools/sketch-constraints/solver.dart`. Documents without these constraint kinds keep their earlier version.
- **Version 77 (2026-12-17) adds saved freeform control cages on `exact-body` nodes** (`packages/core/src/exact-body.ts`,
  `FREEFORM_DOCUMENT_VERSION`). An `exact-body` node may carry `freeform: { cage: FreeformCage, thickness?: number }` so
  freeform solids can be reopened and edited later in the Freeform panel (`session.updateExactBody`). Plain imported exact
  bodies without `freeform` keep document version 45.
- `display` is a cache: the exact result tessellated at 0.01 mm / 10°, bounded like a `mesh`
  node (750 000 coordinates, 1 500 000 indices). `sourceKey` is `exactFeatureKey(doc, id)`, a
  signature of the settings, the source subtree's geometry (ignoring IDs, names, colours,
  physics and other displays) and the values of parameters its expressions name. Manifold uses
  the mesh only while the key matches; otherwise evaluation fails with
  `FeatureEvaluationError` code `stale-exact` naming the node. A missing `display` is valid and
  stale. Only commits inside `session.withKernel(...)` may set a display, and only one whose key
  matches the model being committed.
- `constructionInputs` includes `source`; copy, paste, duplicate, regeneration and model source
  remap it like a mirror source. Model source writes `exactFeature(id, {...}, asset(id))`,
  referencing the mesh like an imported mesh asset. History archives store the display as a
  shared content object, so moving or renaming a feature does not copy it.
- STEP export and exact measures rebuild the operation on the exact source; they never read
  `display`.

**Version 45 (2026-11-27) adds `exact-body` nodes**: solids imported from STEP by the exact
kernel (**File › Import STEP as exact bodies…**, `import step`, MCP `cad_import_step`, CLI
`import`). A document reaches 45 only when such a body is imported; Undo returns to the earlier
version, and documents without one keep their version.

```ts
interface ExactBody {
  kind: 'exact-body';
  bodyVersion: 1;
  brep: { format: 'step'; text: string };   // one solid, AP214, mm, local frame; ≤ 8 MiB
  measures: { volume: number; area: number; min: Vec3; max: Vec3 };  // exact, at import
  display: { positions: number[]; indices: number[] };  // kernel tessellation, 0.01 mm chord
  origin?: { file: string; sha256: string; bytes: number; body: number; bodies: number };
  // Normal SolidNode identity, name, color, transform and physics also apply.
}
```

- `brep.text` is the defined form of the B-rep: the body as the exact kernel re-writes it, one
  solid per node. Whenever the exact kernel reads it (the first exact request on the body in a
  session), it must give back `measures`: the same volume and area (1e-7) and box (1e-6 mm), or
  every exact request on the body is refused (until 2026-11-27 this was checked once, at import).
  It is never edited; `session.update` refuses `brep`, `display`, `measures`, `origin`.
- `display` is tessellated with a 0.01 mm chord: at `STEP_IMPORT_DISPLAY_TOLERANCE` (0.01 mm, 30°)
  since 2026-11-27, at the exact features' 0.01 mm / 10° before. Both are valid; nothing re-meshes
  stored bodies.
- `display` is required and never stale (the B-rep cannot change), so a document opens, displays,
  simulates and prints without the kernel: Manifold builds the mesh like a `mesh` node, with the
  node's transform. It is closed and consistently oriented and bounded like a `mesh` node.
- Exact export, exact measures and exact `fillet`/`chamfer`/`shell` read the body from
  `brep.text` (the exact backend caches it between requests). An exact feature on an imported
  body depends on the B-rep through `exactBodyKey` (a signature of the text).
- Only commits inside `session.withKernel(...)` may add one (`session.addExactBodies`), so the
  recorded command carries the kernel. Model source writes `exactBody(id, {...}, asset(id))`;
  history archives store `brep` (content kind `brep`) and `display` as shared content objects,
  so moving or renaming the body stores no copy. Documents stay within 16 MiB in all.

**Version 46 (2026-11-27) adds the CAD Script loft pairing option**, `loft([...], {pairing:
"closest"})` and the same for `smoothLoft` ([CODE-MODE.md](CODE-MODE.md#loft-pairing)): sections
re-started at the vertex and direction closest to the previous one, as OpenCASCADE's ThruSections
pairs them. `checkDocument` accepts a program that writes the option only in version 46
documents; a document reaches 46 only when such a program is added or edited in, and Undo returns
to the earlier version. The option is the same in both CAD Script revisions, so it changes no
program revision and no saved geometry. Builds that predate 46 refuse such a document.

**Version 47 (2026-11-27) adds `hole` nodes**: standard holes for hole-driven fastening
([CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#hole-driven-fastening-document-version-47-done-2026-11-27)).

```ts
{kind:'hole';holeVersion:1;role:'hole';
 standard:{type:'clearance'|'tapped'|'counterbore'|'countersink'|'heat-set';thread:'M2'…'M20';fit?:'close'|'normal'|'loose'};
 diameter:number;depth:number;through?:true;           // bore (clearance, tap drill or insert pocket), material depth
 counterbore?:{diameter:number;depth:number};           // or
 countersink?:{diameter:number;angle:number};
 segments:number}                                       // display resolution only
```

The node is a cutter in its own frame: the mouth at the origin, the hole along local -Z. The
resolved dimensions are stored (a later table change never moves saved geometry); `standard`
records what they came from. The cutter reaches 0.2 mm (`HOLE_ENTRY_MM`) above the mouth and,
for a through hole, below the far face; this is part of the version-47 geometry contract.
Manifold and the exact kernel revolve the same profile (`holeProfile`), so the exact solid has
true cylinders and cones. `checkDocument` accepts `hole` nodes only in version 47 documents,
only with the hole role, and only with a seat shallower than the hole. A document reaches 47 only
when a standard hole is added; Undo returns to the earlier version. Model source writes
`hole(id, {...})`. Standard parts are ordinary screw-generator bodies (threaded) or code objects
(envelopes) and need no new version. Builds that predate 47 refuse such a document.

**Version 48 (2026-11-27) saves an assembly sheet's exact-drawing choice**: `exactEdges: true`
(lines from the exact B-rep) and `autoDimensions: true` (automatic dimensions and hole callouts,
only with `exactEdges`) on assembly drawing sheets
([CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#exact-drawings-dimensions-sections-and-exchange-document-version-48-done-2026-11-27)).
Both are absent or `true`; `checkDrawingSheets` accepts them only in version 48 documents and only
on assembly sheets. A document reaches 48 only when such a sheet is saved; a sheet saved without
the choice keeps the earlier version, and Undo returns to it. No geometry or other sheet field
changes. Builds that predate 48 refuse such a document.

**Version 49 (2026-11-27) adds `split` nodes**: one side of a body cut by a plane
([CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#smaller-tools-phase-65-document-version-49-done-2026-11-27)).

```ts
{kind:'split';splitVersion:1;source:string;   // the body that is cut (any node)
 normal:Vec3;offset:FeatureScalar;           // the plane dot(p, normal/|normal|) = offset, in mm
 side:'positive'|'negative'}                 // positive: the material where dot(p, n) >= offset
```

The plane is in the split node's parent frame (world for a top-level body; a new split has the
identity transform). Splitting a body makes two `split` nodes on the same source, one per side,
so the source is shared by two parents and both sides follow every edit of it; editing the plane
of one side moves the other side's identical plane with it. Manifold keeps a side with
`trimByPlane`, the exact kernel with `splitByPlane`; a side with nothing in it is an error, never an
empty body. `offset` may be a parameter expression (as a mirror's). `checkDocument` accepts
`split` nodes only in version 49 documents, with an existing source other than the node itself, a
non-zero finite normal and a side. A document reaches 49 only when a body is split; Undo returns
to the earlier version. Model source writes `split(id, {...})`. Builds that predate 49 refuse
such a document.
**Version 50 (2026-11-27) adds the `assembly` block**: groups, suppression, configurations and
exploded views ([CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#assemblies-document-version-50-done-2026-11-27)).

```ts
assembly?:{version:1;
 groups?:{id;name;members:string[];parent?:string;source?:{kind:'step';product?;instance?}}[]; // top-level bodies, at most one group each
 views?:{id;name;steps:{id;group?:string;bodies?:string[];direction:Vec3;distance:number}[]}[];   // exploded views (display only)
 configurations?:{id;name;parameters:Record<string,string>;suppressed:string[]}[];               // named variants
 active?:string;          // the configuration last switched to
 suppressed?:string[]}    // bodies left out of the model now
```

Nothing in the block moves saved geometry: groups name and nest top-level bodies, an exploded view
moves displayed meshes and drawing projections only, and a configuration is applied as an ordinary
edit (parameter expressions and `suppressed`, one Undo step). Suppressed bodies are not built,
exported, simulated, checked or drawn; the geometry key includes them only when the list is not
empty, so documents without suppression keep their keys. Every commit drops references to bodies
that are no longer top-level (deleted, combined), then empty groups and steps. An assembly drawing
sheet may name an exploded view (`explode:{view,factor}`, version 50). `checkDocument` accepts the
block and `explode` only in version 50 documents; a document reaches 50 only when a group,
suppression, configuration or exploded view is made (or a STEP assembly is imported, or the
planetary preset inserted); Undo returns to the earlier version. Model source keeps the block in
the `project(...)` record. Builds that predate 50 refuse such a document.

**Version 51 (2026-11-28) adds linked instances and mates**
([CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#linked-instances-and-mates-document-version-51-done-2026-11-28)).

```ts
// A node kind: another placement of a top-level body's construction (packages/core/src/instances.ts).
interface InstanceShape {kind:'instance';instanceVersion:1;source:string}  // + id, name, color, transform (scale 1), physics
// In the assembly block (packages/core/src/mates.ts):
mates?:{id;kind:'coincident'|'concentric'|'distance';
 a:{body:string;face:string};b:{body:string;face:string};   // face: `<leaf node id>:f<k>` (the version 44 names)
 distance?:number;   // distance only, mm from face a to face b along a's outward normal
 aligned?:true}[]    // planar mates: normals the same way (default: against each other)
```

- An instance's geometry is its source's construction at the source's scale, turned and moved by
  the instance's rotation and position (never the source's). It is a top-level body and never an
  operand; its source is a top-level body that is not an instance, a reference or a hole. The
  source is not copied, so an edit of the part (dimensions, sketch, code, parameters, features on
  the root) changes every instance. `modelInputs` is `constructionInputs` plus an instance's source:
  suppression and the exact kernel's B-rep cache follow it. When an edit leaves a source no longer
  top-level, a fillet, chamfer or shell on it, or holes cut into it (it is the first operand of a
  subtraction or the only solid of a solid/hole union), become the new source with the placement
  adjusted; otherwise (delete, combine, mirror…) each instance becomes an independent copy of the
  source as it was. Copying an instance without its source copies the part; with it, the link is kept.
- Mates hold names, not geometry: their faces are found again on the current B-rep at every solve,
  and a face that is gone is an error. Solving writes the bodies' transforms (an ordinary edit, one
  Undo step with the mate).
- `checkDocument` accepts instances and mates only in version 51 documents; a document reaches 51
  only when an instance or a mate is added; Undo returns to the earlier version. Model source writes
  `instance(id, {name, color, transform, source, instanceVersion})` and keeps the mates in the
  `project(...)` record. Builds that predate 51 refuse such a document.

**Version 52 (2026-11-28) saves datums and geometric tolerances on exact assembly sheets**
([CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#datums-tolerances-thread-symbols-and-dxf-dimensions-document-version-52-done-2026-11-28)).

```ts
datums?:{id;letter:string;          // A–Z without I, O, Q; each letter once per sheet
 target:string;                     // a stable face name `<node>:f<k>` or an edge `faceA+faceB[@k/n]`
 view:0|1|2;at:[number,number]}[];  // the view it is drawn in (top, front, right) and its paper position
tolerances?:{id;characteristic:GdtCharacteristic; // the 14 of ISO 1101 (flatness, position, …)
 tolerance:number;diameter?:true;modifier?:'M'|'L';
 datums?:string[];                  // up to three of the sheet's datum letters, in order
 target:string;view:0|1|2;at:[number,number]}[];
```

Both lists are only on assembly sheets with `exactEdges: true`. `checkDrawingSheets` accepts them
only in version 52 documents and checks the targets' form, the letters, the characteristic's rules
(form tolerances take no datum; orientation, location and run-out tolerances need one; Ø zones and
material conditions only where they apply) and the paper positions. Targets are resolved on the
exact B-rep at every drawing; one that no longer resolves is drawn crossed out and named, never
attached to another face. A document reaches 52 only when such a sheet is saved; Undo returns to the
earlier version, and no geometry or other field changes. Builds that predate 52 refuse such a
document.

**Version 53 (2026-12-08) adds mate kinds, limits and grounded bodies**
([CRISPCAD-CONVERGENCE.md](CRISPCAD-CONVERGENCE.md#handoff-state-and-next-tasks-2026-12-08), task 4).

```ts
// In the assembly block (packages/core/src/mates.ts), besides version 51's mates:
mates?:{id;kind:'coincident'|'concentric'|'distance'|'angle'|'tangent'|'edge-coincident'|'symmetric';
 a:{body;face}|{body;edge};b:{body;face}|{body;edge}; // edge (edge-coincident only): `faceA+faceB[@k/n]`
 plane?:{body;face};   // symmetric only: the planar face a and b are mirrored in
 distance?:number;     // distance: mm from face a to face b along a's outward normal
 angle?:number;        // angle: degrees between the outward normals, more than 0 and less than 180
 min?:number;max?:number; // distance or angle: a limit instead of one value (angles 0 to 180)
 aligned?:true}[];     // coincident and distance only
grounded?:string[];    // top-level bodies the mates never move
```

- Angle and the limits take two planar faces; tangent a plane and a cylinder (in either order: the
  cylinder lies on the plane's outer side, its axis at its radius); edge-coincident two named lines
  (made collinear) or two named circles (centres together, axes parallel); symmetric three planar
  faces. A limit holds while the value lies between `min` and `max` and pulls it to the nearer bound
  otherwise.
- Without `grounded`, each connected set of mated bodies keeps its static bodies or else the first
  body of its first mate in place, as in version 51. Grounded bodies stay with their design: a copy
  or an insert keeps the mates but not the choice.
- `checkDocument` accepts the new kinds, edges, planes, limits and `grounded` only in version 53
  documents; a document reaches 53 only when one of them is added; Undo returns to the earlier
  version. Version 51 mates stay at 51. Builds that predate 53 refuse such a document.

**Version 54 (2026-12-10) adds the ISO 5457 zone grid to a drawing sheet**

```ts
// On a drawing sheet (packages/core/src/drawing-sheet.ts), besides the older fields:
zones?:true;           // the zone grid in the margin: columns 1-6 from the left, rows A-D from the top
```

- The grid lies in a 5 mm band outside the A4 frame, divided where the zones meet, with the column
  numbers above and below and the row letters on either side; every page of the sheet has it, the
  parts list pages too. `drawingZoneAt([x,y])` names the zone of a point on paper (`B3`).
- `checkDocument` accepts `zones` only as `true` and only in version 54 documents; a document reaches
  54 only when a sheet turns it on; Undo returns to the earlier version. Builds that predate 54
  refuse such a document.

**Version 55 (2026-12-11) adds ordinate and baseline dimension sets to part drawing sheets**

```ts
// On a part drawing sheet (packages/core/src/drawing-sheet.ts), besides the older fields:
dimensionSets?:DrawingDimensionSet[];   // 1 to 8 sets
type DrawingDimensionSet={
 id:string; sketchId:string;            // the sheet's sketch, as for single dimensions
 kind:'ordinate'|'baseline';
 axis:'x'|'y';                          // measured along paper X or paper Y of the face-on view
 origin:string;                         // a point anchor: bounds:sw|se|nw|ne, circle:<loop>, vertex:<outline>:<vertex>
 anchors:string[];                      // 1 to 16 point anchors, distinct, not the origin
 at:[number,number];                    // paper mm: for x the leader ends (ordinate) or the first
};                                      // dimension line (baseline) lie at Y, for y at X
```

- One annotation refers to several anchors at once. An ordinate set draws a leader from the origin
  and from each anchor to the line through `at`, labelled with its signed distance from the origin
  (the origin `0`); labels closer than 4.5 mm are spread apart with jogged leaders. A baseline set
  draws one dimension line per anchor, stacked 7 mm apart outward from `at` by distance, from one
  shared extension line at the origin; each line is a DXF DIMENSION entity. Values are model
  millimetres at any scale.
- Sets follow their anchors as single dimensions do: outline points get persistent vertex
  identities when a sheet with a set on them is saved (as in version 18), so a moved point moves the
  set. When an anchor no longer resolves (or no longer has a distance from the origin along the
  axis) the set is listed in `annotationIssues`, the dialog marks it "Anchor unavailable", and PDF,
  SVG, DXF and DWG exports are refused with "Repair or remove unavailable drawing dimensions before
  exporting."
- `checkDocument` accepts `dimensionSets` only on part sheets, only in version 55 documents, only as
  a non-empty array of exactly these seven fields; set ids differ from each other and from the
  sheet's dimension ids. A document reaches 55 only when a sheet with a set is saved (that version
  takes precedence over every older drawing field); Undo returns to the earlier version. Builds
  that predate 55 refuse such a document.
- Made in the drawing dialog (**Dimension sets**) or by command:
  `drawing dimension "sheet" ordinate|baseline x|y <origin> <anchor>… at X,Y` (terminal,
  `cad_run_commands`, MCP `cad_drawing_sheet` with `dimensionKind` `ordinate`/`baseline` and
  `axis`, the CLI's `run`); both write the same fields in the same order.

**Version 56 (2026-12-14) widens provenance records.** A record's licence may be any of
`DECLARED_CONTENT_LICENCES` (adding share-alike and non-commercial Creative Commons licences), its review
may be `declared` (stated by the imported file or the user, not checked), and a declared source without
a web address is named by `urn:sha256:<hash>`. Only such a record raises a project to 56. Licences
that forbid changed versions are not stored. See [LICENCES.md](LICENCES.md).

Version 56 also lets a parameter binding drive a parameter of a code object's script: `property` is
`code:<name>`, and the solved value is kept in the program's own overrides, so every reader of the program
sees the number. One design parameter can so drive several scripts and the position of other bodies:
`param drive "Base" board_fit board_fit`, or the Parameters panel. An edit of the script that contradicts a
driven parameter is refused.

**Version 57 (2026-12-14) adds dimensions on the edges and circles of any body to assembly drawing sheets**

```ts
// On an assembly drawing sheet (packages/core/src/drawing-sheet.ts), besides the older fields:
distanceDimensions?:{                    // along paper x or y, in one view (0 top, 1 front, 2 right)
 id:string; view:0|1|2; axis:'x'|'y'; from:Anchor; to:Anchor; at:[number,number];
}[];
type Anchor={bodyId:string; edge:[Vec3,Vec3]; faces?:string}   // a straight edge that runs across the axis
           |{bodyId:string; curve:Source};                     // the centre of a circle or arc
type Source='cylinder'|{sketchId:string;profileId:string;anchor:string}   // as in curveDimensions (version 27)
           |{center:Vec3; radius:number; faces?:string};                  // new: a circle of the exact B-rep
// curveDimensions[].source also takes the new form (radius and diameter), and edgeDimensions[] an optional `faces`.
```

- For bodies without a sketch, such as CAD Script parts: their holes and bosses are circles only on the
  exact B-rep, so those need a sheet with `exactEdges`. Points and radii are millimetres in the body's
  coordinates, so a body that is moved or turned in the view plane keeps its dimensions.
- **Finding an anchor again.** Circles of cylinders and sketches are saved as such and follow them. Every
  other edge or circle must match twice: the same end points, or centre and radius (within 0.0002 mm),
  and the same `faces`, the stable names of the two faces it lies between (`faceA+faceB`, as in exact
  edge references; several edges of one circle joined by `&`). Geometry alone would accept the second
  hole of a row after the pitch was doubled, because it then lies where the third was. An anchor that
  does not match is never replaced by another: the dimension is listed in `annotationIssues`, the
  dialog marks it "Anchor unavailable", and exports are refused until it is repaired or removed. A hole
  whose own diameter or place changed is followed only where version 58 identifies it. Editing the script
  can renumber its faces; its dimensions are then reported and are placed again.
- Sheets without exact edges have no face names; their edges are found by their end points alone, as
  since version 25.
- `checkDocument` accepts the fields only on assembly sheets of version 57 documents, with exactly these
  keys; edge, curve and distance dimensions share the limit of 24 and have distinct ids. A document
  reaches 57 only when a sheet that uses them is saved; Undo returns to the earlier version. Builds that
  predate 57 refuse such a document.
- Made in the drawing dialog (**Model edge dimensions**) or by command (`drawing anchors`,
  `drawing dimension`; see [MCP.md](MCP.md#drawing-sheets-by-command)); both write the same fields in
  the same order.

**Version 58 (2026-12-14) stores how a dimension's edge or circle is recognised after a change**

```ts
// On an edge dimension, the `edge` form of a distance anchor, and (without `shape`) an exact circle:
origin?:string;   // exact sheets: the operations that made the two faces, `origin+origin`, beside `faces`
shape?:string;    // sheets without exact edges: 16 hex digits, the body's shape when the edge was chosen
```

- **`origin`.** A face of a box, cylinder, cone or sphere made by a CAD Script call has the origin
  `<node>~<source hash>.<operation hash>.<face>/<faces>[~<copy>…]`: which call in the script (its place
  in the source), in which loop iteration (number and value) and which copy of `repeat`. A face of a box,
  cylinder or sphere body has `<node>~<kind>.<face>/<faces>`. Faces of extrusions, revolutions, hulls,
  lofts and polyhedra have none: their numbering can change with their parameters. It is saved only when no
  other edge of the body lies between faces of the same two origins.
- While the script text is the same, the edge or circle with the saved origin is the one that was
  dimensioned, wherever it moved and whatever size it has now, and the dimension shows its present value.
  Another one at the old place is refused. When the origin is gone (fewer copies, another branch of
  `choose`), not visible, no longer unique, or the script text was edited, the rule of version 57
  applies: same geometry between the same faces, or the dimension is unavailable.
- **`shape`.** Without exact edges an edge is known only by its end points. The dimension is drawn while
  an edge with those end points exists, but once the body has another shape (`bodyShapeKey`: its
  construction, not its place, name or colour) it carries a warning in the dialog, in command output and
  in the notes of `cad_drawing`, until it is kept (`drawing dimension "sheet" confirm <number>`, or
  **Keep dimension** in the dialog) or placed again. Export stays possible. Edges saved before
  version 58 have no `shape` and give no warning. Since version 59 `origin` on exact sheets holds the two faces' names
  (`<node>~g.<token>`), so edges of extrusions and every other named face are followed too; the older form is still read.
- A document reaches 58 only when a sheet that stores one of these is saved; Undo returns to the earlier
  version. Builds that predate 58 refuse such a document.

**Version 115 adds grids to linear body patterns.** The optional fields
`axis2`, `count2` and `spacing2` are stored together on `pattern`.
The two axes must differ. Each count includes the original position on
its axis, and their product may be at most 64. Both counts and both
spacings can be formulas. Spacing can be negative along either axis.

Grid faces keep their copy names as the first-axis count changes. The
copy number is the zero-based row times 64 plus the zero-based column.
The original row retains the same copy numbers as a one-axis pattern.
Undo restores the earlier document and schema version.

**Version 116 adds body patterns at sketch points.** The pattern stores
`{mode:'points', sketch, points}` with the drawn sketch ID and the selected
point IDs. It places 2 to 64 instances. Each instance puts the seed body's
origin on its point and keeps the seed's rotation and scale. The pattern's
own transform then applies to the whole result. Drawings on principal
planes, datum planes and flat faces can drive the pattern.

Moving a selected point moves its copy. A deleted point must be deselected
before the sketch can be saved. A pattern edit leaves a `null` slot when it
drops a point and appends any new points. Exact faces use the slot index
with a reserved offset of 4096. Surviving faces keep their names as other
points are changed. Undo restores the previous document and schema version.

**Version 117 adds the flat face boundary offset and pull.** The
`offset-pull` exact feature references one named flat face. It stores a
signed pull distance in `size` and a signed in-plane offset in
`distance2`. Positive pulls add a boss, lip or overhang. Negative pulls
cut a recess. A negative boundary offset narrows the exterior. A
positive offset widens it. Either value can be a formula.

The exact kernel reads the selected face from the current source, follows
its exterior loop and preserves the original hole profiles in the
prism. Straight and circular edges stay analytic. The feature rejects
disconnected or unsupported boundaries and collapsed offsets before
committing. The mesh kernel uses the verified tessellation of the exact
result. Normal exact-feature recompute rebuilds the boundary when the
source changes, and Undo restores the previous document version.

**Version 118 adds construction-line revolve axes and flat face-sketch revolutions.**
A `revolution` node may reference a construction line curve inside a drawn sketch
via `axisCurve` (mutually exclusive with `axisOffset`) on a principal plane, datum
plane, or flat face, and may revolve any closed sketch drawn on a flat face
(`SketchFacePlane` without `at`, attaching a cached `plane.frame`). Legacy
revolutions with numeric `axisOffset` on principal or datum planes remain below
version 118.

**Version 119 adds named mate connectors and motion mates.**
`assembly.connectors` stores a stable connector ID, name, owning body, exact
`{face}` or `{edge}` anchor, local `offset` in millimetres, and local XYZ
`rotation` in degrees. A `revolute` or `slider` mate stores its two sides as
`{body, connector}` and a signed `min` and `max`. The owning faces and edges
are resolved from the current exact geometry. Connected body IDs and anchor
names are remapped on paste. When an exact edit wraps the owning body, the
connector follows it and keeps its anchor name. Preview positions are
transient and do not enter history.

**Version 120 adds circular detail views and hole center marks on exact assembly drawings.**
A sheet can store `centerMarks: true` and one `detail: {view, center, radius, magnification}`.
The view index is 0 for top, 1 for front and 2 for right. The center is a pair on that view's
world axes (XY, XZ or YZ), the radius is in model millimetres, and magnification is 2, 3 or 4
times the sheet scale. The detail uses the section's corner and requires an exact sheet with
the section off. The crop and center marks are regenerated from each evaluation.

**Version 121 adds CAD Script 2D shape primitives (`slot2d`, `roundedRectangle2d`, `regularPolygon2d`).**
A `code` node whose script calls `slot2d(length, width[, segments])`,
`roundedRectangle2d(width, depth, radius[, segments])`, or
`regularPolygon2d(sides, acrossFlats[, acrossCorners])` requires document version
121 (`CAD_SCRIPT_2D_SHAPES_DOCUMENT_VERSION`) and is refused at version 120 or
below. `slot2d` and `roundedRectangle2d` emit exact circular-arc contour metadata
(`ProfileArcs`) so exact B-rep extrusions, STEP exports, and exact 2D technical
drawings keep true cylindrical faces and circular arcs.

**Version 122 adds CAD Script pattern and symmetry combinators (`polarRepeat`, `polarRepeat2d`, `repeat2d`, `mirror2d`).**
A `code` node whose script calls `polarRepeat(count, [ax, ay, az], shape[, sweep])`,
`polarRepeat2d(count, profile[, sweep])`, `repeat2d(count, dx, dy, profile)`, or
`mirror2d(nx, ny, profile)` requires document version 122
(`CAD_SCRIPT_PATTERNS_DOCUMENT_VERSION`) and is refused at version 121 or below.
Circular patterns space `count` copies (`1..64`) evenly at `360 / count` for a
full turn or inclusively at `sweep / (count - 1)` for a partial sweep, matching
feature-level circular patterns; `mirror2d` lowers to an orthogonal reflection
preserving exact B-rep arcs and `+Z` profile orientation.

## Graph and errors

`designGraph(doc)` derives a deterministic topological order from canonical
parameter expressions, sketch inputs, extrusion references, transform/dimension
bindings and boolean inputs. Keys are namespaced (`parameter:name`, `sketch:id`,
`feature:id`). `affectedDesignEntries(doc, changedKeys)` reports the changed
entries and transitive dependants, in recomputation order. Parameter names are
currently expression symbols: renaming one requires updating its references.
Sketch/feature identities do not use their displayed names.

The first evaluator rebuilds the document in the geometry worker and memoizes
shared solid inputs within that evaluation. The dependency API establishes the
contract for later incremental caching; it does not yet skip every unaffected
feature across evaluations. Versioned cache keys must include feature inputs,
resolved parameters, dependencies, evaluator/kernel versions and source assets.

`FeatureEvaluationError.diagnostic` contains `source`, stable `id` and `message`.
Geometry-worker errors retain this structured diagnostic. Definition errors
leave the committed model unchanged. The sketch dialog keeps the invalid draft
open for correction and checks the complete resulting solid in the worker before
committing one edit. Unexpected kernel failures in other editing workflows keep
the previous valid display and offer Undo, as before. No failed edit silently
replaces a feature with a mesh.

## Editing, copying and history

![Editing a retained sketch with dimensional expressions](images/parametric-sketch.png)

The editor's **Sketch** action opens a definition dialog with a dimensioned 2D
preview, plane, formulas, distance and symmetry. **Properties → Edit sketch &
extrusion** reopens that same definition, including a retained boolean operand.
**Parameters → Feature dependencies** shows the graph without adding construction
pieces to Objects. Native macOS also exposes **Object → Sketch and Extrude**.

**Deleting names what goes along** (`deletion-impact.ts`). Before Delete or Cut, when more than the selected
bodies goes with them, the editor asks in one sentence with Delete or Cancel: "The rounding, 2 mates and 1
connector go too." It names roundings, bevels, hollows, tilts, sheet-metal steps, holes, mirrors, patterns,
splits, the parts of a combination, mates, connectors, motion tracers, links to parameters, steps of exploded
views, linked instances that stay as independent copies, and drawing sheets that show the body. The delete is tried
on a copy of the session, so the sentence is what the delete really does. Nothing else is asked about; Undo
brings it all back in one step. The `delete` command repeats the sentence in its answer, `dependents <bodies>`
gives it without deleting, and MCP and the CLI put it in their refusal of a lost body (MCP.md).

Headless hosts use these core session methods:

- `addSketch(profile, options)` and `extrudeSketch(sketchId, options)` for reusable
  sketches and distinct features.
- `addSketchExtrusion(profile, options)` for one atomic user action.
- `updateSketch(id, patch)` for all dependants of a shared sketch.
- `editExtrusion(id, {sketch?, distance, symmetric})` for one atomic edit, with
  undo/redo and one archived iteration. Profile ID and kind must remain stable.
- `designGraph`, `affectedDesignEntries`, `evaluateSketch`, `evaluateExtrusion`
  and `resolveDesignReference` for host UI and analysis.

Duplicate copies sketches independently and preserves their formulas linked to
the same named parameters. Shared sketches within the duplicated selection stay
shared within that copy. Clipboard paste remaps sketch/profile/feature IDs and
namespaces colliding parameter names, including formulas inside sketches and
extrusions. Deleting a body removes the solid; sketches remain reusable design
inputs until an explicit sketch deletion workflow is implemented.

The revision store includes sketch definitions in its snapshot header, so full
`.bcad` archives retain formulas and profile identities without a new history
format. [The sketch mounting plate](../examples/parametric-sketch-plate.bcad)
contains two extrusions sharing one circular sketch for its bores.

## References, physics and integration boundaries

`DesignReference` currently resolves **feature outputs** and **sketch profiles**
by ID. Rectangle profile edges have semantic `bottom/right/top/left` identifiers;
a circle has one analytic circumference identifier. These describe construction
geometry, not the arbitrary triangles or faces remaining after a boolean.
Arbitrary face/edge attachments are deliberately not supported yet.

Sketches, formulas and feature inputs participate in `documentGeometryKey`.
Changing them invalidates collision proofs, mass and inertia. Collision generation
uses the actual evaluated extrusion and booleans through the existing Jolt
qualification path; a saved mesh or old certificate cannot stand in for a fresh
qualification. Tests check recomputed mass, refusal of old collision data and a
real Jolt floor drop. Sketch editing of joint-connected bodies currently requires
explicit joint detachment; automatic mate/frame regeneration needs semantic
attachment references first.

Hosts share the same core schema, worker results and revision codec. Keep native
file handling, UI framework, scene cameras and simulation runtime state outside
these definitions. A future simulation session must pin a source geometry key,
and restart/requalify after a design edit.

## Next implementation order

1. Move remaining catalog generators to versioned, headless feature evaluators;
   let their numeric inputs use the same named dimensions and formulas. Existing
   screw/heart recipes remain numeric version-1 recipes for now.
2. Add editable sketch entities (stable point/line/arc IDs), construction geometry
   and a solver boundary. Distance, coincidence, horizontal/vertical, radius and
   angle constraints need IDs, units, driving/reference roles and diagnostics for
   underconstraint, conflict and redundant constraints. A permissive-license
   solver and its dependency closure must be verified before inclusion.
3. Extend profile evaluation to closed wires/holes; add revolve, hole, mirror and
   pattern feature definitions. Add suppression and structured downstream-blocked
   diagnostics while preserving editable inputs. Never implement suppression as
   deleting source definitions.
4. Add semantic feature attachments and a body/assembly identity layer for
   multi-output operations and persistent mates. Resolve references uniquely;
   ambiguous or missing topology must ask for repair, never pick another face.
   Use this contract for joint frames and actuators before an interactive simulator.
5. Add incremental recompute and content-addressed evaluated results. Qualify an
   exact-body/STEP backend separately if required; the current mesh kernel does
   not supply B-rep or stable arbitrary face identities.

These extensions should evolve versioned definitions, not append unrelated UI
state or replayable mouse commands to saved projects. Full sketch constraints,
B-rep/STEP, feature suppression and general FreeCAD parity are not delivered by
this milestone.


The follow-up [CAD strategy](PARAMETRIC-CAD-STRATEGY.md) records the six commercial/
open CAD workflow comparisons and a pinned FluidCAD/Solidcraft architecture review.
Practical `createDesignTemplate` factories now expose their upstream driving inputs
in Properties. On-canvas transforms remain independent of design dimensions:
scaling geometry does not silently rewrite a width equation.

## Cube and fastener recipes

A Cube is a box with generator recipe version 2, preset `cube`, and one `edge`
value. The core validates equal intrinsic edges and uniform local scale. Numeric
edits, gizmo previews/commits and parameter bindings share the constraint. Cube
bindings expose `width` for the edge and `scaleX` for uniform scale; redundant
independent depth/height/scaleY/scaleZ bindings are refused. A normal Box remains
independent in all three dimensions. Model source, copies and history retain the
recipe. Older readers reject the unknown recipe version instead of silently
losing the constraint.

New screw presets are hex-head, socket-head, countersunk and pan-head. Version-2
screw recipes retain `headStyle`, `driveStyle`, `driveDepth`, `headAngle`,
`threadAngle` and orientation alongside the existing numeric thread inputs.
Drive choices are slot, cross recess, hex socket and no recess. The UI exposes the
major thread diameter; stored `values.diameter` remains the core diameter, so the
major diameter is core diameter plus twice the radial thread depth. Hex head and
socket dimensions are widths across flats. Countersunk height follows its angle;
V-thread flank angle, pitch, depth, handedness and starts remain editable.

New family presets are head-up. Explicitly upgrading a legacy screw retains its
old orientation. Version-1 recipes and their generated geometry remain unchanged.
These are editable representative fastener geometries, with a simplified V-thread;
they do not claim ISO/DIN tolerance classes, crest/root truncations or mating-fit
certification. Real Jolt tests verify the new drive recesses in rigid preview;
thread engagement still requires a qualified mechanism model.

LEGO® and Technic are trademarks of the LEGO Group, which does not sponsor, authorize or endorse this project.
