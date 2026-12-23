// SPDX-License-Identifier: BSD-3-Clause
// Curves through space, drawn in the 3D view (docs/SKETCHER.md#curves-in-space). A tap places a point, pulling beside the
// points turns the view as always. The next point runs along X, Y or Z when the pointer is near that direction, lands on
// corners and faces of bodies, or else on the level of the last one. A point that is chosen has three arrows to pull it by.
import {featureValue,pathPoints,spacePath,t} from '@brickwright/cad-core';
import type {CadDocument,FaceFrame,FeatureScalar,SpacePoint,SpaceProfile,SpaceSpot,SweepPath,Vec3} from '@brickwright/cad-core';
import {AXIS_COLOURS} from './axis-colours.js';
import {iconButton} from './icons.js';
import type {PartView} from './part-selection.js';
import {readToolValue} from './tool-session.js';

export interface CurveView extends PartView {
 project(point:Vec3):readonly [number,number]|undefined;
 scaleAt(point:Vec3):number;
 rayAt(clientX:number,clientY:number):{origin:Vec3;direction:Vec3};
 /** The body under a place in the view and where it is met. */
 surfaceAt(clientX:number,clientY:number):{id:string;point:Vec3}|undefined;
}
export interface CurveToolOptions {
 readonly doc:CadDocument;readonly frame:FaceFrame;readonly name:string;readonly profile?:SpaceProfile;
 readonly view:CurveView;readonly viewHost:HTMLElement;
 readonly dock:{add(bar:HTMLElement,name:string):void;remove(bar:HTMLElement):void};
 /** Corners and middles of a body's edges, in world millimetres. */
 corners(body:string):Promise<readonly {at:Vec3;label:string}[]>;
 say(message:string):void;
 /** `pipe`: go on to a pipe along it. */
 done(curve:{name:string;profile:SpaceProfile},pipe:boolean):void;
 cancelled():void;
}
type Tool='select'|'line'|'curve';
interface Aim {at:Vec3;label:string;guide?:readonly [Vec3,Vec3];axis?:number;close?:true}
const NS='http://www.w3.org/2000/svg',NEAR=10,AXES=['x','y','z'] as const;
const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a:Vec3,b:Vec3,s=1):Vec3=>[a[0]+s*b[0],a[1]+s*b[1],a[2]+s*b[2]],dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],size=(a:Vec3)=>Math.hypot(...a);
const shown=(v:number)=>String(Number(v.toFixed(2))+0);

