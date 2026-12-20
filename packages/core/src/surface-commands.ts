// SPDX-License-Identifier: BSD-3-Clause
/**
 * `surface …`: surfaces by command (surfaces.ts). `grid`, `cloud`, `between`, `along` and `fill` make a sheet; `thicken`,
 * `join`, `close` and `cut` make solids of sheets; `edit` changes one; `list` names the sheets and what is open. Curves are
 * typed as points (`--line`, `--spline`, `--arc`) or taken from edges of a body (`"body" edges 3 7`, numbers as the
 * `edges` command lists them, or stable references). Lengths are millimetres; a distance may be a formula.
 * Like the other exact commands they run on the exact kernel of the host.
 */
import {t} from './i18n.js';
import {commandTokens} from './command-arguments.js';
import type {CommandToken} from './command-arguments.js';
import {newId} from './document.js';
import type {CadDocument,SolidNode,Vec3} from './document.js';
import {featureValue} from './features.js';
import type {FeatureScalar} from './features.js';
import {staleExactFeatures} from './exact-feature.js';
import {edgeGroupChangedOn} from './edge-group-rule.js';
import type {ExactFeature,ExactFeatureSettings} from './exact-feature.js';
import {formatEdgeReference,parseEdgeReference} from './exact-edge-references.js';
import type {ExactEdgeReference} from './exact-edge-references.js';
import {createCadSession} from './session.js';
import type {CadSession} from './session.js';
import {editExactFeatureWithKernel,featureLines,kernelLabel,resolveExactTargets,timingLine} from './exact-commands.js';
import type {CommitWrapper,ExactBodyEdge,ExactCommandHost,ExactCommandResult,ExactEditOutput} from './exact-commands.js';
import {SURFACE_KINDS as SURFACE_FROM,checkSurfaceDefinition,isSheetNode,isSurfaceOperation,surfaceDefinition} from './surfaces.js';
import type {SurfaceCurve,SurfaceDefinition} from './surfaces.js';

const usage={
 grid:()=>t('Usage: surface grid "x,y,z x,y,z …; x,y,z …" (rows of equal length, at least 4 × 4) [--name "name"].'),
 cloud:()=>t('Usage: surface cloud "x,y,z x,y,z …" [--controls <4…64>] [--smoothing <0…1>] [--tolerance <mm>] [--name "name"].'),
 between:()=>t('Usage: surface between <curve> <curve>, surface between "body" edges <a> <b>, or surface between "bodyA" edge <a> "bodyB" edge <b>. A curve is --line "x,y,z x,y,z …", --spline "x,y,z …" or --arc "start via end".'),
 along:()=>t('Usage: surface along <curve>|"body" edges <n> … --direction X,Y,Z --distance <mm> [--name "name"].'),
 fill:()=>t('Usage: surface fill <curve> … (a closed loop), or surface fill "body" edges <n> … [--name "name"].'),
 coons:()=>t('Usage: surface coons <curve> ×4 (four boundary curves forming a closed loop), or surface coons "body" edges <e1> <e2> <e3> <e4> [--name "name"].'),
 network:()=>t('Usage: surface network --u-line|--u-spline|--u-arc "…" ×2+ --v-line|--v-spline|--v-arc "…" ×2+ [--name "name"].'),
 thicken:()=>t('Usage: surface thicken <mm> ["sheet"|id] [--both]. Negative: against the sheet’s normals.'),
 join:()=>t('Usage: surface join "sheet" "sheet" … [--close] [--gap <mm>]. With --close, flat openings are capped.'),
 close:()=>t('Usage: surface close ["sheet"|id] [--gap <mm>]: cap its flat openings and sew them on.'),
 cut:()=>t('Usage: surface cut ["body"|id] --with "sheet" [--keep above|below|both]. Above is where the sheet’s normals point.'),
 fillet:()=>t('Usage: surface fillet <radius> ["sheetA" "sheetB"]: round blend between two sheets.'),
 trim:()=>t('Usage: surface trim ["sheet"|id] --with "body" [--keep outside|inside]: keep the part of the sheet outside or inside the solid.'),
 extend:()=>t('Usage: surface extend <mm> ["sheet"|id] [--side all|u0|u1|v0|v1]: extend an open sheet along its boundary tangents.'),
 edit:()=>t('Usage: surface edit <name|id> [--thickness <mm>] [--radius <mm>] [--both on|off] [--gap <mm>] [--keep above|below|outside|inside] [--side all|u0|u1|v0|v1] [--distance <mm>] [--direction X,Y,Z] [--tolerance <mm>].'),
 all:()=>t('Usage: surface grid|cloud|between|along|fill|coons|network|thicken|join|close|cut|fillet|trim|extend|edit|list …. Type help surface.'),
};
/** Curves typed on the line, or edges of one or two bodies still to be read off the kernel. */
type CurveInput={readonly curves:SurfaceCurve[]}|{readonly body:string;readonly edges:(number|ExactEdgeReference)[]}|{readonly pairs:readonly {readonly body:string;readonly edge:number|ExactEdgeReference}[]};
export type SurfaceCommand=
 |{readonly kind:'make';readonly from:SurfaceDefinition['from'];readonly definition:Omit<SurfaceDefinition,'curves'>;readonly input?:CurveInput;readonly name?:string;readonly invocation:string}
 |{readonly kind:'feature';readonly entries:{source:string;others?:string[];settings:ExactFeatureSettings}[];readonly invocation:string}
 |{readonly kind:'edit';readonly id:string;readonly settings?:ExactFeatureSettings;readonly definition?:SurfaceDefinition;readonly invocation:string}
 |{readonly kind:'list';readonly invocation:string};

