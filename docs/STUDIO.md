# Studio views from the CLI

Use a studio view to see how parts fit, find an obstruction or compare two designs. The renderer runs locally in Node. It uses no browser, GPU or network service. Run `npm run build:packages` after changing the editor or the geometry packages.

## Inspect a mechanism

These examples use the [robot review](ROBOT-REDESIGN.md) to create a fresh Atlas project.

```sh
node scripts/review-robots.mjs --out /tmp/atlas-review robot-atlas-forklift
model=/tmp/atlas-review/robot-atlas-forklift.bcad
node apps/cli/crispcad.mjs render "$model" /tmp/atlas.png --studio --perspective --size 768
node apps/cli/crispcad.mjs render "$model" /tmp/lift.png --studio --objects mast,carriage,forks --explode 0.6
node apps/cli/crispcad.mjs render "$model" /tmp/bearing.png --studio --section 31.5 --views top
node apps/cli/crispcad.mjs render "$model" /tmp/forks.png --studio --transparent carriage,mast
```

| Control | Effect |
| --- | --- |
| `--size` | Square output from 64 to 1024 pixels. Each pixel combines four samples. |
| `--views` | Choose from `iso`, `front`, `back`, `left`, `right`, `top` and `bottom`. |
| `--perspective` | Place the camera at a finite distance. Omit for parallel projection, especially when comparing dimensions. |
| `--objects` | Frame the listed visible bodies. Wires appear only when all their anchors are included. |
| `--explode` | Scale the offsets in the first saved exploded view. With no saved view, coaxial stacks separate along their axis and other groups move radially. The factor ranges from 0 to 10. |
| `--section` | Keep geometry at or below this world Z height in millimetres. Use `top` or `iso` to see the hatched cut. |
| `--transparent` | Treat each listed body as a translucent housing. Multiple names are comma-separated body IDs. |

A section cuts the actual triangles after the presentation transforms. Crossing pairs fill only the solid spans so holes remain visible. Metal, rubber and other materials have different hatch colours. A section outside the model may show an empty view. Use the section probe for numerical area and perimeter.

## Motion and comparisons

The [assembly CLI](ENGINEERING.md) can render a joint sweep, [a prescribed path](MECHANICAL-REVIEW.md#prescribed-motion-paths) or a simulated scenario. Each animation command writes a looping animated PNG, the individual frames and a JSON manifest in a fresh directory.

```sh
node apps/cli/crispcad.mjs animate examples/engineering/arm.cadcode /tmp/reach --joint shoulder --range=-15,25 --frames 30
node apps/cli/crispcad.mjs animate examples/engineering/lift.cadcode /tmp/raise --scenario raise --frames 15
node apps/cli/crispcad.mjs animate examples/engineering/enclosure.cadcode /tmp/install --path install --frames 25
node apps/cli/crispcad.mjs render examples/engineering/enclosure.cadcode /tmp/lid-seated.png --studio --path install --at 0.5
```

To inspect a collision from a path report, use [the projected intersection view](MECHANICAL-REVIEW.md#inspect-a-blocked-pose) with `--clash a,b`.

For a sequence of studio views, pass the same numeric bounds for every frame. In this example `geometry` is the kernel evaluation of the original `doc`. The `motion` map contains world-space changes from that original pose. Reusing the original meshes avoids compounding the previous frame's motion. The renderer also moves the display meshes and the wire anchors with their owning parts.

```js
import {writeFile} from 'node:fs/promises';
import {Matrix4} from 'three';
import {studio} from './apps/cli/studio.mjs';

const frame = {min: [-100, -90, 0], max: [150, 90, 160]};
const motion = new Map([
  ['carriage', new Matrix4().makeTranslation(0, 0, 18)],
  ['forks', new Matrix4().makeTranslation(0, 0, 18)],
]);
const view = {size: 640, frame, objectIds: ['mast', 'carriage', 'forks']};
await writeFile('lower.png', await studio(doc, geometry, view));
await writeFile('upper.png', await studio(doc, geometry, {...view, motion}));
```

Offsets in the example are for presentation. Use joint-driven animation or the mechanical sweep to test a specific motion. A planned explosion can pass through another body.

## What appears in the image

Studio uses the editor's component appearances and wiring curves, the assigned body finish and any triangle colours in the evaluated mesh. Steel and rubber have distinct responses when no explicit finish overrides them. The shader uses a diffuse key, a rim light and broad panel reflections. Creased surface normals preserve sharp corners on ordinary parts. Very large imports above 100,000 triangles per body and grouped component appearances use flat shading to keep memory bounded.

The floor shadow, screen-space ambient occlusion and edge highlights are visual approximations. The bevel cue does not create fillets. The frontmost transparent surface is composited over the nearest opaque surface, so multiple transparent shells do not simulate refraction. Wiring paths and electronics details are illustrative. Measurements, collision geometry, project data and history remain unchanged.
