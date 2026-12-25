# The sketcher

One sketcher for every place: a flat face of a body, the XY, XZ and YZ planes, datum planes, and sketches that are already
in the model. It works in the 3D view, straight on to the plane, with an icon bar that docks at any side.
Code: `packages/editor/src/sketcher.ts` (view), `plane-sketch-tool.ts` and `face-sketch-tool.ts` (what comes after),
`packages/core/src/sketch-{drawing,curves,edit,rules,infer,made}.ts` (model, tools, rules, snapping, what stays changeable),
`packages/core/src/{face-edges,draw-commands}.ts` (edges that follow the body, `draw-sketch`),
`tools/sketch-constraints/drawing.dart` (solving with `dart_csp`).

## What is saved (document version 92)

A sketch profile of kind `drawing`: points, curves between them (line, arc by bulge, circle; each may be a helper line),
rules, and which closed areas count. Every line is kept, also open ones. Areas are worked out from the lines, also where
lines cross; without a choice, an area inside another is a hole. Older profiles (rectangle, circle, outline, region) stay as
they are until they are changed in the sketcher. Faces of the body are named after the curve that makes them.

**Makers** (document version 93, only when used): a pattern, a curve with handles, text, or edges of the face. The sketch keeps
the maker and also the points and lines it makes, so everything that reads a sketch reads them like any others. After a
change they are worked out again (`remakeDrawing`), in turn with the solver until both hold. What a maker makes is named by its
place in it, so sizes, rules and faces stay where they are when the count changes. To trim or round such a line, its maker
is taken apart into plain lines first.

**Text along lines** (document version 96, only when used): the text names the line it follows (`along`, `flip` for the other
side) and keeps where each letter stands (`letters`), so that letters can be moved with the line without the font. The point of the
first letter lies on the line. Without its line the text is straight again.

**Edges of other bodies** (document version 97, only when used; `packages/core/src/followed-bodies.ts`): the maker names the `body`, how it lay
when its edges were taken (`place`, seen from the sketch) and the shape it had then (`was`, a key of what it is made of). The sketch
follows the body's shape, not its place: bodies can be moved apart without a change to either. When the shape is another one, the
features on the sketch are out of date, and sketches on planes are read again by the same recompute. Lines on a body that was deleted stay. A sketch keeps to the
body it was given: a round made on that body later is a feature after it, so the lines stay as they were before the round.
A body cannot use edges of what is made from it. Taking one more edge of the same body reads all of them from where it lies now.

## Drawing

| | |
|---|---|
| Line, arc | Click point to point. `A` switches between line and arc on the way; the first point closes the chain. Escape ends the chain, then the tool. |
| Curve | Click points, Enter or ✓ ends it. Chosen, it shows handles: pull one to bend it (Shift: one side alone), double-click it to set it back, double-click the curve for one more point. It is made of twelve arcs a stretch, so it stays exact on both kernels. |
| Text | Type the words, height, angle and font, then click a place. It stays text and can be changed. Put on a line, arc, circle or curve, it follows it; two buttons put it on the other side or make it straight. |
| Rectangle, circle, polygon, star, ellipse, slot | Two or three clicks, or press, pull and let go. |
| Sizes | Type while drawing: `25`, Tab, `10`, Enter. Formulas and parameters are allowed. A click on a size changes it later. |
| Snapping | Points, middles, centres, crossings, horizontal, vertical, tangent, perpendicular, in line, edges of the face, the grid. Hold Ctrl or ⌘ to switch it off. |
| Without a pointer | Arrow keys move the point, Space places it. |

## Changing

Drag points and lines; the rules hold. Round and bevel corners, trim, offset, mirror, turn and size, flip, copy, smooth or
corner points, helper lines, DXF and SVG import (DXF with open lines too). A pattern shows its count (`× 4`); a click on it changes
count and spacing, formulas included. The body's edges can be used as lines, also those that do not lie on the face: they are dropped straight onto it. Edges of other bodies are offered when the pointer comes to them, also on planes. While something else is drawn or dragged, the edges of a body the pointer rests on (or a finger touches) are shown as places to draw to: corners, middles, centres and the edges themselves. Nothing is tied to the body by that and they close no areas; for lines that follow it, use the edges. They follow the body: it is read again whenever the feature is
computed, and an edge that is gone is named. For chosen
lines a second bar offers the rules that fit. Blue can still move, dark is settled.

