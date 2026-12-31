// SPDX-License-Identifier: BSD-3-Clause
import {overlapDepth} from './analysis/overlap-depth.js';
import { checkMeshTopology, weldMesh } from './analysis/mesh-topology.js';
import {activeRoots,holeProfile,localToWorldPoint,t,isSheetNode,sheetMessage,surfaceKey,loftKey} from '@brickwright/cad-core';
import {GeometryResourceLimitError} from './limits.js';
import {triangulatePolyhedron} from './polyhedron.js';
import {sweepSolid} from './sweep.js';
import {ribSolid} from './rib.js';
import {coilSolid,threadSolid} from './helix.js';
import {textProfileContours} from './font-profile.js';
import Module from 'manifold-3d';
import type { Manifold, ManifoldToplevel, CrossSection } from 'manifold-3d';
import { checkDocument, documentGeometryKey, bodyLocalShapeKey, evaluateExtrusion, evaluateRib,evaluateRevolution, evaluateMirror, evaluatePattern, moveMatrix, evaluateSplit, FeatureEvaluationError, compileCode, exactCodeKey, exactFeatureKey, staleExactFeatureError, EXACT_DISPLAY_TOLERANCE, STEP_IMPORT_DISPLAY_TOLERANCE } from '@brickwright/cad-core';
import type { CadDocument, SolidNode, CodeShape,CodeProfile,PlanarSketch,Vec3 } from '@brickwright/cad-core';
import { collisionCSG } from './collision-csg.js';
import { partitionConvex } from './convex.js';
import {finerDocument,finerShape,nodeFaceting} from './faceting.js';
import type {Faceting} from './faceting.js';
import {sliceAssemblyGeometry} from './assembly-section.js';
import {sliceBodiesForFdm} from './slicer/fdm-slicer.js';
import type {FdmSliceSettings} from './slicer/fdm-slicer.js';
import {probeSections} from './analysis/section-probe.js';
import type {SectionProbeRequest} from '@brickwright/cad-core';
import type {AssemblyCut} from './assembly-section.js';
import {offsetSketchProfile} from './sketch-offset.js';
export interface BodyMesh { id: string; name: string; color: string; /** The colour of each triangle where its face has one of its own (face-colours.ts), for exports. */ faceColors?: readonly (string|undefined)[]; reference?: boolean; hole?: boolean; /** An open sheet (version 63): shown, never a solid. */ sheet?: boolean; /** Its open edges, world polylines [x, y, z, …]. */ openEdges?: number[][]; /** A join that has not closed yet: its open edges are shown red. */ unfinished?: boolean; /** Internal worker-client flag: body unchanged and skipped from transfer. */ reused?: boolean; positions: Float32Array; indices: Uint32Array; volume: number; bounds: { min: number[]; max: number[] } }
export interface GeometryResult { sourceKey?: string; bodies: BodyMesh[]; volume: number; triangles: number }
const EMPTY_POSITIONS=new Float32Array(0),EMPTY_INDICES=new Uint32Array(0);
export async function createGeometryKernel(options: { wasmURL?: string; wasmBinary?: Uint8Array } = {}) {
  // Upstream's declaration omits Emscripten's wasmBinary option and locateFile argument.
  const factory = Module as unknown as (options: { locateFile?: (name: string) => string; wasmBinary?: Uint8Array }) => Promise<ManifoldToplevel>;
  const module = await factory({ ...(options.wasmURL ? { locateFile: (name: string) => name.endsWith('.wasm') ? options.wasmURL! : name } : {}), ...(options.wasmBinary ? { wasmBinary: options.wasmBinary } : {}) });
  module.setup();
  // Preserve a verified producer's triangulation. Re-hulling Float32 output a
  // second time can create different coplanar faces at tiny helical interfaces.
  // External or mutated pieces still require canonical convex reconstruction.
  const convexRegistry=new WeakMap<object,{positions:Float64Array;indices:Uint32Array}>();
  const remember=<T extends {positions:Float64Array;indices:Uint32Array}>(piece:T):T=>{convexRegistry.set(piece,{positions:new Float64Array(piece.positions),indices:new Uint32Array(piece.indices)});return piece;};
  // Bounded LRU cache of scaled-only (unrotated, untranslated) root body meshes keyed by
  // `bodyShapeKey(doc, id)`. Moving/rotating a body or editing another body in the scene reuses
  // cached meshes in <1 ms instead of re-compiling scripts and re-running Manifold CSG.
  const bodyCache=createBodyMeshCache();
  return { evaluate: (doc: CadDocument, evaluateOptions?: { skipBodies?: ReadonlySet<string> }) => {
      const skipBodies=evaluateOptions?.skipBodies;
      const retry={value:false,ids:new Set<string>(),entries:new Map<string,CachedBodyMesh>()};
      const first=evaluateDocument(module,doc,false,retry,undefined,bodyCache,skipBodies);
      if(!retry.value)return first;
      // Per body, repair only the bodies that had collapsed vertices (reusing bodyCache for the rest),
      // keep the stable first mesh unless the repair pass closes it completely, and cache the result.
      const repaired=evaluateDocument(module,doc,true,retry,undefined,bodyCache,skipBodies);
      const bodies=first.bodies.map((body,i)=>{
        if(!retry.ids.has(body.id))return body;
        const useRepaired=weldedDefects(body)>0&&weldedDefects(repaired.bodies[i])===0;
        const chosen=useRepaired?repaired.bodies[i]:withoutCollapsedTriangles(body);
        const shapeKey=bodyLocalShapeKey(doc,body.id);
        const rawEntry=retry.entries.get(useRepaired?`repaired:${body.id}`:body.id);
        if(rawEntry){
          if(useRepaired){
            bodyCache.set(shapeKey,rawEntry);
          }else{
            const cleaned=withoutCollapsedTriangles({...body,positions:rawEntry.positions,indices:rawEntry.indices});
            bodyCache.set(shapeKey,{positions:cleaned.positions,indices:cleaned.indices,volume:rawEntry.volume,bounds:rawEntry.bounds,bytes:cleaned.positions.byteLength+cleaned.indices.byteLength});
          }
        }
        return chosen;
      }),solids=bodies.filter(b=>!b.reference&&!b.hole);
      return {...first,bodies,volume:solids.reduce((sum,b)=>sum+b.volume,0),triangles:solids.reduce((sum,b)=>sum+b.indices.length/3,0)};
    }, partitionConvex: (mesh: Pick<BodyMesh,'positions'|'indices'>, maxPieces=2048,preferSteps=false) => partitionConvex(module,mesh.positions,mesh.indices,maxPieces,64,preferSteps).map(remember),
    isConvexPiece(piece:{positions:Float64Array;indices:Uint32Array}){const snapshot=convexRegistry.get(piece);return !!snapshot&&snapshot.positions.length===piece.positions.length&&snapshot.indices.length===piece.indices.length&&snapshot.positions.every((v,i)=>v===piece.positions[i])&&snapshot.indices.every((v,i)=>v===piece.indices[i]);},
    /** What the exact kernel's result for a node is held against (see cross-check.ts in cad-exact): the same model
     * built here, independently, and how far its straight sides can be off. `doc` is already validated; `about` is
     * roughly the volume, to choose how finely curves are drawn. */
    witness(doc:CadDocument,id:string,displays?:ReadonlyMap<string,ExactDisplayMesh>,about?:number):MeshWitness{return witnessOf(module,doc,id,displays,about);},
    collisionCSG: collisionCSG(module,remember),
    sliceAssembly(geometry:GeometryResult,cut:AssemblyCut){return sliceAssemblyGeometry(module,geometry,cut);},
    /** Clean-room FDM G-code slicer using Manifold CrossSection (PLAN.md P42). */
    sliceForPrint(bodies:readonly BodyMesh[],settings?:Partial<FdmSliceSettings>){return sliceBodiesForFdm(module,bodies,settings);},
    /** Section probe: area, perimeter and loops of the bodies cut at a plane, and an optional stack scan. */
    probeSections(bodies:readonly BodyMesh[],request:SectionProbeRequest){return probeSections(module,bodies,request);},
    offsetSketch(sketch:PlanarSketch,context:Pick<CadDocument,'parametric'>,distance:number){return offsetSketchProfile(module,sketch,context,distance);},
    /** Pairwise common volume of evaluated solids (bounding-box prefiltered). `includeReferences`
     * also checks reference parts against the solids (not against each other); a reference that is
     * not a closed solid has no volume to compare and is named in `skippedReferences`. */
    interference(bodies: readonly BodyMesh[], options: InterferenceOptions = {}) {
      const solids = bodies.filter(b => (!b.reference || options.includeReferences) && !b.hole && b.indices.length), open = new Set<string>();
      if (solids.length > 64) throw new GeometryResourceLimitError(t('Interference check is limited to 64 bodies'));
      const minVolume = options.minVolumeMm3 ?? 1e-3, gap = options.clearanceMm ?? 0, built = new Map<string, Manifold>(), pairs: { a: string; b: string; volumeMm3: number; boundsMm?: { min: number[]; max: number[] }; triangles?: number[]; depthMm?: number }[] = [], touching: { a: string; b: string; gapMm: number }[] = [];
      const soup = (shape: Manifold) => { const mesh = shape.getMesh(), out: number[] = []; for (const v of mesh.triVerts) for (let k = 0; k < 3; k++) out.push(mesh.vertProperties[v * mesh.numProp + k]); return out; };
      const solid = (body: BodyMesh) => { let m = built.get(body.id); if (!m) { const mesh = new module.Mesh({ numProp: 3, vertProperties: new Float32Array(body.positions), triVerts: new Uint32Array(body.indices) }); mesh.merge(); m = new module.Manifold(mesh); built.set(body.id, m); if (m.status() !== 'NoError') throw new Error(t`${body.name} is not a closed solid; interference cannot be measured`); } return m; };
      try {
        for (const body of solids) if (body.reference) try { if (!(Math.abs(solid(body).volume()) > 0)) open.add(body.id); } catch { open.add(body.id); }
        for (let i = 0; i < solids.length; i++) for (let j = i + 1; j < solids.length; j++) {
          const A = solids[i], B = solids[j];
          if ((A.reference && B.reference) || open.has(A.id) || open.has(B.id)) continue;
          if ([0, 1, 2].some(k => A.bounds.min[k] > B.bounds.max[k] + gap || B.bounds.min[k] > A.bounds.max[k] + gap)) continue;
          const common = solid(A).intersect(solid(B));
          try {
            const volume = common.volume();
            if (volume > minVolume) { const box = common.boundingBox(), triangles = options.shapes || options.depth ? soup(common) : undefined; pairs.push({ a: A.id, b: B.id, volumeMm3: volume, boundsMm: { min: [...box.min], max: [...box.max] }, ...(options.shapes ? { triangles } : {}), ...(triangles ? { depthMm: overlapDepth(triangles) } : {}) }); }
            else if (gap > 0) { const distance = solid(A).minGap(solid(B), gap); if (distance < gap) touching.push({ a: A.id, b: B.id, gapMm: distance }); }
          } finally { common.delete(); }
        }
      } finally { for (const m of built.values()) m.delete(); }
      return { interfering: pairs, closerThanClearance: touching, ...(open.size ? { skippedReferences: [...open] } : {}) };
    },
    /** Mesh repair (P27): closed shells merged into one solid, outward ones joined and inward ones (voids) cut from
     * them. Undefined when a shell is not a solid Manifold accepts. */
    unionShells(shells: readonly { positions: number[]; indices: number[]; inward: boolean }[]) {
      const built: Manifold[] = [];
      try {
        const make = (shell: { positions: number[]; indices: number[]; inward: boolean }) => {
          const tri = new Uint32Array(shell.indices);
          if (shell.inward) for (let i = 0; i < tri.length; i += 3) [tri[i + 1], tri[i + 2]] = [tri[i + 2], tri[i + 1]];
          const mesh = new module.Mesh({ numProp: 3, vertProperties: new Float32Array(shell.positions), triVerts: tri });
          mesh.merge(); const m = new module.Manifold(mesh); built.push(m);
          if (m.status() !== 'NoError') throw new Error('not a solid');
          return m;
        };
        const solids = shells.filter(s => !s.inward).map(make), voids = shells.filter(s => s.inward).map(make);
        if (!solids.length) return undefined;
        let result = module.Manifold.union(solids); built.push(result);
        if (voids.length) { const cut = module.Manifold.union(voids); built.push(cut); result = module.Manifold.difference([result, cut]); built.push(result); }
        if (result.status() !== 'NoError' || result.isEmpty()) return undefined;
        const mesh = result.getMesh(), positions: number[] = [];
        for (let i = 0; i < mesh.numVert; i++) for (let k = 0; k < 3; k++) positions.push(mesh.vertProperties[i * mesh.numProp + k]);
        return { positions, indices: Array.from(mesh.triVerts), volume: result.volume() };
      } catch { return undefined; } finally { for (const m of built) m.delete(); }
    },
    /** Ready to print (P29): each solid's lowest `mm` bevelled inward at 45° (in steps of at most 0.1 mm), so that the
     * squashed first layer does not bulge out (elephant's foot). Undefined `mm` or 0: the bodies as they are. A body
     * that would lose more than half its volume is left as it is and named in `skipped`. */
    bevelFirstLayer(bodies: readonly BodyMesh[], mm: number): { bodies: BodyMesh[]; skipped: string[] } {
      if (!(mm > 0)) return { bodies: [...bodies], skipped: [] };
      if (mm > 5) throw new RangeError(t('The first-layer bevel is at most 5 mm.'));
      const skipped: string[] = [];
      const out = bodies.map(body => {
        if (body.reference || body.hole || !body.indices.length) return body;
        const made: { delete(): void }[] = [];
        try {
          const mesh = new module.Mesh({ numProp: 3, vertProperties: new Float32Array(body.positions), triVerts: new Uint32Array(body.indices) }); mesh.merge();
          const solid = new module.Manifold(mesh); made.push(solid);
          const { min, max } = solid.boundingBox(), foot = solid.slice(min[2] + Math.min(0.02, mm / 8)); made.push(foot);
          if (foot.isEmpty()) return body;
          const steps = Math.min(50, Math.max(2, Math.ceil(mm / 0.1))), h = mm / steps, pad = 10 + mm;
          const outside = module.CrossSection.square([max[0] - min[0] + 2 * pad, max[1] - min[1] + 2 * pad]).translate([min[0] - pad, min[1] - pad]); made.push(outside);
          const rings: Manifold[] = [];
          for (let i = 0; i < steps; i++) {
            const rawInset = foot.offset(-mm * (1 - i / steps), 'Miter', 2); made.push(rawInset);
            const inset = rawInset.simplify(Math.min(1e-2, mm / 10)); made.push(inset);
            const ring = module.CrossSection.difference([outside, inset]); made.push(ring);
            const slab = ring.extrude(h + (i ? 0 : 0.01)).translate([0, 0, min[2] + i * h - (i ? 0 : 0.01)]); made.push(slab); rings.push(slab);
          }
          const cutter = module.Manifold.union(rings); made.push(cutter);
          const result = solid.subtract(cutter); made.push(result);
          if (result.status() !== 'NoError' || result.isEmpty() || result.volume() < solid.volume() / 2) { skipped.push(body.id); return body; }
          const m = result.getMesh(), positions = new Float32Array(m.numVert * 3);
          for (let i = 0; i < m.numVert; i++) for (let k = 0; k < 3; k++) positions[i * 3 + k] = m.vertProperties[i * m.numProp + k];
          return { ...body, positions, indices: new Uint32Array(m.triVerts), volume: result.volume() };
        } catch { skipped.push(body.id); return body; } finally { for (const m of made) m.delete(); }
      });
      return { bodies: out, skipped };
    },
    /** The part of a closed body inside a box (requirements: the other body near the one that moves). Undefined when it is not
     * a closed solid or nothing of it is inside. */
    clipBody(body: BodyMesh, box: { min: readonly number[]; max: readonly number[] }): BodyMesh | undefined {
      const mesh = new module.Mesh({ numProp: 3, vertProperties: new Float32Array(body.positions), triVerts: new Uint32Array(body.indices) }); mesh.merge();
      const solid = new module.Manifold(mesh), cube = module.Manifold.cube(box.max.map((v, i) => v - box.min[i]) as [number, number, number], false).translate(box.min as [number, number, number]);
      const part = solid.intersect(cube);
      try {
        if (solid.status() !== 'NoError' || part.isEmpty()) return undefined;
        const m = part.getMesh(), positions = new Float32Array(m.numVert * 3);
        for (let i = 0; i < m.numVert; i++) for (let j = 0; j < 3; j++) positions[i * 3 + j] = m.vertProperties[i * m.numProp + j];
        const b = part.boundingBox();
        return { ...body, positions, indices: new Uint32Array(m.triVerts), volume: part.volume(), bounds: { min: [...b.min], max: [...b.max] } };
      } finally { solid.delete(); cube.delete(); part.delete(); }
    },
    hullPoints(points: readonly [number,number,number][]) { if(points.length<4||points.length>4096||points.some(p=>p.length!==3||p.some(v=>!Number.isFinite(v)||Math.abs(v)>1e6)))throw new Error(t('Collision hull points exceed the finite geometry budget'));const hull=module.Manifold.hull(points);try{if(hull.isEmpty())throw new Error(t('Collision segment is degenerate'));const mesh=hull.getMesh();return remember({positions:new Float64Array(Array.from({length:mesh.numVert*3},(_,i)=>mesh.vertProperties[Math.floor(i/3)*mesh.numProp+i%3])),indices:new Uint32Array(mesh.triVerts)});}finally{hull.delete();} },
  };
}
export interface InterferenceOptions { minVolumeMm3?: number; clearanceMm?: number; includeReferences?: boolean; /** Also the solid each pair shares, for showing it: `triangles`, three points each, and how deep they go into each other (`depthMm`, overlap-depth.ts). */ shapes?: boolean; /** `depthMm` without the triangles. */ depth?: boolean }
export type GeometryKernel = Awaited<ReturnType<typeof createGeometryKernel>>;
// Do not globally replace centred construction: it changes stable CSG triangulations.
// Retry with the repair pass (origin construction of centred cylinders, Float32 welding of
// touching union parts) only when distinct manifold vertices collapse to the same Float32 export
// coordinate. Normal evaluation uses no snapping or gap tolerance.
function hasCollapsedVertices(mesh:BodyMesh):boolean {
  const n=(mesh.positions.length/3)|0;
  if(n<2)return false;
  // Zero-allocation open-addressed hash table over exact Float32 bit patterns (normalizing -0 to +0).
  const u32=new Uint32Array(mesh.positions.buffer,mesh.positions.byteOffset,n*3);
  let size=16;while(size<n*2)size<<=1;
  const mask=size-1,table=new Int32Array(size).fill(-1);
  for(let v=0;v<n;v++){
    const o=v*3;
    let bx=u32[o],by=u32[o+1],bz=u32[o+2];
    if(bx===0x80000000)bx=0;if(by===0x80000000)by=0;if(bz===0x80000000)bz=0;
    let slot=(Math.imul(bx,0x9e3779b1)^Math.imul(by,0x85ebca6b)^Math.imul(bz,0xc2b2ae35))&mask;
    while(true){
      const existing=table[slot];
      if(existing===-1){table[slot]=v;break;}
      const eo=existing*3;
      let ex=u32[eo],ey=u32[eo+1],ez=u32[eo+2];
      if(ex===0x80000000)ex=0;if(ey===0x80000000)ey=0;if(ez===0x80000000)ez=0;
      if(ex===bx&&ey===by&&ez===bz)return true;
      slot=(slot+1)&mask;
    }
  }
  return false;
}
function weldedDefects(body:BodyMesh):number {
  const check=checkMeshTopology(weldMesh(body));return check.openEdges+check.nonManifoldEdges+check.degenerateTriangles;
}
/** Triangles whose corners became one point in Float32 are lines: without them the same closed surface
 * remains, if every other edge already has its partner. Any other defect is left as it is, to be reported. */
