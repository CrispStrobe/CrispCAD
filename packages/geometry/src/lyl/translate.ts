// SPDX-License-Identifier: BSD-3-Clause
// Layerling projects (.lyl) as a CrispCAD document fragment: the current state's objects with
// their names, colours, solid/hole roles and placements; native shapes as CrispCAD's matching
// primitives and shape generators (editable), groups as solid/hole unions of their parts,
// bundles as assembly groups, imported meshes and baked results as mesh bodies. Everything that
// does not carry over is counted in the report by kind, never dropped silently.
//
// Placement, as Layerling stores it (y up): an object's `x` and `z` are the middle of its box,
// `elevation` its bottom before turning, `width`/`height`/`depth` its size along x, y and z, and
// it turns about the middle of its box by Rx(rotationX)·Ry(rotation)·Rz(rotationZ). Members of a
// group are placed in the group's frame: from the middle of its bottom, turned with it. CrispCAD
// is z up, so (x, y, z) maps to (x, −z, y), which keeps a right-handed frame and every turn's sense.
//
// Clean-room provenance: original CrispCAD code, written on 2026-12-11 from Layerling's published
// format description `docs/LYL_PROJECT_FORMAT.md` and documentation (henmedia/layerling at commit
// 1ddfbe1beb87f91adf29d1c5d50222186b4bf462), with field names and conventions observed as data in
// .lyl, STL and 3MF files saved by the public layerling.com app (1.198.0). No Layerling code was
// read or used. See docs/LYL-IMPORT.md.
import {createDocument,newId,t,eulerFromMatrix,checkGenerator,defaultGenerator} from '@brickwright/cad-core';
import type {CadDocument,GeneratorRecipe,SolidNode,Transform,Vec3} from '@brickwright/cad-core';
import {importSTL} from '../files.js';
import {importMeshFile} from '../mesh-formats.js';
import {LylError,LYL_LIMITS_DESKTOP,readLylProject} from './project.js';
import type {LylLimits,LylNode,LylProject} from './project.js';

/** Builds a shape generator's document (the editor's createPresetDocument): one root node. */
export type LylPresetBuilder=(recipe:GeneratorRecipe,title:string)=>CadDocument;
export interface LylImportOptions {readonly limits?:LylLimits;readonly generated?:LylPresetBuilder}
/** What was carried over and what not, by kind. */
export interface LylImportReport {
 readonly project:string;
 readonly formatVersion:number;
 readonly createdWithVersion?:string;
 /** Top-level bodies added. */
 readonly bodies:number;
 /** Objects that became CrispCAD primitives or shape generators (editable). */
 readonly editable:number;
 /** Objects that became mesh bodies (imported meshes, baked results). */
 readonly meshes:number;
 /** Groups rebuilt from their parts as solid/hole unions (or intersections). */
 readonly groups:number;
 /** Bundles that became assembly groups. */
 readonly bundles:number;
 /** Hidden top-level objects, imported suppressed. */
 readonly suppressed:number;
 /** Not carried over: one row per kind, with how many and the first few object names. */
 readonly skipped:readonly LylReportRow[];
 /** Carried over with something left out (a setting, a rounding): one row per kind. */
 readonly simplified:readonly LylReportRow[];
}
export interface LylReportRow {readonly kind:string;readonly count:number;readonly names:readonly string[]}
export interface LylImport {readonly fragment:CadDocument;readonly report:LylImportReport;readonly ids?:never}

// ---- Frames (Layerling's y-up world, row-major 3×3) ----
type M3=number[];
const I3:M3=[1,0,0,0,1,0,0,0,1];
const mul=(a:M3,b:M3):M3=>{const o=new Array(9).fill(0);for(let i=0;i<3;i++)for(let j=0;j<3;j++)for(let k=0;k<3;k++)o[i*3+j]+=a[i*3+k]*b[k*3+j];return o;};
const apply=(m:M3,v:Vec3):Vec3=>[m[0]*v[0]+m[1]*v[1]+m[2]*v[2],m[3]*v[0]+m[4]*v[1]+m[5]*v[2],m[6]*v[0]+m[7]*v[1]+m[8]*v[2]];
const add=(a:Vec3,b:Vec3):Vec3=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const transpose=(m:M3):M3=>[m[0],m[3],m[6],m[1],m[4],m[7],m[2],m[5],m[8]];
function axis(which:'x'|'y'|'z',degrees:number):M3{
 const a=degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 return which==='x'?[1,0,0,0,c,-s,0,s,c]:which==='y'?[c,0,s,0,1,0,-s,0,c]:[c,-s,0,s,c,0,0,0,1];
}
/** Layerling (x, y up, z) to CrispCAD (x, y, z up): (x, −z, y). A proper rotation. */
const M:M3=[1,0,0,0,0,-1,0,1,0];
const toCad=(v:Vec3):Vec3=>apply(M,v);
const clean=(v:number)=>Math.abs(v)<1e-9?0:Number(v.toFixed(9));
interface Frame {readonly origin:Vec3;readonly R:M3;readonly scale:Vec3}
const WORLD:Frame={origin:[0,0,0],R:I3,scale:[1,1,1]};

