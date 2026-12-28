// SPDX-License-Identifier: BSD-3-Clause
// Ready to print in the editor (P29): Put a face down (tap the face that should lie on the bed; the `lay-flat` command) and
// Split to fit the bed (a panel beside the model: bed size, pins and clearance, the cuts and pin places as a preview; the
// `fit-bed` command). Both are one Undo step and the same commands as the terminal, MCP and the CLI.
import {DEFAULT_ARRANGE_GAP_MM,DEFAULT_ARRANGE_MARGIN_MM,DEFAULT_PLATE_SPACING_MM,defaultBedForDocument,formatArrangePlan,planArrangeBed,runArrangeCommand,DEFAULT_PRINT_ESTIMATE,formatPrintEstimate,parseEstimateCommand,runEstimateCommand,DEFAULT_BED_MM,DEFAULT_PIN_CLEARANCE_MM,DEFAULT_PIN_LENGTH_MM,DEFAULT_PIN_MM,DEFAULT_PIN_WALL_MM,formatFitBedPlan,planFitBed,runFitBedCommand,runLayFlatCommand,t} from '@brickwright/cad-core';
import type {ArrangePlacement,ArrangePlan,ArrangePlateSummary,ArrangeSettings,CadSession,FitBedPlan,FitBedSettings,PrintHost,PrintMesh,Vec3} from '@brickwright/cad-core';
import type {SimulationPoint} from './simulation-authoring.js';
import {toolIcon,iconButton} from './icons.js';
import type {ToolPreview} from './tool-preview.js';

const quote=(value:string)=>'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
/** Puts the tapped face of `id` (or of any top-level body tapped) on the bed. */
export function startLayFlat(options:{session:CadSession;host:PrintHost;pickPoint(done:(point:SimulationPoint|null)=>void):()=>void;say(text:string):void;done?(text:string):void},id?:string){
 const {session}=options;
 options.say(t('Tap the face that should lie on the bed. Escape cancels.'));
 return options.pickPoint(point=>{
  if(!point||!point.bodyId){options.say(t('Put a face down: cancelled.'));return;}
  const doc=session.state.document,body=doc.roots.includes(point.bodyId)?point.bodyId:id;
  if(!body||!doc.nodes[body]){options.say(t('Tap a face of a body.'));return;}
  const direction=point.normal.map(v=>Number(v.toFixed(9))) as Vec3;
  runLayFlatCommand(session,options.host,{body,direction,invocation:`lay-flat ${quote(doc.nodes[body].name)} ${direction.join(',')}`})
   .then(done=>{options.say(done.output);options.done?.(done.output);}).catch(error=>options.say(error instanceof Error?error.message:String(error)));
 });
}

