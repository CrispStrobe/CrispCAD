// SPDX-License-Identifier: BSD-3-Clause
import {parseArgs} from 'node:util';
import {resolve,join,extname,basename} from 'node:path';
import {mkdir,readFile,writeFile,unlink} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Box3,Vector3} from 'three';
import {getLocale,setLocale,parseDocument,serializeDocument} from '@brickwright/cad-core';
import {readPortableHistory} from '@brickwright/cad-history';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {loadScript,reviewAssembly,readText,requireThat} from './assembly-script.mjs';
import {mechanical} from './mechanical.mjs';
import {moved} from './mechanical-sweep.mjs';
import {reviewPath,planPath} from './motion-path.mjs';
import {animatedPng,planAnimation,frameMotion} from './animation.mjs';
import {manufacture,kit} from './manufacture.mjs';
import {studio} from './studio.mjs';

export const help=()=>[
 'build <source.cadcode> [project.bcad] [--set name=value] [--dry-run]',
 'variants <source.cadcode> --vary name=1,2,3 [--vary ...] [--mechanical] [--sweep-all]',
 'validate <project> --mechanical [--checks file.json]',
 'clearance <project> [--sweep-all | --joint id] [--range min,max] [--clearance mm] [--steps n]',
 'clearance <project> --path name|file.json [--steps n] [--clearance mm] [--adaptive [--budget n] [--tolerance mm]]',
 'clearance <project> --scenario name|file.json [--solver-hz n] [--every n] [--clearance mm] [--cache directory] [--plot file.svg]',
 'simulate <project> --scenario name|file.json [--solver-hz n] [--cache directory] [--analytic] [--trace-every n] [--plot file.svg]',
 'manufacture <project> [--printer prusa-mini] [--min-wall mm] [--max-bridge mm] [--max-overhang deg] [--nozzle mm] [--spacing mm] [--gauges file.json]',
 'export <project> --kit [--out file.zip] [--objects a,b] [--notes text] [--non-commercial]',
 'render <project> [file.png] --studio [--path name|file.json --at fraction [--clash a,b]] [--section z] [--perspective] [--transparent a,b] [--explode factor]',
 'explode <project> [file.png] [--size px] [--views iso,front]',
 'animate <project> <directory> (--joint id [--range min,max] | --scenario name [--solver-hz n] | --path name|file.json) [--frames n] [--fps n] [--size px]',
].map(line=>{
 if(getLocale()==='de'){
  const labels={source:'quelle',project:'projekt',file:'datei',name:'Name',value:'Wert',directory:'Ordner',min:'Min',max:'Max',factor:'Faktor',fraction:'Anteil',deg:'Grad'};
  line=line.replace(/(?<!--)\b(source|project|file|name|value|directory|min|max|factor|fraction|deg)\b(?!-)/g,word=>labels[word]);
 }
 return 'node apps/cli/crispcad.mjs '+line;
}).join('\n')+'\n';

const numeric=(s,otherwise)=>s===undefined?otherwise:Number(s);
const csv=s=>s?.split(',').map(a=>a.trim());
const digest=doc=>createHash('sha256').update(serializeDocument(doc)).digest('hex');
const problem=e=>({code:e.code??'engineering',part:e.part,line:e.line,column:e.column,details:e.details,message:e.message});
const stem=path=>path.slice(0,path.length-extname(path).length);
const json=async path=>JSON.parse(await readText(path));
const writeNew=(path,data)=>writeFile(path,data,{flag:'wx'});
function assignments(items){
 const entries=items.map(item=>{
  const match=/^([A-Za-z]\w*)=(.+)$/.exec(item);
  requireThat(match,'parameter-value',{item});return match.slice(1);
 });
 requireThat(new Set(entries.map(([k])=>k)).size===entries.length,'duplicate-parameter');
 return Object.fromEntries(entries);
}
async function project(input,kernel,params,review){
 if(extname(input)!=='.bcad'){
  const spec=await loadScript(input);
  const review=reviewAssembly(kernel,spec,params);
  return {...review,settings:spec};
 }
 requireThat(!Object.keys(params).length,'source-parameters-only');
 const raw=await readText(input,64*1024*1024);
 let doc;
 if(JSON.parse(raw)?.format==='brickwright-cad-history'){
  const history=await readPortableHistory(Buffer.from(raw));doc=history.readDocument(history.project.headId);
 }else doc=parseDocument(raw);
 const geometry=kernel.evaluate(doc);
 const config=review&&await json(input+'.review.json').catch(e=>{if(e.code!=='ENOENT')throw e;});
 if(config)requireThat(config.digest===digest(doc),'stale-review',{path:input+'.review.json'});
 return {doc,geometry,settings:config??{},passed:true,issues:[]};
}

