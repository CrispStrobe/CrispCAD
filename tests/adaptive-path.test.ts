// SPDX-License-Identifier: BSD-3-Clause
import {beforeAll,afterAll,it,expect} from 'vitest';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {unzlibSync} from 'fflate';
import {applyMotion,IDENTITY_MOTION} from '@brickwright/cad-core';
import {createGeometryKernel,type GeometryKernel} from '@brickwright/cad-geometry';
import {reviewAssembly,loadScript} from '../apps/cli/assembly-script.mjs';
import {engineering} from '../apps/cli/engineering.mjs';
import {planPath,reviewPath} from '../apps/cli/motion-path.mjs';
import {relativeChain,relativePose,segmentBounds} from '../apps/cli/path-bounds.mjs';

let kernel:GeometryKernel;
const dir=mkdtempSync(join(tmpdir(),'crispcad-intervals-'));
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});});
afterAll(()=>rmSync(dir,{recursive:true,force:true}));

const slide={steps:1,tracks:[{body:'slider',axis:[1,0,0],values:[0,10]}]};
const rig=(y=0)=>({
 format:'crispcad-assembly/1',paths:{cross:slide},
 parts:{slider:{shape:'box(1,1,1)'},stop:{shape:'box(1,1,1)',at:[3,y,0],static:true}},
});

it('catches a transient collision away from both endpoints and the midpoint, then replays its volume',async()=>{
 const src=join(dir,'slide.cadcode'),png=join(dir,'hit.png');
 writeFileSync(src,JSON.stringify(rig()));
 const args=['clearance',src,'--path','cross'];
 expect(await engineering(args)).toMatchObject({passed:true,continuous:false,samples:2});
 const r=await engineering([...args,'--adaptive']);
 expect(r).toMatchObject({passed:false,conclusive:true,continuous:false,issues:[
  {code:'motion-interference',a:'slider',b:'stop',refined:true,fraction:.25,values:[2.5]},
 ]});
 const render=['render',src,png,'--path','cross','--clash','slider,stop','--views','top','--size','80'];
 const frame=await engineering([...render,'--at','.25']);
 expect(frame.clash.volumeMm3).toBeCloseTo(r.issues[0].volumeMm3);
 expect(frame.clash.triangles).toBeUndefined();
 const bytes=readFileSync(png),pixels=unzlibSync(bytes.subarray(41,41+bytes.readUInt32BE(33)));
 const offset=40*321+1+40*4;
 expect([...pixels.subarray(offset,offset+4)]).toEqual([255,18,85,255]);
 await expect(engineering([...render,'--at','0'])).rejects.toMatchObject({code:'no-clash'});
 await expect(engineering([...render,'--at','.25','--section','1'])).rejects.toMatchObject({code:'clash-options'});
});

it('distinguishes a sub-threshold gap from overlap and proves separation without extra solids',()=>{
 const {doc,geometry}=reviewAssembly(kernel,rig(1.1));
 const clear=reviewPath(kernel,doc,geometry,slide,{adaptive:true,budget:0,gapMm:.05});
 expect(clear).toMatchObject({passed:true,continuous:true,conclusive:true,refinement:{probes:0,excluded:1}});
 const near=reviewPath(kernel,doc,geometry,slide,{adaptive:true,gapMm:.2});
 expect(near.issues).toMatchObject([{code:'motion-clearance',refined:true}]);
 expect(near.issues[0].gapMm).toBeCloseTo(.1,5);
});

it('fails closed at the work or travel limit and refuses malformed thresholds',()=>{
 const {doc,geometry}=reviewAssembly(kernel,rig());
 const run=(opts:object)=>reviewPath(kernel,doc,geometry,slide,{adaptive:true,...opts});
 expect(run({budget:0})).toMatchObject({passed:false,conclusive:false,continuous:false,
  issues:[{code:'path-unresolved',reason:'budget',from:0,to:1,a:'slider',b:'stop'}]});
 expect(run({tolerance:11}).issues).toMatchObject([{reason:'tolerance',travelMm:10}]);
 for(const opts of [{budget:-1},{budget:10001},{tolerance:0},{tolerance:Infinity},{adaptive:false,budget:4}]){
  expect(()=>run(opts)).toThrow('path-refinement');
 }
});

