// SPDX-License-Identifier: BSD-3-Clause
// Curves through space, drawn in the 3D view (docs/SKETCHER.md#curves-in-space). A tap places a point, pulling beside the
// points turns the view as always. The next point runs along X, Y or Z when the pointer is near that direction, lands on
// corners and faces of bodies, or else on the level of the last one. A point that is chosen has three arrows to pull it by.
// Points and lines that are chosen take sizes and rules (space-rules.ts), solved in the worker of the sketcher.
import {contradiction,describeSpaceRule,drawnValueIn,featureValue,nameSpacePoints,nextSpaceRule,pathPoints,spacePath,spaceRulePoints,spaceSizeNow,t,tidySpaceRules} from '@brickwright/cad-core';
import type {CadDocument,FaceFrame,FeatureScalar,SpacePoint,SpaceProfile,SpaceRule,SpaceRuleKind,SpaceSpot,SweepPath,Vec3} from '@brickwright/cad-core';
import {AXIS_COLOURS} from './axis-colours.js';
import {openDrawingSolver} from './drawing-solve.js';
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
interface Kept {points:SpacePoint[];closed:boolean;rules:SpaceRule[]}
type Sized=Extract<SpaceRule,{value:FeatureScalar}>;
type Loose<T>=T extends unknown?Omit<T,'id'>:never;
const NS='http://www.w3.org/2000/svg',NEAR=10,AXES=['x','y','z'] as const;
const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a:Vec3,b:Vec3,s=1):Vec3=>[a[0]+s*b[0],a[1]+s*b[1],a[2]+s*b[2]],dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],size=(a:Vec3)=>Math.hypot(...a);
const shown=(v:number)=>String(Number(v.toFixed(2))+0);

