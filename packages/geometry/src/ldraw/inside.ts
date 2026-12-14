// SPDX-License-Identifier: BSD-3-Clause
// Point queries on a triangle mesh that need not be closed: how often it winds around a point (about 1
// inside, 0 outside, between them near an opening) and whether a point lies on one of its faces. A
// bounding-box tree answers both; far groups of triangles count as one dipole, after the idea of Barill
// et al., "Fast Winding Numbers for Soups and Clouds" (2018). Original code.

/** Boxes of at most this many triangles are not split further. */
const LEAF=8;
/** A group counts as one dipole from this many of its radii away (error of the sum about 0.01). */
const FAR=2.5;
/** Directions spread evenly over the sphere (a Fibonacci sphere, turned off the axes). */
export const DIRECTIONS:readonly (readonly number[])[]=Array.from({length:96},(_,i)=>{const z=1-(2*i+1)/96,r=Math.sqrt(1-z*z),a=i*Math.PI*(3-Math.sqrt(5))+0.37;return [r*Math.cos(a),r*Math.sin(a),z];});
export class InsideQuery{
 private readonly tri:Float64Array;
 /** Per node: box (6), centre of area (3), summed normal × area (3), radius around the centre. */
 private readonly node:number[]=[];
 /** Per node: first triangle, count (0: inner node), right child (the left one follows its parent). */
 private readonly link:number[]=[];
 readonly count:number;
 constructor({verts,faces}:{readonly verts:readonly (readonly number[])[];readonly faces:readonly (readonly [number,number,number,...unknown[]])[]}){
  const n=faces.length,mid=new Float64Array(n*3),order=Int32Array.from({length:n},(_,i)=>i),source=new Float64Array(n*9);
  faces.forEach((f,i)=>{for(let c=0;c<3;c++)for(let k=0;k<3;k++){const v=verts[f[c] as number][k];source[i*9+c*3+k]=v;mid[i*3+k]+=v/3;}});
  this.count=n;this.tri=new Float64Array(n*9);
  const build=(from:number,to:number)=>{
   const id=this.link.length/3,box=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity],centre=[0,0,0],dipole=[0,0,0];let area=0;
   for(let i=from;i<to;i++){
    const t=order[i]*9,T=source;
    for(let c=0;c<3;c++)for(let k=0;k<3;k++){const v=T[t+c*3+k];if(v<box[k])box[k]=v;if(v>box[k+3])box[k+3]=v;}
    const ux=T[t+3]-T[t],uy=T[t+4]-T[t+1],uz=T[t+5]-T[t+2],wx=T[t+6]-T[t],wy=T[t+7]-T[t+1],wz=T[t+8]-T[t+2],x=(uy*wz-uz*wy)/2,y=(uz*wx-ux*wz)/2,z=(ux*wy-uy*wx)/2,a=Math.hypot(x,y,z);
    dipole[0]+=x;dipole[1]+=y;dipole[2]+=z;area+=a;for(let k=0;k<3;k++)centre[k]+=mid[order[i]*3+k]*a;
   }
   for(let k=0;k<3;k++)centre[k]=area?centre[k]/area:(box[k]+box[k+3])/2;
   const radius=Math.hypot(...[0,1,2].map(k=>Math.max(centre[k]-box[k],box[k+3]-centre[k])));
   this.node.push(...box,...centre,...dipole,radius);this.link.push(from,to-from,0);
   if(to-from<=LEAF)return;
   const size=[0,1,2].map(k=>box[k+3]-box[k]),axis=size.indexOf(Math.max(...size)),half=(from+to)>>1;
   order.subarray(from,to).sort((a,b)=>mid[a*3+axis]-mid[b*3+axis]);
   this.link[id*3+1]=0;build(from,half);this.link[id*3+2]=this.link.length/3;build(half,to);
  };
  if(n)build(0,n);
  order.forEach((from,to)=>this.tri.set(source.subarray(from*9,from*9+9),to*9));
 }
 /** How often the mesh winds around a point. */
 winding(p:readonly number[]):number{
  if(!this.count)return 0;
  const {tri:T,node:N,link:L}=this,[x,y,z]=p,stack=[0];let sum=0;
  while(stack.length){
   const id=stack.pop()!,o=id*13,dx=N[o+6]-x,dy=N[o+7]-y,dz=N[o+8]-z,d2=dx*dx+dy*dy+dz*dz,r=N[o+12]*FAR;
   if(d2>r*r){sum+=(dx*N[o+9]+dy*N[o+10]+dz*N[o+11])/(d2*Math.sqrt(d2));continue;}
   const count=L[id*3+1];
   if(!count){stack.push(id+1,L[id*3+2]);continue;}
   for(let i=L[id*3],end=i+count;i<end;i++){
    const t=i*9,ax=T[t]-x,ay=T[t+1]-y,az=T[t+2]-z,bx=T[t+3]-x,by=T[t+4]-y,bz=T[t+5]-z,cx=T[t+6]-x,cy=T[t+7]-y,cz=T[t+8]-z;
    const la=Math.sqrt(ax*ax+ay*ay+az*az),lb=Math.sqrt(bx*bx+by*by+bz*bz),lc=Math.sqrt(cx*cx+cy*cy+cz*cz);
    sum+=2*Math.atan2(ax*(by*cz-bz*cy)-ay*(bx*cz-bz*cx)+az*(bx*cy-by*cx),la*lb*lc+(ax*bx+ay*by+az*bz)*lc+(bx*cx+by*cy+bz*cz)*la+(cx*ax+cy*ay+cz*az)*lb);
   }
  }
  return sum/(4*Math.PI);
 }
 /** The nearest triangle a ray from a point meets: how far, and whether from its back. With `any`, the
  * first one found will do. */
 ray(p:readonly number[],d:readonly number[],any=false):{far:number;back:boolean}|null{
  if(!this.count)return null;
  const {tri:T,node:N,link:L}=this,[x,y,z]=p,[dx,dy,dz]=d,stack=[0];let best:{far:number;back:boolean}|null=null;
  while(stack.length){
   const id=stack.pop()!,o=id*13;let t0=0,t1=best?best.far:Infinity;
   for(let k=0;k<3;k++){
    const at=p[k],along=d[k],lo=N[o+k],hi=N[o+k+3];
    if(Math.abs(along)<1e-12){if(at<lo||at>hi){t1=-1;break;}continue;}
    const a=(lo-at)/along,b=(hi-at)/along;t0=Math.max(t0,Math.min(a,b));t1=Math.min(t1,Math.max(a,b));
   }
   if(t1<t0-1e-9)continue;
   const count=L[id*3+1];
   if(!count){stack.push(id+1,L[id*3+2]);continue;}
   for(let i=L[id*3],end=i+count;i<end;i++){
    const t=i*9,ux=T[t+3]-T[t],uy=T[t+4]-T[t+1],uz=T[t+5]-T[t+2],wx=T[t+6]-T[t],wy=T[t+7]-T[t+1],wz=T[t+8]-T[t+2];
    const hx=dy*wz-dz*wy,hy=dz*wx-dx*wz,hz=dx*wy-dy*wx,det=ux*hx+uy*hy+uz*hz;if(Math.abs(det)<1e-14)continue;
    const sx=x-T[t],sy=y-T[t+1],sz=z-T[t+2],u=(sx*hx+sy*hy+sz*hz)/det;if(u<-1e-6||u>1+1e-6)continue;
    const qx=sy*uz-sz*uy,qy=sz*ux-sx*uz,qz=sx*uy-sy*ux,v=(dx*qx+dy*qy+dz*qz)/det;if(v<-1e-6||u+v>1+1e-6)continue;
    const far=(wx*qx+wy*qy+wz*qz)/det;
    if(far>1e-6&&(!best||far<best.far)){best={far,back:det<0};if(any)return best;}
   }
  }
  return best;
 }
 /** Whether a point lies within `far` of a triangle. */
 near(p:readonly number[],far:number):boolean{
  if(!this.count)return false;
  const {tri:T,node:N,link:L}=this,[x,y,z]=p,stack=[0];
  while(stack.length){
   const id=stack.pop()!,o=id*13;
   if(x<N[o]-far||y<N[o+1]-far||z<N[o+2]-far||x>N[o+3]+far||y>N[o+4]+far||z>N[o+5]+far)continue;
   const count=L[id*3+1];
   if(!count){stack.push(id+1,L[id*3+2]);continue;}
   for(let i=L[id*3],end=i+count;i<end;i++){
    const t=i*9,ux=T[t+3]-T[t],uy=T[t+4]-T[t+1],uz=T[t+5]-T[t+2],wx=T[t+6]-T[t],wy=T[t+7]-T[t+1],wz=T[t+8]-T[t+2];
    let nx=uy*wz-uz*wy,ny=uz*wx-ux*wz,nz=ux*wy-uy*wx;const l=Math.sqrt(nx*nx+ny*ny+nz*nz);if(!l)continue;nx/=l;ny/=l;nz/=l;
    if(Math.abs((x-T[t])*nx+(y-T[t+1])*ny+(z-T[t+2])*nz)>far)continue;
    let inside=true;
    for(let c=0;c<3&&inside;c++){
     const s=t+c*3,e=t+(c+1)%3*3,ex=T[e]-T[s],ey=T[e+1]-T[s+1],ez=T[e+2]-T[s+2],qx=x-T[s],qy=y-T[s+1],qz=z-T[s+2];
     if((ey*qz-ez*qy)*nx+(ez*qx-ex*qz)*ny+(ex*qy-ey*qx)*nz<-far*Math.sqrt(ex*ex+ey*ey+ez*ez))inside=false;
    }
    if(inside)return true;
   }
  }
  return false;
 }
}
