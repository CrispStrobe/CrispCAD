// SPDX-License-Identifier: BSD-3-Clause
// The bounded TypeScript stripper for kernelCAD scripts, against the TypeScript compiler.
import {describe,expect,it} from 'vitest';
import {readFileSync,readdirSync} from 'node:fs';
import {importKernelCAD,importKernelCADFile,stripKcadTypes} from '@brickwright/cad-core';
// @ts-expect-error untyped script module
import {stripTypes} from '../scripts/convert-kcad.mjs';

const same=(source:string)=>{
 const a=importKernelCAD(stripTypes(source)),b=importKernelCAD(stripKcadTypes(source));
 expect(b.parts).toEqual(a.parts);expect(b.parameters).toEqual(a.parameters);expect(b.skippedParts).toEqual(a.skippedParts);
};

describe('kernelCAD type stripper',()=>{
 it('blanks type syntax and keeps every other character in place',()=>{
  const source="const a: number = 2, s = 'x: y';\nconst f = (x: number, y?: [number, number], ...r: Array<Map<string, number>>): number => x * 2;\nfunction g<T>(p: { a: number }, q = { k: 1 }): void { const z = p!.a as number; }\ntype P = [number, number] | null;\ninterface Q { a: number }\nconst m = new Map<string, number>();\nconst c = cond ? (a) : b;\nconst t = `${x as number}`;\nconst k = [1, 2] as const;\nif (a !== b && !c) {}\nconst u = 1, v: [number, number] = [f(1, 2), 3], w: number = 4;\n";
  const out=stripKcadTypes(source);
  expect(out.length).toBe(source.length);expect(out.split('\n').length).toBe(source.split('\n').length);
  const words=out.replace(/\s+/g,' ');
  expect(words).toContain("const a = 2, s = 'x: y';");
  expect(words).toContain('const f = (x , y , ...r ) => x * 2;');
  expect(words).toContain('function g (p , q = { k: 1 }) { const z = p .a ; }');
  expect(words).toContain('const m = new Map ();');
  expect(words).toContain('const c = cond ? (a) : b;');
  expect(words).toContain('const t = `${x }`;');
  expect(words).toContain('const k = [1, 2] ;');
  expect(words).toContain('if (a !== b && !c) {}');
  expect(words).toContain('const u = 1, v = [f(1, 2), 3], w = 4;');
  expect(words).not.toContain('type P');expect(words).not.toContain('interface');
 });

 it('converts the CC0 fixtures exactly as the TypeScript compiler does',()=>{
  for(const file of readdirSync('tests/fixtures/kcad').filter(f=>f.endsWith('.kcad.ts')))same(readFileSync(`tests/fixtures/kcad/${file}`,'utf8'));
 },60000);

 it('imports a .kcad.ts file as code bodies whose programs name the file, hash and licence',async()=>{
  const source=readFileSync('tests/fixtures/kcad/reflector-board.kcad.ts','utf8');
  const {fragment,converted,sha256}=await importKernelCADFile('reflector-board.kcad.ts',source,{scale:1.2});
  expect(fragment.roots).toHaveLength(converted.parts.length);
  const first=fragment.nodes[fragment.roots[0]];
  expect(first.kind==='code'&&first.program.source.startsWith(`// Converted from the kernelCAD script reflector-board.kcad.ts (SHA-256 ${sha256}); content licence CC0-1.0.`)).toBe(true);
  expect(first.kind==='code'&&first.program.source).toContain('"scale":1.2');
  const credited=await importKernelCADFile('x.kcad.js',"meta({ title: 'Cube', author: 'Ada', license: 'CC-BY-4.0' });\nreturn box(1, 1, 1);");
  expect(credited.fragment.version).toBe(56);expect(credited.fragment.provenance?.records[0].asset).toMatchObject({title:'Cube',author:'Ada',licence:{spdx:'CC-BY-4.0',review:'declared'}});
  expect(fragment.provenance).toBeUndefined();
 });
});
