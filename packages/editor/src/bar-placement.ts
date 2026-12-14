// SPDX-License-Identifier: BSD-3-Clause
// Where the selection bar goes: clear of the body it belongs to and of the controls in the view.
export interface ScreenBox {readonly left:number;readonly top:number;readonly right:number;readonly bottom:number}
export type BarSide='above'|'right'|'left'|'below';
/** The bar's top left corner beside the body, or `docked` when the body leaves no room. */
export type BarPlace={readonly side:BarSide;readonly left:number;readonly top:number}|{readonly side:'docked'};

const GAP=14,MARGIN=8;
const overlap=(a:ScreenBox,b:ScreenBox)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;
/**
 * Above the body if there is room, else beside it, else below it, else docked. Along the body's side
 * the bar slides to keep clear of `obstacles` (the view's own controls). `previous` is tried first,
 * so the bar does not change sides while the view turns and the old side still works.
 */
export function placeBar(view:{width:number;height:number},bar:{width:number;height:number},body:ScreenBox|undefined,obstacles:readonly ScreenBox[],previous?:BarPlace['side']):BarPlace{
 if(!body)return {side:'docked'};
 const sides:BarSide[]=['above','right','left','below'];
 if(previous&&previous!=='docked')sides.unshift(previous);
 const maxLeft=view.width-bar.width-MARGIN,maxTop=view.height-bar.height-MARGIN;
 for(const side of sides){
  const across=side==='above'||side==='below';
  const fixed=side==='above'?body.top-GAP-bar.height:side==='below'?body.bottom+GAP:side==='left'?body.left-GAP-bar.width:body.right+GAP;
  if(fixed<MARGIN||fixed>(across?maxTop:maxLeft))continue;
  const limit=across?maxLeft:maxTop;if(limit<MARGIN)continue;
  const wanted=Math.max(MARGIN,Math.min(limit,across?(body.left+body.right-bar.width)/2:(body.top+body.bottom-bar.height)/2));
  const size=across?bar.width:bar.height;
  // The wanted spot, or the nearest one just past an obstacle.
  const spots=[wanted,...obstacles.flatMap(o=>across?[o.left-MARGIN-size,o.right+MARGIN]:[o.top-MARGIN-size,o.bottom+MARGIN])].filter(v=>v>=MARGIN&&v<=limit).sort((a,b)=>Math.abs(a-wanted)-Math.abs(b-wanted));
  for(const along of spots){
   const left=across?along:fixed,top=across?fixed:along,box={left,top,right:left+bar.width,bottom:top+bar.height};
   if(!obstacles.some(obstacle=>overlap(box,obstacle)))return {side,left,top};
  }
 }
 return {side:'docked'};
}
