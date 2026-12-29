// SPDX-License-Identifier: BSD-3-Clause
// Drawing sheets created and edited without the drawing dialog: the terminal, MCP
// (cad_drawing_sheet and cad_run_commands) and the CLI (`run`).
//
//   drawing [list]                               the saved sheets
//   drawing "sheet"                              one sheet's settings and dimensions
//   drawing new assembly|<body> [options]        a new sheet of the assembly or of a sketch extrusion
//   drawing set "sheet" [options]                change a saved sheet
//   drawing remove "sheet"
//   drawing anchors "sheet"                      the dimension anchors of a part sheet
//   drawing anchors "sheet" [body <body>] [view top|front|right] [kind edge|circle] [near X,Y[,Z]] [limit <n>]
//                                                the visible edges and circles of an assembly sheet
//   drawing dimension "sheet" <kind> <from> [<to>] at X,Y
//                                                on an assembly sheet: linear-x|linear-y between two edges or circle
//                                                centres, aligned <edge> (its length), diameter|radius|arc-length <circle>
//   drawing dimension "sheet" ordinate|baseline x|y <origin> <anchor> [<anchor>…] at X,Y   a dimension set (version 55)
//   drawing dimension "sheet" confirm <number|id>  keep a dimension whose edge is known only by its end
//                                                points after its body changed (assembly sheets)
//   drawing dimension "sheet" delete <number|id>  | delete set <number>
//
// Options: title "T", scale 1:2, hidden on|off, zones on|off, number|revision|drawn-by "text"|none,
// section x|y <mm> [jog <at> <mm>]… | section off, source <body> (part sheets), and on assembly
// sheets parts-list on|off, exact on|off, auto-dimensions on|off, explode "view"|off.
// Exact sheets: center-marks on|off, detail top|front|right U,V <radius> <2|3|4> | detail off.
//
// The saved sheet is built the way the dialog's Save builds it (the same fields, never others, the
// same defaults for a new sheet) and saved with session.saveDrawingSheet, so the document version
// moves exactly as it does there. Like the dialog, which only enables Save once the preview is laid
// out, the drawing host lays the sheet out first and a sheet that does not lay out (it does not fit
// at this scale, a section misses the material) is refused.
import {t} from './i18n.js';
import {commandNumber,commandTokens} from './command-arguments.js';
import type {CommandToken} from './command-arguments.js';
import type {CadSession} from './session.js';
import type {CadDocument} from './document.js';
import {bodyShapeKey,newId} from './document.js';
import {assemblySectionJogLimit,drawingAnnotationLimit,drawingAssemblyAvailable,drawingDimensionSetAnchorLimit,drawingDimensionSetKinds,drawingDimensionSetLimit,drawingScales,drawingSourceFor,drawingTitleBlockLimits,
 isAssemblyCircleSource,isAssemblyDrawingSource,resolveDrawingSource,validDrawingDetail,validDrawingPosition} from './drawing-sheet.js';
import {anchorWithBodyId,drawingAnchorListLimit,drawingAnchorListMaximum,drawingCurveSourceId,drawingDistanceAnchorId,drawingEdgeAnchorId,drawingViewWords,filterDrawingAnchors,findDrawingAssemblyAnchor} from './drawing-assembly-anchors.js';
import type {DrawingAnchorFilter,DrawingAssemblyAnchor,DrawingViewIndex} from './drawing-assembly-anchors.js';
import type {AssemblyCurveDimension,AssemblyDistanceDimension,AssemblyEdgeDimension,EdgeIdentity,DrawingAnnotation,DrawingDetail,DrawingDimensionKind,DrawingDimensionSet,DrawingDimensionSetKind,DrawingInputs,DrawingScale,DrawingSectionJog,DrawingSheet,DrawingTitleBlock} from './drawing-sheet.js';
import type {FeatureScalar} from './features.js';
import type {DrawingGdtCommand,DrawingGdtHost} from './drawing-gdt-commands.js';

/** A sheet laid out as the dialog's preview lays it out (see DrawingGdtHost.layout). */
export interface DrawingSheetLayout {
 /** Dimension anchors of a part sheet's face-on view, as the dialog lists them. */
 anchors:{id:string;label:string;radius?:number;arc?:boolean}[];
 /** Saved dimensions whose anchors are unavailable (the dialog marks them; exports are blocked). */
 annotationIssues:string[];
 /** Saved dimensions on an edge that may be another one since the body changed (the dialog offers to keep them). */
 annotationWarnings?:string[];
 /** For items saved with face numbers from before document version 59 that can change: the names confirming them
  * stores, one per end of a dimension. */
 annotationNames?:Record<string,({faces?:string;origin?:string}|{target:string}|undefined)[]>;
 /** Assembly sheets: the visible edges, circles and arcs the dialog lets a user tap. */
 assemblyAnchors?:DrawingAssemblyAnchor[];
}

