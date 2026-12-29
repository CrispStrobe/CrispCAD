// SPDX-License-Identifier: BSD-3-Clause
// The Assembly dialog (Phase 6.4): groups and suppression, exploded views, configurations and the
// mechanism check, with a bar over the 3D view that shows an exploded view or a joint's pose on a
// slider (and plays it). The bar only moves the displayed meshes; the model stays where it is.
// Touch first: selects, number fields, sliders and 44 px buttons, so it works on an iPad without a
// keyboard. Names are edited in place (no browser prompt). Document version 51 adds linked instances
// (Groups tab) and mates between faces (Mates tab; the exact kernel names the faces).
import {overlapText} from './inspection-panels.js';
import {billOfMaterials,bomCsv,bomMarkdown,formatBom,MATE_KINDS,MateError,canOwnMateConnector,createPlanetaryDocument,diagnoseMechanism,explodeOffsets,formatJointRangeSuggestion,formatMateSolution,formatMechanismDiagnostics,formatMechanismReport,mechanismNotes,groupBodies,isMotionMateKind,listJoints,matedBodies,mateLabel,mateValue,mechanismPose,newId,planExplodedView,planMateMotion,planMechanism,resolveMateConnector,sessionMates,solveMates,t} from '@brickwright/cad-core';
import {iconButton,toolIcon} from './icons.js';
import type {AssemblyMate,CadDocument,CadSession,ExplodeBodyBounds,MateBodyFaces,MateConnector,MateFace,MateKind,MechanismReport,MechanismSettings,RigidMotion,Vec3} from '@brickwright/cad-core';
import type {FaceHit,PickableFaces} from './viewport-face-pick.js';

export interface OverlapPair {readonly a:string;readonly b:string;readonly volumeMm3:number;readonly depthMm?:number;readonly triangles?:readonly number[]}
export interface AssemblyPanelHost {
 /** Evaluated bounds of the bodies in the model now (for planning an exploded view). */
 bounds(doc:CadDocument,signal?:AbortSignal):Promise<ExplodeBodyBounds[]>;
 mechanism(doc:CadDocument,settings:MechanismSettings,signal:AbortSignal):Promise<MechanismReport>;
 /** What pairs of bodies share with the bodies moved as shown; pairs a joint connects are left out. */
 overlaps?(doc:CadDocument,motions:ReadonlyMap<string,RigidMotion>):Promise<readonly OverlapPair[]>;
 /** Mark what the pairs share in the view without turning it, coloured by depth; none clears the marks. */
 mark?(pairs:readonly OverlapPair[]):void;
 volumes?(doc:CadDocument):Promise<ReadonlyMap<string,number>>;
 save?(file:{name:string;text:string;mime:string}):Promise<void>;
 /** Moves displayed meshes (world motions per body); null shows the model as it is. */
 present(motions:ReadonlyMap<string,RigidMotion>|null):void;
 /** The named faces of bodies (exact kernel), for mates; with `mesh`, also their triangles. */
 faces?(doc:CadDocument,ids:readonly string[],signal?:AbortSignal,options?:{mesh?:boolean}):Promise<MateBodyFaces[]>;
 /** Pick faces by tapping them in the 3D view (the viewport's `pickFaces`). */
 pickFaces?(options:{bodies:readonly PickableFaces[];picked:readonly {body:string;face:number}[];pick:(hit:FaceHit)=>void;end:()=>void}):{setPicked(picks:readonly {body:string;face:number}[]):void;end():void};
}
type Tab='groups'|'explode'|'configurations'|'mates'|'connectors'|'mechanism'|'parts';
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const e=document.createElement(tag);if(className)e.className=className;if(text!==undefined)e.textContent=text;return e;};
const option=(value:string,label:string)=>{const o=el('option','',label);o.value=value;return o;};
const labelled=(text:string,input:HTMLElement)=>{const l=el('label','',text);l.append(input);return l;};
const number=(label:string,value:string)=>{const i=el('input');i.type='number';i.step='any';i.inputMode='decimal';i.value=value;i.setAttribute('aria-label',label);return i;};
const faceOption=(f:MateBodyFaces['faces'][number],i:number)=>option(f.name,`${i+1}: ${t(f.surface)} · ${+f.area.toFixed(1)} mm² · ${f.axis?'⊙':`↑ ${f.normal.map(v=>+v.toFixed(2)).join(', ')}`}`);
const edgeOption=(e:NonNullable<MateBodyFaces['edges']>[number])=>option(e.name,`${e.number}: ${t(e.curve)} · ${+e.length.toFixed(1)} mm${e.radius!==undefined?` · r ${+e.radius.toFixed(2)}`:''}`);
const button=(label:string,click:()=>void,className='')=>{const b=el('button',className,label);b.type='button';b.onclick=click;return b;};
const translationOnly=(offsets:ReadonlyMap<string,Vec3>)=>new Map([...offsets].map(([id,d])=>[id,[1,0,0,d[0],0,1,0,d[1],0,0,1,d[2]] as RigidMotion]));

