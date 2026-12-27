// SPDX-License-Identifier: BSD-3-Clause
import {beforeAll,afterAll,it,expect} from 'vitest';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createGeometryKernel,type GeometryKernel} from '@brickwright/cad-geometry';
import {mechanismPose,planMechanism} from '@brickwright/cad-core';
import {reviewAssembly,loadScript} from '../apps/cli/assembly-script.mjs';
import {engineering} from '../apps/cli/engineering.mjs';
import {planPath,reviewPath} from '../apps/cli/motion-path.mjs';

let kernel:GeometryKernel;
const dir=mkdtempSync(join(tmpdir(),'crispcad-path-'));
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});});
afterAll(()=>rmSync(dir,{recursive:true,force:true}));

const rig={
 format:'crispcad-assembly/1',
 parts:{stop:{shape:'box(1,3,3)',static:true,at:[5,0,0]},block:{shape:'box(1,2,2)'}},
 joints:{slide:{kind:'slider',a:'stop',b:'block',at:[0,0,0],axis:[1,0,0],limits:[0,10]}},
 paths:{cross:{steps:4,tracks:[{joint:'slide',values:[0,10,0]}]}},
};

it('finds transient collisions on both strokes and renders the worst pose from a bound sidecar',async()=>{
 const src=join(dir,'slide.cadcode'),project=join(dir,'slide.bcad'),png=join(dir,'pose.png');
 writeFileSync(src,JSON.stringify(rig));
 expect(await engineering(['build',src,project])).toMatchObject({passed:true});
 const r=await engineering(['clearance',project,'--path','cross']);
 expect(r).toMatchObject({passed:false,samples:9,pairs:1,continuous:false,units:['mm'],
  issues:[{code:'motion-interference',a:'stop',b:'block',samples:2,firstSample:2,lastSample:6,fraction:.25,values:[5]}]});
 const image=await engineering(['render',project,png,'--path','cross','--at',String(r.issues[0].fraction),'--size','64']);
 expect(image.values).toEqual(r.issues[0].values);
 expect(readFileSync(png).toString('ascii',1,4)).toBe('PNG');
 const sidecar=project+'.review.json';
 writeFileSync(sidecar,JSON.stringify({...JSON.parse(readFileSync(sidecar,'utf8')),digest:'stale'}));
 await expect(engineering(['render',project,png,'--path','cross','--at','.25'])).rejects.toMatchObject({code:'stale-review'});
});

it('includes every change of direction in animation even with uneven segment lengths',async()=>{
 const src=join(dir,'return.cadcode'),out=join(dir,'frames');
 writeFileSync(src,JSON.stringify(rig));
 const result=await engineering(['animate',src,out,'--path','cross','--frames','4','--size','64']);
 expect(result).toMatchObject({unit:'fraction',images:[{values:[0]},{values:[5]},{values:[10]},{values:[0]}]});
 expect(readFileSync(join(out,'motion.png')).includes(Buffer.from('acTL'))).toBe(true);
 await expect(engineering(['animate',src,out,'--path','cross','--frames','2'])).rejects.toMatchObject({code:'path-frames'});
});

it('reports near misses, accepts an external path and refuses conflicting flags',async()=>{
 const src=join(dir,'near.cadcode'),file=join(dir,'near.json');
 writeFileSync(src,JSON.stringify(rig));
 writeFileSync(file,JSON.stringify({tracks:[{body:'block',axis:[5,0,0],values:[0,3.9]}]}));
 const r=await engineering(['clearance',src,'--path',file,'--steps','2','--clearance','.2']);
 expect(r).toMatchObject({samples:3,issues:[{code:'motion-clearance',sample:2,values:[3.9]}]});
 expect(r.issues[0].gapMm).toBeCloseTo(.1,5);
 for(const args of [['--joint','slide'],['--scenario','run'],['--sweep-all']]){
  await expect(engineering(['clearance',src,'--path',file,...args])).rejects.toMatchObject({code:'unexpected-option'});
 }
 await expect(engineering(['render',src,'--path','cross','--at','2'])).rejects.toMatchObject({code:'path-fraction'});
 await expect(engineering(['clearance',src,'--path','unknown'])).rejects.toMatchObject({code:'unknown-path'});
});

it('applies signed lead around an offset axis and keeps a second body still until its turn',()=>{
 const {doc,geometry}=reviewAssembly(kernel,rig);
 const {pose}=planPath(doc,geometry,{tracks:[
  {body:'block',point:[2,0,0],axis:[0,0,3],values:[0,360,360],pitch:-2},
  {body:'stop',axis:[0,0,1],values:[0,0,8]},
 ]});
 const half=pose(.25);
 expect(half.motion.get('block')[3]).toBeCloseTo(4);
 expect(half.motion.get('block')[11]).toBeCloseTo(-1);
 expect(half.motion.get('stop')[11]).toBe(0);
 expect(pose(.75).motion.get('stop')[11]).toBe(4);
 expect(pose(1).motion.get('block')[11]).toBe(-2);
});

