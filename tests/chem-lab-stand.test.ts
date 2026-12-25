// SPDX-License-Identifier: BSD-3-Clause
// Verifies the All-PLA Chemical Laboratory Toolkit parts:
// every .cadcode part builds as a watertight solid fitting the Bambu Lab A1 bed (256x256x256 mm),
// sits flat on Z=0 in print orientation, and follows the active printer profile fits.
import {beforeAll,describe,expect,it} from 'vitest';
import {readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {compileCode,createCadSession,createCommandRunner} from '@brickwright/cad-core';
import {createGeometryKernel,exportSTL,checkModelLibrarySTL} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';

const PARTS_DIR='examples/chem-lab-stand/parts';
const IDENTITY=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1] as const;

let kernel:GeometryKernel;
beforeAll(async()=>{
 kernel=await createGeometryKernel({wasmBinary:await readFile('node_modules/manifold-3d/manifold.wasm')});
},60_000);

describe('chem-lab-stand printable PLA toolkit',{timeout:180_000},()=>{
 it('builds every .cadcode part as a closed, A1-bed-sized solid on Z=0 and passes STL screening',async()=>{
  const files=(await readdir(PARTS_DIR)).filter(f=>f.endsWith('.cadcode')).sort();
  expect(files.length).toBeGreaterThanOrEqual(12);
  for(const file of files){
   const source=await readFile(join(PARTS_DIR,file),'utf8');
   const session=createCadSession(),runner=createCommandRunner(session);
   runner.run('printer add "Bambu Lab A1" from bambu-a1-pla');
   session.addCode({version:2,language:'brickwright-cad-script',parameters:{},source},file);
   const evaluated=kernel.evaluate(session.state.document);
   expect(evaluated.bodies,file).toHaveLength(1);
   const body=evaluated.bodies[0];
   expect(body.volume,file).toBeGreaterThan(200);
   expect(body.bounds.min[2],`${file} sits on Z=0`).toBeGreaterThanOrEqual(-0.05);
   expect(body.bounds.min[2],`${file} touches Z=0`).toBeLessThanOrEqual(0.05);
   const size=[0,1,2].map(i=>body.bounds.max[i]-body.bounds.min[i]);
   for(let i=0;i<3;i++)expect(size[i],`${file} axis ${i} fits A1 256 mm bed`).toBeLessThanOrEqual(256);
   const stl=Buffer.from(exportSTL(evaluated.bodies));
   const screen=await checkModelLibrarySTL(stl,{toMillimetresZUp:[...IDENTITY],checkedOn:'2026-12-25',maxExtentMm:256});
   for(const [check,status] of Object.entries(screen.checks))expect(status,`${file} STL ${check}`).toBe('pass');
   session.dispose();
  }
 });

 it('propagates Thread clearance and Dovetail play from the active printer profile and supports parametric overrides',async()=>{
  const thumbSource=await readFile(join(PARTS_DIR,'thumbscrew.cadcode'),'utf8');
  expect(compileCode({version:2,language:'brickwright-cad-script',parameters:{},source:thumbSource}).fits).toEqual({thread_gap:'Thread clearance'});
  const s=createCadSession(),runner=createCommandRunner(s);
  runner.run('printer add "Bambu Lab A1" from bambu-a1-pla');
  const id=s.addCode({version:2,language:'brickwright-cad-script',parameters:{shaft_length:'34'},source:thumbSource},'Long Thumbscrew');
  const before=kernel.evaluate(s.state.document).bodies[0];
  expect(before.bounds.max[0]-before.bounds.min[0]).toBeGreaterThan(48);
  runner.run('printer pick thread-clearance 0.25');
  const node=s.state.document.nodes[id];
  expect(node.kind==='code'&&node.program.parameters.thread_gap).toBe('0.25 mm');
  const after=kernel.evaluate(s.state.document).bodies[0];
  expect(after.volume).toBeLessThan(before.volume);
  s.dispose();
 });
});
