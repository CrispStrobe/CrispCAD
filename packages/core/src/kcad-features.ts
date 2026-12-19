// SPDX-License-Identifier: BSD-3-Clause
// Fillets, chamfers, shells and drafts of kernelCAD scripts. A CAD Script program cannot hold them, so a part that
// uses one becomes a small construction of document nodes: CAD Script bodies, exact features on them, and
// Booleans, mirrors and placements above. kcad-import.ts writes each feature into the expression of the
// part as a name (`kcadFeature_3`); here the expressions that mention one are taken apart, everything else
// stays one program.
//
// The scripts choose edges and faces by query (`{ parallel: 'Z' }`, `{ face: 'top' }`, …). Those are answered
// on the exact B-rep of the solid the feature is applied to, by kernelCAD's rules (an edge's middle is the
// middle of its chord, positions agree within 1 mm, directions within 10°), and stored as CrispCAD's stable
// edge references. What cannot be answered with certainty is refused by name.
import {carryExactFeatureKeys,exactFeatureKey,mapExactFeatureIds,needsExactDraftVersion,EXACT_DRAFT_DOCUMENT_VERSION,EXACT_FEATURE_DOCUMENT_VERSION} from './exact-feature.js';
import type {ExactEdgeSelector,ExactFaceChoice,ExactFeature,ExactFeatureOperation,ExactFeatureSettings} from './exact-feature.js';
import {EXACT_EDGE_REFERENCE_DOCUMENT_VERSION,FACE_PROVENANCE_DOCUMENT_VERSION,MAX_EXACT_EDGE_REFERENCES,documentUsesFeatureFaces,edgeReferences,isExactFaceName} from './exact-edge-references.js';
import {SHEET_METAL_DOCUMENT_VERSION,needsSheetMetalVersion} from './sheet-metal.js';
import type {SheetMetalOperation} from './sheet-metal.js';
import {kcadBendSteps} from './kcad-sheet-metal.js';
import type {KcadBend} from './kcad-sheet-metal.js';
import type {ExactEdgeReference} from './exact-edge-references.js';
import type {ExactDrawingBody} from './exact-drawing.js';
import type {ExactCommandHost} from './exact-commands.js';
import {distanceToMesh} from './mesh-distance.js';
import {cutoutLabels,edgeOnPatch,faceDirections,faceOnPatch,firstExit,holeLabels,holeTools,isEdgePatch,outerMiddle,placedExpression,placedLabel} from './kcad-placed.js';
import type {HoleSpec,KcadBirth,KcadLabel} from './kcad-placed.js';
import {answerQuery} from './kcad-query.js';
import type {KcadQueryTree} from './kcad-query.js';
import {constructionInputs,identityTransform,newId} from './document.js';
import type {CadDocument,SolidNode,Transform,Vec3} from './document.js';
import {eulerFromMatrix,rotationMatrix} from './fasteners.js';
import type {CodeProgram} from './code.js';
import {t} from './i18n.js';

/** A face choice: a named side, or every condition of a query. */
export type KcadFaceQuery=KcadLabelQuery|{query:KcadQueryTree}|{side:'top'|'bottom'|'front'|'back'|'left'|'right'}|{at?:(number|undefined)[];contains?:number[];normal?:number[];parallel?:number[];extreme?:number[];minArea?:number;maxArea?:number;surface?:string;tolerance?:number};
/** A face or edge by the label it got, of one feature (its name, or its kind and number) or of any. */
export interface KcadLabelQuery {label:string;owner?:string}
/** An edge choice: every edge, the edges of faces, or every condition of a query. */
export type KcadEdgeQuery={all:true}|{query:KcadQueryTree}|{faces:KcadFaceQuery[]}|{at?:(number|undefined)[];parallel?:number[];perpendicular?:number[];convex?:boolean;curve?:string;tolerance?:number;angleTolerance?:number;within?:{min:(number|undefined)[];max:(number|undefined)[]};ofFace?:KcadFaceQuery};
export interface KcadFeature {
 operation:Exclude<ExactFeatureOperation,SheetMetalOperation>|'bend'|'cut'|'pad'; source:string;
 /** A bend of a sheet (kcad-sheet-metal.ts). */
 bend?:KcadBend;
 /** Fillet and chamfer: one entry per size. */
 groups?:{size:number;edges:KcadEdgeQuery}[];
 /** Shell: the wall and the faces left open. */
 wall?:number; open?:KcadFaceQuery[]; outward?:true;
 /** Chamfer: the other leg, and the face the first is measured on. */
 leg?:{distance2?:number;angle?:number;on:KcadFaceQuery};
 /** Draft: the angle, the faces, and where they keep their size (kernelCAD derives what is left out). */
 draft?:{angle:number;faces:KcadFaceQuery[];neutral?:KcadFaceQuery;pull?:number[]};
 /** A hole, cutout or pad whose place only the exact solid tells. Without `depth` and `upTo` a cut goes through. */
 place?:{face:KcadFaceQuery;owners:string[];hole?:HoleSpec;/** u, v of each hole. */positions?:number[][];/** Or a point, or an angle and height on a round face. */at?:number[]|{angle:number;z:number};
  profile?:string;outlines?:number[][][];pad?:true;depth?:number;upTo?:KcadFaceQuery};
 /** Where in the script it stands, for messages. */
 line:number;
}
export const KCAD_FEATURE=/\bkcadFeature_(\d+)\b/;
export const kcadFeatureName=(index:number)=>`kcadFeature_${index}`;
/** Another name for a face, or a name for edges, of the solid that the expression `origin` makes. */
export interface KcadAlias {origin:string;name:string;face?:KcadFaceQuery;edges?:KcadEdgeQuery}
/** What a script's solids call their faces and edges, and the shapes whose ids it asked for (`shape-1`, …). */
export interface KcadLabels {births:readonly KcadBirth[];aliases:readonly KcadAlias[];ids:readonly string[]}
/** Whether a solid was made from the one `origin` stands for. */
export function inKcadLineage(expression:string,origin:string,features:readonly KcadFeature[],seen=new Set<number>()):boolean{
 if(expression.includes(origin))return true;
 for(const m of expression.matchAll(/\bkcadFeature_(\d+)\b/g)){const i=Number(m[1]);if(!seen.has(i)){seen.add(i);if(features[i]&&inKcadLineage(features[i].source,origin,features,seen))return true;}}
 return false;
}
export interface KcadFeaturePart {name:string;color?:string;expression:string}

