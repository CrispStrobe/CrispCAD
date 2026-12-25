# Third-party notices

Original CrispCAD code: BSD-3-Clause, see LICENSE.

Reused independent arithmetic: Brickwright contributors, BSD-3-Clause.
`packages/editor/src/vendor/touch-gestures.js` and `transform-math.js` are copied
unmodified from CrispStrobe/brickwright (formerly brickwright-lite); exact source revision, paths and
hashes are in docs/brickwright-provenance.json. Their SPDX/copyright headers are
retained. These files have no imports from Scratch or BrickWright's robot simulation (Robot Lab).
The new solid model, worker, integration adapter and UI are independent code.
No Layerling code/assets/translations are included.

Adapted from ldraw-stl by its author:
- packages/geometry/src/ldraw/ and apps/mcp/ldraw-library.mjs are adapted from
  https://github.com/CrispStrobe/ldraw-stl at defa2e2 (published under MPL-2.0). Its sole author and
  copyright holder, CrispStrobe, contributes the adaptation to CrispCAD under BSD-3-Clause.
  No LDraw library file comes with this code; what users import from the LDraw.org Parts Library is
  CC BY and keeps its credits (docs/LDRAW.md).

Adapted kernelCAD source (MIT):
- packages/core/src/gears/spurGear.ts and spurGearPairMath.ts
- packages/geometry/src/analysis/meshBvh.ts, meshClosestPoint.ts, minWall.ts and
  fdmOrientation.ts
- tests/kernelcad-mesh-bvh.test.ts and kernelcad-mesh-bvh-closest.test.ts
- experiments/constraints/sketch-compare/kcad/solver.ts and types.ts (benchmark only,
  unmodified, not part of any package or app bundle)
