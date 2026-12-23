// SPDX-License-Identifier: BSD-3-Clause
// Sketches on curved faces (document version 95): rolled onto cylinders and cones, pushed straight onto anything else.
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createDocument,nearestOnFace,parseDocument,planeAtSpot,rollOn,runFaceSketchFeature,serializeDocument,sketchSpot,frameAtSpot,staleExactFeatures,SketchDraft,emptyDrawing} from '@brickwright/cad-core';
import type {CadSession,ExactCommandHost,ExactFeatureSettings,SketchProfile,Vec3} from '@brickwright/cad-core';
import {createExactBackend,lowerDocumentNode,exactKernelIdentity} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {sketchLetters} from '@brickwright/cad-geometry';

let backend:ExactBackend,host:ExactCommandHost;
beforeAll(async()=>{
 backend=await createExactBackend();
 host={async run(request){
  if(request.operation==='feature-display')return {operation:'feature-display',...backend.featureDisplays(request.document,request.bodies)} as never;
  if(request.operation==='faces')return {operation:'faces',...backend.faces(request.document,request.bodies)} as never;
  if(request.operation==='edges')return {operation:'edges',...backend.edges(request.document,request.bodies)} as never;
  throw new Error(`not served: ${request.operation}`);
 }};
},60000);
/** A cone from radius 20 to 10, 40 high, standing on Z = 0. */
const cone=(session:CadSession)=>session.addSketchRevolution({kind:'outline',id:'o',points:[[0,0],[20,0],[10,40],[0,40]]} as never,{name:'Cone',plane:'XZ',angle:360} as never);
const circle=(radius:number):SketchProfile=>({kind:'circle',id:'c',radius,segments:64}) as SketchProfile;
const rectangle=(width:number,depth:number):SketchProfile=>({kind:'rectangle',id:'r',width,depth}) as SketchProfile;
const model=()=>createCadSession(createDocument('Curved'),{kernels:[exactKernelIdentity]});
const volume=(session:CadSession,id:string)=>backend.measure(session.state.document,[id]).bodies[0].volume;
/** Without the check by a fine mesh, which takes long on large curved faces. */
const bare=(session:CadSession,id:string)=>{const k=backend.kernel;return k.scope(()=>k.volume(lowerDocumentNode(k,session.state.document,id)));};
const faces=(session:CadSession,id:string)=>backend.faces(session.state.document,[id]).bodies[0].faces;
const curved=(session:CadSession,id:string)=>faces(session,id).find(f=>f.surface!=='plane')!;
async function put(session:CadSession,source:string,profile:SketchProfile,spot:Vec3,settings:ExactFeatureSettings,face=curved(session,source).name){
 const done=await runFaceSketchFeature(session,host,{source,sketch:{profile,plane:planeAtSpot(session.state.document,source,face,spot),name:'Mark'},settings});return done.ids![0];
}
const raise=(size:number,more:object={}):ExactFeatureSettings=>({operation:'extrude',size,...more}),sink=(size:number,more:object={}):ExactFeatureSettings=>({operation:'cut',size,...more});