// ---- Definitions ----
type Def=Record<string,unknown>;
const num=(d:Def,key:string,fallback=0)=>typeof d[key]==='number'&&Number.isFinite(d[key])?d[key] as number:fallback;
const colorOf=(d:Def)=>typeof d.color==='string'&&/^#[0-9a-fA-F]{6}$/.test(d.color)?d.color.toLowerCase():'#9aa7b4';
const nameOf=(d:Def,fallback:string)=>(typeof d.name==='string'&&d.name.trim()?d.name.trim():fallback).replace(/[\u0000-\u001f]/g,' ').slice(0,150);
/** Keys every object has, read by the placement or harmless. */
const COMMON=new Set(['id','name','kind','color','x','z','elevation','size','width','depth','height','rotation','rotationX','rotationZ','locked','hidden','hole','steps','segments','transparent']);
/** Values that mean "nothing set". */
const neutral=(v:unknown)=>v===undefined||v===null||v===false||v===0||v===''||(Array.isArray(v)&&!v.length)||(typeof v==='object'&&v!==null&&!Array.isArray(v)&&!Object.keys(v).length);

interface Built {readonly node:Record<string,unknown>;readonly mesh?:boolean;readonly scale?:Vec3;readonly local?:M3;readonly version?:number;readonly preset?:boolean}
/** Native shape kinds with a CrispCAD counterpart, the definition keys each reads, and how. */
interface KindMap {readonly keys:readonly string[];build(d:Def,w:number,h:number,dp:number,preset:(recipe:GeneratorRecipe)=>Built|undefined):Built|undefined}
const generator=(preset:string,values:Record<string,number>):GeneratorRecipe=>{const base=defaultGenerator(preset)!;return checkGenerator({...base,values:{...base.values,...values}});};
/** Round generated shapes: 32 sides (Layerling's own default is 24–32); primitives keep 64. */
const SEGMENTS=32;
const KINDS:Record<string,KindMap>={
 box:{keys:['radius'],build:(_d,w,h,dp)=>({node:{kind:'box',size:[w,dp,h]}})},
 cylinder:{keys:[],build:(_d,w,h,dp,preset)=>Math.abs(w-dp)<1e-9?{node:{kind:'cylinder',radius:w/2,height:h,segments:64}}:preset(generator('ellipse',{width:w,depth:dp,height:h,segments:SEGMENTS}))},
 ellipse:{keys:[],build:(_d,w,h,dp,preset)=>preset(generator('ellipse',{width:w,depth:dp,height:h,segments:SEGMENTS}))},
 sphere:{keys:[],build:(_d,w,h,dp)=>({node:{kind:'sphere',radius:w/2,segments:48},scale:[1,dp/w,h/w]})},
 cone:{keys:['topRadius','baseRadius'],build:(d,w,h,dp,preset)=>{
  const base=num(d,'baseRadius',w/2),top=base>0?num(d,'topRadius',0)/base*w/2:0;
  const built=top>1e-9?preset(generator('frustum',{bottomDiameter:w,topDiameter:2*top,height:h,segments:SEGMENTS})):preset(generator('cone',{diameter:w,height:h,segments:SEGMENTS}));
  return built&&{...built,scale:[1,dp/w,1]};
 }},
 halfSphere:{keys:[],build:(_d,w,h,dp,preset)=>{const built=preset(generator('hemisphere',{radius:w/2,profileSegments:16,segments:SEGMENTS}));return built&&{...built,scale:[1,dp/w,h/(w/2)]};}},
 paraboloid:{keys:[],build:(_d,w,h,dp,preset)=>{const built=preset(generator('paraboloid',{diameter:w,height:h,profileSegments:16,segments:SEGMENTS}));return built&&{...built,scale:[1,dp/w,1]};}},
 torus:{keys:['torusTubeRatio'],build:(d,w,h,dp,preset)=>{
  const tube=h/2,major=w/2-tube;if(!(major>tube*0.05))return undefined;
  const built=preset(generator('torus',{majorRadius:major,tubeRadius:tube,segments:SEGMENTS,tubeSegments:24}));return built&&{...built,scale:[1,dp/w,1]};
 }},
 tube:{keys:['bevel'],build:(d,w,h,dp,preset)=>{const wall=num(d,'bevel',w/4);if(!(wall>0&&wall<w/2))return undefined;const built=preset(generator('tube',{outerDiameter:w,wallThickness:wall,height:h,segments:SEGMENTS}));return built&&{...built,scale:[1,dp/w,1]};}},
 polygon:{keys:['sides','polygonRoof'],build:(d,w,h,dp,preset)=>{
  const sides=Math.round(num(d,'sides',6));if(sides<3||sides>32)return undefined;
  // The polygon generator has a corner towards −y; scaled to the box Layerling gives it.
  const built=preset(generator('polygon',{diameter:2,height:h,sides}));if(!built)return undefined;
  const xs=Array.from({length:sides},(_,i)=>Math.sin(2*Math.PI*i/sides)),ys=Array.from({length:sides},(_,i)=>-Math.cos(2*Math.PI*i/sides));
  const sx=Math.max(...xs)-Math.min(...xs),sy=Math.max(...ys)-Math.min(...ys);
  return {...built,scale:[w/sx,dp/sy,1]};
 }},
 pyramid:{keys:['sides','topWidth','topDepth'],build:(d,w,h,dp,preset)=>{
  const sides=Math.round(num(d,'sides',4)),tw=Math.max(0,num(d,'topWidth',0)),td=Math.max(0,num(d,'topDepth',0));
  if(sides<3||sides>32)return undefined;
  if(sides===4&&tw===0&&td===0)return preset(generator('pyramid',{width:w,depth:dp,height:h}));
  return {node:pyramidMesh(w,dp,h,sides,tw,td),mesh:true};
 }},
 roundRoof:{keys:[],build:(d,w,h,dp)=>({node:roundRoofMesh(w,dp,h,Math.max(12,Math.min(64,Math.round(num(d,'segments',SEGMENTS))))),mesh:true})},
 text:{keys:['text','font','bevel'],build:(d,_w,h,dp,preset)=>{
  const raw=typeof d.text==='string'?d.text.replace(/[\u0000-\u001f]/g,' ').trim():'';
  if(!raw||[...raw].length>48)return undefined;
  const f=String(d.font??'').toLowerCase();
  const font:GeneratorRecipe['font']=/serif/.test(f)?'serif':/mono/.test(f)?'mono':/block/.test(f)&&/^[A-Z0-9 .-]{1,24}$/i.test(raw)?'block':'sans';
  const textHeight=Math.min(40,Math.max(3,dp)),textDepth=Math.min(8,Math.max(0.5,h));
  const base=defaultGenerator('text')!;
  const built=preset(checkGenerator({...base,text:raw,font,values:{...base.values,textHeight,textDepth}}));
  return built&&{...built,scale:[1,dp/textHeight,h/textDepth]};
 }},
 wedge:{keys:[],build:(_d,w,h,dp,preset)=>preset(generator('wedge',{width:w,depth:dp,height:h}))},
 // Layerling rounds the upright edges only (topBottomFillet rounds top and bottom, listed if set);
 // CrispCAD's rounded-box rounds every edge, so the body is built as a prism mesh of that outline.
 roundedBox:{keys:['cornerFillet','roundedBoxQuality'],build:(d,w,h,dp)=>({node:roundedPrism(w,dp,h,Math.min(Math.max(num(d,'cornerFillet',0),0),w/2,dp/2),Math.max(2,Math.min(32,Math.round(num(d,'roundedBoxQuality',8))))),mesh:true})},
 slot:{keys:['bevel'],build:(_d,w,h,dp,preset)=>w>=dp?preset(generator('capsule',{length:w,width:dp,height:h,segments:24})):undefined},
};
/** A closed prism mesh (z up, centred) of a w × d rectangle with its upright corners rounded by r. */
function roundedPrism(w:number,d:number,h:number,r:number,steps:number):Record<string,unknown>{
 const outline:[number,number][]=[];
 const corners:[number,number,number][]=[[w/2-r,d/2-r,0],[-w/2+r,d/2-r,90],[-w/2+r,-d/2+r,180],[w/2-r,-d/2+r,270]];
 for(const [cx,cy,start] of corners)for(let i=0;i<=(r>0?steps:0);i++){const a=(start+90*i/steps)*Math.PI/180;outline.push([cx+r*Math.cos(a),cy+r*Math.sin(a)]);}
 const positions:number[]=[],n=outline.length,z0=-h/2,z1=h/2;
 for(let i=0;i<n;i++){
  const [ax,ay]=outline[i],[bx,by]=outline[(i+1)%n];
  positions.push(0,0,z1,ax,ay,z1,bx,by,z1, 0,0,z0,bx,by,z0,ax,ay,z0, ax,ay,z0,bx,by,z0,bx,by,z1, ax,ay,z0,bx,by,z1,ax,ay,z1);
 }
 return {kind:'mesh',positions:positions.map(clean),indices:indicesFor(positions)};
}
/** A closed N-sided pyramid or frustum mesh (z up, centred) fitted to w × d × h. */
function pyramidMesh(w:number,d:number,h:number,sides:number,topW:number,topD:number):Record<string,unknown>{
 const ring=(rx:number,ry:number):[number,number][]=>{
  if(sides===4)return [[-rx,-ry],[rx,-ry],[rx,ry],[-rx,ry]];
  const raw=Array.from({length:sides},(_,i):[number,number]=>[Math.sin(2*Math.PI*i/sides),-Math.cos(2*Math.PI*i/sides)]);
  const xs=raw.map(p=>p[0]),ys=raw.map(p=>p[1]),mx=(Math.min(...xs)+Math.max(...xs))/2,my=(Math.min(...ys)+Math.max(...ys))/2;
  const sx=(Math.max(...xs)-Math.min(...xs))/2||1,sy=(Math.max(...ys)-Math.min(...ys))/2||1;
  return raw.map(([x,y])=>[(x-mx)/sx*rx,(y-my)/sy*ry]);
 };
 const bot=ring(w/2,d/2),z0=-h/2,z1=h/2,positions:number[]=[];
 const hasTop=topW>1e-9&&topD>1e-9;
 // Bottom cap (outward normal -z: CW from +z).
 for(let i=0;i<sides;i++){const [ax,ay]=bot[i],[bx,by]=bot[(i+1)%sides];positions.push(0,0,z0,bx,by,z0,ax,ay,z0);}
 if(hasTop){
  const top=ring(topW/2,topD/2);
  for(let i=0;i<sides;i++){
   const [ax,ay]=bot[i],[bx,by]=bot[(i+1)%sides],[cx,cy]=top[i],[dx,dy]=top[(i+1)%sides];
   positions.push(ax,ay,z0,bx,by,z0,dx,dy,z1, ax,ay,z0,dx,dy,z1,cx,cy,z1);
   positions.push(0,0,z1,cx,cy,z1,dx,dy,z1);
  }
 }else{
  for(let i=0;i<sides;i++){const [ax,ay]=bot[i],[bx,by]=bot[(i+1)%sides];positions.push(ax,ay,z0,bx,by,z0,0,0,z1);}
 }
 return {kind:'mesh',positions:positions.map(clean),indices:indicesFor(positions)};
}
/** A closed half-cylinder round roof mesh (z up, centred, arch across X, extruded along Y). */
function roundRoofMesh(w:number,d:number,h:number,steps:number):Record<string,unknown>{
 const arc:[number,number][]=Array.from({length:steps+1},(_,i)=>{const a=Math.PI*i/steps;return [(w/2)*Math.cos(a),-h/2+h*Math.sin(a)];});
 const y0=-d/2,y1=d/2,cz=0,positions:number[]=[];
 // Closed cap polygon: arc[0..steps] plus the bottom chord arc[steps] -> arc[0], fanned from interior (0, cz).
 const capLoop=(y:number,flip:boolean)=>{
  for(let i=0;i<steps;i++){
   const [ax,az]=arc[i],[bx,bz]=arc[i+1];
   if(flip)positions.push(0,y,cz, bx,y,bz, ax,y,az);else positions.push(0,y,cz, ax,y,az, bx,y,bz);
  }
  const [lx,lz]=arc[steps],[fx,fz]=arc[0];
  if(flip)positions.push(0,y,cz, fx,y,fz, lx,y,lz);else positions.push(0,y,cz, lx,y,lz, fx,y,fz);
 };
 capLoop(y0,false); // -y cap (outward normal -y)
 capLoop(y1,true);  // +y cap (outward normal +y)
 for(let i=0;i<steps;i++){
  const [ax,az]=arc[i],[bx,bz]=arc[i+1];
  positions.push(ax,y0,az, ax,y1,az, bx,y1,bz, ax,y0,az, bx,y1,bz, bx,y0,bz);
 }
 // Bottom face sharing exact arc[0]=(+w/2,-h/2) and arc[steps]=(-w/2,-h/2) edges (outward normal -z).
 const [fx,fz]=arc[0],[lx,lz]=arc[steps];
 positions.push(lx,y0,lz, fx,y1,fz, fx,y0,fz, lx,y0,lz, lx,y1,lz, fx,y1,fz);
 return {kind:'mesh',positions:positions.map(clean),indices:indicesFor(positions)};
}
/** Settings of a kind that are fine at the value given and otherwise listed as simplified. */
function simplifications(kind:string,d:Def):string[]{
 const out:string[]=[];
 if(kind==='box'&&num(d,'radius')>0)out.push(t('rounded edges'));
 if(['cylinder','ellipse','slot'].includes(kind)&&num(d,'bevel')>0)out.push(t('bevelled edges'));
 if(kind==='roundedBox'&&num(d,'topBottomFillet')>0)out.push(t('rounded top and bottom'));
 return out;
}