- tests/fixtures/kcad/*.kcad.ts are catalog models whose meta() declares CC0-1.0
  (see tests/fixtures/kcad/PROVENANCE.md)
- packages/core/src/fastener-tables.ts: ISO fastener table rows (clearance, tap drill, head,
  nut, washer and stocked-length tables) ported as data from CrispStrobe/crispcad-kernel-lab
  `src/modeling/parts/fastenerStockTables.ts`, `fastenerIsoDims.ts` and `holeInsert.ts` at
  c4bea5b93 (same licence and copyright header; regrouped by thread, counterbore and
  heat-set insert rows added); the code around them is original
- packages/editor/src/dxf-binary.ts, dxf-spline-fit.ts, dxf-hatch.ts and dxf-blocks.ts: the
  binary DXF decoder, fit-point spline interpolation, HATCH boundary paths and block
  references, ported from CrispStrobe/crispcad-kernel-lab (kernelCAD upstream)
  `src/kernel/import/dxfBinary.ts`, `dxfSplineFit.ts`, `dxfHatch.ts` and `dxfInsert.ts` at
  7c53fcde2 (same licence and copyright header; each file states what was modified);
  tests/sketch-dxf-entities.test.ts adapts cases from that revision's `importDxf.test.ts`
- packages/core/src/kcad-compatible-sections.ts: the polar rule that matches loft sections of
  different point counts, ported from CrispStrobe/crispcad-kernel-lab
  `src/modeling/backends/smlib/compatibleSections.ts` at c61e505eb (same licence and copyright
  header; import paths and local types changed)
- library/kcad-catalog/: the 2,402 catalog models of CrispStrobe/crispcad-kernel-lab at c847a2212
  (`catalog/kits/*/*.kcad.ts`, each declaring CC0-1.0 in meta()) as type-stripped scripts, and
  their preview renders (`catalog/previews/`, images of those CC0 models) downscaled into WebP
  sprites; see docs/MODEL-LIBRARY.md, "Kernel lab catalog". CC0 needs no notice; the source
  revision and each file's SHA-256 are recorded for provenance
- packages/geometry/src/mesh-formats.ts: the PLY reader (header, ASCII and binary records,
  skipped elements, per-face texcoord lists from upstream 85699216c) and the 3MF package reader
  (root relationship, Production-extension part paths, components, units, row-to-column transform
  conversion) adapted from CrispStrobe/crispcad-kernel-lab `src/kernel/backends/occt/importPly.ts`,
  `import3mf.ts` and `import3mfPackage.ts` at f7451981b (MIT header retained; modified to return
  coloured triangle soups for mesh bodies instead of OCCT solids, as the file states); the OBJ
  reader and writer in that file are original
- packages/editor/src/drawing-ordinate-spread.ts: the ordinate label spreading of dimension sets
  (`spreadOrdinateCoords`), ported from CrispStrobe/crispcad-kernel-lab (kernelCAD upstream)
  `src/kernel/backends/occt/drawingDimensionSets.ts` at 57cf804f7 (MIT header retained; renamed);
  the set layout around it (packages/editor/src/drawing-dimension-set.ts) is original and only
  follows that file's ideas (one origin extension line, baselines stacked by distance, jogged
  ordinate leaders)
Unless a line above names another revision, these are copied from w1ne/kernelCAD-web commit
964fa6cfe94ecf16c2c44b94770846ae23665d82 with their SPDX/copyright headers retained; each file states what was modified
(import paths, local types and, for spurGear.ts, a local error renderer). They do
not depend on OpenCASCADE, replicad or any kernelCAD runtime. The kernelCAD name is
not used for any Brickwright product (see upstream TRADEMARKS.md). Licence text:

MIT License

Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Runtime dependencies:

- dart_csp 2.4.0 (MIT) and the compiled Dart SDK runtime (BSD-3-Clause)
  run in the outline constraint worker. Complete notices are in the CAD
  editor package notice.

- oxideav-step 0.0.1 and oxideav-ifc 0.0.4, MIT, bundled in the lazy STEP
  tessellation WebAssembly module. Complete licenses are in the CAD editor notice.

- acad-ts 3.9.0, MIT, copyright Jochen Kühner and Albert Domenech. The
  JavaScript DWG codec runs on demand in a browser worker and declares no
  runtime package dependencies. See https://github.com/node-projects/acad-ts.
- Three.js 0.184.0, MIT, copyright Three.js authors. OrbitControls and
  TransformControls are from the same distribution/license.
- Manifold 3.5.4, Apache-2.0, copyright Manifold contributors. Its compiled WASM
  is used directly; OpenCascade, brepjs and LGPL CAD kernels are not dependencies.
  Manifold's upstream distribution includes third-party components such as
  Clipper2 (Boost Software License 1.0) and generated Emscripten runtime support
  (MIT / University of Illinois-NCSA). Preserve their upstream notices when
  redistributing a runtime build.
- CodeMirror 6, MIT, copyright Marijn Haverbeke and others: `@codemirror/`
  autocomplete 6.20.4, commands 6.11.2, lang-javascript 6.2.5, language 6.13.1,
  lint 6.9.8, search 6.7.3, state 6.7.6, streamparser 6.0.0 and view 6.44.4;
  `@lezer/` common 1.5.7, highlight 1.2.5, javascript 1.5.8 and lr 1.4.14; and
  crelt 1.0.7, style-mod 4.1.5, w3c-keyname 2.2.8 and `@marijn/find-cluster-break`
  1.0.4. The text editor of the code dialogs, loaded when one opens.
- fflate 0.8.3, MIT, copyright Arjun Barrett.
- Optional exact B-rep kernel: `@crispcad/exact-kernel` 0.1.25 from the CrispCAD
  kernel lab (https://github.com/CrispStrobe/crispcad-kernel-lab, release
  `exact-kernel-v0.1.25`), MIT AND Apache-2.0, copyright CrispCAD contributors. It
  prebundles smlibwasm 0.6.2 (`@classcad/smlibwasm`, MIT, copyright 2026 AWV
  Informatik AG), built from source by the lab with recorded provenance and
  without its OFL font, with SMLib and its SM_API wrapper from USD BRep
  (Apache-2.0, copyright 2020-2026 NVIDIA CORPORATION & AFFILIATES; a few files
  modified by AWV Informatik AG to fix defects, listed in the smlibpy repository's
  third_party/patches), the Emscripten runtime (MIT) and the Brotli static
  dictionary (MIT). It contains no OpenCASCADE code. The release tarball URL and
  integrity are pinned in package-lock.json; it is a dependency of
  `@brickwright/cad-exact` only, and the standalone app downloads it (9.4 MB
  WebAssembly) only when an exact command or STEP export first runs. Its NOTICE,
  LICENSE and the bundled MIT and Apache-2.0 licence texts ship in the app's
  offline notices (`cad-assets/notices.txt`).
- qrcode-generator 2.0.4, MIT, copyright 2009 Kazuhiko Arase.
- Kiri:Moto 4.7.0 headless FDM slicing engine and curated FDM printer profiles
  (`packages/editor/vendor/kiri-fdm-engine.mjs`, `packages/editor/vendor/kiri-fdm-profiles.json`,
  rebuilt via `scripts/build-kiri-fdm-vendor.mjs` from https://github.com/GridSpace/grid-apps),
  MIT, copyright 2014-2026 Stewart Allen. Its vendored 2D geometry helpers include
  Clipper 6.4.2 (Angus Johnson, Boost Software License 1.0) and JSPoly 1.0.1
  (Ruwan Egodagamage / Boost.Polygon, Boost Software License 1.0). Loaded lazily in a
  Worker only when the user selects the Kiri:Moto slicing engine. The list of files in a Bambu Lab `.gcode.3mf`
  (`packages/geometry/src/slicer/bambu-package.ts`) follows its 3MF export.
- Shared simulation physics package: Brickwright JoltPhysics.js 1.1.0-bw.11
  and Jolt Physics, MIT, copyright Jorrit Rouwe and contributors. The qualified
  fork release URL and integrity are pinned in package-lock.json. It is not
  currently bundled into the standalone editor UI.
- Persistent revision storage adds no runtime third-party dependencies.
  fake-indexeddb 6.2.8 (Apache-2.0) is a development test dependency only.
- Capacitor core/iOS 8.6.0, Filesystem 8.1.5 and Share 8.0.3, MIT, copyright
  Ionic/Capacitor contributors. These are dependencies of the standalone native
  host only, not of the reusable CAD packages.

Development/build dependencies retain their upstream licenses, including
TypeScript (Apache-2.0), Vite/Vitest (MIT), Playwright (Apache-2.0) and type
packages (MIT). package-lock.json pins the complete installed dependency graph.
Selected LDraw source content is bundled separately under CC-BY-4.0, not as a
runtime dependency: selected authored parts and their complete dependency closures.
The first Tile 3 x 6 is by Tore Eriksson, with the box5 primitive by
James Jessiman and the retained per-file history contributors. Exact originals,
attribution, source revision, full licence and conversion notes are retained in
library/ldraw-editor-manifest.json, library/ldraw-reviewed-batch-manifest.json and
library/evidence/ldraw-*.txt. Each batch dependency retains its own author/grant. No LDraw
renderer implementation or full parts library is bundled.

## Trademarks

LEGO® and Technic are trademarks of the LEGO Group, which does not sponsor, authorize or endorse this project.
LDraw™ is a trademark of the Estate of James Jessiman. CrispCAD names them only to say what its LEGO®-compatible
parts, fits and imports work with.

## QR generator license

Copyright (c) 2009 Kazuhiko Arase

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

## Jolt license

MIT License

Copyright (c) 2022-2024 Jorrit Rouwe

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


## SHA-256 fallback

@noble/hashes 2.4.0 (MIT). Used when a native/custom-scheme host lacks WebCrypto.

The MIT License (MIT)

Copyright (c) 2022 Paul Miller (https://paulmillr.com)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the “Software”), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

## Selected Asset Collection models

Ninety-three OpenSCAD models and their derived meshes/previews are from Angelo Nicoli's
MIT-licensed OpenSCAD-Snippet at commit
`4f9e3d4d16b5e427186c1f89e10c2181c437dee6`. Original source paths and per-file
identities are retained in `library/editor-corpus-manifest.json`; the complete
copyright and permission notice is retained in
`library/evidence/corpus-selection-MIT-LICENSE.txt` and in exported model
attribution. The wider archived source corpus retains its individual notices
under `library/corpus/repos/` and per-file grants in `library/corpus/manifest.json`.

## Acorn JavaScript syntax parser

Acorn 8.17.0, MIT; https://github.com/acornjs/acorn. Used by the original bounded JSCAD converter. No submitted JavaScript is executed.

MIT License

Copyright (C) 2012-2022 by various contributors (see AUTHORS)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.


### A2D sample roots and shared source dependency — MIT

The two authored A2D sample roots and shared A2D.scad source are by Michal Altair
Valášek and contributors, pinned at `4ad48205fefd841a468b7916521596f09383add9`
from https://github.com/ridercz/A2D. Original headers and full MIT grant are
retained under `library/sources/a2d/` and
`library/evidence/a2d-MIT-LICENSE.txt`. Exact source/dependency identities and
reviewed grants are recorded in `library/a2d-editor-manifest.json` and carried
into insertion provenance and attribution exports. Their default-root geometry
qualification does not certify the remaining A2D helpers or samples.


### SCON model sources (MIT)

Five unchanged authored example roots and their shared `scon.scad` dependency
are retained from Warren MacEvoy's openscad-scon revision
`c954e07bf0faf571d8eccc259d47e61938666cef`. The exact full copyright, permission
and warranty notice is in `library/evidence/scon-MIT-LICENSE.txt`. Model sources
and derivatives carry the independently reviewed MIT grant and complete notice
in catalogue/project attribution. This is model content, not an added runtime
dependency. Source details and qualifications: `library/scon-editor-manifest.json`.
