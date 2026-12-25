// SPDX-License-Identifier: BSD-3-Clause
/**
 * What is made in a drawn sketch by something that can still be changed (document version 93): patterns with a count, curves
 * with handles, text, and edges of the face the sketch lies on. The sketch keeps the maker and also the points and curves it
 * makes, so everything that reads a sketch reads them like any others; remakeDrawing works them out again after a change.
 *
 * What a maker `abc123` makes is named by its place in it, curves `abc123x…` and points `abc123y…`, so that faces, sizes and rules stay where they are
 * when the count or a size changes. The solver takes made points as given (sketch-rules.ts).
 */
import type {EdgeLine,LaidCurve,MeetingCurve} from './space-curve.js';
import {t} from './i18n.js';
import {TAU,dist,at as onShape,lengthOf,nearestOn,shapeOf} from './sketch-curves.js';
import type {Shape} from './sketch-curves.js';
import {MAX_DRAWN_CURVES as MAX_MADE} from './sketch-drawing.js';
import type {P} from './sketch-curves.js';
import type {DrawnCurve,SketchDrawingProfile} from './sketch-drawing.js';
import type {SketchPoint} from './sketch-outline.js';
import type {FeatureScalar} from './features.js';
import type {DrawnValue} from './sketch-rules.js';
import {mapEdgeReferenceIds} from './exact-edge-references.js';
import type {ExactEdgeReference} from './exact-edge-references.js';

/** Where a curve's handles are, from its point: x and y after it, x and y before it. */
export type CurveHandles=[number,number,number,number];
export const SKETCH_FONTS=['sans','serif','mono'] as const;
export type SketchFont=typeof SKETCH_FONTS[number];
export interface TextPlace {at:SketchPoint;size:number;angle:number}
/** One letter of a text that follows lines: how many curves it has, its middle at size 1, and where it stands. */
export interface LetterPlace {curves:number;middle:number;at:SketchPoint;angle:number}
export type DrawnMaker={id:string}&(
 /** Copies in rows: `count` across with the first, `rows` up. `of` names curves, or other makers for all they make. */
 |{kind:'rows';of:string[];count:FeatureScalar;across:FeatureScalar;rows?:FeatureScalar;up?:FeatureScalar}
 /** Copies round a point, spread over `angle` degrees. */
 |{kind:'round';of:string[];middle:string;count:FeatureScalar;angle:FeatureScalar}
 /** A smooth curve through points; null: a handle that follows from the points beside it. */
 |{kind:'curve';through:string[];handles?:(CurveHandles|null)[];closed?:true}
 /** Letters with their lower left corner at a point; `drawn` is how the letters that are kept were placed. */
 |{kind:'text';at:string;text:string;font:SketchFont;size:FeatureScalar;angle:FeatureScalar;drawn:TextPlace;
  /** Document version 96: the curves, or makers of curves, the base line follows one after the other, from the point on; `flip`: the other way, on their other side. */
  along?:string[];flip?:true;letters?:LetterPlace[]}
 /** Edges of the face the sketch lies on, by name; null: taken out again. */
 |({kind:'face';edges:(ExactEdgeReference|null)[]}&Partial<OtherBody>));
/** Document version 97: the edges belong to another body than the one the sketch lies on. */
export interface OtherBody {
 body:string;
 /** Where that body lay, seen from where the sketch lies (3 × 4, by rows), when its edges were taken: moving a body changes no sketch. */
 place:number[];
 /** The body's shape as the lines were last read from it (bodyFollowKey). */
 was:string;
}
export type MakerKind=DrawnMaker['kind'];

const MADE=/^([0-9a-z]{6})[xy][0-9a-z]+$/;
/** The maker of a point or curve, or undefined for one that was drawn. */
export const makerOf=(profile:Pick<SketchDrawingProfile,'made'>,id:string):DrawnMaker|undefined=>{const m=MADE.exec(id)?.[1];return m?profile.made?.find(maker=>maker.id===m):undefined;};
export const madeCurves=(profile:Pick<SketchDrawingProfile,'curves'>,maker:string):DrawnCurve[]=>profile.curves.filter(c=>MADE.exec(c.id)?.[1]===maker);
/** The drawn points a maker hangs on. */
export const makerPoints=(maker:DrawnMaker):string[]=>maker.kind==='curve'?maker.through:maker.kind==='text'?[maker.at]:maker.kind==='round'?[maker.middle]:[];
export const makerValues=(maker:DrawnMaker):FeatureScalar[]=>maker.kind==='rows'?[maker.count,maker.across,...(maker.rows===undefined?[]:[maker.rows]),...(maker.up===undefined?[]:[maker.up])]:maker.kind==='round'?[maker.count,maker.angle]:maker.kind==='text'?[maker.size,maker.angle]:[];
export function mapMakerValues(maker:DrawnMaker,map:(v:FeatureScalar)=>FeatureScalar):void{
 const m=maker as unknown as Record<string,FeatureScalar|undefined>;
 for(const key of maker.kind==='rows'?['count','across','rows','up']:maker.kind==='round'?['count','angle']:maker.kind==='text'?['size','angle']:[])if(m[key]!==undefined)m[key]=map(m[key]!);
}

