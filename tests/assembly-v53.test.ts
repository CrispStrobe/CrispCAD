// SPDX-License-Identifier: BSD-3-Clause
// Mates, document version 53: angle, tangent (plane and cylinder), edge-coincident (lines and
// circles named as exact edge references) and symmetric mates, distance and angle limits, and the
// assembly's grounded bodies. Each kind: a solved placement, a refused over-constrained set and a
// stale name reported, never bound to another face or edge.
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {MateError,compileModelSource,copiedMates,generateModelSource,validateDocument,createCadSession,createCommandJournal,createCommandRunner,createDocument,identityTransform,mateDocumentVersion,parseDocument,remapMateFaces,serializeDocument,setLocale} from '@brickwright/cad-core';
import type {AssemblyMate,CadDocument,ExactCommandHost,MateBodyFaces,MateFaceGeometry,MateSide} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

vi.setConfig({testTimeout:240_000});
let exact:ExactBackend,manifold:GeometryKernel;
beforeAll(async()=>{
 [exact,manifold]=await Promise.all([createExactBackend(),createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')})]);
},240_000);
afterAll(()=>setLocale('en'));
const host:ExactCommandHost={run:async request=>runExactRequest(exact,request)};
const kernels=[exactKernelIdentity];
const faces=async(doc:CadDocument,id:string):Promise<MateBodyFaces>=>{const r=await host.run({operation:'faces',document:doc,bodies:[id]});if(r.operation!=='faces')throw new Error('faces');return r.bodies[0];};
const faceNumber=async(doc:CadDocument,id:string,test:(f:MateFaceGeometry)=>boolean)=>{const list=(await faces(doc,id)).faces,i=list.findIndex(test);if(i<0)throw new Error('no such face');return i+1;};
/** The face a mate side names, as the exact kernel reports it now. */
const named=async(doc:CadDocument,side:MateSide)=>(await faces(doc,side.body)).faces.find(f=>'face' in side&&f.name===side.face)!;
const planeAt=(n:readonly number[],axis:number,value:number)=>(f:MateFaceGeometry)=>f.surface==='plane'&&n.every((v,i)=>Math.abs(f.normal[i]-v)<1e-6)&&Math.abs(f.point[axis]-value)<1e-6;
const big=(axis:number,sign:1|-1)=>(f:MateFaceGeometry)=>f.surface==='plane'&&f.area>300&&f.normal[axis]*sign>.5;
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a:readonly number[],b:readonly number[])=>a.map((v,i)=>v-b[i]);
const cross=(a:readonly number[],b:readonly number[])=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const length=(a:readonly number[])=>Math.hypot(...a);
const close=(a:readonly number[],b:readonly number[],digits=6)=>a.forEach((v,i)=>expect(v).toBeCloseTo(b[i],digits));

/** A base with a bore (round faces and circular edges) and a slot cut into its -x top edge (planar
 * faces named after the slot), a plate and a pin, both turned away from any mate. */
const rig=()=>{
 const s=createCadSession(createDocument('Mates 53'));
 const block=s.add({kind:'box',size:[40,40,10]},{name:'Block',transform:{...identityTransform(),position:[0,0,5]}});
 const bore=s.add({kind:'cylinder',radius:3,height:20,segments:48},{name:'Bore',transform:{...identityTransform(),position:[10,5,5]}});
 const slot=s.add({kind:'box',size:[10,44,4]},{name:'Slot',transform:{...identityTransform(),position:[-20,0,10]}});
 s.combine('subtract',[block,bore,slot]);
 const base=s.state.document.roots[0];s.update(base,{name:'Base'});
 const plate=s.add({kind:'box',size:[20,20,2]},{name:'Plate',transform:{...identityTransform(),position:[-60,-60,1],rotation:[10,20,0]}});
 const pin=s.add({kind:'cylinder',radius:3,height:20,segments:48},{name:'Pin',transform:{...identityTransform(),position:[-60,20,15],rotation:[50,0,30]}});
 const runner=createCommandRunner(s,{exact:host});
 const top=planeAt([0,0,1],2,10),floor=planeAt([0,0,1],2,8),wall=planeAt([-1,0,0],0,-15);
 // Moving the slot out of the base removes the faces (and edges) named after it.
 const removeSlot=()=>s.transform([{id:slot,transform:{...s.state.document.nodes[slot].transform,position:[100,0,10]}}]);
 const removeBore=()=>s.transform([{id:bore,transform:{...s.state.document.nodes[bore].transform,position:[100,0,5]}}]);
 return {s,runner,base,plate,pin,bore,slot,top,floor,wall,removeSlot,removeBore};
};
const unchanged=async(s:ReturnType<typeof rig>['s'],run:()=>Promise<unknown>,message:RegExp)=>{const revision=s.state.revision;await expect(run()).rejects.toThrow(message);expect(s.state.revision).toBe(revision);};

describe('angle mates',()=>{
 it('turn a face to an angle from another, at document version 53, listed and replayable',async()=>{
  const {s,runner,base,plate,top}=rig(),journal=createCommandJournal(s,{kernels}),logged=createCommandRunner(s,{exact:host,journal});
  expect(s.state.document.version).toBeLessThan(53);
  const t=await faceNumber(s.state.document,base,top),p=await faceNumber(s.state.document,plate,big(2,1));
  const done=await logged.runAsync(`mate angle 60 Base ${t} Plate ${p}`);
  expect(done.output).toMatch(/1 mates hold; 1 bodies moved: Plate/);
  expect(done.output).toMatch(/5 degrees of freedom are left/);
  expect(done.invocation).toMatch(/^mate angle 60 [\w-]+ [\w-]+:f\d+ [\w-]+ [\w-]+:f\d+$/);
  const doc=s.state.document,mate=doc.assembly!.mates![0];
  expect(doc.version).toBe(53);
  expect(mate).toMatchObject({kind:'angle',angle:60});
  expect((await named(doc,mate.b)).normal[2]).toBeCloseTo(.5,7);
  expect((await runner.runAsync('mate')).output).toMatch(/^1\. angle 60°: Base [\w-]+:f\d+ – Plate [\w-]+:f\d+/);
  expect(parseDocument(serializeDocument(doc)).assembly!.mates).toEqual(doc.assembly!.mates);
  expect(journal.entries.map(e=>e.invocation)).toEqual([done.invocation]);
  s.undo();
  expect(s.state.document.version).toBeLessThan(53);
  await expect(runner.runAsync(`mate angle 0 Base ${t} Plate ${p}`)).rejects.toThrow(/more than 0° and less than 180°/);
  await expect(runner.runAsync(`mate angle 30 Base ${t} Plate ${p} aligned`)).rejects.toThrow(/only planar mates can be aligned/);
 });
 it('are refused when the mates before them fix the angle otherwise; a stale face is reported',async()=>{
  const {s,runner,base,plate,top,floor,removeSlot}=rig();
  const t=await faceNumber(s.state.document,base,top),under=await faceNumber(s.state.document,plate,big(2,-1)),p=await faceNumber(s.state.document,plate,big(2,1));
  await runner.runAsync(`mate coincident Base ${t} Plate ${under}`);
  await unchanged(s,()=>runner.runAsync(`mate angle 60 Base ${t} Plate ${p}`),/Mate 2 \(angle\) conflicts with the mates before it: they cannot all hold \(over-constrained/);
  await runner.runAsync('mate delete 1');
  const f=await faceNumber(s.state.document,base,floor);
  await runner.runAsync(`mate angle 60 Base ${f} Plate ${p}`);
  const floorFace=s.state.document.assembly!.mates![0].a;
  removeSlot();
  await unchanged(s,()=>runner.runAsync('mate solve'),new RegExp(`Mate 1 \\(angle\\): Base has no face ${'face' in floorFace?floorFace.face:''} any more`));
 });
});

describe('tangent mates',()=>{
 it('lay a cylinder on a plane, in either order; refuse two planes, conflicts and stale faces',async()=>{
  const {s,runner,base,pin,plate,top,floor,removeSlot}=rig();
  const t=await faceNumber(s.state.document,base,top),side=await faceNumber(s.state.document,pin,f=>f.surface==='cylinder');
  const done=await runner.runAsync(`mate tangent Base ${t} Pin ${side}`);
  expect(done.output).toMatch(/1 mates hold; 1 bodies moved: Pin/);
  expect(done.output).toMatch(/4 degrees of freedom are left/);
  const mate=s.state.document.assembly!.mates![0];
  let axis=(await named(s.state.document,mate.b)).axis!;
  expect(axis.direction[2]).toBeCloseTo(0,7);expect(axis.origin[2]).toBeCloseTo(13,7);
  expect(s.state.document.version).toBe(53);
  // A cap facing the base would stand the pin up: that conflicts with lying on it.
  const cap=await faceNumber(s.state.document,pin,f=>f.surface==='plane');
  await unchanged(s,()=>runner.runAsync(`mate coincident Base ${t} Pin ${cap}`),/Mate 2 \(coincident\) conflicts with the mates before it/);
  const flat=await faceNumber(s.state.document,plate,big(2,-1));
  await unchanged(s,()=>runner.runAsync(`mate tangent Base ${t} Plate ${flat}`),/Mate 2 \(tangent\): face [\w-]+:f\d+ of Plate is a plane, not a cylinder/);
  // The cylinder first works the same, on the slot's floor; removing the slot makes it stale.
  await runner.runAsync('mate delete 1');
  const f=await faceNumber(s.state.document,base,floor);
  // Now the pin is the first body of the first mate: it stays, and the base moves under it.
  expect((await runner.runAsync(`mate tangent Pin ${side} Base ${f}`)).output).toMatch(/1 bodies moved: Base\./);
  const tangent=s.state.document.assembly!.mates![0];
  axis=(await named(s.state.document,tangent.a)).axis!;
  const ground=await named(s.state.document,tangent.b);
  expect(dot(axis.direction,ground.normal)).toBeCloseTo(0,7);expect(dot(sub(axis.origin,ground.point),ground.normal)).toBeCloseTo(3,7);
  removeSlot();
  await unchanged(s,()=>runner.runAsync('mate solve'),/Mate 1 \(tangent\): Base has no face [\w-]+:f\d+ any more/);
 });
});

describe('edge-coincident mates',()=>{
 it('put a circle on a circle and a line on a line by edge number or reference',async()=>{
  const {s,runner,base,pin,plate}=rig();
  const baseEdges=(await faces(s.state.document,base)).edges!,pinEdges=(await faces(s.state.document,pin)).edges!;
  const hole=baseEdges.find(e=>e.curve==='circle'&&Math.abs(e.point[2]-10)<1e-6)!,circle=pinEdges.find(e=>e.curve==='circle')!;
  expect(hole).toMatchObject({radius:expect.closeTo(3,6)});close(hole.point,[10,5,10]);
  // The numbers are those the edges command lists.
  expect((await runner.runAsync('edges Base')).output).toMatch(new RegExp(`\\n  ${hole.number}: circle ·`));
  const done=await runner.runAsync(`mate edge-coincident Base ${hole.number} Pin ${circle.name}`);
  expect(done.output).toMatch(/1 mates hold; 1 bodies moved: Pin/);
  expect(done.output).toMatch(/1 degrees of freedom are left/);
  expect(done.invocation).toBe(`mate edge-coincident ${base} "${hole.name}" ${pin} "${circle.name}"`);
  const mate=s.state.document.assembly!.mates![0];
  expect(mate).toMatchObject({kind:'edge-coincident',a:{body:base,edge:hole.name},b:{body:pin,edge:circle.name}});
  const moved=(await faces(s.state.document,pin)).edges!.find(e=>e.name===circle.name)!;
  close(moved.point,[10,5,10]);expect(Math.abs(moved.direction[2])).toBeCloseTo(1,7);
  expect(parseDocument(serializeDocument(s.state.document)).assembly!.mates).toEqual(s.state.document.assembly!.mates);
  // The pin's other circle on the same hole edge cannot hold too.
  const other=pinEdges.find(e=>e.curve==='circle'&&e.name!==circle.name)!;
  await unchanged(s,()=>runner.runAsync(`mate edge-coincident Base ${hole.name} Pin ${other.name}`),/Mate 2 \(edge-coincident\) conflicts with the mates before it/);
  // A line and a circle do not mate; a number the base has no line or circle for is refused.
  const line=(await faces(s.state.document,plate)).edges!.find(e=>e.curve==='line')!;
  await unchanged(s,()=>runner.runAsync(`mate edge-coincident Base ${hole.name} Plate ${line.number}`),/edge-coincident mates join two lines or two circles/);
  await unchanged(s,()=>runner.runAsync(`mate edge-coincident Base 9999 Plate ${line.number}`),/Base has no edge 9999 that is a line or a circle/);
  // Lines: one of the plate's edges along the base's top edge at x = 20.
  await runner.runAsync('mate delete 1');
  const rim=baseEdges.find(e=>e.curve==='line'&&Math.abs(e.point[0]-20)<1e-6&&Math.abs(e.point[2]-10)<1e-6)!;
  const lined=await runner.runAsync(`mate edge-coincident Base ${rim.name} Plate ${line.number}`);
  expect(lined.output).toMatch(/2 degrees of freedom are left/);
  const on=(await faces(s.state.document,plate)).edges!.find(e=>e.name===line.name)!;
  expect(length(cross(on.direction,rim.direction))).toBeLessThan(1e-7);
  expect(length(cross(sub(on.point,rim.point),rim.direction))).toBeLessThan(1e-6);
 });
 it('report an edge that an edit removed instead of binding another one',async()=>{
  const {s,runner,base,pin,removeBore}=rig();
  const hole=(await faces(s.state.document,base)).edges!.find(e=>e.curve==='circle'&&Math.abs(e.point[2]-10)<1e-6)!,circle=(await faces(s.state.document,pin)).edges!.find(e=>e.curve==='circle')!;
  await runner.runAsync(`mate edge-coincident Base ${hole.name} Pin ${circle.name}`);
  removeBore();
  await unchanged(s,()=>runner.runAsync('mate solve'),new RegExp(`Mate 1 \\(edge-coincident\\): Base has no edge ${hole.name.replace(/[+]/g,'\\+')} that is a line or a circle`));
 });
});

describe('symmetric mates',()=>{
 const cubes=(s:ReturnType<typeof rig>['s'])=>({
  left:s.add({kind:'box',size:[10,10,10]},{name:'Left',transform:{...identityTransform(),position:[-60,0,30],rotation:[0,0,15]}}),
  right:s.add({kind:'box',size:[10,10,10]},{name:'Right',transform:{...identityTransform(),position:[50,30,40],rotation:[20,0,0]}}),
 });
 it('mirror one face onto another in a plane of a grounded body; conflicts and stale planes refused',async()=>{
  const {s,runner,base,wall,top,removeSlot}=rig(),{left,right}=cubes(s);
  expect((await runner.runAsync('mate ground Base')).output).toMatch(/Grounded: Base\. The mates keep them in place from now on; nothing was moved\./);
  const doc=s.state.document,lf=await faceNumber(doc,left,f=>f.surface==='plane'&&f.normal[0]>.9),rf=await faceNumber(doc,right,f=>f.surface==='plane'&&f.normal[0]<-.9),w=await faceNumber(doc,base,wall);
  const done=await runner.runAsync(`mate symmetric Left ${lf} Right ${rf} Base ${w}`);
  expect(done.output).toMatch(/1 mates hold/);
  expect(done.output).toMatch(/Stayed in place: Base\./);
  const mate=s.state.document.assembly!.mates![0];
  expect(mate.plane).toMatchObject({body:base});
  const [a,b,m]=await Promise.all([named(s.state.document,mate.a),named(s.state.document,mate.b),named(s.state.document,mate.plane!)]);
  const reflect=(v:readonly number[])=>sub(v,m.normal.map(x=>2*dot(v,m.normal)*x)),mirrored=sub(a.point,m.normal.map(x=>2*dot(sub(a.point,m.point),m.normal)*x));
  close(reflect(a.normal),b.normal,7);expect(dot(sub(b.point,mirrored),b.normal)).toBeCloseTo(0,6);
  expect((await runner.runAsync('mate')).output).toMatch(/^1\. symmetric: Left [\w-]+:f\d+ – Right [\w-]+:f\d+ about Base [\w-]+:f\d+/m);
  // The two cubes on the base: their tops are mirrored (a redundant mate), a top and a bottom cannot be.
  await runner.runAsync('mate delete 1');
  const t=await faceNumber(s.state.document,base,top);
  // The face of each cube that points down the most, wherever the symmetric mate turned it.
  const lowest=async(id:string)=>{const list=(await faces(s.state.document,id)).faces;return list.indexOf(list.filter(f=>f.surface==='plane').reduce((x,y)=>x.normal[2]<y.normal[2]?x:y))+1;};
  for(const cube of ['Left','Right'])await runner.runAsync(`mate coincident Base ${t} ${cube} ${await lowest(cube==='Left'?left:right)}`);
  const leftTop=await faceNumber(s.state.document,left,f=>f.surface==='plane'&&f.normal[2]>.9),rightBottom=await faceNumber(s.state.document,right,f=>f.surface==='plane'&&f.normal[2]<-.9);
  await unchanged(s,()=>runner.runAsync(`mate symmetric Left ${leftTop} Right ${rightBottom} Base ${w}`),/Mate 3 \(symmetric\) conflicts with the mates before it/);
  await unchanged(s,()=>runner.runAsync(`mate symmetric Left ${lf} Right ${rf} Base ${t} aligned`),/only planar mates can be aligned/);
  // The wall is the slot's: removing the slot leaves the plane's name without a face.
  // The cubes' sides facing +x and -x the most, as the coincident mates left them.
  const side=async(id:string,sign:1|-1)=>{const list=(await faces(s.state.document,id)).faces;return list.indexOf(list.filter(f=>f.surface==='plane').reduce((x,y)=>sign*x.normal[0]>sign*y.normal[0]?x:y))+1;};
  await runner.runAsync(`mate symmetric Left ${await side(left,1)} Right ${await side(right,-1)} Base ${w}`);
  removeSlot();
  await unchanged(s,()=>runner.runAsync('mate solve'),/Mate 3 \(symmetric\): Base has no face [\w-]+:f\d+ any more/);
 });
});

describe('limits',()=>{
 it('keep a distance between bounds: pulled to the nearer bound, left alone inside',async()=>{
  const {s,runner,base,plate,top}=rig();
  const t=await faceNumber(s.state.document,base,top),under=await faceNumber(s.state.document,plate,big(2,-1));
  const done=await runner.runAsync(`mate distance 5..15 Base ${t} Plate ${under}`);
  expect(done.invocation).toMatch(/^mate distance 5\.\.15 /);
  expect(done.output).toMatch(/1 mates hold; 1 bodies moved: Plate/);
  const mate=s.state.document.assembly!.mates![0];
  expect(mate).toEqual(expect.objectContaining({kind:'distance',min:5,max:15}));expect(mate.distance).toBeUndefined();
  let face=await named(s.state.document,mate.b);
  close(face.normal,[0,0,-1],7);expect(face.point[2]).toBeCloseTo(15,6);
  expect((await runner.runAsync('mate')).output).toMatch(/^1\. distance 5–15 mm: Base/);
  // Raised by hand to 10 mm above the base: inside the limit, so solving moves nothing.
  const transform=s.state.document.nodes[plate].transform;
  s.transform([{id:plate,transform:{...transform,position:[transform.position[0],transform.position[1],transform.position[2]+5]}}]);
  expect((await runner.runAsync('mate solve')).output).toMatch(/1 mates hold; 0 bodies moved/);
  face=await named(s.state.document,mate.b);expect(face.point[2]).toBeCloseTo(20,6);
  // A coincident mate on the same faces asks for 0 mm: outside the limit.
  await unchanged(s,()=>runner.runAsync(`mate coincident Base ${t} Plate ${under}`),/Mate 2 \(coincident\) conflicts with the mates before it/);
  await expect(runner.runAsync(`mate distance 15..5 Base ${t} Plate ${under}`)).rejects.toThrow(/the least first/);
 });
 it('pull the first body to the nearer bound when the second stays in place',async()=>{
  // Faces already parallel and the moving body on the limit's first side: the start has no turn to
  // make, and the solve must not wander off along the directions the mate leaves free.
  const s=createCadSession(createDocument('Limit'));
  const place=(position:[number,number,number])=>({...identityTransform(),position});
  const base=s.add({kind:'box',size:[40,40,10]},{name:'Base',transform:place([0,0,5])}),lid=s.add({kind:'box',size:[30,30,4]},{name:'Lid',transform:place([0,0,30])});
  const runner=createCommandRunner(s,{exact:host});
  await runner.runAsync('mate ground Lid');
  const done=await runner.runAsync(`mate distance 2..6 Base ${await faceNumber(s.state.document,base,planeAt([0,0,1],2,10))} Lid ${await faceNumber(s.state.document,lid,planeAt([0,0,-1],2,28))}`);
  expect(done.output).toMatch(/1 mates hold; 1 bodies moved: Base\.\nStayed in place: Lid\./);
  expect(s.state.document.nodes[base].transform).toMatchObject({position:[0,0,expect.closeTo(17,7)],rotation:[expect.closeTo(0,6),expect.closeTo(0,6),expect.closeTo(0,6)]});
 });
 it('hold together with angle, edge-coincident and tangent mates around a grounded lid (as in the Mates tab spec)',async()=>{
  const s=createCadSession(createDocument('Kinds'));
  const place=(position:[number,number,number],rotation:[number,number,number]=[0,0,0])=>({...identityTransform(),position,rotation});
  const base=s.add({kind:'box',size:[40,40,10]},{name:'Base',transform:place([0,0,5])}),lid=s.add({kind:'box',size:[30,30,4]},{name:'Lid',transform:place([0,0,30])});
  const plate=s.add({kind:'box',size:[10,10,2]},{name:'Plate',transform:place([60,0,1])}),rod=s.add({kind:'cylinder',radius:3,height:20,segments:48},{name:'Rod',transform:place([-60,0,10],[90,0,0])});
  const runner=createCommandRunner(s,{exact:host}),doc=()=>s.state.document;
  await runner.runAsync('mate ground Lid');
  const up=async(id:string)=>faceNumber(doc(),id,f=>f.surface==='plane'&&f.normal[2]>1-1e-9);
  await runner.runAsync(`mate distance 2..6 Base ${await up(base)} Lid ${await faceNumber(doc(),lid,f=>f.surface==='plane'&&f.normal[2]<-1+1e-9)}`);
  await runner.runAsync(`mate angle 30 Base ${await up(base)} Plate ${await up(plate)}`);
  const rim=(await faces(doc(),base)).edges!.find(e=>e.curve==='line'&&Math.abs(e.length-40)<1e-6)!,edge=(await faces(doc(),plate)).edges!.find(e=>e.curve==='line'&&Math.abs(e.length-10)<1e-6)!;
  await runner.runAsync(`mate edge-coincident Base ${rim.name} Plate ${edge.name}`);
  const done=await runner.runAsync(`mate tangent Base ${await up(base)} Rod ${await faceNumber(doc(),rod,f=>f.surface==='cylinder')}`);
  expect(done.output).toMatch(/4 mates hold/);expect(done.output).toMatch(/Stayed in place: Lid\./);
  expect(doc().nodes[lid].transform.position).toEqual([0,0,30]);
 });
 it('keep an angle between bounds',async()=>{
  const {s,runner,base,plate,top}=rig();
  const t=await faceNumber(s.state.document,base,top),p=await faceNumber(s.state.document,plate,big(2,1));
  expect((await runner.runAsync(`mate angle 10..45 Base ${t} Plate ${p}`)).output).toMatch(/1 mates hold; 0 bodies moved/);
  const mate=s.state.document.assembly!.mates![0];
  expect(mate).toEqual(expect.objectContaining({kind:'angle',min:10,max:45}));
  s.transform([{id:plate,transform:{...s.state.document.nodes[plate].transform,rotation:[80,0,0]}}]);
  expect((await runner.runAsync('mate solve')).output).toMatch(/1 bodies moved: Plate/);
  expect((await named(s.state.document,mate.b)).normal[2]).toBeCloseTo(Math.SQRT1_2,7);
  expect((await runner.runAsync('mate')).output).toMatch(/^1\. angle 10–45°/);
  await expect(runner.runAsync(`mate angle 10..200 Base ${t} Plate ${p}`)).rejects.toThrow(/angles from 0° to 180°/);
 });
});

describe('grounded bodies',()=>{
 it('stay in place instead of the first body of the first mate; saved at version 53 and pruned with their body',async()=>{
  const {s,runner,base,plate,top}=rig(),before=s.state.document.version;
  expect((await runner.runAsync('mate ground')).output).toMatch(/No grounded bodies/);
  await runner.runAsync('mate ground Plate');
  expect(s.state.document.assembly!.grounded).toEqual([plate]);
  expect(s.state.document.version).toBe(53);
  const t=await faceNumber(s.state.document,base,top),under=await faceNumber(s.state.document,plate,big(2,-1));
  const plateBefore=structuredClone(s.state.document.nodes[plate].transform);
  const done=await runner.runAsync(`mate coincident Base ${t} Plate ${under}`);
  expect(done.output).toMatch(/1 bodies moved: Base\./);expect(done.output).toMatch(/Stayed in place: Plate\./);
  expect(s.state.document.nodes[plate].transform).toEqual(plateBefore);
  expect((await runner.runAsync('mate')).output).toMatch(/\nGrounded: Plate\.$/);
  const loaded=parseDocument(serializeDocument(s.state.document));
  expect(loaded.assembly!.grounded).toEqual([plate]);expect(loaded.version).toBe(53);
  // Coincident mates alone would need only version 51; the grounded body needs 53.
  expect(mateDocumentVersion(s.state.document.assembly!.mates!)).toBe(51);
  expect(mateDocumentVersion(s.state.document.assembly!.mates!,[plate])).toBe(53);
  s.remove([plate]);
  expect(s.state.document.assembly?.grounded).toBeUndefined();
  s.undo();
  expect((await runner.runAsync('mate ground none')).output).toMatch(/No grounded bodies/);
  expect(s.state.document.assembly!.grounded).toBeUndefined();
  s.undo();s.undo();s.undo();
  expect(s.state.document.version).toBe(before);
 });
});

describe('saved form',()=>{
 const saved=()=>{
  const s=createCadSession(createDocument('Form'));
  const a=s.add({kind:'box',size:[10,10,10]},{name:'A'}),b=s.add({kind:'box',size:[10,10,10]},{name:'B'}),c=s.add({kind:'box',size:[10,10,10]},{name:'C'});
  s.setGroundedBodies([a]);
  return {doc:JSON.parse(serializeDocument(s.state.document)) as CadDocument&{assembly:{mates?:unknown[];grounded?:unknown}},a,b,c};
 };
 it('accepts each version 53 kind and refuses malformed ones and anything new below version 53',()=>{
  const {doc,a,b,c}=saved();
  const parse=(mates:unknown[],version=53,grounded:unknown=[a])=>parseDocument(JSON.stringify({...doc,version,assembly:{...doc.assembly,mates,grounded}}));
  const good:AssemblyMate[]=[
   {id:'m1',kind:'angle',a:{body:a,face:`${a}:f0`},b:{body:b,face:`${b}:f1`},angle:30},
   {id:'m2',kind:'angle',a:{body:a,face:`${a}:f0`},b:{body:b,face:`${b}:f1`},min:0,max:90},
   {id:'m3',kind:'distance',a:{body:a,face:`${a}:f0`},b:{body:b,face:`${b}:f1`},min:-5,max:5,aligned:true},
   {id:'m4',kind:'tangent',a:{body:a,face:`${a}:f0`},b:{body:b,face:`${b}:f1`}},
   {id:'m5',kind:'edge-coincident',a:{body:a,edge:`${a}:f0+${a}:f2`},b:{body:b,edge:`${b}:f1+${b}:f3@2/2`}},
   {id:'m6',kind:'symmetric',a:{body:a,face:`${a}:f0`},b:{body:b,face:`${b}:f1`},plane:{body:c,face:`${c}:f4`}},
  ];
  expect(parse(good).assembly!.mates).toEqual(good);
  // Model source keeps them in the project record.
  const loaded=parse(good),compiled=validateDocument(compileModelSource(generateModelSource(loaded),loaded));
  expect(compiled.assembly).toEqual(loaded.assembly);expect(compiled.version).toBe(53);
  for(const mate of good)expect(()=>parse([mate],52,undefined)).toThrow(/require document version 53/);
  expect(()=>parse([],52)).toThrow(/grounded bodies require document version 53/);
  const bad:[unknown,RegExp][]=[
   [{...good[0],angle:180},/more than 0° and less than 180°/],
   [{...good[0],aligned:true},/only planar mates can be aligned/],
   [{...good[1],min:100,max:90},/the least first/],
   [{...good[1],max:181},/the least first/],
   [{...good[2],distance:1},/only a distance mate has a distance/],
   [{...good[2],max:undefined},/the least first/],
   [{...good[3],min:0,max:1},/only distance and angle mates have limits/],
   [{...good[3],plane:{body:c,face:`${c}:f0`}},/only a symmetric mate has a plane/],
   [{...good[4],a:{body:a,face:`${a}:f0`}},/names an edge of a top-level body/],
   [{...good[4],a:{body:a,edge:`${a}:f0`}},/names an edge of a top-level body/],
   [{...good[4],a:{body:a,edge:`${a}:f2+${a}:f0`}},/names an edge of a top-level body/],
   [{...good[5],plane:undefined},/only a symmetric mate has a plane/],
   [{...good[5],plane:{body:'nope',face:'nope:f0'}},/names a face of a top-level body/],
   [{...good[0],kind:'weld'},/bad mate/],
  ];
  for(const [mate,message] of bad)expect(()=>parse([JSON.parse(JSON.stringify(mate))])).toThrow(message);
  expect(()=>parse([],53,[a,a])).toThrow(/grounded bodies must list existing top-level bodies once each/);
  expect(()=>parse([],53,['ghost'])).toThrow(/grounded bodies must list existing top-level bodies once each/);
  expect(()=>parse([],53,[])).toThrow(/grounded bodies must list existing top-level bodies once each/);
 });
 it('renames node ids in edge references and planes when bodies are copied or unlinked',()=>{
  const mates:AssemblyMate[]=[{id:'m',kind:'edge-coincident',a:{body:'A',edge:'p#1/n1:f0+n2:f3'},b:{body:'B',edge:'n3:f1+n3:f2@1/2'}},
   {id:'s',kind:'symmetric',a:{body:'A',face:'n1:f0'},b:{body:'B',face:'n3:f1'},plane:{body:'A',face:'n2:f4'}}];
  const map=new Map([['A','A2'],['B','B2'],['n1','x1'],['n2','x2'],['n3','x3'],['p','q']]);
  let fresh=0;
  expect(copiedMates(mates,map,()=>`new${++fresh}`)).toEqual([
   {id:'new1',kind:'edge-coincident',a:{body:'A2',edge:'q#1/x1:f0+x2:f3'},b:{body:'B2',edge:'x3:f1+x3:f2@1/2'}},
   {id:'new2',kind:'symmetric',a:{body:'A2',face:'x1:f0'},b:{body:'B2',face:'x3:f1'},plane:{body:'A2',face:'x2:f4'}}]);
  expect(remapMateFaces(mates,'A',id=>map.get(id))[1].plane).toEqual({body:'A',face:'x2:f4'});
  expect(remapMateFaces(mates,'B',id=>map.get(id))[0]).toMatchObject({a:{edge:'p#1/n1:f0+n2:f3'},b:{edge:'x3:f1+x3:f2@1/2'}});
  expect(()=>{throw new MateError('stale-edge','x');}).toThrow(MateError);
 });
});