function withoutCollapsedTriangles(body:BodyMesh):BodyMesh {
  if(body.reference)return body;
  const mesh=weldMesh(body),check=checkMeshTopology(mesh);
  if(!check.degenerateTriangles||check.openEdges||check.nonManifoldEdges)return body;
  const indices:number[]=[],T=mesh.triangles;
  for(let t=0;t<T.length;t+=3)if(T[t]!==T[t+1]&&T[t+1]!==T[t+2]&&T[t+2]!==T[t])indices.push(T[t],T[t+1],T[t+2]);
  return {...body,positions:new Float32Array(mesh.vertices),indices:new Uint32Array(indices)};
}
/** A sheet (version 63) as it is shown: its display mesh placed, with its open edges. Stale: the exact kernel must build it first. */
function sheetMesh(doc:CadDocument,node:SolidNode):BodyMesh{
  if(node.kind!=='surface'&&node.kind!=='exact-feature')throw new Error(sheetMessage(node));
  const key=node.kind==='surface'?surfaceKey(doc,node.id):exactFeatureKey(doc,node.id);
  if(!node.display||node.display.sourceKey!==key)throw staleExactFeatureError(node);
  const placed=referenceMesh({...node,kind:'mesh',positions:node.display.positions,indices:node.display.indices} as Extract<SolidNode,{kind:'mesh'}>);
  const origin=node.transform.position,[u,v,w]=([[1,0,0],[0,1,0],[0,0,1]] as Vec3[]).map(axis=>localToWorldPoint(axis,node.transform).map((value,i)=>value-origin[i]));
  const openEdges=node.display.openEdges?.map(line=>line.map((_,i)=>{const j=i%3,k=i-j;return origin[j]+line[k]*u[j]+line[k+1]*v[j]+line[k+2]*w[j];}));
  return {...placed,sheet:true,...(openEdges?.length?{openEdges}:{}),...(node.kind==='exact-feature'?{unfinished:true}:{})};
}
function referenceMesh(node:Extract<SolidNode,{kind:'mesh'}>):BodyMesh{
  const origin=node.transform.position;
  const axes:Vec3[]=[[1,0,0],[0,1,0],[0,0,1]];
  const [u,v,w]=axes.map(axis=>localToWorldPoint(axis,node.transform).map((value,i)=>value-origin[i]));
  const positions=new Float32Array(node.positions.length),min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<positions.length;i+=3){
    const x=node.positions[i],y=node.positions[i+1],z=node.positions[i+2];
    for(let j=0;j<3;j++){
      const value=positions[i+j]=origin[j]+x*u[j]+y*v[j]+z*w[j];
      min[j]=Math.min(min[j],value);
      max[j]=Math.max(max[j],value);
    }
  }
  return {id:node.id,name:node.name,color:node.color,reference:true,positions,
    indices:new Uint32Array(node.indices),volume:0,bounds:{min,max}};
}

