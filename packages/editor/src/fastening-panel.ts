// SPDX-License-Identifier: BSD-3-Clause
// Hole-driven fastening in the editor (convergence Phase 6.2): the Standard hole, Standard parts
// and Fasten dialogs. Touch first: every control is a select, a number field or a 44 px button,
// and "Pick on a face" places the hole (or part) where a finger taps the model, drilling along the
// face normal and reading the wall thickness from the evaluated mesh for a through hole.
import {CLEARANCE_FITS,HOLE_TYPES,METRIC_THREADS,PART_FAMILIES,PART_STANDARDS,STOCK_LENGTHS,THREADS,addCoil,addThread,applyFastenings,describeHole,familyThreads,frameFromAxis,parsePartCommand,placeInFrame,planFastenings,standardHole,t,threadPitches} from '@brickwright/cad-core';
import type {CadDocument,CadSession,FastenMode,GeneratedBuilder,HoleFeature,HoleType,MetricThread,PartDetail,PartFamily,ScrewFamily,SolidNode,Vec3} from '@brickwright/cad-core';
import type {BodyMesh} from '@brickwright/cad-geometry';
import {mountBodyOperationPanel,operationField} from './body-operation-panel.js';

export interface PickedPoint {bodyId:string;point:Vec3;normal:Vec3}
export interface FasteningPanelHost {
 evaluate(doc:CadDocument):Promise<unknown>;
 afterApply():Promise<unknown>;
 /** The viewport's one-tap point pick; resolves null when cancelled. */
 pickPoint(done:(point:PickedPoint|null)=>void):()=>void;
 /** The current evaluated bodies (for the wall thickness under a picked point). */
 bodies():readonly BodyMesh[]|undefined;
 generated:GeneratedBuilder;
}

const round=(v:number)=>Number(v.toFixed(4));
function select<T extends string>(values:readonly T[],label:(v:T)=>string,value:T){
 const s=document.createElement('select');
 for(const v of values){const o=document.createElement('option');o.value=v;o.textContent=label(v);s.append(o);}
 s.value=value;return s;
}
function number(value:number,step='0.1'){const i=document.createElement('input');i.type='number';i.step=step;i.inputMode='decimal';i.value=String(value);return i;}
const axes:Record<string,Vec3>={'-Z':[0,0,-1],'+Z':[0,0,1],'-X':[-1,0,0],'+X':[1,0,0],'-Y':[0,-1,0],'+Y':[0,1,0]};
const axisLabel=(key:string)=>({'-Z':t('Down (−Z), into a top face'),'+Z':t('Up (+Z), into a bottom face'),'-X':t('−X, into a right face'),'+X':t('+X, into a left face'),'-Y':t('−Y, into a back face'),'+Y':t('+Y, into a front face'),picked:t('Along the picked face normal')} as Record<string,string>)[key];

/** Distance from `point` along `direction` to where the ray leaves the body's mesh (Möller–Trumbore;
 * the farthest crossing of the first solid run, so a hole through a wall stops at its far face). */
