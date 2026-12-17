// SPDX-License-Identifier: BSD-3-Clause
// Parameter sweep and Compare revisions: the GUI side of the terminal's `sweep` and `diff` (MCP
// cad_parameter_sweep and cad_diff, the CLI's sweep and diff). Dialogs in the inspection dialogs'
// style: touch-sized controls, no keyboard needed. The sweep never changes the model until Apply,
// which commits the chosen case as one history step; a previewed case is shown in the 3D view only.
// The comparison is read-only.
import {SWEEP_DEFAULT_COUNT,SWEEP_MAX_EVALUATIONS,sweepParameters,sweepParameterLabel,sweepRange,sweepValueLabel,translateHistoryLabel,t} from '@brickwright/cad-core';
import {iconButton} from './icons.js';
import type {CadDocument,DesignMeasureRequest,ParameterSweepReport,ParameterSweepRequest,RevisionDiff,SweepAssignment,SweepAxis,SweepCase,SweepParameter,TextDiff} from '@brickwright/cad-core';

const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const e=document.createElement(tag);if(className)e.className=className;if(text!==undefined)e.textContent=text;return e;};
const fmt=(value:number,digits=3)=>Number(value.toFixed(digits)).toLocaleString(undefined,{maximumFractionDigits:digits});
const signed=(value:number,digits=3)=>(value>0?'+':value<0?'−':'')+fmt(Math.abs(value),digits);
function toggle(parent:HTMLElement,label:string,checked=false){
 const wrap=el('label','manufacturing-toggle'),input=el('input');input.type='checkbox';input.checked=checked;
 wrap.append(input,document.createTextNode(' '+label));parent.append(wrap);return input;
}
function numberField(parent:HTMLElement,label:string,value:string,step:number|'any',min?:number){
 const wrap=el('label','',label),input=el('input');
 input.type='number';input.step=String(step);input.inputMode='decimal';input.value=value;input.setAttribute('aria-label',label);
 if(min!==undefined)input.min=String(min);
 wrap.append(input);parent.append(wrap);return input;
}
function textField(parent:HTMLElement,label:string,placeholder:string){
 const wrap=el('label','',label),input=el('input');
 input.type='text';input.inputMode='decimal';input.placeholder=placeholder;input.setAttribute('aria-label',label);input.autocomplete='off';
 wrap.append(input);parent.append(wrap);return input;
}
function selectField(parent:HTMLElement,label:string){
 const wrap=el('label','',label),select=el('select');select.setAttribute('aria-label',label);wrap.append(select);parent.append(wrap);return select;
}
function table(head:readonly string[],rows:readonly (readonly (string|HTMLElement)[])[]){
 const tableElement=el('table','inspection-table'),thead=el('thead'),tr=el('tr');
 for(const h of head)tr.append(el('th','',h));thead.append(tr);
 const tbody=el('tbody');
 for(const row of rows){const r=el('tr');for(const cell of row){const td=el('td');td.append(cell);r.append(td);}tbody.append(r);}
 tableElement.append(thead,tbody);return tableElement;
}
/** The dialog frame: title, options, results, Close and Run (as the inspection dialogs). */
function frame(shell:HTMLElement,title:string,kind:string){
 const dialog=el('dialog','export-dialog manufacturing-dialog inspection-dialog');dialog.dataset.inspection=kind;dialog.setAttribute('aria-label',title);
 const options=el('div','manufacturing-settings'),results=el('div','manufacturing-results');results.setAttribute('aria-live','polite');
 const footer=el('footer'),close=iconButton('Close',t('Close'),undefined,'dialog-close'),run=el('button','primary',t('Run'));
 run.type='button';footer.append(run);
 const head=el('header','dialog-head');head.append(el('h2','',title),close);
 dialog.append(head,options,results,footer);
 dialog.addEventListener('keydown',event=>event.stopPropagation());
 shell.append(dialog);
 let controller:AbortController|undefined,sequence=0;
 async function execute(busy:string,work:(signal:AbortSignal)=>Promise<void>){
  const id=++sequence;controller?.abort();controller=new AbortController();
  run.disabled=true;results.replaceChildren(el('p','',busy));
  try{await work(controller.signal);}
  catch(error){if(id===sequence)results.replaceChildren(el('p','manufacturing-error',error instanceof Error?error.message:String(error)));}
  finally{if(id===sequence)run.disabled=false;}
 }
 const cancel=()=>{if(run.disabled){controller?.abort();sequence++;run.disabled=false;}};
 close.onclick=()=>{cancel();dialog.close();};
 dialog.addEventListener('cancel',cancel);
 return {dialog,options,results,run,close,execute,current:()=>sequence,dispose(){cancel();dialog.remove();}};
}

