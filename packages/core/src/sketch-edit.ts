// SPDX-License-Identifier: BSD-3-Clause
/**
 * Drawing in a drawn sketch (sketch-drawing.ts): what the sketcher's tools do, without a view. A SketchDraft is a copy that
 * is changed in place; the caller solves its rules (dart_csp) and keeps or drops it. Every tool adds the rules that make its
 * shape stay what it is, so a rectangle stays one when a corner is dragged.
 */
import {t} from './i18n.js';
import {TAU,at,dist,meetings,nearestOn,shapeOf} from './sketch-curves.js';
import type {P,Shape} from './sketch-curves.js';
import {arrangeDrawing,drawnCircleOf,drawnCurvePoints,drawnRuleParts} from './sketch-drawing.js';
import type {DrawnCircle,DrawnCurve,DrawnRule,SketchDrawingProfile} from './sketch-drawing.js';
import {drawnRuleError} from './sketch-rules.js';
import type {DrawnValue} from './sketch-rules.js';
import {formatEdgeReference} from './exact-edge-references.js';
import type {ExactEdgeReference} from './exact-edge-references.js';
import {curveHandles,facePieces,letterPieces,letterPlaces,madeCurves,madeEdge,makerOf,makerPoints,patternSources,remakeDrawing,replaceMade,twoArcs} from './sketch-made.js';
import type {CurveHandles,DrawnMaker,LetterOutline,OtherBody,SketchFont} from './sketch-made.js';
import {featureValue,resolveSketchPath} from './features.js';
import type {FeatureScalar,SketchProfile} from './features.js';
import type {CadDocument} from './document.js';
import type {SketchPoint} from './sketch-outline.js';

type WithoutId<T>=T extends unknown?Omit<T,'id'>:never;
export type NewDrawnRule=WithoutId<DrawnRule>;
type Open=Exclude<DrawnCurve,DrawnCircle>;
const tidy=(v:number)=>Number(v.toFixed(9))+0;
/** Names are never used twice in a sketch, as faces are named after curves: chance, not a count. */
const fresh=(taken:(id:string)=>boolean):string=>{for(;;){const id=Math.random().toString(36).slice(2,8);if(id.length===6&&!taken(id))return id;}};
/** Sizes that belong together (every side of an offset) have names like `abc123x0`, `abc123x1`: shown and changed as one. */
export const drawnRuleGroup=(id:string):string=>/^([0-9a-z]{6})x\d+$/.exec(id)?.[1]??id;
export const emptyDrawing=(id:string):SketchDrawingProfile=>({kind:'drawing',id,points:{},curves:[]});

/** A sketch of its own to change. A copy is made for every movement of the pointer; this is several times faster than structuredClone. */
function copyOf(p:SketchDrawingProfile):SketchDrawingProfile{
 const points:SketchDrawingProfile['points']={};for(const id in p.points)points[id]=[p.points[id][0],p.points[id][1]];
 return {...p,points,curves:p.curves.map(c=>({...c})),...(p.rules?{rules:p.rules.map(r=>r.kind==='fix'?{...r,at:[r.at[0],r.at[1]]}:{...r})}:{}),...(p.areas?{areas:structuredClone(p.areas)}:{}),...(p.made?{made:structuredClone(p.made)}:{})};
}
export class SketchDraft {
 readonly points:Record<string,SketchPoint>;
 curves:DrawnCurve[];
 rules:DrawnRule[];
 areas:SketchDrawingProfile['areas'];
 /** What made some of the curves (sketch-made.ts). */
 made:DrawnMaker[];
 private readonly id:string;
 constructor(profile:SketchDrawingProfile){const p=copyOf(profile);this.id=p.id;this.points=p.points;this.curves=p.curves;this.rules=p.rules??[];this.areas=p.areas;this.made=p.made??[];}
 get profile():SketchDrawingProfile{return copyOf({kind:'drawing',id:this.id,points:this.points,curves:this.curves,...(this.rules.length?{rules:this.rules}:{}),...(this.areas?.length?{areas:this.areas}:{}),...(this.made.length?{made:this.made}:{})});}

 // ---- Parts ----
 /** Where each curve was found last; checked at every use, since the list changes. */
 private places=new Map<string,number>();
 curve(id:string):DrawnCurve{let c:DrawnCurve|undefined=this.curves[this.places.get(id)??-1];if(c?.id!==id){this.places=new Map(this.curves.map((c,i)=>[c.id,i]));c=this.curves[this.places.get(id)??-1];}if(!c)throw new Error(t('That line is no longer in the sketch.'));return c;}
 private open(id:string):Open{const c=this.curve(id);if(c.kind==='circle')throw new Error(t('Choose a line or an arc.'));return c;}
 /** The point at a place: one that is there already, or a new one. */
 point(place:P):string{
  for(const [id,p] of Object.entries(this.points))if(dist(p,place)<1e-6)return id;
  const id=fresh(id=>Object.hasOwn(this.points,id));this.points[id]=[tidy(place[0]),tidy(place[1])];return id;
 }
 private newCurve(){return fresh(id=>this.curves.some(c=>c.id===id));}
 line(from:string,to:string,construction=false):string{
  if(from===to)throw new Error(t('A line needs two different ends.'));
  const there=this.curves.find(c=>c.kind==='line'&&(c.from===from&&c.to===to||c.from===to&&c.to===from));if(there)return there.id;
  const id=this.newCurve();this.curves.push({id,kind:'line',from,to,...(construction?{construction:true as const}:{})});return id;
 }
 arc(from:string,to:string,bulge:number,construction=false):string{
  if(from===to)throw new Error(t('An arc needs two different ends.'));
  if(!Number.isFinite(bulge)||Math.abs(bulge)<1e-7)return this.line(from,to,construction);
  const id=this.newCurve();this.curves.push({id,kind:'arc',from,to,bulge,...(construction?{construction:true as const}:{})});return id;
 }
 circle(center:string,radius:number,construction=false):string{
  if(!(radius>=.005))throw new Error(t('That circle is too small.'));
  const id=this.newCurve();this.curves.push({id,kind:'circle',center,radius:tidy(radius),...(construction?{construction:true as const}:{})});return id;
 }
 /** Adds a rule unless the same is there. */
 rule(rule:NewDrawnRule,id=fresh(id=>this.rules.some(r=>drawnRuleGroup(r.id)===id))):string{
  const key=(r:NewDrawnRule)=>{const {id:_i,value:_v,at:_a,...rest}=r as Record<string,unknown>;const ab=[rest.a,rest.b].filter(Boolean).sort();return JSON.stringify([rest.kind,...ab,rest.point,rest.curve,rest.about]);};
  const there=this.rules.find(r=>key(r)===key(rule));
  if(there){if('value' in rule&&'value' in there)there.value=rule.value;return there.id;}
  this.rules.push({id,...rule} as DrawnRule);return id;
 }
 /** Changes a size, and the sizes that belong to it. */
 setValue(id:string,value:FeatureScalar):void{const group=drawnRuleGroup(id);for(const rule of this.rules)if(drawnRuleGroup(rule.id)===group&&'value' in rule)rule.value=value;}
 removeRule(id:string):void{const group=drawnRuleGroup(id);this.rules=this.rules.filter(r=>drawnRuleGroup(r.id)!==group);this.prune();}
 /** Takes away what nothing uses any more: rules about parts that are gone, then points without a curve or a use. */
 private prune():void{
  const curves=new Set(this.curves.map(c=>c.id));
  this.rules=this.rules.filter(rule=>{const {points,curves:about}=drawnRuleParts(rule);return points.every(id=>Object.hasOwn(this.points,id))&&about.every(id=>curves.has(id));});
  this.pruneMakers();const used=new Set([...this.curves.flatMap(drawnCurvePoints),...this.made.flatMap(makerPoints)]);
  // A corner that was rounded stays while sizes are measured to it: it lies on both lines.
  for(let again=true;again;){
   again=false;
   for(const id of Object.keys(this.points)){
    if(used.has(id))continue;
    const own=this.rules.filter(r=>drawnRuleParts(r).points.includes(id)),holds=own.filter(r=>r.kind==='on').length;
    if(holds>=2&&own.length>holds)continue;
    delete this.points[id];this.rules=this.rules.filter(r=>!own.includes(r));again=true;
   }
  }
 }
 remove(ids:readonly string[]):void{
  const gone=new Set(ids);
  // A curve goes on without one of its points.
  for(const m of this.made)if(m.kind==='curve'&&!madeCurves(this,m.id).some(c=>gone.has(c.id))){const left=m.through.filter(id=>!gone.has(id));if(left.length<m.through.length&&left.length>=(m.closed?3:2)){m.handles=m.handles?.filter((_,i)=>!gone.has(m.through[i]));m.through=left;}}
  // What a maker made goes as a whole; without a point it hangs on, only its lines are left.
  for(const maker of this.made)if(madeCurves(this,maker.id).some(c=>gone.has(c.id))){
   if(maker.kind==='face'){for(const c of madeCurves(this,maker.id))if(gone.has(c.id))maker.edges[madeEdge(c.id)]=null;for(const c of madeCurves(this,maker.id))if(!maker.edges[madeEdge(c.id)])gone.add(c.id);continue;}
   for(const c of madeCurves(this,maker.id))gone.add(c.id);if(maker.kind==='curve'||maker.kind==='text')for(const id of makerPoints(maker))if(!this.curves.some(c=>makerOf(this,c.id)!==maker&&drawnCurvePoints(c).includes(id)))this.rules=this.rules.filter(r=>!(r.kind==='fix'&&r.point===id));}
  // A point takes the lines that end in it with it.
  this.curves=this.curves.filter(c=>!gone.has(c.id)&&!drawnCurvePoints(c).some(id=>gone.has(id)));
  this.rules=this.rules.filter(r=>!gone.has(r.id));this.prune();
 }
 /** Two points become one. */
 merge(keep:string,gone:string):void{
  if(keep===gone)return;if(makerOf(this,gone)){if(makerOf(this,keep))return;[keep,gone]=[gone,keep];}const to=(id:string)=>id===gone?keep:id;
  this.curves=this.curves.map((c):DrawnCurve=>c.kind==='circle'?{...c,center:to(c.center)}:{...c,from:to(c.from),to:to(c.to)}).filter(c=>c.kind==='circle'||c.from!==c.to);
  this.rules=this.rules.map(rule=>{const r={...rule} as Record<string,unknown>;if(drawnRuleParts(rule).points.length)for(const key of ['a','b','point'])if(r[key]===gone)r[key]=keep;return r as unknown as DrawnRule;})
   .filter(r=>!('a' in r&&r.a===r.b));
  // A point that is an end of the curve lies on it anyway.
  this.rules=this.rules.filter(r=>!((r.kind==='on'||r.kind==='midpoint'||r.kind==='line-distance')&&drawnCurvePoints(this.curves.find(c=>c.id===r.curve)??{id:'',kind:'line',from:'',to:''}).includes(r.point)));
  for(const maker of this.made){if(maker.kind==='curve')maker.through=maker.through.map(to);else if(maker.kind==='text')maker.at=to(maker.at);else if(maker.kind==='round')maker.middle=to(maker.middle);}
  this.made=this.made.filter(m=>m.kind!=='curve'||new Set(m.through).size===m.through.length);
  delete this.points[gone];this.prune();
 }
 setConstruction(ids:readonly string[],on:boolean):void{for(const c of this.curves)if(ids.includes(c.id)){if(on)c.construction=true;else delete c.construction;}}

