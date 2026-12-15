// SPDX-License-Identifier: BSD-3-Clause
// Requirements in the side panel (document version 64, requirements.ts): a short list of what the model must keep ("Base:
// width (X) at most 88 mm"), each with its last result, what it was measured on (mesh, exact body or the model), and
// Edit and Remove; Add opens a small form. The list is checked after every change: the mesh at once, holes on the exact
// body after that; never during a drag (the check waits until the model is built and the pointer is let go). A body with
// a broken requirement gets a red box in the view.
import {checkDocumentRequirements,describeRequirement,formatRequirementNumber,listHoleFaces,sweepParameters,t} from '@brickwright/cad-core';
import {iconButton} from './icons.js';
import type {CadSession,DesignMeasureHost,ExactCommandHost,Requirement,RequirementKind,RequirementResult} from '@brickwright/cad-core';

export interface RequirementsPanelHost {
 session:CadSession;
 measure:DesignMeasureHost;
 /** The exact kernel, loaded only when a hole requirement asks for it. */
 exact:()=>ExactCommandHost;
 /** Resolves when the model on screen is built. */
 idle:()=>Promise<unknown>;
 /** A drag or another pointer action is going on: checks wait for its end. */
 busy:()=>boolean;
 mark:(bodies:readonly string[])=>void;
}
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;};
const KIND_LABELS:Record<RequirementKind,string>={size:'Size',volume:'Volume',mass:'Mass',clearance:'Clearance',hole:'Hole diameter',parameter:'Parameter'};
const UNIT:Record<RequirementKind,string>={size:'mm',volume:'mm³',mass:'g',clearance:'mm',hole:'mm',parameter:''};

