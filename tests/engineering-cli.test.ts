// SPDX-License-Identifier: BSD-3-Clause
import {beforeAll,afterAll,it,expect} from 'vitest';
import {mkdtempSync,readFileSync,rmSync,writeFileSync,symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {unzipSync,strFromU8} from 'fflate';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {loadScript,reviewAssembly,compileAssembly,expander} from '../apps/cli/assembly-script.mjs';
import {manufacture,kit} from '../apps/cli/manufacture.mjs';
import {engineering} from '../apps/cli/engineering.mjs';
import {hardware} from '../apps/cli/library.mjs';
import {simulate} from '../apps/cli/scenarios.mjs';

let kernel:GeometryKernel;
const dir=mkdtempSync(join(tmpdir(),'crispcad-cli-'));
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});});
afterAll(()=>rmSync(dir,{recursive:true,force:true}));
it('expands each standard hardware function into printable geometry or a cutting tool',()=>{
 const args=['10,4,2','4,20','4,20,7,4','4,0.7,10,7,4','7,4,3','5,3,6','22,8,7','22,8,7','22,8,7,8',
  '1.5,18,6,6,0.2','1.5,54,6,4,0.2','20,4,9,1','9,4,16,24,3','16,5,8,23','6,32,4,5','2,2,12,16,3,4'];
 expect(Object.keys(hardware)).toHaveLength(args.length);
 const parts=Object.fromEntries(Object.keys(hardware).map((sig,i)=>{
  const name=sig.split('(')[0];return [name,{shape:'@'+name+'('+args[i]+')',at:[i*110,0,0]}];
 }));
 const model=reviewAssembly(kernel,{parts,allowMultiple:['bearingBalls','boltCircle','mountGrid']});
 expect(model.issues).toEqual([]);
 expect(model.geometry.bodies).toHaveLength(args.length);
});
it('bounds recursive modules, confines symlinks, preserves comments and rejects invalid parameters',async()=>{
 expect(()=>expander([{'loop(x)':'@loop($x)'}])('@loop(1)')).toThrow('function-call');
 expect(expander([])('// @unknown()')).toBe('// @unknown()');
 expect(()=>compileAssembly({parts:{p:{shape:'box(1,2,3)'}}},{foo:'10'})).toThrow('unknown-parameter');
 const file=join(dir,'bad.cadcode');
 symlinkSync(join(process.cwd(),'examples/engineering/drivetrain.cadlib'),join(dir,'alias.cadlib'));
 writeFileSync(file,JSON.stringify({format:'crispcad-assembly/1',use:['alias.cadlib']}));
 await expect(loadScript(file)).rejects.toThrow('module-path');
});
it('builds a parameterized assembly with a rotated frame and carries editable scripts into the saved file',async()=>{
 const src=join(dir,'arm.cadcode'),out=join(dir,'arm.bcad');
 writeFileSync(src,JSON.stringify({format:'crispcad-assembly/1',parameters:{d:6},
  parts:{base:{shape:'box(d,d,4)',rotation:[0,0,90],frames:{p:{point:['d',0,0],axis:[1,0,0]}}},
   rotor:{shape:'@shaft(d,9)',at:'base.p'}},
  joints:{turn:{kind:'hinge',a:'base',b:'rotor',at:'base.p',limits:[-60,60]}},
  assert:[{expression:'d>3'}],checks:{checkConnected:true}}));
 const a=await engineering(['build',src,out,'--set','d=10']);
 expect(a).toMatchObject({passed:true,parameters:{d:10},joints:['turn']});
 const doc=JSON.parse(readFileSync(out,'utf8'));
 expect(doc.nodes.rotor.transform.position[1]).toBeCloseTo(10);
 expect(doc.nodes.rotor.program.source).toContain('cylinder');
 await expect(engineering(['build',src,out])).rejects.toMatchObject({code:'EEXIST'});
 const v=await engineering(['variants',src,'--vary','d=2,10']);
 expect(v).toMatchObject({passed:false,results:[{passed:false,issues:[{code:'assert-expression'}]},{passed:true}]});
 const images=await engineering(['animate',out,join(dir,'frames'),'--frames','3','--range=-5,5','--joint','turn','--size','80']);
 expect(images).toMatchObject({images:[{value:-5},{value:0},{value:5}]});
 const side=out+'.review.json';
 writeFileSync(side,JSON.stringify({digest:'stale'}));
 await expect(engineering(['validate',out])).rejects.toThrow('stale-review');
 await expect(engineering(['render',out,join(dir,'out.png'),'--studio','--size','64'])).resolves.toMatchObject({passed:true});
});
it('recognizes sealed cavities, checks actual bores and packs a second plate with a read-only booklet',()=>{
 const {doc,geometry,issues}=reviewAssembly(kernel,{parts:{
  caseA:{shape:'subtract(box(120,120,120),box(116,116,116))'},
  caseB:{shape:'subtract(box(120,120,120),cylinder(3,130,48))',at:[140,0,0]}},assert:[{connected:'caseA'}]});
 expect(issues).toEqual([]);
 const test={body:'caseB',point:[140,0,61],axis:[0,0,-1],depth:12,minDiameter:5.8,maxDiameter:6.2};
 const before=JSON.stringify(doc),r=manufacture(kernel,doc,geometry,{checks:[test]});
 expect(r.report.gauges[0].passed).toBe(true);
 expect(r.report.issues).toContainEqual(expect.objectContaining({code:'cavity',body:'caseA'}));
 expect(r.plates.length).toBe(2);
 const entries=unzipSync(kit(doc,geometry,r,{}));
 expect(strFromU8(entries['assembly.pdf'].slice(0,4))).toBe('%PDF');
 expect(entries['plate-2.stl'].length).toBeGreaterThan(100);
 expect(JSON.stringify(doc)).toEqual(before);
 expect(manufacture(kernel,doc,geometry,{checks:[{...test,minDiameter:6.1}]}).report.passed).toBe(false);
});
it('uses native smooth contact only for solid rollers and rechecks cached hulls in another world',async()=>{
 const {doc,geometry}=reviewAssembly(kernel,{parts:{
  shaft:{shape:'@shaft(10,8)',rotation:[0,90,0]},ring:{shape:'@washer(10,1,8)',at:[30,0,0]},
  spare:{shape:'@washer(10,1,8)',at:[30,0,16]}},simulation:{ground:false}});
 const motion={phases:[{seconds:.01}]},options={cache:join(dir,'cache'),analytic:true};
 const a=await simulate(kernel,doc,geometry,motion,options);
 expect(a.collisions[0].analytic).toMatchObject({kind:'cylinder',axis:0});
 expect(a.collisions[1].analytic).toBeUndefined();
 expect(a.cache.reused).toBeGreaterThan(0);
 const b=await simulate(kernel,doc,geometry,motion,options);
 expect(b.cache.diskHits).toBeGreaterThan(0);
 expect(b.hulls).toBe(a.hulls);
});
it('locates both bevel contacts away from the world origin on a turning carrier',async()=>{
 const spec=await loadScript('examples/engineering/differential.cadcode');
 const parts=Object.fromEntries(Object.entries(spec.parts).map(([id,value])=>{
  const part=value as {at:number[]};
  const shape=id==='base'?'box(60,60,4)':id==='cage'?'box(50,5,4)':'cylinder(9,4,16)';
  return [id,{...part,shape,offset:[76,-61,82]}];
 }));
 const joints=structuredClone(spec.joints);
 for(const j of Object.values(joints) as {at:number[]}[])j.at=j.at.map((x,i)=>x+[76,-61,82][i]);
 const {doc,geometry}=reviewAssembly(kernel,{...spec,parts,joints});
 const r=await simulate(kernel,doc,geometry,spec.scenarios.split);
 expect(r.issues).toEqual([]);
 const {spinbottom,spintop,spinpinion}=r.phases[0].values;
 expect(spinbottom).toBeCloseTo(-spintop,0);
 expect(spinpinion).toBeCloseTo(spintop,0);
});
