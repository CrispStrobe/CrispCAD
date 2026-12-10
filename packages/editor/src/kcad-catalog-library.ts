// SPDX-License-Identifier: BSD-3-Clause
// The kernel lab catalog in the model library (docs/MODEL-LIBRARY.md, "Kernel lab catalog"): loading the
// catalog, kit bundles and thumbnail sprites on demand, thumbnails, and the details pane of one model.
import {t,readKcadCatalog,readKcadCatalogKit,verifyKcadCatalogSprite,kcadCatalogAsset,kcadParameterValues} from '@brickwright/cad-core';
import type {CadDocument,CadSession,KcadCatalog,KcadCatalogEntry,KcadCatalogKitBundle,KcadCatalogModel,KcadParameterValues} from '@brickwright/cad-core';
import {insertKcadCatalogModel} from '@brickwright/cad-geometry';
import type {GeometryResult} from '@brickwright/cad-geometry';

/** Where a host keeps the catalog files (scripts/kcad-catalog-assets.js serves the bundled ones). Nothing is
 * read before the model library opens. */
export interface KcadCatalogSource {
 /** The catalog file, `catalog.json.gz`. */
 catalog():Promise<Uint8Array>;
 /** A file the catalog names: `kits/<kit>.json.gz` or `thumbs/<kit>.webp`. */
 file(name:string):Promise<Uint8Array>;
}
export interface KcadCatalogBrowser {
 readonly catalog:KcadCatalog|undefined;
 load():Promise<KcadCatalog>;
 kit(id:string):Promise<KcadCatalogKitBundle>;
 kitTitle(id:string):string;
 /** A tile of the kit sprite, filled when it scrolls into view. */
 thumbnail(model:KcadCatalogModel,label:string):HTMLElement;
 dispose():void;
}

const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};

export function createKcadCatalogBrowser(source:KcadCatalogSource):KcadCatalogBrowser{
 let catalog:KcadCatalog|undefined,loading:Promise<KcadCatalog>|undefined,disposed=false;
 const kits=new Map<string,Promise<KcadCatalogKitBundle>>(),sprites=new Map<string,Promise<string>>(),urls:string[]=[];
 const pending=new WeakMap<Element,KcadCatalogModel>();
 const sprite=(kit:string)=>{
  let url=sprites.get(kit);
  if(!url){
   const entry=catalog!.kits.find(k=>k.id===kit)!;
   url=source.file(entry.thumbnails.file).then(async bytes=>{await verifyKcadCatalogSprite(catalog!,kit,bytes);const href=URL.createObjectURL(new Blob([bytes.slice().buffer as ArrayBuffer],{type:'image/webp'}));if(disposed)URL.revokeObjectURL(href);else urls.push(href);return href;});
   url.catch(()=>sprites.delete(kit));sprites.set(kit,url);
  }
  return url;
 };
 const paint=(element:HTMLElement,model:KcadCatalogModel)=>{
  const kit=catalog?.kits.find(k=>k.id===model.kit);if(!kit)return;
  const {columns,rows}=kit.thumbnails,column=model.tile%columns,row=Math.floor(model.tile/columns);
  sprite(model.kit).then(href=>{if(disposed||!element.isConnected&&!element.parentNode)return;
   element.style.backgroundImage=`url("${href}")`;element.style.backgroundSize=`${columns*100}% ${rows*100}%`;
   element.style.backgroundPosition=`${columns>1?column/(columns-1)*100:0}% ${rows>1?row/(rows-1)*100:0}%`;element.dataset.loaded='';
  }).catch(()=>{element.title=t('Preview unavailable');});
 };
 const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting)continue;observer?.unobserve(entry.target);const model=pending.get(entry.target);pending.delete(entry.target);if(model)paint(entry.target as HTMLElement,model);}},{rootMargin:'96px'}):null;
 return {
  get catalog(){return catalog;},
  load(){
   if(catalog)return Promise.resolve(catalog);
   loading??=source.catalog().then(readKcadCatalog).then(value=>{catalog=value;return value;}).finally(()=>{loading=undefined;});
   return loading;
  },
  kit(id){
   let kit=kits.get(id);
   if(!kit){const entry=catalog?.kits.find(k=>k.id===id);if(!entry)return Promise.reject(new Error(t`Unknown model catalog kit ${id}`));kit=source.file(entry.bundle.file).then(bytes=>readKcadCatalogKit(catalog!,id,bytes));kit.catch(()=>kits.delete(id));kits.set(id,kit);}
   return kit;
  },
  kitTitle(id){return catalog?.kits.find(k=>k.id===id)?.title??id;},
  thumbnail(model,label){
   const tile=el('span');tile.className='kcad-thumb';tile.setAttribute('role','img');tile.setAttribute('aria-label',label);tile.dataset.kcadThumb=`${model.kit}/${model.id}`;
   if(observer){pending.set(tile,model);observer.observe(tile);}else queueMicrotask(()=>paint(tile,model));
   return tile;
  },
  dispose(){disposed=true;observer?.disconnect();for(const href of urls)URL.revokeObjectURL(href);urls.length=0;},
 };
}

