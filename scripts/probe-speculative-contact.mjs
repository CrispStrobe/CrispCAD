// SPDX-License-Identifier: BSD-3-Clause
// Build the packages first. Compare the same isolated pair with and without
// the speculative-contact policy for a distant two-slider mechanism.
// By default stdout contains the raw JSON measurements. With --check, the
// report also lists the measured failures and the process exits 1 if any fail.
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
const check=process.argv.includes('--check');
// Allow small floating-point differences in sampled positions and velocities.
const displacementToleranceMm=.02;
const speedToleranceMmS=1;
// The centred hit retains 10% of its incoming X speed, in the opposite direction.
const reboundToleranceMmS=3;

function distance(a,b){
 return Math.hypot(...a.map((value,axis)=>value-b[axis]));
}

function checkCases(cases){
 const failures=[];
 for(const {solverHz,gapMm,kind,velocity,modes} of cases){
  const key={solverHz,gapMm,kind};
  function recordWorst(metric,tolerance,samples,compare,mechanismPolicyEnabled){
   const worst=samples.reduce((peak,sample,i)=>{
    const error=compare(sample,i);
    return !Number.isFinite(error)||error>peak.error?{timeMs:sample.timeMs,error}:peak;
   },{error:0});
   if(!Number.isFinite(worst.error)||worst.error>tolerance){
    failures.push({...key,mechanismPolicyEnabled,metric,timeMs:worst.timeMs,
     error:Number.isFinite(worst.error)?round(worst.error):null,tolerance});
   }
  }

  for(const {mechanismPolicyEnabled,samples} of modes){
   if(kind==='hit'){
    const final=samples.at(-1);
    const finalX=final.speedMmS[0];
    const expectedX=-velocity[0]*.1;
    if(!Number.isFinite(finalX)||Math.abs(finalX-expectedX)>reboundToleranceMmS){
     failures.push({...key,mechanismPolicyEnabled,metric:'finalXSpeedMmS',timeMs:final.timeMs,
      actual:finalX,expected:expectedX,tolerance:reboundToleranceMmS});
    }
   }else{
    recordWorst('freeDisplacementErrorMm',displacementToleranceMm,samples,
     ({timeMs,displacementMm})=>distance(displacementMm,velocity.map(speed=>speed*timeMs/1000)),
     mechanismPolicyEnabled);
    recordWorst('freeSpeedErrorMmS',speedToleranceMmS,samples,
     ({speedMmS})=>distance(speedMmS,velocity),mechanismPolicyEnabled);
   }
  }

  const [disabled,enabled]=modes;
  recordWorst('policyDisplacementDeltaMm',displacementToleranceMm,disabled.samples,
   ({displacementMm},i)=>distance(displacementMm,enabled.samples[i].displacementMm));
  recordWorst('policySpeedDeltaMmS',speedToleranceMmS,disabled.samples,
   ({speedMmS},i)=>distance(speedMmS,enabled.samples[i].speedMmS));
 }
 return {passed:failures.length===0,failures};
}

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
   for(const mechanismPolicyEnabled of [false,true]){
    // Disabling self-collisions enables the mechanism policy for the distant
    // sliders. Both joints already disable direct contact and the sliders
    // are parked well away from the isolated pair.
    const input={...doc,simulation:{...doc.simulation,selfCollisions:!mechanismPolicyEnabled}};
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
    // Retain predictionMm for archived reports. It describes the native
    // candidate search distance for this world, before per-pair validation.
    modes.push({predictionMm:mechanismPolicyEnabled?2:.1,mechanismPolicyEnabled,samples});
   }
   const peakDeltaMm=Math.max(...modes[0].samples.map(({displacementMm},i)=>
    distance(displacementMm,modes[1].samples[i].displacementMm)));
   const yClearanceAtXCrossingMm=kind==='graze'?round(gapMm*velocity[1]/velocity[0]-.25):undefined;
   cases.push({solverHz,gapMm,kind,velocity,yClearanceAtXCrossingMm,peakDeltaMm:round(peakDeltaMm),modes});
  }
 }
}
const report={bodies:['moving','wall'],cases};
if(check){
 report.check=checkCases(cases);
 if(!report.check.passed)process.exitCode=1;
}
console.log(JSON.stringify(report,null,2));
