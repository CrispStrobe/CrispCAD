// SPDX-License-Identifier: BSD-3-Clause
// Views saved by name, and how the bodies are drawn (view-state.ts keeps both).
import {t} from '@brickwright/cad-core';
import type {CadDocument} from '@brickwright/cad-core';
import {iconButton} from './icons.js';
import {DISPLAY_STYLES,MAX_SAVED_VIEWS,MAX_VIEW_NAME,freeViewName,recallView,removeView,saveView,setDisplayStyle,viewState} from './view-state.js';
import type {CameraState,DisplayStyle,SectionPlaneState} from './view-state.js';

export interface ViewsPanelOptions {
 document():CadDocument;
 camera():CameraState;
 /** Active section plane to keep with a saved view, or null when none is active. */
 section?():SectionPlaneState|null;
 /** Move the camera. */
 look(camera:CameraState):void;
 /** Restore (or turn off) the section plane of a recalled view. */
 setSection?(section:SectionPlaneState|null):void;
 /** The hidden bodies or the style changed. */
 changed():void;
 say(text:string):void;
 closed():void;
}
const styleNames:Readonly<Record<DisplayStyle,string>>={edges:'With edges',smooth:'Without edges','see-through':'See-through',lines:'Lines only'};

export function mountViewsPanel(parent:HTMLElement,options:ViewsPanelOptions){
 const panel=document.createElement('section');panel.className='views-panel';panel.hidden=true;
 panel.setAttribute('role','dialog');panel.setAttribute('aria-label',t('Views'));
 const head=document.createElement('div');head.className='views-head';const title=document.createElement('strong');title.textContent=t('Views');
 head.append(title,iconButton('Close',t('Close'),()=>close()));
 const styles=document.createElement('div');styles.className='views-styles';styles.setAttribute('role','group');styles.setAttribute('aria-label',t('How bodies are drawn'));
 const styleButtons=DISPLAY_STYLES.map(style=>{const button=iconButton(styleNames[style],t(styleNames[style]),()=>{setDisplayStyle(options.document(),style);options.changed();refresh();});styles.append(button);return {style,button};});
 const list=document.createElement('ul');list.className='views-list';
 const form=document.createElement('form');form.className='views-new';const name=document.createElement('input');name.type='text';name.maxLength=MAX_VIEW_NAME;name.setAttribute('aria-label',t('Name of the view'));
 const add=iconButton('Add',t('Save this view'));add.type='submit';form.append(name,add);
 form.addEventListener('submit',event=>{
  event.preventDefault();const doc=options.document(),wanted=name.value.trim()||name.placeholder;
  if(!saveView(doc,wanted,options.camera(),options.section?.()??null)){options.say(t`At most ${MAX_SAVED_VIEWS} views can be saved.`);return;}
  name.value='';refresh();options.say(t`View saved: ${wanted}`);
 });
 panel.append(head,styles,list,form);parent.append(panel);
 panel.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}});
 function refresh(){
  if(panel.hidden)return;const doc=options.document(),state=viewState(doc);
  for(const {style,button} of styleButtons)button.setAttribute('aria-pressed',String(style===state.style));
  name.placeholder=freeViewName(doc,t('View'));list.hidden=!state.views.length;
  list.replaceChildren(...state.views.map(view=>{
   const row=document.createElement('li'),open=document.createElement('button');open.type='button';open.textContent=view.name;open.title=view.name;
   open.onclick=()=>{const now=recallView(options.document(),view.name);if(!now)return;options.changed();options.setSection?.(now.section??null);options.look(now.camera);refresh();};
   row.append(open,iconButton('Delete',t`Delete ${view.name}`,()=>{removeView(options.document(),view.name);refresh();name.focus({preventScroll:true});}));return row;
  }));
 }
 function close(){if(panel.hidden)return;panel.hidden=true;options.closed();}
 return {element:panel,get active(){return !panel.hidden;},open(){panel.hidden=false;refresh();},close,refresh,dispose(){panel.remove();}};
}
