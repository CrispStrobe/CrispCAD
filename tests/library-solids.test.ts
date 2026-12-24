// SPDX-License-Identifier: BSD-3-Clause
// Library shapes that are joined from many meshes: the QR code as an exact solid, and the knurled grip.
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,createDocument,crowdedMeshes,meshSolidRefusal} from '@brickwright/cad-core';
import type {CadDocument,ExactCommandHost,SolidNode} from '@brickwright/cad-core';
import {EXACT_LIMITS_DESKTOP,createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {CORNER_OVERLAP,overlapCorners} from '../packages/exact/src/corner-touch.js';
import {advancedCatalog,constructionDocument} from '../packages/editor/src/advanced-shapes.js';

let exact:ExactBackend,host:ExactCommandHost,mesh:Awaited<ReturnType<typeof createGeometryKernel>>;
beforeAll(async()=>{exact=await createExactBackend();mesh=await createGeometryKernel();host={run:async request=>runExactRequest(exact,request as never,0,{limits:EXACT_LIMITS_DESKTOP}) as never};},120_000);
const volume=(doc:CadDocument)=>exact.measure(doc,[doc.roots[0]]).bodies[0].volume;
type Extent=readonly [readonly [number,number],readonly [number,number],readonly [number,number]];
/** A union of boxes as meshes. */
function boxes(list:readonly Extent[],operation:'union'|'subtract'='union'):CadDocument{
 const faces=[[0,2,3,1],[4,5,7,6],[0,1,5,4],[2,6,7,3],[0,4,6,2],[1,3,7,5]],doc=createDocument('Boxes'),still={position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]};
 list.forEach((e,i)=>{doc.nodes[`m${i}`]={id:`m${i}`,name:`m${i}`,kind:'mesh',color:'#888888',transform:structuredClone(still),positions:Array.from({length:8},(_,n)=>[e[0][n&1],e[1][n>>1&1],e[2][n>>2&1]]).flat(),indices:faces.flatMap(([a,b,c,d])=>[a,b,c,a,c,d])} as unknown as SolidNode;});
 doc.nodes.u={id:'u',name:'u',kind:'boolean',operation,inputs:list.map((_,i)=>`m${i}`),color:'#888888',transform:structuredClone(still)} as unknown as SolidNode;doc.roots=['u'];return doc;
}
const plate:Extent=[[-5,5],[-5,5],[0,1]],one:Extent=[[-2,0],[-2,0],[.9,3]],two:Extent=[[0,2],[0,2],[.9,3]];

describe('boxes that touch at an edge only',()=>{
 it('hold together as one solid, a ten-thousandth larger',()=>{
  const doc=boxes([plate,one,two]),before=structuredClone(doc);expect(overlapCorners(doc,'u')).toBeDefined();
  const now=volume(doc);expect(now-116).toBeGreaterThan(0);expect(now-116).toBeLessThan(2*2*8.1*CORNER_OVERLAP);expect(doc).toEqual(before);
 },60_000);
 it('are left alone where a face joins them, a third box fills the corner, or they are cut away',()=>{
  expect(overlapCorners(boxes([plate,one,[[0,2],[-1,1],[.9,3]]]),'u')).toBeUndefined();
  expect(overlapCorners(boxes([plate,one,two,[[-1,1],[-1,1],[.9,3]]]),'u')).toBeUndefined();
  expect(overlapCorners(boxes([plate,one,two],'subtract'),'u')).toBeUndefined();
  expect(overlapCorners(boxes([plate,one]),'u')).toBeUndefined();
 });
});
describe('library shapes of many parts',()=>{
 it('a QR code is one exact solid and takes a bevel on its plate',async()=>{
  const doc=constructionDocument('qr','Code','#888888','HELLO');expect(meshSolidRefusal(doc,doc.roots[0])).toBeUndefined();
  const whole=mesh.evaluate(doc).bodies[0].volume,before=volume(doc);expect(before/whole).toBeCloseTo(1,4);
  const session=createCadSession(doc,{kernels:[exactKernelIdentity]});await createCommandRunner(session,{exact:host}).runAsync(`chamfer 0.3 "${doc.roots[0]}" --face -z`);
  const now=session.state.document;expect(now.nodes[now.roots[0]].kind).toBe('exact-feature');expect(volume(now)).toBeLessThan(before);expect(volume(now)).toBeGreaterThan(before*.99);
 },120_000);
 it('the knurled grip is one exact solid, and its rim takes a bevel and a round',async()=>{
  const doc=constructionDocument('knurl','Grip','#888888','ABC'),id=doc.roots[0];expect(meshSolidRefusal(doc,id)).toBeUndefined();
  const before=volume(doc);expect(before).toBeGreaterThan(Math.PI*144*25+150);expect(before/mesh.evaluate(doc).bodies[0].volume).toBeCloseTo(1,2);
  // A ring of 0.5 by 0.5 mm, halved, on a rim of 12 mm: no ridge runs into it.
  const session=createCadSession(doc,{kernels:[exactKernelIdentity]});await createCommandRunner(session,{exact:host}).runAsync(`chamfer 0.5 "${id}" --face +z`);
  expect(before-volume(session.state.document)).toBeCloseTo(Math.PI*(144*.5-(.5/3)*(144+11.5**2+12*11.5)),2);
 },240_000);
 it('ridges whose flat faces something counts are refused at once, and so are too many flat ones',()=>{
  const doc=constructionDocument('knurl','Grip','#888888','ABC'),id=doc.roots[0],top=doc.nodes[id] as Extract<SolidNode,{kind:'boolean'}>;
  // The same ridges once more, a little further round.
  for(const input of [...top.inputs.slice(1)]){const node=structuredClone(doc.nodes[input]);node.id=`${input}-2`;node.transform.rotation=[0,0,7];doc.nodes[node.id]=node;top.inputs.push(node.id);}
  const ridges=Object.values(doc.nodes).filter(n=>n.kind==='mesh').map(n=>n.id);
  expect(crowdedMeshes(doc,id)).toBeUndefined();expect(crowdedMeshes(doc,id,true)).toMatch(/Too many small faces/);
  const counted={...doc,metadata:{note:ridges.map(r=>`${r}:f1`).join(' ')}} as unknown as CadDocument,start=performance.now();
  expect(meshSolidRefusal(counted,id)).toMatch(/Too many small faces/);expect(()=>volume(counted)).toThrow(/Too many small faces/);expect(performance.now()-start).toBeLessThan(5000);expect(crowdedMeshes(doc,id)).toBeUndefined();
 },30_000);
 it('no shape of the library is refused for that',()=>{
  const refused=advancedCatalog.flatMap(entry=>{const id=(entry as unknown as {id?:string}).id??(entry as unknown as string[])[0];let doc:CadDocument;try{doc=constructionDocument(id,'P','#888888','ABC');}catch{return [];}return Object.keys(doc.nodes).some(key=>crowdedMeshes(doc,key))?[id]:[];});
  expect(refused).toEqual([]);
 },60_000);
});
