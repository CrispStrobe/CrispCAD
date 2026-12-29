// SPDX-License-Identifier: BSD-3-Clause
// Build the packages first. Compare the same isolated pair in worlds with
// the production 0.1 mm and 2 mm speculative-contact settings.
import {readFileSync} from 'node:fs';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {createPhysicsWorld,prepareDocumentCollisions} from '@brickwright/cad-physics';
import {Vector3} from 'three';
import {compileAssembly} from '../apps/cli/assembly-script.mjs';
import {motionMatrix} from '../apps/cli/motion-review.mjs';

const kernel=await createGeometryKernel({wasmBinary:readFileSync(new URL('../node_modules/manifold-3d/manifold.wasm',import.meta.url))});
const velocities={
 clear:[260,550,0],
 graze:[260,550,0],
 hit:[260,0,0],
};
const round=x=>Math.round(x*1e6)/1e6;

function makePair(gap,kind){
 const {doc}=compileAssembly({
  title:'Isolated speculative contact probe',
  parts:{
   base:{shape:'box(20,20,10)',at:[500,0,0],static:true},
   slideA:{shape:'box(8,8,8)',at:[500,-20,0]},
   slideB:{shape:'box(8,8,8)',at:[500,20,0]},
   wall:{shape:'box(10,30,10)',static:true},
   moving:{shape:'box(10,10,10)'},
  },
  joints:{
   slideA:{kind:'slider',a:'base',b:'slideA',axis:[1,0,0],collide:false},
   slideB:{kind:'slider',a:'base',b:'slideB',axis:[1,0,0],collide:false},
  },
  simulation:{gravity:[0,0,0],ground:false,fixBase:false,selfCollisions:false},
 });
 const start=kernel.evaluate(doc);
 const wall=start.bodies.find(b=>b.id==='wall').bounds;
 const moving=start.bodies.find(b=>b.id==='moving').bounds;
 // The graze starts with 0.25 mm of overlap along Y. It clears the
 // wall edge before closing the X gap even in the closest test. The
 // direct hit aims at the middle of the wall.
 const midY=(wall.min[1]+wall.max[1]-moving.min[1]-moving.max[1])/2;
 doc.nodes.moving.transform.position=[
  wall.min[0]-moving.max[0]-gap,
  kind==='hit'?midY:wall.max[1]-moving.min[1]-.25,
  0,
 ];
 if(kind==='clear')doc.nodes.wall.transform.position=[0,-100,0];
 return doc;
}

const cases=[];
for(const solverHz of [200,400]){
 for(const gapMm of [.2,.8,1.5,2.4]){
  for(const [kind,velocity] of Object.entries(velocities)){
   const doc=makePair(gapMm,kind),geometry=kernel.evaluate(doc);
   const shapes=await prepareDocumentCollisions(doc,geometry,kernel);
   const {bounds:{min,max}}=geometry.bodies.find(b=>b.id==='moving');
   const centre=new Vector3(...min.map((v,i)=>(v+max[i])/2));
   const modes=[];
   for(const wide of [false,true]){
    // The distant mechanism has disabled contacts on both joints, and the
    // slides are parked well apart. Neither touches the isolated pair.
    const input={...doc,simulation:{...doc.simulation,selfCollisions:!wide}};
    const world=await createPhysicsWorld(input,geometry,shapes,{solverHz});
    const samples=[];
    try{
     world.setLinearVelocity('moving',velocity);
     for(let step=1;step<=solverHz*.03;step++){
      world.step();
      const displacement=centre.clone().applyMatrix4(motionMatrix(world,'moving')).sub(centre);
      samples.push({
       timeMs:round(step*1000/solverHz),
       displacementMm:displacement.toArray().map(round),
       speedMmS:world.linearVelocityMmS('moving').map(round),
      });
     }
    }finally{world.dispose();}
    modes.push({predictionMm:wide?2:.1,samples});
   }
   const peakDeltaMm=Math.max(...modes[0].samples.map(({displacementMm},i)=>
    Math.hypot(...displacementMm.map((x,axis)=>x-modes[1].samples[i].displacementMm[axis]))));
   const yClearanceAtXCrossingMm=kind==='graze'?round(gapMm*velocity[1]/velocity[0]-.25):undefined;
   cases.push({solverHz,gapMm,kind,velocity,yClearanceAtXCrossingMm,peakDeltaMm:round(peakDeltaMm),modes});
  }
 }
}
console.log(JSON.stringify({bodies:['moving','wall'],cases},null,2));
