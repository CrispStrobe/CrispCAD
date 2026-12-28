// SPDX-License-Identifier: BSD-3-Clause
// The Sweep along path panel: a pipe or an outline along the line of a sketch or a curve through space. What it makes follows
// its line. Lofts have their own (loft-through-panel.ts).
import {createCadSession,faceSketchBehind,isFacePlane,isOpenProfile,resolveFaceSketchFrame,sketchCurve,sweepInputs,sweepOf,t} from '@brickwright/cad-core';
import type {CadDocument,CadSession,ExactCommandHost,ExactKernelReport,FaceFrame,FeatureScalar,SketchFaceFrame,SweepInputs} from '@brickwright/cad-core';
import {operationScalar} from './body-operation-panel.js';
import {iconButton} from './icons.js';
import type {ToolPreview} from './tool-preview.js';

export interface LoftSweepPanelOptions {
 readonly session:CadSession;
 readonly exact?:()=>ExactCommandHost;
 readonly say:(message:string)=>void;
 /** The body as triangles in the world, from the mesh kernel. */
 readonly build:(doc:CadDocument)=>Promise<{positions:ArrayLike<number>;indices:ArrayLike<number>}|undefined>;
 readonly preview:(shape:ToolPreview|undefined,instead?:string)=>void;
}
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text='')=>{const e=document.createElement(tag);if(className)e.className=className;if(text)e.textContent=text;return e;};
const DUMMY_FRAME:FaceFrame={origin:[0,0,0],u:[1,0,0],v:[0,1,0],n:[0,0,1]};

