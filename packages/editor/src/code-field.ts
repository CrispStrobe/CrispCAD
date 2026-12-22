// SPDX-License-Identifier: BSD-3-Clause
// The source field of the code dialogs. It opens at once as a plain text field; the editor with colours, line numbers,
// completion and search (code-editor-cm.ts) is a separate chunk that takes its place when it has loaded. The text field
// stays as the holder of the text, so everything else reads one `value`, and still works if the chunk cannot load.
import type {CodeEditor} from './code-editor-cm.js';
import type {CodeLanguage} from './code-languages.js';
export interface CodeFieldOptions<S> {
 label:string;text:string;language:CodeLanguage;
 /** What belongs to the text besides itself (language, parameter values …) right now. */
 state():S;
 /** A step made with `replace` was made, undone or redone. */
 onState(state:S):void;
 onChange():void;onRun():void;
 onPaste?(text:string,wholeText:boolean):boolean;
 onHistory?(canUndo:boolean,canRedo:boolean):void;
}
export interface CodeField<S> {
 readonly element:HTMLElement;readonly value:string;
 /** Another text (example, file, other language) as one step that Undo takes back, together with its state. */
 replace(text:string,state:S):void;
 setLanguage(language:CodeLanguage):void;setError(error?:{from:number;to:number;message:string}):void;mark(range?:{from:number;to:number}):void;
 insert(text:string,caret:number):void;select(from:number,to:number):void;
 focus():void;undo():void;redo():void;find():void;format():void;dispose():void;
}
export function mountCodeField<S>(options:CodeFieldOptions<S>):CodeField<S>{
 const element=document.createElement('div'),source=document.createElement('textarea');element.className='code-field';
 source.className='code-source-text';source.setAttribute('aria-label',options.label);source.spellcheck=false;source.wrap='off';source.value=options.text;source.setSelectionRange(0,0);element.append(source);
 let language=options.language,editor:CodeEditor|undefined,disposed=false,marked:{from:number;to:number}|undefined,error:{from:number;to:number;message:string}|undefined;
 // Undo of whole-text steps while there is only the text field; typing there has the browser's own Undo.
 const past:{text:string;state:S}[]=[],future:{text:string;state:S}[]=[];
 const history=()=>options.onHistory?.(past.length>0,future.length>0);
 const step=(from:typeof past,to:typeof past)=>{const next=from.pop();if(!next)return;to.push({text:source.value,state:options.state()});source.value=next.text;options.onState(next.state);options.onChange();history();};
 const replace=(text:string,state:S)=>{
  if(editor){editor.replace(text,options.state(),state);return;}
  past.push({text:source.value,state:options.state()});future.length=0;source.value=text;options.onState(state);options.onChange();history();
 };
 source.addEventListener('input',()=>{if(editor)editor.replace(source.value,options.state(),options.state());else options.onChange();});
 source.addEventListener('paste',event=>{const text=event.clipboardData?.getData('text/plain')??'';if(text&&options.onPaste?.(text,source.selectionStart===0&&source.selectionEnd===source.value.length))event.preventDefault();});
 source.addEventListener('keydown',event=>{
  if(event.isComposing)return;
  if(event.key==='Tab'&&!event.shiftKey){event.preventDefault();source.setRangeText('  ',source.selectionStart,source.selectionEnd,'end');options.onChange();}
  else if(event.key==='Enter'&&(event.metaKey||event.ctrlKey)){event.preventDefault();options.onRun();}
 });
 void import('./code-editor-cm.js').then(({createCodeEditor})=>{
  if(disposed)return;
  const root=element.getRootNode() as Document|ShadowRoot,focused=root.activeElement===source,from=source.selectionStart,to=source.selectionEnd;
  editor=createCodeEditor({parent:element,text:source.value,label:options.label,language,
   onChange:text=>{source.value=text;options.onChange();},onState:state=>options.onState(state as S),onRun:options.onRun,
   onPaste:(text,whole)=>options.onPaste?.(text,whole)??false,onHistory:(undo,redo)=>options.onHistory?.(undo,redo)});
  // One field with this name: the text field is only the store now.
  source.hidden=true;source.removeAttribute('aria-label');
  options.onHistory?.(false,false);
  if(error)editor.setError(error);if(marked)editor.mark(marked);
  if(focused)editor.select(from,to);
 }).catch(reason=>console.warn('The code editor could not be loaded; the plain text field stays.',reason));
 return {
  element,get value(){return source.value;},replace,
  setLanguage(next){language=next;editor?.setLanguage(next);},
  setError(next){error=next;if(next)source.setAttribute('aria-invalid','true');else source.removeAttribute('aria-invalid');editor?.setError(next);},
  mark(range){marked=range;if(editor)editor.mark(range);else if(range)source.setSelectionRange(range.from,range.to);},
  insert(text,caret){if(editor){editor.insert(text,caret);return;}const at=source.selectionStart;source.setRangeText(text,at,source.selectionEnd,'end');source.setSelectionRange(at+caret,at+caret);source.focus();options.onChange();},
  select(from,to){if(editor)editor.select(from,to);else{source.focus();source.setSelectionRange(from,to);}},
  focus(){if(editor)editor.focus();else source.focus();},
  undo(){if(editor)editor.undo();else step(past,future);},redo(){if(editor)editor.redo();else step(future,past);},
  find:()=>editor?.find(),format:()=>editor?.format(),
  dispose(){disposed=true;editor?.dispose();editor=undefined;},
 };
}
