// SPDX-License-Identifier: BSD-3-Clause
// kernelCAD scripts written in the editor: source on one side, a preview that follows the typing,
// the script's parameters, and Create/Update, which puts every part into the model as an editable
// CAD Script body in one Undo step. The script itself is a draft of this device (it can be saved as
// a .kcad.ts file); the bounded converter reads it, nothing is executed.
import {t,getLocale,importKernelCADFile,CadCodeError,constructionInputs} from '@brickwright/cad-core';
import {iconButton} from './icons.js';
import type {CadDocument,CadSession,ExactCommandHost,KernelCADFileImport} from '@brickwright/cad-core';
import type {GeometryResult} from '@brickwright/cad-geometry';
import type {CodeWorkspaceStorage} from './code-workspace-state.js';
import {codeElement as el,conversionNotes,editorTools,languagePicker,languageReference,statusLine,toolbarGroup} from './code-controls.js';
import {mountCodeField} from './code-field.js';
import type {CodeField} from './code-field.js';
import {KCAD_STARTER} from './code-languages.js';
import type {CodeLanguage,CodeOverrides} from './code-languages.js';
import {mountCodeParameters} from './code-parameters.js';
import {mountSolidPreview} from './code-preview.js';
const STORAGE_KEY='brickwright-cad:kcad-workspace:v1',MAX_DRAFTS=8,MAX_SOURCE=65536;
export interface KcadPanelHost {
 /** The exact kernel, loaded when a script first uses a fillet, chamfer or shell. */
 exact?:ExactCommandHost;
 evaluate(document:CadDocument):Promise<GeometryResult>;
 /** Asks for the non-commercial confirmation when the script's licence needs it. */
 withConfirmation<T>(action:(confirmed:{nonCommercial?:boolean})=>Promise<T>):Promise<T|undefined>;
 after():Promise<unknown>;
 onExport?(file:{name:string;bytes:Uint8Array;mime:string}):void|Promise<void>;
 storage?:CodeWorkspaceStorage;
 /** Switches to the workspace of the other languages. */
 openCadScript(language?:CodeLanguage):void;
 writeClipboard?:(text:string)=>Promise<void>;
}
/** Top-level roots of `doc` that are in `ids` or wrap any node in `ids` (e.g. after fillet, Boolean, mirror, split). */
export function enclosingRoots(doc:CadDocument,ids:readonly string[]):string[]{
 const wanted=new Set(ids);
 if(!wanted.size)return [];
 const hasAny=(id:string,seen:Set<string>):boolean=>{
  if(wanted.has(id))return true;
  if(seen.has(id))return false;
  seen.add(id);
  for(const child of constructionInputs(doc.nodes[id]))if(hasAny(child,seen))return true;
  return false;
 };
 return doc.roots.filter(root=>hasAny(root,new Set()));
}
export function mountKcadPanel(shell:HTMLElement,session:CadSession,host:KcadPanelHost){
 const dialog=el('dialog','code-dialog code-workspace kcad-workspace');dialog.setAttribute('aria-label',t('kernelCAD script workspace'));shell.append(dialog);
 let field:CodeField<CodeOverrides>|undefined,overrides:CodeOverrides={},defaults:CodeOverrides={},inserted:string[]=[],project='',version=0,timer:ReturnType<typeof setTimeout>|undefined,busy=false,disposed=false;
 const tools=editorTools(()=>field as CodeField<unknown>),picker=el('input');picker.type='file';picker.accept='.ts,.js';picker.hidden=true;picker.setAttribute('aria-label',t('Open kernelCAD file'));
 const save=iconButton('Export source',t('Save as .kcad.ts'),()=>void host.onExport?.({name:'model.kcad.ts',bytes:new TextEncoder().encode(field!.value),mime:'text/plain'}));save.hidden=!host.onExport;
 const copy=iconButton('Copy',t('Copy source'),async()=>{try{await (host.writeClipboard??(text=>navigator.clipboard.writeText(text)))(field!.value);status.say(t('Source copied.'));}catch(error){status.say(error instanceof Error?error.message:String(error),'error');}});
 const language=languagePicker('kcad',next=>{language.value='kcad';if(next!=='kcad'){close();host.openCadScript(next);}});
 const reference=iconButton('Language reference',t('Language reference'),()=>{const open=!panel.isConnected;if(open)side.prepend(panel);else panel.remove();details.hidden=open;reference.classList.toggle('active',open);reference.setAttribute('aria-expanded',String(open));});reference.setAttribute('aria-expanded','false');
 const preview=iconButton('Simulate',t('Preview code'),()=>void build(false));
 const header=el('header','code-toolbar');header.append(language,tools.group,toolbarGroup(iconButton('Import source',t('Open file…'),()=>picker.click()),picker,save,copy),toolbarGroup(iconButton('Code',t('Load example'),()=>field!.replace(KCAD_STARTER,{})),reference,preview),iconButton('Close',t('Close code'),()=>close(),'dialog-close'));
 const layout=el('div','code-layout'),left=el('div','code-source-pane'),side=el('div','code-preview-pane'),details=el('div','code-details'),foot=el('footer');
 const solid=mountSolidPreview(t('Preview of the script’s parts')),measures=el('p','code-measures'),notes=conversionNotes(),status=statusLine(),panel=languageReference('kcad',(text,caret)=>field!.insert(text,caret));
 const parameters=mountCodeParameters((name,value)=>{if(value===undefined||value===defaults[name])delete overrides[name];else overrides[name]=value;changed();});
 const apply=el('button','primary code-apply',t('Create parts'));apply.type='button';apply.onclick=()=>void build(true);
 details.append(solid.element,measures,parameters.element,notes.element);foot.append(status.element,apply);side.append(details,foot);layout.append(left,side);dialog.append(header,layout);

 type Draft={projectId:string;source:string;inserted?:string[]};
 const drafts=():Draft[]=>{try{const raw:unknown=JSON.parse(host.storage?.getItem(STORAGE_KEY)??'[]');return Array.isArray(raw)?raw.filter((d):d is Draft=>!!d&&typeof d.projectId==='string'&&typeof d.source==='string'&&d.source.length<=MAX_SOURCE&&(d.inserted===undefined||(Array.isArray(d.inserted)&&d.inserted.every((id:unknown)=>typeof id==='string')))):[];}catch{return [];}};
 const persist=()=>{if(project&&field)try{host.storage?.setItem(STORAGE_KEY,JSON.stringify([...drafts().filter(d=>d.projectId!==project),{projectId:project,source:field.value,...(inserted.length?{inserted}:{}) }].slice(-MAX_DRAFTS)));}catch{/* The draft stays in this window. */}};
 /** The parts made from this script that are still in the model (including any wrapped in a fillet or Boolean): Update replaces exactly these. */
 const current=()=>enclosingRoots(session.state.document,inserted);
 const label=()=>{apply.textContent=current().length?t('Update parts'):t('Create parts');};
 function changed(){version++;field?.setError(undefined);solid.stale();persist();status.say('');clearTimeout(timer);timer=setTimeout(()=>void build(false,true),500);}
 function showParameters(read:KernelCADFileImport){
  const values=read.converted.parameters;for(const [name,value] of Object.entries(values))if(!Object.hasOwn(overrides,name))defaults[name]=value;
  parameters.show(Object.entries(values).map(([name,value])=>({name,value,changed:Object.hasOwn(overrides,name),kind:typeof value==='number'?'number':typeof value==='boolean'?'boolean':'text'})));
 }
 /** Says in the status line that the exact kernel is at work, before it loads. */
 const exactHost=():ExactCommandHost|undefined=>host.exact&&{run:(request,signal)=>{status.say(t('Computing fillets, chamfers and shells on the exact kernel…'));return host.exact!.run(request,signal);}};
 async function build(commit:boolean,automatic=false){
  if(disposed||!dialog.open||!field)return;
  if(busy){if(automatic){clearTimeout(timer);timer=setTimeout(()=>void build(false,true),300);}return;}
  busy=true;preview.disabled=apply.disabled=true;clearTimeout(timer);const started=version,expected=session.state.revision,source=field.value;if(!automatic)status.say(t('Building coded solid…'));
  try{
   const convert=(confirmed:{nonCommercial?:boolean})=>importKernelCADFile('script.kcad.ts',source,overrides,{ownWork:true,...confirmed},exactHost());
   // A preview makes nothing to keep; the question comes when the parts enter the model.
   const read=commit?await host.withConfirmation(convert):await convert({nonCommercial:true});
   if(!read){status.say(t('Not created.'));return;}
   const result=await host.evaluate(read.fragment);
   if(disposed||!dialog.open||started!==version)return;
   solid.show(result.bodies);
   measures.textContent=t`${read.fragment.roots.length} parts · ${result.volume.toLocaleString(getLocale(),{maximumFractionDigits:2})} mm³`;showParameters(read);
   notes.show([...(read.converted.features?[t`${read.converted.features.length} fillets, chamfers or shells were computed by the exact kernel.`]:[]),...read.converted.warnings,...read.converted.skippedParts.map(part=>t`Part ${part.name} left out: ${part.reason}`)]);
   if(commit){
    if(session.state.revision!==expected)throw new Error(t('The model changed while importing. Try importing again.'));
    const before=new Set(session.state.document.roots),replaced=current();
    session.insert(read.fragment,[0,0,0],{label:replaced.length?'Update kernelCAD parts':'Create kernelCAD parts',replace:replaced});
    inserted=session.state.document.roots.filter(id=>!before.has(id));persist();label();
    status.say(t('In the model as editable CAD Script parts. Undo takes them back.'));
    await host.after();
   }else status.say(t('Preview ready.'),'done');
  }catch(error){
   if(started!==version)return;
   const at=error instanceof CadCodeError?Math.min(error.offset,source.length):-1,to=at+Math.max(1,source.slice(at).match(/^[\w$]+/)?.[0].length??1),go=()=>field!.select(at,Math.min(to,source.length));
   status.say(error instanceof Error?error.message:String(error),'error',at<0?undefined:go);
   if(error instanceof CadCodeError){field.setError({from:at,to,message:error.detail});if(!automatic)go();}
  }finally{busy=false;preview.disabled=apply.disabled=false;}
 }
 picker.onchange=async()=>{
  const file=picker.files?.[0];picker.value='';if(!file)return;
  if(file.size>MAX_SOURCE){status.say(t('kernelCAD source exceeds 64 KiB'),'error');return;}
  field!.replace(await file.text(),{});inserted=[];label();persist();
 };
 dialog.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape'&&!event.defaultPrevented&&!event.isComposing){event.preventDefault();close();}});
 function close(){clearTimeout(timer);if(dialog.open){persist();dialog.close();}}
 return {
  /** Opens the workspace; `source` replaces its text in one step that the text's Undo takes back. */
  open(source?:string){
   if(project!==session.state.document.id||!field){
    persist();project=session.state.document.id;const saved=drafts().find(d=>d.projectId===project);inserted=saved?.inserted?[...saved.inserted]:[];overrides={};defaults={};
    field?.dispose();field?.element.remove();
    field=mountCodeField<CodeOverrides>({label:t('kernelCAD source'),text:saved?.source??KCAD_STARTER,language:'kcad',state:()=>structuredClone(overrides),onState:next=>{overrides=structuredClone(next);defaults={};},onChange:changed,onRun:()=>void build(false),onHistory:tools.history});
    left.append(field.element);
   }
   if(source!==undefined)field.replace(source,{});
   label();if(!dialog.open)dialog.show();field.focus();void build(false,true);
  },
  close,get isOpen(){return dialog.open;},
  dispose(){disposed=true;clearTimeout(timer);field?.dispose();solid.dispose();dialog.remove();},
 };
}