export interface FitBedPanelOptions {
 readonly session:CadSession;readonly main:HTMLElement;readonly canvas:HTMLElement;readonly host:PrintHost;
 preview(shape:ToolPreview|undefined):void;
 done():void;
}
/** The plan as lines in the view: each cut plane's rectangle over the body, and a small cross per pin. */
function planLines(plan:FitBedPlan,pinMm:number):Vec3[][]{
 const lines:Vec3[][]=[],min=[0,1,2].map(k=>Math.min(...plan.cells.map(c=>c.min[k]))),max=[0,1,2].map(k=>Math.max(...plan.cells.map(c=>c.max[k])));
 plan.cuts.forEach((cuts,k)=>{const [u,v]=[0,1,2].filter(a=>a!==k);for(const at of cuts){
  const corner=(a:number,b:number)=>{const p=[0,0,0] as Vec3;p[k]=at;p[u]=a;p[v]=b;return p;};
  lines.push([corner(min[u],min[v]),corner(max[u],min[v]),corner(max[u],max[v]),corner(min[u],max[v]),corner(min[u],min[v])]);
 }});
 for(const joint of plan.joints)for(const pin of joint.pins){
  const [u,v]=[0,1,2].filter(a=>a!==joint.axis),r=pinMm/2;
  const ring=Array.from({length:17},(_,i)=>{const a=i/16*2*Math.PI,p=[...pin] as Vec3;p[u]+=r*Math.cos(a);p[v]+=r*Math.sin(a);return p;});
  lines.push(ring);
 }
 return lines;
}
export function mountFitBedPanel(options:FitBedPanelOptions){
 const {session,main}=options;let close:(()=>void)|undefined;
 const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text='')=>{const e=document.createElement(tag);e.className=className;e.textContent=text;return e;};
 const field=(label:string,value:number,min:number,max:number,step:number)=>{const wrap=el('label','',label),input=el('input');input.type='number';input.value=String(value);input.min=String(min);input.max=String(max);input.step=String(step);input.setAttribute('aria-label',label);wrap.append(input);return {wrap,input};};
 function open(id:string){
  close?.();
  const doc=session.state.document,revision=session.state.revision,node=doc.nodes[id];
  if(!node||!doc.roots.includes(id))throw new Error(t('Select one top-level body.'));
  let ended=false,busy=false,world:{positions:ArrayLike<number>;indices:ArrayLike<number>;id:string}|undefined,plan:FitBedPlan|undefined;
  const panel=el('aside','tool-panel fit-bed-panel');panel.setAttribute('role','region');panel.setAttribute('aria-label',t('Split to fit the bed'));
  const header=el('div','tool-panel-header'),icon=toolIcon('Split to fit');if(icon)header.append(icon);const title=el('h2','',t('Split to fit the bed'));header.append(title);
  const name=el('p','repair-body',node.name);
  const bedTitle=el('p','',t('Bed (mm)')),bed=el('div','fit-bed-fields');
  const bx=field(t('Bed X'),DEFAULT_BED_MM[0],20,2000,1),by=field(t('Bed Y'),DEFAULT_BED_MM[1],20,2000,1),bz=field(t('Bed Z'),DEFAULT_BED_MM[2],20,2000,1);bed.append(bx.wrap,by.wrap,bz.wrap);
  const pinBox=el('label','tool-panel-check'),pinCheck=el('input');pinCheck.type='checkbox';pinCheck.checked=true;pinBox.append(pinCheck,document.createTextNode(' '+t('Alignment pins, at least two per joint')));
  const pins=el('div','fit-bed-pins');
  const pd=field(t('Pin diameter (mm)'),DEFAULT_PIN_MM,1,20,.5),pc=field(t('Clearance on the diameter (mm)'),DEFAULT_PIN_CLEARANCE_MM,0,2,.05);pins.append(pd.wrap,pc.wrap);
  const more=el('details','tool-panel-more'),moreFields=el('div','fit-bed-pins');
  const pl=field(t('Pin length (mm)'),DEFAULT_PIN_LENGTH_MM,3,100,1),pw=field(t('Material around a pin (mm)'),DEFAULT_PIN_WALL_MM,.4,10,.1);moreFields.append(pl.wrap,pw.wrap);
  const note=el('p','repair-before',t('The clearance 0.3 mm is what a Brick pin hole needed on the owner\'s printer (measured); printer profiles will replace it.'));
  more.append(el('summary','',t('More')),moreFields,note);
  const state=el('p','tool-panel-state');state.setAttribute('role','status');state.append(el('span'));
  const list=el('ul','fit-bed-plan'),problem=el('div','tool-panel-problem');problem.setAttribute('role','alert');problem.hidden=true;
  const footer=el('div','tool-panel-footer'),cancel=el('button','',t('Cancel')),apply=el('button','primary',t('Apply'));cancel.type=apply.type='button';apply.disabled=true;footer.append(cancel,apply);
  panel.append(header,name,bedTitle,bed,pinBox,pins,more,state,list,problem,footer);main.append(panel);main.dataset.tool='true';
  const say=(text:string)=>{state.firstElementChild!.textContent=text;state.hidden=!text;};
  const settings=():FitBedSettings=>{
   const n=(input:HTMLInputElement,min:number,max:number,label:string)=>{const v=Number(input.value);if(!Number.isFinite(v)||v<min||v>max)throw new Error(t`${label} must be between ${min} and ${max} mm.`);return v;};
   return {bed:[n(bx.input,20,2000,t('Bed X')),n(by.input,20,2000,t('Bed Y')),n(bz.input,20,2000,t('Bed Z'))],pins:pinCheck.checked,pinMm:n(pd.input,1,20,t('Pin diameter')),pinLengthMm:n(pl.input,3,100,t('Pin length')),clearanceMm:n(pc.input,0,2,t('Clearance on the diameter (mm)')),wallMm:n(pw.input,.4,10,t('Wall'))};
  };
  function update(){
   problem.hidden=true;if(!world)return;
   try{
    const s=settings();plan=planFitBed(world,s);
    const lines=formatFitBedPlan(node.name,plan,s).split('\n');
    if(plan.cells.length<=1){list.replaceChildren();say(t('It fits the bed as it lies; nothing to split.'));apply.disabled=true;options.preview(undefined);return;}
    say(lines[0]);list.replaceChildren(...lines.slice(1).map(line=>el('li','',line.trim())));
    apply.disabled=false;options.preview({positions:[],indices:[],lines:planLines(plan,s.pinMm)});
   }catch(error){plan=undefined;apply.disabled=true;problem.replaceChildren(el('p','',error instanceof Error?error.message:String(error)));problem.hidden=false;options.preview(undefined);}
  }
  for(const input of [bx.input,by.input,bz.input,pd.input,pc.input,pl.input,pw.input])input.addEventListener('input',update);
  pinCheck.onchange=()=>{for(const f of [pd,pc,pl,pw])f.input.disabled=!pinCheck.checked;update();};
  say(t('Measuring the body…'));
  options.host.evaluate(doc).then(result=>{if(ended)return;world=result.bodies.find(b=>b.id===id);if(!world||!world.indices.length){problem.replaceChildren(el('p','',t`${node.name} has no evaluated geometry.`));problem.hidden=false;say('');return;}update();}).catch(error=>{if(ended)return;problem.replaceChildren(el('p','',error instanceof Error?error.message:String(error)));problem.hidden=false;});
  function end(){if(ended)return;ended=true;close=undefined;unsubscribe();panel.remove();delete main.dataset.tool;options.preview(undefined);options.canvas.focus({preventScroll:true});options.done();}
  async function commit(){
   if(busy||apply.disabled)return;busy=true;apply.disabled=true;say(t('Splitting…'));
   try{
    if(session.state.revision!==revision)throw new Error(t('The model changed. Start the tool again.'));
    const made=await runFitBedCommand(session,options.host,{body:id,settings:settings(),invocation:''});
    end();if(made.pieces.length)session.select(made.pieces);
   }catch(error){if(!ended){problem.replaceChildren(el('p','',error instanceof Error?error.message:String(error)));problem.hidden=false;apply.disabled=false;}}finally{busy=false;}
  }
  cancel.onclick=()=>end();apply.onclick=()=>void commit();
  panel.onkeydown=event=>{
   const target=event.target as HTMLElement;
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();end();}
   else if(event.key==='Enter'&&!(target instanceof HTMLButtonElement)&&target.tagName!=='SUMMARY'){event.preventDefault();event.stopPropagation();void commit();}
   else if(!event.ctrlKey&&!event.metaKey)event.stopPropagation();
  };
  const unsubscribe=session.subscribe(state=>{if(!busy&&state.revision!==revision)end();});
  close=end;bx.input.focus({preventScroll:true});
 }
 return {open,close(){close?.();},get active(){return !!close;},dispose(){close?.();}};
}

