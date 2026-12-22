# The sketcher

One sketcher for every place: a flat face of a body, the XY, XZ and YZ planes, datum planes, and sketches that are already
in the model. It works in the 3D view, straight on to the plane, with an icon bar that docks at any side.
Code: `packages/editor/src/sketcher.ts` (view), `plane-sketch-tool.ts` and `face-sketch-tool.ts` (what comes after),
`packages/core/src/sketch-{drawing,curves,edit,rules,infer}.ts` (model, tools, rules, snapping),
`tools/sketch-constraints/drawing.dart` (solving with `dart_csp`).

## What is saved (document version 92)

A sketch profile of kind `drawing`: points, curves between them (line, arc by bulge, circle; each may be a helper line),
rules, and which closed areas count. Every line is kept, also open ones. Areas are worked out from the lines, also where
lines cross; without a choice, an area inside another is a hole. Older profiles (rectangle, circle, outline, region) stay as
they are until they are changed in the sketcher. Faces of the body are named after the curve that makes them.

## Drawing

| | |
|---|---|
| Line, arc | Click point to point. `A` switches between line and arc on the way; the first point closes the chain. Escape ends the chain, then the tool. |
| Curve | Click points, Enter ends it. It is made of arcs that run into each other, so it stays exact. |
| Rectangle, circle, polygon, star, ellipse, slot | Two or three clicks, or press, pull and let go. |
| Sizes | Type while drawing: `25`, Tab, `10`, Enter. Formulas and parameters are allowed. A click on a size changes it later. |
| Snapping | Points, middles, centres, crossings, horizontal, vertical, tangent, perpendicular, in line, edges of the face, the grid. Hold Ctrl or ⌘ to switch it off. |
| Without a pointer | Arrow keys move the point, Space places it. |

## Changing

Drag points and lines; the rules hold. Round and bevel corners, trim, offset, mirror, patterns in rows and round a middle, turn
and size, flip, copy, smooth or corner points, helper lines, edges of the face as lines, DXF and SVG import. For chosen
lines a second bar offers the rules that fit. Blue can still move, dark is settled.

## Compared

| | Brickwright | Onshape | SketchUp | Here |
|---|---|---|---|---|
| Chains with arcs, typed sizes on the way | – | ✓ | ✓ | ✓ |
| Rules found while drawing, solved | – | ✓ | – | ✓ |
| Lines that split areas; choose areas | – | ✓ | ✓ | ✓ |
| Trim, offset, round, mirror, patterns | – | ✓ | in part | ✓ |
| Polygon, star, smooth and corner points, flip, turn, size | ✓ | in part | in part | ✓ |
| Edges of the face as lines | – | ✓ | ✓ | ✓ (copied) |

## Open

- Edges taken from the face are copies: they do not follow the body when it changes.
- Curves are arcs, not splines with handles. DXF import takes closed loops only.
- Trim, offset, mirror and patterns set down plain lines: a pattern has no count that can be changed later.
- Text in a sketch.
- No commands for drawn sketches in the terminal and MCP.
