// SPDX-License-Identifier: BSD-3-Clause
// Edges and faces of a body for selecting them in the view (packages/editor/src/body-parts.ts), on the
// real exact kernel: which feature made a tapped face, and how a face is named for a shell.
import {describe,expect,it} from 'vitest';
import {createInThreadExactHost} from '@brickwright/cad-exact';
import {parseExactFeatureCommand,runExactFeatureCommand} from '@brickwright/cad-core';
import {createEditorSession} from '@brickwright/cad-editor';
import {edgesOfFace,exactFeatureAt,makerOf,nearestTriangle,outermostFace,readBodyParts,tiltedBy} from '../packages/editor/dist/body-parts.js';

const host=createInThreadExactHost();
const block=()=>{const session=createEditorSession();return {session,id:session.add({kind:'box',size:[40,30,20]},{name:'Block',transform:{position:[5,0,10],rotation:[0,0,0],scale:[1,1,1]}})};};
const run=(session:ReturnType<typeof createEditorSession>,name:string,tail:string)=>runExactFeatureCommand(session,host,parseExactFeatureCommand(session,name,tail));

describe('body parts',()=>{
 it('lists edges and faces in world millimetres, also for the body a moved feature works on',async()=>{
  const {session,id}=block(),parts=await readBodyParts(host,session.state.document,id);
  expect(parts.edges).toHaveLength(12);expect(parts.faces).toHaveLength(6);
  expect(Math.max(...parts.edges.flatMap(edge=>edge.points.map(p=>p[0])))).toBeCloseTo(25,6);
  const top=parts.faces.findIndex(face=>face.normal[2]>.99);
  expect(outermostFace(parts,top)).toEqual({faceNormal:[0,0,1],outermost:true});
  expect(edgesOfFace(parts,top)).toHaveLength(4);
  await run(session,'fillet',`2 ${id} --face +z`);
  const feature=session.state.document.roots[0];
  session.transform([{id:feature,transform:{position:[0,0,100],rotation:[0,0,0],scale:[1,1,1]}}]);
  const below=await readBodyParts(host,session.state.document,id);
  expect(below.edges).toHaveLength(12);
  expect(Math.max(...below.edges.flatMap(edge=>edge.points.map(p=>p[2])))).toBeCloseTo(120,6);
  expect(Math.max(...below.mesh!.positions.filter((_,i)=>i%3===2))).toBeCloseTo(120,4);
 },120_000);

 it('tells which of two features made the face at a point',async()=>{
  const {session,id}=block();
  await run(session,'fillet',`4 ${id} --face +z`);const round=session.state.document.roots[0];
  await run(session,'chamfer',`2 ${round} --face -z`);const bevel=session.state.document.roots[0];
  const doc=session.state.document,s=4*(1-Math.SQRT1_2);
  expect(exactFeatureAt(doc,bevel,[25-s,0,20-s])).toBe(round);
  expect(exactFeatureAt(doc,bevel,[24,0,1])).toBe(bevel);
  // The faces' names say it too, where they have one; a face of the block itself has no maker.
  const parts=await readBodyParts(host,doc,bevel),makers=parts.faces.map((_,i)=>makerOf(parts,i));
  expect(makers.filter(id=>id===round)).toHaveLength(4);expect(makers.filter(id=>id===bevel)).toHaveLength(4);expect(makers.filter(id=>!id)).toHaveLength(6);
 },120_000);

 it('finds the draft that tilted a face, also under another feature and after a move',async()=>{
  const {session,id}=block();
  await run(session,'draft',`5 ${id} --face +x --face -x --keep -z`);const draft=session.state.document.roots[0];
  await run(session,'chamfer',`1 ${draft} --face +z`);const top=session.state.document.roots[0];
  session.transform([{id:top,transform:{position:[3,4,5],rotation:[0,0,90],scale:[1,1,1]}}]);
  const doc=session.state.document,parts=await readBodyParts(host,doc,top),tilted=parts.faces.map((face,i)=>({face,by:tiltedBy(doc,parts,i)})).filter(({by})=>by);
  expect(tilted.map(({by})=>by)).toEqual([draft,draft]);
  // Turned by 90 degrees, the tilted sides face along Y now.
  for(const {face} of tilted)expect(Math.abs(face.normal[1])).toBeGreaterThan(.99);
 },120_000);

 it('does not name a face that another flat face of the same direction lies in front of',async()=>{
  const session=createEditorSession(),base=session.add({kind:'box',size:[40,40,10]},{name:'Base'}),post=session.add({kind:'box',size:[10,10,30]},{name:'Post'});
  session.combine('union',[base,post]);
  const parts=await readBodyParts(host,session.state.document,session.state.document.roots[0]);
  const up=parts.faces.map((face,i)=>({i,z:face.point[2],up:face.normal[2]>.99})).filter(face=>face.up).sort((a,b)=>b.z-a.z);
  expect(up).toHaveLength(2);
  expect(outermostFace(parts,up[0].i)).toBeDefined();expect(outermostFace(parts,up[1].i)).toBeUndefined();
 },120_000);

 it('measures the distance to a triangle at its inside, side and corner',()=>{
  const positions=[0,0,0,10,0,0,0,10,0],indices=[0,1,2];
  expect(nearestTriangle(positions,indices,[2,2,3]).distance).toBeCloseTo(3,12);
  expect(nearestTriangle(positions,indices,[5,-4,0]).distance).toBeCloseTo(4,12);
  expect(nearestTriangle(positions,indices,[13,0,4]).distance).toBeCloseTo(5,12);
 });
});
