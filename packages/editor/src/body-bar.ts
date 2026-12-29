// SPDX-License-Identifier: BSD-3-Clause
// The quick actions for the selected bodies: icons only, in a bar docked at a side of the view
// (bar-dock.ts). It hides whenever a tool, edge/face picker, or sheet bar is active. What the body
// cannot take is grey and says why.
import {isClosedMesh,isPrismaticMesh,isSheetNode,t} from '@brickwright/cad-core';
import type {CadSession} from '@brickwright/cad-core';
import {iconButton} from './icons.js';

export type BodyBarAction=
 |'round-edges'|'bevel-edges'|'hollow-body'|'sketch-on-face'|'hole'
 |'mirror'|'pattern'|'split-body'|'convert-solid'|'repair-mesh'|'lay-flat'
 |'hide-body'|'isolate-body'
 |'union'|'subtract'|'intersect'|'split-by-body'|'align-bodies';

export interface BodyBarOptions {
 readonly session:CadSession;
 /** Whether the bar may show now (Select mode, no active tool / part-selection / simulation). */
 available():boolean;
 /** Whether exact-kernel tools (Round, Bevel, Hollow, Sketch on face) are available. */
 exact():boolean;
 /** Why the exact tools cannot work on this body, or undefined when they can. */
 refusal(id:string):string|undefined;
 run(action:BodyBarAction,options:{readonly keepTool:boolean}):void;
 /** Tell why an action is grey. */
 say(text:string):void;
}

interface BarEntry {
 readonly action:BodyBarAction;
 readonly label:string;
 readonly hint:string;
 readonly icon:string;
 readonly mode:'exact-one'|'solid-one'|'mesh-one'|'multi'|'any';
}

