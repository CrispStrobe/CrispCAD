// SPDX-License-Identifier: BSD-3-Clause
// Ready to print (P29) from the CLI (the MCP host): lay-flat, fit-bed and an STL with a first-layer bevel.
import {expect,it} from 'vitest';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {importSTL} from '@brickwright/cad-geometry';

it('lays a face down, splits a long part with pins, and bevels the first layer of an STL',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'cad-print-')),project=join(folder,'parts.bcad');
 const cli=(...args:string[])=>promisify(execFile)(process.execPath,[resolve('apps/cli/crispcad.mjs'),...args],{maxBuffer:64*1024*1024});
 const json=async(...args:string[])=>JSON.parse((await cli(...args)).stdout);
 try{
  await json('run',project,'box 300,40,20');
  const flat=await json('run',project,'lay-flat Box y');
  expect(flat.results[0].output).toBe('Turned Box by 90° and dropped it onto the bed. Box lies on the bed with 6000 mm².');
  const split=await json('run',project,'fit-bed Box bed 180,180,180 pin 3');
  expect(split.committed).toBe(true);expect(split.results[0].output).toContain('Box (300 × 20 × 40 mm) in 2 pieces for a 180 × 180 × 180 mm bed:');
  expect(split.results[0].output).toMatch(/Joint of pieces 1 and 2 at x = 0: \d pins at/);
  const model=await json('inspect',project);
  expect(model.bodies.filter((b:any)=>/^Box, piece/.test(b.name))).toHaveLength(2);
  const plain=join(folder,'plain.stl'),bevelled=join(folder,'bevelled.stl');
  await json('stl',project,plain);await json('stl',project,bevelled,'--first-layer-bevel','0.4');
  const footX=(bytes:Uint8Array)=>{const {positions}=importSTL(bytes);let most=-Infinity;for(let i=0;i<positions.length;i+=3)if(positions[i+2]<1e-3)most=Math.max(most,positions[i]);return most;};
  expect(footX(new Uint8Array(await readFile(bevelled)))).toBeCloseTo(footX(new Uint8Array(await readFile(plain)))-0.4,3);
 }finally{await rm(folder,{recursive:true,force:true});}
},300000);