type Nodes=Record<string,SolidNode>;
/** A solid under construction: its top node and every node below it. */
interface Built {root:string;nodes:Nodes}
type Matrix=number[][]; // 3 rows of 4
const IDENTITY:Matrix=[[1,0,0,0],[0,1,0,0],[0,0,1,0]];
const multiply=(a:Matrix,b:Matrix):Matrix=>a.map(row=>[0,1,2,3].map(c=>row[0]*b[0][c]+row[1]*b[1][c]+row[2]*b[2][c]+(c===3?row[3]:0)));
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a:readonly number[],b:readonly number[])=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(a:readonly number[],b:readonly number[])=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=(a:readonly number[])=>{const l=Math.hypot(...a);return l>1e-12?a.map(v=>v/l):[0,0,0];};
const at=(line:number,message:string)=>new Error(t`Line ${line}: ${message}`);

/** The pieces of `name(a, b, …)`; undefined for anything else (a bare name, a number, a list). */
function callOf(text:string):{name:string;args:string[]}|undefined{
 const match=/^\s*([A-Za-z_]\w*)\s*\(/.exec(text);
 if(!match||!text.trimEnd().endsWith(')'))return undefined;
 const args:string[]=[];let depth=0,start=match[0].length;const end=text.lastIndexOf(')');
 for(let i=start;i<end;i++){const c=text[i];if('([{'.includes(c))depth++;else if(')]}'.includes(c))depth--;else if(c===','&&depth===0){args.push(text.slice(start,i));start=i+1;}}
 args.push(text.slice(start,end));
 return {name:match[1],args:args.map(a=>a.trim())};
}
const numbers=(text:string):number[]=>JSON.parse(text) as number[];
function rotationAbout(axis:readonly number[],degrees:number):Matrix{
 const [x,y,z]=unit(axis),a=degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a),k=1-c;
 return [[k*x*x+c,k*x*y-s*z,k*x*z+s*y,0],[k*x*y+s*z,k*y*y+c,k*y*z-s*x,0],[k*x*z-s*y,k*y*z+s*x,k*z*z+c,0]];
}
/** A placement as a node transform, mirrored first when it turns the solid inside out. */
function placement(m:Matrix,refuse:(what:string)=>never):{transform:Transform;mirrored:boolean}{
 const columns=[0,1,2].map(c=>m.map(row=>row[c])),lengths=columns.map(c=>Math.hypot(...c)),scale=lengths[0];
 if(lengths.some(l=>Math.abs(l-scale)>1e-9*scale)||Math.abs(dot(columns[0],columns[1]))+Math.abs(dot(columns[0],columns[2]))+Math.abs(dot(columns[1],columns[2]))>1e-9*scale*scale)return refuse('scale by different factors after a fillet, chamfer, shell or draft');
 const mirrored=dot(cross(columns[0],columns[1]),columns[2])<0,turned=m.map(row=>[(mirrored?-row[0]:row[0])/scale,row[1]/scale,row[2]/scale]);
 const clean=(v:number)=>Math.abs(v)<1e-12?0:v;
 return {mirrored,transform:{position:m.map(row=>clean(row[3])) as Vec3,rotation:(eulerFromMatrix(turned.flat() as never) as number[]).map(clean) as Vec3,scale:[scale,scale,scale]}};
}

/** Copies a built solid under new node ids. Its display meshes stay valid. */
function copyOf({root,nodes}:Built):Built{
 const ids=new Map(Object.keys(nodes).map(id=>[id,newId()])),out:Nodes={};
 for(const [id,node] of Object.entries(nodes)){
  const copied=structuredClone(node),next=(copied.kind==='exact-feature'?mapExactFeatureIds(copied,old=>ids.get(old)):copied) as SolidNode&{inputs?:string[];source?:string};
  next.id=ids.get(id)!;
  if(next.inputs)next.inputs=next.inputs.map(input=>ids.get(input)!);
  if(next.source)next.source=ids.get(next.source)!;
  out[next.id]=next;
 }
 const copy={root:ids.get(root)!,nodes:out};
 carryExactFeatureKeys(documentOf({root,nodes},EXACT_EDGE_REFERENCE_DOCUMENT_VERSION),documentOf(copy,EXACT_EDGE_REFERENCE_DOCUMENT_VERSION),ids);
 return copy;
}

/** The placement a CAD Script call gives its last argument, or undefined when it is no placement. */
function callMatrix(name:string,args:readonly string[]):Matrix|undefined{
 switch(name){
  case 'move':{const v=numbers(args[0]);return [[1,0,0,v[0]],[0,1,0,v[1]],[0,0,1,v[2]]];}
  case 'axisRotate':return rotationAbout(numbers(args[0]),Number(args[1]));
  case 'scale':{const [x,y,z]=numbers(args[0]);return [[x,0,0,0],[0,y,0,0],[0,0,z,0]];}
  case 'mirror':{const [x,y,z]=unit(numbers(args[0]));return [[1-2*x*x,-2*x*y,-2*x*z,0],[-2*x*y,1-2*y*y,-2*y*z,0],[-2*x*z,-2*y*z,1-2*z*z,0]];}
  case 'affine':{const a=numbers(args[0]);return [a.slice(0,4),a.slice(4,8),a.slice(8,12)];}
  default:return undefined;
 }
}
/** A label found in a solid's history, and the expressions it belongs to. */
interface FoundLabel extends KcadLabel {origin:string}
/** Every label in an expression's history, where the moves above it have taken it. */
export function labelsIn(expression:string,births:readonly KcadBirth[],features:readonly KcadFeature[],made:readonly (readonly KcadLabel[])[]):FoundLabel[]{
 const out:FoundLabel[]=[],byOrigin=new Map<string,KcadLabel[]>();
 for(const birth of births){const all=byOrigin.get(birth.origin);if(all)all.push(...birth.labels);else byOrigin.set(birth.origin,[...birth.labels]);}
 const take=(labels:readonly KcadLabel[],origin:string,m:Matrix)=>{for(const label of labels){const placed=placedLabel(label,m);if(placed)out.push({...placed,origin});}};
 const walk=(given:string,m:Matrix,depth:number)=>{
  const text=given.trim();if(depth>400||out.length>20000)return;
  take(byOrigin.get(text)??[],text,m);
  const bare=/^kcadFeature_(\d+)$/.exec(text);
  if(bare){const i=Number(bare[1]);take(made[i]??[],text,m);if(features[i])walk(features[i].source,m,depth+1);return;}
  const call=callOf(text);if(!call)return;
  const matrix=callMatrix(call.name,call.args);
  if(matrix)walk(call.args.at(-1)!,multiply(m,matrix),depth+1);
  else if(['union','subtract','intersect'].includes(call.name))for(const arg of call.args)walk(arg,m,depth+1);
 };
 walk(expression,IDENTITY,0);return out;
}

