// SPDX-License-Identifier: BSD-3-Clause
// P23: the cases USD BRep 1.0.1 and 1.0.2 name in their changelogs. Kernel 0.1.14 was built on USD BRep 1.0.0, 0.1.15 on 1.0.2.
// What is right now has to stay right after an update; what is wrong now is `it.fails`, so a new kernel shows what it repairs.
// The same cases were run on USD BRep's own 1.0.0 and 1.0.2 (its Python package) on 2026-12-15; the results are in the comments.
import {beforeAll,describe,expect,it,vi} from 'vitest';
import {createSmlibKernel} from '@crispcad/exact-kernel';
import type {SmlibKernel,ExactSolid} from '@crispcad/exact-kernel';
vi.setConfig({testTimeout:120_000});
let k:SmlibKernel;
beforeAll(async()=>{k=await createSmlibKernel();},60_000);
const P=Math.PI,X=[1,0,0] as const,Y=[0,1,0] as const,Z=[0,0,1] as const;
const volume=(build:()=>ExactSolid)=>k.scope(()=>{const s=build();expect(k.isValid(s)).toBe(true);return k.volume(s);});
const near=(build:()=>ExactSolid,want:number,digits=6)=>expect(volume(build)/want).toBeCloseTo(1,digits);
const pipe=(r:number,h:number)=>k.cylinder(r,h),turned=(s:ExactSolid,axis:readonly [number,number,number],deg:number)=>k.rotate(s,axis,deg);
/** Two equal cylinders crossing at an angle share 16/3 r³ / sin(angle); three along the axes 8 (2 − √2) r³. */
const shared=(r:number,deg=90)=>16/3*r**3/Math.sin(deg*P/180),three=(r:number)=>8*(2-Math.SQRT2)*r**3;

describe('right',()=>{
 it.each([20,45,60,89.9])('two equal cylinders crossing at %s degrees',deg=>near(()=>k.union(pipe(5,80),turned(pipe(5,80),X,deg)),2*P*25*80-shared(5,deg)));
 it('two crossing cylinders, their seams anywhere, the pair placed anywhere',()=>{
  for(let i=0;i<12;i++){const deg=25+i*17.3%130,place=(s:ExactSolid)=>k.translate(turned(s,[Math.sin(i),Math.cos(2*i),1],i*47.3%360),[i*3.7,-i*5.1,i]);
   near(()=>place(k.union(turned(pipe(5,80),Z,i*137.5%360),turned(turned(pipe(5,80),Z,i*73.1%360),X,deg))),2*P*25*80-shared(5,deg));}
 });
 it('the common part of three cylinders along the axes',()=>near(()=>k.intersect(pipe(5,60),turned(pipe(5,60),X,90),turned(pipe(5,60),Y,90)),three(5),5));
 it('two pipes cut at the plane between them',()=>{for(const deg of [30,90,120]){const half=deg/2*P/180,cut=(side:number)=>k.translate(turned(k.box([200,200,200]),X,-deg/2),[0,100*Math.sin(half)*side,100*Math.cos(half)*side]);
  near(()=>k.union(k.subtract(pipe(5,80),cut(1)),k.subtract(turned(pipe(5,80),X,-deg),cut(-1))),2*P*25*40,5);}});
 it('a body joined with, and cut by, its mirror image (also from lofts and splines)',()=>{
  const loft=()=>k.loft([0,6,12].map((z,i)=>({profile:k.profile.polygon([[[0,i],[20-3*i,i],[20-3*i,10-i],[0,10-i]]]),at:[0,0,z] as [number,number,number]})),{ruled:false});
  const spline=()=>k.extrude(k.profile.path([0,0],[{kind:'line',to:[20,0]},{kind:'spline',through:[[25,5],[18,12],[0,10]]},{kind:'line',to:[0,0]}]),8);
  for(const make of [loft,spline]){const v=volume(make);near(()=>{const s=make();return k.union(s,k.mirror(s,X));},2*v);near(()=>{const s=make();return k.subtract(s,k.mirror(s,X));},v);}
 });
 it('a torus turned, mirrored, scaled, cut, and through STEP',()=>{
  const v=2*P*P*20*25;near(()=>turned(k.torus(20,5),[1,2,3],37),v);near(()=>k.mirror(k.torus(20,5),X),v);near(()=>k.scale(k.torus(20,5),[2,2,2]),8*v);
  near(()=>k.importStep(k.exportStep(turned(k.torus(20,5),[1,2,3],37))),v);near(()=>k.subtract(turned(k.torus(20,5),Z,37),k.translate(k.box([100,100,100]),[0,0,50])),v/2);
 });
 it('a thin disc turned and through STEP',()=>near(()=>k.importStep(k.exportStep(turned(k.cylinder(100,.01),[1,2,3],37))),P*1e4*.01));
 it('inward shells of a ball, a frustum and a half cylinder, and a box with an open top',()=>{
  near(()=>k.shell(k.sphere(10),1),4/3*P*271);
  near(()=>k.shell(k.box([20,30,10]),2,[0,0,1]),6000-16*26*8);
  const s=Math.hypot(10,30)/30,r=(z:number)=>20-10*z/30-s;near(()=>k.shell(k.cone(20,10,30),1),P*30/3*700-P*28/3*(r(1)**2+r(1)*r(29)+r(29)**2));
 });
 it('a shell where a rounded rim meets the open face is closed',()=>{
  const top=(s:ExactSolid)=>({edgeIndices:k.topology(s).edges.flatMap(e=>e.points.every(p=>Math.abs(p[2]-10)<1e-9)?[e.index]:[])});
  near(()=>{const b=k.box([30,30,20]);return k.shell(k.fillet(b,3,top(b)),1,[0,0,1]);},3183.658,5);
 });
 it('fillets down to a radius of 0.001',()=>{for(const r of [.1,.01,.001]){const a=10-2*r;near(()=>k.fillet(k.box([10,10,10]),r),a**3+6*r*a*a+3*P*r*r*a+4/3*P*r**3);}});
 it('a ball cut flush by a box, and a ball on a plate (two solids touching in a point)',()=>{near(()=>k.subtract(k.sphere(5),k.translate(k.box([10,10,10]),[0,0,5])),2/3*P*125);near(()=>k.union(k.sphere(5),k.translate(k.box([20,20,1]),[0,0,-5.5])),4/3*P*125+400);});
 // Wrong in 0.1.14 (0 of 30 seam positions right), repaired by USD BRep 1.0.1 ("three or more equal-radius cylinders whose axes
 // cross at one point"), so right since 0.1.15.
 it('three equal cylinders along the axes, joined, their seams anywhere',()=>{
  for(let i=0;i<12;i++)near(()=>k.union(turned(pipe(5,60),Z,i*137.5%360),turned(turned(pipe(5,60),Z,i*73.1%360),X,90),turned(turned(pipe(5,60),Z,i*31.7%360),Y,90)),3*P*25*60-3*shared(5)+three(5),5);
 });
 // 58 s in 0.1.14; a time limit of USD BRep 1.0.1.
 it('a fillet of radius 0.0001 on a 10 mm box, in seconds',()=>{const t=performance.now(),a=10-2e-4;near(()=>k.fillet(k.box([10,10,10]),1e-4),a**3+6e-4*a*a+3*P*1e-8*a+4/3*P*1e-12);expect(performance.now()-t).toBeLessThan(10_000);});
 it('a ball at the end of a pipe of its radius, its poles along the pipe',()=>{for(const r of [1,5,66])near(()=>k.union(k.translate(pipe(r,3*r),[0,0,-1.5*r]),k.sphere(r)),P*r*r*3*r+2/3*P*r**3);});
});

