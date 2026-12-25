// SPDX-License-Identifier: BSD-3-Clause
// Display meshes for exact features: the exact result tessellated at EXACT_DISPLAY_TOLERANCE in
// the feature's local frame, keyed to the model it was computed from (exactFeatureKey), so the
// Manifold evaluator can show it without the kernel and refuse it once it is out of date.
import {exactCodeKey,exactFeatureKey,loftKey,t} from '@brickwright/cad-core';
import type {BendReport,CadDocument,ExactFeatureDisplay} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel} from '@crispcad/exact-kernel';
import {lowerDocumentNode} from './lower-document.js';
import type {ExactFeatureLimits} from './lower-document.js';
import type {BrepCache} from './step-import.js';
import {hasSplitFaces,splitSeams} from './split-faces.js';
import {bendReport} from './sheet-metal.js';
import {displayTessellation} from './display-mesh.js';

export {displayMesh,displayTessellation} from './display-mesh.js';

export interface ExactFeatureResult {display:ExactFeatureDisplay;volume:number;bend?:BendReport;/** Extrude and cut on a face: separate solids, when more than one. */pieces?:number}
/** The exact feature `id` built on the exact kernel and tessellated for display. Call inside `k.scope`. */
export function exactFeatureDisplay(k:ExactKernel,doc:CadDocument,id:string,options:{limits?:ExactFeatureLimits;breps?:BrepCache}={}):ExactFeatureResult{
 const node=doc.nodes[id];
 if(node?.kind!=='exact-feature'&&node?.kind!=='loft'&&node?.kind!=='code')throw new ExactKernelError('invalid-input',t`${id} is not an exact feature`);
 const solid=lowerDocumentNode(k,doc,id,{local:true,limits:options.limits,breps:options.breps});
 if(!k.isValid(solid))throw new ExactKernelError('kernel-failure',t`${node.name}: the exact result is not a valid closed solid.`);
 const mesh=displayTessellation(k,solid,node.name);
 if(node.kind==='code')return {display:{sourceKey:exactCodeKey(node.program),...mesh},volume:k.volume(solid)};
 if(node.kind==='loft')return {display:{sourceKey:loftKey(doc,id),...mesh},volume:k.volume(solid)};
 const bend=bendReport(solid,id);
 const seams=hasSplitFaces(doc,id)?splitSeams(k,doc,solid):[];
 const pieces=node.sketchId?k.solidCount(solid):1;
 return {display:{sourceKey:exactFeatureKey(doc,id),...mesh,...(seams.length?{seams}:{})},volume:k.volume(solid),...(bend?{bend}:{}),...(pieces>1?{pieces}:{})};
}
