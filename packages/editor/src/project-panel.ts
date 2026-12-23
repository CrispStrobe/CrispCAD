// SPDX-License-Identifier: BSD-3-Clause
// Cross-body master-sketch projection dialog (PLAN.md P44h).
import {buildProjectedSketchProfile,isOpenProfile,t} from '@brickwright/cad-core';
import type {CadSession,SketchPlacement,SketchPlane} from '@brickwright/cad-core';

export interface ProjectSketchPanelHandle {
 readonly active:boolean;
 open():void;
 close():void;
 dispose():void;
}

export function mountProjectSketchPanel(host:HTMLElement,options:{session:CadSession;say(text:string):void}):ProjectSketchPanelHandle{
 const {session,say}=options;
 let panel:HTMLElement|undefined;
 const close=()=>{panel?.remove();panel=undefined;};
 function open(){
  close();
  const doc=session.state.document;
  const closedSketches=Object.values(doc.sketches??{}).filter(s=>!isOpenProfile(s.profile));
  panel=document.createElement('div');
  panel.className='panel modal project-sketch-panel';
  panel.setAttribute('role','dialog');
  panel.setAttribute('aria-label',t('Project master sketch'));
  const head=document.createElement('div');head.className='panel-head';
  const title=document.createElement('h3');title.textContent=t('Project master sketch');
  const closeBtn=document.createElement('button');closeBtn.type='button';closeBtn.textContent='×';closeBtn.setAttribute('aria-label',t('Close'));closeBtn.onclick=close;
  head.append(title,closeBtn);

  const body=document.createElement('div');body.className='panel-body';
  if(!closedSketches.length){
   const empty=document.createElement('p');empty.className='hint';empty.textContent=t('Create a closed sketch first, then project it onto another plane or datum plane.');
   body.append(empty);panel.append(head,body);host.append(panel);return;
  }
  const form=document.createElement('form');form.style.cssText='display:grid;gap:8px;';
  const srcSel=document.createElement('select');
  for(const s of closedSketches){const o=document.createElement('option');o.value=s.id;o.textContent=s.name;srcSel.append(o);}
  const srcLbl=document.createElement('label');srcLbl.textContent=t('Source sketch');srcLbl.append(srcSel);

  const planeSel=document.createElement('select');
  for(const p of ['XY','XZ','YZ'] as SketchPlane[]){const o=document.createElement('option');o.value=p;o.textContent=p;planeSel.append(o);}
  for(const dp of Object.values(doc.datumPlanes??{})){const o=document.createElement('option');o.value=`datum:${dp.id}`;o.textContent=`${dp.name} (${dp.base} ${dp.offset} mm)`;planeSel.append(o);}
  const planeLbl=document.createElement('label');planeLbl.textContent=t('Target plane');planeLbl.append(planeSel);

  const offIn=document.createElement('input');offIn.type='number';offIn.step='0.1';offIn.value='0';
  const offLbl=document.createElement('label');offLbl.textContent=t('Clearance offset (mm)');offLbl.append(offIn);

  const extIn=document.createElement('input');extIn.type='number';extIn.step='1';extIn.value='0';
  const extLbl=document.createElement('label');extLbl.textContent=t('Optional extrude height (mm, 0 = sketch only)');extLbl.append(extIn);

  const btn=document.createElement('button');btn.type='submit';btn.className='primary';btn.textContent=t('Project sketch');
  form.onsubmit=e=>{
   e.preventDefault();
   try{
    const cur=session.state.document;
    const src=cur.sketches![srcSel.value];
    const offset=Number(offIn.value)||0;
    const profile=buildProjectedSketchProfile(cur,src.id,offset);
    const plane:SketchPlacement=planeSel.value.startsWith('datum:')?{datum:planeSel.value.slice(6)}:planeSel.value as SketchPlane;
    const height=Number(extIn.value)||0;
    if(height>0){
     const made=session.addSketchExtrusion(profile,{name:`${src.name} projected`,plane,distance:height});
     say(t`Projected ${src.name} and extruded ${session.state.document.nodes[made].name}.`);
    }else{
     session.addSketch(profile,{name:`${src.name} projected`,plane});
     say(t`Projected ${src.name} onto target plane.`);
    }
    close();
   }catch(err){say(err instanceof Error?err.message:String(err));}
  };
  form.append(srcLbl,planeLbl,offLbl,extLbl,btn);
  body.append(form);
  panel.append(head,body);
  host.append(panel);
 }
 return {get active(){return !!panel;},open,close,dispose:close};
}
