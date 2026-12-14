// SPDX-License-Identifier: BSD-3-Clause
// Holes, cutouts and pads of kernelCAD scripts on any solid, and the labels their faces and edges get.
//
// The place of a hole is only known on the exact solid: on which face, from the middle of that face's outer
// boundary, and how far "through" goes. The rules are kernelCAD's (measured on it): u and v run along the world
// axes on faces that look along one; a through hole ends where its axis first leaves the material; a cutout
// "through" ends at the far side of the solid's box.
//
// A label ('wall', 'pilot.entry-rim', 'corner') is kept as the geometry of what was made, in the coordinates of
// the expression that made it. Later moves and turns carry it along, and it is found again on a solid by that
// geometry: a face must lie on the labelled surface within the labelled stretch. What is not found is refused.
import type {ExactDrawingBody} from './exact-drawing.js';

export type Vector=readonly number[];
/** Rows of a placement: 3 of 4 numbers. */
export type Placement=readonly Vector[];
const dot=(a:Vector,b:Vector)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a:Vector,b:Vector)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const add=(a:Vector,b:Vector,f=1)=>[a[0]+f*b[0],a[1]+f*b[1],a[2]+f*b[2]];
const cross=(a:Vector,b:Vector)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const size=(a:Vector)=>Math.hypot(a[0],a[1],a[2]);
const unit=(a:Vector)=>{const l=size(a);return l>1e-12?a.map(v=>v/l):[0,0,0];};
const point=(m:Placement,p:Vector)=>m.map(row=>dot(row,p)+row[3]);
const turn=(m:Placement,v:Vector)=>m.map(row=>dot(row,v));
const number=(n:number)=>String(Object.is(n,-0)?0:n);
const fmt=(n:number)=>{const v=Math.abs(n)<1e-12?0:Number(n.toFixed(6));return String(Object.is(v,-0)?0:v);};

// ---- Labels -------------------------------------------------------------------------------------------------

/** Where a labelled face or edge lies. `from`/`to` are measured along `axis` from `origin`. */
export type KcadPatch=
 |{kind:'cylinder'|'cone';origin:Vector;axis:Vector;radius:number;from:number;to:number}
 /** A disc or ring of a plane. */
 |{kind:'disc';origin:Vector;normal:Vector;radius:number}
 /** The flat sides of a prism: outlines in the frame x, y at `origin`, along `axis`. */
 |{kind:'prism';origin:Vector;x:Vector;y:Vector;axis:Vector;from:number;to:number;outlines:readonly (readonly Vector[])[]}
 |{kind:'plane';origin:Vector;normal:Vector}
 |{kind:'circle';center:Vector;axis:Vector;radius:number}
 |{kind:'segment';a:Vector;b:Vector};
/** `owners`: the names the feature answers to (its `name`, and its kind with its number). */
export interface KcadLabel {owners:readonly string[];slot:string;patch:KcadPatch}
/** Labels of the solid that `origin`, an expression, stands for. */
export interface KcadBirth {origin:string;labels:readonly KcadLabel[]}
export const isEdgePatch=(patch:KcadPatch)=>patch.kind==='circle'||patch.kind==='segment';

/** A label where a placement takes it, or undefined where the placement bends or stretches it. */
export function placedLabel(label:KcadLabel,m:Placement):KcadLabel|undefined{
 const columns=[0,1,2].map(c=>m.map(row=>row[c])),scale=size(columns[0]),eps=1e-9*Math.max(1,scale*scale);
 if(columns.some(c=>Math.abs(size(c)-scale)>eps)||Math.abs(dot(columns[0],columns[1]))+Math.abs(dot(columns[0],columns[2]))+Math.abs(dot(columns[1],columns[2]))>eps)return undefined;
 const p=label.patch,at=(v:Vector)=>point(m,v),way=(v:Vector)=>unit(turn(m,v));
 const patch:KcadPatch=p.kind==='segment'?{kind:p.kind,a:at(p.a),b:at(p.b)}
  :p.kind==='circle'?{kind:p.kind,center:at(p.center),axis:way(p.axis),radius:p.radius*scale}
  :p.kind==='disc'?{kind:p.kind,origin:at(p.origin),normal:way(p.normal),radius:p.radius*scale}
  :p.kind==='plane'?{kind:p.kind,origin:at(p.origin),normal:way(p.normal)}
  :p.kind==='prism'?{...p,origin:at(p.origin),x:way(p.x),y:way(p.y),axis:way(p.axis),from:p.from*scale,to:p.to*scale,outlines:p.outlines.map(o=>o.map(q=>q.map(v=>v*scale)))}
  :{...p,origin:at(p.origin),axis:way(p.axis),radius:p.radius*scale,from:p.from*scale,to:p.to*scale};
 return {...label,patch};
}