const quote=(value:string)=>/^[A-Za-z0-9_.,:#~/+@-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const pointOf=(text:string):Vec3=>{
 const parts=text.split(',');
 if(parts.length!==3||!parts.every(p=>decimal.test(p.trim())))throw new Error(t`A point is X,Y,Z in millimetres: ${text}`);
 return parts.map(Number) as Vec3;
};
const pointsOf=(text:string):Vec3[]=>text.trim().split(/\s+/).filter(Boolean).map(pointOf);
const CURVE_FLAGS=['--line','--spline','--arc','--u-line','--u-spline','--u-arc','--v-line','--v-spline','--v-arc'];

/** Options with values (repeatable curve flags in order), flags, and the words that belong to none. */
function readOptions(tokens:readonly CommandToken[],valued:readonly string[],flags:readonly string[],message:()=>string){
 const words:CommandToken[]=[],values=new Map<string,string>(),found=new Set<string>(),curves:{flag:string;text:string}[]=[];let edges:string[]|undefined;
 for(let i=0;i<tokens.length;i++){
  const token=tokens[i],word=token.quoted?'':token.value.toLowerCase();
  if(word.startsWith('--')){
   if(flags.includes(word)){found.add(word);continue;}
   const next=tokens[++i];
   if(!next)throw new Error(message());
   if(CURVE_FLAGS.includes(word)&&valued.includes(word)){curves.push({flag:word,text:next.value});continue;}
   if(!valued.includes(word)||values.has(word))throw new Error(message());
   values.set(word,next.value);
  }else if(edges)edges.push(token.value);
  else if(word==='edges'&&valued.includes('edges'))edges=[];
  else words.push(token);
 }
 return {words,values,flags:found,curves,...(edges?{edges}:{})};
}
function curveOf(flag:string,text:string):SurfaceCurve{
 const points=pointsOf(text);
 if(flag==='--arc'){if(points.length!==3)throw new Error(t('An arc is three points: start, a point on it, end.'));return {start:points[0],segments:[{kind:'arc',via:points[1],to:points[2]}]};}
 if(points.length<2)throw new Error(t('A curve needs at least two points.'));
 if(flag==='--spline')return {start:points[0],segments:[{kind:'spline',through:points.slice(1)}]};
 return {start:points[0],segments:points.slice(1).map(to=>({kind:'line' as const,to}))};
}
const written=(curve:{flag:string;text:string})=>` ${curve.flag} ${quote(curve.text)}`;

/** Sheets named, or the selected ones. */
function sheetsOf(session:CadSession,words:readonly CommandToken[]):string[]{
 const doc=session.state.document;
 return words.length?words.flatMap(word=>resolveExactTargets(session,JSON.stringify(word.value))):session.state.selection.filter(id=>doc.roots.includes(id));
}

