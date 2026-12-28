// SPDX-License-Identifier: BSD-3-Clause
// One running modelling tool: the arrow with its number in the view, the settings in the side panel
// (a low sheet at the bottom of a narrow editor), a quick preview while the value changes, the exact
// result when it rests, errors at the place with a way out, Enter and Escape, one Undo step.
//
// A tool is described by `ToolModel`; docs/UX-MODELLING-TOOLS.md ("Adding a tool") says how to write
// one. The tool's `run` is the same command the terminal, MCP and scripts use. The session runs it on a
// copy of the model to show the exact result and once more on the model itself to apply it, with the
// kernel's answer kept (`createResultCache`), so applying a result that is on the screen does not
// compute it again and can never apply something else than what was shown.
import {createCadSession,modelInputs,exactFeatureKey,featureValue,loftKey,surfaceKey,t} from '@brickwright/cad-core';
import type {CadDocument,CadSession,ExactCommandHost,ExactFeatureDisplayReport,ExactKernelReport,FeatureScalar,ManufacturingMark,Vec3} from '@brickwright/cad-core';
import type {GeometryResult} from '@brickwright/cad-geometry';
import {toolIcon,iconButton} from './icons.js';
import {pickableEdges} from './part-selection.js';
import type {PartHit,PartPickView,PartView} from './part-selection.js';
import type {BodyParts} from './body-parts.js';
import {mountToolHandle,withUnit} from './tool-handle.js';
import type {HandleView} from './tool-handle.js';
import {roundStep} from './tool-preview.js';
import type {HandleSpot,ToolPreview} from './tool-preview.js';

export interface ToolPick {readonly index:number;readonly label:string}
export interface ToolModel {
 readonly title:string;readonly hint:string;readonly icon:string;
 /** The body whose edges or faces the tool works on, as it is before the tool. */
 readonly parts:BodyParts;
 /** `hidden`: the tool has no value to pull or type (a choice and Apply are enough). */
 readonly value:{readonly label:string;readonly unit:'mm'|'°';readonly min:number;readonly max:number;readonly initial:FeatureScalar;readonly hidden?:boolean;/** The axis letter, before the number in the view. */readonly prefix?:string};
 /** The preview stays beside the exact result: a plane or an axis that the result alone would not show. */
 readonly stays?:boolean;
 /** Zoom out when preview or result geometry extends outside the current camera view (e.g. patterns). */
 readonly fitResult?:boolean;
 /** What is chosen now, marked in the view; `state` identifies the choice and every other setting. */
 chosen():{readonly edges:readonly number[];readonly faces:readonly number[];
  /** Other faces to show: `kept` stays as it is, `wrong` are the ones that need attention. */
  readonly kept?:readonly number[];readonly wrong?:readonly number[]};
 state():string;
 summary():string;
 /** Asks for the next step while something is missing, else undefined. */
 missing():string|undefined;
 readonly accepts:'edges'|'faces';
 /** A tap in the view or a check in the list; returns a note when it cannot be used. */
 tap(hit:PartHit):string|undefined;
 /** What can be chosen, for the list under More (keyboard, screen reader). */
 picks():readonly ToolPick[];
 readonly buttons?:readonly {readonly label:string;readonly hint?:string;run():void}[];
 /** Offers that depend on the choice, such as the edges that belong to the last one, with what each would add. */
 offers?():readonly {readonly label:string;readonly hint:string;readonly edges:readonly number[];/** Takes something out of the choice: no plus sign. */readonly less?:boolean;run():void}[];
 /** Further settings: shown at once (`fields`) or under More. The tool calls `changed` after a change. */
 readonly fields?:HTMLElement;readonly more?:HTMLElement;
 /** Given once: called by the tool after one of its own settings changed. */
 connect?(changed:()=>void,/** The value in the arrow, for a tool that uses it for one of several numbers. */value:{get():FeatureScalar;set(next:FeatureScalar):void}):void;
 spots():readonly HandleSpot[];
 /** Shown while something is missing: what there is to choose from (a body that cannot be built yet). */
 context?():ToolPreview|undefined;
 /** The quick preview; undefined when this tool or choice has none. */
 preview(value:number):ToolPreview|undefined;
 /** The command: one commit on `target`. */
 run(target:CadSession,host:ExactCommandHost,value:FeatureScalar,signal:AbortSignal):Promise<unknown>;
 /** Take the feature away again (a tool opened on an existing one). */
 remove?(target:CadSession,host:ExactCommandHost,signal:AbortSignal):Promise<unknown>;
 /** Whether a smaller value can help after this error, and what to say at the place. */
 failure?(error:unknown,value:number):{readonly message:string;readonly smaller:boolean;/** A value that is known to be too large. */readonly limit?:number;/** The kernel's own words, shown under Why. */readonly detail?:string};
 /** The command on one chosen edge or face alone: finds what stands in the way when no value fits. */
 single?(index:number,target:CadSession,host:ExactCommandHost,value:FeatureScalar,signal:AbortSignal):Promise<unknown>;
 /** Take edges or faces out of the choice; all of them for "Choose others". */
 drop?(indexes:readonly number[]):void;
 /** After the exact result: what is wrong with it though it was built (sheet metal that overlaps in the flat), marked in red. */
 warning?():{readonly text:string;readonly mark?:ManufacturingMark}|undefined;
 /** Called when the tool closes (cancelled, applied, or replaced). */
 dispose?():void;
}

