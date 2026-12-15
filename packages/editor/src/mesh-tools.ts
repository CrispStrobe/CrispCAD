// SPDX-License-Identifier: BSD-3-Clause
// Meshes from files in the editor (P27): a bar over a selected mesh body says what it is (a closed solid, or a
// reference that is not printed because it is open) and offers Repair mesh and Put a face down. Repair mesh shows
// what the repair would change, in a side panel beside the model with the repaired mesh as a preview and the old
// open edges in red; Apply runs the `repair` command (the same as the terminal, MCP and the CLI), one Undo step.
import {describeRepairChange,describeRepairRefusal,localToWorldPoint,runRepairCommand,t} from '@brickwright/cad-core';
import type {CadSession,MeshRepairHost,MeshRepairResult,SolidNode,Vec3} from '@brickwright/cad-core';
import {toolIcon} from './icons.js';
import {placeBar} from './bar-placement.js';
import type {BarPlace} from './bar-placement.js';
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
 const {session,view}=options;
 const bar=document.createElement('div');bar.className='selection-bar mesh-bar';bar.hidden=true;bar.setAttribute('role','toolbar');bar.setAttribute('aria-label',t('Mesh'));
 const text=document.createElement('p');text.setAttribute('aria-live','polite');
 const tools=document.createElement('div');tools.className='selection-bar-tools';bar.append(text,tools);parent.append(bar);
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
 let side:BarPlace['side']|undefined,settling:ReturnType<typeof setTimeout>|undefined,shown:MeshNode|undefined,openCount=new WeakMap<MeshNode,number>();
 function place(){
  if(bar.hidden||!shown){side=undefined;return;}
  const box=parent.getBoundingClientRect(),obstacles=[...parent.querySelectorAll<HTMLElement>(':scope>.view-actions,:scope>.view-cube,:scope>.plane-bar')].map(element=>element.getBoundingClientRect()).filter(b=>b.width&&b.height).map(b=>({left:b.left-box.left,top:b.top-box.top,right:b.right-box.left,bottom:b.bottom-box.top}));
  bar.dataset.rows='1';if(bar.offsetWidth>box.width-16)bar.dataset.rows='2';
  const at=placeBar({width:box.width,height:box.height},{width:bar.offsetWidth,height:bar.offsetHeight},view.screenBox(shown.id),obstacles,side);
  side=at.side;bar.dataset.side=side;
  bar.style.left=at.side==='docked'?'':`${Math.round(at.left)}px`;bar.style.top=at.side==='docked'?'':`${Math.round(at.top)}px`;
 }
 function update(){
  shown=options.available()&&!parent.closest('.main,[data-tool]')?.matches('[data-tool]')?selectedMesh(session):undefined;
  bar.hidden=!shown;if(!shown){place();return;}
  const triangles=shown.indices.length/3;
  if(shown.reference){let open=openCount.get(shown);if(open===undefined){open=countOpen(shown);openCount.set(shown,open);}
   text.textContent=open?t`Mesh from a file, ${open} open edges: not a closed solid, so it is shown and not printed.`:t`Mesh from a file, ${triangles} triangles: shown as a reference, not printed.`;}
  else text.textContent=t`Mesh from a file, ${triangles} triangles.`;
  place();
 }
 const unsubscribe=session.subscribe(()=>update()),stopFollowing=view.onDraw(()=>{if(bar.hidden)return;clearTimeout(settling);settling=setTimeout(place,140);});
 update();
 return {update,dispose(){unsubscribe();stopFollowing();clearTimeout(settling);bar.remove();}};
}

