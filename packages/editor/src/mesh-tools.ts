// SPDX-License-Identifier: BSD-3-Clause
// Meshes from files in the editor (P27): an inline section in the Properties panel for a selected mesh body
// says what it is (a closed solid, or a reference that is not printed because it is open) and offers Repair
// mesh and Put a face down without floating over the 3D viewport. Repair mesh shows what the repair would
// change, in a side panel beside the model with the repaired mesh as a preview and the old open edges in red;
// Apply runs the `repair` command (the same as the terminal, MCP and the CLI), one Undo step.
import {isClosedMesh,describeRepairChange,describeRepairRefusal,localToWorldPoint,runRepairCommand,t} from '@brickwright/cad-core';
import type {CadSession,MeshRepairHost,MeshRepairResult,MeshRepairChange,MeshRepairChangeKind,MeshRepairMark,MeshRepairStats,MeshRepairMode,SolidNode,Vec3} from '@brickwright/cad-core';
import {deviationPreview} from './repair-deviation.js';
import {toolIcon} from './icons.js';
import type {PartView} from './part-selection.js';
import type {ToolPreview} from './tool-preview.js';

type MeshNode=Extract<SolidNode,{kind:'mesh'}>;
/** The one selected top-level mesh body, if that is what is selected. */
export function selectedMesh(session:CadSession):MeshNode|undefined{
 const {document:doc,selection}=session.state;
 if(selection.length!==1||!doc.roots.includes(selection[0]))return undefined;
 const node=doc.nodes[selection[0]];return node?.kind==='mesh'?node:undefined;
}
/** Edges used by one triangle only (corners joined where they are equal), as lines in world millimetres. */
export function openEdgeLines(node:MeshNode,limit=4000):Vec3[][]{
 const P=node.positions,I=node.indices,ids=new Map<string,number>(),points:Vec3[]=[];
 const id=(i:number)=>{const key=`${P[i*3]},${P[i*3+1]},${P[i*3+2]}`;let k=ids.get(key);if(k===undefined){k=points.length;ids.set(key,k);points.push([P[i*3],P[i*3+1],P[i*3+2]]);}return k;};
 const uses=new Map<string,[number,number,number]>();
 for(let i=0;i<I.length;i+=3){const v=[id(I[i]),id(I[i+1]),id(I[i+2])];for(let k=0;k<3;k++){const a=v[k],b=v[(k+1)%3],key=a<b?`${a},${b}`:`${b},${a}`,u=uses.get(key);if(u)u[2]++;else uses.set(key,[a,b,1]);}}
 const lines:Vec3[][]=[];
 for(const [a,b,n] of uses.values()){if(n!==1)continue;lines.push([localToWorldPoint(points[a],node.transform),localToWorldPoint(points[b],node.transform)]);if(lines.length>=limit)break;}
 return lines;
}
const countOpen=(node:MeshNode)=>openEdgeLines(node,100000).length;