 // ---- What makers make (sketch-made.ts) ----
 maker(id:string):DrawnMaker|undefined{return makerOf(this,id)??this.made.find(m=>m.id===id);}
 private newMaker(){return fresh(id=>this.made.some(m=>m.id===id)||this.curves.some(c=>c.id.startsWith(id)));}
 /** Works out again what is made of what has changed. */
 remake(value:DrawnValue):void{this.take(remakeDrawing(this.profile,value));}
 private take(p:SketchDrawingProfile):void{for(const id of Object.keys(this.points))delete this.points[id];Object.assign(this.points,p.points);this.curves=p.curves;this.rules=p.rules??[];this.areas=p.areas;this.made=p.made??[];}
 private pruneMakers():void{
  const curves=new Set(this.curves.map(c=>c.id)),gone:string[]=[];
  // Text goes straight when its lines are gone (sketch-made.ts).
  for(const m of this.made)if(m.kind==='text'&&m.along){m.along=m.along.filter(id=>curves.has(id)||this.made.some(k=>k.id===id));if(!m.along.length){delete m.along;delete m.flip;}}
  this.made=this.made.filter(m=>{
   if(!curves.size||!this.curves.some(c=>makerOf({made:[m]},c.id))&&!((m.kind==='rows'||m.kind==='round')&&m.of.some(id=>curves.has(id)||this.made.some(k=>k.id===id))))return false;
   if(m.kind==='rows'||m.kind==='round'){m.of=m.of.filter(id=>curves.has(id)||this.made.some(k=>k.id===id&&!gone.includes(id)));if(!m.of.length){gone.push(m.id);return false;}}
   return makerPoints(m).every(id=>Object.hasOwn(this.points,id));
  });
 }
 /** The lines stay, what made them goes: from now on they are lines like others. */
 release(id:string):void{
  const maker=this.maker(id);if(!maker)return;
  // What repeats it repeats its lines from now on.
  for(const m of this.made)if((m.kind==='rows'||m.kind==='round')&&m.of.includes(maker.id))m.of=m.of.flatMap(k=>k===maker.id?madeCurves(this,k).map(c=>c.id):[k]);else if(m.kind==='text'&&m.along?.includes(maker.id))m.along=m.along.flatMap(k=>k===maker.id?madeCurves(this,k).map(c=>c.id):[k]);
  this.made=this.made.filter(m=>m!==maker);
 }
 /** Curves chosen for a maker: a maker of which all is chosen by its name, so that it may change later. */
 private sourcesOf(ids:readonly string[]):string[]{
  const names=new Set<string>();for(const id of ids){const m=makerOf(this,id);names.add(m&&madeCurves(this,m.id).every(c=>ids.includes(c.id))?m.id:id);}
  const order=[...this.curves.map(c=>c.id),...this.made.map(m=>m.id)];return [...names].sort((a,b)=>order.indexOf(a)-order.indexOf(b));
 }
 /** Copies in rows, or round a point: `count` with the original. They follow it, and the count can be changed. */
 repeat(ids:readonly string[],how:{kind:'rows';count:FeatureScalar;across:FeatureScalar;rows?:FeatureScalar;up?:FeatureScalar}|{kind:'round';middle:string;count:FeatureScalar;angle:FeatureScalar},value:DrawnValue):string{
  const of=this.sourcesOf(ids);if(!of.length)throw new Error(t('Choose lines first.'));const id=this.newMaker();this.made.push({id,...how,of} as DrawnMaker);this.remake(value);return id;
 }
 /** A smooth curve through points of the sketch, with handles that can be pulled. */
 curveThrough(points:readonly string[],value:DrawnValue,closed=false,handles?:(CurveHandles|null)[],construction=false):string{
  if(points.length<(closed?3:2)||new Set(points).size!==points.length)throw new Error(t('A curve needs more points.'));
  const id=this.newMaker();this.made.push({id,kind:'curve',through:[...points],...(closed?{closed:true as const}:{}),...(handles?{handles}:{})});this.remake(value);if(construction)this.setConstruction(madeCurves(this,id).map(c=>c.id),true);return id;
 }
 /** The handles of a curve as they are, also those that follow by themselves. */
 handles(id:string):CurveHandles[]{const m=this.maker(id);return m?.kind==='curve'?curveHandles(m.through.map(p=>this.points[p]),m.handles,!!m.closed):[];}
 /** Pulls one handle of a curve. The other one of that point turns along, unless `alone`: then the curve has a corner there. */
 setHandle(id:string,index:number,end:0|1,to:P|undefined,value:DrawnValue,alone=false):void{
  const m=this.maker(id);if(m?.kind!=='curve'||!m.through[index])return;const now=this.handles(id),list=(m.handles??m.through.map(()=>null)).slice();
  if(!to){list[index]=null;m.handles=list.some(Boolean)?list:undefined;if(!m.handles)delete m.handles;this.remake(value);return;}
  const h=[...now[index]] as CurveHandles,o=end?0:2,l=Math.hypot(to[0],to[1]),before=Math.atan2(h[2*end+1],h[2*end]),other=Math.atan2(h[o+1],h[o]),straight=Math.abs(Math.cos(before-other)+1)<1e-6;
  h[2*end]=tidy(to[0]);h[2*end+1]=tidy(to[1]);const k=Math.hypot(h[o],h[o+1]);if(!alone&&straight&&l>1e-9){h[o]=tidy(-to[0]/l*k);h[o+1]=tidy(-to[1]/l*k);}
  list[index]=h;m.handles=list;this.remake(value);
 }
 /** Text with its lower left corner at a point. `letters`: its outlines at size 1. */
 text(at:string,{along,flip,...given}:{text:string;font:SketchFont;size:FeatureScalar;angle:FeatureScalar;/** Lines it follows from the point on, and whether the other way. */along?:readonly string[];flip?:boolean},letters:readonly (readonly LetterOutline[])[],value:DrawnValue,id=this.newMaker()):string{
  const place={at:[...this.points[at]] as SketchPoint,size:value(given.size),angle:value(given.angle,'deg')},pieces=letterPieces(id,letters,place);if(!pieces.curves.length)throw new Error(t('Enter text containing visible characters'));
  const helper=madeCurves(this,id)[0]?.construction,maker:DrawnMaker={id,kind:'text',at,...given,drawn:place,...(along?.length?{along:[...along],...(flip?{flip:true as const}:{}),letters:letterPlaces(letters,place)}:{})},there=this.made.findIndex(m=>m.id===id);if(there<0)this.made.push(maker);else this.made[there]=maker;
  // It is worked out after the lines it follows, and what repeats it after it.
  if(there>=0&&along?.some(k=>this.made.findIndex(m=>m.id===k)>there)){const later=new Set([id]);for(let n=0;n<later.size;){n=later.size;for(const m of this.made)if((m.kind==='rows'||m.kind==='round')&&m.of.some(k=>later.has(k)||later.has(makerOf(this,k)?.id??'')))later.add(m.id);}this.made=[...this.made.filter(m=>!later.has(m.id)),...this.made.filter(m=>later.has(m.id))];}
  if(helper)for(const c of pieces.curves)c.construction=true;
  const p=this.profile;replaceMade(p,id,pieces);this.take(p);this.remake(value);return id;
 }
 /** The line that text at this place follows: the one it lies on or, at an end, the only one that ends there. */
 lineAt(place:{point?:string;on?:readonly string[];middle?:string}):string[]|undefined{
  const ids=place.point?this.at(place.point).map(c=>c.id):place.middle?[place.middle]:place.on??[],lines=[...new Set(ids.flatMap(id=>{const m=makerOf(this,id);return !this.curves.some(c=>c.id===id)||m?.kind==='text'?[]:m?.kind==='curve'?[m.id]:[id];}))];
  return lines.length===1?lines:undefined;
 }
 /** Edges of the face as lines that follow the body. `lines` gives the curves of an edge; returned: the curves of each added edge. */
 useFaceEdges(add:readonly ExactEdgeReference[],lines:(edge:ExactEdgeReference)=>Pick<SketchDrawingProfile,'points'|'curves'>|undefined,/** They are edges of another body. */of?:OtherBody):string[][]{
  const key=(e:ExactEdgeReference)=>formatEdgeReference(e);let maker=this.made.find((m):m is DrawnMaker&{kind:'face'}=>m.kind==='face'&&m.body===of?.body&&m.edges.every(e=>!e||!!lines(e)));
  if(!maker){maker={id:this.newMaker(),kind:'face',edges:[]};this.made.push(maker);}
  // All its edges are read again now: from where the body lies now.
  if(of)Object.assign(maker,{body:of.body,place:[...of.place],was:of.was});
  const at=add.map(edge=>{const there=maker.edges.findIndex(e=>e&&key(e)===key(edge));return there>=0?there:maker.edges.push(edge)-1;}),helpers=new Set(this.curves.filter(c=>c.construction).map(c=>c.id));
  const p=this.profile,pieces=facePieces(maker.id,maker.edges.map(e=>e?lines(e):undefined));for(const c of pieces.curves)if(helpers.has(c.id))c.construction=true;replaceMade(p,maker.id,pieces);this.take(p);
  return at.map(i=>madeCurves(this,maker.id).filter(c=>madeEdge(c.id)===i).map(c=>c.id));
 }
 /** One more point on a curve with handles, where it is met; its shape stays nearly the same. */
 addThrough(id:string,place:P,value:DrawnValue):string|undefined{
  const m=this.maker(id);if(m?.kind!=='curve')return undefined;const own=madeCurves(this,m.id),near=own.map((c,i)=>({i,n:nearestOn(shapeOf(this,c)??{type:'line',a:[1e9,0],b:[1e9,1]},place),s:shapeOf(this,c)})).filter(e=>e.s).sort((a,b)=>a.n.d-b.n.d)[0];if(!near?.s)return undefined;
  const span=Math.floor(near.i/(own.length/(m.closed?m.through.length:m.through.length-1))),p=this.point(at(near.s,near.n.u));if(m.through.includes(p))return undefined;
  m.through.splice(span+1,0,p);m.handles?.splice(span+1,0,null);this.remake(value);return p;
 }
 /** Changes how a pattern repeats. */
 setRepeat(id:string,change:{count?:FeatureScalar;across?:FeatureScalar;rows?:FeatureScalar;up?:FeatureScalar;angle?:FeatureScalar},value:DrawnValue):void{const m=this.maker(id);if(m?.kind!=='rows'&&m?.kind!=='round')return;Object.assign(m,change);this.remake(value);}

