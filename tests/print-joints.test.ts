// SPDX-License-Identifier: BSD-3-Clause
// P37: joints for printed parts. Each joint is built on two boxes (one for the hinge) through the command, as the editor,
// MCP and CLI run it; the parts do not overlap, each body stays one piece (the hinge: two pieces that hold each other),
// the checks carry their numbers, and the play follows the printer profile.
import {beforeAll,describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCodeHost} from '../apps/mcp/host.mjs';
import {JOINTS,JOINT_KINDS,compileCode,couponPlays,createCadSession,createCommandRunner,insideAlong,jointChecks,jointCouponSource,couponValuesOf,jointFrame,jointsInModel,parseDocument,serializeDocument,setLocale,validateDocument} from '@brickwright/cad-core';
import type {CadDocument,CadSession,PrintHost} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend,runExactRequest,EXACT_LIMITS_DESKTOP} from '@brickwright/cad-exact';
import type {GeometryKernel} from '@brickwright/cad-geometry';

let kernel:GeometryKernel,host:PrintHost;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});host={evaluate:async doc=>kernel.evaluate(doc)};setLocale('en');});

const block=(s:CadSession,name:string,size:[number,number,number],z:number)=>s.add({kind:'box',size},{name,transform:{position:[0,0,z+size[2]/2],rotation:[0,0,0],scale:[1,1,1]}});
const named=(doc:CadDocument,name:string)=>doc.roots.find(r=>doc.nodes[r].name===name)!;
const volume=(doc:CadDocument,name:string)=>kernel.evaluate(doc).bodies.find(b=>b.id===named(doc,name))!.volume;
/** Volume of what two bodies have in common. */
function overlap(doc:CadDocument,a:string,b:string){
 const trial=structuredClone(doc) as CadDocument,id='overlap-test';
 trial.nodes[id]={id,kind:'boolean',operation:'intersect',inputs:[named(doc,a),named(doc,b)],name:id,color:'#888888',transform:{position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]}} as CadDocument['nodes'][string];
 trial.roots=[id];
 return kernel.evaluate(trial).bodies[0]?.volume??0;
}
/** Pieces of a body's mesh that share no vertex. */
function pieces(doc:CadDocument,name:string){
 const body=kernel.evaluate(doc).bodies.find(b=>b.id===named(doc,name))!,key=(i:number)=>[0,1,2].map(k=>body.positions[3*i+k].toFixed(4)).join(',');
 const ids=new Map<string,number>(),parent:number[]=[],find=(x:number):number=>parent[x]===x?x:(parent[x]=find(parent[x]));
 const vertex=(i:number)=>{const k=key(i);let v=ids.get(k);if(v===undefined){v=parent.length;parent.push(v);ids.set(k,v);}return v;};
 for(let i=0;i<body.indices.length;i+=3){const [a,b,c]=[0,1,2].map(k=>vertex(body.indices[i+k]));parent[find(b)]=find(a);parent[find(c)]=find(a);}
 return new Set(parent.map((_,i)=>find(i))).size;
}
function twoBlocks(top:[number,number,number]=[40,30,3],bottom:[number,number,number]=[40,30,20]){
 const s=createCadSession();block(s,'Base',bottom,0);block(s,'Lid',top,bottom[2]);
 return {s,runner:createCommandRunner(s,{print:host})};
}

