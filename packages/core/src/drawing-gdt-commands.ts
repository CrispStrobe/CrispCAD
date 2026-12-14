// SPDX-License-Identifier: BSD-3-Clause
// Datums and tolerance frames on saved exact sheets without the drawing dialog (document version 52):
// the terminal, MCP (cad_drawing_gdt and cad_run_commands) and the CLI (`run`) place a datum feature
// symbol or a feature control frame on a face or edge by its stable name, and remove them.
//
//   datum                                       the datums and tolerances of every exact sheet
//   datum "sheet"                               those of one sheet
//   datum "sheet" <letter> <face|edge> [top|front|right] [at X,Y]
//   datum delete "sheet" <letter>
//   tolerance "sheet" <characteristic> <mm> [diameter] [M|L] [datums A[,B[,C]]] <face|edge> [top|front|right] [at X,Y]
//   tolerance delete "sheet" <number|id>
//
// What the dialog's tap decides comes from a drawing host here: it lays the sheet out on the exact
// model as it is now, refuses a name that does not resolve there (it never binds another face or
// edge), and, when the command gives no view or position, takes the view that shows the face edge-on
// (else the one where it is drawn longest) and a free place beside that view. The saved datum or
// frame is the same data the dialog saves; the canonical invocation records the view and position
// it got, so a replay places it exactly there.
import {t} from './i18n.js';
import {commandNumber,commandTokens} from './command-arguments.js';
import type {CommandToken} from './command-arguments.js';
import type {CadSession} from './session.js';
import type {CadDocument} from './document.js';
import {newId} from './document.js';
import {drawingGdtLimit,gdtCharacteristics,gdtDatumCharacteristics,gdtDatumLetters,gdtDiameterCharacteristics,gdtFormCharacteristics,
 isAssemblyDrawingSource,isDrawingGdtTarget,validDrawingPosition} from './drawing-sheet.js';
import type {DrawingDatum,DrawingInputs,DrawingSheet,DrawingToleranceFrame,GdtCharacteristic} from './drawing-sheet.js';
import {parseDrawingSheetCommand} from './drawing-sheet-commands.js';
import type {DrawingSheetLayout} from './drawing-sheet-commands.js';
import {describeFaceName,formatEdgeReference,isExactFaceName,parseEdgeReference} from './exact-edge-references.js';

/** `drawing` (drawing-sheet-commands.ts) shares this dispatch: the same host, async run and journal. */
export const DRAWING_GDT_COMMANDS=['datum','tolerance','drawing'] as const;
export type GdtView=0|1|2;
/** A datum or frame without the placement the host decides. */
export type GdtDraft=Omit<DrawingDatum,'view'|'at'>|Omit<DrawingToleranceFrame,'view'|'at'>;
export interface GdtPlacementRequest {
 /** The sheet as saved (before this item is added or replaced). */
 sheet:DrawingSheet;
 item:GdtDraft;
 view?:GdtView;
 at?:[number,number];
}
/** Lays out an exact sheet and places a datum or frame on it (the editor's projection, or the MCP
 * host's `cad_drawing` pipeline). Throws when the target does not resolve on the exact model. */
export interface DrawingGdtHost {
 place(doc:CadDocument,request:GdtPlacementRequest,signal?:AbortSignal):Promise<{view:GdtView;at:[number,number]}>;
 /** Lays a sheet out as the drawing dialog's preview does (`drawing new|set|dimension|anchors`);
  * throws where the dialog shows an error instead of the preview, and so keeps Save disabled. */
 layout?(doc:CadDocument,sheet:DrawingInputs,signal?:AbortSignal):Promise<DrawingSheetLayout>;
}
export interface DrawingGdtCommand {
 invocation:string;
 edits:boolean;
 /** Needs the drawing host (placing). */
 async?:true;
 run(session:CadSession,host?:DrawingGdtHost,signal?:AbortSignal,record?:<T>(line:string,commit:()=>T)=>T):Promise<string>|string;
}

