// SPDX-License-Identifier: BSD-3-Clause
// Writes layerling project (.lyl) test packages for the clean-room reader: a ZIP with project.json
// and content-addressed assets, laid out as Layerling's published format description
// (docs/LYL_PROJECT_FORMAT.md of henmedia/layerling at 1ddfbe1b) and the files the public app
// saves. Original CrispCAD code; every fixture is built here from numbers, no Layerling file is
// copied. See docs/LYL-IMPORT.md.
import {zipSync,strToU8} from 'fflate';
import {createHash} from 'node:crypto';

export type Def=Record<string,unknown>;
export interface FixtureNode {def:Def;objectType?:string;importedMesh?:Def;children?:FixtureNode[]}
export interface FixtureAsset {kind:string;bytes:Uint8Array;extension:string;mediaType?:string;sourceFormat?:string;fileName?:string}
export interface FixtureOptions {
 name?:string;formatVersion?:number;minimumReaderVersion?:number;schema?:string;
 roots:FixtureNode[];assets?:Record<string,FixtureAsset>;
 /** Extra states before the current one (undo history). */
 history?:number;
 groups?:Def[];features?:Def[];attachments?:Def[];editor?:Def;
 /** Changes project.json after it is built (to write broken files). */
 mutate?:(project:Def)=>void;
 /** Extra or replaced ZIP entries (to write broken packages). */
 entries?:Record<string,Uint8Array>;
 /** Store without compression. */
 store?:boolean;
}
const sha=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
let serial=0;
/** An object definition with Layerling's field names: x, z the middle, elevation the bottom. */
export function shape(kind:string,values:Def={}):Def{
 serial++;return {id:`${kind}-${serial}`,name:kind[0].toUpperCase()+kind.slice(1),kind,color:'#d41721',x:0,z:0,elevation:0,size:20,width:20,depth:20,height:20,rotation:0,rotationX:0,rotationZ:0,locked:false,hidden:false,...values};
}
/** The mesh asset form Layerling stores (magic, coordinate count, 0, then doubles). */
export function lylMesh(positions:readonly number[],magic='LYLMSH1'):Uint8Array{
 const out=new Uint8Array(16+8*positions.length),view=new DataView(out.buffer);
 out.set(strToU8(magic+'\0'),0);view.setUint32(8,positions.length,true);view.setUint32(12,0,true);
 positions.forEach((v,i)=>view.setFloat64(16+8*i,v,true));return out;
}
/** A box of w × h × d as a y-up triangle soup, x and z centred, bottom at 0 (12 triangles). */
export function boxSoup(w:number,h:number,d:number):number[]{
 const x=[-w/2,w/2],y=[0,h],z=[-d/2,d/2],c=(i:number,j:number,k:number)=>[x[i],y[j],z[k]];
 const quads=[[[0,0,0],[0,0,1],[0,1,1],[0,1,0]],[[1,0,0],[1,1,0],[1,1,1],[1,0,1]],[[0,0,0],[1,0,0],[1,0,1],[0,0,1]],[[0,1,0],[0,1,1],[1,1,1],[1,1,0]],[[0,0,0],[0,1,0],[1,1,0],[1,0,0]],[[0,0,1],[1,0,1],[1,1,1],[0,1,1]]];
 return quads.flatMap(q=>[q[0],q[1],q[2],q[0],q[2],q[3]].flatMap(([i,j,k])=>c(i,j,k)));
}
/** A binary STL (z up) of a box w × d × h with its corner at the origin. */
export function boxSTL(w:number,d:number,h:number):Uint8Array{
 const soup=boxSoup(w,h,d),tris=soup.length/9,out=new Uint8Array(84+50*tris),view=new DataView(out.buffer);
 view.setUint32(80,tris,true);
 for(let t=0;t<tris;t++)for(let v=0;v<3;v++){const [x,y,z]=soup.slice(9*t+3*v,9*t+3*v+3);[x+w/2,-z+d/2,y].forEach((value,k)=>view.setFloat32(84+50*t+12+12*v+4*k,value,true));}
 return out;
}

/** The .lyl bytes for `options`. */
export function writeLyl(options:FixtureOptions):Uint8Array{
 const nodes:Def[]=[],stateId=`state-${(options.history??0)+1}`;
 const visit=(n:FixtureNode,prefix:string):string=>{
  const nodeId=`${prefix}/object/${n.def.id}`;
  const children=(n.children??[]).map(c=>visit(c,`${nodeId}/group`));
  nodes.push({nodeId,objectId:n.def.id,objectType:n.objectType??(children.length?'group':'native'),workplaneId:'base',definition:n.def,...(n.importedMesh?{importedMesh:n.importedMesh}:{}),...(children.length?{groupedShapeNodeIds:children}:{})});
  return nodeId;
 };
 const roots=options.roots.map(r=>visit(r,stateId));
 const files:Record<string,Uint8Array>={},assets:Def[]=[];
 for(const [id,a] of Object.entries(options.assets??{})){
  const hash=sha(a.bytes),path=`assets/${a.kind}/${hash}.${a.extension}`;files[path]=a.bytes;
  assets.push({id,kind:a.kind,path,mediaType:a.mediaType??'application/octet-stream',byteLength:a.bytes.length,sha256:hash,...(a.fileName?{fileName:a.fileName}:{}),...(a.sourceFormat?{sourceFormat:a.sourceFormat}:{})});
 }
 const states=[...Array.from({length:options.history??0},(_,i)=>({id:`state-${i+1}`,rootNodeIds:[],nodes:[]})),{id:stateId,rootNodeIds:roots,nodes}];
 const project:Def={schema:options.schema??'com.layerling.project',formatVersion:options.formatVersion??2,minimumReaderVersion:options.minimumReaderVersion??options.formatVersion??2,createdWithVersion:'test',
  metadata:{projectId:'project-test',projectName:options.name??'Fixture',units:'Metric (Default)',createdAt:'2026-12-11T00:00:00.000Z',modifiedAt:'2026-12-11T00:00:00.000Z'},
  assets,sceneStateId:stateId,states,history:{entries:states.map(s=>({stateId:s.id,selectedObjectIds:[]})),index:states.length-1},
  sketches:[],features:options.features??[],groups:options.groups??[],workplanes:[{id:'workplane-base',kind:'base',elevation:0}],exactCad:[],
  ...(options.attachments?{attachments:options.attachments}:{}),editor:options.editor??{snapGrid:'1.0 mm'}};
 options.mutate?.(project);
 const entries={'project.json':strToU8(JSON.stringify(project)),...files,...(options.entries??{})};
 return zipSync(entries,{level:options.store?0:6,mtime:new Date('2026-12-11T00:00:00Z')});
}
