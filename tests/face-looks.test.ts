// SPDX-License-Identifier: BSD-3-Clause
// Colours and finishes of single faces (document version 103): saved with the body, on the right face after every change of
// it, on copies, and no part of the shape.
import {beforeAll,describe,expect,it} from 'vitest';
import {FACE_LOOKS_DOCUMENT_VERSION,bodyFinish,bodyFollowKey,bodyLocalShapeKey,createCadSession,createCommandRunner,createDocument,exactFaceName,faceLooks,facesOfTriangles,identityTransform,parseDocument,selectionFragment,serializeDocument,staleExactFeatures} from '@brickwright/cad-core';
import type {CadSession,ExactCommandHost,SolidNode,Vec3} from '@brickwright/cad-core';
import {EXACT_LIMITS_DESKTOP,createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createGeometryKernel} from '@brickwright/cad-geometry';

let exact:ExactBackend,host:ExactCommandHost,mesh:Awaited<ReturnType<typeof createGeometryKernel>>;
beforeAll(async()=>{exact=await createExactBackend();mesh=await createGeometryKernel();host={run:async request=>runExactRequest(exact,request as never,0,{limits:EXACT_LIMITS_DESKTOP}) as never};},120_000);
const at=(x:number,y=0,z=0)=>({transform:{...identityTransform(),position:[x,y,z] as Vec3}}),RED='#ff0000',BLUE='#0000ff',GREEN='#00ff00';
const start=()=>{const s=createCadSession(createDocument('Looks'),{kernels:[exactKernelIdentity]}),box=s.add({kind:'box',size:[20,20,20]},{name:'Box'}),run=async(line:string)=>(await createCommandRunner(s,{exact:host}).runAsync(line)).output;return {s,box,run,top:exactFaceName(box,1),front:exactFaceName(box,4)};};
const looksOf=(s:CadSession,id:string)=>Object.fromEntries(faceLooks(s.state.document,id));
/** The area each colour covers on the displayed mesh, and the middle of those triangles. */
function painted(s:CadSession,id:string,color:string){
 const doc=s.state.document,body=mesh.evaluate(doc).bodies.find(b=>b.id===id)!,listed=exact.faces(doc,[id],undefined,true).bodies[0],of=facesOfTriangles(body,listed.mesh!),looks=faceLooks(doc,id);let area=0;const middle=[0,0,0];
 // Only the corners where rounds meet have no name.
 const spare=of.reduce((n,face)=>n+(face<0?1:0),0);if(doc.nodes[id].kind!=='exact-feature')expect(spare).toBe(0);
 of.forEach((face,n)=>{
  if(looks.get(listed.faces[face]?.name??'')?.color!==color)return;const c=[0,1,2].map(k=>[0,1,2].map(j=>body.positions[3*body.indices[3*n+k]+j])),u=[0,1,2].map(j=>c[1][j]-c[0][j]),v=[0,1,2].map(j=>c[2][j]-c[0][j]),a=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])/2;
  area+=a;for(let j=0;j<3;j++)middle[j]+=a*(c[0][j]+c[1][j]+c[2][j])/3;
 });
 return {area,middle:middle.map(v=>Math.round(1e3*v/(area||1))/1e3+0)};
}
const refresh=(s:CadSession)=>{const r=exact.featureDisplays(s.state.document,staleExactFeatures(s.state.document));s.withKernel(exactKernelIdentity,()=>s.setExactFeatureDisplays(r.features.map(f=>({id:f.id,display:f.display}))));};

