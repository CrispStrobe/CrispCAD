// SPDX-License-Identifier: BSD-3-Clause
/**
 * Pipes and sweeps that follow their sketches (document version 98): a CAD Script body that also keeps which sketch it runs
 * along, which outline it has and its sizes. Its script is written again whenever one of them changes. A script that was
 * changed by hand is a script like any other from then on.
 */
import {t} from './i18n.js';
import type {CadDocument,SolidNode} from './document.js';
import {FeatureEvaluationError,featureValue} from './features.js';
import type {FeatureScalar} from './features.js';
import {buildSketchPipeSource,buildSketchSweepSource} from './loft-sweep.js';

export interface SweepInputs {
 path:string;
 /** A closed sketch; without one it is a round pipe. */
 profile?:string;
 diameter?:FeatureScalar;wall?:FeatureScalar;
 twist?:FeatureScalar;scale?:FeatureScalar;
}
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function checkSweepShape(raw:unknown,hasSketch:(id:unknown)=>boolean):boolean{
 if(!record(raw)||!Object.keys(raw).every(key=>['path','profile','diameter','wall','twist','scale'].includes(key)))return false;
 const size=(v:unknown)=>v===undefined||(typeof v==='number'?Number.isFinite(v)&&Math.abs(v)<=1e6:typeof v==='string'&&!!v.trim()&&v.length<=500);
 return hasSketch(raw.path)&&(raw.profile===undefined?raw.diameter!==undefined&&raw.twist===undefined&&raw.scale===undefined:hasSketch(raw.profile)&&raw.diameter===undefined&&raw.wall===undefined)&&[raw.diameter,raw.wall,raw.twist,raw.scale].every(size);
}
/** The sweep a body is, if it still follows its sketches. */
export const sweepOf=(node:SolidNode|undefined):SweepInputs|undefined=>node?.kind==='code'?node.sweep:undefined;
export const sweepSketchIds=(s:SweepInputs):string[]=>[...(s.profile===undefined?[]:[s.profile]),s.path];
export const mapSweepSketches=(s:SweepInputs,map:(id:string)=>string):SweepInputs=>({...s,path:map(s.path),...(s.profile===undefined?{}:{profile:map(s.profile)})});
export const mapSweepScalars=(s:SweepInputs,map:(v:FeatureScalar)=>FeatureScalar):SweepInputs=>({...s,...Object.fromEntries((['diameter','wall','twist','scale'] as const).flatMap(key=>s[key]===undefined?[]:[[key,map(s[key]!)]]))});
export const sweepExpressions=(s:SweepInputs):string[]=>[s.diameter,s.wall,s.twist,s.scale].filter((v):v is string=>typeof v==='string');
/** Only what is set. */
export const sweepInputs=({path,profile,diameter,wall,twist,scale}:SweepInputs):SweepInputs=>profile===undefined
 ?{path,diameter:diameter??10,...(wall===undefined||wall===''?{}:{wall})}
 :{path,profile,...(twist===undefined||twist===0?{}:{twist}),...(scale===undefined||scale===1?{}:{scale})};
import type {FaceFrame} from './face-sketch.js';
/** The CAD Script of a sweep as its sketches and parameters are now. */
export function sweepSource(doc:CadDocument,s:SweepInputs,frameOverride?:FaceFrame,consumer?:string):{source:string;version:2}{
 const value=(v:FeatureScalar|undefined,unit?:'deg'|'scalar')=>v===undefined?undefined:featureValue(v,doc,unit);
 if(s.profile===undefined)return buildSketchPipeSource(doc,s.path,value(s.diameter)!,value(s.wall),frameOverride,consumer);
 return buildSketchSweepSource(doc,s.profile,s.path,{twist:value(s.twist,'deg'),scale:value(s.scale,'scalar'),frameOverride,consumer});
}
/** Writes the scripts of sweeps again whose sketches or sizes have changed. `doc.nodes` gets new nodes; the old ones stay as they were. */
export function refreshSweeps(doc:CadDocument):string[]{
 const changed:string[]=[];
 for(const node of Object.values(doc.nodes)){
  const sweep=sweepOf(node);if(!sweep||node.kind!=='code')continue;
  let made:ReturnType<typeof sweepSource>;
  try{made=sweepSource(doc,sweep,undefined,node.id);}catch(error){throw new FeatureEvaluationError({source:'feature',id:node.id,message:`${node.name}: ${error instanceof FeatureEvaluationError?error.diagnostic.message:error instanceof Error?error.message:String(error)}`});}
  if(made.source===node.program.source)continue;
  const next={...node,program:{...node.program,version:made.version,source:made.source}};delete next.display;
  if(next.physics){next.physics={...next.physics};delete next.physics.collisionAssembly;}
  doc.nodes[node.id]=next;changed.push(node.id);
 }
 return changed;
}
/** The same for a model that must not be changed. */
export function withFreshSweeps(doc:CadDocument):CadDocument{const next={...doc,nodes:{...doc.nodes}};return refreshSweeps(next).length?next:doc;}