/** Takes an expression apart: what mentions a feature becomes nodes, the rest programs. */
function build(expression:string,features:readonly Built[],program:(source:string)=>CodeProgram,color:string):Built{
 const refuse=(what:string):never=>{throw new Error(t`Unsupported kernelCAD feature “${what}”`);};
 const nodes:Nodes={},add=(node:object):string=>{const id=newId();nodes[id]={name:'',color,transform:identityTransform(),...node,id} as SolidNode;return id;};
 const walk=(text:string,m:Matrix):string=>{
  if(!KCAD_FEATURE.test(text)){
   // A program carries its own placement; only a placement from outside goes on the node.
   const id=add({kind:'code',name:t('Script'),program:program(text)});
   return m===IDENTITY?id:place(id,m);
  }
  const bare=/^\s*kcadFeature_(\d+)\s*$/.exec(text);
  if(bare){const copy=copyOf(features[Number(bare[1])]);Object.assign(nodes,copy.nodes);return m===IDENTITY?copy.root:place(copy.root,m);}
  const call=callOf(text);
  if(!call)return refuse('expression after a fillet, chamfer, shell or draft');
  const {name,args}=call,matrix=callMatrix(name,args);
  if(matrix)return walk(args.at(-1)!,multiply(m,matrix));
  switch(name){
   case 'union':case 'subtract':case 'intersect':{
    // Neighbouring operands without features stay one program: a - b - c is a - (b ∪ c).
    const inputs:string[]=[],plain:string[]=[],groupable=name!=='intersect';
    args.forEach((arg,i)=>{if(groupable&&i>0&&!KCAD_FEATURE.test(arg))plain.push(arg);else inputs.push(walk(arg,IDENTITY));});
    if(plain.length)inputs.push(walk(plain.length===1?plain[0]:`union(${plain.join(', ')})`,IDENTITY));
    const id=inputs.length===1?inputs[0]:add({kind:'boolean',name:name==='union'?t('Union'):name==='subtract'?t('Subtract'):t('Intersect'),operation:name,inputs});
    return m===IDENTITY?id:place(id,m);
   }
   default:return refuse(`${name} after a fillet, chamfer, shell or draft`);
  }
 };
 const place=(id:string,m:Matrix):string=>{
  const {transform,mirrored}=placement(m,refuse);
  if(mirrored)return add({kind:'mirror',name:t('Mirror'),source:id,plane:'YZ',offset:0,transform});
  const node=nodes[id],{position,rotation,scale}=node.transform;
  if([...position,...rotation].every(v=>v===0)&&scale.every(v=>v===1)){nodes[id]={...node,transform} as SolidNode;return id;}
  // A node that is placed already: both placements in one.
  const r=rotationMatrix(rotation) as readonly number[],own:Matrix=[0,1,2].map(i=>[r[3*i]*scale[0],r[3*i+1]*scale[1],r[3*i+2]*scale[2],position[i]]);
  nodes[id]={...node,transform:placement(multiply(m,own),refuse).transform} as SolidNode;return id;
 };
 return {root:walk(expression,IDENTITY),nodes};
}

