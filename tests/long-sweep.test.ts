// SPDX-License-Identifier: BSD-3-Clause
// Pipes along smooth curves of many arcs on the exact kernel: the ends are pieces of their own, so that they can be rounded
// and bevelled, and what takes long to build is kept between requests without going stale.
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,sketchCurve} from '@brickwright/cad-core';
import type {CadSession,SpacePoint} from '@brickwright/cad-core';
import {EXACT_LIMITS_DESKTOP,createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

let exact:ExactBackend;
beforeAll(async()=>{exact=await createExactBackend();},120_000);
const smooth=(...points:[number,number,number][]):SpacePoint[]=>points.map(at=>({at,smooth:true as const}));
const WILD=smooth([0,0,0],[20,5,10],[30,25,20],[10,40,35],[0,30,50],[10,10,60],[30,0,60],[50,0,50]);
const host=()=>({run:async(request:Parameters<typeof runExactRequest>[1])=>runExactRequest(exact,request,0,{limits:EXACT_LIMITS_DESKTOP})});
function pipe(points:SpacePoint[],diameter=6,closed=false){
 const session=createCadSession(undefined,{kernels:[exactKernelIdentity]}),line=session.addSketch({kind:'space',id:'c',points,...(closed?{closed:true as const}:{})},{name:'Line'}),tube=session.addSweep({path:line,diameter},'Tube') as string;
 return {session,line,tube};
}
const measure=(session:CadSession,id?:string)=>exact.measure(session.state.document,id?[id]:undefined).bodies[0];
const lengthOf=(session:CadSession,id:string)=>{
 const {path}=sketchCurve(session.state.document,session.state.document.sketches![id]);let at=path.start,sum=0;
 for(const s of path.segments){
  if(s.kind==='line')sum+=Math.hypot(...s.to.map((v,i)=>v-at[i]));
  else{const chord=(a:readonly number[],b:readonly number[])=>Math.hypot(...a.map((v,i)=>v-b[i])),x=chord(at,s.via),y=chord(s.via,s.to),z=chord(at,s.to),area=Math.sqrt(Math.max(0,(x+y+z)*(-x+y+z)*(x-y+z)*(x+y-z)))/4,r=x*y*z/(4*area);sum+=2*r*(Math.asin(Math.min(1,x/2/r))+Math.asin(Math.min(1,y/2/r)));}
  at=s.to;
 }
 return sum;
};
/** What a round of radius r takes off the two rims of a rod of radius R (Pappus). */
const roundedOff=(R:number,r:number)=>{let sum=0;const n=20000;for(let i=0;i<n;i++){const x=(i+.5)/n*r;sum+=2*Math.PI*(R-r+x)*(r-Math.sqrt(r*r-x*x))*r/n;}return 2*sum;};

describe('a pipe along a smooth curve of many arcs',{timeout:120_000},()=>{
 it('is one solid with the volume area × length',()=>{
  const {session,line}=pipe(WILD),length=lengthOf(session,line);
  expect(sketchCurve(session.state.document,session.state.document.sketches![line]).path.segments.length).toBeGreaterThan(20);
  expect(measure(session).volume/(Math.PI*9*length)).toBeCloseTo(1,6);session.dispose();
 });
 it('can be rounded at its ends',async()=>{
  const {session}=pipe(WILD),before=measure(session).volume;
  await createCommandRunner(session,{exact:host()}).runAsync('fillet 1 Tube');
  expect(before-measure(session).volume).toBeCloseTo(roundedOff(3,1),2);session.dispose();
 });
 it('can be bevelled at its ends',async()=>{
  const {session}=pipe(WILD),before=measure(session).volume;
  await createCommandRunner(session,{exact:host()}).runAsync('chamfer 1 Tube');
  // The triangle 1 × 1 around each rim, its middle a third of the way in from the outside.
  expect(before-measure(session).volume).toBeCloseTo(2*.5*2*Math.PI*(3-1/3),2);session.dispose();
 });
 it('stays right along a closed smooth curve, which has no ends',()=>{
  const {session,line}=pipe(smooth([20,0,0],[14,14,0],[0,20,0],[-14,14,0],[-20,0,0],[-14,-14,0],[0,-20,0],[14,-14,0]),4,true);
  expect(measure(session).volume/(Math.PI*4*lengthOf(session,line))).toBeCloseTo(1,6);session.dispose();
 });
 it('takes a flat profile with its sides',()=>{
  const {session,line}=pipe(WILD),profile=session.addSketch({kind:'rectangle',id:'p',width:5,depth:3},{name:'Flat',plane:'XY'}),id=session.addSweep({path:line,profile},'Band') as string;
  expect(measure(session,id).volume/(15*lengthOf(session,line))).toBeCloseTo(1,4);session.dispose();
 });
});

describe('what is kept between requests',{timeout:120_000},()=>{
 it('gives the same again, and follows a change of the line',()=>{
  const {session,line}=pipe(WILD),first=measure(session);expect(measure(session)).toEqual(first);
  session.updateSketch(line,{profile:{kind:'space',id:'c',points:[...WILD.slice(0,-1),{at:[60,0,50],smooth:true}]}});
  const changed=measure(session).volume;expect(changed).toBeGreaterThan(first.volume+100);expect(changed/(Math.PI*9*lengthOf(session,line))).toBeCloseTo(1,6);
  session.undo();expect(measure(session)).toEqual(first);session.dispose();
 });
 it('does not hand a moved copy the place of the first',()=>{
  const {session,tube}=pipe(WILD),first=measure(session);
  session.update(tube,{transform:{...session.state.document.nodes[tube].transform,position:[100,0,0]}});
  const moved=measure(session);expect(moved.bounds.min[0]-first.bounds.min[0]).toBeCloseTo(100,6);expect(moved.volume).toBeCloseTo(first.volume,3);session.dispose();
 });
 it('names edges the same after a rebuild as when it was kept',async()=>{
  const {session,tube}=pipe(WILD),ask=(backend:ExactBackend)=>JSON.stringify(backend.edges(session.state.document,[tube]));
  const kept=ask(exact),fresh=await createExactBackend();expect(ask(exact)).toBe(kept);expect(ask(fresh)).toBe(kept);session.dispose();
 });
 it('drops the oldest when many pipes were asked for',()=>{
  for(let i=0;i<10;i++){const {session,line}=pipe([...WILD.slice(0,4),{at:[0,30,50+i]}],2);expect(measure(session).volume/(Math.PI*lengthOf(session,line))).toBeCloseTo(1,5);session.dispose();}
 });
});
