#!/usr/bin/env node
// SPDX-License-Identifier: BSD-3-Clause
// Deliberately serial. One WASM kernel, one physics world and one image at a time.
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {loadScript,reviewAssembly,requireThat} from '../apps/cli/assembly-script.mjs';
import {writeProject} from '../apps/cli/engineering.mjs';
import {mechanical} from '../apps/cli/mechanical.mjs';
import {manufacture} from '../apps/cli/manufacture.mjs';
import {reviewPath} from '../apps/cli/motion-path.mjs';
import {motionPlot} from '../apps/cli/motion-plot.mjs';
import {studio} from '../apps/cli/studio.mjs';

const {values:{out,simulate,cache,paths,adaptive,scenario:selection},positionals}=parseArgs({allowPositionals:true,options:{
 out:{type:'string'},scenario:{type:'string'},paths:{type:'boolean'},adaptive:{type:'boolean'},simulate:{type:'boolean'},cache:{type:'string'},
}});
const source=fileURLToPath(new URL('../examples/engineering/',import.meta.url));
const names=(await readdir(source)).filter(f=>f.endsWith('.cadcode')).map(f=>f.slice(0,-8)).sort();
requireThat(positionals.every(id=>names.includes(id)),'unknown-example',{names});
const kernel=await createGeometryKernel({wasmBinary:await readFile(new URL(import.meta.resolve('manifold-3d/manifold.wasm')))});
const results=[];
if(out)await mkdir(resolve(out));
for(const id of names){
 if(positionals.length&&!positionals.includes(id))continue;
 try{
  const spec=await loadScript(join(source,id+'.cadcode'));
  if(selection!==undefined&&!Object.hasOwn(spec.scenarios??{},selection)){
   requireThat(!positionals.length,'unknown-scenario',{id,selection});
   continue;
  }
  const {doc,geometry,issues,passed}=reviewAssembly(kernel,spec);
  const review=await mechanical(kernel,doc,geometry,{checks:{...spec.checks,checkConnected:true}});
  const r={id,parts:doc.roots.length,joints:doc.joints.length,passed:passed&&review.passed,issues:[...issues,...review.issues],
   conclusive:review.conclusive,measurements:review.measurements,scenarios:{}};
  if(spec.gauges){
   const {report}=manufacture(kernel,doc,geometry,{checks:spec.gauges});
   r.print={passed:report.passed,gauges:report.gauges,issues:report.issues,total:report.total,layouts:report.layouts};
   r.passed&&=report.passed;
  }
  if(out){
   await writeProject(join(out,id+'.bcad'),doc,spec);
   const options={size:480,perspective:true};
   if(id==='lens'||id==='enclosure')options.explode=.75;
   if(id==='differential')options.transparent=['cage'];
   await writeFile(join(out,id+'.png'),await studio(doc,geometry,options),{flag:'wx'});
  }
  if(paths||adaptive){
   r.paths={};
   for(const [name,path] of Object.entries(spec.paths??{})){
    requireThat(/^[a-zA-Z0-9_-]+$/.test(name),'path-name');
    r.paths[name]=reviewPath(kernel,doc,geometry,path,{adaptive});
    r.passed&&=r.paths[name].passed;
   }
  }
  if((simulate||selection!==undefined)&&spec.scenarios){
   const {simulationRunner}=await import('../apps/cli/scenarios.mjs');
   const run=simulationRunner(kernel,doc,geometry,{cache});
   for(const [name,scenario] of Object.entries(spec.scenarios)){
    if(selection!==undefined&&selection!==name)continue;
    const samples=[];
    const detail=await run(scenario,{onSample:out?sample=>samples.push(sample):undefined});
    r.scenarios[name]=detail;
    if(out&&Object.keys(detail.motion.units).length){
     requireThat(/^[a-zA-Z0-9_-]+$/.test(name),'scenario-name');
     await writeFile(join(out,id+'-'+name+'.svg'),motionPlot(doc.title+' · '+name,scenario,detail,samples),{flag:'wx'});
    }
    r.passed&&=detail.passed;
   }
  }
  results.push(r);
 }catch(e){results.push({id,passed:false,issues:[{code:e.code,message:e.message,part:e.part,details:e.details}]});}
 const result=results.at(-1);
 process.stderr.write(JSON.stringify({id,passed:result.passed,issues:result.issues.map(i=>i.code??i.message),
  paths:Object.fromEntries(Object.entries(result.paths??{}).map(([name,p])=>[name,p.issues.map(i=>i.code)])),
  scenarios:Object.fromEntries(Object.entries(result.scenarios??{}).map(([name,s])=>[name,s.issues.map(i=>i.code)]))})+'\n');
}
requireThat(results.length,'unknown-scenario',{selection});
const report=JSON.stringify({passed:results.every(r=>r.passed),simulate:!!simulate||selection!==undefined,scenario:selection,paths:!!(paths||adaptive),adaptive:!!adaptive,results},null,2)+'\n';
if(out)await writeFile(join(out,'review.json'),report,{flag:'wx'});
process.stdout.write(report);
if(results.some(r=>!r.passed))process.exitCode=2;