interface Context {
 readonly project:LylProject;
 readonly limits:LylLimits;
 readonly generated?:LylPresetBuilder;
 readonly fragment:CadDocument;
 readonly skipped:Map<string,{count:number;names:string[]}>;
 readonly simplified:Map<string,{count:number;names:string[]}>;
 coordinates:number;editable:number;meshes:number;groups:number;bundles:number;version:number;
 readonly groupsOut:{id:string;name:string;members:string[];parent?:string}[];
 readonly suppressed:string[];
}
function note(map:Context['skipped'],kind:string,name:string,count=1){const row=map.get(kind)??{count:0,names:[]};row.count+=count;if(row.names.length<5&&name&&!row.names.includes(name))row.names.push(name);map.set(kind,row);}

/** A node's placement in CrispCAD: middle of its box and its turn; its own frame for members. */
function placement(d:Def,frame:Frame):{centre:Vec3;R:M3;size:Vec3;scaled:boolean;ok:boolean}{
 // A resized group scales its members along its own axes; a member keeps its shape only when it
 // stands square to the group (its turn a signed permutation), else it cannot be placed exactly.
 const local=mul(mul(axis('x',num(d,'rotationX')),axis('y',num(d,'rotation'))),axis('z',num(d,'rotationZ')));
 const s=frame.scale,uniform=Math.abs(s[0]-s[1])<1e-9&&Math.abs(s[1]-s[2])<1e-9;
 let size:Vec3=[num(d,'width'),num(d,'height'),num(d,'depth')],ok=true;
 if(!uniform){
  const square=local.every(v=>Math.abs(v)<1e-9||Math.abs(Math.abs(v)-1)<1e-9);
  if(square){const lt=transpose(local).map(Math.abs);const ls=apply(lt,s);size=[size[0]*ls[0],size[1]*ls[1],size[2]*ls[2]];}else ok=false;
 }else size=[size[0]*s[0],size[1]*s[0],size[2]*s[0]];
 const offset:Vec3=[num(d,'x')*s[0],(num(d,'elevation')+num(d,'height')/2)*s[1],num(d,'z')*s[2]];
 return {centre:add(frame.origin,apply(frame.R,offset)),R:mul(frame.R,local),size,scaled:!uniform||Math.abs(s[0]-1)>1e-9,ok};
}
function cadTransform(centre:Vec3,R:M3,scale:Vec3=[1,1,1],local:M3=I3):Transform{
 const rotation=eulerFromMatrix(mul(mul(mul(M,R),transpose(M)),local) as never) as Vec3;
 return {position:toCad(centre).map(clean) as Vec3,rotation:rotation.map(clean) as Vec3,scale:scale.map(v=>clean(v)) as Vec3};
}

