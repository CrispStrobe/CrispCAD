// SPDX-License-Identifier: BSD-3-Clause
/**
 * Where the pointer lands while drawing in a sketch, and what that means: on a point (which is then shared), on the middle
 * of a line or anywhere on it, in line with a point, or along a way from the last point (level, upright, running on from the
 * last curve, square to it, beside another line). What is met becomes a rule, so the sketch keeps it.
 */
import {makerOf} from './sketch-made.js';
import {t} from './i18n.js';
import {TAU,at,dist,meetings,nearestOn,shapeOf} from './sketch-curves.js';
import type {P,Shape} from './sketch-curves.js';
import {drawnCircleOf,drawnCurvePoints} from './sketch-drawing.js';
import type {DrawnCurve,SketchDrawingProfile} from './sketch-drawing.js';
import type {SketchDraft} from './sketch-edit.js';
import type {SnapTarget} from './point-snap.js';
import type {SketchPoint} from './sketch-outline.js';

export type DrawnWay={kind:'horizontal'|'vertical'}|{kind:'tangent'|'perpendicular'|'parallel';to:string};
export interface DrawnPlace {
 at:SketchPoint;
 /** An existing point of the sketch. */
 point?:string;
 /** Curves of the sketch it lies on (two where they cross), or the one it is the middle of. */
 on?:string[];middle?:string;
 /** 0, 0 of the sketch: stays there. */
 origin?:true;
 way?:DrawnWay;
 label:string;
 guides:[SketchPoint,SketchPoint][];
}
export interface InferOptions {
 /** In mm at the present zoom. */
 tolerance:number;step:number;
 /** The point a line is drawn from. */
 from?:string;
 /** The curve that ended there. */
 after?:string;
 /** Points and curves that move with the pointer. */
 without?:ReadonlySet<string>;
 /** Things beside the sketch: corners and middles of the face. */
 targets?:readonly SnapTarget[];
 /** Lines beside the sketch: edges of the face. */
 beside?:Pick<SketchDrawingProfile,'points'|'curves'>;
 off?:boolean;
}
/** The direction in which a curve leaves one of its ends, away from it (a unit vector), as the next line would go on. */
export function drawnWayOut(profile:Pick<SketchDrawingProfile,'points'>,curve:DrawnCurve,end:string):SketchPoint|undefined{
 if(curve.kind==='circle')return undefined;const s=shapeOf(profile,curve);if(!s)return undefined;const last=curve.to===end;
 if(s.type==='line'){const l=dist(s.a,s.b),k=last?1/l:-1/l;return [(s.b[0]-s.a[0])*k,(s.b[1]-s.a[1])*k];}
 const angle=s.start+(last?s.sweep:0),k=(last?1:-1)*Math.sign(s.sweep);return [-Math.sin(angle)*k,Math.cos(angle)*k];
}
/** The bulge of the arc from `a` to `b` that leaves `a` in the direction `way`. */
export function bulgeAlong(a:P,b:P,way:P):number{const c:P=[b[0]-a[0],b[1]-a[1]],angle=Math.atan2(way[0]*c[1]-way[1]*c[0],way[0]*c[0]+way[1]*c[1]);return Math.max(-50,Math.min(50,Math.tan(angle/2)));}
/** The bulge of the arc from `a` to `b` through `m`. */
export function bulgeThrough(a:P,b:P,m:P):number{
 // Half the turn is the angle that `m` sees between them, taken from a half turn.
 const u:P=[a[0]-m[0],a[1]-m[1]],v:P=[b[0]-m[0],b[1]-m[1]],seen=Math.atan2(u[0]*v[1]-u[1]*v[0],u[0]*v[0]+u[1]*v[1]);if(Math.abs(Math.abs(seen)-Math.PI)<1e-6)return 0;
 const half=seen>0?Math.PI-seen:-Math.PI-seen;return Math.max(-50,Math.min(50,-Math.tan(half/2)));
}
const round=(v:number,step:number)=>step>0?Number((Math.round(v/step)*step).toFixed(9))+0:v;

