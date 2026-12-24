// SPDX-License-Identifier: BSD-3-Clause
// The round shapes a mesh of flat faces stands for, where that is certain: a body turned about an axis, and a
// body of straight layers with round holes or round outsides. Then a rim is one circle and not a hundred short
// edges. As everywhere in the exact kernel, fewer than 16 sides are meant as corners and stay corners.
import {MAX_MESH_SOLID_FACES,meshFaces,TooManyFaces} from './mesh-faces.js';
import type {MeshFace,MeshFaces} from './mesh-faces.js';
import {woundForm} from './mesh-wound.js';
import type {WoundForm} from './mesh-wound.js';
import {constructionInputs} from './document.js';
import type {CadDocument,SolidNode,Transform,Vec3} from './document.js';
import {localToWorldPoint} from './simulation.js';
import {t} from './i18n.js';
import {outlineCurves} from './mesh-curves.js';

type Vec2=[number,number];
/** A part of an outline: `sides` straight sides from the point number `from` on. An arc about `at`, a free curve through the
 * points (with its direction at an end where it runs on into its neighbour), or else one straight side. */
export interface MeshCurve {readonly from:number;readonly sides:number;readonly arc?:{readonly at:Vec2;readonly radius:number};readonly spline?:true;readonly starts?:Vec2;readonly ends?:Vec2}
export type MeshLoop={readonly circle:{readonly at:Vec2;readonly radius:number;/** Straight sides it has in the mesh. */readonly sides:number}}|{readonly points:Vec2[];/** Only in smooth forms (smoothMeshForm): the curves it stands for. */readonly curves?:readonly MeshCurve[]};
/** Coordinates run along the axis `axis` (0 to 2) and, across it, along the next two axes in turn. */
export type MeshForm=
 |{readonly kind:'turned';readonly axis:number;readonly at:Vec2;/** Straight sides a turn has in the mesh. */readonly sides:number;/** Closed outlines as (radius, height). */readonly contours:Vec2[][]}
 |{readonly kind:'layers';readonly axis:number;readonly layers:{readonly from:number;readonly to:number;readonly loops:MeshLoop[]}[]}
 |WoundForm
 |{readonly kind:'faces'}&MeshFaces;

const MIN_SIDES=16,MAX_LAYERS=16;
/** A mesh with more triangles than this is not searched for round forms. */
const MAX_TRIANGLES=60_000;

/** The circle whose evenly spaced corners these are, or undefined. */
function circleOf(points:readonly Vec2[],near:number):{at:Vec2;radius:number;sides:number}|undefined{
 const n=points.length;if(n<MIN_SIDES)return;
 const at:Vec2=[points.reduce((s,p)=>s+p[0],0)/n,points.reduce((s,p)=>s+p[1],0)/n],radius=points.reduce((s,p)=>s+Math.hypot(p[0]-at[0],p[1]-at[1]),0)/n,side=2*radius*Math.sin(Math.PI/n);
 for(let i=0;i<n;i++){const p=points[i],q=points[(i+1)%n];if(Math.abs(Math.hypot(p[0]-at[0],p[1]-at[1])-radius)>near||Math.abs(Math.hypot(p[0]-q[0],p[1]-q[1])-side)>2*near)return;}
 return {at,radius,sides:n};
}
/** A loop as the circle it stands for, or as it is. */
export const roundLoop=(points:Vec2[],near:number):MeshLoop=>{const circle=circleOf(points,near);return circle?{circle}:{points};};
/** Without the corners that lie on the straight line between their neighbours. */
function corners(loop:readonly Vec2[],near:number):Vec2[]{
 return loop.filter((p,i)=>{const a=loop[(i+loop.length-1)%loop.length],b=loop[(i+1)%loop.length],x=b[0]-a[0],y=b[1]-a[1],length=Math.hypot(x,y);return !(length>0)||Math.abs(x*(p[1]-a[1])-y*(p[0]-a[0]))/length>near||(p[0]-a[0])*(b[0]-p[0])+(p[1]-a[1])*(b[1]-p[1])<=0;});
}
/** Segments joined to closed loops; undefined where an end is not shared by exactly two of them. */
function closed(segments:readonly (readonly [number,number])[]):number[][]|undefined{
 const at=new Map<number,number[]>();segments.forEach((s,i)=>s.forEach(v=>{const list=at.get(v);if(list)list.push(i);else at.set(v,[i]);}));
 if([...at.values()].some(list=>list.length!==2))return;
 const used=new Uint8Array(segments.length),loops:number[][]=[];
 for(let i=0;i<segments.length;i++){
  if(used[i])continue;const loop:number[]=[];let s=i,v=segments[i][0];
  while(!used[s]){used[s]=1;loop.push(v);v=segments[s][0]===v?segments[s][1]:segments[s][0];s=at.get(v)!.find(j=>j!==s)??s;}
  if(loop.length<3)return;loops.push(loop);
 }
 return loops;
}

