// SPDX-License-Identifier: BSD-3-Clause
// The order in which a sheet-metal part can be bent from its flat blank, checked (P12c).
//
// Each flat part of the sheet (region) has a place in the flat and a place on the bent part; the two give a rigid motion,
// and the motion of a bend is that of its far side relative to its near side. Bending from the flat, bend by bend, each
// step swings its far side (and everything beyond it) about that motion's screw axis; the swing is tried at several
// angles. Flat parts are slabs of the sheet's thickness; a step is blocked when a moving one passes through one that
// stands still, or when another flat part blocks a straight press-brake punch entering along the bend's inside normal
// (P12c2; specialised gooseneck punches and operator holding are not modelled).

type V3=[number,number,number];
type V2=readonly [number,number];
/** A rigid motion: rotation (rows) and translation. */
interface Motion {r:number[][];t:V3}

export interface OrderRegion {
 /** On the bent part: 0,0 of the flat part's first side, its X and Y, and the normal out of that side. */
 readonly frame:{readonly origin:readonly number[];readonly u:readonly number[];readonly v:readonly number[];readonly n:readonly number[]};
 /** In the flat: where its 0,0 lies and where its X and Y point. */
 readonly flat:{readonly o:V2;readonly u:V2;readonly v:V2};
 /** Its first side as triangles in the flat. */
 readonly triangles:readonly (readonly V2[])[];
}
export interface OrderBend {readonly from:number;readonly to:number}
export interface BendOrderResult {
 /** Bends in an order that was checked, or undefined when none was found. */
 readonly steps?:readonly number[];
 /** Why the order the features were made in does not work, or why none does: a bend and the flat part it runs into. */
 readonly blocked:readonly {readonly bend:number;readonly region:number}[];
 /** Bends in `steps` whose straight press-brake punch clearance (inside bisector) hits another flat part (needs a gooseneck/offset punch). */
 readonly toolingBlocked?:readonly {readonly bend:number;readonly region:number}[];
}

const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:readonly number[],b:readonly number[]):V3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a:readonly number[],b:readonly number[]):V3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const norm=(a:readonly number[])=>Math.hypot(a[0],a[1],a[2]);
const apply=(m:Motion,p:readonly number[]):V3=>[0,1,2].map(i=>m.r[i][0]*p[0]+m.r[i][1]*p[1]+m.r[i][2]*p[2]+m.t[i]) as V3;
const turn=(m:Motion,p:readonly number[]):V3=>[0,1,2].map(i=>m.r[i][0]*p[0]+m.r[i][1]*p[1]+m.r[i][2]*p[2]) as V3;
const compose=(a:Motion,b:Motion):Motion=>({r:[0,1,2].map(i=>[0,1,2].map(j=>a.r[i][0]*b.r[0][j]+a.r[i][1]*b.r[1][j]+a.r[i][2]*b.r[2][j])),t:apply(a,b.t)});
const inverse=(m:Motion):Motion=>{const r=[0,1,2].map(i=>[0,1,2].map(j=>m.r[j][i]));const t=[0,1,2].map(i=>-(r[i][0]*m.t[0]+r[i][1]*m.t[1]+r[i][2]*m.t[2])) as V3;return {r,t};};
const identity:Motion={r:[[1,0,0],[0,1,0],[0,0,1]],t:[0,0,0]};

