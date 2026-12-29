import {heightFor} from './view-state.js';
import type {CameraState,DisplayStyle} from './view-state.js';
import {mountConnectorHandles} from './connector-handles.js';
import type {TracePath} from './motion-traces.js';
import {createTraceVertices,TRACE_SAMPLE_LIMIT} from './motion-traces.js';
import type {SimulationPoint} from './simulation-authoring.js';
import {simulationTracers,localToWorldPoint} from '@brickwright/cad-core';
import type {SimulationPose} from './simulation-protocol.js';
// SPDX-License-Identifier: BSD-3-Clause
import * as THREE from 'three';
import {selectionRectangle,projectedBoxIntersects} from './vendor/box-selection.js';
import {surfaceMove} from './surface-move.js';
import {createMeshBounds} from './mesh-bounds.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {createSurfacePlacement,placementFrame} from './surface-placement.js';
import type {PlacementPointer} from './surface-placement.js';
import {PrecisionControls} from './precision-controls.js';
import {cameraWheelAction,cameraPointerAction,createTwist,fingerAngle} from './camera-input.js';
import type {CameraGestures,NavigationPreset} from './camera-input.js';
import {precisionTracker} from './precision.js';
import {assertDrivenEdit,bodyFinish,bodyLocalShapeKey,constructionInputs,isCube,constrainCubeTransform,t} from '@brickwright/cad-core';
import type {Finish, CadSession, Transform, Vec3 } from '@brickwright/cad-core';
import type { GeometryResult } from '@brickwright/cad-geometry';
import { TOUCH_SLOP_PX, createTouchTracker } from './vendor/touch-gestures.js';
import {displayGridSpacing,workplaneGridGeometry,type GridDisplay} from './workplane-grid.js';
import {surfaceAndEdges} from './surface-geometry.js';
import {componentAppearance} from './component-appearance.js';
import {createFaceLooksView} from './face-looks-view.js';
import {createContactShadows,drawsInSoftware} from './contact-shadows.js';
import type {FaceReader} from './face-looks-view.js';
import {robotWires,createRobotWiring} from './robot-wiring.js';
import {mountResizeControls} from './resize-controls.js';
import type {ResizeFrame} from './resize-math.js';
import {resizedTransforms} from './resize-math.js';
import {scalePivotRotation,applyGizmoDelta,transformMatrix} from './transform-selection.js';
import type {TransformPreview,TransformAxisAnchor} from './transform-readout.js';
import { snapDelta } from './vendor/transform-math.js';
import {EDGE_PICK_MOUSE_PX,EDGE_PICK_TOUCH_PX,createEdgeOverlay,pickVisibleEdgeAt,visibleEdgesAt,worldParameter} from './viewport-edge-pick.js';
import type {EdgeOverlay,PickableEdge} from './viewport-edge-pick.js';
import {mountEdgeNumbers} from './viewport-edge-numbers.js';
import type {EdgeNumbers} from './viewport-edge-numbers.js';
import {createFaceOverlay,faceAt,facesAlong,faceTargets,prepareFaces} from './viewport-face-pick.js';
import {PART_EDGE_ON_FACE_PX} from './part-selection.js';
import type {ScreenBox} from './bar-dock.js';
import {AXIS_COLOURS} from './axis-colours.js';
import {createPreviewOverlay} from './viewport-tool-preview.js';
import type {ToolPreview} from './tool-preview.js';
import type {PartHit,PartPickOptions,PartPickView,PartTap} from './part-selection.js';
import type {FaceHit,FaceOverlay,PickableFaces} from './viewport-face-pick.js';
import {createFindingOverlay,markBounds} from './viewport-findings.js';
import type {FindingOverlay} from './viewport-findings.js';
import type {ManufacturingMark} from '@brickwright/cad-core';
import {WORKPLANE,coplanarFaceBoundary,createMoveSnap,projectToPlane,unprojectFromPlane} from './move-snap.js';
import type {MoveSnapBody,MoveSnapFace,MoveSnapPlane,MoveSnapResult} from './move-snap.js';
import {guideAxisTargets,guidesForPlane,nearestFaceEdge,snap3DPickPoint} from './construction-guides.js';
import type {ConstructionGuide,FaceEdgeHit,GuidePickSnap} from './construction-guides.js';
const RAD = Math.PI / 180;
export type ViewDirection = 'top' | 'bottom' | 'front' | 'back' | 'right' | 'left' | 'iso';
export interface SectionPlaneSpec { readonly normal: Vec3; readonly offset: number; readonly showPlane?: boolean }
export interface WorkplaneFrame { readonly origin: Vec3; readonly normal: Vec3 }
export interface GuidePickResult {
 readonly point: Vec3;
 readonly normal: Vec3;
 readonly bodyId?: string;
 readonly bodyName?: string;
 readonly snapKind: GuidePickSnap['kind'];
 readonly snapLabel: string;
 readonly edge?: FaceEdgeHit;
}
const directions: Record<ViewDirection, [number, number, number]> = { top: [0, -0.00001, 1], bottom: [0, -0.00001, -1], front: [0, -1, 0], back: [0, 1, 0], right: [1, 0, 0], left: [-1, 0, 0], iso: [1, -1.4, 1] };
const BODY_EDGE_COLOUR = '#172a36';
const SELECTED_EDGE_COLOUR = '#ffda82';
/** The surface of a split face is drawn a little behind its seams. */
function seamLines(seams:readonly (readonly number[])[],transform:Transform):THREE.LineSegments{
 const points:number[]=[];
 for(const line of seams){
  const placed=Array.from({length:line.length/3},(_,i)=>localToWorldPoint([line[3*i],line[3*i+1],line[3*i+2]],transform));
  for(let i=1;i<placed.length;i++)points.push(...placed[i-1],...placed[i]);
 }
 const drawn=new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(points,3)),new THREE.LineBasicMaterial({color:BODY_EDGE_COLOUR}));
 drawn.name='face-seams';drawn.matrixAutoUpdate=false;return drawn;
}
/** An outline and the seams that hang on it. */
const linesOf=(outline:THREE.Object3D):THREE.LineSegments[]=>[outline,...outline.children].filter((line):line is THREE.LineSegments=>line instanceof THREE.LineSegments);
export function mountViewport(container: HTMLElement, session: CadSession, onError: (e: unknown) => void,appearance?:{background:string;baseplate:string}) {
  const colours={background:'#111e29',baseplate:'#233644',...appearance};const validColour=(value:string)=>/^#[0-9a-f]{6}$/i.test(value);if(!validColour(colours.background)||!validColour(colours.baseplate))throw new Error(t('Choose a six-digit colour'));
  const scene = new THREE.Scene(); const background = new THREE.Color(colours.background); scene.background = background;
  // The root stays at identity. Rebuilding it would force every descendant
  // to recompute its world matrix, even when only one simulated body moved.
  scene.matrixAutoUpdate = false;
  let camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = new THREE.PerspectiveCamera(42, 1, 0.1, 200000); camera.up.set(0, 0, 1); camera.position.set(180, -250, 220);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true }); renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.localClippingEnabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace; const canvas = renderer.domElement;
  canvas.tabIndex = 0; canvas.setAttribute('aria-label', t('3D workplane')); canvas.dataset.testid = 'cad-canvas'; container.append(canvas);
  const orbit = new OrbitControls(camera, canvas); orbit.target.set(0, 0, 10); orbit.enableDamping = false;
  orbit.maxPolarAngle = Math.PI * 0.98; orbit.minDistance = 2; orbit.maxDistance = 100000;
  orbit.touches.ONE = THREE.TOUCH.ROTATE; orbit.touches.TWO = THREE.TOUCH.DOLLY_PAN;
  const lights = new THREE.HemisphereLight(0xb9d6ef, 0x304555, 2.4); lights.up.set(0, 0, 1); scene.add(lights);
  const key = new THREE.DirectionalLight(0xffe9ca, 3.2); key.position.set(-70, -90, 150); scene.add(key);
  const fill = new THREE.DirectionalLight(0x91c9ff, 1.5); fill.position.set(80, 50, 50); scene.add(fill);
  const workplane = new THREE.Group(); scene.add(workplane);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshBasicMaterial({ color: colours.baseplate, side: THREE.DoubleSide })); plate.position.z = -0.14; workplane.add(plate);canvas.dataset.backgroundColour=colours.background;canvas.dataset.baseplateColour=colours.baseplate;
  const luminance = ({ r, g, b }: THREE.Color) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  function lineColours() {
    // Both the workplane and the background can sit behind a body's outline.
    const backgrounds = [luminance(background), luminance(plate.material.color)];
    const contrast = (colour: string) => {
      const foreground = luminance(new THREE.Color(colour));
      return Math.min(...backgrounds.map(back => (Math.max(foreground, back) + 0.05) / (Math.min(foreground, back) + 0.05)));
    };
    const pick = (light: string, dark: string) => contrast(light) >= contrast(dark) ? light : dark;
    return { body: pick('#edf3f7', BODY_EDGE_COLOUR), selected: pick(SELECTED_EDGE_COLOUR, '#824700') };
  }
  let wireColours = lineColours();
  const grid = new THREE.GridHelper(400, 400, '#52677a', '#2f4655'); grid.rotation.x = 0; grid.position.z = -0.1; workplane.add(grid);
  const majorGrid = new THREE.GridHelper(400, 40, '#8c9c99', '#536861'); majorGrid.rotation.x = 0; majorGrid.position.z = -0.08; workplane.add(majorGrid);
  plate.material.depthWrite=false;plate.renderOrder=-10;
  for(const lines of [grid,majorGrid]){lines.material.depthWrite=false;lines.material.transparent=true;lines.renderOrder=lines===grid?-9:-8;}majorGrid.material.opacity=.55;grid.material.opacity=.4;
  const border = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-200,-200,0), new THREE.Vector3(200,-200,0), new THREE.Vector3(200,200,0), new THREE.Vector3(-200,200,0)]), new THREE.LineBasicMaterial({ color: '#c5a35d' })); workplane.add(border);
  let customWorkplane: WorkplaneFrame | null = null;
  function setWorkplaneFrame(frame: WorkplaneFrame | null) {
    customWorkplane = frame ? { origin: [...frame.origin] as Vec3, normal: [...frame.normal] as Vec3 } : null;
    if (frame) {
      const n = new THREE.Vector3(...frame.normal).normalize();
      const up = new THREE.Vector3(0, 0, 1);
      const q = n.dot(up) < -1 + 1e-6 ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI) : new THREE.Quaternion().setFromUnitVectors(up, n);
      workplane.position.set(...frame.origin);
      workplane.quaternion.copy(q);
      (border.material as THREE.LineBasicMaterial).color.set('#f59e0b');
      workplane.visible = true;
      canvas.dataset.customWorkplane = 'true';
    } else {
      workplane.position.set(0, 0, 0);
      workplane.quaternion.identity();
      (border.material as THREE.LineBasicMaterial).color.set('#c5a35d');
      delete canvas.dataset.customWorkplane;
    }
    workplane.updateMatrix();
    workplane.updateMatrixWorld(true);
    scheduleDraw();
  }
  const axes = new THREE.AxesHelper(45); scene.add(axes);
  // The axes across the whole workplane with their letters, while a tool asks for a place on X, Y or Z.
  let namedAxes:THREE.Group|undefined;
  function showAxes(on:boolean){
    if(!on){if(namedAxes)namedAxes.visible=false;delete canvas.dataset.axes;scheduleDraw();return;}
    if(!namedAxes){
      namedAxes=new THREE.Group();namedAxes.name='named-axes';
      for(const [name,from,to] of [['X',[-200,0,0],[215,0,0]],['Y',[0,-200,0],[0,215,0]],['Z',[0,0,0],[0,0,90]]] as const){
        const colour=AXIS_COLOURS[name.toLowerCase() as 'x'|'y'|'z'];
        namedAxes.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...from),new THREE.Vector3(...to)]),new THREE.LineBasicMaterial({color:colour})));
        const bitmap=document.createElement('canvas');bitmap.width=bitmap.height=64;const ctx=bitmap.getContext('2d')!;
        ctx.font='700 52px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=colour;ctx.fillText(name,32,34);
        const texture=new THREE.CanvasTexture(bitmap);texture.colorSpace=THREE.SRGBColorSpace;
        const letter=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,depthWrite:false,transparent:true}));letter.position.set(to[0],to[1],to[2]).multiplyScalar(1.04);letter.scale.set(14,14,1);namedAxes.add(letter);
      }
      scene.add(namedAxes);
    }
    namedAxes.visible=true;canvas.dataset.axes='true';scheduleDraw();
  }
  const textSprites: THREE.Sprite[] = [];
  function label(text: string, x: number, y: number, color = '#afc1c9') {
    const bitmap = document.createElement('canvas'); bitmap.width = 256; bitmap.height = 64; const ctx = bitmap.getContext('2d')!;
    ctx.font = '500 32px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = color; ctx.fillText(text, 128, 32);
    const texture = new THREE.CanvasTexture(bitmap); texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, transparent: true })); sprite.position.set(x, y, 0.2); sprite.scale.set(23, 5.75, 1); workplane.add(sprite); textSprites.push(sprite);
  }
  for (let n = -200; n <= 200; n += 50) { label(String(n), n, -208); label(String(n), -210, n); }
  label('X · mm', 224, -200, '#f38f88'); label('Y · mm', -200, 218, '#8fcea1');
  workplane.traverse(object => {
    object.updateMatrix();
    object.matrixAutoUpdate = false;
  });
  axes.matrixAutoUpdate = false;
  const pivot = new THREE.Object3D(); scene.add(pivot);
  const gizmo = new PrecisionControls(camera, canvas); gizmo.setSize(0.85); gizmo.setSpace('world'); scene.add(gizmo.getHelper());
  let navigationPreset:NavigationPreset='tinkercad',spaceHeld=false;let cameraGestures:CameraGestures|undefined;let reverseScroll=false;let cameraDrag:{id:number;x:number;y:number;kind:'pan'|'orbit';gizmoEnabled:boolean}|undefined;
  let fineEnabled=false,shiftHeld=false;gizmo.isFine=()=>fineEnabled||shiftHeld;
  gizmo.setTranslationSnap(1); gizmo.setRotationSnap(15 * RAD); gizmo.setScaleSnap(null);
  let simulating=false;const presentedPoses=new Map<string,SimulationPose>();
  const posePosition=new THREE.Vector3(),poseRotation=new THREE.Quaternion(),poseScale=new THREE.Vector3(1,1,1);
  const simulationMatrix = new THREE.Matrix4(), authoredMatrix = new THREE.Matrix4();
  const previewBalls=new Map<string,THREE.Mesh>();
  let simulationDrag:((value:{bodyId:string;point:Vec3;target:Vec3}|null)=>void)|undefined,grabEnabled=false,grab:{pointerId:number;bodyId:string;point:Vec3;plane:THREE.Plane;target:Vec3;pending?:number;orbit:boolean}|undefined;
  function endGrab(){if(!grab)return;const old=grab;grab=undefined;if(old.pending!==undefined)cancelAnimationFrame(old.pending);orbit.enabled=old.orbit;if(canvas.hasPointerCapture(old.pointerId))canvas.releasePointerCapture(old.pointerId);simulationDrag?.(null);}

  function clearPreviewBalls(){for(const mesh of previewBalls.values()){scene.remove(mesh);mesh.geometry.dispose();(mesh.material as THREE.Material).dispose();}previewBalls.clear();}
  const traceGroup=new THREE.Group();scene.add(traceGroup);
  const traceLines=new Map<string,{line:THREE.Line;marker:THREE.Mesh;write:ReturnType<typeof createTraceVertices>['write']}>();
  let pointPick:{done:(point:SimulationPoint|null)=>void;onGuide?:(hit:GuidePickResult|null)=>void;gizmo:boolean;cursor:string;draftPlane?:'XY'|'surface'}|undefined;
  let constructionGuides:ConstructionGuide[]=[],guidesVisible=true,guidesEpoch=0;
  canvas.dataset.guidesCount='0';canvas.dataset.guidesVisible='true';
  function extractCoplanarTriangles(mesh:THREE.Mesh,normal:THREE.Vector3,point:THREE.Vector3):number[]{
   const geometry=mesh.geometry as THREE.BufferGeometry,position=geometry.getAttribute('position'),index=geometry.index;
   if(!position)return [];
   const out:number[]=[],distance=normal.dot(point),faceCount=index?index.count/3:position.count/3;
   if(faceCount>20000)return [];
   const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),ab=new THREE.Vector3(),ac=new THREE.Vector3(),n=new THREE.Vector3();
   for(let f=0;f<faceCount;f++){
    a.fromBufferAttribute(position,index?.getX(f*3)??f*3).applyMatrix4(mesh.matrixWorld);
    b.fromBufferAttribute(position,index?.getX(f*3+1)??f*3+1).applyMatrix4(mesh.matrixWorld);
    c.fromBufferAttribute(position,index?.getX(f*3+2)??f*3+2).applyMatrix4(mesh.matrixWorld);
    ab.subVectors(b,a);ac.subVectors(c,a);n.crossVectors(ab,ac).normalize();
    if(n.dot(normal)>1-1e-5&&Math.abs(normal.dot(a)-distance)<1e-4)out.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z);
   }
   return out;
  }
  function renderConstructionGuides(){
   let group=scene.getObjectByName('__constructionGuides') as THREE.Group|undefined;
   if(group){
    group.traverse(obj=>{const m=obj as THREE.Mesh|THREE.Line;if(m.geometry)m.geometry.dispose();if(m.material)(Array.isArray(m.material)?m.material:[m.material]).forEach(mat=>mat.dispose());});
    scene.remove(group);
   }
   canvas.dataset.guidesCount=String(constructionGuides.length);
   canvas.dataset.guidesVisible=String(guidesVisible);
   if(guidesVisible&&constructionGuides.length){
    group=new THREE.Group();group.name='__constructionGuides';group.renderOrder=11;
    const span=500;
    for(const g of constructionGuides){
     if(g.kind==='line'){
      const p0=new THREE.Vector3(g.origin[0]-g.dir[0]*span,g.origin[1]-g.dir[1]*span,g.origin[2]-g.dir[2]*span);
      const p1=new THREE.Vector3(g.origin[0]+g.dir[0]*span,g.origin[1]+g.dir[1]*span,g.origin[2]+g.dir[2]*span);
      const geom=new THREE.BufferGeometry().setFromPoints([p0,p1]);
      const mat=new THREE.LineDashedMaterial({color:0x38bdf8,dashSize:3,gapSize:2,depthTest:false,transparent:true,opacity:0.9});
      const line=new THREE.Line(geom,mat);line.computeLineDistances();line.renderOrder=11;group.add(line);
     }else{
      const [x,y,z]=g.at,arm=2.4;
      const tickPts=[
       new THREE.Vector3(x-arm,y,z),new THREE.Vector3(x+arm,y,z),
       new THREE.Vector3(x,y-arm,z),new THREE.Vector3(x,y+arm,z),
       new THREE.Vector3(x,y,z-arm),new THREE.Vector3(x,y,z+arm),
      ];
      const crossSeg=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(tickPts),new THREE.LineBasicMaterial({color:0xf59e0b,depthTest:false}));
      crossSeg.renderOrder=12;group.add(crossSeg);
      const dotMesh=new THREE.Mesh(new THREE.SphereGeometry(0.65,12,8),new THREE.MeshBasicMaterial({color:0xf59e0b,depthTest:false}));
      dotMesh.position.set(x,y,z);dotMesh.renderOrder=12;group.add(dotMesh);
      if(g.from){
       const tailGeom=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...g.from),new THREE.Vector3(x,y,z)]);
       const tailMat=new THREE.LineDashedMaterial({color:0xf59e0b,dashSize:2,gapSize:1.5,depthTest:false,transparent:true,opacity:0.75});
       const tail=new THREE.Line(tailGeom,tailMat);tail.computeLineDistances();tail.renderOrder=11;group.add(tail);
      }
     }
    }
    scene.add(group);
   }
   scheduleDraw();
  }
  const findingOverlay:FindingOverlay=createFindingOverlay(scene);
  // Picking exact faces for mates (pickFaces): a tap names the face the view ray meets first.
  let facePick:{overlay:FaceOverlay;bodies:ReturnType<typeof prepareFaces>;pick:(hit:FaceHit)=>void;end:()=>void;gizmo:boolean;cursor:string}|undefined;
  let faceTargetsTimer:ReturnType<typeof setTimeout>|undefined;
  // Edges and faces of one selected body (part-selection.ts): taps choose them, dragging turns the view.
  let partPick:{options:PartPickOptions;numbers?:EdgeNumbers;edges?:EdgeOverlay;faces?:FaceOverlay;bodies:ReturnType<typeof prepareFaces>;picked:{edges:readonly number[];faces:readonly number[]};gizmo:boolean;cursor:string}|undefined;
  let partTargetsTimer:ReturnType<typeof setTimeout>|undefined,partTap:((id:string,tap:PartTap)=>boolean)|undefined;
  const drawListeners=new Set<()=>void>();let toolPreview:ReturnType<typeof createPreviewOverlay>|undefined,savedCurves:ReturnType<typeof createPreviewOverlay>|undefined;const previewed:THREE.Object3D[]=[];
  function endPartPick(notify=true){if(!partPick)return;const previous=partPick;partPick=undefined;clearTimeout(partTargetsTimer);previous.edges?.dispose();previous.numbers?.dispose();previous.faces?.dispose();gizmo.enabled=previous.gizmo;canvas.style.cursor=previous.cursor;for(const key of ['partPick','edgePickTargets','facePickTargets'])delete canvas.dataset[key];for(const helper of selectionBoxes.values())helper.line.visible=true;if(notify)previous.options.end();scheduleDraw();}
  function endFacePick(notify=true){if(!facePick)return;const previous=facePick;facePick=undefined;clearTimeout(faceTargetsTimer);previous.overlay.dispose();gizmo.enabled=previous.gizmo;canvas.style.cursor=previous.cursor;delete canvas.dataset.facePick;delete canvas.dataset.facePickTargets;if(notify)previous.end();scheduleDraw();}
  function cancelPointPick(){if(!pointPick)return;const previous=pointPick;pointPick=undefined;if(cameraDrag)cameraDrag.gizmoEnabled=previous.gizmo;else gizmo.enabled=previous.gizmo;canvas.style.cursor=previous.cursor;previous.onGuide?previous.onGuide(null):previous.done(null);scheduleDraw();}
  // Poses and traces arrive together. Coalesce their invalidations into one
  // browser frame; synchronous rendering here drew the same scene twice.
  function showTraces(paths:TracePath[]){
   const definitions=simulationTracers(session.state.document);
   const traceCount=String(definitions.length);
   if(canvas.dataset.motionTraces!==traceCount)canvas.dataset.motionTraces=traceCount;
   if(!definitions.length&&!traceLines.size)return;
   const byId=new Map(paths.map(path=>[path.id,path]));
   for(const [id,objects]of traceLines)if(!definitions.some(trace=>trace.id===id)){traceGroup.remove(objects.line,objects.marker);objects.line.geometry.dispose();(objects.line.material as THREE.Material).dispose();objects.marker.geometry.dispose();(objects.marker.material as THREE.Material).dispose();traceLines.delete(id);}
   for(const trace of definitions){
    let objects=traceLines.get(trace.id);
    if(!objects){
     const geometry=new THREE.BufferGeometry(),positions=new THREE.BufferAttribute(new Float32Array(TRACE_SAMPLE_LIMIT*3),3).setUsage(THREE.DynamicDrawUsage);
     const {indices,write}=createTraceVertices(positions);
     geometry.setAttribute('position',positions);
     geometry.setIndex(new THREE.BufferAttribute(indices,1));
     const line=new THREE.Line(geometry,new THREE.LineBasicMaterial({color:trace.color}));
     const marker=new THREE.Mesh(new THREE.SphereGeometry(1.5,8,4),new THREE.MeshBasicMaterial({color:trace.color}));
     line.frustumCulled=false;traceGroup.add(line,marker);
     objects={line,marker,write};traceLines.set(trace.id,objects);
    }
    let samples=byId.get(trace.id)?.samples;
    if(!samples?.length){
     const sourcePoint=new THREE.Vector3(...localToWorldPoint(trace.point,session.state.document.nodes[trace.bodyId].transform)),pose=presentedPoses.get(trace.bodyId);
     if(pose)sourcePoint.applyQuaternion(new THREE.Quaternion(...pose.quaternion as [number,number,number,number])).add(new THREE.Vector3(...pose.positionMm as Vec3));
     samples=[{time:0,point:sourcePoint.toArray() as Vec3}];
    }
    const offset=objects.write(samples);
    objects.line.geometry.setDrawRange(offset,samples.length);
    objects.marker.position.set(...samples.at(-1)!.point);
   }
   scheduleDraw();
  }

  const meshes = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>();
  const meshBounds=createMeshBounds();
  const outlines = new Map<string, THREE.LineSegments>(); const ray = new THREE.Raycaster(); const pointer = new THREE.Vector2();
  const marquee=document.createElement('div');marquee.className='cad-selection-rectangle';marquee.hidden=true;container.append(marquee);
  let boxSelect:{pointerId:number;x:number;y:number;additive:boolean;base:string[];moved:boolean;gizmoEnabled:boolean}|undefined;
  function endBox(){if(!boxSelect)return;const id=boxSelect.pointerId;gizmo.enabled=boxSelect.gizmoEnabled;boxSelect=undefined;marquee.hidden=true;orbit.enabled=true;touches.reset();down=null;suppressTap=false;if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);}
  let placementCommit:((point:PlacementPointer)=>void)|undefined,placementCanceled:(()=>void)|undefined,placementControls:{rotate:boolean;gizmo:boolean}|undefined;
  let surfaceSnapEnabled=true;canvas.dataset.surfaceSnap='true';
  // P25 / P25b: while bodies move on the workplane or across a sloped face, their box snaps with memory (move-snap.ts).
  const moveSnapper=createMoveSnap(),moveSnapState=new WeakMap<object,string>();let moveGuides:{dispose():void}|undefined,moveLabel:HTMLSpanElement|undefined,arrowSnapGuide:{dispose():void}|undefined;
  const bodyBox=(id:string):MoveSnapBody|undefined=>{const mesh=meshes.get(id);if(!mesh)return undefined;const b=meshBounds.read(mesh);return b.isEmpty()?undefined:{id,name:session.state.document.nodes[id]?.name??id,min:b.min.toArray() as Vec3,max:b.max.toArray() as Vec3};};
  let moveSnapKey='';
  let cachedContainerRect:DOMRect|null=null;
  const getContainerRect=()=>cachedContainerRect??(cachedContainerRect=container.getBoundingClientRect());
  function clearMoveSnap(){moveGuides?.dispose();moveGuides=undefined;moveSnapKey='';moveLabel?.remove();moveLabel=undefined;delete canvas.dataset.moveSnap;}
  function showMoveSnap(result:MoveSnapResult,plane:MoveSnapPlane,at:{clientX:number;clientY:number}){
    if(result.snap){
      const lines=result.snap.guides.map(([a,b])=>[unprojectFromPlane(a[0],a[1],plane,.05),unprojectFromPlane(b[0],b[1],plane,.05)] as Vec3[]);
      const key=lines.length?lines.map(([a,b])=>`${a[0].toFixed(3)},${a[1].toFixed(3)},${a[2].toFixed(3)}:${b[0].toFixed(3)},${b[1].toFixed(3)},${b[2].toFixed(3)}`).join('|'):'';
      if(key!==moveSnapKey){
        moveGuides?.dispose();moveGuides=undefined;moveSnapKey=key;
        if(lines.length)moveGuides=createPreviewOverlay(scene,{positions:[],indices:[],lines});
      }
      if(canvas.dataset.moveSnap!==result.snap.reason)canvas.dataset.moveSnap=result.snap.reason;
      if(!moveLabel){moveLabel=document.createElement('span');moveLabel.className='move-snap-label';container.append(moveLabel);}
      const rect=getContainerRect();
      if(moveLabel.textContent!==result.snap.label)moveLabel.textContent=result.snap.label;
      moveLabel.style.left=`${at.clientX-rect.left+18}px`;moveLabel.style.top=`${at.clientY-rect.top-34}px`;
    }else{
      if(moveGuides){moveGuides.dispose();moveGuides=undefined;moveSnapKey='';}
      if(moveLabel){moveLabel.remove();moveLabel=undefined;}
      if('moveSnap' in canvas.dataset)delete canvas.dataset.moveSnap;
    }
  }
  function snapMove(drag:object,dx:number,dy:number,z:number,ids:readonly string[],at:{clientX:number;clientY:number},free:boolean):[number,number]{
    if(!surfaceSnapEnabled||free){clearMoveSnap();return [dx,dy];}
    const key=`workplane:${guidesEpoch}:${z.toFixed(3)}`;
    if(moveSnapState.get(drag)!==key){
      moveSnapState.set(drag,key);
      const plane={...WORKPLANE,distance:z};
      const guideExtras=guidesVisible&&constructionGuides.length?guidesForPlane(constructionGuides,plane):undefined;
      moveSnapper.begin(ids.flatMap(id=>bodyBox(id)??[]),[...meshes.keys()].filter(id=>!ids.includes(id)).flatMap(id=>bodyBox(id)??[]),plane,undefined,undefined,guideExtras);
    }
    const result=moveSnapper.adjust(dx,dy,(gizmo.isFine()?1:10)*worldPerPixel(camera.position.distanceTo(orbit.target)));
    showMoveSnap(result,{...WORKPLANE,distance:z},at);
    return [result.dx,result.dy];
  }
  function snapMoveOnPlane(drag:object,point:Vec3,base:Vec3,normal:Vec3,bodyId:string|undefined,ids:readonly string[],at:{clientX:number;clientY:number},free:boolean):Vec3{
    if(!surfaceSnapEnabled||free){clearMoveSnap();return point;}
    if(normal[2]>.999){
      const [dx,dy]=snapMove(drag,point[0]-base[0],point[1]-base[1],point[2],ids,at,false);
      return [base[0]+dx,base[1]+dy,point[2]];
    }
    const frame=placementFrame(normal),plane:MoveSnapPlane={x:frame.x.toArray() as Vec3,y:frame.y.toArray() as Vec3,z:frame.z.toArray() as Vec3,distance:frame.z.dot(new THREE.Vector3(...point))};
    const key=`face:${guidesEpoch}:${bodyId??''}:${plane.z.map(v=>v.toFixed(4)).join(',')}:${plane.distance.toFixed(3)}`;
    if(moveSnapState.get(drag)!==key){
      moveSnapState.set(drag,key);
      const tris=moveSurface.faceTriangles,face:MoveSnapFace|undefined=bodyId&&tris.length?{name:session.state.document.nodes[bodyId]?.name??bodyId,...coplanarFaceBoundary(tris,plane)}:undefined;
      const others=[...meshes.keys()].filter(id=>!ids.includes(id)&&(!face||id!==bodyId)).flatMap(id=>bodyBox(id)??[]);
      const guideExtras=guidesVisible&&constructionGuides.length?guidesForPlane(constructionGuides,plane):undefined;
      moveSnapper.begin(ids.flatMap(id=>bodyBox(id)??[]),others,plane,base,face,guideExtras);
    }
    const [u,v]=projectToPlane(point,plane);
    const result=moveSnapper.adjust(u,v,(gizmo.isFine()?1:10)*worldPerPixel(camera.position.distanceTo(orbit.target)));
    showMoveSnap(result,plane,at);
    return unprojectFromPlane(result.dx,result.dy,plane,0);
  }
  const moveSurface=createSurfacePlacement(scene,()=>camera,canvas,meshes,()=>session.state.document,()=>gridStep,()=>fineEnabled,()=>surfaceSnapEnabled,'moveSnap');
  const surfacePlacement=createSurfacePlacement(scene,()=>camera,canvas,meshes,()=>session.state.document,()=>gridStep,()=>fineEnabled,()=>surfaceSnapEnabled);
  function endPlacement(notify=true){const wasActive=surfacePlacement.active;surfacePlacement.end();if(placementControls){orbit.enableRotate=placementControls.rotate;gizmo.enabled=placementControls.gizmo;placementControls=undefined;gizmo.getHelper().visible=true;}if(notify&&wasActive)placementCanceled?.();}
  const scratchBox=new THREE.Box3();
  const raycastMeshes=(list:Iterable<THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>>)=>{
    const hits:THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>[]=[];
    for(const mesh of list)if(ray.ray.intersectsBox(meshBounds.read(mesh,scratchBox)))hits.push(mesh);
    return hits.length?ray.intersectObjects(hits,false):[];
  };
  const BOX_EDGES=new Uint16Array([0,1,1,2,2,3,3,0,4,5,5,6,6,7,7,4,0,4,1,5,2,6,3,7]);
  interface BoundsBox{line:THREE.LineSegments;sync(box:THREE.Box3):void;dispose():void}
  function createBoundsBox(color:number,renderOrder:number):BoundsBox{
    const array=new Float32Array(8*3);
    const attr=new THREE.BufferAttribute(array,3);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',attr);
    geometry.setIndex(new THREE.BufferAttribute(BOX_EDGES,1));
    const material=new THREE.LineBasicMaterial({color,depthTest:false});
    const line=new THREE.LineSegments(geometry,material);
    line.frustumCulled=false;line.matrixAutoUpdate=false;line.renderOrder=renderOrder;
    let lastMinX=NaN,lastMinY=NaN,lastMinZ=NaN,lastMaxX=NaN,lastMaxY=NaN,lastMaxZ=NaN;
    return {
      line,
      sync(box:THREE.Box3){
        if(box.isEmpty())return;
        const {x:x0,y:y0,z:z0}=box.min,{x:x1,y:y1,z:z1}=box.max;
        if(x0===lastMinX&&y0===lastMinY&&z0===lastMinZ&&x1===lastMaxX&&y1===lastMaxY&&z1===lastMaxZ)return;
        lastMinX=x0;lastMinY=y0;lastMinZ=z0;lastMaxX=x1;lastMaxY=y1;lastMaxZ=z1;
        array[0]=x1;array[1]=y1;array[2]=z1; array[3]=x0;array[4]=y1;array[5]=z1;
        array[6]=x0;array[7]=y0;array[8]=z1; array[9]=x1;array[10]=y0;array[11]=z1;
        array[12]=x1;array[13]=y1;array[14]=z0; array[15]=x0;array[16]=y1;array[17]=z0;
        array[18]=x0;array[19]=y0;array[20]=z0; array[21]=x1;array[22]=y0;array[23]=z0;
        attr.needsUpdate=true;
      },
      dispose(){scene.remove(line);geometry.dispose();material.dispose();},
    };
  }
  const selectionBoxes=new Map<string,BoundsBox>();
  let broken:readonly string[]=[];const brokenBoxes=new Map<string,BoundsBox>();