it('turns the pinion in the cage frame independently of track order',async()=>{
 const spec=await loadScript('examples/engineering/differential.cadcode');
 const {doc,geometry}=reviewAssembly(kernel,spec);
 const path={tracks:[{joint:'carrier',values:[0,90]},{joint:'spinbottom',values:[0,18]}]};
 const pose=planPath(doc,geometry,path).pose(1);
 expect(pose.motion.get('pinion')[9]).toBeCloseTo(Math.sin(-Math.PI/10));
 expect(pose.motion.get('pinion')[0]).toBeCloseTo(0);
 expect(planPath(doc,geometry,{tracks:path.tracks.reverse()}).pose(1).motion).toEqual(pose.motion);
});

it('preserves coupled planetary transforms and rejects redundant commands',async()=>{
 const spec=await loadScript('examples/engineering/planetary.cadcode');
 const {doc,geometry}=reviewAssembly(kernel,spec);
 const track={joint:'input',values:[0,20]};
 const pose=planPath(doc,geometry,{tracks:[track]}).pose(1);
 expect(pose.motion).toEqual(mechanismPose(doc,planMechanism(doc,'input'),20));
 expect(()=>planPath(doc,geometry,{tracks:[track,{...track,joint:'output'}]})).toThrow('path-overlap');
});

it('rejects invalid axes, ambiguous motion, misaligned keys, excessive work and overtravel',()=>{
 const {doc,geometry}=reviewAssembly(kernel,rig);
 const body={body:'block',axis:[1,0,0],values:[0,10,0]};
 for(const tracks of [[{...body,axis:[0,0,0]}],[{...body,pitch:1}],[body,rig.paths.cross.tracks[0]],
  [body,{...body,body:'stop',values:[0,5]}],[{...body,typo:true}],[{...body,body:'missing'}]]){
  expect(()=>planPath(doc,geometry,{tracks})).toThrow(/path-/);
 }
 expect(()=>planPath(doc,geometry,{tracks:[{joint:'slide',values:[4,11,0]}]})).toThrow('joint-limits');
 expect(()=>reviewPath(kernel,doc,geometry,rig.paths.cross,{steps:12000})).toThrow('path-clearance-budget');
});

it('distinguishes thread hands at matching axial positions between half turns',async()=>{
 const spec=await loadScript('examples/engineering/lens.cadcode');
 const {doc,geometry}=reviewAssembly(kernel,spec);
 const track=spec.paths.remove.tracks[0];
 const right={steps:2,tracks:[{...track,values:[0,180]}]};
 const left={steps:2,tracks:[{...track,pitch:-2,values:[0,-180]}]};
 expect(reviewPath(kernel,doc,geometry,right).passed).toBe(true);
 expect(reviewPath(kernel,doc,geometry,left).issues).toMatchObject([
  {code:'motion-interference',a:'barrel',b:'retainer',sample:1,values:[-90]},
 ]);
});

it('catches the rigid latch before the lid reaches the assembled pose',async()=>{
 const spec=await loadScript('examples/engineering/enclosure.cadcode');
 const {doc,geometry}=reviewAssembly(kernel,spec,{latch:'1'});
 const r=reviewPath(kernel,doc,geometry,spec.paths.install);
 expect(r.issues).toMatchObject([{code:'motion-interference',a:'tray',b:'lid'}]);
 expect(r.issues[0].firstSample).toBeGreaterThan(0);
 expect(r.issues[0].lastSample).toBeLessThan(12);
});

it('replays the clock tooth that clips the stationary pallet, then clears it with the anchor drive',async()=>{
 const spec=await loadScript('examples/engineering/clock.cadcode');
 const {doc,geometry}=reviewAssembly(kernel,spec);
 const path=spec.paths.index;
 const {values}=planPath(doc,geometry,path).pose(17/29);
 const tracks=path.tracks.map((track:{joint:string},i:number)=>({joint:track.joint,values:[0,values[i]]}));
 expect(reviewPath(kernel,doc,geometry,{steps:1,tracks:tracks.slice(0,1)}).issues).toMatchObject([
  {code:'motion-interference',a:'escape',b:'anchor',sample:1},
 ]);
 expect(reviewPath(kernel,doc,geometry,{steps:1,tracks,gapMm:.02}).passed).toBe(true);
});
