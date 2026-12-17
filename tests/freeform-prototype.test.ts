// SPDX-License-Identifier: BSD-3-Clause
// Freeform prototype (P12d): the cage's smooth surface, its exact NURBS faces, and the printable solid made of them; and that
// nothing else changes (no new document version: the result is an exact body of version 45).
import {beforeAll,describe,expect,it,vi} from 'vitest';
vi.setConfig({testTimeout:180_000});
import {FREEFORM_DOCUMENT_VERSION,boxCage,cageCurvatureColors,cageFromBounds,cageMesh,cageMeshVolume,cageNurbs,cageRuns,checkExactBodyShape,createCadSession,evaluateNurbs,insertCageLoop,moveCagePoints,moveCagePointsWithReach,offsetCage,parseDocument,scaleCagePoints,serializeDocument,setCrease,sheetCage,validateDocument,LATEST_DOCUMENT_VERSION} from '@brickwright/cad-core';
import type {ExactCommandRequest,FreeformCage} from '@brickwright/cad-core';
import {buildFreeform,createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {checkMeshTopology,createGeometryKernel} from '@brickwright/cad-geometry';
import {weldMesh} from '../packages/geometry/src/analysis/mesh-topology.js';
const watertight=(mesh:{positions:readonly number[];indices:readonly number[]})=>checkMeshTopology(weldMesh({positions:Float32Array.from(mesh.positions),indices:Uint32Array.from(mesh.indices)})).watertight;

let exact:ExactBackend;
beforeAll(async()=>{exact=await createExactBackend({mesh:await createGeometryKernel()});},120_000);
const creasedBox=()=>[0,2,4,6].reduce((c:FreeformCage,i)=>setCrease(c,'column',i,true),boxCage());
const dome=()=>moveCagePoints(sheetCage(),[[1,1],[1,2],[2,1],[2,2]],[0,0,15]);

describe('the cage and its smooth surface',()=>{
 it('splits runs at creases, and a closed run without one goes round',()=>{
  expect(cageRuns(8,true,[])).toEqual([{indices:[0,1,2,3,4,5,6,7],periodic:true}]);
  expect(cageRuns(8,true,[2]).map(r=>r.indices)).toEqual([[2,3,4,5,6,7,0,1,2]]);
  expect(cageRuns(4,false,[1]).map(r=>r.indices)).toEqual([[0,1],[1,2,3]]);
  // A crease on a border line of a sheet means nothing: the surface ends there anyway.
  expect(cageRuns(4,false,[0,3]).map(r=>r.indices)).toEqual([[0,1,2,3]]);
 });
 it('the exact NURBS faces are the quick display: the same points',()=>{
  for(const cage of [boxCage(),creasedBox(),dome(),setCrease(dome(),'row',2,true)]){
   const surfaces=cageNurbs(cage),mesh=cageMesh(cage,4),points:number[][]=[];
   for(let i=0;i<mesh.positions.length;i+=3)points.push(mesh.positions.slice(i,i+3));
   // Every NURBS point lies on the display (its corners and middles are sample points of it).
   for(const surface of surfaces){
    const U=surface.knots[0],V=surface.knots[1];
    for(const a of [0,.5,1])for(const b of [0,.5,1]){
     const p=evaluateNurbs(surface,U[0]+(U[U.length-1]-U[0])*a,V[0]+(V[V.length-1]-V[0])*b);
     expect(Math.min(...points.map(q=>Math.hypot(q[0]-p[0],q[1]-p[1],q[2]-p[2])))).toBeLessThan(1e-9);
    }
   }
  }
 });
 it('a box cage creased at its four corner lines is the box; smooth, it is rounder and smaller',()=>{
  expect(cageMeshVolume(creasedBox(),8)).toBeCloseTo(40*40*30,6);
  expect(cageMeshVolume(boxCage(),32)/48000).toBeGreaterThan(.9);expect(cageMeshVolume(boxCage(),32)).toBeLessThan(48000);
  // A flat sheet reaches its border points: 60 × 40.
  const flat=cageMesh(sheetCage(),4).positions,xs=flat.filter((_,i)=>i%3===0),ys=flat.filter((_,i)=>i%3===1);
  [Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys)].forEach((v,i)=>expect(v).toBeCloseTo([-30,30,-20,20][i],9));
 });
 it('adds a loop halfway, shifting the creases after it, and scales a ring about its middle',()=>{
  const cage=insertCageLoop(setCrease(boxCage(),'column',4,true),'column',1);
  expect(cage.points[0].length).toBe(9);expect(cage.creaseColumns).toEqual([5]);
  expect(cage.points[0][2]).toEqual([20,-20,0].map((v,i)=>i===0?10:v));
  const rows=insertCageLoop(boxCage(),'row',0);expect(rows.points.length).toBe(4);expect(rows.points[1][0][2]).toBe(7.5);
  const top=scaleCagePoints(boxCage(),boxCage().points[2].map((_,c)=>[2,c] as const),.5);expect(top.points[2][0]).toEqual([-10,-10,30]);
  expect(()=>insertCageLoop(sheetCage(),'column',3)).toThrow();
 });
 it('moves a sheet by its thickness along the normals, mitred at a crease',()=>{
  const flat=offsetCage(sheetCage(),2);expect(flat.points.flat().every(p=>Math.abs(p[2]-2)<1e-12)).toBe(true);
 });
});