export interface RepairPanelOptions {
 readonly session:CadSession;readonly main:HTMLElement;readonly canvas:HTMLElement;
 readonly host:()=>MeshRepairHost;
 preview(shape:ToolPreview|undefined):void;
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
  let ended=false,busy=false,result:MeshRepairResult|undefined;const controller=new AbortController();
  const panel=el('aside','tool-panel repair-panel');panel.setAttribute('role','region');panel.setAttribute('aria-label',t('Repair mesh'));panel.dataset.phase='working';
  const header=el('div','tool-panel-header'),icon=toolIcon('Repair mesh');if(icon)header.append(icon);const title=el('h2','',t('Repair mesh'));title.title=t('Mesh repair: holes, flipped normals, duplicates, degenerate triangles, self-intersections');header.append(title);
  const name=el('p','repair-body',node.name);
  const state=el('p','tool-panel-state');state.setAttribute('role','status');state.append(el('span'));
  const before=el('p','repair-before'),changes=el('ul','repair-changes'),problem=el('div','tool-panel-problem repair-refused');problem.setAttribute('role','alert');problem.hidden=true;
  const after=el('p','repair-after');
  const footer=el('div','tool-panel-footer'),cancel=el('button','',t('Cancel')),apply=el('button','primary',t('Apply'));cancel.type=apply.type='button';apply.disabled=true;footer.append(cancel,apply);
  panel.append(header,name,state,before,changes,problem,after,footer);main.append(panel);main.dataset.tool='true';
  const say=(text:string,phase:string)=>{panel.dataset.phase=phase;state.firstElementChild!.textContent=text;state.hidden=!text;};
  const open=openEdgeLines(node);
  const world=(positions:readonly number[])=>{const out:number[]=[];for(let i=0;i<positions.length;i+=3)out.push(...localToWorldPoint([positions[i],positions[i+1],positions[i+2]],node.transform));return out;};
  options.preview({positions:[],indices:[],lines:[],warn:open});
  say(t('Looking at the mesh…'),'working');
  options.host().repair({positions:node.positions,indices:node.indices},{},controller.signal).then(found=>{
   if(ended)return;result=found;
   const b=found.before;
   before.textContent=b.closed?t`Before: a closed solid, ${b.triangles} triangles.`:t`Before: not a closed solid: ${b.openEdges} open edges, ${b.flippedEdges} edges where triangles face opposite ways, ${b.nonManifoldEdges} edges with more than two triangles, ${b.degenerateTriangles} triangles without area.`;
   changes.replaceChildren(...found.changes.map(c=>el('li','',describeRepairChange(c,node))));
   problem.replaceChildren(...found.refused.map(r=>el('p','',describeRepairRefusal(r,node))));problem.hidden=!found.refused.length;
   after.textContent=!found.changes.length?(found.refused.length?t('Nothing can be repaired safely; see above.'):t('Nothing to repair: the mesh is a closed solid.'))
    :found.solid?t`Afterwards: a closed solid of ${Math.round(found.after.volumeMm3*10)/10} mm³ that can be printed.`:t`Afterwards still not a closed solid (${found.after.openEdges} open edges): it stays a reference and is not printed.`;
   apply.disabled=!found.changes.length;
   say(found.changes.length?t('Preview: the repaired mesh. Apply keeps it, as one Undo step.'):'',found.changes.length?'preview':'nothing');
   if(found.changes.length)options.preview({positions:world(found.positions),indices:found.indices,lines:[],warn:open});
   (found.changes.length?apply:cancel).focus({preventScroll:true});
  }).catch(error=>{if(ended)return;problem.replaceChildren(el('p','',error instanceof Error?error.message:String(error)));problem.hidden=false;say('','failed');});
  function end(){if(ended)return;ended=true;close=undefined;controller.abort();unsubscribe();panel.remove();delete main.dataset.tool;options.preview(undefined);options.canvas.focus({preventScroll:true});options.done();}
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
   else if(event.key==='Enter'&&!(event.target instanceof HTMLButtonElement)){event.preventDefault();event.stopPropagation();void commit();}
   else if(!event.ctrlKey&&!event.metaKey)event.stopPropagation();
  };
  const unsubscribe=session.subscribe(state=>{if(!busy&&state.revision!==revision)end();});
  close=end;cancel.focus({preventScroll:true});
 }
 return {open,close(){close?.();},get active(){return !!close;},dispose(){close?.();}};
}
