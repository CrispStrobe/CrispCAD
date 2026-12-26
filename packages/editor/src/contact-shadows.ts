// SPDX-License-Identifier: BSD-3-Clause
// Soft shadows where bodies meet and in their corners (ambient occlusion). Only the bodies cast them, not the handles, the grid
// or the edges. They are worked out when the picture has stood still for a moment and kept until something moves, so turning
// and dragging stay as quick as without; a picture that only changes a colour or a highlight takes the kept ones.
import * as T from 'three';

type Body=T.Mesh<T.BufferGeometry,T.Material>;
type Camera=T.PerspectiveCamera|T.OrthographicCamera;
/** How long the view stands still before the shadows come, in ms. */
export const SHADOW_DELAY=180;
/** The longest such wait: longer than a slow device takes from one picture of a moving model to the next. */
export const LONGEST_SHADOW_DELAY=SHADOW_DELAY*8;
/**
 * The next wait, after shadows that were seen for `seen` ms. Where a picture takes longer than the wait, a moving model looks still
 * between two of them, and each would get shadows only to lose them again: then wait longer, until they last.
 */
export const nextShadowDelay=(delay:number,seen:number)=>seen<1000?Math.min(delay*2,LONGEST_SHADOW_DELAY):SHADOW_DELAY;
/** A layer nothing else uses: the camera looks at it to see the bodies alone. */
const LAYER=29;
/** Points looked at around each point of the picture. */
export const SHADOW_SAMPLES=24;

/** Bodies one sees through cast no shadow, nor do hidden ones and drill holes. */
export const castsShadow=(mesh:Body)=>mesh.visible&&!mesh.material.transparent&&!mesh.userData.sheet;

/**
 * What a picture's shadows depend on, as a number that changes with any of it: the camera, the size of the picture, and which
 * bodies stand where, cut open how.
 */
export function shadowKey(camera:Camera,size:readonly number[],meshes:Iterable<Body>):number{
 // FNV-1a over the bits of each number.
 let a=0x811c9dc5,b=0x9e3779b9;const real=new Float64Array(1),bits=new Uint32Array(real.buffer);
 const take=(v:number)=>{real[0]=v;for(const word of bits){a=Math.imul(a^word,0x01000193)>>>0;b=Math.imul(b^(word>>>13)^word,0x85ebca6b)>>>0;}};
 const all=(values:ArrayLike<number>)=>{for(let i=0;i<values.length;i++)take(values[i]);};
 all(size);all(camera.matrixWorld.elements);all(camera.projectionMatrix.elements);
 for(const mesh of meshes){
  if(!castsShadow(mesh))continue;
  take(mesh.id);take(mesh.geometry.id);take((mesh.geometry.getAttribute('position') as T.BufferAttribute|undefined)?.version??0);all(mesh.matrixWorld.elements);
  for(const plane of mesh.material.clippingPlanes??[]){all(plane.normal.toArray());take(plane.constant);}
 }
 return (a%0x200000)*0x100000000+b;
}

/** Points in the half ball above a surface, closer together near its middle. The same ones every time. */
export function shadowSamples(count=SHADOW_SAMPLES):T.Vector3[]{
 return Array.from({length:count},(_,i)=>{
  const turn=i*Math.PI*(3-Math.sqrt(5)),up=1-(i+.5)/count*.95,flat=Math.sqrt(1-up*up),reach=.08+.92*(((i*7)%count+.5)/count)**1.5;
  return new T.Vector3(Math.cos(turn)*flat*reach,Math.sin(turn)*flat*reach,up*reach);
 });
}

const QUAD='varying vec2 at;void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}';
const PLACE=`uniform sampler2D depths;uniform mat4 back;
 vec3 place(vec2 p){vec4 v=back*vec4(vec3(p,texture2D(depths,p).x)*2.-1.,1.);return v.xyz/v.w;}`;
const SHADE=`varying vec2 at;uniform sampler2D normals;uniform mat4 ahead;uniform vec3 points[${SHADOW_SAMPLES}];uniform float radius;uniform vec2 size;${PLACE}
 void main(){
  float d=texture2D(depths,at).x;if(d>=1.){gl_FragColor=vec4(1.);return;}
  vec3 p=place(at),n=normalize(texture2D(normals,at).xyz*2.-1.);
  vec2 cell=mod(floor(at*size),4.);float turn=(cell.x*4.+cell.y)*2.399963;
  vec3 any=vec3(cos(turn),sin(turn),0.),u=any-n*dot(any,n);
  if(dot(u,u)<1e-4)u=cross(n,vec3(0.,0.,1.));
  u=normalize(u);mat3 stand=mat3(u,cross(n,u),n);
  float shade=0.;
  for(int i=0;i<${SHADOW_SAMPLES};i++){
   vec3 q=p+n*radius*.02+stand*points[i]*radius;vec4 c=ahead*vec4(q,1.);vec2 s=c.xy/c.w*.5+.5;
   if(s.x<0.||s.y<0.||s.x>1.||s.y>1.||texture2D(depths,s).x>=1.)continue;
   vec3 hit=place(s);float over=hit.z-q.z;
   shade+=step(radius*.01,over)*smoothstep(0.,1.,radius/max(abs(p.z-hit.z),1e-9));
  }
  gl_FragColor=vec4(vec3(1.-shade/float(${SHADOW_SAMPLES})),1.);
 }`;
