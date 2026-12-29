// SPDX-License-Identifier: BSD-3-Clause
// Up-to-face extrusion and cut end conditions (document version 114):
// both kernels (Manifold display + exact B-rep) agree, handling parallel, angled, and cross-body target faces,
// signed offsets, parameter/face edit tracking, edit transitions, and v114 gating.
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it,vi} from 'vitest';
import {UP_TO_FACE_DOCUMENT_VERSION,createCadSession,createCommandRunner,parseDocument,recomputeExactFeatures,serializeDocument,staleExactFeatures} from '@brickwright/cad-core';
import type {CadSession,ExactCommandHost,Vec3} from '@brickwright/cad-core';
import {createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createGeometryKernel} from '@brickwright/cad-geometry';

vi.setConfig({testTimeout:90_000});
let mesh:Awaited<ReturnType<typeof createGeometryKernel>>,exact:ExactBackend,host:ExactCommandHost;
beforeAll(async()=>{
 mesh=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});
 exact=await createExactBackend();
 host={run:async request=>runExactRequest(exact,request)};
},120_000);

const at=(position:Vec3,rotation:Vec3=[0,0,0])=>({transform:{position,rotation,scale:[1,1,1] as Vec3}});
const near=(a:readonly number[],b:readonly number[],digits=2)=>a.forEach((v,i)=>expect(v).toBeCloseTo(b[i],digits));

function start(){
 const session=createCadSession(undefined,{kernels:[exactKernelIdentity]});
 const runner=createCommandRunner(session,{exact:host});
 return {session,run:(line:string)=>runner.runAsync(line),doc:()=>session.state.document};
}

function faceByNormal(session:CadSession,bodyId:string,normal:Vec3):string{
 const listed=exact.faces(session.state.document,[bodyId]).bodies[0].faces;
 const found=listed.find(f=>f.surface==='plane'&&f.normal[0]*normal[0]+f.normal[1]*normal[1]+f.normal[2]*normal[2]>0.999);
 if(!found?.name)throw new Error(`Face with normal ${normal.join(',')} not found`);
 return found.name;
}

function both(session:CadSession,bodyId:string,digits=2){
 const doc=session.state.document;
 const m=mesh.evaluate(doc).bodies.find(b=>b.id===bodyId);
 const e=exact.measure(doc,[bodyId]).bodies[0];
 expect(m).toBeDefined();
 near([...m!.bounds.min,...m!.bounds.max],[...e.bounds.min,...e.bounds.max],digits);
 expect(m!.volume/e.volume).toBeCloseTo(1,digits);
 return {bounds:m!.bounds,volume:e.volume};
}