export interface ParameterSweepPanelHost {
 document():CadDocument;
 /** The session's revision: a preview ends when the model changes. */
 revision():number;
 sweep(document:CadDocument,request:ParameterSweepRequest,signal:AbortSignal,progress:(done:number,total:number)=>void):Promise<ParameterSweepReport>;
 /** Show these values in the 3D view without committing them (an empty list restores the model). */
 preview(assignments:readonly SweepAssignment[]):Promise<void>;
 /** Commit the values as one history step. */
 apply(assignments:readonly SweepAssignment[]):void|Promise<void>;
}
/** Parameter sweep: a table of cases; tap one to preview it, Apply commits it as one step. */
export function mountParameterSweepPanel(shell:HTMLElement,viewHost:HTMLElement,host:ParameterSweepPanelHost){
 const f=frame(shell,t('Parameter sweep'),'parameter-sweep');
 f.dialog.querySelector('h2')!.title=t`Builds the model for each value without changing it (at most ${SWEEP_MAX_EVALUATIONS} evaluations). Tap a row to preview it; Apply commits it as one step.`;
 const first=selectField(f.options,t('Parameter'));
 const from=numberField(f.options,t('From'),'','any'),to=numberField(f.options,t('To'),'','any'),count=numberField(f.options,t('Values in the range'),String(SWEEP_DEFAULT_COUNT),1,1);
 count.max=String(SWEEP_MAX_EVALUATIONS);
 const list=textField(f.options,t('Or a list of values'),'10, 15, 20');
 const second=selectField(f.options,t('Second parameter'));
 const from2=numberField(f.options,t('From (second)'),'','any'),to2=numberField(f.options,t('To (second)'),'','any'),count2=numberField(f.options,t('Values (second)'),'3',1,1);
 count2.max=String(SWEEP_MAX_EVALUATIONS);
 const interference=toggle(f.options,t('Check interference')),printability=toggle(f.options,t('Check printability'));
 f.run.textContent=t('Sweep');
 const bar=el('div','manufacturing-finding-bar');bar.hidden=true;bar.setAttribute('role','toolbar');bar.setAttribute('aria-label',t('Sweep preview'));
 const barText=el('span','manufacturing-finding-text');barText.setAttribute('aria-live','polite');
 const previous=el('button','',t('Previous')),next=el('button','',t('Next')),back=el('button','',t('Back to table')),applyButton=el('button','primary',t('Apply')),done=el('button','',t('Done'));
 for(const b of [previous,next,back,applyButton,done])b.type='button';
 bar.append(barText,previous,next,back,applyButton,done);viewHost.append(bar);
 let parameters:SweepParameter[]=[],report:ParameterSweepReport|undefined,current=-1,previewRevision=-1,previewSequence=0;
 const range=(value:number)=>{const base=Number.isFinite(value)?value:0;return base===0?[0,10]:[Number((base*.5).toPrecision(6)),Number((base*1.5).toPrecision(6))];};
 function fill(select:HTMLSelectElement,none:boolean){
  const keep=select.value;select.replaceChildren();
  if(none)select.add(new Option(t('None'),''));
  for(const p of parameters)select.add(new Option(`${sweepParameterLabel(p)} = ${Number.isFinite(p.value)?fmt(p.value,6):p.expression}${p.unit==='mm'?' mm':p.unit==='deg'?'°':''}`,p.key));
  if([...select.options].some(o=>o.value===keep))select.value=keep;
 }
 const byKey=(key:string)=>parameters.find(p=>p.key===key);
 function defaults(select:HTMLSelectElement,a:HTMLInputElement,b:HTMLInputElement){const p=byKey(select.value);if(!p)return;const [x,y]=range(p.value);a.value=String(x);b.value=String(y);}
 function layout(){const on=!!second.value;for(const input of [from2,to2,count2])input.parentElement!.hidden=!on;}
 first.onchange=()=>defaults(first,from,to);
 second.onchange=()=>{defaults(second,from2,to2);layout();};
 function refresh(){
  parameters=sweepParameters(host.document());
  const had=first.value;fill(first,false);fill(second,true);
  if(first.value!==had||!from.value)defaults(first,from,to);
  layout();
 }
 function axisValues(fromInput:HTMLInputElement,toInput:HTMLInputElement,countInput:HTMLInputElement,listInput?:HTMLInputElement){
  const text=listInput?.value.trim();
  if(text){
   const values=text.split(/[,;\s]+/).filter(Boolean).map(Number);
   if(values.some(v=>!Number.isFinite(v)))throw new Error(t('Enter a finite number.'));
   return values;
  }
  const a=Number(fromInput.value),b=Number(toInput.value),n=Number(countInput.value);
  if(fromInput.value.trim()===''||toInput.value.trim()===''||!Number.isFinite(a)||!Number.isFinite(b))throw new Error(t('Enter a finite number.'));
  return sweepRange(a,b,{count:n});
 }
 const checks=():DesignMeasureRequest=>({...(interference.checked?{interference:{}}:{}),...(printability.checked?{printability:true}:{})});
 const describe=(value:ParameterSweepReport,entry:SweepCase)=>entry.values.map((v,n)=>sweepValueLabel(value.parameters[n],v)).join(', ');
 const assignments=(value:ParameterSweepReport,entry:SweepCase):SweepAssignment[]=>entry.values.map((v,n)=>({parameter:value.parameters[n],value:v}));
 function render(value:ParameterSweepReport){
  const r=f.results;r.replaceChildren();
  r.append(el('p','inspection-total',t`${value.cases.length} evaluations · ${value.built} build · ${value.failed} fail`));
  const head=[value.parameters.map(p=>sweepParameterLabel(p)).join(' · '),t('Result'),t('Volume (mm³)'),t('Area (mm²)'),t('Size (mm)'),t('Mass (g)')];
  if(value.checks.interference)head.push(t('Overlaps'));
  if(value.checks.printability)head.push(t('Printability issues'));
  const requirements=value.cases.some(c=>c.requirements);
  if(requirements)head.push(t('Requirements'));
  const rows=value.cases.map((entry,index)=>{
   const b=el('button','manufacturing-finding',describe(value,entry));b.type='button';b.dataset.case=String(index);b.title=t('Preview this case');
   b.onclick=()=>void showCase(index);
   const box=entry.total.boundsMm;
   const row:(string|HTMLElement)[]=[b,entry.ok?t('Builds'):t`Fails: ${entry.error}`,entry.ok?fmt(entry.total.volumeMm3):'—',entry.ok?fmt(entry.total.areaMm2):'—',box?box.max.map((v,i)=>fmt(v-box.min[i])).join(' × '):'—',entry.total.massG!==null?fmt(entry.total.massG,2):'—'];
   if(value.checks.interference)row.push(entry.interference?String(entry.interference.pairs):'—');
   if(value.checks.printability)row.push(entry.printability?String(entry.printability.issues.length):'—');
   // Pass or fail per case; the broken ones by name (holes need the exact body and are left to require check).
   if(requirements){const q=entry.requirements,cell=el('span','sweep-requirements',!q?'—':q.broken.length?t`Fail: ${q.broken.join('; ')}`:t('Pass'));if(q)cell.dataset.pass=String(!q.broken.length);row.push(cell);}
   return row;
  });
  const tableElement=table(head,rows);
  value.cases.forEach((entry,index)=>{if(!entry.ok)tableElement.tBodies[0].rows[index].dataset.failed='true';});
  r.append(tableElement);
  if(!value.cases.some(c=>c.bodies.some(b=>b.massG!==undefined)))r.append(el('p','manufacturing-note',t('Mass needs a physics material (density) on the body.')));
  r.title=t('Measured on the evaluated meshes (Manifold). The model is unchanged until you apply a case.');
 }
 async function showCase(index:number){
  const value=report,entry=value?.cases[index];if(!value||!entry)return;
  current=index;if(f.dialog.open)f.dialog.close();bar.hidden=false;
  previewRevision=host.revision();
  barText.textContent=`${index+1}/${value.cases.length} · ${describe(value,entry)} · ${entry.ok?fmt(entry.total.volumeMm3)+' mm³':t`Fails: ${entry.error}`}`;
  bar.dataset.case=String(index);
  previous.disabled=index===0;next.disabled=index===value.cases.length-1;applyButton.disabled=!entry.ok;
  const id=++previewSequence;
  try{if(entry.ok)await host.preview(assignments(value,entry));else await host.preview([]);}
  catch(error){if(id===previewSequence)barText.textContent=error instanceof Error?error.message:String(error);}
 }
 function endPreview(reopen:boolean,restore=true){
  const was=current>=0;bar.hidden=true;current=-1;previewSequence++;delete bar.dataset.case;
  if(was&&restore)void host.preview([]).catch(()=>{});
  if(reopen&&!f.dialog.open)f.dialog.showModal();
 }
 previous.onclick=()=>void showCase(current-1);next.onclick=()=>void showCase(current+1);
 back.onclick=()=>endPreview(true);done.onclick=()=>endPreview(false);
 applyButton.onclick=()=>{
  const value=report,entry=value?.cases[current];if(!value||!entry?.ok)return;
  if(host.revision()!==previewRevision){barText.textContent=t('The model changed; run the sweep again.');return;}
  try{host.apply(assignments(value,entry));report=undefined;endPreview(false,false);f.results.replaceChildren();}
  catch(error){barText.textContent=error instanceof Error?error.message:String(error);}
 };
 f.run.onclick=()=>void f.execute(t('Building the cases…'),async signal=>{
  const id=f.current(),p1=byKey(first.value);
  if(!p1)throw new Error(t('The model has no parameters to sweep: add a named parameter (Parameters) or a param to a coded body.'));
  const axes:SweepAxis[]=[{parameter:p1,values:axisValues(from,to,count,list)}];
  const p2=second.value?byKey(second.value):undefined;
  if(p2)axes.push({parameter:p2,values:axisValues(from2,to2,count2)});
  const total=axes.reduce((n,a)=>n*a.values.length,1);
  if(total>SWEEP_MAX_EVALUATIONS)throw new Error(t`The sweep would run ${total} evaluations; the limit is ${SWEEP_MAX_EVALUATIONS}. Use fewer values or a larger step.`);
  const value=await host.sweep(host.document(),{axes:axes as unknown as ParameterSweepRequest['axes'],checks:checks()},signal,(done,all)=>{if(id===f.current())f.results.replaceChildren(el('p','',t`Building the cases… ${done} of ${all}`));});
  if(id!==f.current())return;
  report=value;render(value);
 });
 return {
  open(){endPreview(false);refresh();f.dialog.showModal();if(!report)f.results.replaceChildren(el('p','',parameters.length?t('Choose a parameter and its values, then Sweep.'):t('The model has no parameters to sweep: add a named parameter (Parameters) or a param to a coded body.')));},
  /** The model changed: a preview of the old model ends (the new model is shown). */
  modelChanged(){if(current>=0&&host.revision()!==previewRevision)endPreview(false,false);},
  get report(){return report;},get previewing(){return current>=0;},
  dispose(){endPreview(false,false);bar.remove();f.dispose();},
 };
}