describe('unrolling',()=>{
 it('takes a sketch onto a cylinder and a cone and back, square to the face, with lengths kept',()=>{
  for(const [kind,shape] of [['cylinder',{kind:'cylinder',radius:20,height:40,segments:64}],['cone',undefined]] as const){
   const session=model(),id=shape?session.add(shape as never,{name:'Body'}):cone(session);session.update(id,{transform:{position:[5,6,7],rotation:[90,0,30],scale:[1,1,1]}});const doc=session.state.document,face=curved(session,id);
   expect(face.surface).toBe(kind);
   const spot=nearestOnFace(face,sketchSpot(doc,id,planeAtSpot(doc,id,face.name,face.point)))!,frame=frameAtSpot(doc,id,face,spot),rolled=rollOn(face,frame);
   for(let i=0;i<3;i++){expect(spot.point[i]).toBeCloseTo(face.point[i],5);expect(rolled.at(0,0,0)[i]).toBeCloseTo(frame.origin[i],9);expect(rolled.at(0,0,1)[i]).toBeCloseTo(frame.origin[i]+frame.n[i],9);}
   for(const [x,y] of [[8,3],[-11,-6],[0,5]]){
    const p=rolled.at(x,y,0),on=nearestOnFace(face,p)!,b=rolled.back(rolled.at(x,y,1.5)),d=1e-4,far=(q:Vec3)=>Math.hypot(...q.map((v,i)=>v-p[i]))/d;
    expect(b[0]).toBeCloseTo(x,8);expect(b[1]).toBeCloseTo(y,8);
    for(let i=0;i<3;i++){expect(on.point[i]).toBeCloseTo(p[i],8);expect(rolled.at(x,y,2)[i]).toBeCloseTo(p[i]+2*on.normal[i],8);}
    expect(far(rolled.at(x+d,y,0))).toBeCloseTo(1,4);expect(far(rolled.at(x,y+d,0))).toBeCloseTo(1,4);
   }
  }
 });
});

describe('on a cylinder',()=>{
 const shaft=(radius=20)=>{const session=model(),id=session.add({kind:'cylinder',radius,height:40,segments:64} as never,{name:'Shaft'});return {session,id};};
 it('raises and sinks a rolled rectangle by its exact volume, also far round, and takes a round edge',async()=>{
  for(const width of [12,90]){
   const {session,id}=shaft(),before=bare(session,id),made=await put(session,id,rectangle(width,8),[20,0,0],raise(1.5));
   expect(bare(session,made)-before).toBeCloseTo(width*8*1.5*(1+1.5/40),2);
  }
  const {session,id}=shaft(),before=bare(session,id),sunk=await put(session,id,circle(5),[0,-20,0],sink(1));
  expect(before-bare(session,sunk)).toBeCloseTo(Math.PI*25*(1-1/40),2);
  const names=faces(session,sunk).map(f=>f.name).filter(name=>name.startsWith(sunk));expect(new Set(names).size).toBe(names.length);expect(names.length).toBeGreaterThanOrEqual(2);
 },60000);
 it('follows the body when its radius changes, survives saving and copying, and knows when it is out of date',async()=>{
  const {session,id}=shaft(),made=await put(session,id,rectangle(12,8),[0,20,0],raise(1.5));
  const back=parseDocument(serializeDocument(session.state.document));expect(back.version).toBe(95);expect(staleExactFeatures(back)).toEqual([]);
  session.select([made]);session.duplicate();const copy=session.state.document.roots.find(id=>id!==made)!;expect(staleExactFeatures(session.state.document)).toEqual([]);expect(bare(session,copy)).toBeCloseTo(bare(session,made),6);expect(volume(session,made)).toBeCloseTo(bare(session,made),6);
  session.update(id,{radius:30} as never);expect(staleExactFeatures(session.state.document)).toEqual([made]);
  expect(bare(session,made)-Math.PI*900*40).toBeCloseTo(12*8*1.5*(1+1.5/60),2);
 },60000);
 it('puts lettering with holes on it',async()=>{
  const {session,id}=shaft(),draft=new SketchDraft(emptyDrawing('t')),before=bare(session,id);draft.text(draft.point([-8,-3]),{text:'Bo8',font:'sans',size:8,angle:0},sketchLetters('Bo8','sans'),Number);
  const made=await put(session,id,draft.profile,[20,0,0],raise(.6)),added=bare(session,made)-before;
  const plate=session.add({kind:'box',size:[60,60,4]} as never,{name:'Plate'}),top=faces(session,plate).find(f=>f.normal[2]>.9)!.name,flat=await runFaceSketchFeature(session,host,{source:plate,sketch:{profile:draft.profile,plane:{face:top},name:'Flat'},settings:raise(.6)});
  expect(added/(bare(session,flat.ids![0])-60*60*4)).toBeCloseTo(1+.6/40,3);
 },120000);
 it('says what is wrong: too long for the way round, too deep, off the face',async()=>{
  const {session,id}=shaft();
  await expect(put(session,id,rectangle(130,5),[20,0,0],raise(1))).rejects.toThrow(/longer than the way round/);
  await expect(put(session,id,rectangle(5,5),[20,0,0],sink(19.5))).rejects.toThrow(/smaller distance/);
  expect(session.state.document.roots).toEqual([id]);
 },60000);
 it('pushed straight on, or straight through',async()=>{
  const {session,id}=shaft(),before=bare(session,id),pushed=await put(session,id,rectangle(12,8),[20,0,0],raise(1.5,{projected:true}));
  // Pushed on, the sketch covers a longer piece of the face: 2 · 20 · asin(6/20).
  expect(bare(session,pushed)-before).toBeGreaterThan(12*8*1.5*1.01);
  const second=shaft(),hole=await put(second.session,second.id,circle(4),[20,0,0],sink(1,{through:true}));
  expect(before-bare(second.session,hole)).toBeGreaterThan(Math.PI*16*39);expect(before-bare(second.session,hole)).toBeLessThan(Math.PI*16*40);
 },60000);
});