// ---- Meshes ----
/** Layerling's mesh asset (LYLMSH1, or SKFMSH1 from before the rename): an 8-byte magic, the
 * coordinate count, a second count that must be 0 or the same (per-vertex normals, ignored), then
 * the coordinates as little-endian doubles: a triangle soup, y up, x and z centred, bottom at 0.
 * The layout is not in the published description; it was read from files as data, and a file
 * that does not match it exactly is listed instead of guessed at. */
export function readLylMesh(bytes:Uint8Array):number[]|undefined{
 if(bytes.length<16)return undefined;
 const magic=new TextDecoder().decode(bytes.subarray(0,8));if(magic!=='LYLMSH1\0'&&magic!=='SKFMSH1\0')return undefined;
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=view.getUint32(8,true),m=view.getUint32(12,true);
 if(n%9||n===0||(m!==0&&m!==n)||bytes.length!==16+8*(n+m))return undefined;
 const out=new Array<number>(n);for(let i=0;i<n;i++){const v=view.getFloat64(16+8*i,true);if(!Number.isFinite(v)||Math.abs(v)>1e7)return undefined;out[i]=v;}
 return out;
}
function bounds(p:readonly number[]):{min:Vec3;max:Vec3}{const min:Vec3=[Infinity,Infinity,Infinity],max:Vec3=[-Infinity,-Infinity,-Infinity];for(let i=0;i<p.length;i+=3)for(let k=0;k<3;k++){min[k]=Math.min(min[k],p[i+k]);max[k]=Math.max(max[k],p[i+k]);}return {min,max};}
/** CrispCAD mesh positions (z up, centred on the box) at the object's size from a mesh in
 * CrispCAD axes (z up) of `base` size. */
