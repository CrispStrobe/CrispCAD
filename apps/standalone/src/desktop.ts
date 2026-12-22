import {t} from '@brickwright/cad-core';
// SPDX-License-Identifier: BSD-3-Clause
import {editorMenu,undoesText} from '@brickwright/cad-editor';
import type {CadEditor,CadCommand,CadCommandState} from '@brickwright/cad-editor';
// The native menus are generated from the editor's menu definition, so all of its commands run.
const commands=new Set<CadCommand>([...editorMenu.map(item=>item.command),'new','open','save','import','export','printability','manufacturing','undo','redo','cut','copy','paste','duplicate','delete','select-all','deselect','select','move','rotate','scale','home','fit','top','front','right','back','left','bottom','projection','workplane','objects','properties','drop','parameters','shapes','sketch','readout','code','model-source','model-library','union','subtract','intersect']);
export function mountDesktopHost(getEditor:()=>CadEditor|undefined,actions:Record<string,()=>void>){
 const handler=window.brickwrightDesktop?window.webkit?.messageHandlers.cadHost:undefined;
 const send=async<T>(action:string,data?:string,mode?:string)=>{if(!handler)throw new Error(t('Native host unavailable'));return await handler.postMessage({action,...(data===undefined?{}:{data}),...(mode===undefined?{}:{mode})}) as T;};
 let lastState:CadCommandState|undefined;
 function context(){let active:Element|null=document.activeElement;while(active?.shadowRoot?.activeElement)active=active.shadowRoot.activeElement;const editingText=active instanceof HTMLTextAreaElement||active instanceof HTMLInputElement&&!['checkbox','color','file','button','range'].includes(active.type)||(active instanceof HTMLElement&&active.isContentEditable)||!!window.getSelection()?.toString();const modalOpen=!!document.querySelector('dialog[open]')||!!document.querySelector('#cad-root')?.shadowRoot?.querySelector('dialog[open]');return {editingText,modalOpen};}
 function menuState(){const flags:Record<string,boolean>={};for(const item of getEditor()?.menuItems()??[])flags[`menu:${item.command}`]=item.enabled;return flags;}
 function publish(state?:CadCommandState){if(state)lastState=state;if(handler&&lastState)void send('state',JSON.stringify({...lastState,...menuState(),...context()})).catch(()=>{});}
 if(handler){
  window.brickwrightExecuteCommand=async command=>{
   const editor=getEditor();if(!editor)throw new Error(t('The editor is still opening'));
   try{if(Object.hasOwn(actions,command)){actions[command]();return;}if(!commands.has(command as CadCommand))throw new Error(t('Unknown app command'));if(context().modalOpen)throw new Error(t('Close the current dialog to use this command'));
    let active:Element|null=document.activeElement;while(active?.shadowRoot?.activeElement)active=active.shadowRoot.activeElement;if(active instanceof HTMLElement)active.blur();
    await editor.executeCommand(command as CadCommand);
   }catch(error){editor.setStatus(error instanceof Error?error.message:String(error));throw error;}finally{publish(editor.commandState);}
  };
  window.brickwrightUndoesText=()=>{let active:Element|null=document.activeElement;while(active?.shadowRoot?.activeElement)active=active.shadowRoot.activeElement;return undoesText(active);};
  window.brickwrightReceiveFile=async(name,data)=>{const editor=getEditor();if(!editor)throw new Error(t('The editor is still opening'));await editor.openFile(name,Uint8Array.from(atob(data),c=>c.charCodeAt(0)));publish(editor.commandState);};
  document.addEventListener('focusin',()=>publish(),true);document.addEventListener('focusout',()=>queueMicrotask(()=>publish()),true);
 }
 return {
  available:!!handler,publish,
  async open(mode:'project'|'geometry'){const file=await send<{name:string;data:string}|null>('open',undefined,mode);return file?{name:file.name,bytes:Uint8Array.from(atob(file.data),c=>c.charCodeAt(0))}:null;},
  readClipboard:()=>send<string|null>('clipboard-read'),
  async writeClipboard(text:string){await send('clipboard-write',text);},
 };
}