/** Evens out the pattern of the turned samples, without crossing from one surface to another. */
const SMOOTH=`varying vec2 at;uniform sampler2D shades;uniform sampler2D normals;uniform vec2 size;uniform float radius;${PLACE}
 void main(){
  if(texture2D(depths,at).x>=1.){gl_FragColor=vec4(1.);return;}
  vec3 p=place(at),n=texture2D(normals,at).xyz*2.-1.;float sum=0.,weight=0.;
  for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){
   vec2 s=at+vec2(float(x),float(y))/size;if(texture2D(depths,s).x>=1.)continue;
   float w=max(0.,1.-abs(dot(place(s)-p,n))/(radius*.1))*step(.8,dot(n,texture2D(normals,s).xyz*2.-1.))+1e-4;
   sum+=w*texture2D(shades,s).x;weight+=w;
  }
  gl_FragColor=vec4(vec3(weight>0.?sum/weight:1.),1.);
 }`;
/** Multiplies the picture: the deepest corner keeps a good half of its light. */
const LAY='varying vec2 at;uniform sampler2D shades;void main(){float s=texture2D(shades,at).x;gl_FragColor=vec4(vec3(mix(.42,1.,smoothstep(0.,1.,s))),1.);}';

/** Whether the pictures are worked out without a graphics chip (SwiftShader, llvmpipe, WARP): there the shadows hold up all else for seconds. */
export function drawsInSoftware(gl:Pick<WebGL2RenderingContext,'getExtension'|'getParameter'|'RENDERER'>):boolean{
 const names=gl.getExtension('WEBGL_debug_renderer_info');
 return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(gl.getParameter(names?names.UNMASKED_RENDERER_WEBGL:gl.RENDERER)));
}

export interface ContactShadows {
 /**
  * Call after each picture: lays the kept shadows on it, or has them made once it stands still. `running`: a simulation moves the
  * bodies, so only a long rest (paused or at its end) counts as standing still.
  */
 after(camera:Camera,meshes:readonly Body[],running?:boolean):void;
 on:boolean;
 /** Whether the picture shown has its shadows. */
 readonly shown:boolean;
 dispose():void;
}
/**
 * How far a camera has to see for some balls (in its own frame: `z` ahead of it) and how far the shadows reach, in mm: a part of
 * the model's size, less when looking closely. Narrow limits, or the depths of the picture would be too coarse for a corner.
 */