export const gdtCharacteristicNames=():Record<GdtCharacteristic,string>=>({
 straightness:t('Straightness'),flatness:t('Flatness'),circularity:t('Circularity'),cylindricity:t('Cylindricity'),
 'profile-line':t('Profile of a line'),'profile-surface':t('Profile of a surface'),parallelism:t('Parallelism'),
 perpendicularity:t('Perpendicularity'),angularity:t('Angularity'),position:t('Position'),concentricity:t('Concentricity'),
 symmetry:t('Symmetry'),'circular-runout':t('Circular runout'),'total-runout':t('Total runout'),
});

/** Why a tolerance frame cannot be saved as given, or undefined. */
export function toleranceFrameProblem(frame:Pick<DrawingToleranceFrame,'characteristic'|'tolerance'|'diameter'|'modifier'|'datums'>):string|undefined{
 if(!(frame.tolerance>0&&frame.tolerance<=100))return t('Enter a tolerance between 0 and 100 mm.');
 if(gdtFormCharacteristics.includes(frame.characteristic)&&frame.datums)return t('A form tolerance has no datums.');
 if(gdtDatumCharacteristics.includes(frame.characteristic)&&!frame.datums)return t('This tolerance needs at least one datum. Add a datum first.');
 if((frame.diameter||frame.modifier)&&!gdtDiameterCharacteristics.includes(frame.characteristic))return t('This tolerance has no Ø zone or material condition.');
 return undefined;
}

/** "Plate face 3" (with pattern copies), or "edge of Plate face 3 and Plate face 5". */
export function describeGdtTarget(doc:CadDocument,target:string):string{
 const face=(name:string)=>describeFaceName(doc,name);
 if(isExactFaceName(target))return face(target);
 try{const reference=parseEdgeReference(target);return t`edge of ${face(reference.faces[0])} and ${face(reference.faces[1])}`+(reference.of?` (${(reference.index??0)+1}/${reference.of})`:'');}
 catch{return target;}
}