const dimensionKinds:readonly DrawingDimensionKind[]=['linear-x','linear-y','aligned','diameter','radius','arc-length'];
const titleBlockWords={number:'number',revision:'revision','drawn-by':'drawnBy'} as const;
const quote=(value:string)=>/^[A-Za-z0-9_.:+-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
/** Edge and circle ids hold coordinates (never at an end), which need no quotes. */
const anchorWord=(value:string)=>/^(edge|circle|arc):[A-Za-z0-9_.:,-]*[A-Za-z0-9]$/.test(value)?value:quote(value);
const num=(value:number)=>String(+value.toFixed(6));
const scalarText=(value:FeatureScalar)=>typeof value==='number'?num(value):quote(value);

/** The editable state of the dialog, from which its Save builds the saved sheet. */
interface SheetForm {
 title:string; scale:DrawingScale; hiddenLines:boolean; zones:boolean;
 titleBlock:DrawingTitleBlock;
 section?:{axis:'u'|'v';position:FeatureScalar;jogs:DrawingSectionJog[]};
 assembly:boolean; featureId?:string;
 partsList:boolean; bendTable:boolean; holeTable:boolean; exact:boolean; auto:boolean; centerMarks:boolean; detail?:DrawingDetail; explode?:{view:string;factor:number};
 annotations:DrawingAnnotation[]; dimensionSets:DrawingDimensionSet[];
 edges:AssemblyEdgeDimension[]; curves:AssemblyCurveDimension[]; distances:AssemblyDistanceDimension[];
 rest:Pick<DrawingInputs,'datums'|'tolerances'>;
}

function formOf(sheet:DrawingSheet):SheetForm{
 const section=sheet.section;
 return {title:sheet.title,scale:sheet.scale,hiddenLines:sheet.hiddenLines,zones:!!sheet.zones,titleBlock:{...sheet.titleBlock},
  ...(section?{section:{axis:section.axis,position:section.position,jogs:section.jog?[section.jog,...section.additionalJogs??[]]:[]}}:{}),
  assembly:isAssemblyDrawingSource(sheet.source),...(isAssemblyDrawingSource(sheet.source)?{}:{featureId:sheet.source.featureId}),
  partsList:!!sheet.partsList,bendTable:!!sheet.bendTable,holeTable:!!sheet.holeTable,exact:!!sheet.exactEdges,auto:!!sheet.autoDimensions,centerMarks:!!sheet.centerMarks,...(sheet.detail?{detail:structuredClone(sheet.detail)}:{}),...(sheet.explode?{explode:{...sheet.explode}}:{}),
  annotations:structuredClone(sheet.annotations??[]),dimensionSets:structuredClone(sheet.dimensionSets??[]),
  edges:structuredClone(sheet.edgeDimensions??[]),curves:structuredClone(sheet.curveDimensions??[]),distances:structuredClone(sheet.distanceDimensions??[]),
  rest:structuredClone({datums:sheet.datums,tolerances:sheet.tolerances})};
}

/** The dialog's read(): the saved sheet, field by field as its Save writes it. */
function inputsOf(doc:CadDocument,form:SheetForm):DrawingInputs{
 if(!form.title.trim())throw new Error(t('Enter a drawing sheet title.'));
 const titleBlock:DrawingTitleBlock={};
 for(const key of ['number','revision','drawnBy'] as const){const value=form.titleBlock[key]?.trim();if(value)titleBlock[key]=value;}
 const settings={title:form.title.trim(),scale:form.scale,hiddenLines:form.hiddenLines,
  ...(Object.keys(titleBlock).length?{titleBlock}:{}),...(form.zones?{zones:true as const}:{})};
 const [jog,...additionalJogs]=form.section?.jogs??[];
 const cuttingPlane=form.section?{section:{axis:form.section.axis,position:form.section.position,
  ...(jog?{jog:{at:jog.at,position:jog.position}}:{}),...(additionalJogs.length?{additionalJogs:additionalJogs.map(item=>({at:item.at,position:item.position}))}:{})}}:{};
 const {edges,curves,distances,rest:{datums,tolerances}}=form;
 if(form.assembly){
  if(!drawingAssemblyAvailable(doc))throw new Error(t('Add a solid body to draw the assembly.'));
  const exactChoice=form.exact?{exactEdges:true as const,...(form.auto?{autoDimensions:true as const}:{})}:{};
  if((datums?.length||tolerances?.length)&&!form.exact)throw new Error(t('Datums and tolerances attach to exact faces and edges. Turn on Exact edges (B-rep), or remove them.'));
  if((form.centerMarks||form.detail)&&!form.exact)throw new Error(t('Center marks and detail views require Exact edges (B-rep).'));
  if(form.detail&&form.section)throw new Error(t('A detail view uses the section view’s space. Turn off the section or the detail view.'));
  return {...settings,source:{kind:'assembly'},...cuttingPlane,...(form.centerMarks?{centerMarks:true as const}:{}),...(form.detail?{detail:form.detail}:{}),...(form.partsList?{partsList:true}:{}),...(form.bendTable?{bendTable:true as const}:{}),...(form.holeTable?{holeTable:true as const}:{}),...exactChoice,
   ...(form.explode?{explode:{view:form.explode.view,factor:form.explode.factor}}:{}),
   ...(edges.length?{edgeDimensions:edges}:{}),...(curves.length?{curveDimensions:curves}:{}),...(distances.length?{distanceDimensions:distances}:{}),
   ...(datums?.length?{datums}:{}),...(tolerances?.length?{tolerances}:{})};
 }
 const ref=form.featureId?drawingSourceFor(doc,form.featureId):undefined;
 if(!ref||!resolveDrawingSource(doc,ref))throw new Error(t('Drawing source unavailable. Choose another sketch extrusion.'));
 return {...settings,source:ref,...cuttingPlane,...(form.annotations.length?{annotations:form.annotations}:{}),
  ...(form.dimensionSets.length?{dimensionSets:form.dimensionSets}:{})};
}

/** The saved sheet a command names, by id or title. */
export function drawingSheetFrom(doc:CadDocument,name:string):DrawingSheet{
 const sheets=doc.drawings??[],found=sheets.filter(sheet=>sheet.id===name||sheet.title===name);
 if(found.length!==1)throw new Error(found.length?t`Several drawing sheets are called ${name}; give its id.`:t`No drawing sheet ${name}. Saved sheets: ${sheets.map(item=>item.title).join(', ')||t('none saved')}`);
 return found[0];
}

/** The sketch extrusions a part sheet can draw, as the dialog's source list names them. */
function partSources(doc:CadDocument){
 return Object.values(doc.nodes).flatMap(node=>{
  const ref=drawingSourceFor(doc,node.id);
  return ref&&resolveDrawingSource(doc,ref)?[{id:node.id,name:node.name,sketch:doc.sketches![ref.sketchId].name,label:doc.sketches![ref.sketchId].name+' · '+node.name}]:[];
 });
}
/** A sketch extrusion by id, by body name, or by its sketch's name. */
function sourceFrom(doc:CadDocument,token:string):string{
 const sources=partSources(doc),byId=sources.find(item=>item.id===token),byName=sources.filter(item=>item.name===token);
 const matches=byId?[byId]:byName.length?byName:sources.filter(item=>item.sketch===token);
 if(matches.length===1)return matches[0].id;
 throw new Error(matches.length?t`Several sketch extrusions are called ${token}; give its id.`
  :t`${token} is not a sketch extrusion. Draw the assembly, or one of: ${sources.map(item=>`${item.id} (${item.label})`).join(', ')||t('none')}`);
}

function sheetSource(doc:CadDocument,sheet:DrawingInputs){
 if(isAssemblyDrawingSource(sheet.source))return t('Assembly');
 const node=doc.nodes[sheet.source.featureId],sketch=doc.sketches?.[sheet.source.sketchId];
 return node&&sketch?t`Sketch extrusion · ${sketch.name} · ${node.name}`:t('Unavailable drawing source');
}
/** An assembly sheet's dimensions in the dialog's order: edge lengths, curves, distances. */
function assemblyDimensions(sheet:Pick<DrawingInputs,'edgeDimensions'|'curveDimensions'|'distanceDimensions'>):{id:string;text:string;at:[number,number]}[]{
 return [...(sheet.edgeDimensions??[]).map(item=>({id:item.id,at:item.at,text:`aligned ${drawingEdgeAnchorId(item.bodyId,item.view,item.endpoints)}`})),
  ...(sheet.curveDimensions??[]).map(item=>({id:item.id,at:item.at as [number,number],text:`${item.kind} ${drawingCurveSourceId(item.bodyId,item.view,item.source)}`})),
  ...(sheet.distanceDimensions??[]).map(item=>({id:item.id,at:item.at,text:`linear-${item.axis} ${drawingDistanceAnchorId(item.from,item.view)} ${drawingDistanceAnchorId(item.to,item.view)}`}))];
}
const onOff=(value:boolean)=>value?t('on'):t('off');
function describeSheet(doc:CadDocument,sheet:DrawingSheet):string[]{
 const assembly=isAssemblyDrawingSource(sheet.source);
 const lines=[`${sheet.title} (${sheet.id}) · ${sheetSource(doc,sheet)}`,
  `  ${t('Drawing scale')} ${sheet.scale} · ${t('Show hidden lines')} ${onOff(sheet.hiddenLines)} · ${t('Zone grid (ISO 5457)')} ${onOff(!!sheet.zones)}`];
 if(sheet.titleBlock)lines.push('  '+[sheet.titleBlock.number&&`${t('Drawing number')}: ${sheet.titleBlock.number}`,
  sheet.titleBlock.revision&&`${t('Revision')}: ${sheet.titleBlock.revision}`,sheet.titleBlock.drawnBy&&`${t('Drawn by')}: ${sheet.titleBlock.drawnBy}`].filter(Boolean).join(' · '));
 if(sheet.section){
  const s=sheet.section,jogs=s.jog?[s.jog,...s.additionalJogs??[]]:[];
  lines.push(`  ${t('Section A-A')}: ${s.axis==='u'?'x':'y'} ${scalarText(s.position)}${jogs.map(jog=>` · ${t('jog at')} ${scalarText(jog.at)} → ${scalarText(jog.position)}`).join('')}`);
 }
 if(assembly){
  lines.push(`  ${t('Exact edges (B-rep)')} ${onOff(!!sheet.exactEdges)} · ${t('Automatic dimensions')} ${onOff(!!sheet.autoDimensions)} · ${t('Include parts list')} ${onOff(!!sheet.partsList)} · ${t('Bend table')} ${onOff(!!sheet.bendTable)} · ${t('Hole table')} ${onOff(!!sheet.holeTable)}`+
   (sheet.explode?` · ${t('Exploded view')} ${doc.assembly?.views?.find(view=>view.id===sheet.explode!.view)?.name??sheet.explode.view}`:''));
  lines.push('  '+t('Center marks and bolt circles')+' '+onOff(!!sheet.centerMarks));
  if(sheet.detail){
   const {view,center,radius,magnification}=sheet.detail;
   lines.push('  '+t('Detail view')+' · '+drawingViewWords[view]+' '+center.map(num).join(',')+' '+num(radius)+' '+magnification+'×');
  }
  for(const [i,item] of assemblyDimensions(sheet).entries())lines.push(`  ${t`Dimension ${i+1}`} · ${item.text} ${t('at')} ${num(item.at[0])},${num(item.at[1])}  ${item.id}`);
  if(sheet.datums?.length||sheet.tolerances?.length)lines.push('  '+t`${sheet.datums?.length??0} datums, ${sheet.tolerances?.length??0} tolerances`);
 }
 for(const [i,item] of (sheet.annotations??[]).entries())
  lines.push(`  ${t`Dimension ${i+1}`} · ${item.kind} ${item.from}${item.to?' '+item.to:''} ${t('at')} ${num(item.at[0])},${num(item.at[1])}  ${item.id}`);
 for(const [i,item] of (sheet.dimensionSets??[]).entries())
  lines.push(`  ${t`Dimension set ${i+1}`} · ${item.kind} ${item.axis} ${item.origin} ${item.anchors.join(' ')} ${t('at')} ${num(item.at[0])},${num(item.at[1])}  ${item.id}`);
 return lines;
}
export function listDrawingSheets(doc:CadDocument):string{
 const sheets=doc.drawings??[];
 if(!sheets.length)return t('No drawing sheets. Create one with drawing new assembly, or drawing new followed by a sketch extrusion.');
 return sheets.map(sheet=>`${sheet.id}  ${sheet.title} · ${sheetSource(doc,sheet)} · ${sheet.scale}`).join('\n');
}

const flag=(token:CommandToken|undefined,word:string):boolean=>{
 const value=token?.value.toLowerCase();
 if(value==='on'||value==='yes'||value==='true')return true;
 if(value==='off'||value==='no'||value==='false')return false;
 throw new Error(t`Give ${word} on or off.`);
};
const scalar=(token:CommandToken|undefined,word:string):FeatureScalar=>{
 const text=token?.value.trim()??'';
 if(!text)throw new Error(t`Give a position in millimetres after ${word}.`);
 if(Number.isFinite(Number(text))){
  const value=Number(text);
  if(Math.abs(value)>100000)throw new Error(t('Enter a value between -100000 and 100000 mm.'));
  return value;
 }
 if(text.length>160||/[\u0000-\u001f]/.test(text))throw new Error(t('Enter a section position in millimetres.'));
 return text;
};

/** Applies `[options]` to the form; returns their canonical spelling. */
function applyOptions(doc:CadDocument,form:SheetForm,tokens:readonly CommandToken[],created:boolean):string[]{
 const canonical:string[]=[];
 const assemblyOnly=(word:string)=>{if(!form.assembly)throw new Error(t`${word} applies to assembly sheets only.`);};
 let autoGiven=false;
 for(let i=0;i<tokens.length;){
  const token=tokens[i],word=token.quoted?'':token.value.toLowerCase(),next=tokens[i+1];
  const take=(count:number)=>{i+=count;};
  if(word==='title'){
   const value=next?.value.trim()??'';
   if(!value)throw new Error(t('Enter a drawing sheet title.'));
   if(value.length>80||/[\u0000-\u001f]/.test(value))throw new Error(t('A sheet title has at most 80 characters and no control characters.'));
   form.title=value;canonical.push('title',quote(value));take(2);
  }else if(word==='scale'){
   const value=next?.value as DrawingScale;
   if(!drawingScales.includes(value))throw new Error(t`Choose a drawing scale: ${drawingScales.join(', ')}`);
   form.scale=value;canonical.push('scale',value);take(2);
  }else if(word==='hidden'||word==='hidden-lines'){
   form.hiddenLines=flag(next,word);canonical.push('hidden',form.hiddenLines?'on':'off');take(2);
  }else if(word==='zones'){
   form.zones=flag(next,word);canonical.push('zones',form.zones?'on':'off');take(2);
  }else if(Object.hasOwn(titleBlockWords,word)){
   const key=titleBlockWords[word as keyof typeof titleBlockWords],raw=next?.value??'';
   if(!next)throw new Error(t`Give the text after ${word}, or none.`);
   const value=!next.quoted&&raw.toLowerCase()==='none'?'':raw.trim();
   if(value.length>drawingTitleBlockLimits[key]||/[\u0000-\u001f\u007f-\u009f]/.test(value))throw new Error(t`${word} has at most ${drawingTitleBlockLimits[key]} characters.`);
   if(value)form.titleBlock[key]=value;else delete form.titleBlock[key];
   canonical.push(word,value?quote(value):'none');take(2);
  }else if(word==='section'){
   const axisWord=next?.value.toLowerCase();
   if(axisWord==='off'){delete form.section;canonical.push('section','off');take(2);continue;}
   const axis=axisWord==='x'||axisWord==='u'?'u':axisWord==='y'||axisWord==='v'?'v':undefined;
   if(!axis)throw new Error(t('Usage: section x|y <mm> [jog <at> <mm>]… | section off'));
   const position=scalar(tokens[i+2],'section');take(3);
   const jogs:DrawingSectionJog[]=[];
   while(i<tokens.length&&!tokens[i].quoted&&tokens[i].value.toLowerCase()==='jog'){
    jogs.push({at:scalar(tokens[i+1],'jog'),position:scalar(tokens[i+2],'jog')});take(3);
   }
   if(jogs.length>1&&!form.assembly)throw new Error(t('An offset section of a part sheet has one jog.'));
   if(jogs.length>assemblySectionJogLimit)throw new Error(t`Use at most ${assemblySectionJogLimit} jogs in an assembly section.`);
   form.section={axis,position,jogs};
   canonical.push('section',axis==='u'?'x':'y',scalarText(position),...jogs.flatMap(jog=>['jog',scalarText(jog.at),scalarText(jog.position)]));
  }else if(word==='source'){
   if(form.assembly)throw new Error(t('An assembly sheet draws the assembly; its source cannot change.'));
   if(!next)throw new Error(t('Give the sketch extrusion after source.'));
   form.featureId=sourceFrom(doc,next.value);canonical.push('source',quote(form.featureId));take(2);
  }else if(word==='parts-list'){
   assemblyOnly(word);form.partsList=flag(next,word);canonical.push(word,form.partsList?'on':'off');take(2);
  }else if(word==='bend-table'){
   assemblyOnly(word);form.bendTable=flag(next,word);canonical.push(word,form.bendTable?'on':'off');take(2);
  }else if(word==='hole-table'){
   assemblyOnly(word);form.holeTable=flag(next,word);canonical.push(word,form.holeTable?'on':'off');take(2);
  }else if(word==='center-marks'){
   assemblyOnly(word);form.centerMarks=flag(next,word);canonical.push(word,form.centerMarks?'on':'off');take(2);
  }else if(word==='detail'){
   assemblyOnly(word);
   if(!next?.quoted&&next?.value.toLowerCase()==='off'){delete form.detail;canonical.push(word,'off');take(2);continue;}
   const view=drawingViewWords.findIndex(value=>value===next?.value.toLowerCase());
   const coordinates=tokens[i+2]?.value.split(',')??[];
   const usage=()=>new Error(t('Use detail top|front|right U,V radius 2|3|4, or detail off.'));
   const radiusWord=tokens[i+3]?.value,magnificationWord=tokens[i+4]?.value;
   if(view<0||coordinates.length!==2||!radiusWord||!magnificationWord)throw usage();
   const detail={view,center:coordinates.map(commandNumber),radius:commandNumber(radiusWord),magnification:commandNumber(magnificationWord)};
   if(!validDrawingDetail(detail))throw usage();
   form.detail=detail;
   canonical.push(word,drawingViewWords[detail.view],detail.center.join(','),String(detail.radius),String(detail.magnification));take(5);
  }else if(word==='exact'){
   assemblyOnly(word);const on=flag(next,word);
   if(on&&!form.exact&&created&&!autoGiven)form.auto=true;
   form.exact=on;canonical.push(word,on?'on':'off');take(2);
  }else if(word==='auto-dimensions'){
   assemblyOnly(word);form.auto=flag(next,word);autoGiven=true;canonical.push(word,form.auto?'on':'off');take(2);
  }else if(word==='explode'){
   assemblyOnly(word);
   if(!next)throw new Error(t('Give the exploded view after explode, or off.'));
   if(!next.quoted&&next.value.toLowerCase()==='off'){delete form.explode;canonical.push(word,'off');take(2);continue;}
   const views=doc.assembly?.views??[],view=views.find(item=>item.id===next.value)??views.find(item=>item.name===next.value);
   if(!view)throw new Error(t`No exploded view ${next.value}. Views: ${views.map(item=>item.name).join(', ')||t('none')}`);
   form.explode={view:view.id,factor:form.explode?.view===view.id?form.explode.factor:1};canonical.push(word,quote(view.id));take(2);
  }else if(word==='id'&&created){
   const value=next?.value??'';
   if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(value)||['constructor','prototype','__proto__'].includes(value))throw new Error(t('A sheet id has letters, digits, - and _ only.'));
   if(doc.drawings?.some(sheet=>sheet.id===value))throw new Error(t`A drawing sheet with id ${value} exists.`);
   canonical.push('id',value);take(2);
  }else throw new Error(t`Unknown drawing option ${token.value}. Options: title, scale, hidden, zones, number, revision, drawn-by, section, source, parts-list, bend-table, hole-table, exact, auto-dimensions, center-marks, detail, explode.`);
 }
 if(form.auto&&!form.exact&&autoGiven)throw new Error(t('Automatic dimensions come from exact edges: add exact on.'));
 return canonical;
}

