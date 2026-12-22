// SPDX-License-Identifier: BSD-3-Clause
// The text editor of the code dialogs: CodeMirror 6 (MIT), the component and the colours of the Code tab in
// BrickWright/CrispWright (BSD-3-Clause, same owner). Loaded when a code dialog first opens (code-field.ts).
import {EditorView,keymap,lineNumbers,highlightActiveLine,highlightActiveLineGutter,highlightSpecialChars,drawSelection,rectangularSelection,tooltips,Decoration} from '@codemirror/view';
import type {DecorationSet,Command} from '@codemirror/view';
import {EditorState,Compartment,StateEffect,StateField,Prec} from '@codemirror/state';
import type {Extension} from '@codemirror/state';
import {defaultKeymap,history,historyKeymap,indentLess,indentMore,indentSelection,insertNewlineAndIndent,invertedEffects,isolateHistory,redo,redoDepth,selectAll,undo,undoDepth} from '@codemirror/commands';
import {openSearchPanel,closeSearchPanel,searchPanelOpen,search,searchKeymap,highlightSelectionMatches} from '@codemirror/search';
import {lintGutter,setDiagnostics} from '@codemirror/lint';
import {bracketMatching,foldGutter,HighlightStyle,indentOnInput,indentUnit,StreamLanguage,syntaxHighlighting} from '@codemirror/language';
import type {StreamParser} from '@codemirror/language';
import {acceptCompletion,autocompletion,closeBrackets,closeBracketsKeymap,completionKeymap} from '@codemirror/autocomplete';
import type {CompletionContext,CompletionResult} from '@codemirror/autocomplete';
import {javascript} from '@codemirror/lang-javascript';
import {tags} from '@lezer/highlight';
import {t} from '@brickwright/cad-core';
import {codeCompletions,codeNames} from './code-completions.js';
import type {CodeLanguage} from './code-languages.js';

export interface CodeEditorOptions {
 parent:HTMLElement;text:string;label:string;language:CodeLanguage;
 /** The user typed, pasted, undid or redid something. */
 onChange(text:string):void;
 /** A step made by `replace` was made, undone or redone: what belongs to the text now. */
 onState(state:unknown):void;
 onRun():void;
 /** Text pasted from outside; true when the owner took it over. */
 onPaste(text:string,wholeText:boolean):boolean;
 onHistory(canUndo:boolean,canRedo:boolean):void;
}
export interface CodeEditor {
 /** The whole text in one Undo step; `before` and `after` come back through `onState` with Undo and Redo. */
 replace(text:string,before:unknown,after:unknown):void;
 setLanguage(language:CodeLanguage):void;
 setError(error?:{from:number;to:number;message:string}):void;
 mark(range?:{from:number;to:number}):void;
 insert(text:string,caret:number):void;select(from:number,to:number):void;
 focus():void;undo():void;redo():void;find():void;format():void;dispose():void;
}
/** CAD Script and OpenSCAD: the same tokens, other words. */
interface Tokens {comment:boolean;depth:number}
function scriptLanguage(language:'cadcode'|'scad'){
 const names=codeNames(language),functions=new Set(names.filter(n=>n.kind==='function').map(n=>n.name)),words=new Set(names.filter(n=>n.kind==='keyword').map(n=>n.name));
 const parser:StreamParser<Tokens>={
  name:language,startState:()=>({comment:false,depth:0}),copyState:state=>({...state}),
  token(stream,state){
   if(state.comment){if(stream.match(/^.*?\*\//))state.comment=false;else stream.skipToEnd();return 'comment';}
   if(stream.eatSpace())return null;
   if(stream.match('//')){stream.skipToEnd();return 'comment';}
   if(language==='scad'&&stream.match('/*')){state.comment=true;return 'comment';}
   if(stream.match(/^"(?:\\.|[^"\\])*"?/))return 'string';
   if(stream.match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/))return 'number';
   if(stream.match(/^[$A-Za-z_][\w$]*/)){const word=stream.current();return words.has(word)?language==='cadcode'&&/^(?:mm|cm|m|in|deg|rad|scalar)$/.test(word)?'typeName':'keyword':functions.has(word)||stream.match(/^\s*\(/,false)?'fn':'variableName';}
   if(stream.match(/^[([{]/)){state.depth++;return 'bracket';}
   if(stream.match(/^[)\]}]/)){state.depth=Math.max(0,state.depth-1);return 'bracket';}
   if(stream.match(/^[-+*/%<>=!&|?]+/))return 'operator';
   stream.next();return null;
  },
  indent:(state,after,context)=>state.comment?null:Math.max(0,state.depth-(/^\s*[)\]}]/.test(after)?1:0))*context.unit,
  tokenTable:{fn:tags.function(tags.variableName)},
  languageData:{commentTokens:language==='scad'?{line:'//',block:{open:'/*',close:'*/'}}:{line:'//'},closeBrackets:{brackets:['(','[','{','"']},indentOnInput:/^\s*[)\]}]$/},
 };
 return StreamLanguage.define(parser);
}
const cache=new Map<CodeLanguage,Extension>();
function languageOf(language:CodeLanguage):Extension{
 let found=cache.get(language);
 if(!found){found=language==='cadcode'||language==='scad'?scriptLanguage(language):javascript({typescript:language==='kcad'});cache.set(language,found);}
 return found;
}
/** One Dark in the dark mode and CodeMirror's default colours in the light one, as in BrickWright; the values are
 * CSS variables (code-workspace-style.ts), so a change of the colour mode needs no new editor. */
