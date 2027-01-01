// SPDX-License-Identifier: BSD-3-Clause
// The topology of an OpenCASCADE ASCII .brep file ("CASCADE Topology V1/V2/V3"), as FreeCAD stores
// every shape: its locations, 3D curves and shape records, enough to number the faces, edges and
// vertices the way FreeCAD names them ("Edge7": the 7th distinct edge met walking the shape depth
// first) and to give each edge its ends and middle in the file's coordinates. The exact solid
// itself is read by the exact kernel (importBrepBodies); this reader builds no geometry.
//
// Original CrispCAD code, written on 2026-12-15 from the public description of the format
// ("BRep Format", OpenCASCADE documentation, dox/specification/brep_format.md) and from .brep files
// written by FreeCAD and by smlibwasm, read as data. No OpenCASCADE or FreeCAD source code was read.
import {t} from '@brickwright/cad-core';

export type Vec3=[number,number,number];
/** A rigid motion as a 3 × 4 matrix, rows first (the format's location record 1). */
export type Matrix34=readonly [number,number,number,number,number,number,number,number,number,number,number,number];
export const IDENTITY_34:Matrix34=[1,0,0,0,0,1,0,0,0,0,1,0];

export class BrepFormatError extends Error{constructor(message:string){super(message);this.name='BrepFormatError';}}

export type BrepShapeType='Ve'|'Ed'|'Wi'|'Fa'|'Sh'|'So'|'CS'|'Co';
interface ShapeRecord {
 type:BrepShapeType;
 children:{orientation:'+'|'-'|'i'|'e';shape:number;location:number}[];
 /** Vertex: its point. */
 point?:Vec3;
 /** Edge: its 3D curve, the curve's own location and its range; degenerated edges have none. */
 curve?:{index:number;location:number;first:number;last:number};
 degenerated?:boolean;
 /** Face: its surface number (kept for completeness). */
 surface?:number;
}
type Curve=
 |{kind:'line';p:Vec3;d:Vec3}
 |{kind:'circle';p:Vec3;x:Vec3;y:Vec3;r:number}
 |{kind:'ellipse';p:Vec3;x:Vec3;y:Vec3;r1:number;r2:number}
 |{kind:'parabola';p:Vec3;x:Vec3;y:Vec3;f:number}
 |{kind:'hyperbola';p:Vec3;x:Vec3;y:Vec3;kx:number;ky:number}
 |{kind:'bezier';poles:Vec3[];weights:number[]}
 |{kind:'bspline';degree:number;poles:Vec3[];weights:number[];knots:number[]}
 |{kind:'trimmed';base:Curve}
 |{kind:'offset';base:Curve};

export interface BrepEdge {
 /** 1-based, as FreeCAD's "Edge<n>". */
 readonly index:number;
 readonly curve:string;
 /** Start, middle and end in the file's coordinates; the middle is undefined when the curve
  * cannot be evaluated here (offset curves). */
 readonly start:Vec3;readonly middle?:Vec3;readonly end:Vec3;
 readonly degenerated:boolean;
}
export interface BrepTopology {
 readonly version:1|2|3;
 readonly edges:readonly BrepEdge[];
 /** 1-based edge indices on each face (indexed by 0-based FreeCAD Face<n> order). */
 readonly faceEdges:readonly (readonly number[])[];
 readonly faces:number;
 readonly vertices:number;
 readonly solids:number;
 readonly shells:number;
 /** The type of the file's root shape. */
 readonly root:BrepShapeType;
}

const SHAPE_TYPES=new Set(['Ve','Ed','Wi','Fa','Sh','So','CS','Co']);

class Tokens{
 at=0;
 readonly list:string[]=[];
 /** The line of each token. */
 readonly lines:number[]=[];
 constructor(text:string){
  text.split('\n').forEach((line,i)=>{for(const token of line.split(/\s+/))if(token){this.list.push(token);this.lines.push(i);}});
 }
 /** How many tokens the line of token `index` holds. */
 lineLength(index:number):number{const line=this.lines[index];if(line===undefined)return 0;let n=0;for(let i=index;i<this.list.length&&this.lines[i]===line;i++)n++;for(let i=index-1;i>=0&&this.lines[i]===line;i--)n++;return n;}
 next():string{const v=this.list[this.at++];if(v===undefined)throw new BrepFormatError(t('The .brep shape is cut short.'));return v;}
 peek(){return this.list[this.at];}
 num():number{const s=this.next(),n=Number(s);if(!Number.isFinite(n))throw new BrepFormatError(t`The .brep shape is malformed: ${s.slice(0,40)} is not a number.`);return n;}
 int():number{const n=this.num();if(!Number.isInteger(n))throw new BrepFormatError(t`The .brep shape is malformed: ${String(n)} is not a whole number.`);return n;}
 vec():Vec3{return [this.num(),this.num(),this.num()];}
 find(word:string):boolean{const i=this.list.indexOf(word,this.at);if(i<0)return false;this.at=i+1;return true;}
}

