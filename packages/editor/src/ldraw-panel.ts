// SPDX-License-Identifier: BSD-3-Clause
// LDraw in the editor: where library files come from (a picked complete.zip, a picked library
// folder, or the online mirror once the user allows it) and the dialog that inserts a library part
// by number. The choice is kept for this visit only; nothing is fetched before "Use the online
// library" is pressed (or a command says --online).
import {t} from '@brickwright/cad-core';
import {iconButton} from './icons.js';
import type {Vec3} from '@brickwright/cad-core';
import {LDRAW_MIRROR_URL,blobSource,entriesLdrawLibrary,openLdrawMirror,openZipLdrawLibrary} from '@brickwright/cad-geometry';
import type {LdrawLibrary} from '@brickwright/cad-geometry';

const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const e=document.createElement(tag);if(className)e.className=className;if(text!==undefined)e.textContent=text;return e;};
export interface LdrawPartChoice {part:string;solid:boolean;at?:Vec3}
export interface LdrawPanelHost {
 /** Inserts the part and returns the report; failures are shown in the dialog. */
 insert(choice:LdrawPartChoice):Promise<string>;
}
export function mountLdrawPanel(shell:HTMLElement,host:LdrawPanelHost){
 let library:LdrawLibrary|undefined,mirror:Promise<LdrawLibrary>|undefined,busy=false,waiting:((library:LdrawLibrary|undefined)=>void)|undefined;
 const dialog=el('dialog','export-dialog manufacturing-dialog inspection-dialog ldraw-dialog');dialog.dataset.inspection='ldraw';
 const title=el('h2'),partFields=el('div','manufacturing-settings'),status=el('div','manufacturing-results');status.setAttribute('aria-live','polite');
 const partLabel=el('label','',t('Part number')),part=el('input');part.type='text';part.maxLength=68;part.autocapitalize='off';part.autocomplete='off';part.spellcheck=false;part.placeholder='3001';partLabel.append(part);
 const solidLabel=el('label','manufacturing-toggle'),solid=el('input');solid.type='checkbox';solidLabel.append(solid,document.createTextNode(' '+t('Solid body (printed, exported and checked for interference)')));
 partLabel.title=t('A part from the LDraw library, such as 3001 (brick 2 × 4), 3700 (Technic brick with hole) or 2780 (Technic pin), as a reference to design and check against. References are never printed or exported.');partFields.append(partLabel,solidLabel);
 const source=el('section'),current=el('p');source.setAttribute('aria-label',t('LDraw library'));
 // One line; the full privacy note (what is downloaded, what the server sees) is its tooltip.
 const online=el('p','',t('Online: only part files are fetched; your model is not sent.'));online.title=t`The online library is the ldraw-stl mirror of the LDraw.org Parts Library (${LDRAW_MIRROR_URL}). Pressing the button downloads its file index (about 1.6 MB) and then only the files each part needs. The names of those files are visible to that server; your model is not sent.`;
 const zipInput=el('input');zipInput.type='file';zipInput.accept='.zip';zipInput.hidden=true;zipInput.setAttribute('aria-label',t('LDraw library ZIP'));
 const folderInput=el('input');folderInput.type='file';folderInput.hidden=true;folderInput.setAttribute('aria-label',t('LDraw library folder'));folderInput.setAttribute('webkitdirectory','');
 const button=(text:string,action:()=>void,className='')=>{const b=el('button',className,text);b.type='button';b.onclick=action;return b;};
 const zipButton=button(t('Choose complete.zip…'),()=>zipInput.click()),folderButton=button(t('Choose LDraw folder…'),()=>folderInput.click()),onlineButton=button(t('Use the online library'),()=>{void choose(openOnline);});
 folderButton.hidden=!('webkitdirectory' in folderInput);
 const choices=el('div','manufacturing-settings');choices.append(zipButton,folderButton,onlineButton);
 source.append(el('h3','',t('LDraw library')),current,choices,online,zipInput,folderInput);
 const footer=el('footer'),close=iconButton('Close',t('Close'),()=>finish(),'dialog-close'),insert=button(t('Insert part'),()=>{void run();},'primary');footer.append(insert);
 const head=el('header','dialog-head');head.append(title,close);dialog.append(head,partFields,source,status,footer);dialog.addEventListener('keydown',event=>event.stopPropagation());shell.append(dialog);
 const show=(text:string,error=false)=>status.replaceChildren(...text.split('\n').map(line=>el('p',error?'manufacturing-error':'',line)));
 function refresh(){
  current.textContent=library?t`In use: ${library.label}`:t('No library chosen yet. The official library is complete.zip from library.ldraw.org.');
  for(const b of [zipButton,folderButton,onlineButton])b.disabled=busy;
  insert.disabled=busy||!library;insert.hidden=!!waiting;partFields.hidden=!!waiting;
 }
 function finish(){const done=waiting;waiting=undefined;if(dialog.open)dialog.close();done?.(undefined);}
 dialog.addEventListener('cancel',event=>{event.preventDefault();finish();});
 const openOnline=()=>mirror??=openLdrawMirror().catch(error=>{mirror=undefined;throw error;});
 async function choose(open:()=>Promise<LdrawLibrary>){
  if(busy)return;busy=true;refresh();show(t('Opening the LDraw library…'));
  try{library=await open();show('');const done=waiting;if(done){waiting=undefined;if(dialog.open)dialog.close();done(library);}}
  catch(error){show(error instanceof Error?error.message:String(error),true);}
  finally{busy=false;refresh();}
 }
 zipInput.onchange=()=>{const file=zipInput.files?.[0];zipInput.value='';if(file)void choose(()=>openZipLdrawLibrary(blobSource(file),file.name));};
 folderInput.onchange=()=>{
  const files=[...folderInput.files??[]];folderInput.value='';if(!files.length)return;
  void choose(async()=>{
   const name=files[0].webkitRelativePath.split('/')[0]||t('LDraw library folder'),found=entriesLdrawLibrary(files.filter(f=>/\.(dat|ldr|mpd)$/i.test(f.name)).map(f=>[f.webkitRelativePath||f.name,()=>f.text()] as const),name);
   if(!files.some(f=>/(^|\/)(parts|p)\/[^/]+\.dat$/i.test(f.webkitRelativePath)))throw new Error(t`${name} holds no LDraw parts folder.`);
   return found;
  });
 };
 async function run(){
  if(busy||!library)return;
  if(!part.value.trim()){show(t('Enter a part number, for example 3001.'),true);part.focus();return;}
  busy=true;refresh();show(t('Reading the LDraw files…'));
  try{show(await host.insert({part:part.value,solid:solid.checked}));}
  catch(error){show(error instanceof Error?error.message:String(error),true);}
  finally{busy=false;refresh();}
 }
 part.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();void run();}});
 return {
  /** Insert LDraw part…: number, reference or solid, and the library. */
  open(){title.textContent=t('Insert LDraw part');dialog.setAttribute('aria-label',title.textContent);show('');refresh();if(!dialog.open)dialog.showModal();part.focus();},
  get library(){return library;},
  /** The online mirror, opened because a command said --online. */
  online:openOnline,
  /** The library in use, or the one the user now chooses; undefined when they close the dialog. */
  async require(reason:string):Promise<LdrawLibrary|undefined>{
   if(library)return library;
   if(dialog.open)finish();
   title.textContent=t('Choose the LDraw library');dialog.setAttribute('aria-label',title.textContent);
   return new Promise(resolve=>{waiting=resolve;show(reason);refresh();dialog.showModal();});
  },
  dispose(){const done=waiting;waiting=undefined;done?.(undefined);dialog.remove();}
 };
}
