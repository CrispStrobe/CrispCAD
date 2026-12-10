// SPDX-License-Identifier: BSD-3-Clause
// Insert a kernel lab catalog model (docs/MODEL-LIBRARY.md, "Kernel lab catalog") as editable CAD Script
// code bodies, one per converted assembly part, with one provenance record for the model.
import {t,convertKcadCatalogEntry,kcadCatalogAsset,kcadParameterValues,kernelCADFragment,createCadSession,
 type CadDocument,type KcadCatalog,type KcadCatalogEntry,type KcadCatalogModel,type KcadParameterValues} from '@brickwright/cad-core';
import type {GeometryResult} from './kernel.js';

export interface KcadCatalogInsertOptions {
 /** Evaluate the complete candidate document with the host's geometry kernel. */
 evaluate:(document:CadDocument)=>GeometryResult|Promise<GeometryResult>;
 /** A preset of the model, applied over its defaults. */
 preset?:string;
 /** Parameter values applied over the defaults and the preset. */
 values?:KcadParameterValues;
 signal?:AbortSignal;
 /** Optional notes kept in the provenance record. */
 notes?:string;
}
export interface KcadCatalogInsertResult {ids:string[];parts:number;skipped:{name:string;reason:string}[];values:KcadParameterValues}

/** The fragment the model inserts: code bodies (one per part) referencing one provenance record (kernelCADFragment). */
export async function kcadCatalogFragment(catalog:KcadCatalog,model:KcadCatalogModel,entry:KcadCatalogEntry,options:Pick<KcadCatalogInsertOptions,'preset'|'values'|'notes'>={}):Promise<{fragment:CadDocument;skipped:{name:string;reason:string}[];values:KcadParameterValues}>{
 if(entry.id!==model.id)throw new Error(t('Catalog entry and model differ'));
 const values=kcadParameterValues(entry,options.preset,options.values),converted=await convertKcadCatalogEntry(entry,values);
 const asset=kcadCatalogAsset(catalog,model,entry);
 const changed=Object.entries(values).filter(([name,value])=>entry.params.find(p=>p.name===name)?.default!==value);
 const notes=[
  `Converted at ${changed.length?`parameters ${JSON.stringify(Object.fromEntries(changed))}`:'the default parameters'}${options.preset?` (preset ${options.preset})`:''} into ${converted.parts.length} CAD Script code bod${converted.parts.length===1?'y':'ies'}.`,
  converted.skippedParts.length?`Parts over CAD Script limits left out: ${converted.skippedParts.map(p=>p.name).join(', ')}.`:'',
  options.notes?.trim()??'',
 ].filter(Boolean).join(' ').replace(/[\u0000-\u001f]/g,' ').slice(0,4000);
 const fragment=kernelCADFragment(converted,model.title,{provenance:{asset,selectedFile:asset.original,modificationNotes:notes}});
 return {fragment,skipped:converted.skippedParts,values};
}

/** Convert, evaluate the candidate in a trial session, then insert as one Undo step (selected). */
export async function insertKcadCatalogModel(session:ReturnType<typeof createCadSession>,catalog:KcadCatalog,model:KcadCatalogModel,entry:KcadCatalogEntry,options:KcadCatalogInsertOptions):Promise<KcadCatalogInsertResult>{
 options.signal?.throwIfAborted();
 const initial=session.state,{fragment,skipped,values}=await kcadCatalogFragment(catalog,model,entry,options);
 const trial=createCadSession(initial.document);
 try{
  trial.insert(fragment,[0,0,0],{label:'Insert catalog model'});
  options.signal?.throwIfAborted();
  const inserted=new Set(trial.state.selection),evaluated=await options.evaluate(trial.state.document);
  const bodies=evaluated.bodies.filter(body=>inserted.has(body.id));
  if(bodies.length!==fragment.roots.length||bodies.some(body=>!Number.isFinite(body.volume)||body.volume<=0||!body.indices.length))throw new Error(t('The catalog model did not produce a finite positive-volume body for every part.'));
 }finally{trial.dispose();}
 options.signal?.throwIfAborted();
 if(session.state.document!==initial.document||session.state.revision!==initial.revision)throw new Error(t('Project changed during model library insertion; retry against the current revision.'));
 session.insert(fragment,[0,0,0],{label:'Insert catalog model'});
 return {ids:[...session.state.selection],parts:fragment.roots.length,skipped,values};
}