export function inferPlace(draft:SketchDraft,pointer:P,options:InferOptions):DrawnPlace{
 const {tolerance,step,without=new Set<string>()}=options,p:SketchPoint=[pointer[0],pointer[1]],free=(place:SketchPoint):DrawnPlace=>({at:place,label:'',guides:[]});
 if(options.off)return free([round(p[0],step),round(p[1],step)]);
 // 1. A point of the sketch, then a known place beside it.
 const points=Object.entries(draft.points).filter(([id])=>!without.has(id)&&id!==options.from);
 const near=points.map(([id,q])=>({id,q,d:dist(p,q)})).filter(e=>e.d<=tolerance&&makerOf(draft,e.id)?.kind!=='curve').sort((a,b)=>a.d-b.d)[0];
 if(near)return {at:[...near.q],point:near.id,label:t('point'),guides:[]};
 const target=(options.targets??[]).map(s=>({s,d:dist(p,s.at)})).filter(e=>e.d<=tolerance).sort((a,b)=>a.d-b.d)[0];
 if(target)return {at:[target.s.at[0],target.s.at[1]],...(target.s.kind==='origin'?{origin:true as const}:{}),label:target.s.label,guides:[]};
 const curves=draft.curves.filter(c=>!without.has(c.id)).flatMap(c=>{const shape=shapeOf(draft,c);return shape?[{c,shape}]:[];});
 const from=options.from?draft.points[options.from]:undefined;
 // 2. The middle of a line or arc, and where two curves cross.
 for(const {c,shape} of curves)if(c.kind!=='circle'){const m=at(shape,.5);if(dist(m,p)<=tolerance&&!['curve','text'].includes(makerOf(draft,c.id)?.kind??''))return {at:m,middle:c.id,label:t('middle'),guides:[]};}
 const met=curves.map(e=>({...e,...nearestOn(e.shape,p)})).filter(e=>e.d<=tolerance).sort((a,b)=>a.d-b.d);
 for(let i=0;i<met.length;i++)for(let j=i+1;j<met.length;j++){
  const q=meetings(met[i].shape,met[j].shape).filter(q=>dist(q,p)<=tolerance&&nearestOn(met[i].shape,q).d<1e-5&&nearestOn(met[j].shape,q).d<1e-5)[0];
  if(q)return {at:q,on:[met[i].c.id,met[j].c.id],label:t('crossing'),guides:[]};
 }
 // 3. Ways from the last point: the pointer is near the line that leaves it so.
 const ways:{dir:SketchPoint;way:DrawnWay;label:string}[]=[];
 if(from){
  const last=options.after?draft.curves.find(c=>c.id===options.after):undefined,out=last&&drawnWayOut(draft,last,options.from!);
  ways.push({dir:[1,0],way:{kind:'horizontal'},label:t('horizontal')},{dir:[0,1],way:{kind:'vertical'},label:t('vertical')});
  if(out&&last){if(last.kind!=='line')ways.push({dir:out,way:{kind:'tangent',to:last.id},label:t('tangent')});if(last.kind==='line')ways.push({dir:[-out[1],out[0]],way:{kind:'perpendicular',to:last.id},label:t('perpendicular')});}
  for(const {c,shape} of curves)if(shape.type==='line'&&c.id!==last?.id&&!drawnCurvePoints(c).includes(options.from!)){const l=dist(shape.a,shape.b),d:SketchPoint=[(shape.b[0]-shape.a[0])/l,(shape.b[1]-shape.a[1])/l];if(Math.abs(d[0])>1e-6&&Math.abs(d[1])>1e-6)ways.push({dir:d,way:{kind:'parallel',to:c.id},label:t('parallel')});}
 }
 const reach=from?dist(from,p):0;
 // Near enough on the screen, and not more than a few degrees off: a long line does not have to be aimed to the pixel.
 const along=from&&reach>tolerance?ways.map((w,i)=>{const s=(p[0]-from[0])*w.dir[0]+(p[1]-from[1])*w.dir[1],q:SketchPoint=[from[0]+s*w.dir[0],from[1]+s*w.dir[1]];return {...w,s,q,d:dist(q,p),i};}).filter(w=>w.d<=Math.min(tolerance,reach*.07)&&(w.way.kind!=='tangent'||w.s>0)).sort((a,b)=>Math.abs(a.d-b.d)<tolerance*.2?a.i-b.i:a.d-b.d)[0]:undefined;
 const ray=along&&from?{type:'line',a:from,b:[from[0]+along.dir[0],from[1]+along.dir[1]]} as Shape:undefined;
 // 4. On a curve, where the way meets it if there is one.
 const beside=(options.beside?.curves??[]).flatMap(c=>{const shape=shapeOf(options.beside!,c);return shape?[{shape,...nearestOn(shape,p)}]:[];}).filter(e=>e.d<=tolerance).sort((a,b)=>a.d-b.d);
 const onto=met[0]??beside[0];
 if(onto){
  const place=met[0]?{on:[met[0].c.id],label:t('on the line')}:{label:t('on the edge')};
  if(ray&&along){const q=meetings(ray,onto.shape).filter(q=>dist(q,p)<=tolerance*1.5&&nearestOn(onto.shape,q).d<1e-5)[0];if(q)return {at:q,...place,way:along.way,label:`${place.label}, ${along.label}`,guides:[[from!,q]]};}
  return {at:at(onto.shape,onto.u),...place,guides:[]};
 }
 // 5. In line with a point, across or up; with a way, where that line crosses it.
 const others=[...points.map(([,q])=>q),...(options.targets??[]).map(s=>[s.at[0],s.at[1]] as SketchPoint)].filter(q=>dist(q,p)<tolerance*40);
 const lined=(axis:0|1)=>others.map(q=>({q,d:Math.abs(q[axis]-p[axis]),far:dist(q,p)})).filter(e=>e.d<=tolerance*.7).sort((a,b)=>Math.abs(a.d-b.d)<1e-9?a.far-b.far:a.d-b.d)[0];
 const x=lined(0),y=lined(1);
 if(along&&from){
  for(const [axis,e] of [[0,x],[1,y]] as const){
   if(!e||Math.abs(along.dir[axis])<.2)continue;const s=(e.q[axis]-from[axis])/along.dir[axis],q:SketchPoint=[from[0]+s*along.dir[0],from[1]+s*along.dir[1]];
   if(dist(q,p)<=tolerance*1.5)return {at:q,way:along.way,label:along.label,guides:[[from,q],[[...e.q],q]]};
  }
  const s=round(along.s,step),q:SketchPoint=[Number((from[0]+s*along.dir[0]).toFixed(9)),Number((from[1]+s*along.dir[1]).toFixed(9))];
  return {at:q,way:along.way,label:along.label,guides:[[from,q]]};
 }
 if(x||y){const q:SketchPoint=[x?x.q[0]:round(p[0],step),y?y.q[1]:round(p[1],step)];return {at:q,label:t('in line'),guides:[...(x?[[[...x.q],q] as [SketchPoint,SketchPoint]]:[]),...(y?[[[...y.q],q] as [SketchPoint,SketchPoint]]:[])]};}
 return free([round(p[0],step),round(p[1],step)]);
}
/** Puts the place into the sketch: its point, with the rules that keep it there. */
export function placePoint(draft:SketchDraft,place:DrawnPlace):string{
 if(place.point&&draft.points[place.point])return place.point;
 const known=new Set(Object.keys(draft.points)),id=draft.point(place.at);if(known.has(id))return id;
 if(place.origin)draft.rule({kind:'fix',point:id,at:[0,0]});
 if(place.middle&&draft.curves.some(c=>c.id===place.middle))draft.rule({kind:'midpoint',point:id,curve:place.middle});
 for(const curve of place.on??[])if(draft.curves.some(c=>c.id===curve))draft.rule({kind:'on',point:id,curve});
 return id;
}