/** An exact host that remembers finished display meshes by the model they belong to. */
export function createResultCache(host:ExactCommandHost,size=12):ExactCommandHost{
 const known=new Map<string,{report:ExactFeatureDisplayReport;kernel:ExactKernelReport}>();
 return {async run(request,signal){
  if(request.operation!=='feature-display'||!request.bodies.length)return host.run(request,signal);
  const keys=request.bodies.map(id=>request.document.nodes[id]?.kind==='surface'?surfaceKey(request.document,id):request.document.nodes[id]?.kind==='loft'?loftKey(request.document,id):exactFeatureKey(request.document,id)),found=keys.map(key=>known.get(key));
  if(found.every(entry=>entry))return {operation:'feature-display',kernel:found[0]!.kernel,features:found.map((entry,i)=>({...entry!.report,id:request.bodies[i],name:request.document.nodes[request.bodies[i]].name}))};
  const result=await host.run(request,signal);
  if(result.operation==='feature-display')for(const report of result.features){
   known.delete(report.display.sourceKey);known.set(report.display.sourceKey,{report,kernel:result.kernel});
   if(known.size>size)known.delete(known.keys().next().value!);
  }
  return result;
 }};
}
/** The trial's bodies under the ids of the model's bodies they stand for (a feature replaces its body). */
export function asModelBodies(result:GeometryResult,trial:CadDocument,model:CadDocument):GeometryResult{
 // A body the tool adds (the other half of a split) keeps its own id: it may not stand in for a body beside it.
 const replaced=model.roots.filter(id=>!trial.roots.includes(id)),ids=new Map(trial.roots.map(id=>[id,model.nodes[id]?id:replaced.shift()??id]));
 return {...result,bodies:result.bodies.map(body=>({...body,id:ids.get(body.id)??body.id}))};
}
/** "2,5" and "2.5" are numbers; anything else is a formula, which has to give a length or an angle in range. */
export function readToolValue(text:string,doc:CadDocument,unit:'mm'|'°',min:number,max:number):FeatureScalar{
 const given=text.trim(),plain=/^\d+,\d+$/.test(given)?given.replace(',','.'):given;
 if(!plain)throw new Error(t('Enter a number, a formula or the name of a parameter.'));
 const scalar:FeatureScalar=Number.isFinite(Number(plain))?Number(plain):plain,value=featureValue(scalar,doc,unit==='mm'?'mm':'deg');
 if(!(value>=min&&value<=max))throw new Error(t`Enter a value from ${min} to ${max} ${unit}.`);
 return scalar;
}

