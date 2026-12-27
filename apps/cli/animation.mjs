// SPDX-License-Identifier: BSD-3-Clause
import {crc32} from 'node:zlib';
import {open} from 'node:fs/promises';
import {join} from 'node:path';
import {Matrix4} from 'three';
import {mechanismPose,planMechanism} from '@brickwright/cad-core';
import {planPath} from './motion-path.mjs';
import {motionMatrix} from './motion-review.mjs';
import {limitViolations} from './mechanical-sweep.mjs';
import {requireThat} from './assembly-script.mjs';

export function frameMotion(pose){
 return new Map([...pose].map(([id,m])=>[id,new Matrix4().set(...m,0,0,0,1)]));
}

// Allocate frames to segments, keeping every authored turning point even
// when the requested number of frame intervals isn't an exact multiple.
function pathFraction(i,n,segments){
 if(i===n-1)return 1;
 const boundary=k=>Math.round(k*(n-1)/segments);
 let k=0;
 while(boundary(k+1)<=i)k++;
 return (k+(i-boundary(k))/(boundary(k+1)-boundary(k)))/segments;
}

export async function planAnimation(kernel,doc,geometry,options,scenario,n,range,pathSpec){
 const frames=[];
 if(scenario){
  const {simulate}=await import('./scenarios.mjs');
  const capture=(world,step,total)=>{
   while(frames.length<n&&step===Math.round(frames.length*total/(n-1))){
    const motion=new Map();
    for(const body of geometry.bodies){
     if(body.hole||body.reference)continue;
     motion.set(body.id,motionMatrix(world,body.id));
    }
    frames.push({motion,value:world.time});
   }
  };
  const report=await simulate(kernel,doc,geometry,scenario,{capture,cache:options.cache,analytic:options.analytic});
  return {frames,unit:'s',passed:report.passed,issues:report.issues};
 }
 const path=pathSpec&&planPath(doc,geometry,pathSpec);
 const plan=path?{unit:'fraction',range:[0,1]}:planMechanism(doc,options.joint,range);
 if(path)requireThat(n>path.segments,'path-frames',{min:path.segments+1});
 else requireThat(!limitViolations(plan).length,'joint-limits');
 for(let i=0;i<n;i++){
  const value=path?pathFraction(i,n,path.segments):plan.range[0]+(plan.range[1]-plan.range[0])*i/(n-1);
  const pose=path?path.pose(value):{motion:mechanismPose(doc,plan,value)};
  const motion=frameMotion(pose.motion);
  frames.push({motion,value,values:pose.values});
 }
 return {frames,unit:plan.unit,passed:true,issues:[]};
}

function chunk(tag,bytes){
 const data=Buffer.alloc(12+bytes.length);
 data.writeUInt32BE(bytes.length);
 data.write(tag,4,'ascii');
 data.set(bytes,8);
 data.writeUInt32BE(crc32(data.subarray(4,-4)),data.length-4);
 return data;
}
// Studio produces full-size RGBA PNGs. Reuse compressed image data,
// keeping only the current frame in memory. All deltas are independently
// decodable, so no palette matching or disposal of previous frames is needed.
export async function animatedPng(out,paths,fps){
 const file=await open(join(out,'motion.png'),'wx');
 try{
  let seq=0,header;
  for(const [i,{path}] of paths.entries()){
   const input=await open(path,'r');
   let png;
   try{png=await input.readFile();}finally{await input.close();}
   const end=41+png.readUInt32BE(33);
   requireThat(png.toString('ascii',37,41)==='IDAT'&&png.toString('ascii',end+8,end+12)==='IEND','frame-format');
   if(!i){
    header=png.subarray(0,33);
    const control=Buffer.alloc(8);control.writeUInt32BE(paths.length);
    await file.writeFile(Buffer.concat([header,chunk('acTL',control)]));
   }
   requireThat(header.equals(png.subarray(0,33)),'frame-size');
   const frame=Buffer.alloc(26);
   frame.writeUInt32BE(seq++);frame.set(png.subarray(16,24),4);
   frame.writeUInt16BE(1,20);frame.writeUInt16BE(fps,22);
   await file.writeFile(chunk('fcTL',frame));
   if(!i)await file.writeFile(png.subarray(33,end+4));
   else{
    const index=Buffer.alloc(4);index.writeUInt32BE(seq++);
    await file.writeFile(chunk('fdAT',Buffer.concat([index,png.subarray(41,end)])));
   }
  }
  await file.writeFile(chunk('IEND',Buffer.alloc(0)));
 }finally{await file.close();}
}
