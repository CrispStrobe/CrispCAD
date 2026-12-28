import {t,setLocale,getLocale} from '@brickwright/cad-core';
import {localizeHost} from './host-i18n.js';
import './app.css';
import { Capacitor } from '@capacitor/core';
import { mountCadEditor,browserCodeWorkspaceStorage,EXACT_LIMITS_DESKTOP,EXACT_LIMITS_TABLET } from '@brickwright/cad-editor';
import { parseDocument, serializeDocument } from '@brickwright/cad-core';
import type { CadDocument } from '@brickwright/cad-core';
import { download, openInSlicer, canSendToBambuLan, bambuLanSerial, sendToBambuLan } from './files.js';
import {historyStore,mountHistoryUI} from './history-ui.js';
import type {CadEditor} from '@brickwright/cad-editor';
import type {ModelRevision} from '@brickwright/cad-history';
import {readPortableHistory} from '@brickwright/cad-history';
import {saveProject,decodeProject,scheduleLibrarySave,flushLibrary,initializeLibrary} from './library.js';
import {mountAppDialogs} from './app-dialogs.js';
import {createModelLibraryBrowserCache} from './model-library-cache.js';
import type {createBundledModelLibraryOptions} from '../../shared/model-library-local.js';
import {mountDesktopHost} from './desktop.js';
try { setLocale(localStorage.getItem('brickwright-cad:locale') ?? navigator.language); } catch { setLocale(navigator.language); }
localizeHost();
if(window.brickwrightDesktop)void window.webkit?.messageHandlers.cadHost?.postMessage({action:'locale',data:getLocale()}).catch(()=>{});
const STORAGE_KEY = 'brickwright-cad:standalone:v1';
const root = document.querySelector<HTMLElement>('#cad-root')!; const badge = document.querySelector<HTMLElement>('#save-state')!;
const hostActions=document.querySelector<HTMLElement>('#host-actions')!;
let editor:CadEditor|undefined;let saveToken=0;let lastSave:Promise<void>=Promise.resolve();let restoring:ModelRevision|undefined;
let bundledModelLibrary:ReturnType<typeof createBundledModelLibraryOptions>|undefined;
const historyUI=mountHistoryUI(()=>editor,async revision=>{
 const current=editor;if(!current)return;const expectedRevision=current.session.state.revision;const store=await historyStore;
 await store.append(current.session.state.document,'Before restoring an iteration');
 const doc=await store.readDocument(revision.id);if(editor!==current||current.session.state.revision!==expectedRevision)throw new Error(t('The model changed while loading this iteration. Try restoring again.'));restoring=revision;current.session.load(doc);await lastSave;await current.whenIdle();current.frame();
},prepareToClose);
document.querySelector('#library')!.addEventListener('click',()=>historyUI.open());
let surfaceSnap=true;try{surfaceSnap=localStorage.getItem('brickwright-cad:view:surface-snap')!=='false';}catch{}
function saveSurfaceSnap(value:boolean){surfaceSnap=value;try{localStorage.setItem('brickwright-cad:view:surface-snap',String(value));}catch{}}
let showReadout=false;try{showReadout=localStorage.getItem('brickwright-cad:view:readout')==='true';}catch{}
function saveReadout(visible:boolean){showReadout=visible;try{localStorage.setItem('brickwright-cad:view:readout',String(visible));}catch{}}
let navigationPreset:'tinkercad'|'fusion'=window.brickwrightDesktop||/Mac/.test(navigator.platform)&&navigator.maxTouchPoints===0?'fusion':'tinkercad';try{const v=localStorage.getItem('brickwright-cad:view:navigation');if(v==='fusion'||v==='tinkercad')navigationPreset=v;}catch{}
// Exact-kernel limits (docs/CRISPCAD-CONVERGENCE.md, "Heavy exact jobs on iPad"): the macOS app and
// computers without touch get the desktop limits, everything else (iPad, which reports a Mac
// platform but has touch points, phones, touch laptops) the tablet ones. ?exact-limits=tablet|desktop
// overrides it, for checks.
const exactLimitsChoice=new URLSearchParams(location.search).get('exact-limits');
const exactLimits=exactLimitsChoice==='desktop'||exactLimitsChoice!=='tablet'&&(!!window.brickwrightDesktop||/Mac|Win|Linux/.test(navigator.platform)&&navigator.maxTouchPoints===0)?EXACT_LIMITS_DESKTOP:EXACT_LIMITS_TABLET;
type Swipe='auto'|'pan'|'orbit'|'zoom';
let swipe:Swipe='auto';try{const v=localStorage.getItem('brickwright-cad:view:two-finger-swipe');if(v==='pan'||v==='orbit'||v==='zoom')swipe=v;}catch{}
const swipeGestures=()=>swipe==='auto'?undefined:{trackpadSlide:swipe,secondaryDrag:'orbit' as const};
function saveSwipe(value:Swipe){swipe=value;try{localStorage.setItem('brickwright-cad:view:two-finger-swipe',value);}catch{}editor?.setCameraGestures(swipeGestures());}
let reverseScroll=false;try{reverseScroll=localStorage.getItem('brickwright-cad:view:reverse-scroll')==='true';}catch{}
function saveReverseScroll(value:boolean){reverseScroll=value;try{localStorage.setItem('brickwright-cad:view:reverse-scroll',String(value));}catch{}editor?.setReverseScroll(value);}
let softShadows:boolean|undefined;try{const kept=localStorage.getItem('brickwright-cad:view:soft-shadows');if(kept!==null)softShadows=kept!=='false';}catch{}
function saveSoftShadows(value:boolean){softShadows=value;try{localStorage.setItem('brickwright-cad:view:soft-shadows',String(value));}catch{}editor?.setSoftShadows(value);}
function saveNavigation(value:'tinkercad'|'fusion'){localStorage.setItem('brickwright-cad:view:navigation',value);navigationPreset=value;editor?.setNavigation(value);}
let rightPane={shapesFirst:true,split:50};try{const v=JSON.parse(localStorage.getItem('brickwright-cad:view:right-pane')??'null');if(v&&typeof v.shapesFirst==='boolean'&&Number.isFinite(v.split)&&v.split>=20&&v.split<=80)rightPane=v;}catch{}
function saveRightPane(value:typeof rightPane){rightPane={...value};try{localStorage.setItem('brickwright-cad:view:right-pane',JSON.stringify(value));}catch{}editor?.setRightPane(value);}
let gridDisplay:'snap'|number='snap';try{const v=localStorage.getItem('brickwright-cad:view:grid-display');if(v&&v!=='snap'&&Number.isFinite(Number(v))&&(Number(v)===0||Number(v)>=.05&&Number(v)<=400))gridDisplay=Number(v);}catch{}
function saveGridDisplay(value:'snap'|number){gridDisplay=value;try{localStorage.setItem('brickwright-cad:view:grid-display',String(value));}catch{}editor?.setGridDisplay(value);}
let resizeControls:'dimensions'|'gizmo'='dimensions';try{if(localStorage.getItem('brickwright-cad:view:resize-controls')==='gizmo')resizeControls='gizmo';}catch{}
function saveResizeControls(value:'dimensions'|'gizmo'){resizeControls=value;try{localStorage.setItem('brickwright-cad:view:resize-controls',value);}catch{}editor?.setResizeControls(value);}
let shapeBrowserLayout:'popover'|'docked'='popover';try{if(localStorage.getItem('brickwright-cad:view:shape-browser')==='docked')shapeBrowserLayout='docked';}catch{}
function saveShapeBrowser(value:'popover'|'docked'){shapeBrowserLayout=value;try{localStorage.setItem('brickwright-cad:view:shape-browser',value);}catch{}}
let colorMode:'light'|'dark'='dark';try{if(localStorage.getItem('brickwright-cad:view:color-mode')==='light')colorMode='light';}catch{}
function saveColorMode(value:'light'|'dark'){const automatic=appearance.background==='#111e29'&&appearance.baseplate==='#233644'||appearance.background==='#e7eef7'&&appearance.baseplate==='#cdd9e8';if(automatic)saveAppearance(value==='light'?{background:'#e7eef7',baseplate:'#cdd9e8'}:{background:'#111e29',baseplate:'#233644'});colorMode=value;try{localStorage.setItem('brickwright-cad:view:color-mode',value);}catch{}editor?.setColorMode(value);document.documentElement.dataset.cadColorMode=value;}
document.documentElement.dataset.cadColorMode=colorMode;
const defaultAppearance=colorMode==='light'?{background:'#e7eef7',baseplate:'#cdd9e8'}:{background:'#111e29',baseplate:'#233644'};let appearance={...defaultAppearance};try{const saved=JSON.parse(localStorage.getItem('brickwright-cad:view:appearance')??'null');if(saved&&/^#[0-9a-f]{6}$/i.test(saved.background)&&/^#[0-9a-f]{6}$/i.test(saved.baseplate))appearance=saved;}catch{}
function saveAppearance(value:typeof appearance){localStorage.setItem('brickwright-cad:view:appearance',JSON.stringify(value));appearance={...value};editor?.setAppearance(value);}
mountAppDialogs({getColorMode:()=>colorMode,setColorMode:saveColorMode,getRightPane:()=>editor?.rightPane??rightPane,setRightPane:saveRightPane,getGridDisplay:()=>editor?.gridDisplay??gridDisplay,setGridDisplay:saveGridDisplay,getResizeControls:()=>editor?.resizeControls??resizeControls,setResizeControls:saveResizeControls,getShapeBrowser:()=>editor?.shapeBrowserLayout??shapeBrowserLayout,setShapeBrowser:value=>{saveShapeBrowser(value);editor?.setShapeBrowserLayout(value);},getNavigation:()=>navigationPreset,setNavigation:saveNavigation,getSwipe:()=>swipe,setSwipe:saveSwipe,getReverseScroll:()=>reverseScroll,setReverseScroll:saveReverseScroll,getSoftShadows:()=>softShadows??editor?.softShadows??true,setSoftShadows:saveSoftShadows,getAppearance:()=>({...appearance}),setAppearance:saveAppearance,getReadout:()=>editor?.transformReadoutVisible??showReadout,setReadout:visible=>{saveReadout(visible);editor?.setTransformReadoutVisible(visible);},setLanguage:async language=>{await prepareToClose();try{localStorage.setItem('brickwright-cad:locale',language);}catch{throw new Error(t('Language preference could not be saved'));}await window.webkit?.messageHandlers.cadHost?.postMessage({action:'locale',data:language});location.reload();}});
const desktop=mountDesktopHost(()=>editor,{projects:()=>historyUI.open(),about:()=>hostActions.querySelector<HTMLButtonElement>('#about')!.click(),settings:()=>hostActions.querySelector<HTMLButtonElement>('#settings')!.click(),help:()=>hostActions.querySelector<HTMLButtonElement>('#help')!.click()});
let pendingLocalDoc:CadDocument|undefined,localSaveTimer:ReturnType<typeof setTimeout>|undefined,localCacheFailed=false;
function flushLocalSnapshot(){
 clearTimeout(localSaveTimer);localSaveTimer=undefined;
 if(!pendingLocalDoc)return;
 const doc=pendingLocalDoc;pendingLocalDoc=undefined;
 try{localStorage.setItem(STORAGE_KEY,serializeDocument(doc));localCacheFailed=false;}catch{localCacheFailed=true;}
}
function scheduleLocalSnapshot(document:CadDocument){
 pendingLocalDoc=document;
 clearTimeout(localSaveTimer);
 // Defer off the synchronous edit/drop tick so the viewport paints immediately, while still
 // completing on the next macrotask before reload or host assertions read localStorage.
 localSaveTimer=setTimeout(flushLocalSnapshot,0);
}
window.addEventListener('pagehide',flushLocalSnapshot);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flushLocalSnapshot();});
async function record(document:CadDocument,label:string,parentId?:string){
 const token=++saveToken;badge.textContent=t('Saving iteration…');badge.className='';
 scheduleLocalSnapshot(document);
 try{const store=await historyStore;const revision=await store.append(document,label,parentId);flushLocalSnapshot();if(token===saveToken){badge.textContent=localCacheFailed?t`Iteration ${revision.serial} saved · workspace cache unavailable`:t`Saved · iteration ${revision.serial}`;badge.title=badge.textContent;badge.className='';await historyUI.refresh(document.id,revision.id);}scheduleLibrarySave(document.id,error=>{badge.textContent=t`Library file save failed: ${String(error)}`;badge.title=badge.textContent;badge.className='error';});}
 catch(error){if(token===saveToken){badge.textContent=t('History save failed · keep this window open');badge.title=badge.textContent;badge.className='error';}throw error;}
}
function openAutosave() {
  let raw: string | null = null;
  try { raw = localStorage.getItem(STORAGE_KEY); }
  catch {
    badge.textContent = t('Local storage unavailable · save files to keep your work');
    badge.className = 'error';
  }
  if (raw === null) { start(); return; }
  let doc: CadDocument;
  try { doc = parseDocument(raw); }
  catch (error) { recovery(error, raw, true); return; }
  badge.textContent = t('Restored local project');
  start(doc, raw);
}
openAutosave();
void initializeLibrary().catch(error=>{badge.textContent=t`Library file recovery/save failed: ${String(error)}`;badge.title=badge.textContent;badge.className='error';});
async function prepareToClose(){
  let active:Element|null=document.activeElement;
  while(active?.shadowRoot?.activeElement)active=active.shadowRoot.activeElement;
  if(active instanceof HTMLElement)active.blur();
  flushLocalSnapshot();
  await lastSave;
  await (await historyStore).flush();
  await flushLibrary();
}
if(window.brickwrightDesktop)window.brickwrightPrepareToClose=prepareToClose;
function start(doc?: CadDocument, backup: string | null = null) {
  root.replaceChildren();
  try {
    editor = mountCadEditor(root, {
      workspaceStorage:browserCodeWorkspaceStorage(),
      colorMode,exactLimits,
      modelLibrary:{cache:createModelLibraryBrowserCache(),load:async()=>{
        const {createBundledModelLibraryOptions}=await import('../../shared/model-library-local.js');
        return bundledModelLibrary??=createBundledModelLibraryOptions();
      }},
      document: doc, wasmURL: new URL('../cad-assets/manifold.wasm', import.meta.url).href,
      headerContent:hostActions,surfaceSnap,onSurfaceSnapChange:saveSurfaceSnap,navigationPreset,cameraGestures:swipeGestures(),reverseScroll,softShadows,resizeControls,gridDisplay,rightPane,shapeBrowserLayout,onShapeBrowserLayoutChange:saveShapeBrowser,nativeMenus:desktop.available,
      showTransformReadout:showReadout,onTransformReadoutChange:saveReadout,appearance,
      saveProject:async()=>{if(editor)await saveProject(editor.session.state.document);},
      decodeProject,
      readHistoryFile:async bytes=>{const history=await readPortableHistory(bytes);return history.readDocument(history.project.headId);},
      savedRevisions:{
        list:async()=>{if(!editor)return [];const store=await historyStore;const list=await store.listRevisions(editor.session.state.document.id,{limit:50});return list.map(r=>({id:r.id,serial:r.serial,label:r.label}));},
        read:async id=>(await historyStore).readDocument(id),
      },
      requestOpen:desktop.available?()=>desktop.open('project'):undefined,
      requestImport:desktop.available?()=>desktop.open('geometry'):undefined,
      readClipboard:desktop.available?desktop.readClipboard:undefined,
      writeClipboard:desktop.available?desktop.writeClipboard:undefined,
      onCommandStateChange:desktop.publish,
      onExport: download,
      onOpenInSlicer: desktop.available ? openInSlicer : undefined,
      onSendBambuLan: canSendToBambuLan() ? sendToBambuLan : undefined,
      onBambuSerial: canSendToBambuLan() ? bambuLanSerial : undefined,
      requestNew:async()=>{await lastSave;await (await historyStore).flush();return true;},
      onDocumentChange(document) {
        const prior=restoring;restoring=undefined;
        lastSave=record(document,prior?`Restored iteration ${prior.serial}`:editor?.session.state.label??'Edit',prior?.id);
        return lastSave;
      },
      onError() { /* The editor displays operation failures without replacing the host's save status. */ },
    });
    lastSave=record(editor.session.state.document,'Opened model');void lastSave.catch(()=>{});
  } catch (error) { recovery(error, backup, false); }
}
function recovery(error: unknown, raw: string | null, invalidProject: boolean) {
  // The renderer can fail after attaching a shadow root. Without a slot the
  // host's recovery controls would be present but invisible.
  root.shadowRoot?.replaceChildren(document.createElement('slot'));
  root.dataset.state = 'recovery';
  const panel = document.createElement('section');
  panel.className = 'recovery';
  const title = document.createElement('h1');
  title.textContent = invalidProject ? t('Your saved project needs recovery') : t('The 3D editor could not start');
  const info = document.createElement('p');
  info.setAttribute('role','alert');
  info.textContent = String(error instanceof Error ? error.message : error)
    + (invalidProject ? t('. Your saved data has not been overwritten.') : t('. WebGL 2 and WebAssembly are required.'));
  panel.append(title, info);
  if (raw !== null) {
    const save = document.createElement('button');
    save.textContent = t('Download saved data');
    save.onclick = async () => {
      try { await download({name:'brickwright-cad-recovery.json',bytes:new TextEncoder().encode(raw),mime:'application/json'}); }
      catch (failure) { info.textContent = failure instanceof Error ? failure.message : String(failure); }
    };
    panel.append(save);
  }
  if (invalidProject) {
    const fresh = document.createElement('button');
    fresh.textContent = t('Start fresh');
    fresh.onclick = () => {
      if (!confirm(t('Replace the local autosave? Download any recoverable data first.'))) return;
      // Only a successful mount may replace the old autosave through record().
      start(undefined, raw);
    };
    panel.append(fresh);
  } else {
    const retry = document.createElement('button');
    retry.textContent = t('Retry');
    retry.onclick = () => location.reload();
    panel.append(retry);
  }
  root.replaceChildren(panel);
}
const help = document.querySelector<HTMLDialogElement>('#help-dialog')!;
hostActions.querySelector('#help')!.addEventListener('click', () => help.showModal()); document.querySelector('#close-help')!.addEventListener('click', () => help.close());
if (!window.brickwrightDesktop && !Capacitor.isNativePlatform() && import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => { /* Local file exports remain available. */ });