## Compared

| | Brickwright | Onshape | SketchUp | Here |
|---|---|---|---|---|
| Chains with arcs, typed sizes on the way | – | ✓ | ✓ | ✓ |
| Rules found while drawing, solved | – | ✓ | – | ✓ |
| Lines that split areas; choose areas | – | ✓ | ✓ | ✓ |
| Trim, offset, round, mirror, patterns | – | ✓ | in part | ✓ |
| Polygon, star, smooth and corner points, flip, turn, size | ✓ | in part | in part | ✓ |
| Edges of the body and of other bodies as lines, projected | – | ✓ follow | ✓ | ✓ follow |
| Curves with handles | ✓ | ✓ | – | ✓ |
| Patterns whose count can be changed later | – | ✓ | – | ✓ |
| Text that stays text | ✓ | ✓ | ✓ | ✓ |
| Text along a curve | – | by an add-on | – | ✓ |
| Lines and smooth curves through space | – | ✓ | lines | ✓ |
| Lines laid onto a body | – | ✓ follow | in part | ✓ follow |
| Along edges of a body | – | ✓ follow | Follow Me | ✓ follow |
| By command and MCP | – | API | API | ✓ |

## Curves in space

**Curve through space** (Objects, the arrow beside Sketch, the command palette; document version 98). `packages/core/src/{space-curve,sweep-feature,laid-curve,curve-commands}.ts`, `packages/editor/src/{curve-tool,loft-panel,lay-panel}.ts`, `packages/exact/src/lay-curve.ts`.

- A tap places a point; pulling beside the points turns the view as always. The next point runs along X, Y or Z when the pointer is near that direction (X, Y and Z hold it there), lands on corners, middles and faces of bodies, or stays on the level of the last point. Ctrl or ⌘ turns this off. A length or X, Y, Z can be typed, also as a formula.
- Straight or smooth. A line and a curve that follow each other meet without a corner. A corner between two lines takes a radius. Back on the first point the curve closes to a ring.
- **Select**: pull a point, or its three arrows; pulling the small dot between two points adds one. A tap chooses a point or a line, Shift (by finger: a further tap) adds more; numbers and icons act on what is chosen.
- **Sizes and rules** (document version 99; `packages/core/src/space-rules.ts`): two points or a line take a length and run along X, Y or Z, two points also a distance along one axis; three points or two lines that meet take an angle; two lines are equal, parallel or square to each other; a point can be fixed. A size is changed with a tap on it and may be a formula. What is pulled keeps its rules, a parameter solves them again. A stretch that is smooth counts as the straight way between its points. Rules that contradict each other are named and nothing changes; a coordinate given as a formula stays what the formula says. dart_csp solves them (`tools/sketch-constraints/space.dart`), in the editor, the CLI and MCP. A laid curve has no rules: its points come from the body.
- **Direction at a point** (document version 100): a smooth point, or an end of the curve, can be given the direction in which the curve runs there. The X, Y and Z icons set it, one turns it round, × takes it off, and its orange dot is pulled freely; near an axis it catches (Ctrl or ⌘ turns that off). Corners and points beside a straight line have none of their own.
- **Curve where two bodies meet** (document version 100; `packages/exact/src/meet-curves.ts`): the rings or lines in which two bodies cut through each other, each a curve of its own, within 0.01 mm of both. Where several cross, each runs straight on. The curves follow the shape and the place of both bodies; if their number changes, they have to be found again. Faces that only lie on each other make no curve.
- **Along edges of a body** (document version 105; `edgeCurvesOf` in `packages/exact/src/meet-curves.ts`): choose edges inside a body, then **Along edges**. Edges that go on from one another become one line, in whatever order they were chosen; others a line each. Straight edges stay lines and round ones true arcs (`through` at a point), any other curve is within 0.01 mm. The line follows the shape of the body, not where the body lies, and keeps its direction. If its edges are gone or come apart, that is said and they have to be chosen again.
- **In the view**: curves, open lines and drawings show until something is made of them; the eye in Objects shows or hides each. That is kept per model on this device, not in the model.
- **Pipe along it** goes on to a pipe or an outline along the curve. Pipes and sweeps, also those along flat sketches, are made again when their line, outline or a parameter changes. One whose script is changed by hand is on its own from then on.
- **Lay a line onto a body**: the line of a flat sketch goes on, square to the sketch, until it meets the body, and follows its faces to 0.01 mm. It follows the sketch and the shape of the body, not where the body lies. The body cannot be made from the curve. A line that leaves the body and comes back gives a curve for each part (document version 99); **Pipe along it** then makes a pipe on every one. If the number of parts changes later, the line has to be laid on again: this is said, never guessed.

