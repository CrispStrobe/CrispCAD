// SPDX-License-Identifier: BSD-3-Clause
// The converter must work in the minified production build. It once dispatched methods by
// `value.constructor.name`, which minification renames (Shape → "os"), so every catalog insert and
// kernelCAD import failed in the built editor while the unit tests (unminified) passed. This bundles the
// converter as the production build does (identifiers minified, names not kept) and checks it converts
// exactly as the source does, and that no class name is read at run time.
import {describe,expect,it} from 'vitest';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {importKernelCAD} from '@brickwright/cad-core';

const source="meta({ name: 'probe', license: 'CC0-1.0' });\nconst w = param('w', 20, { min: 5, max: 40 });\nconst a = assembly('probe');\nconst p = path().moveTo(0, 0).lineTo(w, 0).lineTo(w, 10).lineTo(0, 10).close();\na.part('plate', p.extrude(4).translate(1, 2, 3).rotateZ(15).color('#aa5522'));\na.part('post', box(5, 5, 20).union(cylinder(25, 2)).subtract(box(1, 1, 30)).scale(1.5));\na.part('spring', path().moveTo(8, -0.5).lineTo(12, -0.5).lineTo(12, 0.5).lineTo(8, 0.5).close().sweep(helix({ radius: 10, pitch: 6, turns: 2 }), { spine: 'helix', section: 'transverse' }));\nreturn a.model();\n";

describe('kernelCAD converter in a minified build',()=>{
 it('reads no class names at run time',()=>{
  for(const file of ['kcad-import','kcad-file','kcad-catalog','kcad-strip-types'])expect(readFileSync(`packages/core/src/${file}.ts`,'utf8').replace(/\/\/[^\n]*/g,''),file).not.toMatch(/constructor\.name|\.name\s*===?\s*['"](?:Shape|Sketch|PathBuilder|Assembly)/);
 });
 it('converts exactly as the unminified source',async()=>{
  const out=await build({entryPoints:['packages/core/src/kcad-import.ts'],bundle:true,minify:true,keepNames:false,format:'esm',platform:'node',write:false,logLevel:'silent'});
  const folder=mkdtempSync(join(tmpdir(),'kcad-min-'));
  try{
   const file=join(folder,'kcad-import.min.mjs');writeFileSync(file,out.outputFiles[0].text);
   const minified=await import(pathToFileURL(file).href) as typeof import('@brickwright/cad-core');
   const a=importKernelCAD(source),b=minified.importKernelCAD(source,{w:30}),c=importKernelCAD(source,{w:30});
   expect(a.parts.map(p=>p.name)).toEqual(['plate','post','spring']);
   expect(b.parts).toEqual(c.parts);expect(b.license).toBe('CC0-1.0');
  }finally{rmSync(folder,{recursive:true,force:true});}
 },120000);
});