export interface EstimatePanelOptions {readonly session:CadSession;readonly main:HTMLElement;readonly canvas:HTMLElement;readonly host:PrintHost;done():void}
/** Filament and time (P38), beside the model: the settings that matter, weight, length and time per body with their ranges. Read-only. */
export function mountEstimatePanel(options:EstimatePanelOptions){
 const {session,main}=options;let close:(()=>void)|undefined;
 const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text='')=>{const e=document.createElement(tag);e.className=className;e.textContent=text;return e;};
 const field=(label:string,value:number,min:number,max:number,step:number)=>{const wrap=el('label','',label),input=el('input');input.type='number';input.value=String(value);input.min=String(min);input.max=String(max);input.step=String(step);input.setAttribute('aria-label',label);wrap.append(input);return {wrap,input};};
 function open(){
  close?.();
  const panel=el('aside','tool-panel estimate-panel');panel.setAttribute('role','region');panel.setAttribute('aria-label',t('Filament and time'));
  const header=el('div','tool-panel-header'),icon=toolIcon('Filament');if(icon)header.append(icon);header.append(el('h2','',t('Filament and time')));
  const fields=el('div','fit-bed-pins'),d=DEFAULT_PRINT_ESTIMATE;
  const walls=field(t('Walls'),d.walls,1,10,1),infill=field(t('Infill (%)'),d.infill*100,0,100,5),layer=field(t('Layer height (mm)'),d.layerMm,.04,1,.04),density=field(t('Filament density (g/cm³)'),d.densityGcm3,.5,10,.01);
  fields.append(walls.wrap,infill.wrap,layer.wrap,density.wrap);
  const state=el('p','tool-panel-state');state.setAttribute('role','status');state.append(el('span'));
  const list=el('ul','fit-bed-plan estimate-results'),note=el('p','repair-before'),problem=el('div','tool-panel-problem');problem.setAttribute('role','alert');problem.hidden=true;
  const done=iconButton('Close',t('Close'),undefined,'dialog-close');header.append(done);
  panel.append(header,fields,state,list,note,problem);main.append(panel);main.dataset.tool='true';
  let ended=false,ticket=0;
  const say=(text:string)=>{state.firstElementChild!.textContent=text;state.hidden=!text;};
  async function update(){
   const mine=++ticket;problem.hidden=true;say(t('Slicing the bodies into layers…'));
   try{
    const words=['all','walls',walls.input.value,'infill',infill.input.value,'layer',layer.input.value,'density',density.input.value].join(' ');
    const report=await runEstimateCommand(session,options.host,parseEstimateCommand(session,words));
    if(ended||mine!==ticket)return;
    const lines=formatPrintEstimate(report).split('\n');
    say('');list.replaceChildren(...lines.slice(1,-1).map(line=>el('li','',line.trim())));note.textContent=report.calibration;
   }catch(error){if(ended||mine!==ticket)return;say('');list.replaceChildren();problem.replaceChildren(el('p','',error instanceof Error?error.message:String(error)));problem.hidden=false;}
  }
  for(const f of [walls,infill,layer,density])f.input.addEventListener('change',()=>void update());
  function end(){if(ended)return;ended=true;close=undefined;unsubscribe();panel.remove();delete main.dataset.tool;options.canvas.focus({preventScroll:true});options.done();}
  done.onclick=()=>end();
  panel.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();end();}else if(event.key==='Enter'&&event.target instanceof HTMLInputElement){event.preventDefault();event.stopPropagation();void update();}else if(!event.ctrlKey&&!event.metaKey)event.stopPropagation();};
  const unsubscribe=session.subscribe(()=>void update());
  close=end;void update();done.focus({preventScroll:true});
 }
 return {open,close(){close?.();},get active(){return !!close;},dispose(){close?.();}};
}