 // ---- Shapes ----
 /** From corner to corner. */
 rectangle(a:P,b:P):{curves:string[];corners:string[]}{
  if(Math.abs(a[0]-b[0])<.005||Math.abs(a[1]-b[1])<.005)throw new Error(t('That rectangle is too small.'));
  const corners=([[a[0],a[1]],[b[0],a[1]],[b[0],b[1]],[a[0],b[1]]] as SketchPoint[]).map(p=>this.point(p)),curves=corners.map((p,i)=>this.line(p,corners[(i+1)%4]));
  corners.forEach((p,i)=>this.rule({kind:i%2?'vertical':'horizontal',a:p,b:corners[(i+1)%4]}));
  return {curves,corners};
 }
 /** From the middle to a corner; the middle stays the middle. */
 centredRectangle(m:P,corner:P):{curves:string[];corners:string[];middle:string}{
  const made=this.rectangle([2*m[0]-corner[0],2*m[1]-corner[1]],corner),middle=this.point(m);
  this.rule({kind:'midpoint',point:middle,curve:this.line(made.corners[0],made.corners[2],true)});return {...made,middle};
 }
 /** A regular polygon with a corner at `corner`, on a helper circle. */
 polygon(m:P,corner:P,sides:number):{curves:string[];corners:string[];circle:string}{
  if(!Number.isInteger(sides)||sides<3||sides>64)throw new Error(t('A polygon has from 3 to 64 sides.'));
  const r=dist(m,corner),start=Math.atan2(corner[1]-m[1],corner[0]-m[0]),circle=this.circle(this.point(m),r,true);
  const corners=Array.from({length:sides},(_,i)=>this.point(i?[m[0]+r*Math.cos(start+i*TAU/sides),m[1]+r*Math.sin(start+i*TAU/sides)]:corner)),curves=corners.map((p,i)=>this.line(p,corners[(i+1)%sides]));
  corners.forEach(point=>this.rule({kind:'on',point,curve:circle}));curves.slice(1).forEach(b=>this.rule({kind:'equal',a:curves[0],b}));
  return {curves,corners,circle};
 }
 star(m:P,corner:P,tips:number,inner=.45):{curves:string[]}{
  if(!Number.isInteger(tips)||tips<3||tips>32)throw new Error(t('A star has from 3 to 32 tips.'));
  const r=dist(m,corner),start=Math.atan2(corner[1]-m[1],corner[0]-m[0]),middle=this.point(m),circles=[this.circle(middle,r,true),this.circle(middle,r*inner,true)];
  const corners=Array.from({length:2*tips},(_,i)=>this.point(i?[m[0]+r*(i%2?inner:1)*Math.cos(start+i*Math.PI/tips),m[1]+r*(i%2?inner:1)*Math.sin(start+i*Math.PI/tips)]:corner)),curves=corners.map((p,i)=>this.line(p,corners[(i+1)%corners.length]));
  corners.forEach((point,i)=>this.rule({kind:'on',point,curve:circles[i%2]}));curves.slice(1).forEach(b=>this.rule({kind:'equal',a:curves[0],b}));
  return {curves};
 }
 /** Two half circles of radius `r` round `a` and `b`, joined by lines. */
 slot(a:P,b:P,r:number):{curves:string[];centerline:string}{
  const l=dist(a,b);if(l<.01||!(r>=.005))throw new Error(t('That slot is too small.'));
  const x=-(b[1]-a[1])/l*r,y=(b[0]-a[0])/l*r,[p,q,s,u]=([[a[0]-x,a[1]-y],[b[0]-x,b[1]-y],[b[0]+x,b[1]+y],[a[0]+x,a[1]+y]] as SketchPoint[]).map(v=>this.point(v));
  const curves=[this.line(p,q),this.arc(q,s,1),this.line(s,u),this.arc(u,p,1)];
  curves.forEach((c,i)=>this.rule({kind:'tangent',a:c,b:curves[(i+1)%4]}));this.rule({kind:'equal',a:curves[1],b:curves[3]});
  // Helper lines across the ends keep them half circles, and carry the middles that sizes are measured from.
  const m=this.point(a),n=this.point(b);this.rule({kind:'midpoint',point:m,curve:this.line(u,p,true)});this.rule({kind:'midpoint',point:n,curve:this.line(q,s,true)});const centerline=this.line(m,n,true);
  return {curves,centerline};
 }
 /** A slot symmetric about `middle`, with one arc centre at `end`. */
 centredSlot(m:P,end:P,r:number):{curves:string[];centerline:string;middle:string}{
  const a:P=[2*m[0]-end[0],2*m[1]-end[1]],made=this.slot(a,end,r),middle=this.point(m);
  this.rule({kind:'midpoint',point:middle,curve:made.centerline});
  return {...made,middle};
 }
 /** A smooth curve through points, made of arcs that run into each other. */
 smooth(through:readonly P[],closed=false,ways?:readonly SketchPoint[]):{curves:string[]}{
  const pts=through.filter((p,i)=>!i||dist(p,through[i-1])>.005);if(closed&&pts.length>2&&dist(pts[0],pts[pts.length-1])<=.005)pts.pop();
  if(pts.length<(closed?3:2))throw new Error(t('A curve needs more points.'));
  const n=pts.length,get=(i:number)=>closed?pts[(i+n)%n]:pts[Math.max(0,Math.min(n-1,i))];
  const unit=(v:P):SketchPoint=>{const l=Math.hypot(v[0],v[1])||1;return [v[0]/l,v[1]/l];};
  // At each point the way of the circle through it and its neighbours; at an open end, that circle carried on.
  const turn=(a:P,b:P,c:P):SketchPoint=>{const d1=dist(a,b)||1,d2=dist(b,c)||1;return unit([(b[0]-a[0])/d1*d2+(c[0]-b[0])/d2*d1,(b[1]-a[1])/d1*d2+(c[1]-b[1])/d2*d1]);};
  const way=ways?[...ways]:pts.map((p,i)=>closed||i&&i<n-1?turn(get(i-1),p,get(i+1)):[0,0] as SketchPoint);
  const mirrored=(d:P,v:P):SketchPoint=>{const [x,y]=unit(d),k=2*(v[0]*x+v[1]*y);return [k*x-v[0],k*y-v[1]];};
  if(!closed&&!ways){const s:P=[pts[1][0]-pts[0][0],pts[1][1]-pts[0][1]],e:P=[pts[n-1][0]-pts[n-2][0],pts[n-1][1]-pts[n-2][1]];way[0]=n===2?unit(s):mirrored(s,way[1]);way[n-1]=n===2?unit(e):mirrored(e,way[n-2]);}
  const ids=pts.map(p=>this.point(p)),curves:string[]=[];
  for(let i=0;i<(closed?n:n-1);i++){
   const {middle:m,bulges}=twoArcs(pts[i],pts[(i+1)%n],way[i],way[(i+1)%n]),middle=this.point(m);
   if(middle===ids[i]||middle===ids[(i+1)%n]){curves.push(this.line(ids[i],ids[(i+1)%n]));continue;}
   curves.push(this.arc(ids[i],middle,bulges[0]),this.arc(middle,ids[(i+1)%n],bulges[1]));
  }
  for(let i=0;i<curves.length-(closed?0:1);i++){const a=curves[i],b=curves[(i+1)%curves.length];if(this.curve(a).kind!=='line'||this.curve(b).kind!=='line')this.rule({kind:'tangent',a,b});}
  return {curves};
 }
 /** An ellipse from its middle, one tip and its other half axis, made of arcs that run into each other. */
 ellipse(m:P,tip:P,other:number):{curves:string[]}{
  const a=dist(m,tip);if(!(a>=.005)||!(other>=.005))throw new Error(t('That ellipse is too small.'));
  if(Math.abs(a-other)<1e-9)return {curves:[this.circle(this.point(m),a)]};
  const c=(tip[0]-m[0])/a,s=(tip[1]-m[1])/a,n=16,turned=(x:number,y:number):SketchPoint=>[x*c-y*s,x*s+y*c],angles=Array.from({length:n},(_,i)=>i*TAU/n);
  return this.smooth(angles.map(w=>{const p=turned(a*Math.cos(w),other*Math.sin(w));return [m[0]+p[0],m[1]+p[1]] as SketchPoint;}),true,angles.map(w=>{const x=-a*Math.sin(w),y=other*Math.cos(w),l=Math.hypot(x,y);return turned(x/l,y/l);}));
 }

