// SPDX-License-Identifier: BSD-3-Clause
/**
 * `sheetmetal …`: sheet metal by command (sheet-metal.ts). `plate`, `flange`, `bend` and `cut` add a feature, `edit` changes
 * one and rebuilds what stands on it, `list` names the features of a body, `flat` unfolds it: the bend table and, with
 * `--dxf`, the drawing for cutting. Lengths are millimetres, angles degrees; a number may be a formula of the model's
 * parameters. Like the other exact commands they run on the exact kernel of the host.
 */
import {t} from './i18n.js';
import {commandTokens} from './command-arguments.js';
import type {CommandToken} from './command-arguments.js';
import {constructionInputs,newId} from './document.js';
import type {CadDocument,SolidNode} from './document.js';
import {featureValue} from './features.js';
import type {FeatureScalar,PlanarSketch} from './features.js';
import {evaluateExactFeature,EXACT_FEATURE_SETTING_KEYS} from './exact-feature.js';
import type {ExactFaceChoice,ExactFeature,ExactFeatureSettings} from './exact-feature.js';
import {checkEdgeReferences,formatEdgeReference,isEdgeReferences,isExactFaceName,parseEdgeReference} from './exact-edge-references.js';
import type {ExactEdgeReference} from './exact-edge-references.js';
import {commitSheetPlate,editExactFeatureWithKernel,kernelLabel,parseFaceNormal,resolveExactTargets,runExactFeatureCommand,timingLine} from './exact-commands.js';
import type {CommitWrapper,ExactCommandFile,ExactCommandHost,ExactKernelReport,ParsedExactFeatureCommand} from './exact-commands.js';
import {attributedExport,attributionLines} from './attributed-export.js';
import {DEFAULT_K_FACTOR,HEM_KINDS,RELIEF_KINDS,isSheetMetalOperation} from './sheet-metal.js';
import type {BendPosition,BendReport,CutoutLoop,FlatPatternReport,FlatPatternRequest,HemKind,ReliefKind,SheetKFactor} from './sheet-metal.js';
import type {CadSession} from './session.js';

export const DXF_MIME='image/vnd.dxf';
const usage={
 plate:()=>t('Usage: sheetmetal plate <width>x<depth>x<thickness>, sheetmetal plate <thickness> --sketch "name"|id, or sheetmetal plate "body"|id for a flat plate that is there; then [--radius <mm>] [--k <0…1>|din6935].'),
 flange:()=>t('Usage: sheetmetal flange <length> ["body"|id] [--angle <degrees>] [--position inward|edge] [--radius <mm>] [--k <0…1>|din6935] edges <number|reference> … (numbers as the edges command lists them). The outside size stays (inward), or the bend starts at the edge and the part grows (edge). The length is measured outside, from where the outside planes meet. --inset <start>,<end> leaves the edge free at its ends (a flange over part of it); then --relief rectangular|round|tear [--relief-width <mm>] [--relief-depth <mm>] shapes the slots beside the bend. --corner-relief rectangular|tear [--corner-size <mm>] cuts a relief where its bend line meets that of a flange already there, measured from where the two lines meet.'),
 bend:()=>t('Usage: sheetmetal bend <angle> ["body"|id] --line X1,Y1,X2,Y2 [--on <face>] [--moves left|right] [--radius <mm>] [--k <0…1>|din6935].'),
 hem:()=>t('Usage: sheetmetal hem single|double <length> --gap <mm>, or sheetmetal hem rolled|teardrop <inside radius> [--angle <degrees>] [--gap <mm>] (teardrop: the gap between its end and the sheet); then ["body"|id] [--k <0…1>|din6935] edges <number|reference> …. A hem keeps the outside size: the sheet is cut back by as far as its fold reaches out.'),
 cut:()=>t('Usage: sheetmetal cut ["body"|id] --circle <diameter>|--rect <width>x<height>|--sketch "name"|id [--at X,Y] [--turn <degrees>] [--on <face>].'),
 edit:()=>t('Usage: sheetmetal edit <feature name|id> [--thickness <mm>] [--length <mm>] [--angle <degrees>] [--position inward|edge] [--radius <mm>] [--k <0…1>|din6935] [--line X1,Y1,X2,Y2] [--moves left|right] [--at X,Y] [--size <mm>] [--height <mm>] [--turn <degrees>] [--kind single|double|rolled|teardrop] [--gap <mm>].'),
 flat:()=>t('Usage: sheetmetal flat ["body"|id] [--dxf [--bend-lines] [--kerf <mm>] [--non-commercial]] [--k <0…1>|din6935].'),
 all:()=>t('Usage: sheetmetal plate|flange|hem|bend|cut|edit|list|flat …. Type help sheetmetal.'),
};
export type SheetCommand=
 |{readonly kind:'feature';readonly parsed:ParsedExactFeatureCommand}
 |{readonly kind:'plate';readonly sketch:string|PlanarSketch['profile'];readonly thickness:FeatureScalar;readonly settings:ExactFeatureSettings;readonly invocation:string}
 |{readonly kind:'edit';readonly id:string;readonly settings:ExactFeatureSettings;readonly thickness?:FeatureScalar;readonly invocation:string}
 |{readonly kind:'list';readonly body:string;readonly invocation:string}
 |{readonly kind:'flat';readonly body:string;readonly request:FlatPatternRequest;readonly nonCommercial:boolean;readonly invocation:string};

