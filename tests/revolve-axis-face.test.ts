// SPDX-License-Identifier: BSD-3-Clause
// Revolve about a construction line and revolve a closed sketch on a flat face (document version 118):
// both kernels (Manifold display + exact B-rep) agree across horizontal, vertical, and angled axes,
// datum planes, and flat faces (including rigid move/rotation and host resize recompute), plus v118 gating.
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it,vi} from 'vitest';
import {REVOLVE_AXIS_AND_FACE_DOCUMENT_VERSION,behindPlaneSketches,createCadSession,createCommandJournal,createCommandRunner,faceSketchBehind,parseDocument,recomputeExactFeatures,revolveConstructionLines,serializeDocument} from '@brickwright/cad-core';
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

function topFaceOf(session:CadSession,bodyId:string):string{
 const listed=exact.faces(session.state.document,[bodyId]).bodies[0].faces;
 const top=listed.find(f=>f.surface==='plane'&&f.normal[2]>0.999);
 if(!top?.name)throw new Error('Top face not found');
 return top.name;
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

/** Builds a drawn rectangle `[x0, x1] x [y0, y1]` with optional construction lines. */
function drawnRectWithLines(x0:number,x1:number,y0:number,y1:number,lines:Array<{id:string;from:[number,number];to:[number,number];construction?:boolean}>){
 const points:Record<string,[number,number]>={p0:[x0,y0],p1:[x1,y0],p2:[x1,y1],p3:[x0,y1]};
 const curves:Array<{id:string;kind:'line';from:string;to:string;construction?:true}>=[
  {id:'b',kind:'line',from:'p0',to:'p1'},
  {id:'r',kind:'line',from:'p1',to:'p2'},
  {id:'t',kind:'line',from:'p2',to:'p3'},
  {id:'l',kind:'line',from:'p3',to:'p0'},
 ];
 for(const ln of lines){
  points[`${ln.id}a`]=ln.from;
  points[`${ln.id}b`]=ln.to;
  curves.push({id:ln.id,kind:'line',from:`${ln.id}a`,to:`${ln.id}b`,...(ln.construction===false?{}:{construction:true as const})});
 }
 return {kind:'drawing' as const,id:'draw',points,curves};
}

describe('revolve about construction line and face-sketch revolve (v118)',()=>{
 it('revolves around horizontal, vertical, and 30° angled construction lines on XY and a datum plane on both kernels',async()=>{
  const {session,run,doc}=start();

  // 1) Horizontal construction line y = 0, profile x in [4,14], y in [5,11] -> hollow tube along X.
  const horizId=session.addSketch(drawnRectWithLines(4,14,5,11,[{id:'axh',from:[0,0],to:[10,0]}]),{name:'Horiz',plane:'XY'});
  const resH=await run('revolve "Horiz" 360 axis line axh');
  expect(resH.edited).toBe(true);
  expect(doc().version).toBe(REVOLVE_AXIS_AND_FACE_DOCUMENT_VERSION);
  const revH=doc().roots[0];
  const checkH=both(session,revH,2);
  expect(checkH.volume).toBeCloseTo(Math.PI*(11*11-5*5)*10,0);
  near(checkH.bounds.min,[4,-11,-11],1);
  near(checkH.bounds.max,[14,11,11],1);

  // Partial 180° edit around the same horizontal line halves the volume.
  session.editRevolution(revH,{angle:180,axisCurve:'axh'});
  const checkH180=both(session,revH,2);
  expect(checkH180.volume).toBeCloseTo(Math.PI*(11*11-5*5)*10/2,0);

  // 2) Vertical construction line x = -5, profile x in [5,10], y in [0,8] -> hollow tube along Y centered at X = -5.
  session.addSketch(drawnRectWithLines(5,10,0,8,[{id:'axv',from:[-5,0],to:[-5,10]}]),{name:'Vert',plane:'XY'});
  await run('revolve "Vert" 360 axis line');
  const revV=doc().roots.find(id=>id!==revH)!;
  const checkV=both(session,revV,2);
  expect(checkV.volume).toBeCloseTo(Math.PI*(15*15-10*10)*8,0);
  near(checkV.bounds.min,[-20,0,-15],1);
  near(checkV.bounds.max,[10,8,15],1);

  // 3) Asymmetric 30° angled construction line (detects any rotation-sign mismatch between Manifold and exact).
  const deg30=30*Math.PI/180;
  session.addSketch(drawnRectWithLines(10,16,0,4,[{id:'ax30',from:[0,0],to:[10*Math.sin(deg30),10*Math.cos(deg30)]}]),{name:'Angled',plane:'XY'});
  await run('revolve "Angled" 180 axis line ax30');
  const revA=doc().roots[doc().roots.length-1];
  both(session,revA,2);

  // 4) Angled construction line on a tilted offset datum plane.
  const datum=session.addDatumPlane({name:'Tilted',base:'XY',offset:15,angleX:30});
  session.addSketch(drawnRectWithLines(10,16,0,4,[{id:'axd',from:[0,0],to:[10*Math.sin(deg30),10*Math.cos(deg30)]}]),{name:'DatumSketch',plane:{datum}});
  await run('revolve "DatumSketch" 360 axis line axd');
  const revD=doc().roots[doc().roots.length-1];
  both(session,revD,2);

  // Serialization round-trip preserves axisCurve and v118.
  expect(parseDocument(serializeDocument(doc()))).toEqual(doc());
  expect(revolveConstructionLines(doc().sketches![horizId],doc())).toMatchObject([{id:'axh'}]);
 });

 it('revolves a closed sketch drawn on a flat face (default edge axis and construction line), and tracks moves and resizes',async()=>{
  const {session,run,doc}=start();
  const base=session.add({kind:'box',size:[40,30,20]},{name:'Base',...at([0,0,10])});
  const top=topFaceOf(session,base);

  // A) Face sketch with horizontal construction line y = -2, profile x in [2,10], y in [2,8] -> radial 4..10, axial length 8.
  const faceSk=session.addSketch(drawnRectWithLines(2,10,2,8,[{id:'axf',from:[0,-2],to:[12,-2]}]),{name:'FaceRevolve',plane:{face:top}});
  const revBefore=session.state.revision;
  const res=await run('revolve "FaceRevolve" 360 axis line axf');
  expect(res.edited).toBe(true);
  expect(session.state.revision).toBe(revBefore+1);
  expect(doc().version).toBe(REVOLVE_AXIS_AND_FACE_DOCUMENT_VERSION);
  expect(doc().sketches![faceSk].plane).toMatchObject({face:top,frame:{body:base}});
  const revId=doc().roots.find(id=>doc().nodes[id].kind==='revolution')!;

  const initial=both(session,revId,2);
  expect(initial.volume).toBeCloseTo(Math.PI*(10*10-4*4)*8,0);
  // Top face is at Z = 20; axis runs along +X at Y = -2, Z = 20; max radius is 10 -> Z spans [10, 30], Y spans [-12, 8], X spans [2, 10].
  near(initial.bounds.min,[2,-12,10],1);
  near(initial.bounds.max,[10,8,30],1);

  // Single Undo reverts both the revolution and attaching plane.frame.
  session.undo();
  expect(doc().nodes[revId]).toBeUndefined();
  expect((doc().sketches![faceSk].plane as {frame?:unknown}).frame).toBeUndefined();
  session.redo();
  expect(doc().nodes[revId]).toBeDefined();

  // B) Rigid move + 90° Z rotation of Base -> both kernels track synchronously without needing recompute!
  session.update(base,{transform:{position:[30,15,25],rotation:[0,0,90],scale:[1,1,1]}});
  expect(behindPlaneSketches(doc())).toEqual([]);
  const moved=both(session,revId,1);
  // Base top moved to Z = 25 + 10 = 35 -> revolved Z spans [25, 45].
  near([moved.bounds.min[2],moved.bounds.max[2]],[25,45],1);

  // C) Resize Base height 20 -> 30 (top moves from Z = 35 to Z = 40): recomputeExactFeatures refreshes frame & both agree!
  session.update(base,{size:[40,30,30]});
  expect(faceSketchBehind(doc(),faceSk)).toBe(true);
  expect(behindPlaneSketches(doc())).toContain(faceSk);
  const rec=await recomputeExactFeatures(session,host,[]);
  expect(rec.edited).toBe(true);
  expect(behindPlaneSketches(doc())).toEqual([]);
  const resized=both(session,revId,1);
  near([resized.bounds.min[2],resized.bounds.max[2]],[30,50],1);

  // D) Plain rectangle sketch on a flat face (no construction line, uses default edge axis) works on both kernels too.
  const rectSk=session.addSketch({kind:'rectangle',id:'r',width:6,depth:10},{name:'FaceRect',plane:{face:top}});
  await run('revolve "FaceRect" 180');
  const rectRev=doc().roots[doc().roots.length-1];
  expect(doc().sketches![rectSk].plane).toMatchObject({face:top,frame:{body:base}});
  const rectCheck=both(session,rectRev,2);
  expect(rectCheck.volume).toBeCloseTo(Math.PI*(6*6)*10/2,0);
 });

 it('enforces v118 version gating, rejects invalid axes and curved faces, and supports switching axis modes',async()=>{
  const {session,run,doc}=start();

  // Plain XY revolution with numeric axisOffset stays below v118 (legacy v12).
  session.addSketch({kind:'rectangle',id:'r',width:6,depth:10},{name:'Plain',plane:'XY'});
  await run('revolve "Plain" 360 axis -3');
  expect(doc().version).toBeLessThan(REVOLVE_AXIS_AND_FACE_DOCUMENT_VERSION);

  // Crossing construction line is excluded by revolveConstructionLines and refused by revolve.
  const crossSk=session.addSketch(drawnRectWithLines(-5,5,-5,5,[{id:'axcross',from:[0,-10],to:[0,10]}]),{name:'Crossing',plane:'XY'});
  expect(revolveConstructionLines(doc().sketches![crossSk],doc())).toEqual([]);
  await expect(run('revolve "Crossing" 360 axis line axcross')).rejects.toThrow(/one side/i);

  // Non-construction curve is refused as axisCurve.
  const noConstSk=session.addSketch(drawnRectWithLines(4,10,0,6,[{id:'solid',from:[0,0],to:[0,10],construction:false}]),{name:'NoConst',plane:'XY'});
  expect(()=>session.revolveSketch(noConstSk,{angle:360,axisCurve:'solid'})).toThrow(/construction line/i);

  // Both axisCurve and axisOffset together are refused.
  const okSk=session.addSketch(drawnRectWithLines(4,10,2,8,[{id:'axok',from:[0,0],to:[10,0]}]),{name:'Ok',plane:'XY'});
  expect(()=>session.revolveSketch(okSk,{angle:360,axisCurve:'axok',axisOffset:0})).toThrow(/either a construction line or an axis offset/i);

  // Curved face sketch is refused cleanly.
  const cyl=session.add({kind:'cylinder',radius:10,height:20,segments:48},{name:'Drum'});
  const side=exact.faces(doc(),[cyl]).bodies[0].faces.find(f=>f.surface==='cylinder')!.name!;
  session.addSketch({kind:'rectangle',id:'cr',width:4,depth:6},{name:'CurvedRect',plane:{face:side,at:[10,0,0]}});
  await expect(run('revolve "CurvedRect" 360')).rejects.toThrow(/flat face/i);

  // Valid v118 construction-line revolution refuses downgrade to v117.
  const revId=session.revolveSketch(okSk,{angle:360,axisCurve:'axok'});
  expect(doc().version).toBe(REVOLVE_AXIS_AND_FACE_DOCUMENT_VERSION);
  const raw=JSON.parse(serializeDocument(doc()));
  raw.version=117;
  expect(()=>parseDocument(JSON.stringify(raw))).toThrow(/118/);

  // Switching from axisCurve to numeric axisOffset works cleanly.
  session.editRevolution(revId,{angle:360,axisOffset:0});
  expect((doc().nodes[revId] as {axisCurve?:string}).axisCurve).toBeUndefined();
  both(session,revId,2);
 });
});

it('resolves a sketch coordinate to the retained line and emits equivalent portable CAD Script',async()=>{
 const {session,run,doc}=start(),journal=createCommandJournal(session);
 const sketch=session.addSketch(drawnRectWithLines(4,14,5,11,[
  {id:'axis1',from:[0,0],to:[10,1]},
  {id:'axis2',from:[0,0],to:[0,10]},
 ]),{name:'Placed outline',plane:'YZ'});
 await expect(run('revolve "Placed outline" 90 line @0,0')).rejects.toThrow('one straight construction line');
 await expect(run('revolve "Placed outline" 90 line @-10,15')).rejects.toThrow('one straight construction line');
 const result=await run('revolve "Placed outline" 90 line @4,0.4');
 expect(result.invocation).toBe(`revolve ${sketch} 90 line axis1`);
 const node=Object.values(doc().nodes)[0];
 expect(node).toMatchObject({kind:'revolution',axisCurve:'axis1'});

 const script=journal.export().split('\n').filter(line=>!line.startsWith('//')).join('\n').trim();
 expect(script).toContain('rotate2d');
 const copy=createCadSession();
 copy.addCode({version:1,language:'brickwright-cad-script',source:script,parameters:{}});
 const original=mesh.evaluate(doc()).bodies[0],exported=mesh.evaluate(copy.state.document).bodies[0];
 expect(exported.volume).toBeCloseTo(original.volume,4);
 near(exported.bounds.min,original.bounds.min,4);
 near(exported.bounds.max,original.bounds.max,4);
 journal.dispose();
});

it('keeps a legacy angle parameter called line and quotes it in the canonical command',async()=>{
 const {session,run,doc}=start();
 session.setParametric({version:1,parameters:{line:{unit:'deg',expression:'120'}},bindings:[]});
 const sketch=session.addSketch({kind:'rectangle',id:'profile',width:10,depth:20},{name:'Section'});
 const result=await run('revolve "Section" line axis -5');
 expect(result.invocation).toBe(`revolve ${sketch} "line" axis -5`);
 expect(Object.values(doc().nodes)[0]).toMatchObject({kind:'revolution',angle:'line',axisOffset:-5});
});
