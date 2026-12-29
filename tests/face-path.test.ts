// SPDX-License-Identifier: BSD-3-Clause
// Patterns, pipes and sweeps along a line drawn on a flat face of a body (document version 113):
// both kernels (Manifold mesh + exact B-rep) agree, and both follow rigid moves/rotations as well as shape/size/exact-feature edits.
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it,vi} from 'vitest';
import {FACE_PATH_DOCUMENT_VERSION,behindPlaneSketches,createCadSession,createCommandRunner,faceSketchBehind,parseDocument,recomputeExactFeatures,serializeDocument} from '@brickwright/cad-core';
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

/** Finds the top (+Z) face name of `bodyId` using the exact kernel. */
function topFaceOf(session:CadSession,bodyId:string):string{
 const listed=exact.faces(session.state.document,[bodyId]).bodies[0].faces;
 const top=listed.find(f=>f.surface==='plane'&&f.normal[2]>0.999);
 if(!top?.name)throw new Error('Top face not found');
 return top.name;
}

/** Verifies bounds and volume agree between Manifold and Exact for `bodyId`. */
function both(session:CadSession,bodyId:string,digits=2){
 const doc=session.state.document;
 const m=mesh.evaluate(doc).bodies.find(b=>b.id===bodyId);
 const e=exact.measure(doc,[bodyId]).bodies[0];
 expect(m).toBeDefined();
 near([...m!.bounds.min,...m!.bounds.max],[...e.bounds.min,...e.bounds.max],digits);
 expect(m!.volume/e.volume).toBeCloseTo(1,digits);
 return {bounds:m!.bounds,volume:e.volume};
}