it('treats a full turn as a curved path and considers the signed screw advance',()=>{
 const {doc,geometry}=reviewAssembly(kernel,{parts:{
  rotor:{shape:'box(1,1,1)',at:[5,0,0]},stop:{shape:'box(1,1,1)',at:[0,5,2]},
 }});
 const run=(pitch:number)=>reviewPath(kernel,doc,geometry,{steps:1,
  tracks:[{body:'rotor',point:[0,0,0],axis:[0,0,1],values:[0,360],pitch}]},{adaptive:true});
 const hit=run(8);
 expect(hit.issues).toMatchObject([{code:'motion-interference',refined:true}]);
 expect(hit.issues[0].fraction).toBeCloseTo(.25,1);
 expect(run(-8)).toMatchObject({passed:true,continuous:true});
});

it('checks every segment including a reversal and preserves initial containment',()=>{
 const {doc,geometry}=reviewAssembly(kernel,rig());
 const track=slide.tracks[0];
 const r=reviewPath(kernel,doc,geometry,{steps:1,tracks:[{...track,values:[0,-2,8]}]},{adaptive:true});
 expect(r.issues).toMatchObject([{fraction:.75,values:[3]}]);
 const result=reviewAssembly(kernel,{parts:{slider:{shape:'box(1,1,1)'},stop:{shape:'box(5,5,5)'}}});
 const inside=reviewPath(kernel,result.doc,result.geometry,{steps:1,tracks:[{...track,values:[0,1]}]},{adaptive:true});
 expect(inside).toMatchObject({passed:false,continuous:false,issues:[{code:'motion-interference',firstSample:0}]});
});

it('bounds relative motion through a moving pivot, including the inverse chain',()=>{
 const {doc,geometry}=reviewAssembly(kernel,{parts:{
  base:{shape:'box(2,2,2)'},arm:{shape:'box(1,2,3)',at:[5,2,0]},tip:{shape:'box(2,1,1)',at:[9,0,0]},
 },joints:{yaw:{kind:'hinge',a:'base',b:'arm',at:[1,1,0],axis:[0,0,1]},
  extend:{kind:'slider',a:'arm',b:'tip',at:[5,0,0],axis:[1,0,0]}}});
 const plan=planPath(doc,geometry,{tracks:[{joint:'yaw',values:[-45,135]},{joint:'extend',values:[4,16]}]});
 for(const [a,b] of [['base','tip'],['tip','base'],['tip','arm']]){
  const body=geometry.bodies.find((v:{id:string})=>v.id===a);
  const chain=relativeChain(plan.links,a,b);
  const {acceleration,speed}=segmentBounds(chain,plan.tracks,0,body);
  if(b==='arm')expect(acceleration).toBe(0);
  const point=[...body.positions.slice(0,3)];
  const relative=(t:number)=>applyMotion(relativePose(chain,plan.valuesAt(t)),point);
  const start=relative(0),end=relative(1);
  for(let i=1;i<=16;i++){
   const t=i/16,local=relative(t);
   const {motion}=plan.pose(t);
   const world=applyMotion(motion.get(a)??IDENTITY_MOTION,point);
   const replay=applyMotion(motion.get(b)??IDENTITY_MOTION,local);
   for(let j=0;j<3;j++)expect(replay[j]).toBeCloseTo(world[j],8);
   expect(Math.hypot(...local.map((x,k)=>x-start[k]))).toBeLessThanOrEqual(t*speed+1e-8);
   const error=Math.hypot(...local.map((x,k)=>x-(1-t)*start[k]-t*end[k]));
   expect(error).toBeLessThanOrEqual(acceleration/8+1e-8);
  }
 }
});

it('finds the missed pallet strike on the original nine intervals and clears the coordinated index',async()=>{
 const spec=await loadScript('examples/engineering/clock.cadcode');
 const {doc,geometry}=reviewAssembly(kernel,spec);
 const locked=JSON.parse(readFileSync('examples/engineering/failures/locked.json','utf8'));
 const r=reviewPath(kernel,doc,geometry,locked,{adaptive:true});
 expect(r).toMatchObject({samples:10,issues:[{code:'motion-interference',a:'escape',b:'anchor',refined:true}]});
 expect(r.issues[0].volumeMm3).toBeGreaterThan(.001);
 expect(reviewPath(kernel,doc,geometry,spec.paths.index,{adaptive:true,steps:2})).toMatchObject({passed:true,continuous:true});
},90000);
