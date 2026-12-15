// SPDX-License-Identifier: BSD-3-Clause
// Mesh repair (P27) from the CLI, which runs the MCP host: an open STL comes in as a reference, `repair` closes it.
import {expect,it} from 'vitest';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {asciiSTL,cube,flip,without} from './mesh-repair-fixtures.js';

it('imports an open STL as a reference and repairs it into a printable body',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'cad-repair-')),project=join(folder,'parts.bcad'),file=join(folder,'open box.stl');
 const cli=(...args:string[])=>promisify(execFile)(process.execPath,[resolve('apps/cli/crispcad.mjs'),...args],{maxBuffer:64*1024*1024});
 const json=async(...args:string[])=>JSON.parse((await cli(...args)).stdout);
 try{
  await writeFile(file,asciiSTL(flip(without(cube(20),[2,3]),[0,7])));
  const imported=await json('import',project,file);
  expect(imported.committed).toBe(true);expect(imported.bodies[0]).toMatchObject({name:'open box',reference:true});
  expect(imported.warning).toContain('Not closed solids, imported as references (shown, not printed): open box.');
  const repaired=await json('run',project,'repair "open box"');
  expect(repaired.committed).toBe(true);
  const output=repaired.results[0].output;
  expect(output).toContain('Turned 2 triangles that faced the wrong way');
  expect(output).toContain('Closed a flat opening of 400 mm² (4 edges)');
  expect(output).toContain('Now a closed solid of 8 000 mm³ that can be printed.');
  const model=await json('inspect',project);expect(model.bodies[0].volumeMm3).toBeCloseTo(8000,2);
  const again=await json('run',project,'repair "open box"');
  expect(again.committed).toBe(false);expect(again.results[0].output).toContain('nothing to repair');
 }finally{await rm(folder,{recursive:true,force:true});}
},300000);
