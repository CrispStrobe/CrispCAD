// SPDX-License-Identifier: BSD-3-Clause
import {t} from '@brickwright/cad-core';
import type {DrawingDetail,DrawingScale,SketchPoint} from '@brickwright/cad-core';
import type {DrawingEllipse} from './drawing-conic.js';
import {ellipsePoint} from './drawing-conic.js';
import type {Box} from './drawing-auto-dimensions.js';
import type {ViewHoleCenters} from './drawing-hole-centers.js';
import type {DrawingDetailView,DrawingLayout} from './drawing-page.js';
import type {ExactViewLines} from './exact-drawing-projection.js';

type Crop={center:SketchPoint;radius:number};
type Interval=[number,number];
const turn=2*Math.PI;
const angleTolerance=1e-10;
const norm=([x,y]:SketchPoint)=>Math.hypot(x,y);
const sub=(a:SketchPoint,b:SketchPoint):SketchPoint=>[a[0]-b[0],a[1]-b[1]];
const dot=(a:SketchPoint,b:SketchPoint)=>a[0]*b[0]+a[1]*b[1];

function clipSegment(a:SketchPoint,b:SketchPoint,{center,radius}:Crop):[SketchPoint,SketchPoint]|undefined{
 const delta=sub(b,a),from=sub(a,center),length=norm(delta);
 if(length<=1e-10)return undefined;
 const direction:SketchPoint=[delta[0]/length,delta[1]/length];
 const along=-dot(from,direction),distance=from[0]*direction[1]-from[1]*direction[0];
 if(Math.abs(distance)>=radius)return undefined;
 const reach=Math.sqrt((radius-distance)*(radius+distance));
 const start=Math.max(0,along-reach),end=Math.min(length,along+reach);
 if(end-start<=1e-10)return undefined;
 const point=(d:number):SketchPoint=>[a[0]+d*direction[0],a[1]+d*direction[1]];
 return [point(start),point(end)];
}

/** Roots in a bounded interval, split into monotone parts at the derivative's roots. */
function roots(coefficients:number[],from:number,to:number):number[]{
 while(coefficients.length>1&&coefficients.at(-1)===0)coefficients.pop();
 if(coefficients.length<2)return [];
 if(coefficients.length===2){
  const root=-coefficients[0]/coefficients[1];
  return root>from&&root<to?[root]:[];
 }
 const evaluate=(x:number)=>coefficients.reduceRight((sum,next)=>sum*x+next,0);
 const limits=[from,...roots(coefficients.slice(1).map((value,index)=>value*(index+1)),from,to),to];
 const found:number[]=[];
 for(let i=1;i<limits.length;i++){
  let left=limits[i-1],right=limits[i],lo=evaluate(left);
  const hi=evaluate(right);
  if(i>1&&lo===0)found.push(left);
  if(lo*hi>=0)continue;
  for(let n=0;n<45;n++){
   const mid=(left+right)/2,value=evaluate(mid);
   if(value===0){left=right=mid;break;}
   if(Math.sign(value)===Math.sign(lo)){left=mid;lo=value;}else right=mid;
  }
  found.push((left+right)/2);
 }
 return found;
}

/** Circle/ellipse intersections in each quadrant using q=tan((t-mid)/2).
 * The denominator 1+q² stays positive. The distance equation becomes a
 * quartic in q, with |q| at most tan(π/8). Retain the original conic parameters. */
function clipEllipse(ellipse:Omit<DrawingEllipse,'hidden'>,crop:Crop):Interval[]{
 const center=sub(ellipse.center,crop.center),limit=norm(ellipse.major),distance=norm(center);
 const end=ellipse.start+ellipse.sweep;
 if(distance+limit<=crop.radius)return [[ellipse.start,end]];
 if(distance-limit>=crop.radius)return [];
 const major=ellipse.major,minor:SketchPoint=[-major[1]*ellipse.ratio,major[0]*ellipse.ratio];
 const out:Interval[]=[];
 const count=Math.ceil(ellipse.sweep/(Math.PI/2)),step=ellipse.sweep/count;
 for(let i=0;i<count;i++){
  const from=ellipse.start+i*step,to=from+step,mid=(from+to)/2;
  const c=Math.cos(mid),s=Math.sin(mid);
  const a:SketchPoint=[major[0]*c+minor[0]*s,major[1]*c+minor[1]*s];
  const b:SketchPoint=[2*(-major[0]*s+minor[0]*c),2*(-major[1]*s+minor[1]*c)];
  const p:SketchPoint=[center[0]+a[0],center[1]+a[1]],r=sub(center,a),r2=crop.radius**2;
  const extent=Math.tan(step/4);
  const intersections=roots([dot(p,p)-r2,2*dot(p,b),dot(b,b)+2*dot(p,r)-2*r2,2*dot(b,r),dot(r,r)-r2],-extent,extent);
  const cuts=[from,...intersections.map(q=>mid+2*Math.atan(q)),to];
  for(let j=1;j<cuts.length;j++){
   const start=cuts[j-1],stop=cuts[j];
   if(stop-start<=angleTolerance||norm(sub(ellipsePoint(ellipse,(start+stop)/2),crop.center))>crop.radius)continue;
   const last=out.at(-1);
   if(last&&start-last[1]<=angleTolerance)last[1]=stop;
   else out.push([start,stop]);
  }
 }
 // Merge a single arc that wraps across the closed curve's parameter seam (0 / 2π).
 if(out.length>1&&ellipse.sweep>=turn-angleTolerance
  &&Math.abs(out[0][0]-ellipse.start)<=angleTolerance
  &&Math.abs(out.at(-1)![1]-(ellipse.start+turn))<=angleTolerance){
  out[out.length-1][1]+=out[0][1]-out[0][0];
  out.shift();
 }
 return out;
}

