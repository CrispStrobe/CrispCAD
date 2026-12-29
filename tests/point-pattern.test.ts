// SPDX-License-Identifier: BSD-3-Clause
import {readFileSync} from 'node:fs';
import {beforeAll,expect,it,vi} from 'vitest';
import {
 bodyShapeKey,compileModelSource,createCadSession,createCommandRunner,describeFaceName,designGraph,faceLeafPlacement,
 generateModelSource,parseDocument,pointPatternSettings,POINT_PATTERN_DOCUMENT_VERSION,validateDocument,
} from '@brickwright/cad-core';
import type {CadSession,SketchDrawingProfile} from '@brickwright/cad-core';
import {createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import {createGeometryKernel} from '@brickwright/cad-geometry';

vi.setConfig({testTimeout:60_000});
let mesh:Awaited<ReturnType<typeof createGeometryKernel>>,exact:Awaited<ReturnType<typeof createExactBackend>>;
beforeAll(async()=>{
 mesh=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});
 exact=await createExactBackend();
},120_000);

const profile:SketchDrawingProfile={kind:'drawing',id:'layout',points:{a:[10,0],b:[30,12],c:[16,26]},curves:[]};
const start=()=>createCadSession(undefined,{kernels:[exactKernelIdentity]});
function agree(session:CadSession,id:string,volume:number){
 const doc=session.state.document,facets=mesh.evaluate(doc).bodies.find(body=>body.id===id)!,precise=exact.measure(doc,[id]).bodies[0];
 for(const side of ['min','max'] as const)precise.bounds[side].forEach((value,i)=>expect(value).toBeCloseTo(facets.bounds[side][i],5));
 expect(facets.volume).toBeCloseTo(volume,5);
 expect(precise.volume).toBeCloseTo(volume,5);
 return facets.bounds;
}

it('scripts a point-only layout, places the seed origin at its points and follows edits in both kernels',async()=>{
 const session=start(),runner=createCommandRunner(session);
 expect((await runner.runAsync('draw-sketch new "Layout" : point 10,0 30,12 16,26')).edited).toBe(true);
 const sketch=Object.values(session.state.document.sketches!)[0],seed=session.add({kind:'box',size:[4,6,8]},{name:'Pin',transform:{position:[70,80,5],rotation:[0,0,90],scale:[1,1,1]}}),before=session.serialize();
 const result=await runner.runAsync('pattern "Pin" points "Layout" 10,0 30,12 16,26');
 expect(result.output).toContain('at 3 points of Layout');
 const id=session.state.document.roots[0],doc=()=>session.state.document;
 expect(doc().version).toBe(POINT_PATTERN_DOCUMENT_VERSION);
 expect(doc().nodes[id]).toMatchObject({kind:'pattern',source:seed,pattern:{mode:'points',sketch:sketch.id}});
 expect(agree(session,id,576)).toEqual({min:[7,-2,-4],max:[33,28,4]});
 const shape=bodyShapeKey(doc(),id);
 expect((await runner.runAsync('draw-sketch "Layout" move-point 30,12 40,12')).edited).toBe(true);
 expect(agree(session,id,576).max).toEqual([43,28,4]);
 expect(bodyShapeKey(doc(),id)).not.toBe(shape);
 session.undo();
 expect(bodyShapeKey(doc(),id)).toBe(shape);
 session.undo();
 expect(session.serialize()).toBe(before);
 await runner.runAsync(result.invocation!);
 expect(doc().version).toBe(POINT_PATTERN_DOCUMENT_VERSION);
});