export interface ArrangeBedPanelOptions {
 readonly session:CadSession;readonly main:HTMLElement;readonly canvas:HTMLElement;readonly host:PrintHost;
 preview(shape:ToolPreview|undefined):void;
 exportPlate?(plate:ArrangePlateSummary,placements:readonly ArrangePlacement[]):Promise<void>;
 done(output?:string):void;
}
/** Outlines of each build plate and packed part footprints on Z = 0. */
function arrangePreviewLines(plan:ArrangePlan,settings:ArrangeSettings):Vec3[][]{
 const lines:Vec3[][]=[],hw=settings.bed[0]/2,hd=settings.bed[1]/2,z=.05;
 for(const p of plan.plates){
  const cx=p.centerXMm;
  lines.push([[cx-hw,-hd,z],[cx+hw,-hd,z],[cx+hw,hd,z],[cx-hw,hd,z],[cx-hw,-hd,z]]);
 }
 for(const item of plan.placements){
  const x0=item.x,y0=item.y,x1=x0+item.width,y1=y0+item.depth;
  lines.push([[x0,y0,z],[x1,y0,z],[x1,y1,z],[x0,y1,z],[x0,y0,z]]);
 }
 return lines;
}
/** Pack printable bodies onto Z = 0 across one or more build plates (the `arrange` command), one Undo step. */
export function mountArrangeBedPanel(options:ArrangeBedPanelOptions){
 const {session,main}=options;let close:(()=>void)|undefined;
 const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text='')=>{const e=document.createElement(tag);e.className=className;e.textContent=text;return e;};
 const field=(label:string,value:number,min:number,max:number,step:number)=>{const wrap=el('label','',label),input=el('input');input.type='number';input.value=String(value);input.min=String(min);input.max=String(max);input.step=String(step);input.setAttribute('aria-label',label);wrap.append(input);return {wrap,input};};
 function open(){
  close?.();
  const doc=session.state.document,revision=session.state.revision;
  const defaultBed=defaultBedForDocument(doc);
  let ended=false,busy=false,meshes:readonly PrintMesh[]|undefined,plan:ArrangePlan|undefined;
  const panel=el('aside','tool-panel fit-bed-panel arrange-bed-panel');panel.setAttribute('role','region');panel.setAttribute('aria-label',t('Arrange on build plate'));
  const header=el('div','tool-panel-header'),icon=toolIcon('Lay flat');if(icon)header.append(icon);header.append(el('h2','',t('Arrange on build plate')));
  const bedTitle=el('p','',t('Bed (mm)')),bed=el('div','fit-bed-fields');
  const bx=field(t('Bed X'),defaultBed[0],20,2000,1),by=field(t('Bed Y'),defaultBed[1],20,2000,1);bed.append(bx.wrap,by.wrap);
  const spacing=el('div','fit-bed-pins');
  const gap=field(t('Part gap (mm)'),DEFAULT_ARRANGE_GAP_MM,0,100,1),margin=field(t('Bed margin (mm)'),DEFAULT_ARRANGE_MARGIN_MM,0,100,1);spacing.append(gap.wrap,margin.wrap);
  const rotBox=el('label','tool-panel-check'),rotCheck=el('input');rotCheck.type='checkbox';rotCheck.checked=true;rotBox.append(rotCheck,document.createTextNode(' '+t('Allow 90° Z rotation for tighter packing')));
  const state=el('p','tool-panel-state');state.setAttribute('role','status');state.append(el('span'));
  const list=el('ul','fit-bed-plan'),problem=el('div','tool-panel-problem');problem.setAttribute('role','alert');problem.hidden=true;
  const footer=el('div','tool-panel-footer'),cancel=el('button','',t('Cancel')),apply=el('button','primary',t('Apply'));
  cancel.type=apply.type='button';cancel.style.minHeight=apply.style.minHeight='44px';apply.disabled=true;footer.append(cancel,apply);
  panel.append(header,bedTitle,bed,spacing,rotBox,state,list,problem,footer);main.append(panel);main.dataset.tool='true';
  const say=(text:string)=>{state.firstElementChild!.textContent=text;state.hidden=!text;};
  const settings=():ArrangeSettings=>{
   const n=(input:HTMLInputElement,min:number,max:number,label:string)=>{const v=Number(input.value);if(!Number.isFinite(v)||v<min||v>max)throw new Error(t`${label} must be between ${min} and ${max} mm.`);return v;};
   const s:ArrangeSettings={bed:[n(bx.input,20,2000,t('Bed X')),n(by.input,20,2000,t('Bed Y'))],gapMm:n(gap.input,0,100,t('Part gap (mm)')),marginMm:n(margin.input,0,100,t('Bed margin (mm)')),allowRotate:rotCheck.checked,plateSpacingMm:DEFAULT_PLATE_SPACING_MM};
   if(2*s.marginMm>=s.bed[0]||2*s.marginMm>=s.bed[1])throw new Error(t('Margin leaves no room on the bed.'));
   return s;
  };
  function update(){
   problem.hidden=true;if(!meshes)return;
   try{
    const s=settings();plan=planArrangeBed(doc,meshes,s);
    const lines=formatArrangePlan(plan,s).split('\n');
    if(!plan.placements.length){list.replaceChildren();say(lines[0]);apply.disabled=true;options.preview(undefined);return;}
    say(lines[0]);
    const currentPlan=plan;
    list.replaceChildren(...currentPlan.plates.map((plate,i)=>{
     const row=el('li','',lines[i+1]?.trim()??'');
     if(options.exportPlate){
      const exportBtn=el('button','',t`Export plate ${plate.plate} (.3mf)`);
      exportBtn.type='button';exportBtn.style.minHeight='44px';exportBtn.style.display='block';exportBtn.style.marginTop='4px';
      exportBtn.onclick=async()=>{
       if(busy)return;busy=true;exportBtn.disabled=true;problem.hidden=true;
       say(t`Exporting plate ${plate.plate} (.3mf)…`);
       try{
        const platePlacements=currentPlan.placements.filter(p=>p.plate===plate.plate);
        await options.exportPlate!(plate,platePlacements);
        if(!ended)say(t`Exported plate ${plate.plate} (.3mf).`);
       }catch(error){
        if(!ended){problem.replaceChildren(el('p','',error instanceof Error?error.message:String(error)));problem.hidden=false;say(lines[0]);}
       }finally{busy=false;if(!ended)exportBtn.disabled=false;}
      };
      row.append(exportBtn);
     }
     return row;
    }));
    apply.disabled=false;options.preview({positions:[],indices:[],lines:arrangePreviewLines(plan,s)});
   }catch(error){plan=undefined;apply.disabled=true;list.replaceChildren();problem.replaceChildren(el('p','',error instanceof Error?error.message:String(error)));problem.hidden=false;options.preview(undefined);}
  }
  for(const input of [bx.input,by.input,gap.input,margin.input])input.addEventListener('input',update);
  rotCheck.onchange=update;
  say(t('Arranging bodies on the build plate…'));
  options.host.evaluate(doc).then(result=>{if(ended)return;meshes=result.bodies;update();}).catch(error=>{if(ended)return;problem.replaceChildren(el('p','',error instanceof Error?error.message:String(error)));problem.hidden=false;say('');});
  function end(output?:string){if(ended)return;ended=true;close=undefined;unsubscribe();panel.remove();delete main.dataset.tool;options.preview(undefined);options.canvas.focus({preventScroll:true});options.done(output);}
  async function commit(){
   if(busy||apply.disabled)return;busy=true;apply.disabled=true;say(t('Arranging bodies on the build plate…'));
   try{
    if(session.state.revision!==revision)throw new Error(t('The model changed. Start the tool again.'));
    const s=settings();
    const parts=['arrange','bed',s.bed.join(','),'gap',String(s.gapMm),'margin',String(s.marginMm),...(s.allowRotate?[]:['no-rotate'])];
    const done=await runArrangeCommand(session,options.host,{settings:s,invocation:parts.join(' ')});
    end(done.output);
   }catch(error){if(!ended){problem.replaceChildren(el('p','',error instanceof Error?error.message:String(error)));problem.hidden=false;apply.disabled=false;}}finally{busy=false;}
  }
  cancel.onclick=()=>end();apply.onclick=()=>void commit();
  panel.onkeydown=event=>{
   const target=event.target as HTMLElement;
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();end();}
   else if(event.key==='Enter'&&!(target instanceof HTMLButtonElement)&&target.tagName!=='SUMMARY'){event.preventDefault();event.stopPropagation();void commit();}
   else if(!event.ctrlKey&&!event.metaKey)event.stopPropagation();
  };
  const unsubscribe=session.subscribe(state=>{if(!busy&&state.revision!==revision)end();});
  close=end;bx.input.focus({preventScroll:true});
 }
 return {open,close(){close?.();},get active(){return !!close;},dispose(){close?.();}};
}