export interface ToolView extends PartView,HandleView {
 showPreview(preview:ToolPreview|undefined):void;
}
export interface ToolSessionOptions {
 readonly session:CadSession;
 readonly view:ToolView;
 /** The editor's `.main` grid (the panel takes the side panel's place) and the 3D view in it. */
 readonly main:HTMLElement;readonly viewHost:HTMLElement;readonly shell:HTMLElement;
 exact():ExactCommandHost;
 evaluate(doc:CadDocument):Promise<GeometryResult>;
 /** Show a result in place of the model's own geometry, or the model again (undefined). */
 show(result:GeometryResult|undefined):void;
 /** Zoom out when tool preview or result geometry extends outside the current viewport. */
 ensureVisible?(bounds:{min:Vec3;max:Vec3}):void;
 /** Marks in red over the result (a tool's warning); null takes them away. */
 mark?(mark:ManufacturingMark|null):void;
 started?():void;
 statusChanged?(text:string):void;
 ended?():void;
}
const isBuiltOn=(doc:CadDocument,id:string,on:string):boolean=>modelInputs(doc.nodes[id]).some(input=>input===on||isBuiltOn(doc,input,on));
type Phase='choose'|'preview'|'working'|'exact'|'failed'|'stopped'|'applying';
/** After this long (ms) a step that still runs gets a Stop button, and a newer value replaces it. */
const SLOW_MS=1500;
/** The search for the largest value that fits stops after this many runs or this long. */
/** With more edges than this the panel shows their count only. */
const MOST_CHIPS=24;
const SEARCH_RUNS=9,SEARCH_MS=20_000;

function previewBounds(preview:ToolPreview|undefined):{min:Vec3;max:Vec3}|undefined{
 if(!preview)return undefined;
 let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
 const add=(x:number,y:number,z:number)=>{if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;if(z<z0)z0=z;if(z>z1)z1=z;};
 for(let i=0;i+2<preview.positions.length;i+=3)add(preview.positions[i],preview.positions[i+1],preview.positions[i+2]);
 for(const line of preview.lines??[])for(const p of line)add(p[0],p[1],p[2]);
 return x0<=x1?{min:[x0,y0,z0],max:[x1,y1,z1]}:undefined;
}
function resultBodyBounds(result:GeometryResult,bodyId:string):{min:Vec3;max:Vec3}|undefined{
 const chosen=result.bodies.filter(b=>b.id===bodyId),list=chosen.length?chosen:result.bodies;
 if(!list.length)return undefined;
 let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
 for(const b of list){
  if(b.bounds.min[0]<x0)x0=b.bounds.min[0];if(b.bounds.min[1]<y0)y0=b.bounds.min[1];if(b.bounds.min[2]<z0)z0=b.bounds.min[2];
  if(b.bounds.max[0]>x1)x1=b.bounds.max[0];if(b.bounds.max[1]>y1)y1=b.bounds.max[1];if(b.bounds.max[2]>z1)z1=b.bounds.max[2];
 }
 return x0<=x1?{min:[x0,y0,z0],max:[x1,y1,z1]}:undefined;
}

