// SPDX-License-Identifier: BSD-3-Clause
// Sheet: a plate of sheet metal from a closed sketch, a rectangle or a flat body. Material and thickness;
// inside radius and K-factor follow from them and can be changed under More. No window over the model: the
// panel takes the side panel's place (a low sheet at the bottom of a narrow editor), the plate shows at once.
import {commitSheetPlate,createCadSession,defaultPartPhysics,featureValue,isOpenProfile,newId,runExactFeatureCommand,t} from '@brickwright/cad-core';
import type {CadDocument,CadSession,ExactCommandHost,ExactFeatureSettings,FeatureScalar,PartPhysics,PlanarSketch,SheetKFactor} from '@brickwright/cad-core';
import type {GeometryResult} from '@brickwright/cad-geometry';
import {toolIcon} from './icons.js';
import {choiceField,readKFactor,sheetFailure,textField} from './sheet-metal-tools.js';
import type {ToolPreview} from './tool-preview.js';
import {readToolValue} from './tool-session.js';

/** Usual sheets: density, and the inside radius as a multiple of the thickness (a rule of thumb for air bending). */
const MATERIALS=[
 {id:'steel',name:()=>t('Steel'),density:7850,ratio:1},
 {id:'stainless',name:()=>t('Stainless steel'),density:7900,ratio:1.5},
 {id:'aluminium',name:()=>t('Aluminium'),density:2700,ratio:1.5},
 {id:'brass',name:()=>t('Brass'),density:8500,ratio:1},
] as const;
const closed=(sketch:PlanarSketch)=>!isOpenProfile(sketch.profile);
export interface SheetPlatePanelOptions {
 readonly session:CadSession;readonly main:HTMLElement;readonly canvas:HTMLElement;
 exact():ExactCommandHost;
 evaluate(doc:CadDocument):Promise<GeometryResult>;
 /** The plate as a quick preview, see-through, or nothing. */
 preview(shape:ToolPreview|undefined):void;
 /** A selected body that could be the plate. */
 body():string|undefined;
 done():void;
}
export function mountSheetPlatePanel(options:SheetPlatePanelOptions){
 const {session,main}=options;let close:(()=>void)|undefined;
 const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text='')=>{const e=document.createElement(tag);e.className=className;e.textContent=text;return e;};
 function open(sketch?:string){
  close?.();
  const doc=session.state.document,revision=session.state.revision,sketches=Object.values(doc.sketches??{}).filter(closed),body=sketch?undefined:options.body();
  let source=sketch??(body?`body:${body}`:sketches.length?sketches[sketches.length-1].id:'new'),width:FeatureScalar=100,depth:FeatureScalar=60,thickness:FeatureScalar=2,material:string='steel',radius:FeatureScalar|undefined,kFactor:SheetKFactor=.44,shownFor='',ended=false,busy=false,ticket=0;
  const panel=el('aside','tool-panel sheet-plate-panel');panel.setAttribute('role','region');panel.setAttribute('aria-label',t('Sheet'));panel.dataset.phase='choose';
  const header=el('div','tool-panel-header'),icon=toolIcon('Sheet');if(icon)header.append(icon);const title=el('h2','',t('Sheet'));title.title=t('A plate of sheet metal to bend');header.append(title);
  const fields=el('div','tool-fields'),problem=el('div','tool-panel-problem'),problemText=el('p');problem.setAttribute('role','alert');problem.append(problemText);problem.hidden=true;
  const state=el('p','tool-panel-state');state.setAttribute('role','status');state.append(el('span'));
  const ratio=()=>MATERIALS.find(m=>m.id===material)!.ratio,number=(value:FeatureScalar)=>{try{return featureValue(value,doc);}catch{return 0;}},usualRadius=()=>Number((number(thickness)*ratio()).toFixed(3));
  const from=choiceField(t('Made from'),[...(body?[[`body:${body}`,t`The body ${doc.nodes[body].name}`] as const]:[]),...sketches.map(s=>[s.id,t`Sketch: ${s.name}`] as const),['new',t('A new rectangle')] as const],source,value=>{source=value;update();});
  const w=textField(t('Width (mm)'),'100',text=>{width=readToolValue(text,doc,'mm',.1,10_000);update();}),d=textField(t('Depth (mm)'),'60',text=>{depth=readToolValue(text,doc,'mm',.1,10_000);update();});
  const m=choiceField(t('Material'),MATERIALS.map(x=>[x.id,x.name()] as const),material,value=>{material=value;update();}),h=textField(t('Thickness (mm)'),'2',text=>{thickness=readToolValue(text,doc,'mm',.05,100);update();});
  fields.append(from.wrap,w.wrap,d.wrap,m.wrap,h.wrap);
  const more=el('details','tool-panel-more'),inside=el('div'),r=textField(t('Inside radius of the bends (mm)'),'',text=>{radius=text.trim()?readToolValue(text,doc,'mm',.11,1000):undefined;update();}),k=textField(t('K-factor (0 to 1, or DIN 6935)'),'0.44',text=>{kFactor=readKFactor(text,doc);update();});
  inside.append(r.wrap,k.wrap);more.append(el('summary','',t('More')),inside);
  const footer=el('div','tool-panel-footer'),cancel=el('button','',t('Cancel')),apply=el('button','primary',t('Apply'));cancel.type=apply.type='button';footer.append(cancel,apply);
  panel.append(header,fields,problem,state,more,footer);main.append(panel);main.dataset.tool='true';
  const say=(text:string,phase:string)=>{panel.dataset.phase=phase;state.firstElementChild!.textContent=text;state.hidden=!text;};
  const fail=(error:unknown)=>{problemText.textContent=sheetFailure(error).message;problem.hidden=false;say('','failed');};
  const settings=():ExactFeatureSettings=>({operation:'sheet',size:radius??usualRadius(),kFactor});
  const physics=():PartPhysics=>{const x=MATERIALS.find(entry=>entry.id===material)!;return {...defaultPartPhysics(),densityKgM3:x.density,material:x.id==='steel'?'steel':'custom'};};
  const profile=()=>source==='new'?{kind:'rectangle' as const,id:newId(),width,depth}:source;
  /** The plate before anything is bent is an extrusion: the mesh kernel shows it at once. */
  function update(){
   const fromBody=source.startsWith('body:');for(const field of [w,d])field.wrap.hidden=source!=='new';h.wrap.hidden=fromBody;
   r.input.placeholder=fromBody?t('needed'):`${usualRadius()} · ${t('from the thickness')}`;problem.hidden=true;apply.disabled=fromBody&&radius===undefined;
   if(fromBody){more.open=true;if(shownFor){shownFor='';options.preview(undefined);}say(radius===undefined?t('Give the inside radius its bends use.'):'','preview');return;}
   const key=JSON.stringify([source,width,depth,thickness]),mine=++ticket;if(key===shownFor)return;
   const trial=createCadSession(doc);
   try{const chosen=profile();if(typeof chosen==='string')trial.extrudeSketch(chosen,{distance:thickness});else trial.addSketchExtrusion(chosen,{distance:thickness});}
   catch(error){trial.dispose();fail(error);return;}
   const candidate=trial.state.document;trial.dispose();
   options.evaluate(candidate).then(result=>{if(ended||mine!==ticket)return;shownFor=key;const plate=result.bodies.find(b=>b.id===candidate.roots.at(-1));if(plate)options.preview({positions:Array.from(plate.positions),indices:Array.from(plate.indices),lines:[]});say(t`${number(thickness)} mm · inside radius ${number(settings().size)} mm · K-factor ${kFactor==='din6935'?t('DIN 6935'):String(kFactor)}`,'exact');},error=>{if(!ended&&mine===ticket)fail(error);});
  }
  function end(kept:boolean){if(ended)return;ended=true;close=undefined;unsubscribe();panel.remove();delete main.dataset.tool;options.preview(undefined);options.canvas.focus({preventScroll:true});options.done();}
  async function commit(){
   if(busy||apply.disabled)return;busy=true;apply.disabled=true;say(t('Working out the exact result…'),'applying');
   try{
    if(session.state.revision!==revision)throw new Error(t('The model changed. Start the tool again.'));
    if(source.startsWith('body:'))await runExactFeatureCommand(session,options.exact(),{operation:'sheet',settings:settings(),bodies:[source.slice(5)],invocation:''});
    else await commitSheetPlate(session,options.exact(),{sketch:profile(),thickness,settings:settings(),physics:physics(),invocation:''});
    end(true);
   }catch(error){if(!ended){fail(error);apply.disabled=false;}}finally{busy=false;}
  }
  cancel.onclick=()=>end(false);apply.onclick=()=>void commit();
  panel.onkeydown=event=>{
   const target=event.target as HTMLElement;
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();end(false);}
   else if(event.key==='Enter'&&!(target instanceof HTMLButtonElement)&&target.tagName!=='SUMMARY'&&!(target instanceof HTMLSelectElement)){event.preventDefault();event.stopPropagation();if(target instanceof HTMLInputElement)target.blur();void commit();}
   else if(!event.ctrlKey&&!event.metaKey)event.stopPropagation();
  };
  const unsubscribe=session.subscribe(state=>{if(!busy&&state.revision!==revision)end(false);});
  close=()=>end(false);update();(source==='new'?w.input:h.wrap.hidden?r.input:h.input).focus({preventScroll:true});
 }
 return {open,close(){close?.();},get active(){return !!close;},dispose(){close?.();}};
}
