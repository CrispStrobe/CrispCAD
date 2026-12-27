// SPDX-License-Identifier: BSD-3-Clause
import {t} from '@brickwright/cad-core';
import type initJolt from 'jolt-physics/wasm-compat';
import type {MassProperties} from './mass.js';

type Jolt=Awaited<ReturnType<typeof initJolt>>;
type Motion=InstanceType<Jolt['MotionProperties']>;

// Small absolute SI moments can cause the native diagonalization to
// silently substitute an isotropic inertia of 0.4 * mass on all axes.
// Scale both quantities by the same power of two for decomposition.
// This preserves the radii of gyration and the principal directions.
export function setBodyMass(J:Jolt,settings:InstanceType<Jolt['BodyCreationSettings']>,mass:MassProperties){
 const I=mass.inertiaKgM2;
 const largest=Math.max(I[0][0],I[1][1],I[2][2]);
 const scale=2**Math.max(0,-Math.floor(Math.log2(largest)));
 const scaledMass=Math.fround(mass.massKg*scale);
 if(!(scaledMass>0&&Number.isFinite(scaledMass)))throw new Error(t('Invalid solid inertia'));
 const mp=new J.MassProperties(),matrix=new J.Mat44();
 const column=new J.Vec3(),end=new J.Vec4(0,0,0,1);
 try{
  mp.mMass=scaledMass;
  for(let i=0;i<3;i++){
   column.Set(I[0][i]*scale,I[1][i]*scale,I[2][i]*scale);
   matrix.SetColumn3(i,column);
  }
  matrix.SetColumn4(3,end);
  mp.mInertia=matrix;
  settings.mOverrideMassProperties=J.EOverrideMassProperties_MassAndInertiaProvided;
  settings.mMassPropertiesOverride=mp;
 }finally{J.destroy(end);J.destroy(column);J.destroy(matrix);J.destroy(mp);}
 return scale;
}

// Read back the live principal moments and axes after restoring SI units.
// Compare in the original CAD frame, independent of eigenvector ordering,
// signs and rotations within a repeated eigenspace.
export function restoreBodyMass(motion:Motion,mass:MassProperties,scale:number,id:string){
 if(scale!==1)motion.ScaleToMass(mass.massKg);
 const massKg=1/motion.GetInverseMass();
 const d=motion.GetInverseInertiaDiagonal();
 const principalKgM2=[1/d.GetX(),1/d.GetY(),1/d.GetZ()];
 const q=motion.GetInertiaRotation(),x=q.GetX(),y=q.GetY(),z=q.GetZ(),w=q.GetW();
 const R=[
  [1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],
  [2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],
  [2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)],
 ];
 let square=0,error=0;
 for(let i=0;i<3;i++)for(let j=0;j<3;j++){
  const wanted=mass.inertiaKgM2[i][j];
  let actual=0;
  for(let k=0;k<3;k++)actual+=R[i][k]*principalKgM2[k]*R[j][k];
  square+=wanted*wanted;
  error+=(actual-wanted)**2;
 }
 const relativeError=Math.sqrt(error/square);
 if(!(relativeError<=1e-4&&Math.abs(massKg/mass.massKg-1)<=1e-5&&principalKgM2.every(v=>v>0))){
  throw new Error(id+': '+t('Invalid solid inertia'));
 }
 return {body:id,massKg,principalKgM2,relativeError};
}