export function wallThickness(body:Pick<BodyMesh,'positions'|'indices'>,point:Vec3,direction:Vec3):number|undefined{
 const l=Math.hypot(...direction),d=direction.map(v=>v/l) as Vec3,o=point.map((v,i)=>v+d[i]*1e-4) as Vec3,P=body.positions,I=body.indices,hits:{t:number;enter:boolean}[]=[];
 for(let i=0;i<I.length;i+=3){
  const a=I[i]*3,b=I[i+1]*3,c=I[i+2]*3;
  const e1=[P[b]-P[a],P[b+1]-P[a+1],P[b+2]-P[a+2]],e2=[P[c]-P[a],P[c+1]-P[a+1],P[c+2]-P[a+2]];
  const p=[d[1]*e2[2]-d[2]*e2[1],d[2]*e2[0]-d[0]*e2[2],d[0]*e2[1]-d[1]*e2[0]],det=e1[0]*p[0]+e1[1]*p[1]+e1[2]*p[2];
  if(Math.abs(det)<1e-12)continue;
  const s=[o[0]-P[a],o[1]-P[a+1],o[2]-P[a+2]],u=(s[0]*p[0]+s[1]*p[1]+s[2]*p[2])/det;if(u<0||u>1)continue;
  const q=[s[1]*e1[2]-s[2]*e1[1],s[2]*e1[0]-s[0]*e1[2],s[0]*e1[1]-s[1]*e1[0]],v=(d[0]*q[0]+d[1]*q[1]+d[2]*q[2])/det;if(v<0||u+v>1)continue;
  const tt=(e2[0]*q[0]+e2[1]*q[1]+e2[2]*q[2])/det;if(tt<=0)continue;
  const n=[e1[1]*e2[2]-e1[2]*e2[1],e1[2]*e2[0]-e1[0]*e2[2],e1[0]*e2[1]-e1[1]*e2[0]];
  hits.push({t:tt,enter:n[0]*d[0]+n[1]*d[1]+n[2]*d[2]<0});
 }
 hits.sort((x,y)=>x.t-y.t);
 const exit=hits.find(h=>!h.enter);
 return exit?round(exit.t+1e-4):undefined;
}

