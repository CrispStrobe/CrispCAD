// SPDX-License-Identifier: BSD-3-Clause
import {readFileSync} from 'node:fs';
import {beforeAll,expect,it,vi} from 'vitest';
import {
 compileModelSource,createCadSession,createCommandRunner,describeFaceName,designGraph,faceLeafPlacement,
 generateModelSource,GRID_PATTERN_DOCUMENT_VERSION,parseDocument,validateDocument,
} from '@brickwright/cad-core';
import type {LinearPatternSettings} from '@brickwright/cad-core';
import {createExactBackend,exactKernelIdentity} from '@brickwright/cad-exact';
import {createGeometryKernel} from '@brickwright/cad-geometry';

vi.setConfig({testTimeout:60_000});
let mesh:Awaited<ReturnType<typeof createGeometryKernel>>,exact:Awaited<ReturnType<typeof createExactBackend>>;
beforeAll(async()=>{
 mesh=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});
 exact=await createExactBackend();
},120_000);

const grid:LinearPatternSettings={mode:'linear',axis:'X',count:3,spacing:12,axis2:'Y',count2:2,spacing2:-14};

it('builds the same signed grid in both kernels and leaves legacy rows at their existing version',async()=>{
 const session=createCadSession(undefined,{kernels:[exactKernelIdentity]});
 const seed=session.add({kind:'box',size:[4,6,8]},{name:'Pin'});
 const before=session.serialize();
 const runner=createCommandRunner(session);
 const result=await runner.runAsync('pattern "Pin" linear x 3 12 grid y 2 -14');
 expect(result.output).toContain('6 instances');
 const doc=session.state.document,id=doc.roots[0],facets=mesh.evaluate(doc).bodies[0],precise=exact.measure(doc,[id]).bodies[0];
 expect(doc.version).toBe(GRID_PATTERN_DOCUMENT_VERSION);
 expect(doc.nodes[id]).toMatchObject({kind:'pattern',source:seed,pattern:grid});
 expect(facets.bounds).toEqual({min:[-2,-17,-4],max:[26,3,4]});
 for(const side of ['min','max'] as const)precise.bounds[side].forEach((value,i)=>expect(value).toBeCloseTo(facets.bounds[side][i],6));
 expect(facets.volume).toBeCloseTo(1152,6);
 expect(precise.volume).toBeCloseTo(1152,6);
 expect(parseDocument(session.serialize())).toEqual(doc);
 session.undo();
 expect(session.serialize()).toBe(before);
 await runner.runAsync(result.invocation!);
 expect(session.state.document.nodes[session.state.document.roots[0]]).toMatchObject({pattern:grid});
 session.undo();
 session.patternBody(seed,{mode:'linear',axis:'X',count:3,spacing:12});
 expect(session.state.document.version).toBe(14);
});

it('keeps second-row face references at the same column after changing the primary count',()=>{
 const session=createCadSession(undefined,{kernels:[exactKernelIdentity]});
 const seed=session.add({kind:'box',size:[4,6,8]},{name:'Pin'}),id=session.patternBody(seed,grid);
 const document=()=>session.state.document;
 const faces=()=>exact.faces(document(),[id]).bodies[0].faces;
 const face=faces().find(f=>f.name?.startsWith(id+'#65/')&&f.normal[2]>.99)?.name;
 expect(face).toBeDefined();
 expect(describeFaceName(document(),face!)).toContain('row 2, column 2');
 expect(faceLeafPlacement(document(),id,face!).d).toEqual([12,-14,0]);
 session.editPattern(id,{...grid,count:4});
 expect(faces().some(f=>f.name===face)).toBe(true);
 expect(faceLeafPlacement(document(),id,face!).d).toEqual([12,-14,0]);
});

it('keeps formulas in model source and fragments and rejects partial, oversized or old grids',()=>{
 const session=createCadSession();
 session.setParametric({version:1,parameters:{
  rows:{unit:'scalar',expression:'2'},pitch:{unit:'mm',expression:'14'},
 },bindings:[]});
 const seed=session.add({kind:'box',size:[4,6,8]});
 const id=session.patternBody(seed,{...grid,count2:'rows',spacing2:'-pitch'});
 const doc=session.state.document,text=session.serialize();
 expect(designGraph(doc).find(feature=>feature.id===id)?.dependencies).toEqual(expect.arrayContaining(['parameter:rows','parameter:pitch']));
 expect(compileModelSource(generateModelSource(doc),doc).nodes[id]).toEqual(doc.nodes[id]);
 const target=createCadSession();
 target.insert(session.fragment([id]),[0,0,0],{mergeParameters:true});
 expect(target.state.document.version).toBe(115);
 expect(target.state.document.nodes[target.state.document.roots[0]]).toMatchObject({pattern:{count2:'rows',spacing2:'-pitch'}});
 const invalid=[
  {...grid,axis2:'X' as const},
  {...grid,spacing2:undefined},
  {...grid,spacing2:0},
  {...grid,count2:2.5},
  {...grid,count:33},
 ];
 for(const settings of invalid){
  expect(()=>session.editPattern(id,settings)).toThrow();
  expect(session.serialize()).toBe(text);
 }
  expect(()=>validateDocument({...doc,version:114})).toThrow(/require document version 115/);
 // Changing a parameter driving a pattern on a primitive invalidates the Manifold mesh cache immediately.
 expect(mesh.evaluate(session.state.document).bodies[0].volume).toBeCloseTo(6*192,4);
 session.setParametric({version:1,parameters:{rows:{unit:'scalar',expression:'3'},pitch:{unit:'mm',expression:'14'}},bindings:[]});
 const grownMesh=mesh.evaluate(session.state.document).bodies[0],grownExact=exact.measure(session.state.document,[id]).bodies[0];
 expect(grownMesh.volume).toBeCloseTo(9*192,4);
 expect(grownExact.volume).toBeCloseTo(9*192,4);
 expect(grownMesh.bounds.min[1]).toBeCloseTo(-31,4);
 expect(grownExact.bounds.min[1]).toBeCloseTo(-31,4);
});
