// SPDX-License-Identifier: BSD-3-Clause
// Ribs on the mesh kernel (packages/core/src/rib.ts): the drawn-out wall less the body, and of that the pieces the line runs through.
import type {Manifold} from 'manifold-3d';
import {DEFAULT_SWEEP_STEPS,ribEscapes,ribLayout,ribMessages} from '@brickwright/cad-core';
import type {CodeShape,RibDefinition} from '@brickwright/cad-core';

export function ribSolid(body:Manifold,rib:RibDefinition,build:(shape:CodeShape)=>Manifold,keep:(solid:Manifold)=>Manifold):Manifold{
 if(body.isEmpty())throw new Error(ribMessages.empty());
 const bounds=body.boundingBox(),{tool,probes}=ribLayout(rib,bounds),slivers=probes.map(build);
 const pieces=keep(build(tool).subtract(body)).decompose().map(keep).filter(piece=>slivers.some(probe=>keep(piece.intersect(probe)).volume()>probe.volume()*1e-3));
 if(!pieces.length)throw new Error(ribMessages.empty());
 if(pieces.some(piece=>ribEscapes(piece.boundingBox(),bounds)))throw new Error(ribMessages.open());
 return pieces.reduce((solid,piece)=>keep(solid.add(piece)),body);
}
/** What the straight sides of a rib along arcs leave out, beside those of its body. */
export function ribFaceting(body:{volume:number;sag:number},rib:RibDefinition,surface:number):{volume:number;sag:number}{
 let own=0;let from=rib.path.start;
 for(const segment of rib.path.segments){
  if(segment.kind==='arc'){const [a,b,c]=[from,segment.via,segment.to],side=(p:readonly number[],q:readonly number[])=>Math.hypot(...p.map((v,i)=>v-q[i])),x=side(a,b),y=side(b,c),z=side(c,a),s=(x+y+z)/2,area=Math.sqrt(Math.max(0,s*(s-x)*(s-y)*(s-z)));if(area>0)own=Math.max(own,(x*y*z/(4*area)+rib.thickness/2)*(1-Math.cos(Math.PI/DEFAULT_SWEEP_STEPS)));}
  from=segment.to;
 }
 // Where the rib meets curved walls of the body, its ends move with their straight sides.
 return {volume:body.volume+body.sag*surface+own*surface,sag:body.sag+own};
}