export function parseSurfaceCommand(session:CadSession,tail:string):SurfaceCommand{
 const doc=session.state.document,[head,...rest]=commandTokens(tail),action=head&&!head.quoted?head.value.toLowerCase():'';
 const scalar=(text:string):FeatureScalar=>{const value=text.trim();if(decimal.test(value))return Number(value);featureValue(value,doc);return value;};
 const named=(values:ReadonlyMap<string,string>)=>values.has('--name')?{name:values.get('--name')!}:{};
 const nameText=(values:ReadonlyMap<string,string>)=>values.has('--name')?` --name ${quote(values.get('--name')!)}`:'';
 const make=(from:SurfaceDefinition['from'],definition:Omit<SurfaceDefinition,'curves'>,input:CurveInput|undefined,values:ReadonlyMap<string,string>,invocation:string):SurfaceCommand=>{
  // What can be checked without the kernel is checked now.
  if(!input||'curves' in input)checkSurfaceDefinition({...definition,...(input?{curves:input.curves}:{})} as unknown as Record<string,unknown>,doc);
  return {kind:'make',from,definition,...(input?{input}:{}),...named(values),invocation:invocation+nameText(values)};
 };
 const curveInput=(words:readonly CommandToken[],curves:readonly {flag:string;text:string}[],edges:string[]|undefined,message:()=>string):{input:CurveInput;text:string}=>{
  if(edges){
   if(curves.length||words.length!==1||!edges.length)throw new Error(message());
   const [body]=resolveExactTargets(session,JSON.stringify(words[0].value)),chosen=edges.map(edge=>{if(!/^\d+$/.test(edge))return parseEdgeReference(edge);if(Number(edge)<1)throw new Error(t`Edge numbers start at 1: ${edge}`);return Number(edge);});
   return {input:{body,edges:chosen},text:` ${quote(body)} edges ${chosen.map(edge=>typeof edge==='number'?String(edge):formatEdgeReference(edge)).join(' ')}`};
  }
  if(words.length||!curves.length)throw new Error(message());
  return {input:{curves:curves.map(c=>curveOf(c.flag,c.text))},text:curves.map(written).join('')};
 };
 // A whole definition as JSON, as made from edges (what the journal records, since edge numbers change).
 if((SURFACE_FROM as readonly string[]).includes(action)&&rest.some(token=>!token.quoted&&token.value.toLowerCase()==='--json')){
  const {words,values}=readOptions(rest,['--json','--name'],[],usage.all);
  if(words.length)throw new Error(usage.all());
  let definition:SurfaceDefinition;
  try{definition=JSON.parse(values.get('--json')!) as SurfaceDefinition;}catch{throw new Error(t('The surface after --json is not valid JSON.'));}
  if(!definition||typeof definition!=='object'||definition.from!==action)throw new Error(t`The surface after --json must be made ${action}.`);
  checkSurfaceDefinition(definition as unknown as Record<string,unknown>,doc);
  const {curves,...rest2}=definition;
  return {kind:'make',from:action as SurfaceDefinition['from'],definition:rest2,...(curves?{input:{curves}}:{}),...named(values),invocation:`surface ${action} --json ${quote(JSON.stringify(definition))}${nameText(values)}`};
 }
 switch(action){
  case 'grid':{
   const {words,values}=readOptions(rest,['--name'],[],usage.grid);
   if(words.length!==1)throw new Error(usage.grid());
   const rows=words[0].value.split(';').map(row=>pointsOf(row));
   return make('grid',{from:'grid',rows},undefined,values,`surface grid ${quote(words[0].value)}`);
  }
  case 'cloud':{
   const {words,values}=readOptions(rest,['--controls','--smoothing','--tolerance','--name'],[],usage.cloud);
   if(words.length!==1)throw new Error(usage.cloud());
   const number=(key:string)=>{const text=values.get(key)!;if(!decimal.test(text))throw new Error(usage.cloud());return Number(text);};
   const definition:SurfaceDefinition={from:'cloud',points:pointsOf(words[0].value),...(values.has('--controls')?{controls:number('--controls')}:{}),...(values.has('--smoothing')?{smoothing:number('--smoothing')}:{}),...(values.has('--tolerance')?{tolerance:number('--tolerance')}:{})};
   return make('cloud',definition,undefined,values,`surface cloud ${quote(words[0].value)}${['--controls','--smoothing','--tolerance'].filter(key=>values.has(key)).map(key=>` ${key} ${values.get(key)}`).join('')}`);
  }
  case 'between':case 'fill':case 'coons':{
   const message=action==='between'?usage.between:action==='coons'?usage.coons:usage.fill;
   // Two-body form: `surface between "bodyA" edge[s] <a> "bodyB" edge[s] <b>`.
   if(action==='between'&&rest.length>=6&&!rest[1].quoted&&/^edges?$/i.test(rest[1].value)&&!rest[4].quoted&&/^edges?$/i.test(rest[4].value)){
    const {values,words}=readOptions(rest.slice(6),['--name'],[],message);
    if(words.length)throw new Error(message());
    const [bodyA]=resolveExactTargets(session,JSON.stringify(rest[0].value)),[bodyB]=resolveExactTargets(session,JSON.stringify(rest[3].value));
    const parseE=(raw:string)=>{if(!/^\d+$/.test(raw))return parseEdgeReference(raw);if(Number(raw)<1)throw new Error(t`Edge numbers start at 1: ${raw}`);return Number(raw);};
    const edgeA=parseE(rest[2].value),edgeB=parseE(rest[5].value);
    const fmt=(e:number|ExactEdgeReference)=>typeof e==='number'?String(e):formatEdgeReference(e);
    return make('between',{from:'between'},{pairs:[{body:bodyA,edge:edgeA},{body:bodyB,edge:edgeB}]},values,`surface between ${quote(bodyA)} edge ${fmt(edgeA)} ${quote(bodyB)} edge ${fmt(edgeB)}`);
   }
   const {words,values,curves,edges}=readOptions(rest,[...CURVE_FLAGS,'edges','--name'],[],message);
   const {input,text}=curveInput(words,curves,edges,message);
   const count='curves' in input?input.curves.length:'body' in input?input.edges.length:input.pairs.length;
   if(action==='between'&&count!==2)throw new Error(message());
   if(action==='coons'&&count!==4)throw new Error(message());
   return make(action,{from:action},input,values,`surface ${action}${text}`);
  }
  case 'along':{
   const {words,values,curves,edges}=readOptions(rest,[...CURVE_FLAGS,'edges','--direction','--distance','--name'],[],usage.along);
   if(!values.has('--direction')||!values.has('--distance'))throw new Error(usage.along());
   const {input,text}=curveInput(words,curves,edges,usage.along);
   if('curves' in input&&input.curves.length!==1)throw new Error(usage.along());
   const direction=pointOf(values.get('--direction')!),distance=scalar(values.get('--distance')!);
   return make('along',{from:'along',direction,distance},input,values,`surface along${text} --direction ${direction.join(',')} --distance ${quote(String(distance))}`);
  }
  case 'network':{
   const {words,values,curves}=readOptions(rest,['--u-line','--u-spline','--u-arc','--v-line','--v-spline','--v-arc','--name'],[],usage.network);
   if(words.length)throw new Error(usage.network());
   const uCurves=curves.filter(c=>c.flag.startsWith('--u-')).map(c=>curveOf('--'+c.flag.slice(4),c.text));
   const vCurves=curves.filter(c=>c.flag.startsWith('--v-')).map(c=>curveOf('--'+c.flag.slice(4),c.text));
   if(uCurves.length<2||vCurves.length<2)throw new Error(usage.network());
   return make('network',{from:'network',uCurves,vCurves},undefined,values,`surface network${curves.map(written).join('')}`);
  }
  case 'thicken':{
   const [amount,...others]=rest;if(!amount)throw new Error(usage.thicken());
   const {words,flags}=readOptions(others,[],['--both'],usage.thicken),sheets=sheetsOf(session,words),size=scalar(amount.value);
   if(sheets.length!==1)throw new Error(t('Name or select one sheet to thicken.'));
   const settings:ExactFeatureSettings={operation:'thicken',size,...(flags.has('--both')?{both:true}:{})};
   return {kind:'feature',entries:[{source:sheets[0],settings}],invocation:`surface thicken ${quote(String(size))} ${quote(sheets[0])}${flags.has('--both')?' --both':''}`};
  }
  case 'join':case 'close':{
   const message=action==='join'?usage.join:usage.close,{words,values,flags}=readOptions(rest,['--gap'],action==='join'?['--close']:[],message),sheets=sheetsOf(session,words);
   const gap=values.has('--gap')?scalar(values.get('--gap')!):.01,close=action==='close'||flags.has('--close');
   if(action==='join'&&sheets.length<2)throw new Error(t('Name or select two or more sheets to join.'));
   if(action==='close'&&sheets.length!==1)throw new Error(t('Name or select one sheet to close.'));
   const settings:ExactFeatureSettings={operation:'join',size:gap,...(close?{close:true}:{})};
   return {kind:'feature',entries:[{source:sheets[0],...(sheets.length>1?{others:sheets.slice(1)}:{}),settings}],invocation:`surface ${action} ${sheets.map(quote).join(' ')}${action==='join'&&close?' --close':''}${values.has('--gap')?` --gap ${quote(String(gap))}`:''}`};
  }
  case 'cut':{
   const {words,values}=readOptions(rest,['--with','--keep'],[],usage.cut);
   if(!values.has('--with'))throw new Error(usage.cut());
   const bodies=sheetsOf(session,words),[sheet]=resolveExactTargets(session,JSON.stringify(values.get('--with')!)),keep=(values.get('--keep')??'above').toLowerCase();
   const solids=bodies.filter(id=>id!==sheet);
   if(solids.length!==1)throw new Error(t('Name or select one body to cut.'));
   if(keep!=='above'&&keep!=='below'&&keep!=='both')throw new Error(t('Keep the side above the sheet (where its normals point), below it, or both.'));
   const sides=(keep==='both'?['above','below']:[keep]) as ('above'|'below')[];
   return {kind:'feature',entries:sides.map(side=>({source:solids[0],others:[sheet],settings:{operation:'split',size:0,keep:side}})),invocation:`surface cut ${quote(solids[0])} --with ${quote(sheet)} --keep ${keep}`};
  }
  case 'fillet':{
   const [amount,...others]=rest;if(!amount)throw new Error(usage.fillet());
   const {words}=readOptions(others,[],[],usage.fillet),sheets=sheetsOf(session,words),size=scalar(amount.value);
   if(sheets.length!==2)throw new Error(t('Name or select two sheets to fillet between.'));
   return {kind:'feature',entries:[{source:sheets[0],others:[sheets[1]],settings:{operation:'sheet-fillet',size}}],invocation:`surface fillet ${quote(String(size))} ${quote(sheets[0])} ${quote(sheets[1])}`};
  }
  case 'trim':{
   const {words,values}=readOptions(rest,['--with','--keep'],[],usage.trim);
   if(!values.has('--with'))throw new Error(usage.trim());
   const [solid]=resolveExactTargets(session,JSON.stringify(values.get('--with')!));
   const sheets=sheetsOf(session,words).filter(id=>id!==solid),keep=(values.get('--keep')??'outside').toLowerCase();
   if(sheets.length!==1)throw new Error(t('Name or select one sheet to trim.'));
   if(keep!=='outside'&&keep!=='inside')throw new Error(t('Keep the part of the sheet outside the solid or inside it.'));
   return {kind:'feature',entries:[{source:sheets[0],others:[solid],settings:{operation:'trim',size:0,keep}}],invocation:`surface trim ${quote(sheets[0])} --with ${quote(solid)} --keep ${keep}`};
  }
  case 'extend':{
   const [amount,...others]=rest;if(!amount)throw new Error(usage.extend());
   const {words,values}=readOptions(others,['--side'],[],usage.extend),sheets=sheetsOf(session,words),size=scalar(amount.value);
   if(sheets.length!==1)throw new Error(t('Name or select one sheet to extend.'));
   const side=(values.get('--side')??'all').toLowerCase() as 'all'|'u0'|'u1'|'v0'|'v1';
   if(!['all','u0','u1','v0','v1'].includes(side))throw new Error(t('Extend all sides of a sheet, or one side: u0, u1, v0 or v1.'));
   return {kind:'feature',entries:[{source:sheets[0],settings:{operation:'extend',size,keep:side}}],invocation:`surface extend ${quote(String(size))} ${quote(sheets[0])}${side!=='all'?` --side ${side}`:''}`};
  }
  case 'edit':{
   const {words,values}=readOptions(rest,['--thickness','--radius','--both','--gap','--keep','--side','--distance','--direction','--tolerance'],[],usage.edit);
   if(words.length!==1||!values.size)throw new Error(usage.edit());
   const id=surfaceNode(doc,words[0].value),node=doc.nodes[id],invocation=`surface edit ${quote(id)}${[...values].map(([option,text])=>` ${option} ${quote(text)}`).join('')}`;
   const wrong=(option:string)=>new Error(t`${node.name} has no ${option}.`);
   if(node.kind==='surface'){
    const definition={...surfaceDefinition(node)};
    for(const [option,text] of values){
     if(option==='--distance'&&node.from==='along')definition.distance=scalar(text);
     else if(option==='--direction'&&node.from==='along')definition.direction=pointOf(text);
     else if(option==='--tolerance'&&node.from==='cloud'){if(!decimal.test(text))throw new Error(usage.edit());definition.tolerance=Number(text);}
     else throw wrong(option);
    }
    checkSurfaceDefinition(definition as unknown as Record<string,unknown>,doc);
    return {kind:'edit',id,definition,invocation};
   }
   const feature=node as ExactFeature&SolidNode,settings:ExactFeatureSettings={operation:feature.operation,size:feature.size,...(feature.both?{both:true}:{}),...(feature.close?{close:true}:{}),...(feature.keep?{keep:feature.keep}:{})};
   for(const [option,text] of values){
    if(option==='--thickness'&&feature.operation==='thicken')settings.size=scalar(text);
    else if(option==='--radius'&&feature.operation==='sheet-fillet')settings.size=scalar(text);
    else if(option==='--both'&&feature.operation==='thicken'){const on=text.toLowerCase();if(on!=='on'&&on!=='off')throw new Error(usage.edit());if(on==='on')settings.both=true;else delete settings.both;}
    else if(option==='--gap'&&feature.operation==='join')settings.size=scalar(text);
    else if(option==='--keep'&&feature.operation==='split'){const side=text.toLowerCase();if(side!=='above'&&side!=='below')throw new Error(usage.edit());settings.keep=side;}
    else if(option==='--keep'&&feature.operation==='trim'){const side=text.toLowerCase();if(side!=='outside'&&side!=='inside')throw new Error(usage.edit());settings.keep=side;}
    else if(option==='--distance'&&feature.operation==='extend')settings.size=scalar(text);
    else if(option==='--side'&&feature.operation==='extend'){const side=text.toLowerCase();if(!['all','u0','u1','v0','v1'].includes(side))throw new Error(usage.edit());settings.keep=side as 'all'|'u0'|'u1'|'v0'|'v1';}
    else throw wrong(option);
   }
   return {kind:'edit',id,settings,invocation};
  }
  case 'list':{if(rest.length)throw new Error(usage.all());return {kind:'list',invocation:'surface list'};}
  default:throw new Error(usage.all());
 }
}
function surfaceNode(doc:CadDocument,name:string):string{
 const all=Object.values(doc.nodes).filter(node=>node.kind==='surface'||node.kind==='exact-feature'&&isSurfaceOperation(node.operation)),found=all.filter(node=>node.id===name),named=found.length?found:all.filter(node=>node.name===name);
 if(named.length!==1)throw new Error(named.length?t`Several surfaces are called ${name}. Give the ID (surface list shows it).`:t`There is no surface or surface feature ${name}. surface list shows them.`);
 return named[0].id;
}

