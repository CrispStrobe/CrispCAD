// SPDX-License-Identifier: BSD-3-Clause
// No exact result is used that the mesh kernel contradicts. The elbow below is a real fault of exact kernel 0.1.14: a
// closed, "valid" body that is 10 % too small. Other faults are put in on purpose, one per place a result can leave.
import {beforeAll,describe,expect,it,vi} from 'vitest';
vi.setConfig({testTimeout:120_000});
import {createCadSession,createCommandRunner,identityTransform} from '@brickwright/cad-core';
import type {CadDocument,CodeProgram,ExactCommandRequest} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend,createExactBackendFromKernel,exactKernelIdentity,guardKernel,runExactRequest} from '@brickwright/cad-exact';
import type {CrossCheck,ExactBackend,ExactKernel,ExactSolid} from '@brickwright/cad-exact';

let exact:ExactBackend,mesh:GeometryKernel,checks:CrossCheck[]=[];
beforeAll(async()=>{
 mesh=await createGeometryKernel();exact=await createExactBackend({mesh});guardKernel(exact.kernel,mesh,check=>checks.push(check));
},120_000);
const program=(source:string):CodeProgram=>({version:1,language:'brickwright-cad-script',parameters:{},source});
const script=(source:string,name='Dome')=>{const s=createCadSession();s.addCode(program(source),name);return s.state.document;};
const elbow=`let neck = axisRotate([1, 0, 0], 90, cylinder(66, 205));
let pipe = axisRotate([0, 1, 0], 90, cylinder(66, 65));
let flange = axisRotate([0, 1, 0], 90, cylinder(84, 14));
return union(move([-95, 315, 12.5], cylinder(205, 165)), move([0, 102.5, 0], neck), sphere(66), move([32.5, 0, 0], pipe), move([58, 0, 0], flange));`;