export function mountFasteningPanel(parent:HTMLElement,session:CadSession,host:FasteningPanelHost){
 const panel=mountBodyOperationPanel(parent,session,doc=>host.evaluate(doc),()=>host.afterApply());
 const dialog=parent.lastElementChild instanceof HTMLDialogElement?parent.lastElementChild:null;
 dialog?.classList.add('fastening-dialog');
 const button=(label:string,click:()=>void)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.className='fastening-pick';b.onclick=click;return b;};
 const roots=()=>session.state.document.roots.filter(id=>{const n=session.state.document.nodes[id];return !n.reference&&n.role!=='hole';});

 /** Position, axis and target fields shared by the hole and part dialogs, with face picking. */
 function placement(reopen:()=>void,options:{target:boolean;/** The axis points out of the picked face, not into it. */outward?:boolean;onPick?:(point:PickedPoint)=>void}){
  const wrap=document.createElement('div');wrap.className='fastening-placement';
  const xyz=[0,0,0].map(()=>number(0)),axis=select([...Object.keys(axes),'picked'],key=>options.outward&&key!=='picked'?key.replace('-','−'):axisLabel(key),options.outward?'+Z':'-Z');
  let picked:Vec3|undefined;
  const axisOption=axis.querySelector('option[value="picked"]') as HTMLOptionElement;axisOption.hidden=true;
  const target=select(['',...roots()],id=>id?session.state.document.nodes[id].name:t('No body (a free hole cutter)'),'');
  const selected=session.state.selection.find(id=>roots().includes(id));if(selected)target.value=selected;
  const position=document.createElement('div');position.className='fastening-xyz';
  ['X','Y','Z'].forEach((name,i)=>position.append(operationField(name,xyz[i]).label));
  const pick=button(t('Pick on a face'),()=>{
   dialog?.close();
   host.pickPoint(point=>{
    if(point){
     xyz.forEach((input,i)=>{input.value=String(round(point.point[i]));});
     picked=point.normal.map(v=>options.outward?v:-v) as Vec3;axisOption.hidden=false;axis.value='picked';
     if(options.target&&roots().includes(point.bodyId))target.value=point.bodyId;
     options.onPick?.(point);
    }
    reopen();
   });
  });
  pick.dataset.testid='fastening-pick';
  const axisCaption=operationField(options.outward?t('Direction'):t('Axis into the material'),axis).label,targetField=operationField(t('Cut body'),target).label;
  wrap.append(pick,position,axisCaption,...(options.target?[targetField]:[]));
  return {wrap,
   at:():Vec3=>xyz.map(input=>{const v=Number(input.value);if(!Number.isFinite(v))throw new Error(t('Enter a finite number.'));return v;}) as Vec3,
   axis:():Vec3=>axis.value==='picked'&&picked?picked:axes[axis.value]??[0,0,-1],
   target:()=>target.value||undefined,
   setAxis(v:Vec3){picked=v;axisOption.hidden=false;axis.value='picked';},
   setAt(v:Vec3){xyz.forEach((input,i)=>{input.value=String(round(v[i]));});},
  };
 }

 /** Standard hole dialog; with `editId`, edits that hole's type, size and depth in place. */
 function openHole(editId?:string){
  const editing=editId?session.state.document.nodes[editId] as SolidNode&HoleFeature:undefined;
  const fields=document.createElement('div');
  const type=select(HOLE_TYPES,v=>t(({clearance:'Clearance (ISO 273)',tapped:'Tapped (tap drill)',counterbore:'Counterbore (ISO 4762 head)',countersink:'Countersink (ISO 10642 head)','heat-set':'Heat-set insert pocket'} as Record<HoleType,string>)[v]),editing?.standard.type??'clearance');
  const thread=select(METRIC_THREADS,v=>v,editing?.standard.thread??'M3');
  const fit=select(CLEARANCE_FITS,v=>v==='close'?t('Close (fine series)'):v==='loose'?t('Loose (coarse series)'):t('Normal (medium series)'),editing?.standard.fit??'normal');
  const through=document.createElement('input');through.type='checkbox';through.checked=editing?!!editing.through:true;
  const depth=number(editing?.depth??10);
  const summary=document.createElement('p');summary.className='hint fastening-summary';summary.setAttribute('aria-live','polite');
  const place=editing?undefined:placement(()=>show(),{target:true,onPick:point=>{
   const body=host.bodies()?.find(b=>b.id===point.bodyId),wall=body&&wallThickness(body,point.point,point.normal.map(v=>-v) as Vec3);
   if(wall){depth.value=String(wall);through.checked=true;}
   refresh();
  }});
  const fitLabel=operationField(t('Fit class'),fit).label;
  const request=()=>({type:type.value as HoleType,thread:thread.value as MetricThread,fit:['clearance','counterbore','countersink'].includes(type.value)?fit.value as 'normal':undefined,depth:depth.value.trim()?Number(depth.value):undefined,through:through.checked&&type.value!=='heat-set'});
  function refresh(){
   fitLabel.hidden=!['clearance','counterbore','countersink'].includes(type.value);
   if(type.value==='heat-set'&&through.checked){through.checked=false;}
   try{summary.textContent=describeHole(standardHole(request()))+(()=>{const h=standardHole(request());return h.counterbore?t`; counterbore Ø${h.counterbore.diameter} × ${h.counterbore.depth}`:h.countersink?t`; countersink Ø${h.countersink.diameter} at ${h.countersink.angle}°`:'';})();summary.classList.remove('error');}
   catch(error){summary.textContent=error instanceof Error?error.message:String(error);summary.classList.add('error');}
  }
  for(const input of [type,thread,fit,through,depth])input.addEventListener('input',refresh);
  for(const input of [type,thread,fit,through])input.addEventListener('change',refresh);
  const throughLabel=operationField(t('Through (depth is the wall thickness)'),through).label;throughLabel.classList.add('fastening-check');
  fields.append(operationField(t('Hole type'),type).label,operationField(t('Thread'),thread).label,fitLabel,throughLabel,operationField(t('Depth (mm)'),depth).label,...(place?[place.wrap]:[]),summary);
  refresh();
  function show(){
   panel.open({title:t(editing?'Edit standard hole':'Standard hole'),closeLabel:t('Close standard hole'),applyLabel:t(editing?'Apply hole changes':'Add hole'),
    hint:t('Clearance sizes follow ISO 273; tapped holes use the coarse-thread tap drill; counterbores and countersinks fit ISO 4762 and ISO 10642 heads. Tap Pick on a face to drill where you tap.'),fields,
    read:()=>{
     const hole=standardHole(request());
     if(editing)return target=>{const {kind:_kind,...rest}=hole;void _kind;target.update(editId!,{...rest,through:rest.through,counterbore:rest.counterbore,countersink:rest.countersink,segments:editing.segments} as Partial<SolidNode>);};
     const at=place!.at(),axis=place!.axis(),body=place!.target();
     return target=>target.addStandardHoles([{hole,transform:placeInFrame(frameFromAxis(at,axis),0)}],body);
    }});
  }
  show();
 }

 function openPart(){
  const fields=document.createElement('div');
  const family=select(PART_FAMILIES,v=>`${t(({'socket-head':'Socket head cap screw','button-head':'Button head screw',countersunk:'Countersunk screw','hex-bolt':'Hex head screw','set-screw':'Set screw','hex-nut':'Hex nut',washer:'Washer','heat-set-insert':'Heat-set insert'} as Record<PartFamily,string>)[v])} (${PART_STANDARDS[v]==='heat-set insert'?t('typical'):PART_STANDARDS[v]})`,'socket-head');
  const thread=document.createElement('select'),length=document.createElement('select');
  const detail=select(['threaded','envelope'] as const,v=>t(v==='threaded'?'Threaded (screw generator)':'Envelope (fast, no thread)'),'threaded');
  const place=placement(()=>show(),{target:false});
  const lengthLabel=operationField(t('Length (mm)'),length).label;
  function fill(){
   const f=family.value as PartFamily,previous=thread.value;thread.replaceChildren(...familyThreads(f).map(m=>{const o=document.createElement('option');o.value=o.textContent=m;return o;}));thread.value=familyThreads(f).includes(previous as MetricThread)?previous:familyThreads(f).includes('M3')?'M3':familyThreads(f)[0];
   fillLengths();
  }
  function fillLengths(){
   const f=family.value as PartFamily,lengths=f in STOCK_LENGTHS?STOCK_LENGTHS[f as ScrewFamily][thread.value as MetricThread]??[]:[];
   const previous=length.value;length.replaceChildren(...lengths.map(l=>{const o=document.createElement('option');o.value=o.textContent=String(l);return o;}));
   if(lengths.map(String).includes(previous))length.value=previous;else if(lengths.includes(10))length.value='10';
   lengthLabel.hidden=!lengths.length;
  }
  family.addEventListener('change',fill);thread.addEventListener('change',fillLengths);fill();
  fields.append(operationField(t('Part'),family).label,operationField(t('Thread'),thread).label,lengthLabel,operationField(t('Detail'),detail).label,place.wrap);
  function show(){
   panel.open({title:t('Standard parts'),closeLabel:t('Close standard parts'),applyLabel:t('Insert part'),
    hint:t('ISO dimensions from the tables (nominal, not certified). The part’s bearing face goes to the position; the axis points along the shank.'),fields,
    read:()=>{
     const at=place.at(),axis=place.axis(),tail=[family.value,thread.value,...(lengthLabel.hidden?[]:[length.value]),'at',at.join(','),'axis',axis.join(','),...(detail.value==='envelope'?['envelope']:[])].join(' ');
     return target=>parsePartCommand(target,tail,{generated:host.generated}).run();
    }});
  }
  show();
 }

 /** Holes to fasten for the current selection: selected holes, holes inside selected bodies, or all. */
 function selectedHoles():string[]{
  const doc=session.state.document,out=new Set<string>();
  const walk=(id:string)=>{const n=doc.nodes[id];if(!n)return;if(n.kind==='hole')out.add(id);if(n.kind==='boolean')n.inputs.forEach(walk);};
  session.state.selection.forEach(walk);
  if(!out.size)Object.values(doc.nodes).forEach(n=>{if(n.kind==='hole')out.add(n.id);});
  return [...out];
 }
 function openFasten(ids=selectedHoles()){
  if(!ids.length)throw new Error(t('The model has no standard holes to fasten. Add one with hole.'));
  const fields=document.createElement('div');
  const family=select(['auto','socket-head','button-head','countersunk','hex-bolt'] as const,v=>v==='auto'?t('As the hole is made for'):`${t(({'socket-head':'Socket head cap screw','button-head':'Button head screw',countersunk:'Countersunk screw','hex-bolt':'Hex head screw'} as Record<string,string>)[v])} (${PART_STANDARDS[v as PartFamily]})`,'auto');
  const mode=select(['auto','screw','bolt'] as const,v=>t(v==='auto'?'Automatic: bolt and nut through, screw in blind holes':v==='bolt'?'Bolt with washers and nut':'Screw only'),'auto');
  const detail=select(['threaded','envelope'] as const,v=>t(v==='threaded'?'Threaded (screw generator)':'Envelope (fast, no thread)'),'threaded');
  const list=document.createElement('ul');list.className='fastening-plan';list.setAttribute('aria-live','polite');
  const request=()=>({...(family.value!=='auto'?{family:family.value as ScrewFamily}:{}),...(mode.value!=='auto'?{mode:mode.value as FastenMode}:{})});
  function refresh(){
   list.replaceChildren();
   for(const id of ids){
    const li=document.createElement('li'),doc=session.state.document;
    try{const [plan]=planFastenings(doc,[id],request());li.textContent=`${doc.nodes[id].name}: ${plan.parts.map(p=>p.part.designation).join(' + ')}${plan.protrusion!==undefined?t`, ${round(plan.protrusion)} mm past the nut`:''}`;}
    catch(error){li.textContent=`${doc.nodes[id].name}: ${error instanceof Error?error.message:String(error)}`;li.className='error';}
    list.append(li);
   }
  }
  for(const input of [family,mode])input.addEventListener('change',refresh);refresh();
  fields.append(operationField(t('Screw'),family).label,operationField(t('Stack'),mode).label,operationField(t('Detail'),detail).label,list);
  panel.open({title:t('Fasten holes'),closeLabel:t('Close fasten holes'),applyLabel:t('Insert fasteners'),
   hint:t('Bolts take the shortest stocked length that reaches two pitches past the nut; blind holes take the longest screw that fits.'),fields,
   read:()=>{const plans=planFastenings(session.state.document,ids,request());return target=>applyFastenings(target,plans,{generated:host.generated,detail:detail.value as PartDetail});}});
 }
 const check=(checked:boolean)=>{const i=document.createElement('input');i.type='checkbox';i.checked=checked;return i;};
 const checkField=(text:string,input:HTMLInputElement)=>{const {label}=operationField(text,input);label.classList.add('fastening-check');return label;};
 const positive=(input:HTMLInputElement)=>{const v=Number(input.value);if(!input.value.trim()||!Number.isFinite(v)||v<0)throw new Error(t('Enter a finite number.'));return v;};
 const hand=()=>select(['right','left'] as const,v=>v==='right'?t('Right-handed'):t('Left-handed'),'right');

 /** Modelled screw thread: on a rod of its own, or in a body. */
 function openThread(){
  const fields=document.createElement('div'),kind=select(['external','internal'] as const,v=>v==='external'?t('On a rod (external)'):t('In a hole (internal)'),'external');
  const size=select([...METRIC_THREADS,'custom'] as const,v=>v==='custom'?t('Custom'):v,'M8'),pitch=document.createElement('select'),diameter=number(8,'any'),customPitch=number(1.25,'any'),length=number(20,'any'),gap=number(.1,'any'),through=check(true),turning=hand();
  const ends=select(['both','start','end','none'] as const,v=>v==='both'?t('Both ends'):v==='start'?t('At the start'):v==='end'?t('At the end'):t('None'),'both');
  gap.min='0';
  const out=placement(()=>show(),{target:false,outward:true}),into=placement(()=>show(),{target:true,onPick:point=>{const body=host.bodies()?.find(b=>b.id===point.bodyId),wall=body&&wallThickness(body,point.point,point.normal.map(v=>-v) as Vec3);if(wall){length.value=String(wall);through.checked=true;}}});
  const pitchField=operationField(t('Pitch (mm)'),pitch).label,diameterField=operationField(t('Diameter (mm)'),diameter).label,customField=operationField(t('Pitch (mm)'),customPitch).label,endsField=operationField(t('Lead-in'),ends).label,throughField=checkField(t('Through'),through);
  const fill=()=>{if(size.value!=='custom')pitch.replaceChildren(...threadPitches(size.value as MetricThread).map((p,i)=>{const o=document.createElement('option');o.value=String(p);o.textContent=i?t`${p} (fine)`:t`${p} (coarse)`;return o;}));};
  const refresh=()=>{const custom=size.value==='custom',internal=kind.value==='internal';pitchField.hidden=custom;diameterField.hidden=customField.hidden=!custom;endsField.hidden=internal;throughField.hidden=!internal;out.wrap.hidden=internal;into.wrap.hidden=!internal;};
  size.addEventListener('change',()=>{fill();refresh();});kind.addEventListener('change',refresh);fill();refresh();
  fields.append(operationField(t('Thread'),kind).label,operationField(t('Size'),size).label,diameterField,pitchField,customField,operationField(t('Length (mm)'),length).label,throughField,operationField(t('Winding'),turning).label,operationField(t('Gap for printing (mm)'),gap).label,endsField,out.wrap,into.wrap);
  function show(){
   panel.open({title:t('Screw thread'),closeLabel:t('Close screw thread'),applyLabel:t('Add thread'),hint:'',fields,
    read:()=>{
     const custom=size.value==='custom',internal=kind.value==='internal',place=internal?into:out,at=place.at(),axis=place.axis(),target=internal?into.target():undefined;
     const request={diameter:custom?positive(diameter):THREADS[size.value as MetricThread].nominal,pitch:custom?positive(customPitch):Number(pitch.value),length:positive(length),internal,left:turning.value==='left',clearance:positive(gap),ends:internal?through.checked?'both' as const:'start' as const:ends.value as 'both'|'start'|'end'|'none'};
     return into=>addThread(into,request,{at,axis},target);
    }});
  }
  show();
 }
 /** Spring: a round or flat wire wound about an axis. */
 function openCoil(){
  const fields=document.createElement('div'),shape=select(['round','flat'] as const,v=>v==='round'?t('Round'):t('Flat'),'round'),radius=number(10,'any'),end=number(10,'any'),wire=number(2,'any'),width=number(2,'any'),height=number(1,'any'),turns=number(6,'any'),pitch=number(4,'any'),turning=hand(),taper=check(false),place=placement(()=>show(),{target:false,outward:true});
  const wireField=operationField(t('Wire diameter (mm)'),wire).label,widthField=operationField(t('Wire width (mm)'),width).label,heightField=operationField(t('Wire height (mm)'),height).label,endField=operationField(t('Radius at the end (mm)'),end).label;
  const refresh=()=>{const flat=shape.value==='flat';wireField.hidden=flat;widthField.hidden=heightField.hidden=!flat;endField.hidden=!taper.checked;};
  shape.addEventListener('change',refresh);taper.addEventListener('change',refresh);refresh();
  fields.append(operationField(t('Coil radius (mm)'),radius).label,checkField(t('Tapered'),taper),endField,operationField(t('Wire'),shape).label,wireField,widthField,heightField,operationField(t('Number of turns'),turns).label,operationField(t('Pitch (mm)'),pitch).label,operationField(t('Winding'),turning).label,place.wrap);
  function show(){
   panel.open({title:t('Spring'),closeLabel:t('Close spring'),applyLabel:t('Add spring'),hint:'',fields,
    read:()=>{const at=place.at(),axis=place.axis(),request={radius:positive(radius),...(taper.checked?{endRadius:positive(end)}:{}),wire:shape.value==='round'?positive(wire):[positive(width),positive(height)] as const,turns:positive(turns),pitch:positive(pitch),left:turning.value==='left'};return into=>addCoil(into,request,{at,axis});}});
  }
  show();
 }
 return {openHole,openPart,openFasten,openThread,openCoil,selectedHoles,dispose:panel.dispose};
}
