// SPDX-License-Identifier: BSD-3-Clause
// View-only layer for headless review. None of the meshes below are used
// for export, collision preparation, mass or project history.
import {Box3,Matrix4,Vector3} from 'three';
import {bodyFinish,explodeOffsets,planExplodedView,t} from '@brickwright/cad-core';
import {RENDER_VIEWS} from '@brickwright/cad-geometry';
import {rasterize} from './studio-raster.mjs';

function invalid(name){
 throw new RangeError(t`Invalid ${name}`);
}
function frameBox(frame){
 if(!frame)return;
 for(const v of [frame.min,frame.max]){
  if(v?.length!==3||!Array.from(v).every(Number.isFinite))invalid('frame');
 }
 const box=new Box3(new Vector3(...frame.min),new Vector3(...frame.max));
 if(box.isEmpty()||box.min.equals(box.max))invalid('frame');
 return box;
}

function displayTransforms(doc,bodies,motion,factor){
 const result=new Map(motion);
 for(const matrix of result.values()){
  if(!matrix?.isMatrix4||!matrix.elements.every(Number.isFinite))invalid('motion');
 }
 if(!factor||bodies.length<2)return result;
 const items=bodies.map(body=>{
  const bounds=new Box3().setFromArray(body.positions);
  if(result.has(body.id))bounds.applyMatrix4(result.get(body.id));
  return {id:body.id,bounds:{min:bounds.min.toArray(),max:bounds.max.toArray()}};
 });
 // A saved exploded view takes precedence over automatic placement.
 let view=doc.assembly?.views?.[0];
 if(!view){
  const scene=new Box3();
  for(const item of items)scene.union(frameBox(item.bounds));
  const span=scene.getSize(new Vector3()).length();
  // Prefer a stack when the centres line up along an axis. A radial
  // explosion would leave several parts translated by the same amount.
  const stacked=[2,0,1].find(axis=>items.every(({bounds})=>bounds.min.every((v,k)=>
   k===axis||Math.abs(v+bounds.max[k]-items[0].bounds.min[k]-items[0].bounds.max[k])<=span*1e-5)));
  const mode=stacked===undefined?'radial':'axis';
  const axis=[0,1,2].map(k=>Number(k===(stacked??2)));
  let id=0;
  view=planExplodedView(doc,items,{mode,axis,spacing:Math.min(1e5,Math.max(.01,span*.38))},()=>String(++id));
 }
 const offsets=explodeOffsets({assembly:{...doc.assembly,views:[view]}},view.id,1);
 for(const [id,delta] of offsets){
  const translation=new Matrix4().makeTranslation(...delta.map(v=>v*factor));
  result.set(id,translation.multiply(result.get(id)??new Matrix4()));
 }
 return result;
}

function surfaceFinish(doc,id){
 const node=doc.nodes[id];
 if(!node)return 'satin';
 const finish=bodyFinish(doc,id);
 if(finish!=='satin'||node.finish)return finish;
 switch(node.physics?.material){
  case 'rubber':return 'rubber';
  case 'steel':return 'metal';
  case 'foam':case 'wood':return 'matt';
  default:return finish;
 }
}

function moved(positions,transform){
 if(!transform)return positions;
 const copy=new Float64Array(positions.length),point=new Vector3();
 for(let i=0;i<positions.length;i+=3)point.fromArray(positions,i).applyMatrix4(transform).toArray(copy,i);
 return copy;
}

/**
 * Render evaluated geometry to PNG. An optional motion map holds world-space
 * Matrix4 deltas from the authored pose. The frame bounds can be shared by
 * all frames of a comparison or animation.
 */
export async function studio(doc,geometry,options={}){
 const {size=512,view='iso',explode=0,section,transparent=[],objectIds,frame,motion}=options;
 if(!Number.isInteger(size)||size<64||size>1024)invalid('--size (64..1024)');
 if(!RENDER_VIEWS.includes(view))throw new RangeError(t('Invalid views'));
 if(!Number.isFinite(explode)||explode<0||explode>10)invalid('--explode (0..10)');
 if(section!==undefined&&!Number.isFinite(section))invalid('--section');
 if(objectIds!==undefined&&(!Array.isArray(objectIds)||!objectIds.length))invalid('--objects');
 if(!Array.isArray(transparent))invalid('--transparent');
 const box=frameBox(frame);
 const solids=geometry.bodies.filter(b=>!b.hole&&b.indices.length);
 const ids=new Set(solids.map(b=>b.id));
 for(const id of [...(objectIds??[]),...transparent])if(!ids.has(id))throw new Error(t`Unknown body: ${id}`);
 const selected=new Set(objectIds??ids);
 const bodies=solids.filter(b=>selected.has(b.id));
 const transforms=displayTransforms(doc,bodies,motion,explode);
 let visible=bodies;
 if(bodies.some(b=>doc.nodes[b.id]?.physics?.sourcePreset)||doc.nodes['electronics-controller']){
  // Loading the equipment assets is unnecessary for ordinary CAD parts.
  const {previewBodies}=await import('../../scripts/lib/robot-preview.mjs');
  visible=previewBodies(doc,geometry,{motion:transforms,selected});
 }
 const bounds=new Box3(),cache=new WeakMap();
 const surfaces=visible.map(body=>{
  // The coloured faces of one purchased component share a vertex buffer.
  const transform=transforms.get(body.id);
  let group=cache.get(body.positions);
  if(!group||group.transform!==transform){
   group={transform,positions:moved(body.positions,transform)};
   bounds.union(new Box3().setFromArray(group.positions));
   cache.set(body.positions,group);
  }
  const finish=transparent.includes(body.id)?'glass':surfaceFinish(doc,body.id);
  return {...body,positions:group.positions,finish,overlay:!body.id,
   transparent:finish==='glass'};
 });
 if(!surfaces.length)throw new Error(t('Unknown object id'));
 return rasterize(surfaces,box??bounds,{...options,size,view});
}