describe('a wrong exact result is refused by name',()=>{
 it('stops the STEP export of the elbow the kernel builds 10 % too small',()=>{
  const doc=script(elbow);
  expect(()=>exact.exportStep(doc)).toThrow(/“Dome” is 10 % smaller than the model\. STEP export was stopped; nothing was written\. Change the order/);
  expect(()=>exact.measure(doc)).toThrow(/10 % smaller .*nothing was changed/);
  // The mesh kernel's volume, against 24,572,474 mm³ from finer circles.
  expect(checks.at(-1)!.meshVolume/24_572_474).toBeCloseTo(1,2);
  const drawing=exact.drawing(doc);expect(drawing.bodies).toEqual([]);expect(drawing.failures[0].message).toMatch(/10 % smaller/);
 });
 // `broken`: the same kernel, but `key` gives something else.
 const broken=(change:(k:ExactKernel)=>Partial<ExactKernel>)=>{
  const changed=change(exact.kernel);
  return createExactBackendFromKernel(new Proxy(exact.kernel,{get:(target,key)=>{const value=key in changed?changed[key as keyof ExactKernel]:Reflect.get(target,key,target);return typeof value==='function'?(value as (...a:unknown[])=>unknown).bind(target):value;}}) as ExactKernel,mesh);
 };
 const plate=()=>{const s=createCadSession(),id=s.add({kind:'box',size:[60,40,10]},{});const doc=structuredClone(s.state.document) as CadDocument;doc.nodes[id].name='Plate';doc.nodes[id].transform=identityTransform();return doc;};
 const ask=(backend:ExactBackend,operation:ExactCommandRequest['operation'],document:CadDocument)=>runExactRequest(backend,{operation,document,bodies:[...document.roots],section:{axis:0,positions:[1]}} as ExactCommandRequest);
 it.each(['measure','export-step','edges','faces','drawing','section'] as const)('%s: a body 1 % too large, too long, or in two pieces',operation=>{
  const doc=plate(),said=(backend:ExactBackend)=>{try{const r=ask(backend,operation,doc) as {failures?:{message:string}[]};return r.failures?.[0]?.message??'used';}catch(error){return (error as Error).message;}};
  expect(said(createExactBackendFromKernel(exact.kernel,mesh))).toBe('used');
  expect(said(broken(k=>({box:size=>k.box([size[0],size[1],size[2]*1.01])})))).toMatch(/“Plate” is 1.0 % larger/);
  expect(said(broken(k=>({box:size=>k.box([size[0]+.1,size[1]/(1+.1/size[0]),size[2]])})))).toMatch(/“Plate” reaches 0\.05.* mm further or less far/);
  expect(said(broken(k=>({box:size=>{const half=k.box([size[0]/2,size[1],size[2]]);return k.union(k.translate(half,[-size[0]/4-.00001,0,0]),k.translate(half,[size[0]/4+.00001,0,0]));}})))).toMatch(/“Plate” has 2 separate solids, the model has 1/);
 });
 it('a fillet on a wrong source, and a fillet that destroys the body',async()=>{
  const s=createCadSession(plate(),{kernels:[exactKernelIdentity]}),id=s.state.document.roots[0],request=(document:CadDocument)=>({operation:'feature-display',document,bodies:[]}) as unknown as ExactCommandRequest;
  const good={run:async(r:ExactCommandRequest)=>runExactRequest(exact,r)};
  await createCommandRunner(s,{exact:good}).runAsync('fillet 2 Plate edges 1');
  const doc=structuredClone(s.state.document),feature=doc.roots.find(root=>root!==id)!;delete (doc.nodes[feature] as {display?:unknown}).display;
  expect(()=>runExactRequest(broken(k=>({box:size=>k.box([size[0],size[1],size[2]*.97])})),request(doc))).toThrow(/“Plate” is 3\.0 % smaller/);
  expect(()=>runExactRequest(broken(k=>({fillet:()=>k.box([60,40,8])})),request(doc))).toThrow(/has 19200.* mm³\. From 24000.* mm³ this step can make/);
  expect(()=>runExactRequest(broken(k=>({fillet:()=>k.translate(k.box([60,40,10]),[0,0,1])})),request(doc))).toThrow(/reaches 1.* mm further than this step can/);
 });
 it('an imported body whose volume is not the one its surface encloses',()=>{
  const step=new TextEncoder().encode(exact.exportStep(script('return subtract(box(30, 20, 10), cylinder(4, 30));','Bracket')).step);
  expect(exact.importStep(step,'bracket.step').bodies).toHaveLength(1);
  const wrong=broken(k=>({volume:solid=>k.volume(solid)*1.01}));
  expect(()=>wrong.importStep(step,'bracket.step')).toThrow(/Bracket: the kernel gives it 5552\.\d+ mm³, but its surface encloses 549\d\.\d+ mm³.*It was not imported/);
 });
 it('a preview that only changes the fillet does not build its source a second time',async()=>{
  const s=createCadSession(plate(),{kernels:[exactKernelIdentity]}),id=s.state.document.roots[0];let built=0;
  const backend=createExactBackendFromKernel(exact.kernel,{witness:(...a)=>{built++;return mesh.witness(...a);}}),host={run:async(r:ExactCommandRequest)=>runExactRequest(backend,r)};
  await createCommandRunner(s,{exact:host}).runAsync('fillet 2 Plate edges 1');expect(built).toBe(1);
  const doc=s.state.document,feature=doc.roots.find(root=>root!==id)!;
  for(const size of [1,1.5,3])backend.featureDisplays({...doc,nodes:{...doc.nodes,[feature]:{...doc.nodes[feature],size}}} as CadDocument,[feature]);
  expect(built).toBe(1);
  backend.featureDisplays({...doc,nodes:{...doc.nodes,[id]:{...doc.nodes[id],size:[60,40,12]}}} as CadDocument,[feature]);expect(built).toBe(2);
 });
 it('an exact volume that does not fit the body it was measured on (rounded corners that are not square)',async()=>{
  const round=async(source:string,radius=2)=>{const s=createCadSession(script(source,'Wedge'),{kernels:[exactKernelIdentity]});await createCommandRunner(s,{exact:{run:async r=>runExactRequest(exact,r)}}).runAsync(`fillet ${radius} Wedge`);return s.state.document;};
  // The kernel integrates these corners a little wrong (4468.931; four balls at the inner corners give 4469.285). Larger
  // radii, where it is wrong by up to 0.24 %, are refused as features: their surface does not close.
  const wedge='return polyhedron([[0,0,0],[30,0,0],[0,30,0],[0,0,30]],[[0,2,1],[0,1,3],[1,2,3],[2,0,3]]);';
  expect(exact.measure(await round(wedge,.5)).bodies[0].volume/4469.2852).toBeCloseTo(1,3);
  await expect(round(wedge,2)).rejects.toThrow(/not a closed surface|not a valid closed solid/);
  const block=await round('return box(30,20,10);');expect(exact.measure(block).bodies[0].volume).toBeCloseTo(26*16*6+4*(26*16+16*6+26*6)+4*Math.PI*(26+16+6)+32/3*Math.PI,5);
  const wrong=broken(k=>({volume:solid=>k.volume(solid)*(k.topology(solid).faces.length===26?1.002:1)}));
  expect(()=>wrong.measure(block)).toThrow(/exact volume of .* does not fit its own surface.*No exact measure is given/);
 });
 it('a join smaller than its largest part, larger than all of them, or a cut that takes more than its tools',()=>{
  const doc=script('return subtract(union(box(20, 20, 20), move([5, 0, 0], box(20, 10, 10))), cylinder(2, 40));','Block');
  const small=broken(k=>({union:()=>k.box([10,10,10])})),large=broken(k=>({union:()=>k.box([30,30,30])})),cut=broken(k=>({subtract:()=>k.box([10,10,10])}));
  expect(()=>small.measure(doc)).toThrow(/joined 2 parts into a body of 1000\.00 mm³, less than the largest of them \(8000\.00 mm³\)/);
  expect(()=>large.measure(doc)).toThrow(/more than all of them together \(10000\.0 mm³\)/);
  expect(()=>cut.measure(doc)).toThrow(/cut a body of .* down to 1000\.00 mm³/);
 });
});

