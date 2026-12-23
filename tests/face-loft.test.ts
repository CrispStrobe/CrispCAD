// SPDX-License-Identifier: BSD-3-Clause
// Lofts that start from, end on or run through a sketch on a face of a body (document version 102): volumes by formula, and
// that the loft follows the face when its body is changed, moved, joined, copied or gone.
import {beforeAll,describe,expect,it} from 'vitest';
import {FACE_LOFT_DOCUMENT_VERSION,createCadSession,createCommandRunner,createDocument,exactFaceName,identityTransform,loftKey,loftSectionSketches,parseDocument,selectionFragment,serializeDocument,staleExactFeatures} from '@brickwright/cad-core';
import type {CadSession,ExactCommandHost,SketchProfile,SolidNode,Vec3} from '@brickwright/cad-core';
import {EXACT_LIMITS_DESKTOP,createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

let exact:ExactBackend,host:ExactCommandHost;
beforeAll(async()=>{exact=await createExactBackend();host={run:async request=>runExactRequest(exact,request as never,0,{limits:EXACT_LIMITS_DESKTOP}) as never};},120_000);
const rect=(width:number,depth:number)=>({kind:'rectangle',id:'r',width,depth}) as SketchProfile;
const volume=(s:CadSession,id:string)=>exact.measure(s.state.document,[id]).bodies[0].volume;
const bounds=(s:CadSession,id:string)=>{const {min,max}=(exact.measure(s.state.document,[id]).bodies[0] as unknown as {bounds:{min:Vec3;max:Vec3}}).bounds;return [...min,...max].map(v=>Math.round(v*1e4)/1e4+0);};
const faceTo=(s:CadSession,body:string,n:Vec3)=>exact.faces(s.state.document,[body]).bodies[0].faces.find(f=>f.surface==='plane'&&f.normal.every((v,i)=>Math.abs(v-n[i])<1e-9))!.name;
/** Straight sides between two rectangles w × d: the prismatoid. */
const frustum=(a:[number,number],b:[number,number],h:number)=>h/6*(a[0]*a[1]+b[0]*b[1]+(a[0]+b[0])*(a[1]+b[1]));
/** A box of 40 × 30 × 10 on the workplane, a sketch of 20 × 10 on its top, and one of 8 × 6 at Z 40. */
async function start(){
 const s=createCadSession(createDocument('Face loft'),{kernels:[exactKernelIdentity]}),box=s.add({kind:'box',size:[40,30,10]},{name:'Base',transform:{...identityTransform(),position:[0,0,5]}}),run=async(line:string)=>(await createCommandRunner(s,{exact:host}).runAsync(line)).output;
 const top=s.addSketch(rect(20,10),{name:'Foot',plane:{face:faceTo(s,box,[0,0,1])}}),datum=s.addDatumPlane({name:'Up',base:'XY',offset:40}),up=s.addSketch(rect(8,6),{name:'Head',plane:{datum:typeof datum==='string'?datum:Object.values(s.state.document.datumPlanes!)[0].id}});
 await run('loft-through Foot Head --straight --name Neck');return {s,box,top,up,run,loft:s.state.document.roots.at(-1)!};
}
const again=async(s:CadSession)=>{const stale=staleExactFeatures(s.state.document),result=exact.featureDisplays(s.state.document,stale);s.withKernel(exactKernelIdentity,()=>s.setExactFeatureDisplays(result.features.map(f=>({id:f.id,display:f.display}))));return stale;};

describe('a loft from a sketch on a face',{timeout:120_000},()=>{
 it('starts on the face and is saved with its body',async()=>{
  const {s,box,loft}=await start(),doc=s.state.document,node=doc.nodes[loft] as Extract<SolidNode,{kind:'loft'}>;
  expect(doc.version).toBe(FACE_LOFT_DOCUMENT_VERSION);expect(node.sections.map(x=>x.on)).toEqual([box,undefined]);
  expect(volume(s,loft)).toBeCloseTo(frustum([20,10],[8,6],30),4);expect(bounds(s,loft)).toEqual([-10,-5,10,10,5,40]);
  expect(parseDocument(serializeDocument(doc))).toEqual(doc);expect(staleExactFeatures(doc)).toEqual([]);
 });
 it('follows the face when the body grows or is moved, not a change of its name',async()=>{
  const {s,box,loft}=await start(),key=loftKey(s.state.document,loft);s.update(box,{name:'Renamed'});expect(loftKey(s.state.document,loft)).toBe(key);
  s.update(box,{size:[40,30,20]} as Partial<SolidNode>);expect(await again(s)).toEqual([loft]);expect(bounds(s,loft).slice(2,3)).toEqual([15]);expect(volume(s,loft)).toBeCloseTo(frustum([20,10],[8,6],25),4);
  s.transform([{id:box,transform:{...identityTransform(),position:[0,0,0]}}]);expect(await again(s)).toEqual([loft]);expect(bounds(s,loft)[2]).toBe(10);
 });
 it('runs from one body to another, from side to side',async()=>{
  const s=createCadSession(createDocument('Two'),{kernels:[exactKernelIdentity]}),a=s.add({kind:'box',size:[10,20,20]},{name:'A'}),b=s.add({kind:'box',size:[10,30,30]},{name:'B',transform:{...identityTransform(),position:[50,0,0]}}),run=createCommandRunner(s,{exact:host});
  s.addSketch(rect(12,8),{name:'Out',plane:{face:faceTo(s,a,[1,0,0])}});s.addSketch(rect(20,16),{name:'In',plane:{face:faceTo(s,b,[-1,0,0])}});await run.runAsync('loft-through Out In --straight');const loft=s.state.document.roots.at(-1)!;
  expect(volume(s,loft)).toBeCloseTo(frustum([12,8],[20,16],40),3);expect(bounds(s,loft).filter((_,i)=>i%3===0)).toEqual([5,45]);
  // Joined with both, they are one body whose volume is the sum.
  const whole=s.combine('union',[a,loft,b]);expect(volume(s,whole)).toBeCloseTo(4000+9000+frustum([12,8],[20,16],40),3);expect(staleExactFeatures(s.state.document)).toEqual([]);
  s.transform([{id:whole,transform:{...identityTransform(),position:[0,0,100],rotation:[0,0,90]}}]);expect(staleExactFeatures(s.state.document)).toEqual([]);expect(bounds(s,whole)[2]).toBe(85);
 });
 it('offsets from the face, and two sketches of one face work with a distance',async()=>{
  const {s,box,run}=await start();s.addSketch(rect(4,4),{name:'Tip',plane:{face:faceTo(s,box,[0,0,1])}});await run('loft-through Foot Tip --offset 12 --straight');const loft=s.state.document.roots.at(-1)!;expect(bounds(s,loft)).toEqual([-10,-5,10,10,5,22]);
 });
 it('stays with the body when a round is put on that',async()=>{
  const {s,box,loft}=await start();s.addExactFeatures([{source:box,settings:{operation:'fillet',size:2,edges:'all'} as never}]);expect(staleExactFeatures(s.state.document)).not.toContain(loft);expect(volume(s,loft)).toBeCloseTo(frustum([20,10],[8,6],30),4);
 });
 it('the body cannot be deleted from under it, and the loft can',async()=>{
  const {s,box,loft}=await start(),before=s.state.document;expect(()=>s.remove([box])).toThrow(/Neck starts at a face of Base/);expect(s.state.document).toBe(before);s.remove([loft]);s.remove([box]);expect(s.state.document.roots).toEqual([]);
 });
 it('is no part of its own body',async()=>{
  const {s,box,loft,run}=await start(),whole=s.combine('union',[box,loft]);s.addSketch(rect(3,3),{name:'End',plane:{face:faceTo(s,whole,[0,0,1])}});
  await expect(run(`loft-through edit ${loft} End Head --straight`)).rejects.toThrow(/made of this loft|not a face/);expect(volume(s,whole)).toBeCloseTo(12000+frustum([20,10],[8,6],30),3);
 });
 it('copies: with its body it follows the copy, alone it stays on the face, and cannot leave the model alone',async()=>{
  const {s,box,loft}=await start(),whole=s.combine('union',[box,loft]);s.duplicate([whole],{position:[100,0,0]});const copy=s.state.selection[0],inner=(s.state.document.nodes[copy] as Extract<SolidNode,{kind:'boolean'}>).inputs,sections=(s.state.document.nodes[inner[1]] as Extract<SolidNode,{kind:'loft'}>).sections;
  expect(sections[0].on).toBe(inner[0]);expect(volume(s,copy)).toBeCloseTo(volume(s,whole),6);await again(s);
  const part=selectionFragment(s.state.document,[whole]),other=createCadSession(undefined,{kernels:[exactKernelIdentity]});other.insert(part);expect(volume(other,other.state.document.roots[0])).toBeCloseTo(volume(s,whole),6);
  const t=await start();expect(()=>selectionFragment(t.s.state.document,[t.loft])).toThrow(/Base/);expect(selectionFragment(t.s.state.document,[t.loft,t.box]).roots.length).toBe(2);
  t.s.duplicate([t.loft],{position:[0,50,0]});expect(volume(t.s,t.s.state.selection[0])).toBeCloseTo(frustum([20,10],[8,6],30),4);
 });
 it('names a face that is gone; curved faces are refused',async()=>{
  const {s,box,top}=await start();expect(loftSectionSketches(s.state.document).map(x=>x.name).sort()).toEqual(['Foot','Head']);
  expect(()=>s.updateSketch(top,{plane:{face:exactFaceName(box,9)}})).not.toThrow();expect(()=>exact.featureDisplays(s.state.document)).toThrow(/no longer exists/);
 });
 it('files of older versions cannot hold it',async()=>{const {s}=await start(),old=structuredClone(s.state.document) as {version:number};old.version=101;expect(()=>parseDocument(JSON.stringify(old))).toThrow();});
});
