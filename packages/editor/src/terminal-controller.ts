// SPDX-License-Identifier: BSD-3-Clause
import {parseLdrawCommand,runLdrawCommand,parseRepairCommand,runRepairCommand,parseLayFlatCommand,runLayFlatCommand,parseFitBedCommand,runFitBedCommand,parseArrangeCommand,runArrangeCommand,parseEstimateCommand,runEstimateCommand,formatPrintEstimate,parseJointCommand} from '@brickwright/cad-core';
import type {MeshRepairHost,PrintHost} from '@brickwright/cad-core';
import type {LdrawHost} from '@brickwright/cad-core';
import {changeStepWithKernel,parseStepChange,isOpenProfile,parsePaintCommand,runPaintCommand,runCurveCommand,runDrawCommand,parseEdgeGroupCommand,runEdgeGroupCommand,runStepFeatureImport,parseRequireCommand,parsePrinterCommand,parseScriptNumberCommand,runScriptNumberCommand,parseFaceSketchCommand,runFaceSketchCommand,runConstraintCommand,parseRemoveFeature,removeExactFeatureWithKernel,runParameterSweepCommand,runRevisionDiffCommand,ASSEMBLY_COMMANDS,DRAWING_GDT_COMMANDS,parseAssemblyCommand,parseDrawingGdtCommand,commandHelp,commandRegistry,commandScriptLines,runCommandScript,createCommandJournal,EXACT_FEATURE_COMMANDS,findCommandSpec,formatExactResult,interactiveCommandNames,listModel,parseUpgradeLofts,parseExactCommand,parseExactFeatureCommand,parseImportCommand,parseRecomputeCommand,parseSheetCommand,runSheetCommand,parseSurfaceCommand,parseLoftCommand,runLoftCommand,runSurfaceCommand,prepareCommand,fastenerTable,parseFastenCommand,parseHoleCommand,parsePartCommand,recomputeExactFeatures,runExactFeatureCommand,runStepImport,runIgesImport,runFreecadImport,t,formatManufacturingReport,parseManufacturingCommand,parseSplitCommand,parseMaterialsCommand,formatMaterialsReport,parseSurfaceBlendCommand,formatSurfaceBlendReport,parseStepEvidenceCommand,parseSectionProbeCommand,formatSectionProbeReport,EDIT_COMMANDS,parseEditCommand,parseFacesCommand,runFaceListing} from '@brickwright/cad-core';
import {solveOutlinePoints} from './outline-constraint-solve.js';
import {sketchLetters} from '@brickwright/cad-geometry';
import type {EditCommandName,GeneratorRecipe,CadSession,Vec3,SessionCommandRecord,CommandSpec,CommandStep,CommandValue,PreparedCommand,JournalExportFormat,ExactCommandHost,ExactCommandFile,ManufacturingHost,MaterialsHost,SurfaceBlendHost,AssemblyHost,DrawingGdtHost,SectionProbeHost,DesignMeasureHost} from '@brickwright/cad-core';
import type {CadCommand} from './index.js';
import {terminalArguments,terminalTokens} from './terminal-coordinates.js';
import {createPresetDocument} from './shapes.js';
import {createTerminalAliases} from './terminal-aliases.js';
import type {TerminalAlias} from './terminal-aliases.js';

