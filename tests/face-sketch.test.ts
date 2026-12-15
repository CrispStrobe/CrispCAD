// SPDX-License-Identifier: BSD-3-Clause
// Sketches on a flat face (document version 62): the rule for the face's frame, the pocket that stays on the top of a box
// as it grows, turns and is rounded, faces that are gone, copies, STEP and older documents.
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,faceSketchBody,flatFaceOf,frameOnFace,identityTransform,parseDocument,serializeDocument,staleExactFeatures,validateDocument,recomputeExactFeatures} from '@brickwright/cad-core';
import type {CadDocument,CadSession,ExactCommandHost,FaceFrame,MateBodyFaces,Vec3} from '@brickwright/cad-core';
import {createExactBackend,exactKernelIdentity,runExactRequest,EXACT_LIMITS_DESKTOP} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

let exact:ExactBackend,host:ExactCommandHost;
beforeAll(async()=>{exact=await createExactBackend();host={run:async request=>runExactRequest(exact,request,0,{limits:EXACT_LIMITS_DESKTOP})};},120_000);
const identity={m:[1,0,0,0,1,0,0,0,1],d:[0,0,0] as Vec3};
const near=(a:readonly number[],b:readonly number[],digits=9)=>a.forEach((v,i)=>expect(v,`${a} vs ${b}`).toBeCloseTo(b[i],digits));

describe('the frame of a face',()=>{
 it('puts X and Y the same way on every side of a box, seen from outside, with 0, 0 in the middle',()=>{
  const frame=(normal:Vec3,point:Vec3)=>frameOnFace(identity,{normal,point});
  const cases:[Vec3,Vec3,Vec3,Vec3][]=[
   // normal, point on it, u, v
   [[0,0,1],[3,4,10],[1,0,0],[0,1,0]],
   [[0,0,-1],[3,4,-10],[1,0,0],[0,-1,0]],
   [[0,-1,0],[3,-15,2],[1,0,0],[0,0,1]],
   [[0,1,0],[3,15,2],[-1,0,0],[0,0,1]],
   [[1,0,0],[20,3,2],[0,1,0],[0,0,1]],
   [[-1,0,0],[-20,3,2],[0,-1,0],[0,0,1]],
  ];
  for(const [n,p,u,v] of cases){
   const f=frame(n,p);near(f.u,u);near(f.v,v);near(f.n,n);
   // 0, 0 is the leaf's origin dropped onto the face; X × Y is the outward normal.
   near(f.origin,n.map(c=>c*(n[0]*p[0]+n[1]*p[1]+n[2]*p[2])) as Vec3);
   near([f.u[1]*f.v[2]-f.u[2]*f.v[1],f.u[2]*f.v[0]-f.u[0]*f.v[2],f.u[0]*f.v[1]-f.u[1]*f.v[0]],n);
  }
 });
 it('follows the leaf when it is turned, and does not jump on a face that leans by less than 40°',()=>{
  const c=Math.cos(Math.PI/6),s=Math.sin(Math.PI/6),turned={m:[c,-s,0,s,c,0,0,0,1],d:[5,6,7] as Vec3};
  const top=frameOnFace(turned,{normal:[0,0,1],point:[0,0,17]});
  near(top.u,[c,s,0]);near(top.v,[-s,c,0]);near(top.origin,[5,6,17]);
  // A face tilted by 30° and by 39° about X: X stays X.
  for(const degrees of [30,39]){const a=degrees*Math.PI/180,f=frameOnFace(identity,{normal:[0,-Math.sin(a),Math.cos(a)],point:[0,0,0]});near(f.u,[1,0,0]);}
  // By 41° it counts as a side: Y goes up the face.
  const a=41*Math.PI/180,side=frameOnFace(identity,{normal:[0,-Math.sin(a),Math.cos(a)],point:[0,0,0]});near(side.u,[1,0,0]);expect(side.v[2]).toBeGreaterThan(0);
 });
 it('says by name when a face is gone, not flat or cut into two planes',()=>{
  const name=()=>'Block top';
  expect(()=>flatFaceOf([],name)).toThrow(/Block top no longer exists.*Choose another face/);
  expect(()=>flatFaceOf([{surface:'cylinder',point:[0,0,0],normal:[0,0,1]}],name)).toThrow(/Block top is no longer flat.*Choose another face/);
  expect(()=>flatFaceOf([{surface:'plane',point:[0,0,0],normal:[0,0,1]},{surface:'plane',point:[0,0,1],normal:[0,0,1]}],name)).toThrow(/no longer one flat face/);
 });
});

