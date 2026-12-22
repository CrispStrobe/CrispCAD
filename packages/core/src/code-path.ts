// SPDX-License-Identifier: BSD-3-Clause
// CAD Script `path2d([[x, y], ..., arc([via], [to]), ...], segments)` (document version 89, docs/CODE-MODE.md#outlines-with-arcs):
// a closed outline of lines and arcs. The mesh kernel, the exports and the bounds see the polygon it is drawn with; the exact
// kernel sees `arcs` and builds true arcs.
import {t} from './i18n.js';
import {sketchBulgeArc} from './sketch-outline.js';

type P2=[number,number];
/** The outline as authored: edge i runs from point i to the next, with the bulge tan(turn / 4), 0 for a line. */
export interface ProfileArcs {points:P2[];bulges:number[];/** Steps of a full turn. */segments:number}
export const DEFAULT_PATH_SEGMENTS=96;

/** The bulge of the arc from `a` through `via` to `b`. */
export function arcBulge(a:P2,via:P2,b:P2):number{
 const u=[via[0]-a[0],via[1]-a[1]],v=[b[0]-via[0],b[1]-via[1]],reach=Math.hypot(...u)*Math.hypot(...v);
 // The two chords turn by half the arc's angle.
 const half=Math.atan2(u[0]*v[1]-u[1]*v[0],u[0]*v[0]+u[1]*v[1]);
 if(!(reach>1e-12)||Math.hypot(b[0]-a[0],b[1]-a[1])<1e-9||Math.abs(half)<1e-7)throw new Error(t('An arc of the outline needs three different points that are not in one line.'));
 return Math.tan(half/2);
}
/** Straight sides each arc is drawn with. */
export const arcSteps=(sweep:number,segments:number)=>Math.max(2,Math.ceil(segments*Math.abs(sweep)/(2*Math.PI)-1e-9));
export function pathContour({points,bulges,segments}:ProfileArcs):P2[]{
 return points.flatMap((a,i)=>{
  const bulge=bulges[i],arc=bulge?sketchBulgeArc(a,points[(i+1)%points.length],bulge):undefined;if(!arc)return [a];
  const n=arcSteps(arc.sweep,segments),[cx,cy]=arc.center,x=a[0]-cx,y=a[1]-cy;
  return Array.from({length:n},(_,k):P2=>{if(!k)return a;const angle=arc.sweep*k/n,c=Math.cos(angle),s=Math.sin(angle);return [cx+c*x-s*y,cy+s*x+c*y];});
 });
}