function fitMesh(positions:readonly number[],size:Vec3):number[]{
 const b=bounds(positions),centre=b.min.map((v,k)=>(v+b.max[k])/2),extent=b.min.map((v,k)=>b.max[k]-v);
 // size is Layerling's (width, height, depth): CrispCAD x, z, y.
 const target=[size[0],size[2],size[1]],factor=extent.map((e,k)=>e>1e-12?target[k]/e:1);
 return positions.map((v,i)=>clean((v-centre[i%3])*factor[i%3]));
}
const indicesFor=(positions:readonly number[])=>Array.from({length:positions.length/3},(_,i)=>i);
/** The geometry of an imported or baked object, in CrispCAD axes, or a reason it has none. */
function meshGeometry(ctx:Context,node:LylNode):{positions:number[]}|{reason:string}{
 const mesh=node.importedMesh,d=node.definition;
 const derived=typeof mesh?.meshAssetId==='string'?mesh.meshAssetId:undefined,source=typeof mesh?.sourceAssetId==='string'?mesh.sourceAssetId:undefined;
 if(source){
  const asset=ctx.project.assets.get(source)!,format=String(asset.sourceFormat??asset.path.split('.').pop()??'').toLowerCase(),bytes=ctx.project.asset(source);
  if(['stl','obj','3mf'].includes(format)){
   let positions:number[];
   try{
    if(format==='stl')positions=importSTL(bytes).positions;
    else positions=(importMeshFile(`source.${format}`,bytes)??[]).flatMap(body=>body.positions);
   }catch(error){if(!derived)return {reason:t`${format.toUpperCase()} source that cannot be read`};positions=[];}
   if(positions.length){
    // The source is read z up; a file Layerling read y up is turned when its sizes say so.
    const base=[num(mesh!,'baseWidth',NaN),num(mesh!,'baseDepth',NaN),num(mesh!,'baseHeight',NaN)],b=bounds(positions),e=b.min.map((v,k)=>b.max[k]-v);
    const close=(a:number[])=>base.every((v,k)=>!Number.isFinite(v)||Math.abs(v-a[k])<=1e-3*Math.max(1,v));
    if(!close(e)&&close([e[0],e[2],e[1]])){for(let i=0;i<positions.length;i+=3){const y=positions[i+1];positions[i+1]=-positions[i+2];positions[i+2]=y;}}
    return {positions};
   }
  }else if(!derived)return {reason:t`${format.toUpperCase()||'?'} source (import it on its own)`};
 }
 if(derived){
  const soup=readLylMesh(ctx.project.asset(derived));if(!soup)return {reason:t('mesh asset in an unknown layout')};
  const positions=new Array<number>(soup.length);for(let i=0;i<soup.length;i+=3){positions[i]=soup[i];positions[i+1]=-soup[i+2];positions[i+2]=soup[i+1];}
  return {positions};
 }
 return {reason:t`${String(d.kind)} without geometry`};
}