// ---- Curves as arcs ---------------------------------------------------------------------------------
/** Two arcs that leave `a` in direction `u`, arrive at `b` in direction `w` and run into each other: where, and their bulges. */
export function twoArcs(a:P,b:P,u:P,w:P):{middle:SketchPoint;bulges:[number,number]}{
 const v:P=[b[0]-a[0],b[1]-a[1]],s:P=[u[0]+w[0],u[1]+w[1]],vs=v[0]*s[0]+v[1]*s[1],vv=v[0]**2+v[1]**2,k=2*(1-(u[0]*w[0]+u[1]*w[1]));
 const d=k<1e-9?(vs>1e-9?vv/(2*vs):Math.sqrt(vv)/2):(Math.sqrt(vs*vs+k*vv)-vs)/k,m:SketchPoint=[(a[0]+b[0]+d*(u[0]-w[0]))/2,(a[1]+b[1]+d*(u[1]-w[1]))/2];
 const bend=(p:P,q:P,dir:P,after:boolean)=>{const c:P=[q[0]-p[0],q[1]-p[1]],angle=Math.atan2(dir[0]*c[1]-dir[1]*c[0],dir[0]*c[0]+dir[1]*c[1]);return Math.tan((after?-angle:angle)/2);};
 return {middle:m,bulges:[bend(a,m,u,false),bend(m,b,w,true)]};
}
type Cubic=[P,P,P,P];
const on=([a,b,c,d]:Cubic,t:number):SketchPoint=>{const s=1-t;return [0,1].map(i=>s*s*s*a[i]+3*s*s*t*b[i]+3*s*t*t*c[i]+t*t*t*d[i]) as SketchPoint;};
/** The direction of a cubic, also where a handle has no length. */
function wayOf(q:Cubic,t:number):SketchPoint{
 const s=1-t,[a,b,c,d]=q,v=[0,1].map(i=>s*s*(b[i]-a[i])+2*s*t*(c[i]-b[i])+t*t*(d[i]-c[i])),l=Math.hypot(v[0],v[1]);
 if(l>1e-9*(dist(a,d)+dist(a,b)+dist(c,d)+1e-9))return [v[0]/l,v[1]/l];
 const p=on(q,Math.max(0,t-1e-3)),r=on(q,Math.min(1,t+1e-3)),k=dist(p,r)||1;return [(r[0]-p[0])/k,(r[1]-p[1])/k];
}
/** Pairs of arcs along each stretch of a curve: always as many, so that its faces keep their names. */
const STEPS=6;
interface Pieces {points:Record<string,SketchPoint>;curves:DrawnCurve[]}
const n36=(n:number)=>n.toString(36),two=(n:number)=>n36(n).padStart(2,'0');
/** The handles in use: the given ones, or a third of the way to the points beside, along the circle through the three. */
export function curveHandles(points:readonly P[],given:readonly (CurveHandles|null)[]|undefined,closed:boolean):CurveHandles[]{
 const n=points.length,at=(i:number):P|undefined=>closed?points[(i+n)%n]:points[i],unit=(v:P):SketchPoint=>{const l=Math.hypot(v[0],v[1])||1;return [v[0]/l,v[1]/l];};
 const turn=(i:number):SketchPoint|undefined=>{const a=at(i-1),b=points[i],c=at(i+1);if(!a||!c)return undefined;const d1=dist(a,b)||1,d2=dist(b,c)||1;return unit([(b[0]-a[0])/d1*d2+(c[0]-b[0])/d2*d1,(b[1]-a[1])/d1*d2+(c[1]-b[1])/d2*d1]);};
 return points.map((p,i):CurveHandles=>{
  const own=given?.[i];if(own)return own;const a=at(i-1),c=at(i+1);let way=turn(i);
  if(!way){const q=(a??c)!,far=unit(a?[p[0]-q[0],p[1]-q[1]]:[q[0]-p[0],q[1]-p[1]]),beside=n>2?turn(a?i-1:i+1):undefined;if(beside){const k=2*(beside[0]*far[0]+beside[1]*far[1]);way=[k*far[0]-beside[0],k*far[1]-beside[1]];}else way=far;}
  const before=a?dist(a,p)/3:0,after=c?dist(p,c)/3:0;return [way[0]*after,way[1]*after,-way[0]*before,-way[1]*before];
 });
}
function curvePieces(maker:DrawnMaker&{kind:'curve'},points:SketchDrawingProfile['points'],helper:boolean):Pieces{
 const p=maker.through.map(id=>points[id]),handles=curveHandles(p,maker.handles,!!maker.closed),made:Pieces={points:{},curves:[]},n=p.length;let from=maker.through[0],k=0;
 for(let i=0;i<(maker.closed?n:n-1);i++){
  const j=(i+1)%n,h=handles[i],g=handles[j],q:Cubic=[p[i],[p[i][0]+h[0],p[i][1]+h[1]],[p[j][0]+g[2],p[j][1]+g[3]],p[j]];
  for(let s=0;s<STEPS;s++){
   const a=s?on(q,s/STEPS):p[i],b=s===STEPS-1?p[j]:on(q,(s+1)/STEPS),{middle,bulges}=twoArcs(a,b,wayOf(q,s/STEPS),wayOf(q,(s+1)/STEPS));
   for(const [end,bulge] of [[middle,bulges[0]],[b,bulges[1]]] as const){
    const name=n36(k++),id=`${maker.id}x${name}`,last=end===b&&s===STEPS-1,to=last?maker.through[j]:`${maker.id}y${name}`;if(!last)made.points[to]=round(end);
    made.curves.push(curve(id,from,to,bulge,helper));from=to;
   }
  }
 }
 return made;
}
const round=(p:P):SketchPoint=>[Number(p[0].toFixed(9))+0,Number(p[1].toFixed(9))+0];
const curve=(id:string,from:string,to:string,bulge:number,helper=false):DrawnCurve=>({id,...(Number.isFinite(bulge)&&Math.abs(bulge)>1e-7&&Math.abs(bulge)<=1e4?{kind:'arc' as const,from,to,bulge}:{kind:'line' as const,from,to}),...(helper?{construction:true as const}:{})});

