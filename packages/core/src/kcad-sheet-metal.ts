// SPDX-License-Identifier: BSD-3-Clause
// kernelCAD's sheetMetal(profile, { thickness, kFactor }).bend({ atX | atY }, angle, radius) as CrispCAD sheet metal.
//
// Both fold a strip as wide as the bend allowance, centred on the line. kernelCAD's rules on top of that (measured on
// kernelCAD itself): the shorter side of the blank across the line moves, the +X or +Y side where both are equal; a
// positive angle folds towards the sheet's +Z side; a line is given in coordinates of the flat blank, also on a
// side that an earlier bend moved. Bends that cross each other are refused.
import {isSheetMetalOperation} from './sheet-metal.js';
import type {ExactFeatureSettings} from './exact-feature.js';
import type {SolidNode} from './document.js';
import type {ExactDrawingBody} from './exact-drawing.js';

/** What the importer notes for one bend; the first one also makes the plate a sheet. */
export interface KcadBend {axis:'x'|'y';at:number;angle:number;radius:number;kFactor:number;first:boolean}
interface Cell {min:[number,number];max:[number,number];/** The faces that look the way the blank's top and bottom did; the plate's own for none. */bend?:{id:string;up:boolean}}
type Nodes=Readonly<Record<string,SolidNode>>;

/** The settings of the features for one bend on the solid `root`. `draw` gives a node of it as the exact kernel sees it. */
export async function kcadBendSteps(bend:KcadBend,root:string,nodes:Nodes,draw:(root:string)=>Promise<ExactDrawingBody>,refuse:(what:string)=>never):Promise<(Partial<ExactFeatureSettings>&Pick<ExactFeatureSettings,'operation'|'size'>)[]>{
 const placed=(node:SolidNode)=>[...node.transform.position,...node.transform.rotation].some(v=>v!==0)||node.transform.scale.some(v=>v!==1);
 // The bends that are there, first to last, and the plate.
 const bends:SolidNode[]=[];let plate=root;
 if(!bend.first)for(let id:string|undefined=root;id;){
  const node:SolidNode=nodes[id];if(placed(node))return refuse('bend of a sheet that was moved after an earlier bend');
  if(node.kind==='exact-feature'&&node.operation==='sheet'){plate=node.source;break;}
  if(node.kind==='exact-feature'&&isSheetMetalOperation(node.operation)){bends.unshift(node);id=node.source;}
  else if(node.kind==='boolean'&&node.operation==='subtract')id=node.inputs[0];
  else return refuse('bend after something other than a cut');
 }
 const {min,max}=(await draw(plate)).bounds,k=bend.axis==='x'?0:1;
 /** +1: the side with the larger coordinate. Seen from above `on` along +Y (atX) or +X (atY). */
 const right=(axis:'x'|'y',up:boolean):1|-1=>(axis==='x')===up?1:-1;
 let cells:Cell[]=[{min:[min[0],min[1]],max:[max[0],max[1]]}];
 const find=(axis:0|1,at:number)=>cells.filter(c=>at>c.min[axis]&&at<c.max[axis]);
 for(const node of bends){
  if(node.kind!=='exact-feature'||!node.line||node.line.some(v=>typeof v!=='number'))return refuse('bend after something other than a bend');
  const line=node.line as number[],axis=line[0]===line[2]?0:1,at=line[axis],[cell]=find(axis,at),on=node.on;
  // Towards the top unless it names the plate's underside, or the side of a moved part that was the underside.
  const up=on===undefined||!!cell.bend&&'face' in on&&on.face.endsWith(':gfi0')===cell.bend.up,side=right(axis?'y':'x',up)*(node.moves==='left'?-1:1);
  const low={...cell,max:cell.max.map((v,i)=>i===axis?at:v) as [number,number]},high={...cell,min:cell.min.map((v,i)=>i===axis?at:v) as [number,number]},moved={id:node.id,up};
  cells=cells.flatMap(c=>c!==cell?[c]:side>0?[low,{...high,bend:moved}]:[{...low,bend:moved},high]);
 }
 const here=find(k,bend.at);
 if(here.length!==1)return refuse(here.length?'bend across an earlier bend':'bend outside the blank');
 const up=bend.angle>0,[cell]=here,side=max[k]-bend.at<=bend.at-min[k]?1:-1,moves:'left'|'right'=right(bend.axis,up)===side?'right':'left';
 let on:ExactFeatureSettings['on'];
 if(cell.bend)on={face:`${cell.bend.id}:g${cell.bend.up===up?'fi0':'fo0'}`};
 else if(!up){
  // The plate's underside, by name: after a bend other faces may look down too.
  const body=await draw(root),made=new Set(bends.map(node=>node.id)),faces=body.faces.filter(f=>f.surface==='plane'&&f.normal[2]<-1+1e-9&&f.name&&!made.has(f.name.split(':')[0]));
  if(new Set(faces.map(f=>f.name)).size!==1)return refuse('bend towards the underside of a sheet whose underside is not certain');
  on={face:faces[0].name!};
 }
 const line=(bend.axis==='x'?[bend.at,min[1],bend.at,max[1]]:[min[0],bend.at,max[0],bend.at]) as [number,number,number,number];
 return [...(bend.first?[{operation:'sheet' as const,size:bend.radius,kFactor:bend.kFactor}]:[]),
  {operation:'bend',size:Math.abs(bend.angle),line,moves,...(on?{on}:{}),radius:bend.radius,kFactor:bend.kFactor}];
}