// ---- Translation ----
function emit(ctx:Context,node:Record<string,unknown>):string{const id=newId();ctx.fragment.nodes[id]={...node,id} as SolidNode;return id;}
function presetBuilder(ctx:Context){
 return (recipe:GeneratorRecipe):Built|undefined=>{
  if(!ctx.generated)return undefined;
  const doc=ctx.generated(recipe,recipe.preset),root=doc.nodes[doc.roots[0]];
  if(doc.roots.length!==1||!root)return undefined;
  const {id:_id,name:_name,color:_color,transform:_transform,...rest}=root;
  return {node:rest as Record<string,unknown>,version:doc.version,preset:true};
 };
}
/** Unknown settings of an object (not read, not neutral), as "setting <key>" rows. */
function unknownSettings(ctx:Context,d:Def,name:string,read:readonly string[]){
 for(const [key,value] of Object.entries(d)){
  if(COMMON.has(key)||read.includes(key)||key.startsWith('grouped')||key==='groupOperation'||key==='multicolor')continue;
  if(!neutral(value))note(ctx.simplified,t`setting ${key}`,name);
 }
}
/** Translates one object (and its members) in `frame`. Returns the node id, or undefined when it
 * was not carried over (and reported). `inside` is true for members of a boolean group. */
function translate(ctx:Context,id:string,frame:Frame,inside:boolean,groupParent?:string):string[]{
 const node=ctx.project.nodes.get(id)!,d=node.definition,kind=String(d.kind),name=nameOf(d,kind);
 const placed=placement(d,frame),color=colorOf(d),role=d.hole===true?{role:'hole' as const}:{};
 if(d.locked===true)note(ctx.simplified,t('lock'),name);
 if(d.hidden===true&&inside)note(ctx.simplified,t('hidden state of a group member'),name);
 const baked=ctx.project.features.some(f=>f.outputObjectId===d.id&&!['group','boolean-subtraction','boolean-intersection','boolean-union'].includes(String(f.type)));
 const isGroup=node.children.length>0;
 const asMesh=(why?:string):string[]=>{
  const geometry=meshGeometry(ctx,node);
  if('reason' in geometry){note(ctx.skipped,why??geometry.reason,name);return [];}
  if(!placed.ok){note(ctx.skipped,t('turned member of a group resized out of proportion'),name);return [];}
  ctx.coordinates+=geometry.positions.length;
  if(ctx.coordinates>ctx.limits.maxMeshCoordinates)throw new LylError(t`The meshes in the .lyl file have more than ${ctx.limits.maxMeshCoordinates/3} vertices.`);
  const positions=fitMesh(geometry.positions,placed.size);
  ctx.meshes++;if(why)note(ctx.simplified,why,name);
  return [emit(ctx,{kind:'mesh',positions,indices:indicesFor(positions),name,color,...role,transform:cadTransform(placed.centre,placed.R)})];
 };
 if(isGroup){
  const operation=String(d.groupOperation??'group'),listed=ctx.project.groups.find(g=>g.objectId===d.id||g.nodeId===id),listedOp=String(listed?.operation??'');
  const childFrame:Frame={origin:add(placed.centre,apply(placed.R,[0,-placed.size[1]/2,0])),R:placed.R,scale:[1,1,1].map((_,k)=>{const base=num(d,['groupedBaseWidth','groupedBaseHeight','groupedBaseDepth'][k],NaN),own=[num(d,'width'),num(d,'height'),num(d,'depth')][k];return Number.isFinite(base)&&base>1e-12?placed.size[k]/base:placed.size[k]/Math.max(own,1e-12);}) as Vec3};
  if(operation==='bundle'&&!inside){
   if(baked)return asMesh(t('bundle with a baked edge treatment, kept as a mesh'));
   const groupId=newId(),members:string[]=[];
   ctx.groupsOut.push({id:groupId,name,members,...(groupParent?{parent:groupParent}:{})});ctx.bundles++;
   for(const child of node.children)members.push(...translate(ctx,child,childFrame,false,groupId));
   if(d.hidden===true)ctx.suppressed.push(...members);
   return [];
  }
  const intersect=operation==='intersect'||operation==='intersection'||listedOp==='boolean-intersection';
  const union=operation==='group'||operation==='bundle';
  if(baked||!(union||intersect))return asMesh(baked?t('group with a baked edge treatment, kept as a mesh'):t`group operation ${operation}, kept as a mesh`);
  // Rebuild the parts; if any part cannot be rebuilt, the group's baked result is used instead.
  const before={nodes:new Set(Object.keys(ctx.fragment.nodes)),skipped:structuredClone([...ctx.skipped]),simplified:structuredClone([...ctx.simplified]),counts:[ctx.editable,ctx.meshes,ctx.groups,ctx.coordinates]};
  const inputs=node.children.flatMap(child=>translate(ctx,child,childFrame,true));
  const failed=inputs.length!==node.children.length||(operation==='bundle'&&node.children.some(c=>ctx.project.nodes.get(c)!.definition.hole===true));
  if(failed){
   for(const key of Object.keys(ctx.fragment.nodes))if(!before.nodes.has(key))delete ctx.fragment.nodes[key];
   ctx.skipped.clear();for(const [k,v] of before.skipped)ctx.skipped.set(k,v);ctx.simplified.clear();for(const [k,v] of before.simplified)ctx.simplified.set(k,v);
   [ctx.editable,ctx.meshes,ctx.groups,ctx.coordinates]=before.counts;
   return asMesh(t('group with parts that cannot be rebuilt, kept as a mesh'));
  }
  ctx.groups++;
  const holes=inputs.some(i=>ctx.fragment.nodes[i].role==='hole');
  if(intersect)return [emit(ctx,{kind:'boolean',operation:'intersect',inputs,name,color,...role,transform:{position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]}})];
  if(operation==='bundle')for(const i of inputs)delete (ctx.fragment.nodes[i] as {role?:string}).role;
  return [emit(ctx,{kind:'boolean',operation:'union',inputs,...(holes?{useHoleRoles:true as const}:{}),name,color,...role,transform:{position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]}})];
 }
 if(node.importedMesh&&(node.importedMesh.sourceAssetId||node.importedMesh.meshAssetId)||kind==='mesh'){unknownSettings(ctx,d,name,[]);return asMesh(baked?t('baked edge treatment, kept as a mesh'):undefined);}
 const map=KINDS[kind];
 if(!map){note(ctx.skipped,t`shape ${kind}`,name);return [];}
 if(!placed.ok){note(ctx.skipped,t('turned member of a group resized out of proportion'),name);return [];}
 const [w,h,dp]=placed.size;
 if(!(w>0&&h>0&&dp>0)){note(ctx.skipped,t`${kind} without size`,name);return [];}
 let built:Built|undefined;
 try{built=map.build(d,w,h,dp,presetBuilder(ctx));}catch{built=undefined;}
 if(!built){note(ctx.skipped,ctx.generated?t`shape ${kind} with these settings`:t`shape ${kind} (no shape generator in this host)`,name);return [];}
 unknownSettings(ctx,d,name,map.keys);
 for(const what of simplifications(kind,d))note(ctx.simplified,`${kind}: ${what}`,name);
 if(built.version)ctx.version=Math.max(ctx.version,built.version);
 if(built.mesh){ctx.meshes++;ctx.coordinates+=(built.node.positions as number[]).length;}else ctx.editable++;
 return [emit(ctx,{...built.node,name,color,...role,transform:cadTransform(placed.centre,placed.R,built.scale??[1,1,1],built.local)})];
}