const NEAR=1e-4;
const offLine=(p:Vector,origin:Vector,axis:Vector)=>{const d=sub(p,origin);return size(add(d,axis,-dot(d,axis)));};
/** Whether a face lies on the labelled surface, with its middle in the labelled stretch. */
export function faceOnPatch(face:ExactDrawingBody['faces'][number],center:Vector,patch:KcadPatch):boolean{
 switch(patch.kind){
  case 'cylinder':case 'cone':{
   if(face.surface!==patch.kind||!face.axis||Math.abs(dot(unit(face.axis.direction),patch.axis))<1-1e-9||offLine(face.axis.origin,patch.origin,patch.axis)>NEAR)return false;
   if(patch.kind==='cylinder'&&Math.abs((face.radius??0)-patch.radius)>NEAR)return false;
   const along=dot(sub(center,patch.origin),patch.axis);return along>=patch.from-NEAR&&along<=patch.to+NEAR;
  }
  case 'disc':return face.surface==='plane'&&Math.abs(dot(face.normal,patch.normal))>1-1e-9&&Math.abs(dot(sub(center,patch.origin),patch.normal))<NEAR&&size(sub(face.point,patch.origin))<patch.radius+NEAR&&offLine(center,patch.origin,patch.normal)<patch.radius+NEAR;
  case 'plane':return face.surface==='plane'&&dot(face.normal,patch.normal)>1-1e-9&&Math.abs(dot(sub(center,patch.origin),patch.normal))<NEAR;
  case 'prism':{
   if(face.surface!=='plane'||Math.abs(dot(face.normal,patch.axis))>1e-6)return false;
   const d=sub(face.point,patch.origin),along=dot(sub(center,patch.origin),patch.axis),q=[dot(d,patch.x),dot(d,patch.y)];
   return along>patch.from&&along<patch.to&&patch.outlines.some(outline=>outline.some((a,i)=>{
    const b=outline[(i+1)%outline.length],w=[b[0]-a[0],b[1]-a[1]],l=w[0]*w[0]+w[1]*w[1];if(l<1e-18)return false;
    const u=((q[0]-a[0])*w[0]+(q[1]-a[1])*w[1])/l;return u>=-1e-6&&u<=1+1e-6&&Math.hypot(a[0]+u*w[0]-q[0],a[1]+u*w[1]-q[1])<NEAR;
   }));
  }
  default:return false;
 }
}
/** Whether an edge is the labelled circle, or lies on the labelled line. */
export function edgeOnPatch(edge:ExactDrawingBody['edges'][number],patch:KcadPatch):boolean{
 if(patch.kind==='circle')return !!edge.circle&&Math.abs(edge.circle.radius-patch.radius)<NEAR&&size(sub(edge.circle.center,patch.center))<NEAR&&Math.abs(dot(unit(edge.circle.axis),patch.axis))>1-1e-9;
 if(patch.kind!=='segment'||!straightEdge(edge))return false;
 const along=unit(sub(patch.b,patch.a)),length=size(sub(patch.b,patch.a)),n=edge.points.length;
 return [edge.points.slice(0,3),edge.points.slice(n-3)].every(p=>{const u=dot(sub(p,patch.a),along);return u>=-NEAR&&u<=length+NEAR&&offLine(p,patch.a,along)<NEAR;});
}