const colours=HighlightStyle.define([
 {tag:[tags.keyword,tags.controlKeyword,tags.definitionKeyword,tags.moduleKeyword],color:'var(--code-keyword)'},
 {tag:[tags.function(tags.variableName),tags.function(tags.propertyName),tags.labelName],color:'var(--code-function)'},
 {tag:[tags.number,tags.bool,tags.null,tags.atom],color:'var(--code-number)'},{tag:[tags.typeName,tags.className,tags.unit],color:'var(--code-type)'},
 {tag:[tags.string,tags.special(tags.string),tags.regexp],color:'var(--code-string)'},{tag:[tags.comment],color:'var(--code-comment)',fontStyle:'italic'},
 {tag:[tags.operator,tags.compareOperator,tags.logicOperator],color:'var(--code-operator)'},{tag:[tags.propertyName],color:'var(--code-property)'},{tag:tags.invalid,color:'var(--cad-danger)'},
]);
const theme=EditorView.theme({
 '&':{height:'100%',fontSize:'13px',color:'var(--cad-text)',backgroundColor:'var(--cad-input)',borderRadius:'8px'},
 '&.cm-focused':{outline:'1px solid var(--cad-accent)'},
 '.cm-scroller':{overflow:'auto',fontFamily:'ui-monospace,SFMono-Regular,Menlo,monospace',lineHeight:'1.6',borderRadius:'8px'},
 '.cm-content':{padding:'8px 0',caretColor:'var(--cad-text)'},'.cm-cursor':{borderLeftColor:'var(--cad-text)'},
 '.cm-gutters':{backgroundColor:'transparent',color:'var(--cad-muted)',border:'0'},'.cm-lineNumbers .cm-gutterElement':{opacity:'.75'},
 '.cm-activeLine':{backgroundColor:'var(--code-line)'},'.cm-activeLineGutter':{backgroundColor:'var(--code-line)',color:'var(--cad-text)'},
 '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground':{backgroundColor:'var(--code-selection)'},
 '&.cm-focused .cm-matchingBracket':{backgroundColor:'var(--code-bracket)',outline:'1px solid var(--cad-border)'},
 '.cm-selectionMatch':{backgroundColor:'var(--code-bracket)'},
 '.cm-code-error-line':{backgroundColor:'var(--code-error)'},'.code-line-mark':{backgroundColor:'#fac15a2e',boxShadow:'inset 3px 0 #fac15a'},
 '.cm-foldPlaceholder':{backgroundColor:'var(--cad-surface)',border:'0',color:'var(--cad-muted)'},
 '.cm-tooltip':{backgroundColor:'var(--cad-panel)',color:'var(--cad-text)',border:'1px solid var(--cad-border)',borderRadius:'6px',overflow:'hidden'},
 '.cm-tooltip.cm-tooltip-autocomplete > ul':{fontFamily:'ui-monospace,SFMono-Regular,Menlo,monospace',maxHeight:'14em'},
 '.cm-tooltip.cm-tooltip-autocomplete > ul > li':{padding:'3px 8px'},
 '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]':{backgroundColor:'var(--cad-accentFill)',color:'var(--cad-onAccent)'},
 '.cm-completionDetail':{fontStyle:'normal',opacity:'.7',marginLeft:'8px'},'.cm-completionMatchedText':{textDecoration:'none',fontWeight:'700'},
 '.cm-panels':{backgroundColor:'var(--cad-panel)',color:'var(--cad-text)',borderRadius:'0 0 8px 8px'},'.cm-panels.cm-panels-bottom':{borderTop:'1px solid var(--cad-border)'},
 '.cm-panel.cm-search':{padding:'6px 28px 6px 8px'},'.cm-panel.cm-search label':{display:'inline-flex',alignItems:'center',gap:'3px',fontSize:'12px'},
 '.cm-textfield':{backgroundColor:'var(--cad-input)',color:'var(--cad-text)',border:'1px solid var(--cad-border)',borderRadius:'5px',width:'auto',display:'inline-block',padding:'4px 6px',fontSize:'12px'},
 '.cm-button':{backgroundImage:'none',backgroundColor:'var(--cad-surface)',color:'var(--cad-text)',border:'1px solid var(--cad-border)',borderRadius:'5px',padding:'4px 8px',minHeight:'0',fontSize:'12px'},
 '.cm-panel.cm-search [name=close]':{color:'var(--cad-text)',fontSize:'18px',minHeight:'0'},
});
const setMark=StateEffect.define<{line?:{from:number;to:number}|null;error?:number|null}>({map:value=>value});
/** The lines of the call that was tapped in the view, and the line of the current error. An edit clears the first. */
const marks=StateField.define<{call:DecorationSet;error:DecorationSet}>({
 create:()=>({call:Decoration.none,error:Decoration.none}),
 update(value,tr){
  let {call,error}=value;if(tr.docChanged){call=Decoration.none;error=error.map(tr.changes);}
  for(const effect of tr.effects)if(effect.is(setMark)){
   const doc=tr.state.doc,{line,error:at}=effect.value;
   if(line===null)call=Decoration.none;else if(line){const rows=[];for(let n=doc.lineAt(line.from).number,last=doc.lineAt(line.to).number;n<=last;n++)rows.push(Decoration.line({class:'code-line-mark'}).range(doc.line(n).from));call=Decoration.set(rows);}
   if(at===null)error=Decoration.none;else if(at!==undefined)error=Decoration.set([Decoration.line({class:'cm-code-error-line'}).range(doc.lineAt(at).from)]);
  }
  return {call,error};
 },
 provide:field=>[EditorView.decorations.from(field,value=>value.call),EditorView.decorations.from(field,value=>value.error)],
});
const stateStep=StateEffect.define<{before:unknown;after:unknown}>();
/** Tab indents; with nothing selected it writes two spaces. */
const tab:Command=view=>{if(view.state.selection.ranges.some(range=>!range.empty))return indentMore(view);view.dispatch(view.state.update(view.state.replaceSelection('  '),{scrollIntoView:true,userEvent:'input'}));return true;};
/** Shift+Tab takes indentation back; on lines without any it leaves the editor, so the keyboard is never caught. */
const shiftTab:Command=view=>view.state.selection.ranges.some(range=>{for(let at=range.from;at<=range.to;){const line=view.state.doc.lineAt(at);if(/^\s/.test(line.text))return true;at=line.to+1;}return false;})&&indentLess(view);
/** The editor's own words, translated. */
const phrases=()=>({
 Find:t('Find'),Replace:t('Replace'),next:t('next'),previous:t('previous'),all:t('all'),'match case':t('match case'),regexp:t('regexp'),'by word':t('by word'),replace:t('replace'),'replace all':t('replace all'),close:t('close'),
 'current match':t('current match'),'on line':t('on line'),'replaced match on line $':t('replaced match on line $'),'replaced $ matches':t('replaced $ matches'),'Go to line':t('Go to line'),go:t('go'),
 Completions:t('Code suggestions'),Diagnostics:t('Errors'),'No diagnostics':t('No errors'),'Folded lines':t('Folded lines'),'Unfolded lines':t('Unfolded lines'),'Fold line':t('Fold line'),'Unfold line':t('Unfold line'),to:t('to'),'folded code':t('folded code'),unfold:t('unfold'),'Control character':t('Control character'),
});
export function createCodeEditor(options:CodeEditorOptions):CodeEditor{
 const language=new Compartment();let current=options.language;
 const complete=(context:CompletionContext):CompletionResult|null=>{
  const found=codeCompletions(current,context.state.doc.toString(),context.pos,context.explicit);if(!found)return null;
  return {from:found.start,validFor:/^[\w$]*$/,options:found.options.map((item,index)=>({
   label:item.name,type:item.kind==='name'?'variable':item.kind,...(item.args!==undefined?{detail:`(${item.args})`}:{}),boost:item.kind==='name'?20:-Math.min(index,90)/10,
   apply:(view:EditorView,_:unknown,from:number)=>{
    // The rest of the word is replaced too; a call gets its brackets, unless they are there already.
    const to=view.state.selection.main.head,end=to+(view.state.sliceDoc(to,to+64).match(/^\w*/)?.[0].length??0),call=(item.kind==='function'||item.kind==='method')&&view.state.sliceDoc(end,end+1)!=='(';
    view.dispatch({changes:{from,to:end,insert:item.name+(call?'()':'')},selection:{anchor:from+item.name.length+(call&&item.args?1:call?2:0)},scrollIntoView:true,userEvent:'input.complete'});
   },
  }))};
 };
 const view=new EditorView({parent:options.parent,root:options.parent.getRootNode() as Document|ShadowRoot,state:EditorState.create({doc:options.text,extensions:[
  lintGutter(),lineNumbers(),foldGutter(),highlightActiveLine(),highlightActiveLineGutter(),highlightSpecialChars(),history(),drawSelection(),rectangularSelection(),bracketMatching(),closeBrackets(),indentOnInput(),indentUnit.of('  '),highlightSelectionMatches(),
  EditorState.allowMultipleSelections.of(true),EditorState.phrases.of(phrases()),EditorView.lineWrapping,tooltips({position:'absolute'}),search(),syntaxHighlighting(colours),theme,marks,
  autocompletion({override:[complete],icons:false}),language.of(languageOf(current)),
  EditorView.contentAttributes.of({'aria-label':options.label,spellcheck:'false',autocorrect:'off',autocapitalize:'off'}),
  invertedEffects.of(tr=>tr.effects.filter(effect=>effect.is(stateStep)).map(effect=>stateStep.of({before:effect.value.after,after:effect.value.before}))),
  Prec.highest(keymap.of([{key:'Mod-Enter',run:()=>{options.onRun();return true;}}])),
  // Ctrl+A selects everything on every system (CodeMirror keeps the Emacs meaning on a Mac), as in BrickWright.
  keymap.of([{key:'Ctrl-a',run:selectAll,preventDefault:true},...closeBracketsKeymap,...completionKeymap,...searchKeymap,{key:'Tab',run:view=>acceptCompletion(view)||tab(view)},{key:'Shift-Tab',run:shiftTab},{key:'Enter',run:insertNewlineAndIndent},...historyKeymap,...defaultKeymap]),
  EditorView.domEventHandlers({paste(event,target){const text=event.clipboardData?.getData('text/plain')??'',{from,to}=target.state.selection.main;if(!text||!options.onPaste(text,from===0&&to===target.state.doc.length))return false;event.preventDefault();return true;}}),
  EditorView.updateListener.of(update=>{
   for(const tr of update.transactions)for(const effect of tr.effects)if(effect.is(stateStep))options.onState(effect.value.after);
   if(update.docChanged)options.onChange(update.state.doc.toString());
   options.onHistory(undoDepth(update.state)>0,redoDepth(update.state)>0);
  }),
 ]})});
 const length=()=>view.state.doc.length,within=(at:number)=>Math.max(0,Math.min(length(),at));
 return {
  replace(text,before,after){view.dispatch({changes:{from:0,to:length(),insert:text},selection:{anchor:0},effects:stateStep.of({before,after}),annotations:isolateHistory.of('full'),scrollIntoView:true,userEvent:'input.replace'});},
  setLanguage(next){if(next===current)return;current=next;view.dispatch({effects:language.reconfigure(languageOf(next))});},
  setError(error){
   const at=error&&within(error.from);
   view.dispatch(setDiagnostics(view.state,error?[{from:at!,to:within(Math.max(error.to,at!)),severity:'error',message:error.message}]:[]),{effects:setMark.of({error:at??null})});
  },
  mark(range){view.dispatch({effects:[setMark.of({line:range?{from:within(range.from),to:within(range.to)}:null}),...(range?[EditorView.scrollIntoView(within(range.from),{y:'center'})]:[])]});},
  insert(text,caret){const {from,to}=view.state.selection.main;view.dispatch({changes:{from,to,insert:text},selection:{anchor:from+caret},scrollIntoView:true,userEvent:'input'});view.focus();},
  select(from,to){view.dispatch({selection:{anchor:within(from),head:within(to)},scrollIntoView:true});view.focus();},
  focus:()=>view.focus(),undo:()=>void undo(view),redo:()=>void redo(view),
  find(){if(searchPanelOpen(view.state))closeSearchPanel(view);else openSearchPanel(view);},
  format(){const selection=view.state.selection;view.dispatch({selection:{anchor:0,head:length()}});indentSelection(view);view.dispatch({selection:{anchor:within(selection.main.head)}});},
  dispose:()=>view.destroy(),
 };
}