export function mountCurveTool(options:CurveToolOptions){
 const {doc,view,viewHost,frame}=options,value=(v:FeatureScalar)=>featureValue(v,doc),axes:Vec3[]=[frame.u,frame.v,frame.n];
 const world=(p:Vec3):Vec3=>axes.reduce((q,a,i)=>add(q,a,p[i]),frame.origin),local=(p:Vec3):Vec3=>{const d=sub(p,frame.origin);return axes.map(a=>dot(d,a)) as Vec3;};
 const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const e=document.createElement(tag);if(className)e.className=className;if(text!==undefined)e.textContent=text;return e;};
 let points:SpacePoint[]=structuredClone(options.profile?.points??[]),closed=!!options.profile?.closed,tool:Tool=options.profile?'select':'line',chosen:number|undefined,aim:Aim|undefined,ended=false,lock:number|undefined;
 let past:{points:SpacePoint[];closed:boolean}[]=[],future:typeof past=[];const typed=new Map<string,string>(),id=options.profile?.id??`curve-${Math.random().toString(36).slice(2,10)}`;
 const spot=(p:SpacePoint):Vec3=>p.at.map(value) as Vec3,profile=():SpaceProfile=>({kind:'space',id,points:structuredClone(points),...(closed?{closed:true as const}:{})});
 const say=(error:unknown)=>options.say(error instanceof Error?error.message:String(error));
 function change(edit:()=>void){past.push({points:structuredClone(points),closed});future=[];edit();options.say('');changed();}
 function step(from:typeof past,to:typeof past){const p=from.pop();if(!p)return;to.push({points,closed});({points,closed}=p);if(chosen!==undefined&&chosen>=points.length)chosen=undefined;typed.clear();changed();}

 // ---- Over the view ----
 const layer=el('div','sketcher curve-tool'),svg=document.createElementNS(NS,'svg'),top=el('div','sketcher sketch-top'),live=el('div','sketch-live'),note=el('span','sketch-note');layer.append(svg,note);top.append(live);viewHost.append(layer,top);live.hidden=note.hidden=true;
 const paths=Object.fromEntries((['guide','halo','free','new','x','y','z','point','point-on','middle'] as const).map(name=>{const p=document.createElementNS(NS,'path');p.setAttribute('class',name==='middle'?'sketch-point curve-middle':`sketch-${name}`);if(name==='x'||name==='y'||name==='z'){p.style.stroke=AXIS_COLOURS[name];p.style.strokeWidth='3';}svg.append(p);return [name,p];})) as Record<string,SVGPathElement>;
 const guard=view.pickParts({body:'',tap(){},end(){}} as never),bar=el('div','view-bar sketch-bar'),own=el('div','view-bar sketch-rules-bar');
 bar.setAttribute('role','toolbar');bar.setAttribute('aria-label',t('Curve through space'));own.setAttribute('role','toolbar');own.setAttribute('aria-label',t('For the chosen point'));own.hidden=true;
 const buttons=new Map<string,HTMLButtonElement>(),act=(key:string,icon:string,label:string,run:()=>void)=>{const b=iconButton(icon,label,run);b.dataset.sketchTool=key;buttons.set(key,b);bar.append(b);};
 act('pipe','Pipe',t('Pipe along it (Enter)'),()=>finish(true));act('save','Save sketch',t('Save the curve'),()=>finish(false));act('close','Close',t('Leave without a change'),()=>leave());
 act('select','Select',t('Select and drag'),()=>setTool('select'));act('line','Draw line',t('Straight (L)'),()=>setTool('line'));act('curve','Draw curve',t('Smooth (C)'),()=>setTool('curve'));act('ring','Revolve',t('Close it to a ring'),()=>{if(points.length>2)change(()=>{closed=!closed;if(closed)tool='select';});});
 options.dock.add(bar,'body');options.dock.add(own,'body');

 // ---- Where the pointer goes ----
 const known=new Map<string,readonly {at:Vec3;label:string}[]>(),step1=(at:Vec3)=>{const px=view.scaleAt(world(at))*4;return [.05,.1,.5,1,5,10,50].find(s=>s>=px)??100;};
 const rounded=(p:Vec3):Vec3=>{const s=step1(p);return p.map(v=>Number((Math.round(v/s)*s).toFixed(6))) as Vec3;};
 const reading=new Map<string,Promise<void>>();
 function read(body:string){if(known.has(body))return;known.set(body,[]);reading.set(body,options.corners(body).then(list=>{if(!ended)known.set(body,list);}).catch(()=>{/* Without its edges the faces still count. */}).finally(()=>reading.delete(body)));}
 const off=(event:{clientX:number;clientY:number},p:Vec3)=>{const q=view.project(p),box=viewHost.getBoundingClientRect();return q?Math.hypot(q[0]-(event.clientX-box.left),q[1]-(event.clientY-box.top)):Infinity;};
 /** Behind a body, seen from the eye. */
 function hidden(p:Vec3){const q=view.project(p),box=viewHost.getBoundingClientRect();if(!q)return true;const x=q[0]+box.left,y=q[1]+box.top,hit=view.surfaceAt(x,y);if(!hit)return false;const {direction}=view.rayAt(x,y);return dot(sub(p,hit.point),direction)>4*view.scaleAt(p)*size(direction)+.05;}
 /** `from`: the point the line comes from, `without`: a point that is being pulled. */
 function look(event:{clientX:number;clientY:number},from:Vec3|undefined,free:boolean,without=-1):Aim|undefined{
  const {origin,direction}=view.rayAt(event.clientX,event.clientY),o=local(origin),d=sub(local(add(origin,direction)),o),on=(i:number,a:Vec3):Aim|undefined=>{
   // Nearest place of the axis to the line of sight.
   const e:Vec3=[0,0,0];e[i]=1;const w=sub(a,o),b=e[0]*d[0]+e[1]*d[1]+e[2]*d[2],k=dot(d,d),q=k-b*b;if(q<1e-4*k)return undefined;const s=(b*dot(d,w)-k*dot(e,w))/q,at=[...a] as Vec3;at[i]=free?a[i]+s:rounded([a[0],a[1],a[2]].map((v,j)=>j===i?v+s:v) as Vec3)[i];
   return {at,label:t`along ${'XYZ'[i]}`,guide:[a,at],axis:i};};
  if(from&&lock!==undefined)return on(lock,from);
  const hit=view.surfaceAt(event.clientX,event.clientY);if(hit)read(hit.id);
  if(!free){
   let best:{d:number;aim:Aim}|undefined;const offer=(p:Vec3,aim:Aim,solid=false)=>{const d=off(event,p);if(d<=NEAR&&(!best||d<best.d)&&!(solid&&hidden(p)))best={d,aim};};
   points.forEach((p,i)=>{if(i===without||without<0&&i===points.length-1)return;const at=spot(p);offer(world(at),{at,label:i||without>=0||points.length<3?t`point ${i+1}`:t('close the ring'),...(i===0&&without<0&&points.length>2?{close:true as const}:{})});});
   for(const list of known.values())for(const c of list)offer(c.at,{at:local(c.at),label:c.label},true);
   offer(frame.origin,{at:[0,0,0],label:t('0, 0 of the sketch')});
   if(best)return best.aim;
   if(from){let near:{d:number;aim:Aim}|undefined;for(const i of [2,0,1]){const a=on(i,from);if(!a||size(sub(a.at,from))<1e-9)continue;const d=off(event,world(a.at));if(d<=NEAR&&(!near||d<near.d-1))near={d,aim:a};}if(near)return near.aim;}
  }
  if(hit)return {at:local(hit.point).map(v=>Number(v.toFixed(3))) as Vec3,label:t`on ${doc.nodes[hit.id]?.name??''}`};
  const level=from?.[2]??0;if(Math.abs(d[2])<1e-6*Math.hypot(...d))return undefined;const s=(level-o[2])/d[2];if(s<=0)return undefined;const at=add(o,d,s);if(at.some(v=>Math.abs(v)>1e5))return undefined;
  const r=free?at:rounded(at);return {at:[r[0],r[1],level],label:''};
 }
 const last=():Vec3|undefined=>tool!=='select'&&points.length&&!closed?spot(points[points.length-1]):undefined;
 function given(key:string):FeatureScalar|undefined{const text=typed.get(key)?.trim();if(!text)return undefined;try{return readToolValue(text,doc,'mm',-1e5,1e5);}catch{return undefined;}}
 /** The next point: where the pointer is, with what was typed. */
 function next():SpaceSpot|undefined{
  const from=last(),l=given('l'),base=aim?.at??from;if(!base&&!AXES.every(k=>given(k)!==undefined))return undefined;let at:SpaceSpot=[...(base??[0,0,0])];
  if(from&&l!==undefined&&aim){const way=sub(aim.at,from),n=size(way);if(n>1e-9)at=aim.axis!==undefined&&typeof l==='string'?from.map((v,i)=>i===aim!.axis?`${shown(v)} + (${way[i]<0?'-':''}(${l}))`:v) as SpaceSpot:add(from,way,value(l)/n);}
  AXES.forEach((k,i)=>{const v=given(k);if(v!==undefined)at[i]=v;});return at;
 }
 function put(){
  const at=next();if(!at)return;if(aim?.close&&!typed.size){change(()=>{closed=true;tool='select';chosen=undefined;});return;}
  const from=last();if(from&&size(sub(at.map(value) as Vec3,from))<1e-6)return;typed.clear();lock=undefined;
  change(()=>{
   const end=points[points.length-1],before=points[points.length-2];
   // Going on with a curve after a line, or the other way round: it leaves in the same direction.
   if(end&&tool==='curve'&&!end.smooth&&!end.radius&&before){end.smooth=true;before.straight=true;}
   if(end&&tool==='line'&&end.smooth)end.straight=true;
   points.push({at,...(tool==='curve'?{smooth:true as const}:{})});
  });
 }

 // ---- Pointer ----
 interface Grab {id:number;x:number;y:number;moved:boolean;index?:number;axis?:number;start:Vec3;shift:number;middle?:number;kept?:true}
 let grab:Grab|undefined;const fingers=new Set<number>();
 const target=(event:Event)=>event.composedPath()[0],inside=(event:Event)=>target(event)===view.canvas,focused=()=>(viewHost.getRootNode() as Document|ShadowRoot).activeElement;
 let middles:{at:Vec3;after:number}[]=[];
 const arrow=(p:Vec3,i:number):Vec3=>{const q=[...p] as Vec3;q[i]+=view.scaleAt(world(p))*52;return q;};
 function meet(event:PointerEvent):Pick<Grab,'index'|'axis'|'middle'>|undefined{
  const reach=event.pointerType==='touch'?22:NEAR,box=viewHost.getBoundingClientRect(),x=event.clientX-box.left,y=event.clientY-box.top;if(tool!=='select')return undefined;
  const near=points.map((p,index)=>({index,d:off(event,world(spot(p)))})).filter(e=>e.d<=reach).sort((a,b)=>a.d-b.d)[0];if(near)return {index:near.index};
  if(chosen!==undefined){
   const p=spot(points[chosen]),a=view.project(world(p));
   if(a)for(const axis of [2,0,1]){const b=view.project(world(arrow(p,axis)));if(!b)continue;const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy;if(l<100)continue;const s=((x-a[0])*dx+(y-a[1])*dy)/l;if(s>.15&&s<1.25&&Math.hypot(a[0]+s*dx-x,a[1]+s*dy-y)<=reach*.8)return {index:chosen,axis};}
  }
  const middle=middles.map((m,i)=>({i,d:off(event,world(m.at))})).filter(e=>e.d<=reach).sort((a,b)=>a.d-b.d)[0];return middle?{middle:middle.i}:undefined;
 }
 function down(event:PointerEvent){
  if(!inside(event))return;if(event.pointerType==='touch'){fingers.add(event.pointerId);if(fingers.size>1){release();return;}}else if(event.button!==0||event.altKey)return;
  const met=meet(event);grab={id:event.pointerId,x:event.clientX,y:event.clientY,moved:false,start:[0,0,0],shift:0,...met};
  // On a point the view stays; beside it the view turns.
  if(met){event.preventDefault();event.stopImmediatePropagation();try{view.canvas.setPointerCapture(event.pointerId);}catch{/* Gone already. */}if(met.index!==undefined){grab.start=spot(points[met.index]);if(met.axis!==undefined)grab.shift=along(event,grab.start,met.axis)??0;}}
  view.canvas.focus({preventScroll:true});
 }
 const along=(event:PointerEvent,from:Vec3,axis:number)=>{const before=lock;lock=axis;const a=look(event,from,true);lock=before;return a&&a.at[axis]-from[axis];};
 function move(event:PointerEvent){
  if(grab&&grab.id===event.pointerId){
   if(!grab.moved&&Math.hypot(event.clientX-grab.x,event.clientY-grab.y)<5)return;
   if(!grab.moved){grab.moved=true;if(grab.index!==undefined||grab.middle!==undefined){past.push({points:structuredClone(points),closed});future=[];if(grab.middle!==undefined)insert(grab);chosen=grab.index;typed.clear();}}
   if(grab.index===undefined)return;event.preventDefault();event.stopImmediatePropagation();
   const free=event.ctrlKey||event.metaKey,p=points[grab.index];
   if(grab.axis!==undefined){const s=along(event,grab.start,grab.axis);if(s!==undefined){const at=[...p.at] as SpaceSpot,v=grab.start[grab.axis]+s-grab.shift,r=step1(grab.start);at[grab.axis]=free?v:Number((Math.round(v/r)*r).toFixed(6));p.at=at;}}
   else{const a=look(event,grab.start,free,grab.index);if(a){p.at=[...a.at];aim=a;}}
   changed();return;
  }
  if(!inside(event)||event.buttons||tool==='select'||closed||event.pointerType==='touch'){if(!grab&&aim&&!inside(event)&&!live.contains(target(event) as Node)){aim=undefined;draw();}return;}
  aim=look(event,last(),event.ctrlKey||event.metaKey);draw();
 }
 function insert(g:Grab){const m=middles[g.middle!],before=points[m.after],n=points[(m.after+1)%points.length],bent=!before.straight&&(before.smooth||n.smooth);points.splice(m.after+1,0,{at:[...m.at],...(bent?{smooth:true as const}:{}),...(before.straight?{straight:true as const}:{})});g.index=m.after+1;g.start=[...m.at];}
 function release(){if(grab&&grab.moved&&grab.index!==undefined){const p=past.pop();if(p)({points,closed}=p);}grab=undefined;changed();}
 function up(event:PointerEvent){
  fingers.delete(event.pointerId);const g=grab;if(!g||g.id!==event.pointerId)return;if(event.type==='pointercancel'){release();return;}grab=undefined;
  if(g.moved){if(g.index!==undefined){aim=undefined;changed();}return;}
  if(tool==='select'){if(g.middle!==undefined)change(()=>{insert(g);chosen=g.index;});else{chosen=g.index;typed.clear();changed();}return;}
  if(closed)return;const spot={clientX:event.clientX,clientY:event.clientY},free=event.ctrlKey||event.metaKey,touch=event.pointerType==='touch',place=()=>{aim=look(spot,last(),free);put();if(touch){aim=undefined;draw();}};
  // A finger does not come by before it taps: the corners of the body are read first.
  const met=touch?view.surfaceAt(spot.clientX,spot.clientY):undefined;if(met)read(met.id);const wait=met&&reading.get(met.id);
  if(!wait){place();return;}
  const before=past.length;options.say(t('Reading edges and faces…'));void wait.then(()=>{if(ended)return;options.say('');if(past.length===before&&tool!=='select')place();});
 }

 // ---- Typing ----
 const fields=():{key:string;sign:string;label:string}[]=>tool==='select'?chosen===undefined?[]:[...AXES.map(key=>({key,sign:key.toUpperCase(),label:t`${key.toUpperCase()} of the point`})),...(rounds(chosen)?[{key:'r',sign:'R',label:t('Corner radius')}]:[])]:closed?[]:[...(last()?[{key:'l',sign:'↔',label:t('Length')}]:[]),...AXES.map(key=>({key,sign:key.toUpperCase(),label:t`${key.toUpperCase()} of the point`}))];
 const bent=(i:number)=>{const a=points[i],b=points[(i+1)%points.length];return !a.straight&&!!(a.smooth||b.smooth);};
 /** A corner between two straight lines can be rounded. */
 const rounds=(i:number)=>!points[i].smooth&&(closed||i>0&&i<points.length-1)&&!bent(i)&&!bent((i+points.length-1)%points.length);
 function enter(){
  if(!typed.size){if(tool==='select'||points.length>1)finish(true);return;}
  const bad=fields().find(f=>typed.get(f.key)?.trim()&&given(f.key)===undefined);if(bad){options.say(t`${bad.label}: enter a number that fits.`);return;}
  if(tool!=='select'){put();view.canvas.focus({preventScroll:true});return;}
  const i=chosen!,values=new Map(fields().map(f=>[f.key,given(f.key)]));typed.clear();change(()=>{const p=points[i];p.at=AXES.map((k,j)=>values.get(k)??p.at[j]) as SpaceSpot;const r=values.get('r');if(r!==undefined){if(value(r)>0)p.radius=r;else delete p.radius;}});view.canvas.focus({preventScroll:true});
 }
 function keys(event:KeyboardEvent){
  const from=target(event);if(from instanceof HTMLElement&&from!==document.body&&!viewHost.contains(from))return;const input=from instanceof HTMLInputElement&&live.contains(from),command=event.metaKey||event.ctrlKey,take=()=>{event.preventDefault();event.stopImmediatePropagation();},key=event.key.toLowerCase();
  if(command&&key==='z'){take();if(event.shiftKey)step(future,past);else step(past,future);return;}if(command&&key==='y'){take();step(future,past);return;}if(command)return;
  if(event.key==='Escape'){take();if(typed.size||lock!==undefined){typed.clear();lock=undefined;}else if(tool!=='select')tool='select';else chosen=undefined;aim=undefined;changed();view.canvas.focus({preventScroll:true});return;}
  if(event.key==='Enter'){take();enter();return;}
  if(event.key==='Tab'&&!live.hidden&&(input||from===view.canvas)){const all=[...live.querySelectorAll('input')],i=all.indexOf(from as HTMLInputElement),n=all[(i+(event.shiftKey?-1:1)+all.length)%all.length];if(n){take();n.focus();n.select();}return;}
  if(input){event.stopPropagation();return;}
  if((event.key==='Delete'||event.key==='Backspace')&&(tool!=='select'||chosen!==undefined)){take();remove(tool==='select'?chosen!:points.length-1);return;}
  if(/^[0-9.\-(]$/.test(event.key)&&fields().length){take();const box=live.querySelector('input');if(box){live.hidden=false;box.focus();box.value=event.key;box.dispatchEvent(new Event('input'));}return;}
  // Hold the next point to an axis.
  if(['x','y','z'].includes(key)&&tool!=='select'&&last()){take();const i=AXES.indexOf(key as 'x');lock=lock===i?undefined:i;draw();return;}
  if(key==='l'){take();setTool('line');}else if(key==='c'){take();setTool('curve');}else if(key==='v'){take();setTool('select');}
 }
 function remove(i:number){if(!points[i])return;change(()=>{points.splice(i,1);if(points.length<3)closed=false;chosen=undefined;});}
 function setTool(next:Tool){tool=closed?'select':next;if(closed&&next!=='select')options.say(t('It is closed. Open the ring to draw on.'));aim=undefined;lock=undefined;typed.clear();if(tool!=='select')chosen=undefined;changed();}

 // ---- Drawing it ----
 const r1=(v:number)=>Math.round(v*10)/10,trace=(line:readonly Vec3[])=>{let d='',pen=false;for(const p of line){const s=view.project(world(p));if(!s){pen=false;continue;}d+=(pen?'L':'M')+r1(s[0])+' '+r1(s[1]);pen=true;}return d;};
 const disc=(p:Vec3,r:number)=>{const s=view.project(world(p));return s?`M${r1(s[0]-r)} ${r1(s[1])}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`:'';};
 let made:{line:Vec3[];path?:SweepPath&{from:number[]}}={line:[]};
 function shape(){
  middles=[];if(points.length<2){made={line:points.map(spot)};return;}
  try{const path=spacePath(profile(),value);made={line:pathPoints(path),path};
   for(let i=0;i<path.from.length;i++){const a=path.from[i],b=path.from[i+1]??path.segments.length;if(b<=a)continue;const line=pathPoints({start:a?path.segments[a-1].to:path.start,segments:path.segments.slice(a,b)}),lengths=[0];for(let j=1;j<line.length;j++)lengths.push(lengths[j-1]+size(sub(line[j],line[j-1])));const half=lengths[lengths.length-1]/2,j=Math.max(1,lengths.findIndex(l=>l>=half)),s=(half-lengths[j-1])/(lengths[j]-lengths[j-1]||1);middles.push({at:rounded(add(line[j-1],sub(line[j],line[j-1]),s)),after:i});}
  }catch(error){made={line:points.map(spot)};say(error);}
 }
 function draw(){
  if(ended)return;const parts:Record<string,string>={},put=(name:string,d:string)=>{parts[name]=(parts[name]??'')+d;},line=trace(made.line);put('halo',line);put('free',line);
  points.forEach((p,i)=>put(i===chosen?'point-on':'point',disc(spot(p),i===chosen?6:4.5)));
  if(tool==='select')middles.forEach(m=>put('middle',disc(m.at,3)));
  if(tool==='select'&&chosen!==undefined&&points[chosen]){const p=spot(points[chosen]);AXES.forEach((k,i)=>{const e=arrow(p,i),a=view.project(world(p)),b=view.project(world(e));if(!a||!b)return;const l=Math.hypot(b[0]-a[0],b[1]-a[1]);if(l<10)return;const x=(b[0]-a[0])/l,y=(b[1]-a[1])/l,at=(s:number,w:number)=>`${r1(b[0]-s*x-w*y)} ${r1(b[1]-s*y+w*x)}`;put(k,`M${r1(a[0]+9*x)} ${r1(a[1]+9*y)}L${at(0,0)}M${at(9,5)}L${at(0,0)}L${at(9,-5)}`);});}
  const from=last(),to=tool!=='select'&&(aim||typed.size)?next()?.map(value) as Vec3|undefined:grab?.index!==undefined&&grab.moved?spot(points[grab.index]):undefined;
  if(to){
   if(tool!=='select'){
    if(from){let ahead:Vec3[]=[from,to];if(tool==='curve'&&points.length>1&&size(sub(to,from))>1e-6)try{const all=spacePath({kind:'space',id,points:[...points.slice(0,-1),turning(points[points.length-1]),{at:to,smooth:true}]as SpacePoint[]},value);const a=all.from[points.length-1];ahead=pathPoints({start:a?all.segments[a-1].to:all.start,segments:all.segments.slice(a)});}catch{/* Straight will do. */}put('new',trace(ahead));}
    put('new',disc(to,3));
   }
   // How high it is over the plane.
   if(Math.abs(to[2])>1e-6)put('guide',trace([to,[to[0],to[1],0]])+disc([to[0],to[1],0],2));
  }
  if(aim?.guide&&aim.axis!==undefined&&to){const k=AXES[aim.axis],a=aim.guide[0];put(k,trace([a,to]));}
  for(const [name,e] of Object.entries(paths)){const d=parts[name]??'';if(e.getAttribute('d')!==d)e.setAttribute('d',d);}
  const word=to&&aim?.label&&(tool!=='select'||grab?.moved)?aim.label:'',s=to&&view.project(world(to));note.textContent=word;note.hidden=!word;if(word&&s){note.style.left=`${s[0]+14}px`;note.style.top=`${s[1]-30}px`;}
  drawLive(to,from);
 }
 const turning=({radius:_,...p}:SpacePoint):SpacePoint=>({...p,smooth:true});
 let liveFor='';
 function drawLive(to:Vec3|undefined,from:Vec3|undefined){
  const list=fields(),at=tool==='select'&&chosen!==undefined&&points[chosen]?spot(points[chosen]):to,key=`${tool}|${chosen}|${list.map(f=>f.key).join()}`;if(!list.length||!at&&!live.contains(focused())){live.hidden=true;liveFor='';return;}
  if(liveFor!==key){liveFor=key;live.replaceChildren(...list.map(f=>{const wrap=el('label'),input=el('input');input.type='text';input.inputMode='decimal';input.autocomplete='off';input.spellcheck=false;input.dataset.key=f.key;input.setAttribute('aria-label',`${f.label} (mm)`);wrap.title=f.label;wrap.append(el('span','',f.sign),input);input.oninput=()=>{if(input.value.trim())typed.set(f.key,input.value);else typed.delete(f.key);draw();};input.onchange=()=>{if(tool==='select'&&typed.size)enter();};return wrap;}),iconButton('Save sketch',t('Apply'),()=>enter()));}
  const p=tool==='select'?points[chosen!]:undefined,now:Record<string,FeatureScalar|undefined>=p?{x:p.at[0],y:p.at[1],z:p.at[2],r:p.radius??0}:{x:at?.[0],y:at?.[1],z:at?.[2],...(from&&to?{l:size(sub(to,from))}:{})};
  for(const input of live.querySelectorAll('input')){const k=input.dataset.key!;if(typed.has(k)||focused()===input&&tool==='select')continue;const v=now[k],text=typeof v==='number'?shown(v):v??'';if(input.value!==text)input.value=text;}
  live.hidden=false;if(!at||live.contains(focused()))return;const s=view.project(world(at)),box=viewHost.getBoundingClientRect(),own=live.getBoundingClientRect();if(!s)return;
  const beside=['left','right'].map(side=>bar.dataset.dock===side?bar.getBoundingClientRect():undefined),low=beside[0]?beside[0].right-box.left+6:4,high=(beside[1]?beside[1].left-box.left-6:box.width-4)-own.width;
  live.style.left=`${Math.max(4,Math.max(low,Math.min(high,s[0]+24)))}px`;
  // Under a chosen point the lines that go down from it stay in sight, if there is room.
  let under=s[1]+24;if(tool==='select')for(const q of made.line){const r=view.project(world(q)),x=r&&r[0]-s[0];if(r&&x!>-20&&x!<own.width+40&&r[1]+16>under)under=r[1]+16;}
  live.style.top=`${Math.max(4,under+own.height+60<box.height?under:Math.min(box.height-own.height-4,Math.max(4,s[1]-own.height-70)))}px`;
 }
 function changed(){
  if(ended)return;shape();for(const key of ['select','line','curve'] as const)buttons.get(key)!.setAttribute('aria-pressed',String(tool===key));
  const ring=buttons.get('ring')!;ring.setAttribute('aria-pressed',String(closed));ring.setAttribute('aria-disabled',String(points.length<3));for(const key of ['pipe','save'])buttons.get(key)!.setAttribute('aria-disabled',String(points.length<2));
  const items:HTMLElement[]=[],i=chosen;
  if(tool==='select'&&i!==undefined&&points[i]){
   const p=points[i],inner=closed||i>0&&i<points.length-1,goes=closed||i<points.length-1;
   if(inner)items.push(iconButton(p.smooth?'Sharp corner':'Smooth corner',p.smooth?t('Corner'):t('Smooth'),()=>change(()=>{if(p.smooth)delete p.smooth;else{p.smooth=true;delete p.radius;}})));
   const follows=points[(i+1)%points.length];if(goes&&(p.smooth||follows.smooth)){const b=iconButton('Straight',t('Straight to the next point'),()=>change(()=>{if(p.straight)delete p.straight;else p.straight=true;}));b.setAttribute('aria-pressed',String(!!p.straight));items.push(b);}
   items.push(iconButton('Delete',t('Delete'),()=>remove(i)));
  }
  for(const e of [...own.children])if(!e.classList.contains('bar-grip'))e.remove();own.append(...items);own.hidden=!items.length;
  viewHost.dataset.sketch=JSON.stringify({tool,points:points.length,smooth:points.filter(p=>p.smooth).length,closed,chosen,at:points.map(spot)});draw();
 }
 function finish(pipe:boolean){
  if(ended)return;if(points.length<2){options.say(t('A curve needs at least two points.'));return;}
  try{spacePath(profile(),value);}catch(error){say(error);return;}
  const curve={name:options.name,profile:profile()};end();options.done(curve,pipe);
 }
 function leave(){if(ended)return;end();options.cancelled();}
 function end(){ended=true;stopDraw();guard.end();options.dock.remove(bar);options.dock.remove(own);layer.remove();top.remove();delete viewHost.dataset.sketch;options.say('');view.canvas.removeEventListener('touchend',noGhost);
  viewHost.removeEventListener('pointerdown',down,true);window.removeEventListener('pointermove',move,true);window.removeEventListener('pointerup',up,true);window.removeEventListener('pointercancel',up,true);window.removeEventListener('keydown',keys,true);}
 viewHost.addEventListener('pointerdown',down,true);window.addEventListener('pointermove',move,true);window.addEventListener('pointerup',up,true);window.addEventListener('pointercancel',up,true);window.addEventListener('keydown',keys,true);
 const noGhost=(event:TouchEvent)=>{if(event.cancelable)event.preventDefault();};view.canvas.addEventListener('touchend',noGhost,{passive:false});
 const stopDraw=view.onDraw(draw);changed();view.canvas.focus({preventScroll:true});
 return {get active(){return !ended;},cancel:leave,undo(){step(past,future);},redo(){step(future,past);}};
}
