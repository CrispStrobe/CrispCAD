// SPDX-License-Identifier: BSD-3-Clause
import {drawingDetailMagnifications,t,validDrawingDetail} from '@brickwright/cad-core';
import type {DrawingDetail,DrawingInputs,SketchPoint} from '@brickwright/cad-core';
import type {DrawingLayout} from './drawing-layout.js';

export function mountDrawingDetailControls(
 parent:HTMLElement,saved:DrawingInputs|undefined,exact:HTMLInputElement,section:HTMLInputElement,
 label:(text:string,control:HTMLInputElement|HTMLSelectElement,parent:HTMLElement)=>void,
){
 const panel=document.createElement('details'),summary=document.createElement('summary');
 panel.className='drawing-dimensions drawing-detail-controls';
 summary.textContent=t('Detail view and center marks');
 panel.open=!!(saved?.centerMarks||saved?.detail);
 panel.append(summary);
 const marks=document.createElement('input'),enabled=document.createElement('input');
 marks.type=enabled.type='checkbox';
 marks.checked=!!saved?.centerMarks;enabled.checked=!!saved?.detail;
 label('Center marks and bolt circles',marks,panel);
 label('Show detail view',enabled,panel);
 const hint=document.createElement('small');
 panel.append(hint);

 const fields=document.createElement('div'),view=document.createElement('select'),magnification=document.createElement('select');
 view.add(new Option(t('Top (X, Y)'),'0'));
 view.add(new Option(t('Front (X, Z)'),'1'));
 view.add(new Option(t('Right (Y, Z)'),'2'));
 for(const factor of drawingDetailMagnifications)magnification.add(new Option(factor+'×',String(factor)));
 view.value=String(saved?.detail?.view??0);
 magnification.value=String(saved?.detail?.magnification??2);
 label('Detail source view',view,fields);
 const coordinates=document.createElement('div'),u=document.createElement('input'),v=document.createElement('input');
 const radius=document.createElement('input');
 for(const field of [u,v,radius]){field.type='number';field.step='any';}
 u.value=String(saved?.detail?.center[0]??0);
 v.value=String(saved?.detail?.center[1]??0);
 radius.value=String(saved?.detail?.radius??5);
 const axes=[['Detail center X (mm)','Detail center Y (mm)'],
  ['Detail center X (mm)','Detail center Z (mm)'],['Detail center Y (mm)','Detail center Z (mm)']] as const;
 let viewIndex=Number(view.value) as DrawingDetail['view'],initialized=!!saved?.detail;
 label(axes[viewIndex][0],u,coordinates);label(axes[viewIndex][1],v,coordinates);
 fields.append(coordinates);
 label('Detail radius (mm)',radius,fields);
 label('Detail magnification',magnification,fields);
 const pick=document.createElement('button');pick.type='button';
 pick.textContent=t('Pick detail center');
 pick.setAttribute('aria-pressed','false');
 fields.append(pick);panel.append(fields);parent.append(panel);

 const sync=()=>{
  marks.disabled=!exact.checked&&!marks.checked;
  enabled.disabled=(!exact.checked||section.checked)&&!enabled.checked;
  fields.hidden=!enabled.checked;
  hint.textContent=!exact.checked?t('Turn on Exact edges (B-rep) to use detail views and center marks.'):
   section.checked?t('Turn off the section to use a detail view.'):
   t('Detail view replaces the isometric view.');
 };
 const writeCenter=([x,y]:SketchPoint)=>{
  u.value=String(Number(x.toFixed(2)));
  v.value=String(Number(y.toFixed(2)));
 };
 const viewBounds=(layout:DrawingLayout|undefined)=>layout?.detailViews?.[viewIndex];
 return {
  pick,
  sync,
  read():Pick<DrawingInputs,'centerMarks'|'detail'>{
   if((enabled.checked||marks.checked)&&!exact.checked)
    throw new Error(t('Turn on Exact edges (B-rep) or clear the detail view and center marks.'));
   if(enabled.checked&&section.checked)
    throw new Error(t('Clear the detail view or the section. Both use the same corner of the sheet.'));
   const result:Pick<DrawingInputs,'centerMarks'|'detail'>=marks.checked?{centerMarks:true}:{};
   if(enabled.checked){
    const x=u.valueAsNumber,y=v.valueAsNumber,r=radius.valueAsNumber;
    const detail={view:viewIndex,center:[x,y],radius:r,magnification:drawingDetailMagnifications[magnification.selectedIndex]};
    if(!validDrawingDetail(detail))throw new Error(t('Enter the detail center and a radius of at least 0.01 mm.'));
    result.detail=detail;
   }
   return result;
  },
  bind(layout:()=>DrawingLayout|undefined,render:()=>void){
   const centerInView=(initializeRadius:boolean)=>{
    const sheet=layout(),bounds=viewBounds(sheet);
    if(!sheet||!bounds)return;
    const {width,height,origin}=bounds;
    writeCenter([origin[0]+width/(2*sheet.factor),origin[1]+height/(2*sheet.factor)]);
    if(initializeRadius)radius.value=String(Math.max(.01,Number((Math.min(width,height,20)/(4*sheet.factor)).toFixed(2))));
   };
   enabled.onchange=()=>{
    if(enabled.checked&&!initialized){centerInView(true);initialized=true;}
    render();
   };
   view.onchange=()=>{
    viewIndex=Number(view.value) as DrawingDetail['view'];
    for(const [index,input] of [u,v].entries()){
     const name=t(axes[viewIndex][index]);
     input.setAttribute('aria-label',name);
     input.parentElement!.firstChild!.textContent=name;
    }
    centerInView(false);render();
   };
   marks.onchange=magnification.onchange=render;
   u.oninput=v.oninput=radius.oninput=render;
  },
  canPick(layout:DrawingLayout|undefined){return enabled.checked&&!!viewBounds(layout);},
  pickAt(x:number,y:number,layout:DrawingLayout){
   const bounds=viewBounds(layout);
   if(!bounds||x<bounds.left||y<bounds.bottom||x>bounds.left+bounds.width||y>bounds.bottom+bounds.height)return false;
   writeCenter([bounds.origin[0]+(x-bounds.left)/layout.factor,bounds.origin[1]+(y-bounds.bottom)/layout.factor]);
   return true;
  },
 };
}
