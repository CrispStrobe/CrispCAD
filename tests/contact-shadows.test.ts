// SPDX-License-Identifier: BSD-3-Clause
// Soft shadows (packages/editor/src/contact-shadows.ts): when they are made anew, which bodies cast them, how far they reach.
import * as T from 'three';
import {expect,it} from 'vitest';
import {SHADOW_SAMPLES,castsShadow,shadowKey,shadowRange,shadowSamples} from '../packages/editor/src/contact-shadows.js';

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