export interface MeshBarOptions {
 readonly session:CadSession;readonly view:PartView;
 /** Whether the bar may show now (no tool runs, the Select tool is on). */
 available():boolean;
 repair(id:string):void;
 /** Put a face down (P29); absent: not offered. */
 layFlat?(id:string):void;
}
export function mountMeshBar(parent:HTMLElement,options:MeshBarOptions){
 const {session}=options;
 const bar=document.createElement('div');bar.className='mesh-bar';bar.hidden=true;bar.setAttribute('role','toolbar');bar.setAttribute('aria-label',t('Mesh'));
 const text=document.createElement('p');text.setAttribute('aria-live','polite');
 const tools=document.createElement('div');tools.className='mesh-bar-tools';bar.append(text,tools);parent.append(bar);
 const button=(label:string,hint:string,icon:string,run:(id:string)=>void)=>{
  const b=document.createElement('button'),i=toolIcon(icon),span=document.createElement('span');b.type='button';b.title=hint;span.textContent=label;if(i)b.append(i);b.append(span);
  b.onclick=()=>{const node=selectedMesh(session);if(!node)return;bar.hidden=true;run(node.id);};tools.append(b);return b;
 };
 button(t('Repair mesh'),t('Close openings, turn faces the right way, remove doubled and empty triangles; lists every change'),'Repair mesh',id=>options.repair(id));
 if(options.layFlat)button(t('Put a face down'),t('Tap the face that should lie on the bed'),'Lay flat',id=>options.layFlat!(id));
 bar.addEventListener('keydown',event=>{
  if(event.key!=='ArrowRight'&&event.key!=='ArrowLeft')return;
  const all=[...bar.querySelectorAll<HTMLButtonElement>('button')],at=all.indexOf(event.target as HTMLButtonElement);
  if(at>=0){event.preventDefault();event.stopPropagation();all[(at+(event.key==='ArrowRight'?1:all.length-1))%all.length].focus();}
 });
 let shown:MeshNode|undefined,openCount=new WeakMap<MeshNode,number>();
 function update(){
  shown=options.available()&&!parent.closest('.main,[data-tool]')?.matches('[data-tool]')?selectedMesh(session):undefined;
  
  // A clean solid has nothing to repair; its actions are in the bar in the view.
  if(shown&&!shown.reference&&isClosedMesh(shown.positions,shown.indices))shown=undefined;
  bar.hidden=!shown;if(!shown)return;
  const triangles=shown.indices.length/3;
  if(shown.reference){let open=openCount.get(shown);if(open===undefined){open=countOpen(shown);openCount.set(shown,open);}
   text.textContent=open?t`Mesh from a file, ${open} open edges: not a closed solid, so it is shown and not printed.`:t`Mesh from a file, ${triangles} triangles: shown as a reference, not printed.`;}
  else text.textContent=t`Mesh from a file, ${triangles} triangles.`;
 }
 const unsubscribe=session.subscribe(()=>update());
 update();
 return {element:bar,update,dispose(){unsubscribe();bar.remove();}};
}