const quote=(value:string)=>/^[A-Za-z0-9_.,:#~/+@-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
const number=(value:number)=>String(Number(value.toPrecision(12))+0);
const written=(value:FeatureScalar)=>typeof value==='number'?number(value):value;
/** `10x20x2`, or with spaces where there are formulas. */
const bySize=(values:readonly FeatureScalar[])=>values.map(written).join(values.every(v=>typeof v==='number')?'x':' x ');
const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

/** The options after the sub-command, with their values, and the words that belong to none. */
function readOptions(tokens:readonly CommandToken[],valued:readonly string[],flags:readonly string[],message:()=>string):{words:CommandToken[];values:Map<string,string>;flags:Set<string>;edges?:string[]}{
 const words:CommandToken[]=[],values=new Map<string,string>(),found=new Set<string>();let edges:string[]|undefined;
 for(let i=0;i<tokens.length;i++){
  const token=tokens[i],word=token.quoted?'':token.value.toLowerCase();
  if(word.startsWith('--')){
   if(flags.includes(word)){found.add(word);continue;}
   const next=tokens[++i];
   if(!valued.includes(word)||!next||values.has(word))throw new Error(message());
   values.set(word,next.value);
  }else if(edges)edges.push(token.value);
  else if(word==='edges'&&valued.includes('edges'))edges=[];
  else words.push(token);
 }
 return {words,values,flags:found,...(edges?{edges}:{})};
}
export function parseSheetCommand(session:CadSession,tail:string):SheetCommand{
 const doc=session.state.document,[head,...rest]=commandTokens(tail),action=head&&!head.quoted?head.value.toLowerCase():'';
 const scalar=(text:string,unit:'mm'|'deg'='mm'):FeatureScalar=>{const value=text.trim();if(decimal.test(value))return Number(value);featureValue(value,doc,unit);return value;};
 const list=(text:string,count:number,message:()=>string)=>{const parts=text.split(',');if(parts.length!==count||parts.some(p=>!p.trim()))throw new Error(message());return parts.map(p=>scalar(p));};
 const size=(text:string,count:number)=>{const parts=text.trim().split(/\s+[x×]\s+|(?<=[\d)])[x×](?=[\d(.])/i);return parts.length===count&&parts.every(p=>p.trim())?parts.map(p=>scalar(p)):undefined;};
 const kFactor=(text:string):SheetKFactor=>text.trim().toLowerCase()==='din6935'?'din6935':scalar(text);
 const face=(text:string):ExactFaceChoice=>isExactFaceName(text)?{face:text}:{faceNormal:parseFaceNormal(text),outermost:true};
 const moves=(text:string)=>{const side=text.toLowerCase();if(side!=='left'&&side!=='right')throw new Error(t('Choose the side of the bend line that moves: left or right.'));return side as 'left'|'right';};
 const position=(text:string)=>{const value=text.toLowerCase();if(value!=='inward'&&value!=='edge')throw new Error(t('Say where a flange bends: inward (the outside size stays) or edge (the bend starts at the edge and the part grows).'));return value as BendPosition;};
 const body=(words:readonly CommandToken[],message:()=>string):string=>{
  if(words.length>1)throw new Error(message());
  const found=words.length?resolveExactTargets(session,JSON.stringify(words[0].value)):session.state.selection.filter(id=>doc.roots.includes(id)),only=found.length?found:doc.roots.filter(id=>!words.length&&isSheet(doc,id));
  if(only.length!==1)throw new Error(t('Name or select one sheet-metal body.'));
  return only[0];
 };
 const partialOf=(values:ReadonlyMap<string,string>):Pick<ExactFeatureSettings,'inset'|'relief'|'cornerRelief'>=>{
  const inset=values.has('--inset')?list(values.get('--inset')!,2,usage.flange) as [FeatureScalar,FeatureScalar]:undefined,kind=values.get('--relief')?.toLowerCase();
  if(kind!==undefined&&!RELIEF_KINDS.includes(kind as ReliefKind))throw new Error(t('A relief is rectangular, round or tear, with a width of at least 0.01 mm and a depth of 0 mm or more.'));
  const size=(key:string)=>{if(!values.has(key))return undefined;const value=Number(values.get(key));if(!Number.isFinite(value))throw new Error(usage.flange());return value;},width=size('--relief-width'),depth=size('--relief-depth');
  const relief=kind!==undefined||width!==undefined||depth!==undefined?{kind:(kind??'rectangular') as ReliefKind,...(width!==undefined?{width}:{}),...(depth!==undefined?{depth}:{})}:undefined;
  const corner=values.get('--corner-relief')?.toLowerCase(),cornerSize=size('--corner-size');
  if(corner!==undefined&&!RELIEF_KINDS.includes(corner as ReliefKind))throw new Error(t('A corner relief is rectangular or tear, with a size from 0.05 to 1000 mm, measured from where the two bend lines meet.'));
  const cornerRelief=corner!==undefined||cornerSize!==undefined?{kind:(corner??'rectangular') as ReliefKind,...(cornerSize!==undefined?{size:cornerSize}:{})}:undefined;
  return {...(inset?{inset}:{}),...(relief?{relief}:{}),...(cornerRelief?{cornerRelief}:{})};
 };
 const bending=(values:ReadonlyMap<string,string>):Pick<ExactFeatureSettings,'radius'|'kFactor'>=>({...(values.has('--radius')?{radius:scalar(values.get('--radius')!)}:{}),...(values.has('--k')?{kFactor:kFactor(values.get('--k')!)}:{})});
 const sketchOf=(name:string):PlanarSketch=>{const sketches=Object.values(doc.sketches??{}),found=sketches.filter(s=>s.id===name),named=found.length?found:sketches.filter(s=>s.name===name);if(named.length!==1)throw new Error(t`Choose one sketch by its ID or unique name: ${name}`);return named[0];};
 const checked=(settings:ExactFeatureSettings)=>{evaluateExactFeature({...settings,kind:'exact-feature',featureVersion:1,source:'',id:'sheet'} as ExactFeature&{id:string},doc);return settings;};
 const feature=(settings:ExactFeatureSettings,target:string,options:string,main:string,pendingEdges?:(number|ExactEdgeReference)[]):SheetCommand=>{
  if(!pendingEdges)checked(settings);
  return {kind:'feature',parsed:{operation:settings.operation,settings,bodies:[target],invocation:`sheetmetal ${main}${options}`,...(pendingEdges?{pendingEdges}:{})}};
 };
 switch(action){
  case 'plate':{
   const {words,values}=readOptions(rest,['--sketch','--radius','--k'],[],usage.plate);
   if(words.length!==1)throw new Error(usage.plate());
   const [word]=words,outline=word.quoted&&doc.roots.some(id=>id===word.value||doc.nodes[id].name===word.value)?undefined:size(word.value,3),{radius,kFactor:k=DEFAULT_K_FACTOR}=bending(values),given=`${radius!==undefined?` --radius ${quote(written(radius))}`:''} --k ${quote(written(k))}`;
   if(outline||values.has('--sketch')){
    const thickness=outline?outline[2]:scalar(word.value),settings=checked({operation:'sheet',size:radius??thickness,kFactor:k});
    const sketch=outline?{kind:'rectangle' as const,id:newId(),width:outline[0],depth:outline[1]}:sketchOf(values.get('--sketch')!).id;
    if(outline&&values.has('--sketch'))throw new Error(usage.plate());
    return {kind:'plate',sketch,thickness,settings,invocation:`sheetmetal plate ${quote(outline?bySize(outline):written(thickness))}${outline?'':` --sketch ${quote(sketch as string)}`}${given}`};
   }
   const target=body(words,usage.plate);
   if(radius===undefined)throw new Error(t('Give the inside radius its bends use with --radius.'));
   return feature({operation:'sheet',size:radius,kFactor:k},target,given,`plate ${quote(target)}`);
  }
  case 'flange':{
   const [length,...others]=rest;if(!length)throw new Error(usage.flange());
   const {words,values,edges}=readOptions(others,['edges','--angle','--position','--radius','--k','--inset','--relief','--relief-width','--relief-depth','--corner-relief','--corner-size'],[],usage.flange);
   if(!edges?.length)throw new Error(usage.flange());
   const target=body(words,usage.flange),chosen=edges.map(edge=>{if(!/^\d+$/.test(edge))return parseEdgeReference(edge);if(Number(edge)<1)throw new Error(t`Edge numbers start at 1: ${edge}`);return Number(edge);});
   const angle=values.has('--angle')?scalar(values.get('--angle')!,'deg'):90,bend=bending(values),partial=partialOf(values),settings:ExactFeatureSettings={operation:'flange',size:scalar(length.value),angle,bendPosition:position(values.get('--position')??'inward'),...bend,...partial};
   const main=`flange ${quote(written(settings.size))} ${quote(target)} --angle ${quote(written(angle))} --position ${settings.bendPosition}${bendText(bend)}${partialText(partial)} edges`;
   if(chosen.every(edge=>typeof edge!=='number')){const references=checkEdgeReferences({references:chosen}).references;return feature({...settings,edges:{references}},target,` ${references.map(formatEdgeReference).join(' ')}`,main);}
   return feature({...settings,edges:'all'},target,'',main,chosen);
  }
  case 'hem':{
   const [kindWord,given,...others]=rest,kind=kindWord?.value.toLowerCase();if(!given||!HEM_KINDS.includes(kind as HemKind))throw new Error(usage.hem());
   const {words,values,edges}=readOptions(others,['edges','--gap','--angle','--k'],[],usage.hem);
   if(!edges?.length)throw new Error(usage.hem());
   const target=body(words,usage.hem),chosen=edges.map(edge=>{if(!/^\d+$/.test(edge))return parseEdgeReference(edge);if(Number(edge)<1)throw new Error(t`Edge numbers start at 1: ${edge}`);return Number(edge);});
   const gap=values.has('--gap')?scalar(values.get('--gap')!):undefined,angle=values.has('--angle')?scalar(values.get('--angle')!,'deg'):undefined,k=values.has('--k')?kFactor(values.get('--k')!):undefined;
   const settings:ExactFeatureSettings={operation:'hem',hem:kind as HemKind,size:scalar(given.value),...(gap!==undefined?{gap}:{}),...(angle!==undefined?{angle}:{}),...(k!==undefined?{kFactor:k}:{})};
   const main=`hem ${kind} ${quote(written(settings.size))} ${quote(target)}${gap!==undefined?` --gap ${quote(written(gap))}`:''}${angle!==undefined?` --angle ${quote(written(angle))}`:''}${k!==undefined?` --k ${quote(written(k))}`:''} edges`;
   if(chosen.every(edge=>typeof edge!=='number')){const references=checkEdgeReferences({references:chosen}).references;return feature({...settings,edges:{references}},target,` ${references.map(formatEdgeReference).join(' ')}`,main);}
   return feature({...settings,edges:'all'},target,'',main,chosen);
  }
  case 'bend':{
   const [angle,...others]=rest;if(!angle)throw new Error(usage.bend());
   const {words,values}=readOptions(others,['--line','--on','--moves','--radius','--k'],[],usage.bend);
   if(!values.has('--line'))throw new Error(usage.bend());
   const target=body(words,usage.bend),bend=bending(values),line=list(values.get('--line')!,4,usage.bend) as [FeatureScalar,FeatureScalar,FeatureScalar,FeatureScalar],side=moves(values.get('--moves')??'right'),on=values.has('--on')?face(values.get('--on')!):undefined;
   const settings:ExactFeatureSettings={operation:'bend',size:scalar(angle.value,'deg'),line,moves:side,...(on?{on}:{}),...bend};
   return feature(settings,target,` --line ${quote(line.map(written).join(','))}${on?` --on ${quote(values.get('--on')!)}`:''} --moves ${side}${bendText(bend)}`,`bend ${quote(written(settings.size))} ${quote(target)}`);
  }
  case 'cut':{
   const {words,values}=readOptions(rest,['--circle','--rect','--sketch','--at','--turn','--on'],[],usage.cut),shapes=['--circle','--rect','--sketch'].filter(key=>values.has(key));
   if(shapes.length!==1)throw new Error(usage.cut());
   const target=body(words,usage.cut),text=values.get(shapes[0])!,at=(values.has('--at')?list(values.get('--at')!,2,usage.cut):[0,0]) as [FeatureScalar,FeatureScalar],angle=values.has('--turn')?scalar(values.get('--turn')!,'deg'):undefined,on=values.has('--on')?face(values.get('--on')!):undefined;
   let shape:Pick<ExactFeatureSettings,'size'|'height'|'loops'>;
   if(shapes[0]==='--circle')shape={size:scalar(text)};
   else if(shapes[0]==='--rect'){const sides=size(text,2);if(!sides)throw new Error(usage.cut());shape={size:sides[0],height:sides[1]};}
   else shape=cutoutFromSketch(sketchOf(text));
   return feature({operation:'cutout',...shape,at,...(angle!==undefined?{angle}:{}),...(on?{on}:{})},target,` ${shapes[0]} ${quote(text)} --at ${quote(at.map(written).join(','))}${angle!==undefined?` --turn ${quote(written(angle))}`:''}${on?` --on ${quote(values.get('--on')!)}`:''}`,`cut ${quote(target)}`);
  }
  case 'edit':{
   const {words,values}=readOptions(rest,['--thickness','--length','--angle','--position','--radius','--k','--line','--moves','--at','--size','--height','--turn','--on','--kind','--gap','--inset','--relief','--relief-width','--relief-depth','--corner-relief','--corner-size'],[],usage.edit);
   const partial=partialOf(values);
   if(words.length!==1||!values.size)throw new Error(usage.edit());
   const id=sheetFeature(doc,words[0].value),node=doc.nodes[id] as ExactFeature&SolidNode,settings=Object.fromEntries(EXACT_FEATURE_SETTING_KEYS.filter(key=>node[key]!==undefined).map(key=>[key,node[key]])) as unknown as ExactFeatureSettings;
   const wrong=(option:string)=>new Error(t`${node.name} has no ${option}.`);let thickness:FeatureScalar|undefined;
   for(const [option,text] of values){
    if(option==='--k')settings.kFactor=kFactor(text);
    else if(option==='--thickness'&&node.operation==='sheet')thickness=scalar(text);
    else if(option==='--radius'){if(node.operation==='sheet'||node.operation==='hem')settings.size=scalar(text);else settings.radius=scalar(text);}
    else if(option==='--length'&&(node.operation==='flange'||node.operation==='hem'))settings.size=scalar(text);
    else if(option==='--angle'&&node.operation==='flange')settings.angle=scalar(text,'deg');
    else if(option==='--position'&&node.operation==='flange')settings.bendPosition=position(text);
    else if(option==='--inset'&&node.operation==='flange')settings.inset=partial.inset;
    else if((option==='--corner-relief'||option==='--corner-size')&&node.operation==='flange')settings.cornerRelief={...settings.cornerRelief,...partial.cornerRelief!};
    else if((option==='--relief'||option==='--relief-width'||option==='--relief-depth')&&node.operation==='flange')settings.relief={...settings.relief,...partial.relief!};
    else if(option==='--angle'&&node.operation==='bend')settings.size=scalar(text,'deg');
    else if(option==='--line'&&node.operation==='bend')settings.line=list(text,4,usage.edit) as [FeatureScalar,FeatureScalar,FeatureScalar,FeatureScalar];
    else if(option==='--moves'&&node.operation==='bend')settings.moves=moves(text);
    else if(option==='--at'&&node.operation==='cutout')settings.at=list(text,2,usage.edit) as [FeatureScalar,FeatureScalar];
    else if(option==='--size'&&node.operation==='cutout')settings.size=scalar(text);
    else if(option==='--height'&&node.operation==='cutout')settings.height=scalar(text);
    else if(option==='--turn'&&node.operation==='cutout')settings.angle=scalar(text,'deg');
    else if(option==='--on'&&(node.operation==='cutout'||node.operation==='bend'))settings.on=face(text);
    else if((option==='--length'||option==='--radius'||option==='--size')&&node.operation==='hem')settings.size=scalar(text);
    else if(option==='--angle'&&node.operation==='hem')settings.angle=scalar(text,'deg');
    else if(option==='--gap'&&node.operation==='hem')settings.gap=scalar(text);
    else if(option==='--kind'&&node.operation==='hem'){const kind=text.toLowerCase();if(!HEM_KINDS.includes(kind as HemKind))throw new Error(t('Choose the kind of hem: single, double, rolled or teardrop.'));settings.hem=kind as HemKind;if(kind==='single'||kind==='double')delete settings.angle;}
    else throw wrong(option);
   }
   checked(settings);
   return {kind:'edit',id,settings,...(thickness!==undefined?{thickness}:{}),invocation:`sheetmetal edit ${quote(id)}${[...values].map(([option,text])=>` ${option} ${quote(text)}`).join('')}`};
  }
  case 'list':{const {words}=readOptions(rest,[],[],usage.all),target=body(words,usage.all);return {kind:'list',body:target,invocation:`sheetmetal list ${quote(target)}`};}
  case 'flat':{
   const {words,values,flags}=readOptions(rest,['--k','--kerf'],['--dxf','--bend-lines','--non-commercial'],usage.flat),dxf=flags.has('--dxf'),bendLines=flags.has('--bend-lines'),nonCommercial=flags.has('--non-commercial');
   if(!dxf&&(bendLines||nonCommercial||values.has('--kerf')))throw new Error(usage.flat());
   const target=body(words,usage.flat),given=values.has('--k')?kFactor(values.get('--k')!):undefined,k=given===undefined||given==='din6935'?given:featureValue(given,doc);
   if(typeof k==='number'&&!(k>=0&&k<=1))throw new Error(t('The K-factor must be between 0 (inside) and 1 (outside).'));
   const kerf=values.has('--kerf')?Number(values.get('--kerf')!.replace(',','.')):undefined;
   if(kerf!==undefined&&(!Number.isFinite(kerf)||kerf<0||kerf>5))throw new Error(t('The laser kerf must be between 0 and 5 mm.'));
   if(dxf)attributedExport(doc,'dxf',{rootIds:[target],nonCommercial});
   return {kind:'flat',body:target,request:{dxf,bendLines,order:true,...(k!==undefined?{kFactor:k}:{}),...(kerf!==undefined&&kerf>0?{kerfMm:kerf}:{})},nonCommercial,invocation:`sheetmetal flat ${quote(target)}${dxf?' --dxf':''}${bendLines?' --bend-lines':''}${kerf!==undefined&&kerf>0?` --kerf ${number(kerf)}`:''}${nonCommercial?' --non-commercial':''}${k!==undefined?` --k ${written(k)}`:''}`};
  }
  default:throw new Error(usage.all());
 }
}
const partialText=({inset,relief,cornerRelief}:Pick<ExactFeatureSettings,'inset'|'relief'|'cornerRelief'>)=>`${inset?` --inset ${quote(inset.map(written).join(','))}`:''}${relief?` --relief ${relief.kind}${relief.width!==undefined?` --relief-width ${number(relief.width)}`:''}${relief.depth!==undefined?` --relief-depth ${number(relief.depth)}`:''}`:''}${cornerRelief?` --corner-relief ${cornerRelief.kind}${cornerRelief.size!==undefined?` --corner-size ${number(cornerRelief.size)}`:''}`:''}`;
const bendText=({radius,kFactor}:Pick<ExactFeatureSettings,'radius'|'kFactor'>)=>`${radius!==undefined?` --radius ${quote(written(radius))}`:''}${kFactor!==undefined?` --k ${quote(written(kFactor))}`:''}`;
/** Whether a body is sheet metal: its first input, and the first input of that, lead to a sheet. */
export const isSheet=(doc:CadDocument,id:string):boolean=>sheetFeatures(doc,id).length>0;
/** The sheet-metal features a body is made of, first to last. */
export function sheetFeatures(doc:CadDocument,id:string):string[]{
 const found:string[]=[],seen=new Set<string>();
 for(let at:string|undefined=id;at&&!seen.has(at);at=constructionInputs(doc.nodes[at])[0]){seen.add(at);const node=doc.nodes[at];if(node?.kind==='exact-feature'&&isSheetMetalOperation(node.operation))found.unshift(at);}
 return found;
}
function sheetFeature(doc:CadDocument,name:string):string{
 const all=Object.values(doc.nodes).filter(node=>node.kind==='exact-feature'&&isSheetMetalOperation(node.operation)),found=all.filter(node=>node.id===name),named=found.length?found:all.filter(node=>node.name===name);
 if(named.length!==1)throw new Error(named.length?t`Several sheet-metal features are called ${name}. Give the ID (sheetmetal list shows it).`:t`There is no sheet-metal feature ${name}. sheetmetal list shows them.`);
 return named[0].id;
}
/** A closed sketch as the shape of a cut-out. Dimensions and formulas of rectangles and circles stay; an outline is
 * copied as it is drawn now. */
export function cutoutFromSketch(sketch:PlanarSketch):Pick<ExactFeatureSettings,'size'|'height'|'loops'>{
 const p=sketch.profile,outline=({points,bulges}:{points:readonly (readonly number[])[];bulges?:readonly number[]}):CutoutLoop=>({kind:'outline',points:points.map(([x,y])=>[x,y]),...(bulges?{bulges:[...bulges]}:{})});
 switch(p.kind){
  case 'rectangle':return {size:p.width,height:p.depth};
  case 'circle':return {size:1,loops:[{kind:'circle',center:p.center?[...p.center] as [number,number]:[0,0],radius:p.radius}]};
  case 'outline':return {size:1,loops:[outline(p)]};
  case 'region':return {size:1,loops:p.loops.map(loop=>loop.kind==='circle'?{kind:'circle',center:[...loop.center] as [FeatureScalar,FeatureScalar],radius:loop.radius}:outline(loop))};
  default:throw new Error(t('Choose a closed sketch for a cut-out.'));
 }
}

const shown=(value:number,digits=3)=>String(Number(value.toFixed(digits))+0);
/** The flat size, the bend table and what is wrong with the flat, as text. */
export function formatFlatPattern(flat:FlatPatternReport):string{
 const source=(bend:FlatPatternReport['bends'][number])=>bend.kSource==='din6935'?t('DIN 6935'):bend.kSource==='assumed'?t('assumed, the body carries none'):'';
 return [t`${flat.name}: flat ${shown(flat.size[0],6)} × ${shown(flat.size[1],6)} mm, ${shown(flat.thickness)} mm thick, ${shown(flat.area)} mm², ${flat.bends.length} bends`,
  ...flat.bends.map((bend,i)=>{const note=source(bend);return t`  ${i+1}: ${bend.name??t('bend')} · ${shown(bend.angle)}° ${bend.direction==='up'?t('up'):t('down')} · inside radius ${shown(bend.radius)} mm · K ${shown(bend.kFactor,4)}${note?` (${note})`:''} · allowance ${shown(bend.allowance,5)} mm · ${shown(bend.length)} mm long · at ${bend.line.map(p=>p.map(v=>shown(v)).join(',')).join(' – ')}`;}),
  ...flat.overlaps.map(({names,area})=>names[0]===names[1]?t`  Overlap: parts of ${names[0]} lie on each other in the flat (${shown(area)} mm²). It cannot be cut from one sheet.`:t`  Overlap: ${names[0]} and ${names[1]} lie on each other in the flat (${shown(area)} mm²). They cannot be cut from one sheet.`),
  ...bendOrderLines(flat)].join('\n');
}
/** One sheet-metal body's bend table for a drawing sheet: its flat pattern, or why it could not be laid flat. */
export interface DrawingBendTable {readonly id:string;readonly name:string;readonly flat?:FlatPatternReport;readonly error?:string}
/** The bend tables of every sheet-metal body of a model, for drawing sheets that show them (document version 70). */
export async function drawingBendTables(doc:CadDocument,host:ExactCommandHost,signal?:AbortSignal):Promise<DrawingBendTable[]>{
 const tables:DrawingBendTable[]=[];
 for(const id of doc.roots.filter(root=>isSheet(doc,root))){
  try{
   const result=await host.run({operation:'flat-pattern',document:doc,bodies:[id],flat:{order:true}},signal);
   if(result.operation!=='flat-pattern')throw new Error(t('The exact kernel returned an unexpected result.'));
   const {outline:_outline,regions:_regions,dxf:_dxf,...flat}=result.bodies[0];
   tables.push({id,name:doc.nodes[id].name,flat:{...flat,outline:[],bends:flat.bends.map(({marks:_marks,...bend})=>bend),overlaps:flat.overlaps.map(({marks:_marks,...overlap})=>overlap)}});
  }catch(error){if(signal?.aborted)throw error;tables.push({id,name:doc.nodes[id].name,error:error instanceof Error?error.message:String(error)});}
 }
 return tables;
}
/** The bend order in words: called an order only when it was checked. */
export function bendOrderLines(flat:Pick<FlatPatternReport,'bends'|'order'>):string[]{
 const order=flat.order;if(!order)return [];
 const name=(i:number)=>i>=0&&flat.bends[i]?`${i+1} ${flat.bends[i].name??t('bend')}`:t('a bend');
 const runs=order.blocked.map(({bend,by})=>t`${name(bend)} runs into ${by}`).join('; ');
 if(!order.steps)return [t`  No bend order found: ${runs}.`];
 return [t`  Bend order, checked: ${order.steps.map(i=>String(i+1)).join(', ')} (each bend from the flat without the part running into itself or an earlier flange; the press brake's tools are not checked).`,
  ...(runs?[t`  Not in the order the features were made: ${runs}.`]:[])];
}
/** The values a bend was built with, and for a flange where it bends. */
export function formatBendReport(bend:BendReport):string{
 const k=`${shown(bend.kFactor,4)}${bend.kSource==='din6935'?` (${t('DIN 6935')})`:''}`,values=t`  Inside radius ${shown(bend.radius)} mm, K-factor ${k}, bend allowance ${shown(bend.allowance,5)} mm.`;
 return values+(bend.bendPosition==='inward'?' '+t`The outside size stays (inward): the sheet was cut back by ${shown(bend.cutBack??0)} mm, so the outside planes meet where its edge was.`:bend.bendPosition==='edge'?' '+t('The bend starts at the edge (edge): the part grows by the bend and the flange.'):'');
}
function listSheet(doc:CadDocument,id:string):string{
 const ids=sheetFeatures(doc,id);
 if(!ids.length)throw new Error(t`${doc.nodes[id].name} is not sheet metal.`);
 return [t`${doc.nodes[id].name} (${id}): ${ids.length} sheet-metal features`,...ids.map(key=>{
  const node=doc.nodes[key] as ExactFeature&SolidNode,plate=node.operation==='sheet'?doc.nodes[node.source]:undefined,bend=bendText(node);
  const text=node.operation==='sheet'?`${plate?.kind==='extrusion'?`--thickness ${written(plate.distance)} `:''}--radius ${written(node.size)}${bend}`:node.operation==='flange'?`--length ${written(node.size)} --angle ${written(node.angle??90)} --position ${node.bendPosition}${bend}${partialText(node)} · ${isEdgeReferences(node.edges)?node.edges.references.map(formatEdgeReference).join(' '):''}`
   :node.operation==='hem'?`--kind ${node.hem} --size ${written(node.size)}${node.gap!==undefined?` --gap ${written(node.gap)}`:''}${node.angle!==undefined?` --angle ${written(node.angle)}`:''}${bend} · ${isEdgeReferences(node.edges)?node.edges.references.map(formatEdgeReference).join(' '):''}`
   :node.operation==='bend'?`--angle ${written(node.size)} --line ${node.line!.map(written).join(',')} --moves ${node.moves??'right'}${bend}`:`--size ${written(node.size)}${node.height!==undefined?` --height ${written(node.height)}`:''} --at ${(node.at??[0,0]).map(written).join(',')}${node.angle!==undefined?` --turn ${written(node.angle)}`:''}`;
  return `  ${node.name} (${key}): ${node.operation} ${text}`;
 })].join('\n');
}

export interface SheetCommandOutput {readonly output:string;readonly edited:boolean;readonly invocation:string;readonly kernel?:ExactKernelReport;readonly file?:ExactCommandFile;readonly flat?:FlatPatternReport}
export async function runSheetCommand(session:CadSession,host:ExactCommandHost|undefined,command:SheetCommand,options:{signal?:AbortSignal;record?:CommitWrapper}={}):Promise<SheetCommandOutput>{
 const doc=session.state.document;
 if(command.kind==='list')return {output:listSheet(doc,command.body),edited:false,invocation:command.invocation};
 if(!host)throw new Error(t('The exact kernel is not available in this host.'));
 if(command.kind==='feature'){
  return runExactFeatureCommand(session,host,command.parsed,options);
 }
 if(command.kind==='plate')return commitSheetPlate(session,host,command,options);
 if(command.kind==='edit')return editExactFeatureWithKernel(session,host,command.id,command.settings,{...options,invocation:command.invocation,...(command.thickness!==undefined?{thickness:command.thickness}:{})});
 const result=await host.run({operation:'flat-pattern',document:doc,bodies:[command.body],flat:command.request},options.signal);
 if(result.operation!=='flat-pattern')throw new Error(t('The exact kernel returned an unexpected result.'));
 const [flat]=result.bodies,lines=[t`Flat pattern (${kernelLabel(result.kernel)}):`,formatFlatPattern(flat)];
 let file:ExactCommandFile|undefined;
 if(command.request.dxf){
  if(flat.dxf===undefined)throw new Error([t('The drawing for cutting was not written: parts of the sheet overlap in the flat.'),...lines.slice(1)].join('\n'));
  const name=`${doc.title} ${flat.name}`.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g,'-').trim().slice(0,220)||'design';
  file={name:`${name} flat.dxf`,mime:DXF_MIME,text:creditDxf(flat.dxf,attributionLines(attributedExport(doc,'dxf',{rootIds:[command.body],nonCommercial:command.nonCommercial})))};
  lines.push(command.request.bendLines?t`Drawing for cutting: ${file.name}, the contour on layer OUTLINE, the bend lines on BEND_UP and BEND_DOWN. Do not cut along those.`:t`Drawing for cutting: ${file.name}, the contour only (--bend-lines adds the bend lines on layers of their own).`);
 }
 return {output:lines.join('\n')+timingLine(result.timing).join(''),edited:false,invocation:command.invocation,kernel:result.kernel,flat,...(file?{file}:{})};
}
/** Credits as DXF comments (group 999) at the top of the file. */
const creditDxf=(dxf:string,lines:readonly string[])=>lines.map(line=>`999\n${line.replace(/[^\x20-\x7e]/g,c=>`\\U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4,'0')}`)}\n`).join('')+dxf;