export const KCAD_SIDES=['top','bottom','front','back','left','right'] as const;
const SIDES:Record<string,number[]>={top:[0,0,1],bottom:[0,0,-1],front:[0,-1,0],back:[0,1,0],left:[-1,0,0],right:[1,0,0]};
interface FaceData {area:number;center:number[];normal:number[];plane:boolean;surface:string}
/** Answers queries on one exact solid. */
class Topology {
 readonly faces:FaceData[];
 /** For each edge and each of its faces: the face's outward normal at the middle of the edge and the direction into the face. */
 private readonly sides:({normal:number[];into:number[]}|undefined)[][];
 constructor(readonly body:ExactDrawingBody,private readonly refuse:(what:string)=>never,private readonly names:{labels:readonly FoundLabel[];aliases:readonly KcadAlias[];made:(id:string)=>string|undefined;is:(id:string)=>boolean;derived:(origin:string,from:string)=>boolean}={labels:[],aliases:[],made:()=>undefined,is:()=>false,derived:()=>false}){
  const {positions:p,indices,faceOf}=body.mesh,corner=(i:number)=>[p[3*i],p[3*i+1],p[3*i+2]];
  const areas=body.faces.map(()=>0),centers=body.faces.map(()=>[0,0,0]),triangles:number[][]=body.faces.map(()=>[]);
  for(let k=0;k<indices.length/3;k++){
   const [a,b,c]=[0,1,2].map(j=>corner(indices[3*k+j])),area=Math.hypot(...cross(sub(b,a),sub(c,a)))/2,f=faceOf[k];
   areas[f]+=area;triangles[f].push(k);for(let i=0;i<3;i++)centers[f][i]+=area*(a[i]+b[i]+c[i])/3;
  }
  this.faces=body.faces.map((face,f)=>({area:areas[f],center:centers[f].map(v=>v/(areas[f]||1)),normal:[...face.normal],plane:face.surface==='plane',surface:face.surface}));
  this.sides=body.edges.map(edge=>{
   const n=edge.points.length/3,i=Math.floor((n-1)/2),q=(j:number)=>edge.points.slice(3*j,3*j+3),a=q(i),b=q(Math.min(i+1,n-1)),middle=a.map((v,k)=>(v+b[k])/2),along=unit(sub(b,a));
   return edge.faces.map(f=>{
    // The triangle of the face whose border is nearest to the middle of the edge.
    let best:{d:number;normal:number[];into:number[]}|undefined;
    for(const k of triangles[f]){
     const t3=[0,1,2].map(j=>corner(indices[3*k+j])),normal=unit(cross(sub(t3[1],t3[0]),sub(t3[2],t3[0])));
     for(let j=0;j<3;j++){
      const s=t3[j],e=t3[(j+1)%3],d=sub(e,s),l=dot(d,d);if(l<1e-18)continue;
      const u=Math.max(0,Math.min(1,dot(sub(middle,s),d)/l)),near=s.map((v,i)=>v+u*d[i]),distance=Math.hypot(...sub(middle,near));
      if(best&&distance>=best.d)continue;
      const third=sub(t3[(j+2)%3],middle),into=unit(sub(third,along.map(v=>v*dot(third,along))));best={d:distance,normal,into};
     }
    }
    return best&&{normal:best.normal,into:best.into};
   });
  });
 }
 /** Whether the solid bulges (true), recesses (false) or runs on smoothly (null) at an edge. */
 convex(edge:number):boolean|null{
  const [a,b]=this.sides[edge];
  if(!a||!b||this.body.edges[edge].faces.length!==2)return null;
  if(this.smooth(edge))return null;
  return dot(a.into,b.normal)<0;
 }
 private axisValue=(points:readonly number[],axis:number)=>{const n=points.length/3;return [points[axis],points[3*(n-1)+axis]];};
 /** Whether the middle of an edge's chord lies at `value`; a closed edge has its seam anywhere on it. */
 private middleIn(edge:number,axis:number,test:(v:number)=>boolean):boolean{
  const {points,closed}=this.body.edges[edge];
  if(!closed){const [a,b]=this.axisValue(points,axis);return test((a+b)/2);}
  const all=Array.from({length:points.length/3},(_,i)=>test(points[3*i+axis]));
  if(all.every(v=>v))return true;
  if(all.some(v=>v))return this.refuse('position of a closed edge that only partly matches');
  return false;
 }
 private labels(slot:string,scope:{createdBy?:string;derivedFrom?:string;owner?:string}={}):FoundLabel[]{
  const {made,derived,labels}=this.names,by=scope.createdBy===undefined?undefined:made(scope.createdBy),from=scope.derivedFrom===undefined?undefined:made(scope.derivedFrom);
  if(scope.createdBy!==undefined&&by===undefined||scope.derivedFrom!==undefined&&from===undefined)return this.refuse('query by the id of an unknown shape');
  return labels.filter(l=>l.slot===slot&&(scope.owner===undefined||l.owners.includes(scope.owner))&&(by===undefined||l.origin===by)&&(from===undefined||l.origin===from||derived(from,l.origin)));
 }
 private onPatches=(labels:readonly FoundLabel[],kind:'face'|'edge'):number[]=>kind==='face'
  ?this.faces.flatMap((f,i)=>labels.some(l=>!isEdgePatch(l.patch)&&faceOnPatch(this.body.faces[i],f.center,l.patch))?[i]:[])
  :this.body.edges.flatMap((e,i)=>labels.some(l=>edgeOnPatch(e,l.patch))?[i]:[]);
 /** The alias a solid in the history declares for a label; two of them contradict each other. */
 private alias(label:string):KcadAlias|undefined{
  const found=this.names.aliases.filter(a=>a.name===label);
  return found.length>1?this.refuse(`label '${label}' that several solids give`):found[0];
 }
 /** Faces with a label: what holes and cutouts named comes before the names a script gave. */
 private labelledFaces(query:KcadLabelQuery):number[]{
  const own=this.onPatches(this.labels(query.label,{owner:query.owner}),'face');if(own.length)return own;
  const alias=query.owner===undefined?this.alias(query.label):undefined;return alias?.face?this.facesOf(alias.face):[];
 }
 private said=({label,owner}:KcadLabelQuery)=>owner===undefined?label:`${owner}.${label}`;
 private answer(ast:KcadQueryTree,kind:'face'|'edge'):number[]{
  const found=answerQuery(ast,kind,{
   all:k=>(k==='face'?this.faces:this.body.edges).map((_,i)=>i),
   labelled:(k,label,scope)=>{
    const named=this.onPatches(this.labels(label,scope),k);if(named.length)return named;
    if(k==='edge')return [];
    if(label in SIDES){const side=this.onPatches(this.labels(`side:${label}`,scope),'face');if(side.length)return side;}
    const alias=this.names.aliases.filter(a=>a.name===label&&a.face&&(scope.createdBy===undefined||this.names.made(scope.createdBy)===a.origin));
    return alias.length===1?this.facesOf(alias[0].face!):[];
   },
   is:id=>this.names.is(id),
   distance:(k,i,p)=>{
    if(k==='face')return Math.hypot(...sub(this.faces[i].center,p));
    const {points}=this.body.edges[i],n=points.length/3,a=points.slice(3*Math.floor((n-1)/2)),b=points.slice(3*Math.ceil((n-1)/2));return Math.hypot(...[0,1,2].map(j=>(a[j]+b[j])/2-p[j]));
   },
   type:(k,i)=>(k==='face'?this.faces[i].surface:this.body.edges[i].curve).toUpperCase(),
   refuse:this.refuse});
  return found.length?found:this.refuse(`${kind} query that matches nothing`);
 }
 /** The one face a hole, a neutral plane or a measure needs. kernelCAD takes the first of several in an order of
  * its own, so several are refused. */
 faceOf(query:KcadFaceQuery,what:string):number{const found=this.facesOf(query);return found.length===1?found[0]:this.refuse(`${what} at a face selection that matches several faces`);}
 facesOf(query:KcadFaceQuery,unsure?:number[]):number[]{
  const all=this.faces.map((_,i)=>i);
  if('query' in query)return this.answer(query.query,'face');
  if('label' in query){const found=this.labelledFaces(query);return found.length?found:this.refuse(`face labelled '${this.said(query)}' that cannot be found with certainty`);}
  if('side' in query){
   // A side keeps its name when the solid is turned; on a solid of several boxes the outermost one counts.
   const kept=this.onPatches(this.labels(`side:${query.side}`),'face');if(kept.length===1)return kept;
   const d=SIDES[query.side],facing=all.filter(i=>this.faces[i].plane&&dot(this.faces[i].normal,d)>1-1e-6);
   if(!facing.length)return this.refuse(`face '${query.side}' of a solid without a flat face on that side`);
   const far=Math.max(...facing.map(i=>dot(this.faces[i].center,d))),outer=facing.filter(i=>far-dot(this.faces[i].center,d)<1e-6);
   if(outer.length>1)return this.refuse(`face '${query.side}' where several faces lie on that side`);
   return outer;
  }
  const tolerance=query.tolerance??1;
  // With `extreme`, a curved face that might match only matters where it lies as far out.
  const doubtful=query.extreme?[]:unsure;
  let found=all.filter(i=>{
   const f=this.faces[i];
   if(query.at?.some((v,axis)=>v!==undefined&&Math.abs(f.center[axis]-v)>tolerance))return false;
   if(query.contains&&this.faceDistance(i,query.contains)>tolerance)return false;
   if(query.surface&&query.surface!==f.surface||query.minArea!==undefined&&f.area<query.minArea||query.maxArea!==undefined&&f.area>query.maxArea)return false;
   if(query.normal&&!this.facing(i,unit(query.normal),false,doubtful))return false;
   return !query.parallel||this.facing(i,unit(query.parallel),true,doubtful);
  });
  if(query.extreme){const d=unit(query.extreme),far=Math.max(...found.map(i=>dot(this.faces[i].center,d)));if(doubtful!.some(i=>dot(this.faces[i].center,d)>far-tolerance))return this.refuse('face query that a curved face may match');found=found.filter(i=>far-dot(this.faces[i].center,d)<=tolerance);}
  if(!found.length)return this.refuse('face query that matches no face');
  return found;
 }
 /** Whether a face looks along a direction. kernelCAD asks a curved face for its normal at the middle of its
  * surface coordinates: clear where the face as a whole looks elsewhere, refused where it might be that one. */
 private facing(face:number,way:readonly number[],either:boolean,unsure?:number[]):boolean{
  const f=this.faces[face],along=(n:readonly number[])=>either?Math.abs(dot(n,way)):dot(n,way);
  if(f.plane)return along(f.normal)>Math.cos(Math.PI/36);
  const {positions:p,indices,faceOf}=this.body.mesh,corner=(i:number)=>[p[3*i],p[3*i+1],p[3*i+2]],sum=[0,0,0];let area=0,near=false;
  for(let k=0;k<faceOf.length;k++)if(faceOf[k]===face){
   const [a,b,c]=[0,1,2].map(j=>corner(indices[3*k+j])),n=cross(sub(b,a),sub(c,a)),l=Math.hypot(...n);if(l<1e-18)continue;
   area+=l;for(let j=0;j<3;j++)sum[j]+=n[j];if(along(n.map(v=>v/l))>Math.cos(Math.PI/15))near=true;
  }
  if(!near)return false;
  const whole=Math.hypot(...sum)/(area||1);
  return whole>.3&&along(unit(sum))<Math.cos(Math.PI/7)?false:unsure?(unsure.push(face),false):this.refuse('face query that a curved face may match');
 }
 private faceDistance(face:number,at:readonly number[]):number{
  const {positions,indices,faceOf}=this.body.mesh,own:number[]=[];for(let k=0;k<faceOf.length;k++)if(faceOf[k]===face)own.push(indices[3*k],indices[3*k+1],indices[3*k+2]);
  return distanceToMesh(at,{positions,indices:own});
 }
 /** A face choice as edges: those around the faces, or the edges a label names. */
 private around(query:KcadFaceQuery):number[]{
  if('label' in query){
   const faces=this.labelledFaces(query);
   if(!faces.length){
    const own=this.onPatches(this.labels(query.label,{owner:query.owner}),'edge');if(own.length)return own;
    const alias=query.owner===undefined?this.alias(query.label):undefined;if(alias?.edges)return this.edgesOf(alias.edges);
    return this.refuse(`edges labelled '${this.said(query)}' that cannot be found with certainty`);
   }
   const set=new Set(faces);return this.body.edges.flatMap((e,i)=>e.faces.some(f=>set.has(f))&&this.convex(i)!==null?[i]:[]);
  }
  const set=new Set(this.facesOf(query));return this.body.edges.flatMap((e,i)=>e.faces.some(f=>set.has(f))&&this.convex(i)!==null?[i]:[]);
 }
 edgesOf(query:KcadEdgeQuery):number[]{
  const all=this.body.edges.map((_,i)=>i);
  if('all' in query)return all.filter(i=>this.convex(i)!==null);
  if('query' in query)return this.answer(query.query,'edge');
  if('faces' in query)return [...new Set(query.faces.flatMap(f=>this.around(f)))].sort((a,b)=>a-b);
  const tolerance=query.tolerance??1,angle=(query.angleTolerance??10)*Math.PI/180,of=query.ofFace&&new Set(this.facesOf(query.ofFace));
  return all.filter(i=>{
   const edge=this.body.edges[i],n=edge.points.length/3,chord=sub(edge.points.slice(3*(n-1)),edge.points.slice(0,3)),length=Math.hypot(...chord);
   if(this.convex(i)===null)return false;
   if(query.at?.some((v,axis)=>v!==undefined&&!this.middleIn(i,axis,m=>Math.abs(m-v)<=tolerance)))return false;
   if(query.within){const {min,max}=query.within;if([0,1,2].some(axis=>(min[axis]!==undefined||max[axis]!==undefined)&&!this.middleIn(i,axis,m=>m>=(min[axis]??-Infinity)&&m<=(max[axis]??Infinity))))return false;}
   if(of&&!edge.faces.some(f=>of.has(f)))return false;
   if(query.parallel&&!(length>1e-9&&Math.abs(dot(chord,unit(query.parallel)))/length>=Math.cos(angle)))return false;
   if(query.perpendicular&&!(length>1e-9&&Math.abs(dot(chord,unit(query.perpendicular)))/length<=Math.sin(angle)))return false;
   if(query.curve&&query.curve!==edge.curve)return false;
   return query.convex===undefined||this.convex(i)===query.convex;
  });
 }
 distance=(face:number,at:readonly number[]):number=>this.faceDistance(face,at);
 /** The nearest point of a flat or cylindrical face's surface, and the outward normal there. */
 onSurface(index:number,at:readonly number[]):{point:number[];normal:number[]}|undefined{
  const face=this.body.faces[index];
  if(face.surface==='plane'){const d=dot(sub(at,face.point),face.normal);return {point:at.map((v,i)=>v-d*face.normal[i]),normal:[...face.normal]};}
  if(face.surface!=='cylinder'||!face.axis||face.radius===undefined)return undefined;
  const axis=unit(face.axis.direction),d=sub(at,face.axis.origin),along=dot(d,axis),out=unit(d.map((v,i)=>v-along*axis[i]));if(Math.hypot(...out)<.5)return undefined;
  const middle=sub(face.point,face.axis.origin),bulge=dot(face.normal,middle.map((v,i)=>v-dot(middle,axis)*axis[i]))>0?1:-1;
  return {point:face.axis.origin.map((v,i)=>v+along*axis[i]+face.radius!*out[i]),normal:out.map(v=>bulge*v)};
 }
 /** The point of a cylindrical face at an angle about its axis, from X (or Y, where the axis runs along X), and a height. */
 polar(index:number,degrees:number,height:number):{point:number[];normal:number[];radius:number}|undefined{
  const face=this.body.faces[index];if(face.surface!=='cylinder'||!face.axis||face.radius===undefined)return undefined;
  let axis=unit(face.axis.direction);const main=[0,1,2].reduce((m,i)=>Math.abs(axis[i])>Math.abs(axis[m])+1e-9?i:m,0);if(axis[main]<0)axis=axis.map(v=>-v);
  const from=Math.abs(axis[0])<.9?[1,0,0]:[0,1,0],ref=unit(from.map((v,i)=>v-dot(from,axis)*axis[i])),side=cross(axis,ref),a=degrees*Math.PI/180,o=face.axis.origin,lift=height-dot(o,axis);
  const point=o.map((v,i)=>v+lift*axis[i]+face.radius!*(Math.cos(a)*ref[i]+Math.sin(a)*side[i])),on=this.onSurface(index,point);return on&&{...on,radius:face.radius};
 }
 /** Whether the display mesh of a fillet or chamfer has left every one of these edges. */
 gone(edges:readonly number[],feature:ExactFeature):boolean{
  const after=feature.display!,size=this.body.mesh.positions.reduce((m,v)=>Math.max(m,Math.abs(v)),1);
  return edges.every(i=>{
   const {points}=this.body.edges[i],n=points.length/3,q=(j:number)=>points.slice(3*j,3*j+3);
   // The middle of a straight edge, or the points of a curve away from its ends.
   const probes=n===2?[q(0).map((v,k)=>(v+q(1)[k])/2)]:Array.from({length:Math.min(5,n)},(_,k)=>q(Math.round((n-1)*(.3+.1*k))));
   const before=Math.max(...probes.map(p=>distanceToMesh(p,this.body.mesh)));
   return Math.max(...probes.map(p=>distanceToMesh(p,after)))>3*before+1e-5*size;
  });
 }
 /** A face by its stable name, when it has one and is all there is of it. */
 named(face:number):ExactFaceChoice|undefined{
  const name=this.body.faces[face].name;
  return isExactFaceName(name)&&this.body.faces.filter(f=>f.name===name).length===1?{face:name}:undefined;
 }
 /** These faces and every face that runs on smoothly from them, as kernelCAD's draft takes them. */
 smoothly(faces:readonly number[]):number[]{
  const found=new Set(faces);
  for(const face of found)this.body.edges.forEach((edge,i)=>{if(edge.faces.length===2&&edge.faces.includes(face)&&this.smooth(i))for(const f of edge.faces)found.add(f);});
  return [...found];
 }
 /** Whether the two faces of an edge run into each other there: from their exact normals where their surfaces give
  * them, otherwise from the mesh, whose triangles turn by up to 10° on a curved face. */
 private smooth(edge:number):boolean{
  const [a,b]=this.sides[edge],[f,g]=this.body.edges[edge].faces;if(!a||!b)return false;
  const {points}=this.body.edges[edge],n=points.length/3,at=n===2?[0,1,2].map(i=>(points[i]+points[3+i])/2):points.slice(3*Math.floor(n/2),3*Math.floor(n/2)+3);
  const one=this.exactNormal(f,at),other=this.exactNormal(g,at);
  return one&&other?dot(one,other)>Math.cos(Math.PI/180):dot(a.normal,b.normal)>Math.cos(8*Math.PI/180);
 }
 private exactNormal(index:number,at:readonly number[]):number[]|undefined{
  const face=this.body.faces[index];if(face.surface==='plane')return [...face.normal];
  if(!face.axis||face.radius===undefined)return undefined;
  const axis=unit(face.axis.direction),origin=face.axis.origin,off=(p:readonly number[])=>{const d=sub(p,origin),h=dot(d,axis);return {h,out:d.map((v,i)=>v-h*axis[i])};};
  let way:((p:readonly number[])=>number[])|undefined;
  if(face.surface==='cylinder')way=p=>unit(off(p).out);
  else if(face.surface==='sphere')way=p=>unit(sub(p,origin));
  else if(face.surface==='torus'){
   // The tube's middle circle, found from the face's own point and normal.
   const centers=[1,-1].map(s=>off(face.point.map((v,i)=>v+s*face.radius!*face.normal[i]))).sort((x,y)=>Math.abs(x.h)-Math.abs(y.h)),R=Math.hypot(...centers[0].out);
   way=p=>{const {out}=off(p),u=unit(out);return unit(sub(p,origin.map((v,i)=>v+R*u[i])));};
  }
  if(!way)return undefined;
  return dot(way(face.point),face.normal)<0?way(at).map(v=>-v):way(at);
 }
 /** Stable references of edges, or undefined when one lies at an earlier round, whose faces have no names. */
 references(edges:readonly number[]):ExactEdgeReference[]|undefined{
  const points=(flat:readonly number[])=>Array.from({length:flat.length/3},(_,i)=>flat.slice(3*i,3*i+3));
  const all=edgeReferences({faces:this.body.faces.map(f=>({name:f.name??null})),edges:this.body.edges.map(e=>({faces:e.faces,points:points(e.points)}))});
  const out=edges.map(i=>all[i].reference);
  return out.every(r=>r!==undefined)?out as ExactEdgeReference[]:undefined;
 }
}