/** The mesh of an exact feature, as just built by the exact kernel, in the feature's own frame. */
export interface ExactDisplayMesh {positions:ArrayLike<number>;indices:ArrayLike<number>;sag:number}
export interface MeshWitness {
  volume:number;area:number;bounds:{min:number[];max:number[]};
  /** Separate solids: as built, and with those counted as one that are closer than the straight sides can tell. */
  solids:{most:number;least:number};
  faceting:Faceting;
}
/** A body's mesh is drawn with straight sides, and what those can hide is no more than this share of its volume, where
 * sixteen times as many sides are enough for that. */
const WITNESS_PRECISION=2e-3;
function witnessOf(module:ManifoldToplevel,doc:CadDocument,id:string,displays?:ReadonlyMap<string,ExactDisplayMesh>,about?:number):MeshWitness{
  const look=(finer:number,size=0)=>{let out:MeshWitness|undefined;evaluateDocument(module,finer>1?finerDocument(doc,finer):doc,false,undefined,{id,displays,finer,size,done:witness=>{out=witness;}});return out;};

  // Thin round walls: their straight sides alone could hide a real fault. Four times as many leave a sixteenth of it.
  // How much is known before the body is built, so it is built once.
  for(const finer of about?[1,2,4,8,16]:[])try{const found=look(finer,about!*WITNESS_PRECISION);if(found)return found;}catch{break;} // too many faces
  for(const finer of [16,4,1])try{const found=look(about?finer:1);if(found)return found;}catch(error){if(finer===1)throw error;}
  throw new Error('unreachable');
}
interface Probe {id:string;/** Curves drawn with so many times the sides. */finer:number;/** Report nothing (and build nothing) if the straight sides could hide more than this volume. */size:number;displays?:ReadonlyMap<string,ExactDisplayMesh>;done(witness:MeshWitness):void}
interface CachedBodyMesh {positions:Float32Array;indices:Uint32Array;volume:number;bounds:{min:number[];max:number[]};bytes:number}
interface BodyMeshCache {get(key:string):CachedBodyMesh|undefined;set(key:string,entry:CachedBodyMesh):void}
const BODY_CACHE_MAX_ENTRIES=64,BODY_CACHE_MAX_BYTES=32*1024*1024;
function createBodyMeshCache():BodyMeshCache{
  const map=new Map<string,CachedBodyMesh>();let totalBytes=0;
  return {
    get(key){const hit=map.get(key);if(!hit)return undefined;map.delete(key);map.set(key,hit);return hit;},
    set(key,entry){
      if(entry.bytes>BODY_CACHE_MAX_BYTES/2)return;
      const old=map.get(key);if(old){totalBytes-=old.bytes;map.delete(key);}
      map.set(key,entry);totalBytes+=entry.bytes;
      while(map.size>BODY_CACHE_MAX_ENTRIES||totalBytes>BODY_CACHE_MAX_BYTES){
        const oldestKey=map.keys().next().value!;const oldest=map.get(oldestKey)!;
        totalBytes-=oldest.bytes;map.delete(oldestKey);
      }
    },
  };
}
/** Applies a body's scale + rigid rotation + translation to its cached unscaled local mesh, returning
 * fresh typed arrays so worker postMessage buffer transfers never detach the cached buffers. */
