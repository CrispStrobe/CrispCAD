// SPDX-License-Identifier: BSD-3-Clause
// "Code an object": the source on the left, everything else in one toolbar row and a narrow column with the solid, the
// parameters and the button that makes it. The same panel is the docked code workspace, which stays open and keeps drafts.
import {t,codeExamples,codeExampleProgram,exportCodeSource,importKernelCADFile,getLocale,createCadSession,defaultCodeProgram,CadCodeError,pruneDocument,CAD_SCRIPT_REVISION,hasTriangulatedLofts} from '@brickwright/cad-core';
import type {CadSession,CodeProgram,CadDocument,ExactCommandHost,KernelCADFileImport} from '@brickwright/cad-core';
import type {BodyMesh,GeometryResult} from '@brickwright/cad-geometry';
import {iconButton} from './icons.js';
import {createCodeWorkspaceStore} from './code-workspace-state.js';
import type {CodeWorkspaceStorage} from './code-workspace-state.js';
import {codeWorkspaceStyle} from './code-workspace-style.js';
import {mountCodeField} from './code-field.js';
import type {CodeField} from './code-field.js';
import {CODE_FILE_ACCEPT,codeByteLimit,codeLanguageLabel,codeLanguageOfFile,codeLanguages,codeStarter,convertCode,detectCodeLanguage,readProgram} from './code-languages.js';
import type {CodeLanguage,CodeOverrides,ReadProgram} from './code-languages.js';
import {mountCodeParameters} from './code-parameters.js';
import type {CodeParameterRow} from './code-parameters.js';
import {mountSolidPreview} from './code-preview.js';
import {codeElement as el,conversionNotes,editorTools,iconMenu,languagePicker,languageReference,statusLine,toolbarGroup} from './code-controls.js';
const sameProgram=(a:CodeProgram|undefined,b:CodeProgram|undefined)=>JSON.stringify(a)===JSON.stringify(b);
/** What belongs to the text besides itself; Undo of a loaded example, file or language brings it back with the text. */
interface SourceState {language:CodeLanguage;overrides:CodeOverrides;version:CodeProgram['version'];name:string}
export interface CodePanelOptions {
 workspaceStorage?:CodeWorkspaceStorage;
 /** Switches the workspace to kernelCAD scripts, with `source` as the text when given. */
 openKernelCad?:(source?:string)=>void;
 /** The exact kernel, for kernelCAD scripts with a fillet, chamfer or shell. */
 exact?:ExactCommandHost;
 /** Asks for the non-commercial confirmation when a kernelCAD script's licence needs it. */
 withConfirmation?<T>(action:(confirmed:{nonCommercial?:boolean})=>Promise<T>):Promise<T|undefined>;
 writeClipboard?:(text:string)=>Promise<void>;
}
export function mountCodePanel(parent:HTMLElement,session:CadSession,evaluate:(doc:CadDocument)=>Promise<GeometryResult>,after:()=>Promise<unknown>,onExport?:(file:{name:string;bytes:Uint8Array;mime:string})=>void|Promise<void>,onModelSource?:()=>void,options:CodePanelOptions={}){
 const dialog=el('dialog'),style=el('style');style.textContent=codeWorkspaceStyle;
 dialog.className='code-dialog';dialog.setAttribute('aria-label',t('Code object'));parent.append(style,dialog);
 const drafts=createCodeWorkspaceStore(options.workspaceStorage);
 let disposed=false,view=0,workspaceMode=false,activeTarget:string|undefined,activeProject:string|undefined;
 let markSource:((at:number,end:number,expected:string)=>boolean)|undefined;
 let cleanup:(()=>void)|undefined,focusSource:(()=>void)|undefined,useLanguage:((language:CodeLanguage)=>void)|undefined,opener:HTMLElement|undefined;
 function hide(restoreFocus=true){
  cleanup?.();cleanup=undefined;focusSource=undefined;useLanguage=undefined;markSource=undefined;view++;
  if(dialog.open)dialog.close();
  if(restoreFocus&&opener?.isConnected)opener.focus();
 }
 function show(requestedId?:string,workspace=false,newDraft=false){
  if(disposed)return;
  const current=session.state;
  if(workspace&&!newDraft&&dialog.open&&workspaceMode&&activeProject===current.document.id&&(requestedId===undefined||requestedId===activeTarget)){focusSource?.();return;}
  hide(false);
  const root=parent.getRootNode();opener=(root instanceof ShadowRoot?root.activeElement:document.activeElement) as HTMLElement|undefined;
  workspaceMode=workspace;const version=++view,projectId=current.document.id;
  let id=requestedId;
  if(workspace&&!newDraft&&!id){const latest=drafts.latest(projectId);if(latest?.targetId&&current.document.nodes[latest.targetId]?.kind==='code')id=latest.targetId;}
  let model=current.document,expected=current.revision;
  const node=id?model.nodes[id]:undefined;if(id&&node?.kind!=='code')throw new Error(t('Select a code object'));
  const original=node?.kind==='code'?node.program:defaultCodeProgram(),restored=workspace?drafts.load(projectId,id):undefined;
  let baseline=restored?restored.baseline:(node?.kind==='code'?structuredClone(node.program):undefined);
  let stale=!!restored&&!!id&&!sameProgram(restored.baseline,node?.kind==='code'?node.program:undefined);
  let language:CodeLanguage=restored?.written?.language??'cadcode';
  // The CAD Script revision of the draft: an existing object keeps its own (the session decides
  // whether an edit keeps revision-1 lofts), new code is written in the current revision.
  let revision:CodeProgram['version']=restored?.program.version??(node?.kind==='code'?node.program.version:CAD_SCRIPT_REVISION);
  let overrides:CodeOverrides=structuredClone(restored?.written?.parameters??restored?.program.parameters??original.parameters),defaults:CodeOverrides={};
  let converted:CodeProgram=restored?.program??original;
  /** The text as it was offered (new object, example): as long as it is unchanged, nothing of the user's is in it. */
  let offered=id||restored?undefined:original.source;
  /** `busy`: a build the user asked for. An automatic preview never blocks one; the newer `run` wins. */
  let busy=false,applying=false,warned=false,inputVersion=0,importVersion=0,run=0,previewTimer:ReturnType<typeof setTimeout>|undefined;
  activeTarget=id;activeProject=projectId;
  dialog.classList.toggle('code-workspace',workspace);dialog.setAttribute('aria-label',t(workspace?'CAD code workspace':'Code object'));
  dialog.replaceChildren();

  const name=el('input','code-name');name.value=restored?.name??node?.name??t('Coded plate');name.setAttribute('aria-label',t('Code object name'));name.title=t('Name');name.disabled=!!id;
  const examples=el('select','code-examples');examples.setAttribute('aria-label',t('Code examples'));examples.title=t('Code examples');
  {const first=el('option','',t('Examples…'));first.value='';examples.append(first);
   for(const [group,title] of [['basics',t('Basics')],['parts',t('Parts')],['patterns',t('Patterns')],['booleans',t('Combinations')]] as const){const items=el('optgroup');items.label=title;for(const example of codeExamples)if(example.group===group){const option=el('option','',example.title[getLocale()]);option.value=example.id;items.append(option);}if(items.children.length)examples.append(items);}
   const others=el('optgroup');others.label=t('Other languages');for(const {id:other,label} of codeLanguages)if(other!=='cadcode'&&!(workspace&&other==='kcad')){const option=el('option','',label);option.value=`language:${other}`;others.append(option);}examples.append(others);}
  examples.onchange=()=>{
   const choice=examples.value;if(!choice)return;
   if(choice.startsWith('language:')){const next=choice.slice(9) as CodeLanguage;load(codeStarter(next),{language:next,overrides:{},version:CAD_SCRIPT_REVISION,name:id?name.value:t('Coded plate')},true);}
   else load(codeExampleProgram(choice).source,{language:'cadcode',overrides:{},version:CAD_SCRIPT_REVISION,name:codeExamples.find(e=>e.id===choice)!.title[getLocale()]},true);
   // The language picker already names a starter's language.
   examples.value=choice.startsWith('language:')?'':choice;status.say(t('Example loaded.'),'done');
  };
  const picker=languagePicker(language,switchLanguage);
  const file=el('input');file.type='file';file.accept=CODE_FILE_ACCEPT;file.hidden=true;file.setAttribute('aria-label',t('Import CAD source'));
  const tools=editorTools(()=>field as CodeField<unknown>);
  const exporting=iconMenu('Export source',t('Export source…'),()=>codeLanguages.filter(item=>item.id===language||item.id!=='kcad').map(item=>({label:`${item.label} (.${item.extension})`,action:()=>exportAs(item.id)})));exporting.button.disabled=!onExport;
  const copy=iconButton('Copy',t('Copy source'),async()=>{try{await (options.writeClipboard??(text=>navigator.clipboard.writeText(text)))(field.value);status.say(t('Source copied.'));}catch(error){reportError(error,false);}});
  const reference=iconButton('Language reference',t('Language reference'),()=>showReference(!referenceOpen));reference.setAttribute('aria-expanded','false');
  const preview=iconButton('Simulate',t('Preview code'),()=>void build(false));
  let linked:HTMLButtonElement|undefined;
  if(onModelSource)linked=iconButton('Model source',t(id?'Apply & show model source':'Create & show model source'),async()=>{if(await build(true)){hide();onModelSource();}});
  const header=el('header','code-toolbar');header.append(name,examples,picker,tools.group,toolbarGroup(iconButton('Import source',t('Import source…'),()=>file.click()),file,exporting.element,copy),toolbarGroup(reference,preview,...(linked?[linked]:[]),...(workspace?[iconButton('Add',t('New code draft'),()=>show(undefined,true,true))]:[])),iconButton('Close',t('Close code'),()=>hide(),'dialog-close'));

  const solid=mountSolidPreview(t('Preview of the coded solid')),measures=el('p','code-measures'),notes=conversionNotes(),status=statusLine();
  const parameters=mountCodeParameters((key,value)=>{if(value===undefined||String(value)===String(defaults[key]))delete overrides[key];else overrides[key]=value;changed();});
  const offer=el('button','code-offer');offer.type='button';offer.hidden=true;
  const reload=el('button','',t('Use current model'));reload.hidden=!stale;reload.onclick=()=>{
   const current=session.state;
   if(current.document.id!==projectId){status.say(t('A different design is open. Reopen the code workspace.'),'error');return;}
   const target=id?current.document.nodes[id]:undefined;
   if(id&&target?.kind!=='code'){status.say(t('This code object was removed. Restore it with Undo before applying.'),'error');return;}
   model=current.document;expected=current.revision;baseline=target?.kind==='code'?structuredClone(target.program):undefined;stale=false;reload.hidden=true;
   // Refreshing the baseline invalidates geometry and Apply work already in flight.
   inputVersion++;status.say(t('Draft kept. Preview it against the current model before applying.'));persist();schedulePreview();
  };
  // Saved revision-1 lofts are triangulated along a fixed diagonal; upgrading rebuilds them as
  // ruled surfaces in one Undo step (docs/CODE-MODE.md#language-revisions).
  const upgrade=el('button','',t('Upgrade lofts to ruled surfaces'));upgrade.hidden=!(id&&node?.kind==='code'&&hasTriangulatedLofts(node.program));
  upgrade.title=t('This object’s lofts are triangulated along one diagonal, as saved. Upgrading rebuilds them as ruled surfaces; Undo restores them.');
  upgrade.onclick=()=>{
   if(!id||!active())return;
   if(stale||session.state.revision!==expected){markStale();return;}
   applying=true;
   try{session.upgradeLofts([id]);}catch(error){reportError(error,false);return;}finally{applying=false;}
   const target=session.state.document.nodes[id];
   model=session.state.document;expected=session.state.revision;if(target?.kind==='code')baseline=structuredClone(target.program);revision=2;upgrade.hidden=true;
   inputVersion++;persist();schedulePreview();
   status.say(t('Lofts upgraded to ruled surfaces. Undo restores the triangulated lofts.'));
  };
  const apply=el('button','primary code-apply');apply.type='button';
  const applyFace=()=>{apply.textContent=t(id?'Update':'Create');const label=t(id?'Update code object':'Create code object');apply.setAttribute('aria-label',label);apply.title=label;if(linked){linked.title=t(id?'Apply & show model source':'Create & show model source');linked.setAttribute('aria-label',linked.title);}};applyFace();
  const details=el('div','code-details');details.append(solid.element,measures,parameters.element,notes.element,upgrade);
  const side=el('div','code-preview-pane'),foot=el('footer');foot.append(status.element,offer,reload,apply);side.append(details,foot);
  let referenceOpen=false,referencePanel:HTMLElement|undefined;
  function showReference(open:boolean){
   referenceOpen=open;referencePanel?.remove();referencePanel=undefined;details.hidden=open;reference.setAttribute('aria-expanded',String(open));reference.classList.toggle('active',open);
   if(open){referencePanel=languageReference(language,(text,caret)=>field.insert(text,caret));side.prepend(referencePanel);}
  }

  const state=():SourceState=>({language,overrides:structuredClone(overrides),version:revision,name:name.value});
  const field=mountCodeField<SourceState>({
   label:t('CAD code source'),text:restored?.written?.source??restored?.program.source??original.source,language,state,
   onState(next){
    overrides=structuredClone(next.overrides);defaults={};revision=next.version;if(!id)name.value=next.name;
    if(next.language!==language){language=next.language;picker.value=language;field.setLanguage(language);if(referenceOpen)showReference(true);}
   },
   onChange:changed,onRun:()=>void build(false),onHistory:tools.history,
   // A whole script in another language brings its language along, unless it would land inside the user's own text.
   onPaste(text,whole){const found=detectCodeLanguage(text);if(!found||found===language||!whole&&field.value!==offered)return false;adopt(found,text);return true;},
  });
  const layout=el('div','code-layout'),left=el('div','code-source-pane');left.append(field.element);layout.append(left,side);dialog.append(header,layout);

  function active(){return !disposed&&view===version&&dialog.open;}
  /** Another text in one step that Undo takes back. */
  function load(text:string,next:SourceState,example=false){if(example)offered=text;field.replace(text,next);}
  function adopt(next:CodeLanguage,text:string){
   if(workspace&&next==='kcad'){hide(false);options.openKernelCad?.(text);return;}
   load(text,{language:next,overrides:{},version:CAD_SCRIPT_REVISION,name:name.value});
  }
  // What each language held when it was left: going back without an edit in between restores it to the letter.
  const kept=new Map<CodeLanguage,{text:string;state:SourceState}>();let arrived:{from:CodeLanguage;text:string}|undefined;
  function switchLanguage(next:CodeLanguage){
   picker.value=language;if(next===language)return;
   if(workspace&&next==='kcad'){hide(false);options.openKernelCad?.();return;}
   const from=language,text=field.value,before=state(),back=kept.get(next);kept.set(from,{text,state:before});
   let result=arrived?.from===next&&arrived.text===text&&back?back:undefined;
   if(!result&&text===offered)result=undefined;
   else if(!result)try{const made=convertCode(from,next,text,overrides,revision);if(made)result={text:made.text,state:{...before,language:next,overrides:made.overrides,version:made.version}};}catch{/* The text has an error, or something the other language cannot say. */}
   if(result)load(result.text,{...result.state,name:name.value});
   else if(back)load(back.text,{...back.state,name:name.value});
   else load(codeStarter(next),{language:next,overrides:{},version:CAD_SCRIPT_REVISION,name:name.value},true);
   arrived={from,text:field.value};
  }
  file.onchange=async()=>{
   const selected=file.files?.[0],startedAt=inputVersion,request=++importVersion;file.value='';if(!selected)return;
   try{
    if(selected.size>65536)throw Error(t('Source exceeds 64 KiB'));
    const text=await selected.text();
    // Only the most recently selected file may replace this draft or report an
    // error. A newer import can start before either file has finished reading.
    if(!active()||startedAt!==inputVersion||request!==importVersion)return;
    const next=codeLanguageOfFile(selected.name,text);
    if(new TextEncoder().encode(text).length>codeByteLimit(next))throw Error(t('Source exceeds 32 KiB'));
    adopt(next,text);if(!active())return;
    status.say(t('Source loaded.'),'done');
    if(next!=='kcad')try{read();}catch(error){reportError(error,false);}
   }catch(error){if(active()&&startedAt===inputVersion&&request===importVersion)reportError(error,false);}
  };
  async function exportAs(target:CodeLanguage){
   try{
    let text=field.value;
    if(target!==language){const made=convertCode(language,target,text,overrides,revision);if(!made)throw new Error(t('This script makes several bodies; create them and export the model instead.'));text=made.text;}
    else if(target==='cadcode')text=exportCodeSource({version:revision,language:'brickwright-cad-script',source:text,parameters:readProgram('cadcode',text,overrides,revision).program.parameters});
    await onExport?.({name:`${(name.value||'object').replace(/[^A-Za-z0-9_-]+/g,'_')}.${codeLanguages.find(item=>item.id===target)!.extension}`,bytes:new TextEncoder().encode(text),mime:'text/plain'});
    if(active())status.say(t`Saved as ${codeLanguageLabel(target)}.`);
   }catch(error){if(active())reportError(error,false);}
  }

  function persist(){
   if(!workspace)return;
   const program:CodeProgram=language==='cadcode'?{version:revision,language:'brickwright-cad-script',source:field.value,parameters:structuredClone(overrides) as Record<string,string>}:converted;
   const saved=drafts.save({projectId,...(id?{targetId:id}:{}),name:name.value,program,...(baseline?{baseline}:{}),...(language==='scad'||language==='jscad'?{written:{language,source:field.value,parameters:structuredClone(overrides)}}:{})});
   if(!saved.persistent&&(!warned||!saved.accepted)){warned=true;status.say(!saved.accepted?t('Draft exceeds workspace storage limits. Export your source to keep it.'):t('Draft kept for this session. Device storage is unavailable.'));}
  }
  function schedulePreview(){clearTimeout(previewTimer);if(!stale&&active())previewTimer=setTimeout(()=>void build(false,true),450);}
  function changed(){
   inputVersion++;field.setError(undefined);offer.hidden=true;solid.stale();status.say('');
   if(field.value!==offered)examples.value='';
   persist();schedulePreview();
  }
  function reportError(error:unknown,go:boolean){
   const message=error instanceof Error?error.message:String(error),source=field.value;
   if(error instanceof CadCodeError){
    const from=Math.min(error.offset,source.length),to=from+Math.max(1,source.slice(from).match(/^[\w$]+/)?.[0].length??1);
    field.setError({from,to,message:error.detail});status.say(message,'error',()=>field.select(from,Math.min(to,source.length)));if(go)field.select(from,Math.min(to,source.length));
   }else status.say(message,'error');
   // Text that reads like another language: one tap reads it as that, without changing it.
   const found=detectCodeLanguage(source);
   if(found&&found!==language){offer.hidden=false;offer.textContent=t`Read as ${codeLanguageLabel(found)}`;offer.onclick=()=>adopt(found,field.value);}
  }
  function markStale(){
   stale=true;reload.hidden=!workspace;solid.stale();clearTimeout(previewTimer);
   status.say(t(workspace?'The model changed. Use current model to keep your draft and review it again.':'The model changed. Close and reopen this editor before applying.'));
  }
  function showParameters(result:Pick<ReadProgram,'values'|'formulas'>&{defaults?:CodeOverrides}){
   for(const [key,value] of Object.entries(result.values))if(!Object.hasOwn(overrides,key))defaults[key]=value;Object.assign(defaults,result.defaults);
   parameters.show(Object.entries(result.values).map(([key,value]):CodeParameterRow=>{
    const formula=result.formulas?.[key],unit=formula?.unit==='mm'?'mm':formula?.unit==='deg'?'°':'';
    return {name:key,value,unit,changed:Object.hasOwn(overrides,key),kind:formula?'expression':typeof value==='number'?'number':typeof value==='boolean'?'boolean':'text',...(formula&&!Number.isFinite(Number(formula.expression))?{hint:`${formula.expression} = ${formula.value}${unit&&` ${unit}`}`}:{})};
   }));
  }
  /** The text as CAD Script; the parameters and notes are shown with it. */
  function read():CodeProgram{
   const result=readProgram(language as Exclude<CodeLanguage,'kcad'>,field.value,overrides,revision);
   converted=result.program;showParameters(result);notes.show(result.notes);return result.program;
  }
  function trial(p:CodeProgram){const draft=createCadSession(model);try{const target=id??draft.addCode(p,name.value.trim());if(id)draft.updateCode(id,p);return {document:draft.state.document,target};}finally{draft.dispose();}}
  /** What the text makes: a program for one body, or (kernelCAD, for a new object) a fragment with its parts. */
  async function readSource(commit:boolean):Promise<{program:CodeProgram}|{parts:KernelCADFileImport}|undefined>{
   if(language!=='kcad')return {program:read()};
   const exact=options.exact&&{run:((request,signal)=>{status.say(t('Computing fillets, chamfers and shells on the exact kernel…'));return options.exact!.run(request,signal);}) as ExactCommandHost['run']};
   const text=field.value,values=structuredClone(overrides),convert=(confirmed:{nonCommercial?:boolean})=>importKernelCADFile('script.kcad.ts',text,values,{ownWork:true,...confirmed},exact);
   // A preview makes nothing to keep; the question comes when the parts enter the model.
   const parts=commit&&options.withConfirmation?await options.withConfirmation(convert):await convert({nonCommercial:true});
   if(!parts)return undefined;
   if(!id)return {parts};
   const only=parts.fragment.roots.length===1?parts.fragment.nodes[parts.fragment.roots[0]]:undefined;
   if(only?.kind!=='code')throw new Error(t('This script makes several bodies or needs the exact kernel. Close, clear the selection and create it as a new object.'));
   return {program:only.program};
  }
  async function build(commit:boolean,automatic=false):Promise<boolean>{
   if(busy||!active())return false;
   if(stale||session.state.revision!==expected){markStale();return false;}
   clearTimeout(previewTimer);const mine=++run,submittedVersion=inputVersion,submittedName=name.value;
   if(!automatic){busy=true;preview.disabled=apply.disabled=true;if(linked)linked.disabled=true;status.say(t('Building coded solid…'));}
   const outdated=()=>!active()||mine!==run;
   try{
    const made=await readSource(commit);
    if(outdated())return false;
    if(!made){status.say(t('Not created.'));return false;}
    if(inputVersion!==submittedVersion)return false;
    let bodies:BodyMesh[],volume:number;const submitted='program' in made?made.program:undefined;
    if('parts' in made){const result=await evaluate(made.parts.fragment);({bodies,volume}=result);}
    else{
     const draft=trial(made.program);
     // When adding a new coded body or editing a standalone root coded body, evaluate only that
     // body in isolation (the geometry kernel caches its mesh by shape key, so the full-scene
     // rebuild after session.addCode/updateCode is a cache hit).
     const alone=()=>{const doc=structuredClone(draft.document);doc.roots=[draft.target];delete doc.joints;pruneDocument(doc);return doc;};
     const result=await evaluate(!id||draft.document.roots.includes(draft.target)?alone():draft.document);
     if(outdated())return false;
     let body=result.bodies.find(b=>b.id===draft.target);
     if(!body&&session.state.revision===expected&&inputVersion===submittedVersion)body=(await evaluate(alone())).bodies[0];
     if(!body&&inputVersion===submittedVersion&&session.state.revision===expected&&!outdated())throw new Error(t('The coded output is unavailable'));
     bodies=body?[body]:[];volume=body?.volume??0;
    }
    if(outdated())return false;
    if(session.state.revision!==expected){markStale();return false;}
    if(inputVersion!==submittedVersion)return false;
    if(!commit||workspace){
     solid.show(bodies);const triangles=bodies.reduce((sum,body)=>sum+body.indices.length/3,0);
     measures.textContent=[...(bodies.length>1?[t`${bodies.length} parts`]:[]),t`${volume.toLocaleString(getLocale(),{maximumFractionDigits:2})} mm³ · ${triangles.toLocaleString(getLocale())} triangles`].join(' · ');
    }
    if('parts' in made){
     const read=made.parts.converted;showParameters({values:read.parameters});
     notes.show([...(read.features?[t`${read.features.length} fillets, chamfers or shells were computed by the exact kernel.`]:[]),...read.warnings,...read.skippedParts.map(part=>t`Part ${part.name} left out: ${part.reason}`)]);
    }
    field.setError(undefined);status.say(t(commit?'Code accepted.':'Preview ready.'),'done');
    if(commit){
     applying=true;
     try{
      const previousId=id;
      if('parts' in made)session.insert(made.parts.fragment,[0,0,0],{label:'Create kernelCAD parts'});
      else if(id)session.updateCode(id,submitted!);else id=session.addCode(submitted!,submittedName.trim(),{position:[0,0,-bodies[0].bounds.min[2]]});
      expected=session.state.revision;model=session.state.document;if(submitted)baseline=structuredClone(submitted);activeTarget=id;
      if(workspace){if(previousId!==id)drafts.remove(projectId,previousId);persist();name.disabled=true;applyFace();}
     }finally{applying=false;}
     if(!workspace)hide();
     const completionView=view,completionRevision=session.state.revision;
     await after();
     // The modal may have closed itself above. Other closes, replacements,
     // draft edits and model changes must cancel this view's linked follow-up.
     if(disposed||view!==completionView||inputVersion!==submittedVersion||session.state.revision!==completionRevision)return false;
    }
    return true;
   }catch(error){if(!outdated()&&inputVersion===submittedVersion)reportError(error,!automatic);return false;}
   finally{
    if(!automatic){busy=false;preview.disabled=apply.disabled=false;if(linked)linked.disabled=false;}
    if(mine===run&&active()&&inputVersion!==submittedVersion)schedulePreview();
   }
  }
  apply.onclick=()=>void build(true);name.oninput=()=>{persist();};
  // A call of the script marked by a tap on a face it made (PLAN.md P13), which typing clears.
  markSource=(at,end,expectedText)=>{
   if(language!=='cadcode'||field.value!==expectedText){status.say(t('The draft differs from the script of the body, so its line is not marked.'));field.mark(undefined);return false;}
   field.mark({from:at,to:end});status.say(t`Line ${field.value.slice(0,at).split('\n').length}: ${field.value.slice(at,end).split('\n')[0]}`);return true;
  };
  if(language==='cadcode'||language==='scad'||language==='jscad')try{read();}catch{/* The first preview says it. */}
  const unsubscribe=session.subscribe(state=>{if(!applying&&state.revision!==expected)markStale();});
  cleanup=()=>{clearTimeout(previewTimer);persist();unsubscribe();field.dispose();solid.dispose();};focusSource=()=>field.focus();useLanguage=switchLanguage;
  if(workspace)dialog.show();else dialog.showModal();field.focus();
  if(stale)markStale();else schedulePreview();persist();
 }
 dialog.addEventListener('cancel',event=>{event.preventDefault();hide();});
 dialog.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape'&&!event.defaultPrevented&&!event.isComposing){event.preventDefault();hide();}});
 return {
  open:(id?:string)=>show(id),
  /** Mark the call `at`…`end` in the code workspace when it shows object `id` with the program `source`; whether it did. */
  mark(id:string,at:number,end:number,source:string):boolean{return workspaceMode&&dialog.open&&activeTarget===id&&!!markSource?.(at,end,source);},
  /** Open the workspace on object `id` and mark the call there. */
  reveal(id:string,at:number,end:number,source:string){show(id,true);markSource?.(at,end,source);},
  openWorkspace(id?:string,language?:CodeLanguage){show(id,true);if(language)useLanguage?.(language);},
  close:()=>hide(),
  get isWorkspaceOpen(){return workspaceMode&&dialog.open;},
  dispose(){hide(false);disposed=true;dialog.remove();style.remove();}
 };
}
