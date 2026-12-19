// SPDX-License-Identifier: BSD-3-Clause
// Mesh repair (P27): broken STLs made here, so that each fault is known exactly. The repair must close, turn and
// clean what it safely can, list each change, refuse the rest by name, and the result must be what Manifold builds.
import {readdirSync,readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,formatMeshRepair,setLocale} from '@brickwright/cad-core';
import type {MeshRepairHost,MeshRepairResult} from '@brickwright/cad-core';
import {createGeometryKernel,meshFileFragment,repairMesh} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {asciiSTL,capAbove,crossedCube,cube,flip,flipAll,indexed,mirrorX,sphere,tJunctionCube,triangles,without} from './mesh-repair-fixtures.js';

let kernel:GeometryKernel;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});setLocale('en');});
const repair=(soup:number[]):MeshRepairResult=>{const {positions,indices}=indexed(soup);return repairMesh(positions,indices,{union:shells=>kernel.unionShells(shells)});};
const kinds=(r:MeshRepairResult)=>Object.fromEntries(r.changes.map(c=>[c.kind,c.count]));
/** What Manifold makes of the repaired mesh as a body: its volume, or the error. */
function built(r:MeshRepairResult):number{
 const s=createCadSession();s.add({kind:'mesh',positions:r.positions,indices:r.indices} as never,{name:'Mesh'});
 return kernel.evaluate(s.state.document).volume;
}
const sideOf=(soup:number[],x:number)=>{const out:number[]=[];for(let t=0;t<triangles(soup);t++)if((soup[t*9]+soup[t*9+3]+soup[t*9+6])/3>x)out.push(t);return out;};