A smooth curve is saved as its points. It runs through them with even curvature and is laid out in true arcs that meet without a corner, so that both kernels and the CAD Script of the pipe use the same line. A line may have at most 256 lines and arcs to be swept along. On the exact kernel a long pipe is made of its two ends and what lies between, sewn together, so that its ends can be rounded and bevelled; a profile that is not round goes in short pieces, because the kernel turns it a little over a long way. Built pipes are kept between requests. A line may have corners at its arcs too, as where a ball comes out over the edge of a box: they are mitred.

## On a curved face

A sketch can lie on a cylinder, a cone, a ball or any other curved face (document version 95; `packages/core/src/curved-sketch.ts`, `packages/exact/src/curved-sketch.ts`). It is drawn on the plane that touches the face at the tapped spot, which is its 0, 0; on a cylinder or cone Y runs along the axis. Extrude raises it, Cut sinks it:

- **Rolled on** (cylinders and cones): lengths along the face are those of the sketch, the walls stand square to the face, the top is the face's true offset. It may not be longer than the way round, nor reach over a cone's tip.
- **Straight on** (every other face, and by choice): the outline goes straight along the normal at the spot, over smooth neighbouring faces too; the top is again the true offset.

The spot is stored where the face was made, so it moves with the body; after a change of radius the nearest point counts.

## Lines of other sketches

On a plane, an × marks each place where a line of another sketch runs through it (`packages/core/src/sketch-crossings.ts`), and the pointer catches it: the exact places a loft's guide curve has to touch. Sketches on a face of a body are not looked at.

## By command

`draw-sketch` in the terminal and the CLI, `cad_draw_sketch` over MCP. Several steps are solved together and saved as one Undo step.
Points are `X,Y`; lines are `@X,Y`, a place on them as the sketch lies before the command, or a name from `draw-sketch show`.

```text
draw-sketch new "Plate" : rect 0,0 40,30 ; rule fix 0,0 ; size w @20,0 ; size 30 @40,15 ; circle 8,8 5 ; rows @10.5,8 count 3 across 12
draw-sketch new "Pocket" --face top --body "Block" : edges @20,0 @0,15 ; line 20,5 10,15
draw-sketch new "Sign" --plane XZ : text 0,0 "Crisp" height 12 font serif
draw-sketch new "Mark" --face <face> --body "Cup" --on 0,-20,0 : text -10,-4 "Cup 8" height 8
face-sketch cut 1 --sketch "Mark"
draw-sketch new "Hole" --face top --body "Block" : edges all of "Peg"
draw-sketch show Plate
draw-sketch Plate set 4k2m9x count 5 ; fillet 3 40,0 40,30
draw-curve new "Lead" : 0,0,0 ; @0,0,20 radius 5 ; @30,0,0 straight ; @20,10,0 smooth ; @0,20,10 smooth
pipe "Lead" 4 --wall 1 --name "Tube"
draw-curve rules "Lead" : fix 1 ; along 1 2 z ; length 1 2 20 ; x 1 3 30
draw-curve lay "Line" on "Bottle" --name "Seam"
draw-curve meet "Post" "Bar" --name "Weld"
draw-curve edges "Post" 1 --name "Rim"
```

Points of a curve are `X,Y,Z`, or `@X,Y,Z` from the one before, then `smooth`, `radius <mm>`, `way <direction>` (`0,0,1`, `z`, `-x`), `straight` (to the next point), `through X,Y,Z` (an arc through there to the next point). `--smooth` makes all of them smooth, `--closed` a ring. `draw-curve rules` gives the whole list of sizes and rules, with points counted from 1 (`length`, `x`, `y`, `z`, `angle`, `along`, `equal`, `parallel`, `square`, `fix`); an empty list takes them off. `cad_draw_curve` does the same over MCP.

## Open

- A pipe along a long smooth curve still takes about 2 s the first time, a flat profile about 1.5 s (3 s as the first thing after the start); after that it is kept.