/** An edge that does not lie on the sketch, seen straight on: a line, arc or circle where it looks like one, else arcs through its
 * points. Nothing for an edge that points at the sketch. */
export function curvesOfProjected(edge:readonly P[]):Pick<SketchDrawingProfile,'points'|'curves'>{
 const far=(from:P)=>edge.reduce((best,p)=>dist(p,from)>dist(best,from)?p:best,from),a=far(edge[0]??[0,0]),b=far(a),l=dist(a,b);if(l<1e-3)return {points:{},curves:[]};
 // Seen from its side an arc or circle is a straight line, there and back.
 if(edge.every(p=>Math.abs((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]))/l<1e-4)){const way=(edge[edge.length-1][0]-edge[0][0])*(b[0]-a[0])+(edge[edge.length-1][1]-edge[0][1])*(b[1]-a[1])<0;return curvesOfPolylines([way?[b,a]:[a,b]]);}
 const plain=curvesOfPolylines([edge]);if(plain.curves.length<3)return plain;
 const points:Record<string,SketchPoint>={},curves:DrawnCurve[]=[],closed=dist(edge[0],edge[edge.length-1])<1e-6,put=(i:number)=>{const k=closed&&i===edge.length-1?0:i;points[`z${k}a`]=[edge[k][0],edge[k][1]];return `z${k}a`;};
 for(let i=0;i<edge.length-1;){
  const to=Math.min(i+2,edge.length-1);if(dist(edge[i],edge[to])<1e-6){i=to;continue;}const from=put(i),end=put(to),bulge=to===i+2?bulgeThrough(edge[i],edge[to],edge[i+1]):0;
  curves.push({id:`z${curves.length}`,...(Math.abs(bulge)>1e-7?{kind:'arc' as const,from,to:end,bulge}:{kind:'line' as const,from,to:end})});i=to;
 }
 return {points,curves};
}
/** Edges given as polylines (a face's) as lines, arcs and circles, named z0, z1 …; their points are z0a, z0b, z0m. */
export function curvesOfPolylines(lines:readonly (readonly P[])[]):Pick<SketchDrawingProfile,'points'|'curves'>&{/** Which of the edges each curve comes from. */edge:Record<string,number>}{
 const points:Record<string,SketchPoint>={},curves:DrawnCurve[]=[],from:Record<string,number>={};let n=0;
 const put=(name:string,p:P)=>{const known=Object.entries(points).find(([,q])=>dist(q,p)<1e-4);if(known)return known[0];points[name]=[p[0],p[1]];return name;};
 const line=(a:P,b:P)=>{const id=`z${n++}`,from=put(`${id}a`,a),to=put(`${id}b`,b);if(from!==to)curves.push({id,kind:'line',from,to});};
 for(const [i,edge] of lines.entries()){
  const known=curves.length;one(edge);for(const c of curves.slice(known))from[c.id]=i;
 }
 function one(edge:readonly P[]):void{
  if(edge.length<2)return;const a=edge[0],b=edge[edge.length-1],l=dist(a,b),closed=l<1e-6;
  if(!closed&&edge.every(p=>Math.abs((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]))/l<1e-4)){line(a,b);return;}
  // A circle through three of its points; all others lie on it?
  const q=edge[Math.floor(edge.length/3)],r=edge[Math.floor(2*edge.length/3)],det=2*(a[0]*(q[1]-r[1])+q[0]*(r[1]-a[1])+r[0]*(a[1]-q[1])),s=(p:P)=>p[0]**2+p[1]**2;
  const c:SketchPoint|undefined=edge.length>4&&Math.abs(det)>1e-9?[(s(a)*(q[1]-r[1])+s(q)*(r[1]-a[1])+s(r)*(a[1]-q[1]))/det,(s(a)*(r[0]-q[0])+s(q)*(a[0]-r[0])+s(r)*(q[0]-a[0]))/det]:undefined;
  const radius=c?dist(c,a):0;
  if(c&&edge.every(p=>Math.abs(dist(p,c)-radius)<1e-3*Math.max(1,radius*.01))){
   const id=`z${n++}`;if(closed){curves.push({id,kind:'circle',center:put(`${id}m`,c),radius});return;}
   let sweep=0;for(let i=1;i<edge.length;i++){let d=Math.atan2(edge[i][1]-c[1],edge[i][0]-c[0])-Math.atan2(edge[i-1][1]-c[1],edge[i-1][0]-c[0]);if(d>Math.PI)d-=TAU;if(d<-Math.PI)d+=TAU;sweep+=d;}
   curves.push({id,kind:'arc',from:put(`${id}a`,a),to:put(`${id}b`,b),bulge:Math.tan(sweep/4)});return;
  }
  for(let i=1;i<edge.length;i++)line(edge[i-1],edge[i]);
 }
 return {points,curves,edge:from};
}