function turned(points:readonly Vec3[],faces:readonly MeshFace[],axis:number,near:number):MeshForm|undefined{
 const p2=points.map((p):Vec2=>[p[(axis+1)%3],p[(axis+2)%3]]),height=points.map(p=>p[axis]);
 // The axis: the middle of the points' box. Rings are points of one height and one distance from it.
 const span=(k:0|1)=>{let low=Infinity,high=-Infinity;for(const p of p2){low=Math.min(low,p[k]);high=Math.max(high,p[k]);}return (low+high)/2;};
 const at:Vec2=[span(0),span(1)],radius=p2.map(p=>Math.hypot(p[0]-at[0],p[1]-at[1]));
 const rings:{r:number;h:number;members:number[]}[]=[],ring=new Int32Array(points.length);
 const order=points.map((_,i)=>i).sort((a,b)=>height[a]-height[b]);let first=0;
 for(const i of order){
  while(first<rings.length&&rings[first].h<height[i]-2*near)first++;
  let found=-1;for(let j=first;j<rings.length;j++)if(Math.abs(rings[j].r-radius[i])<=2*near&&Math.abs(rings[j].h-height[i])<=2*near){found=j;break;}
  if(found<0){found=rings.length;rings.push({r:radius[i]<=2*near?0:radius[i],h:height[i],members:[]});if(rings.length>4096)return;}
  rings[found].members.push(i);ring[i]=found;
 }
 const sides=Math.max(...rings.map(r=>r.members.length));if(sides<MIN_SIDES)return;
 const angle=(i:number)=>Math.atan2(p2[i][1]-at[1],p2[i][0]-at[0]);
 for(const r of rings){
  if(r.r===0){if(r.members.length!==1)return;continue;}
  if(r.members.length!==sides)return;
  r.members.sort((a,b)=>angle(a)-angle(b));if(!circleOf(r.members.map(i=>p2[i]),near))return;
 }
 // Every face joins two rings: a flat ring or disc once, a facet as often as the rings have sides.
 const count=new Map<number,number>(),segments:[number,number][]=[];
 for(const {outer,holes} of faces){
  const seen=[...new Set([...outer,...holes.flat()].map(v=>ring[v]))];
  if(outer.length===sides&&seen.length===1+holes.length&&holes.length<2){
   if(new Set(outer.map(v=>ring[v])).size!==1)return;
   if(holes.length){segments.push([seen[0],seen[1]]);continue;}
   // A disc: down to the axis.
   rings.push({r:0,h:rings[seen[0]].h,members:[]});segments.push([seen[0],rings.length-1]);continue;
  }
  if(holes.length||seen.length!==2||outer.length>4)return;
  const [a,b]=seen[0]<seen[1]?seen:[seen[1],seen[0]],key=a*65536+b;count.set(key,(count.get(key)??0)+1);
 }
 for(const [key,times] of count){if(times!==sides)return;segments.push([Math.floor(key/65536),key%65536]);}
 // Along the axis itself the outline is closed between its ends there, bottom to top in pairs.
 const ends=[...new Set(segments.flat())].filter(v=>rings[v].r===0).sort((a,b)=>rings[a].h-rings[b].h);if(ends.length%2)return;
 for(let i=0;i<ends.length;i+=2)segments.push([ends[i],ends[i+1]]);
 const contours=closed(segments)?.map(loop=>corners(loop.map((v):Vec2=>[rings[v].r,rings[v].h]),near));
 return contours?.length&&contours.every(c=>c.length>=3)?{kind:'turned',axis,at,sides,contours}:undefined;
}