export function mountRequirementsPanel(host:RequirementsPanelHost){
 const {session}=host;
 const section=el('section','requirements-panel');section.setAttribute('aria-label',t('Requirements'));
 const head=el('div','requirements-head'),title=el('h3','',t('Requirements')),summary=el('p','requirements-summary');summary.setAttribute('role','status');
 const add=iconButton('Add',t('Add requirement'),undefined,'requirements-add');
 head.append(title,add);
 const list=el('ul','requirements-list'),form=el('form','requirements-form'),error=el('p','requirements-error');error.setAttribute('role','alert');
 form.hidden=true;section.append(head,summary,list,form,error);
 let results=new Map<string,RequirementResult>(),checked=-1,timer:ReturnType<typeof setTimeout>|undefined,running=false,editing:string|undefined;
 let disposed=false;

 const doc=()=>session.state.document;
 const safely=(action:()=>void)=>{error.textContent='';try{action();}catch(e){error.textContent=e instanceof Error?e.message:String(e);}};
 const select=(label:string,options:readonly [string,string][],value?:string)=>{const wrap=el('label','field'),s=el('select');wrap.append(el('span','field-name',label),s);for(const [v,text] of options){const o=el('option','',text);o.value=v;s.append(o);}if(value!==undefined)s.value=value;s.setAttribute('aria-label',label);return {wrap,input:s};};
 const input=(label:string,value='',type='text')=>{const wrap=el('label','field'),i=el('input');i.type=type;i.value=value;i.setAttribute('aria-label',label);if(type==='number')i.step='any';wrap.append(el('span','field-name',label),i);return {wrap,input:i};};
 const button=(text:string,className='',label?:string)=>{const b=el('button',className,text);b.type='button';if(label)b.setAttribute('aria-label',label);return b;};
 const bodies=()=>doc().roots.map(id=>[id,doc().nodes[id].name] as [string,string]);

 function render(){
  const reqs=doc().requirements??[];
  const shown=reqs.map(r=>results.get(r.id));
  const broken=shown.filter(r=>r?.ok===false).length,open=shown.filter(r=>!r||r.ok===null).length;
  summary.title=reqs.length?'':t('None yet. A requirement is checked after every change.');
  summary.textContent=!reqs.length?t('None yet.'):broken?t`${broken} of ${reqs.length} broken`:open?t`${reqs.length-open} of ${reqs.length} hold; ${open} not checked yet`:t`All ${reqs.length} hold`;
  section.dataset.broken=String(broken);
  list.replaceChildren(...reqs.map((r,i)=>{
   const result=results.get(r.id),li=el('li','requirement');li.dataset.state=result?.ok===false?'broken':result?.ok===true?'holds':'open';li.dataset.id=r.id;
   const mark=el('span','requirement-mark',result?.ok===false?'✗':result?.ok===true?'✓':'…');mark.setAttribute('aria-hidden','true');
   const body=el('div','requirement-body'),text=el('span','requirement-text',describeRequirement(doc(),r));
   const detail=el('span','requirement-detail',result?resultLine(result):t('Checking…'));
   body.append(text,detail);
   const edit=iconButton('Edit',t`Edit requirement ${i+1}`),remove=iconButton('Delete',t`Remove requirement ${i+1}`,undefined,'requirement-remove');
   edit.onclick=()=>openForm(r);remove.onclick=()=>safely(()=>{session.removeRequirement(r.id);if(editing===r.id)closeForm();});
   li.setAttribute('aria-label',`${result?.ok===false?t('Broken'):result?.ok===true?t('Holds'):t('Not checked')}: ${text.textContent}`);
   li.append(mark,body,edit,remove);return li;
  }));
 }
 function resultLine(r:RequirementResult){
  const basis=r.basis==='mesh'?t('mesh'):r.basis==='exact'?t('exact body'):t('model');
  if(r.ok===null)return t`not checked: ${r.message.replace(/^.*: not checked: /,'').replace(/ \(.*\)\.$/,'')} (${basis})`;
  const value=r.measured===undefined?'':`${formatRequirementNumber(r.measured)}${r.unit?` ${r.unit}`:''}`;
  return `${r.atLeast?t`at least ${value}`:value} · ${r.ok?t('holds'):t('broken')} · ${basis}`;
 }

 /** The add or edit form; `existing` keeps its kind and the bodies it names, only the bound, value and note change. */
 function openForm(existing?:Requirement){
  editing=existing?.id;form.hidden=false;add.disabled=true;error.textContent='';
  form.replaceChildren(el('h4','',existing?t('Edit requirement'):t('New requirement')));
  const kind=select(t('Kind'),Object.entries(KIND_LABELS).map(([k,label])=>[k,t(label)]),existing?.kind??'size');kind.input.disabled=!!existing;
  const fields=el('div','requirement-fields');
  const bound=select(t('Bound'),[['max',t('at most')],['min',t('at least')]],existing?.bound??'max');
  const value=input(t('Value'),existing?String(existing.value):'','number');
  const note=input(t('Note (optional)'),existing?.note??'');
  let read:()=>Omit<Requirement,'id'|'bound'|'value'|'note'>;
  const layout=()=>{
   const k=kind.input.value as RequirementKind;fields.replaceChildren();
   const valueLabel=UNIT[k]?`${t('Value')} (${UNIT[k]})`:t('Value');(value.wrap.firstChild as HTMLElement).textContent=valueLabel;value.input.setAttribute('aria-label',valueLabel);
   if(existing){fields.append(el('p','requirement-fixed',describeRequirement(doc(),existing)));read=()=>({kind:existing.kind});return;}
   if(k==='size'||k==='volume'||k==='mass'){
    const body=select(t('Body'),[['',t('All bodies')],...bodies()]);fields.append(body.wrap);
    const axis=k==='size'?select(t('Axis'),[['x',t('width (X)')],['y',t('depth (Y)')],['z',t('height (Z)')]]):undefined;if(axis)fields.append(axis.wrap);
    read=()=>({kind:k,...(body.input.value?{body:body.input.value}:{}),...(axis?{axis:axis.input.value as 'x'|'y'|'z'}:{})});
   }else if(k==='clearance'){
    const all=bodies(),a=select(t('Body'),all),b=select(t('to'),all,all[1]?.[0]);bound.input.value='min';
    // Sideways: how far the first body can move in X and Y before it runs into the second (a board resting on its posts).
    const how=select(t('Measured'),[['',t('smallest gap')],['xy',t('sideways (X, Y)')],['x',t('along X')],['y',t('along Y')],['z',t('along Z')]]);
    fields.append(a.wrap,b.wrap,how.wrap);
    read=()=>({kind:k,body:a.input.value,other:b.input.value,...(how.input.value?{direction:how.input.value as 'x'|'y'|'z'|'xy'}:{})});
   }else if(k==='hole'){
    // Holes by the name of their round face; the exact kernel lists them (loaded on Find holes).
    const body=select(t('Body'),bodies()),hole=select(t('Hole'),[]),find=button(t('Find holes'));
    hole.input.disabled=true;fields.append(body.wrap,find,hole.wrap);
    const load=async()=>{
     find.disabled=true;hole.input.replaceChildren();hole.input.disabled=true;error.textContent=t('Looking for holes on the exact body…');
     try{
      const found=await listHoleFaces(doc(),host.exact(),body.input.value);
      for(const f of found){const o=el('option','',t`${f.name} · Ø ${formatRequirementNumber(f.diameterMm)} mm at ${f.point.map(v=>formatRequirementNumber(Math.round(v*100)/100)).join(', ')}`);o.value=f.name;o.dataset.diameter=String(f.diameterMm);hole.input.append(o);}
      error.textContent=found.length?'':t('This body has no round faces.');hole.input.disabled=!found.length;
      if(found.length&&value.input.value==='')value.input.value=formatRequirementNumber(found[0].diameterMm);
     }catch(e){error.textContent=e instanceof Error?e.message:String(e);}
     finally{find.disabled=false;}
    };
    find.onclick=()=>void load();body.input.onchange=()=>{hole.input.replaceChildren();hole.input.disabled=true;};
    hole.input.onchange=()=>{const d=hole.input.selectedOptions[0]?.dataset.diameter;if(d)value.input.value=formatRequirementNumber(Number(d));};
    read=()=>{if(!hole.input.value)throw new Error(t('Find the holes of the body first, then choose one'));return {kind:k,body:body.input.value,face:hole.input.value};};
   }else{
    const params=sweepParameters(doc());
    if(!params.length)fields.append(el('p','requirement-fixed',t('The model has no parameters yet.')));
    const parameter=select(t('Parameter'),params.map(p=>[p.kind==='code'?`${p.nodeId}.${p.name}`:p.key,p.key]));fields.append(parameter.wrap);
    read=()=>{if(!parameter.input.value)throw new Error(t('The model has no parameters yet.'));return {kind:k,parameter:parameter.input.value};};
   }
  };
  kind.input.onchange=layout;layout();
  const save=button(existing?t('Save'):t('Add'),'primary'),cancel=button(t('Cancel'));
  const footer=el('div','requirement-actions');footer.append(cancel,save);
  form.append(kind.wrap,fields,bound.wrap,value.wrap,note.wrap,footer);
  cancel.onclick=closeForm;
  form.onsubmit=event=>{event.preventDefault();save.click();};
  save.onclick=()=>safely(()=>{
   const number=Number(value.input.value);if(value.input.value.trim()===''||!Number.isFinite(number))throw new Error(t('Give the value as a number'));
   const text=note.input.value.trim().slice(0,120);
   if(existing)session.updateRequirement(existing.id,{bound:bound.input.value as 'max'|'min',value:number,note:text||undefined});
   else session.addRequirement({...read(),bound:bound.input.value as 'max'|'min',value:number,...(text?{note:text}:{})});
   closeForm();
  });
  form.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Escape'){event.preventDefault();closeForm();}});
  (existing?value.input:kind.input).focus();
 }
 function closeForm(){editing=undefined;form.hidden=true;form.replaceChildren();add.disabled=false;}
 add.onclick=()=>openForm();

 /** Checks after a change: the mesh first, holes on the exact body after; a newer change restarts it. */
 function schedule(){if(timer)clearTimeout(timer);timer=setTimeout(()=>void check(),250);}
 async function check(){
  timer=undefined;if(disposed)return;
  const reqs=doc().requirements??[];
  if(!reqs.length){results=new Map();checked=session.state.revision;host.mark([]);render();return;}
  if(running||host.busy()){schedule();return;}
  running=true;const revision=session.state.revision,document=doc();
  try{
   await host.idle();
   if(session.state.revision!==revision||disposed)return;
   const quick=await checkDocumentRequirements(document,{measure:host.measure});
   if(session.state.revision!==revision||disposed)return;
   show(quick);
   if(reqs.some(r=>r.kind==='hole')){
    const exact=await checkDocumentRequirements(document,{measure:host.measure,exact:host.exact()});
    if(session.state.revision!==revision||disposed)return;
    show(exact);
   }
   checked=revision;
  }catch(e){error.textContent=e instanceof Error?e.message:String(e);}
  finally{running=false;if(!disposed&&checked!==session.state.revision&&(doc().requirements?.length??0))schedule();}
 }
 function show(list:readonly RequirementResult[]){
  results=new Map(list.map(r=>[r.id,r]));render();
  host.mark([...new Set(list.filter(r=>r.ok===false).flatMap(r=>r.bodies))]);
 }
 let revision=session.state.revision;
 const unsubscribe=session.subscribe(state=>{if(state.revision===revision)return;revision=state.revision;
  // Results of requirements that are gone are dropped at once; the rest wait for the new check.
  const ids=new Set((state.document.requirements??[]).map(r=>r.id));results=new Map([...results].filter(([id])=>ids.has(id)));
  if(editing&&!ids.has(editing))closeForm();render();schedule();});
 render();if(doc().requirements?.length)schedule();
 return {
  element:section,
  /** Results of the last check, for tests and the status line. */
  get results(){return [...results.values()];},
  dispose(){disposed=true;if(timer)clearTimeout(timer);unsubscribe();host.mark([]);section.remove();},
 };
}