function scaleRatio(scale:DrawingScale,magnification:number){
 let [a,b]=scale.split(':').map(Number);
 a*=magnification;
 for(let n=Math.min(a,b);n>1;n--)if(a%n===0&&b%n===0){a/=n;b/=n;break;}
 return a+':'+b;
}

/** Crop the parent's exact projection and draw the original primitives at the detail's paper scale. */
export function addDrawingDetail(page:DrawingLayout,detail:DrawingDetail,view:DrawingDetailView,lines:ExactViewLines,
 segments:Float64Array,hidden:boolean,left:number,bottom:number,scale:DrawingScale,centers?:ViewHoleCenters):Box[]{
 const center=sub(detail.center,view.origin),factor=page.factor;
 const magnified=factor*detail.magnification,small=detail.radius*factor,large=detail.radius*magnified;
 if(center[0]<-1e-8||center[1]<-1e-8||center[0]*factor>view.width+1e-8||center[1]*factor>view.height+1e-8)
  throw new Error(t('The detail center is outside its parent view. Pick a point in the view.'));
 const source:SketchPoint=[view.left+center[0]*factor,view.bottom+center[1]*factor];
 if(left+2*large>274||bottom+2*large>169||source[0]-small<10||source[0]+small>282||source[1]-small<38||source[1]+small>181)
  throw new Error(t('The detail view does not fit on the sheet. Use a smaller radius, magnification or sheet scale.'));
 const destination:SketchPoint=[left+large,bottom+large],crop={center,radius:detail.radius};
 const paper=([u,v]:SketchPoint):SketchPoint=>[destination[0]+(u-center[0])*magnified,destination[1]+(v-center[1])*magnified];
 const before=page.paths.length+page.circles.length+(page.ellipses?.length??0);
 const segment=(a:SketchPoint,b:SketchPoint,isHidden:boolean)=>{
  if(isHidden&&!hidden)return;
  const clipped=clipSegment(a,b,crop);
  if(clipped)page.paths.push({stroke:isHidden?'hidden':'visible',points:clipped.map(paper)});
 };
 for(let i=0;i<segments.length;i+=5)segment([segments[i],segments[i+1]],[segments[i+2],segments[i+3]],segments[i+4]===1);
 for(const line of lines.polylines)for(let i=1;i<line.points.length;i++)segment(line.points[i-1],line.points[i],line.hidden);
 for(const arc of lines.arcs)if(!arc.hidden||hidden){
  const start=arc.sweep<0?arc.start+arc.sweep:arc.start;
  const ellipse:DrawingEllipse={center:arc.center,major:[arc.radius,0],ratio:1,start,sweep:Math.abs(arc.sweep)};
  for(const [a,b] of clipEllipse(ellipse,crop)){
   const sweep=b-a;
   page.circles.push({center:paper(arc.center),radius:arc.radius*magnified,
    ...(sweep>=turn-angleTolerance?{}:{arc:{start:a,sweep}}),...(arc.hidden?{hidden:true as const}:{})});
  }
 }
 for(const ellipse of lines.ellipses)if(!ellipse.hidden||hidden)for(const [start,end] of clipEllipse(ellipse,crop)){
  (page.ellipses??=[]).push({center:paper(ellipse.center),major:[ellipse.major[0]*magnified,ellipse.major[1]*magnified],ratio:ellipse.ratio,
   start,sweep:end-start,...(ellipse.hidden?{hidden:true as const}:{})});
 }
 if(before===page.paths.length+page.circles.length+(page.ellipses?.length??0))
  throw new Error(t('The detail circle contains no drawing edges. Move its center or use a larger radius.'));
 if(centers){
  // Clip hole center marks and bolt-circle pitch arcs analytically into the magnified detail view.
  for(const mark of centers.marks){
   const arm=mark.radius+2/magnified,ux=Math.cos(mark.angle)*arm,uy=Math.sin(mark.angle)*arm;
   const [mx,my]=mark.center;
   for(const [a,b] of [[[mx-ux,my-uy],[mx+ux,my+uy]],[[mx+uy,my-ux],[mx-uy,my+ux]]] as [SketchPoint,SketchPoint][]){
    const clipped=clipSegment(a,b,crop);
    if(clipped)page.paths.push({stroke:'center',points:clipped.map(paper)});
   }
  }
  for(const ring of centers.rings){
   const ellipse:DrawingEllipse={center:ring.center,major:[ring.radius,0],ratio:1,start:0,sweep:turn};
   for(const [a,b] of clipEllipse(ellipse,crop)){
    const sweep=b-a;
    page.circles.push({center:paper(ring.center),radius:ring.radius*magnified,
     ...(sweep>=turn-angleTolerance?{}:{arc:{start:a,sweep}}),centerline:true});
   }
  }
 }
 page.circles.push({center:source,radius:small,centerline:true},{center:destination,radius:large});
 const shoulder=small/Math.SQRT2;
 page.texts.push({x:source[0]+shoulder+1,y:source[1]+shoulder+1,text:'A',size:3.5});
 page.texts.push({x:left,y:bottom+2*large+4,text:t`Detail A · ${scaleRatio(scale,detail.magnification)}`,size:3.5});
 return [{l:source[0]-small,b:source[1]-small,r:source[0]+small,t:source[1]+small},
  {l:left,b:bottom,r:left+2*large,t:bottom+2*large}];
}