const VIEW_WORDS=['top','front','right'] as const;
const viewName=(view:GdtView)=>[t('Top view'),t('Front view'),t('Right view')][view];
const quote=(value:string)=>/^[A-Za-z0-9_.:+-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
const num=(value:number)=>String(+value.toFixed(6));

/** The saved sheet a command names, by id or title; it must be an exact assembly sheet. */
export function exactSheetFrom(doc:CadDocument,name:string):DrawingSheet{
 const sheets=doc.drawings??[],found=sheets.filter(sheet=>sheet.id===name||sheet.title===name);
 if(found.length!==1)throw new Error(found.length?t`Several drawing sheets are called ${name}; give its id.`:t`No drawing sheet ${name}. Saved sheets: ${sheets.map(item=>item.title).join(', ')||t('none saved')}`);
 const sheet=found[0];
 if(!isAssemblyDrawingSource(sheet.source)||!sheet.exactEdges)throw new Error(t`${sheet.title} is not an exact assembly sheet: datums and tolerances attach to exact faces and edges.`);
 return sheet;
}
/** A face name or an edge reference, in its canonical spelling. */
function targetFrom(text:string):string{
 if(isExactFaceName(text))return text;
 if((text as string).includes('+')&&isDrawingGdtTarget(text))return formatEdgeReference(parseEdgeReference(text));
 throw new Error(t`${text} is not a face or edge name. Faces are named like node:f2 (list them with mate faces "body"), edges like node:f1+node:f2.`);
}

function listSheet(doc:CadDocument,sheet:DrawingSheet):string[]{
 const names=gdtCharacteristicNames(),place=(item:{view:GdtView;at:[number,number]})=>t`${viewName(item.view)} at ${num(item.at[0])}, ${num(item.at[1])}`;
 const lines=[t`${sheet.title} (${sheet.id}):`];
 for(const datum of sheet.datums??[])lines.push(`  ${t`Datum ${datum.letter}`} · ${describeGdtTarget(doc,datum.target)} · ${place(datum)}  ${datum.target}`);
 for(const [i,frame] of (sheet.tolerances??[]).entries()){
  const value=(frame.diameter?'Ø':'')+num(frame.tolerance)+(frame.modifier?` (${frame.modifier})`:'')+(frame.datums?' | '+frame.datums.join(' | '):'');
  lines.push(`  ${t`Tolerance ${i+1} · ${names[frame.characteristic]}`} ${value} · ${describeGdtTarget(doc,frame.target)} · ${place(frame)}  ${frame.target}`);
 }
 if(lines.length===1)lines.push('  '+t('No datums or tolerances.'));
 return lines;
}
export function listDrawingGdt(doc:CadDocument,sheet?:DrawingSheet):string{
 const sheets=sheet?[sheet]:(doc.drawings??[]).filter(item=>isAssemblyDrawingSource(item.source)&&item.exactEdges);
 if(!sheets.length)return t('No exact assembly sheets. Create one with Create assembly drawing and Exact edges (B-rep), then place datums and tolerances on it.');
 return sheets.flatMap(item=>listSheet(doc,item)).join('\n');
}

/** Parses the trailing `[top|front|right] [at X,Y]` and returns the words before them. */
function placement(tokens:readonly CommandToken[]):{rest:CommandToken[];view?:GdtView;at?:[number,number]}{
 const rest=[...tokens];let view:GdtView|undefined,at:[number,number]|undefined;
 const atIndex=rest.findIndex(token=>!token.quoted&&token.value.toLowerCase()==='at');
 if(atIndex>=0){
  const parts=(rest[atIndex+1]?.value??'').split(',');
  if(parts.length!==2)throw new Error(t('Give the position on the sheet as at X,Y in paper millimetres.'));
  at=[commandNumber(parts[0]),commandNumber(parts[1])];
  if(!validDrawingPosition(...at))throw new Error(t('Pick a position inside the drawing area.'));
  rest.splice(atIndex,2);
 }
 const viewIndex=rest.findIndex(token=>!token.quoted&&(VIEW_WORDS as readonly string[]).includes(token.value.toLowerCase()));
 if(viewIndex>=0){view=VIEW_WORDS.indexOf(rest[viewIndex].value.toLowerCase() as typeof VIEW_WORDS[number]) as GdtView;rest.splice(viewIndex,1);}
 return {rest,...(view!==undefined?{view}:{}),...(at?{at}:{})};
}

function store(session:CadSession,sheet:DrawingSheet,datums:DrawingDatum[],tolerances:DrawingToleranceFrame[]){
 const next:DrawingSheet={...structuredClone(sheet)};
 delete next.datums;delete next.tolerances;
 if(datums.length)next.datums=datums;
 if(tolerances.length)next.tolerances=tolerances;
 const {id,...inputs}=next;
 session.saveDrawingSheet(inputs,id);
}

export function parseDrawingGdtCommand(session:CadSession,name:string,tail:string):DrawingGdtCommand{
 if(name==='drawing')return parseDrawingSheetCommand(session,tail);
 const tokens=commandTokens(tail),doc=session.state.document;
 const datum=name==='datum';
 const usage=()=>new Error(datum
  ?t('Usage: datum ["sheet"] | datum "sheet" <letter> <face|edge> [top|front|right] [at X,Y] | datum delete|confirm "sheet" <letter>')
  :t('Usage: tolerance ["sheet"] | tolerance "sheet" <characteristic> <mm> [diameter] [M|L] [datums A,B,C] <face|edge> [top|front|right] [at X,Y] | tolerance delete|confirm "sheet" <number|id>'));
 if(!tokens.length)return {invocation:name,edits:false,run:s=>listDrawingGdt(s.state.document)};
 const first=tokens[0];
 if(!first.quoted&&first.value.toLowerCase()==='delete'){
  if(tokens.length!==3)throw usage();
  const sheet=exactSheetFrom(doc,tokens[1].value),key=tokens[2].value;
  if(datum){
   const letter=key.toUpperCase(),found=(sheet.datums??[]).find(item=>item.letter===letter);
   if(!found)throw new Error(t`${sheet.title} has no datum ${letter}.`);
   const user=(sheet.tolerances??[]).findIndex(frame=>frame.datums?.includes(letter));
   if(user>=0)throw new Error(t`Datum ${letter} is used by tolerance ${user+1}; change or remove that tolerance first.`);
   return {invocation:`datum delete ${quote(sheet.id)} ${letter}`,edits:true,run:s=>{
    store(s,sheet,(sheet.datums??[]).filter(item=>item!==found),[...sheet.tolerances??[]]);
    return t`Removed datum ${letter} from ${sheet.title}.`;
   }};
  }
  const frames=sheet.tolerances??[],index=frames.findIndex(item=>item.id===key),number=/^\d+$/.test(key)?Number(key)-1:index;
  const found=frames[number];
  if(!found)throw new Error(t`${sheet.title} has no tolerance ${key}. Type tolerance "${sheet.title}" to list them.`);
  return {invocation:`tolerance delete ${quote(sheet.id)} ${quote(found.id)}`,edits:true,run:s=>{
   store(s,sheet,[...sheet.datums??[]],frames.filter(item=>item!==found));
   return t`Removed tolerance ${number+1} from ${sheet.title}.`;
  }};
 }
 if(!first.quoted&&first.value.toLowerCase()==='confirm'){
  // A face number from before document version 59 that could change: take the face it is drawn on now.
  if(tokens.length!==3)throw usage();
  const sheet=exactSheetFrom(doc,tokens[1].value),key=tokens[2].value,frames=sheet.tolerances??[];
  const found=datum?(sheet.datums??[]).find(item=>item.letter===key.toUpperCase()):frames[/^\d+$/.test(key)?Number(key)-1:frames.findIndex(item=>item.id===key)];
  if(!found)throw new Error(datum?t`${sheet.title} has no datum ${key.toUpperCase()}.`:t`${sheet.title} has no tolerance ${key}. Type tolerance "${sheet.title}" to list them.`);
  const line=`${name} confirm ${quote(sheet.id)} ${quote('letter' in found?found.letter:found.id)}`;
  return {invocation:line,edits:true,async:true,run:async(s,host,signal,record)=>{
   if(!host?.layout)throw new Error(t('Placing datums and tolerances lays out the sheet on the exact kernel; run it in the editor, over MCP or in the CLI.'));
   const before=s.state.revision,laid=await host.layout(s.state.document,sheet,signal),names=laid.annotationNames?.[found.id]?.[0];
   if(s.state.revision!==before)throw new Error(t('The model changed while the sheet was laid out. Run the command again.'));
   if(!names||!('target' in names))throw new Error(t('There is nothing to confirm: its face or edge is certain, or is gone.'));
   const kept=<T extends DrawingDatum|DrawingToleranceFrame>(items:readonly T[]|undefined)=>(items??[]).map(item=>item.id===found.id?{...item,target:names.target}:item);
   (record??((_line,commit)=>commit()))(line,()=>store(s,sheet,kept(sheet.datums),kept(sheet.tolerances)));
   return t`Kept ${'letter' in found?t`Datum ${found.letter}`:t`Tolerance ${frames.indexOf(found)+1}`} on ${describeGdtTarget(s.state.document,names.target)} (${sheet.title}).`;
  }};
 }
 const sheet=exactSheetFrom(doc,first.value);
 if(tokens.length===1)return {invocation:`${name} ${quote(sheet.id)}`,edits:false,run:s=>listDrawingGdt(s.state.document,sheet)};
 const {rest,view,at}=placement(tokens.slice(1));
 let item:GdtDraft,replaces:string|undefined;
 if(datum){
  if(rest.length!==2)throw usage();
  const letter=rest[0].value.toUpperCase();
  if(!gdtDatumLetters.includes(letter))throw new Error(t`Choose a datum letter: ${gdtDatumLetters.join(', ')}`);
  // The same letter again moves that datum (the dialog's edit), keeping its id.
  const existing=(sheet.datums??[]).find(item=>item.letter===letter);
  if(!existing&&(sheet.datums?.length??0)>=gdtDatumLetters.length)throw new Error(t('Every datum letter is in use.'));
  replaces=existing?.id;
  item={id:existing?.id??newId(),letter,target:targetFrom(rest[1].value)};
 }else{
  const words=[...rest],characteristic=words.shift()?.value.toLowerCase() as GdtCharacteristic|undefined;
  if(!characteristic||!gdtCharacteristics.includes(characteristic))throw new Error(t`Choose a characteristic: ${gdtCharacteristics.join(', ')}`);
  const value=words.shift()?.value;
  if(value===undefined)throw usage();
  const tolerance=commandNumber(value);
  let diameter=false,modifier:'M'|'L'|undefined,datums:string[]|undefined;
  for(let i=0;i<words.length;){
   const word=words[i].quoted?'':words[i].value;
   if(/^(diameter|ø|dia)$/i.test(word)){diameter=true;words.splice(i,1);}
   else if(/^[ML]$/.test(word)){modifier=word as 'M'|'L';words.splice(i,1);}
   else if(/^datums?$/i.test(word)){
    datums=(words[i+1]?.value??'').split(',').map(letter=>letter.trim().toUpperCase()).filter(Boolean);
    if(!datums.length)throw usage();
    words.splice(i,2);
   }else i++;
  }
  if(words.length!==1)throw usage();
  const letters=new Set((sheet.datums??[]).map(item=>item.letter));
  if(datums&&(datums.length>3||new Set(datums).size!==datums.length))throw new Error(t('A tolerance frame names up to three different datums.'));
  const missing=datums?.find(letter=>!letters.has(letter));
  if(missing)throw new Error(t`${sheet.title} has no datum ${missing}. Place it with datum first.`);
  const frame={characteristic,tolerance,...(diameter?{diameter:true as const}:{}),...(modifier?{modifier}:{}),...(datums?{datums}:{})};
  const problem=toleranceFrameProblem(frame);
  if(problem)throw new Error(problem);
  if((sheet.tolerances?.length??0)>=drawingGdtLimit)throw new Error(t('This sheet has the most tolerance frames it can hold.'));
  item={id:newId(),...frame,target:targetFrom(words[0].value)};
 }
 const line=(view:GdtView,at:[number,number])=>{
  const where=`${quote(item.target)} ${VIEW_WORDS[view]} at ${num(at[0])},${num(at[1])}`;
  if('letter' in item)return `datum ${quote(sheet.id)} ${item.letter} ${where}`;
  return `tolerance ${quote(sheet.id)} ${item.characteristic} ${num(item.tolerance)}${item.diameter?' diameter':''}${item.modifier?' '+item.modifier:''}${item.datums?' datums '+item.datums.join(','):''} ${where}`;
 };
 const command:DrawingGdtCommand={invocation:view!==undefined&&at?line(view,at):`${name} ${quote(sheet.id)} …`,edits:true,async:true,run:async(s,host,signal,record)=>{
  if(!host)throw new Error(t('Placing datums and tolerances lays out the sheet on the exact kernel; run it in the editor, over MCP or in the CLI.'));
  const before=s.state.revision,current=s.state.document;
  const placed=await host.place(current,{sheet,item,...(view!==undefined?{view}:{}),...(at?{at}:{})},signal);
  if(s.state.revision!==before)throw new Error(t('The model changed while the sheet was laid out. Run the command again.'));
  const at2:[number,number]=[Number(placed.at[0].toFixed(2)),Number(placed.at[1].toFixed(2))];
  const canonical=line(placed.view,at2);
  command.invocation=canonical;
  const full={...item,view:placed.view,at:at2};
  (record??((_line,commit)=>commit()))(canonical,()=>{
   if('letter' in full){
    const datums=[...sheet.datums??[]],i=datums.findIndex(existing=>existing.id===replaces);
    if(i>=0)datums[i]=full as DrawingDatum;else datums.push(full as DrawingDatum);
    store(s,sheet,datums,[...sheet.tolerances??[]]);
   }else store(s,sheet,[...sheet.datums??[]],[...sheet.tolerances??[],full as DrawingToleranceFrame]);
  });
  const label='letter' in full?t`Datum ${full.letter}`:t`Tolerance ${(sheet.tolerances?.length??0)+1} · ${gdtCharacteristicNames()[full.characteristic]}`;
  return t`${label} on ${describeGdtTarget(s.state.document,full.target)}, ${viewName(full.view)} at ${num(at2[0])}, ${num(at2[1])} (${sheet.title}).`;
 }};
 return command;
}
