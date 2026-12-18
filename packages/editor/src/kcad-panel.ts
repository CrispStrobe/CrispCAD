// SPDX-License-Identifier: BSD-3-Clause
// kernelCAD scripts written in the editor: source on one side, a preview that follows the typing,
// the script's parameters, and Create/Update, which puts every part into the model as an editable
// CAD Script body in one Undo step. The script itself is a draft of this device (it can be saved as
// a .kcad.ts file); the bounded converter reads it, nothing is executed.
import {t,importKernelCADFile,CadCodeError,constructionInputs} from '@brickwright/cad-core';
import {iconButton} from './icons.js';
import type {CadDocument,CadSession,ExactCommandHost,KernelCADFileImport} from '@brickwright/cad-core';
import type {GeometryResult} from '@brickwright/cad-geometry';
import type {CodeWorkspaceStorage} from './code-workspace-state.js';
import {evaluatedPreview} from './shapes.js';
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;};
const STORAGE_KEY='brickwright-cad:kcad-workspace:v1',MAX_DRAFTS=8,MAX_SOURCE=65536;
export const KCAD_STARTER=`// kernelCAD script. Millimetres; box() starts at the origin, cylinder(height, radius) stands on Z = 0.
const width = param('width', 60);
const bore = param('bore', 6);

const plate = box(width, 30, 5);
// Parameters are combined with methods: width.divide(2), width.add(5).
const hole = cylinder(20, bore.divide(2)).translate(width.divide(2), 15, -5);
const post = cylinder(12, 4).translate(8, 15, 5);

return assembly('bracket')
  .part('plate', plate.subtract(hole).color('#e4a42c'))
  .part('post', post.color('#348faa'))
  .model();
`;
export interface KcadPanelHost {
 /** The exact kernel, loaded when a script first uses a fillet, chamfer or shell. */
 exact?:ExactCommandHost;
 evaluate(document:CadDocument):Promise<GeometryResult>;
 /** Asks for the non-commercial confirmation when the script's licence needs it. */
 withConfirmation<T>(action:(confirmed:{nonCommercial?:boolean})=>Promise<T>):Promise<T|undefined>;
 after():Promise<unknown>;
 onExport?(file:{name:string;bytes:Uint8Array;mime:string}):void|Promise<void>;
 storage?:CodeWorkspaceStorage;
 /** Switches to the CAD Script workspace. */
 openCadScript():void;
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
 const dialog=el('dialog','code-dialog code-workspace kcad-workspace');dialog.setAttribute('aria-label',t('kernelCAD script workspace'));
 const header=el('header'),heading=el('h2','',t('kernelCAD script')),language=el('select');language.setAttribute('aria-label',t('Language'));
 for(const [value,label] of [['kcad','kernelCAD'],['cadcode','CAD Script']]){const option=el('option','',label);option.value=value;language.append(option);}
 const button=(text:string,action:()=>void,className='')=>{const b=el('button',className,text);b.type='button';b.onclick=action;return b;};
 header.append(heading,language,iconButton('Close',t('Close code'),()=>close(),'dialog-close'));
 const layout=el('div','code-layout'),left=el('div','code-source-pane'),right=el('div','code-preview-pane');
 const source=el('textarea');source.setAttribute('aria-label',t('kernelCAD source'));source.spellcheck=false;source.wrap='off';
 const files=el('div','code-interchange'),picker=el('input');picker.type='file';picker.accept='.ts,.js';picker.hidden=true;picker.setAttribute('aria-label',t('Open kernelCAD file'));
 const save=button(t('Save as .kcad.ts'),()=>void host.onExport?.({name:'model.kcad.ts',bytes:new TextEncoder().encode(source.value),mime:'text/plain'}));save.hidden=!host.onExport;
 files.append(button(t('Open file…'),()=>picker.click()),picker,save,button(t('Load example'),()=>{source.value=KCAD_STARTER;overrides={};changed();}));
 const note=el('p','code-workspace-note');note.hidden=true;source.title=t('Your own script needs no licence. With meta({ license: … }) the credits stay with the parts. Saved as a draft on this device.');
 const help=el('details');help.append(el('summary','',t('Language reference')),el('pre','',t('box(x, y, z), cylinder(height, radius), sphere(r), torus(R, r)\n.translate(x, y, z) .rotateX(deg) .rotateY(deg) .rotateZ(deg) .scale(s)\n.union(a) .subtract(a) .intersect(a) .color("#rrggbb")\n.mirror("xz") .reflect("yz") .patternLinear({count, direction, spacing}) .patternCircular({count, axis})\n.splitByPlane([x, y, z], offset)\npath().moveTo(x, y).lineTo(x, y).tangentArc(x, y).close().extrude(h, {taperDeg}) or .revolve()\npath().circle(x, y, r), .slot(x, y, {width, length}), .ellipse(x, y, rx, ry)\nsketch.text("AB", {size}).extrude(h); sketches also take .offset(d), .union(s), .subtract(s)\nparam("name", value) adds a parameter field; combine with .add .subtract .multiply .divide.\nReturn one shape, or assembly("name").part("part", shape).model().\nNot supported: fillet, chamfer, shell and other exact operations.')));
 help.append(el('pre','',t("Fillets, chamfers and shells (computed by the exact kernel):\n.fillet(radius) .chamfer(size) all sharp edges\n.fillet(2, { parallel: 'z' }) .chamfer(1, { face: 'top' })\n.shell(wall, { face: 'top' })")));
 left.append(files,source,note,help);
 const image=el('img');image.alt=t('Preview of the script’s parts');image.hidden=true;const measures=el('p'),fields=el('div','code-parameters');right.append(image,measures,fields);layout.append(left,right);
 const footer=el('footer'),status=el('p');status.setAttribute('role','status');status.setAttribute('aria-label',t('Code status'));
 const preview=button(t('Preview code'),()=>void build(false)),apply=button(t('Create parts'),()=>void build(true),'primary');footer.append(status,preview,apply);
 dialog.append(header,layout,footer);shell.append(dialog);

