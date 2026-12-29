// SPDX-License-Identifier: BSD-3-Clause
import {readFileSync} from 'node:fs';
import {beforeAll,expect,it,vi} from 'vitest';
import {
 compileModelSource,createCadSession,createCommandRunner,FACE_BOUNDARY_PULL_DOCUMENT_VERSION,
 generateModelSource,parseDocument,staleExactFeatures,validateDocument,
} from '@brickwright/cad-core';
import type {CadSession,ExactCommandHost} from '@brickwright/cad-core';
import {createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import {createGeometryKernel} from '@brickwright/cad-geometry';

vi.setConfig({testTimeout:60_000});
let mesh:Awaited<ReturnType<typeof createGeometryKernel>>,exact:Awaited<ReturnType<typeof createExactBackend>>;
const host:ExactCommandHost={run:async request=>runExactRequest(exact,request)};
beforeAll(async()=>{
 mesh=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});
 exact=await createExactBackend();
},120_000);
const start=()=>createCadSession(undefined,{kernels:[exactKernelIdentity]});
function measure(session:CadSession,goal:number,tolerance=.02,boundsTolerance=.0001){
 const doc=session.state.document,id=doc.roots[0],facets=mesh.evaluate(doc).bodies[0],precise=exact.measure(doc,[id]).bodies[0];
 expect(precise.volume).toBeCloseTo(goal,5);
 expect(Math.abs(facets.volume-goal)).toBeLessThan(tolerance);
 for(const side of ['min','max'] as const)precise.bounds[side].forEach((value,i)=>expect(Math.abs(value-facets.bounds[side][i])).toBeLessThan(boundsTolerance));
 return facets.bounds;
}

it('cuts an inset recess, saves one retained operation, and recomputes when the referenced face changes',async()=>{
 const session=start(),seed=session.add({kind:'box',size:[40,30,10]},{name:'Plate'});
 const runner=createCommandRunner(session,{exact:host}),before=session.serialize();
 expect((await runner.runAsync('offset-pull -4 "Plate" --face top --offset -3')).edited).toBe(true);
 const doc=()=>session.state.document,id=doc().roots[0];
 expect(doc().version).toBe(FACE_BOUNDARY_PULL_DOCUMENT_VERSION);
 expect(doc().nodes[id]).toMatchObject({kind:'exact-feature',source:seed,operation:'offset-pull',size:-4,distance2:-3,faces:[{face:expect.any(String)}]});
 expect(measure(session,40*30*10-34*24*4)).toEqual({min:[-20,-15,-5],max:[20,15,5]});
 expect(parseDocument(session.serialize())).toEqual(doc());
 expect(compileModelSource(generateModelSource(doc()),doc()).nodes[id]).toEqual(doc().nodes[id]);
 expect(()=>validateDocument({...doc(),version:116})).toThrow();
 session.undo();
 expect(session.serialize()).toBe(before);
 session.redo();
 session.update(seed,{size:[50,30,10]});
 expect(staleExactFeatures(doc())).toContain(id);
 expect((await runner.runAsync('recompute exact all')).edited).toBe(true);
 expect(measure(session,50*30*10-44*24*4)).toEqual({min:[-25,-15,-5],max:[25,15,5]});
});

it('pulls an expanded face and agrees with a separate scripted Manifold construction',async()=>{
 const session=start();
 session.add({kind:'box',size:[40,30,10]},{name:'Plate'});
 const runner=createCommandRunner(session,{exact:host});
 expect((await runner.runAsync('offset-pull 3 "Plate" --face top --offset 2')).edited).toBe(true);
 const goal=40*30*10+44*34*3,bounds=measure(session,goal);
 expect(bounds).toEqual({min:[-22,-17,-5],max:[22,17,8]});
 const witness=createCadSession();
 witness.addCode({version:1,language:'brickwright-cad-script',
  source:'return union(box(40, 30, 10), move([0, 0, 6.5], box(44, 34, 3)));',parameters:{}},'Independent profile');
 const reference=mesh.evaluate(witness.state.document).bodies[0];
 expect(reference.volume).toBeCloseTo(goal,5);
 expect(reference.bounds).toEqual(bounds);
});

it('keeps a round through hole open when pulling a circular face',async()=>{
 const session=start(),body=session.add({kind:'cylinder',radius:12,height:10,segments:96},{name:'Blank'});
 const bore=session.add({kind:'cylinder',radius:4,height:12,segments:96},{name:'Bore'});
 session.combine('subtract',[body,bore]);
 session.update(session.state.document.roots[0],{name:'Ring'});
 const runner=createCommandRunner(session,{exact:host});
 expect((await runner.runAsync('offset-pull 3 "Ring" --face top --offset -2')).edited).toBe(true);
 // The new section's outer radius is 10 mm and its bore still has radius 4 mm.
 const goal=Math.PI*((12**2-4**2)*10+(10**2-4**2)*3);
 expect(measure(session,goal,6,.02).max[2]).toBeCloseTo(8,4);
});

it('offsets a face with both straight segments and circular corners',async()=>{
 const session=start(),runner=createCommandRunner(session,{exact:host});
 session.addCode({version:1,language:'brickwright-cad-script',
  source:'return extrudeProfile(10, offset2d(2, true, 48, rectangle2d(40, 30, true)));',parameters:{}},'Rounded plate');
 const before=exact.measure(session.state.document,session.state.document.roots).bodies[0].volume;
 expect((await runner.runAsync('offset-pull 2 "Rounded plate" --face top --offset -1')).edited).toBe(true);
 const insetArea=40*30+2*(40+30)+Math.PI;
 measure(session,before+2*insetArea,5,.02);
});

it('resolves formulas and refuses a collapsed offset without editing the model',async()=>{
 const session=start(),runner=createCommandRunner(session,{exact:host});
 session.add({kind:'box',size:[40,30,10]},{name:'Plate'});
 await runner.runAsync('param inset 3 mm');
 const before=session.serialize();
 await expect(runner.runAsync('offset-pull 4 "Plate" --face top --offset -16')).rejects.toThrow(/smaller inward offset/);
 expect(session.serialize()).toBe(before);
 const result=await runner.runAsync('offset-pull "2 mm" "Plate" --face top --offset "-inset"');
 expect(result.edited).toBe(true);
 expect(session.state.document.nodes[session.state.document.roots[0]]).toMatchObject({size:'2 mm',distance2:'-inset'});
 measure(session,12000+2*34*24);
 const id=session.state.document.roots[0];
 expect((await runner.runAsync('param inset 4 mm')).edited).toBe(true);
 expect(staleExactFeatures(session.state.document)).toContain(id);
 expect(()=>mesh.evaluate(session.state.document)).toThrow(/out of date/);
 expect((await runner.runAsync('recompute exact all')).edited).toBe(true);
 measure(session,12000+2*32*22);
});