export function mountLoftSweepPanel(parent:HTMLElement,options:LoftSweepPanelOptions){
 const {session}=options,panel=el('section','align-panel loft-panel'),head=el('div','align-panel-head'),title=el('strong'),body=el('div','align-panel-grid'),err=el('p','hint');
 panel.hidden=true;panel.setAttribute('role','dialog');err.setAttribute('role','status');head.append(title,iconButton('Close',t('Close'),()=>hide(),'align-panel-close'));panel.append(head,body,err);parent.append(panel);
 panel.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape')hide();});
 let ticket=0,timer:ReturnType<typeof setTimeout>|undefined,revision=0;
 const wrong=(error:unknown)=>{const e=error as {diagnostic?:{message?:string}};err.textContent=e.diagnostic?.message??(error instanceof Error?error.message:String(error));};
 const works=(check:()=>unknown)=>{try{check();return true;}catch{return false;}};
 /** A new one along `path` (and the same along `also`, until another path is chosen), or the sweep `id` to change. */
 function open(path?:string,id?:string,also:readonly string[]=[]){
  const doc=session.state.document,was=id?sweepOf(doc.nodes[id]):undefined;if(id&&!was)throw new Error(t('Select a pipe or sweep that follows a line'));
  const all=Object.values(doc.sketches??{}),lines=all.filter(s=>isFacePlane(s.plane)?!s.plane.at&&works(()=>sketchCurve(doc,s,DUMMY_FRAME)):works(()=>sketchCurve(doc,s))),outlines=all.filter(s=>!isOpenProfile(s.profile));
  body.replaceChildren();err.textContent='';revision=session.state.revision;title.textContent=was?t('Edit sweep'):t('Sweep along path');panel.setAttribute('aria-label',title.textContent);panel.hidden=false;
  if(!lines.length){err.textContent=t('Draw a path sketch first, then sweep along it.');return;}
  const resolved=new Map<string,{frame:SketchFaceFrame;kernel:ExactKernelReport}>();
  const ensureFaceFrames=async(pathIds:readonly string[]):Promise<{frames:Map<string,SketchFaceFrame>;kernel?:ExactKernelReport}>=>{
   const frames=new Map<string,SketchFaceFrame>(),now=session.state.document;let kernel:ExactKernelReport|undefined;
   for(const key of new Set(pathIds)){
    const sketch=now.sketches?.[key];if(!sketch||!isFacePlane(sketch.plane))continue;
    if(sketch.plane.at)throw new Error(t('A sketch on a curved face cannot be used as a path.'));
    if(sketch.plane.frame&&!faceSketchBehind(now,key))continue;
    let found=resolved.get(key);
    if(!found){
     if(!options.exact)throw new Error(t('A sketch on a face needs the exact kernel to locate its face first.'));
     found=await resolveFaceSketchFrame(now,options.exact(),key);
     resolved.set(key,found);
    }
    frames.set(key,found.frame);kernel=found.kernel;
   }
   return {frames,kernel};
  };
  const labelled=(text:string,control:HTMLElement)=>{const label=el('label');label.append(el('span','',text),control);return label;};
  const number=(value:FeatureScalar|undefined)=>{const input=el('input');input.type='text';input.inputMode='decimal';input.value=value===undefined?'':String(value);input.oninput=()=>preview();return input;};
  const prof=el('select'),rail=el('select');prof.append(new Option(t('Round pipe'),''));for(const s of outlines)prof.append(new Option(s.name,s.id));for(const s of lines)rail.append(new Option(s.name,s.id));
  prof.value=was?.profile??'';rail.value=was?.path??path??(lines.find(s=>s.profile.kind==='space')??lines.find(s=>isOpenProfile(s.profile))??lines[0]).id;
  const diameter=number(was?.diameter??10),wall=number(was?.wall),twist=number(was?.twist??0),end=number(was?.scale===undefined?100:typeof was.scale==='number'?Number((was.scale*100).toFixed(6)):`(${was.scale}) * 100`);wall.placeholder=t('filled');
  const pipeFields=[labelled(t('Diameter (mm)'),diameter),labelled(t('Wall (mm)'),wall)],sweepFields=[labelled(t('Twist (°)'),twist),labelled(t('Size at the end (%)'),end)];
  const inputs=():SweepInputs=>{const size=operationScalar(end);return sweepInputs(prof.value?{path:rail.value,profile:prof.value,twist:operationScalar(twist)||0,scale:typeof size==='number'?size/100:size?`(${size}) / 100`:1}:{path:rail.value,diameter:operationScalar(diameter),wall:operationScalar(wall)});};
  const more=()=>rail.value===path?also:[];
  const apply=el('button','primary',was?t('Apply'):t('Create sweep'));apply.type='button';
  function preview(){
   for(const f of pipeFields)f.hidden=!!prof.value;for(const f of sweepFields)f.hidden=!prof.value;err.textContent='';delete panel.dataset.preview;const mine=++ticket;if(timer!==undefined)clearTimeout(timer);
   timer=setTimeout(()=>{void (async()=>{
    const trial=createCadSession(session.state.document);
    try{
     const extra=more(),{frames}=await ensureFaceFrames([rail.value,...extra]);
     if(mine!==ticket||panel.hidden)return;
     const made=id??trial.addSweep(inputs(),undefined,extra,frames),all=id?[id]:trial.state.selection;if(id)trial.editSweep(id,inputs(),undefined,frames);const {roots:_roots,joints:_joints,tracers:_tracers,assembly:_assembly,drawings:_drawings,...rest}=trial.state.document,mesh=await options.build({...rest,nodes:Object.fromEntries(all.map(key=>[key,trial.state.document.nodes[key]])),roots:[...all]} as CadDocument);
     if(mine!==ticket||panel.hidden||!mesh)return;options.preview({positions:Array.from(mesh.positions),indices:Array.from(mesh.indices),lines:[],look:'shaded'},id);panel.dataset.preview='shown';
    }catch(error){if(mine===ticket&&!panel.hidden){options.preview(undefined);wrong(error);}}finally{trial.dispose();}
   })();},120);
  }
  prof.onchange=rail.onchange=preview;
  apply.onclick=()=>{void (async()=>{try{
   apply.disabled=true;
   const extra=more(),{frames,kernel}=await ensureFaceFrames([rail.value,...extra]);
   if(session.state.revision!==revision)throw new Error(t('The model changed. Close and reopen this dialog before applying.'));
   const commit=()=>{const made=id??session.addSweep(inputs(),undefined,extra,frames);if(id)session.editSweep(id,inputs(),undefined,frames);return made;};
   const made=kernel?session.withKernel(kernel,commit):commit();
   options.say(t`Created sweep ${session.state.document.nodes[made].name}.`);hide();
  }catch(error){wrong(error);}finally{apply.disabled=false;}})();};
  body.append(labelled(t('Profile'),prof),labelled(t('Path'),rail),...pipeFields,...sweepFields,apply);preview();
 }
 function hide(){if(panel.hidden)return;ticket++;if(timer!==undefined)clearTimeout(timer);panel.hidden=true;options.preview(undefined);}
 const unsubscribe=session.subscribe(state=>{if(!panel.hidden&&state.revision!==revision)hide();});
 return {get active(){return !panel.hidden;},open,close:hide,dispose(){hide();unsubscribe();panel.remove();}};
}