/** The motion taking the flat (the flat part's place there, at z = 0) to the bent part. */
function placement(region:OrderRegion):Motion{
 const {o,u:lu,v:lv}=region.flat,{origin,u,v}=region.frame;
 // flat point q = o + x·lu + y·lv  ->  bent point origin + x·u + y·v; lu, lv are orthonormal.
 const ex=[0,1,2].map(i=>u[i]*lu[0]+v[i]*lv[0]),ey=[0,1,2].map(i=>u[i]*lu[1]+v[i]*lv[1]),ez=cross(ex,ey);
 const r=[0,1,2].map(i=>[ex[i],ey[i],ez[i]]),shift=turn({r,t:[0,0,0]},[o[0],o[1],0]);
 return {r,t:sub(origin,shift)};
}
/** Screw axis `(c, w)` and rotation angle of a rigid motion; undefined for a pure translation. */
function screwAxis(m:Motion):{c:V3;w:V3;angle:number}|undefined{
 const trace=m.r[0][0]+m.r[1][1]+m.r[2][2],angle=Math.acos(Math.max(-1,Math.min(1,(trace-1)/2)));
 if(angle<1e-9)return undefined;
 let axis:V3=[m.r[2][1]-m.r[1][2],m.r[0][2]-m.r[2][0],m.r[1][0]-m.r[0][1]];
 if(norm(axis)<1e-9){
  // A half turn: the axis is the column of R + I that is longest.
  const columns=[0,1,2].map(j=>[0,1,2].map(i=>m.r[i][j]+(i===j?1:0)) as V3);axis=columns.sort((a,b)=>norm(b)-norm(a))[0];
 }
 const w=axis.map(v=>v/norm(axis)) as V3,along=dot(m.t,w),across=sub(m.t,w.map(v=>v*along));
 // A point c of the axis: (I − R) c = across, solved in the plane across w.
 const e1=Math.abs(w[0])<.9?cross(w,[1,0,0]):cross(w,[0,1,0]),a=e1.map(v=>v/norm(e1)) as V3,b=cross(w,a);
 const ra=sub(a,turn(m,a)),rb=sub(b,turn(m,b)),det=dot(cross(ra,rb),w);
 if(Math.abs(det)<1e-12)return undefined;
 const x=dot(cross(across,rb),w)/det,y=dot(cross(ra,across),w)/det,c=[0,1,2].map(i=>a[i]*x+b[i]*y) as V3;
 return {c,w,angle};
}
/** A rigid motion as a turn about an axis and a shift along it; `share` of it (0 to 1). */
function partOf(m:Motion,share:number):Motion{
 if(share>=1)return m;
 const screw=screwAxis(m);
 if(!screw)return {r:identity.r,t:m.t.map(v=>v*share) as V3};
 const {c,w,angle}=screw,along=dot(m.t,w);
 const e1=Math.abs(w[0])<.9?cross(w,[1,0,0]):cross(w,[0,1,0]),a=e1.map(v=>v/norm(e1)) as V3;
 const phi=angle*share,cos=Math.cos(phi),sin=Math.sin(phi),k=[[0,-w[2],w[1]],[w[2],0,-w[0]],[-w[1],w[0],0]];
 const r=[0,1,2].map(i=>[0,1,2].map(j=>(i===j?cos:0)+sin*k[i][j]+(1-cos)*w[i]*w[j]));
 // Rodrigues turns about w; m's own sense is kept by checking against its rotation of a.
 const sense=dot(cross(a,turn(m,a)),w)>=0?1:-1;
 const rs=sense>0?r:[0,1,2].map(i=>[0,1,2].map(j=>(i===j?cos:0)-sin*k[i][j]+(1-cos)*w[i]*w[j]));
 const t=sub(c,turn({r:rs,t:[0,0,0]},c)).map((v,i)=>v+w[i]*along*share) as V3;
 return {r:rs,t};
}

type Triangle=V3[];
/** Whether an edge of triangle a goes through the inside of triangle b. */
function pierces(a:Triangle,b:Triangle):boolean{
 const [p,q,r]=b,n=cross(sub(q,p),sub(r,p)),size=norm(n);if(size<1e-12)return false;
 const h=a.map(v=>dot(sub(v,p),n)/size);
 return [0,1,2].some(i=>{
  const j=(i+1)%3;if(!(h[i]>1e-5&&h[j]<-1e-5||h[i]<-1e-5&&h[j]>1e-5))return false;
  const s=h[i]/(h[i]-h[j]),at=[0,1,2].map(c=>a[i][c]+(a[j][c]-a[i][c])*s);
  return [[p,q],[q,r],[r,p]].every(([from,to])=>dot(cross(sub(to,from),sub(at,from)),n)>-1e-9*size);
 });
}
interface Slab {faces:Triangle[];boxes:{min:number[];max:number[]}[];min:number[];max:number[]}
function slab(triangles:readonly (readonly V2[])[],thickness:number,down:V3,m:Motion):Slab{
 const faces:Triangle[]=[];
 // Inset a hair, so that parts that only touch along a corner or an edge are not counted.
 for(const tri of triangles){
  const cx=(tri[0][0]+tri[1][0]+tri[2][0])/3,cy=(tri[0][1]+tri[1][1]+tri[2][1])/3,shrink=(p:V2):V3=>[p[0]+(cx-p[0])*1e-3,p[1]+(cy-p[1])*1e-3,0];
  const top=tri.map(shrink),bottom=top.map(p=>[p[0]+down[0]*thickness*.999,p[1]+down[1]*thickness*.999,p[2]+down[2]*thickness*.999] as V3);
  faces.push(top.map(p=>apply(m,p)),bottom.map(p=>apply(m,p)));
 }
 const boxes=faces.map(f=>({min:[0,1,2].map(i=>Math.min(f[0][i],f[1][i],f[2][i])),max:[0,1,2].map(i=>Math.max(f[0][i],f[1][i],f[2][i]))}));
 return {faces,boxes,min:[0,1,2].map(i=>Math.min(...boxes.map(b=>b.min[i]))),max:[0,1,2].map(i=>Math.max(...boxes.map(b=>b.max[i])))};
}
const overlaps=(a:{min:number[];max:number[]},b:{min:number[];max:number[]})=>[0,1,2].every(i=>a.min[i]<=b.max[i]&&b.min[i]<=a.max[i]);
const meet=(a:Slab,b:Slab)=>overlaps(a,b)&&a.faces.some((p,i)=>overlaps(a.boxes[i],b)&&b.faces.some((q,j)=>overlaps(a.boxes[i],b.boxes[j])&&(pierces(p,q)||pierces(q,p))));

