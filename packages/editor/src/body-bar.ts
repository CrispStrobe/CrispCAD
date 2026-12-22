// SPDX-License-Identifier: BSD-3-Clause
// Docked quick-action bar at the bottom of the viewport when one or more solid bodies are selected.
// Never floats over the 3D object (so click-and-drag stays unobstructed), and hides whenever a tool,
// edge/face picker, or sheet bar is active.
import {isSheetNode,t} from '@brickwright/cad-core';
import type {CadSession} from '@brickwright/cad-core';
import {iconButton,toolIcon} from './icons.js';

export type BodyBarAction=
 |'round-edges'|'bevel-edges'|'hollow-body'|'sketch-on-face'|'hole'
 |'mirror'|'pattern'|'split-body'|'convert-solid'|'repair-mesh'|'lay-flat'
 |'union'|'subtract'|'intersect'|'align-bodies';

export interface BodyBarOptions {
 readonly session:CadSession;
 /** Whether the bar may show now (Select mode, no active tool / part-selection / simulation). */
 available():boolean;
 /** Whether exact-kernel tools (Round, Bevel, Hollow, Sketch on face) are available. */
 exact():boolean;
 run(action:BodyBarAction):void;
}

interface BarEntry {
 readonly action:BodyBarAction;
 readonly label:string;
 readonly hint:string;
 readonly icon:string;
 readonly mode:'exact-one'|'solid-one'|'mesh-one'|'multi';
}

export function mountBodyBar(parent:HTMLElement,options:BodyBarOptions){
 const {session}=options;
 const bar=document.createElement('div');
 bar.className='selection-bar body-bar';
 bar.dataset.side='docked';
 bar.hidden=true;
 bar.setAttribute('role','toolbar');
 bar.setAttribute('aria-label',t('Body actions'));
 const tools=document.createElement('div');
 tools.className='selection-bar-tools';
 let dismissed='';
 const close=iconButton('Close',t('Close'),()=>{dismissed=session.state.selection.join();update();},'body-bar-close');
 bar.append(tools,close);
 parent.append(bar);

 const entries:readonly BarEntry[]=[
  {action:'round-edges',label:t('Round'),hint:t('Round the edges (fillet)'),icon:'Round edges',mode:'exact-one'},
  {action:'bevel-edges',label:t('Bevel'),hint:t('Bevel the edges (chamfer)'),icon:'Bevel edges',mode:'exact-one'},
  {action:'hollow-body',label:t('Hollow'),hint:t('Hollow the body, open at a face (shell)'),icon:'Hollow body',mode:'exact-one'},
  {action:'sketch-on-face',label:t('Sketch on face'),hint:t('Draw a sketch on a flat face, then extrude or cut it'),icon:'Sketch',mode:'exact-one'},
  {action:'hole',label:t('Hole'),hint:t('Drill a standard screw hole into a flat face'),icon:'Hole',mode:'exact-one'},
  {action:'mirror',label:t('Mirror'),hint:t('Mirror the selected body across a plane'),icon:'Mirror',mode:'solid-one'},
  {action:'pattern',label:t('Pattern'),hint:t('Repeat the selected body in a line or circle'),icon:'Pattern',mode:'solid-one'},
  {action:'split-body',label:t('Split'),hint:t('Split the selected body with a plane'),icon:'Cut with sheet',mode:'solid-one'},
  {action:'convert-solid',label:t('Convert to solid'),hint:t('Convert a flat Z-extruded triangle mesh into an editable solid for Round/Bevel/Hollow'),icon:'Extrude',mode:'mesh-one'},
  {action:'repair-mesh',label:t('Repair mesh'),hint:t('Check and repair an imported triangle mesh'),icon:'Repair',mode:'mesh-one'},
  {action:'lay-flat',label:t('Lay flat'),hint:t('Put a flat face down on the build plate'),icon:'Lay flat',mode:'mesh-one'},
  {action:'union',label:t('Union'),hint:t('Combine the selected bodies into one solid'),icon:'Union',mode:'multi'},
  {action:'subtract',label:t('Subtract'),hint:t('Cut the later selected bodies out of the first'),icon:'Subtract',mode:'multi'},
  {action:'intersect',label:t('Intersect'),hint:t('Keep only the volume shared by the selected bodies'),icon:'Intersect',mode:'multi'},
  {action:'align-bodies',label:t('Align'),hint:t('Align or distribute the selected bodies along X, Y or Z'),icon:'Align',mode:'multi'},
 ];

 const buttons=entries.map(entry=>{
  const button=document.createElement('button');
  button.type='button';
  button.title=entry.hint;
  button.dataset.action=entry.action;
  const icon=toolIcon(entry.icon);
  const label=document.createElement('span');
  label.textContent=entry.label;
  if(icon)button.append(icon);
  button.append(label);
  button.onclick=()=>{options.run(entry.action);};
  tools.append(button);
  return {entry,button};
 });

 bar.addEventListener('keydown',event=>{
  if(event.key!=='ArrowRight'&&event.key!=='ArrowLeft')return;
  const visible=buttons.filter(b=>!b.button.hidden).map(b=>b.button);
  const at=visible.indexOf(event.target as HTMLButtonElement);
  if(at>=0){event.preventDefault();event.stopPropagation();visible[(at+(event.key==='ArrowRight'?1:visible.length-1))%visible.length].focus();}
 });

 function update(){
  if(!options.available()){bar.hidden=true;return;}
  const doc=session.state.document;
  const selected=session.state.selection.filter(id=>doc.roots.includes(id));
  // Put away with ×: it comes back with another selection.
  if(session.state.selection.join()!==dismissed)dismissed='';
  if(!selected.length||dismissed){bar.hidden=true;return;}
  // Never compete with the sheet toolbar or reference/hole helpers.
  const nodes=selected.map(id=>doc.nodes[id]).filter(Boolean);
  if(nodes.length!==selected.length||nodes.some(n=>n.reference||n.role==='hole'||isSheetNode(doc,n.id))){bar.hidden=true;return;}
  const single=nodes.length===1,multi=nodes.length>=2;
  const isMesh=single&&nodes[0].kind==='mesh';
  const exactOk=single&&!isMesh&&options.exact();
  let shown=0;
  for(const {entry,button} of buttons){
   const show=
    entry.mode==='exact-one'?exactOk
    :entry.mode==='solid-one'?single
    :entry.mode==='mesh-one'?isMesh
    :multi;
   button.hidden=!show;
   if(show)shown++;
  }
  bar.hidden=shown===0;
 }

 const unsubscribe=session.subscribe(()=>update());
 update();
 return {update,dispose(){unsubscribe();bar.remove();}};
}
