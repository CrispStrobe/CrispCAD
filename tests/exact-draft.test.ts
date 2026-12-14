// SPDX-License-Identifier: BSD-3-Clause
// Exact draft, chamfers with two legs, outward and closed shells, and faces chosen by name (document version 60):
// closed forms on the exact kernel, commands, persistence, copies, stale faces and the kernelCAD converter.
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,exactFeatureKey,generateModelSource,identityTransform,importKernelCADFile,parseDocument,serializeDocument,staleExactFeatures,validateDocument} from '@brickwright/cad-core';
import type {CadDocument,ExactCommandHost,ExactFeatureSettings,Vec3} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend,exactKernelIdentity,runExactRequest,EXACT_LIMITS_DESKTOP,EXACT_LIMITS_TOUCH} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

let exact:ExactBackend,host:ExactCommandHost,manifold:Awaited<ReturnType<typeof createGeometryKernel>>;
beforeAll(async()=>{
 [exact,manifold]=await Promise.all([createExactBackend(),createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')})]);
 host={run:async request=>runExactRequest(exact,request,0,{limits:EXACT_LIMITS_DESKTOP})};
},120_000);
const rel=(a:number,b:number)=>Math.abs(a-b)/Math.abs(b),tan=(degrees:number)=>Math.tan(degrees*Math.PI/180);
/** A × B × C block whose four sides lean in by `angle` from the bottom up. */
const tapered=(a:number,b:number,h:number,angle:number)=>{const g=tan(angle);return a*b*h-(a+b)*g*h*h+4*g*g*h**3/3;};
function blockSession(size:Vec3=[40,30,20]){
 const session=createCadSession(undefined,{kernels:[exactKernelIdentity]}),box=session.add({kind:'box',size},{name:'Block',transform:identityTransform()});
 return {session,box,run:(line:string)=>createCommandRunner(session,{exact:host}).runAsync(line)};
}
const volume=(doc:CadDocument,body=0)=>exact.measure(doc).bodies[body].volume;
const SIDES='--face front --face back --face left --face right';

describe('draft command',()=>{
 it('tilts the sides of a block to the exact prismatoid, as one Undo step, with STEP and a display mesh',async()=>{
  const {session,run}=blockSession(),before=session.state.document;
  const result=await run(`draft 3 Block ${SIDES}`);
  const doc=session.state.document,id=doc.roots[0],node=doc.nodes[id];
  expect(result.output).toMatch(/Exact draft/);
  expect(doc.version).toBe(60);
  expect(node).toMatchObject({kind:'exact-feature',operation:'draft',size:3,name:'Draft of Block',neutral:{faceNormal:[0,0,-1],outermost:true}});
  expect(rel(volume(doc),tapered(40,30,20,3))).toBeLessThan(1e-12);
  expect(volume(doc)).toBeCloseTo(22561.87898,5);
  const {min}=exact.measure(doc).bodies[0].bounds;[-20,-15,-10].forEach((v,i)=>expect(min[i]).toBeCloseTo(v,9));
  expect(rel(manifold.evaluate(doc).bodies[0].volume,tapered(40,30,20,3))).toBeLessThan(1e-6);
  expect(exact.exportStep(doc).step).toMatch(/^ISO-10303-21;/);
  expect(parseDocument(serializeDocument(doc))).toEqual(doc);
  session.undo();expect(session.state.document).toEqual(before);session.redo();expect(session.state.document).toBe(doc);
 },60_000);
 it('keeps the chosen face, widens with a negative angle, and records a line that runs again',async()=>{
  const {session,run}=blockSession();
  await run(`draft -4 Block --face +x --keep top`);
  // The top keeps its size and the right side leans out below it: the block grows by a wedge.
  expect(rel(volume(session.state.document),24000+30*20*20*tan(4)/2)).toBeLessThan(1e-12);
  const doc=session.state.document;expect(doc.nodes[doc.roots[0]]).toMatchObject({neutral:{faceNormal:[0,0,1]}});
  for(const line of ['draft 3','draft 0 Block --face +x','draft 95 Block --face +x','draft 3 Block --open +x','draft 3 Block --keep -z'])await expect(run(line),line).rejects.toThrow();
  // A face across the pull cannot be tilted about the bottom: the kernel refuses, and nothing changes.
  await expect(run(`draft 3 all --face top`)).rejects.toThrow();
  expect(session.state.document).toBe(doc);
 },60_000);
 it('chooses faces by name and follows them through a change of size; a face that is gone is named',async()=>{
  const {session,box,run}=blockSession();
  const faces=(await host.run({operation:'drawing',document:session.state.document,bodies:[]}) as {bodies:{faces:{name?:string|null;normal:readonly number[]}[]}[]}).bodies[0].faces;
  const right=faces.find(face=>face.normal[0]>.9)!.name!,bottom=faces.find(face=>face.normal[2]<-.9)!.name!;
  await run(`draft 5 Block --face ${right} --keep ${bottom}`);
  const id=session.state.document.roots[0];
  expect(session.state.document.nodes[id]).toMatchObject({faces:[{face:right}],neutral:{face:bottom}});
  expect(rel(volume(session.state.document),24000-30*400*tan(5)/2)).toBeLessThan(1e-12);
  // A wider block: the same side is tilted, the result has to be computed again.
  const wider=structuredClone(session.state.document) as any;wider.nodes[box].size=[50,30,20];
  expect(staleExactFeatures(validateDocument(wider))).toEqual([id]);
  expect(rel(volume(wider),30000-30*400*tan(5)/2)).toBeLessThan(1e-12);
  wider.nodes[id].faces=[{face:`${box}:f99`}];
  expect(()=>volume(validateDocument(wider))).toThrow(/Block face 100 no longer exists/);
 },60_000);
 it('copies a feature with its faces and its mesh',async()=>{
  const {session,box}=blockSession(),settings:ExactFeatureSettings={operation:'draft',size:3,faces:[{faceNormal:[1,0,0],outermost:true},{faceNormal:[0,1,0],outermost:true}],neutral:{faceNormal:[0,0,-1],outermost:true}};
  const faces=(await host.run({operation:'drawing',document:session.state.document,bodies:[]}) as {bodies:{faces:{name?:string|null;normal:readonly number[]}[]}[]}).bodies[0].faces,named=(axis:number,sign:number)=>({face:faces.find(f=>f.normal[axis]*sign>.9)!.name!});
  const trial=createCadSession(session.state.document),given={...settings,faces:[named(0,1),named(1,1)],neutral:named(2,-1)},[id]=trial.addExactFeatures([{source:box,settings:given}]);
  const {features}=exact.featureDisplays(trial.state.document,[id]);
  session.withKernel(exactKernelIdentity,()=>session.addExactFeatures([{source:box,id,settings:given,display:features[0].display}]));
  session.duplicate([id]);
  const doc=session.state.document,node=doc.nodes[doc.roots[1]];
  expect(node.kind==='exact-feature'&&node.faces!.every(f=>'face' in f&&f.face.startsWith(`${node.source}:`))).toBe(true);
  expect(staleExactFeatures(doc)).toEqual([]);
 },60_000);
});

describe('document version 60',()=>{
 it('is required by everything new, and older features keep theirs',async()=>{
  const {session,run}=blockSession();await run(`draft 3 Block ${SIDES}`);
  const doc=session.state.document,id=doc.roots[0],bad=(edit:(node:any,d:any)=>void)=>{const d=structuredClone(doc) as any;edit(d.nodes[id],d);delete d.nodes[id].display;return ()=>validateDocument(d);};
  expect(bad((_,d)=>{d.version=59;})).toThrow(/bad exact feature/);
  expect(bad(n=>{n.size=0;})).toThrow(/draft angle/);expect(bad(n=>{n.size=90;})).toThrow(/draft angle/);
  expect(bad(n=>{n.faces=[];})).toThrow(/faces to tilt/);expect(bad(n=>{n.faces=[{face:'nonsense'}];})).toThrow(/by its name/);
  expect(bad(n=>{n.faces=[n.faces[0],n.faces[0]];})).toThrow(/selected once/);
  expect(bad(n=>{n.neutral={origin:[0,0,0],normal:[0,0,0]};})).toThrow(/non-zero normal/);expect(bad(n=>{delete n.neutral;})).toThrow();
  expect(bad(n=>{n.edges='all';})).toThrow(/no edge selection/);expect(bad(n=>{n.openFaces=[];})).toThrow(/Only a shell/);expect(bad(n=>{n.distance2=2;})).toThrow(/Only a chamfer/);
  const shell=(settings:object,version:number)=>()=>{const d=structuredClone(doc) as any;d.version=version;const {display:_,faces:_f,neutral:_n,...rest}=d.nodes[id];d.nodes[id]={...rest,operation:'shell',size:2,...settings};return validateDocument(d);};
  const open=[{faceNormal:[0,0,1],outermost:true}];
  expect(shell({openFaces:open},41)).not.toThrow();expect(shell({openFaces:[]},59)).toThrow();expect(shell({openFaces:open,direction:'outward'},59)).toThrow();
  expect(shell({openFaces:[]},60)).not.toThrow();expect(shell({openFaces:open,direction:'inward'},60)).toThrow();
 },60_000);
 it('counts every setting in the display key, takes formulas, and drops the old settings on an edit',()=>{
  const {session}=blockSession();
  session.setParametric({version:1,parameters:{lean:{expression:'1 + 2',unit:'mm'}},bindings:[]} as never);
  const settings:ExactFeatureSettings={operation:'draft',size:'lean',faces:[{faceNormal:[1,0,0],outermost:true}],neutral:{origin:[0,0,-10],normal:[0,0,1]}};
  const [id]=session.addExactFeatures([{source:session.state.document.roots[0],settings}]),key=exactFeatureKey(session.state.document,id);
  expect(rel(volume(session.state.document),24000-30*400*tan(3)/2)).toBeLessThan(1e-12);
  expect(generateModelSource(session.state.document)).toContain('size: expr("lean")');
  session.editExactFeature(id,{...settings,neutral:{origin:[0,0,0],normal:[0,0,1]}});
  expect(exactFeatureKey(session.state.document,id)).not.toBe(key);
  session.editExactFeature(id,{operation:'fillet',size:1,edges:'all'});
  expect(session.state.document.nodes[id]).not.toHaveProperty('faces');expect(session.state.document.nodes[id]).not.toHaveProperty('neutral');
 });
});

describe('chamfers with two legs, outward and closed shells',()=>{
 it('bevels by two distances or an angle from the chosen face',async()=>{
  const {session,run}=blockSession([20,20,20]);
  await run('chamfer 2 Block --face top --distance2 5 --on top');
  // Four wedges of 2 (on top) by 5, less the mitred corners: 2·5·20·4/2 − 4·(2·2·5/3).
  expect(rel(volume(session.state.document),8000-400+4*2*2*5/3)).toBeLessThan(1e-9);
  expect(session.state.document.version).toBe(60);
  session.undo();await run('chamfer 2 Block --face top --angle 45 --on top');
  expect(rel(volume(session.state.document),8000-160+4*8/3)).toBeLessThan(1e-9);
  for(const line of ['chamfer 2 all --distance2 5','chamfer 2 all --on top','chamfer 2 all --distance2 5 --angle 30 --on top'])await expect(run(line),line).rejects.toThrow();
 },60_000);
 it('grows walls outward, and hollows without an opening',async()=>{
  const {session,run}=blockSession();
  await run('shell 2 Block --open top --outward');
  expect(session.state.document.nodes[session.state.document.roots[0]]).toMatchObject({direction:'outward'});
  const grown=exact.measure(session.state.document).bodies[0];
  expect(grown.bounds.min.map(v=>Math.round(v*1e6)/1e6)).toEqual([-22,-17,-12]);expect(grown.volume).toBeGreaterThan(44*34*22-24000-600);
  session.undo();await run('shell 2 Block --closed');
  expect(rel(volume(session.state.document),24000-36*26*16)).toBeLessThan(1e-9);
  await expect(run('shell 2 all --closed --open top')).rejects.toThrow();
 },60_000);
 it('refuses a draft on a body with too many faces for the device before the kernel runs',async()=>{
  const limited={...EXACT_LIMITS_TOUCH,maxShellFaces:5},{session}=blockSession();
  const trial=createCadSession(session.state.document);
  const [id]=trial.addExactFeatures([{source:session.state.document.roots[0],settings:{operation:'draft',size:3,faces:[{faceNormal:[1,0,0],outermost:true}],neutral:{faceNormal:[0,0,-1],outermost:true}}}]);
  await expect((async()=>runExactRequest(exact,{operation:'feature-display',document:trial.state.document,bodies:[id]},0,{limits:limited}))()).rejects.toThrow(/6 faces is too much/);
 });
});

describe('kernelCAD drafts',()=>{
 const read=async(script:string)=>{const {fragment}=await importKernelCADFile('part.kcad.ts',script,{},{ownWork:true},host);validateDocument(fragment);expect(staleExactFeatures(fragment)).toEqual([]);return fragment;};
 // Measured in kernelCAD itself (kernel lab 2214c81be, OpenCASCADE).
 it.each([
  ['a named neutral plane',"box(40, 30, 20).draft(10, { face: 'front', neutralPlane: 'top' })",25410.615845667722],
  ['several faces about the bottom',"box(40, 30, 20).draft(5, { face: ['front', 'back', 'left', 'right'], neutralPlane: 'bottom' })",tapered(40,30,20,5)],
  ['a derived plane and pull',"box(40, 30, 20).draft(5, { face: 'right' })",24000-30*400*tan(5)/2],
  ['a downward pull',"box(40, 30, 20).draft(2, { face: 'left', neutralPlane: 'top', pullDir: [0, 0, -1] })",24000-30*400*tan(2)/2],
 ])('%s',async(_name,shape,expected)=>{const doc=await read(`return ${shape};`);expect(doc.version).toBe(60);expect(rel(volume(doc),expected)).toBeLessThan(1e-9);},60_000);
 it('refuses by name what it cannot draft with certainty',async()=>{
  await expect(read("return cylinder(20, 10).draft(3, { face: { ofSurfaceType: 'CYLINDER' } });")).rejects.toThrow(/curved face/);
  await expect(read("return box(9, 9, 9).draft(3);")).rejects.toThrow(/without a face/);
  await expect(read("return box(9, 9, 9).draft(90, { face: 'front' });")).rejects.toThrow(/draft angle/);
  await expect(read("return box(9, 9, 9).draft(3, { face: 'wall' });")).rejects.toThrow(/wall/);
 },60_000);
});
