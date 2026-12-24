// SPDX-License-Identifier: BSD-3-Clause
// The Loft panel: sketches in order, guide curves, ends square to their sketches; the exact result shows while choosing.
import {FeatureEvaluationError,createCadSession,isFacePlane,localToWorldPoint,loftGuideSketches,loftInputs,loftSectionSketches,loftWithKernel,newId,sketchPlaneFrame,t} from '@brickwright/cad-core';
import type {CadSession,ExactCommandHost,FeatureScalar,LoftInputs,Vec3} from '@brickwright/cad-core';
import {operationScalar} from './body-operation-panel.js';
import {inWorld} from './body-parts.js';
import {iconButton} from './icons.js';
import type {ToolPreview} from './tool-preview.js';

export interface LoftThroughOptions {
 readonly session:CadSession;
 readonly exact:()=>ExactCommandHost;
 /** `instead`: the body the preview stands for. */
 readonly preview:(shape:ToolPreview|undefined,instead?:string)=>void;
 readonly say:(message:string)=>void;
}
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text='')=>{const node=document.createElement(tag);if(className)node.className=className;if(text)node.textContent=text;return node;};

export function mountLoftThroughPanel(parent:HTMLElement,options:LoftThroughOptions){
 const {session}=options,panel=el('section','align-panel loft-panel'),head=el('div','align-panel-head'),title=el('strong'),body=el('div','align-panel-grid'),status=el('p','hint');
 const close=iconButton('Close',t('Close'),()=>hide(),'align-panel-close');
 panel.hidden=true;panel.setAttribute('role','dialog');status.setAttribute('role','status');head.append(title,close);panel.append(head,body,status);parent.append(panel);
 panel.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape')hide();});
 let inputs:LoftInputs={sections:[]},editing:string|undefined,ticket=0,running:AbortController|undefined,timer:ReturnType<typeof setTimeout>|undefined,revision=0,busy=false;
 const doc=()=>session.state.document,nameOf=(id:string)=>doc().sketches?.[id]?.name??id;
 const wrong=(error:unknown)=>{status.textContent=error instanceof FeatureEvaluationError?error.diagnostic.message:error instanceof Error?error.message:String(error);};
 const stop=()=>{ticket++;if(timer!==undefined)clearTimeout(timer);timer=undefined;running?.abort();running=undefined;};

 /** Two sketches on one plane need a distance between them. */
 function placed(sketchId:string):{sketchId:string;offset?:FeatureScalar}{
  const before=inputs.sections[inputs.sections.length-1],plane=(id:string)=>doc().sketches![id].plane;if(!before)return {sketchId};
  // Where a face lies the kernel says; two sketches on the same face need a distance.
  if(isFacePlane(plane(before.sketchId))||isFacePlane(plane(sketchId)))return JSON.stringify(plane(before.sketchId))===JSON.stringify(plane(sketchId))?{sketchId,offset:(typeof before.offset==='number'?before.offset:0)+25}:{sketchId};
  const frame=(id:string)=>sketchPlaneFrame(doc(),doc().sketches![id].plane),a=frame(before.sketchId),b=frame(sketchId),shift=typeof before.offset==='number'?before.offset:0;
  const parallel=a.n.every((v,i)=>Math.abs(v-b.n[i])<1e-9),between=a.n.reduce((sum,v,i)=>sum+v*(b.origin[i]-a.origin[i]-v*shift),0);
  return parallel&&Math.abs(between)<1e-6?{sketchId,offset:shift+25}:{sketchId};
 }
 function preview(){
  stop();options.preview(undefined);status.textContent='';delete panel.dataset.preview;
  if(inputs.sections.length<2)return;
  const mine=ticket;
  timer=setTimeout(()=>{void (async()=>{
   const trial=createCadSession(doc()),id=editing??newId(),abort=running=new AbortController();
   try{
    if(editing)trial.editLoft(editing,inputs);else trial.addLoft(inputs,{id});
    const result=await options.exact().run({operation:'feature-display',document:trial.state.document,bodies:[id]},abort.signal);
    if(mine!==ticket||result.operation!=='feature-display')return;
    const {positions,indices}=result.features[0].display;const own=editing?doc().nodes[editing]?.transform:undefined,at=(i:number)=>{const p:Vec3=[positions[i],positions[i+1],positions[i+2]];return inWorld(doc(),editing!,own?localToWorldPoint(p,own):p);};
    options.preview({positions:editing?Array.from({length:positions.length/3},(_,i)=>at(3*i)).flat():positions,indices,lines:[],look:'shaded'},editing);panel.dataset.preview='shown';
   }catch(error){if(mine===ticket)wrong(error);}finally{trial.dispose();}
  })();},120);
 }
 const change=()=>{draw();preview();};

 function draw(){
  body.replaceChildren();
  const list=el('ol','loft-sections');list.setAttribute('aria-label',t('Sketches in order'));
  inputs.sections.forEach((section,i)=>{
   const row=el('li','loft-row'),name=nameOf(section.sketchId),offset=el('input');
   offset.type='text';offset.inputMode='decimal';offset.value=String(section.offset??0);offset.title=t('Offset from its plane (mm)');offset.setAttribute('aria-label',t`Offset of ${name} (mm)`);
   offset.onchange=()=>{const value=operationScalar(offset);if(value===0||value==='')delete section.offset;else section.offset=value;preview();};
   const up=iconButton('Move up',t`Move ${name} up`,()=>{inputs.sections.splice(i-1,2,section,inputs.sections[i-1]);change();});up.disabled=i===0;
   row.append(el('span','loft-number',String(i+1)),el('span','loft-name',name),offset,up,iconButton('Close',t`Take out ${name}`,()=>{inputs.sections.splice(i,1);change();}));list.append(row);
  });
  if(inputs.sections.length)body.append(list);
  const chips=(label:string,items:readonly {text:string;on?:boolean;press:()=>void}[])=>{const row=el('div','loft-chips');row.setAttribute('role','group');row.setAttribute('aria-label',label);row.append(el('span','loft-caption',label));for(const {text,on,press} of items){const b=el('button','',text);b.type='button';if(on!==undefined)b.setAttribute('aria-pressed',String(on));b.onclick=press;row.append(b);}body.append(row);return row;};
  const rest=loftSectionSketches(doc()).filter(s=>!inputs.sections.some(x=>x.sketchId===s.id));
  if(rest.length)chips(t('Add'),rest.map(s=>({text:s.name,press:()=>{inputs.sections.push(placed(s.id));change();}})));
  const guides=loftGuideSketches(doc()),chosen=inputs.guides??[];
  if(guides.length&&!inputs.straight&&!inputs.ring)chips(t('Guide curves'),guides.map(s=>({text:s.name,on:chosen.includes(s.id),press:()=>{inputs.guides=chosen.includes(s.id)?chosen.filter(id=>id!==s.id):[...chosen,s.id];if(inputs.guides.length){delete inputs.start;delete inputs.end;}change();}})));
  const ends:{text:string;on:boolean;press:()=>void}[]=[];
  if(!chosen.length&&!inputs.straight&&!inputs.ring)for(const [key,text] of [['start',t('Square at the start')],['end',t('Square at the end')]] as const)ends.push({text,on:inputs[key]!==undefined,press:()=>{if(inputs[key]===undefined)inputs[key]=1;else delete inputs[key];change();}});
  if(!chosen.length&&inputs.start===undefined&&inputs.end===undefined)ends.push({text:t('Straight sides'),on:!!inputs.straight,press:()=>{if(inputs.straight)delete inputs.straight;else inputs.straight=true;change();}});
  if(inputs.ring||inputs.sections.length>2&&!chosen.length&&inputs.start===undefined&&inputs.end===undefined)ends.push({text:t('Closed ring'),on:!!inputs.ring,press:()=>{if(inputs.ring)delete inputs.ring;else inputs.ring=true;change();}});
  if(ends.length)chips(t('Sides'),ends);
  for(const [key,text] of [['start',t('Strength at the start')],['end',t('Strength at the end')]] as const)if(inputs[key]!==undefined){
   const row=el('label','loft-strength',''),value=el('input');value.type='text';value.inputMode='decimal';value.value=String(inputs[key]);value.onchange=()=>{inputs[key]=operationScalar(value)||1;preview();};row.append(el('span','',text),value);body.append(row);
  }
  const apply=el('button','primary',editing?t('Apply'):t('Create loft'));apply.type='button';apply.disabled=busy||inputs.sections.length<2;apply.onclick=()=>{void create(apply);};body.append(apply);
 }
 async function create(button:HTMLButtonElement){
  if(busy)return;busy=true;button.disabled=true;stop();status.textContent='';
  try{
   if(session.state.revision!==revision)throw new Error(t('The model changed. Close and reopen this dialog before applying.'));
   const done=await loftWithKernel(session,options.exact(),inputs,editing?{id:editing}:{});
   options.say(t`Created loft ${doc().nodes[done.id].name}.`);busy=false;hide();
  }catch(error){busy=false;button.disabled=false;wrong(error);}
 }
 /** A new loft, or `id` to change one. */
 function open(id?:string){
  const node=id?doc().nodes[id]:undefined;if(id&&node?.kind!=='loft')throw new Error(t('Select a loft'));
  const all=loftSectionSketches(doc());
  if(!node&&all.length<2)throw new Error(t('Draw at least two closed sketches first.'));
  editing=id;revision=session.state.revision;busy=false;inputs={sections:[]};
  if(node?.kind==='loft')inputs=structuredClone(loftInputs(node));
  else{const used=new Set(Object.values(doc().nodes).flatMap(n=>n.kind==='loft'?n.sections.map(s=>s.sketchId):'sketchId' in n&&n.sketchId?[n.sketchId]:[])),free=all.filter(s=>!used.has(s.id));for(const s of free.length>1?free:all.slice(-2))inputs.sections.push(placed(s.id));}
  title.textContent=node?t('Edit loft'):t('Loft');panel.setAttribute('aria-label',title.textContent);panel.hidden=false;change();
 }
 function hide(){if(panel.hidden)return;stop();panel.hidden=true;options.preview(undefined);}
 const unsubscribe=session.subscribe(state=>{if(!panel.hidden&&!busy&&state.revision!==revision)hide();});
 return {get active(){return !panel.hidden;},open,close:hide,dispose(){hide();unsubscribe();panel.remove();}};
}