const usage=()=>new Error(t('Usage: drawing [list] | drawing "sheet" | drawing new assembly|<body> [options] | drawing set "sheet" [options] | drawing remove "sheet" | drawing anchors "sheet" | drawing dimension "sheet" <kind> <from> [<to>] at X,Y | drawing dimension "sheet" ordinate|baseline x|y <origin> <anchor> [<anchor>…] at X,Y | drawing dimension "sheet" delete <number|id> | drawing dimension "sheet" delete set <number>'));
/** The dialog's message when a dimension set does not lay out. */
export const dimensionSetRefusal=()=>t('Choose point anchors, each at a measurable distance from the origin along the set axis.');
/** `at X,Y` closing a dimension command: the position, checked as the dialog checks it. */
function paperPosition(words:readonly CommandToken[]):{at:[number,number];atIndex:number}{
 const atIndex=words.findIndex(token=>!token.quoted&&token.value.toLowerCase()==='at');
 if(atIndex<0)throw new Error(t('Give the position on the sheet as at X,Y in paper millimetres.'));
 const parts=(words[atIndex+1]?.value??'').split(',');
 if(parts.length!==2||atIndex+2!==words.length)throw new Error(t('Give the position on the sheet as at X,Y in paper millimetres.'));
 const at:[number,number]=[commandNumber(parts[0]),commandNumber(parts[1])];
 if(!validDrawingPosition(...at))throw new Error(t('Pick a position inside the drawing area.'));
 return {at,atIndex};
}
const needsHost=()=>new Error(t('Saving a drawing sheet lays it out first, as the drawing dialog does; run it in the editor, over MCP or in the CLI.'));

