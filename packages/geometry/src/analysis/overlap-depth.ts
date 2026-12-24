// SPDX-License-Identifier: BSD-3-Clause
// How deep two bodies go into each other: the diameter of the largest ball that fits into the solid they share. The volume does
// not say it (a long press fit shares much and is a tenth of a millimetre deep), nor does the size of that solid.
// A ball that touches the inside of a face shrinks until nothing sticks into it; the largest ones are then moved to where they
// can grow. The result is the size of a ball that does fit, so it never says too much.

const SAMPLES=48,WORK=3_000_000;
/** `triangles`: closed, facing outwards, nine numbers each. 0 when there is nothing inside. */
export function overlapDepth(triangles:ArrayLike<number>):number{
 const count=Math.floor(triangles.length/9);if(count<4)return 0;
 const t=Float64Array.from(triangles),normal=new Float64Array(3*count),area=new Float64Array(count),middle=new Float64Array(3*count),reach=new Float64Array(count),lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<9*count;i++){const a=i%3;if(t[i]<lo[a])lo[a]=t[i];if(t[i]>hi[a])hi[a]=t[i];}
 const size=Math.hypot(hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2]);if(!(size>0&&size<Infinity))return 0;
 for(let i=0;i<count;i++){
  const o=9*i,ux=t[o+3]-t[o],uy=t[o+4]-t[o+1],uz=t[o+5]-t[o+2],vx=t[o+6]-t[o],vy=t[o+7]-t[o+1],vz=t[o+8]-t[o+2],x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx,l=Math.hypot(x,y,z);
  area[i]=l/2;if(l>0){normal[3*i]=x/l;normal[3*i+1]=y/l;normal[3*i+2]=z/l;}
  for(let a=0;a<3;a++)middle[3*i+a]=(t[o+a]+t[o+3+a]+t[o+6+a])/3;
  for(let j=0;j<3;j++)reach[i]=Math.max(reach[i],Math.hypot(t[o+3*j]-middle[3*i],t[o+3*j+1]-middle[3*i+1],t[o+3*j+2]-middle[3*i+2]));
 }
 // The nearest point of the surface to (x,y,z), in `near`; the distance, or `best` when nothing is nearer than that.
 const near=[0,0,0];
 const nearest=(x:number,y:number,z:number,best=Infinity)=>{
  for(let i=0;i<count;i++){
   const mx=x-middle[3*i],my=y-middle[3*i+1],mz=z-middle[3*i+2],far=best+reach[i];if(mx*mx+my*my+mz*mz>=far*far)continue;
   const o=9*i,nx=normal[3*i],ny=normal[3*i+1],nz=normal[3*i+2];let inside=area[i]>0;
   for(let j=0;j<3;j++){
    const p=o+3*j,q=o+3*((j+1)%3),ex=t[q]-t[p],ey=t[q+1]-t[p+1],ez=t[q+2]-t[p+2],wx=x-t[p],wy=y-t[p+1],wz=z-t[p+2];
    if((ey*wz-ez*wy)*nx+(ez*wx-ex*wz)*ny+(ex*wy-ey*wx)*nz>=0)continue;
    inside=false;const l=ex*ex+ey*ey+ez*ez,u=l?Math.max(0,Math.min(1,(ex*wx+ey*wy+ez*wz)/l)):0,d=Math.hypot(wx-u*ex,wy-u*ey,wz-u*ez);
    if(d<best){best=d;near[0]=t[p]+u*ex;near[1]=t[p+1]+u*ey;near[2]=t[p+2]+u*ez;}
   }
   if(inside){const d=(x-t[o])*nx+(y-t[o+1])*ny+(z-t[o+2])*nz;if(Math.abs(d)<best){best=Math.abs(d);near[0]=x-d*nx;near[1]=y-d*ny;near[2]=z-d*nz;}}
  }
  return best;
 };
 // The largest faces, and as many spread over all of them.
 const wanted=Math.min(count,Math.max(12,Math.min(SAMPLES,Math.floor(WORK/count/8)))),bySize=Array.from({length:count},(_,i)=>i).sort((a,b)=>area[b]-area[a]);
 const chosen=new Set(bySize.slice(0,Math.ceil(wanted/2)));for(let i=0;chosen.size<wanted&&i<wanted;i++)chosen.add(Math.floor((i+.5)*count/wanted));
 const balls:{at:[number,number,number];radius:number}[]=[],fine=1e-7*size;
 for(const i of chosen){
  if(!(area[i]>0))continue;const [px,py,pz]=[middle[3*i],middle[3*i+1],middle[3*i+2]],[nx,ny,nz]=[normal[3*i],normal[3*i+1],normal[3*i+2]];let r=size/2;
  for(let round=0;round<24;round++){
   if(nearest(px-nx*r,py-ny*r,pz-nz*r,r-fine)>=r-fine)break;
   const x=near[0]-px,y=near[1]-py,z=near[2]-pz,down=-(x*nx+y*ny+z*nz);if(!(down>fine*fine)){r=0;break;}
   const next=(x*x+y*y+z*z)/(2*down);if(!(next<r)){break;}r=next;
  }
  if(r>fine)balls.push({at:[px-nx*r,py-ny*r,pz-nz*r],radius:r});
 }
 let most=0;
 for(const ball of balls.sort((a,b)=>b.radius-a.radius).slice(0,3)){
  let {at}=ball,radius=nearest(...at),step=radius/2;
  // Never further than the ball reaches, so its middle stays inside.
  for(let turn=0;turn<90&&step>1e-5*radius;turn++){
   let better:[number,number,number]|undefined,larger=radius*(1+1e-8);
   for(let d=0;d<27;d++){if(d===13)continue;const x=d%3-1,y=Math.floor(d/3)%3-1,z=Math.floor(d/9)-1,l=step/Math.hypot(x,y,z),to:[number,number,number]=[at[0]+x*l,at[1]+y*l,at[2]+z*l],own=nearest(...to);if(own>larger){larger=own;better=to;}}
   if(better){at=better;radius=larger;}else step/=2;
  }
  most=Math.max(most,radius);
 }
 return 2*most;
}