describe('repairMesh',()=>{
 it('closes a flat opening (a cube missing its top)',()=>{
  const r=repair(without(cube(),[2,3]));
  expect(r.before.openEdges).toBe(4);
  expect(kinds(r)).toEqual({'closed-opening':1});
  expect(r.changes[0]).toMatchObject({flat:true,edges:4});expect(r.changes[0].areaMm2).toBeCloseTo(100,6);
  expect(r.solid).toBe(true);expect(built(r)).toBeCloseTo(1000,3);
 });
 it('turns flipped triangles, and a shell written inside out',()=>{
  const flipped=repair(flip(cube(),[0,5,7]));
  expect(kinds(flipped)).toEqual({'turned-triangles':3});expect(built(flipped)).toBeCloseTo(1000,3);
  const inverted=repair(flipAll(cube()));
  expect(kinds(inverted)).toEqual({'turned-shell':1});expect(built(inverted)).toBeCloseTo(1000,3);
 });
 it('keeps a void inside, facing inward, and turns one written outward',()=>{
  const r=repair([...cube(),...cube(4,[3,3,3])]);
  expect(kinds(r)).toEqual({'turned-shell':1});expect(built(r)).toBeCloseTo(1000-64,3);
 });
 it('removes a shell that is in the file twice, and an inner wall between two shells',()=>{
  const twice=repair([...cube(),...cube()]);
  expect(kinds(twice)).toEqual({duplicate:12});expect(built(twice)).toBeCloseTo(1000,3);
  // A cube and its mirror image at x = 10: their faces there lie on each other facing opposite ways.
  const glued=repair([...cube(),...mirrorX(cube(),10)]);
  expect(kinds(glued)).toEqual({'inner-pair':2});expect(glued.solid).toBe(true);expect(built(glued)).toBeCloseTo(2000,3);
  // Side by side with their own triangles on x = 10: two shells that touch in a face are merged into one solid shell.
  const touching=repair([...cube(),...cube(10,[10,0,0])]);
  expect(touching.solid).toBe(true);expect(touching.after.shells).toBe(1);expect(kinds(touching)['merged-shells']).toBe(2);expect(built(touching)).toBeCloseTo(2000,3);
 });
 it('merges overlapping shells (a double shell a little off) with the mesh kernel',()=>{
  const r=repair([...cube(),...cube(10,[3,3,3])]);
  expect(kinds(r)).toEqual({'merged-shells':2});
  expect(r.changes[0].volumeBeforeMm3).toBeCloseTo(2000,3);expect(r.changes[0].volumeAfterMm3).toBeCloseTo(2000-343,3);
  expect(built(r)).toBeCloseTo(1657,3);
  // Without the kernel they are named, not merged.
  const {positions,indices}=indexed([...cube(),...cube(10,[3,3,3])]),alone=repairMesh(positions,indices);
  expect(alone.refused.map(x=>x.kind)).toEqual(['overlapping-shells']);
 });
 it('joins corners a hair apart, drops triangles without area, splits T-junctions, separates touching edges',()=>{
  expect(kinds(repair(cube().map((v,i)=>v+(i%7===0?1e-6:0))))).toEqual({'joined-corners':11});
  expect(kinds(repair([...cube(),0,0,0,5,0,0,10,0,0]))).toEqual({degenerate:1});
  const t=repair(tJunctionCube());expect(kinds(t)).toEqual({'t-junction':1});expect(built(t)).toBeCloseTo(1000,3);
  const e=repair([...cube(),...cube(10,[10,10,0])]);expect(kinds(e)).toEqual({'touching-edge':1});expect(built(e)).toBeCloseTo(2000,3);
 });
 it('closes a small curved opening, refuses a large one that is not flat, and says where',()=>{
  const s=sphere();
  const small=repair(without(s,capAbove(s,9.6)));
  expect(small.changes.find(c=>c.kind==='closed-opening')).toMatchObject({flat:false});expect(small.solid).toBe(true);
  const large=repair(without(s,sideOf(s,6)));
  expect(large.refused.map(r=>r.kind)).toEqual(['large-opening','still-open']);expect(large.solid).toBe(false);
  expect(large.refused[0].at![0]).toBeGreaterThan(5);
  expect(formatMeshRepair('Ball',large)).toMatch(/Not closed: an opening of 21\d(\.\d)? mm² that is not flat \(40 edges\) near 6, 0, 0\./);
 });
 it('removes loose debris and leaves an open sheet open',()=>{
  expect(kinds(repair([...cube(),0,0,30,0.1,0,30,0,0.1,30]))).toEqual({'loose-piece':1});
  const sheet=repair([...cube(),0,0,30,10,0,30,0,10,30,10,0,30,10,10,30,0,10,30]);
  expect(sheet.changes).toEqual([]);expect(sheet.refused.map(r=>r.kind)).toEqual(['still-open']);expect(sheet.solid).toBe(false);
 });
 it('names a surface that crosses itself and leaves it',()=>{
  const r=repair(crossedCube());
  expect(r.changes).toEqual([]);expect(r.refused).toMatchObject([{kind:'crosses-itself',count:3}]);
 });
 it('repairs a localized self-crossing pinch on a closed mesh into a crossing-free solid (P27)',()=>{
  // Push one pole of a subdivided sphere across the opposite wall to create a localized self-crossing.
  const pinched=[...sphere(20,16,24)];
  for(let k=2;k<pinched.length;k+=3)if(pinched[k]>19.5)pinched[k]=-28;
  const r=repair(pinched);
  expect(r.solid).toBe(true);
  expect(r.refused).toEqual([]);
  expect(r.changes.some(c=>c.kind==='resolved-self-crossing')).toBe(true);
 });
 it('changes nothing in a good mesh, also not the order of its triangles',()=>{
  const {positions,indices}=indexed(cube()),r=repairMesh(positions,indices);
  expect(r.changes).toEqual([]);expect(r.refused).toEqual([]);expect(r.positions).toEqual(positions);expect(r.indices).toEqual(indices);
  expect(formatMeshRepair('Cube',r)).toBe('Cube: nothing to repair; the mesh is a closed solid (12 triangles).');
 });
 it('repairs a large mesh with a few faults in a few seconds',()=>{
  const s=sphere(40,140,296),broken=flip(without(s,[5000,5001,5002,20000,20001,40000]),[100,101,102,30000]);
  const start=performance.now(),r=repair(broken),ms=performance.now()-start;
  expect(r.solid).toBe(true);expect(kinds(r)['turned-triangles']).toBe(4);expect(r.changes.filter(c=>c.kind==='closed-opening')).toHaveLength(3);
  // About 2 s on a quiet machine; the bound only catches a runaway (the Mac is shared, its load reaches 60).
  expect(ms).toBeLessThan(120000);
 },180000);
 it('runs the bundled LDraw STL corpus through repair without breaking any solid (P41 / P27)',()=>{
  const dir='library/meshes/ldraw',files=readdirSync(dir).filter(f=>f.endsWith('.stl')).sort();
  expect(files.length).toBeGreaterThanOrEqual(185);
  let mergedCount=0,turnedCount=0;
  for(const file of files){
   const parsed=meshFileFragment(file,readFileSync(`${dir}/${file}`));
   expect(parsed,file).toBeDefined();
   for(const id of parsed!.fragment.roots){
    const node=parsed!.fragment.nodes[id] as {kind:string;positions:number[];indices:number[]};
    if(node.kind!=='mesh')continue;
    const before=kernel.evaluate(parsed!.fragment).volume;
    const r=repairMesh(node.positions,node.indices,{union:shells=>kernel.unionShells(shells)});
    expect(r.solid,`${file}: refused=${JSON.stringify(r.refused)}`).toBe(true);
    expect(r.refused,file).toEqual([]);
    const after=built(r);
    expect(after,file).toBeGreaterThan(0);
    const flippedShell=r.changes.some(c=>c.kind==='turned-shell');
    if(before>0&&!flippedShell)expect(Math.abs(after-before)/before,`${file}: vol ${before} -> ${after}`).toBeLessThan(0.01);
    if(r.changes.some(c=>c.kind==='merged-shells'))mergedCount++;
    if(flippedShell)turnedCount++;
   }
  }
  // 7930.stl merges two flush-touching shells into one; 98369.stl flips an inside-out handle shell and merges it.
  expect(mergedCount).toBeGreaterThanOrEqual(2);
  expect(turnedCount).toBeGreaterThanOrEqual(1);
 },180000);
});

