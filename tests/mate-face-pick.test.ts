// SPDX-License-Identifier: BSD-3-Clause
// Picking mate faces in the 3D view: the exact `faces` operation with `faceMesh` returns each body's
// faces as triangles tagged with the face (by its position in the body's named-face list, -1 for a
// face without one of our names), in world millimetres; a ray from the camera names the face it meets
// first, over every body, and the face's stable name is what a mate stores.
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {createCadSession,createCommandRunner,createDocument,identityTransform,setLocale} from '@brickwright/cad-core';
import type {CadDocument,ExactCommandHost,MateBodyFaces} from '@brickwright/cad-core';
import {createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {faceAt,faceTargets,prepareFaces} from '../packages/editor/src/viewport-face-pick.js';

vi.setConfig({testTimeout:240_000});
let exact:ExactBackend;
beforeAll(async()=>{exact=await createExactBackend();},240_000);
afterAll(()=>setLocale('en'));
const host:ExactCommandHost={run:async request=>runExactRequest(exact,request)};
const faces=async(doc:CadDocument,ids:string[],faceMesh=true):Promise<MateBodyFaces[]>=>{
 const r=await host.run({operation:'faces',document:doc,bodies:ids,...(faceMesh?{faceMesh:true}:{})});
 if(r.operation!=='faces')throw new Error('faces');return [...r.bodies];
};
const rig=()=>{
 const s=createCadSession(createDocument('Pick'));
 const block=s.add({kind:'box',size:[40,40,10]},{name:'Block',transform:{...identityTransform(),position:[0,0,5]}});
 const bore=s.add({kind:'cylinder',radius:3,height:20,segments:48},{name:'Bore',transform:{...identityTransform(),position:[10,5,5]}});
 s.combine('subtract',[block,bore]);
 const base=s.state.document.roots[0];
 const lid=s.add({kind:'box',size:[20,20,4]},{name:'Lid',transform:{...identityTransform(),position:[0,0,30],rotation:[0,0,15]}});
 return {s,base,lid};
};
const triangleArea=(p:Float32Array,a:number,b:number,c:number)=>{
 const u=[0,1,2].map(j=>p[3*b+j]-p[3*a+j]),v=[0,1,2].map(j=>p[3*c+j]-p[3*a+j]);
 return Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])/2;
};

it('meshes every named face of each body in world millimetres, tagged by its place in the face list',async()=>{
 const {s,base,lid}=rig(),bodies=await faces(s.state.document,[base,lid]);
 for(const body of bodies){
  const mesh=body.mesh!;
  expect(mesh).toBeDefined();
  expect(mesh.face.length).toBe(mesh.indices.length/3);
  const area=new Array(body.faces.length).fill(0);
  for(let k=0;k<mesh.face.length;k++){
   const f=mesh.face[k];expect(f).toBeGreaterThanOrEqual(0);expect(f).toBeLessThan(body.faces.length);
   const [a,b,c]=[mesh.indices[3*k],mesh.indices[3*k+1],mesh.indices[3*k+2]];
   area[f]+=triangleArea(mesh.positions,a,b,c);
   // A planar face's triangles lie in its plane.
   const face=body.faces[f];
   if(face.surface==='plane')for(const v of [a,b,c])expect(Math.abs([0,1,2].reduce((sum,j)=>sum+(mesh.positions[3*v+j]-face.point[j])*face.normal[j],0))).toBeLessThan(1e-3);
  }
  // Each face's triangles cover it (curved faces to within the chord tolerance).
  body.faces.forEach((face,i)=>expect(Math.abs(area[i]-face.area)/face.area).toBeLessThan(.01));
 }
 // Without `faceMesh` the listing stays lean (the terminal, MCP and CLI never ask for triangles).
 expect((await faces(s.state.document,[base],false))[0].mesh).toBeUndefined();
});

it('names the face a ray meets first, over every body, and offers a tap point on each visible face',async()=>{
 const {s,base,lid}=rig(),bodies=await faces(s.state.document,[base,lid]),prepared=prepareFaces(bodies.map(b=>({body:b.id,mesh:b.mesh!})));
 const named=(id:string,i:number)=>bodies.find(b=>b.id===id)!.faces[i];
 // Straight down at a point the lid covers: the lid's top, not the base below it.
 let hit=faceAt(prepared,[5,-5,100],[0,0,-1])!;
 expect(hit.body).toBe(lid);expect(named(lid,hit.face).normal[2]).toBeCloseTo(1,9);expect(hit.distance).toBeCloseTo(100-32,4);
 // Straight up from under the base: its underside, then nothing of the lid in front of it.
 hit=faceAt(prepared,[-5,-5,-50],[0,0,1])!;
 expect(hit.body).toBe(base);expect(named(base,hit.face).normal[2]).toBeCloseTo(-1,9);
 // Down the bore, past the lid's edge: the bore's wall is a cylinder (a ray along its axis just
 // inside the wall meets the floor of nothing; aim at the wall from the side instead).
 hit=faceAt(prepared,[10,5,5],[1,0,0])!;
 expect(hit.body).toBe(base);expect(named(base,hit.face).surface).toBe('cylinder');
 expect(faceAt(prepared,[100,100,100],[0,0,1])).toBeUndefined();
 // Tap points seen from above (an orthographic view straight down): the lid's top and the parts of the
 // base's top the lid leaves uncovered; no undersides.
 const targets=faceTargets(prepared,p=>({origin:[p[0],p[1],1000],direction:[0,0,-1]}),p=>[p[0],-p[1]]);
 const seen=targets.map(target=>named(target.body,target.face));
 expect(targets.some(target=>target.body===lid&&named(lid,target.face).normal[2]>.99)).toBe(true);
 expect(targets.some(target=>target.body===base&&named(base,target.face).normal[2]>.99)).toBe(true);
 expect(seen.every(face=>face.surface!=='plane'||face.normal[2]>-.5)).toBe(true);
});

it('marks a face without one of our names (a fillet\'s round) as -1, so a tap on it cannot make a mate',async()=>{
 const s=createCadSession(createDocument('Rounded'),{kernels:[exactKernelIdentity]});
 const part=s.add({kind:'box',size:[20,10,5]},{name:'Bracket',transform:{...identityTransform(),position:[0,0,2.5]}});
 await createCommandRunner(s,{exact:host}).runAsync(`fillet 1 ${part}`);
 const doc=s.state.document,rounded=doc.roots.find(id=>doc.nodes[id].kind==='exact-feature')!;
 const [body]=await faces(doc,[rounded]);
 expect(body.unnamed).toBeGreaterThan(0);
 expect([...body.mesh!.face].some(f=>f<0)).toBe(true);
 expect([...body.mesh!.face].some(f=>f>=0)).toBe(true);
});
