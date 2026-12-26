// SPDX-License-Identifier: BSD-3-Clause
// Soft shadows (packages/editor/src/contact-shadows.ts): when they are made anew, which bodies cast them, how far they reach.
import * as T from 'three';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {LONGEST_SHADOW_DELAY,SHADOW_DELAY,SHADOW_SAMPLES,castsShadow,createContactShadows,drawsInSoftware,nextShadowDelay,shadowKey,shadowRange,shadowSamples} from '../packages/editor/src/contact-shadows.js';

const body=(more:T.MeshStandardMaterialParameters={})=>{const mesh=new T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>(new T.BoxGeometry(10,10,10),new T.MeshStandardMaterial(more));mesh.matrixAutoUpdate=false;mesh.updateMatrixWorld();return mesh;};
const camera=()=>{const c=new T.PerspectiveCamera(42,1.5,.1,200000);c.position.set(0,-300,0);c.lookAt(0,0,0);c.updateMatrixWorld();return c;};

it('keeps the shadows while nothing moves, whatever is highlighted',()=>{
 const c=camera(),a=body(),b=body(),key=()=>shadowKey(c,[800,600],[a,b]),first=key();
 expect(key()).toBe(first);expect(Number.isSafeInteger(first)).toBe(true);a.material.emissive.set('#433317');a.material.color.set('#ff0000');expect(key()).toBe(first);
});
it('makes them anew for the camera, the size, a move, another shape, a cut and a hidden body',()=>{
 const c=camera(),a=body(),b=body(),seen=new Set<number>(),note=(size=[800,600])=>{const n=seen.size;seen.add(shadowKey(c,size,[a,b]));expect(seen.size).toBe(n+1);};
 note();note([801,600]);c.position.x=.001;c.updateMatrixWorld();note();c.zoom=1.1;c.updateProjectionMatrix();note();
 a.matrix.makeTranslation(1e-6,0,0);a.updateMatrixWorld(true);note();a.geometry=new T.BoxGeometry(10,10,11);note();a.geometry.getAttribute('position').needsUpdate=true;note();
 const plane=new T.Plane(new T.Vector3(1,0,0),2);a.material.clippingPlanes=[plane];note();plane.constant=3;note();b.visible=false;note();
});
it('leaves out what one sees through',()=>{
 expect(castsShadow(body())).toBe(true);expect(castsShadow(body({transparent:true,opacity:.3}))).toBe(false);
 const sheet=body();sheet.userData.sheet=true;expect(castsShadow(sheet)).toBe(false);const hidden=body();hidden.visible=false;expect(castsShadow(hidden)).toBe(false);
});
it('sees as far as the bodies and no further, in front of the camera and inside them',()=>{
 const c=camera(),far=shadowRange(c,[{z:300,radius:10},{z:330,radius:5}]);
 expect(far.near).toBeGreaterThan(288);expect(far.near).toBeLessThan(290);expect(far.far).toBeGreaterThan(335);expect(far.far).toBeLessThan(337);expect(far.reach).toBeCloseTo(45*.08,6);
 const inside=shadowRange(c,[{z:5,radius:100}]);expect(inside.near).toBeGreaterThan(0);expect(inside.near).toBeLessThan(.2);expect(inside.far).toBeGreaterThan(105);
 // Looking closely: a part of the picture's height, not of the model.
 c.zoom=50;expect(shadowRange(c,[{z:300,radius:10},{z:330,radius:5}]).reach).toBeLessThan(.4);
 const flat=new T.OrthographicCamera(-50,50,50,-50,.1,1000);expect(shadowRange(flat,[{z:0,radius:20}])).toMatchObject({near:expect.closeTo(-20.4,6),far:expect.closeTo(20.4,6),reach:expect.closeTo(3.2,6)});
});
it('looks at points in the half ball above the surface',()=>{
 const points=shadowSamples();expect(points).toHaveLength(SHADOW_SAMPLES);for(const p of points){expect(p.z).toBeGreaterThan(0);expect(p.length()).toBeLessThanOrEqual(1);}
 const middle=points.reduce((sum,p)=>sum.add(p),new T.Vector3()).divideScalar(points.length);expect(Math.hypot(middle.x,middle.y)).toBeLessThan(.12);
});