/** One listed edge as a curve: lines and arcs exact, other curves as a spline through its points. */
export function edgeCurve(edge:Pick<ExactBodyEdge,'curve'|'points'>):SurfaceCurve{
 const p=edge.points.map(q=>[...q] as Vec3),n=p.length,closed=n>2&&Math.hypot(...p[0].map((v,i)=>v-p[n-1][i]))<1e-9;
 if(edge.curve==='line'||n===2)return {start:p[0],segments:[{kind:'line',to:p[n-1]}]};
 if(edge.curve==='circle'&&n>=5){
  if(closed){const half=Math.round((n-1)/2),q1=Math.round((n-1)/4),q3=Math.round(3*(n-1)/4);return {start:p[0],segments:[{kind:'arc',via:p[q1],to:p[half]},{kind:'arc',via:p[q3],to:p[0]}]};}
  return {start:p[0],segments:[{kind:'arc',via:p[Math.round((n-1)/2)],to:p[n-1]}]};
 }
 return {start:p[0],segments:[{kind:'spline',through:p.slice(1)}]};
}
const flipped=(edge:Pick<ExactBodyEdge,'curve'|'points'>)=>({curve:edge.curve,points:[...edge.points].reverse()});
/** Edges end to end, each turned to follow the one before; they must form one chain. */
export function chainEdges(edges:readonly Pick<ExactBodyEdge,'curve'|'points'>[]):Pick<ExactBodyEdge,'curve'|'points'>[]{
 const size=Math.max(1,...edges.flatMap(e=>e.points.flatMap(p=>p.map(Math.abs)))),near=1e-6*size,gap=(a:readonly number[],b:readonly number[])=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
 const left=[...edges.slice(1)],chain=[edges[0]];
 while(left.length){
  const start=chain[0].points[0],end=chain[chain.length-1].points[chain[chain.length-1].points.length-1];
  const i=left.findIndex(e=>[e.points[0],e.points[e.points.length-1]].some(p=>gap(p,end)<=near||gap(p,start)<=near));
  if(i<0)throw new Error(t('The edges chosen do not join end to end into one chain.'));
  const [e]=left.splice(i,1),a=e.points[0],b=e.points[e.points.length-1];
  if(gap(a,end)<=near)chain.push(e);else if(gap(b,end)<=near)chain.push(flipped(e));else if(gap(b,start)<=near)chain.unshift(e);else chain.unshift(flipped(e));
 }
 // The first edge may run against the rest.
 if(chain.length>1){const first=chain[0],second=chain[1],end=first.points[first.points.length-1];if(gap(end,second.points[0])>near&&gap(first.points[0],second.points[0])<=near)chain[0]=flipped(first);}
 return chain;
}
/** One chain of edges as one curve. */
function joinedCurve(chain:readonly Pick<ExactBodyEdge,'curve'|'points'>[]):SurfaceCurve{
 const curves=chain.map(edgeCurve);
 return {start:curves[0].start,segments:curves.flatMap(curve=>curve.segments)};
}