// ---- Text -------------------------------------------------------------------------------------------
/** A letter's outlines: from `start` along lines and Bézier curves of degree 2 or 3 (their inner control points), closed. */
export interface LetterOutline {start:readonly number[];pieces:readonly {to:readonly number[];controls:readonly (readonly number[])[]}[]}
/** The outlines of a text at size 1 with its lower left corner at 0, 0 (textProfileOutlines of the geometry package). */
export type LetterOutlines=(text:string,font:SketchFont)=>readonly (readonly LetterOutline[])[];
interface Step {to:SketchPoint;bulge:number}
/** The letters of a text maker as lines and arcs. Curves are cut so that they are true to a thousandth of the size. */
export function letterPieces(maker:string,letters:readonly (readonly LetterOutline[])[],place:TextPlace):Pieces{
 const made:Pieces={points:{},curves:[]},c=Math.cos(place.angle*Math.PI/180)*place.size,s=Math.sin(place.angle*Math.PI/180)*place.size,put=(p:P):SketchPoint=>round([place.at[0]+p[0]*c-p[1]*s,place.at[1]+p[0]*s+p[1]*c]);let n=0;
 for(const steps of letterSteps(letters).flat()){
  const ids=steps.map(()=>n36(n++));
  steps.forEach(({to,bulge},i)=>{made.points[`${maker}y${ids[i]}`]=put(to);made.curves.push(curve(`${maker}x${ids[i]}`,`${maker}y${ids[(i+steps.length-1)%steps.length]}`,`${maker}y${ids[i]}`,bulge));});
 }
 return made;
}
const knownSteps=new WeakMap<object,Step[][][]>();
/** The outlines as lines and arcs at size 1; worked out once, since a text is placed again for every movement of the pointer. */
function letterSteps(letters:readonly (readonly LetterOutline[])[]):Step[][][]{
 const known=knownSteps.get(letters);if(known)return known;const all:Step[][][]=[];
 for(const letter of letters){const own:Step[][]=[];all.push(own);for(const {start,pieces} of letter){
  const steps:Step[]=[];let at:SketchPoint=[start[0],start[1]];
  for(const {to,controls} of pieces){
   const b:SketchPoint=[to[0],to[1]];if(dist(at,b)<1e-6)continue;
   if(!controls.length){steps.push({to:b,bulge:0});at=b;continue;}
   const [u,v]=controls,q:Cubic=v?[at,[u[0],u[1]],[v[0],v[1]],b]:[at,[at[0]+(u[0]-at[0])*2/3,at[1]+(u[1]-at[1])*2/3],[b[0]+(u[0]-b[0])*2/3,b[1]+(u[1]-b[1])*2/3],b];
   for(let parts=1;;parts*=2){
    const found:typeof steps=[];let off=0,a:SketchPoint=at;
    for(let i=0;i<parts;i++){
     const e=i===parts-1?b:on(q,(i+1)/parts),{middle,bulges}=twoArcs(a,e,wayOf(q,i/parts),wayOf(q,(i+1)/parts));
     for(const w of [.25,.75]){const p=on(q,(i+w)/parts);off=Math.max(off,Math.min(offArc(a,middle,bulges[0],p),offArc(middle,e,bulges[1],p)));}
     found.push({to:middle,bulge:bulges[0]},{to:e,bulge:bulges[1]});a=e;
    }
    if(off<1e-3||parts>=8){steps.push(...found);break;}
   }
   at=b;
  }
  const first:SketchPoint=[start[0],start[1]];if(steps.length&&dist(at,first)<1e-6)steps[steps.length-1].to=first;else steps.push({to:first,bulge:0});
  if(steps.length>1)own.push(steps);
 }}
 knownSteps.set(letters,all);return all;
}
function offArc(a:P,b:P,k:number,p:P):number{
 const l=dist(a,b)||1e-12,x=((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/l,y=((p[1]-a[1])*(b[0]-a[0])-(p[0]-a[0])*(b[1]-a[1]))/l;if(x<-1e-6||x>l+1e-6)return Infinity;
 if(Math.abs(k)<1e-7)return Math.abs(y);const r=l*(1+k*k)/(4*Math.abs(k)),m=(1/k-k)*l/4;return Math.abs(Math.hypot(x-l/2,y-m)-r);
}
/** The letters of a straight text, each with its own place, so that it can follow lines. */
export function letterPlaces(letters:readonly (readonly LetterOutline[])[],place:TextPlace):LetterPlace[]{
 return letterSteps(letters).flatMap(own=>{const x=own.flat().map(s=>s.to[0]);if(!x.length)return [];const middle=round([(Math.min(...x)+Math.max(...x))/2,0])[0];return [{curves:own.reduce((n,s)=>n+s.length,0),middle,...straightLetter(middle,place)}];});
}
const straightLetter=(middle:number,{at,size,angle}:TextPlace):{at:SketchPoint;angle:number}=>({at:[at[0]+middle*size*Math.cos(angle*TAU/360),at[1]+middle*size*Math.sin(angle*TAU/360)],angle});

// ---- Lines that text follows --------------------------------------------------------------------------
interface Track {start(p:P):number;place(d:number):{at:SketchPoint;angle:number}}
/** The lines one after the other as one way; `flip` goes it backwards. */
function trackOf(profile:Pick<SketchDrawingProfile,'points'|'curves'|'made'>,ids:readonly string[],flip:boolean):Track|undefined{
 const shapes=ids.flatMap(id=>profile.made?.some(m=>m.id===id)?madeCurves(profile,id):profile.curves.filter(c=>c.id===id)).flatMap(c=>{const s=shapeOf(profile,c);return s?[s]:[];});if(!shapes.length)return undefined;
 const meet=(a:P,b:P)=>dist(a,b)<1e-3,ways:{shape:Shape;back:boolean;from:number;length:number}[]=[];let total=0;
 for(const [i,shape] of shapes.entries()){
  const a=onShape(shape,0),b=onShape(shape,1),before=ways[ways.length-1],next=shapes[i+1];
  const end=before&&onShape(before.shape,before.back?0:1);if(end&&!meet(end,a)&&!meet(end,b))throw new Error(t('The lines a text follows must join end to end.'));
  const back=end?!meet(end,a):!!next&&[onShape(next,0),onShape(next,1)].every(p=>!meet(p,b)),length=lengthOf(shape);ways.push({shape,back,from:total,length});total+=length;
 }
 const last=ways[ways.length-1],closed=dist(onShape(ways[0].shape,ways[0].back?1:0),onShape(last.shape,last.back?0:1))<1e-3;
 // Distance along the lines as they are listed, and the direction there.
 const listed=(d:number)=>{
  const way=ways.find(w=>d<=w.from+w.length)??last,over=d<0?d:Math.max(0,d-total),l=Math.max(0,Math.min(way.length,d-way.from)),u=way.back?1-l/way.length:l/way.length,p=onShape(way.shape,u),s=way.shape;
  const dir=s.type==='line'?Math.atan2(s.b[1]-s.a[1],s.b[0]-s.a[0]):s.start+u*s.sweep+Math.sign(s.sweep)*Math.PI/2,angle=dir+(way.back?Math.PI:0);
  return {at:[p[0]+over*Math.cos(angle),p[1]+over*Math.sin(angle)] as SketchPoint,angle};
 };
 return {
  start(p){let best={d:Infinity,l:0};for(const w of ways){const n=nearestOn(w.shape,p),l=w.from+(w.back?1-n.u:n.u)*w.length;if(n.d<best.d-1e-9)best={d:n.d,l};}return flip?total-best.l:best.l;},
  place(d){const l=flip?total-d:d,{at,angle}=listed(closed?((l%total)+total)%total:l),turned=(angle+(flip?Math.PI:0))*360/TAU;return {at,angle:turned-360*Math.round(turned/360)};},
 };
}
/** Whether text from here along these lines would run to the left, upside down: then it goes the other way. */
export function textRunsBack(profile:Pick<SketchDrawingProfile,'points'|'curves'|'made'>,along:readonly string[],from:P):boolean{const track=trackOf(profile,along,false);if(!track)return false;const {angle}=track.place(track.start(from));return Math.abs(angle)>90+1e-6||Math.abs(angle+90)<=1e-6;}
/** The lines that are still there. */
const thereOf=(profile:Pick<SketchDrawingProfile,'curves'|'made'>,along:readonly string[])=>along.filter(id=>profile.made?.some(m=>m.id===id)||profile.curves.some(c=>c.id===id));
/** Each letter where its lines are now; back in a straight row when they are gone. */
function followLines(next:SketchDrawingProfile,maker:DrawnMaker&{kind:'text'},to:TextPlace):void{
 const letters=maker.letters!,size=maker.drawn.size,ids=maker.along?thereOf(next,maker.along):[],track=ids.length?trackOf(next,ids,!!maker.flip):undefined,start=track?.start(to.at)??0;
 const places=letters.map(l=>track?track.place(start+l.middle*to.size):straightLetter(l.middle,to));
 if(track)maker.along=ids;else{delete maker.along;delete maker.flip;}
 const turn=(a:number,b:number)=>Math.abs((a-b)-360*Math.round((a-b)/360));
 if(Math.abs(size-to.size)>=1e-9||places.some((p,i)=>dist(p.at,letters[i].at)>=1e-6||turn(p.angle,letters[i].angle)>=1e-6)){
  const own=madeCurves(next,maker.id);let n=0;
  letters.forEach((was,i)=>{
   const f=to.size/size,a=(places[i].angle-was.angle)*TAU/360,c=Math.cos(a)*f,s=Math.sin(a)*f,ends=new Set(own.slice(n,n+=was.curves).flatMap(c=>c.kind==='circle'?[]:[c.from,c.to]));
   for(const id of ends){const p=next.points[id],x=p[0]-was.at[0],y=p[1]-was.at[1];next.points[id]=round([places[i].at[0]+x*c-y*s,places[i].at[1]+x*s+y*c]);}
  });
  maker.letters=letters.map((l,i)=>({...l,...places[i]}));maker.drawn=to;
 }
 if(!track){delete maker.letters;maker.drawn=to;}
}
const samePlace=(a:TextPlace,b:TextPlace)=>dist(a.at,b.at)<1e-6&&Math.abs(a.size-b.size)<1e-9&&Math.abs(a.angle-b.angle)<1e-9;

// ---- Edges of the face --------------------------------------------------------------------------------
/** The curves of a face maker from its edges, each as lines, arcs or a circle (curvesOfPolylines), in the order of `edges`;
 * undefined where an edge was taken out again. */
export function facePieces(maker:string,edges:readonly (Pick<SketchDrawingProfile,'points'|'curves'>|undefined)[]):Pieces{
 const made:Pieces={points:{},curves:[]};
 edges.forEach((edge,i)=>{
  if(!edge)return;const names=new Map(Object.keys(edge.points).map((id,k)=>[id,`${maker}y${two(i)}${n36(k)}`]));
  // Ends of edges that meet are one point.
  for(const [id,name] of names){const there=Object.entries(made.points).find(([,p])=>dist(p,edge.points[id])<1e-5);if(there)names.set(id,there[0]);else made.points[name]=round(edge.points[id]);}
  edge.curves.forEach((c,k)=>{const id=`${maker}x${two(i)}${edge.curves.length>1?n36(k):''}`;made.curves.push(c.kind==='circle'?{...c,id,center:names.get(c.center)!}:{...c,id,from:names.get(c.from)!,to:names.get(c.to)!});});
 });
 return made;
}
/** Which edge of a face maker a curve comes from. */
export const madeEdge=(id:string):number=>parseInt(id.slice(7,9),36);
/** Edges named after a copied body's own faces. */
export function mapMakerFaces(profile:Pick<SketchDrawingProfile,'made'>,map:(id:string)=>string|undefined):void{
 for(const maker of profile.made??[])if(maker.kind==='face'){
  // Those of other bodies: copyFollowedBodies.
  if(maker.body!==undefined)continue;
  maker.edges=maker.edges.map(edge=>edge&&mapEdgeReferenceIds({references:[edge]},map).references[0]);
 }
}
/** The other bodies whose edges a sketch uses, that it is laid onto, or that meet in it. */
export const otherBodies=(profile:{made?:readonly DrawnMaker[]}|{kind:string}):(OtherBody&{edges?:(ExactEdgeReference|null)[]})[]=>{
 // A curve laid onto a body follows it as edges do.
 const {on,meets,along}=profile as {on?:LaidCurve;meets?:MeetingCurve;along?:EdgeLine};if(on)return [on];if(along)return [along];if(meets)return meets.bodies;
 return ('made' in profile?profile.made??[]:[]).filter((m):m is DrawnMaker&{kind:'face'}&OtherBody=>m.kind==='face'&&m.body!==undefined);
};

// ---- Patterns -----------------------------------------------------------------------------------------
export const MAX_PATTERN_COPIES=400;
function countOf(v:FeatureScalar,value:DrawnValue):number{const n=Math.round(value(v,'scalar'));if(!(n>=1&&n<=200))throw new Error(t('Give a count from 1 to 200.'));return n;}
/** Where each copy goes; the first is the original. */
function placesOf(maker:DrawnMaker&{kind:'rows'|'round'},points:SketchDrawingProfile['points'],value:DrawnValue):((p:P)=>SketchPoint)[]{
 const n=countOf(maker.count,value);
 if(maker.kind==='round'){
  const [x,y]=points[maker.middle],whole=value(maker.angle,'deg'),step=(Math.abs(whole)>=360?whole/n:n>1?whole/(n-1):0)*TAU/360;
  return Array.from({length:n},(_,i)=>{const c=Math.cos(i*step),s=Math.sin(i*step);return (p:P):SketchPoint=>[x+(p[0]-x)*c-(p[1]-y)*s,y+(p[0]-x)*s+(p[1]-y)*c];});
 }
 const m=maker.rows===undefined?1:countOf(maker.rows,value),x=value(maker.across),y=maker.up===undefined?0:value(maker.up);if(n*m>MAX_PATTERN_COPIES)throw new Error(t`A pattern can have up to ${MAX_PATTERN_COPIES} copies.`);
 return Array.from({length:n*m},(_,k)=>(p:P):SketchPoint=>[p[0]+k%n*x,p[1]+Math.floor(k/n)*y]);
}
/** Names of copies by row and place in it, so that a changed count leaves the others their names. */
const copyName=(maker:DrawnMaker&{kind:'rows'|'round'},k:number,value:DrawnValue)=>maker.kind==='round'?two(k):two(k%countOf(maker.count,value))+two(Math.floor(k/countOf(maker.count,value)));
/** The curves a pattern repeats. */
export const patternSources=(profile:Pick<SketchDrawingProfile,'curves'|'made'>,of:readonly string[]):DrawnCurve[]=>of.flatMap(id=>profile.made?.some(m=>m.id===id)?madeCurves(profile,id):profile.curves.filter(c=>c.id===id));

// ---- Making again ---------------------------------------------------------------------------------------
/**
 * The sketch with everything made worked out again from what it is made of. `value` reads sizes. Text keeps its letters and is
 * only placed; edges of the face stay as they are (they need the body).
 */
export function remakeDrawing(profile:SketchDrawingProfile,value:DrawnValue):SketchDrawingProfile{
 if(!profile.made?.length)return profile;
 const next:SketchDrawingProfile={...profile,points:{...profile.points},curves:[...profile.curves],made:profile.made.map(m=>({...m})),...(profile.areas?{areas:[...profile.areas]}:{})};
 for(const maker of next.made!){
  if(maker.kind==='face')continue;
  if(maker.kind==='text'){
   const to:TextPlace={at:[...next.points[maker.at]],size:value(maker.size),angle:value(maker.angle,'deg')},from=maker.drawn;if(!(to.size>=.1&&to.size<=1e4))throw new Error(t('Letters are from 0.1 to 10000 mm high.'));
   if(maker.letters){followLines(next,maker,to);continue;}
   if(samePlace(from,to))continue;const f=to.size/from.size,a=(to.angle-from.angle)*TAU/360,c=Math.cos(a)*f,s=Math.sin(a)*f;
   for(const id of new Set(madeCurves(next,maker.id).flatMap(c=>c.kind==='circle'?[]:[c.from,c.to]))){const p=next.points[id],x=p[0]-from.at[0],y=p[1]-from.at[1];next.points[id]=round([to.at[0]+x*c-y*s,to.at[1]+x*s+y*c]);}
   maker.drawn=to;continue;
  }
  if(maker.kind==='curve'){replaceMade(next,maker.id,curvePieces(maker,next.points,madeCurves(next,maker.id)[0]?.construction??false));continue;}
  const sources=patternSources(next,maker.of),places=placesOf(maker,next.points,value),made:Pieces={points:{},curves:[]},had=new Set(madeCurves(next,maker.id).map(c=>c.id)),areas=next.areas?.filter(a=>a.curves.every(id=>sources.some(c=>c.id===id)))??[];
  const ends=[...new Set(sources.flatMap(c=>c.kind==='circle'?[c.center]:[c.from,c.to]))];
  places.forEach((place,k)=>{
   if(!k)return;const name=copyName(maker,k,value),point=(id:string)=>`${maker.id}y${name}${n36(ends.indexOf(id))}`,as=new Map(sources.map((c,i)=>[c.id,`${maker.id}x${name}${n36(i)}`]));
   for(const id of ends)made.points[point(id)]=round(place(next.points[id]));
   for(const c of sources)made.curves.push(c.kind==='circle'?{...c,id:as.get(c.id)!,center:point(c.center)}:{...c,id:as.get(c.id)!,from:point(c.from),to:point(c.to)});
   // Areas that were chosen in the original are chosen in new copies too.
   for(const area of areas)if(!area.curves.some(id=>had.has(as.get(id)!)))next.areas!.push({at:round(place(area.at)),curves:area.curves.map(id=>as.get(id)!).sort()});
  });
  if(profile.curves.length+made.curves.length>MAX_MADE)throw new Error(t`A sketch can hold up to ${MAX_MADE} curves.`);
  replaceMade(next,maker.id,made);
 }
 if(next.areas){const there=new Set(next.curves.map(c=>c.id));next.areas=next.areas.filter(a=>a.curves.every(id=>there.has(id)||!MADE.test(id)));if(!next.areas.length)delete next.areas;}
 return next;
}
/** Puts what a maker makes in the place of what it made before. A point that is still used by something drawn stays. */
export function replaceMade(profile:SketchDrawingProfile,maker:string,made:Pieces):void{
 const mine=(id:string)=>MADE.exec(id)?.[1]===maker,first=profile.curves.findIndex(c=>mine(c.id)),rest=profile.curves.filter(c=>!mine(c.id)),at=first<0?rest.length:profile.curves.slice(0,first).filter(c=>!mine(c.id)).length;
 const before=profile.points;profile.points=Object.fromEntries(Object.entries(before).filter(([id])=>!mine(id)));Object.assign(profile.points,made.points);
 profile.curves=[...rest.slice(0,at),...made.curves,...rest.slice(at)];
 const curves=new Set(profile.curves.map(c=>c.id));
 // Rules about lines that are gone go too; points that lines or rules still need stay where they were.
 const needed=new Set(rest.flatMap(c=>c.kind==='circle'?[c.center]:[c.from,c.to]));
 if(profile.rules){
  profile.rules=profile.rules.filter(r=>[(r as {curve?:string}).curve,(r as {about?:string}).about,...(CURVE_RULES.has(r.kind)?[(r as {a:string}).a,(r as {b:string}).b]:[])].every(id=>id===undefined||curves.has(id)));
  profile.rules=profile.rules.filter(r=>[(r as {point?:string}).point,...(CURVE_RULES.has(r.kind)?[]:[(r as {a?:string}).a,(r as {b?:string}).b])].every(id=>id===undefined||Object.hasOwn(profile.points,id)||needed.has(id)));
  if(!profile.rules.length)delete profile.rules;
 }
 for(const id of needed)if(!Object.hasOwn(profile.points,id)&&before[id])profile.points[id]=before[id];
}
const CURVE_RULES=new Set(['parallel','perpendicular','equal','collinear','tangent','concentric','angle']);
/** Whether what is kept is what the makers make. */
export function madeHolds(profile:SketchDrawingProfile,value:DrawnValue):boolean{
 if(!profile.made?.length)return true;
 let again:SketchDrawingProfile;try{again=remakeDrawing(profile,value);}catch{return false;}
 if(again.curves.length!==profile.curves.length)return false;
 const before=new Map(profile.curves.map(c=>[c.id,c]));
 return again.curves.every(c=>{const b=before.get(c.id);if(!b||b.kind!==c.kind)return false;if(c.kind==='circle'&&b.kind==='circle')return c.center===b.center&&Math.abs(c.radius-b.radius)<1e-5;return c.kind!=='circle'&&b.kind!=='circle'&&c.from===b.from&&c.to===b.to&&Math.abs((c.kind==='arc'?c.bulge:0)-(b.kind==='arc'?b.bulge:0))<1e-4;})
  &&Object.entries(again.points).every(([id,p])=>!!profile.points[id]&&dist(p,profile.points[id])<2e-5);
}

// ---- What a file may hold ---------------------------------------------------------------------------------
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const scalar=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e5||typeof v==='string'&&!!v.trim()&&v.length<=160;
const near=(v:unknown,n:number):v is number[]=>Array.isArray(v)&&v.length===n&&v.every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1e5);
const KEYS:Record<MakerKind,readonly string[]>={rows:['of','count','across','rows','up'],round:['of','middle','count','angle'],curve:['through','handles','closed'],text:['at','text','font','size','angle','drawn','along','flip','letters'],face:['edges','body','place','was']};
const lettersFit=(v:unknown,count:number)=>Array.isArray(v)&&v.length>0&&v.length<=200&&v.every(l=>record(l)&&Object.keys(l).length===4&&Number.isInteger(l.curves)&&(l.curves as number)>0&&typeof l.middle==='number'&&Number.isFinite(l.middle)&&near(l.at,2)&&typeof l.angle==='number'&&Number.isFinite(l.angle))&&v.reduce((n,l)=>n+l.curves,0)===count;
/** Whether a sketch holds text that follows lines (document version 96). */
export const hasTextAlong=(profile:Pick<SketchDrawingProfile,'made'>):boolean=>!!profile.made?.some(m=>m.kind==='text'&&(m.along||m.letters));
/** Checks the makers of a sketch whose points and curves are checked already. */
export function checkMakers(value:unknown,points:Readonly<Record<string,unknown>>,curves:ReadonlySet<string>,isEdge:(v:unknown)=>boolean):value is DrawnMaker[]{
 if(!Array.isArray(value)||!value.length||value.length>256)return false;const ids=new Set<string>(),drawn=(id:unknown)=>typeof id==='string'&&Object.hasOwn(points,id);
 return value.every(m=>{
  if(!record(m)||typeof m.id!=='string'||!/^[0-9a-z]{6}$/.test(m.id)||ids.has(m.id)||typeof m.kind!=='string'||!Object.hasOwn(KEYS,m.kind)||!Object.keys(m).every(k=>k==='id'||k==='kind'||KEYS[m.kind as MakerKind].includes(k)))return false;
  // A pattern repeats what is there before it, never itself.
  const own=(id:string)=>MADE.exec(id)?.[1]===m.id,of=(list:unknown)=>Array.isArray(list)&&list.length>0&&list.length<=2048&&new Set(list).size===list.length&&list.every(id=>typeof id==='string'&&!own(id)&&(ids.has(id)||curves.has(id)));
  const fits=m.kind==='rows'?of(m.of)&&scalar(m.count)&&scalar(m.across)&&(m.rows===undefined)===(m.up===undefined)&&(m.rows===undefined||scalar(m.rows)&&scalar(m.up)):
   m.kind==='round'?of(m.of)&&drawn(m.middle)&&scalar(m.count)&&scalar(m.angle):
   m.kind==='curve'?Array.isArray(m.through)&&m.through.length>=(m.closed?3:2)&&m.through.length<=200&&new Set(m.through).size===m.through.length&&m.through.every(id=>drawn(id)&&!own(id as string))&&(m.closed===undefined||m.closed===true)&&(m.handles===undefined||Array.isArray(m.handles)&&m.handles.length===m.through.length&&m.handles.every(h=>h===null||near(h,4))):
   m.kind==='text'?drawn(m.at)&&typeof m.text==='string'&&!!m.text.trim()&&m.text.length<=200&&SKETCH_FONTS.includes(m.font as SketchFont)&&scalar(m.size)&&scalar(m.angle)&&record(m.drawn)&&Object.keys(m.drawn).length===3&&near(m.drawn.at,2)&&typeof m.drawn.size==='number'&&m.drawn.size>0&&m.drawn.size<=1e4&&typeof m.drawn.angle==='number'&&Number.isFinite(m.drawn.angle)&&(m.along===undefined?m.flip===undefined:of(m.along)&&m.letters!==undefined&&(m.flip===undefined||m.flip===true))&&(m.letters===undefined||lettersFit(m.letters,[...curves].filter(own).length)):
   Array.isArray(m.edges)&&m.edges.length>0&&m.edges.length<=256&&m.edges.some(Boolean)&&m.edges.every(e=>e===null||isEdge(e))&&(m.body===undefined?m.place===undefined&&m.was===undefined:
    typeof m.body==='string'&&/^[\w-]{1,128}$/.test(m.body)&&Array.isArray(m.place)&&m.place.length===12&&m.place.every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e9)&&typeof m.was==='string'&&/^[\w:.-]{1,128}$/.test(m.was));
  ids.add(m.id);return fits;
 });
}