export interface TerminalStorage {getItem(key:string):string|null;setItem(key:string,value:string):void}
export interface TerminalEntry {id:number;kind:'input'|'action'|'output'|'error';summary:string;text?:string}
export interface TerminalPrompt {command:string;message:string;point:boolean;plane?:'XY';base?:Vec3}
export interface TerminalState {entries:readonly TerminalEntry[];history:readonly string[];prompt?:TerminalPrompt;busy:boolean}
export interface TerminalCompletion {text:string;caret:number;label:string;description:string}
type Value=CommandValue;
/** Threaded ISO screws are the shape library's screw generator (docs/SCREW-REDESIGN.md). */
const presetBuilder=(recipe:GeneratorRecipe,name:string)=>createPresetDocument(recipe.preset,name,{recipe});
type Step=CommandStep;
type Pending={name:string;steps:readonly Step[];values:Value[];revision:number;projectId:string;targets?:readonly string[];finish:(values:Value[])=>void;invocation:PreparedCommand['invocation']};
export type TerminalOptions={executeEditorCommand:(command:CadCommand)=>void|Promise<void>;openCodeWorkspace:()=>void;storage?:TerminalStorage;
 /** Serves `export step`, `measure exact`, `fillet`, `chamfer`, `shell` and `recompute exact`
  * (the editor's lazily loaded exact-kernel worker). */
 exact?:ExactCommandHost;
 /** Serves `check` (the manufacturing check: the geometry worker, and the exact worker when asked). */
 manufacturing?:ManufacturingHost;
 /** Serves `materials` (meshes in the geometry worker, exact volumes when asked). */
 materials?:MaterialsHost;
 /** Serves `repair` (mesh repair in the geometry worker). */
 meshRepair?:MeshRepairHost;
 /** Serves `lay-flat`, `fit-bed` and `estimate` (the evaluated meshes). */
 print?:PrintHost;
 /** View-only rollback in the editor (`rollback <step>` / `rollback end`, P19). */
 rollback?:{enter(stepRef:string):string;leave():string};
 /** Serves `blends` (the exact worker's data, analysed in the geometry worker). */
 blends?:SurfaceBlendHost;
 /** Serves `explode auto` (body bounds) and `mechanism` (the geometry worker). */
 assembly?:AssemblyHost;
 /** Serves `datum` and `tolerance` (the sheet's exact layout, as the drawing dialog projects it). */
 drawing?:DrawingGdtHost;
 /** Serves `section` (the section probe, in the geometry worker). */
 section?:SectionProbeHost;
 /** Serves `sweep` and the geometry of `diff` (the geometry worker). */
 measure?:DesignMeasureHost;
 /** Delivers a file a command produced, such as the STEP export. */
 saveFile?:(file:ExactCommandFile)=>Promise<void>;
 /** Lets the user choose a STEP file for `import step` (undefined: cancelled). */
 pickStepFile?:()=>Promise<{name:string;bytes:Uint8Array}|undefined>;
 /** `import iges`: choose an IGES file (.igs, .iges). */
 pickIgesFile?:()=>Promise<{name:string;bytes:Uint8Array}|undefined>;
 pickFreecadFile?:()=>Promise<{name:string;bytes:Uint8Array}|undefined>;
 /** `import lyl`: choose and import a layerling project; its report, or undefined when cancelled. */
 importLyl?:()=>Promise<string|undefined>;
 /** Serves `import ldraw`, `ldraw part` and `export ldraw`. */
 ldraw?:LdrawHost;
 /** `import ldraw`: choose an LDraw model (.ldr, .mpd, .dat). */
 pickLdrawFile?:()=>Promise<{name:string;bytes:Uint8Array}|undefined>;
 /** Called after `import step` added bodies, e.g. to frame them. */
 afterStepImport?:(ids:readonly string[])=>void|Promise<void>};
/** Terminal help/completion order comes from the shared command registry. */
export const terminalCommands:readonly CommandSpec[]=commandRegistry.filter(entry=>entry.terminal);

export function completeTerminalCommand(text:string,customAliases:readonly TerminalAlias[]=[]):string[] {
 const query=text.toLowerCase().trim();if(/\s/.test(query))return [];
 return terminalCommands.filter(entry=>entry.name.startsWith(query)||entry.aliases.some(alias=>alias.startsWith(query))||customAliases.some(alias=>alias.command===entry.name&&alias.name.startsWith(query)))
  .sort((a,b)=>Number(!a.name.startsWith(query))-Number(!b.name.startsWith(query))||a.name.localeCompare(b.name)).map(entry=>entry.name);
}

const findCommand=(token:string)=>{const spec=findCommandSpec(token);return spec?.terminal?spec:undefined;};
const quoteArgument=(value:string)=>'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';