function layered(points:readonly Vec3[],faces:readonly MeshFace[],axis:number,near:number,smooth=false):MeshForm|undefined{
 const flat=(v:number):Vec2=>[points[v][(axis+1)%3],points[v][(axis+2)%3]],upright:MeshFace[]=[],levels:number[]=[];
 for(const face of faces){
  const h=face.outer.map(v=>points[v][axis]),low=Math.min(...h),high=Math.max(...h);
  if(high-low<=2*near){if(!levels.some(l=>Math.abs(l-low)<=2*near))levels.push((low+high)/2);if(levels.length>MAX_LAYERS+1)return;continue;}
  upright.push(face);
 }
 levels.sort((a,b)=>a-b);if(levels.length<2)return;
 const layers:{from:number;to:number;loops:MeshLoop[]}[]=[];let round=false,curved=false;
 for(let l=1;l<levels.length;l++){
  const from=levels[l-1],to=levels[l],middle=(from+to)/2,ids=new Map<string,number>(),places:Vec2[]=[],segments:[number,number][]=[];
  const place=(p:Vec2)=>{for(const x of [0,-1,1])for(const y of [0,-1,1]){const found=ids.get(`${Math.round(p[0]/near/4)+x},${Math.round(p[1]/near/4)+y}`);if(found!==undefined&&Math.hypot(places[found][0]-p[0],places[found][1]-p[1])<=2*near)return found;}ids.set(`${Math.round(p[0]/near/4)},${Math.round(p[1]/near/4)}`,places.length);return places.push(p)-1;};
  for(const {outer,holes} of upright){
   const cuts:Vec2[]=[];
   for(const loop of [outer,...holes])for(let i=0;i<loop.length;i++){
    const a=loop[i],b=loop[(i+1)%loop.length],ha=points[a][axis],hb=points[b][axis];if(ha>middle===hb>middle)continue;
    // Only edges that stand upright leave the outline the same through the whole layer.
    const p=flat(a),q=flat(b);if(Math.hypot(p[0]-q[0],p[1]-q[1])>2*near)return;cuts.push(p);
   }
   if(!cuts.length)continue;if(cuts.length%2)return;
   const far=cuts.reduce((best,p)=>Math.hypot(p[0]-cuts[0][0],p[1]-cuts[0][1])>Math.hypot(best[0]-cuts[0][0],best[1]-cuts[0][1])?p:best),along=[far[0]-cuts[0][0],far[1]-cuts[0][1]];
   cuts.sort((p,q)=>(p[0]-q[0])*along[0]+(p[1]-q[1])*along[1]);
   for(let i=0;i<cuts.length;i+=2){const s:[number,number]=[place(cuts[i]),place(cuts[i+1])];if(s[0]===s[1])return;segments.push(s);}
  }
  const found=closed(segments);if(!found?.length)return;
  const loops=found.map((loop):MeshLoop=>{const outline=corners(loop.map(v=>places[v]),near),circle=circleOf(outline,near);if(circle)round=true;if(circle)return {circle};const curves=smooth?outlineCurves(outline,near):undefined;if(curves)curved=true;return {points:outline,...(curves?{curves}:{})};});
  layers.push({from,to,loops});
 }
 return (smooth?curved:round)?{kind:'layers',axis,layers}:undefined;
}