const plain:CommitWrapper=(_invocation,run)=>run();
function displays(result:ExactCommandResult){
 if(result.operation!=='feature-display')throw new Error(t('The exact kernel returned an unexpected result.'));
 return result;
}
/** The curves of a surface made from edges of a body, read off the exact kernel. */
async function curvesOf(session:CadSession,host:ExactCommandHost,from:SurfaceDefinition['from'],input:CurveInput,signal?:AbortSignal):Promise<SurfaceCurve[]>{
 if('curves' in input)return input.curves;
 if('pairs' in input){
  const bodyIds=[...new Set(input.pairs.map(p=>p.body))];
  const result=await host.run({operation:'edges',document:session.state.document,bodies:bodyIds},signal);
  if(result.operation!=='edges')throw new Error(t('The exact kernel returned an unexpected result.'));
  const byBody=new Map(result.bodies.map(b=>[b.id,b.edges]));
  return input.pairs.map(({body,edge})=>{
   const listed=byBody.get(body)??[];
   const found=typeof edge==='number'?listed[edge-1]:listed.find(e=>e.reference&&formatEdgeReference(e.reference)===formatEdgeReference(edge));
   if(!found)throw new Error(typeof edge==='number'?t`Edge ${edge} does not exist; the body has ${listed.length} edges (see the edges command).`:t`The edge ${formatEdgeReference(edge)} no longer exists on this body.`);
   return edgeCurve(found);
  });
 }
 const result=await host.run({operation:'edges',document:session.state.document,bodies:[input.body]},signal);
 if(result.operation!=='edges')throw new Error(t('The exact kernel returned an unexpected result.'));
 const listed=result.bodies[0]?.edges??[];
 const chosen=input.edges.map(edge=>{
  const found=typeof edge==='number'?listed[edge-1]:listed.find(e=>e.reference&&formatEdgeReference(e.reference)===formatEdgeReference(edge));
  if(!found)throw new Error(typeof edge==='number'?t`Edge ${edge} does not exist; the body has ${listed.length} edges (see the edges command).`:t`The edge ${formatEdgeReference(edge)} no longer exists on this body.`);
  return found;
 });
 if(from==='between')return chosen.map(edgeCurve);
 const chain=chainEdges(chosen);
 return from==='along'?[joinedCurve(chain)]:chain.map(edgeCurve);
}