function blockSession(size:Vec3=[40,30,20]){
 const session=createCadSession(undefined,{kernels:[exactKernelIdentity]}),box=session.add({kind:'box',size},{name:'Block',transform:identityTransform()});
 return {session,box,run:(line:string)=>createCommandRunner(session,{exact:host}).runAsync(line)};
}
const volume=(doc:CadDocument,body=0)=>exact.measure(doc).bodies[body].volume;
const faces=(doc:CadDocument,id=doc.roots[0]):MateBodyFaces=>{const r=runExactRequest(exact,{operation:'faces',document:doc,bodies:[id]});if(r.operation!=='faces')throw new Error('faces');return r.bodies[0];};
/** The floor of the pocket: the face its feature made at the far end of the cut. */
const floorOf=(doc:CadDocument)=>faces(doc).faces.find(face=>face.name===`${doc.roots[0]}:gb`)!;
const recompute=async(session:CadSession)=>{await recomputeExactFeatures(session,host,staleExactFeatures(session.state.document));expect(staleExactFeatures(session.state.document)).toEqual([]);};
const frameOf=async(run:(line:string)=>Promise<unknown>,face:string)=>((await run(`face-sketch frame --face ${face}`)) as {output:string}).output;

describe('a pocket on the top of a box',()=>{
 it('is cut by command as one Undo step in document version 62, with STEP and a display mesh',async()=>{
  const {session,run}=blockSession(),before=session.state.document;
  const result=await run('face-sketch cut 5 Block --face top --rect 10x6');
  const doc=session.state.document,id=doc.roots[0],node=doc.nodes[id];
  expect(result.output).toMatch(/Cut into a face/);
  expect(doc.version).toBe(62);
  expect(node).toMatchObject({kind:'exact-feature',operation:'cut',size:5,name:'Cut in Block'});
  const sketch=doc.sketches![(node as {sketchId:string}).sketchId];
  expect(sketch.plane).toEqual({face:expect.stringMatching(/:f\d$/)});
  expect(result.invocation).toContain(`--face ${(sketch.plane as {face:string}).face}`);
  expect(volume(doc)).toBeCloseTo(24000-300,6);
  near(floorOf(doc).point.slice(2),[5]);near(floorOf(doc).normal,[0,0,1]);
  expect(exact.exportStep(doc).step).toMatch(/^ISO-10303-21;/);
  expect(parseDocument(serializeDocument(doc))).toEqual(doc);
  session.undo();expect(session.state.document).toEqual(before);session.redo();expect(session.state.document).toBe(doc);
  // The recorded command, with the face by its name, runs again.
  session.undo();await run(result.invocation);expect(volume(session.state.document)).toBeCloseTo(23700,6);
 },60_000);
 it('stays in the middle of the top as the box grows, turns and is rounded',async()=>{
  const {session,box,run}=blockSession();
  await run('face-sketch cut 5 Block --face top --rect 10x6 --at 4,3');
  const pocket=session.state.document.roots[0];
  const at=()=>{const floor=floorOf(session.state.document);return floor;};
  expect(at().point[2]).toBeCloseTo(5,9);
  // Grows: 60 × 30 × 40. The top is at 20 now; the pocket goes with it and stays 4, 3 from the middle.
  session.update(box,{size:[60,30,40]} as never);
  expect(staleExactFeatures(session.state.document)).toEqual([pocket]);
  await recompute(session);
  expect(volume(session.state.document)).toBeCloseTo(72000-300,6);
  expect(at().point[2]).toBeCloseTo(15,9);
  const bounds=exact.measure(session.state.document).bodies[0];expect(bounds.volume).toBeCloseTo(71700,6);
  expect(await frameOf(run,(session.state.document.sketches![(session.state.document.nodes[pocket] as {sketchId:string}).sketchId].plane as {face:string}).face)).toMatch(/0, 0 at \[0, 0, 20\] · X along \[1, 0, 0\] · Y along \[0, 1, 0\]/);
  // Turns: the box is turned by 30° about Z inside the pocket feature; the pocket turns with it.
  session.update(box,{transform:{...identityTransform(),rotation:[0,0,30]}} as never);
  await recompute(session);
  const text=await frameOf(run,(session.state.document.sketches![(session.state.document.nodes[pocket] as {sketchId:string}).sketchId].plane as {face:string}).face);
  expect(text).toMatch(/X along \[0\.866025403784\d*, 0\.5, 0\]/);
  expect(volume(session.state.document)).toBeCloseTo(71700,6);
 },120_000);
 it('sits on the top of a rounded body',async()=>{
  const {session,run}=blockSession();
  await run('fillet 2 Block');
  const rounded=volume(session.state.document);
  await run('face-sketch cut 5 --face top --rect 10x6');
  const doc=session.state.document;
  expect(doc.nodes[doc.roots[0]]).toMatchObject({operation:'cut'});
  expect(volume(doc)).toBeCloseTo(rounded-300,5);
  near(floorOf(doc).point.slice(2),[5]);
 },120_000);
 it('extrudes outward and cuts through',async()=>{
  const {session,run}=blockSession();
  await run('face-sketch extrude 8 Block --face front --circle 10 --at 0,2');
  expect(volume(session.state.document)).toBeCloseTo(24000+Math.PI*25*8,5);
  const {min}=exact.measure(session.state.document).bodies[0].bounds;expect(min[1]).toBeCloseTo(-23,9);
  await run('face-sketch cut through --face top --rect 6x6');
  expect(volume(session.state.document)).toBeCloseTo(24000+Math.PI*25*8-36*20,5);
  await expect(run('face-sketch cut 5 --face top --rect 6x6 --at 100,0')).rejects.toThrow(/misses the body/);
  // A cut right across the body says that it splits it.
  const split=blockSession();const done=await split.run('face-sketch cut through Block --face top --rect 2x40');
  expect(done.output).toMatch(/This cuts the body into 2 separate pieces\./);

 },120_000);
});