/** Checks the order the bends were made in, else looks for another; `maxRuns` bounds the work. */
export function checkBendOrder(regions:readonly OrderRegion[],bends:readonly OrderBend[],thickness:number,maxRuns=20000):BendOrderResult{
 const place=regions.map(placement),usable=bends.map(b=>b.from!==b.to&&regions[b.from]&&regions[b.to]);
 // Each flat part's bend towards the fixed plate, and the bend's motion: its far side relative to its near side.
 const parentBend=regions.map(()=>-1);
 bends.forEach((b,i)=>{if(usable[i]&&parentBend[b.to]<0&&b.to!==0)parentBend[b.to]=i;});
 const motion=bends.map((b,i)=>usable[i]?compose(inverse(place[b.from]),place[b.to]):identity);
 // Down from the first side, in the flat: the same for every flat part.
 const down=regions.map((region,i)=>{const d=turn(inverse(place[i]),region.frame.n.map(v=>-v));const l=norm(d)||1;return d.map(v=>v/l) as V3;});
 const path=(region:number)=>{const list:number[]=[];for(let at=region,guard=0;parentBend[at]>=0&&guard<1000;guard++){list.unshift(parentBend[at]);at=bends[parentBend[at]].from;}return list;};
 const paths=regions.map((_,i)=>path(i));
 const pose=(region:number,done:ReadonlySet<number>,moving?:number,share=1)=>paths[region].reduce((m,b)=>compose(m,b===moving?partOf(motion[b],share):done.has(b)?motion[b]:identity),identity);
 const adjacent=(a:number,b:number)=>bends.some((bend,i)=>usable[i]&&(bend.from===a&&bend.to===b||bend.from===b&&bend.to===a));
 // Straight press-brake punch clearance blade per bend (in `from`'s flat frame): a vertical blade along the bend
 // axis entering from the inside of the bend, offset past the bend radius by 2 × thickness.
 const allPts=regions.flatMap(r=>r.triangles.flat());
 const flatSpan=allPts.length?Math.hypot(Math.max(...allPts.map(p=>p[0]))-Math.min(...allPts.map(p=>p[0])),Math.max(...allPts.map(p=>p[1]))-Math.min(...allPts.map(p=>p[1]))):100;
 const punchReach=Math.max(flatSpan,20);
 const punchLocal:(readonly Triangle[]|undefined)[]=bends.map((b,i)=>{
  if(!usable[i])return undefined;
  const screw=screwAxis(motion[i]);if(!screw)return undefined;
  const pts=regions[b.to].triangles.flat(),fromPts=regions[b.from].triangles.flat();if(!pts.length||!fromPts.length)return undefined;
  let minW=Infinity,maxW=-Infinity,cx=0,cy=0,fx=0,fy=0;
  for(const p of pts){const q:V3=[p[0],p[1],0],s=dot(sub(q,screw.c),screw.w);if(s<minW)minW=s;if(s>maxW)maxW=s;cx+=p[0];cy+=p[1];}
  for(const p of fromPts){fx+=p[0];fy+=p[1];}
  cx/=pts.length;cy/=pts.length;fx/=fromPts.length;fy/=fromPts.length;
  const inset=Math.min(1,(maxW-minW)*0.1);if(maxW-minW<=inset*2+1e-3)return undefined;
  const midW=(minW+maxW)/2,axisMid:V3=[screw.c[0]+screw.w[0]*midW,screw.c[1]+screw.w[1]*midW,screw.c[2]+screw.w[2]*midW];
  const perp=(pt:V3):V3=>{const d=sub(pt,axisMid),al=dot(d,screw.w),v=sub(d,screw.w.map(k=>k*al));const l=norm(v)||1;return v.map(k=>k/l) as V3;};
  const dFrom=perp([fx,fy,0]),dTo=perp(apply(motion[i],[cx,cy,0]));
  const sum:V3=[dFrom[0]+dTo[0],dFrom[1]+dTo[1],dFrom[2]+dTo[2]],sumL=norm(sum);
  const upDir:V3=sumL>1e-6?sum.map(v=>v/sumL) as V3:dot(sub(apply(motion[i],[cx,cy,0]),[cx,cy,0]),down[b.from])>=0?down[b.from]:down[b.from].map(v=>-v) as V3;
  const clearance=Math.max(thickness*2,0.5);
  const at=(s:number,h:number):V3=>[screw.c[0]+screw.w[0]*s+upDir[0]*h,screw.c[1]+screw.w[1]*s+upDir[1]*h,screw.c[2]+screw.w[2]*s+upDir[2]*h];
  const a=at(minW+inset,clearance),b1=at(maxW-inset,clearance),c1=at(maxW-inset,clearance+punchReach),d1=at(minW+inset,clearance+punchReach);
  return [[a,b1,c1],[a,c1,d1]];
 });
 const slabOfFaces=(faces:Triangle[]):Slab=>{
  const boxes=faces.map(f=>({min:[0,1,2].map(i=>Math.min(f[0][i],f[1][i],f[2][i])),max:[0,1,2].map(i=>Math.max(f[0][i],f[1][i],f[2][i]))}));
  return {faces,boxes,min:[0,1,2].map(i=>Math.min(...boxes.map(b=>b.min[i]))),max:[0,1,2].map(i=>Math.max(...boxes.map(b=>b.max[i])))};
 };
 let runs=0;
 /** The first flat part a bend runs into when it is bent after `done` (self-collision), or -1. */
 function blocker(bend:number,done:ReadonlySet<number>):number{
  const moving=regions.map((_,i)=>paths[i].includes(bend));
  // Fine enough that nothing moves more than about a thickness between two looks.
  let travel=0;
  regions.forEach((region,i)=>{if(!moving[i])return;const from=pose(i,done,bend,0),to=pose(i,done,bend,1);for(const tri of region.triangles)for(const p of tri){const q:V3=[p[0],p[1],0];travel=Math.max(travel,norm(sub(apply(to,q),apply(from,q))));}});
  const looks=Math.max(4,Math.min(48,Math.ceil(travel*1.6/Math.max(thickness,1e-3))));
  for(let look=1;look<=looks;look++){
   const share=look/looks;runs++;
   const slabs=regions.map((region,i)=>slab(region.triangles,thickness,down[i],pose(i,done,bend,share)));
   for(let m=0;m<regions.length;m++)if(moving[m])for(let s=0;s<regions.length;s++)if(!moving[s]&&!adjacent(m,s)&&meet(slabs[m],slabs[s]))return s;
  }
  return -1;
 }
 /** Checks straight press-brake punch clearance (along each bend's inside bisector) for a bend sequence. */
 function checkTooling(sequence:readonly number[]):{bend:number;region:number}[]{
  const done=new Set<number>(),hits:{bend:number;region:number}[]=[];
  for(const b of sequence){
   const punch=punchLocal[b];
   if(punch){
    const slabs=regions.map((region,i)=>slab(region.triangles,thickness,down[i],pose(i,done,b,1)));
    const mFrom=pose(bends[b].from,done,b,1);
    const blade=slabOfFaces(punch.map(tri=>tri.map(p=>apply(mFrom,p))));
    for(let s=0;s<regions.length;s++)if(s!==bends[b].from&&s!==bends[b].to&&meet(blade,slabs[s])){hits.push({bend:b,region:s});break;}
   }
   done.add(b);
  }
  return hits;
 }
 const all=bends.map((_,i)=>i).filter(i=>usable[i]),blocked:{bend:number;region:number}[]=[];
 // The order the features were made in.
 const done=new Set<number>();let fine=true;
 for(const b of all){const by=blocker(b,done);if(by>=0){blocked.push({bend:b,region:by});fine=false;break;}done.add(b);}
 if(fine){const toolingBlocked=checkTooling(all);return {steps:all,blocked,...(toolingBlocked.length?{toolingBlocked}:{})};}
 // Another one: depth first, the earliest bend that can go next first.
 const order:number[]=[],taken=new Set<number>();
 const search=():boolean=>{
  if(order.length===all.length)return true;
  for(const b of all){
   if(taken.has(b)||runs>maxRuns)continue;
   if(blocker(b,taken)>=0)continue;
   taken.add(b);order.push(b);if(search())return true;taken.delete(b);order.pop();
  }
  return false;
 };
 if(search()){const toolingBlocked=checkTooling(order);return {steps:[...order],blocked,...(toolingBlocked.length?{toolingBlocked}:{})};}
 // None found: what blocks each bend that cannot go after all the others.
 const rest=new Set(all),also:{bend:number;region:number}[]=[];
 for(const b of all){rest.delete(b);const by=blocker(b,rest);if(by>=0)also.push({bend:b,region:by});rest.add(b);}
 return {blocked:also.length?also:blocked};
}