export async function writeProject(path,doc,{checks,scenarios,gauges,paths}){
 await writeNew(path,serializeDocument(doc));
 if(checks||scenarios||gauges||paths)try{
  await writeNew(path+'.review.json',JSON.stringify({digest:digest(doc),checks,scenarios,gauges,paths},null,2));
 }catch(e){await unlink(path);throw e;}
}

async function images(verb,kernel,out,doc,geometry,v,objects,scenario,pathSpec){
 const views=csv(v.views)??['iso'];
 const opts={size:numeric(v.size,512),perspective:v.perspective,explode:numeric(v.explode,verb==='explode'?1:0),
  section:numeric(v.section),transparent:csv(v.transparent),objectIds:objects,studio:true};
 requireThat(views.length<=4&&new Set(views).size===views.length&&views.every(view=>/^(iso|top|front|right|left|bottom|back)$/.test(view)),'views');
 const paths=[];
 if(verb!=='animate'){
  let location;
  if(pathSpec){
   const fraction=Number(v.at);
   requireThat(v.at?.trim()&&fraction>=0&&fraction<=1,'path-fraction');
   const {motion,values}=planPath(doc,geometry,pathSpec).pose(fraction);
   opts.motion=frameMotion(motion);
   location={path:v.path,fraction,values};
   if(v.clash!==undefined){
    const pair=csv(v.clash);
    requireThat(pair.length===2&&new Set(pair).size===2&&!objects&&!opts.perspective&&
     opts.section===undefined&&!opts.explode,'clash-options');
    const bodies=pair.map(id=>geometry.bodies.find(b=>b.id===id&&!b.hole&&!b.reference&&b.indices.length));
    requireThat(bodies.every(Boolean),'clash-pair',{pair});
    const result=kernel.interference(bodies.map(b=>moved(b,motion.get(b.id))),{shapes:true});
    requireThat(result.interfering.length,'no-clash',{pair,fraction});
    const {triangles,...clash}=result.interfering[0];
    location.clash=clash;
    opts.objectIds=pair;
    opts.clash=triangles;
   }
  }
  for(const view of views){
   const path=views.length===1?out:stem(out)+'-'+view+'.png';
   const image=await studio(doc,geometry,{...opts,view});
   await writeNew(path,image);paths.push({view,path,bytes:image.length});
  }
  return {passed:true,...location,images:paths};
 }
 const n=numeric(v.frames,24),fps=numeric(v.fps,12),range=csv(v.range)?.map(Number);
 requireThat(views.length===1&&Number.isInteger(n)&&n>=2&&n<=360&&Number.isInteger(fps)&&fps>0&&fps<=120&&
  (scenario||pathSpec?!v.joint&&!v.range:v.joint&&!v.cache&&!v.analytic&&(!range||range.length===2)),'animation-options');
 requireThat(!range||range.every(Number.isFinite)&&range[0]<=range[1],'range');
 const {frames,unit,passed,issues}=await planAnimation(kernel,doc,geometry,v,scenario,n,range,pathSpec);
 const bounds=new Box3();
 const solids=geometry.bodies.filter(b=>!b.hole&&(!objects||objects.includes(b.id)));
 for(const {motion} of frames){
  for(const body of solids){
   const box=new Box3(new Vector3(...body.bounds.min),new Vector3(...body.bounds.max));
   if(motion.has(body.id))box.applyMatrix4(motion.get(body.id));
   bounds.union(box);
  }
 }
 const frame={min:bounds.min.toArray(),max:bounds.max.toArray()};
 await mkdir(out);
 for(const [i,{motion,value,values}] of frames.entries()){
  const path=join(out,String(i).padStart(4,'0')+'.png');
  const bytes=await studio(doc,geometry,{...opts,view:views[0],motion,frame});
  await writeNew(path,bytes);paths.push({value,values,path,bytes:bytes.length});
 }
 await animatedPng(out,paths,fps);
 const manifest={passed,issues,joint:v.joint,scenario:v.scenario,path:v.path,unit,frame,fps,animation:join(out,'motion.png'),images:paths};
 await writeNew(join(out,'frames.json'),JSON.stringify(manifest,null,2));
 return manifest;
}