/** Lays the sheet out (the dialog's preview); throws what the preview would show instead. */
async function layOut(host:DrawingGdtHost|undefined,doc:CadDocument,sheet:DrawingInputs,signal?:AbortSignal){
 if(!host?.layout)throw needsHost();
 return host.layout(doc,sheet,signal);
}

/** `ordinate|baseline x|y <origin> <anchor>… at X,Y`: a dimension set, as the dialog adds it. */
function dimensionSetCommand(sheet:DrawingSheet,form:SheetForm,kind:DrawingDimensionSetKind,words:readonly CommandToken[]):DrawingGdtCommand{
 const axis=words[0]?.value.toLowerCase();
 if(axis!=='x'&&axis!=='y')throw new Error(t`Give the set axis after ${kind}: x (along the sheet) or y (up the sheet).`);
 const {at,atIndex}=paperPosition(words);
 const [origin,...anchors]=words.slice(1,atIndex).map(token=>token.value);
 if(!origin||!anchors.length)throw new Error(t('Give the origin anchor and at least one anchor to measure; drawing anchors "sheet" lists them.'));
 if(anchors.length>drawingDimensionSetAnchorLimit)throw new Error(t`A dimension set measures at most ${drawingDimensionSetAnchorLimit} anchors.`);
 if(new Set([origin,...anchors]).size!==anchors.length+1)throw new Error(t('Give each anchor once, and not the origin again.'));
 if(form.dimensionSets.length>=drawingDimensionSetLimit)throw new Error(t`A sheet holds at most ${drawingDimensionSetLimit} dimension sets.`);
 const source=sheet.source as Exclude<DrawingSheet['source'],{kind:'assembly'}>;
 // The dialog's key order: id, sketchId, kind, axis, origin, anchors, at.
 const set:DrawingDimensionSet={id:newId(),sketchId:source.sketchId,kind,axis,origin,anchors,at};
 form.dimensionSets.push(set);
 const line=`drawing dimension ${quote(sheet.id)} ${kind} ${axis} ${[origin,...anchors].map(quote).join(' ')} at ${num(at[0])},${num(at[1])}`;
 return {invocation:line,edits:true,async:true,run:async(s,host,signal,record)=>{
  const before=s.state.revision,inputs=inputsOf(s.state.document,form);
  const laid=await layOut(host,s.state.document,inputs,signal);
  if(s.state.revision!==before)throw new Error(t('The model changed while the sheet was laid out. Run the command again.'));
  if(laid.annotationIssues.includes(set.id))throw new Error(dimensionSetRefusal());
  (record??((_line,commit)=>commit()))(line,()=>s.saveDrawingSheet(inputs,sheet.id));
  return t`Dimension set ${form.dimensionSets.length} on ${sheet.title}.`;
 }};
}