 // ---- Changing what is drawn ----
 /** The curves that end in a point. */
 at(point:string):Open[]{return this.curves.filter((c):c is Open=>c.kind!=='circle'&&!c.construction&&(c.from===point||c.to===point));}
 /** Moves one end of a curve along the curve to a new place on it. */
 private endAt(c:Open,end:'from'|'to',id:string):void{
  if(c.kind==='arc'){const s=shapeOf(this,c);if(s?.type==='arc'){const u=nearestOn(s,this.points[id]).u;c.bulge=Math.tan(s.sweep*(end==='to'?u:1-u)/4);}}
  c[end]=id;
 }
 private corner(point:string):[Open,Open]{for(const c of this.at(point))this.release(c.id);const two=this.at(point);if(two.length!==2)throw new Error(t('Choose a corner where two lines meet.'));return [two[0],two[1]];}
 private keepsCorner(point:string,a:string,b:string):void{this.rule({kind:'on',point,curve:a});this.rule({kind:'on',point,curve:b});}
 /** Rounds a corner between lines and arcs. */
 fillet(point:string,radius:number,value:FeatureScalar=radius,rule?:string):string{
  const [a,b]=this.corner(point),p=this.points[point],shapes=[a,b].map(c=>shapeOf(this,c)!);
  const beside=(s:Shape):Shape[]=>s.type==='line'?[1,-1].map(k=>{const l=dist(s.a,s.b),x=-(s.b[1]-s.a[1])/l*radius*k,y=(s.b[0]-s.a[0])/l*radius*k;return {type:'line',a:[s.a[0]+x,s.a[1]+y],b:[s.b[0]+x,s.b[1]+y]};}):[s.radius+radius,Math.abs(s.radius-radius)].filter(r=>r>1e-6).map(r=>({...s,radius:r}));
  let best:{c:SketchPoint;touch:SketchPoint[];d:number}|undefined;
  for(const s of beside(shapes[0]))for(const q of beside(shapes[1]))for(const c of meetings(s,q)){
   const touch=shapes.map(shape=>{const n=nearestOn(shape,c);return Math.abs(n.d-radius)<1e-6&&n.u>1e-9&&n.u<1-1e-9?at(shape,n.u):undefined;});
   if(touch[0]&&touch[1]&&(!best||dist(c,p)<best.d))best={c,touch:touch as SketchPoint[],d:dist(c,p)};
  }
  if(!best)throw new Error(t`A radius of ${radius} mm does not fit in this corner.`);
  const [q,s]=best.touch.map(v=>this.point(v)),angle=Math.atan2(best.touch[0][1]-best.c[1],best.touch[0][0]-best.c[0]);
  let sweep=Math.atan2(best.touch[1][1]-best.c[1],best.touch[1][0]-best.c[0])-angle;if(sweep>Math.PI)sweep-=TAU;if(sweep<-Math.PI)sweep+=TAU;
  this.endAt(a,a.from===point?'from':'to',q);this.endAt(b,b.from===point?'from':'to',s);
  const arc=this.arc(q,s,Math.tan(sweep/4));this.keepsCorner(point,a.id,b.id);this.rule({kind:'tangent',a:a.id,b:arc});this.rule({kind:'tangent',a:b.id,b:arc});this.rule({kind:'radius',curve:arc,value},rule);this.prune();return arc;
 }
 /** Several corners with one radius that is changed as one. */
 fillets(points:readonly string[],radius:number,value:FeatureScalar=radius):string[]{const group=fresh(id=>this.rules.some(r=>drawnRuleGroup(r.id)===id));return points.map((p,i)=>this.fillet(p,radius,value,`${group}x${i}`));}
 /** Cuts a corner off, `size` along both sides. */
 chamfer(point:string,size:number,value:FeatureScalar=size):string{
  const [a,b]=this.corner(point),p=this.points[point];
  const ends=[a,b].map(c=>{const s=shapeOf(this,c)!;if(s.type!=='line')throw new Error(t('A bevel goes between two straight lines.'));if(dist(s.a,s.b)<=size+1e-6)throw new Error(t`A bevel of ${size} mm does not fit in this corner.`);const far=c.from===point?s.b:s.a,l=dist(p,far);return this.point([p[0]+(far[0]-p[0])*size/l,p[1]+(far[1]-p[1])*size/l]);});
  this.endAt(a,a.from===point?'from':'to',ends[0]);this.endAt(b,b.from===point?'from':'to',ends[1]);
  const cut=this.line(ends[0],ends[1]),group=fresh(id=>this.rules.some(r=>drawnRuleGroup(r.id)===id));this.keepsCorner(point,a.id,b.id);
  ends.forEach((end,i)=>this.rule({kind:'distance',a:point,b:end,value},`${group}x${i}`));return cut;
 }
 /** Where other curves cut this one (0 to 1 along it), its ends left out. */
 private cutsOf(id:string,others:readonly DrawnCurve[]):{u:number;by:DrawnCurve}[]{
  const shape=shapeOf(this,this.curve(id));if(!shape)return [];const full=shape.type==='arc'&&shape.full,found:{u:number;by:DrawnCurve}[]=[];
  for(const by of others){
   if(by.id===id)continue;const other=shapeOf(this,by);if(!other)continue;
   const places=meetings(shape,other).filter(p=>nearestOn(other,p).d<1e-5);if(other.type==='line'||!other.full)places.push(at(other,0),at(other,1));
   for(const p of places){const n=nearestOn(shape,p);if(n.d<1e-5&&(full||n.u>1e-6&&n.u<1-1e-6)&&!found.some(f=>Math.abs(f.u-n.u)<1e-6))found.push({u:n.u,by});}
  }
  return found.sort((a,b)=>a.u-b.u);
 }
 /** Which stretch of a curve `trim` would take away at a place (0 to 1 along it; the end may pass 1 on a circle). */
 trimSpan(id:string,place:P,extra:readonly DrawnCurve[]=[]):{from:number;to:number}|undefined{
  const curve=this.curve(id),shape=shapeOf(this,curve);if(!shape)return undefined;
  const cuts=this.cutsOf(id,[...this.curves.filter(c=>!c.construction),...extra]).map(c=>c.u),u=nearestOn(shape,place).u;
  if(curve.kind==='circle'){if(cuts.length<2)return {from:0,to:1};const next=cuts.find(c=>c>u)??cuts[0]+1,before=[...cuts].reverse().find(c=>c<=u)??cuts[cuts.length-1]-1;return {from:before<0?before+1:before,to:before<0?next+1:next};}
  return {from:[...cuts].reverse().find(c=>c<=u)??0,to:cuts.find(c=>c>u)??1};
 }
 /** Takes away the stretch of a curve between the curves that cut it. */
 trim(id:string,place:P,extra:readonly DrawnCurve[]=[]):void{
  this.release(id);
  const curve=this.curve(id),shape=shapeOf(this,curve),span=this.trimSpan(id,place,extra);if(!shape||!span||span.from<=0&&span.to>=1){this.remove([id]);return;}
  const cuts=this.cutsOf(id,this.curves.filter(c=>!c.construction)),byAt=(u:number)=>cuts.find(c=>Math.abs(c.u-u%1)<1e-6)?.by;
  const ends=(u:number)=>{const p=this.point(at(shape,u%1)),by=byAt(u);if(by&&!drawnCurvePoints(by).includes(p))this.rule({kind:'on',point:p,curve:by.id});return p;};
  if(curve.kind==='circle'){
   const from=ends(span.to),to=ends(span.from),bulge=Math.tan(TAU*(1-(span.to-span.from))/4);
   this.curves=this.curves.map(c=>c.id===id?{id,kind:'arc',from,to,bulge,...(c.construction?{construction:true as const}:{})}:c);this.prune();return;
  }
  const {from,to}=curve,sweep=shape.type==='arc'?shape.sweep:0,flat=this.rules.filter(r=>(r.kind==='horizontal'||r.kind==='vertical')&&[r.a,r.b].includes(from)&&[r.a,r.b].includes(to)).map(r=>r.kind as 'horizontal'|'vertical');
  const lies=(a:string,b:string)=>{for(const kind of flat)this.rule({kind,a,b});};
  this.rules=this.rules.filter(r=>!((r.kind==='horizontal'||r.kind==='vertical'||r.kind==='distance')&&[r.a,r.b].includes(from)&&[r.a,r.b].includes(to)));
  if(span.from<=0){const p=ends(span.to);curve.from=p;if(curve.kind==='arc')curve.bulge=Math.tan(sweep*(1-span.to)/4);lies(p,to);}
  else{
   const p=ends(span.from);curve.to=p;if(curve.kind==='arc')curve.bulge=Math.tan(sweep*span.from/4);lies(from,p);
   if(span.to<1){const q=ends(span.to);if(curve.kind==='arc'){const rest=this.arc(q,to,Math.tan(sweep*(1-span.to)/4));this.rule({kind:'concentric',a:id,b:rest});this.rule({kind:'equal',a:id,b:rest});}else{const rest=this.line(q,to);if(flat.length)lies(q,to);this.rule({kind:'collinear',a:id,b:rest});}}
  }
  this.prune();
 }
 /** Puts a point on a curve, which becomes two. */
 split(id:string,place:P):string{
  this.release(id);
  const curve=this.open(id),shape=shapeOf(this,curve)!,u=nearestOn(shape,place).u;if(u<1e-6||u>1-1e-6)throw new Error(t('Choose a place between the ends of the line.'));
  const middle=this.point(at(shape,u)),{to}=curve;curve.to=middle;
  if(curve.kind==='arc'&&shape.type==='arc'){curve.bulge=Math.tan(shape.sweep*u/4);this.arc(middle,to,Math.tan(shape.sweep*(1-u)/4),curve.construction);}
  else this.line(middle,to,curve.construction);
  this.rules=this.rules.filter(r=>drawnRuleError(this.profile,r,v=>typeof v==='number'?v:NaN)<1e-5||'value' in r&&typeof r.value==='string');this.prune();return middle;
 }
 /** The curves that hang together with one, in the order they are walked. */
 chain(id:string):string[]{
  const first=this.curve(id);if(first.kind==='circle')return [id];
  const found=[id],grow=(end:string,put:(c:string)=>void)=>{for(let p=end;;){const next=this.at(p).filter(c=>!found.includes(c.id));if(this.at(p).length!==2||next.length!==1)return;put(next[0].id);p=next[0].from===p?next[0].to:next[0].from;}};
  grow(first.to,c=>found.push(c));grow(first.from,c=>found.unshift(c));return found;
 }
 /** A chain of curves again, `distance` beside it: to the left of its way when positive. */
 offset(chain:readonly string[],distance:number,value:FeatureScalar=Math.abs(distance)):string[]{
  const group=fresh(id=>this.rules.some(r=>drawnRuleGroup(r.id)===id)),first=this.curve(chain[0]);
  if(first.kind==='circle'){const r=first.radius-distance;if(r<.005)throw new Error(t('This offset leaves nothing. Try a smaller distance.'));const made=this.circle(first.center,r);this.sized(first,r,value,group,distance);return [made];}
  const curves=chain.map(id=>this.open(id)),n=curves.length,shared=(a:Open,b:Open)=>[a.from,a.to].find(p=>p===b.from||p===b.to);
  // The way through the chain: whether each curve is walked from its first point.
  const start=n===1?curves[0].from:(()=>{const p=shared(curves[0],curves[1])!;return n===2&&[curves[1].from,curves[1].to].includes(curves[0].from)&&[curves[1].from,curves[1].to].includes(curves[0].to)?curves[0].from:curves[0].from===p?curves[0].to:curves[0].from;})();
  const walk:{c:Open;on:boolean;a:string;b:string}[]=[];let now=start;for(const c of curves){const on=c.from===now,next=on?c.to:c.from;walk.push({c,on,a:now,b:next});now=next;}
  const closed=now===start&&n>1;
  const moved=walk.map(({c,on,a,b}):Shape=>{
   const p=this.points[a],q=this.points[b],s=shapeOf(this,c)!;
   if(s.type==='line'){const l=dist(p,q),x=-(q[1]-p[1])/l*distance,y=(q[0]-p[0])/l*distance;return {type:'line',a:[p[0]+x,p[1]+y],b:[q[0]+x,q[1]+y]};}
   const sweep=on?s.sweep:-s.sweep,radius=s.radius-distance*Math.sign(sweep);if(radius<.005)throw new Error(t('This offset leaves nothing. Try a smaller distance.'));
   return {type:'arc',center:s.center,radius,start:on?s.start:s.start+s.sweep,sweep,full:false};
  });
  const joint=(i:number,j:number):SketchPoint=>{
   const a=moved[i],b=moved[j],e=at(a,1),f=at(b,0);if(dist(e,f)<1e-6)return e;
   const full=(s:Shape):Shape=>s.type==='arc'?{...s,full:true}:s,found=meetings(full(a),full(b)).sort((p,q)=>dist(p,e)+dist(p,f)-dist(q,e)-dist(q,f))[0];
   if(!found||dist(found,e)>40*Math.abs(distance))throw new Error(t('These lines cannot be offset that far.'));return found;
  };
  const places:SketchPoint[]=[];for(let i=0;i<=n;i++)places.push(i===0?closed?joint(n-1,0):at(moved[0],0):i===n?closed?places[0]:at(moved[n-1],1):joint(i-1,i));
  // A side that turned round has been eaten up.
  moved.forEach((s,i)=>{const p=places[i],q=places[i+1];if(s.type==='line'?(q[0]-p[0])*(s.b[0]-s.a[0])+(q[1]-p[1])*(s.b[1]-s.a[1])<=1e-9:dist(p,q)<1e-6)throw new Error(t('This offset leaves nothing. Try a smaller distance.'));});
  const ids=places.map((p,i)=>i===n&&closed?'':this.point(p));if(closed)ids[n]=ids[0];
  return moved.map((s,i)=>{
   const original=walk[i].c;
   if(s.type==='line'){const id=this.line(ids[i],ids[i+1]);this.rule({kind:'parallel',a:original.id,b:id});this.rule({kind:'line-distance',point:ids[i],curve:original.id,value},`${group}x${i}`);return id;}
   const turn=(p:P)=>Math.atan2(p[1]-s.center[1],p[0]-s.center[0]);let sweep=turn(places[i+1])-turn(places[i]);while(sweep*Math.sign(s.sweep)<=0)sweep+=TAU*Math.sign(s.sweep);while(Math.abs(sweep)>TAU)sweep-=TAU*Math.sign(sweep);
   const id=this.arc(ids[i],ids[i+1],Math.tan(sweep/4));this.rule({kind:'concentric',a:original.id,b:id});return id;
  });
 }
 private sized(first:DrawnCircle,r:number,value:FeatureScalar,group:string,distance:number):void{
  // Between two circles round one middle there is no size of their distance: the new one gets its own diameter.
  void first;void value;void distance;const made=this.curves[this.curves.length-1];this.rule({kind:'diameter',curve:made.id,value:tidy(2*r)},group);
 }
 /** Copies of curves with their points moved by `place`; rules among them are copied too when `rules`. */
 copy(ids:readonly string[],place:(p:P)=>SketchPoint,options:{turned?:boolean;scale?:number;rules?:boolean}={}):{curves:Map<string,string>;points:Map<string,string>}{
  const points=new Map<string,string>(),curves=new Map<string,string>(),put=(id:string)=>{if(!points.has(id))points.set(id,this.point(place(this.points[id])));return points.get(id)!;};
  // Text and curves with handles stay what they are, unless they are turned over.
  const made=new Map<string,string>(),following:string[]=[];
  if(options.rules&&!options.turned&&(options.scale??1)===1)for(const m of [...this.made]){
   const own=madeCurves(this,m.id);if(m.kind!=='text'&&m.kind!=='curve'||!own.length||!own.every(c=>ids.includes(c.id)))continue;
   const id=this.newMaker(),as=(old:string)=>{if(makerOf(this,old)!==m)return put(old);const name=id+old.slice(6);if(!points.has(old)){points.set(old,name);const p=place(this.points[old]);this.points[name]=[tidy(p[0]),tidy(p[1])];}return name;};
   for(const c of own){const name=id+c.id.slice(6);curves.set(c.id,name);this.curves.push(c.kind==='circle'?{...c,id:name,center:as(c.center)}:{...c,id:name,from:as(c.from),to:as(c.to)});}
   this.made.push(m.kind==='text'?{...m,id,at:as(m.at),drawn:{...m.drawn,at:[...this.points[as(m.at)]]},...(m.letters?{letters:m.letters.map(l=>({...l,at:place(l.at)}))}:{})}:{...structuredClone(m),id,through:m.through.map(as)});made.set(m.id,id);if(m.kind==='text'&&m.along)following.push(id);ids=ids.filter(k=>!own.some(c=>c.id===k));
  }
  for(const id of ids){
   const c=this.curve(id),helper=!!c.construction;
   curves.set(id,c.kind==='circle'?this.circle(put(c.center),c.radius*(options.scale??1),helper):c.kind==='arc'?this.arc(put(c.from),put(c.to),options.turned?-c.bulge:c.bulge,helper):this.line(put(c.from),put(c.to),helper));
  }
  // A copied text follows the copied lines; without them it is lines itself.
  for(const id of following){const m=this.made.find(m=>m.id===id);if(m?.kind!=='text'||!m.along)continue;const along=m.along.map(k=>made.get(k)??curves.get(k));if(along.every(k=>k!==undefined))m.along=along as string[];else this.release(id);}
  if(options.rules)for(const rule of [...this.rules]){
   const parts=drawnRuleParts(rule);if(rule.kind==='fix'||!parts.points.every(id=>points.has(id))||!parts.curves.every(id=>curves.has(id)))continue;
   const next={...rule} as Record<string,unknown>;delete next.id;
   for(const key of ['a','b','point','curve','about']){const v=next[key];if(typeof v==='string')next[key]=(parts.points.includes(v)?points:curves).get(v)??v;}
   const probe={id:'probe',...next} as DrawnRule;if(drawnRuleError(this.profile,probe,v=>typeof v==='number'?v:NaN)<1e-5)this.rule(next as unknown as NewDrawnRule);
  }
  return {curves,points};
 }
 /** The other side of a line; both sides stay the same. */
 mirror(ids:readonly string[],about:string):string[]{
  const axis=shapeOf(this,this.curve(about));if(axis?.type!=='line')throw new Error(t('Choose a straight line to mirror about.'));
  const l=dist(axis.a,axis.b),x=(axis.b[0]-axis.a[0])/l,y=(axis.b[1]-axis.a[1])/l,over=(p:P):SketchPoint=>{const k=(p[0]-axis.a[0])*x+(p[1]-axis.a[1])*y,f:P=[axis.a[0]+k*x,axis.a[1]+k*y];return [2*f[0]-p[0],2*f[1]-p[1]];};
  const made=this.copy(ids.filter(id=>id!==about),over,{turned:true});
  for(const [a,b] of made.points)if(a!==b)this.rule({kind:'symmetric',a,b,about});
  for(const [a,b] of made.curves)if(a!==b&&this.curve(a).kind!=='line')this.rule({kind:'equal',a,b});
  return [...made.curves.values()];
 }
 /** Moves, turns, sizes or flips curves; rules that no longer hold are given up, sizes grow along. */
 transform(ids:readonly string[],place:(p:P)=>SketchPoint,options:{turned?:boolean;scale?:number;value?:DrawnValue}={}):void{
  const {scale:factor=1}=options,parts=new Map(ids.flatMap(id=>{const m=makerOf(this,id);return m?[[m.id,m] as const]:[];}));
  if(parts.size){
   const origin=place([0,0]),turned=(x:number,y:number):SketchPoint=>{const p=place([x,y]);return [p[0]-origin[0],p[1]-origin[1]];},ex=turned(1,0),angle=Math.atan2(ex[1],ex[0])*180/Math.PI;ids=ids.filter(id=>!makerOf(this,id));const points=new Set<string>();
   for(const m of parts.values()){
    // Turned over, text is only lines; so are copies in rows when they are turned, and copies without their original.
    if(m.kind==='text'&&!options.turned){points.add(m.at);const v=options.value??(v=>Number(v));if(factor!==1)m.size=tidy(v(m.size)*factor);if(Math.abs(angle)>1e-9)m.angle=tidy(v(m.angle,'deg')+angle);continue;}
    if(m.kind==='curve'){m.through.forEach(id=>points.add(id));m.handles=m.handles?.map(h=>h&&[...turned(h[0],h[1]),...turned(h[2],h[3])].map(tidy) as CurveHandles);continue;}
    if(m.kind==='rows'||m.kind==='round'){const own=patternSources(this,m.of);if(own.every(c=>ids.includes(c.id)||parts.has(makerOf(this,c.id)?.id??''))&&!options.turned&&(m.kind==='round'||factor===1&&Math.abs(angle)<1e-9)){if(m.kind==='round')points.add(m.middle);continue;}}
    const curves=madeCurves(this,m.id).map(c=>c.id);this.release(m.id);ids=[...ids,...curves];
   }
   const with1=new Set(ids.map(id=>this.curve(id)).flatMap(drawnCurvePoints));for(const id of points)if(!with1.has(id)&&!makerOf(this,id)){const p=place(this.points[id]);this.points[id]=[tidy(p[0]),tidy(p[1])];this.rules=this.rules.filter(r=>!(r.kind==='fix'&&r.point===id));}
  }
  const {scale=1,value=v=>typeof v==='number'?v:NaN}=options,own=ids.map(id=>this.curve(id)),moved=new Set(own.flatMap(drawnCurvePoints)),all=new Set(ids);
  for(const rule of this.rules)if(scale!==1&&'value' in rule&&rule.kind!=='angle'){const {points,curves}=drawnRuleParts(rule);if(points.every(p=>moved.has(p))&&curves.every(c=>all.has(c)))rule.value=typeof rule.value==='number'?tidy(rule.value*scale):`(${rule.value}) * ${tidy(scale)}`;}
  for(const id of moved){const p=place(this.points[id]);this.points[id]=[tidy(p[0]),tidy(p[1])];}
  for(const c of own){if(c.kind==='circle')c.radius=tidy(c.radius*scale);else if(c.kind==='arc'&&options.turned)c.bulge=-c.bulge;}
  if(this.made.length)this.remake(value);const profile=this.profile;this.rules=this.rules.filter(rule=>{try{return drawnRuleError(profile,rule,value)<1e-4;}catch{return false;}});this.prune();
 }
 /** Whether lines at a point run into each other smoothly; asked to, or to be a corner again. */
 smoothAt(point:string,on:boolean):void{
  const [a,b]=this.corner(point);
  if(!on){this.rules=this.rules.filter(r=>!(r.kind==='tangent'&&[r.a,r.b].includes(a.id)&&[r.a,r.b].includes(b.id)));return;}
  if(a.kind==='line'&&b.kind==='line'){
   // One of two straight lines has to bend: the shorter one, to leave in the other's direction.
   const l=(c:Open)=>dist(this.points[c.from],this.points[c.to]),bent=l(a)<=l(b)?a:b,other=bent===a?b:a,p=this.points[point],far=this.points[bent.from===point?bent.to:bent.from],from=this.points[other.from===point?other.to:other.from];
   const u:P=[p[0]-from[0],p[1]-from[1]],c:P=[far[0]-p[0],far[1]-p[1]],angle=Math.atan2(u[0]*c[1]-u[1]*c[0],u[0]*c[0]+u[1]*c[1]);if(Math.abs(angle)<1e-6||Math.abs(angle)>Math.PI-1e-3)throw new Error(t('These lines already run straight on.'));
   const bulge=Math.tan(angle/2)*(bent.from===point?1:-1);this.curves=this.curves.map(k=>k.id===bent.id?{id:k.id,kind:'arc',from:bent.from,to:bent.to,bulge}:k);this.rules=this.rules.filter(r=>!((r.kind==='horizontal'||r.kind==='vertical')&&[r.a,r.b].includes(bent.from)&&[r.a,r.b].includes(bent.to))&&!((r.kind==='parallel'||r.kind==='perpendicular'||r.kind==='collinear'||r.kind==='angle'||r.kind==='equal')&&(r.a===bent.id||r.b===bent.id)));
  }
  this.rule({kind:'tangent',a:a.id,b:b.id});
 }
 /** A line bent into an arc through a place, or an arc bent further. */
 bend(id:string,through:P):void{
  this.release(id);
  const c=this.open(id),a=this.points[c.from],b=this.points[c.to],l=dist(a,b),k=2*((b[1]-a[1])*(through[0]-(a[0]+b[0])/2)-(b[0]-a[0])*(through[1]-(a[1]+b[1])/2))/(l*l),bulge=Math.abs(k)*l/2<.01?0:Math.max(-50,Math.min(50,k));
  const flat=(r:DrawnRule)=>(r.kind==='horizontal'||r.kind==='vertical')&&[r.a,r.b].includes(c.from)&&[r.a,r.b].includes(c.to);
  this.curves=this.curves.map(k=>k.id!==id?k:bulge?{id,kind:'arc',from:c.from,to:c.to,bulge,...(c.construction?{construction:true as const}:{})}:{id,kind:'line',from:c.from,to:c.to,...(c.construction?{construction:true as const}:{})});
  if(c.kind==='line'&&bulge)this.rules=this.rules.filter(r=>!flat(r)&&!(['parallel','perpendicular','collinear','angle','equal','line-distance'].includes(r.kind)&&(('a' in r&&(r.a===id||r.b===id))||'curve' in r&&r.curve===id)));
  if(c.kind==='arc'&&!bulge)this.rules=this.rules.filter(r=>!(['radius','diameter','concentric','equal','tangent'].includes(r.kind)&&(('a' in r&&(r.a===id||r.b===id))||'curve' in r&&r.curve===id)));
 }
 /** Points where nothing is joined: why an area is not closed. */
 get ends():SketchPoint[]{return arrangeDrawing(this).ends;}
}