const mul=(a:Matrix34,b:Matrix34):Matrix34=>{
 const o:number[]=[];
 for(let r=0;r<3;r++){
  for(let c=0;c<3;c++)o.push(a[r*4]*b[c]+a[r*4+1]*b[4+c]+a[r*4+2]*b[8+c]);
  o.push(a[r*4]*b[3]+a[r*4+1]*b[7]+a[r*4+2]*b[11]+a[r*4+3]);
 }
 return o as unknown as Matrix34;
};
/** The inverse of a rigid motion (possibly scaled uniformly). */
const inverse=(m:Matrix34):Matrix34=>{
 const s2=m[0]*m[0]+m[4]*m[4]+m[8]*m[8]||1;
 const r=[m[0]/s2,m[4]/s2,m[8]/s2,m[1]/s2,m[5]/s2,m[9]/s2,m[2]/s2,m[6]/s2,m[10]/s2];
 const tr=[m[3],m[7],m[11]];
 return [r[0],r[1],r[2],-(r[0]*tr[0]+r[1]*tr[1]+r[2]*tr[2]),r[3],r[4],r[5],-(r[3]*tr[0]+r[4]*tr[1]+r[5]*tr[2]),r[6],r[7],r[8],-(r[6]*tr[0]+r[7]*tr[1]+r[8]*tr[2])];
};
export const applyMatrix=(m:Matrix34,p:Vec3):Vec3=>[m[0]*p[0]+m[1]*p[1]+m[2]*p[2]+m[3],m[4]*p[0]+m[5]*p[1]+m[6]*p[2]+m[7],m[8]*p[0]+m[9]*p[1]+m[10]*p[2]+m[11]];
const add=(a:Vec3,b:Vec3,s=1):Vec3=>[a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s];

function readLocations(tokens:Tokens):Matrix34[]{
 if(!tokens.find('Locations'))throw new BrepFormatError(t('The .brep shape has no Locations section.'));
 const count=tokens.int(),out:Matrix34[]=[];
 for(let i=0;i<count;i++){
  const kind=tokens.int();
  if(kind===1){const m:number[]=[];for(let k=0;k<12;k++)m.push(tokens.num());out.push(m as unknown as Matrix34);}
  else if(kind===2){
   let m=IDENTITY_34;
   for(;;){
    const index=tokens.int();if(index===0)break;
    const power=tokens.int(),base=out[index-1];
    if(!base||Math.abs(power)>64)throw new BrepFormatError(t('The .brep shape is malformed: a location refers to a later one.'));
    const factor=power<0?inverse(base):base;
    for(let p=0;p<Math.abs(power);p++)m=mul(m,factor);
   }
   out.push(m);
  }else throw new BrepFormatError(t`The .brep shape is malformed: location record ${String(kind)}.`);
 }
 return out;
}