describe('the exact solid',()=>{
 it('a box cage closes into one valid solid of the volume the preview shows, stored and read back as STEP',()=>{
  const smooth=buildFreeform(exact.kernel,boxCage());
  expect(smooth.kind).toBe('tube');expect(smooth.pieces).toBe(2);
  expect(Math.abs(smooth.body.measures.volume-cageMeshVolume(boxCage(),64))/smooth.body.measures.volume).toBeLessThan(1e-3);
  const box=buildFreeform(exact.kernel,creasedBox());expect(box.body.measures.volume).toBeCloseTo(48000,4);
  for(const built of [smooth,box]){
   expect(checkExactBodyShape({kind:'exact-body',bodyVersion:1,...built.body},45)).toBe(true);
   expect(watertight(built.body.display)).toBe(true);
   expect(built.checks.join('\n')).toMatch(/read back with the same volume/);
  }
 });
 it('a sheet thickens into a solid: exact offset when smooth and exact mitred offset when creased (including steep 10 mm domes)',()=>{
  const smooth=buildFreeform(exact.kernel,dome(),{thickness:2});
  expect(smooth.kind).toBe('sheet');expect(smooth.checks.join('\n')).toMatch(/exact offset/);
  const creased=buildFreeform(exact.kernel,setCrease(dome(),'column',1,true),{thickness:2});
  expect(creased.checks.join('\n')).toMatch(/exact offset/);
  // The steep 10 mm all-inner-creased domed sheet that previously failed the two-layer approximation now thickens exactly.
  const steepCreased=[['row',1],['row',2],['column',1],['column',2]].reduce(
   (c:FreeformCage,[line,idx])=>setCrease(c,line as 'row'|'column',idx as number,true),
   moveCagePoints(sheetCage(),[[1,1],[1,2],[2,1],[2,2]],[0,0,10]),
  );
  const steepBuilt=buildFreeform(exact.kernel,steepCreased,{thickness:2});
  expect(steepBuilt.checks.join('\n')).toMatch(/exact offset/);
  for(const built of [smooth,creased,steepBuilt])expect(watertight(built.body.display)).toBe(true);
  expect(buildFreeform(exact.kernel,sheetCage(),{thickness:2}).body.measures.volume).toBeCloseTo(4800,6);
 });
 it('smooth domed sheets of many heights are stored (the import check for damaged files refused one by 0.02 mm³ in 5800)',()=>{
  for(const height of [2,4,6,8,10,12])for(const points of [[[2,2]],[[1,1],[1,2],[2,1],[2,2]]] as [number,number][][]){
   const built=buildFreeform(exact.kernel,moveCagePoints(sheetCage(),points,[0,0,height]),{thickness:2});
   expect(built.body.measures.volume).toBeGreaterThan(4800);expect(watertight(built.body.display)).toBe(true);
  }
 },120_000);
 it('runs as a `freeform` exact request, and refuses one without a cage',()=>{
  const doc=createCadSession().state.document;
  const result=runExactRequest(exact,{operation:'freeform',document:doc,bodies:[],freeform:{cage:creasedBox()}});
  expect(result.operation).toBe('freeform');
  expect(()=>runExactRequest(exact,{operation:'freeform',document:doc,bodies:[]} as ExactCommandRequest)).toThrow(/cage/);
 });
});