/** The warning for dimensions whose edge may be another one than was chosen, or nothing. */
export const dimensionWarningNote=(sheet:Pick<DrawingInputs,'edgeDimensions'|'curveDimensions'|'distanceDimensions'|'datums'|'tolerances'>,{annotationWarnings:ids,annotationNames:names}:Pick<DrawingSheetLayout,'annotationWarnings'|'annotationNames'>):string=>{
 const list=(old:boolean)=>assemblyDimensions(sheet).flatMap((item,i)=>ids?.includes(item.id)&&!!names?.[item.id]===old?[i+1]:[]),numbers=list(false),renumbered=list(true);
 const marks=[...(sheet.datums??[]).flatMap(item=>ids?.includes(item.id)?[t`Datum ${item.letter}`]:[]),...(sheet.tolerances??[]).flatMap((item,i)=>ids?.includes(item.id)?[t`Tolerance ${i+1}`]:[])];
 return [...(renumbered.length?[t`Check dimension ${renumbered.join(', ')}: it was saved in an older version with face numbers that can change. Keep it with drawing dimension "sheet" confirm <number> if it is on the right edge, or place it again.`]:[]),
  ...(marks.length?[t`Check ${marks.join(', ')}: saved in an older version with a face number that can change. Keep it with datum confirm "sheet" <letter> or tolerance confirm "sheet" <number> if it is on the right face or edge, or place it again.`]:[]),
  ...(numbers.length?[t`Check dimension ${numbers.join(', ')}: its edge is known only by its end points, and the body has changed since, so another edge may lie there now. Keep it with drawing dimension "sheet" confirm <number>, place it again, or turn on exact edges before placing dimensions.`]:[])].join('\n');
};
/** Takes the body's present shape as the one an edge was chosen on, and the names its faces have now. */
export function confirmIdentity(doc:CadDocument,bodyId:string,identity:EdgeIdentity,names?:{faces?:string;origin?:string}|{target:string}){
 if(identity.shape!==undefined)identity.shape=bodyShapeKey(doc,bodyId);
 if(names&&'faces' in names){identity.faces=names.faces;if(names.origin)identity.origin=names.origin;else delete identity.origin;}
}
/** Confirms the dimension `id` among `sheet`'s: what "Keep" in the dialog and `drawing dimension … confirm` do. */
export function confirmDimension(doc:CadDocument,sheet:{edges?:AssemblyEdgeDimension[];curves?:AssemblyCurveDimension[];distances?:AssemblyDistanceDimension[]},id:string,names?:NonNullable<DrawingSheetLayout['annotationNames']>[string]){
 for(const item of sheet.edges??[])if(item.id===id)confirmIdentity(doc,item.bodyId,item,names?.[0]);
 for(const item of sheet.curves??[])if(item.id===id&&isAssemblyCircleSource(item.source))confirmIdentity(doc,item.bodyId,item.source,names?.[0]);
 for(const item of sheet.distances??[])if(item.id===id)[item.from,item.to].forEach((anchor,i)=>{
  if('edge' in anchor)confirmIdentity(doc,anchor.bodyId,anchor,names?.[i]);else if(isAssemblyCircleSource(anchor.curve))confirmIdentity(doc,anchor.bodyId,anchor.curve,names?.[i]);
 });
}
/** `drawing dimension "sheet" confirm <number|id>`. */
function confirmDimensionCommand(sheet:DrawingSheet,form:SheetForm,key:string):DrawingGdtCommand{
 const items=assemblyDimensions(sheet),index=/^\d+$/.test(key)?Number(key)-1:items.findIndex(item=>item.id===key),found=items[index];
 if(!found)throw new Error(t`${sheet.title} has no dimension ${key}.`);
 const line=`drawing dimension ${quote(sheet.id)} confirm ${quote(found.id)}`;
 return {invocation:line,edits:true,async:true,run:async(s,host,signal,record)=>{
  const before=s.state.revision,doc=s.state.document,laid=await layOut(host,doc,sheet,signal);
  if(s.state.revision!==before)throw new Error(t('The model changed while the sheet was laid out. Run the command again.'));
  if(laid.annotationIssues.includes(found.id))throw new Error(t`Dimension ${index+1} is unavailable; there is no edge to keep. Place it again or delete it.`);
  if(!laid.annotationWarnings?.includes(found.id))throw new Error(t`Dimension ${index+1} has no warning to confirm.`);
  confirmDimension(doc,form,found.id,laid.annotationNames?.[found.id]);
  (record??((_line,commit)=>commit()))(line,()=>s.saveDrawingSheet(inputsOf(doc,form),sheet.id));
  return t`Kept dimension ${index+1} on ${sheet.title}.`;
 }};
}