export function shadowRange(camera:Camera,balls:readonly {z:number;radius:number}[]):{near:number;far:number;reach:number}{
 const from=Math.min(...balls.map(b=>b.z-b.radius)),to=Math.max(...balls.map(b=>b.z+b.radius)),ortho=camera instanceof T.OrthographicCamera;
 const far=Math.max(to+(to-from)*.01,camera.near*2),near=ortho?from-(to-from)*.01:Math.max(from-(to-from)*.01,far/4000,camera.near),middle=Math.max((near+far)/2,near);
 const height=ortho?(camera.top-camera.bottom)/camera.zoom:2*middle*Math.tan(T.MathUtils.degToRad(camera.fov/2))/camera.zoom;
 return {near,far,reach:Math.min(Math.max((to-from)*.08,1e-6),height*.07)};
}
/** `redraw` has the view drawn again. */
export function createContactShadows(renderer:T.WebGLRenderer,redraw:()=>void):ContactShadows{
 const scene=new T.Scene(),flat=new T.OrthographicCamera(-1,1,1,-1,0,1),quad=new T.Mesh(new T.PlaneGeometry(2,2));quad.frustumCulled=false;scene.add(quad);
 const material=(fragmentShader:string,uniforms:Record<string,T.IUniform>,more:T.ShaderMaterialParameters={})=>new T.ShaderMaterial({vertexShader:QUAD,fragmentShader,uniforms,depthTest:false,depthWrite:false,...more});
 let made:ReturnType<typeof make>|undefined,kept:number|undefined,wanted:number|undefined,timer:ReturnType<typeof setTimeout>|undefined,on=true,shown=false,ended=false,delay=SHADOW_DELAY,madeAt:number|undefined;
 function make(){
  const options={minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false},depths=new T.DepthTexture(1,1,T.UnsignedIntType);
  const normals=new T.WebGLRenderTarget(1,1,{...options,depthTexture:depths}),raw=new T.WebGLRenderTarget(1,1,{...options,depthBuffer:false}),even=new T.WebGLRenderTarget(1,1,{depthBuffer:false,generateMipmaps:false});
  const back=new T.Matrix4(),ahead=new T.Matrix4(),size=new T.Vector2(),radius={value:1};
  const common={depths:{value:depths},normals:{value:normals.texture},back:{value:back},size:{value:size},radius};
  return {normals,raw,even,back,ahead,size,radius,shade:material(SHADE,{...common,ahead:{value:ahead},points:{value:shadowSamples()}}),smooth:material(SMOOTH,{...common,shades:{value:raw.texture}}),
   lay:material(LAY,{shades:{value:even.texture}},{blending:T.CustomBlending,blendSrc:T.ZeroFactor,blendDst:T.SrcColorFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor,transparent:true,toneMapped:false})};
 }
 // One material per way of being cut open, or none.
 const plain=new T.MeshNormalMaterial({side:T.DoubleSide}),cut=new Map<T.Plane[],T.MeshNormalMaterial>();
 const pass=(m:T.Material,target:T.WebGLRenderTarget|null)=>{quad.material=m;renderer.setRenderTarget(target);renderer.render(scene,flat);};
 function work(view:Camera,meshes:readonly Body[]){
  made??=make();const {normals,raw,even,back,ahead,size,radius}=made;
  renderer.getDrawingBufferSize(size);
  // Half the points of a fine screen: the shadows are soft anyway.
  if(size.x*size.y>2_000_000)size.multiplyScalar(.5).floor();size.max(new T.Vector2(1,1));
  for(const target of [normals,raw,even])target.setSize(size.x,size.y);
  const bodies=meshes.filter(castsShadow),home=bodies[0]?.parent;if(!(home instanceof T.Scene))return false;
  const centre=new T.Vector3(),balls=bodies.map(mesh=>{if(!mesh.geometry.boundingSphere)mesh.geometry.computeBoundingSphere();const ball=mesh.geometry.boundingSphere!;centre.copy(ball.center).applyMatrix4(mesh.matrixWorld).applyMatrix4(view.matrixWorldInverse);return {z:-centre.z,radius:ball.radius*mesh.matrixWorld.getMaxScaleOnAxis()};}).filter(ball=>Number.isFinite(ball.z+ball.radius));
  if(!balls.length)return false;
  const {near,far,reach}=shadowRange(view,balls),camera=view.clone();camera.near=near;camera.far=far;camera.updateProjectionMatrix();camera.matrixWorld.copy(view.matrixWorld);camera.matrixWorldInverse.copy(view.matrixWorldInverse);camera.matrixWorldAutoUpdate=false;
  back.copy(camera.projectionMatrixInverse);ahead.copy(camera.projectionMatrix);radius.value=reach;
  const materials=bodies.map(mesh=>mesh.material),clear=new T.Color(),alpha=renderer.getClearAlpha();renderer.getClearColor(clear);
  for(const mesh of bodies){
   const planes=mesh.material.clippingPlanes;let m=plain;
   if(planes?.length){m=cut.get(planes)??new T.MeshNormalMaterial({side:T.DoubleSide,clippingPlanes:planes});cut.set(planes,m);}
   mesh.layers.enable(LAYER);mesh.material=m;
  }
  try{
   camera.layers.set(LAYER);renderer.setClearColor(0x8080ff,1);renderer.setRenderTarget(normals);
   // The bodies stay in the view's own scene; only they are on the layer.
   const background=home.background;home.background=null;try{renderer.render(home,camera);}finally{home.background=background;}
  }finally{
   bodies.forEach((mesh,i)=>{mesh.material=materials[i];mesh.layers.disable(LAYER);});renderer.setClearColor(clear,alpha);
   for(const planes of cut.keys())if(!materials.some(m=>m.clippingPlanes===planes)){cut.get(planes)!.dispose();cut.delete(planes);}
  }
  pass(made.shade,raw);pass(made.smooth,even);renderer.setRenderTarget(null);return true;
 }
 const halt=()=>{clearTimeout(timer);timer=undefined;};
 return {
  get on(){return on;},set on(value){if(on===value)return;on=value;halt();kept=madeAt=undefined;delay=SHADOW_DELAY;redraw();},
  get shown(){return shown;},
  after(camera,meshes,running=false){
   shown=false;if(!on||ended)return;
   const size=renderer.getDrawingBufferSize(new T.Vector2()),key=shadowKey(camera,[size.x,size.y],meshes);
   if(key===kept&&made){
    const clears=renderer.autoClear;renderer.autoClear=false;try{pass(made.lay,null);}finally{renderer.autoClear=clears;}
    shown=true;return;
   }
   if(madeAt!==undefined){delay=nextShadowDelay(delay,performance.now()-madeAt);madeAt=undefined;}
   // Already on its way for this very picture: a highlight in between does not put it off.
   if(timer!==undefined&&key===wanted)return;
   halt();wanted=key;
   const rested=()=>{timer=undefined;if(ended||!on)return;if(!work(camera,meshes))return;kept=key;madeAt=performance.now();redraw();};
   timer=setTimeout(rested,running?LONGEST_SHADOW_DELAY:delay);
  },
  dispose(){ended=true;halt();if(made)for(const part of [made.normals,made.raw,made.even,made.shade,made.smooth,made.lay])part.dispose();made?.normals.depthTexture?.dispose();plain.dispose();for(const m of cut.values())m.dispose();quad.geometry.dispose();},
 };
}