describe('a face that is gone',()=>{
 it('is reported by name with "choose another face", and choosing another face repairs it',async()=>{
  const {session,run}=blockSession();
  await run('face-sketch cut 5 Block --face top --rect 30x20');
  const first=session.state.document.roots[0],floor=`${first}:gb`;
  // A second pocket on the floor of the first.
  await run(`face-sketch cut 2 --face ${floor} --circle 4 --at 10,0`);
  const second=session.state.document.roots[0];
  expect(volume(session.state.document)).toBeCloseTo(24000-3000-Math.PI*4*2,5);
  // The first cut goes through: its floor is gone, and the second cut says so by name.
  const settings=session.state.document.nodes[first] as never as {operation:'cut';size:number;sketchId:string};
  session.editExactFeature(first,{operation:'cut',size:settings.size,sketchId:settings.sketchId,through:true});
  expect(staleExactFeatures(session.state.document)).toEqual([first,second]);
  await expect(recomputeExactFeatures(session,host,staleExactFeatures(session.state.document))).rejects.toThrow(/Cut in Block.*face.*no longer exists.*Choose another face/s);
  // Choosing another face repairs it: the second pocket goes onto the front, 10 mm right of its middle.
  await run(`face-sketch edit ${second} --face front`);
  await recompute(session);
  expect(volume(session.state.document)).toBeCloseTo(24000-600*20-Math.PI*4*2,5);
 },120_000);
});

describe('documents',()=>{
 it('refuses a sketch on a face in an older version, keeps older documents as they are, and finds the body of a face',async()=>{
  const {session,run}=blockSession();
  const old=session.state.document;expect(old.version).toBeLessThan(62);expect(validateDocument(old)).toEqual(old);
  await run('face-sketch sketch Block --face top --circle 8');
  const doc=session.state.document,sketch=Object.values(doc.sketches!)[0];
  expect(doc.version).toBe(62);expect(sketch.plane).toEqual({face:expect.any(String)});
  expect(faceSketchBody(doc,(sketch.plane as {face:string}).face)).toBe(doc.roots[0]);
  expect(()=>validateDocument({...doc,version:61})).toThrow(/version 62/);
  // A plain extrusion of a sketch on a face is refused: it is extruded on its face.
  expect(()=>session.extrudeSketch(sketch.id)).toThrow(/lies on a face/);
  // The sketch made by command is used by a later cut as it is.
  await run(`face-sketch cut 3 --sketch ${sketch.id}`);
  expect(volume(session.state.document)).toBeCloseTo(24000-Math.PI*16*3,5);
 },60_000);
 it('copies the sketch with its face when the body is duplicated or pasted',async()=>{
  const {session,run}=blockSession();
  await run('face-sketch cut 5 Block --face top --rect 10x6');
  const id=session.state.document.roots[0];
  session.duplicate([id]);
  const doc=session.state.document,copy=doc.roots[1],node=doc.nodes[copy] as {sketchId:string;source:string};
  const face=(doc.sketches![node.sketchId].plane as {face:string}).face;
  expect(face.startsWith(node.source+':')).toBe(true);
  expect(node.sketchId).not.toBe((doc.nodes[id] as {sketchId:string}).sketchId);
  expect(staleExactFeatures(doc)).toEqual([]);
  await recompute(session);
  expect(exact.measure(session.state.document).bodies.map(b=>b.volume.toFixed(6))).toEqual(['23700.000000','23700.000000']);
 },60_000);
});
export type {FaceFrame};