const anchorsUsage=()=>new Error(t('Usage: drawing anchors "sheet" [body <body>] [view top|front|right] [kind edge|circle] [near X,Y[,Z]] [limit <number>]'));
/** `drawing anchors` on an assembly sheet: the visible edges and circles, filtered. */
function assemblyAnchorsCommand(doc:CadDocument,sheet:DrawingSheet,tokens:readonly CommandToken[]):DrawingGdtCommand{
 const filter:DrawingAnchorFilter={},canonical:string[]=[];
 for(let i=0;i<tokens.length;i+=2){
  const word=tokens[i].value.toLowerCase(),value=tokens[i+1]?.value;
  if(value===undefined)throw anchorsUsage();
  if(word==='body'){
   const bodies=doc.roots.filter(id=>id===value||doc.nodes[id].name===value),exact=bodies.includes(value)?[value]:bodies;
   if(exact.length!==1)throw new Error(exact.length?t`Several bodies are called ${value}; give its id.`:t`No body ${value} on this sheet.`);
   filter.body=exact[0];canonical.push('body',quote(exact[0]));
  }else if(word==='view'){
   const view=drawingViewWords.findIndex(name=>name===value.toLowerCase());
   if(view<0)throw new Error(t('Choose a view: top, front or right.'));
   filter.view=view as DrawingViewIndex;canonical.push('view',drawingViewWords[view]);
  }else if(word==='kind'){
   const kind=value.toLowerCase();
   if(kind!=='edge'&&kind!=='circle')throw new Error(t('Choose a kind of anchor: edge or circle.'));
   filter.kind=kind;canonical.push('kind',kind);
  }else if(word==='near'){
   const near=value.split(',').map(part=>commandNumber(part));
   if(near.length!==2&&near.length!==3)throw new Error(t('Give near as x,y,z in model millimetres, or with a view as the two coordinates it shows.'));
   filter.near=near;canonical.push('near',near.map(num).join(','));
  }else if(word==='limit'){
   const limit=Number(value);
   if(!Number.isInteger(limit)||limit<1||limit>drawingAnchorListMaximum)throw new Error(t`Give a limit from 1 to ${drawingAnchorListMaximum}.`);
   filter.limit=limit;canonical.push('limit',String(limit));
  }else throw anchorsUsage();
 }
 if(filter.near?.length===2&&filter.view===undefined)throw new Error(t('Give near as x,y,z in model millimetres, or with a view as the two coordinates it shows.'));
 return {invocation:['drawing anchors',quote(sheet.id),...canonical].join(' '),edits:false,async:true,run:async(s,host,signal)=>{
  const laid=await layOut(host,s.state.document,sheet,signal),found=filterDrawingAnchors(laid.assemblyAnchors??[],filter);
  if(!found.length)return t`No visible edges or circles match on ${sheet.title}.`;
  const shown=found.slice(0,filter.limit??drawingAnchorListLimit),more=found.length-shown.length;
  return [t`Edges and circles of ${sheet.title} (body coordinates in mm):`,...shown.map(anchor=>`  ${anchor.id}  ${anchor.label}`),
   ...(more?[t`… and ${more} more. Narrow the list with body, view, kind or near, or raise limit.`]:[]),
   ...(sheet.exactEdges?[]:[t('Circles of coded and combined bodies need exact edges: drawing set "sheet" exact on.')])].join('\n');
 }};
}

