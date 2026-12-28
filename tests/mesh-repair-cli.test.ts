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

it('repairs raw STL coordinates, verifies output bytes, protects existing files and isolates batch failures',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'raw-repair-'));
 const {readFile,readdir}=await import('node:fs/promises');
 const {readSTLForRepair,measureMeshDeviation}=await import('@brickwright/cad-geometry');
 const input=join(folder,'original.stl'),output=join(folder,'final.stl'),report=join(folder,'audit.json');
 const cli=(...args:string[])=>promisify(execFile)(process.execPath,[resolve('apps/cli/crispcad.mjs'),'repair',...args]);
 const soup=cube(10,[4,15,-.001]);
 const sliver=[4,15,-.001,14,15,-.001,9,15.0000006,-.001];
 const source=asciiSTL([...soup,...sliver,...flip(sliver,[0])]);
 try{
  await writeFile(input,source);
  const {stdout}=await cli(input,output,'--report',report,'--min-wall','12');
  expect(await readFile(report,'utf8')).toBe(stdout);
  expect(JSON.parse(stdout).files[0]).toMatchObject({ok:true,written:true,storedNormals:{missing:14},before:{duplicateFaces:2,sliverTriangles:2,nonManifoldEdges:1},
   serialized:{triangles:12,closed:true,storedNormals:{opposed:0,missing:0}},print:{thresholdMm:12}});
  const bytes=await readFile(output);
  const deviation=JSON.parse(stdout).files[0].deviation;
  expect(deviation).toEqual(measureMeshDeviation(readSTLForRepair(Buffer.from(source)),readSTLForRepair(bytes)));
  expect(deviation.maxMm).toBeGreaterThan(0);
  expect(deviation.originalToRepaired.faceMm).toBeUndefined();
  expect(readSTLForRepair(bytes).positions).toEqual(soup.map(Math.fround));
  const occupied=await cli(input,output).then(()=>{throw Error('expected occupied path');},e=>e);
  expect(occupied.code).toBe(1);
  expect(JSON.parse(occupied.stdout).files[0]).toMatchObject({written:false,before:{duplicateFaces:2}});
  const existingReport=await cli(input,'--dry-run','--report',report).then(()=>{throw Error('expected occupied report');},e=>e);
  expect(existingReport.code).toBe(1);
  expect(JSON.parse(existingReport.stdout)).toMatchObject({ok:false,reportError:expect.any(String)});
  expect(await readFile(report,'utf8')).toBe(stdout);
  await expect(cli(input,input)).rejects.toMatchObject({code:1});
  expect(await readFile(input,'utf8')).toBe(source);expect(await readFile(output)).toEqual(bytes);
  const open=join(folder,'holes.stl'),out=join(folder,'batch');
  await writeFile(open,asciiSTL(without(cube(),[2,3])));
  const dry=JSON.parse((await cli(open,'--dry-run','--mode','aggressive')).stdout);
  expect(dry.files[0]).toMatchObject({ok:true,written:false,before:{planarHoles:1}});
  const batch=await cli(open,output,'--mode','conservative','--out',out).then(()=>{throw Error('expected partial failure');},e=>e);
  expect(batch.code).toBe(1);
  expect(JSON.parse(batch.stdout).files.map((f:{written:boolean})=>f.written)).toEqual([false,true]);
  expect(await readdir(out)).toEqual(['final-repaired.stl']);
 }finally{await rm(folder,{recursive:true,force:true});}
},180000);