// ---- Rules asked for by what is chosen ------------------------------------------------------------
export type DrawnRuleKind=DrawnRule['kind'];
/** The rules that can be given to these points and curves, without a size. */
export function offeredRules(draft:SketchDraft,points:readonly string[],curves:readonly string[]):NewDrawnRule[]{
 const list=curves.map(id=>draft.curve(id)),lines=list.filter(c=>c.kind==='line'),round=list.filter(c=>c.kind!=='line'),offers:NewDrawnRule[]=[],[p,q]=points,[c,d]=list;
 if(points.length===2&&!list.length)offers.push({kind:'horizontal',a:p,b:q},{kind:'vertical',a:p,b:q});
 if(points.length===2&&lines.length===1&&list.length===1)offers.push({kind:'symmetric',a:p,b:q,about:c.id});
 if(points.length===1&&list.length===1&&!drawnCurvePoints(c).includes(p)){offers.push({kind:'on',point:p,curve:c.id});if(c.kind!=='circle')offers.push({kind:'midpoint',point:p,curve:c.id});}
 if(points.length===1&&!list.length)offers.push({kind:'fix',point:p,at:[...draft.points[p]]});
 if(!points.length&&list.length===1&&c.kind==='line')offers.push({kind:'horizontal',a:c.from,b:c.to},{kind:'vertical',a:c.from,b:c.to});
 if(!points.length&&list.length===2){
  if(lines.length===2)offers.push({kind:'parallel',a:c.id,b:d.id},{kind:'perpendicular',a:c.id,b:d.id},{kind:'equal',a:c.id,b:d.id},{kind:'collinear',a:c.id,b:d.id});
  else if(round.length===2)offers.push({kind:'tangent',a:c.id,b:d.id},{kind:'concentric',a:c.id,b:d.id},{kind:'equal',a:c.id,b:d.id});
  else offers.push({kind:'tangent',a:c.id,b:d.id});
 }
 return offers;
}
/** The size between these points and curves, with its value as drawn: what the size tool asks for. */
export function measuredRule(draft:SketchDraft,points:readonly string[],curves:readonly string[],along?:'x'|'y'):(NewDrawnRule&{value:number})|undefined{
 const list=curves.map(id=>draft.curve(id)),[c,d]=list,shown=(v:number)=>Number(v.toFixed(3))+0,P=(id:string)=>draft.points[id];
 const between=(a:string,b:string)=>along==='x'?{kind:'distance-x' as const,a,b,value:shown(Math.abs(P(a)[0]-P(b)[0]))}:along==='y'?{kind:'distance-y' as const,a,b,value:shown(Math.abs(P(a)[1]-P(b)[1]))}:{kind:'distance' as const,a,b,value:shown(dist(P(a),P(b)))};
 if(points.length===2&&!list.length)return between(points[0],points[1]);
 if(points.length===1&&list.length===1){if(c.kind==='line'){const s=shapeOf(draft,c);if(s?.type!=='line')return undefined;const l=dist(s.a,s.b),p=P(points[0]);return {kind:'line-distance',point:points[0],curve:c.id,value:shown(Math.abs((s.b[0]-s.a[0])*(p[1]-s.a[1])-(s.b[1]-s.a[1])*(p[0]-s.a[0]))/l)};}if(c.kind==='circle')return between(points[0],c.center);return undefined;}
 if(points.length||!list.length||list.length>2)return undefined;
 if(list.length===1)return c.kind==='line'?between(c.from,c.to):{kind:c.kind==='circle'?'diameter':'radius',curve:c.id,value:shown((drawnCircleOf(draft,c)?.radius??0)*(c.kind==='circle'?2:1))};
 if(c.kind==='circle'&&d.kind==='circle')return c.center===d.center?undefined:between(c.center,d.center);
 const line=c.kind==='line'?c:d.kind==='line'?d:undefined,other=line===c?d:c;if(!line)return undefined;
 if(other.kind==='circle')return measuredRule(draft,[other.center],[line.id]);
 if(other.kind!=='line')return undefined;
 const way=(k:DrawnCurve):P=>{const s=shapeOf(draft,k);return s?.type==='line'?[s.b[0]-s.a[0],s.b[1]-s.a[1]]:[1,0];},u=way(c),v=way(d),angle=Math.abs(Math.atan2(u[0]*v[1]-u[1]*v[0],u[0]*v[0]+u[1]*v[1]))*180/Math.PI;
 return angle<.01||angle>179.99?measuredRule(draft,[(d as Open).from],[c.id]):{kind:'angle',a:c.id,b:d.id,value:shown(angle)};
}