export function createTerminalController(session:CadSession,options:TerminalOptions){
 let entries:TerminalEntry[]=[],history:string[]=[],serial=0,pending:Pending|undefined,busy=false,disposed=false,executing=false;
 let projectId=session.state.document.id,lastPoint:Vec3|undefined;
 // The last multi-line script, repeated by empty Enter or `repeat` until another command runs.
 let lastScript:string|undefined;
 const listeners=new Set<(state:TerminalState)=>void>();
 const customAliases=createTerminalAliases(terminalCommands,options.storage);
 // Host-owned journal of accepted commands; never part of the document or its history.
 const journal=createCommandJournal(session);
 const resolveCommand=(token:string)=>findCommand(customAliases.resolve(token)??token);
 const historyKey=()=>`brickwright-cad:terminal-history:v1:${projectId}`;
 function loadHistory(){history=[];try{const value=JSON.parse(options.storage?.getItem(historyKey())??'[]');if(Array.isArray(value))history=value.filter(item=>typeof item==='string'&&item.length<=4096).slice(-100);}catch{}}
 loadHistory();
 const state=():TerminalState=>({entries:entries.map(entry=>({...entry})),history:[...history],busy,prompt:pending?{command:pending.name,message:pending.steps[pending.values.length].message,point:!!pending.steps[pending.values.length].point,plane:pending.steps[pending.values.length].plane,base:lastPoint&&[...lastPoint]}:undefined});
 const emit=()=>{if(!disposed)for(const listener of listeners)listener(state());};
 function append(kind:TerminalEntry['kind'],summary:string,text?:string){
  // Large imported meshes remain in the session; avoid duplicating them into a DOM transcript.
  const replay=text&&text.length<=2*1024*1024?text:undefined;
  entries.push({id:++serial,kind,summary:summary+(text&&!replay?' · '+t('Replay text exceeds the terminal limit.'):''),...(replay?{text:replay}:{})});
  let bytes=entries.reduce((sum,entry)=>sum+entry.summary.length+(entry.text?.length??0),0);
  while(entries.length>200||bytes>2*1024*1024&&entries.length>1){const entry=entries.shift()!;bytes-=entry.summary.length+(entry.text?.length??0);}
  emit();
 }
 function remember(text:string){lastScript=undefined;if(text.length>4096||/^apply\s/i.test(text))return;if(history.at(-1)!==text)history.push(text);history=history.slice(-100);try{options.storage?.setItem(historyKey(),JSON.stringify(history));}catch{}}
 const unsubscribeCommands=session.subscribeCommands((record:SessionCommandRecord)=>append('action',record.summary,record.text));
 const unsubscribe=session.subscribe(current=>{
  if(current.document.id!==projectId){projectId=current.document.id;pending=undefined;lastPoint=undefined;lastScript=undefined;entries=[];loadHistory();emit();}
  else if(pending&&!executing&&current.revision!==pending.revision){pending=undefined;append('error',t('The model changed. Start the command again.'));}
  else if(pending?.targets&&!executing&&JSON.stringify(current.selection.filter(id=>current.document.roots.includes(id)))!==JSON.stringify(pending.targets)){pending=undefined;append('error',t('The selection changed. Start the command again.'));}
 });
 function complete(text:string,caret=text.length):TerminalCompletion[]{
  if(disposed||busy||text.length>4096)return [];
  caret=Math.max(0,Math.min(text.length,caret));
  const before=terminalTokens(text.slice(0,caret),true),last=before.at(-1),current=last?.end===caret?last:undefined;
  const prior=current?before.slice(0,-1):before,start=current?.start??caret;
  const end=terminalTokens(text,true).find(token=>token.start===start)?.end??caret;
  const prefix=current?.value??'',query=prefix.toLowerCase();
  let kind:'commands'|'aliases'|'bodies'|'sketches'|undefined,argumentsBefore=prior;
  if(pending){kind=pending.steps[pending.values.length].completion;}
  else if(!prior.length){kind='commands';}
  else{
   const name=resolveCommand(prior[0].value)?.name;argumentsBefore=prior.slice(1);
   if(name==='help'&&!argumentsBefore.length)kind='commands';
   else if((name==='alias'||name==='unalias')&&!argumentsBefore.length)kind='aliases';
   else if(name==='alias'&&argumentsBefore.length===1)kind='commands';
   else if(name==='extrude'&&!argumentsBefore.length)kind='sketches';
   else if(name==='select'&&!/^\s*\[/.test(text.slice(prior[0].end)))kind='bodies';
  }
  const choices:{value:string;label:string;description:string}[]=[];
  if(kind==='commands'){
   for(const name of completeTerminalCommand(prefix,customAliases.list())){const command=findCommand(name)!;choices.push({value:name,label:name,description:t(command.description)});}
  }else if(kind==='aliases'){
   for(const alias of customAliases.list())if(alias.name.startsWith(query))choices.push({value:alias.name,label:alias.name,description:alias.command});
  }else if(kind){
   if(kind==='sketches'&&argumentsBefore.length)return [];
   if(kind==='bodies'&&argumentsBefore.some(token=>!token.quoted&&['all','none'].includes(token.value.toLowerCase())))return [];
   const doc=session.state.document;
   const entities=kind==='bodies'?doc.roots.map(id=>doc.nodes[id]):Object.values(doc.sketches??{});
   const names=new Map<string,number>();for(const entity of entities)names.set(entity.name,(names.get(entity.name)??0)+1);
   const ids=new Set(entities.map(entity=>entity.id));
   const used=new Set(argumentsBefore.map(token=>token.value));
   for(const entity of entities){
    if(kind==='sketches'&&'profile' in entity&&isOpenProfile(entity.profile))continue;
    if(used.has(entity.id)||used.has(entity.name))continue;
    if(entity.name.toLowerCase().startsWith(query)&&entity.name&&!/[\x00-\x1f\x7f]/.test(entity.name)&&names.get(entity.name)===1&&!ids.has(entity.name))choices.push({value:quoteArgument(entity.name),label:entity.name,description:entity.id});
    if(entity.id.toLowerCase().startsWith(query))choices.push({value:entity.id,label:entity.id,description:entity.name});
   }
   choices.sort((a,b)=>Number(!a.value.startsWith('"'))-Number(!b.value.startsWith('"'))||a.label.localeCompare(b.label));
   if(kind==='bodies'&&!argumentsBefore.length&&!current?.quoted){
    for(const keyword of ['all','none'])if(keyword.startsWith(query))choices.unshift({value:keyword,label:keyword,description:t(findCommand('select')!.description)});
   }
  }
  return choices.map(choice=>{
   const suffix=text.slice(end),gap=/^\s*/.exec(suffix)![0].length,replacement=choice.value+(suffix?'':' ');
   return {text:text.slice(0,start)+replacement+suffix,caret:start+replacement.length+gap,label:choice.label,description:choice.description};
  });
 }
 function begin(args:string[],command:PreparedCommand){
  if(args.length>command.steps.length)throw new Error(t('Too many arguments. Use help for command syntax.'));
  pending={name:command.name,steps:command.steps,values:[],revision:session.state.revision,projectId,finish:command.finish,invocation:command.invocation,targets:command.targets};
  for(const arg of args)answer(arg);
  emit();
 }
 function answer(text:string){
  const active=pending;if(!active)return;
  if(active.revision!==session.state.revision||active.projectId!==session.state.document.id){pending=undefined;throw new Error(t('The model changed. Start the command again.'));}
  const step=active.steps[active.values.length],value=step.parse(text,active.values);
  const values=[...active.values,value];
  if(values.length===active.steps.length){
   executing=true;
   try{journal.withInvocation(active.invocation(values),()=>active.finish(values));pending=undefined;if(step.point)lastPoint=[...value as Vec3];}
   finally{executing=false;}
  }else{active.values=values;if(step.point)lastPoint=[...value as Vec3];}
  emit();
 }
 function start(name:string,args:string[]){begin(args,prepareCommand(session,name,{lastPoint:()=>lastPoint}));}
 /** Custom aliases apply to the first word of each script line, as they do when typed. */
 const expandScriptAliases=(script:string)=>script.split(/\r?\n/).map(line=>{
  const match=/^(\s*)(\S+)([\s\S]*)$/.exec(line);if(!match||match[2].startsWith('//'))return line;
  const target=customAliases.resolve(match[2]);return target?match[1]+target+match[3]:line;
 }).join('\n');
 /** A multi-line script: all lines commit as one Undo step, or nothing changes. */
 async function runScript(script:string){
  lastScript=script;busy=true;
  const count=commandScriptLines(script),shown=script.split(/\r?\n/);
  append('input',(shown.length>24?[...shown.slice(0,23),'…']:shown).join('\n').slice(0,4000));
  try{
   const done=await runCommandScript(session,expandScriptAliases(script),{exact:options.exact,generated:presetBuilder,...(options.manufacturing?{manufacturing:options.manufacturing}:{}),...(options.materials?{materials:options.materials}:{}),...(options.meshRepair?{meshRepair:options.meshRepair}:{}),...(options.print?{print:options.print}:{}),...(options.blends?{blends:options.blends}:{}),...(options.assembly?{assembly:options.assembly}:{}),...(options.drawing?{drawing:options.drawing}:{}),...(options.section?{section:options.section}:{}),...(options.measure?{measure:options.measure}:{}),journal,record:(line,commit)=>journal.withInvocation(line,commit)});
   for(const result of done.results)if(result.output!==undefined)append('output',result.output);
   for(const file of done.files){
    if(!options.saveFile)throw new Error(t('This host has not provided file export'));
    await options.saveFile(file);
   }
   append('output',done.edited?t`Script: ${count} commands, committed as one Undo step.`:t`Script: ${count} commands; the model did not change.`);
  }catch(error){
   const message=error instanceof Error?error.message:String(error);
   append('error',error&&typeof error==='object'&&'line' in error?message+' '+t('The script changed nothing.'):message);
  }finally{busy=false;emit();}
 }
 async function submit(raw:string){
  if(disposed||busy)return;let text=raw.trim();
  if(!pending&&!text)text=lastScript??history.at(-1)??'';
  if(!pending&&!text)return;
  if(text.length>2*1024*1024){append('error',t('Command text exceeds the terminal limit.'));return;}
  if(!pending){
   const first=/^(\S+)([\s\S]*)$/.exec(text)!;
   if(resolveCommand(first[1].toLowerCase())?.name==='repeat'&&!/[\r\n]/.test(text)){
    const previous=lastScript??history.at(-1);
    if(first[2].trim()||!previous){append('input',text);append('error',first[2].trim()?t('Too many arguments. Use help for command syntax.'):t('Nothing to repeat.'));return;}
    text=previous;
   }
  }
  if(/[\r\n]/.test(text)){
   if(pending){append('error',t('Finish or cancel the current command before running a script.'));return;}
   return runScript(text);
  }
  busy=true;emit();
  try{
   if(pending){append('input',text||'↵');answer(text);return;}
   const match=/^(\S+)(?:\s+([\s\S]*))?$/.exec(text)!;
   const token=match[1].toLowerCase(),tail=match[2]??'';
   const definition=resolveCommand(token);
   if(!definition)throw new Error(t`Unknown command: ${token}. Type help.`);
   const name=definition.name;
   append('input',text.length>240?text.slice(0,237)+'…':text);if(name!=='apply')remember(text);
   if(name==='apply'||name==='select'&&tail.trim().startsWith('[')){session.executeCommand(name+' '+tail);return;}
   const args=name==='select'?(tail.trim()?[tail]:[]):terminalArguments(tail);
   // A sketch name can itself begin with a quote. Keep its original quoting until the prompt parses it.
   if(name==='extrude'&&args.length){const first=terminalTokens(tail)[0];args[0]=tail.slice(first.start,first.end);}
   if(name==='help'){
    if(args.length>1)throw new Error(t('Too many arguments. Use help for command syntax.'));
    const entry=args.length?resolveCommand(args[0]):undefined;
    if(args.length&&!entry)throw new Error(t('Unknown editor command'));
    append('output',commandHelp(entry,entry?customAliases.list().filter(alias=>alias.command===entry.name).map(alias=>alias.name):[],terminalCommands));return;
   }
   if(name==='alias'){
    if(args.length>2)throw new Error(t('Usage: alias [name [command]].'));
    if(args.length===0){const saved=customAliases.list();append('output',saved.length?saved.map(alias=>`${alias.name} → ${alias.command}`).join('\n'):t('No custom aliases. Use alias <name> <command> to add one.'));return;}
    if(args.length===1){const alias=customAliases.get(args[0]);append('output',`${alias.name} → ${alias.command}`);return;}
    const result=customAliases.set(args[0],args[1]);append('output',`${result.alias.name} → ${result.alias.command}`);
    if(!result.saved)append('error',t('Aliases are available for this session, but could not be saved.'));return;
   }
   if(name==='unalias'){
    if(args.length!==1)throw new Error(t('Usage: unalias <name>.'));
    const result=customAliases.remove(args[0]);append('output',t('Alias removed.')+' '+result.name);
    if(!result.saved)append('error',t('Aliases are available for this session, but could not be saved.'));return;
   }
   if(name==='list'){
    if(args.length)throw new Error(t('Too many arguments. Use help for command syntax.'));
    append('output',listModel(session));return;
   }
   if(name==='clear'){if(args.length)throw new Error(t('Too many arguments. Use help for command syntax.'));entries=[];emit();return;}
   if((name==='thread'||name==='coil'||name==='rib')&&!tail.trim()){await options.executeEditorCommand(name);return;}
   if((name==='hole'||name==='part')&&!tail.trim()){await options.executeEditorCommand(name==='hole'?'hole':'standard-part');return;}
   if(name==='hole'||name==='fasten'||name==='part'){const command=name==='hole'?parseHoleCommand(session,tail):name==='fasten'?parseFastenCommand(session,tail,{generated:presetBuilder}):parsePartCommand(session,tail,{generated:presetBuilder});append('output',journal.withInvocation(command.invocation,()=>command.run()));return;}
   if(name==='fasteners'){append('output',fastenerTable(tail));return;}
   if(name==='split'&&!tail.trim()){await options.executeEditorCommand('split-body');return;}
   if(name==='split'){const command=parseSplitCommand(session,tail);append('output',journal.withInvocation(command.invocation,()=>command.run()));return;}
   if(name==='estimate'){append('output',t('Slicing the bodies into layers…'));append('output',formatPrintEstimate(await runEstimateCommand(session,options.print,parseEstimateCommand(session,tail))));return;}
   if(name==='lay-flat'){append('output',(await runLayFlatCommand(session,options.print,parseLayFlatCommand(session,tail),{record:(line,commit)=>journal.withInvocation(line,commit)})).output);return;}
   if(name==='joint'||name==='joints'||name==='printed-joint'){append('output',await parseJointCommand(session,tail).run(session,options.print,undefined,(line,commit)=>journal.withInvocation(line,commit)));return;}
   if(name==='fit-bed'){append('output',t('Planning the pieces…'));append('output',(await runFitBedCommand(session,options.print,parseFitBedCommand(session,tail),{record:(line,commit)=>journal.withInvocation(line,commit)})).output);return;}
   if(name==='arrange'){append('output',t('Arranging bodies on the build plate…'));append('output',(await runArrangeCommand(session,options.print,parseArrangeCommand(session,tail),{record:(line,commit)=>journal.withInvocation(line,commit)})).output);return;}
   if(name==='repair'){
    const parsed=parseRepairCommand(session,tail);
    append('output',t('Repairing the mesh…'));
    append('output',(await runRepairCommand(session,options.meshRepair,parsed,{record:(line,commit)=>journal.withInvocation(line,commit)})).output);
    return;
   }
   if(name==='materials'){
    const parsed=parseMaterialsCommand(session,tail);
    if(!options.materials)throw new Error(t('The materials report is not available in this host.'));
    append('output',parsed.exact?t('Measuring on the exact kernel…'):t('Measuring…'));
    append('output',formatMaterialsReport(await options.materials.inspect(session.state.document,{bodies:parsed.bodies,exact:parsed.exact})));
    return;
   }
   if(name==='section'){
    const parsed=parseSectionProbeCommand(session,tail);
    if(!options.section)throw new Error(t('The section probe is not available in this host.'));
    append('output',t('Cutting the bodies…'));
    append('output',formatSectionProbeReport(await options.section.probe(session.state.document,parsed.request)));
    return;
   }
   if(name==='require'){
    // Requirements kept in the model: edits are one Undo step; list and check measure the model (holes on the exact body).
    const command=parseRequireCommand(session,tail);
    if(command.edits){append('output',journal.withInvocation(command.invocation,()=>command.runNow(session)));return;}
    append('output',t('Checking…'));
    append('output',await command.run(session,{...(options.measure?{measure:options.measure}:{}),...(options.exact?{exact:options.exact}:{})}));
    return;
   }
   if(name==='printer'){
    const command=parsePrinterCommand(session,tail);
    append('output',command.edits?journal.withInvocation(command.invocation,()=>command.run(session)):command.run(session));
    return;
   }
   if(name==='sweep'){
    if(tail.trim()&&!/^\s*apply\b/i.test(tail))append('output',t('Building the cases…'));
    append('output',(await runParameterSweepCommand(session,tail,options.measure,{exact:options.exact,generated:presetBuilder,solveOutline:solveOutlinePoints,record:(line,commit)=>journal.withInvocation(line,commit)})).output);
    return;
   }
   if(name==='diff'){
    append('output',(await runRevisionDiffCommand(session,tail,{...(options.measure?{measure:options.measure}:{})})).output);
    return;
   }
   if(name==='blends'){
    const parsed=parseSurfaceBlendCommand(session,tail);
    if(!options.blends)throw new Error(t('The surface-blend inspection is not available in this host.'));
    append('output',t('Reading the exact B-rep…'));
    append('output',formatSurfaceBlendReport(await options.blends.inspect(session.state.document,{bodies:parsed.bodies})));
    return;
   }
   if(name==='evidence'){
    const parsed=parseStepEvidenceCommand(session,tail);
    if(!options.exact)throw new Error(t('The exact kernel is not available in this host.'));
    if(parsed.file)throw new Error(t('In the editor, type evidence step and choose the model bodies, or use File › STEP evidence to choose a file.'));
    append('output',t('Reading on the exact kernel…'));
    const result=await options.exact.run({operation:'step-evidence',document:session.state.document,bodies:parsed.bodies});
    append('output',formatExactResult(result,session.state.document).output);
    return;
   }
   // Typed edits; a bridged command without arguments still opens its dialog or acts on the selection.
   if((EDIT_COMMANDS as readonly string[]).includes(name)&&(tail.trim()||!definition.editorBridge)){
    const command=parseEditCommand(session,name as EditCommandName,tail);
    const record=<T,>(line:string,commit:()=>T)=>journal.withInvocation(line,commit);
    if(command.async){append('output',t('Measuring…'));append('output',await command.run(session,options.assembly,undefined,record));return;}
    append('output',command.edits?record(command.invocation,()=>command.run(session) as string):command.run(session) as string);return;
   }
   if(name==='upgrade-lofts'){const command=parseUpgradeLofts(session,tail);append('output',journal.withInvocation(command.invocation,()=>command.run()));return;}
   if(name==='code'){if(args.length)throw new Error(t('Too many arguments. Use help for command syntax.'));options.openCodeWorkspace();return;}
   if(name==='kcad'){if(args.length)throw new Error(t('Too many arguments. Use help for command syntax.'));await options.executeEditorCommand('kcad-workspace');return;}
   if(name==='journal'){
    if(!args.length){append('output',journal.summary());return;}
    if(args[0]!=='export'||args.length>2||args[1]!==undefined&&!['cadscript','replay'].includes(args[1]))throw new Error(t('Usage: journal [export [cadscript|replay]].'));
    append('output',journal.export((args[1]??'cadscript') as JournalExportFormat));return;
   }
   if(name==='edge-group'){
    const command=parseEdgeGroupCommand(session,tail);
    if(!options.exact)throw new Error(t('The exact kernel is not available in this host.'));
    if(command.action!=='show')append('output',t('Running on the exact kernel…'));
    append('output',(await runEdgeGroupCommand(session,options.exact,command,{record:(line,commit)=>journal.withInvocation(line,commit)})).output);return;
   }
   const stepChange=name==='step'&&options.exact?parseStepChange(session,tail):undefined;
   if(stepChange){append('output',(await changeStepWithKernel(session,options.exact,stepChange,{record:(line,commit)=>journal.withInvocation(line,commit)})).output);return;}
   if(name==='remove-feature'){
    if(!options.exact)throw new Error(t('The exact kernel is not available in this host.'));
    append('output',(await removeExactFeatureWithKernel(session,options.exact,parseRemoveFeature(session,tail),{record:(line,commit)=>journal.withInvocation(line,commit)})).output);return;
   }
   if(EXACT_FEATURE_COMMANDS.includes(name)||name==='recompute'){
    const parsed=name==='recompute'?undefined:parseExactFeatureCommand(session,name,tail),recompute=parsed?undefined:parseRecomputeCommand(session,tail);
    if(!options.exact)throw new Error(t('The exact kernel is not available in this host.'));
    append('output',t('Running on the exact kernel…'));
    const record=<T,>(line:string,commit:()=>T)=>journal.withInvocation(line,commit);
    const done=parsed?await runExactFeatureCommand(session,options.exact,parsed,{record}):await recomputeExactFeatures(session,options.exact,recompute!.features,{record,invocation:recompute!.invocation,solve:solveOutlinePoints});
    append('output',done.output);
    return;
   }
   if(name==='script-number'){
    // With the exact kernel, features built on the body are computed again in the same Undo step.
    append('output',(await runScriptNumberCommand(session,options.exact,parseScriptNumberCommand(session,tail),{record:(line,commit)=>journal.withInvocation(line,commit)})).output);
    return;
   }
   if(name==='rollback'){
    if(!options.rollback)throw new Error(t('rollback needs the interactive editor.'));
    const arg=tail.trim().replace(/^"(.*)"$/,'$1');
    if(!arg)throw new Error(t('Usage: rollback <step name|id> | rollback end'));
    append('output',arg.toLowerCase()==='end'?options.rollback.leave():options.rollback.enter(arg));
    return;
   }
   if(name==='constraint'){
    const controller=new AbortController();
    const output=await runConstraintCommand(session,tail,request=>solveOutlinePoints(request,controller.signal));
    append('output',output);
    return;
   }
   if(name==='draw-sketch'){
    append('output',(await runDrawCommand(session,tail,{solve:solveOutlinePoints,letters:sketchLetters,exact:options.exact,record:(line,commit)=>journal.withInvocation(line,commit)})).output);
    return;
   }
   if(name==='draw-curve'){
    append('output',(await runCurveCommand(session,tail,{exact:options.exact,solve:solveOutlinePoints,record:(line,commit)=>journal.withInvocation(line,commit)})).output);
    return;
   }
   if(name==='face-sketch'){
    const command=parseFaceSketchCommand(session,tail);
    append('output',t('Running on the exact kernel…'));
    append('output',(await runFaceSketchCommand(session,options.exact,command,{record:(line,commit)=>journal.withInvocation(line,commit)})).output);
    return;
   }
   if(name==='surface'){
    const command=parseSurfaceCommand(session,tail);
    if(command.kind!=='list')append('output',t('Running on the exact kernel…'));
    append('output',(await runSurfaceCommand(session,options.exact,command,{record:(line,commit)=>journal.withInvocation(line,commit)})).output);
    return;
   }
   if(name==='paint'){
    append('output',(await runPaintCommand(session,options.exact,parsePaintCommand(session.state.document,tail),{record:(line,commit)=>journal.withInvocation(line,commit)})).output);
    return;
   }
   if(name==='loft-through'){
    const command=parseLoftCommand(session.state.document,tail);
    append('output',t('Running on the exact kernel…'));
    append('output',(await runLoftCommand(session,options.exact,command,{record:(line,commit)=>journal.withInvocation(line,commit)})).output);
    return;
   }
   if(name==='sheetmetal'){
    const command=parseSheetCommand(session,tail);
    if(command.kind!=='list')append('output',t('Running on the exact kernel…'));
    const done=await runSheetCommand(session,options.exact,command,{record:(line,commit)=>journal.withInvocation(line,commit)});
    append('output',done.output);
    if(done.file){if(!options.saveFile)throw new Error(t('This host has not provided file export'));await options.saveFile(done.file);}
    return;
   }
   if((DRAWING_GDT_COMMANDS as readonly string[]).includes(name)){
    const command=parseDrawingGdtCommand(session,name,tail);
    const record=<T,>(line:string,commit:()=>T)=>journal.withInvocation(line,commit);
    if(command.async){append('output',t('Laying out the sheet…'));append('output',await command.run(session,options.drawing,undefined,record));return;}
    append('output',command.edits?record(command.invocation,()=>command.run(session) as string):command.run(session) as string);return;
   }
   if((ASSEMBLY_COMMANDS as readonly string[]).includes(name)){
    const command=parseAssemblyCommand(session,name,tail);
    if(command.async){append('output',name==='mechanism'?t('Sweeping the joint…'):name==='mate'?t('Solving…'):t('Planning…'));append('output',await command.run(session,options.assembly,undefined,(line,commit)=>journal.withInvocation(line,commit),options.exact));return;}
    append('output',command.edits?journal.withInvocation(command.invocation,()=>command.run(session) as string):command.run(session) as string);
    return;
   }
   if(name==='check'){
    const parsed=parseManufacturingCommand(session,tail);
    if(!options.manufacturing)throw new Error(t('The manufacturing check is not available in this host.'));
    append('output',parsed.settings.exact?t('Checking on the exact kernel…'):t('Checking…'));
    const report=await options.manufacturing.check(session.state.document,{bodies:parsed.bodies,settings:parsed.settings});
    append('output',formatManufacturingReport(report));
    return;
   }
   const ldraw=name==='ldraw'&&tail.trim()||name==='import'||name==='export'?parseLdrawCommand(session,name,tail):undefined;
   if(name==='ldraw'&&!ldraw){await options.executeEditorCommand('ldraw-part');return;}
   if(ldraw){
    let file:{name:string;bytes:Uint8Array}|undefined;
    if(ldraw.kind==='model'){
     if(ldraw.file)throw new Error(t('In the editor, type import ldraw and choose the file.'));
     if(!options.pickLdrawFile)throw new Error(t('This host cannot open files.'));
     file=await options.pickLdrawFile();
     if(!file){append('output',t('Import cancelled.'));return;}
    }
    append('output',ldraw.kind==='export'?t('Writing the LDraw part…'):t('Reading the LDraw files…'));
    const done=await runLdrawCommand(session,options.ldraw,ldraw,{...(file?{file}:{}),record:(line,commit)=>journal.withInvocation(line,commit)});
    append('output',done.output);
    if(done.file){if(!options.saveFile)throw new Error(t('This host has not provided file export'));await options.saveFile(done.file);}
    else await options.afterStepImport?.(done.ids);
    return;
   }
   if(name==='import'){
    const {format,file,features}=parseImportCommand(tail),iges=format==='iges';
    if(format==='lyl'){
     if(file)throw new Error(t('In the editor, type import lyl and choose the file.'));
     if(!options.importLyl)throw new Error(t('This host cannot open files.'));
     const output=await options.importLyl();
     append('output',output??t('Import cancelled.'));return;
    }
    if(format==='freecad'){
     if(file)throw new Error(t('In the editor, type import freecad and choose the file.'));
     if(!options.exact)throw new Error(t('The exact kernel is not available in this host.'));
     if(!options.pickFreecadFile)throw new Error(t('This host cannot open files.'));
     const chosen=await options.pickFreecadFile();
     if(!chosen){append('output',t('Import cancelled.'));return;}
     append('output',t('Reading the FreeCAD file on the exact kernel…'));
     const done=await runFreecadImport(session,options.exact,chosen,{record:(line,commit)=>journal.withInvocation(line,commit)});
     append('output',done.output);
     await options.afterStepImport?.(done.ids);
     return;
    }
    if(file)throw new Error(iges?t('In the editor, type import iges and choose the file.'):t('In the editor, type import step and choose the file.'));
    if(!options.exact)throw new Error(t('The exact kernel is not available in this host.'));
    const pick=iges?options.pickIgesFile:options.pickStepFile;
    if(!pick)throw new Error(t('This host cannot open files.'));
    const chosen=await pick();
    if(!chosen){append('output',t('Import cancelled.'));return;}
    append('output',iges?t('Reading the IGES file on the exact kernel…'):t('Reading the STEP file on the exact kernel…'));
    const record=<T,>(line:string,commit:()=>T)=>journal.withInvocation(line,commit);
    const done=features?await runStepFeatureImport(session,options.exact,chosen,{record}):await (iges?runIgesImport:runStepImport)(session,options.exact,chosen,{record});
    append('output',done.output);
    await options.afterStepImport?.(done.ids);
    return;
   }
   if(name==='faces'){
    const query=parseFacesCommand(session,tail);
    if(!options.exact)throw new Error(t('The exact kernel is not available in this host.'));
    append('output',t('Reading the exact B-rep…'));
    append('output',(await runFaceListing(session,options.exact,query)).text);return;
   }
   if(definition.kernel==='exact'){
    const exact=parseExactCommand(session,name,tail);
    if(exact){
     if(!options.exact)throw new Error(t('The exact kernel is not available in this host.'));
     const document=session.state.document;
     append('output',t('Running on the exact kernel…'));
     const formatted=formatExactResult(await options.exact.run({operation:exact.operation,document,bodies:exact.bodies}),document);
     append('output',formatted.output);
     if(formatted.file){
      if(!options.saveFile)throw new Error(t('This host has not provided file export'));
      await options.saveFile(formatted.file);
     }
     return;
    }
   }
   if(interactiveCommandNames.includes(name)){start(name,args);return;}
   if(args.length)throw new Error(t('Too many arguments. Use help for command syntax.'));
   await options.executeEditorCommand(name as CadCommand);
  }catch(error){append('error',error instanceof Error?error.message:String(error));}
  finally{busy=false;emit();}
 }
 return {
  get state(){return state();},submit,complete,
  /** Durable journal text; see exportCommandJournal. Never changes the model. */
  exportJournal(format:JournalExportFormat='cadscript'){return journal.export(format);},
  reportError(error:unknown){append('error',error instanceof Error?error.message:String(error));},
  submitPoint(value:Vec3){if(!pending?.steps[pending.values.length].point)return;return submit(value.join(','));},
  cancel(){if(pending){pending=undefined;append('output',t('Command canceled.'));}},
  clear(){entries=[];emit();},
  subscribe(listener:(state:TerminalState)=>void){listeners.add(listener);return()=>{listeners.delete(listener);};},
  dispose(){disposed=true;pending=undefined;unsubscribe();unsubscribeCommands();journal.dispose();listeners.clear();}
 };
}