/** `drawing dimension` on an assembly sheet: what the dialog saves for the same edges and circles. */
function assemblyDimensionCommand(doc:CadDocument,sheet:DrawingSheet,form:SheetForm,words:readonly CommandToken[]):DrawingGdtCommand{
 const kind=words[0]?.value.toLowerCase() as DrawingDimensionKind;
 if(drawingDimensionSetKinds.includes(kind as string as DrawingDimensionSetKind))throw new Error(t`${sheet.title} is an assembly sheet; dimension sets belong to part sheets. Place distances with linear-x and linear-y.`);
 if(!dimensionKinds.includes(kind))throw new Error(t`Choose a dimension type: ${dimensionKinds.join(', ')}`);
 const {at,atIndex}=paperPosition(words),ids=words.slice(1,atIndex).map(token=>anchorWithBodyId(doc,token.value)),linear=kind==='linear-x'||kind==='linear-y';
 if(ids.length!==(linear?2:1))throw new Error(linear?t('Give two edges or circles; drawing anchors "sheet" lists them.')
  :kind==='aligned'?t('Give one edge, whose length is measured; drawing anchors "sheet" lists them.'):t('Give one circle or arc; drawing anchors "sheet" lists them.'));
 if(form.edges.length+form.curves.length+form.distances.length>=drawingAnnotationLimit)throw new Error(t`A sheet holds at most ${drawingAnnotationLimit} dimensions.`);
 const line=`drawing dimension ${quote(sheet.id)} ${kind} ${ids.map(anchorWord).join(' ')} at ${num(at[0])},${num(at[1])}`;
 return {invocation:line,edits:true,async:true,run:async(s,host,signal,record)=>{
  const before=s.state.revision,doc=s.state.document;
  const anchors=(await layOut(host,doc,inputsOf(doc,form),signal)).assemblyAnchors??[];
  const [from,to]=ids.map(id=>findDrawingAssemblyAnchor(anchors,id)),id=newId();
  if(linear){
   const axis=kind==='linear-x'?'x' as const:'y' as const;
   if(from.view!==to.view)throw new Error(t('Choose two anchors in the same view.'));
   for(const anchor of [from,to])if(!anchor.axes.includes(axis))throw new Error(t`${anchor.id} does not run across the measured direction, so it has no single position along it.`);
   // The dialog's key order: id, view, axis, from, to, at.
   form.distances.push({id,view:from.view,axis,from:from.distance,to:to.distance,at});
  }else if(kind==='aligned'){
   if(!from.endpoints)throw new Error(t('Give one edge, whose length is measured; drawing anchors "sheet" lists them.'));
   form.edges.push({id,bodyId:from.bodyId,view:from.view,at,endpoints:from.endpoints,...from.identity});
  }else{
   if(!from.source||!from.curveKinds?.includes(kind))throw new Error(from.curveKinds?.length?t`${from.id} can be measured as: ${from.curveKinds.join(', ')}.`:t('Give one circle or arc; drawing anchors "sheet" lists them.'));
   form.curves.push({id,bodyId:from.bodyId,view:from.view,source:from.source,at,kind});
  }
  const inputs=inputsOf(doc,form),laid=await layOut(host,doc,inputs,signal);
  if(s.state.revision!==before)throw new Error(t('The model changed while the sheet was laid out. Run the command again.'));
  if(laid.annotationIssues.includes(id))throw new Error(linear?t('Choose anchors that have a measurable distance along the selected axis.'):t('Choose an available curve.'));
  (record??((_line,commit)=>commit()))(line,()=>s.saveDrawingSheet(inputs,sheet.id));
  const warning=dimensionWarningNote(inputs,laid);
  return t`Dimension ${assemblyDimensions(inputs).findIndex(item=>item.id===id)+1} on ${sheet.title}.`+(warning?'\n'+warning:'');
 }};
}