export function mountCurveTool(options:CurveToolOptions){
 const {doc,view,viewHost,frame}=options,value=(v:FeatureScalar)=>featureValue(v,doc),axes:Vec3[]=[frame.u,frame.v,frame.n];
 const world=(p:Vec3):Vec3=>axes.reduce((q,a,i)=>add(q,a,p[i]),frame.origin),local=(p:Vec3):Vec3=>{const d=sub(p,frame.origin);return axes.map(a=>dot(d,a)) as Vec3;};
 const el=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text?:string)=>{const e=document.createElement(tag);if(className)e.className=className;if(text!==undefined)e.textContent=text;return e;};
 let points:SpacePoint[]=structuredClone(options.profile?.points??[]),closed=!!options.profile?.closed,rules:SpaceRule[]=structuredClone(options.profile?.rules??[]),tool:Tool=options.profile?'select':'line',chosen:number|undefined,aim:Aim|undefined,ended=false,lock:number|undefined;
 /** Points `p3` and lines `l2` (from point 2 to the next) in the order they were chosen; `chosen` is a point that is chosen alone. */
 let picks:string[]=[],sign:string|undefined,editing:string|undefined,wrong=new Set<string>(),settled=new Set<number>();
 let past:Kept[]=[],future:Kept[]=[];const solver=openDrawingSolver(doc);const typed=new Map<string,string>(),id=options.profile?.id??`curve-${Math.random().toString(36).slice(2,10)}`;
 const spot=(p:SpacePoint):Vec3=>p.at.map(value) as Vec3,profile=():SpaceProfile=>({kind:'space',id,points:structuredClone(points),...(closed?{closed:true as const}:{}),...(rules.length?{rules:structuredClone(rules)}:{})});
 const kept=():Kept=>({points:structuredClone(points),closed,rules:structuredClone(rules)}),take1=(k:Kept)=>{({points,closed,rules}=k);};
 const choose=(...names:string[])=>{picks=names;chosen=names.length===1&&names[0][0]==='p'?Number(names[0].slice(1)):undefined;sign=editing=undefined;typed.clear();};
 const say=(error:unknown)=>options.say(error instanceof Error?error.message:String(error));
 function change(edit:()=>void){past.push(kept());future=[];wrong.clear();edit();leaveWays();if(rules.length)take1({...kept(),...tidied(kept())});options.say('');changed();measureFreedom();}
 const tidied=(k:Kept):Kept=>{const p=tidySpaceRules({kind:'space',id,points:k.points,rules:k.rules});return {points:p.points,closed:k.closed,rules:p.rules??[]};};
 function step(from:Kept[],to:Kept[]){const p=from.pop();if(!p)return;to.push(kept());take1(p);wrong.clear();const there=picks.filter(k=>Number(k.slice(1))<(k[0]==='p'?points.length:closed?points.length:points.length-1));choose(...there);changed();measureFreedom();}

 // ---- Directions at points ----
 const straightAt=(i:number)=>!!points[i].straight,inner=(i:number)=>closed||i>0&&i<points.length-1;
 /** Whether the curve can be given a direction at a point: where it is smooth, or ends, and is not straight beside it. */
 const leads=(i:number)=>{const n=points.length,after=closed||i<n-1,before=closed||i>0;return n>1&&!(after&&straightAt(i))&&!(before&&straightAt((i+n-1)%n))&&(inner(i)?!!points[i].smooth:true);};
 /** A corner or a straight line has no direction of its own. */
 function leaveWays(){points.forEach((p,i)=>{if(p.way&&!leads(i))delete p.way;});}
 const REACH=70,unit=(a:Vec3):Vec3=>{const l=size(a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
 /** The way the curve runs in at a point now. */
 function runs(i:number):Vec3{const p=spot(points[i]),after=stretches[i],before=stretches[(i+points.length-1)%points.length];if(after&&(closed||i<points.length-1)&&after.length>1)return unit(sub(after[1],after[0]));if(before&&before.length>1)return unit(sub(before[before.length-1],before[before.length-2]));return unit(sub(p,[0,0,0]));}
 const tip=(i:number):Vec3=>add(spot(points[i]),unit(points[i].way!),view.scaleAt(world(spot(points[i])))*REACH);
 /** Turns the direction of a point to where the pointer is, as if it held the arrow on a ball round the point. */
 function steer(event:PointerEvent,i:number,free:boolean){
  const c=spot(points[i]),r=view.scaleAt(world(c))*REACH,{origin,direction}=view.rayAt(event.clientX,event.clientY),o=local(origin),d=unit(sub(local(add(origin,direction)),o)),m=dot(sub(c,o),d),near=add(o,d,m),off=sub(near,c),h=size(off),now=unit(points[i].way!);
  let way=h>=r?unit(off):unit(add(off,d,(dot(now,d)>0?1:-1)*Math.sqrt(r*r-h*h)));
  if(!free)for(let k=0;k<3;k++)for(const s of [1,-1]){const e:Vec3=[0,0,0];e[k]=s;if(size(sub(way,e))<.09)way=e;}
  points[i].way=way.map(v=>Number(v.toFixed(6))+0) as Vec3;
 }

 // ---- Sizes and rules ----
 /** One after the other: each starts from what the one before left. */
 let queue:Promise<unknown>=Promise.resolve(),waiting=0,asked=0;
 const inTurn=<T>(run:()=>Promise<T>):Promise<T|undefined>=>{waiting++;const mine=queue.then(async()=>ended?undefined:await run()).catch(error=>{if(!ended)say(error);return undefined;}).finally(()=>{waiting--;if(!ended)draw();});queue=mine;return mine;};
 /** How free the curve is now: settled points are drawn dark. */
 function measureFreedom(){const ticket=++asked;settled=new Set();if(!rules.length)return;void solver.space(profile(),{freedom:true}).then(s=>{if(ended||ticket!==asked||!s?.ok)return;settled=new Set(s.freedom?.settled);changed();}).catch(say);}
 /** Changes the curve so that its rules hold; if they cannot, it stays as it is and what is in the way is named. `news`: the last rule must say something new. */
 const propose=(edit:(k:Kept)=>void,how:{targets?:Record<number,Vec3>;news?:boolean}={})=>inTurn(async()=>{
  const next=kept();edit(next);const k=tidied(next),wish:SpaceProfile={kind:'space',id,points:k.points,...(k.rules.length?{rules:k.rules}:{})};options.say('');wrong.clear();
  const solved=k.rules.length?await solver.space(wish,{freedom:true,...(how.targets?{targets:how.targets}:{})}):undefined;if(ended||k.rules.length&&!solved)return false;
  if(solved&&!solved.ok){wrong=new Set(solved.rules);options.say(contradiction(wish,solved.rules));changed();return false;}
  if(solved?.ok&&how.news&&solved.freedom?.spare.includes(k.rules[k.rules.length-1].id)){options.say(t('This already follows from the other rules.'));changed();return false;}
  const points2=solved?.ok?solved.profile.points:k.points;
  if(how.targets)for(const [i,at] of Object.entries(how.targets))if(size(sub(points2[Number(i)].at.map(value) as Vec3,at))>1e-3){options.say(t('Its rules do not let it go there.'));changed();return false;}
  past.push(kept());future=[];take1({points:points2,closed:k.closed,rules:k.rules});asked++;settled=new Set(solved?.ok?solved.freedom?.settled:[]);changed();return true;
 });
 const count=()=>closed?points.length:points.length-1,ends=(line:number):[number,number]=>[line,(line+1)%points.length];
 /** What is chosen, as points and lines. Two points count as the line between them. */
 function meant(){const p=picks.filter(k=>k[0]==='p').map(k=>Number(k.slice(1))),l=picks.filter(k=>k[0]==='l').map(k=>ends(Number(k.slice(1))));return {points:p,lines:l,pair:l.length===1&&!p.length?l[0]:p.length===2&&!l.length?[p[0],p[1]] as [number,number]:undefined};}
 /** The three points of an angle that is chosen, its corner in the middle. */
 function corner():[number,number,number]|undefined{
  const {points:p,lines:l}=meant();if(p.length===3&&!l.length)return [p[0],p[1],p[2]];if(l.length!==2||p.length)return undefined;
  const b=l[0].find(i=>l[1].includes(i));if(b===undefined)return undefined;const a=l[0].find(i=>i!==b)!,c=l[1].find(i=>i!==b)!;return a===c?undefined:[a,b,c];
 }
 const sameRule=(a:Loose<SpaceRule>,b:SpaceRule)=>a.kind===b.kind&&JSON.stringify([...spaceRulePoints({id:'',...a} as SpaceRule)].sort())===JSON.stringify([...spaceRulePoints(b)].sort())&&(!('axis' in a)||a.axis===(b as {axis?:string}).axis);
 /** Adds a rule between points, or takes it off again if it is there. A size opens for typing. */
 function rule(kind:SpaceRuleKind,which:readonly number[],axis?:'x'|'y'|'z'){
  let id2='',old:SpaceRule|undefined;const sized=kind==='angle'||kind.startsWith('distance');
  {const names=which.map(i=>points[i].id),guess={kind,...Object.fromEntries((kind==='fix'?['point']:['a','b','c','d'].slice(0,which.length)).map((key,i)=>[key,names[i]??''])),...(axis?{axis}:{})} as Loose<SpaceRule>;old=rules.find(r=>sameRule(guess,r));}
  if(old&&sized){edit(old.id);return;}if(old){const gone=old.id;change(()=>{rules=rules.filter(r=>r.id!==gone);});return;}
  void propose(k=>{
   const names=nameSpacePoints(k.points,which);id2=nextSpaceRule(k.rules);const made={id:id2,kind,...(kind==='fix'?{point:names[0],at:k.points[which[0]].at.map(value)}:Object.fromEntries(['a','b','c','d'].slice(0,names.length).map((key,i)=>[key,names[i]]))),...(axis?{axis}:{}),...(sized?{value:0}:{})} as unknown as SpaceRule;
   if(sized)(made as Sized).value=Number(spaceSizeNow({kind:'space',id,points:k.points},made,drawnValueIn(doc)).toFixed(3));k.rules.push(made);
  },{news:true}).then(done=>{if(done&&sized&&!ended)edit(id2);});
 }
 function edit(rule:string){editing=rule;sign=undefined;typed.clear();changed();const box=live.querySelector('input');box?.focus();box?.select();}
 const without=(rule:string)=>{sign=editing=undefined;change(()=>{rules=rules.filter(r=>r.id!==rule);});};

 // ---- Over the view ----
 const layer=el('div','sketcher curve-tool'),svg=document.createElementNS(NS,'svg'),top=el('div','sketcher sketch-top'),live=el('div','sketch-live'),note=el('span','sketch-note');layer.append(svg,note);top.append(live);viewHost.append(layer,top);live.hidden=note.hidden=true;
 const paths=Object.fromEntries((['guide','dim','halo','free','selected','new','x','y','z','point','point-settled','point-on','middle'] as const).map(name=>{const p=document.createElementNS(NS,'path');p.setAttribute('class',name==='middle'?'sketch-point curve-middle':`sketch-${name}`);if(name==='x'||name==='y'||name==='z'){p.style.stroke=AXIS_COLOURS[name];p.style.strokeWidth='3';}svg.append(p);return [name,p];})) as Record<string,SVGPathElement>;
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
 function given(key:string):FeatureScalar|undefined{const text=typed.get(key)?.trim();if(!text)return undefined;try{return key==='v'?readToolValue(text,doc,size1()?.kind==='angle'?'°':'mm',0,size1()?.kind==='angle'?180:1e5):readToolValue(text,doc,'mm',-1e5,1e5);}catch{return undefined;}}
 /** The next point: where the pointer is, with what was typed. */
 function next():SpaceSpot|undefined{
  const from=last(),l=given('l'),base=aim?.at??from;if(!base&&!AXES.every(k=>given(k)!==undefined))return undefined;let at:SpaceSpot=[...(base??[0,0,0])];
  if(from&&l!==undefined&&aim){const way=sub(aim.at,from),n=size(way);if(n>1e-9)at=aim.axis!==undefined&&typeof l==='string'?from.map((v,i)=>i===aim!.axis?`${shown(v)} + (${way[i]<0?'-':''}(${l}))`:v) as SpaceSpot:add(from,way,value(l)/n);}
  AXES.forEach((k,i)=>{const v=given(k);if(v!==undefined)at[i]=v;});return at;
 }
 function put(){
  const at=next();if(!at)return;if(aim?.close&&!typed.size){change(()=>{closed=true;tool='select';choose();});return;}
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
 interface Grab {id:number;/** The arrow of its direction is held. */way?:true;x:number;y:number;moved:boolean;index?:number;axis?:number;start:Vec3;shift:number;middle?:number;line?:number;/** Where it was pulled last, when rules decide where it goes. */want?:Vec3;asking?:true;dropped?:true}
 let grab:Grab|undefined;const fingers=new Set<number>();
 const target=(event:Event)=>event.composedPath()[0],inside=(event:Event)=>target(event)===view.canvas,focused=()=>(viewHost.getRootNode() as Document|ShadowRoot).activeElement;
 let middles:{at:Vec3;after:number}[]=[];
 const arrow=(p:Vec3,i:number):Vec3=>{const q=[...p] as Vec3;q[i]+=view.scaleAt(world(p))*52;return q;};
 function meet(event:PointerEvent):Pick<Grab,'index'|'axis'|'middle'|'line'|'way'>|undefined{
  const reach=event.pointerType==='touch'?22:NEAR,box=viewHost.getBoundingClientRect(),x=event.clientX-box.left,y=event.clientY-box.top;if(tool!=='select')return undefined;
  if(chosen!==undefined&&points[chosen]?.way&&off(event,world(tip(chosen)))<=reach)return {index:chosen,way:true};
  const near=points.map((p,index)=>({index,d:off(event,world(spot(p)))})).filter(e=>e.d<=reach).sort((a,b)=>a.d-b.d)[0];if(near)return {index:near.index};
  if(chosen!==undefined){
   const p=spot(points[chosen]),a=view.project(world(p));
   if(a)for(const axis of [2,0,1]){const b=view.project(world(arrow(p,axis)));if(!b)continue;const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy;if(l<100)continue;const s=((x-a[0])*dx+(y-a[1])*dy)/l;if(s>.15&&s<1.25&&Math.hypot(a[0]+s*dx-x,a[1]+s*dy-y)<=reach*.8)return {index:chosen,axis};}
  }
  const middle=middles.map((m,i)=>({i,d:off(event,world(m.at))})).filter(e=>e.d<=reach).sort((a,b)=>a.d-b.d)[0];if(middle)return {middle:middle.i,line:middles[middle.i].after};
  // Beside the middle a line can be chosen; the view turns when it is pulled there.
  let best:{line:number;d:number}|undefined;stretches.forEach((line,i)=>{let a=view.project(world(line[0]));for(const p of line.slice(1)){const b=view.project(world(p));if(a&&b){const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy,s=l?Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/l)):0,d=Math.hypot(a[0]+s*dx-x,a[1]+s*dy-y);if(d<=reach*.7&&(!best||d<best.d))best={line:i,d};}a=b;}});
  return best?{line:best.line}:undefined;
 }
 function down(event:PointerEvent){
  if(!inside(event))return;if(event.pointerType==='touch'){fingers.add(event.pointerId);if(fingers.size>1){release();return;}}else if(event.button!==0||event.altKey)return;
  const met=meet(event);grab={id:event.pointerId,x:event.clientX,y:event.clientY,moved:false,start:[0,0,0],shift:0,...met};
  // On a point the view stays; beside it the view turns.
  if(met&&(met.index!==undefined||met.middle!==undefined)){event.preventDefault();event.stopImmediatePropagation();try{view.canvas.setPointerCapture(event.pointerId);}catch{/* Gone already. */}pulls++;if(met.index!==undefined){grab.start=spot(points[met.index]);if(met.axis!==undefined)grab.shift=along(event,grab.start,met.axis)??0;}}
  view.canvas.focus({preventScroll:true});
 }
 const along=(event:PointerEvent,from:Vec3,axis:number)=>{const before=lock;lock=axis;const a=look(event,from,true);lock=before;return a&&a.at[axis]-from[axis];};
 function move(event:PointerEvent){
  if(grab&&grab.id===event.pointerId){
   if(!grab.moved&&Math.hypot(event.clientX-grab.x,event.clientY-grab.y)<5)return;
   if(!grab.moved){grab.moved=true;if(grab.index!==undefined||grab.middle!==undefined){past.push(kept());future=[];wrong.clear();if(grab.middle!==undefined)insert(grab);choose(`p${grab.index}`);}}
   if(grab.index===undefined)return;event.preventDefault();event.stopImmediatePropagation();
   if(grab.way){steer(event,grab.index,event.ctrlKey||event.metaKey);changed();return;}
   const free=event.ctrlKey||event.metaKey,p=points[grab.index],goes=(at:SpaceSpot)=>{if(rules.length)pull(grab!,at.map(value) as Vec3);else p.at=at;};
   if(grab.axis!==undefined){const s=along(event,grab.start,grab.axis);if(s!==undefined){const at=[...p.at] as SpaceSpot,v=grab.start[grab.axis]+s-grab.shift,r=step1(grab.start);at[grab.axis]=free?v:Number((Math.round(v/r)*r).toFixed(6));goes(at);}}
   else{const a=look(event,grab.start,free,grab.index);if(a){goes([...a.at]);aim=a;}}
   changed();return;
  }
  if(!inside(event)||event.buttons||tool==='select'||closed||event.pointerType==='touch'){if(!grab&&aim&&!inside(event)&&!live.contains(target(event) as Node)){aim=undefined;draw();}return;}
  aim=look(event,last(),event.ctrlKey||event.metaKey);draw();
 }
 /** With rules, the point goes where the solver can take it; the newest place is asked for as soon as it has answered. */
 let pulls=0;
 function pull(g:Grab,at:Vec3){
  g.want=at;if(g.asking)return;g.asking=true;waiting++;const ask=g.want;
  void solver.space(profile(),{targets:{[g.index!]:ask},key:`${id} ${pulls}`}).then(s=>{if(ended)return;if(s?.ok&&g.moved&&!g.dropped)points=s.profile.points;}).catch(say).finally(()=>{g.asking=undefined;waiting--;if(ended||g.dropped)return;if(g.want!==ask)pull(g,g.want!);else{changed();if(!grab)measureFreedom();}});
 }
 function insert(g:Grab){const m=middles[g.middle!],before=points[m.after],n=points[(m.after+1)%points.length],bent=!before.straight&&(before.smooth||n.smooth);pulls++;points.splice(m.after+1,0,{at:[...m.at],...(bent?{smooth:true as const}:{}),...(before.straight?{straight:true as const}:{})});g.index=m.after+1;g.start=[...m.at];}
 function release(){if(grab)grab.dropped=true;if(grab&&grab.moved&&grab.index!==undefined){const p=past.pop();if(p)take1(p);}grab=undefined;changed();}
 function up(event:PointerEvent){
  fingers.delete(event.pointerId);const g=grab;if(!g||g.id!==event.pointerId)return;if(event.type==='pointercancel'){release();return;}grab=undefined;
  if(g.moved){if(g.index!==undefined){aim=undefined;changed();measureFreedom();}return;}
  if(tool==='select'){
   const name=g.index!==undefined?`p${g.index}`:g.line!==undefined?`l${g.line}`:undefined,more=event.shiftKey||event.metaKey||event.ctrlKey||event.pointerType==='touch'&&!!picks.length;
   if(!name){if(!event.shiftKey)choose();}else if(more)choose(...(picks.includes(name)?picks.filter(k=>k!==name):[...picks,name]));else choose(name);changed();return;
  }
  if(closed)return;const spot={clientX:event.clientX,clientY:event.clientY},free=event.ctrlKey||event.metaKey,touch=event.pointerType==='touch',place=()=>{aim=look(spot,last(),free);put();if(touch){aim=undefined;draw();}};
  // A finger does not come by before it taps: the corners of the body are read first.
  const met=touch?view.surfaceAt(spot.clientX,spot.clientY):undefined;if(met)read(met.id);const wait=met&&reading.get(met.id);
  if(!wait){place();return;}
  const before=past.length;options.say(t('Reading edges and faces…'));void wait.then(()=>{if(ended)return;options.say('');if(past.length===before&&tool!=='select')place();});
 }

 // ---- Typing ----
 const size1=()=>rules.find((r):r is Sized=>r.id===editing&&'value' in r);
 const fields=():{key:string;sign:string;label:string;unit?:string}[]=>size1()?[{key:'v',sign:size1()!.kind==='angle'?'∠':'↔',label:size1()!.kind==='angle'?t('Angle'):t('Size'),unit:size1()!.kind==='angle'?'°':'mm'}]:tool==='select'?chosen===undefined?[]:[...AXES.map(key=>({key,sign:key.toUpperCase(),label:t`${key.toUpperCase()} of the point`})),...(rounds(chosen)?[{key:'r',sign:'R',label:t('Corner radius')}]:[])]:closed?[]:[...(last()?[{key:'l',sign:'↔',label:t('Length')}]:[]),...AXES.map(key=>({key,sign:key.toUpperCase(),label:t`${key.toUpperCase()} of the point`}))];
 const bent=(i:number)=>{const a=points[i],b=points[(i+1)%points.length];return !a.straight&&!!(a.smooth||b.smooth||a.way||b.way);};
 /** A corner between two straight lines can be rounded. */
 const rounds=(i:number)=>!points[i].smooth&&(closed||i>0&&i<points.length-1)&&!bent(i)&&!bent((i+points.length-1)%points.length);
 function enter(){
  if(!typed.size){if(editing){editing=undefined;changed();view.canvas.focus({preventScroll:true});return;}if(tool==='select'||points.length>1)finish(true);return;}
  const bad=fields().find(f=>typed.get(f.key)?.trim()&&given(f.key)===undefined);if(bad){options.say(t`${bad.label}: enter a number that fits.`);return;}
  if(editing){const id2=editing,v=given('v');if(v===undefined)return;typed.clear();void propose(k=>{for(const r of k.rules)if(r.id===id2&&'value' in r)r.value=v;}).then(done=>{if(ended)return;if(done){editing=undefined;view.canvas.focus({preventScroll:true});}changed();});return;}
  if(tool!=='select'){put();view.canvas.focus({preventScroll:true});return;}
  const i=chosen!,values=new Map(fields().map(f=>[f.key,given(f.key)]));typed.clear();const set=(p:SpacePoint)=>{p.at=AXES.map((k,j)=>values.get(k)??p.at[j]) as SpaceSpot;const r=values.get('r');if(r!==undefined){if(value(r)>0)p.radius=r;else delete p.radius;}};
  if(rules.length){const p=structuredClone(points[i]);set(p);void propose(k=>set(k.points[i]),{targets:{[i]:spot(p)}});}else change(()=>set(points[i]));view.canvas.focus({preventScroll:true});
 }
 function keys(event:KeyboardEvent){
  const from=target(event);if(from instanceof HTMLElement&&from!==document.body&&!viewHost.contains(from))return;const input=from instanceof HTMLInputElement&&live.contains(from),command=event.metaKey||event.ctrlKey,take=()=>{event.preventDefault();event.stopImmediatePropagation();},key=event.key.toLowerCase();
  if(command&&key==='z'){take();if(event.shiftKey)step(future,past);else step(past,future);return;}if(command&&key==='y'){take();step(future,past);return;}if(command)return;
  if(event.key==='Escape'){take();if(typed.size||lock!==undefined){typed.clear();lock=undefined;}else if(editing||sign)editing=sign=undefined;else if(tool!=='select')tool='select';else choose();aim=undefined;changed();view.canvas.focus({preventScroll:true});return;}
  if(event.key==='Enter'){take();enter();return;}
  if(event.key==='Tab'&&!live.hidden&&(input||from===view.canvas)){const all=[...live.querySelectorAll('input')],i=all.indexOf(from as HTMLInputElement),n=all[(i+(event.shiftKey?-1:1)+all.length)%all.length];if(n){take();n.focus();n.select();}return;}
  if(input){event.stopPropagation();return;}
  if((event.key==='Delete'||event.key==='Backspace')&&(tool!=='select'||sign||picks.some(k=>k[0]==='p'))){take();if(sign)without(sign);else remove(...(tool==='select'?meant().points:[points.length-1]));return;}
  if(/^[0-9.\-(]$/.test(event.key)&&fields().length){take();const box=live.querySelector('input');if(box){live.hidden=false;box.focus();box.value=event.key;box.dispatchEvent(new Event('input'));}return;}
  // Hold the next point to an axis.
  if(['x','y','z'].includes(key)&&tool!=='select'&&last()){take();const i=AXES.indexOf(key as 'x');lock=lock===i?undefined:i;draw();return;}
  if(key==='d'&&tool==='select'&&picks.length){const angle=corner(),{pair}=meant();if(pair||angle){take();if(pair)rule('distance',pair);else rule('angle',angle!);}return;}
  if(key==='l'){take();setTool('line');}else if(key==='c'){take();setTool('curve');}else if(key==='v'){take();setTool('select');}
 }
 function remove(...which:number[]){const gone=which.filter(i=>points[i]).sort((a,b)=>b-a);if(!gone.length)return;change(()=>{for(const i of gone)points.splice(i,1);if(points.length<3)closed=false;choose();});}
 function setTool(next:Tool){tool=closed?'select':next;if(closed&&next!=='select')options.say(t('It is closed. Open the ring to draw on.'));aim=undefined;lock=undefined;typed.clear();if(tool!=='select')choose();changed();}

 // ---- Drawing it ----
 const r1=(v:number)=>Math.round(v*10)/10,trace=(line:readonly Vec3[])=>{let d='',pen=false;for(const p of line){const s=view.project(world(p));if(!s){pen=false;continue;}d+=(pen?'L':'M')+r1(s[0])+' '+r1(s[1]);pen=true;}return d;};
 const disc=(p:Vec3,r:number)=>{const s=view.project(world(p));return s?`M${r1(s[0]-r)} ${r1(s[1])}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`:'';};
 let made:{line:Vec3[];path?:SweepPath&{from:number[]}}={line:[]};
 /** Per line its points on the way. */
 let stretches:Vec3[][]=[];
 function shape(){
  middles=[];stretches=[];if(points.length<2){made={line:points.map(spot)};return;}
  try{const path=spacePath(profile(),value);made={line:pathPoints(path),path};
   for(let i=0;i<path.from.length;i++){const a=path.from[i],b=path.from[i+1]??path.segments.length;if(b<=a){stretches[i]=[spot(points[i]),spot(points[(i+1)%points.length])];continue;}const line=pathPoints({start:a?path.segments[a-1].to:path.start,segments:path.segments.slice(a,b)}),lengths=[0];stretches[i]=line;for(let j=1;j<line.length;j++)lengths.push(lengths[j-1]+size(sub(line[j],line[j-1])));const half=lengths[lengths.length-1]/2,j=Math.max(1,lengths.findIndex(l=>l>=half)),s=(half-lengths[j-1])/(lengths[j]-lengths[j-1]||1);middles.push({at:rounded(add(line[j-1],sub(line[j],line[j-1]),s)),after:i});}
  }catch(error){made={line:points.map(spot)};say(error);}
 }
 function draw(){
  if(ended)return;const parts:Record<string,string>={},put=(name:string,d:string)=>{parts[name]=(parts[name]??'')+d;},line=trace(made.line);put('halo',line);put('free',line);for(const k of picks)if(k[0]==='l'&&stretches[Number(k.slice(1))])put('selected',trace(stretches[Number(k.slice(1))]));
  points.forEach((p,i)=>{const on=picks.includes(`p${i}`);put(on?'point-on':settled.has(i)?'point-settled':'point',disc(spot(p),on?6:4.5));});labels(put);
  if(tool==='select')middles.forEach(m=>put('middle',disc(m.at,3)));
  if(tool==='select'&&chosen!==undefined&&points[chosen]){const p=spot(points[chosen]);AXES.forEach((k,i)=>{const e=arrow(p,i),a=view.project(world(p)),b=view.project(world(e));if(!a||!b)return;const l=Math.hypot(b[0]-a[0],b[1]-a[1]);if(l<10)return;const x=(b[0]-a[0])/l,y=(b[1]-a[1])/l,at=(s:number,w:number)=>`${r1(b[0]-s*x-w*y)} ${r1(b[1]-s*y+w*x)}`;put(k,`M${r1(a[0]+9*x)} ${r1(a[1]+9*y)}L${at(0,0)}M${at(9,5)}L${at(0,0)}L${at(9,-5)}`);});}
  if(tool==='select'&&chosen!==undefined&&points[chosen]?.way){const e=tip(chosen);put('dim',trace([spot(points[chosen]),e]));put('point-on',disc(e,5));}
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
  layer.dataset.spots=JSON.stringify(points.map(p=>view.project(world(spot(p)))?.map(r1)));layer.dataset.tip=JSON.stringify(tool==='select'&&chosen!==undefined&&points[chosen]?.way?view.project(world(tip(chosen)))?.map(r1)??null:null);drawLive(to,from);
 }
 const turning=({radius:_,...p}:SpacePoint):SpacePoint=>({...p,smooth:true});
 // ---- Sizes and signs beside the curve ----
 const GLYPH:Partial<Record<SpaceRuleKind,string>>={equal:'Same size',parallel:'Side by side',perpendicular:'Square to',fix:'Pin'},tags=new Map<string,HTMLButtonElement>();
 const glyphOf=(r:SpaceRule)=>r.kind==='along'?`Along ${r.axis.toUpperCase()}`:GLYPH[r.kind]!;
 function labels(put:(name:string,d:string)=>void){
  const where=new Map(points.flatMap((p,i)=>p.id===undefined?[]:[[p.id,i]])),shownRules=new Set<string>(),on=(i:number)=>view.project(world(spot(points[i]))),all=points.map((_,i)=>on(i)).filter(p=>!!p),mid=[0,1].map(j=>all.reduce((n,p)=>n+p![j],0)/(all.length||1)),beside=new Map<string,number>();
  const tag=(r:SpaceRule,make:()=>HTMLButtonElement,x:number,y:number)=>{let b=tags.get(r.id);if(!b){b=make();layer.append(b);tags.set(r.id,b);}shownRules.add(r.id);b.style.left=`${r1(x)}px`;b.style.top=`${r1(y)}px`;b.dataset.wrong=String(wrong.has(r.id));return b;};
  const chosenPoints=new Set(picks.flatMap(k=>k[0]==='p'?[Number(k.slice(1))]:ends(Number(k.slice(1)))));
  for(const r of rules){
   const at=spaceRulePoints(r).map(id2=>where.get(id2)!);if(at.some(i=>i===undefined))continue;const a=on(at[0]),b=at.length>1?on(at[1]):a;if(!a||!b)continue;
   if('value' in r){
    let x=(a[0]+b[0])/2,y=(a[1]+b[1])/2;
    if(r.kind==='angle'){
     const c=spot(points[at[1]]),p=sub(spot(points[at[0]]),c),q=sub(spot(points[at[2]]),c),lp=size(p)||1,lq=size(q)||1,reach=Math.min(view.scaleAt(world(c))*34,lp,lq),arc=Array.from({length:13},(_,i)=>{const s=i/12,v=p.map((e,j)=>e/lp*(1-s)+q[j]/lq*s) as Vec3,l=size(v)||1;return add(c,v,reach/l);});
     put('dim',trace(arc));const m=view.project(world(add(c,sub(arc[6],c),1.7)));if(!m)continue;[x,y]=m;
    }else{
     // Along an axis: from the first point on along it, then over to the second.
     const k=r.kind==='distance'?-1:AXES.indexOf(r.kind.slice(9) as 'x');let e:readonly [number,number]=b;
     if(k>=0){const turn=[...spot(points[at[0]])] as Vec3;turn[k]=spot(points[at[1]])[k];put('guide',trace([turn,spot(points[at[1]])]));e=view.project(world(turn))??b;x=(a[0]+e[0])/2;y=(a[1]+e[1])/2;}
     const l=Math.hypot(e[0]-a[0],e[1]-a[1])||1,n=[-(e[1]-a[1])/l,(e[0]-a[0])/l],side=(x-mid[0])*n[0]+(y-mid[1])*n[1]<0?-1:1,o=24*side,s=[a[0]+n[0]*o,a[1]+n[1]*o],f=[e[0]+n[0]*o,e[1]+n[1]*o],t1=Math.min(5,l/4),ux=(e[0]-a[0])/l,uy=(e[1]-a[1])/l;x+=n[0]*o;y+=n[1]*o;
     put('dim',`M${r1(a[0])} ${r1(a[1])}L${r1(s[0])} ${r1(s[1])}L${r1(f[0])} ${r1(f[1])}L${r1(e[0])} ${r1(e[1])}M${r1(s[0]+t1*(ux+uy*.4))} ${r1(s[1]+t1*(uy-ux*.4))}L${r1(s[0])} ${r1(s[1])}L${r1(s[0]+t1*(ux-uy*.4))} ${r1(s[1]+t1*(uy+ux*.4))}M${r1(f[0]-t1*(ux+uy*.4))} ${r1(f[1]-t1*(uy-ux*.4))}L${r1(f[0])} ${r1(f[1])}L${r1(f[0]-t1*(ux-uy*.4))} ${r1(f[1]-t1*(uy+ux*.4))}`);
    }
    const b1=tag(r,()=>{const e=el('button','sketch-size');e.type='button';e.onclick=()=>{tool='select';edit(r.id);};return e;},x,y),text=(r.kind.length>8?`${r.kind.slice(9).toUpperCase()} `:'')+shown(featureValue(r.value,doc,r.kind==='angle'?'deg':'mm'))+(r.kind==='angle'?'°':'');
    if(b1.textContent!==text)b1.textContent=text;b1.dataset.formula=String(typeof r.value==='string');b1.title=typeof r.value==='string'?r.value:t('Click to change this size');b1.style.visibility=editing===r.id?'hidden':'';continue;
   }
   // The other rules show as small signs with what is chosen, on every line they speak of.
   if(!at.some(i=>chosenPoints.has(i))&&sign!==r.id&&!wrong.has(r.id))continue;const key=[at[0],at[1]??at[0]].sort().join(),n=beside.get(key)??0;beside.set(key,n+1);
   const x=a[0]*.7+b[0]*.3+18+n*26,y=a[1]*.7+b[1]*.3+18,b2=tag(r,()=>iconButton(glyphOf(r),describeSpaceRule(profile(),r),()=>{sign=sign===r.id?undefined:r.id;editing=undefined;changed();},'sketch-sign'),x,y);b2.setAttribute('aria-pressed',String(sign===r.id));
  }
  for(const [key,b] of tags)if(!shownRules.has(key)){b.remove();tags.delete(key);}
 }
 let liveFor='';
 function drawLive(to:Vec3|undefined,from:Vec3|undefined){
  const s1=size1(),ruled=s1&&spaceRulePoints(s1).map(id2=>points.find(p=>p.id===id2)!).filter(Boolean).map(spot),list=fields(),at=ruled?ruled.length===3?ruled[1]:ruled[0].map((v,i)=>(v+ruled[1][i])/2) as Vec3:tool==='select'&&chosen!==undefined&&points[chosen]?spot(points[chosen]):to,key=`${tool}|${chosen}|${editing}|${list.map(f=>f.key).join()}`;if(!list.length||!at&&!live.contains(focused())){live.hidden=true;liveFor='';return;}
  if(liveFor!==key){liveFor=key;live.replaceChildren(...list.map(f=>{const wrap=el('label'),input=el('input');input.type='text';input.inputMode='decimal';input.autocomplete='off';input.spellcheck=false;input.dataset.key=f.key;input.setAttribute('aria-label',`${f.label} (${f.unit??'mm'})`);wrap.title=f.label;wrap.append(el('span','',f.sign),input);input.oninput=()=>{if(input.value.trim())typed.set(f.key,input.value);else typed.delete(f.key);draw();};input.onchange=()=>{if(tool==='select'&&typed.size&&!ended)enter();};return wrap;}),iconButton('Save sketch',t('Apply'),()=>enter()),...(s1?[iconButton('Delete',t('Take this size off'),()=>without(s1.id))]:[]));}
  const p=tool==='select'&&!s1?points[chosen!]:undefined,now:Record<string,FeatureScalar|undefined>=s1?{v:s1.value}:p?{x:p.at[0],y:p.at[1],z:p.at[2],r:p.radius??0}:{x:at?.[0],y:at?.[1],z:at?.[2],...(from&&to?{l:size(sub(to,from))}:{})};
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
  if(tool==='select'){
   const {pair,points:p,lines:l}=meant(),angle=corner(),there=(kind:SpaceRuleKind,which:readonly number[],axis?:string)=>{const names=which.map(n=>points[n]?.id).sort().join();return rules.some(r=>r.kind===kind&&[...spaceRulePoints(r)].sort().join()===names&&(!axis||(r as {axis?:string}).axis===axis));};
   const offer=(icon:string,label:string,kind:SpaceRuleKind,which:readonly number[],axis?:'x'|'y'|'z')=>{const b=iconButton(icon,label,()=>rule(kind,which,axis));b.setAttribute('aria-pressed',String(there(kind,which,axis)));items.push(b);};
   if(sign&&rules.some(r=>r.id===sign))items.push(iconButton('Delete',t('Take this rule off'),()=>without(sign!)));
   else{
    if(pair){
     offer('Set size',t('Length (D)'),'distance',pair);for(const k of AXES)offer(`Along ${k.toUpperCase()}`,t`Along ${k.toUpperCase()}`,'along',pair,k);
     if(!l.length)for(const k of AXES)offer(`Distance ${k.toUpperCase()}`,t`Distance along ${k.toUpperCase()}`,`distance-${k}` as 'distance-x',pair);
    }
    if(angle)offer('Set angle',t('Angle'),'angle',angle);
    if(l.length===2&&!p.length){const four=[...l[0],...l[1]];offer('Same size',t('Equal'),'equal',four);offer('Side by side',t('Parallel'),'parallel',four);offer('Square to',t('Perpendicular'),'perpendicular',four);}
    if(l.length===1&&!p.length){const line=Number(picks[0].slice(1)),m=middles.find(m=>m.after===line);if(m)items.push(iconButton('Add',t('A point in the middle'),()=>change(()=>{const g={middle:middles.indexOf(m)} as Grab;insert(g);choose(`p${g.index}`);})));}
    if(i!==undefined&&points[i])offer('Pin',t('Fixed'),'fix',[i]);
    if(p.length>1)items.push(iconButton('Delete',t('Delete'),()=>remove(...p)));
   }
  }
  if(tool==='select'&&i!==undefined&&points[i]&&!sign){
   const p=points[i],goes=closed||i<points.length-1;
   if(leads(i)){
    AXES.forEach((k,j)=>{const on=!!p.way&&Math.abs(unit(p.way)[j])>1-1e-9,b=iconButton(`Along ${k.toUpperCase()}`,t`Direction along ${k.toUpperCase()}`,()=>change(()=>{if(on)delete p.way;else{const e:Vec3=[0,0,0];e[j]=runs(i)[j]<0?-1:1;p.way=e;}}));b.setAttribute('aria-pressed',String(on));items.push(b);});
    if(p.way)items.push(iconButton('Other side',t('The other way round'),()=>change(()=>{p.way=p.way!.map(v=>-v+0) as Vec3;})),iconButton('Close',t('Take the direction off'),()=>change(()=>{delete p.way;})));
   }
   if(inner(i))items.push(iconButton(p.smooth?'Sharp corner':'Smooth corner',p.smooth?t('Corner'):t('Smooth'),()=>change(()=>{if(p.smooth)delete p.smooth;else{p.smooth=true;delete p.radius;}})));
   const follows=points[(i+1)%points.length];if(goes&&(p.smooth||follows.smooth)){const b=iconButton('Straight',t('Straight to the next point'),()=>change(()=>{if(p.straight)delete p.straight;else p.straight=true;}));b.setAttribute('aria-pressed',String(!!p.straight));items.push(b);}
   items.push(iconButton('Delete',t('Delete'),()=>remove(i)));
  }
  for(const e of [...own.children])if(!e.classList.contains('bar-grip'))e.remove();own.append(...items);own.hidden=!items.length;own.setAttribute('aria-label',i===undefined?t('For what is chosen'):t('For the chosen point'));
  viewHost.dataset.sketch=JSON.stringify({tool,points:points.length,smooth:points.filter(p=>p.smooth).length,closed,chosen,picks,rules:rules.length,ways:points.map(p=>p.way??null),settled:[...settled],wrong:[...wrong],at:points.map(spot)});draw();
 }
 function finish(pipe:boolean){
  if(ended)return;if(waiting){void queue.then(()=>new Promise(done=>setTimeout(done,20))).then(()=>finish(pipe));return;}if(points.length<2){options.say(t('A curve needs at least two points.'));return;}
  try{spacePath(profile(),value);}catch(error){say(error);return;}
  const curve={name:options.name,profile:profile()};end();options.done(curve,pipe);
 }
 function leave(){if(ended)return;end();options.cancelled();}
 function end(){ended=true;solver.dispose();stopDraw();guard.end();options.dock.remove(bar);options.dock.remove(own);layer.remove();top.remove();delete viewHost.dataset.sketch;options.say('');view.canvas.removeEventListener('touchend',noGhost);
  viewHost.removeEventListener('pointerdown',down,true);window.removeEventListener('pointermove',move,true);window.removeEventListener('pointerup',up,true);window.removeEventListener('pointercancel',up,true);window.removeEventListener('keydown',keys,true);}
 viewHost.addEventListener('pointerdown',down,true);window.addEventListener('pointermove',move,true);window.addEventListener('pointerup',up,true);window.addEventListener('pointercancel',up,true);window.addEventListener('keydown',keys,true);
 const noGhost=(event:TouchEvent)=>{if(event.cancelable)event.preventDefault();};view.canvas.addEventListener('touchend',noGhost,{passive:false});
 const stopDraw=view.onDraw(draw);changed();view.canvas.focus({preventScroll:true});
 return {get active(){return !ended;},cancel:leave,undo(){step(past,future);},redo(){step(future,past);}};
}