it('keeps face identity when other points are discarded or added and carries the sketch through copy and source',()=>{
 const session=start(),sketch=session.addSketch(profile,{name:'Layout'}),seed=session.add({kind:'box',size:[4,6,8]});
 const saved=pointPatternSettings(sketch,['a','b']),id=session.patternBody(seed,saved),doc=()=>session.state.document;
 const face=exact.faces(doc(),[id]).bodies[0].faces.find(f=>f.name?.startsWith(id+'#4097/')&&f.normal[2]>.99)?.name;
 expect(face).toBeDefined();
 expect(describeFaceName(doc(),face!)).toContain('point b');
 expect(faceLeafPlacement(doc(),id,face!).d).toEqual([30,12,0]);
 const change=pointPatternSettings(sketch,['b','c'],saved);
 expect(change.points).toEqual([null,'b','c']);
 session.editPattern(id,change);
 expect(exact.faces(doc(),[id]).bodies[0].faces.some(f=>f.name===face)).toBe(true);
 expect(faceLeafPlacement(doc(),id,face!).d).toEqual([30,12,0]);
 expect(designGraph(doc()).find(item=>item.id===id)?.dependencies).toContain('sketch:'+sketch);
 expect(parseDocument(session.serialize())).toEqual(doc());
 expect(compileModelSource(generateModelSource(doc()),doc()).nodes[id]).toEqual(doc().nodes[id]);
 const target=createCadSession();
 target.insert(session.fragment([id]),[5,0,0]);
 const copy=target.state.document.nodes[target.state.document.roots[0]];
 expect(copy.kind).toBe('pattern');
 if(copy.kind!=='pattern'||copy.pattern.mode!=='points')throw new Error('Expected point pattern');
 expect(copy.pattern.points).toEqual(change.points);
 expect(copy.pattern.sketch).not.toBe(sketch);
 expect(target.state.document.sketches?.[copy.pattern.sketch].profile).toMatchObject({points:profile.points});
 expect(agree(target,copy.id,384)).toEqual({min:[19,9,-4],max:[37,29,4]});
 const text=session.serialize();
 expect(()=>session.updateSketch(sketch,{profile:{...profile,points:{a:profile.points.a,c:profile.points.c}}})).toThrow(/Sketch point b is missing/);
 expect(()=>session.editPattern(id,{...change,points:['b','b']})).toThrow(/only once/);
 expect(()=>validateDocument({...doc(),version:115})).toThrow(/document version 116/);
 expect(session.serialize()).toBe(text);
});

it('follows a datum plane and resolves a flat face in the same commit',async()=>{
 const datumSession=start(),datum=datumSession.addDatumPlane({base:'XY',offset:15,angleZ:90});
 const layout=datumSession.addSketch(profile,{plane:{datum}}),seed=datumSession.add({kind:'box',size:[4,6,8]});
 const onDatum=datumSession.patternBody(seed,pointPatternSettings(layout,['a','b','c']));
 const bounds=agree(datumSession,onDatum,576);
 [-28,7,11].forEach((value,i)=>expect(bounds.min[i]).toBeCloseTo(value));
 [2,33,19].forEach((value,i)=>expect(bounds.max[i]).toBeCloseTo(value));

 const session=start(),runner=createCommandRunner(session,{exact:{run:async request=>runExactRequest(exact,request)}});
 const base=session.add({kind:'box',size:[100,80,20]},{name:'Base'});
 const face=exact.faces(session.state.document,[base]).bodies[0].faces.find(f=>f.surface==='plane'&&f.normal[2]>.99)!.name!;
 const sketch=session.addSketch(profile,{name:'Layout',plane:{face}});
 session.add({kind:'box',size:[4,6,8]},{name:'Pin'});
 const before=session.serialize();
 expect((await runner.runAsync('pattern "Pin" points "Layout" all')).edited).toBe(true);
 const id=session.state.document.roots.find(key=>session.state.document.nodes[key].kind==='pattern')!;
 expect(session.state.document.sketches?.[sketch].plane).toMatchObject({face,frame:{body:base}});
 expect(agree(session,id,576).min[2]).toBeCloseTo(6);
 session.update(base,{transform:{position:[30,15,25],rotation:[0,0,90],scale:[1,1,1]}});
 expect(agree(session,id,576).min[2]).toBeCloseTo(31);
 session.undo();
 expect(agree(session,id,576).min[2]).toBeCloseTo(6);
 session.undo();
 expect(session.serialize()).toBe(before);
});