/** The twelve edges of an axis-aligned box as kernelCAD labels them, and its six sides. */
export function boxLabels(min:Vector,max:Vector,origin:string):KcadBirth{
 const edges:KcadLabel[]=[],corner=(x:number,y:number,z:number)=>[[min,max][x][0],[min,max][y][1],[min,max][z][2]],edge=(slot:string,a:number[],b:number[])=>edges.push({owners:[],slot,patch:{kind:'segment',a,b}});
 for(const [x,y] of [[0,0],[1,0],[1,1],[0,1]])edge('corner',corner(x,y,0),corner(x,y,1));
 for(const [z,slot] of [[1,'top-perimeter'],[0,'bottom-perimeter']] as const){edge(slot,corner(0,0,z),corner(1,0,z));edge(slot,corner(1,0,z),corner(1,1,z));edge(slot,corner(1,1,z),corner(0,1,z));edge(slot,corner(0,1,z),corner(0,0,z));}
 const sides=([['left',0,-1],['right',0,1],['front',1,-1],['back',1,1],['bottom',2,-1],['top',2,1]] as const).map(([slot,axis,sign]):KcadLabel=>{const normal=[0,0,0];normal[axis]=sign;return {owners:[],slot:`side:${slot}`,patch:{kind:'plane',origin:[...(sign>0?max:min)],normal}};});
 return {origin,labels:[...edges,...sides]};
}

// ---- Tools --------------------------------------------------------------------------------------------------

export interface HoleSpec {
 diameter:number;
 counterbore?:{diameter:number;depth:number};
 countersink?:{diameter:number;slope:number};
 /** The height of a drill point below the floor. */
 tip?:number;
}
/** Cutters along Z, the entry face at 0 and the solid below: `past` above the face, `beyond` below the depth. */
export function holeTools({diameter:d,counterbore,countersink,tip}:HoleSpec,depth:number,past:number,beyond:number):string[]{
 const cylinder=(r:number,top:number,bottom:number)=>`move([0, 0, ${fmt((top+bottom)/2)}], cylinder(${fmt(r)}, ${fmt(top-bottom)}))`,tools=[cylinder(d/2,past,-depth-beyond)];
 if(counterbore)tools.push(cylinder(counterbore.diameter/2,past,-counterbore.depth));
 if(countersink){
  // The cone is carried 0.01 mm past the face, at its own slope, so that the rim is cut cleanly.
  const over=.01,{diameter:D,slope}=countersink,height=(D-d)/2/slope+over;tools.push(`move([0, 0, ${fmt(over-height/2)}], frustum(${fmt(d/2)}, ${fmt(D/2+over*slope)}, ${fmt(height)}))`);
 }
 if(tip!==undefined)tools.push(`move([0, 0, ${fmt(-depth-tip/2)}], frustum(0, ${fmt(d/2)}, ${fmt(tip)}))`);
 return tools;
}
/** What kernelCAD calls the faces and rims of a hole, entering at `entry` along `axis` into the solid. */
export function holeLabels(spec:HoleSpec,owners:readonly string[],entry:Vector,axis:Vector,depth:number,through:boolean):KcadLabel[]{
 const r=spec.diameter/2,at=(t:number)=>add(entry,axis,t),label=(slot:string,patch:KcadPatch):KcadLabel=>({owners,slot,patch}),circle=(slot:string,t:number,radius:number)=>label(slot,{kind:'circle',center:at(t),axis,radius});
 const wide=spec.countersink?.diameter??spec.counterbore?.diameter??spec.diameter,out=[
  // The far part of a through bore has another name in kernelCAD.
  label('wall',{kind:'cylinder',origin:entry,axis,radius:r,from:0,to:through?.75*depth:depth}),
  circle('entry-rim',0,wide/2)];
 if(through)out.push(circle('exit-rim',depth,r));
 else if(spec.tip!==undefined)out.push(label('floor',{kind:'cone',origin:entry,axis,radius:r,from:depth-.05,to:depth+spec.tip}));
 else out.push(label('floor',{kind:'disc',origin:at(depth),normal:axis,radius:r}),circle('floor-rim',depth,r));
 if(spec.counterbore){const {diameter,depth:deep}=spec.counterbore;out.push(label('counterbore-wall',{kind:'cylinder',origin:entry,axis,radius:diameter/2,from:0,to:deep}),label('counterbore-floor',{kind:'disc',origin:at(deep),normal:axis,radius:diameter/2}));}
 if(spec.countersink)out.push(label('countersink-cone',{kind:'cone',origin:entry,axis,radius:spec.countersink.diameter/2,from:0,to:depth}));
 return out;
}
/** The sides (and the floor) of a cutout; `x`, `y` and the outward normal are its profile's frame. */
export function cutoutLabels(owners:readonly string[],outlines:readonly (readonly Vector[])[],origin:Vector,x:Vector,y:Vector,axis:Vector,depth:number,through:boolean):KcadLabel[]{
 const reach=Math.max(0,...outlines.flat().map(p=>Math.hypot(p[0],p[1])));
 return [{owners,slot:'wall',patch:{kind:'prism',origin,x,y,axis,from:1e-3,to:depth-1e-3,outlines}},...(through?[]:[{owners,slot:'floor',patch:{kind:'disc' as const,origin:add(origin,axis,depth),normal:axis,radius:reach}}])];
}