export function mountBodyBar(parent:HTMLElement,options:BodyBarOptions){
 const {session}=options;
 const bar=document.createElement('div');
 bar.className='view-bar body-bar';
 bar.hidden=true;
 bar.setAttribute('role','toolbar');
 bar.setAttribute('aria-label',t('Body actions'));
 let dismissed='';
 const close=iconButton('Close',t('Close'),()=>{dismissed=session.state.selection.join();update();},'body-bar-close');
 parent.append(bar);

 const entries:readonly BarEntry[]=[
  {action:'round-edges',label:t('Round'),hint:t('Round the edges (fillet)'),icon:'Round edges',mode:'exact-one'},
  {action:'bevel-edges',label:t('Bevel'),hint:t('Bevel the edges (chamfer)'),icon:'Bevel edges',mode:'exact-one'},
  {action:'hollow-body',label:t('Hollow'),hint:t('Hollow the body, open at a face (shell)'),icon:'Hollow body',mode:'exact-one'},
  {action:'sketch-on-face',label:t('Sketch on face'),hint:t('Draw a sketch on a flat face, then extrude or cut it'),icon:'Sketch',mode:'exact-one'},
  {action:'hole',label:t('Hole'),hint:t('Drill a standard screw hole into a flat face'),icon:'Hole',mode:'exact-one'},
  {action:'mirror',label:t('Mirror'),hint:t('Mirror the selected body across a plane'),icon:'Mirror',mode:'solid-one'},
  {action:'pattern',label:t('Pattern'),hint:t('Repeat a selected body in a line, in a circle, along a curve or at sketch points'),icon:'Pattern',mode:'solid-one'},
  {action:'split-body',label:t('Split'),hint:t('Split the selected body with a plane'),icon:'Cut with sheet',mode:'solid-one'},
  {action:'convert-solid',label:t('Convert to solid'),hint:t('Convert a flat Z-extruded triangle mesh into an editable solid for Round/Bevel/Hollow'),icon:'Extrude',mode:'mesh-one'},
  {action:'repair-mesh',label:t('Repair mesh'),hint:t('Check and repair an imported triangle mesh'),icon:'Repair',mode:'mesh-one'},
  {action:'lay-flat',label:t('Lay flat'),hint:t('Put a flat face down on the build plate'),icon:'Lay flat',mode:'mesh-one'},
  {action:'union',label:t('Union'),hint:t('Combine the selected bodies into one solid'),icon:'Union',mode:'multi'},
  {action:'subtract',label:t('Subtract'),hint:t('Cut the later selected bodies out of the first'),icon:'Subtract',mode:'multi'},
  {action:'intersect',label:t('Intersect'),hint:t('Keep only the volume shared by the selected bodies'),icon:'Intersect',mode:'multi'},
  {action:'split-by-body',label:t('Split by body'),hint:t('Split the first selected body where the others lie in it'),icon:'Split by body',mode:'multi'},
  {action:'align-bodies',label:t('Align'),hint:t('Align or distribute the selected bodies along X, Y or Z'),icon:'Align',mode:'multi'},
  {action:'hide-body',label:t('Hide'),hint:t('Hide the selected bodies (Ctrl+H)'),icon:'Hidden in the view',mode:'any'},
  {action:'isolate-body',label:t('Show only this'),hint:t('Hide everything else, or show it again (Shift+I)'),icon:'Show only this',mode:'any'},
 ];

 const buttons=entries.map(entry=>{
  const button=iconButton(entry.icon,entry.label,()=>{const why=button.dataset.refused;if(why)options.say(why);else options.run(entry.action,{keepTool});});
  button.dataset.action=entry.action;bar.append(button);
  return {entry,button};
 });
 // While it is on, cutting, intersecting and splitting leave the body they cut with.
 let keepTool=false;
 const keep=iconButton('Keep tool',t('Keep the tool'),()=>{keepTool=!keepTool;keep.setAttribute('aria-pressed',String(keepTool));});
 keep.title=t('Keep the body that cuts');keep.setAttribute('aria-pressed','false');keep.dataset.action='keep-tool';
 bar.append(keep,close);

 bar.addEventListener('keydown',event=>{
  const step=event.key==='ArrowRight'||event.key==='ArrowDown'?1:event.key==='ArrowLeft'||event.key==='ArrowUp'?-1:0;if(!step)return;
  const visible=buttons.filter(b=>!b.button.hidden).map(b=>b.button);
  const at=visible.indexOf(event.target as HTMLButtonElement);
  if(at>=0){event.preventDefault();event.stopPropagation();visible[(at+step+visible.length)%visible.length].focus();}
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
  const mesh=single&&nodes[0].kind==='mesh'&&!nodes[0].surface?nodes[0]:undefined;
  const refused=single&&options.exact()?options.refusal(nodes[0].id):undefined;
  let shown=0;
  for(const {entry,button} of buttons){
   const show=
    entry.action==='convert-solid'?!!mesh&&isPrismaticMesh(mesh.positions,mesh.indices)
    :entry.action==='repair-mesh'?!!mesh&&!isClosedMesh(mesh.positions,mesh.indices)
    :entry.mode==='exact-one'?single&&options.exact()
    :entry.mode==='solid-one'?single
    :entry.mode==='mesh-one'?!!mesh
    :entry.mode==='any'?entry.action!=='isolate-body'||doc.roots.length>nodes.length
    :multi;
   button.hidden=!show;
   if(show)shown++;
   const why=entry.mode==='exact-one'?refused:entry.action==='split-by-body'&&nodes.length!==2?t('Select the body to split, then the body that cuts it'):undefined;
   if(why)button.dataset.refused=why;else delete button.dataset.refused;
   button.setAttribute('aria-disabled',String(!!why));
   button.title=why?`${entry.label}: ${why}`:`${entry.label}: ${entry.hint}`;
  }
  keep.hidden=!multi;
  bar.hidden=shown===0;
 }

 const unsubscribe=session.subscribe(()=>update());
 update();
 return {element:bar,update,dispose(){unsubscribe();bar.remove();}};
}