const forms=new WeakMap<object,MeshForm>();
/** What a closed mesh is as an exact solid. Throws, with words for the reader, when it is none. */
export function meshForm(positions:ArrayLike<number>,indices:ArrayLike<number>):MeshForm{
 let form=forms.get(positions);if(!form)forms.set(positions,form=findForm(positions,indices));return form;
}
function findForm(positions:ArrayLike<number>,indices:ArrayLike<number>):MeshForm{
 const found=meshFaces(positions,indices,Math.max(MAX_MESH_SOLID_FACES,indices.length/3<=MAX_TRIANGLES?MAX_TRIANGLES:0));
 let size=0;for(const p of found.points)size=Math.max(size,...p.map(Math.abs));
 const near=Math.max(1e-5,size*1e-6);
 for(const make of [turned,layered])for(const axis of [2,0,1]){const form=make(found.points,found.faces,axis,near);if(form)return form;}
 // Wound shapes only where flat faces are too many: what could be rounded before keeps the edges it was rounded at.
 if(found.faces.length>MAX_MESH_SOLID_FACES){const wound=woundForm(positions,indices);if(wound)return wound;}
 if(found.faces.length>MAX_MESH_SOLID_FACES)throw new TooManyFaces(t`This mesh has more than ${MAX_MESH_SOLID_FACES} flat faces; that is too many for exact edges.`);
 return {kind:'faces',...found};
}

const smooth=new WeakMap<object,{form?:MeshForm}>();
/** The same mesh with the arcs and free curves in its outlines, or wound about Z as a whole, or undefined when it has none. */
export function smoothMeshForm(positions:ArrayLike<number>,indices:ArrayLike<number>):MeshForm|undefined{
 let kept=smooth.get(positions);
 if(!kept){
  kept={};smooth.set(positions,kept);
  if(indices.length/3<=MAX_TRIANGLES)try{
   const plain=meshForm(positions,indices);
   if(plain.kind==='faces'||plain.kind==='layers'){
    const {points,faces}=plain.kind==='faces'?plain:meshFaces(positions,indices,MAX_TRIANGLES);let size=0;for(const p of points)size=Math.max(size,...p.map(Math.abs));
    for(const axis of plain.kind==='layers'?[plain.axis]:[2,0,1]){const form=layered(points,faces,axis,Math.max(1e-5,size*1e-6),true);if(form){kept.form=form;break;}}
    // A ridge or a tube too small to be wound in meshForm (a nut's thread); fewer steps to a turn are meant as corners.
    if(!kept.form&&plain.kind==='faces'){const wound=woundForm(positions,indices);if(wound&&wound.steps>=MIN_SIDES-1e-6)kept.form=wound;}
   }
  }catch{/* Not a solid: meshForm says why. */}
 }
 return kept.form;
}
const numbered=new WeakMap<CadDocument,Set<string>>();
/** The meshes whose faces are named by number somewhere in a document (rounds, mates, drawings, sketches on faces). The numbers count
 * the faces as they were before outlines became smooth, so such a mesh keeps them: another edge must never take the place of the chosen one. */
export function numberedMeshes(document:CadDocument):ReadonlySet<string>{
 const known=numbered.get(document);if(known)return known;
 const found=new Set<string>(),look=(value:unknown):void=>{
  if(typeof value==='string'){if(value.length<4000)for(const match of value.matchAll(/([a-zA-Z0-9][a-zA-Z0-9_-]*)(?:[:=]f\d|~mesh\.)/g))if(document.nodes[match[1]]?.kind==='mesh')found.add(match[1]);}
  else if(Array.isArray(value)){if(typeof value[0]!=='number')value.forEach(look);}
  else if(value&&typeof value==='object'&&!ArrayBuffer.isView(value))Object.values(value).forEach(look);
 };
 const {nodes,...rest}=document;look(rest);for(const node of Object.values(nodes))if(node.kind!=='mesh')look(node);
 if(Object.isFrozen(document))numbered.set(document,found);return found;
}
const known=new WeakMap<object,{closed:boolean;reason?:string}>();
function checked(positions:readonly number[],indices:readonly number[]){
 let result=known.get(positions);
 if(!result){
  try{meshForm(positions,indices);result={closed:true};}
  catch(error){result={closed:error instanceof TooManyFaces,reason:error instanceof Error?error.message:String(error)};}
  known.set(positions,result);
 }
 return result;
}
/** Whether a mesh is a closed solid with its faces outwards: then there is nothing to repair. */
export const isClosedMesh=(positions:readonly number[],indices:readonly number[])=>checked(positions,indices).closed;
/** Joining meshes takes the exact kernel as long as their flat faces could cross. No more of that than two meshes of the largest
 * size have between them: the knurled grip once had more, and kept the kernel busy for two minutes before it failed. */
