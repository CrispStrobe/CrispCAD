#!/usr/bin/env node
// SPDX-License-Identifier: BSD-3-Clause
// Reproducible builder for the vendored Kiri:Moto headless FDM engine
// (packages/editor/vendor/kiri-fdm-engine.mjs) and curated FDM printer profiles
// (packages/editor/vendor/kiri-fdm-profiles.json) from GridSpace/grid-apps (MIT).
//
// Usage:
//   node scripts/build-kiri-fdm-vendor.mjs /path/to/grid-apps
import { build } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const gridAppsRoot = path.resolve(process.argv[2] || '/Volumes/PortableSSD/agent-work/crispcad/grid-apps');
const vendorDir = path.join(repoRoot, 'packages', 'editor', 'vendor');

const CURATED_PROFILES = {
  'generic-marlin': { file: 'Any.Generic.Marlin.json', label: 'Generic Marlin' },
  'generic-klipper': { file: 'Any.Generic.Klipper.json', label: 'Generic Klipper' },
  'bambu-a1': { file: 'Bambu.A1.json', label: 'Bambu Lab A1' },
  'bambu-p1s': { file: 'Bambu.P1S.json', label: 'Bambu Lab P1S / X1' },
  'prusa-mk3s': { file: 'Prusa.i3.MK3S+.json', label: 'Prusa i3 MK3S+' },
  'prusa-mini': { file: 'Prusa.mini.json', label: 'Prusa MINI' },
  'creality-ender3': { file: 'Creality.Ender.3.json', label: 'Creality Ender 3' },
};

const entrySource = `
import './src/add/array.js';
import './src/add/class.js';
import './src/add/three.js';
import { base } from './src/geo/base.js';
import { polygons as POLY } from './src/geo/polygons.js';
import { codec } from './src/kiri/core/codec.js';
import { Widget, newWidget } from './src/kiri/core/widget.js';
import { newPrint } from './src/kiri/core/print.js';
import { FDM } from './src/kiri/mode/fdm/work/init-work.js';
import { conf } from './src/kiri/app/conf/defaults.js';
export { FDM, Widget, newWidget, newPrint, conf, base, codec, POLY };
`;

await fs.mkdir(vendorDir, { recursive: true });
const pkg = JSON.parse(await fs.readFile(path.join(gridAppsRoot, 'package.json'), 'utf8'));
const outfile = path.join(vendorDir, 'kiri-fdm-engine.mjs');

await build({
  stdin: {
    contents: entrySource,
    resolveDir: gridAppsRoot,
    sourcefile: 'kiri-fdm-entry.mjs',
    loader: 'js',
  },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  outfile,
  banner: {
    js: [
      `// SPDX-License-Identifier: MIT AND BSL-1.0`,
      `// Vendored headless FDM slicing engine from GridSpace/grid-apps (Kiri:Moto ${pkg.version}, MIT)`,
      `// with Clipper 6.4.2 (Angus Johnson, BSL-1.0) and JSPoly (Ruwan Egodagamage, BSL-1.0).`,
      `// Rebuilt via: node scripts/build-kiri-fdm-vendor.mjs <grid-apps-dir>`,
    ].join('\n'),
  },
  logOverride: {
    'direct-eval': 'silent',
    'duplicate-object-key': 'silent',
    'duplicate-class-member': 'silent',
  },
  external: [
    'three',
    'manifold-3d',
    'module',
    'node:module',
    './constants',
    './voronoi_structures',
    './voronoi_ctypes',
    '../thirdparty/jsbn',
    './collections',
    './voronoi_predicates',
    './voronoi_builder',
    './point_data',
    './segment_data',
    './cppgen',
    './voronoi_diagram',
    './voronoi',
  ],
  plugins: [{
    name: 'kiri-fdm-shims',
    setup(b) {
      b.onResolve({ filter: /ext\/three\.js$/ }, () => ({ path: 'kiri-three', namespace: 'shim' }));
      b.onResolve({ filter: /ext\/earcut\.js$/ }, () => ({ path: 'kiri-earcut', namespace: 'shim' }));
      b.onResolve({ filter: /moto\/quickjs\.js$/ }, () => ({ path: 'kiri-eval', namespace: 'shim' }));
      b.onResolve({ filter: /ext\/jszip|ext\/tween|ext\/manifold/ }, () => ({ path: 'kiri-empty', namespace: 'shim' }));
      b.onLoad({ filter: /.*/, namespace: 'shim' }, (args) => {
        if (args.path === 'kiri-three') {
          return {
            contents: [
              'import * as _THREE from "three";',
              'export const THREE = Object.assign({}, _THREE);',
              'export default THREE;',
              'export class TrackballControls {}',
              'export class Line2 {}',
              'export class LineSegmentsGeometry {}',
              'export class LineSegments2 {}',
              'export class LineGeometry {}',
              'export class LineMaterial {}',
              'export class SVGLoader {}',
              'export const BufferGeometryUtils = {};',
              'export const MeshBVHLib = {};',
            ].join('\n'),
            resolveDir: repoRoot,
          };
        }
        if (args.path === 'kiri-earcut') {
          return { contents: 'export default function earcut() { return []; }' };
        }
        if (args.path === 'kiri-eval') {
          return {
            contents: 'export async function createVM() { return { setContext() {}, eval() { return undefined; }, dispose() {} }; } export default createVM;',
          };
        }
        return { contents: 'export default {};' };
      });
    },
  }],
});

const profiles = {};
for (const [id, spec] of Object.entries(CURATED_PROFILES)) {
  const raw = JSON.parse(await fs.readFile(path.join(gridAppsRoot, 'src', 'kiri', 'dev', 'fdm', spec.file), 'utf8'));
  // Strip any huge embedded base64/binary extras if not needed, keep bed/extruders/gcodePre/gcodePost/gcodeLayer/gcodeFan/extrudeAbs
  profiles[id] = {
    label: spec.label,
    device: {
      deviceName: raw.deviceName || spec.label,
      bedWidth: raw.bedWidth ?? 220,
      bedDepth: raw.bedDepth ?? 220,
      maxHeight: raw.maxHeight ?? 250,
      bedRound: Boolean(raw.bedRound),
      originCenter: Boolean(raw.originCenter),
      extrudeAbs: Boolean(raw.extrudeAbs),
      gcodePre: Array.isArray(raw.gcodePre) ? raw.gcodePre : [],
      gcodePost: Array.isArray(raw.gcodePost) ? raw.gcodePost : [],
      gcodeFan: Array.isArray(raw.gcodeFan) ? raw.gcodeFan : ['M106 S{fan_speed}'],
      gcodeLayer: Array.isArray(raw.gcodeLayer) ? raw.gcodeLayer : [],
      extruders: Array.isArray(raw.extruders) && raw.extruders.length
        ? raw.extruders
        : [{ extFilament: 1.75, extNozzle: 0.4, extSelect: ['T0'], extDeselect: [], extOffsetX: 0, extOffsetY: 0 }],
    },
  };
}
await fs.writeFile(path.join(vendorDir, 'kiri-fdm-profiles.json'), JSON.stringify(profiles, null, 2) + '\n', 'utf8');

const engineStat = await fs.stat(outfile);
const profStat = await fs.stat(path.join(vendorDir, 'kiri-fdm-profiles.json'));
console.log(`Built ${path.relative(repoRoot, outfile)} (${(engineStat.size / 1024).toFixed(1)} KB)`);
console.log(`Built ${path.relative(repoRoot, path.join(vendorDir, 'kiri-fdm-profiles.json'))} (${(profStat.size / 1024).toFixed(1)} KB)`);