function readCurve(tokens:Tokens,depth=0):Curve{
 if(depth>8)throw new BrepFormatError(t('The .brep shape is malformed: curves nest too deeply.'));
 const code=tokens.int();
 switch(code){
  case 1:return {kind:'line',p:tokens.vec(),d:tokens.vec()};
  case 2:{const p=tokens.vec();tokens.vec();const x=tokens.vec(),y=tokens.vec();return {kind:'circle',p,x,y,r:tokens.num()};}
  case 3:{const p=tokens.vec();tokens.vec();const x=tokens.vec(),y=tokens.vec();return {kind:'ellipse',p,x,y,r1:tokens.num(),r2:tokens.num()};}
  case 4:{const p=tokens.vec();tokens.vec();const x=tokens.vec(),y=tokens.vec();return {kind:'parabola',p,x,y,f:tokens.num()};}
  case 5:{const p=tokens.vec();tokens.vec();const x=tokens.vec(),y=tokens.vec();return {kind:'hyperbola',p,x,y,kx:tokens.num(),ky:tokens.num()};}
  case 6:{
   const rational=tokens.int()===1,degree=tokens.int();
   if(degree<1||degree>25)throw new BrepFormatError(t('The .brep shape is malformed: a Bezier curve degree.'));
   const poles:Vec3[]=[],weights:number[]=[];
   for(let i=0;i<=degree;i++){poles.push(tokens.vec());weights.push(rational?tokens.num():1);}
   return {kind:'bezier',poles,weights};
  }
  case 7:{
   const rational=tokens.int()===1;tokens.int();
   const degree=tokens.int(),count=tokens.int(),knotCount=tokens.int();
   if(degree<1||degree>25||count<2||count>1_000_000||knotCount<2||knotCount>1_000_000)throw new BrepFormatError(t('The .brep shape is malformed: a B-spline curve.'));
   const poles:Vec3[]=[],weights:number[]=[],knots:number[]=[];
   for(let i=0;i<count;i++){poles.push(tokens.vec());weights.push(rational?tokens.num():1);}
   for(let i=0;i<knotCount;i++){const u=tokens.num(),m=tokens.int();if(m<1||m>26)throw new BrepFormatError(t('The .brep shape is malformed: a knot multiplicity.'));for(let k=0;k<m;k++)knots.push(u);}
   return {kind:'bspline',degree,poles,weights,knots};
  }
  case 8:tokens.num();tokens.num();return {kind:'trimmed',base:readCurve(tokens,depth+1)};
  case 9:tokens.num();tokens.vec();return {kind:'offset',base:readCurve(tokens,depth+1)};
  default:throw new BrepFormatError(t`The .brep shape is malformed: 3D curve record ${String(code)}.`);
 }
}

/** A point of a curve, or undefined where this reader does not evaluate it. */
function evaluate(curve:Curve,u:number):Vec3|undefined{
 switch(curve.kind){
  case 'line':return add(curve.p,curve.d,u);
  case 'circle':return add(add(curve.p,curve.x,curve.r*Math.cos(u)),curve.y,curve.r*Math.sin(u));
  case 'ellipse':return add(add(curve.p,curve.x,curve.r1*Math.cos(u)),curve.y,curve.r2*Math.sin(u));
  case 'parabola':return add(add(curve.p,curve.x,u*u/(4*curve.f)),curve.y,u);
  case 'hyperbola':return add(add(curve.p,curve.x,curve.kx*Math.cosh(u)),curve.y,curve.ky*Math.sinh(u));
  case 'trimmed':return evaluate(curve.base,u);
  case 'offset':return undefined;
  case 'bezier':{
   const m=curve.poles.length-1;let w=0;const p:Vec3=[0,0,0];
   for(let i=0;i<=m;i++){let c=1;for(let k=1;k<=i;k++)c=c*(m-k+1)/k;const b=c*u**i*(1-u)**(m-i)*curve.weights[i];w+=b;for(let a=0;a<3;a++)p[a]+=curve.poles[i][a]*b;}
   return w?[p[0]/w,p[1]/w,p[2]/w]:undefined;
  }
  case 'bspline':{
   // de Boor on homogeneous points.
   const {degree:d,knots:U,poles,weights}=curve,n=poles.length;
   if(U.length!==n+d+1)return undefined;
   let k=d;while(k<n-1&&u>=U[k+1])k++;
   const pts=[];for(let j=0;j<=d;j++){const i=k-d+j,w=weights[i];pts.push([poles[i][0]*w,poles[i][1]*w,poles[i][2]*w,w]);}
   for(let r=1;r<=d;r++)for(let j=d;j>=r;j--){
    const i=k-d+j,den=U[i+d-r+1]-U[i],alpha=den?(u-U[i])/den:0;
    for(let a=0;a<4;a++)pts[j][a]=(1-alpha)*pts[j-1][a]+alpha*pts[j][a];
   }
   const h=pts[d];return h[3]?[h[0]/h[3],h[1]/h[3],h[2]/h[3]]:undefined;
  }
 }
}