const licenseDetails=document.querySelector('#licenses')!.parentElement as HTMLDetailsElement;
licenseDetails.addEventListener('toggle',()=>{if(licenseDetails.open)void fetch(new URL('../cad-assets/notices.txt',import.meta.url)).then(r=>{if(!r.ok)throw Error(t('License notices could not be read'));return r.text();}).then(text=>{document.querySelector('#licenses')!.textContent=text;}).catch(error=>{document.querySelector('#licenses')!.textContent=String(error);});});

// A size field in the view is hidden while the model is rebuilt, which leaves the focus nowhere: Undo and
// Redo still belong to the model then. Everywhere else the editor handles its own keys.
document.addEventListener('keydown',event=>{
 const key=event.key.toLowerCase();
 if(event.target!==document.body||!(event.ctrlKey||event.metaKey)||event.altKey||key!=='z'&&key!=='y'||!editor||document.querySelector('dialog[open]')||document.querySelector('#cad-root')?.shadowRoot?.querySelector('dialog[open]'))return;
 event.preventDefault();void editor.executeCommand(key==='y'||event.shiftKey?'redo':'undo');
});
// Browser page gestures must not zoom/scroll the CAD chrome. OrbitControls still
// receives ordinary one/two-pointer gestures within the modeling canvas.
for(const event of ['gesturestart','gesturechange','gestureend'])document.addEventListener(event,e=>e.preventDefault(),{passive:false});
document.addEventListener('touchstart',e=>{if(e.touches.length>=3)e.preventDefault();},{passive:false});
