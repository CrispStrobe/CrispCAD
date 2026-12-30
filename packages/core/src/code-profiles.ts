// SPDX-License-Identifier: BSD-3-Clause
import {parseCodeText,resolveCodeText} from './code-text.js';
import type {CodeTextAst} from './code-text.js';
import {textVertexBudget} from './font-budgets.js';
import {t} from './i18n.js';
import {DEFAULT_PATH_SEGMENTS,arcBulge,pathContour} from './code-path.js';
import type {ProfileArcs} from './code-path.js';
import {SpurGearProfileError} from './gears/spurGear.js';
import {SPUR_GEAR_MAX_TEETH,internalSpurGearPolygon,spurGearPolygon} from './gears/profile.js';
export type CodeProfile={kind:'resize';size:[number,number];auto:[boolean,boolean];profile:CodeProfile}|{kind:'affine';matrix:number[];profile:CodeProfile}|{kind:'offset';distance:number;round:boolean;segments:number;profile:CodeProfile}|{kind:'text';text:string;size:number;font:'sans'|'serif'|'mono';halign:'left'|'center'|'right';valign:'baseline'|'top'|'center'|'bottom';spacing:number;curveSteps:number}|{kind:'empty'}|{kind:'polygon';contours:[number,number][][];/** Present on `path2d`: the outline with its arcs, which the one contour draws. */arcs?:ProfileArcs}|{kind:'circle';radius:number;segments:number}|{kind:'rectangle';size:[number,number];center:boolean}|{kind:'union'|'subtract'|'intersect'|'hull'|'minkowski';profiles:CodeProfile[]}|{kind:'move'|'scale';vector:[number,number];profile:CodeProfile}|{kind:'rotate';angle:number;profile:CodeProfile};
export const PROFILE_FUNCTIONS:ReadonlySet<string>=new Set(['text2d','assert2d','choose2d','forRange2d','forValues2d','affine2d','resize2d','offset2d','polygonGenerated2d','polygon2d','path2d','spurGear2d','internalSpurGear2d','circle2d','rectangle2d','teardrop2d','slot2d','roundedRectangle2d','regularPolygon2d','union2d','subtract2d','intersect2d','hull2d','minkowski2d','move2d','scale2d','rotate2d','mirror2d','repeat2d','polarRepeat2d']);
interface Scalar{text:string;at:number}
export interface ProfileAst{name:string;ref?:string;at:number;scalars:Scalar[];texts?:string[];textParts?:(string|Scalar)[];scadFormat?:boolean;message?:CodeTextAst;variable?:string;points?:Scalar[][];/** `path2d`: whether each entry of `points` is an arc (its via point, then its end). */arcs?:boolean[];paths?:Scalar[][];sequence?:PointSequenceAst;profiles:ProfileAst[]}
type PointSequenceAst={name:string;at:number;variable?:string;scalars:Scalar[];parts:PointSequenceAst[]};
interface Parser{peek():string|undefined;take():{text:string;at:number};expect(value:string):unknown;scalar(stops:string[]):Scalar;fail(message:string,at?:number):never;limited(message:string,at?:number):never}
function parsePointSequence(p:Parser,depth=0):PointSequenceAst{
 if(depth>32)p.limited(t('Profile nesting exceeds 32'));const token=p.take(),a:PointSequenceAst={name:token.text,at:token.at,scalars:[],parts:[]};p.expect('(');
 if(a.name==='point'){a.scalars.push(p.scalar([',']));p.expect(',');a.scalars.push(p.scalar([')']));}
 else if(a.name==='pointRange'||a.name==='pointValues'){a.variable=p.take().text;if(!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(a.variable))p.fail(t('Expected a name'),a.at);p.expect(',');if(a.name==='pointRange'){for(let i=0;i<3;i++){a.scalars.push(p.scalar([',']));p.expect(',');}}else{p.expect('[');while(p.peek()!==']'){a.scalars.push(p.scalar([',',']']));if(a.scalars.length>256)p.limited(t('Profile point budget exceeded'),a.at);if(p.peek()!==',')break;p.expect(',');}p.expect(']');p.expect(',');}a.parts.push(parsePointSequence(p,depth+1));}
 else if(a.name==='pointChoose'){a.scalars.push(p.scalar([',']));p.expect(',');a.parts.push(parsePointSequence(p,depth+1));p.expect(',');a.parts.push(parsePointSequence(p,depth+1));}
 else if(a.name==='pointConcat'){while(p.peek()!==')'){a.parts.push(parsePointSequence(p,depth+1));if(a.parts.length>256)p.limited(t('Profile point budget exceeded'),a.at);if(p.peek()!==',')break;p.expect(',');}}
 else p.fail(t('Invalid generated polygon sequence'),a.at);p.expect(')');return a;
}
export function parseCodeProfile(p:Parser,depth=0):ProfileAst{
 if(depth>32)p.limited(t('Profile nesting exceeds 32'));const token=p.take();
 if(p.peek()!=='('){
  if(!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(token.text)||['constructor','prototype','__proto__'].includes(token.text))p.fail(t('Expected a profile function or named profile'),token.at);
  return {name:'$ref',ref:token.text,at:token.at,scalars:[],profiles:[]};
 }
 const a:ProfileAst={name:token.text,at:token.at,scalars:[],profiles:[]};p.expect('(');
 const lists=()=>{p.expect('[');const values:Scalar[][]=[];while(p.peek()!==']'){p.expect('[');const row:Scalar[]=[];while(p.peek()!==']'){row.push(p.scalar([',',']']));if(row.length>256)p.limited(t('Profile point budget exceeded'),a.at);if(p.peek()!==',')break;p.expect(',');}p.expect(']');values.push(row);if(values.length>256)p.limited(t('Profile point budget exceeded'),a.at);if(p.peek()!==',')break;p.expect(',');}p.expect(']');return values;};
 if(a.name==='text2d'){a.texts=[];const literal=()=>{const token=p.take();try{const value=JSON.parse(token.text);if(typeof value!=='string')throw Error();a.texts!.push(value);}catch{p.fail(t('Expected a text literal'),token.at);}};if(p.peek()==='formatText'||p.peek()==='formatSCAD'){a.scadFormat=p.take().text==='formatSCAD';p.expect('(');a.textParts=[];while(p.peek()!==')'){if(p.peek()?.startsWith('"')){const token=p.take();let value:unknown;try{value=JSON.parse(token.text);}catch{p.fail(t('Expected a text literal'),token.at);}if(typeof value!=='string')p.fail(t('Expected a text literal'),token.at);a.textParts.push(value as string);}else a.textParts.push(p.scalar([',',')']));if(a.textParts.length>256)p.limited(t('Profile point budget exceeded'),a.at);if(p.peek()!==',')break;p.expect(',');}p.expect(')');a.texts.push('');}else literal();p.expect(',');a.scalars.push(p.scalar([',',')']));for(let i=0;i<3&&p.peek()===',';i++){p.expect(',');literal();}while(p.peek()===','){p.expect(',');a.scalars.push(p.scalar([',',')']));if(a.scalars.length>3)p.fail(t('Unexpected profile arguments'),a.at);}}
 else if(a.name==='assert2d'){a.scalars.push(p.scalar([',']));p.expect(',');if(p.peek()?.startsWith('"')||p.peek()==='formatText'||p.peek()==='formatSCAD'){a.message=parseCodeText(p);p.expect(',');}a.profiles.push(parseCodeProfile(p,depth+1));}
 else if(a.name==='choose2d'){a.scalars.push(p.scalar([',']));p.expect(',');a.profiles.push(parseCodeProfile(p,depth+1));p.expect(',');a.profiles.push(parseCodeProfile(p,depth+1));}
 else if(a.name==='forRange2d'||a.name==='forValues2d'){a.variable=p.take().text;if(!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(a.variable))p.fail(t('Expected a name'),a.at);p.expect(',');if(a.name==='forRange2d'){for(let i=0;i<3;i++){a.scalars.push(p.scalar([',']));p.expect(',');}}else{p.expect('[');while(p.peek()!==']'){a.scalars.push(p.scalar([',',']']));if(a.scalars.length>256)p.limited(t('Loop exceeds 256 values'),a.at);if(p.peek()!==',')break;p.expect(',');}p.expect(']');p.expect(',');}a.profiles.push(parseCodeProfile(p,depth+1));}
 else if(a.name==='affine2d'){for(let i=0;i<6;i++){a.scalars.push(p.scalar([',']));p.expect(',');}a.profiles.push(parseCodeProfile(p,depth+1));}
 else if(a.name==='resize2d'){for(let i=0;i<4;i++){a.scalars.push(p.scalar([',']));p.expect(',');}a.profiles.push(parseCodeProfile(p,depth+1));}
 else if(a.name==='offset2d'){for(let i=0;i<3;i++){a.scalars.push(p.scalar([',']));p.expect(',');}a.profiles.push(parseCodeProfile(p,depth+1));}
 else if(a.name==='polygonGenerated2d'){a.sequence=parsePointSequence(p);if(p.peek()===','){p.expect(',');a.paths=lists();}}
 else if(a.name==='polygon2d'){a.points=lists();if(p.peek()===','){p.expect(',');a.paths=lists();}}
 else if(a.name==='path2d'){
  const pair=()=>{p.expect('[');const x=p.scalar([',']);p.expect(',');const y=p.scalar([']']);p.expect(']');return [x,y];};
  a.points=[];a.arcs=[];p.expect('[');
  while(p.peek()!==']'){
   if(p.peek()==='arc'){p.take();p.expect('(');const via=pair();p.expect(',');a.points.push([...via,...pair()]);a.arcs.push(true);p.expect(')');}else{a.points.push(pair());a.arcs.push(false);}
   if(a.points.length>256)p.limited(t('Profile point budget exceeded'),a.at);if(p.peek()!==',')break;p.expect(',');
  }
  p.expect(']');if(p.peek()===','){p.expect(',');a.scalars.push(p.scalar([')']));}
 }
 else if(a.name==='spurGear2d'||a.name==='internalSpurGear2d'||a.name==='roundedRectangle2d'){while(p.peek()!==')'){a.scalars.push(p.scalar([',',')']));if(a.scalars.length>4)p.fail(t('Unexpected profile arguments'),a.at);if(p.peek()!==',')break;p.expect(',');}}
 else if(['circle2d','rectangle2d','teardrop2d','slot2d','regularPolygon2d'].includes(a.name)){while(p.peek()!==')'){a.scalars.push(p.scalar([',',')']));if(a.scalars.length>3)p.fail(t('Unexpected profile arguments'),a.at);if(p.peek()!==',')break;p.expect(',');}}
 else if(['union2d','subtract2d','intersect2d','hull2d','minkowski2d'].includes(a.name)){while(p.peek()!==')'){a.profiles.push(parseCodeProfile(p,depth+1));if(a.profiles.length>64)p.limited(t('At most 64 profile operands'),a.at);if(p.peek()!==',')break;p.expect(',');}}
 else if(['move2d','scale2d','rotate2d','mirror2d'].includes(a.name)){const count=a.name==='rotate2d'?1:2;for(let i=0;i<count;i++){a.scalars.push(p.scalar([',']));p.expect(',');}a.profiles.push(parseCodeProfile(p,depth+1));}
 else if(a.name==='repeat2d'){for(let i=0;i<3;i++){a.scalars.push(p.scalar([',']));p.expect(',');}a.profiles.push(parseCodeProfile(p,depth+1));}
 else if(a.name==='polarRepeat2d'){a.scalars.push(p.scalar([',']));p.expect(',');a.profiles.push(parseCodeProfile(p,depth+1));if(p.peek()===','){p.expect(',');a.scalars.push(p.scalar([')']));}}
 else p.fail(t`Unknown profile function “${a.name}”`,a.at);
 p.expect(')');return a;
}
export function resolveCodeProfile(a:ProfileAst,number:(s:Scalar,unit:'mm'|'deg'|'scalar',min:number,max:number,integer?:boolean,boolean?:boolean)=>number,fail:(s:string,at?:number)=>never,step:()=>void,bind?:<T>(name:string,value:number,body:()=>T)=>T,format?:(s:Scalar,scad?:boolean)=>string,resolveRef?:(name:string,at:number)=>CodeProfile):CodeProfile{
 step();
 if(a.ref!==undefined){if(!resolveRef)fail(t`Unknown profile “${a.ref}”`,a.at);return resolveRef(a.ref,a.at);}
 const n=(i:number,unit:'mm'|'deg'|'scalar',min=-100000,max=100000,integer=false,boolean=false)=>number(a.scalars[i],unit,min,max,integer,boolean),arity=(lo:number,hi=lo)=>{if(a.scalars.length<lo||a.scalars.length>hi)fail(t('Unexpected profile arguments'),a.at);};
 if(a.name==='text2d'){const [literal,font='sans',halign='left',valign='baseline']=a.texts!,text=a.textParts?a.textParts.map(part=>typeof part==='string'?part:format?format(part,a.scadFormat):String(number(part,'scalar',-1e9,1e9,false,true))).join(''):literal;if([...text].length>128||/[\u0000-\u001f]/.test(text)||!['sans','serif','mono'].includes(font)||!['left','center','right'].includes(halign)||!['baseline','top','center','bottom'].includes(valign))fail(t('Invalid text profile options'),a.at);const size=n(0,'mm',0,10000);return !size||!text.trim()?{kind:'empty'}:{kind:'text',text,size,font:font as 'sans'|'serif'|'mono',halign:halign as 'left'|'center'|'right',valign:valign as 'baseline'|'top'|'center'|'bottom',spacing:a.scalars[1]?n(1,'scalar',0,10):1,curveSteps:a.scalars[2]?n(2,'scalar',1,32,true):8};}
 if(a.name==='assert2d'){if(!number(a.scalars[0],'scalar',-1e9,1e9,false,true)){const message=a.message?resolveCodeText(a.message,format??(s=>String(number(s,'scalar',-1e9,1e9,false,true)))):undefined;fail(message?t`Source assertion failed: ${message}`:t('Source assertion failed'),a.at);}return resolveCodeProfile(a.profiles[0],number,fail,step,bind,format,resolveRef);}
 if(a.name==='choose2d')return resolveCodeProfile(a.profiles[number(a.scalars[0],'scalar',-1e9,1e9,false,true)?0:1],number,fail,step,bind,format,resolveRef);
 if(a.name==='forRange2d'||a.name==='forValues2d'){let values:number[]=[];if(a.name==='forValues2d')values=a.scalars.map(s=>number(s,'scalar',-1e6,1e6));else{const start=n(0,'scalar',-1e6,1e6),end=n(1,'scalar',-1e6,1e6),increment=n(2,'scalar',-1e6,1e6);if(increment===0)fail(t('Range step must be nonzero'),a.at);const count=Math.max(0,Math.floor((end-start)/increment+1e-9)+1);if(count>256)fail(t('Loop exceeds 256 values'),a.at);values=Array.from({length:count},(_,i)=>start+i*increment);}const profiles=values.map(v=>bind!(a.variable!,v,()=>resolveCodeProfile(a.profiles[0],number,fail,step,bind,format,resolveRef)));return profiles.length?{kind:'union',profiles}:{kind:'empty'};}
 if(a.name==='spurGear2d'||a.name==='internalSpurGear2d'){arity(2,4);const options={module:n(0,'mm',0.05,100),teeth:n(1,'scalar',6,SPUR_GEAR_MAX_TEETH,true),pressureAngleDeg:a.scalars[2]?n(2,'deg',10,35):20,backlash:a.scalars[3]?n(3,'mm',0,10):0};let contour:[number,number][]=[];
  try{contour=a.name==='spurGear2d'?spurGearPolygon(options):internalSpurGearPolygon(options);}catch(error){if(error instanceof SpurGearProfileError)fail(t('Spur gear parameters leave no valid tooth; raise teeth, lower the pressure angle or reduce backlash'),a.at);throw error;}
  if(contour.length>4096)fail(t('Profile point budget exceeded'),a.at);return {kind:'polygon',contours:[contour]};}
 if(a.name==='circle2d'){arity(1,2);const radius=n(0,'mm',0),segments=a.scalars[1]?n(1,'scalar',3,4096,true):48;return radius?{kind:'circle',radius,segments}:{kind:'empty'};}
 if(a.name==='rectangle2d'){arity(2,3);const size:[number,number]=[n(0,'mm',0),n(1,'mm',0)],center=a.scalars[2]?n(2,'scalar',0,1,false,true)!==0:false;return size.includes(0)?{kind:'empty'}:{kind:'rectangle',size,center};}
 if(a.name==='polygonGenerated2d'){
  let total=0;const points:Scalar[][]=[];
  function emit(sequence:PointSequenceAst):void{step();if(sequence.name==='point'){if(++total>4096)fail(t('Profile point budget exceeded'),sequence.at);points.push(sequence.scalars.map(s=>({text:String(number(s,'mm',-100000,100000)),at:s.at})));return;}
   if(sequence.name==='pointChoose'){emit(sequence.parts[number(sequence.scalars[0],'scalar',-1e9,1e9,false,true)?0:1]);return;}
   if(sequence.name==='pointConcat'){sequence.parts.forEach(emit);return;}
   let values:number[];if(sequence.name==='pointValues')values=sequence.scalars.map(s=>number(s,'scalar',-1e6,1e6));else{const [start,end,increment]=sequence.scalars.map(s=>number(s,'scalar',-1e6,1e6));if(!increment)fail(t('Range step must be nonzero'),sequence.at);const q=(end-start)/increment,count=q<0?0:Math.floor(q+4*Number.EPSILON*Math.max(1,Math.abs(q)))+1;if(!Number.isSafeInteger(count)||count>256)fail(t('Profile point budget exceeded'),sequence.at);values=Array.from({length:count},(_,i)=>start+i*increment);}for(const v of values)bind!(sequence.variable!,v,()=>emit(sequence.parts[0]));
  }emit(a.sequence!);if(points.length<3)return {kind:'empty'};return resolveCodeProfile({...a,name:'polygon2d',points},number,fail,step,bind,format,resolveRef);
 }
 const checked=(contours:[number,number][][])=>{
  for(const contour of contours){if(contour.length>3&&contour[0].every((v,i)=>v===contour.at(-1)![i]))contour.pop();if(contour.length<3)fail(t('Extrusion profile needs at least three points'),a.at);
   const cross=(p:number[],q:number[],r:number[])=> (q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);let area=0;
   for(let i=0;i<contour.length;i++){const p=contour[i],q=contour[(i+1)%contour.length];area+=p[0]*q[1]-q[0]*p[1];if(Math.hypot(p[0]-q[0],p[1]-q[1])<1e-9)fail(t('Extrusion profile contains a zero-length edge'),a.at);
    for(let j=i+2;j<contour.length;j++){if(i===0&&j===contour.length-1)continue;const r=contour[j],s=contour[(j+1)%contour.length],overlap=[0,1].every(k=>Math.max(Math.min(p[k],q[k]),Math.min(r[k],s[k]))<=Math.min(Math.max(p[k],q[k]),Math.max(r[k],s[k]))+1e-9);if(overlap&&cross(p,q,r)*cross(p,q,s)<=1e-10&&cross(r,s,p)*cross(r,s,q)<=1e-10)fail(t('Extrusion profile intersects itself'),a.at);}
   }if(Math.abs(area)<1e-8)fail(t('Extrusion profile has zero area'),a.at);
  }if(contours.reduce((sum,p)=>sum+p.length,0)>4096)fail(t('Profile point budget exceeded'),a.at);
 };
 if(a.name==='teardrop2d'){
  arity(1,3);const radius=n(0,'mm',0),overhang=a.scalars[1]?n(1,'deg',20,75):45,segments=a.scalars[2]?n(2,'scalar',8,4096,true):48;
  if(!radius)return {kind:'empty'};
  const phi=overhang*Math.PI/180,start=Math.PI-phi,end=2*Math.PI+phi,arcSteps=2*Math.max(2,Math.round(segments*(end-start)/(4*Math.PI)));
  const pts:[number,number][]=[];
  for(let i=0;i<=arcSteps;i++){const angle=start+(end-start)*i/arcSteps;pts.push([radius*Math.cos(angle),radius*Math.sin(angle)]);}
  pts.push([0,radius/Math.sin(phi)]);checked([pts]);return {kind:'polygon',contours:[pts]};
 }
 if(a.name==='slot2d'){
  arity(2,3);const length=n(0,'mm',0),width=n(1,'mm',0),segments=a.scalars[2]?n(2,'scalar',8,2048,true):DEFAULT_PATH_SEGMENTS;
  if(!length||!width)return {kind:'empty'};
  if(length<width-1e-9)fail(t('Slot length must be at least its width'),a.at);
  const r=width/2,half=(length-width)/2;
  if(half<=1e-9)return {kind:'circle',radius:r,segments};
  const arcs:ProfileArcs={points:[[-half,-r],[half,-r],[half,r],[-half,r]],bulges:[0,1,0,1],segments};
  const contours=[pathContour(arcs)];checked(contours);return {kind:'polygon',contours,arcs};
 }
 if(a.name==='roundedRectangle2d'){
  arity(3,4);const width=n(0,'mm',0),depth=n(1,'mm',0),radius=n(2,'mm',0),segments=a.scalars[3]?n(3,'scalar',8,2048,true):DEFAULT_PATH_SEGMENTS;
  if(!width||!depth)return {kind:'empty'};
  const hw=width/2,hd=depth/2,maxR=Math.min(hw,hd);
  if(radius>maxR+1e-9)fail(t('Corner radius exceeds half the smallest side'),a.at);
  const r=Math.min(radius,maxR);
  if(r<=1e-9)return {kind:'rectangle',size:[width,depth],center:true};
  const iw=hw-r,id=hd-r;
  if(iw<=1e-9&&id<=1e-9)return {kind:'circle',radius:r,segments};
  const q=Math.SQRT2-1;
  const arcs:ProfileArcs=id<=1e-9
   ?{points:[[-iw,-r],[iw,-r],[iw,r],[-iw,r]],bulges:[0,1,0,1],segments}
   :iw<=1e-9
    ?{points:[[r,-id],[r,id],[-r,id],[-r,-id]],bulges:[0,1,0,1],segments}
    :{points:[[-iw,-hd],[iw,-hd],[hw,-id],[hw,id],[iw,hd],[-iw,hd],[-hw,id],[-hw,-id]],bulges:[0,q,0,q,0,q,0,q],segments};
  const contours=[pathContour(arcs)];checked(contours);return {kind:'polygon',contours,arcs};
 }
 if(a.name==='regularPolygon2d'){
  arity(2,3);const sides=n(0,'scalar',3,64,true),size=n(1,'mm',0),acrossCorners=a.scalars[2]?n(2,'scalar',0,1,false,true)!==0:false;
  if(!size)return {kind:'empty'};
  const R=acrossCorners?size/2:(size/2)/Math.cos(Math.PI/sides),start=-Math.PI/2+Math.PI/sides;
  const pts:[number,number][]=Array.from({length:sides},(_,i)=>{const ang=start+i*2*Math.PI/sides;return [R*Math.cos(ang),R*Math.sin(ang)];});
  checked([pts]);return {kind:'polygon',contours:[pts]};
 }
 if(a.name==='polygon2d'){
  const points=a.points!.map(p=>{if(p.length!==2)fail(t('Profile points need two coordinates'),a.at);return p.map(s=>number(s,'mm',-100000,100000)) as [number,number];});
  const contours=a.paths?a.paths.map(path=>path.map(index=>points[number(index,'scalar',0,points.length-1,true)])): [points];
  checked(contours);return {kind:'polygon',contours};
 }
 if(a.name==='path2d'){
  const segments=a.scalars.length?n(0,'scalar',8,2048,true):DEFAULT_PATH_SEGMENTS,rows=a.points!.map(row=>row.map(s=>number(s,'mm',-100000,100000)));
  if(!rows.length||a.arcs![0])return fail(t('An outline starts with a point'),a.at);
  const points:[number,number][]=[],bulges:number[]=[];
  try{rows.forEach((row,i)=>{const to=row.slice(-2) as [number,number];if(i)bulges.push(a.arcs![i]?arcBulge(points[i-1],[row[0],row[1]],to):0);points.push(to);});}catch(error){return fail(error instanceof Error?error.message:String(error),a.at);}
  // Closed by a line, unless the last entry ends where the outline starts.
  const last=points[points.length-1];if(points.length>1&&Math.hypot(last[0]-points[0][0],last[1]-points[0][1])<1e-9)points.pop();else bulges.push(0);
  const arcs:ProfileArcs={points,bulges,segments},contours=[pathContour(arcs)];checked(contours);
  return bulges.some(Boolean)?{kind:'polygon',contours,arcs}:{kind:'polygon',contours};
 }
 const profiles=a.profiles.map(child=>resolveCodeProfile(child,number,fail,step,bind,format,resolveRef));
 if(a.name.endsWith('2d')&&['union2d','subtract2d','intersect2d','hull2d','minkowski2d'].includes(a.name)){if(!profiles.length)return {kind:'empty'};if(profiles.length===1&&a.name!=='hull2d')return profiles[0];return {kind:a.name.slice(0,-2) as 'union'|'subtract'|'intersect'|'hull'|'minkowski',profiles};}
 if(a.name==='affine2d')return {kind:'affine',matrix:a.scalars.map((_,i)=>n(i,i%3===2?'mm':'scalar',-100000)),profile:profiles[0]};
 if(a.name==='resize2d')return {kind:'resize',size:[n(0,'mm',0),n(1,'mm',0)],auto:[n(2,'scalar',0,1,true,true)!==0,n(3,'scalar',0,1,true,true)!==0],profile:profiles[0]};
 if(a.name==='offset2d')return {kind:'offset',distance:n(0,'mm',-100000),round:n(1,'scalar',0,1,true,true)!==0,segments:n(2,'scalar',3,4096,true),profile:profiles[0]};
 if(a.name==='rotate2d')return {kind:'rotate',angle:n(0,'deg',-360000,360000),profile:profiles[0]};
 if(a.name==='mirror2d'){
  const nx=n(0,'scalar',-100000,100000),ny=n(1,'scalar',-100000,100000),len=Math.hypot(nx,ny);
  if(len<1e-12)fail(t('Transform axis must be nonzero'),a.at);
  if(profiles[0].kind==='empty')return {kind:'empty'};
  const ux=nx/len,uy=ny/len;
  return {kind:'affine',matrix:[1-2*ux*ux,-2*ux*uy,0,-2*ux*uy,1-2*uy*uy,0],profile:profiles[0]};
 }
 if(a.name==='repeat2d'){
  const count=n(0,'scalar',1,64,true),dx=n(1,'mm',-100000,100000),dy=n(2,'mm',-100000,100000);
  if(profiles[0].kind==='empty'||count===1)return profiles[0];
  return {kind:'union',profiles:Array.from({length:count},(_,i)=>i===0?profiles[0]:{kind:'move',vector:[dx*i,dy*i],profile:profiles[0]})};
 }
 if(a.name==='polarRepeat2d'){
  arity(1,2);const count=n(0,'scalar',1,64,true),sweep=a.scalars[1]?n(1,'deg',-360,360):360;
  if(count>1&&Math.abs(sweep)<1e-9)fail(t('Polar repeat sweep must be nonzero'),a.at);
  if(profiles[0].kind==='empty'||count===1)return profiles[0];
  const step=sweep/(Math.abs(sweep)===360?count:count-1);
  return {kind:'union',profiles:Array.from({length:count},(_,i)=>i===0?profiles[0]:{kind:'rotate',angle:i*step,profile:profiles[0]})};
 }
 const result:CodeProfile={kind:a.name==='move2d'?'move':'scale',vector:[n(0,a.name==='move2d'?'mm':'scalar',-100000),n(1,a.name==='move2d'?'mm':'scalar',-100000)],profile:profiles[0]};return result.kind==='scale'&&result.vector.includes(0)?{kind:'empty'}:result;
}
export function profileSize(p:CodeProfile):{nodes:number;vertices:number}{if(p.kind==='empty')return {nodes:1,vertices:0};if(p.kind==='text')return {nodes:1,vertices:textVertexBudget(p.font,p.text,p.curveSteps)};if(p.kind==='circle')return {nodes:1,vertices:p.segments};if(p.kind==='rectangle')return {nodes:1,vertices:4};if(p.kind==='polygon')return {nodes:1,vertices:p.contours.reduce((n,c)=>n+c.length,0)};if('profile'in p){const size=profileSize(p.profile);return {...size,nodes:size.nodes+1,vertices:p.kind==='offset'?size.vertices*(p.round?Math.max(1,p.segments/4):1):size.vertices};}return p.profiles.reduce((sum,p)=>{const n=profileSize(p);return {nodes:sum.nodes+n.nodes,vertices:sum.vertices+n.vertices};},{nodes:1,vertices:0});}

/** Used only when a valid resolved tree exceeds the ordinary expanded-node budget. */
export function normalizeCodeProfile(p:CodeProfile):CodeProfile{if('profiles'in p){let children=p.profiles.map(normalizeCodeProfile);if(p.kind==='intersect'&&children.some(c=>c.kind==='empty')||p.kind==='subtract'&&children[0]?.kind==='empty'||p.kind==='minkowski'&&children.some(c=>c.kind==='empty'))return {kind:'empty'};children=children.filter(c=>c.kind!=='empty');if(p.kind==='union')children=children.flatMap(c=>c.kind==='union'?c.profiles:[c]);return !children.length?{kind:'empty'}:children.length===1&&p.kind!=='hull'?children[0]:{...p,profiles:children};}if('profile'in p){const child=normalizeCodeProfile(p.profile);if(child.kind==='empty')return child;if(p.kind==='rotate'&&p.angle===0||(p.kind==='move'||p.kind==='scale')&&p.vector.every(v=>v===(p.kind==='scale'?1:0)))return child;return {...p,profile:child};}return p;}
