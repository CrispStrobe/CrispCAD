// SPDX-License-Identifier: BSD-3-Clause
import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {CAD_SCRIPT_KEYWORDS,CAD_SCRIPT_UNITS,cadScriptFunctions,codeExamples} from '@brickwright/cad-core';

/** The function names a compiler source compares a call with. */
function namesIn(file:string):Set<string>{
 const source=readFileSync(new URL(`../packages/core/src/${file}`,import.meta.url),'utf8'),found=new Set<string>();
 for(const match of source.matchAll(/\b(?:call|a|ast|node|sequence|p)\.name(?:===|!==)'([A-Za-z0-9]+)'/g))found.add(match[1]);
 for(const match of source.matchAll(/\[('[^\]]+')\]\.includes\((?:(?:call|a|ast|node)\.)?name\)/g))for(const name of match[1].matchAll(/'([A-Za-z0-9]+)'/g))found.add(name[1]);
 for(const match of source.matchAll(/peek\(\)===?'([A-Za-z][A-Za-z0-9]+)'/g))found.add(match[1]);
 if(file==='parameters.ts'){
  for(const match of source.matchAll(/const unary = \[([^\]]+)\]/g))for(const name of match[1].matchAll(/'([A-Za-z0-9]+)'/g))found.add(name[1]);
  for(const match of source.matchAll(/\bname\s*===\s*'([A-Za-z0-9]+)'/g))found.add(match[1]);
 }
 // Not functions: refused object keys, and `param d: mm = 4.9 fit "Pin"`.
 for(const word of ['constructor','prototype','fit'])found.delete(word);
 return found;
}
describe('the function list the code editor reads',()=>{
 it.each(['code.ts','code-profiles.ts','code-text.ts','parameters.ts'])('has every function %s knows',file=>{
  const listed=new Set(cadScriptFunctions.map(f=>f.name)),compiler=namesIn(file);
  if(file!=='code-text.ts')expect(compiler.size).toBeGreaterThan(10);
  expect([...compiler].filter(name=>!listed.has(name))).toEqual([]);
 });
 it('names nothing the compiler does not know, and nothing twice',()=>{
  const compiler=new Set(['code.ts','code-profiles.ts','code-text.ts','parameters.ts'].flatMap(file=>[...namesIn(file)]));
  expect(cadScriptFunctions.filter(f=>!compiler.has(f.name)).map(f=>f.name)).toEqual([]);
  expect(new Set(cadScriptFunctions.map(f=>f.name)).size).toBe(cadScriptFunctions.length);
 });
 it('covers the shipped examples',()=>{
  const known=new Set([...cadScriptFunctions.map(f=>f.name),...CAD_SCRIPT_KEYWORDS,...CAD_SCRIPT_UNITS]);
  for(const example of codeExamples)for(const [,name] of example.source.matchAll(/\b([A-Za-z][A-Za-z0-9]*)\(/g))expect(known.has(name),`${example.id}: ${name}`).toBe(true);
 });
});