const MAX_CROSSINGS=MAX_MESH_SOLID_FACES**2;
const flatFaces=(form:MeshForm)=>form.kind==='faces'?form.faces.length:form.kind==='turned'?form.contours.flat().length:form.kind==='wound'?6:form.layers.reduce((n,l)=>n+2+l.loops.reduce((m,loop)=>m+('circle' in loop?1:loop.points.length),0),0);
const crowds=new WeakMap<object,Map<string,{nodes:readonly SolidNode[];reason?:string}>>();
/** Why a combination has too many crossing faces for the exact kernel, or undefined. A ridge wound about Z counts with its few true
 * faces, unless something counts its flat ones; `flat` asks for all of them by their flat faces. */
export function crowdedMeshes(document:CadDocument,id:string,flat=false):string|undefined{
 const top=document.nodes[id];if(top?.kind!=='boolean')return;
 const nodes:SolidNode[]=[],parts:{node:Extract<SolidNode,{kind:'mesh'}>;chain:Transform[]}[]=[];
 const visit=(key:string,chain:Transform[])=>{const node=document.nodes[key];if(!node||nodes.includes(node)&&node.kind!=='mesh')return;nodes.push(node);if(node.kind==='mesh'){if(!node.surface)parts.push({node,chain:[node.transform,...chain]});}else if(node.kind==='boolean')for(const input of node.inputs)visit(input,[node.transform,...chain]);};
 for(const input of top.inputs)visit(input,[]);
 const numbered=flat?undefined:numberedMeshes(document),own=crowds.get(top)??new Map<string,{nodes:readonly SolidNode[];reason?:string}>(),key=numbered?parts.flatMap(({node})=>numbered.has(node.id)?[node.id]:[]).join():'flat',kept=own.get(key);crowds.set(top,own);if(kept&&kept.nodes.length===nodes.length&&kept.nodes.every((n,i)=>n===nodes[i]))return kept.reason;
 const sizes=parts.map(({node})=>{try{const wound=numbered&&!numbered.has(node.id)?smoothMeshForm(node.positions,node.indices):undefined;return flatFaces(wound?.kind==='wound'?wound:meshForm(node.positions,node.indices));}catch{return 0;}}),total=sizes.reduce((a,b)=>a+b,0);let reason:string|undefined;
 if(total*total/2>MAX_CROSSINGS){
  const boxes=parts.map(({node,chain})=>{const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let i=0;i<node.positions.length;i+=3){const p=chain.reduce((q,transform)=>localToWorldPoint(q,transform),[node.positions[i],node.positions[i+1],node.positions[i+2]] as Vec3);for(let a=0;a<3;a++){lo[a]=Math.min(lo[a],p[a]);hi[a]=Math.max(hi[a],p[a]);}}return {lo,hi};});
  let crossings=0;for(let i=0;i<parts.length;i++)for(let j=0;j<i;j++)if([0,1,2].every(a=>boxes[i].lo[a]<=boxes[j].hi[a]&&boxes[j].lo[a]<=boxes[i].hi[a]))crossings+=sizes[i]*sizes[j];
  if(crossings>MAX_CROSSINGS)reason=t('Too many small faces run through each other here for exact edges.');
 }
 own.set(key,{nodes,reason});return reason;
}
/** Why a body's meshes give it no exact edges, or undefined when they do (or it has none). */
export function meshSolidRefusal(document:CadDocument,id:string,seen=new Set<string>()):string|undefined{
 const node=document.nodes[id];if(!node||seen.has(id))return;seen.add(id);
 if(node.kind==='mesh')return node.surface?t('A reference surface is not a solid.'):checked(node.positions,node.indices).reason;
 for(const input of constructionInputs(node)){const reason=meshSolidRefusal(document,input,seen);if(reason)return reason;}
 return crowdedMeshes(document,id);
}
