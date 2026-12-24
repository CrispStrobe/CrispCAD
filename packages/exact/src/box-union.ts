// SPDX-License-Identifier: BSD-3-Clause
// The surface of many boxes joined into one body, found on the grid of their sides. The kernel joins bodies two by two and
// compares every face with every other: a large QR code took it 14 seconds. Here its faces are drawn at once and handed over complete.
import {exactMadeFaceName} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactSolid} from '@crispcad/exact-kernel';
import {settledNames} from './face-names.js';

/** Fewer boxes than this the kernel joins itself, as it always has. */
export const MIN_JOINED_BOXES=8;
export interface BoxExtent {readonly lo:readonly number[];readonly hi:readonly number[]}
/** `box` is the box a face lies on (the first of them), `side` 0 to 5: −X, +X, −Y, +Y, −Z, +Z. */
export interface JoinedFace {outer:number[];holes:number[][];box:number;side:number}
export interface JoinedBoxes {points:[number,number,number][];faces:JoinedFace[];volume:number}

const MAX_CELLS=2_000_000;
/** Undefined where boxes touch along an edge or at a corner only (that is no solid) or the grid is too fine. Sides closer than `near` are one. */
export function joinBoxes(boxes:readonly BoxExtent[],near=1e-6):JoinedBoxes|undefined{
 const lines=[0,1,2].map(a=>boxes.flatMap(b=>[b.lo[a],b.hi[a]]).sort((p,q)=>p-q).reduce<number[]>((l,v)=>{if(!l.length||v-l[l.length-1]>near)l.push(v);return l;},[]));
 const size=lines.map(l=>l.length-1);if(size.some(n=>n<1)||size[0]*size[1]*size[2]>MAX_CELLS)return;
 const line=(a:number,v:number)=>{const l=lines[a];let lo=0,hi=l.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(l[m]<=v+near/2)lo=m;else hi=m-1;}return lo;};
 // The first box in each cell, from 1; 0 is empty.
 const cells=new Uint32Array(size[0]*size[1]*size[2]),at=(c:readonly number[])=>c.some((v,a)=>v<0||v>=size[a])?0:cells[(c[2]*size[1]+c[1])*size[0]+c[0]];let volume=0;
 for(const [i,{lo,hi}] of boxes.entries()){
  const from=[0,1,2].map(a=>line(a,lo[a])),to=[0,1,2].map(a=>line(a,hi[a]));
  for(let z=from[2];z<to[2];z++)for(let y=from[1];y<to[1];y++)for(let x=from[0];x<to[0];x++){const c=(z*size[1]+y)*size[0]+x;if(cells[c])continue;cells[c]=i+1;volume+=(lines[0][x+1]-lines[0][x])*(lines[1][y+1]-lines[1][y])*(lines[2][z+1]-lines[2][z]);}
 }
 const points:[number,number,number][]=[],ids=new Map<number,number>(),drawn:JoinedFace[]=[],corners=new Set<number>();
 const numberOf=(g:readonly number[])=>(g[2]*(size[1]+1)+g[1])*(size[0]+1)+g[0],placeOf=(key:number)=>{const x=key%(size[0]+1),rest=(key-x)/(size[0]+1),y=rest%(size[1]+1);return [x,y,(rest-y)/(size[1]+1)];};
 const point=(key:number)=>{const g=placeOf(key);let id=ids.get(key);if(id===undefined){id=points.push([lines[0][g[0]],lines[1][g[1]],lines[2][g[2]]])-1;ids.set(key,id);}return id;};
 for(let a=0;a<3;a++){
  const u=(a+1)%3,v=(a+2)%3,U=size[u],V=size[v];
  for(let level=0;level<=size[a];level++)for(const up of [0,1]){
   // Cells whose side at this level, facing up or down, is bare.
   const bare=new Uint32Array(U*V);let any=false;
   for(let q=0;q<V;q++)for(let p=0;p<U;p++){const c=[0,0,0];c[a]=level;c[u]=p;c[v]=q;const over=at(c);c[a]=level-1;const under=at(c);if(up?under&&!over:over&&!under){bare[q*U+p]=up?under:over;any=true;}}
   if(!any)continue;
   // Each connected patch is one face.
   const patch=new Int32Array(U*V).fill(-1);
   for(let s=0;s<bare.length;s++){
    if(!bare[s]||patch[s]>=0)continue;
    const mine=[s];patch[s]=s;let box=bare[s];
    for(let i=0;i<mine.length;i++){const p=mine[i]%U,q=(mine[i]-p)/U;box=Math.min(box,bare[mine[i]]);for(const [x,y] of [[p-1,q],[p+1,q],[p,q-1],[p,q+1]])if(x>=0&&y>=0&&x<U&&y<V&&bare[y*U+x]&&patch[y*U+x]<0){patch[y*U+x]=s;mine.push(y*U+x);}}
    const next=new Map<number,number>(),corner=(x:number,y:number)=>y*(U+1)+x,within=(x:number,y:number)=>x>=0&&y>=0&&x<U&&y<V&&patch[y*U+x]===s;let pinched=false;
    const put=(from:number,to:number)=>{if(next.has(from))pinched=true;next.set(from,to);};
    // The patch to the left of each step: outside round anticlockwise, holes clockwise.
    for(const c of mine){const p=c%U,q=(c-p)/U;if(!within(p,q-1))put(corner(p,q),corner(p+1,q));if(!within(p+1,q))put(corner(p+1,q),corner(p+1,q+1));if(!within(p,q+1))put(corner(p+1,q+1),corner(p,q+1));if(!within(p-1,q))put(corner(p,q+1),corner(p,q));}
    if(pinched)return;
    let outer:number[]=[];const holes:number[][]=[];
    while(next.size){
     const [first]=next.keys(),way:number[]=[];for(let c=first;next.has(c);){way.push(c);const to=next.get(c)!;next.delete(c);c=to;}
     const place=(c:number):[number,number]=>[c%(U+1),Math.floor(c/(U+1))];let area=0;
     const loop=way.map((c,i)=>{const [x,y]=place(way[(i||way.length)-1]),[p,q]=place(c),[r,t]=place(way[(i+1)%way.length]),g=[0,0,0];area+=p*t-r*q;g[a]=level;g[u]=p;g[v]=q;const key=numberOf(g);if((p-x)*(t-q)!==(q-y)*(r-p))corners.add(key);return key;});
     if(!up)loop.reverse();if(area>0)outer=loop;else holes.push(loop);
    }
    drawn.push({outer,holes,box:box-1,side:2*a+up});
   }
  }
 }
 // A corner of one face is one of all it lies on: a box beside a lower one ends in the middle of a straight side of its top.
 const cornered=(loop:readonly number[])=>loop.filter(key=>corners.has(key)).map(point),faces=drawn.map((f):JoinedFace=>({...f,outer:cornered(f.outer),holes:f.holes.map(cornered)}));
 // Every edge belongs to two faces, once each way round.
 const seen=new Set<string>();for(const {outer,holes} of faces)for(const loop of [outer,...holes])for(let i=0;i<loop.length;i++){const key=`${loop[i]},${loop[(i+1)%loop.length]}`;if(seen.has(key))return;seen.add(key);}
 for(const key of seen){const [p,q]=key.split(',');if(!seen.has(`${q},${p}`))return;}
 return {points,faces,volume};
}
/** The boxes as one body, its faces named after the box and the side they come from, or undefined where the kernel has to join them. */
export function joinedBoxes(k:ExactKernel,boxes:readonly (BoxExtent&{readonly id:string})[],named:boolean):ExactSolid|undefined{
 const joined=joinBoxes(boxes);if(!joined)return;const {points,faces,volume}=joined;
 try{
  const solid=k.polyhedron(points,faces.map(f=>f.holes.length?f:f.outer),{tolerance:1e-6});if(Math.abs(k.volume(solid)/volume-1)>1e-9||!k.isValid(solid))return;
  if(!named)return solid;
  const own=k.topology(solid).faces,size=points.reduce((m,p)=>Math.max(m,...p.map(Math.abs)),1);
  // The kernel keeps the order of the faces; where it did not, a name would stand for another face.
  if(own.length!==faces.length||own.some(({normal,point},i)=>{const {side,outer}=faces[i],a=side>>1;return normal[a]*(side&1?1:-1)<.999||Math.abs(point[a]-points[outer[0]][a])>1e-6*size;}))return;
  const first=k.nameFaces(solid,faces.map(({box,side})=>exactMadeFaceName(boxes[box].id,`p${side}.6`)));
  return k.nameFaces(first,settledNames(k.topology(first)));
 }catch(error){if(error instanceof ExactKernelError)return;throw error;}
}