export interface RepairPanelOptions {
 readonly session:CadSession;readonly main:HTMLElement;readonly canvas:HTMLElement;
 readonly host:()=>MeshRepairHost;
 preview(shape:ToolPreview|undefined,instead?:string):void;
 scaleAt(point:Vec3):number;
 focus(points:readonly Vec3[]):()=>void;
 done():void;
}
/** Repair mesh, beside the model: what would change, the repaired mesh as a preview, Apply or Cancel. */
export function mountRepairPanel(options:RepairPanelOptions){
 const {session,main}=options;let close:(()=>void)|undefined;
 const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text='')=>{const e=document.createElement(tag);e.className=className;e.textContent=text;return e;};
 function open(id:string){
  close?.();
  const doc=session.state.document,revision=session.state.revision,node=doc.nodes[id];
  if(node?.kind!=='mesh')throw new Error(t`${node?.name??id} is not a mesh: repair works on imported meshes (STL, OBJ, PLY, 3MF).`);
  const {positions,indices}=node;
  let ended=false,busy=false,result:MeshRepairResult|undefined;const controller=new AbortController();
  const panel=el('aside','tool-panel repair-panel');panel.setAttribute('role','region');panel.setAttribute('aria-label',t('Repair mesh'));panel.dataset.phase='working';
  const header=el('div','tool-panel-header'),icon=toolIcon('Repair mesh');if(icon)header.append(icon);const title=el('h2','',t('Repair mesh'));title.title=t('Mesh repair: holes, flipped normals, duplicates, degenerate triangles, self-intersections');header.append(title);
  const name=el('p','repair-body',node.name);
  const state=el('p','tool-panel-state');state.setAttribute('role','status');state.append(el('span'));
  const before=el('p','repair-before'),changes=el('ul','repair-changes'),problem=el('div','tool-panel-problem repair-refused');problem.setAttribute('role','alert');problem.hidden=true;
  const after=el('p','repair-after');
  const footer=el('div','tool-panel-footer'),cancel=el('button','',t('Cancel')),apply=el('button','primary',t('Apply'));cancel.type=apply.type='button';apply.disabled=true;footer.append(cancel,apply);
  const mode=el('select'),wall=el('input'),controls=el('div','repair-settings');
  for(const [value,title] of [['conservative',t('Conservative')],['standard',t('Standard')],['aggressive',t('Aggressive')]]){
   const option=el('option','',title);option.value=value;mode.append(option);
  }
  mode.value='standard';wall.type='number';wall.value='0.8';wall.min='0.001';wall.max='100000';wall.step='any';
  const preset=el('label','',t('Repair mode')),threshold=el('label','',t('Min. wall (mm)'));
  preset.append(mode);threshold.append(wall);controls.append(preset,threshold);
  const hint=el('p','repair-before'),views=el('div','repair-views'),original=el('button','',t('Original')),proposed=el('button','',t('Preview'));
  original.type=proposed.type='button';views.append(original,proposed);
  const diagnostics=el('table','repair-counts'),print=el('div','repair-print');
  const review=el('div','repair-review');
  const distances=el('div','repair-print'),navigation=el('div','repair-print');
  const previous=el('button','',t('Previous')),next=el('button','',t('Next')),overview=el('button','',t('Return to view'));
  const step=el('div','repair-views'),counter=el('span');
  previous.type=next.type=overview.type='button';
  step.append(previous,next);navigation.append(counter,step,overview);navigation.hidden=true;
  review.append(controls,hint,views,before,changes,problem,after,distances,diagnostics,navigation,print);
  panel.append(header,name,state,review,footer);main.append(panel);main.dataset.tool='true';
  const say=(text:string,phase:string)=>{panel.dataset.phase=phase;state.firstElementChild!.textContent=text;state.hidden=!text;};
  const world=(p:Vec3)=>localToWorldPoint(p,node.transform);
  const omitted=new Map<string,MeshRepairChange>();
  let generation=0,source=false,highlight:MeshRepairMark|'wall'|undefined;
  let restore:(()=>void)|undefined,heat=false,marksToVisit:Vec3[][]=[],cursor=0;
  function resetView(){
   restore?.();restore=undefined;navigation.hidden=true;marksToVisit=[];cursor=0;
  }
  function visit(index:number){
   if(!marksToVisit.length)return;
   cursor=(index+marksToVisit.length)%marksToVisit.length;
   const undo=options.focus(marksToVisit[cursor]);restore??=undo;
   step.hidden=marksToVisit.length<2;navigation.hidden=false;
   counter.textContent=t`Location ${cursor+1} of ${marksToVisit.length}`;
   navigation.scrollIntoView({block:'nearest'});
  }
  previous.onclick=()=>{visit(cursor-1);draw();};next.onclick=()=>{visit(cursor+1);draw();};
  overview.onclick=()=>{resetView();highlight=undefined;heat=false;draw();};
  const draw=()=>{
   if(!result)return;
   original.setAttribute('aria-pressed',String(!heat&&source));proposed.setAttribute('aria-pressed',String(!heat&&!source));
   for(const button of distances.querySelectorAll('button'))button.setAttribute('aria-pressed',String(heat&&button.dataset.side===(source?'original':'repaired')));
   for(const button of review.querySelectorAll<HTMLButtonElement>('[data-mark]'))button.setAttribute('aria-pressed',String(button.dataset.mark===highlight));
   if(heat&&result.deviation){
    const mesh=source?node:result;
    const preview=deviationPreview(result.deviation,source,mesh.positions,mesh.indices,world);
    if(preview){options.preview(preview,id);return;}
   }
   const marks=(source?result.before:result.after).marks??{};
   const lines:Vec3[][]=[],locators:Vec3[]=[];
   if(highlight==='wall'){
    for(const {location:p} of result.print?.thinSpots??[]){
     locators.push(p);
    }
   }else{
    const selected=highlight?marks[highlight]??[]:Object.values(marks).flat();
    for(const line of selected){
     const points=line.map(world);lines.push(points);
     if(locators.length>=24)continue;
     const centre=([0,1,2].map(k=>points.reduce((sum,p)=>sum+p[k],0)/points.length)) as Vec3;
     const pixel=options.scaleAt(centre);
     const distance=(p:Vec3)=>Math.hypot(p[0]-centre[0],p[1]-centre[1],p[2]-centre[2]);
     if(points.every(p=>distance(p)<8*pixel)&&locators.every(p=>distance(p)>20*pixel))locators.push(centre);
    }
   }
   const positions:number[]=[];
   if(!source)for(let i=0;i<result.positions.length;i+=3)positions.push(...world([result.positions[i],result.positions[i+1],result.positions[i+2]]));
   options.preview({positions,indices:source?[]:result.indices,lines:[],look:'faceted',locators,
    accents:[{colour:'#122031',width:6,lines},{colour:'#ff802e',width:3,lines}]},source?undefined:id);
  };
  original.onclick=()=>{resetView();heat=false;source=true;highlight=undefined;draw();};
  proposed.onclick=()=>{resetView();heat=false;source=false;highlight=undefined;draw();};
  const markButton=(key:MeshRepairMark|'wall',title:string)=>{
   const button=el('button','',title);button.type='button';button.dataset.mark=key;
   button.onclick=()=>{
    if(!result)return;
    resetView();heat=false;highlight=highlight===key?undefined:key;
    if(highlight){
     source=key!=='wall'&&!!result.before.marks?.[key]?.length;
     marksToVisit=key==='wall'?(result.print?.thinSpots??[]).map(spot=>[spot.location]):
      ((source?result.before:result.after).marks?.[key]??[]).map(line=>line.map(world));
     (key==='wall'?print:diagnostics).after(navigation);
     visit(0);
    }
    draw();
   };
   return button;
  };
  function counts(found:MeshRepairResult){
   const header=el('tr');
   for(const label of [t('Mesh check'),t('Before'),t('After')])header.append(el('th','',label));
   diagnostics.replaceChildren(header);
   const row=(key:Exclude<keyof MeshRepairStats,'closed'|'marks'>,title:string)=>{
    const tr=el('tr'),label=el('td');
    if(key in (found.before.marks??{})||key in (found.after.marks??{})){
     label.append(markButton(key as MeshRepairMark,title));
    }else label.textContent=title;
    tr.append(label,el('td','',String(found.before[key])),el('td','',String(found.after[key])));diagnostics.append(tr);
   };
   row('vertices',t('Vertices'));row('triangles',t('Triangles'));row('shells',t('Shells'));
   row('openEdges',t('Open edges'));row('planarHoles',t('Flat holes'));row('nonPlanarHoles',t('Curved holes'));
   row('irregularBoundaries',t('Irregular rims'));row('nonManifoldEdges',t('Non-manifold edges'));
   row('flippedEdges',t('Winding conflicts'));row('inconsistentFaces',t('Reversed faces'));
   row('duplicateFaces',t('Duplicate faces'));row('oppositePairs',t('Opposite pairs'));
   row('degenerateTriangles',t('Zero area'));row('sliverTriangles',t('Slivers'));
   distances.replaceChildren();
   const delta=found.deviation;
   if(delta&&delta.maxMm!==null&&found.changes.length){
    const mm=(d:number)=>Number(d.toPrecision(4));
    distances.append(el('strong','',t('Surface deviation')),el('p','',t`Largest sampled gap ${mm(delta.maxMm)} mm.`));
    for(const fromOriginal of [true,false]){
     const side=fromOriginal?delta.originalToRepaired:delta.repairedToOriginal;
     const button=el('button','',fromOriginal?t`Original to repair · ${mm(side.maxMm!)} mm`:t`Repair to original · ${mm(side.maxMm!)} mm`);
     button.type='button';button.dataset.side=fromOriginal?'original':'repaired';
     button.onclick=()=>{
      if(result!==found)return;
      resetView();highlight=undefined;heat=!heat||source!==fromOriginal;source=fromOriginal;
      if(heat&&side.worst){
       distances.after(navigation);
       marksToVisit=[[side.worst.point,side.worst.nearest]];visit(0);
      }
      draw();
     };
     distances.append(button);
    }
    const ramp=el('div');
    ramp.style.cssText='height:7px;border-radius:4px;background:linear-gradient(90deg,#3079bf,#ffdf27,#ff3027)';
    distances.append(ramp,el('small','',t`Blue is zero. Red is ${mm(Math.max(.001,delta.maxMm))} mm. Each face shows the largest of seven samples.`));
   }
   distances.hidden=!distances.childElementCount;
   const screen=found.print;
   print.replaceChildren(el('p','',t('Choose a highlighted row to see the locations in orange. Counts can overlap. Up to 512 marks per type.')));
   if(!screen)return;
   const thin=screen.thinnestMm;
   print.append(el('strong','',t('Print screening')),el('p','',thin===null?t('No wall measurement available.'):t`Thinnest sample ${Number(thin.toPrecision(4))} mm across ${screen.sampleCount} rays.`));
   if(screen.thinSpots.length)print.append(markButton('wall',t`Show thin spots below ${screen.thresholdMm} mm`));
   print.append(el('p','',t`Unsupported area ${screen.unsupportedAreaMm2.toFixed(2)} mm². Best direction ${screen.bestAxis} with ${screen.bestUnsupportedAreaMm2.toFixed(2)} mm².`),
    el('p','',screen.fitsBed?t('Fits the 220 × 220 × 250 mm bed.'):t('Exceeds the 220 × 220 × 250 mm bed.')),
    el('small','',t('Sampled estimates. Check supports and wall thickness in your slicer.')));
  }
  function choices(found:MeshRepairResult){
   // A weld can collapse a face. Keep those changes as one operation.
   const groups=new Map<string,MeshRepairChange[]>();
   for(const c of found.changes){
    const key=c.opening!==undefined?'cap-'+c.opening:c.kind==='joined-corners'?'degenerate':c.kind;
    const list=groups.get(key)??[];list.push(c);groups.set(key,list);
   }
   for(const [key,c] of omitted)if(!groups.has(key))groups.set(key,[c]);
   changes.replaceChildren();
   for(const [key,list] of groups){
    const li=el('li'),label=el('label'),check=el('input');check.type='checkbox';check.checked=!omitted.has(key);check.dataset.fix=key;
    label.append(check,el('span','',list.map(c=>describeRepairChange(c,node)).join(' ')));
    li.append(label);changes.append(li);
    check.onchange=()=>{
     if(!key.startsWith('cap-'))for(const k of omitted.keys())if(k.startsWith('cap-'))omitted.delete(k);
     if(check.checked)omitted.delete(key);else omitted.set(key,list[0]);
     void refresh(key);
    };
   }
  }
  async function refresh(focus?:string){
   resetView();heat=false;
   const ticket=++generation;result=undefined;apply.disabled=true;problem.hidden=true;
   original.disabled=proposed.disabled=true;highlight=undefined;
   options.preview(undefined);
   hint.textContent=mode.value==='conservative'?t('Keep loose pieces and large openings. Leave intersecting shells separate.'):
    mode.value==='aggressive'?t('Weld five times farther and fill larger curved openings. Check fine details.'):t('Close flat openings and small curved holes. Merge overlapping shells when possible.');
   if(!wall.value||!wall.validity.valid){say(t('Enter a positive minimum wall thickness.'),'failed');return;}
   say(t('Looking at the mesh…'),'working');
   const skip:MeshRepairChangeKind[]=[],leaveOpen:number[]=[];
   for(const c of omitted.values()){
    if(c.opening!==undefined)leaveOpen.push(c.opening);else skip.push(c.kind);
   }
   try{
    const found=await options.host().repair({positions,indices},{
     mode:mode.value as MeshRepairMode,skip,leaveOpen,marks:true,deviation:true,print:{minWallMm:wall.valueAsNumber,transform:node.transform}
    },controller.signal);
    if(ended||ticket!==generation)return;
    result=found;original.disabled=proposed.disabled=false;
    before.textContent=t`Weld distance ${Number(found.weldMm.toPrecision(3))} mm. Select the changes to keep.`;
    choices(found);counts(found);
    problem.replaceChildren(...found.refused.map(r=>el('p','',describeRepairRefusal(r,node))));problem.hidden=!found.refused.length;
    after.textContent=!found.changes.length&&omitted.size?t('No changes selected.'):
     !found.changes.length?(found.refused.length?t('Nothing can be repaired safely; see above.'):t('Nothing to repair: the mesh is a closed solid.'))
     :found.solid?t`Afterwards: a closed solid of ${Math.round(found.after.volumeMm3*10)/10} mm³ that can be printed.`:t`Afterwards still not a closed solid (${found.after.openEdges} open edges): it stays a reference and is not printed.`;
    apply.disabled=!found.changes.length;
    say(found.changes.length?t('Apply keeps the selected repairs in one Undo step.'):'',found.changes.length?'preview':'nothing');
    source=!found.changes.length;draw();
    if(focus===undefined)(found.changes.length?apply:cancel).focus({preventScroll:true});
    else if(focus)changes.querySelector<HTMLInputElement>('[data-fix="'+focus+'"]')?.focus({preventScroll:true});
   }catch(error){
    if(ended||ticket!==generation)return;
    problem.replaceChildren(el('p','',error instanceof Error?error.message:String(error)));problem.hidden=false;say('','failed');
   }
  }
  mode.onchange=()=>{omitted.clear();void refresh('');};
  wall.oninput=()=>{
   generation++;result=undefined;apply.disabled=true;
   original.disabled=proposed.disabled=true;
   say(t('Confirm the wall thickness to update the preview.'),'working');
  };
  wall.onchange=()=>void refresh('');
  void refresh();
  function end(){if(ended)return;ended=true;resetView();close=undefined;controller.abort();unsubscribe();panel.remove();delete main.dataset.tool;options.preview(undefined);options.canvas.focus({preventScroll:true});options.done();}
  async function commit(){
   if(busy||!result||!result.changes.length)return;busy=true;apply.disabled=true;
   try{
    if(session.state.revision!==revision)throw new Error(t('The model changed. Start the tool again.'));
    const found=result;
    await runRepairCommand(session,{repair:async()=>found},{bodies:[id],invocation:''});
    end();
   }catch(error){if(!ended){problem.replaceChildren(el('p','',error instanceof Error?error.message:String(error)));problem.hidden=false;apply.disabled=false;}}finally{busy=false;}
  }
  cancel.onclick=()=>end();apply.onclick=()=>void commit();
  panel.onkeydown=event=>{
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();end();}
   else if(event.key==='Enter'&&event.target===wall){event.preventDefault();event.stopPropagation();wall.blur();}
   else if(event.key==='Enter'&&!(event.target instanceof HTMLButtonElement||event.target instanceof HTMLSelectElement||event.target instanceof HTMLInputElement)){event.preventDefault();event.stopPropagation();void commit();}
   else if(!event.ctrlKey&&!event.metaKey)event.stopPropagation();
  };
  const unsubscribe=session.subscribe(state=>{if(!busy&&state.revision!==revision)end();});
  close=end;cancel.focus({preventScroll:true});
 }
 return {open,close(){close?.();},get active(){return !!close;},dispose(){close?.();}};
}