/** Reads a .lyl file and translates its current state into a document fragment for one insert. */
export function lylImport(name:string,bytes:Uint8Array,options:LylImportOptions={}):LylImport{
 const limits=options.limits??LYL_LIMITS_DESKTOP,project=readLylProject(bytes,limits);
 const title=(project.name||name.replace(/^.*[\\/]/,'').replace(/\.(lyl|skf)$/i,'')||'Layerling').slice(0,150);
 const fragment=createDocument(title);
 const ctx:Context={project,limits,...(options.generated?{generated:options.generated}:{}),fragment,skipped:new Map(),simplified:new Map(),coordinates:0,editable:0,meshes:0,groups:0,bundles:0,version:7,groupsOut:[],suppressed:[]};
 for(const root of project.roots){
  const ids=translate(ctx,root,WORLD,false);
  fragment.roots.push(...ids);
  if(project.nodes.get(root)!.definition.hidden===true)ctx.suppressed.push(...ids);
 }
 // Bundle members are top-level bodies of their own.
 for(const g of ctx.groupsOut)for(const m of g.members)if(!fragment.roots.includes(m))fragment.roots.push(m);
 const groups=ctx.groupsOut.filter(g=>g.members.length||ctx.groupsOut.some(c=>c.parent===g.id));
 if(groups.length||ctx.suppressed.length){
  ctx.version=Math.max(ctx.version,50);
  fragment.assembly={version:1,...(groups.length?{groups:groups.map(g=>({id:g.id,name:g.name,members:g.members,...(g.parent?{parent:g.parent}:{})}))}:{}),...(ctx.suppressed.length?{suppressed:[...ctx.suppressed]}:{})};
 }
 fragment.version=ctx.version as CadDocument['version'];
 // What the file holds beyond the current state's objects.
 if(project.states>1)note(ctx.skipped,t('undo states'),'',project.states-1);
 if(project.sketches)note(ctx.skipped,t('sketch records'),'',project.sketches);
 if(project.exactCad)note(ctx.skipped,t('exact B-rep records'),'',project.exactCad);
 if(project.attachments)note(ctx.skipped,t('attachments'),'',project.attachments);
 if(project.workplanes)note(ctx.skipped,t('offset workplanes'),'',project.workplanes);
 const editor=project.editor??{};
 for(const key of ['tapeMeasurements','savedViews','cornerRulers','notes'])if(!neutral(editor[key]))note(ctx.skipped,t`editor state ${key}`,'');
 if(!fragment.roots.length)throw new LylError(t('The .lyl file holds no object CrispCAD can import.'));
 const rows=(map:Context['skipped'])=>[...map].map(([kind,row])=>({kind,count:row.count,names:row.names}));
 return {fragment,report:{project:title,formatVersion:project.formatVersion,...(project.createdWithVersion?{createdWithVersion:project.createdWithVersion}:{}),bodies:fragment.roots.length,editable:ctx.editable,meshes:ctx.meshes,groups:ctx.groups,bundles:ctx.bundles,suppressed:ctx.suppressed.length,skipped:rows(ctx.skipped),simplified:rows(ctx.simplified)}};
}

/** The report as translated lines for terminals, MCP and the editor's message. */
export function formatLylReport(report:LylImportReport):string{
 const lines=[t`Imported ${report.project} (layerling format ${report.formatVersion}): ${report.bodies} bodies; ${report.editable} editable shapes, ${report.meshes} meshes, ${report.groups} groups rebuilt from their parts, ${report.bundles} bundles as assembly groups.`];
 if(report.suppressed)lines.push(t`${report.suppressed} hidden bodies imported suppressed.`);
 const row=(r:LylReportRow)=>`${r.kind} (${r.count})${r.names.length?': '+r.names.join(', '):''}`;
 if(report.skipped.length)lines.push(t('Not carried over:'),...report.skipped.map(r=>'  '+row(r)));
 if(report.simplified.length)lines.push(t('Carried over, but without:'),...report.simplified.map(r=>'  '+row(r)));
 return lines.join('\n');
}