export function parseDrawingSheetCommand(session:CadSession,tail:string):DrawingGdtCommand{
 const tokens=commandTokens(tail),doc=session.state.document;
 const first=tokens[0],verb=first&&!first.quoted?first.value.toLowerCase():'';
 if(!tokens.length||verb==='list'&&tokens.length===1)return {invocation:'drawing',edits:false,run:s=>listDrawingSheets(s.state.document)};
 if(verb==='remove'||verb==='delete'){
  if(tokens.length!==2)throw usage();
  const sheet=drawingSheetFrom(doc,tokens[1].value);
  return {invocation:`drawing remove ${quote(sheet.id)}`,edits:true,run:s=>{s.removeDrawingSheet(sheet.id);return t`Removed drawing sheet ${sheet.title}.`;}};
 }
 if(verb==='anchors'){
  if(tokens.length<2)throw usage();
  const sheet=drawingSheetFrom(doc,tokens[1].value);
  if(isAssemblyDrawingSource(sheet.source))return assemblyAnchorsCommand(doc,sheet,tokens.slice(2));
  if(tokens.length!==2)throw new Error(t('The anchors of a part sheet are listed whole: drawing anchors "sheet".'));
  return {invocation:`drawing anchors ${quote(sheet.id)}`,edits:false,async:true,run:async(s,host,signal)=>{
   const {anchors}=await layOut(host,s.state.document,sheet,signal);
   return [t`Dimension anchors of ${sheet.title}:`,...anchors.map(anchor=>`  ${anchor.id}  ${anchor.label}${anchor.radius!==undefined?` · R${num(anchor.radius)}`:''}`)].join('\n');
  }};
 }
 if(verb==='dimension'||verb==='dimensions'){
  if(tokens.length<2)throw usage();
  const sheet=drawingSheetFrom(doc,tokens[1].value);
  const words=tokens.slice(2),form=formOf(sheet);
  if(isAssemblyDrawingSource(sheet.source)){
   const verb=words[0]&&!words[0].quoted?words[0].value.toLowerCase():'';
   if(verb==='confirm'&&words.length===2)return confirmDimensionCommand(sheet,form,words[1].value);
   if(verb!=='delete')return assemblyDimensionCommand(doc,sheet,form,words);
   if(words.length!==2)throw usage();
   const items=assemblyDimensions(sheet),key=words[1].value,index=/^\d+$/.test(key)?Number(key)-1:items.findIndex(item=>item.id===key),found=items[index];
   if(!found)throw new Error(t`${sheet.title} has no dimension ${key}.`);
   for(const list of [form.edges,form.curves,form.distances] as {id:string}[][]){const i=list.findIndex(item=>item.id===found.id);if(i>=0)list.splice(i,1);}
   return {invocation:`drawing dimension ${quote(sheet.id)} delete ${quote(found.id)}`,edits:true,run:s=>{
    s.saveDrawingSheet(inputsOf(s.state.document,form),sheet.id);return t`Removed dimension ${index+1} from ${sheet.title}.`;
   }};
  }
  if(words[0]&&!words[0].quoted&&words[0].value.toLowerCase()==='delete'){
   const setWord=words.length===3&&!words[1].quoted&&words[1].value.toLowerCase()==='set';
   if(words.length!==2&&!setWord)throw usage();
   const key=words[words.length-1].value,setIndex=setWord?(/^\d+$/.test(key)?Number(key)-1:-1):form.dimensionSets.findIndex(item=>item.id===key);
   if(setWord||setIndex>=0){
    const found=form.dimensionSets[setIndex];
    if(!found)throw new Error(t`${sheet.title} has no dimension set ${key}.`);
    form.dimensionSets.splice(setIndex,1);
    return {invocation:`drawing dimension ${quote(sheet.id)} delete ${quote(found.id)}`,edits:true,run:s=>{
     s.saveDrawingSheet(inputsOf(s.state.document,form),sheet.id);return t`Removed dimension set ${setIndex+1} from ${sheet.title}.`;
    }};
   }
   const index=/^\d+$/.test(key)?Number(key)-1:form.annotations.findIndex(item=>item.id===key),found=form.annotations[index];
   if(!found)throw new Error(t`${sheet.title} has no dimension ${key}.`);
   form.annotations.splice(index,1);
   return {invocation:`drawing dimension ${quote(sheet.id)} delete ${quote(found.id)}`,edits:true,run:s=>{
    s.saveDrawingSheet(inputsOf(s.state.document,form),sheet.id);return t`Removed dimension ${index+1} from ${sheet.title}.`;
   }};
  }
  const setKind=words[0]?.value.toLowerCase() as DrawingDimensionSetKind;
  if(drawingDimensionSetKinds.includes(setKind))return dimensionSetCommand(sheet,form,setKind,words.slice(1));
  const kind=words[0]?.value.toLowerCase() as DrawingDimensionKind;
  if(!dimensionKinds.includes(kind))throw new Error(t`Choose a dimension type: ${[...dimensionKinds,...drawingDimensionSetKinds].join(', ')}`);
  const {at,atIndex}=paperPosition(words);
  const single=kind==='diameter'||kind==='radius'||kind==='arc-length',anchors=words.slice(1,atIndex).map(token=>token.value);
  if(anchors.length!==(single?1:2))throw new Error(single?t('Give one anchor (a circle or an arc); drawing anchors "sheet" lists them.'):t('Give two anchors; drawing anchors "sheet" lists them.'));
  if(form.annotations.length>=drawingAnnotationLimit)throw new Error(t`A sheet holds at most ${drawingAnnotationLimit} dimensions.`);
  const source=sheet.source;
  const annotation:DrawingAnnotation={id:newId(),sketchId:source.sketchId,kind,from:anchors[0],at,...(single?{}:{to:anchors[1]})};
  form.annotations.push(annotation);
  const line=`drawing dimension ${quote(sheet.id)} ${kind} ${anchors.map(quote).join(' ')} at ${num(at[0])},${num(at[1])}`;
  return {invocation:line,edits:true,async:true,run:async(s,host,signal,record)=>{
   const before=s.state.revision,inputs=inputsOf(s.state.document,form);
   const laid=await layOut(host,s.state.document,inputs,signal);
   if(s.state.revision!==before)throw new Error(t('The model changed while the sheet was laid out. Run the command again.'));
   if(laid.annotationIssues.includes(annotation.id))throw new Error(single?t('Choose an available curve.')
    :kind==='aligned'?t('Choose two anchors at different positions.'):t('Choose anchors that have a measurable distance along the selected axis.'));
   (record??((_line,commit)=>commit()))(line,()=>s.saveDrawingSheet(inputs,sheet.id));
   return t`Dimension ${form.annotations.length} on ${sheet.title}.`;
  }};
 }
 if(verb==='new'||verb==='set'){
  if(tokens.length<2)throw usage();
  let form:SheetForm,sheetId:string|undefined,canonicalHead:string;
  if(verb==='new'){
   const target=tokens[1],assembly=!target.quoted&&target.value.toLowerCase()==='assembly';
   const featureId=assembly?undefined:sourceFrom(doc,target.value);
   if(assembly&&!drawingAssemblyAvailable(doc))throw new Error(t('Add a solid body to draw the assembly.'));
   const sketch=featureId?doc.sketches?.[drawingSourceFor(doc,featureId)!.sketchId]:undefined;
   // The dialog's defaults for a new sheet.
   form={title:(assembly?doc.title:sketch?.name??t('Drawing sheet')).trim().slice(0,80),scale:assembly?'1:2':'1:1',hiddenLines:true,zones:false,titleBlock:{},
    assembly,...(featureId?{featureId}:{}),partsList:false,bendTable:false,holeTable:false,exact:false,auto:true,centerMarks:false,annotations:[],dimensionSets:[],edges:[],curves:[],distances:[],rest:{}};
   if(!form.title)form.title=t('Drawing sheet');
   canonicalHead=`drawing new ${assembly?'assembly':quote(featureId!)}`;
  }else{
   const sheet=drawingSheetFrom(doc,tokens[1].value);
   form=formOf(sheet);sheetId=sheet.id;canonicalHead=`drawing set ${quote(sheet.id)}`;
  }
  const rest=tokens.slice(2),idIndex=verb==='new'?rest.findIndex(token=>!token.quoted&&token.value.toLowerCase()==='id'):-1;
  const options=applyOptions(doc,form,rest,verb==='new');
  if(verb==='set'&&!options.length)throw new Error(t('Give the settings to change, for example scale 1:1 or zones on.'));
  const id=sheetId??(idIndex>=0?rest[idIndex+1].value:newId());
  if(verb==='new'&&idIndex<0)options.unshift('id',id);
  const line=[canonicalHead,...options].join(' ');
  return {invocation:line,edits:true,async:true,run:async(s,host,signal,record)=>{
   const before=s.state.revision,inputs=inputsOf(s.state.document,form);
   const laid=await layOut(host,s.state.document,inputs,signal);
   if(s.state.revision!==before)throw new Error(t('The model changed while the sheet was laid out. Run the command again.'));
   (record??((_line,commit)=>commit()))(line,()=>sheetId?s.saveDrawingSheet(inputs,sheetId):s.saveDrawingSheet(inputs,undefined,id));
   const saved=s.state.document.drawings!.find(sheet=>sheet.id===id)!;
   const note=(laid.annotationIssues.length?'\n'+t('Repair or remove unavailable drawing dimensions before exporting.'):'')+[dimensionWarningNote(inputs,laid)].filter(Boolean).map(text=>'\n'+text).join('');
   return (sheetId?t`Saved drawing sheet ${saved.title}.`:t`Created drawing sheet ${saved.title} (${id}).`)+'\n'+describeSheet(s.state.document,saved).join('\n')+note;
  }};
 }
 if(tokens.length!==1)throw usage();
 const sheet=drawingSheetFrom(doc,first.value);
 return {invocation:`drawing ${quote(sheet.id)}`,edits:false,run:s=>describeSheet(s.state.document,s.state.document.drawings?.find(item=>item.id===sheet.id)??sheet).join('\n')};
}