function readShapes(tokens:Tokens,version:1|2|3,triangulations:boolean):{records:ShapeRecord[];root:{shape:number;location:number;orientation:string}}{
 // Since version 2 a curve on a surface may be followed by its end points in the surface's
 // parameters, on a line of four numbers of their own. Some writers leave them out, so they are
 // taken when such a line follows (a line of four that starts with 6 is a polygon on a
 // triangulation when the file has triangulations).
 const uvPoints=()=>{
  if(version<2||tokens.lineLength(tokens.at)!==4)return;
  if(triangulations&&tokens.peek()==='6')return;
  for(let k=0;k<4;k++)tokens.num();
 };
 if(!tokens.find('TShapes'))throw new BrepFormatError(t('The .brep shape has no TShapes section.'));
 const count=tokens.int();
 if(count<1||count>5_000_000)throw new BrepFormatError(t('The .brep shape is malformed: its shape count.'));
 const records:ShapeRecord[]=[];
 for(let i=0;i<count;i++){
  const type=tokens.next();
  if(!SHAPE_TYPES.has(type))throw new BrepFormatError(t`The .brep shape is malformed: ${type.slice(0,20)} is not a shape type.`);
  const record:ShapeRecord={type:type as BrepShapeType,children:[]};
  if(type==='Ve'){
   tokens.num();record.point=tokens.vec();
   for(;;){
    tokens.num();const kind=tokens.int();
    if(kind===0)break;
    if(kind===1){tokens.int();tokens.int();}
    else if(kind===2){tokens.int();tokens.int();tokens.int();}
    else if(kind===3){tokens.num();tokens.int();tokens.int();}
    else throw new BrepFormatError(t`The .brep shape is malformed: vertex representation ${String(kind)}.`);
   }
  }else if(type==='Ed'){
   tokens.num();tokens.int();tokens.int();record.degenerated=tokens.int()===1;
   for(;;){
    const kind=tokens.int();
    if(kind===0)break;
    if(kind===1){const index=tokens.int(),location=tokens.int(),first=tokens.num(),last=tokens.num();record.curve??={index,location,first,last};}
    else if(kind===2){tokens.int();tokens.int();tokens.int();tokens.num();tokens.num();uvPoints();}
    else if(kind===3){
     // Writers glue the second curve number to the continuity ("8CN").
     tokens.int();const second=tokens.next();
     if(!/^\d+(C0|C1|C2|C3|CN|G1|G2)$/.test(second)){if(!/^\d+$/.test(second))throw new BrepFormatError(t`The .brep shape is malformed: ${second.slice(0,20)} is not a curve number.`);tokens.next();}
     tokens.int();tokens.int();tokens.num();tokens.num();uvPoints();
    }
    else if(kind===4){tokens.next();tokens.int();tokens.int();tokens.int();tokens.int();}
    else if(kind===5){tokens.int();tokens.int();}
    else if(kind===6){tokens.int();tokens.int();tokens.int();}
    else if(kind===7){tokens.int();tokens.int();tokens.int();tokens.int();}
    else throw new BrepFormatError(t`The .brep shape is malformed: edge representation ${String(kind)}.`);
   }
  }else if(type==='Fa'){
   tokens.int();tokens.num();record.surface=tokens.int();tokens.int();
   if(tokens.peek()==='2'){tokens.next();tokens.int();}
  }
  const flags=tokens.next();
  if(!/^[01]{7}$/.test(flags))throw new BrepFormatError(t`The .brep shape is malformed: shape flags ${flags.slice(0,20)}.`);
  for(;;){
   const ref=tokens.next();
   if(ref==='*')break;
   const match=/^([+\-ie])(\d+)$/.exec(ref);
   if(!match)throw new BrepFormatError(t`The .brep shape is malformed: sub-shape ${ref.slice(0,20)}.`);
   const location=tokens.int();
   record.children.push({orientation:match[1] as '+'|'-'|'i'|'e',shape:Number(match[2]),location});
  }
  records.push(record);
 }
 const ref=tokens.next(),match=/^([+\-ie])(\d+)$/.exec(ref);
 if(!match)throw new BrepFormatError(t('The .brep shape has no root shape.'));
 return {records,root:{orientation:match[1],shape:Number(match[2]),location:tokens.int()}};
}

const decoder=new TextDecoder('latin1');

/** Read the topology of an ASCII .brep file. Refuses (BrepFormatError) binary files and what does not
 * follow the format. */