describe('snap fit',()=>{
 it('puts a hook arm on the base and a slot in the lid; they do not overlap; one Undo step; the strain is checked',async()=>{
  const {s,runner}=twoBlocks(),before={base:volume(s.state.document,'Base'),lid:volume(s.state.document,'Lid')},revision=s.state.revision;
  const done=await runner.runAsync('joint add snap-fit "Base" at 0,0,20 normal 0,0,1');
  expect(done.output).toMatch(/Added Snap fit 1 \(Snap fit\): Base \+ Lid; play 0\.2 mm \(assumed; no printer profile is active\)/);
  // Upright arm: the strain limit across the layers (1 %) sets how deep the arm is sunk into the base.
  expect(done.output).toMatch(/ok · Bending strain of the arm: 0\.\d+ % \(1 % \(PLA, across the layers, assumed\)\)/);
  expect(done.output).toMatch(/ε = 1\.5·t·y\/L² = 1\.5 × 1\.6 × 0\.6/);
  expect(s.state.revision).toBe(revision+1);
  const doc=s.state.document,[joint]=jointsInModel(doc);
  expect(joint).toMatchObject({kind:'snap-fit',name:'Snap fit 1',values:{width:6,thickness:1.6,hook:.6,lip:1.6,plate:3,sunk:9}});
  expect(doc.nodes[joint.first!].name).toBe('Base');expect(doc.nodes[joint.second!].name).toBe('Lid');
  expect(overlap(doc,'Base','Lid')).toBeLessThan(1e-3);
  expect(pieces(doc,'Base')).toBe(1);expect(pieces(doc,'Lid')).toBe(1);
  // The slot goes through the lid; the base lost the pocket and gained the arm.
  const lid=volume(doc,'Lid'),slot=(1.6+.6+.4)*(6+.4)*3;expect(lid).toBeCloseTo(before.lid-slot,1);
  expect(volume(doc,'Base')).not.toBeCloseTo(before.base,0);
  // Strain by the formula: 1.5·t·y/L², L = sunk + plate + play.
  const checks=jointChecks('snap-fit',joint.values,.2,{},[0,0,1]);
  expect(checks.find(c=>c.key==='strain')!.value).toBeCloseTo(1.5*1.6*.6/(12.2*12.2)*100,3);
  // Saved and read back as version 69 (no play stored in a profile yet).
  expect(parseDocument(serializeDocument(doc)).version).toBe(69);
  s.undo();expect(jointsInModel(s.state.document)).toEqual([]);expect(volume(s.state.document,'Lid')).toBeCloseTo(before.lid,6);
 },120_000);
 it('follows the printer profile’s play, and joint set, check and remove',async()=>{
  const {s,runner}=twoBlocks();
  runner.run('printer add "A1" from generic-pla');
  await runner.runAsync('joint add snap-fit "Base" "Lid" at 0,0,20 normal 0,0,1 width 8');
  const lid=volume(s.state.document,'Lid');
  runner.run('printer set "Snap fit play" 0.3 measured');
  // The play is stored in the profile: version 71.
  expect(s.state.document.version).toBe(71);
  expect(volume(s.state.document,'Lid')).toBeCloseTo(lid-3*((2.2+.6)*(8+.6)-(2.2+.4)*(8+.4)),3);
  expect((await runner.runAsync('joint list')).output).toMatch(/Snap fit 1 · Snap fit · Base \+ Lid · width 8, thickness 1\.6, hook 0\.6, lip 1\.6, plate 3, sunk 9 · play 0\.3 mm from the profile A1 PLA \(measured/);
  expect((await runner.runAsync('joint set "Snap fit 1" hook 0.8')).output).toMatch(/hook 0\.8/);
  expect(jointsInModel(s.state.document)[0].values.hook).toBe(.8);
  const checked=(await runner.runAsync('joint check "Snap fit 1"')).output!;
  expect(checked).toMatch(/Room for the hook beyond the second body: 999 mm/);
  expect(checked).toMatch(/First body under the pocket: 11 mm/);
  expect(checked).toMatch(/Hook over the edge: 0\.5 mm/);
  await runner.runAsync('joint remove "Snap fit 1"');
  const doc=s.state.document;expect(doc.roots.map(r=>doc.nodes[r].name)).toEqual(['Base','Lid']);expect(doc.roots.every(r=>doc.nodes[r].kind==='box')).toBe(true);
  expect(Object.keys(doc.nodes)).toHaveLength(2);
  // Version 69 refuses a profile that holds a play.
  const saved=parseDocument(serializeDocument(doc));expect(()=>validateDocument({...saved,version:70})).toThrow(/version 71/);
 },120_000);
 it('finds no body against the face and says so',async()=>{
  const s=createCadSession();block(s,'Base',[40,30,20],0);block(s,'Far',[10,10,3],40);
  await expect(createCommandRunner(s,{print:host}).runAsync('joint add snap-fit "Base" at 0,0,20 normal 0,0,1')).rejects.toThrow(/No body lies against this face/);
 },60_000);
});

describe('twist lock',()=>{
 it('a boss with two lugs on the base, a socket with L slots in the cap; they do not overlap',async()=>{
  const {s,runner}=twoBlocks([40,40,8],[40,40,10]);
  const done=await runner.runAsync('joint add twist-lock "Base" "Lid" at 0,0,10 normal 0,0,1');
  expect(done.output).toMatch(/ok · Lug over the groove floor: 0\.75 mm/);
  expect(done.output).toMatch(/Second body around the groove: 12\.75 mm/);
  expect(done.output).toMatch(/check · Roof of the socket: 12\.5 mm \(at most 10 mm\)/);
  const doc=s.state.document;
  expect(overlap(doc,'Base','Lid')).toBeLessThan(1e-3);expect(pieces(doc,'Base')).toBe(1);expect(pieces(doc,'Lid')).toBe(1);
  // Past the entry (20°) the groove's floor is 3.15 mm (lug bottom at 6 − 0.6 − 2, less the play); at the locked end (30°) the 0.3 mm detent pocket steps down to 2.85 mm.
  const lid=kernel.evaluate(doc).bodies.find(b=>b.id===named(doc,'Lid'))!,r=6+.6;
  const aMid=20*Math.PI/180,floorMid=insideAlong(lid,[r*Math.cos(aMid),r*Math.sin(aMid),9],[0,0,1])[0];
  expect(floorMid[0]).toBeCloseTo(1,6);expect(floorMid[1]-floorMid[0]).toBeCloseTo(3.15,6);
  const aLock=30*Math.PI/180,floorLock=insideAlong(lid,[r*Math.cos(aLock),r*Math.sin(aLock),9],[0,0,1])[0];
  expect(floorLock[0]).toBeCloseTo(1,6);expect(floorLock[1]-floorLock[0]).toBeCloseTo(2.85,5);
  // At the entry (0°) there is no floor: the lug passes.
  expect(insideAlong(lid,[r,0,9],[0,0,1])[0][0]).toBeGreaterThan(5);
 },120_000);
});

describe('dovetail',()=>{
 it('a rail on the base slides in a groove of the top along X',async()=>{
  const {s,runner}=twoBlocks([60,30,8],[60,30,10]);
  const done=await runner.runAsync('joint add dovetail "Base" "Lid" at 0,0,10 normal 0,0,1');
  expect(done.output).toMatch(/minus 30, plus 30/);
  expect(done.output).toMatch(/ok · Flanks of the rail: 15°/);
  expect(done.output).toMatch(/ok · Roof of the groove: 8\.44 mm \(at most 10 mm\)/);
  const doc=s.state.document;expect(overlap(doc,'Base','Lid')).toBeLessThan(1e-3);expect(pieces(doc,'Base')).toBe(1);expect(pieces(doc,'Lid')).toBe(1);
  // Held: under the rail's wide top edge lies material of the top, between the rail and the base.
  const lid=kernel.evaluate(doc).bodies.find(b=>b.id===named(doc,'Lid'))!,under=insideAlong(lid,[0,3.6,13.9],[0,0,-1])[0];
  expect(under[0]).toBeGreaterThan(.1);expect(under[1]).toBeCloseTo(3.9,6);
 },120_000);
});

describe('print-in-place hinge',()=>{
 it('cuts a plate in two halves that hold each other by knuckles and cones; every gap is the profile’s play',async()=>{
  const s=createCadSession();block(s,'Plate',[60,40,4],0);
  const runner=createCommandRunner(s,{print:host});
  const done=await runner.runAsync('joint add hinge "Plate" at 0,0,4 normal 0,0,1 along 1,0,0');
  expect(done.output).toMatch(/thick 4, length 36, knuckles 5/);
  expect(done.output).toMatch(/ok · Knuckle length: 6\.96 mm/);
  expect(done.output).toMatch(/Opens each way: \d+(\.\d+)?°/);
  const doc=s.state.document;
  // Two pieces, held by each other: a ray along the axis through the knuckles crosses ten walls with the gap between.
  expect(pieces(doc,'Plate')).toBe(2);
  const plate=kernel.evaluate(doc).bodies.find(b=>b.id===named(doc,'Plate'))!,spans=insideAlong(plate,[0,-30,2],[0,1,0]);
  const gaps=spans.slice(1).map(([a],i)=>a-spans[i][1]);
  expect(gaps.length).toBeGreaterThanOrEqual(4);for(const g of gaps)expect(g).toBeGreaterThanOrEqual(.3-1e-6);
  // Across the cut, beside the knuckles, the halves stand the gap apart.
  const across=insideAlong(plate,[-30,19,2],[1,0,0]);expect(across).toHaveLength(2);expect(across[1][0]-across[0][1]).toBeCloseTo(.3,6);
 },120_000);
});

describe('on the exact kernel',()=>{
 it('every kind builds as exact bodies, so its faces can be chosen and rounded (no hull, no empty part)',async()=>{
  const exact=await createExactBackend();
  for(const [kind,extra] of [['hinge',' along 1,0,0'],['snap-fit',' sunk 0'],['snap-fit',' sunk 2'],['twist-lock',' height 2.7 lug_height 1.6 lug 0.8'],['dovetail',' depth 1.5']] as const){
   const s=createCadSession();block(s,'Plate',[60,40,4],0);if(kind!=='hinge')block(s,'Lid',[60,40,3],4);
   await createCommandRunner(s,{print:host}).runAsync(`joint add ${kind} Plate${kind==='hinge'?'':' Lid'} at 0,0,4 normal 0,0,1${extra}`);
   const r=await runExactRequest(exact,{operation:'faces',document:s.state.document,bodies:s.state.document.roots},0,{limits:EXACT_LIMITS_DESKTOP});
   if(r.operation!=='faces')throw new Error('faces');
   expect(r.bodies.length,kind).toBe(kind==='hinge'?1:2);for(const b of r.bodies)expect(b.faces.length,kind).toBeGreaterThan(6);
  }
 },300_000);
});

describe('a hinge placed off the middle',()=>{
 it('moves to the middle of the body along its axis, so the knuckles stay inside',async()=>{
  const s=createCadSession();block(s,'Plate',[60,40,4],0);
  await createCommandRunner(s,{print:host}).runAsync('joint add hinge "Plate" at 5,-19,4 normal 0,0,1 along 1,0,0');
  const doc=s.state.document,[joint]=jointsInModel(doc),knuckles=doc.nodes[joint.parts[0]];
  expect(knuckles.transform.position).toEqual([5,0,4]);
  const plate=kernel.evaluate(doc).bodies.find(b=>b.id===named(doc,'Plate'))!;
  const ys=Array.from({length:plate.positions.length/3},(_,i)=>plate.positions[3*i+1]);
  expect(Math.max(...ys)).toBeCloseTo(20,6);expect(Math.min(...ys)).toBeCloseTo(-20,6);
 },120_000);
});

describe('test pieces',()=>{
 it('build for every kind at five plays, made like the real part',async()=>{
  for(const kind of JOINT_KINDS){
   const plays=couponPlays(.05,5,.2),source=jointCouponSource(kind,couponValuesOf(kind,.2),plays);
   expect(()=>compileCode({version:2,language:'brickwright-cad-script',parameters:{},source}),kind).not.toThrow();
   const s=createCadSession();s.addCode({version:2,language:'brickwright-cad-script',parameters:{},source},kind);
   expect(kernel.evaluate(s.state.document).bodies[0].volume,kind).toBeGreaterThan(100);
  }
  const s=createCadSession(),runner=createCommandRunner(s,{print:host});
  expect((await runner.runAsync('joint coupon snap-fit')).output).toMatch(/plays 0\.1, 0\.15, 0\.2, 0\.25, 0\.3 mm, left to right/);
  expect(runner.run('printer coupon "Print-in-place gap"').output).toMatch(/0\.2 mm, 0\.25 mm, 0\.3 mm, 0\.35 mm, 0\.4 mm/);
  expect(Object.keys(JOINTS)).toEqual(['snap-fit','twist-lock','hinge','dovetail','finger','half-lap']);
  expect(jointFrame([0,0,0],[0,0,1]).x).toEqual([1,0,0]);
 },180_000);
 it('finger and half-lap joints interlock two bodies with exact play and zero overlap (P31)',async()=>{
  // 1. Finger joint between two perpendicular 3 mm laser-cut panels meeting along X = [-30, 30] at Z = 0.
  const s1=createCadSession(),r1=createCommandRunner(s1,{print:host});
  block(s1,'WallA',[60,3,20],-20);
  block(s1,'WallB',[60,20,3],0);
  const addedFinger=await r1.runAsync('joint add finger WallA WallB at 0,0,0 normal 0,0,1 along 1,0,0 fingers 5 length 60 depth 3 thickness 3 play 0.15');
  expect(addedFinger.output).toMatch(/Added Finger joint 1 \(Finger joint\): WallA \+ WallB/);
  expect(addedFinger.output).toMatch(/Finger width/);
  // WallA gained 5 fingers of width (60/9) * 3 * 3 = 300 mm^3 on top of its 60*3*20 = 3600 mm^3 body.
  expect(volume(s1.state.document,'WallA')).toBeCloseTo(3600+5*(60/9)*3*3,1);
  // WallB lost 5 slots widened by play 0.15 mm on each interior side (8 interior faces = 1.2 mm; outer 2 sit at ±30 mm edge) and 0.3 mm across Y.
  expect(volume(s1.state.document,'WallB')).toBeCloseTo(3600-(5*(60/9)+8*0.15)*3.3*3,1);
  expect(overlap(s1.state.document,'WallA','WallB')).toBe(0);
  expect(pieces(s1.state.document,'WallA')).toBe(1);
  expect(pieces(s1.state.document,'WallB')).toBe(1);

  // 2. Half-lap joint between two crossing 60 x 10 x 10 mm beams overlapping at the origin.
  const s2=createCadSession(),r2=createCommandRunner(s2,{print:host});
  block(s2,'BarX',[60,10,10],-5);
  block(s2,'BarY',[10,60,10],-5);
  const addedLap=await r2.runAsync('joint add half-lap BarX BarY at 0,0,0 normal 0,0,1 along 1,0,0 width 10 depth 5 span 10 play 0.2');
  expect(addedLap.output).toMatch(/Added Half-lap joint 1 \(Half-lap joint\): BarX \+ BarY/);
  // Each 6000 mm^3 bar loses its half-depth notch (10 + 0.4) * 10 * (5 + 0.1) = 530.4 mm^3.
  expect(volume(s2.state.document,'BarX')).toBeCloseTo(6000-10.4*10*5.1,1);
  expect(volume(s2.state.document,'BarY')).toBeCloseTo(6000-10*10.4*5.1,1);
  expect(overlap(s2.state.document,'BarX','BarY')).toBe(0);
  expect(pieces(s2.state.document,'BarX')).toBe(1);
  expect(pieces(s2.state.document,'BarY')).toBe(1);

  // Changing play via `joint set` updates both parts and `joint remove` restores original volumes.
  await r2.runAsync('joint set "Half-lap joint 1" play 0.1 width 10');
  expect(volume(s2.state.document,'BarX')).toBeCloseTo(6000-10.2*10*5.05,1);
  await r2.runAsync('joint remove "Half-lap joint 1"');
  expect(volume(s2.state.document,'BarX')).toBeCloseTo(6000,1);
 },180_000);
});

describe('over MCP',()=>{
 it('cad_joint adds, lists, checks, makes a test piece and removes, each a saved step; reads leave no step',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'cad-p37-'));const mcp=await createCodeHost({project:join(folder,'p.bcad')});
  try{
   let rev=(await mcp.call('cad_get_model')).revision;
   rev=(await mcp.call('cad_create_code_object',{source:'return move([0, 0, 5], box(40, 40, 10));',name:'Base',expectedRevision:rev})).revision;
   rev=(await mcp.call('cad_create_code_object',{source:'return move([0, 0, 14], box(40, 40, 8));',name:'Cap',expectedRevision:rev})).revision;
   const added=await mcp.call('cad_joint',{action:'add',kind:'twist-lock',first:'Base',at:[0,0,10],normal:[0,0,1],values:{diameter:14},expectedRevision:rev});
   expect(JSON.stringify(added)).toMatch(/Added Twist lock 1 \(Twist lock\): Base \+ Cap/);
   const listed=await mcp.call('cad_joint',{action:'list'});expect(listed.revision).toBe(added.revision);
   expect(listed.text).toMatch(/Twist lock 1 · Twist lock · Base \+ Cap · diameter 14, height 6/);
   const checked=await mcp.call('cad_joint',{action:'check',joint:'Twist lock 1'});expect(checked.text).toMatch(/Second body around the groove: 11\.75 mm/);
   const coupon=await mcp.call('cad_joint',{action:'coupon',joint:'Twist lock 1',expectedRevision:added.revision});
   expect(JSON.stringify(coupon)).toMatch(/Added a test piece for Twist lock: plays 0\.15, 0\.2, 0\.25, 0\.3, 0\.35 mm/);
   const removed=await mcp.call('cad_joint',{action:'remove',joint:'Twist lock 1',expectedRevision:coupon.revision});
   expect(JSON.stringify(removed)).toMatch(/Removed Twist lock 1/);
   await expect(mcp.call('cad_joint',{action:'add',kind:'snap-fit',first:'Base',at:[0,0,10],expectedRevision:removed.revision})).rejects.toThrow(/its normal/);
  }finally{await mcp.dispose();await rm(folder,{recursive:true,force:true});}
 },180_000);
});