export interface KcadCatalogDetailsContext {
 browser:KcadCatalogBrowser;
 session:CadSession;
 evaluate:(document:CadDocument)=>Promise<GeometryResult>;
 licenceText?:string;
 /** True while another library action runs; the insert button waits. */
 busy():boolean;
 /** Library-wide busy state and status line. */
 setBusy(busy:boolean):void;
 status(message:string):void;
 inserted():Promise<void>;
 signal():AbortSignal;
 isDisposed():boolean;
}

const link=(label:string,url:string)=>{const a=el('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;};

/** Render the details of one catalog model into `details`: preview, description, parameters and presets,
 * insertion, licence and provenance. */
export function renderKcadCatalogDetails(details:HTMLElement,model:KcadCatalogModel,context:KcadCatalogDetailsContext):void{
 const {browser}=context,catalog=browser.catalog!;
 const preview=el('div');preview.className='model-library-preview';preview.append(browser.thumbnail(model,model.title));
 const meta=el('div');meta.className='model-library-meta';const badge=el('span','CC0-1.0');badge.className='licence-tag';badge.dataset.licence='CC0-1.0';meta.append(el('h3',model.title),badge);
 details.append(preview,meta,el('small',t`${browser.kitTitle(model.kit)} kit · kernel lab catalog`),el('p',model.description));
 const statusLine=el('p');statusLine.className='library-eligibility';
 if(model.status==='refused')statusLine.textContent=t`Not insertable: ${model.reason??''}`;
 else if(model.status==='partial')statusLine.textContent=t`Parts over CAD Script limits are left out: ${(model.skipped??[]).join(', ')}`;
 const form=el('div');form.className='kcad-parameters';form.setAttribute('aria-label',t('Model parameters'));
 const notesLabel=el('label',t('Notes (optional)')),notes=el('input');notes.type='text';notes.maxLength=1000;notes.placeholder=t('Notes (optional)');notes.setAttribute('aria-label',t('Incorporation modification notes'));notesLabel.className='library-notes';notesLabel.append(notes);
 const insert=el('button',t('Insert editable CAD Script'));insert.type='button';insert.className='primary library-insert';insert.disabled=true;
 const technical=el('div'),licence=el('section');licence.className='model-library-licence';
 details.append(form,statusLine,notesLabel,insert,licence);
 const advanced=el('details');advanced.className='model-library-technical';advanced.append(el('summary',t('Technical details')),technical);details.append(advanced);
 if(model.status==='refused')return;
 let entry:KcadCatalogEntry|undefined,preset:string|undefined;const values:KcadParameterValues={};
 const refresh=()=>{insert.disabled=!entry||context.busy();};
 form.append(el('p',t('Loading kit…')));
 browser.kit(model.kit).then(bundle=>{
  if(context.isDisposed()||!details.isConnected)return;
  entry=bundle.models.find(m=>m.id===model.id);form.replaceChildren();
  if(!entry){statusLine.textContent=t('This model is missing from its kit bundle.');return;}
  const asset=kcadCatalogAsset(catalog,model,entry),current=entry;
  const text=el('textarea');text.readOnly=true;text.setAttribute('aria-label',t('Licence & attribution'));text.value=`${asset.licence.attribution}\n\n${context.licenceText??''}`.trim();
  const links=el('nav');links.append(link(t('Original source'),asset.sourceUrl),link(t('Licence evidence'),asset.licence.evidenceUrl));
  licence.append(el('h4',t('Licence & attribution')),text,links);
  technical.append(el('p',`${entry.path} · ${entry.sourceBytes} B`),el('pre',`SHA-256 ${entry.sourceSha256}\n${catalog.source.repository}@${catalog.source.commit}`),el('p',t`${model.parts} parts at the default parameters.`));
  const controls=new Map<string,HTMLInputElement|HTMLSelectElement>();
  const show=()=>{const shown=kcadParameterValues(current,preset,values);for(const p of current.params){const control=controls.get(p.name);if(!control)continue;const value=shown[p.name];if(control instanceof HTMLInputElement&&control.type==='checkbox')control.checked=value===true;else control.value=String(value);}};
  const presetNames=Object.keys(entry.presets);
  if(presetNames.length){
   const label=el('label',t('Preset')),select=el('select');select.setAttribute('aria-label',t('Preset'));
   const none=el('option',t('Defaults'));none.value='';select.append(none);for(const name of presetNames){const option=el('option',name);option.value=name;select.append(option);}
   select.onchange=()=>{preset=select.value||undefined;for(const key of Object.keys(values))delete values[key];show();};label.append(select);form.append(label);
  }
  for(const p of entry.params){
   const label=el('label',p.label);let control:HTMLInputElement|HTMLSelectElement;
   if(p.type==='choice'){const select=el('select');for(const choice of p.choices){const option=el('option',choice);option.value=choice;select.append(option);}control=select;select.onchange=()=>{values[p.name]=select.value;};}
   else{const input=el('input');control=input;
    if(p.type==='number'){input.type='number';input.min=String(p.min);input.max=String(p.max);input.step=String(p.step);input.inputMode='decimal';input.onchange=()=>{const n=Number(input.value);if(Number.isFinite(n))values[p.name]=n;show();};}
    else if(p.type==='color'){input.type='color';input.oninput=()=>{values[p.name]=input.value;};}
    else{input.type='checkbox';input.onchange=()=>{values[p.name]=input.checked;};label.className='kcad-check';}}
   control.setAttribute('aria-label',p.label);control.dataset.kcadParam=p.name;controls.set(p.name,control);
   if(p.type==='boolean')label.prepend(control);else label.append(control);form.append(label);
  }
  show();refresh();
 }).catch(error=>{if(!context.isDisposed())statusLine.textContent=error instanceof Error?error.message:String(error);});
 insert.onclick=async()=>{
  if(insert.disabled||!entry)return;
  context.setBusy(true);insert.disabled=true;notes.disabled=true;context.status(t('Converting catalog model…'));
  try{
   const result=await insertKcadCatalogModel(context.session,catalog,model,entry,{preset,values,notes:notes.value,signal:context.signal(),evaluate:async doc=>{const r=await context.evaluate(doc);if(context.isDisposed())throw new Error(t('Editor was disposed'));return r;}});
   context.status(result.skipped.length?t`Inserted ${result.parts} editable parts with provenance; left out over CAD Script limits: ${result.skipped.map(p=>p.name).join(', ')}`:t`Inserted ${result.parts} editable parts with provenance.`);
   try{await context.inserted();}catch{if(!context.isDisposed())context.status(t('Model inserted with provenance; viewport refresh failed. Close this panel to inspect the editor status.'));}
  }catch(error){if(!context.isDisposed())context.status(error instanceof Error?error.message:String(error));}
  finally{context.setBusy(false);notes.disabled=false;refresh();}
 };
}