// ---- Places -------------------------------------------------------------------------------------------------

export interface FaceFrame {origin:number[];normal:number[];u:number[];v:number[]}
/** kernelCAD's directions on a face: world axes where it looks along one. */
export function faceDirections(normal:Vector):{u:number[];v:number[]}{
 const axis=[0,1,2].find(i=>Math.abs(normal[i])>.999);
 if(axis!==undefined)return axis===2?{u:[1,0,0],v:[0,1,0]}:axis===0?{u:[0,1,0],v:[0,0,1]}:{u:[1,0,0],v:[0,0,1]};
 const u=unit(cross(Math.abs(normal[2])<.9?[0,0,1]:[1,0,0],normal));return {u,v:cross(normal,u)};
}
/** Whether an edge runs straight, also where the kernel keeps it as a free-form curve. */
export function straightEdge(edge:ExactDrawingBody['edges'][number]):boolean{
 if(edge.curve==='line')return true;
 const n=edge.points.length,a=edge.points.slice(0,3),b=edge.points.slice(n-3),l=size(sub(b,a));if(edge.circle||l<1e-9)return false;
 for(let i=3;i<n-3;i+=3)if(offLine(edge.points.slice(i,i+3),a,unit(sub(b,a)))>1e-7*Math.max(1,l))return false;
 return true;
}
/** A free-form edge that runs along a circle (the kernel keeps some arcs that way), or undefined. */
function roundEdge(points:Vector):{center:number[];radius:number}|undefined{
 const n=points.length/3,at=(i:number)=>points.slice(3*i,3*i+3);if(n<5)return undefined;
 const a=at(0),b=at(Math.floor(n/3)),c=at(Math.floor(2*n/3)),u=sub(b,a),v=sub(c,a),w=cross(u,v),W=dot(w,w);if(W<1e-18)return undefined;
 const to=[0,1,2].map(i=>(dot(u,u)*cross(v,w)[i]+dot(v,v)*cross(w,u)[i])/(2*W)),center=add(a,to),radius=size(to),way=unit(w);
 for(let i=0;i<n;i++){const d=sub(at(i),center);if(Math.abs(size(d)-radius)>2e-5*Math.max(1,radius)||Math.abs(dot(d,way))>2e-5*Math.max(1,radius))return undefined;}
 return {center,radius};
}
/**
 * The middle of the area a flat face's outer boundary encloses, holes filled: exact for straight and circular
 * edges. Undefined for other curves or a boundary that does not close.
 */
