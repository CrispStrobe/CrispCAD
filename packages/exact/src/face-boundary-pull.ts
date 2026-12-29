// SPDX-License-Identifier: BSD-3-Clause
import {describeFaceName,faceBoundaryRegion,faceSketchFrame,flatFaceOf,t} from '@brickwright/cad-core';
import type {CadDocument,DrawnLoop,EvaluatedExactFeature,SolidNode} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactProfile,ExactSolid} from '@crispcad/exact-kernel';
import {nameExtruded} from './face-names.js';
import {putOn,sheetPartOf} from './sheet-metal.js';

type ExactFeatureNode=Extract<SolidNode,{kind:'exact-feature'}>;

/** Re-read the selected face of the current source, offset its exterior, and add or subtract the resulting prism. */
export function applyFaceBoundaryPull(k:ExactKernel,doc:CadDocument,node:ExactFeatureNode,source:ExactSolid,feature:EvaluatedExactFeature,indices:readonly number[],profileOf:(loop:DrawnLoop)=>ExactProfile):ExactSolid{
 const invalid=(message:string):never=>{throw new ExactKernelError('invalid-input',message);};
 if(sheetPartOf(source))invalid(t('Offset and pull needs a solid other than a sheet-metal part.'));
 const topology=k.topology(source),faces=indices.map(index=>topology.faces[index]),name=faces[0]?.name;
 if(!name||faces.some(face=>face.name!==name))throw new ExactKernelError('invalid-input',t('Choose one named flat face to offset and pull.'));
 const frame=faceSketchFrame(doc,node.source,name,flatFaceOf(faces,()=>describeFaceName(doc,name)));
 const chosen=new Set(indices),edges=topology.edges.filter(edge=>edge.faces.filter(face=>chosen.has(face)).length===1);
 const {outer,holes}=faceBoundaryRegion(edges,frame),distance=feature.distance2!,depth=Math.abs(feature.size);
 const original=profileOf(outer),{min,max}=k.profile.bounds(original);
 const collapsed=()=>invalid(t('The boundary offset removes the profile. Use a smaller inward offset.'));
 if(distance<0&&-2*distance>=Math.min(max[0]-min[0],max[1]-min[1])-1e-8)collapsed();
 let outline:ExactProfile;
 if(outer.kind==='circle'&&distance){
  const radius=outer.radius+distance;if(radius<=1e-6)collapsed();
  outline=profileOf({...outer,radius});
 }else outline=distance?k.profile.offset(original,distance,false):original;
 const region=holes.length?k.profile.subtract(outline,...holes.map(profileOf)):outline;
 const area=k.profile.area(region);
 if(!(area>1e-8))collapsed();
 const prism=nameExtruded(k,k.extrude(region,depth),()=>undefined,`${node.id}:g`);
 const pull=feature.size>0,tool=putOn(k,pull?prism:k.translate(prism,[0,0,-depth]),frame,frame.origin);
 const before=k.volume(source),solid=pull?k.union(source,tool):k.subtract(source,tool),after=k.volume(solid);
 const change=pull?after-before:before-after;
 if(!(after>1e-9))invalid(t('This recess would remove the whole body. Use a shallower pull distance.'));
 if(!(change>1e-9))invalid(t('The offset profile adds or removes no material. Change the offset or pull distance.'));
 if(k.solidCount(solid)!==k.solidCount(source))invalid(t('The offset and pull would disconnect the body. Change the offset or pull distance.'));
 const maxChange=area*depth;
 if(change>maxChange+Math.max(1e-6,maxChange*1e-6)||!k.isValid(solid))
  throw new ExactKernelError('kernel-failure',t('The offset and pull did not produce a valid solid.'));
 return solid;
}
