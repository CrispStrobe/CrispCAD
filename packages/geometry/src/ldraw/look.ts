// SPDX-License-Identifier: BSD-3-Clause
// Whether a repaired part still looks like its file: depth pictures of both from fourteen sides. A
// difference where the file shows the back of a face (a side its author left out) is an unfinished side
// that was closed; any other difference is a change of shape.
type Mesh={readonly verts:readonly (readonly number[])[];readonly faces:readonly (readonly [number,number,number,...unknown[]])[]};
const SIZE=168;
const VIEWS=[-1,0,1].flatMap(x=>[-1,0,1].flatMap(y=>[-1,0,1].map(z=>[x,y,z]))).filter(v=>{const n=Math.abs(v[0])+Math.abs(v[1])+Math.abs(v[2]);return n===1||n===3;}).map(([x,y,z])=>{const l=Math.hypot(x+0.013,y+0.007,z+0.011);return [(x+0.013)/l,(y+0.007)/l,(z+0.011)/l];});
interface Picture {readonly depth:Float32Array;/** 1: a back side is nearest. */readonly back:Uint8Array;/** The nearest face. */readonly face:Int32Array}
function picture({verts,faces}:Mesh,centre:readonly number[],scale:number,f:readonly number[]):Picture{
 const depth=new Float32Array(SIZE*SIZE).fill(-Infinity),back=new Uint8Array(SIZE*SIZE),face=new Int32Array(SIZE*SIZE).fill(-1),t=Math.abs(f[2])>0.9?[1,0,0]:[0,0,1];
 let r=[t[1]*f[2]-t[2]*f[1],t[2]*f[0]-t[0]*f[2],t[0]*f[1]-t[1]*f[0]];const l=Math.hypot(r[0],r[1],r[2]);r=r.map(x=>x/l);
 const u=[f[1]*r[2]-f[2]*r[1],f[2]*r[0]-f[0]*r[2],f[0]*r[1]-f[1]*r[0]];
 const X=new Float64Array(verts.length),Y=new Float64Array(verts.length),Z=new Float64Array(verts.length);
 verts.forEach((v,i)=>{const a=v[0]-centre[0],b=v[1]-centre[1],c=v[2]-centre[2];X[i]=SIZE/2+(a*r[0]+b*r[1]+c*r[2])*scale;Y[i]=SIZE/2+(a*u[0]+b*u[1]+c*u[2])*scale;Z[i]=a*f[0]+b*f[1]+c*f[2];});
 for(let index=0;index<faces.length;index++){
  const [i,j,k]=faces[index];
  const ax=X[i],ay=Y[i],bx=X[j]-ax,by=Y[j]-ay,cx=X[k]-ax,cy=Y[k]-ay,area=bx*cy-cx*by;if(Math.abs(area)<1e-9)continue;
  const x0=Math.max(0,Math.ceil(Math.min(ax,X[j],X[k]))),x1=Math.min(SIZE-1,Math.floor(Math.max(ax,X[j],X[k]))),y0=Math.max(0,Math.ceil(Math.min(ay,Y[j],Y[k]))),y1=Math.min(SIZE-1,Math.floor(Math.max(ay,Y[j],Y[k])));
  // (right, up, towards the eye) is right-handed: a face turned to the eye runs counter-clockwise.
  const away=area<0?1:0;
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const s=((x-ax)*cy-cx*(y-ay))/area,w=(bx*(y-ay)-(x-ax)*by)/area;if(s<-1e-4||w<-1e-4||s+w>1.0001)continue;
   const d=Z[i]+s*(Z[j]-Z[i])+w*(Z[k]-Z[i]),o=y*SIZE+x;
   // Of two faces in one place the one turned to the eye counts.
   if(d>depth[o]+1e-4||d>depth[o]-1e-4&&!away){depth[o]=Math.max(d,depth[o]);back[o]=away;face[o]=index;}
  }
 }
 return {depth,back,face};
}
export interface LookChange {
 /** Largest share of the part's picture, from any side, whose shape changed. */
 readonly shape:number;
 /** The same for places where the file shows the back of a face. */
 readonly unfinished:number;
 /** Faces of the repaired part that stand where the file shows something else. */
 readonly covering:ReadonlySet<number>;
}
/** Differences up to 0.25 mm in depth, and at outlines, do not count, nor do faces of the repaired part
 * from `sheets` on (sheets that got a thickness, which the report states). */
export function lookChange(file:Mesh,repaired:Mesh,sheets=Infinity):LookChange{
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const f of file.faces)for(let c=0;c<3;c++)for(let k=0;k<3;k++){const v=file.verts[f[c] as number][k];if(v<min[k])min[k]=v;if(v>max[k])max[k]=v;}
 const centre=min.map((v,k)=>(v+max[k])/2),radius=Math.hypot(...min.map((v,k)=>max[k]-v))/2;const covering=new Set<number>();if(!(radius>0))return {shape:0,unfinished:0,covering};
 const scale=SIZE/2/(radius*1.03),around=[1,-1,SIZE,-SIZE,SIZE+1,SIZE-1,1-SIZE,-1-SIZE];const tolerance=0.25;let shape=0,unfinished=0;
 for(const view of VIEWS){
  const a=picture(file,centre,scale,view),b=picture(repaired,centre,scale,view);let all=0,changed=0,closed=0;const here:number[]=[];
  for(let y=1;y<SIZE-1;y++)for(let o=y*SIZE+1,end=o+SIZE-2;o<end;o++){
   const d=a.depth[o],e=b.depth[o];if(d===-Infinity&&e===-Infinity)continue;all++;if(b.face[o]>=sheets)continue;
   if(Math.abs(d-e)<=tolerance||around.some(n=>Math.abs(a.depth[o+n]-e)<=tolerance||Math.abs(d-b.depth[o+n])<=tolerance))continue;
   if(a.back[o]&&d>-Infinity)closed++;else{changed++;if(e>d)here.push(b.face[o]);}
  }
  // A pixel or two is an outline that the neighbourhood did not catch.
  if(changed>2){shape=Math.max(shape,changed/all);for(const f of here)covering.add(f);}
  if(closed>2)unfinished=Math.max(unfinished,closed/all);
 }
 return {shape,unfinished,covering};
}
