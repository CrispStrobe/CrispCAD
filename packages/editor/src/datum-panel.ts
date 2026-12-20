// SPDX-License-Identifier: BSD-3-Clause
// Reusable Datum Planes dialog (PLAN.md P44g): create offset/angled construction planes
// for sketches and extrusions/revolutions.
import {t} from '@brickwright/cad-core';
import type {CadSession,SketchPlane} from '@brickwright/cad-core';

export interface DatumPanelHandle {
 readonly active:boolean;
 open():void;
 close():void;
 dispose():void;
}

export function mountDatumPanel(host:HTMLElement,options:{session:CadSession;say(text:string):void}):DatumPanelHandle{
 const {session,say}=options;
 let panel:HTMLElement|undefined;
 const close=()=>{panel?.remove();panel=undefined;};
 function renderList(container:HTMLElement){
  container.replaceChildren();
  const planes=Object.values(session.state.document.datumPlanes??{});
  if(!planes.length){
   const empty=document.createElement('p');empty.className='hint';empty.textContent=t('No datum planes yet. Add one below, then choose it in the Sketch dialog.');
   container.append(empty);return;
  }
  for(const p of planes){
   const row=document.createElement('div');row.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid var(--border);';
   const info=document.createElement('span');
   const tilt=p.angleX||p.angleY||p.angleZ?` · tilt ${p.angleX??0}°/${p.angleY??0}°/${p.angleZ??0}°`:'';
   info.textContent=`${p.name} (${p.base} ${Number(p.offset)>=0?'+':''}${p.offset} mm${tilt})`;
   const del=document.createElement('button');del.type='button';del.textContent=t('Delete');
   del.onclick=()=>{
    try{session.deleteDatumPlane(p.id);say(t`Deleted datum plane ${p.name}.`);renderList(container);}
    catch(err){say(err instanceof Error?err.message:String(err));}
   };
   row.append(info,del);container.append(row);
  }
 }
 function open(){
  close();
  panel=document.createElement('div');
  panel.className='panel modal datum-panel';
  panel.setAttribute('role','dialog');
  panel.setAttribute('aria-label',t('Datum planes'));
  const head=document.createElement('div');head.className='panel-head';
  const title=document.createElement('h3');title.textContent=t('Datum planes');
  const closeBtn=document.createElement('button');closeBtn.type='button';closeBtn.textContent='×';closeBtn.setAttribute('aria-label',t('Close'));closeBtn.onclick=close;
  head.append(title,closeBtn);

  const body=document.createElement('div');body.className='panel-body';
  const list=document.createElement('div');renderList(list);

  const form=document.createElement('form');form.style.cssText='display:grid;gap:8px;margin-top:10px;';
  const nameIn=document.createElement('input');nameIn.type='text';nameIn.placeholder=t('e.g. Top offset plane');
  const nameLbl=document.createElement('label');nameLbl.textContent=t('Name');nameLbl.append(nameIn);

  const baseSel=document.createElement('select');
  for(const p of ['XY','XZ','YZ'] as SketchPlane[]){const o=document.createElement('option');o.value=p;o.textContent=p;baseSel.append(o);}
  const baseLbl=document.createElement('label');baseLbl.textContent=t('Base plane');baseLbl.append(baseSel);

  const offIn=document.createElement('input');offIn.type='number';offIn.step='1';offIn.value='20';
  const offLbl=document.createElement('label');offLbl.textContent=t('Offset (mm)');offLbl.append(offIn);

  const tiltRow=document.createElement('div');tiltRow.style.cssText='display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;';
  const mkTilt=(lbl:string)=>{const i=document.createElement('input');i.type='number';i.step='5';i.value='0';const l=document.createElement('label');l.textContent=lbl;l.append(i);tiltRow.append(l);return i;};
  const tx=mkTilt('Tilt X (°)'),ty=mkTilt('Tilt Y (°)'),tz=mkTilt('Tilt Z (°)');

  const addBtn=document.createElement('button');addBtn.type='submit';addBtn.className='primary';addBtn.textContent=t('Add datum plane');
  form.onsubmit=e=>{
   e.preventDefault();
   try{
    const id=session.addDatumPlane({
     base:baseSel.value as SketchPlane,
     offset:Number(offIn.value)||0,
     angleX:Number(tx.value)||0,
     angleY:Number(ty.value)||0,
     angleZ:Number(tz.value)||0,
     name:nameIn.value.trim()||undefined,
    });
    const created=session.state.document.datumPlanes![id];
    say(t`Added datum plane ${created.name} (${created.base} offset ${String(created.offset)} mm).`);
    nameIn.value='';renderList(list);
   }catch(err){say(err instanceof Error?err.message:String(err));}
  };
  form.append(nameLbl,baseLbl,offLbl,tiltRow,addBtn);
  body.append(list,form);
  panel.append(head,body);
  host.append(panel);
 }
 return {get active(){return !!panel;},open,close,dispose:close};
}