describe('looks of faces',{timeout:120_000},()=>{
 it('are saved, undone in one step and refused in older files',()=>{
  const {s,box,top,front}=start(),version=s.state.document.version;s.paintFaces(box,[top,front],{color:'#FF0000',finish:'metal'});const doc=s.state.document;
  expect(version).toBeLessThan(FACE_LOOKS_DOCUMENT_VERSION);expect(doc.version).toBe(FACE_LOOKS_DOCUMENT_VERSION);expect(looksOf(s,box)).toEqual({[top]:{color:RED,finish:'metal'},[front]:{color:RED,finish:'metal'}});
  expect(parseDocument(serializeDocument(doc))).toEqual(doc);expect(()=>parseDocument(JSON.stringify({...doc,version:102}))).toThrow(/103/);
  s.undo();expect(looksOf(s,box)).toEqual({});s.redo();expect(Object.keys(looksOf(s,box))).toHaveLength(2);
  s.paintFaces(box,[top],{color:null});expect(looksOf(s,box)[top]).toEqual({finish:'metal'});s.paintFaces(box,[top,front],{color:null,finish:null});expect('looks' in s.state.document.nodes[box]).toBe(false);
 });
 it('refuses what makes no sense, and changes nothing then',()=>{
  const {s,box,top}=start(),before=s.state.document,bad=(faces:string[],paint:object)=>{expect(()=>s.paintFaces(box,faces,paint as never)).toThrow();expect(s.state.document).toBe(before);};
  bad([],{color:RED});bad(['top'],{color:RED});bad([top],{});bad([top],{color:'red'});bad([top],{finish:'glass'});bad([top],{finish:'shiny'});bad([top],{color:null});expect(()=>s.paintFaces('nobody',[top],{color:RED})).toThrow();expect(()=>s.update(box,{looks:[]} as never)).toThrow(/paintFaces/);
  s.paintFaces(box,[top],{color:RED});const raw=JSON.parse(serializeDocument(s.state.document));
  for(const looks of [[],[{face:top}],[{face:top,color:RED},{face:top,color:BLUE}],[{face:'x',color:RED}],[{face:top,color:RED,more:1}],[{face:top,finish:'glass'}],{}]){raw.nodes[box].looks=looks;expect(()=>parseDocument(JSON.stringify(raw)),JSON.stringify(looks)).toThrow();}
 });
 it('are no part of the shape',()=>{
  const {s,box,top}=start(),keys=()=>[bodyLocalShapeKey(s.state.document,box),bodyFollowKey(s.state.document,box)],before=keys();s.paintFaces(box,[top],{color:RED});s.dressBodies({finish:'glass'},[box]);expect(keys()).toEqual(before);
  s.addExactFeatures([{source:box,settings:{operation:'fillet',size:2,edges:'all'} as never}]);refresh(s);const round=s.state.document.roots[0];s.paintFaces(round,[top],{color:BLUE});expect(staleExactFeatures(s.state.document)).toEqual([]);
 });
 it('stay on the face when the body grows, is turned and rounded',()=>{
  const {s,box,top}=start();s.paintFaces(box,[top],{color:RED});expect(painted(s,box,RED)).toEqual({area:400,middle:[0,0,10]});
  s.update(box,{size:[30,20,40]} as Partial<SolidNode>);expect(painted(s,box,RED)).toEqual({area:600,middle:[0,0,20]});
  s.transform([{id:box,transform:{...identityTransform(),position:[5,0,0],rotation:[0,90,0]}}]);const turned=painted(s,box,RED);expect(turned.area).toBeCloseTo(600,3);expect(turned.middle[0]).toBeCloseTo(25,3);
  s.transform([{id:box,transform:identityTransform()}]);s.addExactFeatures([{source:box,settings:{operation:'fillet',size:2,edges:'all'} as never}]);refresh(s);const round=s.state.document.roots[0];expect(painted(s,round,RED).area).toBeCloseTo(26*16,2);
 });
 it('stay when bodies are cut and joined; the walls of a hole have the colour of its tool',()=>{
  const {s,box,top}=start();s.paintFaces(box,[top],{color:RED});const pin=s.add({kind:'cylinder',radius:4,height:40,segments:64},{name:'Pin'}),wall=exact.faces(s.state.document,[pin]).bodies[0].faces.find(f=>f.surface!=='plane')!.name;s.paintFaces(pin,[wall],{color:GREEN});
  const cut=s.combine('subtract',[box,pin]);expect(painted(s,cut,RED).area/(400-Math.PI*16)).toBeCloseTo(1,2);expect(painted(s,cut,GREEN).area/(Math.PI*8*20)).toBeCloseTo(1,2);
  const side=s.add({kind:'box',size:[20,20,20]},{name:'Side',...at(20)}),both=s.combine('union',[cut,side]);
  // The two tops lie flush: they are one face now, in one colour.
  expect(painted(s,both,RED).area/(800-Math.PI*16)).toBeCloseTo(1,2);
  // Painted again on the whole, the older colour is gone, and taking it away does not bring that back.
  s.paintFaces(both,[top],{color:BLUE});expect(painted(s,both,RED).area).toBe(0);s.paintFaces(both,[top],{color:null});expect(looksOf(s,both)[top]).toBeUndefined();
 });
 it('go with copies, pasted parts and mirrored bodies, and are then their own',()=>{
  const {s,box,top}=start();s.paintFaces(box,[top],{color:RED});s.duplicate([box],{position:[50,0,0]});const [copy]=s.state.selection;expect(painted(s,copy,RED)).toEqual({area:400,middle:[50,0,10]});
  s.paintFaces(copy,[exactFaceName(copy,1)],{color:BLUE});expect(looksOf(s,box)[top].color).toBe(RED);
  const other=createCadSession(undefined,{kernels:[exactKernelIdentity]});other.insert(selectionFragment(s.state.document,[box]));expect(painted(other,other.state.document.roots[0],RED).area).toBe(400);
 });
 it('show on linked instances, can differ there, and stay when the link is cut',()=>{
  const {s,box,top,front}=start();s.paintFaces(box,[top],{color:RED,finish:'metal'});s.dressBodies({finish:'gloss'},[box]);const [link]=s.addInstances(box,[{position:[60,0,0],rotation:[0,0,0]}]);
  expect(looksOf(s,link)[top]).toEqual({color:RED,finish:'metal'});expect(bodyFinish(s.state.document,link)).toBe('gloss');expect(painted(s,link,RED)).toEqual({area:400,middle:[60,0,10]});
  s.paintFaces(link,[front],{color:BLUE});s.paintFaces(link,[top],{color:null});expect(looksOf(s,box)).toEqual({[top]:{color:RED,finish:'metal'}});expect(painted(s,link,RED).area).toBe(0);expect(parseDocument(serializeDocument(s.state.document))).toEqual(s.state.document);
  s.unlinkInstances([link]);expect(s.state.document.nodes[link].kind).toBe('box');expect(painted(s,link,BLUE)).toEqual({area:400,middle:[60,-10,0]});expect(looksOf(s,link)[exactFaceName(link,1)].finish).toBe('metal');
 });
 it('by command: words, names, whole bodies, and taking it away',async()=>{
  const {s,box,run,top}=start();expect(await run('paint Box top front #ff0000 metal')).toMatch(/#ff0000, metal/);expect(Object.keys(looksOf(s,box))).toHaveLength(2);
  await run('paint Box #123456 glass');expect(s.state.document.nodes[box]).toMatchObject({color:'#123456',finish:'glass'});await run(`paint Box "${top}" none`);expect(Object.keys(looksOf(s,box))).toHaveLength(1);
  await run('paint Box none');expect(s.state.document.nodes[box]).toMatchObject({color:'#123456'});expect(s.state.document.nodes[box].finish).toBeUndefined();expect(looksOf(s,box)).toEqual({});
  for(const line of ['paint','paint Box','paint Box top','paint Nobody #ff0000','paint Box top glass','paint Box top #ff0000 #00ff00','paint Box #ff0000 top',`paint Box "${exactFaceName(box,77)}" #ff0000`])await expect(run(line),line).rejects.toThrow();
 });
});
describe('triangles and faces',()=>{
 it('finds the face on curved bodies, whatever their mesh',{timeout:120_000},()=>{
  const s=createCadSession(createDocument('Curves'),{kernels:[exactKernelIdentity]});
  const ball=s.add({kind:'sphere',radius:10,segments:48},{name:'Ball'}),bar=s.add({kind:'cylinder',radius:3,height:40,segments:32},{name:'Bar'}),both=s.combine('union',[ball,bar]);
  const listed=exact.faces(s.state.document,[both],undefined,true).bodies[0],body=mesh.evaluate(s.state.document).bodies[0],of=facesOfTriangles(body,listed.mesh!);
  of.forEach((face,n)=>{const c=[0,1,2].map(j=>(body.positions[3*body.indices[3*n]+j]+body.positions[3*body.indices[3*n+1]+j]+body.positions[3*body.indices[3*n+2]+j])/3),name=listed.faces[face]?.name??'';
   if(Math.hypot(...c)>10.3)expect(name.startsWith(bar)).toBe(true);else if(Math.hypot(c[0],c[1])>3.2)expect(name.startsWith(ball)).toBe(true);});
 });
 it('says so when nothing is near',()=>{
  const one={positions:[0,0,0,1,0,0,0,1,0],indices:[0,1,2]};expect([...facesOfTriangles(one,{...one,face:[4]})]).toEqual([4]);
  expect([...facesOfTriangles(one,{positions:[0,0,9,1,0,9,0,1,9],indices:[0,1,2],face:[4]},1)]).toEqual([-1]);expect([...facesOfTriangles(one,{...one,indices:[0,2,1],face:[4]})]).toEqual([-1]);expect([...facesOfTriangles(one,{positions:[],indices:[],face:[]})]).toEqual([-1]);
 });
});