describe('patterns, pipes and sweeps along a line drawn on a face (v113)',()=>{
 it('patterns a body along a line on a flat face on both kernels in one Undo step',async()=>{
  const {session,run,doc}=start();
  const base=session.add({kind:'box',size:[60,40,20]},{name:'Base',...at([0,0,10])});
  const top=topFaceOf(session,base);
  const rail=session.addSketch({kind:'path',id:'rail',points:[[-20,0],[20,0]]},{name:'Rail',plane:{face:top}});
  const pin=session.add({kind:'box',size:[4,4,8]},{name:'Pin',...at([-20,0,24])});
  const revBefore=session.state.revision;

  const res=await run('pattern "Pin" path "Rail" 5');
  expect(res.edited).toBe(true);
  expect(res.output).toMatch(/along Rail \(5 instances\)/);
  expect(session.state.revision).toBe(revBefore+1);
  expect(doc().version).toBe(FACE_PATH_DOCUMENT_VERSION);
  expect(doc().sketches![rail].plane).toMatchObject({face:top,frame:{body:base}});

  const patternId=doc().roots.find(id=>doc().nodes[id].kind==='pattern')!;
  const {bounds,volume}=both(session,patternId,2);
  expect(volume).toBeCloseTo(5*4*4*8,2);
  near(bounds.min,[-22,-2,20],2);
  near(bounds.max,[22,2,28],2);

  // Round-trip serialization preserves v113 frame.
  expect(parseDocument(serializeDocument(doc()))).toEqual(doc());

  // Single Undo reverts both the pattern and attaching plane.frame.
  session.undo();
  expect(doc().nodes[pin]).toBeDefined();
  expect(doc().roots).toContain(pin);
  expect((doc().sketches![rail].plane as {frame?:unknown}).frame).toBeUndefined();
 });

 it('builds a pipe and a profile sweep along a drawn line on a flat face on both kernels',async()=>{
  const {session,run,doc}=start();
  const base=session.add({kind:'box',size:[60,40,20]},{name:'Base',...at([0,0,10])});
  const top=topFaceOf(session,base);
  const pathSketch=session.addSketch({
   kind:'drawing',id:'draw',
   points:{a:[-20,-8],b:[20,-8],c:[20,8]},
   curves:[{id:'s1',kind:'line',from:'a',to:'b'},{id:'s2',kind:'line',from:'b',to:'c'}],
  },{name:'Trace',plane:{face:top}});
  const rect=session.addSketch({kind:'rectangle',id:'rect',width:4,depth:6},{name:'Section',plane:'XY'});

  const pipeRes=await run('pipe "Trace" 4 --name "FacePipe"');
  expect(pipeRes.edited).toBe(true);
  expect(doc().version).toBe(FACE_PATH_DOCUMENT_VERSION);
  const pipeId=doc().roots.find(id=>doc().nodes[id].name==='FacePipe')!;
  const pipeCheck=both(session,pipeId,1);
  // Runs on top of Base (Z = 20), radius 2 -> Z spans [18, 22], X spans [-20, 22], Y spans [-10, 8].
  near(pipeCheck.bounds.min,[-20,-10,18],1);
  near(pipeCheck.bounds.max,[22,8,22],1);

  // Sweep a custom rectangular profile along the same face sketch.
  const sweepRes=await run('sweep-path "Section" "Trace" --name "FaceSweep"');
  expect(sweepRes.edited).toBe(true);
  const sweepId=doc().roots.find(id=>doc().nodes[id].name==='FaceSweep')!;
  const sweepCheck=both(session,sweepId,1);
  expect(sweepCheck.volume).toBeGreaterThan(1000);
  expect(doc().sketches![pathSketch].plane).toMatchObject({face:top,frame:{body:base}});
 });

 it('follows rigid move and rotation immediately on both kernels, without double-moving inside a union',async()=>{
  const {session,run,doc}=start();
  const base=session.add({kind:'box',size:[40,20,10]},{name:'Base',...at([0,0,5])});
  const top=topFaceOf(session,base);
  session.addSketch({kind:'path',id:'rail',points:[[-10,0],[10,0]]},{name:'Rail',plane:{face:top}});
  session.add({kind:'box',size:[2,2,4]},{name:'Peg',...at([-10,0,12])});

  await run('pattern "Peg" path "Rail" 3');
  await run('pipe "Rail" 2 --name "Tube"');
  const patternId=doc().roots.find(id=>doc().nodes[id].kind==='pattern')!;
  const pipeId=doc().roots.find(id=>doc().nodes[id].name==='Tube')!;

  const firstPattern=both(session,patternId,1);
  expect(firstPattern.bounds.max[0]-firstPattern.bounds.min[0]).toBeCloseTo(22,1);
  // Rigid move + 90° Z rotation of Base -> Tube and Pattern follow synchronously in BOTH kernels!
  session.update(base,{transform:{position:[30,15,25],rotation:[0,0,90],scale:[1,1,1]}});
  expect(behindPlaneSketches(doc())).toEqual([]);

  // Top face is now at Z = 25 + 5 = 30; rotated rail runs along Y from 15 - 10 = 5 to 15 + 10 = 25 at X = 30.
  const movedPipe=both(session,pipeId,1);
  near(movedPipe.bounds.min,[29,5,29],1);
  near(movedPipe.bounds.max,[31,25,31],1);

  // Pattern copies also rotated along Y (first copy is at its own position, copies 2 & 3 step +10 and +20 along Y!).
  const movedPat=both(session,patternId,1);
  expect(movedPat.bounds.max[1]-movedPat.bounds.min[1]).toBeCloseTo(22,1);

  // Union Base + Tube into Whole and move Whole: Tube must NOT double-move!
  const whole=session.combine('union',[base,pipeId]);
  session.update(whole,{transform:{position:[100,0,0],rotation:[0,0,0],scale:[1,1,1]}});
  const combined=both(session,whole,1);
  // Base is rotated 90° around Z (size 20 along X, 40 along Y) at X = 30 + 100 = 130 -> X in [120, 140], Z max = 31 (Tube top).
  near([combined.bounds.min[0],combined.bounds.max[0],combined.bounds.max[2]],[120,140,31],1);
 });

 it('follows body height/parameter changes and exact offset-faces edits on both kernels',async()=>{
  const {session,run,doc}=start();
  const base=session.add({kind:'box',size:[40,20,10]},{name:'Base',...at([0,0,5])});
  const top=topFaceOf(session,base);
  const rail=session.addSketch({kind:'path',id:'rail',points:[[-15,0],[15,0]]},{name:'Rail',plane:{face:top}});
  await run('pipe "Rail" 4 --name "Tube"');
  const pipeId=doc().roots.find(id=>doc().nodes[id].name==='Tube')!;
  near([both(session,pipeId,1).bounds.min[2],both(session,pipeId,1).bounds.max[2]],[8,12],1);

  // 1) Resize Base taller: Z size 10 -> 30 (top moves from Z=10 to Z=20).
  session.update(base,{size:[40,20,30]});
  expect(faceSketchBehind(doc(),rail)).toBe(true);
  expect(behindPlaneSketches(doc())).toContain(rail);

  // Even BEFORE recompute, Exact kernel already evaluates Tube at live top face Z = 20!
  const exactLive=exact.measure(doc(),[pipeId]).bodies[0];
  near([exactLive.bounds.min[2],exactLive.bounds.max[2]],[18,22],1);

  // Recompute updates plane.frame + refreshes sweep -> BOTH Manifold and Exact now sit at Z = 20!
  const rec1=await recomputeExactFeatures(session,host,[]);
  expect(rec1.edited).toBe(true);
  expect(behindPlaneSketches(doc())).toEqual([]);
  const afterResize=both(session,pipeId,1);
  near([afterResize.bounds.min[2],afterResize.bounds.max[2]],[18,22],1);

  // 2) Offset the top face of Base outward by +8 mm (wraps Base in an exact-feature, top moves from Z=20 to Z=28).
  await run(`offset-face 8 "Base" --face ${top}`);
  expect(faceSketchBehind(doc(),rail)).toBe(true);
  expect(behindPlaneSketches(doc())).toContain(rail);

  const rec2=await recomputeExactFeatures(session,host,[]);
  expect(rec2.edited).toBe(true);
  expect(behindPlaneSketches(doc())).toEqual([]);
  const afterOffset=both(session,pipeId,1);
  near([afterOffset.bounds.min[2],afterOffset.bounds.max[2]],[26,30],1);
 });

 it('enforces v113 version gating, refuses curved faces, and remaps frames on duplicate',async()=>{
  const {session,run,doc}=start();
  const base=session.add({kind:'box',size:[40,20,10]},{name:'Base',...at([0,0,5])});
  const top=topFaceOf(session,base);
  const rail=session.addSketch({kind:'path',id:'rail',points:[[-10,0],[10,0]]},{name:'Rail',plane:{face:top}});

  // Without exact host, an unframed face sketch gives a clear message.
  const noExact=createCommandRunner(session);
  await expect(noExact.runAsync('pipe "Rail" 4')).rejects.toThrow(/exact kernel/i);

  // Curved face sketch is refused cleanly as a path.
  const cyl=session.add({kind:'cylinder',radius:10,height:20,segments:48},{name:'Drum'});
  const side=exact.faces(doc(),[cyl]).bodies[0].faces.find(f=>f.surface==='cylinder')!.name!;
  session.addSketch({kind:'path',id:'cpath',points:[[0,0],[10,0]]},{name:'CurvedPath',plane:{face:side,at:[10,0,0]}});
  await expect(run('pipe "CurvedPath" 2')).rejects.toThrow(/curved face/i);
  await expect(run('pattern "Base" path "CurvedPath" 3')).rejects.toThrow(/curved face/i);

  // Create valid pipe on flat face, verify v112 refusal.
  await run('pipe "Rail" 4 --name "Tube"');
  const raw=JSON.parse(serializeDocument(doc()));
  raw.version=112;
  expect(()=>parseDocument(JSON.stringify(raw))).toThrow(/113/);

  // Duplicate Base + Tube together: copied Tube follows the copied Base!
  const pipeId=doc().roots.find(id=>doc().nodes[id].name==='Tube')!;
  session.duplicate([base,pipeId],{position:[0,60,0]});
  const [copyBase,copyPipe]=session.state.selection;
  const copySketchId=(doc().nodes[copyPipe] as {sweep?:{path:string}}).sweep!.path;
  expect(copySketchId).not.toBe(rail);
  expect((doc().sketches![copySketchId].plane as {frame?:{body:string}}).frame?.body).toBe(copyBase);
  // Moving the copied Base moves the copied Pipe, not the original Pipe.
  session.update(copyBase,{transform:{position:[0,60,45],rotation:[0,0,0],scale:[1,1,1]}});
  near([both(session,copyPipe,1).bounds.min[2],both(session,copyPipe,1).bounds.max[2]],[48,52],1);
  near([both(session,pipeId,1).bounds.min[2],both(session,pipeId,1).bounds.max[2]],[8,12],1);
 });
});