/** Edges of another body to snap to: `at` are the ends of its lines, their middles and the centres of its circles and arcs. An edge that
 * takes several curves to draw, such as a circle seen at a slant, gives its two ends only. The curves have their own names. */
export function snapsOfOther(edges:readonly Pick<SketchDrawingProfile,'points'|'curves'>[],words:{corner:string;middle:string;centre:string}):{targets:SnapTarget[];points:Record<string,SketchPoint>;curves:DrawnCurve[]}{
 const targets:SnapTarget[]=[],points:Record<string,SketchPoint>={},curves:DrawnCurve[]=[],met=new Set<string>();
 const target=(p:P,kind:SnapTarget['kind'],label:string)=>{const key=`${Math.round(p[0]*1e4)},${Math.round(p[1]*1e4)}`;if(!met.has(key)){met.add(key);targets.push({at:[p[0],p[1]],kind,label});}};
 for(const pass of ['ends','rest'] as const)for(const [i,edge] of edges.entries()){
  const as=(id:string)=>`o${i}-${id}`;
  if(pass==='ends'){
   for(const [id,p] of Object.entries(edge.points))points[as(id)]=p;
   const uses=new Map<string,number>();
   for(const c of edge.curves){
    curves.push(c.kind==='circle'?{...c,id:as(c.id),center:as(c.center)}:{...c,id:as(c.id),from:as(c.from),to:as(c.to)});
    if(c.kind!=='circle')for(const id of [c.from,c.to])uses.set(id,(uses.get(id)??0)+1);
   }
   for(const [id,n] of uses)if(n===1)target(edge.points[id],'corner',words.corner);
   continue;
  }
  if(edge.curves.length!==1)continue;const [c]=edge.curves,shape=shapeOf(edge as SketchDrawingProfile,c);
  if(c.kind==='circle'){target(edge.points[c.center],'middle',words.centre);continue;}
  if(!shape)continue;target(at(shape,.5),'edge-middle',words.middle);const round=drawnCircleOf(edge as SketchDrawingProfile,c);if(round)target(round.center,'middle',words.centre);
 }
 return {targets,points,curves};
}