const sheetSummary=(doc:CadDocument,result:Extract<ExactCommandResult,{operation:'feature-display'}>)=>result.features.flatMap(feature=>{
 const node=doc.nodes[feature.id];
 if(!feature.display.sheet||node?.kind!=='exact-feature')return [];
 const open=feature.display.openEdges?.length??0;
 return [t`${node.name}: ${open} edges are still open (red). Join the missing pieces, or close flat openings with surface close. Until then it is a sheet.`];
});

export interface SurfaceCommandOutput extends ExactEditOutput {readonly ids?:readonly string[]}
export async function runSurfaceCommand(session:CadSession,host:ExactCommandHost|undefined,command:SurfaceCommand,options:{signal?:AbortSignal;record?:CommitWrapper}={}):Promise<SurfaceCommandOutput>{
 if(command.kind==='list')return {output:listSurfaces(session.state.document),edited:false,invocation:command.invocation};
 if(!host)throw new Error(t('The exact kernel is not available in this host.'));
 const record=options.record??plain,revision=session.state.revision,trial=createCadSession(session.state.document);
 const changed=()=>{if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));};
 if(command.kind==='edit'&&command.settings){trial.dispose();return editExactFeatureWithKernel(session,host,command.id,command.settings,{...options,invocation:command.invocation});}
 try{
  if(command.kind==='make'){
   const curves=command.input?await curvesOf(session,host,command.from,command.input,options.signal):undefined;
   const definition:SurfaceDefinition={...command.definition,...(curves?{curves}:{})},id=newId();
   checkSurfaceDefinition(definition as unknown as Record<string,unknown>,session.state.document);
   trial.addSurface({definition,id,...(command.name?{name:command.name}:{})});
   const result=displays(await host.run({operation:'feature-display',document:trial.state.document,bodies:[id]},options.signal));changed();
   const invocation=command.input&&!('curves' in command.input)?`surface ${command.from} --json ${quote(JSON.stringify(definition))}${command.name?` --name ${quote(command.name)}`:''}`:command.invocation;
   record(invocation,()=>session.withKernel(result.kernel,()=>session.addSurface({definition,id,...(command.name?{name:command.name}:{}),display:result.features[0].display})));
   return {output:[t`Surface (${kernelLabel(result.kernel)}):`,...featureLines(result)].join('\n')+timingLine(result.timing).join(''),edited:true,kernel:result.kernel,invocation,ids:[id]};
  }
  if(command.kind==='edit'){
   const before=new Set(staleExactFeatures(session.state.document));
   trial.editSurface(command.id,command.definition!);
   const above=staleExactFeatures(trial.state.document).filter(key=>key!==command.id&&!before.has(key));
   let result:ReturnType<typeof displays>,groupNote:string|undefined;
   try{result=displays(await host.run({operation:'feature-display',document:trial.state.document,bodies:[command.id,...above]},options.signal));}
   catch(error){
    groupNote=above.length?edgeGroupChangedOn(error,above):undefined;
    if(!groupNote)throw error;
    result=displays(await host.run({operation:'feature-display',document:trial.state.document,bodies:[command.id]},options.signal));
   }
   changed();
   record(command.invocation,()=>session.withKernel(result.kernel,()=>session.editSurface(command.id,command.definition!,result.features[0].display,groupNote?[]:result.features.slice(1))));
   return {output:[t`Edited surface (${kernelLabel(result.kernel)}):`,...featureLines(result),...(groupNote?[groupNote]:[])].join('\n')+timingLine(result.timing).join(''),edited:true,kernel:result.kernel,invocation:command.invocation};
  }
  const entries=command.entries.map(entry=>({...entry,id:newId()}));
  trial.addSurfaceFeatures(entries);
  const result=displays(await host.run({operation:'feature-display',document:trial.state.document,bodies:entries.map(entry=>entry.id)},options.signal));changed();
  const shown=new Map(result.features.map(feature=>[feature.id,feature.display]));
  record(command.invocation,()=>session.withKernel(result.kernel,()=>session.addSurfaceFeatures(entries.map(entry=>({...entry,display:shown.get(entry.id)})))));
  const operation=entries[0].settings.operation,label=operation==='thicken'?t('Thickened sheet'):operation==='join'?t('Joined sheets'):operation==='sheet-fillet'?t('Filleted sheets'):operation==='trim'?t('Trimmed sheet'):operation==='extend'?t('Extended sheet'):t('Cut with a sheet');
  return {output:[t`${label} (${kernelLabel(result.kernel)}):`,...featureLines(result),...sheetSummary(session.state.document,result)].join('\n')+timingLine(result.timing).join(''),edited:true,kernel:result.kernel,invocation:command.invocation,ids:entries.map(entry=>entry.id)};
 }finally{trial.dispose();}
}
const shown=(value:number)=>String(Number(value.toPrecision(6))+0);
/** Every sheet and surface feature of the model. */
export function listSurfaces(doc:CadDocument):string{
 const lines=Object.values(doc.nodes).flatMap(node=>{
  if(node.kind==='surface'){
   const open=node.display?.openEdges?.length,fit=node.display?.fit;
   return [t`  ${node.name} (${node.id}): sheet ${node.from}${open!==undefined?` · ${t`${open} open edges`}`:''}${fit?` · ${t`points up to ${shown(fit.maxDistance)} mm from it`}`:''}${doc.roots.includes(node.id)?'':` · ${t('used')}`}`];
  }
  if(node.kind!=='exact-feature'||!isSurfaceOperation(node.operation))return [];
  const what=node.operation==='thicken'?`thicken ${node.size}${node.both?' --both':''}`:node.operation==='join'?`join ${[node.source,...(node.others??[])].map(id=>doc.nodes[id]?.name??id).map(quote).join(' ')}${node.close?' --close':''}`:node.operation==='sheet-fillet'?`fillet ${node.size} ${[node.source,...(node.others??[])].map(id=>doc.nodes[id]?.name??id).map(quote).join(' ')}`:node.operation==='trim'?`trim --with ${quote(doc.nodes[node.others![0]]?.name??'')} --keep ${node.keep??'outside'}`:node.operation==='extend'?`extend ${node.size}${node.keep&&node.keep!=='all'?` --side ${node.keep}`:''}`:`cut --with ${quote(doc.nodes[node.others![0]]?.name??'')} --keep ${node.keep??'above'}`;
  const state=isSheetNode(doc,node.id)?t`open sheet, ${node.display?.openEdges?.length??0} open edges`:t('solid');
  return [`  ${node.name} (${node.id}): ${what} · ${state}`];
 });
 return lines.length?[t('Surfaces:'),...lines].join('\n'):t('The model has no surfaces. Make one with surface grid, cloud, between, along or fill.');
}