describe('no false alarms, and tight limits',()=>{
 const round:[string,string][]=[
  ['a cylinder','return cylinder(10, 30);'],['a coarse sphere','return sphere(40, 16);'],['a turned ring','return revolve(move2d(30, 0, circle2d(4, 24)), 250, 48);'],
  ['a cone with a bore','return subtract(frustum(20, 8, 40), cylinder(3, 60));'],['a rounded plate','return extrudeProfile(5, offset2d(6, true, 48, rectangle2d(40, 20, true)));'],
  ['crossing pipes','return union(cylinder(8, 60), axisRotate([1, 0, 0], 90, cylinder(8, 60)));'],['separate balls','return repeat(5, [30, 0, 0], sphere(10));'],
  ['a thin ring','return subtract(cylinder(50, 2), cylinder(49.9, 4));'],['a ball scaled into an egg','return scale([1, 2, 3], sphere(10));'],
 ];
 it.each(round)('%s',(_name,source)=>{
  checks=[];guardKernel(exact.kernel,mesh,check=>checks.push(check));exact.measure(script(source));const [check]=checks;
  expect(check.fault).toBeUndefined();expect(Math.abs(check.volume-check.meshVolume)).toBeLessThanOrEqual(check.volumeLimit);
  // What could hide: less than a thousandth, or for the thin ring (walls of 0.1 mm) less than 6 %.
  expect(check.volumeLimit/check.meshVolume).toBeLessThan(/49\.9/.test(source)?.01:/16/.test(source)?6e-3:2e-3);
 });
});