export function mountToolSession(options:ToolSessionOptions){
 const {session,view}=options;
 let running:ReturnType<typeof start>|undefined,starting=false,currentStatus='';
 const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const element=document.createElement(tag);if(className)element.className=className;if(text!==undefined)element.textContent=text;return element;};
 const action=(label:string,run:()=>void,className='')=>{const button=el('button',className,label);button.type='button';button.onclick=run;return button;};

 function start(model:ToolModel){
  const host=createResultCache(options.exact()),doc=session.state.document,revision=session.state.revision,{value:spec}=model;
  let value:FeatureScalar=spec.initial,phase:Phase='choose',note='',ended=false,committing=false;
  let fitting:{value:number;key:string;choice:string;result:GeometryResult}|undefined,shown:string|undefined,job:{key:string;since:number;controller:AbortController;search?:boolean}|undefined,again=false;
  let failed:{key:string;message:string;smaller:boolean;limit?:number;detail?:string;fits?:number;why?:string;searched?:boolean;leave?:{label:string;indexes:readonly number[]}}|undefined;
  const number=()=>{try{return featureValue(value,doc,spec.unit==='mm'?'mm':'deg');}catch{return spec.min;}};
  const key=()=>`${value}|${model.state()}`;

  // Panel -----------------------------------------------------------------------------------------
  const panel=el('aside','tool-panel');panel.setAttribute('role','region');panel.setAttribute('aria-label',model.title);
  const header=el('div','tool-panel-header'),heading=el('h2','',model.title),icon=toolIcon(model.icon);if(icon)header.append(icon);header.append(heading);heading.title=model.hint;
  const choice=el('div','tool-panel-choice'),summary=el('p');summary.setAttribute('aria-live','polite');choice.append(summary);
  // The chosen edges by the numbers they carry in the view; a tap takes one off again.
  const numberOf=(index:number)=>model.parts.edges[index]?.number,chips=el('div','tool-panel-chips');chips.setAttribute('role','group');chips.setAttribute('aria-label',t('Chosen edges'));if(model.accepts==='edges')choice.append(chips);
  const buttons=(model.buttons??[]).map(({label,hint,run})=>{const button=action(label,()=>{run();changed();});if(hint)button.title=hint;choice.append(button);return button;});
  const offers=el('div','tool-panel-offers');offers.setAttribute('role','group');offers.setAttribute('aria-label',model.accepts==='edges'?t('Choose more edges'):t('Choose more faces'));
  const row=el('div','tool-panel-value'),name=el('label','',spec.label),input=el('input'),unit=el('span','tool-panel-unit',spec.unit);
  input.type='text';input.id='tool-value';name.htmlFor='tool-value';input.autocomplete='off';input.spellcheck=false;input.title=t('A number, a formula or the name of a parameter');
  const less=action('−',()=>handle.nudge(-1)),more=action('+',()=>handle.nudge(1));less.setAttribute('aria-label',t('Smaller'));more.setAttribute('aria-label',t('Larger'));
  row.append(name,less,input,unit,more);
  const state=el('p','tool-panel-state');state.setAttribute('role','status');const stateText=el('span'),stop=action(t('Stop'),()=>{halt();phase='stopped';render();},'tool-panel-stop');state.append(stateText,stop);
  const problem=el('div','tool-panel-problem');problem.setAttribute('role','alert');const problemText=el('p'),fix=action('',()=>{if(failed?.fits!==undefined)setValue(failed.fits);else if(failed?.leave){model.drop!(failed.leave.indexes);changed();}},'primary'),others=action(t('Choose others'),()=>{const {edges,faces}=model.chosen();model.drop!(model.accepts==='edges'?edges:faces);changed();});
  const reason=el('details'),reasonText=el('p');reason.append(el('summary','',t('Why')),reasonText);problem.append(problemText,fix,others,reason);
  const details=el('details','tool-panel-more');details.append(el('summary','',t('More')));if(model.more)details.append(model.more);
  const list=el('fieldset','tool-panel-list'),legend=el('legend','',model.accepts==='edges'?t('Edges'):t('Faces'));list.append(legend);details.append(list);
  const picks=model.picks(),checks=picks.slice(0,200).map(({index,label})=>{
   const wrap=el('label'),box=el('input');box.type='checkbox';box.onchange=()=>{tapped(model.accepts==='edges'?{edge:index}:{face:index});box.checked=isChosen(index);};
   box.onfocus=()=>paint(index);box.onblur=()=>paint();wrap.append(box,document.createTextNode(' '+label));list.append(wrap);return {index,box};
  });
  if(picks.length>200)list.append(el('p','hint',t`${picks.length-200} more can be tapped in the view.`));
  const footer=el('div','tool-panel-footer'),remove=iconButton('Delete',t('Remove'),()=>void takeAway(),'tool-panel-remove'),cancelButton=action(t('Cancel'),()=>finish()),apply=action(t('Apply'),()=>void commit(),'primary');
  cancelButton.title=t('Leave without a change (Escape)');apply.title=t('Keep this result (Enter)');
  if(model.remove)footer.append(remove);footer.append(cancelButton,apply);
  panel.append(header,choice,offers,row);if(model.fields)panel.append(model.fields);panel.append(problem,state,details,footer);
  options.main.append(panel);options.main.dataset.tool='true';

  // View ------------------------------------------------------------------------------------------
  // The body on the screen: the one the tool works on, or the finished one that is built on it.
  const body=doc.roots.find(root=>root===model.parts.body||isBuiltOn(doc,root,model.parts.body))??model.parts.body;
  const pick:PartPickView=view.pickParts({body,...(model.accepts==='edges'?{edges:pickableEdges(model.parts),numbers:model.parts.edges.map(edge=>edge.number)}:{}),
   ...(model.parts.mesh?{surface:{body,mesh:model.parts.mesh},faces:model.accepts==='faces'}:{}),faceColours:[0x4fb3ff,0x3fae6a,0xe0483f],tap:tapped,end:()=>finish()});
  const handle=mountToolHandle(options.viewHost,{view,label:spec.label,prefix:spec.prefix,unit:spec.unit,value:number,rest:()=>phase==='failed'&&fitting?.choice===model.state()?fitting.value:undefined,min:spec.min,max:spec.max,spots:()=>model.missing()||spec.hidden?[]:model.spots(),
   drag(next,done){value=next;note='';if(done)settle();else{phase='preview';failed=undefined;quick();render();}},
   cancelled(before){value=before;settle();},
   type:text=>setValue(readToolValue(text,doc,spec.unit,spec.min,spec.max)),
   inset(){
    const view=options.viewHost.getBoundingClientRect(),boxes=[...options.viewHost.querySelectorAll<HTMLElement>(':scope>.bar-dock>*,:scope>.view-cube')].map(element=>element.getBoundingClientRect()).filter(box=>box.width).map(box=>({left:box.left-view.left,top:box.top-view.top,right:box.right-view.left,bottom:box.bottom-view.top}));
    return {left:4,top:4,right:4,bottom:panel.dataset.sheet==='true'?panel.offsetHeight:56,boxes};
   }});
  const isChosen=(index:number)=>(model.accepts==='edges'?model.chosen().edges:model.chosen().faces).includes(index);
  function paint(focus?:number,offered:readonly number[]=[]){const {edges:own,faces,kept=[],wrong=[]}=model.chosen(),edges=[...own,...offered];pick.setPicked({edges,faces,marked:[...kept.map(face=>({face,tone:1})),...wrong.map(face=>({face,tone:2}))],failed:phase==='failed',quiet:phase==='exact'&&!offered.length,seeThrough:phase==='preview'||phase==='working'||phase==='failed',...(focus===undefined?{}:{focus})});}

  let warning:string|undefined;
  /** A warning about the exact result on the screen, or none. */
  function warn(given:ReturnType<NonNullable<ToolModel['warning']>>){warning=given?.text;options.mark?.(given?.mark??null);}
  /** The quick preview over the body as it was before the tool. */
  function quick(){if(warning!==undefined)warn(undefined);if(shown!==undefined){shown=undefined;options.show(undefined);}const preview=model.missing()?model.context?.():model.preview(number());view.showPreview(preview);if(model.fitResult&&!handle.dragging){const b=previewBounds(preview);if(b)options.ensureVisible?.(b);}}
  function setValue(next:FeatureScalar){value=next;note='';settle();}
  function tapped(hit:PartHit){
   if(phase==='applying')return;
   if(hit.edge===undefined&&(hit.face===undefined||hit.face<0)){note=hit.other?t('Finish this tool first, then choose another body.'):'';render();return;}
   note=model.tap(hit)??'';settle();
  }
  /** Something other than the value changed. */
  function changed(){note='';settle();}
  /** The value or the choice rests: show the preview until the exact result is there. */
  function settle(){
   if(ended)return;
   failed=undefined;
   if(model.missing()){phase='choose';quick();render();return;}
   if(shown===key()){phase='exact';render();return;}
   phase='working';
   // The result on the screen belongs to another value now: the preview shows the new one.
   quick();render();void solve();
  }
  const trial=async(scalar:FeatureScalar,signal:AbortSignal)=>{
   const copy=createCadSession(doc,{kernels:session.kernels});
   try{await model.run(copy,host,scalar,signal);return copy.state.document;}finally{copy.dispose();}
  };
  function halt(){again=false;job?.controller.abort();}
  async function solve(){
   if(job){again=true;if(job.search||Date.now()-job.since>SLOW_MS)job.controller.abort();return;}
   again=false;
   const mine=job={key:key(),since:Date.now(),controller:new AbortController()},scalar=value,current=number(),choice=model.state(),clock=setInterval(render,1000);
   const slow=setTimeout(render,SLOW_MS);
   try{
    const candidate=await trial(scalar,mine.controller.signal),geometry=await options.evaluate(candidate);
    if(!ended&&mine.key===key()&&!handle.dragging&&phase!=='stopped'){const result=asModelBodies(geometry,candidate,doc);shown=mine.key;fitting={value:current,key:mine.key,choice,result};phase='exact';options.show(result);if(model.fitResult){const b=resultBodyBounds(result,body);if(b)options.ensureVisible?.(b);}view.showPreview(model.stays?model.preview(current):undefined);warn(model.warning?.());}
   }catch(error){
    if(!ended&&mine.key===key()&&!handle.dragging&&!mine.controller.signal.aborted){
     failed={key:mine.key,...(model.failure?.(error,current)??{message:error instanceof Error?error.message:String(error),smaller:false})};phase='failed';
     // A preview of what cannot be says nothing: back to the last result that could be built for this choice.
     if(fitting?.choice===choice){shown=fitting.key;options.show(fitting.result);}view.showPreview(model.stays?model.preview(current):undefined);
    }
   }finally{clearInterval(clock);clearTimeout(slow);job=undefined;}
   if(ended)return;
   if(again){if(!model.missing()&&!handle.dragging&&phase!=='stopped')void solve();return;}
   render();
   if(failed?.smaller&&failed.key===key())void search(current);
  }
  /** No value fits, not even the small one tried last: say what stands in the way and offer a way on. */
  async function explain(target:NonNullable<typeof failed>,tried:number,signal:AbortSignal){
   const {edges,faces}=model.chosen(),members=model.accepts==='edges'?edges:faces,names=new Map(picks.map(({index,label})=>[index,label])),name=(index:number)=>names.get(index)??'';
   const blocked:number[]=[];
   if(model.single&&model.drop&&members.length>1&&members.length<=16)for(const index of members){
    const copy=createCadSession(doc,{kernels:session.kernels});
    try{await model.single(index,copy,host,tried,signal);}catch(error){if(signal.aborted)throw error;blocked.push(index);}finally{copy.dispose();}
   }
   if(blocked.length&&blocked.length<members.length){
    const list=blocked.map(name).join(', ');target.why=blocked.length===1?t`${list} stands in the way: it does not work even alone.`:t`These stand in the way and do not work even alone: ${list}.`;target.leave={label:blocked.length===1?t`Leave out: ${list}`:t`Leave out these ${blocked.length}`,indexes:blocked};
   }else if(!blocked.length&&model.single&&members.length>1&&members.length<=16){
    const last=members[members.length-1];target.why=t('Each one works alone, but not all of them together.');target.leave={label:t`Leave out: ${name(last)}`,indexes:[last]};
   }else target.why=t`Not even ${withUnit(tried,spec.unit)} works here, so it is not a matter of size.`;
  }
  /** After a value that does not fit: halve the gap between what fits and what does not. */
  async function search(over:number){
   const target=failed!,mine=job={key:target.key,since:Date.now(),controller:new AbortController(),search:true};render();
   // A value below zero (a tilt the other way) is searched by its size.
   const sign=over<0?-1:1,least=Math.max(.01,spec.min);
   let fits=0,fails=Math.min(Math.abs(over),target.limit??Infinity);
   try{
    for(let runs=0;runs<SEARCH_RUNS&&Date.now()-mine.since<SEARCH_MS&&!mine.controller.signal.aborted;runs++){
     const middle=!runs&&target.limit!==undefined?fails*.99:(fits+fails)/2,step=roundStep(middle*.004,.01),next=Number((Math.floor(middle/step+1e-9)*step).toFixed(4));
     if(next<least||next<=fits)break;
     try{await trial(sign*next,mine.controller.signal);fits=next;}catch(error){if(mine.controller.signal.aborted)throw error;fails=next;}
     if(fits&&fails-fits<=fits*.012)break;
    }
    if(!fits&&!ended&&failed===target)await explain(target,sign*Number(Math.max(least,Math.min(fails,Math.abs(over)/4)).toFixed(4)),mine.controller.signal);
   }catch{/* Stopped or replaced by a newer value. */}finally{job=undefined;}
   if(ended)return;
   if(failed===target){if(fits)target.fits=sign*fits;target.searched=true;render();}
   if(again&&!model.missing()&&!handle.dragging)void solve();
  }
  function render(){
   if(ended)return;
   const missing=model.missing(),seconds=job?Math.floor((Date.now()-job.since)/1000):0,late=!!job&&Date.now()-job.since>=SLOW_MS;
   panel.dataset.phase=phase;panel.toggleAttribute('data-warning',phase==='exact'&&!!warning);panel.dataset.sheet=String(getComputedStyle(panel).position==='absolute');
   summary.textContent=note||(missing??model.summary());
   for(const {index,box} of checks)box.checked=isChosen(index);
   if(model.accepts==='edges'){
    const own=model.chosen().edges.filter(index=>numberOf(index)!==undefined),said=own.length>MOST_CHIPS?'':own.join();
    if(chips.dataset.said!==said){
     chips.dataset.said=said;chips.hidden=!said;
     chips.replaceChildren(...(said?own:[]).map(index=>{
      const button=action(String(numberOf(index)),()=>tapped({edge:index})),label=picks.find(pick=>pick.index===index)?.label??String(numberOf(index));
      button.title=label;button.setAttribute('aria-label',t`Take off ${label}`);const cross=el('span','','×');cross.setAttribute('aria-hidden','true');button.append(cross);
      button.onpointerenter=button.onfocus=()=>paint(index);button.onpointerleave=button.onblur=()=>{if(!ended)paint();};return button;
     }));
    }
   }
   if((panel.getRootNode() as Document|ShadowRoot).activeElement!==input)input.value=String(typeof value==='number'?Number(value.toFixed(4)):value);
   input.removeAttribute('aria-invalid');
   const searching=!!job?.search;
   stateText.textContent=phase==='choose'?'':phase==='preview'?t('Quick preview'):phase==='working'?late?t`Quick preview · the exact result takes ${seconds} s so far`:t('Quick preview · working out the exact result…'):phase==='exact'?warning?`${t('Exact result')} · ${warning}`:t('Exact result'):phase==='stopped'?t('Stopped. Change the value to try again.'):phase==='applying'?t('Applying…'):searching?t('Looking for the largest that fits…'):'';
   stop.hidden=!(late&&(phase==='working'||searching));state.hidden=!stateText.textContent;
   problem.hidden=phase!=='failed';problemText.textContent=failed?.message??'';if(failed?.why)problemText.textContent+=' '+failed.why;
   fix.hidden=failed?.fits===undefined&&!failed?.leave;others.hidden=!model.drop||searching||!!failed?.smaller&&!failed.searched||failed?.fits!==undefined;reason.hidden=!failed?.detail;reasonText.textContent=failed?.detail??'';
   if(failed?.leave)fix.textContent=failed.leave.label;if(failed?.fits!==undefined)fix.textContent=t`Largest that fits: ${withUnit(failed.fits,spec.unit)}`;
   const offered=phase==='applying'?[]:model.offers?.()??[],said=offered.map(({label,edges})=>label+edges.join()).join('|');
   offers.hidden=!offered.length;
   if(offers.dataset.said!==said){
    offers.dataset.said=said;
    offers.replaceChildren(...offered.map(({label,hint,edges,less,run})=>{
     const button=action(label,()=>{run();changed();});button.title=hint;if(less)button.dataset.less='true';
     // Pointing at an offer shows its edges before they are chosen.
     button.onpointerenter=button.onfocus=()=>paint(undefined,edges);button.onpointerleave=button.onblur=()=>{if(!ended)paint();};return button;
    }));
   }
   const ready=!missing&&phase!=='failed'&&phase!=='applying'&&phase!=='stopped';
   apply.disabled=!ready;remove.disabled=phase==='applying';row.hidden=!!missing||!!spec.hidden;
   buttons.forEach(button=>button.disabled=phase==='applying');
   handle.state=phase==='exact'?'exact':phase==='failed'?'failed':'preview';handle.update();paint();
   const nextStatus=statusHint();
   if(nextStatus!==currentStatus){currentStatus=nextStatus;options.statusChanged?.(nextStatus);}
  }
  function statusHint(){
   if(model.missing())return t('Choose in the view or panel. Escape leaves.');
   if(spec.hidden)return t('Enter applies, Escape leaves.');
   return model.spots().length>0?t('Drag the arrow or type a number. Enter applies, Escape leaves.'):t('Type a number. Enter applies, Escape leaves.');
  }
  async function change(run:(signal:AbortSignal)=>Promise<unknown>){
   const before=phase;phase='applying';render();halt();
   while(job)await new Promise(resolve=>setTimeout(resolve,20));
   if(ended)return;
   const controller=new AbortController();job={key:'',since:Date.now(),controller};
   try{
    if(session.state.revision!==revision)throw new Error(t('The model changed. Start the tool again.'));
    committing=true;await run(controller.signal);committing=false;job=undefined;close(true);
   }catch(error){
    committing=false;job=undefined;if(ended)return;
    const told=model.failure?.(error,number())??{message:error instanceof Error?error.message:String(error),smaller:false};
    failed={key:key(),...told,smaller:false};phase=before==='applying'?'failed':'failed';render();
   }
  }
  async function commit(){
   if(apply.disabled||phase==='applying')return;
   const scalar=value,known=shown===key();
   await change(async signal=>{
    // Applied before the result was there: see that it can be built first, so that a model that cannot is never saved.
    if(!known){
     const candidate=await trial(scalar,signal),geometry=await options.evaluate(candidate);
     signal.throwIfAborted();if(session.state.revision!==revision)throw new Error(t('The model changed. Start the tool again.'));
     if(model.fitResult){const b=resultBodyBounds(asModelBodies(geometry,candidate,doc),body);if(b)options.ensureVisible?.(b);}
    }
    return model.run(session,host,scalar,signal);
   });
  }
  async function takeAway(){if(model.remove&&phase!=='applying')await change(signal=>model.remove!(session,host,signal));}
  /** `kept`: the model has the result now and shows it itself. */
  function close(kept:boolean){
   if(ended)return;ended=true;halt();running=undefined;currentStatus='';
   model.dispose?.();unsubscribe();handle.dispose();pick.end();view.showPreview(undefined);if(warning!==undefined)warn(undefined);panel.remove();delete options.main.dataset.tool;
   if(!kept&&shown!==undefined)options.show(undefined);
   view.canvas.focus({preventScroll:true});options.ended?.();
  }
  const finish=()=>close(false);

  // Keys: the panel and the view share them; nothing else of the editor may act on the model meanwhile.
  function keys(event:KeyboardEvent){
   const target=event.composedPath()[0] as HTMLElement,editable=target instanceof HTMLInputElement&&target.type==='text',command=event.ctrlKey||event.metaKey;
   const stopHere=()=>{event.preventDefault();event.stopImmediatePropagation();};
   if(event.key==='Escape'){stopHere();if(handle.dragging)handle.cancel();else finish();return;}
   if(event.key==='Enter'){
    if(target===input&&take()){stopHere();return;}
    if(target instanceof HTMLButtonElement&&target.getAttribute('role')!=='slider'||target.tagName==='SUMMARY'||target instanceof HTMLSelectElement)return;
    stopHere();void commit();return;
   }
   if(command||event.altKey)return;
   if(editable||target instanceof HTMLInputElement||target instanceof HTMLSelectElement){event.stopImmediatePropagation();return;}
   if(!spec.hidden&&/^[0-9.,]$/.test(event.key)){stopHere();handle.edit(event.key);return;}
   const step=event.key==='ArrowUp'||event.key==='ArrowRight'?1:event.key==='ArrowDown'||event.key==='ArrowLeft'?-1:0;
   if(step&&!model.missing()&&!spec.hidden){stopHere();handle.nudge(step,event.shiftKey);return;}
   if(event.key==='Tab'||event.key===' '&&target!==view.canvas||['f','o','+','=','-','_','home'].includes(event.key.toLowerCase()))return;
   event.stopImmediatePropagation();
  }
  /** The typed value; true when it was new (Enter then shows it, the next Enter applies). */
  function take(){
   const old=String(typeof value==='number'?Number(value.toFixed(4)):value);if(input.value.trim()===old)return false;
   try{setValue(readToolValue(input.value,doc,spec.unit,spec.min,spec.max));}
   catch(error){note=error instanceof Error?error.message:String(error);render();input.setAttribute('aria-invalid','true');}
   return true;
  }
  input.onblur=()=>{if(!ended)take();};
  const unsubscribe=session.subscribe(now=>{if(!committing&&now.revision!==revision)finish();});
  model.connect?.(changed,{get:()=>value,set:setValue});currentStatus=statusHint();options.started?.();view.canvas.focus({preventScroll:true});settle();
  return {finish,changed,keys};
 }
 // Registered with the editor, before its own shortcuts, so a digit types a size instead of turning the view.
 options.shell.addEventListener('keydown',event=>running?.keys(event));
 return {
  /** Run a tool; one that still runs is left without a change. Returns what the tool calls after a setting of its own changed. */
  start(model:ToolModel){
   // Active from here on: what hears of the start (the selection's bar, the next step) asks at once.
   starting=true;try{running?.finish();const mine=start(model);running=mine;return mine;}finally{starting=false;}
  },
  get active(){return starting||!!running;},
  get status(){return currentStatus;},
  cancel(){running?.finish();},
  dispose(){running?.finish();},
 };
}