describe('still wrong in 0.1.15',()=>{
 // Right in USD BRep 1.0.0 and 1.0.2 itself: refused here by smlibwasm's own check of the result (0.1.14 and 0.1.15).
 it.fails('a ball at the end of a pipe, its poles across the pipe',()=>near(()=>k.union(k.translate(pipe(5,30),[0,0,-15]),turned(k.sphere(5),X,90)),P*25*30+2/3*P*125));
 // Still wrong in USD BRep 1.0.2 (−5.1 % joined at once, −98.7 % one by one); here 10 % too small and "valid". The check against the
 // mesh kernel refuses it (tests/exact-cross-check.test.ts).
 it.fails('a body, a pipe elbow with a ball in its corner, and a flange',()=>near(()=>k.union(k.translate(pipe(205,165),[-95,315,12.5]),k.translate(turned(pipe(66,205),X,90),[0,102.5,0]),k.sphere(66),k.translate(turned(pipe(66,65),Y,90),[32.5,0,0]),k.translate(turned(pipe(84,14),Y,90),[58,0,0])),24_572_474,2));
 it('the same elbow with the ball turned about its own centre is right',()=>near(()=>k.union(k.translate(pipe(205,165),[-95,315,12.5]),k.translate(turned(pipe(66,205),X,90),[0,102.5,0]),turned(k.sphere(66),[1,2,3],40),k.translate(turned(pipe(66,65),Y,90),[32.5,0,0]),k.translate(turned(pipe(84,14),Y,90),[58,0,0])),24_572_474,3));
 // A pipe lying on a plate touches it along a line: refused as not a solid. Right to refuse (it is not one), in every version.
 it('a pipe lying on a plate is refused',()=>expect(()=>k.scope(()=>k.union(turned(pipe(5,20),X,90),k.translate(k.box([20,20,1.5]),[0,0,-5.75])))).toThrow());
});