export function readBrepTopology(data:string|Uint8Array):BrepTopology{
 const text=typeof data==='string'?data:decoder.decode(data);
 const header=/CASCADE Topology V([123]),/.exec(text.slice(0,4096));
 if(!header)throw new BrepFormatError(t('The shape is not an OpenCASCADE ASCII .brep file.'));
 const version=Number(header[1]) as 1|2|3;
 const tokens=new Tokens(text.slice(header.index));
 const locations=readLocations(tokens);
 const location=(i:number):Matrix34=>{if(i===0)return IDENTITY_34;const m=locations[i-1];if(!m)throw new BrepFormatError(t`The .brep shape is malformed: location ${String(i)} does not exist.`);return m;};
 if(!tokens.find('Curves'))throw new BrepFormatError(t('The .brep shape has no Curves section.'));
 const curveCount=tokens.int(),curves:Curve[]=[];
 for(let i=0;i<curveCount;i++)curves.push(readCurve(tokens));
 const triangulations=/^Triangulations\s+([1-9]\d*)/m.test(text);
 const {records,root}=readShapes(tokens,version,triangulations);
 const at=(n:number)=>{const r=records[records.length-n];if(!r||n<1)throw new BrepFormatError(t`The .brep shape is malformed: shape ${String(n)} does not exist.`);return r;};
 // Walk depth first, as FreeCAD numbers sub-shapes: a shape met again with the same location is the
 // same element.
 const seen={Ed:new Map<string,number>(),Fa:new Map<string,number>(),Ve:new Set<string>(),So:new Set<string>(),Sh:new Set<string>()};
 const edges:BrepEdge[]=[],faceEdges:number[][]=[];
 const key=(n:number,m:Matrix34)=>`${n}|${m.map(v=>Math.round(v*1e9)/1e9).join(',')}`;
 let visits=0;
 const visit=(n:number,m:Matrix34,depth:number,activeFace=-1)=>{
  if(++visits>20_000_000||depth>64)throw new BrepFormatError(t('The .brep shape is malformed: its shapes nest too deeply.'));
  const record=at(n),k=key(n,m);
  if(record.type==='Ed'){
   const existing=seen.Ed.get(k);
   if(existing!==undefined){
    if(activeFace>=0&&!faceEdges[activeFace].includes(existing+1))faceEdges[activeFace].push(existing+1);
    return;
   }
   const edgeIdx=edges.length;
   seen.Ed.set(k,edgeIdx);
   const ends=record.children.filter(c=>c.orientation==='+'||c.orientation==='-').map(c=>({forward:c.orientation==='+',point:applyMatrix(mul(m,location(c.location)),at(c.shape).point??[0,0,0])}));
   const start=ends.find(e=>e.forward)?.point??ends[0]?.point,end=ends.find(e=>!e.forward)?.point??start;
   let middle:Vec3|undefined,curveKind='none';
   if(record.curve){
    const curve=curves[record.curve.index-1];
    if(curve){
     curveKind=curve.kind==='trimmed'?curve.base.kind:curve.kind;
     const p=evaluate(curve,(record.curve.first+record.curve.last)/2);
     if(p)middle=applyMatrix(mul(m,location(record.curve.location)),p);
    }
   }
   if(start&&end){
    edges.push({index:edgeIdx+1,curve:curveKind,start,end,...(middle?{middle}:{}),degenerated:!!record.degenerated});
    if(activeFace>=0)faceEdges[activeFace].push(edgeIdx+1);
   }
   for(const c of record.children)visit(c.shape,mul(m,location(c.location)),depth+1,activeFace);
   return;
  }
  let nextFace=activeFace;
  if(record.type==='Fa'){
   const existing=seen.Fa.get(k);
   if(existing!==undefined)nextFace=existing;
   else{nextFace=faceEdges.length;seen.Fa.set(k,nextFace);faceEdges.push([]);}
  }
  else if(record.type==='Ve')seen.Ve.add(k);
  else if(record.type==='So')seen.So.add(k);
  else if(record.type==='Sh')seen.Sh.add(k);
  for(const c of record.children)visit(c.shape,mul(m,location(c.location)),depth+1,nextFace);
 };
 visit(root.shape,location(root.location),0);
 return {version,edges,faceEdges,faces:seen.Fa.size,vertices:seen.Ve.size,solids:seen.So.size,shells:seen.Sh.size,root:at(root.shape).type};
}