/**
 * A draft as kernelCAD builds it. The faces turn where they meet the neutral plane: the plane of a named face, or
 * one at the end of the body the pull starts from. Without a pull direction it is the main axis most nearly along
 * the first face, +Z before the others. A positive angle narrows the body along the pull, as ours does along the
 * plane's normal (measured on kernelCAD itself). A draft runs on over smooth edges (OpenCASCADE's does).
 */
function draftStep(topology:Topology,{angle,faces,neutral,pull}:NonNullable<KcadFeature['draft']>,refuse:(what:string)=>never):Omit<Partial<ExactFeatureSettings>,'operation'|'size'>&{size:number}{
 // kernelCAD takes the first face a query matches, in an order of its own: only one match is certain.
 const chosen=[...new Set(faces.map(query=>{const found=topology.facesOf(query);return found.length===1?found[0]:refuse('shape.draft face query that matches several faces');}))],first=topology.faces[chosen[0]];
 if(chosen.some(i=>!topology.faces[i].plane))return refuse('shape.draft of a curved face');
 const axes=[[0,0,1],[0,0,-1],[0,1,0],[0,-1,0],[1,0,0],[-1,0,0]];
 const along=unit(pull??axes.reduce((best,axis)=>Math.abs(dot(axis,first.normal))<Math.abs(dot(best,first.normal))-1e-9?axis:best));
 let origin:number[],normal=along;
 if(neutral){
  const named=topology.facesOf(neutral);
  if(named.length!==1||!topology.faces[named[0]].plane)return refuse('shape.draft about a face that is not one flat face');
  const face=topology.faces[named[0]];origin=face.center;normal=dot(face.normal,along)<0?face.normal.map(v=>-v):face.normal;
 }else{const {min,max}=topology.body.bounds;origin=along.map((v,i)=>Math.abs(v)>.5?(v>=0?min:max)[i]:first.center[i]);}
 const all=topology.smoothly(chosen),choices=all.map(i=>topology.named(i));
 if(all.some(i=>Math.abs(dot(topology.faces[i].normal,normal))>1-1e-6&&topology.faces[i].plane))return refuse('shape.draft that runs on over a face across the pull direction');
 if(!choices.every(choice=>choice!==undefined))return refuse('shape.draft of a face at an earlier fillet, chamfer or shell, or cut into pieces');
 const clean=(v:number)=>Math.abs(v)<1e-12?0:v;
 return {size:angle,faces:choices as ExactFaceChoice[],neutral:{origin:origin.map(clean) as Vec3,normal:normal.map(clean) as Vec3}};
}