describe('bodies of the catalog that taught something',()=>{
 it('a valance of three scallops that touch in single points: the kernel drops the middle one',()=>{
  const arc=(at:number)=>[[153.073373,0],[132.56543,-55],[76.536686,-95.262794],[0,-110],[-76.536686,-95.262794],[-132.56543,-55],[-153.073373,0]].map(([x,y])=>[x+at,y]),points=[306.146746,0,-306.146746].flatMap(arc);
  const doc=script(`return extrudeProfile(8, polygon2d(${JSON.stringify(points)}, [[0,1,2,3,4,5,6],[7,8,9,10,11,12,13],[14,15,16,17,18,19,20]]));`,'Valance');
  expect(()=>exact.exportStep(doc)).toThrow(/Valance/);
 });
 it('a block with an arc that meets its side at 8 degrees is right, although its mesh is 0.1 mm higher',()=>{
  const doc=script('return subtract(move([0, 0, 345], box(200, 1000, 630)), move([-120, 0, 660], axisRotate([0, 1, 0], 90, move([0, 0, 120], cylinder(505, 240)))));');
  expect(exact.measure(doc).bodies[0].bounds.max[2]).toBeCloseTo(660-Math.sqrt(505**2-500**2),6);
 });
 it('a stretched ball, turned: the measured box holds the whole body',()=>{
  const {bounds}=exact.measure(script('return axisRotate([0, 0, 1], 80, scale([1.7, 1, 1], sphere(9, 48)));')).bodies[0],a=80*Math.PI/180,y=Math.hypot(15.3*Math.sin(a),9*Math.cos(a));
  expect(bounds.max[1]).toBeCloseTo(y,2);expect(bounds.min[1]).toBeCloseTo(-y,2);
 });
});

describe('faults of exact kernels 0.1.14 and 0.1.15 (USD BRep 1.0.2 has them too), kept to see a new kernel repair them',()=>{
 const r=66,along=(radius:number,length:number,axis:'x'|'y',at:[number,number,number])=>{const k=exact.kernel;return k.translate(k.rotate(k.cylinder(radius,length),axis==='x'?[0,1,0]:[1,0,0],90),at);};
 const parts=()=>({neck:along(r,205,'y',[0,102.5,0]),ball:exact.kernel.sphere(r),stub:along(r,65,'x',[32.5,0,0]),flange:along(84,14,'x',[58,0,0]),body:exact.kernel.translate(exact.kernel.cylinder(205,165),[-95,315,12.5])});
 const volume=(build:(p:ReturnType<typeof parts>)=>ExactSolid)=>exact.kernel.scope(()=>exact.kernel.volume(build(parts())));
 it('without the ball the same join is right',()=>{expect(volume(p=>exact.kernel.union(p.body,p.neck,p.stub,p.flange))/24_273_674).toBeCloseTo(1,6);});
 it.fails('a pipe that ends in a ball of its own radius',()=>{expect(volume(p=>exact.kernel.union(p.neck,p.ball))/(Math.PI*r*r*205+2/3*Math.PI*r**3)).toBeCloseTo(1,6);});
 it.fails('two pipes and the ball in their corner',()=>{expect(volume(p=>exact.kernel.union(p.neck,p.ball,p.stub))/3_613_310).toBeCloseTo(1,2);});
 it.fails('the elbow with flange on a body',()=>{expect(volume(p=>exact.kernel.union(p.body,p.neck,p.ball,p.stub,p.flange))/24_572_474).toBeCloseTo(1,2);});
 const half=(gap:number)=>{const k=exact.kernel,p=k.profile;return k.scope(()=>k.volume(k.revolve(p.intersect(p.circle(6),p.translate(p.rectangle(20,40,true),[10+gap,0])),90)))/(Math.PI*6**3/3);};
 it('a half circle that touches its axis turns into a quarter ball',()=>{expect(half(0)).toBeCloseTo(1,9);});
 it.fails('a half circle that misses its axis by 0.00001 mm',()=>{expect(half(1e-5)).toBeCloseTo(1,4);});
});