export interface RevisionDiffPanelHost {
 document():CadDocument;
 /** Labels of the Undo history, oldest first (the session's `history.past`). */
 history():readonly string[];
 pastDocument(steps:number):CadDocument|undefined;
 /** Saved project iterations from the host (standalone history store), newest first. */
 savedRevisions?:{list():Promise<readonly {id:string;serial:number;label:string}[]>;read(id:string):Promise<CadDocument>};
 /** A chosen project file (.bcad or model JSON) as a model. */
 decode(name:string,bytes:Uint8Array):Promise<CadDocument>;
 diff(from:CadDocument,to:CadDocument,labels:{from:string;to:string},geometry:boolean,signal:AbortSignal):Promise<RevisionDiff>;
 /** Select a body the diff names (a view action; the model is unchanged). */
 select(ids:readonly string[]):void;
}
/** Compare revisions: an Undo step or a project file against the current model. */
export function mountRevisionDiffPanel(shell:HTMLElement,host:RevisionDiffPanelHost){
 const f=frame(shell,t('Compare revisions'),'revision-diff');
 f.dialog.querySelector('h2')!.title=t('Compares an earlier state with the current model: nodes, parameters, program sources and the volume and box of each body. Nothing is changed.');
 const against=selectField(f.options,t('Compare with'));
 const choose=el('button','',t('Choose a project file…'));choose.type='button';choose.dataset.testid='revision-diff-file';f.options.append(choose);
 // Inside the modal dialog, so the input is not inert while the dialog is open.
 const input=el('input');input.type='file';input.accept='.bcad,.bcadhistory,.json';input.hidden=true;input.setAttribute('aria-hidden','true');input.tabIndex=-1;f.options.append(input);
 const geometry=toggle(f.options,t('Compare geometry (volume and box per body)'),true);
 f.run.textContent=t('Compare');
 let diff:RevisionDiff|undefined,file:{name:string;document:CadDocument}|undefined;
 let savedList:readonly {id:string;serial:number;label:string}[]=[];
 function refresh(){
  const past=host.history(),keep=against.value;against.replaceChildren();
  for(let steps=1;steps<=Math.min(past.length,100);steps++)against.add(new Option(t`${steps} Undo steps ago (before ${translateHistoryLabel(past[past.length-steps])})`,'undo:'+steps));
  if(savedList.length){
   const group=document.createElement('optgroup');group.label=t('Saved iterations');
   for(const r of savedList)group.append(new Option(t`Iteration ${r.serial}: ${translateHistoryLabel(r.label)}`,'saved:'+r.id));
   against.append(group);
  }
  if(file)against.add(new Option(t`File: ${file.name}`,'file'));
  if([...against.options].some(o=>o.value===keep))against.value=keep;
  against.disabled=!against.options.length;
 }
 const button=(text:string,ids:readonly string[]|undefined)=>{
  const item=el('li');
  if(ids?.length){const b=el('button','manufacturing-finding',text);b.type='button';b.title=t('Select this body');b.onclick=()=>host.select(ids);item.append(b);}
  else item.textContent=text;
  return item;
 };
 const sourceBlock=(title:string,source:TextDiff)=>{
  const details=el('details','revision-diff-source');details.open=true;
  details.append(el('summary','',t`${title}: +${source.added} −${source.removed} lines`));
  const pre=el('pre');pre.textContent=source.text+(source.truncated?'\n…':'');details.append(pre);return details;
 };
 function render(value:RevisionDiff){
  const r=f.results,doc=host.document();r.replaceChildren();
  const selectable=(id:string)=>doc.roots.includes(id)?[id]:undefined;
  const {added,removed,changed}=value.nodes;
  r.append(el('p','inspection-total',t`From ${value.from} to ${value.to}: ${added.length} added · ${removed.length} removed · ${changed.length} changed`));
  if(value.identical)r.append(el('p','',t('No changes.')));
  if(added.length){r.append(el('h3','',t('Added')));const l=el('ul','manufacturing-findings revision-diff-added');for(const n of added)l.append(button(`+ ${n.name} · ${n.kind}`,selectable(n.id)));r.append(l);}
  if(removed.length){r.append(el('h3','',t('Removed')));const l=el('ul','manufacturing-findings revision-diff-removed');for(const n of removed)l.append(button(`− ${n.name} · ${n.kind}`,undefined));r.append(l);}
  if(changed.length){
   r.append(el('h3','',t('Changed')));const l=el('ul','manufacturing-findings revision-diff-changed');
   for(const n of changed){
    const item=button(`~ ${n.name}${n.previousName!==undefined?' ('+t`renamed from ${n.previousName}`+')':''} · ${n.fields.join(', ')}`,selectable(n.id));
    for(const p of n.parameters??[])item.append(el('div','manufacturing-reason',`${p.name}: ${p.from??'—'} → ${p.to??'—'}`));
    if(n.source)item.append(sourceBlock(t('Source'),n.source));
    l.append(item);
   }
   r.append(l);
  }
  const p=value.parameters;
  if(p.added.length||p.removed.length||p.changed.length){
   r.append(el('h3','',t('Parameters')));
   r.append(table([t('Parameter'),t('Before'),t('After')],[...p.added,...p.removed,...p.changed].map(x=>[x.name,x.from??'—',x.to??'—'])));
  }
  if(value.document.fields.length)r.append(el('p','manufacturing-reason',t`Document fields changed: ${value.document.fields.join(', ')}`));
  if(value.document.modelSource)r.append(sourceBlock(t('Model source'),value.document.modelSource));
  if(value.geometry){
   const {bodies,errors}=value.geometry;
   if(errors.from)r.append(el('p','manufacturing-error',t`The earlier state does not build: ${errors.from}`));
   if(errors.to)r.append(el('p','manufacturing-error',t`The later state does not build: ${errors.to}`));
   if(bodies.length){
    r.append(el('h3','',t('Geometry')));
    const size=(x?:{boundsMm:{min:readonly number[];max:readonly number[]}})=>x?x.boundsMm.max.map((v,i)=>fmt(v-x.boundsMm.min[i])).join(' × '):'—';
    const status={added:t('added'),removed:t('removed'),changed:t('changed'),unchanged:t('unchanged')};
    const rows=bodies.map(b=>{
     const ids=selectable(b.id),name:string|HTMLElement=ids?(()=>{const x=el('button','manufacturing-finding',b.name);x.type='button';x.title=t('Select this body');x.onclick=()=>host.select(ids);return x;})():b.name;
     return [name,status[b.status],b.from?fmt(b.from.volumeMm3):'—',b.to?fmt(b.to.volumeMm3):'—',b.volumeDeltaMm3!==undefined?signed(b.volumeDeltaMm3):'—',size(b.from),size(b.to)];
    });
    r.append(table([t('Body'),t('Status'),t('Volume before (mm³)'),t('Volume after (mm³)'),t('Change (mm³)'),t('Box before (mm)'),t('Box after (mm)')],rows));
   }
  }
 }
 f.run.onclick=()=>void f.execute(t('Comparing…'),async signal=>{
  const id=f.current(),choice=against.value,current=host.document();
  let base:CadDocument|undefined,label:string;
  if(choice==='file'&&file){base=file.document;label=file.name;}
  else if(choice.startsWith('saved:')&&host.savedRevisions){
   const revId=choice.slice(6),found=savedList.find(r=>r.id===revId);
   base=await host.savedRevisions.read(revId);
   label=found?t`Iteration ${found.serial}: ${translateHistoryLabel(found.label)}`:revId;
  }else if(choice.startsWith('undo:')){
   const steps=Number(choice.slice(5)),past=host.history();base=host.pastDocument(steps);
   label=t`${steps} Undo steps ago (before ${translateHistoryLabel(past[past.length-steps]??'')})`;
  }else label='';
  if(!base)throw new Error(t('There is no Undo history to compare with yet. Choose a project file, or compare after an edit.'));
  const value=await host.diff(base,current,{from:label,to:t('Current model')},geometry.checked,signal);
  if(id!==f.current())return;
  diff=value;render(value);
 });
 async function use(chosen:{name:string;bytes:Uint8Array}){
  try{
   if(chosen.bytes.length>64*1024*1024)throw new Error(t('Project exceeds 64 MiB'));
   file={name:chosen.name,document:await host.decode(chosen.name,chosen.bytes)};refresh();against.value='file';f.run.click();
  }catch(error){f.results.replaceChildren(el('p','manufacturing-error',error instanceof Error?error.message:String(error)));}
 }
 input.onchange=()=>{const chosen=input.files?.[0];input.value='';if(chosen)void chosen.arrayBuffer().then(buffer=>use({name:chosen.name,bytes:new Uint8Array(buffer)}));};
 choose.onclick=()=>input.click();
 return {
  open(){
   savedList=[];refresh();f.dialog.showModal();diff=undefined;
   const runIfReady=()=>{if(against.options.length)void f.run.click();else f.results.replaceChildren(Object.assign(el('p','',t('No Undo history yet.')),{title:t('There is no Undo history to compare with yet. Choose a project file, or compare after an edit.')}));};
   if(host.savedRevisions){
    void host.savedRevisions.list().then(list=>{savedList=list;refresh();if(!diff&&against.options.length)void f.run.click();},()=>{});
   }
   runIfReady();
  },
  get diff(){return diff;},dispose:f.dispose,
 };
}