function chamferLeg(topology:Topology,{distance2,angle,on}:NonNullable<KcadFeature['leg']>,refuse:(what:string)=>never):Pick<ExactFeatureSettings,'distance2'|'angle'|'measuredOn'>{
 const face=topology.named(topology.faceOf(on,'shape.chamfer'));
 return {...(distance2!==undefined?{distance2}:{angle}),measuredOn:[face??refuse('shape.chamfer measured on a face without a name of its own')]};
}
/** The cutters of a hole, cutout or pad in the solid's coordinates, and the labels of what they leave. */
function placedCutters(topology:Topology,place:NonNullable<KcadFeature['place']>,refuse:(what:string)=>never):{cutters:string[];labels:KcadLabel[]}{
 const {hole,owners,depth,at,pad}=place,what=hole?'hole':pad?'pad':'cutout',{body}=topology,over=.01,labels:KcadLabel[]=[];
 const plus=(a:readonly number[],b:readonly number[],f:number)=>a.map((v,i)=>v+f*b[i]);
 // Where an "up to" face lies along the axis: it must be flat and across it.
 const target=place.upTo===undefined?undefined:topology.faceOf(place.upTo,`${what} up to a face`);
 const reach=(entry:readonly number[],axis:readonly number[]):{deep:number;through:boolean}=>{
  if(depth!==undefined)return {deep:depth,through:false};
  if(target!==undefined){
   const face=topology.faces[target],along=dot(face.normal,axis);if(!face.plane||Math.abs(along)<1-1e-6)return refuse(`${what} up to a face that is not across it`);
   const deep=dot(sub(face.center,entry),axis);return deep>1e-6?{deep,through:along>0}:refuse(`${what} up to a face behind it`);
  }
  if(hole)return {deep:firstExit(body,entry,axis)??refuse('through hole whose end cannot be found'),through:true};
  const {min,max}=body.bounds,deep=Math.max(...[0,1,2,3,4,5,6,7].map(k=>dot(sub([k&1?max[0]:min[0],k&2?max[1]:min[1],k&4?max[2]:min[2]],entry),axis)));
  return deep>0?{deep,through:true}:refuse('cutout that does not enter the solid');
 };
 const turned=(origin:readonly number[],u:readonly number[],normal:readonly number[],tool:string)=>placedExpression(origin,u,cross(normal,u),normal,tool);
 const drill=(entry:number[],normal:readonly number[],lead:number)=>{
  const axis=normal.map(v=>-v),{deep,through}=reach(entry,axis),{u}=faceDirections(normal);labels.push(...holeLabels(hole!,owners,entry,axis,deep,through));
  return holeTools(hole!,deep,over+lead,through?over:0).map(tool=>turned(entry,u,normal,tool));
 };
 if(at){
  // A point: on the nearest of the faces the choice allows; its drill comes from the side the face looks to.
  const unsure:number[]=[],faces=topology.facesOf(place.face,unsure),round=Math.max(hole!.diameter,hole!.counterbore?.diameter??0,hole!.countersink?.diameter??0)/2;
  if(Array.isArray(at)){
   const near=faces.map(i=>({i,d:topology.distance(i,at)})).sort((a,b)=>a.d-b.d);if(near[0].d>.5)return refuse('hole at a point off its face');
   if(unsure.some(i=>topology.distance(i,at)<near[0].d+1e-6))return refuse('hole at a point of a curved face that its query may match');
   const {point,normal}=topology.onSurface(near[0].i,at)??refuse('hole at a point of a face that is neither flat nor a cylinder');
   if(near.length>1&&near[1].d-near[0].d<1e-6&&dot(topology.onSurface(near[1].i,at)?.normal??[0,0,0],normal)<1-1e-9)return refuse('hole at a point where two faces meet');
   return {cutters:drill(point,normal,round),labels};
  }
  const entries=faces.flatMap(i=>{const entry=topology.polar(i,at.angle,at.z);return entry&&topology.distance(i,entry.point)<.02?[entry]:[];}).sort((a,b)=>b.radius-a.radius);
  if(!entries.length||entries.length>1&&entries[0].radius-entries[1].radius<1e-6&&dot(entries[0].normal,entries[1].normal)<0)return refuse('hole at an angle and height that no round face has with certainty');
  return {cutters:drill(entries[0].point,entries[0].normal,round),labels};
 }
 const index=topology.faceOf(place.face,what),face=topology.faces[index];if(!face.plane)return refuse(`${what} at the middle of a curved face`);
 const {normal}=face,middle=outerMiddle(body,index)??refuse(`${what} at the middle of a face with a free-form edge`),{u,v}=faceDirections(normal);
 if(hole)return {cutters:place.positions!.flatMap(([x,y])=>drill(plus(plus(middle,u,x),v,y),normal,0)),labels};
 const axis=pad?[...normal]:normal.map(x=>-x),{deep,through}=reach(middle,axis),y=cross(normal,u);
 if(pad)return {cutters:[turned(middle,u,normal,`move([0, 0, ${-over}], extrudeProfile(${deep+over}, ${place.profile}))`)],labels};
 if(place.outlines?.length)labels.push(...cutoutLabels(owners,place.outlines,middle,u,y,axis,deep,through));
 return {cutters:[turned(middle,u,normal,`move([0, 0, ${-deep-(through?over:0)}], extrudeProfile(${deep+over+(through?over:0)}, ${place.profile}))`)],labels};
}