let activeMode:'select'|'translate'|'rotate'|'scale'='select';
  let directDrag:{/** What was selected before the press. */selection:readonly string[];pointerId:number;startX:number;startY:number;orbitEnabled:boolean;start:THREE.Vector3;plane:THREE.Plane;transforms:Map<string,Transform>;offset:Vec3;base:Vec3;updates?:{id:string;transform:Transform}[];previewDelta?:THREE.Matrix4;moved:boolean;precision:ReturnType<typeof precisionTracker>;usedFine:boolean;virtual:{x:number;y:number;lastX:number;lastY:number}}|null=null;
  const onWindowDirectMove=(e:PointerEvent)=>{if(directDrag?.pointerId===e.pointerId&&e.target!==canvas)onMove(e);};
  const onWindowDirectUp=(e:PointerEvent)=>{if(directDrag?.pointerId===e.pointerId&&e.target!==canvas)onUp(e);};
  const onWindowDirectCancel=(e:PointerEvent)=>{if(directDrag?.pointerId===e.pointerId&&e.target!==canvas)onCancel();};
  const attachDirectDragListeners=()=>{window.addEventListener('pointermove',onWindowDirectMove,true);window.addEventListener('pointerup',onWindowDirectUp,true);window.addEventListener('pointercancel',onWindowDirectCancel,true);};
  const detachDirectDragListeners=()=>{window.removeEventListener('pointermove',onWindowDirectMove,true);window.removeEventListener('pointerup',onWindowDirectUp,true);window.removeEventListener('pointercancel',onWindowDirectCancel,true);};
  let disposed = false; let selected: string[] = []; let drag: { matrix: THREE.Matrix4; transforms: Map<string, Transform> } | null = null; let gridStep = 1; let multiSelect = false; let viewListener: ((view: ViewDirection) => void) | undefined;
  let gridDisplay:GridDisplay='snap',lastGridSpacing=-1;
  function refreshGrid(){const spacing=displayGridSpacing(gridDisplay,gridStep);canvas.dataset.gridDisplay=String(gridDisplay);canvas.dataset.displayGridSpacing=String(spacing);if(spacing===lastGridSpacing)return;lastGridSpacing=spacing;grid.visible=majorGrid.visible=spacing>0;grid.geometry.dispose();majorGrid.geometry.dispose();grid.geometry=workplaneGridGeometry(spacing,'#52677a','#2f4655');majorGrid.geometry=workplaneGridGeometry(spacing*10,'#8c9c99','#536861');}
  let resizeStyle:'dimensions'|'gizmo'='dimensions';
  let resizeControls:ReturnType<typeof mountResizeControls>|undefined,resizeFrame:ResizeFrame|undefined,resizeDelta:THREE.Matrix4|undefined,resizeFactors:Vec3=[1,1,1];
  const scaleFactors=()=>resizeDelta?resizeFactors:pivot.scale.toArray() as Vec3;
  const transformMode=()=>resizeDelta?'scale' as const:activeMode==='select'?'translate' as const:activeMode;
  let previewListener:((preview:TransformPreview)=>void)|undefined;let annotationsVisible=false;
  // Project an original SVG cube from the camera basis. The controls rotate with
  // the actual camera, including free orbit, without a second WebGL context.
  const ns = 'http://www.w3.org/2000/svg';
  const cube = document.createElement('div'); cube.className = 'view-cube'; cube.setAttribute('role', 'group'); cube.setAttribute('aria-label', t('View cube'));
  const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 132 132');
  const cubeCaption = document.createElement('span'); cubeCaption.className = 'cube-caption'; cubeCaption.textContent = t('VIEW'); cube.append(svg, cubeCaption); container.append(cube);
  const faceSpecs: { name: Exclude<ViewDirection, 'iso'>; normal: number[]; corners: number[][] }[] = [
    { name:'top',normal:[0,0,1],corners:[[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]] },
    { name:'bottom',normal:[0,0,-1],corners:[[-1,1,-1],[1,1,-1],[1,-1,-1],[-1,-1,-1]] },
    { name:'front',normal:[0,-1,0],corners:[[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1]] },
    { name:'back',normal:[0,1,0],corners:[[1,1,-1],[-1,1,-1],[-1,1,1],[1,1,1]] },
    { name:'right',normal:[1,0,0],corners:[[1,-1,-1],[1,1,-1],[1,1,1],[1,-1,1]] },
    { name:'left',normal:[-1,0,0],corners:[[-1,1,-1],[-1,-1,-1],[-1,-1,1],[-1,1,1]] },
  ];
  // X, Y and Z along three edges of the cube, in the colours of the tools' axes; before the faces, which hide what is behind.
  const cubeAxes=(['x','y','z'] as const).map((name,i)=>{
    const line=document.createElementNS(ns,'line'),text=document.createElementNS(ns,'text');text.textContent=name.toUpperCase();text.setAttribute('text-anchor','middle');text.setAttribute('dy','.35em');
    line.classList.add('cube-axis');text.classList.add('cube-axis');line.style.stroke=text.style.fill=AXIS_COLOURS[name];svg.append(line,text);
    return {line,text,i};
  });
  const labelMeasure = document.createElement('canvas').getContext('2d');
  if (labelMeasure) labelMeasure.font = '600 9px system-ui';
  const faces = faceSpecs.map(spec => {
    const group = document.createElementNS(ns, 'g'); group.setAttribute('role', 'button'); group.setAttribute('aria-label', t(spec.name[0].toUpperCase() + spec.name.slice(1))); group.setAttribute('tabindex', '0');
    const polygon = document.createElementNS(ns, 'polygon'); const text = document.createElementNS(ns, 'text'); text.textContent = t(spec.name.toUpperCase()); text.setAttribute('text-anchor', 'middle'); text.setAttribute('dy', '.35em'); group.append(polygon, text); svg.append(group);
    group.addEventListener('click', () => setView(spec.name)); group.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setView(spec.name); } }); const labelWidth = labelMeasure?.measureText(text.textContent).width ?? text.textContent.length * 6;
    return { ...spec, group, polygon, text, labelWidth };
  });
  function updateCube() {
    camera.updateMatrixWorld(); const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), toward = camera.position.clone().sub(orbit.target).normalize();
    const flat=(v:THREE.Vector3)=>[66+v.dot(right)*31,63-v.dot(up)*31];
    for(const {line,text,i} of cubeAxes){
      // On an edge that can be seen from here: X and Y at the bottom towards the viewer, Z on the cube's left outline.
      const beside=(k:number)=>k===2?-1.14:(i===2?-right.getComponent(k):toward.getComponent(k))<0?-1.14:1.14,at=(value:number)=>flat(new THREE.Vector3(...[0,1,2].map(k=>k===i?value:beside(k)) as Vec3));
      const [x1,y1]=at(-1.14),[x2,y2]=at(1.2),[x,y]=at(1.5),seen=Math.hypot(x2-x1,y2-y1)>12;
      line.style.display=text.style.display=seen?'':'none';
      for(const [key,value] of Object.entries({x1,y1,x2,y2}))line.setAttribute(key,String(value));text.setAttribute('x',String(x));text.setAttribute('y',String(y));
    }
    for (const face of faces) {
      const visible = new THREE.Vector3(...face.normal as [number,number,number]).dot(toward) > 0.001;
      face.group.style.display = visible ? '' : 'none'; face.group.setAttribute('tabindex', visible ? '0' : '-1');
      const points = face.corners.map(p => { const v = new THREE.Vector3(...p as [number,number,number]); return [66 + v.dot(right) * 31, 63 - v.dot(up) * 31]; });
      face.polygon.setAttribute('points', points.map(p => p.join(',')).join(' '));
      const x = points.reduce((sum, point) => sum + point[0], 0) / 4;
      const y = points.reduce((sum, point) => sum + point[1], 0) / 4;
      const halfWidth = face.labelWidth / 2 + (face.text.textContent?.length ?? 0) * .15 + 2;
      // The horizontal label fits only if its padded rectangle lies inside every projected edge.
      const fits = visible && points.every(([ax, ay], index) => {
        const [bx, by] = points[(index + 1) % points.length], dx = bx - ax, dy = by - ay;
        return Math.abs(dx * (y - ay) - dy * (x - ax)) >= Math.abs(dx) * 7 + Math.abs(dy) * halfWidth;
      });
      face.text.style.display = fits ? '' : 'none';
      face.text.setAttribute('x', String(x));
      face.text.setAttribute('y', String(y));
    }
    const exact = Object.entries(directions).find(([name, d]) => name !== 'iso' && new THREE.Vector3(...d).normalize().dot(toward) > 0.99999)?.[0];
    const view = (exact ?? 'iso') as ViewDirection; canvas.dataset.view = view; viewListener?.(view); canvas.dataset.projection = camera instanceof THREE.OrthographicCamera ? 'orthographic' : 'perspective';
  }
  const wiring=createRobotWiring(scene,()=>session.state.document,id=>meshes.get(id));
  let readoutCamera:THREE.Camera|undefined,readoutZoom=0;
  const readoutPosition=new THREE.Vector3(),readoutTarget=new THREE.Vector3(),readoutRotation=new THREE.Quaternion();
  function updateCameraReadouts(){
    if(readoutCamera===camera&&readoutPosition.equals(camera.position)&&readoutTarget.equals(orbit.target)
      &&readoutRotation.equals(camera.quaternion)&&readoutZoom===camera.zoom)return;
    readoutCamera=camera;readoutPosition.copy(camera.position);readoutTarget.copy(orbit.target);
    readoutRotation.copy(camera.quaternion);readoutZoom=camera.zoom;
    canvas.dataset.cameraPosition=JSON.stringify(camera.position.toArray());
    canvas.dataset.cameraTarget=JSON.stringify(orbit.target.toArray());
    canvas.dataset.cameraZoom=String(camera instanceof THREE.OrthographicCamera?camera.zoom:camera.position.distanceTo(orbit.target));
    updateCube();
  }
  // Asking the page for the size makes it lay itself out again, which is slow when asked for every point of a picture.
  let knownSize:{readonly width:number;readonly height:number}|undefined;
  const viewSize=()=>knownSize??{width:container.clientWidth,height:container.clientHeight};
  // Whether the canvas is on the page, for the same reason.
  let shown:boolean|undefined;
  const softShadows=createContactShadows(renderer,()=>scheduleDraw());
  const draw = () => {
    if(disposed||(!(shown??=canvas.getClientRects().length>0)&&!canvas.dataset.simulationRecording))return;
    updateCameraReadouts();
    if(canvas.dataset.navigation!==navigationPreset)canvas.dataset.navigation=navigationPreset;
    const axis=gizmo.axis??'';
    if(canvas.dataset.transformAxis!==axis)canvas.dataset.transformAxis=axis;
    connectorHandles?.update();resizeControls?.update();publishPreview();
    for(const [id,helper] of selectionBoxes){const mesh=meshes.get(id);if(mesh)helper.sync(meshBounds.read(mesh,scratchBox));}
    for(const [id,helper] of brokenBoxes){const mesh=meshes.get(id);if(mesh)helper.sync(meshBounds.read(mesh,scratchBox));}
    wiring.update();if(facePick){clearTimeout(faceTargetsTimer);faceTargetsTimer=setTimeout(()=>publishFaceTargets(),120);}if(partPick){clearTimeout(partTargetsTimer);partTargetsTimer=setTimeout(publishPartTargets,120);partPick.numbers?.place(projectPoint);}renderer.render(scene, camera);softShadows.after(camera,[...meshes.values()],simulating);const shaded=String(softShadows.shown);if(canvas.dataset.softShadows!==shaded)canvas.dataset.softShadows=shaded;for(const listener of drawListeners)listener();
    if(canvas.dataset.simulationRecording)canvas.dispatchEvent(new Event('brickwright-simulation-frame'));
  };
  canvas.addEventListener('brickwright-simulation-capture',draw);
  let pendingMove:PointerEvent|undefined;let pendingDraw:number|undefined;const scheduleDraw=()=>{if(pendingDraw!==undefined||disposed)return;pendingDraw=requestAnimationFrame(()=>{pendingDraw=undefined;const event=pendingMove;pendingMove=undefined;if(event)processDirectMove(event);draw();});};
  const connectorHandles=mountConnectorHandles(scene,()=>camera,canvas,session,()=>!simulating&&!spaceHeld&&!cameraDrag&&!pointPick&&!surfacePlacement.active,enabled=>{orbit.enabled=enabled;},()=>gridStep,()=>draw(),onError);
  const cameraChanged=()=>{surfacePlacement.refresh();scheduleDraw();};
  function flushDraw(){if(pendingDraw!==undefined){cancelAnimationFrame(pendingDraw);pendingDraw=undefined;const event=pendingMove;pendingMove=undefined;if(event)processDirectMove(event);draw();}}
  const cloneTransform=(tr:Transform):Transform=>({position:[...tr.position] as Vec3,rotation:[...tr.rotation] as Vec3,scale:[...tr.scale] as Vec3});
  function publishPreview(){
    if(!previewListener)return;let poses=selected.filter(id=>session.state.document.roots.includes(id)).map(id=>({id,transform:cloneTransform(session.state.document.nodes[id].transform)})),valid=true,warning:string|undefined;
    if(drag){try{const d=delta();poses=[...drag.transforms].map(([id,original])=>({id,transform:constrainCubeTransform(session.state.document.nodes[id],applyGizmoDelta(original,d,transformMode(),scaleFactors()))}));}catch(error){valid=false;warning=error instanceof Error?error.message:String(error);}}
    else if(directDrag?.updates)poses=directDrag.updates;
    else if(directDrag)poses=[...directDrag.transforms].map(([id,t])=>({id,transform:{...t,position:t.position.map((v,i)=>v+directDrag!.offset[i]) as Vec3}}));
    if(drag||directDrag?.moved)try{for(const {id,transform} of poses)assertDrivenEdit(session.state.document,{...session.state.document.nodes[id],transform});}catch(error){valid=false;warning=error instanceof Error?error.message:String(error);}
    const box=new THREE.Box3();for(const {id} of poses){const mesh=meshes.get(id);if(mesh)box.union(meshBounds.read(mesh));}
    const center=box.isEmpty()?new THREE.Vector3():box.getCenter(new THREE.Vector3());
    const {width:viewWidth,height:viewHeight}=viewSize(),project=(point:THREE.Vector3):[number,number]=>{const p=point.clone().project(camera);return [(p.x+1)*viewWidth/2,(1-p.y)*viewHeight/2];};
    const origin=project(center),anchors:TransformAxisAnchor[]=[];
    const axes=['X','Y','Z'] as const,key=activeMode==='rotate'?'rotation':activeMode==='scale'?'scale':'position';
    const widths=axes.map((_,i)=>Math.max(34,Math.min(92,String(Number((poses[0]?.transform[key][i]??0).toFixed(5))).length*7+12)));
    const fits=(point:[number,number],i:number)=>{const dx=point[0]-origin[0],dy=point[1]-origin[1],length=Math.hypot(dx,dy);if(length<12)return false;const distance=8+Math.abs(dx/length)*widths[i]/2+Math.abs(dy/length)*11,x=point[0]+dx/length*distance,y=point[1]+dy/length*distance;return x-widths[i]/2>=2&&x+widths[i]/2<=viewWidth-2&&y>=16&&y<=viewHeight-44;};
    if(annotationsVisible&&activeMode==='select'){
      const size=box.isEmpty()?new THREE.Vector3(20,20,20):box.getSize(new THREE.Vector3());
      axes.forEach((axis,i)=>{let point=origin,visible=false;
        for(const fraction of [1,.75,.5]){for(const sign of [1,-1]){const end=center.clone();end.setComponent(i,end.getComponent(i)+sign*fraction*Math.max(8,size.getComponent(i)*.65));const candidate=project(end);if(fits(candidate,i)){point=candidate;visible=true;break;}}if(visible)break;}
        const dx=point[0]-origin[0],dy=point[1]-origin[1],length=Math.hypot(dx,dy);anchors.push({axis,point,direction:[dx/(length||1),dy/(length||1)],visible,guide:{from:origin,to:point}});
      });
    }else if(annotationsVisible&&gizmo.object){
      // Read projected vertices from the actual visible helper, so rotation,
      // local scale, zoom and Three's camera-aligned rings stay synchronized.
      const helper=gizmo.getHelper();helper.updateMatrixWorld(true);
      const preferred=[[-.85,-.5],[.85,-.5],[.5,.86]];
      axes.forEach((axis,i)=>{let best=-Infinity,point:[number,number]=origin;
        helper.traverseVisible(object=>{if(object.name!==axis||!(object instanceof THREE.Mesh))return;const positions=object.geometry.getAttribute('position');if(!positions)return;
          for(let j=0;j<positions.count;j++){const p=project(new THREE.Vector3().fromBufferAttribute(positions,j).applyMatrix4(object.matrixWorld)),dx=p[0]-origin[0],dy=p[1]-origin[1];
            if(!fits(p,i))continue;const score=activeMode==='rotate'?dx*preferred[i][0]+dy*preferred[i][1]:Math.hypot(dx,dy)+(dx*preferred[i][0]+dy*preferred[i][1])*.01;
            if(score>best){best=score;point=p;}
          }
        });
        const dx=point[0]-origin[0],dy=point[1]-origin[1],length=Math.hypot(dx,dy);anchors.push({axis,point,direction:[dx/(length||1),dy/(length||1)],visible:best>-Infinity&&length>12});
      });
    }
    const screenCorners:THREE.Vector3[]=[];if(!box.isEmpty())for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])screenCorners.push(new THREE.Vector3(x,y,z));const points=screenCorners.map(project),screenBounds=points.length?{left:Math.min(...points.map(p=>p[0])),right:Math.max(...points.map(p=>p[0])),top:Math.min(...points.map(p=>p[1])),bottom:Math.max(...points.map(p=>p[1]))}:undefined;
    previewListener({screenBounds,mode:activeMode,resizing:!!resizeDelta,dimensionHandles:resizeStyle==='dimensions',poses,dragging:!!drag||!!directDrag?.moved,valid,warning,axes:anchors,...(!box.isEmpty()?{bounds:{min:box.min.toArray() as Vec3,max:box.max.toArray() as Vec3}}:{})});
  }
  function measureResizeFrame(roots:string[]):ResizeFrame|undefined{
    if(!roots.length)return;const poses=roots.map(id=>session.state.document.nodes[id].transform),q=scalePivotRotation(poses),box=new THREE.Box3();
    const isIdentityRot=Math.abs(q.x)<1e-12&&Math.abs(q.y)<1e-12&&Math.abs(q.z)<1e-12;
    if(isIdentityRot){
      for(const id of roots){const mesh=meshes.get(id)!;box.union(meshBounds.read(mesh,scratchBox));}
    }else{
      const inverse=new THREE.Matrix4().makeRotationFromQuaternion(q.clone().invert()),point=new THREE.Vector3();
      for(const id of roots){const mesh=meshes.get(id)!;mesh.updateMatrixWorld();const matrix=inverse.clone().multiply(mesh.matrixWorld),positions=meshBounds.positions(mesh);if(positions)for(let i=0;i<positions.length;i+=3)box.expandByPoint(point.set(positions[i],positions[i+1],positions[i+2]).applyMatrix4(matrix));}
    }
    const size=box.getSize(new THREE.Vector3()).toArray() as Vec3;if(size.some(v=>v<=1e-8))return;const center=box.getCenter(new THREE.Vector3()).applyQuaternion(q).toArray() as Vec3;
    const first=new THREE.Quaternion().setFromEuler(new THREE.Euler(...poses[0].rotation.map(v=>v*RAD) as Vec3,'ZYX')),mixed=poses.some(p=>Math.abs(first.dot(new THREE.Quaternion().setFromEuler(new THREE.Euler(...p.rotation.map(v=>v*RAD) as Vec3,'ZYX'))))<1-1e-12);
    const cubes=roots.some(id=>isCube(session.state.document.nodes[id]));
    return {center,size,rotation:q,ids:[...roots],uniformOnly:mixed||cubes,linkedCubes:cubes&&!mixed};
  }
  const placeGizmo = () => {
    if (drag) return;
    if(simulating){resizeFrame=undefined;gizmo.detach();return;}
    const roots = selected.filter(id => session.state.document.roots.includes(id) && meshes.has(id));
    resizeFrame=roots.some(id=>session.state.document.nodes[id].reference)?undefined:measureResizeFrame(roots);
    if (!roots.length || activeMode==='select'||activeMode==='scale'&&resizeStyle==='dimensions') { gizmo.detach(); draw(); return; }
    const box = new THREE.Box3(); for (const id of roots) box.union(meshBounds.read(meshes.get(id)!));
    pivot.position.copy(box.getCenter(new THREE.Vector3())); pivot.quaternion.copy(activeMode==='scale'?scalePivotRotation(roots.map(id=>session.state.document.nodes[id].transform)):new THREE.Quaternion()); pivot.scale.set(1, 1, 1); pivot.updateMatrixWorld(); gizmo.attach(pivot); draw();
  };
  const onDrag = (event: { value: unknown }) => { orbit.enabled = !event.value; };
  const startTransform = () => {
    const transforms = new Map<string, Transform>();
    for (const id of selected) if (session.state.document.roots.includes(id)) transforms.set(id, structuredClone(session.state.document.nodes[id].transform));
    pivot.updateMatrixWorld(); drag = { matrix: pivot.matrixWorld.clone(), transforms };
  };
  const delta = () => {if(resizeDelta)return resizeDelta.clone(); pivot.updateMatrixWorld(); return new THREE.Matrix4().multiplyMatrices(pivot.matrixWorld, drag!.matrix.clone().invert()); };
  const previewTransform = () => {
    if (!drag) return; const d = delta();
    for (const id of drag.transforms.keys()) { const mesh = meshes.get(id); if (mesh) { mesh.matrixAutoUpdate = false; try{const node=session.state.document.nodes[id],original=drag.transforms.get(id)!;const next=isCube(node)?constrainCubeTransform(node,applyGizmoDelta(original,d,transformMode(),scaleFactors())):undefined;mesh.matrix.copy(next?transformMatrix(next).multiply(transformMatrix(original).invert()):d);}catch{mesh.matrix.copy(d);} mesh.matrixWorldNeedsUpdate = true; } }
    scheduleDraw();
  };
  const cancelTransform = () => {pendingMove=undefined;moveSurface.end();if(resizeControls?.active){resizeControls.cancel();return;}endBox();resizeDelta=undefined;
    if(directDrag){detachDirectDragListeners();if(canvas.hasPointerCapture(directDrag.pointerId))canvas.releasePointerCapture(directDrag.pointerId);for(const id of directDrag.transforms.keys()){const mesh=meshes.get(id);if(mesh){mesh.matrix.identity();mesh.matrixWorldNeedsUpdate=true;}}const restoreOrbit=directDrag.orbitEnabled;directDrag=null;moveSnapper.end();clearMoveSnap();orbit.enabled=restoreOrbit;orbit.enableRotate=true;draw();}
    if (!drag) return;
    for (const id of drag.transforms.keys()) { const mesh = meshes.get(id); if (mesh) { mesh.matrix.identity(); mesh.matrixWorldNeedsUpdate = true; } }
    drag = null; gizmo.reset(); orbit.enabled = true; placeGizmo();
  };
  const endTransform = () => {
    flushDraw();
    if (!drag) return; const d = delta(); const updates: { id: string; transform: Transform }[] = [];
    try {
      for (const [id, original] of drag.transforms) updates.push({id,transform:constrainCubeTransform(session.state.document.nodes[id],applyGizmoDelta(original,d,transformMode(),scaleFactors()))});
    } catch(error){cancelTransform();onError(error);return;}
    drag = null;resizeDelta=undefined;
    try { session.transform(updates); draw(); } catch (e) { for (const mesh of meshes.values()) { mesh.matrix.identity(); mesh.matrixWorldNeedsUpdate = true; } onError(e); placeGizmo(); }
  };
  gizmo.addEventListener('dragging-changed', onDrag); gizmo.addEventListener('mouseDown', startTransform); gizmo.addEventListener('objectChange', previewTransform); gizmo.addEventListener('mouseUp', endTransform);
  const presence=new ResizeObserver(()=>{const was=shown;shown=canvas.getClientRects().length>0;if(shown&&was===false)scheduleDraw();});presence.observe(canvas);
  const resize = new ResizeObserver(() => { cachedContainerRect=null; const w = container.clientWidth, h = container.clientHeight; if (!w || !h) return; knownSize={width:w,height:h}; renderer.setSize(w, h, false); if (camera instanceof THREE.PerspectiveCamera) camera.aspect = w / h; else { const half = (camera.top - camera.bottom) / 2; camera.left = -half * w / h; camera.right = half * w / h; } camera.updateProjectionMatrix();surfacePlacement.refresh(); draw(); }); resize.observe(container);
  orbit.addEventListener('change', cameraChanged); gizmo.addEventListener('change', scheduleDraw);
  let down: { x: number; y: number; t: number; pointerId: number; alone?: string } | null = null; const touches = createTouchTracker(); let suppressTap = false;
  function pointerRay(e:PointerEvent){const rect=canvas.getBoundingClientRect();pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);ray.setFromCamera(pointer,camera);}
  function zoomCamera(factor:number){if(!Number.isFinite(factor)||factor<=0)return;if(camera instanceof THREE.OrthographicCamera){camera.zoom=THREE.MathUtils.clamp(camera.zoom*factor,.01,1000);camera.updateProjectionMatrix();}else{const offset=camera.position.clone().sub(orbit.target);camera.position.copy(orbit.target).add(offset.setLength(THREE.MathUtils.clamp(offset.length()/factor,orbit.minDistance,orbit.maxDistance)));}orbit.update();scheduleDraw();}
  function navigate(kind:'pan'|'orbit',dx:number,dy:number){
    if(kind==='pan'){const height=camera instanceof THREE.OrthographicCamera?(camera.top-camera.bottom)/camera.zoom:2*camera.position.distanceTo(orbit.target)*Math.tan((camera as THREE.PerspectiveCamera).fov*RAD/2);const unit=height/Math.max(1,canvas.clientHeight);camera.updateMatrixWorld();const offset=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0).multiplyScalar(-dx*unit).add(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1).multiplyScalar(dy*unit));camera.position.add(offset);orbit.target.add(offset);}
    else{const up=new THREE.Quaternion().setFromUnitVectors(camera.up,new THREE.Vector3(0,1,0)),offset=camera.position.clone().sub(orbit.target).applyQuaternion(up),spherical=new THREE.Spherical().setFromVector3(offset);spherical.theta-=dx*.005;spherical.phi=THREE.MathUtils.clamp(spherical.phi-dy*.005,.01,orbit.maxPolarAngle);camera.position.copy(orbit.target).add(offset.setFromSpherical(spherical).applyQuaternion(up.invert()));}orbit.update();scheduleDraw();
  }
  /** Turn the view about the vertical through its centre, so that the model follows fingers twisted by `degrees` (clockwise
   * positive). Seen from below, the same fingers turn it the other way about. */
  function turnView(degrees:number){if(!degrees)return;const below=camera.position.clone().sub(orbit.target).dot(camera.up)<0;navigate('orbit',(below?1:-1)*degrees*RAD/.005,0);}
  const twist=createTwist(),fingers=new Map<number,{x:number;y:number}>();let fingersFrom=0,fingersNow=0;
  const fingerPair=()=>{const [a,b]=fingers.values();return fingerAngle(a,b,fingersNow);};
  const fingerDown=(e:PointerEvent)=>{if(e.pointerType!=='touch'||handingOver)return;fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});twist.start();if(fingers.size===2)fingersFrom=fingersNow=fingerPair();};
  const fingerMove=(e:PointerEvent)=>{
    const at=fingers.get(e.pointerId);if(!at)return;at.x=e.clientX;at.y=e.clientY;
    if(fingers.size!==2||!orbit.enabled||drag||directDrag?.moved||grab)return;
    fingersNow=fingerPair();turnView(twist.turn(fingersNow-fingersFrom));
  };
  const fingerUp=(e:PointerEvent)=>{if(fingers.delete(e.pointerId)){twist.start();if(fingers.size===2)fingersFrom=fingersNow=fingerPair();}};
  canvas.addEventListener('pointerdown',fingerDown,true);window.addEventListener('pointermove',fingerMove,true);window.addEventListener('pointerup',fingerUp,true);window.addEventListener('pointercancel',fingerUp,true);
  // Camera drags disable OrbitControls, including its context-menu handler.
  // Always consume secondary-click menus on the workplane independently.
  const contextMenu=(event:MouseEvent)=>{event.preventDefault();event.stopImmediatePropagation();};canvas.addEventListener('contextmenu',contextMenu,true);
  const wheel=(event:WheelEvent)=>{event.preventDefault();event.stopImmediatePropagation();if(drag||directDrag?.moved||cameraDrag)return;const action=cameraWheelAction(event,navigationPreset,canvas.clientHeight,cameraGestures,reverseScroll);if(action)action.kind==='zoom'?zoomCamera(action.factor):navigate(action.kind,action.dx,action.dy);};canvas.addEventListener('wheel',wheel,{capture:true,passive:false});
  let gestureScale=1;const gesture=(event:Event)=>{event.preventDefault();const {scale,rotation}=event as Event&{scale:number;rotation?:number};if(event.type==='gesturestart'||event.type==='gestureend'){gestureScale=1;if(!fingers.size)twist.start();return;}
    // Fingers on the screen are followed above; this is the trackpad in Safari.
    if(!fingers.size&&!drag&&!directDrag?.moved)turnView(twist.turn(rotation??0));if(scale>0&&Number.isFinite(scale)){if(!drag&&!directDrag?.moved)zoomCamera(scale/gestureScale);gestureScale=scale;}};for(const name of ['gesturestart','gesturechange','gestureend'])canvas.addEventListener(name,gesture,{passive:false});
  /** Over the view's own small controls (the selection's bar, a tool's arrow, a note) the camera still answers; lists and dialogs scroll. */
  const overlaid=(element:Element)=>{
    if(!container.contains(element))return false;
    for(let at:Element|null=element;at&&at!==container;at=at.parentElement)if(at.getAttribute('role')==='dialog'||at.scrollHeight>at.clientHeight+1&&/auto|scroll/.test(getComputedStyle(at).overflowY))return false;
    return true;
  };
  const nativeGesture=(event:Event)=>{const data=(event as CustomEvent).detail;if(!data||!Number.isFinite(data.x)||!Number.isFinite(data.y))return;let hit:Element|null=document.elementFromPoint(data.x,data.y);while(hit?.shadowRoot)hit=hit.shadowRoot.elementFromPoint(data.x,data.y);if(!hit||hit!==canvas&&!overlaid(hit))return;data.handled=true;if(drag||directDrag?.moved||cameraDrag)return;if(data.kind==='zoom')zoomCamera(data.factor);else if(data.kind==='turn'){if(Number.isFinite(data.degrees))turnView(data.degrees);}else if(data.kind==='wheel'){const action=cameraWheelAction(data,navigationPreset,canvas.clientHeight,cameraGestures,reverseScroll);if(action)action.kind==='zoom'?zoomCamera(action.factor):navigate(action.kind,action.dx,action.dy);}};window.addEventListener('brickwright-camera-input',nativeGesture);
  const cameraKey=(event:KeyboardEvent)=>{if(partPick){if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();endPartPick();return;}if(partPick.options.key?.(event)){event.preventDefault();event.stopImmediatePropagation();return;}}if(event.key==='Escape'&&facePick){event.preventDefault();event.stopImmediatePropagation();endFacePick();return;}if(event.key==='Escape'&&pointPick){event.preventDefault();event.stopImmediatePropagation();cancelPointPick();return;}if(event.code==='Space'){spaceHeld=true;event.preventDefault();}};canvas.addEventListener('keydown',cameraKey);
  const resetCameraKeys=()=>{endGrab();cancelPointPick();if(surfacePlacement.active)endPlacement();endBox();spaceHeld=false;shiftHeld=false;if(cameraDrag){gizmo.enabled=cameraDrag.gizmoEnabled;cameraDrag=undefined;orbit.enabled=true;}};window.addEventListener('blur',resetCameraKeys);
  let firstTouch:PointerEvent|undefined,handingOver=false;
  function handOver(e:PointerEvent){
    handingOver=true;
    try{canvas.dispatchEvent(new PointerEvent('pointerdown',{pointerId:e.pointerId,pointerType:e.pointerType,isPrimary:e.isPrimary,button:0,buttons:1,clientX:e.clientX,clientY:e.clientY,screenX:e.screenX,screenY:e.screenY,bubbles:true,cancelable:true}));}finally{handingOver=false;}
  }
  const onDown = (e: PointerEvent) => {if(handingOver)return;shiftHeld=e.shiftKey;canvas.dataset.fine=String(gizmo.isFine());
    canvas.focus({ preventScroll: true });
    const cameraAction=e.pointerType==='touch'?undefined:cameraPointerAction(e.button,e.shiftKey,e.altKey,e.ctrlKey,spaceHeld,navigationPreset,cameraGestures);if(cameraAction&&!drag&&!directDrag){cameraDrag={id:e.pointerId,x:e.clientX,y:e.clientY,kind:cameraAction,gizmoEnabled:gizmo.enabled};orbit.enabled=false;gizmo.enabled=false;canvas.setPointerCapture(e.pointerId);e.preventDefault();e.stopImmediatePropagation();return;}
    if(pointPick&&e.button===0){
      pointerRay(e);scene.updateMatrixWorld(true);
      const hit=pointPick.draftPlane==='XY'?undefined:ray.intersectObjects([...meshes.values()],false)[0];
      const wpNormal=new THREE.Vector3(0,0,1).applyQuaternion(workplane.quaternion).normalize();
      const wpPlane=new THREE.Plane().setFromNormalAndCoplanarPoint(wpNormal,workplane.position);
      const ground=!hit&&(pointPick.draftPlane||pointPick.onGuide)?ray.ray.intersectPlane(pointPick.onGuide?wpPlane:new THREE.Plane(new THREE.Vector3(0,0,1),0),new THREE.Vector3()):null;
      if(hit||ground){
        const previous=pointPick;pointPick=undefined;if(cameraDrag)cameraDrag.gizmoEnabled=previous.gizmo;else gizmo.enabled=previous.gizmo;canvas.style.cursor=previous.cursor;
        if(previous.onGuide){
          const rawPoint=(hit?hit.point:ground!).toArray() as Vec3;
          const normalVec=hit?hit.face!.normal.clone().transformDirection(hit.object.matrixWorld).normalize():wpNormal.clone();
          const normal=normalVec.toArray() as Vec3;
          const bodyId=hit?[...meshes].find(([,mesh])=>mesh===hit.object)?.[0]:undefined;
          const bodyName=bodyId?session.state.document.nodes[bodyId]?.name??bodyId:undefined;
          let boundary:{points:Vec3[];edges:[Vec3,Vec3][]}|undefined;
          let edge:FaceEdgeHit|undefined;
          if(hit){
            const tris=extractCoplanarTriangles(hit.object as THREE.Mesh,normalVec,hit.point);
            if(tris.length){
              const frame=placementFrame(normal);
              const plane:MoveSnapPlane={x:frame.x.toArray() as Vec3,y:frame.y.toArray() as Vec3,z:frame.z.toArray() as Vec3,distance:frame.z.dot(hit.point)};
              boundary=coplanarFaceBoundary(tris,plane);
              edge=nearestFaceEdge(rawPoint,boundary.edges,normal);
            }
          }
          const camDist=Math.max(1e-3,new THREE.Vector3(...rawPoint).distanceTo(camera.position));
          const snapped=snap3DPickPoint(rawPoint,ray.ray.origin.toArray() as Vec3,ray.ray.direction.toArray() as Vec3,{
            guides:guidesVisible?constructionGuides:[],
            facePoints:boundary?.points,
            faceEdges:boundary?.edges,
            toleranceMm:(e.altKey?0:12)*worldPerPixel(camDist),
          });
          canvas.dataset.guideSnap=snapped.kind;
          previous.onGuide({point:snapped.point,normal,bodyId,bodyName,snapKind:snapped.kind,snapLabel:snapped.label,edge});
        }else if(hit){const bodyId=[...meshes].find(([,mesh])=>mesh===hit.object)?.[0];previous.done(bodyId?{bodyId,point:hit.point.toArray() as Vec3,normal:hit.face!.normal.clone().transformDirection(hit.object.matrixWorld).toArray() as Vec3}:null);}
        else if(ground){const point=ground.toArray().map(v=>gridStep>0?Math.round(v/gridStep)*gridStep:v) as Vec3;previous.done({bodyId:'',point,normal:[0,0,1]});}
        scheduleDraw();
      }
      e.preventDefault();e.stopImmediatePropagation();return;
    }
    if(simulating){if(grabEnabled&&simulationDrag&&e.button===0){if(grab){endGrab();return;}pointerRay(e);scene.updateMatrixWorld(true);const hit=ray.intersectObjects([...meshes.values(),...previewBalls.values()],false)[0];if(hit){const bodyId=hit.object.userData.id as string;if(session.state.document.nodes[bodyId]?.physics?.motion==='static')return;const point=hit.point.toArray() as Vec3;grab={pointerId:e.pointerId,bodyId,point,target:point,plane:new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()),hit.point),orbit:orbit.enabled};orbit.enabled=false;canvas.setPointerCapture(e.pointerId);simulationDrag({bodyId,point,target:point});e.preventDefault();e.stopImmediatePropagation();}}return;}
    if (e.pointerType === 'touch') { touches.down({ id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp }); if (touches.count > 1) suppressTap = true; }
    if (!down || e.pointerType !== 'touch') { down = { x: e.clientX, y: e.clientY, t: e.timeStamp, pointerId: e.pointerId, ...(selected.length===1?{alone:selected[0]}:{}) }; if (e.pointerType !== 'touch') suppressTap = false; }
    if(facePick||partPick)return;
    if(surfacePlacement.active){surfacePlacement.move(e);draw();return;}
    if (gizmo.axis) suppressTap = true;
    if(touches.count>1){
      // The first finger had taken hold of a body (or drew a box): now both belong to the camera, which has not heard of it yet.
      const held=directDrag||boxSelect?firstTouch:undefined;endBox();if(directDrag){const before=directDrag.selection;cancelTransform();if(before.join()!==selected.join())session.select(before.filter(id=>session.state.document.nodes[id]));}if(held)handOver(held);return;
    }
    if(e.pointerType==='touch')firstTouch=e;
    if(activeMode==='select'&&e.button===0){
      const canMarquee=!gizmo.axis&&(e.pointerType!=='touch'||multiSelect);
      const canDirect=!multiSelect&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey;
      if(canMarquee||canDirect){
        pointerRay(e);
        const hits=raycastMeshes(meshes.values());
        if(canMarquee&&!hits.length){boxSelect={pointerId:e.pointerId,x:e.clientX,y:e.clientY,additive:multiSelect||e.shiftKey,base:[...selected],moved:false,gizmoEnabled:gizmo.enabled};orbit.enabled=false;gizmo.enabled=false;canvas.setPointerCapture(e.pointerId);e.preventDefault();e.stopImmediatePropagation();return;}
        const hit=canDirect?hits[0]:undefined;const id=hit?.object.userData.id as string|undefined;
        // The view may still show the model from before an edit that could not be built: nothing to drag there.
        if(id&&session.state.document.nodes[id]){cachedContainerRect=container.getBoundingClientRect();const selection=[...selected];if(!selected.includes(id))session.select([id]);const view=camera.getWorldDirection(new THREE.Vector3()),normal=Math.abs(view.z)<.25?(Math.abs(view.x)>Math.abs(view.y)?new THREE.Vector3(1,0,0):new THREE.Vector3(0,1,0)):new THREE.Vector3(0,0,1);const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,hit!.point);const start=ray.ray.intersectPlane(plane,new THREE.Vector3());if(start){directDrag={selection,pointerId:e.pointerId,startX:e.clientX,startY:e.clientY,orbitEnabled:orbit.enabled,start:start.clone(),plane,transforms:new Map(selected.filter(id=>session.state.document.roots.includes(id)).map(id=>[id,structuredClone(session.state.document.nodes[id].transform)])),offset:[0,0,0],base:(()=>{const box=new THREE.Box3();for(const key of selected){const m=meshes.get(key);if(m)box.union(meshBounds.read(m));}const bottom=new THREE.Plane(new THREE.Vector3(0,0,1),-box.min.z),p=ray.ray.intersectPlane(bottom,new THREE.Vector3())??box.getCenter(new THREE.Vector3());return [p.x,p.y,box.min.z] as Vec3;})(),moved:false,precision:precisionTracker([0,0,0]),usedFine:gizmo.isFine(),virtual:{x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY}};orbit.enabled=false;orbit.enableRotate=false;attachDirectDragListeners();try{canvas.setPointerCapture(e.pointerId);}catch{}if(surfaceSnapEnabled)moveSurface.begin([...directDrag.transforms.keys()],true);e.preventDefault();e.stopPropagation();return;}}
      }
    }
  };
  const onMove = (e: PointerEvent) => {
    // Shift pressed during a drag (the documented way: start dragging, then hold Shift) switches
    // to fine precision; pointerdown alone saw only the state at the press.
    if((e.buttons&1)&&e.shiftKey!==shiftHeld){shiftHeld=e.shiftKey;canvas.dataset.fine=String(gizmo.isFine());}
    if(grab?.pointerId===e.pointerId){pointerRay(e);const point=ray.ray.intersectPlane(grab.plane,new THREE.Vector3());if(point){grab.target=point.toArray() as Vec3;if(grab.pending===undefined)grab.pending=requestAnimationFrame(()=>{if(grab){grab.pending=undefined;simulationDrag?.({bodyId:grab.bodyId,point:grab.point,target:grab.target});}});}e.preventDefault();e.stopImmediatePropagation();return;}if(boxSelect?.pointerId===e.pointerId){const rect=canvas.getBoundingClientRect(),x=Math.min(boxSelect.x,e.clientX)-rect.left,y=Math.min(boxSelect.y,e.clientY)-rect.top,w=Math.abs(e.clientX-boxSelect.x),h=Math.abs(e.clientY-boxSelect.y);boxSelect.moved||=Math.hypot(w,h)>TOUCH_SLOP_PX;marquee.hidden=!boxSelect.moved;Object.assign(marquee.style,{left:`${x}px`,top:`${y}px`,width:`${w}px`,height:`${h}px`});e.preventDefault();e.stopImmediatePropagation();return;}if(cameraDrag?.id===e.pointerId){navigate(cameraDrag.kind,e.clientX-cameraDrag.x,e.clientY-cameraDrag.y);cameraDrag.x=e.clientX;cameraDrag.y=e.clientY;e.preventDefault();e.stopImmediatePropagation();return;}shiftHeld=e.shiftKey;canvas.dataset.fine=String(gizmo.isFine());
    if(surfacePlacement.active){surfacePlacement.move(e);scheduleDraw();}
    if (e.pointerType === 'touch') touches.move({ id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp });
    if(directDrag?.pointerId===e.pointerId){e.preventDefault();e.stopImmediatePropagation();pendingMove=e;scheduleDraw();}
  };
  function processDirectMove(e:PointerEvent){
    if(!directDrag||directDrag.pointerId!==e.pointerId)return;
    const slop=e.pointerType==='mouse'?4:TOUCH_SLOP_PX;
    if(!directDrag.moved&&Math.hypot(e.clientX-directDrag.startX,e.clientY-directDrag.startY)<=slop)return;
    // Following surfaces places the body under the pointer, so fine precision moves a virtual
    // pointer a tenth as far as the real one (travel integrates, so switching does not jump).
    const v=directDrag.virtual,k=gizmo.isFine()?.1:1;v.x+=(e.clientX-v.lastX)*k;v.y+=(e.clientY-v.lastY)*k;v.lastX=e.clientX;v.lastY=e.clientY;
    if(surfaceSnapEnabled&&!e.altKey){if(!moveSurface.active)moveSurface.begin([...directDrag.transforms.keys()],true);const pose=moveSurface.move({clientX:v.x,clientY:v.y,shiftKey:e.shiftKey,altKey:e.altKey});if(pose){const point=snapMoveOnPlane(directDrag,pose.point,directDrag.base,pose.normal,pose.bodyId,[...directDrag.transforms.keys()],e,false);const next=surfaceMove([...directDrag.transforms].map(([id,transform])=>({id,transform})),directDrag.base,point,pose.normal);directDrag.updates=next.updates;directDrag.previewDelta=next.delta.clone();directDrag.moved=true;for(const id of directDrag.transforms.keys()){const mesh=meshes.get(id);if(mesh){mesh.matrixAutoUpdate=false;mesh.matrix.copy(next.delta);mesh.matrixWorldNeedsUpdate=true;}}return;}}
    moveSurface.end();directDrag.updates=undefined;
    pointerRay(e);const point=ray.ray.intersectPlane(directDrag.plane,new THREE.Vector3());if(!point)return;
    const d=point.sub(directDrag.start);directDrag.usedFine||=gizmo.isFine();const filtered=directDrag.precision.sample([d.x,d.y,d.z],gizmo.isFine());directDrag.offset=snapDelta(filtered,(gridStep||.01)/(directDrag.usedFine?10:1));{const [dx,dy]=snapMove(directDrag,directDrag.offset[0],directDrag.offset[1],directDrag.base[2]+directDrag.offset[2]+.05,[...directDrag.transforms.keys()],e,e.altKey);directDrag.offset=[dx,dy,directDrag.offset[2]];}directDrag.previewDelta=new THREE.Matrix4().makeTranslation(...directDrag.offset);directDrag.moved=true;
    for(const id of directDrag.transforms.keys()){const mesh=meshes.get(id);if(mesh){mesh.matrixAutoUpdate=false;mesh.matrix.makeTranslation(...directDrag.offset);mesh.matrixWorldNeedsUpdate=true;}}
  }
  const onUp = (e: PointerEvent) => {
    if(grab?.pointerId===e.pointerId){endGrab();e.preventDefault();e.stopImmediatePropagation();return;}
    if(boxSelect?.pointerId===e.pointerId){
      const action=boxSelect,rect=canvas.getBoundingClientRect();
      const rectangle=selectionRectangle(action.x-rect.left,action.y-rect.top,e.clientX-rect.left,e.clientY-rect.top);
      const captured:string[]=[];
      camera.updateMatrixWorld();
      if(action.moved)for(const [id,mesh] of meshes){
        const box=meshBounds.read(mesh),points:THREE.Vector4[]=[];
        for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
          points.push(new THREE.Vector4(x,y,z,1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix));
        }
        if(projectedBoxIntersects(points,rectangle,rect))captured.push(id);
      }
      endBox();session.select(action.additive?[...new Set([...action.base,...captured])]:captured);
      e.preventDefault();e.stopImmediatePropagation();return;
    }
    if(cameraDrag?.id===e.pointerId){gizmo.enabled=cameraDrag.gizmoEnabled;cameraDrag=undefined;orbit.enabled=true;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);e.preventDefault();e.stopImmediatePropagation();return;}
    if(directDrag?.pointerId===e.pointerId){flushDraw();const action=directDrag;directDrag=null;detachDirectDragListeners();moveSurface.end();moveSnapper.end();clearMoveSnap();if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);orbit.enabled=action.orbitEnabled;orbit.enableRotate=true;if(action.moved){down=null;touches.reset();suppressTap=false;e.preventDefault();e.stopImmediatePropagation();if(action.updates)resizeFrame=undefined;else if(resizeFrame)resizeFrame={...resizeFrame,center:[resizeFrame.center[0]+action.offset[0],resizeFrame.center[1]+action.offset[1],resizeFrame.center[2]+action.offset[2]]};try{session.transform(action.updates??[...action.transforms].map(([id,transform])=>({id,transform:{...transform,position:transform.position.map((v,i)=>v+action.offset[i]) as Vec3}})));}catch(error){for(const id of action.transforms.keys()){const mesh=meshes.get(id);if(mesh){mesh.matrix.identity();mesh.matrixWorldNeedsUpdate=true;}}onError(error);draw();}return;}}
    const gesture = e.pointerType === 'touch' ? touches.up({ id: e.pointerId, t: e.timeStamp, x: e.clientX, y: e.clientY }) : null;
    if(surfacePlacement.active){const allowed=!suppressTap&&e.button===0;down=null;if(!touches.count)suppressTap=false;if(allowed)placementCommit?.(e);return;}
    const start = down; if (!start || start.pointerId !== e.pointerId) { if (!touches.count) { down = null; suppressTap = false; } return; }
    down = null;
    const allow = !suppressTap && !drag && Math.hypot(e.clientX - start.x, e.clientY - start.y) <= TOUCH_SLOP_PX;
    if (!touches.count) suppressTap = false;
    if (!allow) return;
    if(facePick){tapFace(e);return;}
    if(partPick){tapPart(e,gesture?.type==='end'&&gesture.was==='longPress');return;}
    const rect = canvas.getBoundingClientRect(); pointer.set((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1); ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObjects([...meshes.values()], false)[0]; const id = hit?.object.userData.id as string | undefined;
    const multi = multiSelect || e.shiftKey || e.ctrlKey || e.metaKey || (gesture?.type === 'end' && gesture.was === 'longPress');
    // A tap on the body that was already selected alone goes one step deeper: to its edge or face there.
    if(id&&!multi&&activeMode==='select'&&start.alone===id&&partTap?.(id,{x:e.clientX,y:e.clientY,pointer:e.pointerType}))return;
    session.select(id ? (multi ? (selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id]) : [id]) : []);
  };
  function edgeRay(x:number,y:number){const rect=canvas.getBoundingClientRect();pointer.set(x/rect.width*2-1,-y/rect.height*2+1);ray.setFromCamera(pointer,camera);return ray.ray;}
  /** World size of one CSS pixel at `distance` along the view (the slack follows zoom). */
  function worldPerPixel(distance:number){const height=Math.max(1,canvas.getBoundingClientRect().height);return camera instanceof THREE.OrthographicCamera?(camera.top-camera.bottom)/camera.zoom/height:2*Math.tan((camera as THREE.PerspectiveCamera).fov*RAD/2)*distance/height;}
  /**
   * Whether a point on an edge is seen: the ray from the camera through it meets no rendered
   * surface clearly in front of it. Edges lie on the surface, so the slack is small: 3 px at that
   * depth (the display mesh and the exact edge differ by the chord tolerance) plus 0.05 mm.
   */
  function edgePointVisible(point:THREE.Vector3){
   const ndc=point.clone().project(camera);
   pointer.set(ndc.x,ndc.y);ray.setFromCamera(pointer,camera);
   const distance=point.clone().sub(ray.ray.origin).dot(ray.ray.direction);
   return !coveredBefore(distance-(3*worldPerPixel(Math.max(distance,1e-6))+.05),[...meshes.values()]);
  }
  /** Whether the current ray meets one of the meshes nearer than `distance`. Bodies further away are not looked at. */
  function coveredBefore(distance:number,bodies:THREE.Object3D[]){
   if(!(distance>0))return false;
   const far=ray.far;ray.far=distance;try{return bodies.some(body=>ray.intersectObject(body,false).length>0);}finally{ray.far=far;}
  }
  const projected=new THREE.Vector3();
  const projectPoint=(point:readonly number[]):readonly [number,number]|undefined=>{const p=projected.set(point[0],point[1],point[2]).project(camera),size=viewSize();return p.z<-1||p.z>1?undefined:[(p.x+1)/2*size.width,(1-p.y)/2*size.height];};
  /** The points of a plane in the view, for drawing many of them: the camera is read once. `key` is the same while nothing moved. */
  function planeProjector(origin:Vec3,u:Vec3,v:Vec3){
    const m=new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).elements,{width,height}=viewSize();
    const row=(d:readonly number[],w:number)=>[0,1,2,3].map(i=>m[i]*d[0]+m[i+4]*d[1]+m[i+8]*d[2]+w*m[i+12]),[ox,oy,oz,ow]=row(origin,1),[ux,uy,uz,uw]=row(u,0),[vx,vy,vz,vw]=row(v,0);
    return {key:[ox,oy,oz,ow,ux,uy,uz,uw,vx,vy,vz,vw,width,height].join(),at(x:number,y:number):readonly [number,number]|undefined{
      const w=ow+x*uw+y*vw,z=(oz+x*uz+y*vz)/w;return z>=-1&&z<=1?[((ox+x*ux+y*vx)/w+1)/2*width,(1-(oy+x*uy+y*vy)/w)/2*height]:undefined;
    }};
  }
  function tapFace(e:PointerEvent){
    const pick=facePick;if(!pick)return;
    const rect=canvas.getBoundingClientRect();camera.updateMatrixWorld();
    const r=edgeRay(e.clientX-rect.left,e.clientY-rect.top),hit=faceAt(pick.bodies,r.origin.toArray(),r.direction.toArray());
    if(hit)pick.pick(hit);
  }
  /** What a tap at a client position means for the body whose edges and faces are offered. */
  function hitPart(tap:PartTap){
    const pick=partPick!,rect=canvas.getBoundingClientRect(),x=tap.x-rect.left,y=tap.y-rect.top;
    scene.updateMatrixWorld(true);camera.updateMatrixWorld();
    const r=edgeRay(x,y),origin=r.origin.clone(),direction=r.direction.clone();
    const face=faceAt(pick.bodies,origin.toArray(),direction.toArray());
    const front=ray.intersectObjects([...meshes.values()],false)[0],other=front&&front.object.userData.id!==pick.options.body?front:undefined;
    if(pick.edges){
      const finger=tap.pointer==='touch'||tap.pointer==='pen',wide=finger?EDGE_PICK_TOUCH_PX:EDGE_PICK_MOUSE_PX;
      // On a face that can be chosen too, the edge must be meant: a narrower band around it.
      // A round or bevel is narrow and opens its own tool: there only a tap right on an edge means the edge.
      const radius=face&&pick.faces?face.face<0||pick.options.made?.has(face.face)?PART_EDGE_ON_FACE_PX.made:finger?PART_EDGE_ON_FACE_PX.touch:PART_EDGE_ON_FACE_PX.mouse:wide;
      const projected=pick.edges.project(camera,rect.width,rect.height,origin,direction);
      const edge=pickVisibleEdgeAt(projected,x,y,radius,(i,segment,t)=>partPointVisible(pick.edges!.pointOn(i,segment,worldParameter(projected[i],segment,t))));
      if(edge>=0)return {edge};
    }
    if(other&&(!face||other.distance<face.distance-1e-3))return {other:other.object.userData.id as string};
    if(face)return {face:face.face,point:face.point as Vec3};
    if(front)return {face:-1,point:front.point.toArray() as Vec3};
    return {};
  }
  function tapPart(e:PointerEvent,long=false){const at={x:e.clientX,y:e.clientY,pointer:e.pointerType};if(long&&partPick?.options.hold?.(at))return;partPick?.options.tap(hitPart(at));}
  /** Everything at a client position: edges that can be seen, nearest first, then the faces along the view ray. */
  function partsUnder(tap:PartTap):PartHit[]{
    const pick=partPick;if(!pick)return [];
    const rect=canvas.getBoundingClientRect(),x=tap.x-rect.left,y=tap.y-rect.top;scene.updateMatrixWorld(true);camera.updateMatrixWorld();
    const r=edgeRay(x,y),origin=r.origin.clone(),direction=r.direction.clone(),projected=pick.edges?.project(camera,rect.width,rect.height,origin,direction);
    const edges=projected?visibleEdgesAt(projected,x,y,tap.pointer==='mouse'?EDGE_PICK_MOUSE_PX:EDGE_PICK_TOUCH_PX,(i,segment,t)=>partPointVisible(pick.edges!.pointOn(i,segment,worldParameter(projected[i],segment,t)))):[];
    return [...edges.map(edge=>({edge})),...(pick.faces?facesAlong(pick.bodies,origin.toArray(),direction.toArray()).map(({face,point})=>({face,point:point as Vec3})):[])];
  }
  /** As edgePointVisible, against the surface the edges were listed on: the shown body may be a result made from it. */
  function partPointVisible(point:THREE.Vector3){
    const pick=partPick;if(!pick?.bodies.length)return edgePointVisible(point);
    const ndc=point.clone().project(camera);pointer.set(ndc.x,ndc.y);ray.setFromCamera(pointer,camera);
    const distance=point.clone().sub(ray.ray.origin).dot(ray.ray.direction),slack=3*worldPerPixel(Math.max(distance,1e-6))+.05;
    const own=faceAt(pick.bodies,ray.ray.origin.toArray(),ray.ray.direction.toArray());
    return (!own||own.distance>=distance-slack)&&!coveredBefore(distance-slack,[...meshes.values()].filter(mesh=>mesh.userData.id!==pick.options.body));
  }
  function publishPartTargets(){
    const pick=partPick;if(!pick)return;
    if(pick.faces)publishFaceTargets(pick.bodies);
    const targets=pick.edges&&edgeTargets(pick.edges,new Set(pick.picked.edges),partPointVisible),marks=pick.numbers?.marks??[];let next=0;
    // In small steps, so that the view can be moved again at any time; the next drawn frame starts this over.
    const work=()=>{
      if(partPick!==pick)return;
      const until=performance.now()+6;camera.updateMatrixWorld();
      do{
        if(next<marks.length){const mark=marks[next++];mark.seen=partPointVisible(new THREE.Vector3(...mark.at));if(next===marks.length)pick.numbers!.place(projectPoint);}
        else if(!targets||targets.next().done)return;
      }while(performance.now()<until);
      partTargetsTimer=setTimeout(work,0);
    };
    work();
  }
  function publishFaceTargets(given?:ReturnType<typeof prepareFaces>){
    // A point on each named face that a tap there would pick (CSS px from the canvas's top left), for
    // tests and assistive tools; faces hidden from this view are left out.
    const bodies=given??facePick?.bodies;if(!bodies)return;
    const rect=canvas.getBoundingClientRect();camera.updateMatrixWorld();
    const point=new THREE.Vector3(),orthographic=camera instanceof THREE.OrthographicCamera,look=camera.getWorldDirection(new THREE.Vector3()),eye=camera.position.clone();
    const targets=faceTargets(bodies,p=>{point.set(p[0],p[1],p[2]);if(orthographic)return {origin:point.clone().addScaledVector(look,-1e5).toArray(),direction:look.toArray()};const d=point.clone().sub(eye).normalize();return {origin:eye.toArray(),direction:d.toArray()};},
      p=>{point.set(p[0],p[1],p[2]).project(camera);if(point.z<-1||point.z>1)return undefined;const x=(point.x+1)/2*rect.width,y=(1-point.y)/2*rect.height;return x>=0&&y>=0&&x<=rect.width&&y<=rect.height?[x,y]:undefined;});
    const value=JSON.stringify(targets);if(canvas.dataset.facePickTargets!==value)canvas.dataset.facePickTargets=value;
  }
  function* edgeTargets(overlay:EdgeOverlay,picked:ReadonlySet<number>,seen:(point:THREE.Vector3)=>boolean):Generator<undefined,void>{
    // Where each pickable edge's midpoint is on the screen (CSS px from the canvas's top left), for
    // tests and assistive tools; hidden edges are listed too, with visible false at their midpoint.
    const rect=canvas.getBoundingClientRect();camera.updateMatrixWorld();
    const projected=overlay.project(camera,rect.width,rect.height,camera.position.clone(),camera.getWorldDirection(new THREE.Vector3()));
    const targets:{index:number;x:number;y:number;picked:boolean;visible:boolean}[]=[];
    for(const [index,edge] of projected.entries()){
      if(!edge.pickable||!edge.xy.length)continue;
      const lengths=edge.xy.slice(1).map((p,i)=>Math.hypot(p[0]-edge.xy[i][0],p[1]-edge.xy[i][1])),total=lengths.reduce((a,b)=>a+b,0);
      let rest=total/2,i=0;while(i<lengths.length-1&&rest>lengths[i]){rest-=lengths[i];i++;}
      const t=lengths[i]?rest/lengths[i]:0,a=edge.xy[i],b=edge.xy[Math.min(i+1,edge.xy.length-1)];
      const visible=seen(overlay.pointOn(index,i,worldParameter(edge,i,t)));
      targets.push({index,x:Math.round(a[0]+(b[0]-a[0])*t),y:Math.round(a[1]+(b[1]-a[1])*t),picked:picked.has(index),visible});yield;
    }
    const value=JSON.stringify(targets);if(canvas.dataset.edgePickTargets!==value)canvas.dataset.edgePickTargets=value;
  }
  const onCancel = () => {if(surfacePlacement.active)endPlacement();resetCameraKeys(); down = null; suppressTap = false; touches.reset(); cancelTransform(); };
  const releaseShift=(e:KeyboardEvent)=>{if(e.code==='Space')spaceHeld=false;if(e.key==='Shift'){shiftHeld=false;canvas.dataset.fine=String(fineEnabled);}};window.addEventListener('keyup',releaseShift);
  canvas.addEventListener('pointerdown', onDown,true); canvas.addEventListener('pointermove', onMove,true); canvas.addEventListener('pointerup', onUp,true); canvas.addEventListener('pointercancel', onCancel);
  // Colours and finishes of single faces.
  const faceLooksView=createFaceLooksView(renderer,()=>session.state.document,()=>{syncFaceLooks();draw();});
  function syncFaceLooks(){for(const [id,mesh] of meshes){const shown=meshCache.get(id);if(shown&&!shown.hasAppearance&&!shown.hole&&!shown.sheet)faceLooksView.sync(id,mesh,shown);}canvas.dataset.faceLooks=String(faceLooksView.count(meshes.values()));applyStyle();}
  function applyOutlineStyle(selectedIds: ReadonlySet<string>) {
    const wire = displayStyle === 'lines';
    const body = wire ? wireColours.body : BODY_EDGE_COLOUR;
    const highlight = wire ? wireColours.selected : SELECTED_EDGE_COLOUR;
    for (const [id, outline] of outlines) {
      const material = outline.material as THREE.LineBasicMaterial;
      material.visible = displayStyle !== 'smooth';
      material.opacity = wire ? 1 : 0.8;
      material.color.set(selectedIds.has(id) ? highlight : body);
      for (const seam of outline.children) {
        ((seam as THREE.LineSegments).material as THREE.LineBasicMaterial).color.set(body);
      }
    }
  }
  function setSelection(ids: readonly string[]) {
    selected = [...ids];
    const selectedIds=new Set(selected);
    for (const [id, mesh] of meshes) {
      const chosen = selectedIds.has(id);
      mesh.material.emissive.set(chosen ? '#433317' : '#000000');
      mesh.material.emissiveIntensity = chosen ? 0.8 : 0;
      faceLooksView.follow(mesh);
    }
    applyOutlineStyle(selectedIds);
    for(const helper of selectionBoxes.values())helper.dispose();selectionBoxes.clear();
    const containsSelected=(id:string,seen=new Set<string>()):boolean=>{if(selectedIds.has(id))return true;if(seen.has(id))return false;seen.add(id);const node=session.state.document.nodes[id];return constructionInputs(node).some(child=>containsSelected(child,seen));};
    for(const [id,mesh] of meshes)if(containsSelected(id)){const helper=createBoundsBox(0x5de2ff,100);helper.sync(meshBounds.read(mesh,scratchBox));helper.line.visible=!partPick;scene.add(helper.line);selectionBoxes.set(id,helper);}
    canvas.dataset.selected=String(ids.length);refreshBroken();placeGizmo(); draw();
  }
  // Bodies with a broken requirement (requirements-panel.ts): a red box, kept over rebuilds.
  function refreshBroken(){
    for(const helper of brokenBoxes.values())helper.dispose();brokenBoxes.clear();
    for(const id of broken){const mesh=meshes.get(id);if(!mesh)continue;const helper=createBoundsBox(0xff4d4d,101);helper.sync(meshBounds.read(mesh,scratchBox));scene.add(helper.line);brokenBoxes.set(id,helper);}
    canvas.dataset.requirementBroken=broken.filter(id=>brokenBoxes.has(id)).join(' ');
  }
  interface MeshCacheEntry {color:string;hole:boolean;sheet:boolean;unfinished:boolean;openEdgesKey:string;seams?:readonly (readonly number[])[];positions:Float32Array;indices:Uint32Array;hasAppearance:boolean;finish:Finish;shapeKey:string;transform?:Transform}
  const meshCache=new Map<string,MeshCacheEntry>();
  const sameArray=(a:Float32Array|Uint32Array,b:Float32Array|Uint32Array)=>{if(a===b)return true;if(a.length!==b.length)return false;for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false;return true;};
  const sameTransformVec=(a?:Transform,b?:Transform)=>!!a&&!!b&&a.position[0]===b.position[0]&&a.position[1]===b.position[1]&&a.position[2]===b.position[2]&&a.rotation[0]===b.rotation[0]&&a.rotation[1]===b.rotation[1]&&a.rotation[2]===b.rotation[2]&&a.scale[0]===b.scale[0]&&a.scale[1]===b.scale[1]&&a.scale[2]===b.scale[2];
  const clear = () => { for (const mesh of meshes.values()) { faceLooksView.drop(mesh); scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); } for (const outline of outlines.values()) for (const line of linesOf(outline)) { line.geometry.dispose(); (line.material as THREE.Material).dispose(); } meshes.clear(); outlines.clear(); meshCache.clear(); };
  // Assembly presentation (exploded views, joint poses): world motions of displayed meshes only.
  let presentation:ReadonlyMap<string,readonly number[]>|null=null;
  function applyPresentation(){
    if(simulating)return;
    for(const [id,mesh] of meshes){
      const m=presentation?.get(id);
      if(m)mesh.matrix.set(m[0],m[1],m[2],m[3],m[4],m[5],m[6],m[7],m[8],m[9],m[10],m[11],0,0,0,1);else mesh.matrix.identity();
      mesh.matrixWorldNeedsUpdate=true;
    }
    canvas.dataset.presented=String(presentation?.size??0);
  }
  let sectionSpec: SectionPlaneSpec | null = null;
  let sectionPlane: THREE.Plane | null = null;
  const sectionHelper = new THREE.Group();
  sectionHelper.visible = false;
  const sectionQuadGeo = new THREE.PlaneGeometry(1, 1);
  const sectionQuadMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false });
  const sectionQuad = new THREE.Mesh(sectionQuadGeo, sectionQuadMat);
  sectionQuad.raycast = () => {};
  const sectionBorderGeo = new THREE.EdgesGeometry(sectionQuadGeo);
  const sectionBorderMat = new THREE.LineBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.7 });
  const sectionBorder = new THREE.LineSegments(sectionBorderGeo, sectionBorderMat);
  sectionBorder.raycast = () => {};
  sectionHelper.add(sectionQuad, sectionBorder);
  scene.add(sectionHelper);
  function currentModelBounds(): { min: Vec3; max: Vec3 } | null {
    const box = new THREE.Box3();
    for (const mesh of meshes.values()) box.union(meshBounds.read(mesh));
    if (box.isEmpty()) return null;
    return { min: [box.min.x, box.min.y, box.min.z], max: [box.max.x, box.max.y, box.max.z] };
  }
  function applySectionToMeshes() {
    const planes = sectionPlane ? [sectionPlane] : [];
    for (const mesh of meshes.values()) {
      mesh.material.clippingPlanes = planes;
      mesh.material.side = sectionPlane || mesh.userData.sheet ? THREE.DoubleSide : THREE.FrontSide;
      mesh.material.needsUpdate = true; faceLooksView.follow(mesh);
    }
    for (const outline of outlines.values()) {
      for (const line of linesOf(outline)) (line.material as THREE.Material).clippingPlanes = planes;
    }
  }
  function updateSectionHelper() {
    if (!sectionSpec || sectionSpec.showPlane === false || !sectionPlane) { sectionHelper.visible = false; return; }
    const b = currentModelBounds() ?? { min: [-40, -40, 0] as Vec3, max: [40, 40, 40] as Vec3 };
    const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2, cz = (b.min[2] + b.max[2]) / 2;
    const span = Math.max(40, Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) * 1.15);
    const n = new THREE.Vector3(...sectionSpec.normal).normalize();
    const center = new THREE.Vector3(cx, cy, cz);
    const dist = n.dot(center) - sectionSpec.offset;
    sectionHelper.position.copy(center).addScaledVector(n, -dist);
    sectionHelper.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    sectionHelper.scale.set(span, span, 1);
    sectionHelper.visible = true;
  }
  function setSectionPlane(spec: SectionPlaneSpec | null) {
    sectionSpec = spec ? { normal: [...spec.normal] as Vec3, offset: spec.offset, showPlane: spec.showPlane } : null;
    if (sectionSpec) {
      const n = new THREE.Vector3(...sectionSpec.normal).normalize();
      // Keep the half-space where dot(p, n) <= offset (Three.js keeps dot(p, plane.normal) + constant >= 0).
      sectionPlane = new THREE.Plane(n.clone().negate(), sectionSpec.offset);
      canvas.dataset.sectionPlane = JSON.stringify({ normal: [n.x, n.y, n.z], offset: sectionSpec.offset });
    } else {
      sectionPlane = null;
      canvas.dataset.sectionPlane = '';
    }
    applySectionToMeshes();
    updateSectionHelper();
    draw();
  }
  // Hidden bodies are not in the view at all: nothing picks them, frames them or snaps to them.
  let hiddenIds:ReadonlySet<string>=new Set(),wholeResult:GeometryResult|undefined,displayStyle:DisplayStyle='edges';
  function setHidden(ids:readonly string[],redraw=true){
    if(ids.length===hiddenIds.size&&ids.every(id=>hiddenIds.has(id)))return;
    hiddenIds=new Set(ids);if(redraw&&wholeResult)update(wholeResult);
  }
  /** How surfaces and edges are drawn. A little of the surface stays with "lines", or a ball would vanish. */
  function applyStyle(){
    canvas.dataset.displayStyle=displayStyle;
    for(const mesh of meshes.values()){
      const material=mesh.material,plain=mesh.userData.plainLook??={transparent:material.transparent,opacity:material.opacity,depthWrite:material.depthWrite};
      const see=displayStyle==='see-through'?.3:displayStyle==='lines'?.06:undefined,look=see===undefined?plain:{transparent:true,opacity:Math.min(see,plain.opacity),depthWrite:false};
      if(material.transparent!==look.transparent)material.needsUpdate=true;
      material.transparent=look.transparent;material.opacity=look.opacity;material.depthWrite=look.depthWrite;
      faceLooksView.fade(mesh,see);
    }
    applyOutlineStyle(new Set(selected));
  }
  function update(whole: GeometryResult) {
    wholeResult=whole;const result=hiddenIds.size?{...whole,bodies:whole.bodies.filter(b=>!hiddenIds.has(b.id))}:whole;canvas.dataset.hiddenBodies=String(whole.bodies.length-result.bodies.length);
    // Keep an active direct drag alive if a background geometry build finishes mid-drag for the same unchanged bodies.
    const keptDrag=directDrag&&[...directDrag.transforms].every(([id,orig])=>{const n=session.state.document.nodes[id];return n&&result.bodies.some(b=>b.id===id)&&JSON.stringify(n.transform)===JSON.stringify(orig);})?directDrag:null;
    if(!keptDrag)cancelTransform();
    canvas.dataset.sheets=String(result.bodies.filter(b=>b.sheet).length);
    const prevMeshes=new Map(meshes),prevOutlines=new Map(outlines),prevCache=new Map(meshCache);
    meshes.clear(); outlines.clear(); meshCache.clear();
    for (const body of result.bodies) {
      const node=session.state.document.nodes[body.id],appearance=body.hole||!node?undefined:componentAppearance(node,session.state.document.nodes),finish=node&&!body.hole&&!body.sheet&&!appearance?bodyFinish(session.state.document,body.id):'satin';
      const openEdgesKey=body.openEdges?.length?`${body.openEdges.length}:${body.openEdges[0]?.length??0}:${body.unfinished?1:0}`:'';
      const shapeKey=node&&!body.sheet&&!openEdgesKey?bodyLocalShapeKey(session.state.document,body.id):'';
      // Where a face was split (version 109) the surface has no crease, so the exact result says where the seam runs.
      const seams=node?.kind==='exact-feature'?node.display?.seams:undefined;
      const old=prevCache.get(body.id),oldMesh=prevMeshes.get(body.id),oldOutline=prevOutlines.get(body.id);
      // Reuse unchanged bodies' Three.js meshes and EdgesGeometry; if a body was only moved, rotated,
      // or positively scaled (identical local shapeKey, same vertex/index counts), transform its geometry
      // and outline in-place instead of re-running toCreasedNormals and EdgesGeometry on the main thread.
      if(!appearance&&old&&!old.hasAppearance&&oldMesh&&oldOutline&&old.color===body.color&&old.finish===finish&&old.hole===!!body.hole&&old.sheet===!!body.sheet&&old.unfinished===!!body.unfinished&&old.openEdgesKey===openEdgesKey&&!openEdgesKey&&old.seams===seams){
        const exactSame=sameArray(old.positions,body.positions)&&sameArray(old.indices,body.indices);
        const positiveScale=!!node&&!!old.transform&&old.transform.scale.every(v=>v>0)&&node.transform.scale.every(v=>v>0);
        const affineMoved=!exactSame&&positiveScale&&shapeKey&&old.shapeKey===shapeKey&&old.positions.length===body.positions.length&&old.indices.length===body.indices.length&&!sameTransformVec(old.transform,node!.transform);
        if(exactSame||affineMoved){
          prevMeshes.delete(body.id); prevOutlines.delete(body.id);
          if(affineMoved){
            const delta=transformMatrix(node!.transform).multiply(transformMatrix(old.transform!).invert());
            oldMesh.geometry.applyMatrix4(delta);
            for(const line of linesOf(oldOutline))line.geometry.applyMatrix4(delta);
            meshBounds.register(oldMesh,body.positions,body.bounds);
            old.positions=body.positions; old.indices=body.indices; old.transform=structuredClone(node!.transform);
          }
          oldMesh.matrix.identity(); oldMesh.matrixWorldNeedsUpdate=true;
          meshes.set(body.id, oldMesh); outlines.set(body.id, oldOutline); meshCache.set(body.id, old);
          continue;
        }
      }
      const built = appearance ? undefined : surfaceAndEdges(body.positions, body.indices, Math.PI / 6, 28);
      const geometry = appearance ?? built!.surface;
      // A sheet (version 62) is open: both sides are shown, and so are its open edges, red where a join has not closed yet.
      const material = new THREE.MeshStandardMaterial({ color: body.hole?'#9eb8c8':appearance?'#ffffff':body.color,vertexColors:!!appearance,transparent:!!body.hole||!!body.sheet,opacity:body.hole?.3:body.sheet?.82:1,depthWrite:!body.hole, metalness: 0.08, roughness: 0.65, flatShading: false,...(body.sheet?{side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1}:{}) });
      const mesh = new THREE.Mesh(geometry, material); mesh.userData.id = body.id;faceLooksView.dressBody(mesh,finish);
      if(body.sheet)mesh.userData.sheet=true;
      if(body.openEdges?.length){
        const joined=!!body.unfinished,points:number[]=[];
        for(const line of body.openEdges)for(let i=0;i+5<line.length;i+=3)points.push(line[i],line[i+1],line[i+2],line[i+3],line[i+4],line[i+5]);
        const open=new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(points,3)),new THREE.LineBasicMaterial({color:joined?'#e0483f':'#1f5f8b',depthTest:!joined}));
        open.matrixAutoUpdate=false;open.userData.openEdges=body.openEdges.length;open.renderOrder=2;mesh.add(open);
      }
      // Geometry already includes the authored transform. Drag and physics
      // previews write a delta directly to the local matrix.
      mesh.matrixAutoUpdate = false;
      if(appearance){geometry.computeBoundingBox();meshBounds.register(mesh,geometry.getAttribute('position').array as Float32Array,{min:geometry.boundingBox!.min.toArray(),max:geometry.boundingBox!.max.toArray()});}else meshBounds.register(mesh,body.positions,body.bounds);
      const outline = new THREE.LineSegments(built ? built.edges : new THREE.EdgesGeometry(geometry, 28), new THREE.LineBasicMaterial({ transparent: true })); mesh.add(outline);
      outline.matrixAutoUpdate = false;
      if(seams&&node){outline.add(seamLines(seams,node.transform));material.polygonOffset=true;material.polygonOffsetFactor=1;material.polygonOffsetUnits=1;}
      meshes.set(body.id, mesh); outlines.set(body.id, outline);
      meshCache.set(body.id,{color:body.color,hole:!!body.hole,sheet:!!body.sheet,unfinished:!!body.unfinished,openEdgesKey,...(seams?{seams}:{}),positions:body.positions,indices:body.indices,hasAppearance:!!appearance,finish,shapeKey,...(node?{transform:structuredClone(node.transform)}:{})});
      scene.add(mesh);
    }
    for (const mesh of prevMeshes.values()) { faceLooksView.drop(mesh); scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); }
    for (const outline of prevOutlines.values()) for (const line of linesOf(outline)) { line.geometry.dispose(); (line.material as THREE.Material).dispose(); }
    if(presentation)applyPresentation(); if(keptDrag?.previewDelta){for(const id of keptDrag.transforms.keys()){const mesh=meshes.get(id);if(mesh){mesh.matrixAutoUpdate=false;mesh.matrix.copy(keptDrag.previewDelta);mesh.matrixWorldNeedsUpdate=true;}}} if(sectionPlane){applySectionToMeshes();updateSectionHelper();} wiring.reset(robotWires(session.state.document,result));canvas.dataset.wireCount=String(wiring.count);syncFaceLooks();setSelection(selected); draw();
  }
  function setView(direction: ViewDirection) {
    cancelTransform(); const distance = camera.position.distanceTo(orbit.target);
    camera.position.copy(orbit.target).addScaledVector(new THREE.Vector3(...directions[direction]).normalize(), distance); orbit.update(); draw();
  }
  function frame(direction?: ViewDirection,onlySelection=false,given?:THREE.Box3,minRadius=15) {
    const box = new THREE.Box3(); if(given)box.copy(given);else for (const [id,mesh] of meshes)if(!onlySelection||!selected.length||selected.includes(id))box.union(meshBounds.read(mesh));
    if (box.isEmpty()) box.set(new THREE.Vector3(-20, -20, 0), new THREE.Vector3(20, 20, 30));
    const center = box.getCenter(new THREE.Vector3()); const radius = Math.max(minRadius, box.getSize(new THREE.Vector3()).length() / 2);
    const aspect = Math.max(0.1, container.clientWidth / Math.max(1, container.clientHeight));
    const distance = radius / Math.sin(42 * RAD / 2) / Math.min(1, aspect) * 1.2;
    const dir = direction ? new THREE.Vector3(...directions[direction]) : camera.position.clone().sub(orbit.target);
    if (camera instanceof THREE.OrthographicCamera) { const half = radius * 1.2 / Math.min(1, aspect); camera.top = half; camera.bottom = -half; camera.left = -half * aspect; camera.right = half * aspect; camera.zoom = 1; camera.updateProjectionMatrix(); }
    camera.position.copy(center).addScaledVector(dir.normalize(), distance); orbit.target.copy(center); orbit.update(); draw();
  }
  function boxFitsInView(box: THREE.Box3, margin = 0.92): boolean {
    if (box.isEmpty()) return true;
    camera.updateMatrixWorld();
    const { min, max } = box;
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).project(camera);
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) return false;
      if (Math.abs(p.x) > margin || Math.abs(p.y) > margin || p.z < -1 || p.z > 1) return false;
    }
    return true;
  }
  /** Zoom out (never in) keeping the current view angle if any corner of `bounds` lands outside the viewport. */
  function ensureVisible(bounds: { min: Vec3; max: Vec3 }) {
    const box = new THREE.Box3(new THREE.Vector3(...bounds.min), new THREE.Vector3(...bounds.max));
    if (box.isEmpty() || boxFitsInView(box)) return;
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(15, box.getSize(new THREE.Vector3()).length() / 2);
    const aspect = Math.max(0.1, container.clientWidth / Math.max(1, container.clientHeight));
    const dir = camera.position.clone().sub(orbit.target);
    const currentDist = Math.max(1e-3, dir.length());
    dir.normalize();
    const neededDist = radius / Math.sin(42 * RAD / 2) / Math.min(1, aspect) * 1.2;
    const distance = Math.max(currentDist, neededDist);
    if (camera instanceof THREE.OrthographicCamera) {
      const currentHalf = (camera.top - camera.bottom) / (2 * Math.max(1e-6, camera.zoom));
      const half = Math.max(currentHalf, radius * 1.2 / Math.min(1, aspect));
      camera.top = half; camera.bottom = -half; camera.left = -half * aspect; camera.right = half * aspect;
      camera.zoom = 1; camera.updateProjectionMatrix();
    }
    orbit.target.copy(center);
    camera.position.copy(center).addScaledVector(dir, distance);
    orbit.update();
    draw();
  }
  resizeControls=mountResizeControls(container,{
    frame:()=>resizeStyle==='dimensions'&&!pointPick&&!partPick&&!surfacePlacement.active&&!directDrag?.moved&&!boxSelect&&!cameraDrag&&(activeMode==='select'||activeMode==='scale')?resizeFrame:undefined,
    project:p=>{const v=p.clone().project(camera);return [(v.x+1)*container.clientWidth/2,(1-v.y)*container.clientHeight/2,v.z];},
    ray:(x,y)=>{const r=canvas.getBoundingClientRect(),caster=new THREE.Raycaster();caster.setFromCamera(new THREE.Vector2((x-r.left)/r.width*2-1,-(y-r.top)/r.height*2+1),camera);return caster.ray;},camera:()=>camera,grid:()=>gridStep,fine:()=>fineEnabled,
    begin:()=>{cancelTransform();const transforms=new Map<string,Transform>();for(const id of resizeFrame?.ids??[])transforms.set(id,structuredClone(session.state.document.nodes[id].transform));drag={matrix:new THREE.Matrix4(),transforms};resizeDelta=new THREE.Matrix4();resizeFactors=[1,1,1];orbit.enabled=false;},
    preview:r=>{if(!drag)return;const updates=resizedTransforms([...drag.transforms].map(([id,transform])=>({id,transform})),r);for(const u of updates)assertDrivenEdit(session.state.document,{...session.state.document.nodes[u.id],transform:u.transform});resizeDelta=r.delta;resizeFactors=r.factors;previewTransform();},
    commit:r=>{resizeFrame=r.frame;orbit.enabled=true;endTransform();},cancel:()=>{orbit.enabled=true;cancelTransform();},error:onError,
    unlink:ids=>session.unlinkCubes(ids),leaveField:()=>canvas.focus({preventScroll:true}),
    tap:at=>{canvas.focus({preventScroll:true});if(!multiSelect&&activeMode==='select'&&selected.length===1)partTap?.(selected[0],at);},
  });
  refreshGrid();draw();
  return {
    /** Offer the bodies' faces (exact kernel, world millimetres) and report each tap's face; `picked`
     * are drawn over the model; `end` runs when Escape ends picking. The camera stays where it is. */
    pickFaces(options:{bodies:readonly PickableFaces[];picked:readonly {body:string;face:number}[];pick:(hit:FaceHit)=>void;end:()=>void}){
      if(simulating)throw new Error(t('Reset simulation before picking faces.'));
      endFacePick(false);cancelPointPick();if(surfacePlacement.active)endPlacement();cancelTransform();endBox();
      const overlay=createFaceOverlay(scene,options.bodies);
      facePick={overlay,bodies:prepareFaces(options.bodies),pick:options.pick,end:options.end,gizmo:gizmo.enabled,cursor:canvas.style.cursor};
      overlay.paint(options.picked);gizmo.enabled=false;canvas.style.cursor='pointer';canvas.dataset.facePick=String(options.bodies.length);
      scheduleDraw();
      return {
        setPicked(picks:readonly {body:string;face:number}[]){if(facePick?.overlay!==overlay)return;overlay.paint(picks);scheduleDraw();},
        end(){if(facePick?.overlay===overlay)endFacePick(false);},
      };
    },
    get facePicking(){return !!facePick;},
    /** Called for a tap on the body that is already selected alone; returns whether it was used. */
    setPartTap(listener:(id:string,tap:PartTap)=>boolean){partTap=listener;},
    /** Offer the edges and faces of one body: taps go to `options.tap`, dragging turns the view, the
     * whole-body handles rest. `end` runs when the view ends it (Escape, simulation). */
    pickParts(options:PartPickOptions):PartPickView{
      if(simulating)throw new Error(t('Reset simulation before picking edges.'));
      endPartPick(false);endFacePick(false);cancelPointPick();if(surfacePlacement.active)endPlacement();cancelTransform();endBox();
      const edges=options.edges&&createEdgeOverlay(scene,options.edges),faces=options.faces&&options.surface?createFaceOverlay(scene,[options.surface],options.faceColours):undefined;
      const numbers=options.numbers&&options.edges?mountEdgeNumbers(container,options.edges.map((edge,i)=>({points:edge.points,...(edge.pickable&&options.numbers![i]!==undefined?{number:options.numbers![i]}:{})}))):undefined;
      const mine=partPick={options,...(edges?{edges}:{}),...(numbers?{numbers}:{}),...(faces?{faces}:{}),bodies:options.surface?prepareFaces([options.surface]):[],picked:{edges:[] as readonly number[],faces:[] as readonly number[]},gizmo:gizmo.enabled,cursor:canvas.style.cursor};
      gizmo.enabled=false;canvas.style.cursor='pointer';canvas.dataset.partPick=options.body;
      for(const helper of selectionBoxes.values())helper.line.visible=false;
      scheduleDraw();
      return {
        setPicked(picked){if(partPick!==mine)return;mine.picked=picked;edges?.paint(new Set(picked.edges),picked);numbers?.paint(new Set(picked.edges),picked.failed);faces?.paint(picked.quiet?[]:[...picked.faces.map(face=>({body:options.body,face,tone:0})),...(picked.marked??[]).map(({face,tone})=>({body:options.body,face,tone}))],picked.seeThrough?.22:.85);scheduleDraw();},
        hit:tap=>partPick===mine?hitPart(tap):{},
        under:tap=>partPick===mine?partsUnder(tap):[],
        end(){if(partPick===mine)endPartPick(false);},
      };
    },
    get partPicking(){return !!partPick;},
    /** The bodies under a place in the view, nearest first, also those behind others. */
    bodiesAt(clientX:number,clientY:number):readonly string[]{const rect=canvas.getBoundingClientRect();edgeRay(clientX-rect.left,clientY-rect.top);return [...new Set(raycastMeshes(meshes.values()).flatMap(hit=>hit.object.userData.id?[hit.object.userData.id as string]:[]))];},
    /** The line of sight through a place in the view. */
    rayAt(clientX:number,clientY:number):{origin:Vec3;direction:Vec3}{const rect=canvas.getBoundingClientRect();camera.updateMatrixWorld();const {origin,direction}=edgeRay(clientX-rect.left,clientY-rect.top);return {origin:origin.toArray() as Vec3,direction:direction.toArray() as Vec3};},
    /** The nearest body under a place in the view, and where it is met. */
    surfaceAt(clientX:number,clientY:number):{id:string;point:Vec3}|undefined{const rect=canvas.getBoundingClientRect();camera.updateMatrixWorld();edgeRay(clientX-rect.left,clientY-rect.top);const hit=raycastMeshes(meshes.values()).filter(h=>h.object.visible&&h.object.userData.id).sort((a,b)=>a.distance-b.distance)[0];return hit&&{id:hit.object.userData.id as string,point:hit.point.toArray() as Vec3};},
    /** One finger or the first button draws instead of turning the view (a sketch); two fingers and the other buttons still move it. */
    holdTurning():()=>void{const before=orbit.enableRotate;orbit.enableRotate=false;return ()=>{orbit.enableRotate=before;};},
    /** Called after each drawn frame; returns a function that removes the listener. */
    onDraw(listener:()=>void){drawListeners.add(listener);return ()=>{drawListeners.delete(listener);};},
    // What a tool's arrow needs (tool-handle.ts), and its quick preview.
    project:projectPoint,planeProjector,
    scaleAt(point:Vec3){return worldPerPixel(Math.max(1e-6,new THREE.Vector3(...point).sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3()))));},
    visible(point:Vec3){camera.updateMatrixWorld();const p=new THREE.Vector3(...point),seen=p.clone().project(camera);return Math.abs(seen.x)<1&&Math.abs(seen.y)<1&&(partPick?partPointVisible(p):edgePointVisible(p));},
    get size(){return viewSize();},
    snapBodies(){return [...meshes.keys()].flatMap(id=>bodyBox(id)??[]);},
    snapAxisExtras(){return guidesVisible&&constructionGuides.length?guideAxisTargets(constructionGuides):[];},
    get snapping(){return surfaceSnapEnabled;},
    showSnapGuide(line:readonly [Vec3,Vec3]|undefined){arrowSnapGuide?.dispose();arrowSnapGuide=line?createPreviewOverlay(scene,{positions:[],indices:[],lines:[[line[0],line[1]]]}):undefined;scheduleDraw();},
    showAxes,
    /** `instead`: the body that the preview stands for; it is out of sight meanwhile. */
    showPreview(preview:ToolPreview|undefined,instead?:string){for(const mesh of previewed.splice(0))mesh.visible=true;const mesh=preview&&instead?meshes.get(instead):undefined;if(mesh?.visible){mesh.visible=false;previewed.push(mesh);}toolPreview?.dispose();toolPreview=preview&&(preview.positions.length||preview.lines.length||preview.warn?.length||preview.accents?.length)?createPreviewOverlay(scene,preview):undefined;if(preview)canvas.dataset.toolPreview='true';else delete canvas.dataset.toolPreview;scheduleDraw();},
    /** Lines of saved sketches; a body in front of them does not hide them. */
    showCurves(lines:readonly (readonly Vec3[])[]){savedCurves?.dispose();savedCurves=lines.length?createPreviewOverlay(scene,{positions:[],indices:[],lines:[],accents:[{colour:'#ffffff',width:5,lines},{colour:'#1668e3',width:2.5,lines}]},60):undefined;canvas.dataset.curves=String(lines.length);scheduleDraw();},
    /** Where the ray through a view position (CSS px from the view's top left) meets a plane, or undefined. */
    planePoint(x:number,y:number,origin:Vec3,normal:Vec3):Vec3|undefined{
      camera.updateMatrixWorld();const caster=new THREE.Raycaster();caster.setFromCamera(new THREE.Vector2(x/Math.max(1,container.clientWidth)*2-1,-y/Math.max(1,container.clientHeight)*2+1),camera);
      const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...normal).normalize(),new THREE.Vector3(...origin));
      return caster.ray.intersectPlane(plane,new THREE.Vector3())?.toArray() as Vec3|undefined;
    },
    /** The rectangle a body covers in the view (CSS px), undefined when part of it is behind the eye. */
    screenBox(id:string):ScreenBox|undefined{
      const mesh=meshes.get(id),positions=mesh&&meshBounds.positions(mesh);if(!mesh||!positions)return undefined;
      camera.updateMatrixWorld();mesh.updateMatrixWorld();
      const matrix=new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld),p=new THREE.Vector4(),box={left:Infinity,top:Infinity,right:-Infinity,bottom:-Infinity};
      // A large mesh is sampled: the bar keeps its distance from the body anyway.
      const step=3*Math.max(1,Math.floor(positions.length/3/4000));
      for(let i=0;i<positions.length;i+=step){
        p.set(positions[i],positions[i+1],positions[i+2],1).applyMatrix4(matrix);if(p.w<=0)return undefined;
        const x=(p.x/p.w+1)/2*container.clientWidth,y=(1-p.y/p.w)/2*container.clientHeight;
        box.left=Math.min(box.left,x);box.right=Math.max(box.right,x);box.top=Math.min(box.top,y);box.bottom=Math.max(box.bottom,y);
      }
      return Number.isFinite(box.left)?box:undefined;
    },
    /** Draw a manufacturing finding's marks over the model (null clears them); `frameIt` turns the
     * view to it, keeping the direction and showing some of its surroundings. Read-only. */
    /** Marks the bodies whose requirements are broken (red box); an empty list clears it. */
    markRequirementsBroken(ids:readonly string[]){if(ids.length===broken.length&&ids.every((id,i)=>id===broken[i]))return;broken=[...ids];refreshBroken();scheduleDraw();},
    showFinding(mark:ManufacturingMark|null,frameIt=true,colour?:string|readonly string[]){
      findingOverlay.clear();delete canvas.dataset.finding;delete canvas.dataset.findingColour;
      if(mark){
        findingOverlay.show(mark,colour);if(colour)canvas.dataset.findingColour=typeof colour==='string'?colour:[...new Set(colour)].join(' ');canvas.dataset.finding=String(mark.lines.length+mark.triangles.length/9+mark.points.length/3);
        const bounds=markBounds(mark);
        if(frameIt&&bounds){const box=new THREE.Box3(new THREE.Vector3(...bounds.min),new THREE.Vector3(...bounds.max));frame(undefined,false,box,Math.max(5,box.getSize(new THREE.Vector3()).length()));return;}
      }
      scheduleDraw();
    },
    pickGuidePoint(done:(hit:GuidePickResult|null)=>void){
      if(simulating)throw new Error(t('Reset simulation before placing guides'));
      if(surfacePlacement.active)endPlacement();cancelPointPick();cancelTransform();
      pointPick={done:()=>{},onGuide:done,gizmo:gizmo.enabled,cursor:canvas.style.cursor};
      gizmo.enabled=false;canvas.style.cursor='crosshair';canvas.focus();scheduleDraw();
      return cancelPointPick;
    },
    setConstructionGuides(guides:readonly ConstructionGuide[]){
      constructionGuides=[...guides];guidesEpoch++;
      renderConstructionGuides();
    },
    setGuidesVisible(visible:boolean){
      if(guidesVisible===visible)return;
      guidesVisible=visible;guidesEpoch++;
      renderConstructionGuides();
    },
    get guidesVisible(){return guidesVisible;},
    get constructionGuides():readonly ConstructionGuide[]{return constructionGuides;},
    pickDraftPoint(done:(point:Vec3|null)=>void,plane?:'XY'){
      if(simulating)throw new Error(t('Reset simulation before picking a drafting point.'));
      if(surfacePlacement.active)endPlacement();cancelPointPick();cancelTransform();
      pointPick={done:point=>done(point?.point??null),gizmo:gizmo.enabled,cursor:canvas.style.cursor,draftPlane:plane??'surface'};
      gizmo.enabled=false;canvas.style.cursor='crosshair';scheduleDraw();return cancelPointPick;
    },setConnectorHandlesVisible:connectorHandles.setVisible,setSimulationDrag(handler:typeof simulationDrag){simulationDrag=handler;},setSimulationDragEnabled(enabled:boolean){grabEnabled=enabled;if(!enabled)endGrab();},cancelSimulationDrag:endGrab,pickPoint(done:(point:SimulationPoint|null)=>void){if(simulating)throw new Error(t('Reset simulation before placing connectors'));cancelPointPick();cancelTransform();pointPick={done,gizmo:gizmo.enabled,cursor:canvas.style.cursor};gizmo.enabled=false;canvas.style.cursor='crosshair';canvas.focus();return cancelPointPick;},setSimulationTraces:showTraces,setSimulationPoses(value:SimulationPose[]|null){
      // When simulation is already idle, a document-revision reset (e.g. after committing a drag or
      // resize) must not clear mesh.matrix back to the old pre-commit pose before viewport.update arrives.
      if(value===null&&!simulating&&!presentedPoses.size&&!previewBalls.size)return;
      presentedPoses.clear();
      for(const pose of value??[])presentedPoses.set(pose.id,pose);
      for(const [id,mesh] of previewBalls)if(!presentedPoses.get(id)?.previewRadiusMm){
        scene.remove(mesh);mesh.geometry.dispose();(mesh.material as THREE.Material).dispose();previewBalls.delete(id);
      }
      if(!value)endGrab();
      cancelPointPick();if(value){endFacePick();endPartPick();}cancelTransform();simulating=value!==null;gizmo.enabled=!simulating;
      for(const [id,mesh] of meshes)if(!presentedPoses.has(id)&&!mesh.matrix.equals(authoredMatrix)){
        mesh.matrix.copy(authoredMatrix);mesh.matrixWorldNeedsUpdate=true;
      }
      for(const pose of value??[]){
        if(pose.previewRadiusMm&&!previewBalls.has(pose.id)){
          const radius=pose.previewRadiusMm;
          const geometry=pose.previewShape==='box'?new THREE.BoxGeometry(2*radius,2*radius,2*radius):new THREE.SphereGeometry(radius,24,12);
          const ball=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:'#ea9b4a',roughness:.55}));
          ball.userData.id=pose.id;ball.matrixAutoUpdate=false;scene.add(ball);previewBalls.set(pose.id,ball);
        }
        const mesh=meshes.get(pose.id)??previewBalls.get(pose.id);
        if(mesh){
          simulationMatrix.compose(posePosition.fromArray(pose.positionMm),poseRotation.fromArray(pose.quaternion),poseScale);
          if(!mesh.matrix.equals(simulationMatrix)){
            mesh.matrix.copy(simulationMatrix);
            mesh.matrixWorldNeedsUpdate=true;
          }
        }
      }
      canvas.dataset.previewBalls=String(previewBalls.size);placeGizmo();scheduleDraw();
    },
    /** Shows bodies moved (exploded view, joint pose) without changing the model; null restores. */
    setPresentation(value:ReadonlyMap<string,readonly number[]>|null){if((!value||!value.size)&&!presentation)return;cancelTransform();presentation=value&&value.size?value:null;applyPresentation();placeGizmo();scheduleDraw();},
    /** Optional CoM sphere + RGB principal inertia axes overlay (transient view helper; never persisted). */
    setInertiaOverlay(items:readonly {centerMm:Vec3;axes:readonly Vec3[];radiusMm:number}[]|null){
      let group=scene.getObjectByName('__inertiaOverlay') as THREE.Group|undefined;
      if(group){
        group.traverse(obj=>{const m=obj as THREE.Mesh|THREE.Line;if(m.geometry)m.geometry.dispose();if(m.material)(Array.isArray(m.material)?m.material:[m.material]).forEach(mat=>mat.dispose());});
        scene.remove(group);
      }
      if(items&&items.length){
        group=new THREE.Group();group.name='__inertiaOverlay';group.renderOrder=10;
        const axisColors=[0xef4444,0x22c55e,0x3b82f6];
        for(const item of items){
          const r=Math.max(1.2,Math.min(6,item.radiusMm*.08));
          const sphere=new THREE.Mesh(new THREE.SphereGeometry(r,14,10),new THREE.MeshBasicMaterial({color:0xf59e0b,depthTest:false}));
          sphere.position.set(item.centerMm[0],item.centerMm[1],item.centerMm[2]);sphere.renderOrder=11;
          group.add(sphere);
          const len=Math.max(8,item.radiusMm*.65);
          item.axes.slice(0,3).forEach((axis,i)=>{
            const g=new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(item.centerMm[0],item.centerMm[1],item.centerMm[2]),
              new THREE.Vector3(item.centerMm[0]+axis[0]*len,item.centerMm[1]+axis[1]*len,item.centerMm[2]+axis[2]*len),
            ]);
            const line=new THREE.Line(g,new THREE.LineBasicMaterial({color:axisColors[i],depthTest:false}));
            line.renderOrder=11;group!.add(line);
          });
        }
        scene.add(group);
      }
      scheduleDraw();
    },
    /** Transient 3D ruler line + endpoint markers (PLAN.md P44b; never persisted). */
    setRulerOverlay(a?:Vec3,b?:Vec3){
      let group=scene.getObjectByName('__rulerOverlay') as THREE.Group|undefined;
      if(group){
        group.traverse(obj=>{const m=obj as THREE.Mesh|THREE.Line;if(m.geometry)m.geometry.dispose();if(m.material)(Array.isArray(m.material)?m.material:[m.material]).forEach(mat=>mat.dispose());});
        scene.remove(group);
      }
      if(a){
        group=new THREE.Group();group.name='__rulerOverlay';group.renderOrder=12;
        const dist=b?Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]):10;
        const r=Math.max(0.6,Math.min(3,dist*0.025));
        for(const pt of (b?[a,b]:[a])){
          const dot=new THREE.Mesh(new THREE.SphereGeometry(r,14,10),new THREE.MeshBasicMaterial({color:0x38bdf8,depthTest:false}));
          dot.position.set(pt[0],pt[1],pt[2]);dot.renderOrder=13;group.add(dot);
        }
        if(b){
          const g=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a),new THREE.Vector3(...b)]);
          const line=new THREE.Line(g,new THREE.LineBasicMaterial({color:0xfacc15,depthTest:false}));
          line.renderOrder=13;group.add(line);
        }
        scene.add(group);
      }
      scheduleDraw();
    },
    /** Look straight at a point along `normal` (towards -normal), with `radius` mm around it in view: a face to sketch on. */
    lookAt(point:Vec3,normal:Vec3,radius:number){
      cancelTransform();const center=new THREE.Vector3(...point),dir=new THREE.Vector3(...normal).normalize();
      // Straight down or up, the orbit would have no side to turn from: lean a hair towards -Y, as the top view does.
      if(Math.abs(dir.z)>.999)dir.add(new THREE.Vector3(0,-1e-3,0)).normalize();
      const aspect=Math.max(.1,container.clientWidth/Math.max(1,container.clientHeight)),size=Math.max(5,radius),distance=size/Math.sin(42*RAD/2)/Math.min(1,aspect)*1.2;
      if(camera instanceof THREE.OrthographicCamera){const half=size*1.2/Math.min(1,aspect);camera.top=half;camera.bottom=-half;camera.left=-half*aspect;camera.right=half*aspect;camera.zoom=1;camera.updateProjectionMatrix();}
      orbit.target.copy(center);camera.position.copy(center).addScaledVector(dir,distance);orbit.update();draw();
    },
    canvas, update, setSelection, frame, setView, cancelTransform,get interacting(){return surfacePlacement.active||!!boxSelect||!!drag||!!directDrag?.moved;},
    beginPlacement(){cancelPointPick();if(surfacePlacement.active)endPlacement(false);cancelTransform();placementControls={rotate:orbit.enableRotate,gizmo:gizmo.enabled};surfacePlacement.begin();orbit.enableRotate=false;gizmo.enabled=false;gizmo.getHelper().visible=false;draw();},
    setPlacementRole(value:'solid'|'hole'){surfacePlacement.setRole(value);draw();},
    setPlacementGeometry(result:GeometryResult){surfacePlacement.setGeometry(result);draw();},
    movePlacement(point:PlacementPointer){const result=surfacePlacement.move(point);draw();return result;},
    cancelPlacement(){endPlacement();draw();},
    setPlacementHandlers(commit:(point:PlacementPointer)=>void,cancel:()=>void){placementCommit=commit;placementCanceled=cancel;},
    setSurfaceSnap(value:boolean){cancelTransform();surfaceSnapEnabled=value;canvas.dataset.surfaceSnap=String(value);surfacePlacement.refresh();draw();},get surfaceSnap(){return surfaceSnapEnabled;},
    get placementActive(){return surfacePlacement.active;},
    setFaceReader(reader:FaceReader){faceLooksView.setReader(reader);},
    get appearance(){return {...colours};},
    setAppearance(value:{background:string;baseplate:string}){
      if(!validColour(value.background)||!validColour(value.baseplate))throw new Error(t('Choose a six-digit colour'));
      Object.assign(colours,value);
      background.set(value.background);
      plate.material.color.set(value.baseplate);
      canvas.dataset.backgroundColour=value.background;
      canvas.dataset.baseplateColour=value.baseplate;
      wireColours=lineColours();
      if(displayStyle==='lines')applyOutlineStyle(new Set(selected));
      draw();
    },
    get resizeControls(){return resizeStyle;},setResizeControls(value:'dimensions'|'gizmo'){if(surfacePlacement.active)endPlacement();cancelTransform();resizeStyle=value==='gizmo'?'gizmo':'dimensions';gizmo.setScaleSnap(resizeStyle==='gizmo'?.1:null);canvas.dataset.resizeControls=resizeStyle;placeGizmo();},
    setReadoutVisible(visible:boolean){annotationsVisible=visible;draw();},
    setTransformPreviewListener(listener:(preview:TransformPreview)=>void){previewListener=listener;draw();},
    setViewListener(listener: (view: ViewDirection) => void) { viewListener = listener; readoutCamera=undefined; draw(); },
    setMultiSelect(enabled: boolean) { multiSelect = enabled; },
    setCameraGestures:(gestures?:CameraGestures)=>{cameraGestures=gestures&&{...gestures};},
    setReverseScroll:(value:boolean)=>{reverseScroll=value;},/** Without a choice: on, but off where there is no graphics chip. */setSoftShadows:(value?:boolean)=>{softShadows.on=value??!drawsInSoftware(renderer.getContext() as WebGL2RenderingContext);},get softShadows(){return softShadows.on;},
    zoom:zoomCamera,pan:(dx:number,dy:number)=>navigate('pan',dx,dy),orbit:(dx:number,dy:number)=>navigate('orbit',dx,dy),setNavigation:(preset:NavigationPreset)=>{navigationPreset=preset;draw();},
    setProjection(orthographic: boolean) {
      cancelTransform(); if (orthographic === (camera instanceof THREE.OrthographicCamera)) return;
      const aspect = container.clientWidth / Math.max(1, container.clientHeight), distance = camera.position.distanceTo(orbit.target);
      let next: typeof camera;
      if (orthographic) { const half = distance * Math.tan(42 * RAD / 2); next = new THREE.OrthographicCamera(-half * aspect, half * aspect, half, -half, 0.1, 200000); }
      else { next = new THREE.PerspectiveCamera(42, aspect, 0.1, 200000); }
      next.position.copy(camera.position); next.up.copy(camera.up); next.quaternion.copy(camera.quaternion);
      if (camera instanceof THREE.OrthographicCamera) { const half = (camera.top - camera.bottom) / (2 * camera.zoom); next.position.copy(orbit.target).add(camera.position.clone().sub(orbit.target).setLength(half / Math.tan(42 * RAD / 2))); }
      camera = next; orbit.object = camera; gizmo.camera = camera; orbit.update(); draw();
    },
    setHidden,
    get displayStyle(){return displayStyle;},setDisplayStyle(style:DisplayStyle){if(style===displayStyle)return;displayStyle=style;applyStyle();draw();},
    /** Where the camera stands, to come back to (view-state.ts). */
    get cameraState():CameraState{
      const height=camera instanceof THREE.OrthographicCamera?(camera.top-camera.bottom)/camera.zoom:2*camera.position.distanceTo(orbit.target)*Math.tan(42*RAD/2);
      return {position:camera.position.toArray() as Vec3,target:orbit.target.toArray() as Vec3,orthographic:camera instanceof THREE.OrthographicCamera,height,aspect:container.clientWidth/Math.max(1,container.clientHeight)};
    },
    /** The projection is the caller's to set first. */
    setCameraState(state:CameraState){
      cancelTransform();const aspect=Math.max(.1,container.clientWidth/Math.max(1,container.clientHeight)),height=heightFor(state,aspect),target=new THREE.Vector3(...state.target);
      if(camera instanceof THREE.OrthographicCamera){const half=height/2;camera.top=half;camera.bottom=-half;camera.left=-half*aspect;camera.right=half*aspect;camera.zoom=1;camera.updateProjectionMatrix();}
      orbit.target.copy(target);camera.position.copy(target).add(new THREE.Vector3(...state.position).sub(target).setLength(height/2/Math.tan(42*RAD/2)));orbit.update();draw();
    },
    setWorkplaneVisible(visible: boolean) { workplane.visible = visible; axes.visible = visible; draw(); },
    setWorkplaneFrame,
    getWorkplaneFrame: () => customWorkplane ? { origin: [...customWorkplane.origin] as Vec3, normal: [...customWorkplane.normal] as Vec3 } : null,
    setSectionPlane,
    ensureVisible,
    modelBounds: currentModelBounds,
    dropSelection() {
      cancelTransform(); const updates: { id: string; transform: Transform }[] = [];
      for (const id of selected) {
        if (!session.state.document.roots.includes(id)) continue;
        const mesh = meshes.get(id); if (!mesh) continue;
        const bounds = new THREE.Box3().setFromObject(mesh); if (bounds.isEmpty()) continue;
        const transform = structuredClone(session.state.document.nodes[id].transform);
        if (customWorkplane) {
          const n = new THREE.Vector3(...customWorkplane.normal).normalize();
          const origin = new THREE.Vector3(...customWorkplane.origin);
          // Find the minimum signed distance of the 8 AABB corners to the temporary workplane.
          let minDist = Infinity;
          for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
            const dist = new THREE.Vector3(x, y, z).sub(origin).dot(n);
            if (dist < minDist) minDist = dist;
          }
          if (Number.isFinite(minDist)) {
            transform.position = [transform.position[0] - n.x * minDist, transform.position[1] - n.y * minDist, transform.position[2] - n.z * minDist];
          }
        } else {
          transform.position[2] -= bounds.min.z;
        }
        updates.push({ id, transform });
      }
      if (updates.length) session.transform(updates);
    },
    setMode(mode: 'select' | 'translate' | 'rotate' | 'scale') {if(surfacePlacement.active)endPlacement(); cancelTransform();activeMode=mode;canvas.dataset.mode=mode;if(mode!=='select'){gizmo.setMode(mode); gizmo.setSpace(mode === 'scale' ? 'local' : 'world');}placeGizmo();draw(); },
    get gridDisplay(){return gridDisplay;},setGridDisplay(value:GridDisplay){displayGridSpacing(value,gridStep);gridDisplay=value;refreshGrid();draw();},
    setGrid(step: number) { gridStep = step;refreshGrid();surfacePlacement.refresh();draw();gizmo.gridStep=step; gizmo.setTranslationSnap(gridStep || null); },
    setFine(enabled:boolean){fineEnabled=enabled;canvas.dataset.fine=String(gizmo.isFine());surfacePlacement.refresh();draw();},get fine(){return fineEnabled;},
    nudge(dx: number, dy: number, dz: number,fine=false) {
      const offset = snapDelta([dx, dy, dz], (gridStep || .1)/(fine?10:1));
      session.transform(selected.filter(id => session.state.document.roots.includes(id)).map(id => { const transform = structuredClone(session.state.document.nodes[id].transform); transform.position = transform.position.map((v, i) => v + offset[i]) as Vec3; return { id, transform }; }));
    },
    dispose() {softShadows.dispose();faceLooksView.dispose();savedCurves?.dispose();savedCurves=undefined;sectionQuadGeo.dispose();sectionQuadMat.dispose();sectionBorderGeo.dispose();sectionBorderMat.dispose();detachDirectDragListeners();endFacePick(false);endPartPick(false);drawListeners.clear();toolPreview?.dispose();arrowSnapGuide?.dispose();clearMoveSnap();canvas.removeEventListener('brickwright-simulation-capture',draw);window.removeEventListener('pointermove',fingerMove,true);window.removeEventListener('pointerup',fingerUp,true);window.removeEventListener('pointercancel',fingerUp,true);connectorHandles.dispose();endGrab();clearPreviewBalls();cancelPointPick();for(const objects of traceLines.values()){objects.line.geometry.dispose();(objects.line.material as THREE.Material).dispose();objects.marker.geometry.dispose();(objects.marker.material as THREE.Material).dispose();}traceLines.clear();resizeControls?.dispose();resizeControls=undefined;endPlacement(false);surfacePlacement.dispose();moveSurface.dispose(); endBox();marquee.remove();disposed = true;if(pendingDraw!==undefined)cancelAnimationFrame(pendingDraw);canvas.removeEventListener('wheel',wheel,true);canvas.removeEventListener('contextmenu',contextMenu,true);canvas.removeEventListener('keydown',cameraKey);for(const name of ['gesturestart','gesturechange','gestureend'])canvas.removeEventListener(name,gesture);window.removeEventListener('brickwright-camera-input',nativeGesture);window.removeEventListener('blur',resetCameraKeys);window.removeEventListener('keyup',releaseShift); resize.disconnect();presence.disconnect(); touches.reset(); canvas.removeEventListener('pointerdown', onDown,true); canvas.removeEventListener('pointermove', onMove,true); canvas.removeEventListener('pointerup', onUp,true); canvas.removeEventListener('pointercancel', onCancel); gizmo.removeEventListener('dragging-changed', onDrag); gizmo.removeEventListener('mouseDown', startTransform); gizmo.removeEventListener('objectChange', previewTransform); gizmo.removeEventListener('mouseUp', endTransform); gizmo.removeEventListener('change', scheduleDraw); orbit.removeEventListener('change', cameraChanged); gizmo.dispose(); orbit.dispose();for(const helper of selectionBoxes.values())helper.dispose();selectionBoxes.clear();for(const helper of brokenBoxes.values())helper.dispose();brokenBoxes.clear(); wiring.dispose();clear(); for (const object of [grid, majorGrid, border, plate, axes]) { object.geometry.dispose(); const materials = Array.isArray(object.material) ? object.material : [object.material]; materials.forEach(material => material.dispose()); } for (const sprite of textSprites) { sprite.material.map?.dispose(); sprite.material.dispose(); } findingOverlay.dispose();renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); cube.remove(); },
  };
}