export function mountAssemblyPanel(shell:HTMLElement,viewHost:HTMLElement,session:CadSession,host:AssemblyPanelHost){
 const dialog=el('dialog','export-dialog assembly-dialog');dialog.setAttribute('aria-label',t('Assembly'));
 const heading=el('h2','',t('Assembly'));
 const tabs=el('div','assembly-tabs');tabs.setAttribute('role','tablist');
 const body=el('div','assembly-body');
 const status=el('p','assembly-status');status.setAttribute('aria-live','polite');
 const close=iconButton('Close',t('Close'),()=>dialog.close(),'dialog-close');const head=el('header','dialog-head');head.append(heading,close);
 dialog.append(head,tabs,body,status);
 dialog.addEventListener('keydown',event=>event.stopPropagation());
 shell.append(dialog);
 let tab:Tab='groups',renaming:string|undefined;
 const tabButtons=new Map<Tab,HTMLButtonElement>();
 // What a tab does is the tooltip of its tab button, not a paragraph above it.
 const tabTip=(text:string)=>{const b=tabButtons.get(tab);if(b)b.title=text;};
 for(const [key,label] of [['groups','Groups'],['explode','Exploded view'],['configurations','Configurations'],['mates','Mates'],['connectors','Mate connectors'],['mechanism','Mechanism'],['parts','Parts list']] as const){
  const b=button(t(label),()=>{tab=key;render();});b.setAttribute('role','tab');b.dataset.tab=key;tabButtons.set(key,b);tabs.append(b);
 }
 const report=(message:string,error=false)=>{status.textContent=message;status.dataset.error=String(error);};
 const attempt=(fn:()=>unknown)=>{try{const result=fn();if(typeof result==='string')report(result);render();}catch(error){report(error instanceof Error?error.message:String(error),true);}};
 const doc=()=>session.state.document;
 const name=(id:string)=>doc().nodes[id]?.name??id;

 // --- The bar over the 3D view: an exploded view or a joint pose on a slider -----------------
 const bar=el('div','manufacturing-finding-bar assembly-bar');bar.hidden=true;bar.setAttribute('role','toolbar');bar.setAttribute('aria-label',t('Assembly presentation'));
 const barLabel=el('span','manufacturing-finding-text'),slider=el('input');slider.type='range';slider.min='0';slider.max='1000';slider.value='0';slider.className='assembly-slider';slider.setAttribute('aria-label',t('Explosion'));
 const play=iconButton('Simulate',t('Play'),()=>togglePlay()),back=iconButton('Objects',t('Back to assembly'),()=>{endBar();dialog.showModal();render();}),done=iconButton('Close',t('Done'),()=>endBar());
 const showPlaying=(on:boolean)=>{const label=on?t('Pause'):t('Play'),icon=toolIcon(on?'Pause':'Simulate');play.title=label;play.setAttribute('aria-label',label);if(icon)play.replaceChildren(icon);};
 const hits=iconButton('Intersect',t('Show where parts overlap'),()=>{watching=!watching;hits.setAttribute('aria-pressed',String(watching));showBar();},'assembly-hits');hits.setAttribute('aria-pressed','true');
 bar.append(barLabel,slider,hits,play,back,done);viewHost.append(bar);
 let barMode:{kind:'explode';view:string}|{kind:'pose';joint:string;range:[number,number];unit:'deg'|'mm'}|{kind:'mate';plan:ReturnType<typeof planMateMotion>;document:CadDocument}|undefined,frame=0,playing=false,started=0,watching=true,asking=false,wanted:{mode:NonNullable<typeof barMode>;document:CadDocument;motions:ReadonlyMap<string,RigidMotion>}|undefined;
 /** The parts that overlap in the pose shown, one question at a time: while the slider moves, only the newest pose is asked for. */
 async function watch(motions:ReadonlyMap<string,RigidMotion>){
  if(!barMode||!host.overlaps)return;
  wanted={mode:barMode,document:doc(),motions};if(asking)return;asking=true;
  try{
   while(wanted){
    const sample:NonNullable<typeof wanted>=wanted;
    wanted=undefined;
    try{
     const found=await host.overlaps(sample.document,sample.motions);
     if(!watching||sample.mode!==barMode||sample.document!==doc())continue;
     host.mark?.(found);bar.dataset.overlaps=String(found.length);bar.dataset.checked=wanted?'':'true';
     hits.title=found.length?found.map(pair=>overlapText(name(pair.a),name(pair.b),pair)).join('\n'):t('No bodies overlap.');
    }catch{
     if(sample.mode===barMode&&sample.document===doc()){host.mark?.([]);delete bar.dataset.overlaps;}
    }
   }
  }finally{asking=false;}
 }
 /** The bodies moved as shown, and with the switch on what overlaps there. */
 function shown(motions:ReadonlyMap<string,RigidMotion>){host.present(motions);delete bar.dataset.checked;if(watching)void watch(motions);else{wanted=undefined;host.mark?.([]);delete bar.dataset.overlaps;}}
 const sliderValue=()=>Number(slider.value)/1000;
 function showBar(){
  if(!barMode)return;
  const f=sliderValue();
  if(barMode.kind==='explode'){
   const view=doc().assembly?.views?.find(v=>v.id===(barMode as {view:string}).view);
   if(!view){endBar();return;}
   barLabel.textContent=t`${view.name}: ${Math.round(f*100)} %`;
   shown(translationOnly(explodeOffsets(doc(),view.id,f)));
  }else{
   const mode=barMode.kind==='mate'?barMode.plan:barMode;
   const value=mode.range[0]+(mode.range[1]-mode.range[0])*f;
   const valueText=mode.unit==='deg'?`${value.toFixed(1)}°`:`${value.toFixed(2)} mm`;
   try{
    if(barMode.kind==='mate')shown(barMode.plan.pose(value));
    else shown(mechanismPose(doc(),planMechanism(doc(),barMode.joint,barMode.range),value));
    barLabel.textContent=t`Joint pose: ${valueText}`;
   }catch(error){barLabel.textContent=error instanceof Error?error.message:String(error);}
  }
  slider.setAttribute('aria-valuetext',barLabel.textContent);
  bar.dataset.value=f.toFixed(3);
 }
 function togglePlay(){
  playing=!playing;showPlaying(playing);
  if(!playing){cancelAnimationFrame(frame);return;}
  if(barMode&&barMode.kind!=='explode'){
   // A joint keeps moving until it is stopped: round and round for a full turn, else there and back.
   const mode=barMode.kind==='mate'?barMode.plan:barMode;
   const round=mode.unit==='deg'&&Math.abs(mode.range[1]-mode.range[0]-360)<1e-6,since=performance.now()-sliderValue()*4000;
   const go=(now:number)=>{if(!playing)return;const f=Math.max(0,now-since)/4000%(round?1:2);slider.value=String(Math.round((f>1?2-f:f)*1000));showBar();frame=requestAnimationFrame(go);};
   frame=requestAnimationFrame(go);return;
  }
  if(sliderValue()>=1)slider.value='0';
  started=performance.now()-sliderValue()*2500;
  const step=(now:number)=>{if(!playing)return;const f=Math.min(1,(now-started)/2500);slider.value=String(Math.round(f*1000));showBar();if(f>=1){playing=false;showPlaying(false);return;}frame=requestAnimationFrame(step);};
  frame=requestAnimationFrame(step);
 }
 slider.addEventListener('input',()=>{if(playing){playing=false;cancelAnimationFrame(frame);showPlaying(false);}showBar();});
 function startBar(mode:NonNullable<typeof barMode>,value=0){dialog.close();session.select([]);barMode=mode;slider.setAttribute('aria-label',mode.kind==='explode'?t('Explosion'):t('Joint pose'));slider.value=String(Math.round(value*1000));bar.hidden=false;bar.dataset.mode=mode.kind;hits.hidden=!host.overlaps;delete bar.dataset.overlaps;showBar();}
 function endBar(){playing=false;cancelAnimationFrame(frame);showPlaying(false);barMode=undefined;bar.hidden=true;wanted=undefined;host.mark?.([]);host.present(null);}

 // --- Tabs ----------------------------------------------------------------------------------
 let mechanismReport:MechanismReport|undefined,controller:AbortController|undefined;
 function render(){
  for(const [key,b] of tabButtons){b.setAttribute('aria-selected',String(key===tab));b.classList.toggle('primary',key===tab);}
  body.replaceChildren();body.dataset.tab=tab;
  if(tab!=='groups')renaming=undefined;
  if(tab!=='connectors'){connectorBusy?.abort();connectorEdit=undefined;}
  if(tab!=='mates')motionBusy?.abort();
  if(tab==='groups')renderGroups();else if(tab==='explode')renderExplode();else if(tab==='configurations')renderConfigurations();else if(tab==='mates')renderMates();else if(tab==='connectors')renderConnectors();else if(tab==='parts')renderParts();else renderMechanism();
 }
 function renderGroups(){
  const a=doc().assembly,groups=a?.groups??[],off=new Set(a?.suppressed??[]);
  const tree=el('ul','assembly-tree');
  const bodyRow=(id:string)=>{const li=el('li','assembly-body-row');li.dataset.body=id;
   const node=doc().nodes[id],linked=node?.kind==='instance'?node.source:undefined;
   const label=button(linked?t`${name(id)} (linked to ${name(linked)})`:name(id),()=>session.select([id]),'assembly-name');if(off.has(id))label.classList.add('suppressed');
   li.append(label,button(off.has(id)?t('Unsuppress'):t('Suppress'),()=>attempt(()=>{session.setSuppressed([id],!off.has(id));return off.has(id)?t`${name(id)} is back in the model.`:t`${name(id)} is suppressed.`;})));
   if(linked){li.dataset.instance=linked;li.append(button(t('Unlink'),()=>attempt(()=>{session.unlinkInstances([id]);return t`${name(id)} is now an independent copy of ${name(linked)}.`;})));}
   return li;};
  const visit=(parent:string|undefined,into:HTMLElement)=>{
   for(const g of groups.filter(x=>x.parent===parent)){
    const li=el('li','assembly-group-row');li.dataset.group=g.id;
    const head=el('div','assembly-group-head');
    if(renaming===g.id){
     // Renamed in place: a field with Save and Cancel (Enter and Escape on a keyboard).
     const field=el('input');field.value=g.name;field.setAttribute('aria-label',t('New group name'));field.className='assembly-rename';field.enterKeyHint='done';
     const save=()=>{const value=field.value;renaming=undefined;attempt(()=>{session.renameGroup(g.id,value);return t`Renamed the group to ${value.trim()}.`;});};
     field.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();save();}else if(event.key==='Escape'){event.preventDefault();renaming=undefined;render();}});
     head.append(field,button(t('Save'),save,'primary'),button(t('Cancel'),()=>{renaming=undefined;render();}));
     queueMicrotask(()=>{field.focus();field.select();});
    }else head.append(button(`▸ ${g.name} (${groupBodies(a,g.id).length})`,()=>session.select(groupBodies(a,g.id)),'assembly-name'),
     button(t('Rename'),()=>{renaming=g.id;report('');render();}),
     button(t('Ungroup'),()=>attempt(()=>{session.ungroup(g.id);return t`Dissolved the group ${g.name}.`;})));
    const children=el('ul');visit(g.id,children);g.members.forEach(m=>children.append(bodyRow(m)));
    li.append(head,children);into.append(li);
   }
  };
  visit(undefined,tree);
  const grouped=new Set(groups.flatMap(g=>g.members));
  doc().roots.filter(id=>!grouped.has(id)).forEach(id=>tree.append(bodyRow(id)));
  const make=el('div','assembly-row'),groupName=el('input');groupName.placeholder=t('Group name');groupName.setAttribute('aria-label',t('Group name'));groupName.value=t('Group');
  make.append(groupName,button(t('Group selected bodies'),()=>attempt(()=>{const ids=session.state.selection.filter(id=>doc().roots.includes(id));if(!ids.length)throw new Error(t('Select top-level bodies to group'));session.groupBodies(groupName.value,ids);return t`Grouped ${ids.length} bodies as ${groupName.value}.`;}),'primary'));
  const link=el('div','assembly-row'),linkCount=el('input');linkCount.type='number';linkCount.min='1';linkCount.max='100';linkCount.step='1';linkCount.value='1';linkCount.inputMode='numeric';linkCount.setAttribute('aria-label',t('Linked copies'));
  link.append(linkCount,button(t('Linked copies of the selected body'),()=>void placeLinkedCopies(Number(linkCount.value)).then(text=>{report(text);render();},error=>report(error instanceof Error?error.message:String(error),true))));
  tabTip(t('Tap a group or body to select it. Suppressed bodies are left out of the model (not built, exported, simulated or drawn) until you put them back.'));body.append(tree,make,link);
 }

 /** Places `count` linked instances of the one selected top-level body beside it along X (one body
  * width and 5 mm apart), in one Undo step; resolves to the message describing what was placed. */
 async function placeLinkedCopies(count:number):Promise<string>{
  const ids=session.state.selection.filter(id=>doc().roots.includes(id));if(ids.length!==1)throw new Error(t('Select one top-level body to link'));
  if(!Number.isInteger(count)||count<1||count>100)throw new Error(t('Count must be a whole number from 1 to 100'));
  const revision=session.state.revision,box=(await host.bounds(doc())).find(b=>b.id===ids[0]);
  if(session.state.revision!==revision)throw new Error(t('The design changed before this edit could be applied.'));
  // Side by side along X, one body width (and 5 mm) apart.
  const step=box?box.bounds.max[0]-box.bounds.min[0]+5:10,from=doc().nodes[ids[0]].transform;
  const made=session.addInstances(ids[0],Array.from({length:count},(_,i)=>({position:[from.position[0]+step*(i+1),from.position[1],from.position[2]] as Vec3,rotation:[...from.rotation] as Vec3})));
  return t`Placed ${made.length} linked instances of ${name(ids[0])}: editing the part changes every instance.`;
 }
 function renderExplode(){
  const views=doc().assembly?.views??[];
  const list=el('ul','assembly-list');
  for(const v of views){const li=el('li','assembly-row');li.dataset.view=v.id;li.append(el('span','',t`${v.name} · ${v.steps.length} steps`),button(t('Show'),()=>startBar({kind:'explode',view:v.id},1),'primary'),iconButton('Delete',t('Delete'),()=>attempt(()=>{session.removeExplodedView(v.id);return t`Deleted the exploded view ${v.name}.`;})));list.append(li);}
  if(!views.length)list.append(el('li','assembly-hint',t('No exploded views yet.')));
  const form=el('div','assembly-form');
  const mode=el('select');mode.setAttribute('aria-label',t('Explode mode'));for(const [value,label] of [['axis','Along an axis'],['radial','Away from the centre']] as const){const o=el('option','',t(label));o.value=value;mode.append(o);}
  const axis=el('select');axis.setAttribute('aria-label',t('Axis'));for(const key of ['+Z','-Z','+X','-X','+Y','-Y']){const o=el('option','',key);o.value=key;axis.append(o);}
  const groups=doc().assembly?.groups??[],within=el('select');within.setAttribute('aria-label',t('Explode inside'));const top=el('option','',t('The whole design'));top.value='';within.append(top);for(const g of groups){const o=el('option','',g.name);o.value=g.id;within.append(o);}
  const spacing=el('input');spacing.type='number';spacing.min='0';spacing.step='1';spacing.inputMode='decimal';spacing.placeholder=t('auto');spacing.setAttribute('aria-label',t('Spacing (mm)'));
  const labelled=(text:string,input:HTMLElement)=>{const l=el('label','',text);l.append(input);return l;};
  const create=button(t('New exploded view'),()=>void (async()=>{
   create.disabled=true;report(t('Planning…'));
   try{
    const vectors:Record<string,Vec3>={'+Z':[0,0,1],'-Z':[0,0,-1],'+X':[1,0,0],'-X':[-1,0,0],'+Y':[0,1,0],'-Y':[0,-1,0]};
    const revision=session.state.revision,bounds=await host.bounds(doc());
    if(session.state.revision!==revision)throw new Error(t('The model changed while planning the exploded view. Run explode auto again.'));
    const view=planExplodedView(doc(),bounds,{mode:mode.value as 'axis'|'radial',axis:vectors[axis.value],...(spacing.value.trim()?{spacing:Number(spacing.value)}:{}),...(within.value?{group:within.value}:{})},newId);
    session.setExplodedView(view);
    report(t`Made the exploded view ${view.name}: ${view.steps.length} steps.`);
    startBar({kind:'explode',view:view.id},1);
   }catch(error){report(error instanceof Error?error.message:String(error),true);render();}
   finally{create.disabled=false;}
  })(),'primary');
  form.append(labelled(t('Mode'),mode),labelled(t('Axis'),axis),labelled(t('Explode inside'),within),labelled(t('Spacing (mm)'),spacing),create);
  tabTip(t('An exploded view moves groups and bodies apart for display and drawings; the model does not move. Show it to slide or play the explosion.'));body.append(list,form);
 }
 function renderConfigurations(){
  const a=doc().assembly,configs=a?.configurations??[];
  const list=el('ul','assembly-list');
  for(const c of configs){
   const li=el('li','assembly-row');li.dataset.configuration=c.name;
   const text=`${c.id===a?.active?'✓ ':''}${c.name}: ${Object.entries(c.parameters).map(([k,v])=>`${k} = ${v}`).join(', ')||t('no parameters')}${c.suppressed.length?t`; ${c.suppressed.length} suppressed`:''}`;
   li.append(el('span','',text),button(t('Use'),()=>attempt(()=>{session.useConfiguration(c.id);return t`Switched to the configuration ${c.name}.`;}),'primary'),iconButton('Delete',t('Delete'),()=>attempt(()=>{session.removeConfiguration(c.id);return t`Deleted the configuration ${c.name}.`;})));
   list.append(li);
  }
  if(!configs.length)list.append(el('li','assembly-hint',t('No configurations yet.')));
  const save=el('div','assembly-row'),configName=el('input');configName.placeholder=t('Configuration name');configName.setAttribute('aria-label',t('Configuration name'));
  save.append(configName,button(t('Save current as configuration'),()=>attempt(()=>{if(!configName.value.trim())throw new Error(t('Name the configuration (at most 160 characters)'));session.saveConfiguration(configName.value);return t`Saved the configuration ${configName.value.trim()}: the current parameters and suppressed bodies.`;}),'primary'));
  tabTip(t('A configuration keeps the values of every parameter and which bodies are suppressed. Change parameters (Parameters panel) and suppression (Groups), then save; Use switches in one Undo step.'));body.append(list,save);
 }
 let mateFaces:MateBodyFaces[]|undefined,mateBusy:AbortController|undefined;
 // Faces picked in the 3D view for the next mate (filled into the Mates tab's lists), and how to end
 // a picking session that is under way.
 let mateChoice:{a?:MateFace;b?:MateFace}={},endFacePicking:((reopen:boolean)=>void)|undefined;
 const faceLabel=(pick:MateFace)=>{const body=mateFaces?.find(b=>b.id===pick.body),i=body?.faces.findIndex(f=>f.name===pick.face)??-1;return i<0?name(pick.body):t`${name(pick.body)}, face ${i+1} (${t(body!.faces[i].surface)})`;};
 /** Close the dialog and pick a face of one body, then of another, in the 3D view. */
 function pickMateFaces(){
  const bodies=(mateFaces??[]).flatMap(b=>b.mesh?[{body:b.id,mesh:b.mesh}]:[]);
  if(!host.pickFaces||!bodies.length)throw new Error(t('These bodies could not be meshed for picking; choose their faces from the lists.'));
  const bar=el('div','edge-pick-bar face-pick-bar');bar.setAttribute('role','toolbar');bar.setAttribute('aria-label',t('Face picking'));
  const text=el('p');text.setAttribute('aria-live','polite');
  const again=button(t('Start over'),()=>{picks.length=0;refresh(t('Tap a face of the first body.'));}),cancel=button(t('Cancel'),()=>finish(true));
  bar.append(text,again,cancel);viewHost.append(bar);
  const picks:MateFace[]=[];
  const indexOf=(pick:MateFace)=>mateFaces?.find(b=>b.id===pick.body)?.faces.findIndex(f=>f.name===pick.face)??-1;
  const refresh=(message:string)=>{text.textContent=message;again.disabled=!picks.length;view?.setPicked(picks.map(p=>({body:p.body,face:indexOf(p)})));};
  let view:ReturnType<NonNullable<AssemblyPanelHost['pickFaces']>>|undefined;
  const finish=(reopen:boolean)=>{
   if(endFacePicking!==finish)return;
   endFacePicking=undefined;view?.end();bar.remove();
   if(reopen){dialog.showModal();render();}
  };
  endFacePicking=finish;dialog.close();
  try{
   view=host.pickFaces({bodies,picked:[],end:()=>finish(true),pick:hit=>{
    const face=mateFaces?.find(b=>b.id===hit.body)?.faces[hit.face];
    if(!face){refresh(t('That face has no stable name (a rounded edge, say), so a mate cannot use it. Tap another face.'));return;}
    const pick={body:hit.body,face:face.name};
    // A second tap on the first body changes its face.
    if(picks.length===1&&picks[0].body===pick.body)picks[0]=pick;else picks.push(pick);
    if(picks.length<2){refresh(t`First: ${faceLabel(picks[0])}. Now tap a face of another body.`);return;}
    mateChoice={a:picks[0],b:picks[1]};
    finish(true);
    report(t`Picked ${faceLabel(picks[0])} and ${faceLabel(picks[1])}. Choose the kind of mate and add it.`);
   }});
  }catch(error){finish(true);throw error;}
  refresh(t('Tap a face of the first body.'));
 }
 let connectorEdit:string|undefined,connectorBusy:AbortController|undefined;
 function renderConnectors(){
  const model=doc(),connectors=model.assembly?.connectors??[];
  const list=el('ul','assembly-list');
  for(const connector of connectors){
   const li=el('li','assembly-row');li.dataset.connector=connector.id;
   const remove=iconButton('Delete',t('Delete'),()=>attempt(()=>{
    session.setMateConnectors('Delete mate connector',connectors.filter(c=>c.id!==connector.id));
    if(connectorEdit===connector.id)connectorEdit=undefined;
    return t`Deleted mate connector ${connector.name}.`;
   }));
   if(model.assembly?.mates?.some(m=>[m.a,m.b].some(side=>'connector' in side&&side.connector===connector.id))){
    remove.disabled=true;remove.title=t('Remove the mates that use this connector first.');
   }
   li.append(el('span','',`${connector.name} · ${name(connector.body)}`),button(t('Edit'),()=>{connectorEdit=connector.id;report('');render();}),remove);
   list.append(li);
  }
  if(!connectors.length)list.append(el('li','assembly-hint',t('No mate connectors yet.')));
  body.append(list);
  if(!host.faces){body.append(el('p','assembly-hint',t('Mates need the exact kernel, which this host does not provide.')));return;}
  tabTip(t('Define reusable frames on exact faces or edges, including round faces and circular rims.'));
  const edit=connectors.find(c=>c.id===connectorEdit),form=el('div','assembly-form');
  const label=t('Connector name'),field=el('input');field.value=edit?.name??'';field.setAttribute('aria-label',label);
  const component=el('select'),componentLabel=t('Connector body');component.setAttribute('aria-label',componentLabel);
  const roots=model.roots.filter(id=>canOwnMateConnector(model,id));
  component.append(...roots.map(id=>option(id,name(id))));
  component.value=edit?.body??session.state.selection.find(id=>roots.includes(id))??roots[0]??'';
  component.disabled=!!edit;
  const type=el('select'),typeLabel=t('Anchor type');
  type.setAttribute('aria-label',typeLabel);type.append(option('face',t('Face')),option('edge',t('Edge')));
  type.value=edit&&'edge' in edit.anchor?'edge':'face';
  const anchor=el('select'),anchorLabel=t('Exact anchor');anchor.setAttribute('aria-label',anchorLabel);anchor.disabled=true;
  const offsets=[t('Offset X (mm)'),t('Offset Y (mm)'),t('Offset Z (mm)')];
  const rotations=[t('Rotation X (°)'),t('Rotation Y (°)'),t('Rotation Z (°)')];
  const numbers=(labels:string[],values:Vec3=[0,0,0])=>labels.map((text,i)=>number(text,String(values[i])));
  const offset=numbers(offsets,edit?.offset),rotation=numbers(rotations,edit?.rotation);
  let faces:MateBodyFaces[]|undefined;
  const fill=()=>{
   const geometry=faces?.find(b=>b.id===component.value),edges=type.value==='edge';
   const supported=geometry?.faces.flatMap((f,i)=>f.surface==='plane'||(f.surface==='cylinder'||f.surface==='cone')&&f.axis?[faceOption(f,i)]:[])??[];
   anchor.replaceChildren(...(edges?(geometry?.edges??[]).map(edgeOption):supported));
   const saved=edit&&edit.body===component.value?edit.anchor:undefined;
   if(saved&&anchor.options.length){
    const ref=edges&&'edge' in saved?saved.edge:!edges&&'face' in saved?saved.face:undefined;
    if(ref)anchor.value=ref;
   }
   anchor.disabled=!anchor.options.length;save.disabled=!anchor.options.length;
  };
  const load=button(t('Load anchors'),()=>void readAnchors());
  async function readAnchors(){
   connectorBusy?.abort();const request=new AbortController();connectorBusy=request;
   faces=undefined;fill();
   const id=component.value;if(!id)return;
   load.disabled=true;report(t('Reading anchors from the exact kernel…'));
   try{
    const found=await host.faces!(model,[id],request.signal);
    if(request.signal.aborted||!form.isConnected||model!==doc()||component.value!==id)return;
    faces=found;fill();
    report(anchor.options.length?'':t('No named anchors of this type were found.'));
   }catch(error){if(!request.signal.aborted&&form.isConnected)report(error instanceof Error?error.message:String(error),true);}
   finally{if(!request.signal.aborted)load.disabled=false;}
  }
  component.onchange=()=>{faces=undefined;fill();report('');};type.onchange=fill;
  const save=button(edit?t('Save'):t('Add mate connector'),()=>attempt(()=>{
   if(model!==doc()||!faces||!anchor.value)throw new Error(t('Choose an exact anchor.'));
   const read=(inputs:HTMLInputElement[]):Vec3=>{
    const values=inputs.map(i=>i.valueAsNumber);
    if(values.some(v=>!Number.isFinite(v)))throw new Error(t('Enter finite offset and rotation values.'));
    return values as Vec3;
   };
   const value:MateConnector={id:edit?.id??newId(),name:field.value.trim(),body:component.value,anchor:type.value==='edge'?{edge:anchor.value}:{face:anchor.value},offset:read(offset),rotation:read(rotation)};
   if(!value.name)throw new Error(t('Enter a connector name.'));
   resolveMateConnector(model,value,faces);
   session.setMateConnectors(edit?'Edit mate connector':'Add mate connector',edit?connectors.map(c=>c.id===edit.id?value:c):[...connectors,value]);
   connectorEdit=undefined;
   return t`Saved mate connector ${value.name}.`;
  }),'primary');
  save.disabled=true;load.disabled=!component.value;
  form.append(labelled(label,field),labelled(componentLabel,component),labelled(typeLabel,type),load,labelled(anchorLabel,anchor),...offset.map((input,i)=>labelled(offsets[i],input)),...rotation.map((input,i)=>labelled(rotations[i],input)),save);
  if(edit)form.append(button(t('Cancel'),()=>{connectorEdit=undefined;report('');render();}));
  body.append(form);
  if(edit)queueMicrotask(()=>{if(form.isConnected)void readAnchors();});
 }
 let motionBusy:AbortController|undefined;
 async function previewMate(mate:AssemblyMate){
  if(!host.faces)return;
  motionBusy?.abort();
  const request=new AbortController(),model=doc();
  motionBusy=request;report(t('Reading anchors from the exact kernel…'));
  try{
   const faces=await host.faces(model,matedBodies(model.assembly?.mates??[]),request.signal);
   if(request.signal.aborted||!dialog.open||tab!=='mates')return;
   if(model!==doc())throw new Error(t('The design changed before this edit could be applied.'));
   const plan=planMateMotion(model,mate.id,faces),span=plan.range[1]-plan.range[0];
   report('');startBar({kind:'mate',plan,document:model},span?(plan.value-plan.range[0])/span:0);
  }catch(error){if(!request.signal.aborted&&dialog.open&&tab==='mates')report(error instanceof Error?error.message:String(error),true);}
 }
 function renderMates(){
  const d=doc(),mates=d.assembly?.mates??[];
  const list=el('ul','assembly-list');
  const sideName=(side:AssemblyMate['a'])=>'connector' in side?(d.assembly?.connectors?.find(c=>c.id===side.connector)?.name??name(side.body)):name(side.body);
  mates.forEach(m=>{const li=el('li','assembly-row');li.dataset.mate=m.id;
   li.append(el('span','',`${mateLabel(mates,m)}${mateValue(m)?` ${mateValue(m)}`:''}${m.aligned?t(' (aligned)'):''}: ${sideName(m.a)} – ${sideName(m.b)}${m.plane?t` about ${name(m.plane.body)}`:''}`),iconButton('Delete',t('Delete'),()=>attempt(()=>{session.setMates('Delete mate',mates.filter(x=>x!==m));return t`Deleted ${mateLabel(mates,m)}; the bodies stay where they are.`;})));
   if(isMotionMateKind(m.kind)&&host.faces)li.insertBefore(button(t('Move on a slider'),()=>void previewMate(m)),li.lastChild);
   list.append(li);});
  if(!mates.length)list.append(el('li','assembly-hint',t('No mates yet.')));
  if(!host.faces){body.append(list,el('p','assembly-hint',t('Mates need the exact kernel, which this host does not provide.')));return;}
  const roots=d.roots.filter(id=>!d.nodes[id].reference&&d.nodes[id].role!=='hole');
  const kind=el('select');kind.setAttribute('aria-label',t('Mate'));for(const k of MATE_KINDS){const o=el('option','',t(k));o.value=k;kind.append(o);}
  const distance=number(t('Distance (mm)'),'0'),angle=number(t('Angle (°)'),'90'),least=number(t('Least'),'0'),greatest=number(t('Greatest'),'10');
  const aligned=el('input');aligned.type='checkbox';aligned.setAttribute('aria-label',t('Aligned'));
  const limited=el('input');limited.type='checkbox';limited.setAttribute('aria-label',t('Limit'));
  const edges=()=>kind.value==='edge-coincident';
  const sides=(['a','b','plane'] as const).map(side=>{
   const bodyLabel=side==='a'?t('First body'):side==='b'?t('Second body'):t('Mirror plane body');
   const bodySelect=el('select');bodySelect.setAttribute('aria-label',bodyLabel);bodySelect.dataset.side=side;
   for(const id of roots){const o=el('option','',name(id));o.value=id;bodySelect.append(o);}
   const selected=session.state.selection.filter(id=>roots.includes(id));
   const chosen=side==='plane'?undefined:mateChoice[side];
   bodySelect.value=chosen?.body??(side==='a'?selected[0]:side==='b'?selected[1]:selected[2])??roots[side==='a'?0:side==='b'?Math.min(1,roots.length-1):Math.min(2,roots.length-1)]??'';
   const faceSelect=el('select');faceSelect.dataset.side=side;
   const bodyField=labelled(bodyLabel,bodySelect),faceText=document.createTextNode(''),faceField=el('label');faceField.append(faceText,faceSelect);
   const connectorLabel=side==='a'?t('First connector'):t('Second connector');
   const connectorSelect=el('select');connectorSelect.setAttribute('aria-label',connectorLabel);
   const connectorField=labelled(connectorLabel,connectorSelect);
   const fill=()=>{
    const onEdges=edges()&&side!=='plane',label=side==='plane'?t('Mirror plane face'):onEdges?(side==='a'?t('First edge'):t('Second edge')):(side==='a'?t('First face'):t('Second face'));
    faceSelect.setAttribute('aria-label',label);faceText.textContent=label;
    const geometry=mateFaces?.find(b=>b.id===bodySelect.value);
    faceSelect.replaceChildren(...(onEdges?(geometry?.edges??[]).map(edgeOption):(geometry?.faces??[]).map(faceOption)));
    faceSelect.disabled=!faceSelect.options.length;
    if(!onEdges&&chosen?.body===bodySelect.value&&geometry?.faces.some(f=>f.name===chosen.face))faceSelect.value=chosen.face;
    const current=connectorSelect.value;
    connectorSelect.replaceChildren(...(d.assembly?.connectors??[]).filter(c=>c.body===bodySelect.value).map(c=>option(c.id,c.name)));
    if(Array.from(connectorSelect.options).some(o=>o.value===current))connectorSelect.value=current;
    connectorSelect.disabled=!connectorSelect.options.length;
   };
   bodySelect.onchange=fill;fill();
   return {bodySelect,faceSelect,connectorSelect,fill,bodyField,faceField,connectorField};
  });
  // Show what the chosen kind needs: a distance or an angle (or a limit), the mirror plane, Aligned.
  const fields={distance:labelled(t('Distance (mm)'),distance),angle:labelled(t('Angle (°)'),angle),limit:labelled(t('Limit'),limited),least:labelled(t('Least'),least),greatest:labelled(t('Greatest'),greatest),aligned:labelled(t('Aligned'),aligned)};
  const shown=()=>{
   const k=kind.value as MateKind,motion=isMotionMateKind(k),valued=k==='distance'||k==='angle',range=motion||valued&&limited.checked;
   fields.distance.hidden=k!=='distance'||range;fields.angle.hidden=k!=='angle'||range;fields.limit.hidden=!valued;
   fields.least.hidden=fields.greatest.hidden=!range;fields.aligned.hidden=!(k==='coincident'||k==='distance');
   const leastLabel=k==='revolute'?t('Least (°)'):k==='slider'?t('Least (mm)'):t('Least');
   const greatestLabel=k==='revolute'?t('Greatest (°)'):k==='slider'?t('Greatest (mm)'):t('Greatest');
   fields.least.firstChild!.textContent=leastLabel;fields.greatest.firstChild!.textContent=greatestLabel;
   least.setAttribute('aria-label',leastLabel);greatest.setAttribute('aria-label',greatestLabel);
   for(const [index,s] of sides.entries()){
    const plane=index===2;
    s.bodyField.hidden=plane&&k!=='symmetric';
    s.faceField.hidden=motion||plane&&k!=='symmetric';
    s.connectorField.hidden=!motion||plane;
    s.fill();
   }
   load.hidden=motion;inView.hidden=motion||!host.pickFaces;
   manage.hidden=!motion;
  };
  kind.onchange=limited.onchange=shown;
  const load=button(t('Load faces'),()=>void (async()=>{
   mateBusy?.abort();mateBusy=new AbortController();load.disabled=true;report(t('Reading faces from the exact kernel…'));
   try{mateFaces=await host.faces!(doc(),roots.slice(0,64),mateBusy.signal);for(const s of sides)s.fill();report(t`${mateFaces.length} bodies: choose a face of each.`);}
   catch(error){report(error instanceof Error?error.message:String(error),true);}
   finally{load.disabled=false;}
  })());
  const inView=button(t('Pick faces in the view'),()=>void (async()=>{
   mateBusy?.abort();mateBusy=new AbortController();inView.disabled=load.disabled=true;report(t('Reading faces from the exact kernel…'));
   try{
    if(!mateFaces?.some(b=>b.mesh))mateFaces=await host.faces!(doc(),roots.slice(0,64),mateBusy.signal,{mesh:true});
    report('');pickMateFaces();
   }catch(error){report(error instanceof Error?error.message:String(error),true);}
   finally{inView.disabled=load.disabled=false;}
  })());
  const manage=button(t('Manage connectors'),()=>{tab='connectors';report('');render();});
  const solveWith=async(given:AssemblyMate[],title:string)=>{
   const revision=session.state.revision,known=await sessionMates(session,(document,ids)=>host.faces!(document,ids,mateBusy?.signal)),next=given.map(mate=>known.find(m=>m.id===mate.id)??mate),bodies=matedBodies(next);
   const faces=await host.faces!(doc(),bodies,mateBusy?.signal);
   if(session.state.revision!==revision)throw new Error(t('The design changed before this edit could be applied.'));
   const solution=solveMates(doc(),next,faces);
   session.setMates(title,next,solution.placements);
   return formatMateSolution(doc(),next,solution);
  };
  const add=button(t('Add mate'),()=>void (async()=>{
   add.disabled=true;
   try{
    const [a,b,plane]=sides,k=kind.value as MateKind,motion=isMotionMateKind(k);
    if(!motion&&!mateFaces)throw new Error(t('Load the faces first.'));
    if(a.bodySelect.value===b.bodySelect.value)throw new Error(t('a mate joins two different bodies'));
    if(motion){
     if(!a.connectorSelect.value||!b.connectorSelect.value)throw new Error(t('Choose a connector on each body.'));
     if(!Number.isFinite(least.valueAsNumber)||!Number.isFinite(greatest.valueAsNumber))throw new Error(t('Enter both motion limits.'));
    }else if(!a.faceSelect.value||!b.faceSelect.value||k==='symmetric'&&!plane.faceSelect.value){
     throw new Error(k==='edge-coincident'?t('Choose an edge of each body.'):t('Choose a face of each body.'));
    }
    const side=(s:typeof a)=>motion?{body:s.bodySelect.value,connector:s.connectorSelect.value}:k==='edge-coincident'?{body:s.bodySelect.value,edge:s.faceSelect.value}:{body:s.bodySelect.value,face:s.faceSelect.value};
    const range=motion||(k==='distance'||k==='angle')&&limited.checked;
    const value:{min?:number;max?:number;distance?:number;angle?:number}=range?{min:Number(least.value)||0,max:Number(greatest.value)||0}:k==='distance'?{distance:Number(distance.value)||0}:k==='angle'?{angle:Number(angle.value)}:{};
    if(k==='angle'&&!range&&!(value.angle!>0&&value.angle!<180))throw new Error(t('only an angle mate has an angle (more than 0° and less than 180°)'));
    if(range&&!(value.min!<=value.max!&&(k!=='angle'||value.min!>=0&&value.max!<=180)))throw new Error(t('a limit has a least and a greatest value, the least first (angles from 0° to 180°)'));
    const mate:AssemblyMate={id:newId(),kind:k,a:side(a),b:side(b),...(k==='symmetric'?{plane:{body:plane.bodySelect.value,face:plane.faceSelect.value}}:{}),...value,...(aligned.checked&&(k==='coincident'||k==='distance')?{aligned:true as const}:{})};
    report(t('Solving…'));report(await solveWith([...(doc().assembly?.mates??[]),mate],'Add mate'));mateFaces=undefined;mateChoice={};render();
   }catch(error){report(error instanceof MateError||error instanceof Error?error.message:String(error),true);}
   finally{add.disabled=false;}
  })(),'primary');
  const solve=button(t('Solve mates'),()=>void (async()=>{
   try{if(!mates.length)throw new Error(t('No mates to solve.'));report(t('Solving…'));report(await solveWith([...mates],'Solve mates'));render();}
   catch(error){report(error instanceof Error?error.message:String(error),true);}
  })());
  const form=el('div','assembly-form');
  // The body the mates keep in place (document version 53); automatic: the first body of the first mate.
  const ground=el('select');ground.setAttribute('aria-label',t('Stays in place'));
  const automatic=el('option','',t('First body of the first mate'));automatic.value='';ground.append(automatic);
  for(const id of roots){const o=el('option','',name(id));o.value=id;ground.append(o);}
  ground.value=d.assembly?.grounded?.[0]??'';
  ground.onchange=()=>attempt(()=>{session.setGroundedBodies(ground.value?[ground.value]:[]);return ground.value?t`${name(ground.value)} stays in place when mates are solved.`:t('The first body of the first mate stays in place when mates are solved.');});
  form.append(labelled(t('Mate'),kind),...sides.flatMap(s=>[s.bodyField,s.faceField,s.connectorField]),fields.distance,fields.angle,fields.limit,fields.least,fields.greatest,fields.aligned,inView,load,manage,add,solve,labelled(t('Stays in place'),ground));
  shown();
  tabTip(t('A mate places the second body against the first: coincident, a distance or an angle between two flat faces, concentric between two round ones, tangent between a flat and a round face, edge-coincident between two straight or two round edges, symmetric about a third flat face. Distances and angles can be a limit instead. The body chosen under Stays in place (or else the first body of the first mate) does not move; mates that cannot all hold are refused, and nothing moves.'));body.append(list,form);
 }
 function renderMechanism(){
  const joints=doc().joints??[];
  if(!joints.length){body.append(Object.assign(el('p','assembly-hint',t('No joints yet.')),{title:t('The design has no joints. Add hinges or sliders in the simulation workbench, or insert a planetary gear set.')}),button(t('Insert planetary gear set'),()=>attempt(()=>{session.insert(createPlanetaryDocument(),[0,0,0],{label:'Insert planetary gear set'});return t('Inserted a planetary gear set.');}),'primary'));return;}
  const pick=el('select');pick.setAttribute('aria-label',t('Joint'));
  listJoints(doc()).split('\n').forEach((line,i)=>{const o=el('option','',line.replace(/\s+\S+$/,''));o.value=joints[i].id;pick.append(o);});
  const steps=el('input');steps.type='number';steps.min='1';steps.max='720';steps.step='1';steps.value='36';steps.inputMode='numeric';steps.setAttribute('aria-label',t('Steps'));
  const clearance=el('input');clearance.type='number';clearance.min='0';clearance.step='0.1';clearance.inputMode='decimal';clearance.placeholder=t('none');clearance.setAttribute('aria-label',t('Clearance (mm)'));
  const from=el('input'),to=el('input');for(const input of [from,to]){input.type='number';input.step='any';input.inputMode='decimal';input.placeholder=t('limit');}
  from.setAttribute('aria-label',t('From'));to.setAttribute('aria-label',t('To'));
  const labelled=(text:string,input:HTMLElement)=>{const l=el('label','',text);l.append(input);return l;};
  const results=el('div','assembly-results');results.setAttribute('aria-live','polite');
  const settings=():MechanismSettings=>({joint:pick.value,steps:Number(steps.value)||36,...(clearance.value.trim()?{clearanceMm:Number(clearance.value)}:{}),...(from.value.trim()&&to.value.trim()?{range:[Number(from.value),Number(to.value)] as [number,number]}:{})});
  const showResults=(r:MechanismReport)=>{
   results.replaceChildren();
   const text=formatMechanismReport(r).split('\n');
   results.append(el('p','',text[0]));
   if(r.clear)results.append(el('p','assembly-pass',t('No collisions at any sampled pose.')));
   const items=el('ul','manufacturing-findings');
   for(const c of r.collisions){const item=el('li'),open=button(t`${c.aName} and ${c.bName}: ${r.unit==='deg'?`${+c.firstAt.toFixed(2)}° – ${+c.lastAt.toFixed(2)}°`:`${+c.firstAt.toFixed(3)} – ${+c.lastAt.toFixed(3)} mm`}, ${+c.maxVolumeMm3.toFixed(3)} mm³`,()=>{const span=r.range[1]-r.range[0];startBar({kind:'pose',joint:r.joint,range:r.range,unit:r.unit},span?(c.firstAt-r.range[0])/span:0);},'manufacturing-finding');open.title=t('Show this pose in the 3D view');item.append(open);items.append(item);}
   for(const n of r.near)items.append(el('li','',t`Closer than the clearance: ${n.aName} and ${n.bName}, ${+n.gapMm.toFixed(3)} mm`));
   results.append(items);
   if(r.suggestedRange&&!r.clear){
    results.append(el('p','manufacturing-note mechanism-range',formatJointRangeSuggestion(r.suggestedRange)));
    const safe=r.suggestedRange.safeRange;
    if(!r.suggestedRange.collidesAtRest&&safe&&safe[0]<safe[1]){
     const applySafe=button(t('Apply safe limits'),()=>attempt(()=>{
      const limits:[number,number]=r.unit==='deg'?[safe[0]*Math.PI/180,safe[1]*Math.PI/180]:[safe[0],safe[1]];
      session.updateJoint(r.joint,{limits});
      return t('Applied as joint limits.');
     }),'assembly-apply-range');
     results.append(applySafe);
    }
   }
   for(const note of mechanismNotes(r))results.append(el('p','manufacturing-note mechanism-note',note));
   results.append(el('p','manufacturing-note',text.at(-1)!));
  };
  const run=button(t('Check mechanism'),()=>void (async()=>{
   controller?.abort();controller=new AbortController();run.disabled=true;results.replaceChildren(el('p','',t('Sweeping the joint…')));
   try{mechanismReport=await host.mechanism(doc(),settings(),controller.signal);showResults(mechanismReport);report('');}
   catch(error){results.replaceChildren(el('p','manufacturing-error',error instanceof Error?error.message:String(error)));}
   finally{run.disabled=false;}
  })(),'primary');
  const pose=button(t('Move on a slider'),()=>{try{const s=settings(),plan=planMechanism(doc(),s.joint,s.range);startBar({kind:'pose',joint:s.joint,range:plan.range,unit:plan.unit},0);}catch(error){report(error instanceof Error?error.message:String(error),true);}});
  const diagnose=button(t('Diagnose DOF'),()=>{
   const diag=diagnoseMechanism(doc());
   results.replaceChildren(...formatMechanismDiagnostics(diag).split('\n').map(line=>el('p','manufacturing-note',line)));
   report('');
  });
  const form=el('div','assembly-form');
  form.append(labelled(t('Joint'),pick),labelled(t('From'),from),labelled(t('To'),to),labelled(t('Steps'),steps),labelled(t('Clearance (mm)'),clearance),run,pose,diagnose);
  tabTip(t('Sweeps the joint (and the gears it drives through gear meshes) through its limits, or a full turn, and measures every pair of bodies at each pose. Pairs a joint connects are not checked against each other. Reads the model; changes nothing.'));body.append(form,results);
  if(mechanismReport&&joints.some(j=>j.id===mechanismReport!.joint)){pick.value=mechanismReport.joint;showResults(mechanismReport);}
 }

 let partsRun=0;
 function renderParts(){
  const run=++partsRun,model=doc();tabTip(t('Every part once, with its quantity, material and mass. Linked copies and equal standard parts share a row.'));
  if(!host.volumes)return;body.append(el('p','',t('Measuring…')));
  void host.volumes(model).then(volumes=>{
   if(run!==partsRun||tab!=='parts')return;const list=billOfMaterials(model,volumes);
   if(!list.rows.length){body.replaceChildren(el('p','assembly-hint',formatBom(list)));return;}
   const table=el('table','inspection-table parts-table'),head=el('tr'),fixed=(value:number)=>String(+value.toFixed(2));
   for(const title of [t('No.'),t('Quantity'),t('Name'),t('Material'),t('Mass (g)'),t('Total mass (g)')])head.append(el('th','',title));table.append(head);
   for(const row of list.rows){const line=el('tr');for(const value of [row.item,row.quantity,row.name,row.materialName,fixed(row.massG),fixed(row.totalMassG)])line.append(el('td','',String(value)));if(row.group)line.title=row.group.join(' / ');table.append(line);}
   const total=el('p','inspection-total',t`Total: ${list.totalQuantity} parts, ${fixed(list.totalMassG)} g.`),actions=el('div','parts-actions');
   if(host.save)for(const [label,ending,mime,text] of [['CSV','csv','text/csv',bomCsv],['Markdown','md','text/markdown',bomMarkdown]] as const)actions.append(button(label,()=>void host.save!({name:`parts.${ending}`,mime,text:text(list)}).then(()=>report(t('Saved.')),error=>report(error instanceof Error?error.message:String(error),true))));
   const scroll=el('div','parts-scroll');scroll.append(table);body.replaceChildren(scroll,total,actions);
  }).catch(error=>{if(run===partsRun&&tab==='parts')body.replaceChildren(el('p','manufacturing-error',error instanceof Error?error.message:String(error)));});
 }

 const unsubscribe=session.subscribe(()=>{
  if(dialog.open)render();
  if(barMode?.kind==='mate'){if(barMode.document!==doc())endBar();}
  else if(barMode)showBar();
 });
 return {
  placeLinkedCopies,
  open(which:Tab='groups'){endFacePicking?.(false);motionBusy?.abort();endBar();tab=which;report('');render();dialog.showModal();},
  showExploded(viewId?:string){const views=doc().assembly?.views??[];const view=views.find(v=>v.id===viewId)??views[0];if(!view){this.open('explode');return;}startBar({kind:'explode',view:view.id},1);},
  get presenting(){return !!barMode;},
  dispose(){endFacePicking?.(false);connectorBusy?.abort();motionBusy?.abort();unsubscribe();endBar();controller?.abort();dialog.remove();bar.remove();},
 };
}