export function outerMiddle(body:ExactDrawingBody,face:number):number[]|undefined{
 const {normal,point:base}=body.faces[face],u=unit(cross(Math.abs(normal[2])<.9?[0,0,1]:[1,0,0],normal)),v=cross(normal,u);
 const flat=(p:Vector)=>{const d=sub(p,base);return [dot(d,u),dot(d,v)];},ends=(e:ExactDrawingBody['edges'][number])=>[flat(e.points.slice(0,3)),flat(e.points.slice(-3))];
 const left=body.edges.filter(e=>e.faces.includes(face)),near=(a:number[],b:number[])=>Math.hypot(a[0]-b[0],a[1]-b[1])<1e-5;
 const arcs=new Map(left.map(e=>[e,straightEdge(e)?undefined:e.circle??roundEdge(e.points)]));if(left.some(e=>!straightEdge(e)&&!arcs.get(e)))return undefined;
 let best:{area:number;middle:number[]}|undefined;
 while(left.length){
  // One loop: signed area and first moments of the chords, and of the round caps on them.
  const first=left.shift()!;let area=0,mx=0,my=0,start=ends(first)[0],at=start;
  const walk=(edge:typeof first,from:number[],to:number[])=>{
   const c=from[0]*to[1]-to[0]*from[1];area+=c/2;mx+=c*(from[0]+to[0])/6;my+=c*(from[1]+to[1])/6;
   const arc=arcs.get(edge);if(!arc)return;
   const m=flat(arc.center),r=arc.radius,n=edge.points.length/3,mid=flat(edge.points.slice(3*Math.floor(n/2),3*Math.floor(n/2)+3)),angle=(p:number[])=>Math.atan2(p[1]-m[1],p[0]-m[0]),span=(a:number,b:number)=>((b-a)%(2*Math.PI)+2*Math.PI)%(2*Math.PI);
   let sweep=2*Math.PI;
   if(!edge.closed){const ccw=span(angle(from),angle(mid))<span(angle(from),angle(to));sweep=ccw?span(angle(from),angle(to)):-span(angle(to),angle(from));}
   const cap=r*r*(sweep-Math.sin(sweep))/2,half=sweep/2,reach=Math.abs(cap)>1e-15?2*r**3*Math.sin(half)**3/3/cap:0,bisector=angle(from)+half;
   area+=cap;mx+=cap*(m[0]+reach*Math.cos(bisector));my+=cap*(m[1]+reach*Math.sin(bisector));
  };
  const [a,b]=ends(first);walk(first,a,first.closed?a:b);at=first.closed?a:b;
  while(!near(at,start)){
   const i=left.findIndex(e=>!e.closed&&ends(e).some(p=>near(p,at)));if(i<0)return undefined;
   const [next]=left.splice(i,1),[p,q]=ends(next),forward=near(p,at);walk(next,forward?p:q,forward?q:p);at=forward?q:p;
  }
  if(Math.abs(area)>1e-12&&(!best||Math.abs(area)>best.area))best={area:Math.abs(area),middle:[mx/area,my/area]};
 }
 return best&&add(add(base,u,best.middle[0]),v,best.middle[1]);
}
/** How far from `origin` along `axis` the material first ends, exact on planes and cylinders. Undefined when the
 * line does not start in material there. */
export function firstExit(body:ExactDrawingBody,origin:Vector,axis:Vector):number|undefined{
 const {positions:p,indices,faceOf}=body.mesh,corner=(i:number)=>[p[3*i],p[3*i+1],p[3*i+2]],hits:{t:number;leaving:boolean;face:number}[]=[];
 for(let k=0;k<indices.length/3;k++){
  const a=corner(indices[3*k]),e1=sub(corner(indices[3*k+1]),a),e2=sub(corner(indices[3*k+2]),a),h=cross(axis,e2),det=dot(e1,h);if(Math.abs(det)<1e-12)continue;
  const s=sub(origin,a),u=dot(s,h)/det;if(u<-1e-7||u>1+1e-7)continue;
  const q=cross(s,e1),w=dot(axis,q)/det;if(w<-1e-7||u+w>1+1e-7)continue;
  hits.push({t:dot(e2,q)/det,leaving:det<0,face:faceOf[k]});
 }
 hits.sort((a,b)=>a.t-b.t);
 const exit=hits.find(hit=>hit.leaving&&hit.t>1e-2);
 if(!exit||hits.some(hit=>!hit.leaving&&hit.t>.1&&hit.t<exit.t-1e-6))return undefined;
 const face=body.faces[exit.face];
 if(face.surface==='plane')return dot(sub(face.point,origin),face.normal)/dot(axis,face.normal);
 if(face.surface==='cylinder'&&face.axis&&face.radius!==undefined){
  const way=unit(face.axis.direction),d=sub(origin,face.axis.origin),across=(x:Vector)=>add(x,way,-dot(x,way)),m=across(d),n=across(axis),A=dot(n,n),B=dot(m,n),C=dot(m,m)-face.radius**2,D=B*B-A*C;
  if(A>1e-12&&D>=0){const roots=[(-B-Math.sqrt(D))/A,(-B+Math.sqrt(D))/A];return Math.abs(roots[0]-exit.t)<Math.abs(roots[1]-exit.t)?roots[0]:roots[1];}
 }
 return exit.t;
}
/** An expression with its own X, Y, Z turned to x, y, z at `origin`. */
export const placedExpression=(origin:Vector,x:Vector,y:Vector,z:Vector,body:string)=>`affine([${[0,1,2].flatMap(k=>[x[k],y[k],z[k],origin[k]]).map(number).join(', ')}], ${body})`;