 let overrides:Record<string,number|string|boolean>={},inserted:string[]=[],project='',version=0,timer:ReturnType<typeof setTimeout>|undefined,busy=false,disposed=false;
 type Draft={projectId:string;source:string;inserted?:string[]};
 const drafts=():Draft[]=>{try{const raw:unknown=JSON.parse(host.storage?.getItem(STORAGE_KEY)??'[]');return Array.isArray(raw)?raw.filter((d):d is Draft=>!!d&&typeof d.projectId==='string'&&typeof d.source==='string'&&d.source.length<=MAX_SOURCE&&(d.inserted===undefined||(Array.isArray(d.inserted)&&d.inserted.every((id:unknown)=>typeof id==='string')))):[];}catch{return [];}};
 const persist=()=>{if(project)try{host.storage?.setItem(STORAGE_KEY,JSON.stringify([...drafts().filter(d=>d.projectId!==project),{projectId:project,source:source.value,...(inserted.length?{inserted}:{}) }].slice(-MAX_DRAFTS)));}catch{/* The draft stays in this window. */}};
 /** The parts made from this script that are still in the model (including any wrapped in a fillet or Boolean): Update replaces exactly these. */
 const current=()=>enclosingRoots(session.state.document,inserted);
 const label=()=>{apply.textContent=current().length?t('Update parts'):t('Create parts');};
 function changed(){version++;source.removeAttribute('aria-invalid');persist();status.textContent=t('Source changed. Preview or apply to rebuild.');clearTimeout(timer);timer=setTimeout(()=>void build(false,true),500);}
 function parameters(read:KernelCADFileImport){
  const root=dialog.getRootNode() as Document|ShadowRoot;if(fields.contains(root.activeElement))return;
  fields.replaceChildren(el('h3','',t('Parameters')));
  for(const [name,value] of Object.entries(read.converted.parameters)){
   const wrap=el('label','',name),input=el('input');input.setAttribute('aria-label',t`Code parameter ${name}`);
   if(typeof value==='boolean'){input.type='checkbox';input.checked=value;input.onchange=()=>{overrides[name]=input.checked;changed();};}
   else{input.type=typeof value==='number'?'number':'text';input.step='any';input.value=String(value);input.oninput=()=>{if(typeof value!=='number')overrides[name]=input.value;else if(input.value!==''&&Number.isFinite(Number(input.value)))overrides[name]=Number(input.value);else return;changed();};}
   wrap.append(input);fields.append(wrap);
  }
 }
 /** Says in the status line that the exact kernel is at work, before it loads. */
 const exactHost=():ExactCommandHost|undefined=>host.exact&&{run:(request,signal)=>{status.textContent=t('Computing fillets, chamfers and shells on the exact kernel…');return host.exact!.run(request,signal);}};
 async function build(commit:boolean,automatic=false){
  if(disposed||!dialog.open)return;
  if(busy){if(automatic){clearTimeout(timer);timer=setTimeout(()=>void build(false,true),300);}return;}
  busy=true;preview.disabled=apply.disabled=true;clearTimeout(timer);const started=version,expected=session.state.revision;status.textContent=t('Building coded solid…');
  try{
   const convert=(confirmed:{nonCommercial?:boolean})=>importKernelCADFile('script.kcad.ts',source.value,overrides,{ownWork:true,...confirmed},exactHost());
   // A preview makes nothing to keep; the question comes when the parts enter the model.
   const read=commit?await host.withConfirmation(convert):await convert({nonCommercial:true});
   if(!read){status.textContent=t('Not created.');return;}
   const result=await host.evaluate(read.fragment);
   if(disposed||!dialog.open||started!==version)return;
   const triangles=result.bodies.reduce((sum,body)=>sum+body.indices.length/3,0);
   image.hidden=triangles>30000;if(!image.hidden)image.src=evaluatedPreview(result.bodies);
   measures.textContent=t`${read.fragment.roots.length} parts · ${result.volume.toLocaleString(undefined,{maximumFractionDigits:2})} mm³`;parameters(read);
   const notes=[...(read.converted.features?[t`${read.converted.features.length} fillets, chamfers or shells were computed by the exact kernel.`]:[]),...read.converted.warnings,...read.converted.skippedParts.map(part=>t`Part ${part.name} left out: ${part.reason}`)];
   if(commit){
    if(session.state.revision!==expected)throw new Error(t('The model changed while importing. Try importing again.'));
    const before=new Set(session.state.document.roots),replaced=current();
    session.insert(read.fragment,[0,0,0],{label:replaced.length?'Update kernelCAD parts':'Create kernelCAD parts',replace:replaced});
    inserted=session.state.document.roots.filter(id=>!before.has(id));persist();label();
    status.textContent=[t('In the model as editable CAD Script parts. Undo takes them back.'),...notes].join(' ');
    await host.after();
   }else status.textContent=[t('Preview ready. The model and its history are unchanged.'),...notes].join(' ');
  }catch(error){
   if(started!==version)return;
   image.hidden=true;status.textContent=error instanceof Error?error.message:String(error);
   if(error instanceof CadCodeError){
    source.setAttribute('aria-invalid','true');
    if(!automatic&&error.offset<source.value.length){source.focus();source.setSelectionRange(error.offset,error.offset+1);}
   }
  }finally{busy=false;preview.disabled=apply.disabled=false;}
 }
 picker.onchange=async()=>{
  const file=picker.files?.[0];picker.value='';if(!file)return;
  if(file.size>MAX_SOURCE){status.textContent=t('kernelCAD source exceeds 64 KiB');return;}
  source.value=await file.text();overrides={};inserted=[];label();changed();
 };
 source.oninput=changed;
 source.onkeydown=event=>{
  if(event.isComposing)return;
  if(event.key==='Tab'&&!event.shiftKey){event.preventDefault();source.setRangeText('  ',source.selectionStart,source.selectionEnd,'end');changed();}
  else if(event.key==='Enter'&&(event.metaKey||event.ctrlKey)){event.preventDefault();void build(false);}
 };
 language.onchange=()=>{if(language.value!=='kcad'){language.value='kcad';close();host.openCadScript();}};
 dialog.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape'&&!event.defaultPrevented&&!event.isComposing){event.preventDefault();close();}});
 function close(){clearTimeout(timer);if(dialog.open){persist();dialog.close();}}
 return {
  open(){
   if(project!==session.state.document.id){project=session.state.document.id;const saved=drafts().find(d=>d.projectId===project);inserted=saved?.inserted?[...saved.inserted]:[];overrides={};source.value=saved?.source??KCAD_STARTER;}
   label();if(!dialog.open)dialog.show();source.focus();void build(false,true);
  },
  close,get isOpen(){return dialog.open;},
  dispose(){disposed=true;clearTimeout(timer);dialog.remove();},
 };
}