describe('when they are made',()=>{
 beforeEach(()=>{vi.useFakeTimers();});afterEach(()=>{vi.useRealTimers();});
 /** A view whose renderer only counts how often the bodies were drawn for shadows. */
 const view=()=>{
  const scene=new T.Scene(),c=camera(),a=body();scene.add(a);let made=0;
  const renderer={autoClear:true,render:(what:T.Scene)=>{if(what===scene)made++;},setRenderTarget(){},setClearColor(){},getClearAlpha:()=>1,getClearColor:(to:T.Color)=>to,getDrawingBufferSize:(to:T.Vector2)=>to.set(80,60)};
  const shadows=createContactShadows(renderer as unknown as T.WebGLRenderer,()=>draw());let running=false,x=0;
  const draw=()=>shadows.after(c,[a],running);
  return {shadows,draw,made:()=>made,run:(value:boolean)=>{running=value;},
   /** `count` pictures of a moving body, `gap` ms apart. */
   move(count:number,gap:number){for(let i=0;i<count;i++){a.matrix.makeTranslation(++x,0,0);a.updateMatrixWorld(true);draw();vi.advanceTimersByTime(gap);}}};
 };
 it('once, soon after the last movement, and keeps them',()=>{
  const v=view();v.move(30,16);expect(v.made()).toBe(0);expect(v.shadows.shown).toBe(false);
  vi.advanceTimersByTime(SHADOW_DELAY);expect(v.made()).toBe(1);expect(v.shadows.shown).toBe(true);
  for(let i=0;i<5;i++){v.draw();vi.advanceTimersByTime(500);}expect(v.made()).toBe(1);expect(v.shadows.shown).toBe(true);
 });
 it('hardly ever while a slow device turns the view, and soon again after a rest',()=>{
  const v=view();v.move(40,600);expect(v.made()).toBeLessThanOrEqual(2);
  vi.advanceTimersByTime(LONGEST_SHADOW_DELAY);const rested=v.made();expect(v.shadows.shown).toBe(true);
  vi.advanceTimersByTime(2000);v.move(1,0);vi.advanceTimersByTime(SHADOW_DELAY);expect(v.made()).toBe(rested+1);expect(v.shadows.shown).toBe(true);
 });
 it('never between the pictures of a running simulation, but once it is paused',()=>{
  const v=view();v.run(true);v.move(20,1000);expect(v.made()).toBe(0);vi.advanceTimersByTime(LONGEST_SHADOW_DELAY);expect(v.made()).toBe(1);expect(v.shadows.shown).toBe(true);
 });
 it('not when switched off or gone',()=>{
  const v=view();v.move(1,0);v.shadows.on=false;vi.advanceTimersByTime(5000);expect(v.made()).toBe(0);
  v.shadows.on=true;vi.advanceTimersByTime(SHADOW_DELAY);expect(v.made()).toBe(1);v.move(1,0);v.shadows.dispose();vi.advanceTimersByTime(5000);expect(v.made()).toBe(1);
 });
 it('waits twice as long after each vain attempt, up to a limit',()=>{
  let delay=SHADOW_DELAY;const seen=[];for(let i=0;i<5;i++)seen.push(delay=nextShadowDelay(delay,100));expect(seen).toEqual([360,720,1440,1440,1440]);expect(nextShadowDelay(1440,1000)).toBe(SHADOW_DELAY);
 });
});
it('knows a view without a graphics chip',()=>{
 const gl=(masked:string,name?:string)=>({RENDERER:1,getExtension:()=>name===undefined?null:{UNMASKED_RENDERER_WEBGL:2},getParameter:(what:number)=>what===2?name:masked}) as unknown as WebGL2RenderingContext;
 for(const name of ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)','llvmpipe (LLVM 17.0.6, 256 bits)','ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0)'])expect(drawsInSoftware(gl('WebKit WebGL',name)),name).toBe(true);
 for(const name of ['ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)','Apple GPU','ANGLE (Intel, Mesa Intel(R) UHD Graphics 620)','Mali-G78'])expect(drawsInSoftware(gl('WebKit WebGL',name)),name).toBe(false);
 expect(drawsInSoftware(gl('Apple GPU'))).toBe(false);expect(drawsInSoftware(gl('llvmpipe'))).toBe(true);
});