// ---- Older sketches as drawings ---------------------------------------------------------------------
/** Any sketch as a drawn one, with its sizes, formulas and rules. Its curves are named by their order, so opening it twice names them alike. */
export function drawingFromProfile(profile:SketchProfile,doc:Pick<CadDocument,'parametric'>):SketchDrawingProfile{
 if(profile.kind==='drawing')return structuredClone(profile);
 // A curve through space has nothing that lies in its plane.
 if(profile.kind==='space')return emptyDrawing(profile.id);
 const draft=new SketchDraft(emptyDrawing(profile.id)),value=(v:FeatureScalar)=>featureValue(v,doc);
 const outline=(points:readonly SketchPoint[],bulges:readonly number[]|undefined,closed:boolean)=>{const ids=points.map(p=>draft.point(p)),curves:string[]=[];for(let i=0;i<(closed?points.length:points.length-1);i++)curves.push(draft.arc(ids[i],ids[(i+1)%points.length],bulges?.[i]??0));return {ids,curves};};
 const circle=(center:readonly FeatureScalar[],radius:FeatureScalar)=>{const id=draft.circle(draft.point([value(center[0]),value(center[1])]),value(radius));if(typeof radius==='string')draft.rule({kind:'radius',curve:id,value:radius});return id;};
 if(profile.kind==='rectangle'){
  const w=value(profile.width)/2,h=value(profile.depth)/2,{corners:c}=draft.centredRectangle([0,0],[w,h]);
  draft.rule({kind:'fix',point:draft.point([0,0]),at:[0,0]});draft.rule({kind:'distance',a:c[0],b:c[1],value:profile.width});draft.rule({kind:'distance',a:c[1],b:c[2],value:profile.depth});
 }else if(profile.kind==='circle')circle(profile.center??[0,0],profile.radius);
 else if(profile.kind==='path')outline(resolveSketchPath(profile,doc),profile.bulges,false);
 else for(const loop of profile.kind==='region'?profile.loops:[profile]){
  if(loop.kind==='circle'){circle(loop.center,loop.radius);continue;}
  const {ids,curves}=outline(loop.points,loop.bulges,true);
  // Sides along X or Y stay so.
  ids.forEach((a,i)=>{const b=ids[(i+1)%ids.length],p=draft.points[a],q=draft.points[b];if(draft.curve(curves[i]).kind==='line'){if(p[1]===q[1])draft.rule({kind:'horizontal',a,b});else if(p[0]===q[0])draft.rule({kind:'vertical',a,b});}});
  const vertices=loop.vertexIds,at=(v:string)=>ids[vertices!.indexOf(v)],side=(edge:readonly [string,string])=>curves[vertices!.indexOf(edge[0])];
  if(vertices)for(const r of loop.relations??[]){
   const c=draft.curve('edge' in r?side(r.edge):curves[0]) as Open;
   if(r.kind==='horizontal'||r.kind==='vertical')draft.rule({kind:r.kind,a:c.from,b:c.to});
   else if(r.kind==='length')draft.rule({kind:'distance',a:c.from,b:c.to,value:r.length});
   else if(r.kind==='radius')draft.rule({kind:'radius',curve:c.id,value:r.radius});
   else if(r.kind==='angle')draft.rule({kind:'angle',a:c.id,b:side(r.other),value:r.angle});
   else if(r.kind==='midpoint')draft.rule({kind:'midpoint',point:at(r.point),curve:c.id});
   else if(r.kind==='symmetric')draft.rule({kind:'symmetric',a:at(r.point),b:at(r.otherPoint),about:side(r.axis)});
   else if('other' in r)draft.rule({kind:r.kind==='arc-tangent'?'tangent':r.kind,a:c.id,b:side(r.other)} as NewDrawnRule);
  }
 }
 const next=draft.profile,names=new Map<string,string>();Object.keys(next.points).forEach((id,i)=>names.set(id,`p${i+1}`));next.curves.forEach((c,i)=>names.set(c.id,`c${i+1}`));
 const as=(id:string)=>names.get(id)??id;
 return {...next,points:Object.fromEntries(Object.entries(next.points).map(([id,p])=>[as(id),p])),
  curves:next.curves.map((c):DrawnCurve=>c.kind==='circle'?{...c,id:as(c.id),center:as(c.center)}:{...c,id:as(c.id),from:as(c.from),to:as(c.to)}),
  ...(next.rules?{rules:next.rules.map((r,i)=>{const o={...r} as Record<string,unknown>;for(const key of ['a','b','point','curve','about'])if(typeof o[key]==='string')o[key]=as(o[key] as string);o.id=`r${i+1}`;return o as unknown as DrawnRule;})}:{})};
}
