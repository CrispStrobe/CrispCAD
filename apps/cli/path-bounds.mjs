// SPDX-License-Identifier: BSD-3-Clause
// A conservative swept-surface test. Keep B in its rest frame and move A
// relative to it. BVH queries and separating planes can exclude contact,
// never declare a collision. Only a solid intersection/gap test can do that.
import {applyMotion,composeMotion,IDENTITY_MOTION} from '@brickwright/cad-core';
import {TriangleBvh} from '@brickwright/cad-geometry';
import {distance,dot} from './mechanical-sweep.mjs';

export function relativeChain(links,a,b){
 const left=links.filter(link=>link.moving.includes(a));
 const right=links.filter(link=>link.moving.includes(b));
 // Cancel common outer rigid motions, e.g. two gears on one carrier.
 while(left.length&&left.at(-1)===right.at(-1)){left.pop();right.pop();}
 return [...left.map(link=>({link,sign:1})),...right.reverse().map(link=>({link,sign:-1}))];
}

export function relativePose(chain,values){
 let m=IDENTITY_MOTION;
 for(const {link,sign} of chain)m=composeMotion(link.pose(sign*values[link.index]),m);
 return m;
}

// The parameter runs from 0 to 1 within ONE linear keyframe segment.
// For y = R(x-p)+p+d, |y''| <= |x''| + 2 w |x'| + w² |x-p|.
// The sphere about the previous pivot includes any inner slide excursion.
// Screw translation is parallel to the axis, so negating a command also
// gives the exact inverse for the links on B's side.
export function segmentBounds(chain,tracks,k,body){
 const {min,max}=body.bounds;
 let center=min.map((x,i)=>(x+max[i])/2),radius=distance(min,max)/2;
 let speed=0,acceleration=0;
 for(const {link} of chain){
  const values=tracks[link.index].values,lo=values[k],hi=values[k+1];
  const delta=Math.abs(hi-lo),w=delta*link.radians;
  if(link.pivot){
   radius+=distance(center,link.pivot);
   center=link.pivot;
   acceleration+=2*w*speed+w*w*radius;
   speed+=w*radius;
  }
  radius+=Math.max(Math.abs(lo),Math.abs(hi))*link.advance;
  speed+=delta*link.advance;
 }
 return {speed,acceleration};
}

const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function triangle(a,b,c){
 const edges=[sub(b,a),sub(c,b),sub(a,c)];
 return {a,b,c,edges,normal:cross(edges[0],edges[1])};
}

// The six moving vertices span the convex hull of both triangle poses.
// Any separating direction is sufficient. A missed direction just causes
// subdivision. Reject zero axes, including parallel-edge cross products.
function separated(axis,left,right,fixed,pad){
 const norm2=dot(axis,axis);
 if(!norm2)return false;
 const a=dot(axis,left.a),b=dot(axis,left.b),c=dot(axis,left.c);
 const d=dot(axis,right.a),e=dot(axis,right.b),f=dot(axis,right.c);
 const x=dot(axis,fixed.a),y=dot(axis,fixed.b),z=dot(axis,fixed.c);
 const gap=Math.max(Math.min(a,b,c,d,e,f)-Math.max(x,y,z),Math.min(x,y,z)-Math.max(a,b,c,d,e,f));
 return gap>0&&gap*gap>pad*pad*norm2;
}

function disjoint(left,right,fixed,pad){
 const test=axis=>separated(axis,left,right,fixed,pad);
 if(test(fixed.normal)||test(left.normal)||test(right.normal))return true;
 for(const e of fixed.edges){
  if(test(cross(e,fixed.normal)))return true;
  for(const other of left.edges)if(test(cross(e,other)))return true;
  for(const other of right.edges)if(test(cross(e,other)))return true;
 }
 for(const edge of left.edges)if(test(cross(edge,left.normal)))return true;
 for(const edge of right.edges)if(test(cross(edge,right.normal)))return true;
 return false;
}

function vertices(body,m){
 const points=[],p=body.positions;
 for(let i=0;i<p.length;i+=3){
  const v=[p[i],p[i+1],p[i+2]];
  points.push(m?applyMotion(m,v):v);
 }
 return points;
}

export function fixedSurface(body,charge){
 const tree=new TriangleBvh({vertices:body.positions,triangles:body.indices},charge);
 // The BVH drops tiny triangles. A positive conclusion requires all faces.
 if(tree.triangleCount!==body.indices.length/3)return null;
 const points=vertices(body),ix=body.indices,faces=[];
 for(let i=0;i<ix.length;i+=3)faces.push(triangle(points[ix[i]],points[ix[i+1]],points[ix[i+2]]));
 return {tree,faces,bounds:body.bounds};
}

export function excludesContact(body,target,m0,m1,pad,charge){
 // The maximum departure from a chord is already included in pad.
 const {tree,faces,bounds}=target;
 charge(body.positions.length/3);
 const start=vertices(body,m0),end=vertices(body,m1),ix=body.indices;
 const min=[0,0,0],max=[0,0,0],box={min,max};
 triangles:for(let i=0;i<ix.length;i+=3){
  charge();
  const a=ix[i],b=ix[i+1],c=ix[i+2];
  for(let k=0;k<3;k++){
   min[k]=Math.min(start[a][k],start[b][k],start[c][k],end[a][k],end[b][k],end[c][k])-pad;
   max[k]=Math.max(start[a][k],start[b][k],start[c][k],end[a][k],end[b][k],end[c][k])+pad;
   if(min[k]>bounds.max[k]||max[k]<bounds.min[k])continue triangles;
  }
  let left,right;
  for(const j of tree.overlappingTriangles(box,charge)){
   left??=triangle(start[a],start[b],start[c]);
   right??=triangle(end[a],end[b],end[c]);
   if(!disjoint(left,right,faces[j],pad))return false;
  }
 }
 return true;
}