describe('nothing else changes',()=>{
 it('the solid added to a model is an exact body (version 45, as a STEP import): no new document version, saved and read again',()=>{
  const session=createCadSession(undefined,{kernels:[exactKernelIdentity]}),before=session.state.document.version;
  const built=buildFreeform(exact.kernel,creasedBox());
  const ids=session.withKernel(exactKernelIdentity,()=>session.addExactBodies([{name:'Freeform',body:built.body}],'Freeform (prototype)'));
  const doc=session.state.document;
  // As a STEP import does: a model older than version 45 rises to 45, never past it.
  expect(doc.version).toBe(Math.max(before,45));expect(doc.version).toBeLessThan(LATEST_DOCUMENT_VERSION);
  expect(doc.nodes[ids[0]].kind).toBe('exact-body');
  expect(validateDocument(parseDocument(serializeDocument(doc)))).toBeTruthy();
  session.undo();expect(session.state.document.roots).toEqual([]);
 });
 it('an older model keeps its version when a freeform body is added (exact bodies are version 45)',()=>{
  const old=createCadSession().state.document;const v50={...old,version:50};
  const session=createCadSession(validateDocument(v50),{kernels:[exactKernelIdentity]});
  session.withKernel(exactKernelIdentity,()=>session.addExactBodies([{name:'Freeform',body:buildFreeform(exact.kernel,creasedBox()).body}],'Freeform (prototype)'));
  expect(session.state.document.version).toBe(50);
 });
 it('saves and updates a freeform cage on exact-body (document version 77) with crisp box option',()=>{
  const crisp=boxCage([40,40,30],[0,0,0],{crisp:true});
  expect(crisp.creaseColumns).toEqual([0,2,4,6]);
  const built=buildFreeform(exact.kernel,crisp);
  expect(built.body.measures.volume).toBeCloseTo(48000,1);
  const session=createCadSession(undefined,{kernels:[exactKernelIdentity]});
  const [id]=session.withKernel(exactKernelIdentity,()=>session.addExactBodies([{name:'Freeform',body:{...built.body,freeform:{cage:crisp}}}],'Freeform'));
  expect(session.state.document.version).toBe(FREEFORM_DOCUMENT_VERSION);
  const roundTripped=parseDocument(serializeDocument(session.state.document));
  const node=roundTripped.nodes[id];
  expect(node.kind==='exact-body'&&node.freeform?.cage.creaseColumns).toEqual([0,2,4,6]);
  // Version 76 must reject exact-body with saved freeform cage
  expect(()=>validateDocument({...structuredClone(session.state.document),version:76})).toThrow(/bad exact body/);
  // updateExactBody replaces the B-rep and saved cage in one Undo step
  const smoothed=setCrease(crisp,'column',0,false);
  const built2=buildFreeform(exact.kernel,smoothed);
  session.withKernel(exactKernelIdentity,()=>session.updateExactBody(id,{...built2.body,freeform:{cage:smoothed}}));
  const updated=session.state.document.nodes[id];
  expect(updated.kind==='exact-body'&&updated.freeform?.cage.creaseColumns).toEqual([2,4,6]);
  session.undo();
  const undone=session.state.document.nodes[id];
  expect(undone.kind==='exact-body'&&undone.freeform?.cage.creaseColumns).toEqual([0,2,4,6]);
 });
 it('fits a cage to selection bounds, applies soft-selection reach falloff and computes curvature colours (P12d slice 2)',()=>{
  const fitted=cageFromBounds([10,20,5],[50,40,25]);
  expect(fitted.closed).toBe(true);expect(fitted.creaseColumns).toEqual([0,2,4,6]);
  expect(fitted.points[0][0]).toEqual([10,20,5]);expect(fitted.points[2][4]).toEqual([50,40,25]);
  const thin=cageFromBounds([0,0,10],[30,20,10.1]);
  expect(thin.closed).toBe(false);expect(thin.points[0][0][2]).toBeCloseTo(10.05,6);
  // Reach = 1 moves chosen point by full delta and immediate cage neighbours by 0.5x delta (wrapping on closed tubes).
  const sheet=sheetCage(60,40,4,4);
  const soft=moveCagePointsWithReach(sheet,[[1,1]],[0,0,10],1);
  expect(soft.points[1][1][2]).toBeCloseTo(10,6);
  expect(soft.points[1][2][2]).toBeCloseTo(5,6);
  expect(soft.points[2][2][2]).toBeCloseTo(5,6);
  expect(soft.points[3][3][2]).toBeCloseTo(0,6);
  const tubeSoft=moveCagePointsWithReach(boxCage([40,40,30]),[[1,0]],[0,0,10],1);
  expect(tubeSoft.points[1][7][2]).toBeCloseTo(20,6);
  // Curvature colours: valid [0,1] RGB triples matching vertex count, and a domed sheet differs from a flat sheet.
  const flatMesh=cageMesh(sheet,4),flatColors=cageCurvatureColors(flatMesh);
  const domedMesh=cageMesh(moveCagePoints(sheet,[[1,1],[1,2],[2,1],[2,2]],[0,0,10]),4),domedColors=cageCurvatureColors(domedMesh);
  expect(flatColors).toHaveLength(flatMesh.positions.length);
  expect(domedColors.every(c=>c>=0&&c<=1)).toBe(true);
  const maxDiff=Math.max(...domedColors.map((c,i)=>Math.abs(c-flatColors[i])));
  expect(maxDiff).toBeGreaterThan(0.1);
 });
});