describe('up-to-face extrusion and cut (v114)',()=>{
 it('cuts a pocket up to the bottom face with a negative wall offset and tracks height changes',async()=>{
  const {session,run,doc}=start();
  const block=session.add({kind:'box',size:[40,30,20]},{name:'Block',...at([0,0,10])});
  const rev0=session.state.revision;

  // Cut 10x10 from top up to bottom with -2 mm offset -> 18 mm deep pocket leaving 2 mm floor!
  const res=await run('face-sketch cut up-to bottom "Block" --face top --rect 10x10 --offset -2');
  expect(res.edited).toBe(true);
  expect(session.state.revision).toBe(rev0+1);
  expect(doc().version).toBe(UP_TO_FACE_DOCUMENT_VERSION);
  const cutId=doc().roots[0];
  expect(staleExactFeatures(doc())).toEqual([]);

  const initial=both(session,cutId,2);
  expect(initial.volume).toBeCloseTo(40*30*20-10*10*18,1);

  // Round-trip serialization preserves v114 upTo + offset.
  expect(parseDocument(serializeDocument(doc()))).toEqual(doc());

  // Grow Block height 20 -> 30 mm: pocket automatically becomes 28 mm deep (still leaving 2 mm floor)!
  session.update(block,{size:[40,30,30]});
  expect(staleExactFeatures(doc())).toEqual([cutId]);
  await recomputeExactFeatures(session,host,staleExactFeatures(doc()));
  expect(staleExactFeatures(doc())).toEqual([]);
  const taller=both(session,cutId,2);
  expect(taller.volume).toBeCloseTo(40*30*30-10*10*28,1);

  // Edit offset from -2 to -5 mm (5 mm floor -> 25 mm cut).
  await run(`face-sketch edit ${cutId} --offset -5`);
  const deeperFloor=both(session,cutId,2);
  expect(deeperFloor.volume).toBeCloseTo(40*30*30-10*10*25,1);

  // Switch from up-to to fixed depth 6 mm and back to up-to bottom.
  await run(`face-sketch edit ${cutId} --depth 6`);
  expect((doc().nodes[cutId] as {upTo?:unknown}).upTo).toBeUndefined();
  expect(both(session,cutId,2).volume).toBeCloseTo(40*30*30-10*10*6,1);
  await run(`face-sketch edit ${cutId} --up-to bottom --offset -3`);
  expect(both(session,cutId,2).volume).toBeCloseTo(40*30*30-10*10*27,1);
 });

 it('extrudes up to a stepped face on the same body (flush and with offset)',async()=>{
  const {session,run,doc}=start();
  // L-shaped stepped block: base 40x20x10 (Z 0..10) + right step 15x20x25 (X 5..20, Z 0..25).
  const base=session.add({kind:'box',size:[40,20,10]},{name:'Base',...at([0,0,5])});
  const step=session.add({kind:'box',size:[15,20,25]},{name:'Step',...at([12.5,0,12.5])});
  const bracket=session.combine('union',[base,step]);
  const bracketFaces=exact.faces(doc(),[bracket]).bodies[0].faces.filter(f=>f.surface==='plane'&&f.normal[2]>0.999);
  const baseTop=bracketFaces.find(f=>Math.abs(f.point[2]-10)<0.1)!.name;
  const stepTop=bracketFaces.find(f=>Math.abs(f.point[2]-25)<0.1)!.name;

  // Extrude a 6x6 boss on the lower shelf (Z=10) up to the upper step's top (Z=25) -> 15 mm tall!
  const res=await run(`face-sketch extrude up-to ${stepTop} ${bracket} --face ${baseTop} --rect 6x6 --at -10,0`);
  expect(res.edited).toBe(true);
  const bossId=doc().roots[0];
  const baseVol=40*20*10+15*20*15; // 8000 + 4500 = 12500
  const flush=both(session,bossId,2);
  expect(flush.volume).toBeCloseTo(baseVol+6*6*15,1);
  expect(flush.bounds.max[2]).toBeCloseTo(25,2);

  // Add +4 mm offset past the upper step -> 19 mm tall (Z max = 29).
  await run(`face-sketch edit ${bossId} --offset 4`);
  const past=both(session,bossId,2);
  expect(past.volume).toBeCloseTo(baseVol+6*6*19,1);
  expect(past.bounds.max[2]).toBeCloseTo(29,2);
 });

 it('extrudes cleanly up to a face on ANOTHER body and updates when that body moves or resizes',async()=>{
  const {session,run,doc}=start();
  const base=session.add({kind:'box',size:[40,40,10]},{name:'Base',...at([0,0,5])});
  const lid=session.add({kind:'box',size:[40,40,6]},{name:'Lid',...at([0,0,33])}); // bottom at Z = 30
  const lidBottom=faceByNormal(session,lid,[0,0,-1]);

  // Extrude a 10x10 standoff on Base (top Z=10) up to Lid's bottom face (Z=30) -> 20 mm tall!
  await run(`face-sketch extrude up-to ${lidBottom} "Base" --face top --rect 10x10`);
  const bossId=doc().roots.find(id=>doc().nodes[id].kind==='exact-feature')!;
  const initial=both(session,bossId,2);
  expect(initial.volume).toBeCloseTo(40*40*10+10*10*20,1);
  expect(initial.bounds.max[2]).toBeCloseTo(30,2);

  // Move Lid up by +12 mm (bottom now at Z=42) -> Boss becomes stale and recomputes to 32 mm tall!
  session.update(lid,{transform:{position:[0,0,45],rotation:[0,0,0],scale:[1,1,1]}});
  expect(staleExactFeatures(doc())).toEqual([bossId]);
  await recomputeExactFeatures(session,host,staleExactFeatures(doc()));
  expect(staleExactFeatures(doc())).toEqual([]);
  const raised=both(session,bossId,2);
  expect(raised.volume).toBeCloseTo(40*40*10+10*10*32,1);
  expect(raised.bounds.max[2]).toBeCloseTo(42,2);

  // Resize Lid thicker (6 -> 10 mm at Z=45 -> bottom now at Z=40) -> Boss shrinks to 30 mm tall!
  session.update(lid,{size:[40,40,10]});
  expect(staleExactFeatures(doc())).toEqual([bossId]);
  await recomputeExactFeatures(session,host,staleExactFeatures(doc()));
  const thickerLid=both(session,bossId,2);
  expect(thickerLid.volume).toBeCloseTo(40*40*10+10*10*30,1);
  expect(thickerLid.bounds.max[2]).toBeCloseTo(40,2);
 });

 it('miters cleanly up to an angled (sloped) target face',async()=>{
  const {session,run,doc}=start();
  const base=session.add({kind:'box',size:[40,40,10]},{name:'Base',...at([0,0,5])});
  // Tilted roof plate rotated 20° about Y at Z = 30 (center bottom at Z = 30 - 3*cos(20°)).
  const roof=session.add({kind:'box',size:[60,40,6]},{name:'Roof',...at([0,0,30],[0,20,0])});
  const roofBottom=faceByNormal(session,roof,[-Math.sin(20*Math.PI/180),0,-Math.cos(20*Math.PI/180)]);

  // Extrude 10x10 boss on Base (Z=10) up to sloped Roof bottom face -> sloped top!
  await run(`face-sketch extrude up-to ${roofBottom} "Base" --face top --rect 10x10`);
  const bossId=doc().roots.find(id=>doc().nodes[id].kind==='exact-feature')!;
  const res=both(session,bossId,2);
  // Center height to sloped plane: roofBottom plane passes through (0,0,30) + 3*(-sin20, 0, -cos20) -> Z at X=0 is 30 - 3/cos20 = 26.807 mm.
  const centerZ=30-3/Math.cos(20*Math.PI/180);
  // Average height across symmetric [-5,5] X range is centerZ - 10 = 16.807 mm -> added volume = 100 * (centerZ - 10).
  expect(res.volume).toBeCloseTo(40*40*10+100*(centerZ-10),0);
  // Top of boss is sloped: max Z > centerZ (higher on -X side by 5*tan(20°) ≈ 1.82 mm)!
  expect(res.bounds.max[2]).toBeCloseTo(centerZ+5*Math.tan(20*Math.PI/180),2);
 });

 it('enforces v114 gating and refuses invalid target faces cleanly',async()=>{
  const {session,run,doc}=start();
  const block=session.add({kind:'box',size:[40,30,20]},{name:'Block',...at([0,0,10])});
  const top=faceByNormal(session,block,[0,0,1]);
  const right=faceByNormal(session,block,[1,0,0]);
  const bottom=faceByNormal(session,block,[0,0,-1]);

  // Same face as sketch face refused.
  await expect(run(`face-sketch cut up-to ${top} "Block" --face top --rect 8x8`)).rejects.toThrow(/different from the sketch face/i);
  // Perpendicular face (parallel to extrusion direction) refused.
  await expect(run(`face-sketch cut up-to ${right} "Block" --face top --rect 8x8`)).rejects.toThrow(/parallel to the extrusion direction/i);
  // Extrude outward from top toward bottom (behind sketch) refused.
  await expect(run(`face-sketch extrude up-to ${bottom} "Block" --face top --rect 8x8`)).rejects.toThrow(/behind the sketch/i);

  // Valid v114 feature rejected if downgraded to v113.
  await run('face-sketch cut up-to bottom "Block" --face top --rect 8x8 --offset -2');
  const raw=JSON.parse(serializeDocument(doc()));
  raw.version=113;
  expect(()=>parseDocument(JSON.stringify(raw))).toThrow();
 });
});
