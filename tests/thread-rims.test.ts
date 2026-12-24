// SPDX-License-Identifier: BSD-3-Clause
// Rims of library nuts and of plates with threaded holes: a ridge of few faces is a true helix too, and the bevel round a face
// goes along every outline of it, not only along what sticks out furthest.
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,meshForm,smoothMeshForm} from '@brickwright/cad-core';
import type {CadDocument,ExactCommandHost,SolidNode} from '@brickwright/cad-core';
import {EXACT_LIMITS_DESKTOP,createExactBackend,exactKernelIdentity,lowerDocumentNode,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createSmlibKernel} from '@crispcad/exact-kernel';
import type {ExactKernel} from '@crispcad/exact-kernel';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {chamferEdges,filletEdges} from '../packages/exact/src/edge-bevel.js';
import {constructionDocument} from '../packages/editor/src/advanced-shapes.js';
import {defaultGenerator} from '../packages/core/src/generators.js';

let k:ExactKernel,exact:ExactBackend,host:ExactCommandHost,mesh:Awaited<ReturnType<typeof createGeometryKernel>>;
beforeAll(async()=>{k=await createSmlibKernel();exact=await createExactBackend();mesh=await createGeometryKernel();host={run:async request=>runExactRequest(exact,request as never,0,{limits:EXACT_LIMITS_DESKTOP}) as never};},120_000);
type MeshNode=Extract<SolidNode,{kind:'mesh'}>;
const nut=(values:Record<string,number>={})=>{const recipe=defaultGenerator('nut')!;return constructionDocument('nut','Nut','#888888','',undefined,{...recipe,values:{...recipe.values,...values}});};
const ridges=(doc:CadDocument)=>Object.values(doc.nodes).filter((n):n is MeshNode=>n.kind==='mesh'&&n.indices.length/3>400);
const volume=(doc:CadDocument)=>exact.measure(doc,[doc.roots[0]]).bodies[0].volume;
async function run(doc:CadDocument,command:string):Promise<CadDocument>{const session=createCadSession(doc,{kernels:[exactKernelIdentity]});await createCommandRunner(session,{exact:host}).runAsync(command);return session.state.document;}
/** What a bevel of width `w` takes from a hexagon of circumradius R and from a bore of radius r. */
const hexagon=(R:number,w:number)=>{const a=R*Math.cos(Math.PI/6),area=(h:number)=>2*Math.sqrt(3)*h*h;return w*area(a)-(w/3)*(area(a)+area(a-w)+Math.sqrt(area(a)*area(a-w)));};
const bore=(r:number,w:number)=>Math.PI*(w*w*r+w**3/3);

describe('the thread of a nut',()=>{
 it('is a helix, though meshForm still counts its flat faces',()=>{
  const [ridge,...rest]=ridges(nut());expect(rest).toEqual([]);
  expect(meshForm(ridge.positions,ridge.indices).kind).toBe('faces');expect(smoothMeshForm(ridge.positions,ridge.indices)).toMatchObject({kind:'wound',left:false});
  const [left]=ridges(nut({hand:-1}));expect(smoothMeshForm(left.positions,left.indices)).toMatchObject({kind:'wound',left:true});
 });
 it('gives the nut few faces, each with a name of its own and none with a number that could be mistaken for a flat one',()=>{
  const doc=nut(),id=ridges(doc)[0].id,{faces}=k.topology(lowerDocumentNode(k,doc,id,{named:true})),names=faces.map(f=>f.name!);
  expect(new Set(names).size).toBe(names.length);expect(names.every(n=>/:g(b|t|l\d+\.s0\.\d\.3)$/.test(n))).toBe(true);expect(names.filter(n=>/:g[bt]$/.test(n))).toHaveLength(2);
  expect(k.topology(lowerDocumentNode(k,doc,doc.roots[0],{named:true})).faces.length).toBeLessThan(40);
  expect(volume(doc)/mesh.evaluate(doc).bodies[0].volume).toBeCloseTo(1,2);
 },60_000);
 it('keeps its flat faces where something counts them',()=>{
  const doc=nut(),{id}=ridges(doc)[0],flat=k.topology(lowerDocumentNode(k,doc,id,{named:true})).faces.length;
  const counted={...doc,metadata:{note:`${id}:f12`}} as unknown as CadDocument;expect(flat).toBeLessThan(40);
  expect(k.topology(lowerDocumentNode(k,counted,id,{named:true})).faces.length).toBeGreaterThan(900);
 },60_000);
});
describe('Bevel and Round on the end of a nut',()=>{
 it.each([[.3,'+z'],[1,'-z']] as const)('a bevel of %s takes both the hexagon and the bore',async(w,face)=>{
  const doc=nut(),before=volume(doc),after=await run(doc,`chamfer ${w} "${doc.roots[0]}" --face ${face}`),lost=before-volume(after),all=hexagon(10,w)+bore(5.25,w);
  // The groove of the thread runs out in the bore's bevel: a little less there.
  expect(lost).toBeLessThan(all);expect(lost).toBeGreaterThan(hexagon(10,w)+bore(5.25,w)*.5);
  expect(mesh.evaluate(after).bodies[0].volume/(before-lost)).toBeCloseTo(1,2);
 },90_000);
 it.each([[.3,'+z'],[.8,'-z']] as const)('a round of %s takes as much less as an arc does',async(r,face)=>{
  const doc=nut(),before=volume(doc),lost=before-volume(await run(doc,`fillet ${r} "${doc.roots[0]}" --face ${face}`)),share=2-Math.PI/2;
  expect(lost).toBeLessThan((hexagon(10,r)+bore(5.25,r))*share);expect(lost).toBeGreaterThan((hexagon(10,r)+bore(5.25,r)*.5)*share*.93);
 },90_000);
 it('is refused where hexagon and bore have no room for it',async()=>{const doc=nut();await expect(run(doc,`chamfer 3 "${doc.roots[0]}" --face +z`)).rejects.toThrow(/too large/);},90_000);
});
describe('a plate with threaded holes',()=>{
 const hole=(x:number)=>`move([${x}, 0, -4], thread(6, 1, 8, {type: "internal", ends: "none"}))`,script=`return subtract(box(40, 20, 6), ${hole(10)}, ${hole(-10)});`;
 const plate=()=>{const doc=nut(),id=doc.roots[0];const node=doc.nodes[id];return {...doc,roots:[id],nodes:{[id]:{id,name:'Plate',kind:'code',color:'#888888',transform:node.transform,program:{version:2,language:'brickwright-cad-script',parameters:{},source:script}}}} as unknown as CadDocument;};
 it('gets its bevel along the plate and both holes',()=>{
  const doc=plate(),solid=lowerDocumentNode(k,doc,doc.roots[0]),before=k.volume(solid),w=.4;
  for(const [make,share] of [[chamferEdges,1],[filletEdges,2-Math.PI/2]] as const){
   const lost=before-k.volume(make(k,solid,w,{faceNormal:[0,0,1]})),edge=w*w/2*120-4*w**3/3,inner=3-5*Math.sqrt(3)/16;
   expect(lost).toBeGreaterThan((edge+2*bore(inner,w)*.3)*share*.97);expect(lost).toBeLessThan((edge+2*bore(inner,w))*share);
  }
 },120_000);
});