describe('on other faces',()=>{
 it('stamps a lofted skin across its joints',async()=>{
  const session=model(),disc=(r:number)=>session.addSketch(circle(r),{name:`r${r}`,plane:'XY'}),loft=session.addLoft({sections:[{sketchId:disc(20)},{sketchId:disc(12),offset:20},{sketchId:disc(18),offset:40}]}),before=bare(session,loft);
  // The skin's joint runs up at y = 0, where the stamp stands.
  const skin=faces(session,loft).filter(f=>f.surface!=='plane'),made=await put(session,loft,rectangle(6,8),[12,0,20],raise(1),skin[0].name);
  expect(bare(session,made)-before).toBeGreaterThan(6*8*.98);expect(bare(session,made)-before).toBeLessThan(6*8*1.2);
 },60000);
 it('rolls onto a cone',async()=>{
  const session=model(),id=cone(session),before=bare(session,id),made=await put(session,id,rectangle(10,8),[15,0,20],raise(1.2)),added=bare(session,made)-before;
  expect(added).toBeGreaterThan(10*8*1.2);expect(added).toBeLessThan(10*8*1.2*1.06);
 },60000);
 it('raises from the wall of a bore and sinks into it',async()=>{
  const session=model();
  const rod=(radius:number)=>session.add({kind:'cylinder',radius,height:30,segments:64} as never,{name:`d${radius}`}),outer=rod(20),inner=rod(15);session.combine('subtract',[outer,inner]);const ring=session.state.document.roots.at(-1)!,bore=faces(session,ring).find(f=>f.surface==='cylinder'&&f.normal[0]*f.point[0]+f.normal[1]*f.point[1]<0)!,was=bare(session,ring);
  const inside=await put(session,ring,rectangle(10,6),[15,0,0],raise(1),bore.name);expect(bare(session,inside)-was).toBeCloseTo(10*6*(1-1/30),2);
  const sunk=await put(session,inside,rectangle(10,6),[-15,0,0],sink(1),bore.name);expect(bare(session,inside)-bare(session,sunk)).toBeCloseTo(10*6*(1+1/30),2);
 },60000);
 it('stamps a sphere, on the near side only',async()=>{
  const session=model(),ball=session.add({kind:'sphere',radius:20,segments:64} as never,{name:'Ball'}),before=bare(session,ball);
  for(const settings of [raise(1.5),sink(1.5)]){const made=await put(session,ball,rectangle(8,6),[20,0,0],settings,curved(session,ball).name),by=Math.abs(bare(session,made)-before);expect(by).toBeGreaterThan(66);expect(by).toBeLessThan(80);session.undo();}
 },60000);
});