function transformCachedBody(entry:CachedBodyMesh,node:SolidNode):BodyMesh{
  const {position:origin,rotation,scale}=node.transform,src=entry.positions,indices=entry.indices.slice();
  const sx=scale[0],sy=scale[1],sz=scale[2];
  const hasScale=sx!==1||sy!==1||sz!==1;
  const hasRot=rotation[0]!==0||rotation[1]!==0||rotation[2]!==0;
  const hasPos=origin[0]!==0||origin[1]!==0||origin[2]!==0;
  const volScale=Math.abs(sx*sy*sz);
  let positions:Float32Array,bounds:{min:number[];max:number[]};
  if(!hasScale&&!hasRot&&!hasPos){
    positions=src.slice();
    bounds={min:[...entry.bounds.min],max:[...entry.bounds.max]};
  }else if(!hasRot){
    positions=new Float32Array(src.length);
    const ox=origin[0],oy=origin[1],oz=origin[2];
    if(!hasScale){
      for(let i=0;i<src.length;i+=3){positions[i]=src[i]+ox;positions[i+1]=src[i+1]+oy;positions[i+2]=src[i+2]+oz;}
      bounds={min:[entry.bounds.min[0]+ox,entry.bounds.min[1]+oy,entry.bounds.min[2]+oz],max:[entry.bounds.max[0]+ox,entry.bounds.max[1]+oy,entry.bounds.max[2]+oz]};
    }else{
      for(let i=0;i<src.length;i+=3){positions[i]=src[i]*sx+ox;positions[i+1]=src[i+1]*sy+oy;positions[i+2]=src[i+2]*sz+oz;}
      bounds={min:[entry.bounds.min[0]*sx+ox,entry.bounds.min[1]*sy+oy,entry.bounds.min[2]*sz+oz],max:[entry.bounds.max[0]*sx+ox,entry.bounds.max[1]*sy+oy,entry.bounds.max[2]*sz+oz]};
    }
  }else{
    const rigid={position:origin,rotation,scale:[1,1,1] as Vec3};
    const [u,v,w]=([[1,0,0],[0,1,0],[0,0,1]] as Vec3[]).map(axis=>localToWorldPoint(axis,rigid).map((val,i)=>val-origin[i]));
    positions=new Float32Array(src.length);
    let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;
    const ox=origin[0],oy=origin[1],oz=origin[2],ux=u[0]*sx,uy=u[1]*sx,uz=u[2]*sx,vx=v[0]*sy,vy=v[1]*sy,vz=v[2]*sy,wx=w[0]*sz,wy=w[1]*sz,wz=w[2]*sz;
    for(let i=0;i<src.length;i+=3){
      const x=src[i],y=src[i+1],z=src[i+2];
      const px=positions[i]=ox+x*ux+y*vx+z*wx;
      const py=positions[i+1]=oy+x*uy+y*vy+z*wy;
      const pz=positions[i+2]=oz+x*uz+y*vz+z*wz;
      if(px<minX)minX=px;if(px>maxX)maxX=px;
      if(py<minY)minY=py;if(py>maxY)maxY=py;
      if(pz<minZ)minZ=pz;if(pz>maxZ)maxZ=pz;
    }
    bounds=src.length?{min:[minX,minY,minZ],max:[maxX,maxY,maxZ]}:{min:[0,0,0],max:[0,0,0]};
  }
  return {id:node.id,name:node.name,color:node.color,reference:node.reference,...(node.role==='hole'?{hole:true}:{}),positions,indices,volume:entry.volume*volScale,bounds};
}
/** With `probe`, only that node is built and reported, from a document that is already validated. */
function evaluateDocument(module: ManifoldToplevel, input: CadDocument, exactCylinderOrigins=false, retry?:{value:boolean;ids?:Set<string>;entries?:Map<string,CachedBodyMesh>}, probe?:Probe, bodyCache?:BodyMeshCache, skipBodies?:ReadonlySet<string>): GeometryResult {
  const doc = probe?input:checkDocument(input); const cache = new Map<string, Manifold>(); const owned = new Set<Manifold>();
  const keep = (m: Manifold) => { owned.add(m); return m; };
  const profiles=new Set<CrossSection>(),profileCache=new WeakMap<CodeProfile,CrossSection>();
  const keepProfile=(p:CrossSection)=>{profiles.add(p);return p;};
  const minkowskiProfile=(a:CrossSection,b:CrossSection):CrossSection=>{if(!a.numVert()||!b.numVert())return keepProfile(module.CrossSection.square([0,0]));const parts=(shape:CrossSection):[number,number][][]=>{const polygons=shape.toPolygons(),points=polygons.flat(),hull=keepProfile(module.CrossSection.hull(polygons));if(Math.abs(hull.area()-shape.area())<=Math.max(1e-9,Math.abs(shape.area())*1e-10))return [hull.toPolygons().flat()];return module.triangulate(polygons).map(triangle=>triangle.map(i=>points[i]));};const left=parts(a),right=parts(b),work=left.reduce((n,p)=>n+p.length,0)*right.reduce((n,p)=>n+p.length,0);if(left.length*right.length>10000||work>250000)throw new GeometryResourceLimitError(t('Planar Minkowski operation exceeds the pair budget'));const sums:CrossSection[]=[];for(const x of left)for(const y of right){const points:[number,number][]=x.flatMap(p=>y.map(q=>[p[0]+q[0],p[1]+q[1]] as [number,number]));sums.push(keepProfile(module.CrossSection.hull([points])));}return keepProfile(module.CrossSection.union(sums));};
  // OpenSCAD automatic axes follow the largest requested scale, independent
  // of target-axis order and of whether the corresponding auto flag is set.
  const resizeFactors=(target:readonly number[],auto:readonly boolean[]|undefined,min:readonly number[],max:readonly number[])=>{const specified=target.map((value,i)=>{if(!value)return 0;const extent=max[i]-min[i];if(extent<1e-12)throw new Error(t('Cannot resize a degenerate solid'));return value/extent;}),uniform=Math.max(...specified)||1;return specified.map((scale,i)=>target[i]?scale:auto?.[i]?uniform:1);};
  const buildProfile=(p:CodeProfile):CrossSection=>{
    const previous=profileCache.get(p);if(previous)return previous;let result:CrossSection;
    if(p.kind==='text')result=keepProfile(module.CrossSection.union(textProfileContours(p).map(contours=>keepProfile(new module.CrossSection(contours,'EvenOdd')))));
    else if(p.kind==='empty')result=keepProfile(module.CrossSection.square([0,0]));
    else if(p.kind==='polygon')result=keepProfile(new module.CrossSection(p.contours,'EvenOdd'));
    else if(p.kind==='rectangle')result=keepProfile(module.CrossSection.square(p.size,p.center));
    else if(p.kind==='circle')result=keepProfile(module.CrossSection.circle(p.radius,p.segments));
    else if(p.kind==='resize'){const child=buildProfile(p.profile),bounds=child.bounds();result=child.numVert()?keepProfile(child.scale(resizeFactors(p.size,p.auto,bounds.min,bounds.max) as [number,number])):child;}
    else if(p.kind==='offset'){const child=buildProfile(p.profile);if(!p.round)for(const contour of child.toPolygons())for(let i=0;i<contour.length;i++){const v=contour[i],a=contour[(i+contour.length-1)%contour.length],b=contour[(i+1)%contour.length],length=Math.hypot(a[0]-v[0],a[1]-v[1])*Math.hypot(b[0]-v[0],b[1]-v[1]);if(length&&Math.sqrt(Math.max(0,(1-((a[0]-v[0])*(b[0]-v[0])+(a[1]-v[1])*(b[1]-v[1]))/length)/2))<1e-6)throw new GeometryResourceLimitError(t('Offset corner exceeds the miter budget'));}result=keepProfile(child.offset(p.distance,p.round?'Round':'Miter',1000000,p.segments));}
    else if(p.kind==='affine'){const m=p.matrix;result=keepProfile(buildProfile(p.profile).transform([m[0],m[3],0,m[1],m[4],0,m[2],m[5],1]));}
    else if('profile'in p){const child=buildProfile(p.profile);result=keepProfile(p.kind==='rotate'?child.rotate(p.angle):p.kind==='move'?child.translate(p.vector):child.scale(p.vector));}
    else{const children=p.profiles.map(buildProfile);result=keepProfile(p.kind==='minkowski'?children.reduce(minkowskiProfile):p.kind==='hull'?module.CrossSection.hull(children):p.kind==='union'?module.CrossSection.union(children):p.kind==='subtract'?module.CrossSection.difference(children):module.CrossSection.intersection(children));}
    if(result.numVert()>16384)throw new GeometryResourceLimitError(t('Evaluated profile exceeds 16384 vertices'));profileCache.set(p,result);return result;
  };
  const revolve=(profile:CrossSection,sweep:number,segments:number):Manifold=>{
    const vertices=profile.numVert();
    if(2*vertices*(segments+1)>200000)throw new GeometryResourceLimitError(t('Evaluated revolution exceeds 200000 faces'));
    const bounds=profile.bounds(),negative=vertices>0&&bounds.max[0]<=0;
    if(vertices&&bounds.min[0]<-1e-8&&!negative)throw new Error(t('Revolved profiles must stay on one side of the radial axis'));
    const input=negative?keepProfile(profile.scale([-1,1])):profile,angle=Math.abs(sweep);
    let solid=keep(!angle?module.Manifold.union([]):input.revolve(Math.max(1,Math.ceil(segments*angle/360)),angle));
    if(sweep<0)solid=keep(solid.mirror([0,1,0]));
    if(negative&&angle!==360)solid=keep(solid.rotate([0,0,180]));
    return solid;
  };
  // Repair pass only (see hasCollapsedVertices): parts of a union that should share a face can
  // miss each other by an ulp in double precision (a centred primitive moved into place), so
  // Manifold keeps them as separate shells; Float32 export then stacks their coincident faces into
  // non-manifold edges. Snapping each part to the Float32 grid the export uses makes the faces
  // exactly coincident, and Manifold's union merges them. Normal evaluation never snaps.
  const sameVolume=(a:Manifold,b:Manifold)=>Math.abs(a.volume()-b.volume())<=1e-4*Math.abs(b.volume());
  const weldTouching=(solid:Manifold):Manifold=>{
    if(!exactCylinderOrigins||solid.isEmpty())return solid;
    const parts=solid.decompose();parts.forEach(keep);
    if(parts.length<2)return solid;
    const snapped=parts.map(part=>keep(new module.Manifold(part.getMesh())));
    if(snapped.some(part=>part.status()!=='NoError'))return solid;
    const merged=keep(module.Manifold.union(snapped));
    // Snapping can also open a slanted contact and lose a part of the body: the volume has to stay.
    return merged.status()==='NoError'&&sameVolume(merged,solid)&&merged.decompose().map(keep).length<parts.length?merged:solid;
  };
  // The same miss on faces that stand slanted in space (two legs of a rail cut at the plane between them): no grid
  // holds such a plane, so snapping does not help. There the parts are enlarged about their middles by some
  // millionths, so that they overlap where they touched. Only a closed result of the same volume is taken.
  const defects=(solid:Manifold,collapsed=true):number=>{const m=solid.getMesh(),positions=new Float32Array(m.numVert*3);for(let i=0;i<m.numVert;i++)for(let j=0;j<3;j++)positions[i*3+j]=m.vertProperties[i*m.numProp+j];const check=checkMeshTopology(weldMesh({positions,indices:m.triVerts}));return check.openEdges+check.nonManifoldEdges+(collapsed?check.degenerateTriangles:0);};
  const larger=(part:Manifold,more:number):Manifold=>{if(part.isEmpty())return part;const {min,max}=part.boundingBox(),c=min.map((v,k)=>(v+max[k])/2*-more) as [number,number,number];return keep(keep(part.scale(1+more)).translate(c));};
  // Parts that meet only along an edge or in a point are no solid body: that has to show, not be bridged. What two
  // enlarged parts share grows with the enlargement where they touch in a face, with its square at an edge.
  const meetInFaces=(inputs:Manifold[]):boolean=>{
    const solids=inputs.filter(part=>!part.isEmpty()),one=solids.map(part=>larger(part,1e-5)),two=solids.map(part=>larger(part,2e-5)),boxes=two.map(part=>part.boundingBox());
    for(let i=0;i<solids.length;i++)for(let j=0;j<i;j++){
      if([0,1,2].some(k=>boxes[i].min[k]>boxes[j].max[k]||boxes[j].min[k]>boxes[i].max[k]))continue;
      const shared=keep(module.Manifold.intersection([two[i],two[j]])).volume();
      if(shared>0&&shared>3*keep(module.Manifold.intersection([one[i],one[j]])).volume())return false;
    }
    return true;
  };
  const unionAll=(inputs:Manifold[]):Manifold=>{
    // (Triangles that merely became lines are dropped at the end, without moving anything: withoutCollapsedTriangles.)
    const plain=keep(module.Manifold.union(inputs)),solid=weldTouching(plain);
    if(!exactCylinderOrigins||inputs.length<2||solid.isEmpty()||inputs.length>256||solid.numTri()>50000||!defects(solid,false)||!meetInFaces(inputs))return solid;
    for(const [least,spread] of [[2e-6,0],[4e-6,0],[8e-6,0],[4e-6,.5],[8e-6,.5],[4e-6,1.7],[16e-6,.5],[16e-6,1.7],[32e-6,.5],[32e-6,0]]){
      const result=keep(module.Manifold.union(inputs.map((part,i)=>larger(part,least*(1+spread*(i%3))))));
      // Points that the overlap leaves closer together than the export's grid are joined.
      for(const clean of [result,keep(result.simplify(1e-5)),keep(result.simplify(5e-5))])if(clean.status()==='NoError'&&sameVolume(clean,plain)&&!defects(clean))return clean;
    }
    return solid;
  };
  const scripts=new Map<string,CodeShape>(),turnSegments=Math.min(2048,128*(probe?.finer??1));
  const scriptShape=(node:Extract<SolidNode,{kind:'code'}>):CodeShape=>{let shape=scripts.get(node.id);if(!shape){shape=compileCode(node.program).shape;if(probe&&probe.finer>1)shape=finerShape(shape,probe.finer);scripts.set(node.id,shape);}return shape;};
  const codeCache=new WeakMap<CodeShape,Manifold>();
  const buildCode=(shape:CodeShape):Manifold=>{
    const previous=codeCache.get(shape);if(previous)return previous;let solid:Manifold;
    if(shape.kind==='empty')solid=keep(module.Manifold.union([]));
    else if(shape.kind==='polyhedron'){const mesh=new module.Mesh({numProp:3,vertProperties:new Float32Array(shape.points.flat()),triVerts:new Uint32Array(triangulatePolyhedron(shape.points,shape.faces))});mesh.merge();solid=keep(new module.Manifold(mesh));}
    else if(shape.kind==='box')solid=keep(module.Manifold.cube(shape.size,true));
    else if(shape.kind==='cylinder')solid=keep(module.Manifold.cylinder(shape.height,shape.radius,shape.radius,shape.segments,true));
    else if(shape.kind==='frustum')solid=keep(module.Manifold.cylinder(shape.height,shape.bottom,shape.top,shape.segments,true));
    else if(shape.kind==='profile-extrude'){const profile=buildProfile(shape.profile);if(2*profile.numVert()*(shape.steps+1)>200000)throw new GeometryResourceLimitError(t('Evaluated extrusion exceeds 200000 faces'));solid=keep(profile.extrude(shape.height,shape.steps-1,shape.twist,shape.scaleTop));}
    else if(shape.kind==='sweep')solid=sweepSolid(module,buildProfile(shape.profile),shape.sweep,keep,()=>new GeometryResourceLimitError(t('Evaluated sweep exceeds 200000 faces')));
    else if(shape.kind==='rib')solid=ribSolid(buildCode(shape.shape),shape.rib,buildCode,keep);
    else if(shape.kind==='thread')solid=threadSolid(module,shape.thread,keep);
    else if(shape.kind==='coil')solid=coilSolid(module,buildProfile(shape.profile),shape.coil,keep,()=>new GeometryResourceLimitError(t('Evaluated sweep exceeds 200000 faces')));
    else if(shape.kind==='revolve')solid=revolve(buildProfile(shape.profile),shape.angle,shape.segments);
    else if(shape.kind==='extrude')solid=keep(module.Manifold.extrude([shape.points],shape.height));
    else if(shape.kind==='sphere')solid=keep(module.Manifold.sphere(shape.radius,shape.segments));
    else if(shape.kind==='affine'){const m=shape.matrix;solid=keep(buildCode(shape.shape).transform([m[0],m[4],m[8],0,m[1],m[5],m[9],0,m[2],m[6],m[10],0,m[3],m[7],m[11],1]));}
    else if(shape.kind==='mirror')solid=keep(buildCode(shape.shape).mirror(shape.vector));
    else if(shape.kind==='axisRotate'){const child=buildCode(shape.shape),length=Math.hypot(...shape.vector),[x,y,z]=shape.vector.map(v=>v/length),a=shape.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a),t=1-c;solid=keep(child.transform([t*x*x+c,t*x*y+s*z,t*x*z-s*y,0,t*x*y-s*z,t*y*y+c,t*y*z+s*x,0,t*x*z+s*y,t*y*z-s*x,t*z*z+c,0,0,0,0,1]));}
    else if(shape.kind==='resize'){const child=buildCode(shape.shape),bounds=child.boundingBox();solid=child.numTri()?keep(child.scale(resizeFactors(shape.vector,shape.auto,bounds.min,bounds.max) as [number,number,number])):child;}
    else if(shape.kind==='minkowski'){const inputs=shape.shapes.map(buildCode);solid=inputs[0];for(const child of inputs.slice(1)){if(!solid.numTri()||!child.numTri()){solid=!solid.numTri()?solid:child;break;}if(solid.numTri()*child.numTri()>2500000)throw new GeometryResourceLimitError(t('Minkowski operation exceeds the pair budget'));const ba=solid.boundingBox(),bb=child.boundingBox(),ca=[0,1,2].map(i=>(ba.min[i]+ba.max[i])/2) as [number,number,number],cb=[0,1,2].map(i=>(bb.min[i]+bb.max[i])/2) as [number,number,number];const a0=ca.some(Boolean)?keep(solid.translate([-ca[0],-ca[1],-ca[2]])):solid,b0=cb.some(Boolean)?keep(child.translate([-cb[0],-cb[1],-cb[2]])):child;const summed=keep(a0.minkowskiSum(b0)),shift=[ca[0]+cb[0],ca[1]+cb[1],ca[2]+cb[2]] as [number,number,number];solid=shift.some(Boolean)?keep(summed.translate(shift)):summed;if(solid.numTri()>200000)throw new GeometryResourceLimitError(t('Evaluated solid exceeds 200000 faces'));}}
    else if('shapes' in shape){const inputs=shape.shapes.map(buildCode);solid=keep(shape.kind==='hull'?module.Manifold.hull(inputs):shape.kind==='union'?unionAll(inputs):shape.kind==='subtract'?module.Manifold.difference(inputs):module.Manifold.intersection(inputs));}
    else if(shape.kind==='repeat'){const child=buildCode(shape.shape);const copies=Array.from({length:shape.count},(_,i)=>keep(child.translate(shape.step.map(v=>v*i) as [number,number,number])));solid=unionAll(copies);}
    else {
      const childShape=shape.shape;
      // A half-size move of a centred box is exactly a box from the origin.
      // Construct that directly: nested decimal moves otherwise introduce a
      // spurious gap at an authored shared face before CSG, hidden by Float32.
      if(shape.kind==='move'&&childShape.kind==='box'&&shape.vector.every((v,i)=>v===childShape.size[i]/2))solid=keep(module.Manifold.cube(childShape.size,false));
      else {
        const originCylinder=shape.kind==='move'&&(childShape.kind==='cylinder'||(childShape.kind==='frustum'&&childShape.bottom===childShape.top))&&shape.vector[0]===0&&shape.vector[1]===0&&shape.vector[2]===childShape.height/2;
        if(exactCylinderOrigins&&originCylinder&&(childShape.kind==='cylinder'||childShape.kind==='frustum')){const radius=childShape.kind==='cylinder'?childShape.radius:childShape.bottom;solid=keep(module.Manifold.cylinder(childShape.height,radius,radius,childShape.segments,false));}
        else if(!('vector' in shape)){throw new Error(t('CAD Script exact post-operations require the exact kernel'));}
        else {const child=buildCode(childShape);solid=keep(shape.kind==='move'?child.translate(shape.vector):shape.kind==='rotate'?child.rotate(shape.vector):child.scale(shape.vector));}
      }
    }
    codeCache.set(shape,solid);return solid;
  };
  // A node's construction before its own transform: what a linked instance of it places.
  const localCache = new Map<string, Manifold>();
  const buildLocal = (id: string): Manifold => {
    const cached = localCache.get(id); if (cached) return cached;
    const node = doc.nodes[id];
    if (node.kind === 'instance') throw new Error(t('A linked instance cannot be the source of another instance'));
    const solid = construct(id, node);
    localCache.set(id, solid); return solid;
  };
  const construct = (id: string, node: SolidNode): Manifold => {
    let solid!: Manifold;
    switch (node.kind) {
      // A linked instance (document version 51): its source's construction at the source's scale.
      case 'instance': { const source = doc.nodes[node.source]; solid = keep(buildLocal(node.source).scale(source.transform.scale)); break; }
      case 'box': solid = keep(module.Manifold.cube(node.size, true)); break;
      case 'cylinder': solid = keep(module.Manifold.cylinder(node.height, node.radius, node.radius, node.segments, true)); break;
      case 'sphere': solid = keep(module.Manifold.sphere(node.radius, node.segments)); break;
      // A standard hole: the profile both kernels revolve (fasteners.ts), mouth at z = 0, axis -Z.
      case 'hole': solid = keep(keepProfile(new module.CrossSection([holeProfile(node)])).revolve(node.segments, 360)); break;
      case 'code': {
        const compiled=compileCode(node.program);
        if(compiled.usesExactPostOp){
          if(!node.display||node.display.sourceKey!==exactCodeKey(node.program))throw staleExactFeatureError(node);
          const mesh=new module.Mesh({numProp:3,vertProperties:new Float32Array(node.display.positions),triVerts:new Uint32Array(node.display.indices)});
          mesh.merge();solid=keep(new module.Manifold(mesh));
        }else{
          solid=buildCode(scriptShape(node));
          if(solid.isEmpty()||solid.volume()<=1e-8)throw new Error(t('Code produces no printable solid'));
          if(solid.numTri()>200000)throw new GeometryResourceLimitError(t('Evaluated solid exceeds 200000 faces'));
        }
        break;
      }
      case 'extrusion': {
        const profile=evaluateExtrusion(node,doc);
        solid=keep(module.Manifold.extrude([profile.contour,...(profile.holes??[]),...(profile.islands??[]).flatMap(island=>[island.contour,...island.holes])],profile.distance));
        if(profile.start)solid=keep(solid.translate([0,0,profile.start]));
        if(profile.plane==='XZ')solid=keep(solid.rotate([90,0,0]));
        else if(profile.plane==='YZ')solid=keep(solid.rotate([90,0,90]));
        if(profile.datumTransform){
          if(profile.datumTransform.rotation.some(v=>v!==0))solid=keep(solid.rotate(profile.datumTransform.rotation));
          if(profile.datumTransform.position.some(v=>v!==0))solid=keep(solid.translate(profile.datumTransform.position));
        }
        break;
      }
      case 'revolution': {
        const {contour,holes,islands,plane,datumTransform,angle,axisOffset,axis2d,revolveFrame}=evaluateRevolution(node,doc);
        const polygons=[contour,...(holes??[]),...(islands??[]).flatMap(island=>[island.contour,...island.holes])].map(loop=>loop.map(([x,y]):[number,number]=>{
          if(axis2d){
            const dx=x-axis2d.origin[0],dy=y-axis2d.origin[1];
            const radial=dx*axis2d.radial[0]+dy*axis2d.radial[1],axial=dx*axis2d.dir[0]+dy*axis2d.dir[1];
            return [Math.abs(radial)<1e-8?0:radial,axial];
          }
          const radial=x-axisOffset;
          return [Math.abs(radial)<1e-8?0:radial,y];
        }));
        solid=revolve(keepProfile(new module.CrossSection(polygons,'EvenOdd')),angle,turnSegments);
        if(solid.isEmpty()||solid.volume()<=1e-8)throw new Error(t('Revolution produces no printable solid'));
        if(revolveFrame){
          const {u,v,n,origin}=revolveFrame;
          solid=keep(solid.transform([u[0],u[1],u[2],0,v[0],v[1],v[2],0,n[0],n[1],n[2],0,origin[0],origin[1],origin[2],1]));
        }else{
          if(plane==='XY')solid=keep(solid.rotate([-90,0,0]));
          else if(plane==='YZ')solid=keep(solid.rotate([0,0,90]));
          if(axisOffset)solid=keep(solid.translate(plane==='YZ'?[0,axisOffset,0]:[axisOffset,0,0]));
          if(datumTransform){
            if(datumTransform.rotation.some(v=>v!==0))solid=keep(solid.rotate(datumTransform.rotation));
            if(datumTransform.position.some(v=>v!==0))solid=keep(solid.translate(datumTransform.position));
          }
        }
        break;
      }
      case 'mirror': {
        if(node.suppressed){solid=build(node.source);break;}
        const {axis,offset}=evaluateMirror(node,doc);
        const normal:[number,number,number]=[0,0,0];
        normal[axis]=1;
        solid=keep(build(node.source).mirror(normal));
        if(offset){
          const position:[number,number,number]=[0,0,0];
          position[axis]=2*offset;
          solid=keep(solid.translate(position));
        }
        break;
      }
      case 'rib': {
        if(node.suppressed){solid=build(node.source);break;}
        solid=ribSolid(build(node.source),evaluateRib(node,doc),buildCode,keep);
        break;
      }
      case 'split': {
        if(node.suppressed){solid=build(node.source);break;}
        // One side of a plane cut (split.ts); an empty side is an error, never an empty body.
        const {normal,offset}=evaluateSplit(node,doc),sign=node.side==='positive'?1:-1;
        solid=keep(build(node.source).trimByPlane(normal.map(v=>sign*v) as Vec3,sign*offset));
        if(solid.isEmpty()||solid.volume()<=1e-8)throw new Error(node.side==='positive'?t('Nothing of the body lies on the + side of the split plane'):t('Nothing of the body lies on the − side of the split plane'));
        break;
      }
      case 'pattern': {
        if(node.suppressed){solid=build(node.source);break;}
        const pattern=evaluatePattern(node,doc),source=build(node.source);
        if(source.numTri()*pattern.count>500000)throw new GeometryResourceLimitError(t('Pattern exceeds the 500000 input face limit'));
        const copies=pattern.mode==='points'?pattern.copies.map(({offset})=>keep(source.translate(offset))):[source];
        if(pattern.mode==='path'){
          for(const move of pattern.moves){
            const {m,d}=moveMatrix(move);
            copies.push(keep(source.transform([m[0],m[3],m[6],0,m[1],m[4],m[7],0,m[2],m[5],m[8],0,d[0],d[1],d[2],1])));
          }
        }else if(pattern.mode==='linear'){
          for(const {offset} of pattern.copies.slice(1))copies.push(keep(source.translate(offset)));
        }else if(pattern.mode==='circular'){
          const step=pattern.sweep/(Math.abs(pattern.sweep)===360?pattern.count:pattern.count-1);
          const [x,y,z]=pattern.center;
          const centered=keep(source.translate([-x,-y,-z]));
          for(let i=1;i<pattern.count;i++){
            const angles:[number,number,number]=[0,0,0];
            angles[pattern.axis]=i*step;
            copies.push(keep(keep(centered.rotate(angles)).translate(pattern.center)));
          }
        }
        solid=unionAll(copies);
        break;
      }
      case 'mesh': {
        if(node.surface)throw new Error(t('Reference helpers cannot be combined into printable solids'));
        const mesh = new module.Mesh({ numProp: 3, vertProperties: new Float32Array(node.positions), triVerts: new Uint32Array(node.indices) });
        mesh.merge(); solid = keep(new module.Manifold(mesh)); break;
      }
      case 'surface':throw new Error(sheetMessage(node));
      case 'loft': {
        // Built by the exact kernel only: its mesh is shown while it belongs to the sketches as they are.
        const built=probe?.displays?.get(id);
        if(!built&&(!node.display||node.display.sourceKey!==loftKey(doc,id)))throw staleExactFeatureError(node);
        const shown=built??node.display!;
        const mesh = new module.Mesh({ numProp: 3, vertProperties: new Float32Array(shown.positions), triVerts: new Uint32Array(shown.indices) });
        mesh.merge(); solid = keep(new module.Manifold(mesh)); break;
      }
      case 'exact-feature': {
        if(node.suppressed){solid=build(node.source);break;}
        // Manifold never builds the exact operation; it shows the exact kernel's mesh, and only
        // while that mesh still belongs to the current source geometry and settings.
        if(node.display?.sheet)throw new Error(sheetMessage(node));
        const built=probe?.displays?.get(id);
        if(!built&&(!node.display||node.display.sourceKey!==exactFeatureKey(doc,id)))throw staleExactFeatureError(node);
        const shown=built??node.display!;
        const mesh = new module.Mesh({ numProp: 3, vertProperties: new Float32Array(shown.positions), triVerts: new Uint32Array(shown.indices) });
        mesh.merge(); solid = keep(new module.Manifold(mesh)); break;
      }
      case 'exact-body': {
        // An imported exact body: Manifold shows, simulates and prints the exact kernel's
        // tessellation, stored with the B-rep at import (it never goes stale).
        const mesh = new module.Mesh({ numProp: 3, vertProperties: new Float32Array(node.display.positions), triVerts: new Uint32Array(node.display.indices) });
        mesh.merge(); solid = keep(new module.Manifold(mesh)); break;
      }
      case 'boolean': {
        const operands = node.inputs.map(build);
        if(node.useHoleRoles){const solids=operands.filter((_,i)=>doc.nodes[node.inputs[i]].role!=='hole'),holes=operands.filter((_,i)=>doc.nodes[node.inputs[i]].role==='hole');solid=solids.length?keep(module.Manifold.difference([unionAll(solids),...holes])):unionAll(holes);break;}
        solid = keep(node.operation === 'union' ? unionAll(operands) : node.operation === 'subtract' ? module.Manifold.difference(operands) : module.Manifold.intersection(operands)); break;
      }
    }
    return solid;
  };
  const buildScaled = (id: string): Manifold => {
    const node = doc.nodes[id];
    try {
      const solid = node.kind === 'instance' ? construct(id, node) : buildLocal(id);
      const scaled = keep(solid.scale(node.transform.scale));
      const status = scaled.status();
      if (status !== 'NoError') throw new Error(t`${node.name}: ${status}. Import a closed, consistently oriented solid mesh.`);
      if(scaled.volume()< -1e-8)throw new Error(t`${node.name}: reversed solid winding produces negative volume. Reorient the mesh faces before importing.`);
      return scaled;
    } catch(error){if(error instanceof FeatureEvaluationError)throw error;throw new FeatureEvaluationError({source:'feature',id,...(error&&typeof error==='object'&&'code'in error&&typeof error.code==='string'?{code:error.code}:{}),message:`${node.name}: ${error instanceof Error?error.message:String(error)}`});}
  };
  const build = (id: string): Manifold => {
    const cached = cache.get(id); if (cached) return cached;
    const node = doc.nodes[id];
    try {
    const scaled = buildScaled(id);
    // Both Manifold and the viewport use fixed-axis X, then Y, then Z rotations.
    const rotated = keep(scaled.rotate(node.transform.rotation));
    const result = keep(rotated.translate(node.transform.position));
    const status = result.status();
    if (status !== 'NoError') throw new Error(t`${node.name}: ${status}. Import a closed, consistently oriented solid mesh.`);
    if(result.volume()< -1e-8)throw new Error(t`${node.name}: reversed solid winding produces negative volume. Reorient the mesh faces before importing.`);
    cache.set(id, result); return result;
    } catch(error){if(error instanceof FeatureEvaluationError)throw error;throw new FeatureEvaluationError({source:'feature',id,...(error&&typeof error==='object'&&'code'in error&&typeof error.code==='string'?{code:error.code}:{}),message:`${node.name}: ${error instanceof Error?error.message:String(error)}`});}
  };
  try {
    if(probe){
      const faceting=nodeFaceting(doc,probe.id,{module,script:scriptShape,turnSegments,profile:buildProfile,solid:buildCode,local:buildLocal,displaySag:node=>probe.displays?.get(node.id)?.sag??(node.kind==='exact-body'?STEP_IMPORT_DISPLAY_TOLERANCE:EXACT_DISPLAY_TOLERANCE).tolerance});
      if(probe.size&&faceting.volume>probe.size)return {bodies:[],volume:0,triangles:0};
      const solid=build(probe.id),box=solid.boundingBox();
      // Closed shells inside the material (voids) come as pieces of negative volume: they are no solids.
      const pieces=solid.decompose().map(keep).filter(piece=>piece.volume()>1e-9);let least=pieces.length;
      if(pieces.length>1&&pieces.length<=512){
        const near=2*faceting.sag+1e-4,boxes=pieces.map(piece=>piece.boundingBox()),group=pieces.map((_,i)=>i),root=(i:number):number=>group[i]===i?i:root(group[i]);
        for(let i=0;i<pieces.length;i++)for(let j=0;j<i;j++)if(root(i)!==root(j)&&[0,1,2].every(k=>boxes[i].min[k]<=boxes[j].max[k]+near&&boxes[j].min[k]<=boxes[i].max[k]+near)&&pieces[i].minGap(pieces[j],near)<near){group[root(i)]=root(j);least--;}
      }
      probe.done({volume:solid.volume(),area:solid.surfaceArea(),bounds:{min:[...box.min],max:[...box.max]},solids:{most:pieces.length,least},faceting});
      return {bodies:[],volume:0,triangles:0};
    }
    // Suppressed bodies (the active configuration leaves them out) are not built.
    let anyCollapsed=false;
    const bodies = activeRoots(doc).map(id => {
      const node=doc.nodes[id];
      if(skipBodies?.has(id))return {id,name:node.name,color:node.color,reference:node.reference,...(node.role==='hole'?{hole:true}:{}),reused:true,positions:EMPTY_POSITIONS,indices:EMPTY_INDICES,volume:0,bounds:{min:[0,0,0],max:[0,0,0]}};
      if(node.kind==='mesh'&&node.surface)return referenceMesh(node);
      if(isSheetNode(doc,id))return sheetMesh(doc,node);
      const positiveScale=node.transform.scale[0]>0&&node.transform.scale[1]>0&&node.transform.scale[2]>0;
      const shapeKey=bodyCache&&positiveScale?bodyLocalShapeKey(doc,id):undefined;
      // On the repair pass, bodies that were not flagged as collapsed reuse their cached unscaled mesh immediately.
      if(shapeKey&&(!exactCylinderOrigins||!retry?.ids?.has(id))){
        const hit=bodyCache!.get(shapeKey);
        if(hit)return transformCachedBody(hit,node);
      }
      if(shapeKey){
        const local=node.kind==='instance'?construct(id,node):buildLocal(id),mesh=local.getMesh();
        const positions=new Float32Array(mesh.numVert*3);
        for(let i=0;i<mesh.numVert;i++)for(let j=0;j<3;j++)positions[i*3+j]=mesh.vertProperties[i*mesh.numProp+j];
        const b=local.boundingBox(),entry:CachedBodyMesh={positions,indices:new Uint32Array(mesh.triVerts),volume:local.volume(),bounds:{min:[...b.min],max:[...b.max]},bytes:positions.byteLength+mesh.triVerts.byteLength};
        const out=transformCachedBody(entry,node);
        if(exactCylinderOrigins){
          retry?.entries?.set(`repaired:${id}`,entry);
          return out;
        }
        // Only cache clean meshes directly; collapsed ones are repaired and cached in evaluate().
        const collapsed=!node.reference&&hasCollapsedVertices(out);
        if(collapsed){anyCollapsed=true;retry?.ids?.add(id);retry?.entries?.set(id,entry);}
        else bodyCache!.set(shapeKey,entry);
        return out;
      }
      const solid=build(id),mesh=solid.getMesh();
      const positions = new Float32Array(mesh.numVert * 3);
      for (let i = 0; i < mesh.numVert; i++) for (let j = 0; j < 3; j++) positions[i * 3 + j] = mesh.vertProperties[i * mesh.numProp + j];
      const bounds = solid.boundingBox();
      const out={ id, name: node.name, color: node.color, reference: node.reference,...(node.role==='hole'?{hole:true}:{}), positions, indices: new Uint32Array(mesh.triVerts), volume: solid.volume(), bounds };
      if(retry&&!anyCollapsed&&!node.reference&&hasCollapsedVertices(out)){anyCollapsed=true;retry.ids?.add(id);}
      return out;
    });
    if(retry&&!exactCylinderOrigins)retry.value=anyCollapsed;
    return { sourceKey:documentGeometryKey(doc), bodies, volume: bodies.filter(b=>!b.reference&&!b.hole).reduce((s, b) => s + b.volume, 0), triangles: bodies.filter(b=>!b.reference&&!b.hole).reduce((s, b) => s + b.indices.length / 3, 0) };
  } finally { for (const solid of [...owned].reverse()) solid.delete();for(const profile of [...profiles].reverse())profile.delete(); }
}