describe('repair, the command',()=>{
 const host:MeshRepairHost={repair:async(mesh,settings)=>repairMesh(mesh.positions,mesh.indices,{...settings,union:shells=>kernel.unionShells(shells)})};
 it('imports an open STL as a reference, and repair makes it a printable body in one Undo step',async()=>{
  const read=meshFileFragment('open box.stl',new TextEncoder().encode(asciiSTL(flip(without(cube(),[2,3]),[0]))))!;
  expect(read.open).toEqual(['open box']);
  const s=createCadSession();s.insert(read.fragment,[0,0,0]);const id=s.state.document.roots[0];
  expect(s.state.document.nodes[id]).toMatchObject({reference:true,surface:true});
  // The open mesh is shown; it is not built as a solid.
  expect(kernel.evaluate(s.state.document).volume).toBe(0);
  const before=s.state.revision,out=await createCommandRunner(s,{meshRepair:host}).runAsync('repair "open box"');
  expect(out.edited).toBe(true);expect(s.state.revision).toBe(before+1);
  expect(out.output).toContain('Turned 1 triangle that faced the wrong way');expect(out.output).toContain('Closed a flat opening of 100 mm² (4 edges) near 5, 5, 10.');
  expect(out.output).toContain('Now a closed solid of 1 000 mm³ that can be printed.');
  const node=s.state.document.nodes[id];expect(node.reference).toBeUndefined();expect((node as {surface?:true}).surface).toBeUndefined();
  expect(kernel.evaluate(s.state.document).volume).toBeCloseTo(1000,3);
  s.undo();expect(s.state.document.nodes[id]).toMatchObject({reference:true,surface:true});
 });
 it('refuses bodies that are not meshes, and says so in German too',async()=>{
  const s=createCadSession();s.add({kind:'box',size:[10,10,10]},{name:'Block'});
  await expect(createCommandRunner(s,{meshRepair:host}).runAsync('repair Block')).rejects.toThrow('Block is not a mesh: repair works on imported meshes');
  setLocale('de');
  try{await expect(createCommandRunner(s,{meshRepair:host}).runAsync('repair Block')).rejects.toThrow('Block ist kein Netz');}finally{setLocale('en');}
 });
 it('makes no history entry when nothing changes',async()=>{
  const s=createCadSession();s.add({kind:'mesh',...indexed(cube())} as never,{name:'Good'});
  const before=s.state.revision,out=await createCommandRunner(s,{meshRepair:host}).runAsync('repair Good');
  expect(out.edited).toBe(false);expect(s.state.revision).toBe(before);expect(out.output).toContain('nothing to repair');
 });
});
