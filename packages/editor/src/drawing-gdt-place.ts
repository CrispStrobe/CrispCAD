// SPDX-License-Identifier: BSD-3-Clause
// Where a datum or tolerance frame placed by command goes (the terminal's, MCP's and the CLI's
// `datum` and `tolerance`): the dialog's tap, decided from the sheet's exact layout. The target must
// resolve on the exact model as it is now; without a view, the one that shows a face edge-on (else
// the one where the face or edge is drawn longest; front, then top, then right on a tie); without
// a position, beside that view on the side the feature faces, clear of the view's outline and of the
// sheet's other datums and frames.
import {describeGdtTarget,t,validDrawingPosition} from '@brickwright/cad-core';
import type {CadDocument,DrawingGdtHost,DrawingInputs,GdtPlacementRequest,GdtView,SketchPoint} from '@brickwright/cad-core';
import {drawingAssemblyAnchors} from './assembly-distance-dimension.js';
import {drawingViews} from './drawing-page.js';
import type {DrawingLayout} from './drawing-page.js';
import {extent,paperPoint,points,resolveGdtTarget,toleranceFrameCells} from './drawing-gdt.js';

const DATUM=5,FRAME=5,GAP=8,STEP=7;
const length=(lines:SketchPoint[][])=>lines.reduce((sum,line)=>sum+line.slice(1).reduce((s,p,i)=>s+Math.hypot(p[0]-line[i][0],p[1]-line[i][1]),0),0);
/** The point halfway along the longest of `lines`. */
function middle(lines:SketchPoint[][]):SketchPoint{
 const line=lines.reduce((best,item)=>length([item])>length([best])?item:best,lines[0]);
 let left=length([line])/2;
 for(let i=1;i<line.length;i++){
  const a=line[i-1],b=line[i],d=Math.hypot(b[0]-a[0],b[1]-a[1]);
  if(d>=left&&d>0)return [a[0]+(b[0]-a[0])*left/d,a[1]+(b[1]-a[1])*left/d];
  left-=d;
 }
 return line[0];
}

/** Places a datum or frame on a laid-out exact sheet (page 0 of `layoutDrawingPages`). */
export function placeDrawingGdt(page:DrawingLayout,doc:CadDocument,request:GdtPlacementRequest):{view:GdtView;at:[number,number]}{
 const pick=page.gdt;
 if(!pick)throw new Error(t('Exact edges are unavailable: the exact kernel did not run.'));
 const {item}=request,resolved=resolveGdtTarget(pick.topology,item.target);
 if(!('polylines' in resolved)){
  const describe=describeGdtTarget(doc,item.target);
  throw new Error(resolved.reason==='count'?t`${describe}: the two faces now meet at ${resolved.found??0} edges`
   :t`${describe} (${item.target}) is not on the exact model of this sheet. List the faces with mate faces "body".`);
 }
 const projected=(view:number)=>resolved.polylines.map(line=>line.map(p=>paperPoint(pick,view,p)));
 let view=request.view;
 if(view===undefined){
  // A face seen edge-on is drawn as a line (a plane) or its outline circle (a hole's wall).
  const normals=pick.topology.flatMap(body=>body.faces.filter(face=>face.name===item.target).map(face=>face.normal));
  const order:GdtView[]=[1,0,2],score=(v:GdtView)=>length(projected(v));
  const edgeOn=order.filter(v=>normals.length&&normals.every(normal=>Math.abs(normal[drawingViews[v].depth])<1e-6));
  const candidates=edgeOn.length?edgeOn:order;
  view=candidates.reduce((best,v)=>score(v)>score(best)+1e-6?v:best,candidates[0]);
 }
 if(request.at)return {view,at:request.at};
 // The view's drawn extent: every exact edge of every body in that view.
 const box={l:Infinity,b:Infinity,r:-Infinity,t:-Infinity};
 for(const body of pick.topology)for(const edge of body.edges)for(const p of points(edge.points)){
  const [x,y]=paperPoint(pick,view,p);
  box.l=Math.min(box.l,x);box.r=Math.max(box.r,x);box.b=Math.min(box.b,y);box.t=Math.max(box.t,y);
 }
 const anchor=middle(projected(view)),cx=(box.l+box.r)/2,cy=(box.b+box.t)/2;
 const width='letter' in item?DATUM:toleranceFrameCells(item).width,height='letter' in item?DATUM:FRAME;
 const dx=(anchor[0]-cx)/Math.max(box.r-box.l,1),dy=(anchor[1]-cy)/Math.max(box.t-box.b,1);
 const primary:[number,number]=Math.abs(dx)>Math.abs(dy)?[Math.sign(dx),0]:[0,Math.sign(dy)||1];
 const directions:[number,number][]=[primary,[primary[1],primary[0]],[-primary[1],-primary[0]],[-primary[0],-primary[1]]];
 const others=[...request.sheet.datums??[],...request.sheet.tolerances??[]].filter(other=>other.id!==item.id).map(extent);
 for(const [ux,uy] of directions)for(let k=0;k<10;k++){
  const gap=GAP+k*STEP;
  // The symbol's centre: beyond the view's outline in that direction, level with the feature.
  const centre:SketchPoint=ux?[ux>0?box.r+gap+width/2:box.l-gap-width/2,anchor[1]]:[anchor[0],uy>0?box.t+gap+height/2:box.b-gap-height/2];
  const rect={l:centre[0]-width/2,r:centre[0]+width/2,b:centre[1]-height/2,t:centre[1]+height/2};
  if(rect.l<10||rect.r>265||rect.b<28||rect.t>176)continue;
  if(others.some(o=>rect.l<o.r+1&&rect.r>o.l-1&&rect.b<o.t+1&&rect.t>o.b-1))continue;
  const at:[number,number]='letter' in item?[centre[0],centre[1]]:[rect.l,centre[1]];
  const rounded=at.map(v=>Number(v.toFixed(2))) as [number,number];
  if(validDrawingPosition(...rounded))return {view,at:rounded};
 }
 throw new Error(t('There is no free place beside the view for it; give a position with at X,Y.'));
}

/** A drawing host over a layout function: the editor's projection, or the MCP host's pipeline. */
export function createDrawingGdtHost(layout:(doc:CadDocument,sheet:DrawingInputs,signal?:AbortSignal)=>Promise<DrawingLayout>):DrawingGdtHost{
 return {
  async place(doc,request,signal){
   // The sheet as saved, drawn without its datums and frames: only its views matter here.
   const {datums:_d,tolerances:_t,...sheet}=request.sheet;
   return placeDrawingGdt(await layout(doc,sheet,signal),doc,request);
  },
  // `drawing new|set|dimension|anchors`: the sheet laid out as the dialog's preview lays it out.
  async layout(doc,sheet,signal){
   const page=await layout(doc,sheet,signal);
   return {anchors:page.anchors.map(anchor=>({id:anchor.id,label:anchor.label,...(anchor.radius!==undefined?{radius:anchor.radius}:{}),...(anchor.arc?{arc:true}:{})})),
    annotationIssues:[...page.annotationIssues],...(page.annotationWarnings?{annotationWarnings:[...page.annotationWarnings]}:{}),...(page.annotationNames?{annotationNames:{...page.annotationNames}}:{}),
    ...(page.assemblyEdges?{assemblyAnchors:drawingAssemblyAnchors(page,doc).map(({visible:_visible,...anchor})=>anchor)}:{})};
  },
 };
}