const usesDraftVersion=(nodes:Nodes)=>documentUsesFeatureFaces({nodes})||Object.values(nodes).some(node=>node.kind==='exact-feature'&&needsExactDraftVersion(node));
/** A node with everything it is made of. */
function below(root:string,nodes:Nodes):Nodes{
 const out:Nodes={},queue=[root];
 while(queue.length){const id=queue.pop()!;if(out[id])continue;out[id]=nodes[id];queue.push(...constructionInputs(nodes[id]));}
 return out;
}
const sheetVersion=(nodes:Nodes)=>Object.values(nodes).some(node=>node.kind==='exact-feature'&&needsSheetMetalVersion(node))?SHEET_METAL_DOCUMENT_VERSION:0;
const documentOf=({root,nodes}:Built,version:number):CadDocument=>({format:'brickwright-cad',id:newId(),version:Math.max(version,FACE_PROVENANCE_DOCUMENT_VERSION,usesDraftVersion(nodes)?EXACT_DRAFT_DOCUMENT_VERSION:0,sheetVersion(nodes)) as CadDocument['version'],title:'kernelCAD',units:'mm',roots:[root],nodes});
/** Builds the parts' constructions, answering every query and computing every display mesh on the exact kernel. */
export async function buildKernelCADFeatures(features:readonly KcadFeature[],parts:readonly KcadFeaturePart[],program:(source:string)=>CodeProgram,host:ExactCommandHost,version:number,signal?:AbortSignal,names:KcadLabels={births:[],aliases:[],ids:[]}):Promise<{name:string;color?:string;root:string;nodes:Nodes}[]>{
 const documentVersion=Math.max(version,EXACT_FEATURE_DOCUMENT_VERSION,EXACT_EDGE_REFERENCE_DOCUMENT_VERSION),done:Built[]=[],made:(readonly KcadLabel[])[]=[],color='#76b7ce';
 const used=new Set<number>(),need=(text:string)=>{for(const m of text.matchAll(/\bkcadFeature_(\d+)\b/g)){const i=Number(m[1]);if(!used.has(i)){used.add(i);need(features[i].source);}}};
 for(const part of parts)need(part.expression);
 for(const [index,feature] of features.entries()){
  // A feature whose result the script never uses is not built.
  if(!used.has(index)){done.push({root:'',nodes:{}});continue;}
  const refuse=(what:string):never=>{throw at(feature.line,t`Unsupported kernelCAD feature “${what}”`);};
  let base:Built;
  try{base=build(feature.source,done,program,color);}catch(error){throw at(feature.line,error instanceof Error?error.message:String(error));}
  // The kernel may number the side faces of one solid differently from one evaluation to the next, and the edges
  // are named by those numbers. So the result is checked (are the chosen edges gone?) and else built again.
  for(let attempt=1;;attempt++){
  const solid:Built={root:base.root,nodes:{...base.nodes}},chosenEdges:number[]=[];
  const draw=async(root:string)=>{
   const drawn=await host.run({operation:'drawing',document:documentOf({root,nodes:below(root,solid.nodes)},documentVersion),bodies:[root]},signal);
   if(drawn.operation!=='drawing')throw new Error(t('The exact kernel returned an unexpected result.'));
   if(!drawn.bodies.length)throw at(feature.line,drawn.failures[0]?.message??t('The exact kernel returned an unexpected result.'));
   return drawn.bodies[0];
  };
  const lineage=(origin:string,from=feature.source)=>inKcadLineage(from,origin,features),id=(text:string)=>names.ids[Number(/^shape-(\d+)$/.exec(text)?.[1]??0)-1];
  const topology=new Topology(await draw(solid.root),refuse,{labels:labelsIn(feature.source,names.births,features,made),aliases:names.aliases.filter(a=>lineage(a.origin)),made:id,is:text=>id(text)===feature.source,derived:(from,origin)=>lineage(origin,from)});
  if(feature.place){
   const {cutters,labels}=placedCutters(topology,feature.place,refuse);made[index]=labels;
   try{done.push(build(`${feature.operation==='pad'?'union':'subtract'}(${feature.source}, ${cutters.join(', ')})`,done,program,color));}catch(error){throw at(feature.line,error instanceof Error?error.message:String(error));}
   break;
  }
  const name={fillet:t('Fillet'),chamfer:t('Chamfer'),shell:t('Shell'),draft:t('Draft'),bend:t('Bend')}[feature.operation as 'bend'];
  const steps:(Omit<Partial<ExactFeatureSettings>,'size'>&{size:ExactFeatureSettings['size']})[]=[];
  if(feature.bend)steps.push(...await kcadBendSteps(feature.bend,solid.root,solid.nodes,draw,refuse));
  else if(feature.operation==='draft')steps.push(draftStep(topology,feature.draft!,refuse));
  else if(feature.operation==='shell'){
   const openFaces=feature.open!.flatMap(query=>'label' in query?[topology.faceOf(query,'shape.shell')]:topology.facesOf(query)).map((i):ExactFaceChoice=>{
    // The document names an open face by its outward normal, the outermost one where there are several.
    const face=topology.faces[i],same=topology.faces.flatMap((f,k)=>f.plane&&dot(f.normal,face.normal)>1-1e-9?[k]:[]);
    // Where a normal does not single it out, its name does (document version 60).
    if(!face.plane||same.some(k=>k!==i&&dot(sub(topology.faces[k].center,face.center),face.normal)>-1e-6))return topology.named(i)??refuse('shell open at a face without a name of its own');
    return {faceNormal:face.normal.map(v=>Math.abs(v)<1e-12?0:v) as Vec3,...(same.length>1?{outermost:true as const}:{})};
   });
   // kernelCAD extends the faces of an outward shell until they meet.
   steps.push({size:feature.wall!,openFaces,...(feature.outward?{direction:'outward' as const,corners:'sharp' as const}:{})});
  }else{
   const taken=new Set<number>(),leg=feature.leg&&chamferLeg(topology,feature.leg,refuse);
   for(const {size,edges} of feature.groups!){
    const chosen=topology.edgesOf(edges).filter(i=>!taken.has(i));
    if(!chosen.length)refuse(`${feature.operation} edge query that matches no edge`);
    for(const i of chosen){taken.add(i);chosenEdges.push(i);}
    if('all' in edges){steps.push({size,edges:'all',...leg});continue;}
    const references=chosen.length<=MAX_EXACT_EDGE_REFERENCES?topology.references(chosen):undefined;
    if(!references)return refuse(chosen.length>MAX_EXACT_EDGE_REFERENCES?`${feature.operation} of more than ${MAX_EXACT_EDGE_REFERENCES} edges`:`${feature.operation} of edges at an earlier fillet, chamfer or shell`);
    steps.push({size,edges:{references},...leg});
   }
  }
  for(const step of steps){const id=newId();solid.nodes[id]={id,kind:'exact-feature',featureVersion:1,name,color,source:solid.root,operation:feature.operation,transform:identityTransform(),...step,...(step.operation==='sheet'?{name:t('Sheet')}:{})} as unknown as SolidNode;solid.root=id;}
  const ids=Object.values(solid.nodes).filter(node=>node.kind==='exact-feature'&&!node.display).map(node=>node.id),document=documentOf(solid,documentVersion);
  let shown;try{shown=await host.run({operation:'feature-display',document,bodies:ids},signal);}catch(error){if(signal?.aborted)throw error;if(attempt<4&&error instanceof Error&&steps.some(s=>typeof s.edges==='object'))continue;throw at(feature.line,`${name}: ${error instanceof Error?error.message:String(error)}`);}
  if(shown.operation!=='feature-display')throw new Error(t('The exact kernel returned an unexpected result.'));
  for(const {id,display} of shown.features){if(display.sourceKey!==exactFeatureKey(document,id))throw new Error(t('The exact kernel returned an unexpected result.'));solid.nodes[id]={...solid.nodes[id],display} as SolidNode;}
  if(steps.some(s=>typeof s.edges==='object')&&!topology.gone(chosenEdges,solid.nodes[solid.root] as ExactFeature)){
   if(attempt<4)continue;
   refuse(`${feature.operation} of edges that the exact kernel does not find again with certainty`);
  }
  done.push(solid);break;
  }
 }
 return parts.map(part=>({name:part.name,...(part.color?{color:part.color}:{}),...build(part.expression,done,program,part.color??color)}));
}