export async function engineering(argv){
 const options={};
 for(const name of ['mechanical','sweep-all','studio','perspective','kit','non-commercial','dry-run','analytic','adaptive','help'])options[name]={type:'boolean'};
 for(const name of ['locale','out','path','at','clash','budget','tolerance','every','solver-hz','trace-every','plot','printer','min-wall','max-bridge','max-overhang','nozzle','spacing','gauges','checks','scenario','cache','views','size','section','explode','transparent','objects','frames','fps','joint','range','steps','clearance','notes'])options[name]={type:'string'};
 for(const name of ['set','vary'])options[name]={type:'string',multiple:true,default:[]};
 const {values:v,positionals:[verb,file,target,...extra]}=parseArgs({args:argv,allowPositionals:true,options});
 requireThat(!v.locale||['en','de'].includes(v.locale),'locale');
 if(v.locale)setLocale(v.locale);
 if(v.help)return {usage:help()};
 requireThat(file&&!extra.length&&!(v.out&&target)&&(!target||['build','render','explode','animate','export'].includes(verb)),'arguments',{verb});
 const input=resolve(file),out=target??v.out;
 const params=assignments(v.set),vary=assignments(v.vary);
 const view='out size views objects studio section perspective transparent explode';
 const motion='mechanical joint range clearance steps sweep-all checks';
 const dynamics='scenario solver-hz cache analytic trace-every plot';
 const hasPath=v.path!==undefined;
 const print='printer min-wall spacing gauges objects max-bridge max-overhang nozzle';
 const allowed={
  build:'out dry-run',variants:'vary mechanical sweep-all',validate:motion,
  clearance:hasPath?'path steps clearance adaptive budget tolerance':v.scenario!==undefined?dynamics+' every clearance':motion,
  simulate:dynamics,manufacture:print,export:print+' out kit notes non-commercial',
  render:hasPath?view+' path at clash':view,explode:view,
  animate:view+' frames fps '+(hasPath?'path':'joint range scenario analytic cache'+(v.scenario?' solver-hz':'')),
 };
 requireThat(Object.hasOwn(allowed,verb),'command');
 const flags=new Set(('locale set '+allowed[verb]).split(' '));
 for(const [key,value] of Object.entries(v))if(!Array.isArray(value)||value.length)requireThat(flags.has(key),'unexpected-option',{key,verb});
 requireThat(!(v.joint&&v['sweep-all'])&&(!v['sweep-all']||verb!=='variants'||v.mechanical),'sweep-options');
 const kernel=await createGeometryKernel({wasmBinary:await readFile(new URL(import.meta.resolve('manifold-3d/manifold.wasm')))});
 if(verb==='variants'){
  requireThat(v.vary.length,'empty-sweep');
  const spec=await loadScript(input);
  let rows=[params];
  for(const [name,list] of Object.entries(vary)){
   const values=csv(list);
   requireThat(values.every(Boolean)&&rows.length*values.length<=128&&!Object.hasOwn(params,name),'variant-limit',{name});
   rows=rows.flatMap(row=>values.map(value=>({...row,[name]:value})));
  }
  const results=[];
  for(const parameters of rows){
   try{
    const r=reviewAssembly(kernel,spec,parameters);
    const issues=[...r.issues];
    const analysis=v.mechanical?await mechanical(kernel,r.doc,r.geometry,{checks:spec.checks,sweepAll:v['sweep-all']}):undefined;
    if(analysis)issues.push(...analysis.issues);
    results.push({parameters,conclusive:analysis?.conclusive,passed:!issues.some(i=>i.severity!=='warning'),issues,volumeMm3:r.geometry.bodies.reduce((sum,b)=>sum+b.volume,0)});
   }catch(e){results.push({parameters,passed:false,issues:[problem(e)]});}
  }
  return {passed:results.every(r=>r.passed),results};
 }
 const review=hasPath ? !v.path.endsWith('.json') :
  (['validate','clearance'].includes(verb)&&!v.checks&&v.scenario===undefined)||
  (['manufacture','export'].includes(verb)&&!v.gauges)||(v.scenario&&!v.scenario.endsWith('.json'));
 const model=await project(input,kernel,params,review),{doc,geometry,settings}=model;
 if(verb==='build'){
  requireThat(extname(file)!=='.bcad','source-required');
  const path=resolve(out??stem(input)+'.bcad');
  requireThat(extname(path)==='.bcad'&&path!==input,'project-path');
  if(model.passed&&!v['dry-run'])await writeProject(path,doc,settings);
  return {passed:model.passed,written:model.passed&&!v['dry-run'],path,parameters:model.parameters,frames:model.frames,issues:model.issues,bodies:doc.roots,joints:doc.joints.map(j=>j.id)};
 }
 if(!model.passed)return {passed:false,issues:model.issues};
 const objects=csv(v.objects);
 let pathSpec;
 if(hasPath){
  const name=v.path;
  requireThat(name,'path-required');
  if(name.endsWith('.json'))pathSpec=await json(name);
  else{
   requireThat(Object.hasOwn(settings.paths??{},name),'unknown-path',{name});
   pathSpec=settings.paths[name];
  }
  requireThat(pathSpec?.tracks,'path-format');
  if(verb==='clearance'){
   requireThat(v.budget===undefined||v.budget.trim(),'path-refinement');
   const options={adaptive:v.adaptive,budget:numeric(v.budget),tolerance:numeric(v.tolerance)};
   if(v.steps!==undefined)options.steps=Number(v.steps);
   if(v.clearance!==undefined){
    requireThat(v.clearance.trim(),'path-clearance');
    options.gapMm=Number(v.clearance);
   }
   return {path:name,...reviewPath(kernel,doc,geometry,pathSpec,options)};
  }
 }
 if(verb==='validate'||verb==='clearance'&&v.scenario===undefined){
  const checks=v.checks?await json(v.checks):settings.checks??{};
  if(v.range){requireThat(v.joint,'joint-required');checks.ranges={...checks.ranges,[v.joint]:csv(v.range).map(Number)};}
  return mechanical(kernel,doc,geometry,{checks,sweepAll:v['sweep-all']??(verb==='clearance'&&!v.joint),joint:v.joint,steps:numeric(v.steps),clearance:numeric(v.clearance,0)});
 }
 let scenario;
 if(verb==='simulate'||v.scenario!==undefined){
  const name=v.scenario;
  requireThat(name,'scenario-required');
  scenario=!name.endsWith('.json')&&Object.hasOwn(settings.scenarios??{},name)?settings.scenarios[name]:await json(name);
  requireThat(scenario?.phases,'scenario-phases');
  if(v['solver-hz']!==undefined)scenario={...scenario,solverHz:numeric(v['solver-hz'])};
 }
 if(verb==='simulate'||verb==='clearance'){
  const {simulate}=await import('./scenarios.mjs');
  if(verb==='clearance'){
   const settings=scenario.clearance??{};
   requireThat(typeof settings==='object'&&!Array.isArray(settings),'scenario-clearance');
   scenario={...scenario,clearance:{...settings,every:numeric(v.every,settings.every),gapMm:numeric(v.clearance,settings.gapMm)}};
  }
  requireThat(v.plot===undefined||extname(v.plot)==='.svg','plot-path');
  const samples=[];
  const report=await simulate(kernel,doc,geometry,scenario,{
   cache:v.cache,analytic:v.analytic,traceEvery:numeric(v['trace-every']),
   onSample:v.plot?sample=>samples.push(sample):undefined,
  });
  if(v.plot){
   const {motionPlot}=await import('./motion-plot.mjs');
   await writeNew(v.plot,motionPlot(doc.title+' · '+basename(v.scenario),scenario,report,samples));
   report.plot=v.plot;
  }
  return report;
 }
 if(verb==='manufacture'||verb==='export'){
  const config={printer:v.printer,minWall:numeric(v['min-wall']),nozzle:numeric(v.nozzle),maxBridge:numeric(v['max-bridge']),maxOverhang:numeric(v['max-overhang']),spacing:numeric(v.spacing),objectIds:objects,checks:v.gauges?await json(v.gauges):settings.gauges,nonCommercial:v['non-commercial'],notes:v.notes};
  const review=manufacture(kernel,doc,geometry,config);
  if(verb==='manufacture')return review.report;
  requireThat(v.kit,'kit-required');
  const bytes=kit(doc,geometry,review,config),path=out??stem(input)+'-kit.zip';
  await writeNew(path,bytes);
  return {passed:review.report.passed,path,bytes:bytes.length,issues:review.report.issues,plates:review.plates.length};
 }
 return images(verb,kernel,out??stem(input)+'-'+verb+(verb==='animate'?'':'.png'),doc,geometry,v,objects,scenario,pathSpec);
}
export async function runEngineering(argv){
 try{
  const result=await engineering(argv);
  process.stdout.write(JSON.stringify(result,null,2)+'\n');
  if(result.passed===false)process.exitCode=2;
 }catch(error){
  process.stderr.write(JSON.stringify({passed:false,error:problem(error),locale:getLocale()})+'\n');
  process.exitCode=1;
 }
}
