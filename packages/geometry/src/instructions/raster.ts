// SPDX-License-Identifier: BSD-3-Clause
// Pictures for building instructions: an orthographic software rasteriser with a z-buffer, soft flat
// shading in each part's colour, dark outlines where faces meet at a crease, where parts meet and around
// the outline, and a coloured rim around the parts that are new in a step. Original code; the outlines
// come from the picture itself (patches of faces that meet at less than a crease angle), so they need no
// edge lines from the file and work for every body, LDraw part or not.

/** One mesh to draw, in world millimetres (Z up). */
export interface RasterMesh {
 readonly id:string;
 readonly positions:ArrayLike<number>;
 readonly indices:ArrayLike<number>;
 /** #rrggbb. */
 readonly color:string;
 /** `new`: highlighted; `old`: built before, drawn a little paler; `plain`: as it is. */
 readonly style?:'new'|'old'|'plain';
}
export interface RasterView {
 /** Towards the viewer. */
 readonly eye:readonly [number,number,number];
 readonly up?:readonly [number,number,number];
}
export interface RasterOptions {
 readonly width:number;readonly height:number;
 /** Background #rrggbb. */
 readonly background:string;
 /** Colour of the rim around new parts. */
 readonly highlight?:string;
 /** World box the picture is fitted to (default: the meshes'); fixed across steps so the model does not jump. */
 readonly fit?:{readonly min:readonly number[];readonly max:readonly number[]};
 /** Millimetres per pixel (overrides the fit's scale; keeps parts at one scale). */
 readonly mmPerPixel?:number;
 /** Share of the picture left empty at the sides (default 0.06). */
 readonly margin?:number;
 /** Supersampling per axis (default 2). */
 readonly supersample?:number;
 /** Outline width in output pixels (default 1.4). */
 readonly line?:number;
}
export const DEFAULT_VIEW:RasterView={eye:[-1,-1.35,1.05],up:[0,0,1]};
/** Faces meeting at more than this are drawn with a line between them (degrees). */
const CREASE_DEGREES=32;

const norm=(v:number[])=>{const l=Math.hypot(v[0],v[1],v[2])||1;return [v[0]/l,v[1]/l,v[2]/l];};
const cross=(a:readonly number[],b:readonly number[])=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export function rgbOf(hex:string):[number,number,number]{const m=/^#?([0-9a-f]{6})$/i.exec(hex);const n=m?parseInt(m[1],16):0xa0a5a9;return [(n>>16)&255,(n>>8)&255,n&255];}
const luminance=([r,g,b]:readonly number[])=>(0.2126*r+0.7152*g+0.0722*b)/255;

interface Prepared {normals:Float32Array;patches:Int32Array;patchCount:number}
const prepared=new WeakMap<object,Prepared>();
/** Per triangle: its normal, and its patch (triangles that meet at less than the crease angle across a shared edge). */
function prepare(mesh:RasterMesh):Prepared{
 const key=mesh.indices as unknown as object,known=prepared.get(key);
 if(known)return known;
 const P=mesh.positions,I=mesh.indices,n=Math.floor(I.length/3),normals=new Float32Array(n*3);
 for(let t=0;t<n;t++){
  const a=I[t*3]*3,b=I[t*3+1]*3,c=I[t*3+2]*3;
  const u=[P[b]-P[a],P[b+1]-P[a+1],P[b+2]-P[a+2]],v=[P[c]-P[a],P[c+1]-P[a+1],P[c+2]-P[a+2]],nn=norm(cross(u,v));
  normals[t*3]=nn[0];normals[t*3+1]=nn[1];normals[t*3+2]=nn[2];
 }
 // Vertices are matched by position (meshes may repeat a vertex per face).
 const vkey=new Map<string,number>(),vid=new Int32Array(P.length/3);
 for(let i=0;i<P.length/3;i++){const k=`${Math.round(P[i*3]*1e3)},${Math.round(P[i*3+1]*1e3)},${Math.round(P[i*3+2]*1e3)}`;let id=vkey.get(k);if(id===undefined)vkey.set(k,id=vkey.size);vid[i]=id;}
 const edges=new Map<string,number[]>();
 for(let t=0;t<n;t++)for(let e=0;e<3;e++){const a=vid[I[t*3+e]],b=vid[I[t*3+(e+1)%3]],k=a<b?`${a},${b}`:`${b},${a}`;const list=edges.get(k);if(list)list.push(t);else edges.set(k,[t]);}
 const parent=new Int32Array(n).map((_,i)=>i),find=(x:number):number=>{while(parent[x]!==x){parent[x]=parent[parent[x]];x=parent[x];}return x;};
 const limit=Math.cos(CREASE_DEGREES*Math.PI/180);
 for(const list of edges.values()){
  if(list.length!==2)continue;
  const [s,u]=list;
  if(normals[s*3]*normals[u*3]+normals[s*3+1]*normals[u*3+1]+normals[s*3+2]*normals[u*3+2]>=limit){const a=find(s),b=find(u);if(a!==b)parent[a]=b;}
 }
 const patches=new Int32Array(n),ids=new Map<number,number>();
 for(let t=0;t<n;t++){const r=find(t);let id=ids.get(r);if(id===undefined)ids.set(r,id=ids.size);patches[t]=id;}
 const result={normals,patches,patchCount:ids.size};
 prepared.set(key,result);return result;
}

/** The view's axes: right, up on screen, towards the viewer. */
export function viewAxes(view:RasterView){
 const d=norm([...view.eye]),upHint=view.up??[0,0,1];
 let right=norm(cross(upHint,d));if(!right.every(Number.isFinite)||Math.hypot(...right)<0.5)right=norm(cross([0,1,0],d));
 return {d,right,up:cross(d,right)};
}
/** The extent of points on screen (u right, v up), in millimetres. */
export function screenExtent(points:Iterable<readonly number[]>,view:RasterView){
 const {right,up}=viewAxes(view);let minU=Infinity,maxU=-Infinity,minV=Infinity,maxV=-Infinity;
 for(const p of points){const u=dot(p,right),v=dot(p,up);minU=Math.min(minU,u);maxU=Math.max(maxU,u);minV=Math.min(minV,v);maxV=Math.max(maxV,v);}
 return {minU,maxU,minV,maxV};
}
export const boxCorners=(box:{readonly min:readonly number[];readonly max:readonly number[]})=>[0,1,2,3,4,5,6,7].map(i=>[i&1?box.max[0]:box.min[0],i&2?box.max[1]:box.min[1],i&4?box.max[2]:box.min[2]]);
export function meshBox(meshes:readonly RasterMesh[]){
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const m of meshes)for(let i=0;i<m.positions.length;i+=3)for(let k=0;k<3;k++){const v=m.positions[i+k];if(v<min[k])min[k]=v;if(v>max[k])max[k]=v;}
 return {min,max};
}
/** Normalised `[nx, ny]` (0..1 from top-left) of a world point inside `rasterize`'s image. */
export function projectToImage(point:readonly number[],view:RasterView,box:{readonly min:readonly number[];readonly max:readonly number[]},options:{readonly width:number;readonly height:number;readonly mmPerPixel?:number;readonly margin?:number}):[number,number]|undefined{
 if(!Number.isFinite(box.min[0]))return undefined;
 const {right,up}=viewAxes(view),ext=screenExtent(boxCorners(box),view),margin=options.margin??0.06;
 const W=Math.max(1,Math.round(options.width)),H=Math.max(1,Math.round(options.height));
 const scale=options.mmPerPixel?1/options.mmPerPixel:Math.min(W*(1-2*margin)/Math.max(ext.maxU-ext.minU,1e-6),H*(1-2*margin)/Math.max(ext.maxV-ext.minV,1e-6));
 const cu=(ext.minU+ext.maxU)/2,cv=(ext.minV+ext.maxV)/2;
 const nx=0.5+(dot(point,right)-cu)*scale/W,ny=0.5-(dot(point,up)-cv)*scale/H;
 return Number.isFinite(nx)&&Number.isFinite(ny)?[nx,ny]:undefined;
}

/** Draws meshes into an RGB picture (row-major, 3 bytes per pixel). */
export function rasterize(meshes:readonly RasterMesh[],view:RasterView,options:RasterOptions):Uint8Array{
 const ss=options.supersample??2,W=Math.max(1,Math.round(options.width))*ss,H=Math.max(1,Math.round(options.height))*ss;
 const bg=rgbOf(options.background),out=new Uint8Array(options.width*options.height*3);
 const {d,right,up}=viewAxes(view),light=norm([-0.35,-0.55,1]),fill=norm([0.6,0.3,0.4]);
 const box=options.fit??meshBox(meshes);
 if(!meshes.length||!Number.isFinite(box.min[0])){for(let i=0;i<out.length;i+=3){out[i]=bg[0];out[i+1]=bg[1];out[i+2]=bg[2];}return out;}
 const ext=screenExtent(boxCorners(box),view),margin=options.margin??0.06;
 const scale=options.mmPerPixel?1/(options.mmPerPixel)*ss:Math.min(W*(1-2*margin)/Math.max(ext.maxU-ext.minU,1e-6),H*(1-2*margin)/Math.max(ext.maxV-ext.minV,1e-6));
 const cu=(ext.minU+ext.maxU)/2,cv=(ext.minV+ext.maxV)/2;
 const depth=new Float32Array(W*H).fill(-Infinity),owner=new Int32Array(W*H).fill(-1),patch=new Int32Array(W*H).fill(-1),color=new Uint8Array(W*H*3);
 let patchBase=0;
 const styles:('new'|'old'|'plain')[]=[],edgeColours:number[][]=[];
 // Depth steps bigger than this between neighbours are an outline even inside one patch (millimetres).
 const jump=3/scale*ss;
 meshes.forEach((mesh,mi)=>{
  const {normals,patches,patchCount}=prepare(mesh),P=mesh.positions,I=mesh.indices,style=mesh.style??'plain';
  styles[mi]=style;
  const base=rgbOf(mesh.color),dark=luminance(base)<0.18;
  edgeColours[mi]=dark?[110,110,110]:[24,24,24];
  const tint=style==='old'?0.22:0;
  const sx=new Float64Array(3),sy=new Float64Array(3),sz=new Float64Array(3);
  for(let t=0;t<I.length/3;t++){
   const n=[normals[t*3],normals[t*3+1],normals[t*3+2]];
   if(dot(n,d)<=1e-6)continue;
   for(let k=0;k<3;k++){const i=I[t*3+k]*3,p=[P[i],P[i+1],P[i+2]];sx[k]=W/2+(dot(p,right)-cu)*scale;sy[k]=H/2-(dot(p,up)-cv)*scale;sz[k]=dot(p,d);}
   const area=(sx[1]-sx[0])*(sy[2]-sy[0])-(sx[2]-sx[0])*(sy[1]-sy[0]);
   if(Math.abs(area)<1e-9)continue;
   const shade=0.62+0.3*Math.max(0,dot(n,light))+0.12*Math.max(0,dot(n,fill));
   const r=Math.min(255,base[0]*shade*(1-tint)+255*tint),g=Math.min(255,base[1]*shade*(1-tint)+255*tint),b=Math.min(255,base[2]*shade*(1-tint)+255*tint);
   const x0=Math.max(0,Math.floor(Math.min(sx[0],sx[1],sx[2]))),x1=Math.min(W-1,Math.ceil(Math.max(sx[0],sx[1],sx[2])));
   const y0=Math.max(0,Math.floor(Math.min(sy[0],sy[1],sy[2]))),y1=Math.min(H-1,Math.ceil(Math.max(sy[0],sy[1],sy[2])));
   const pid=patchBase+patches[t];
   for(let y=y0;y<=y1;y++){
    const py=y+0.5;
    for(let x=x0;x<=x1;x++){
     const px=x+0.5;
     const w0=((sx[1]-px)*(sy[2]-py)-(sx[2]-px)*(sy[1]-py))/area,w1=((sx[2]-px)*(sy[0]-py)-(sx[0]-px)*(sy[2]-py))/area,w2=1-w0-w1;
     if(w0<-1e-7||w1<-1e-7||w2<-1e-7)continue;
     const z=w0*sz[0]+w1*sz[1]+w2*sz[2],k=y*W+x;
     if(z<=depth[k])continue;
     depth[k]=z;owner[k]=mi;patch[k]=pid;color[k*3]=r;color[k*3+1]=g;color[k*3+2]=b;
    }
   }
  }
  patchBase+=patchCount;
 });
 // Outlines: where the patch changes, or the depth jumps; drawn on the nearer pixel, then widened.
 const edge=new Int32Array(W*H).fill(-1);
 const mark=(a:number,b:number)=>{
  const oa=owner[a],ob=owner[b];
  if(oa<0&&ob<0)return;
  if(patch[a]===patch[b]&&Math.abs(depth[a]-depth[b])<jump)return;
  const near=ob<0||oa>=0&&depth[a]>=depth[b]?a:b;edge[near]=owner[near];
 };
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){const k=y*W+x;if(x+1<W)mark(k,k+1);if(y+1<H)mark(k,k+W);}
 const widen=Math.max(0,Math.round((options.line??1.4)*ss)-1);
 let lines=edge;
 for(let pass=0;pass<widen;pass++){
  const next=lines.slice();
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const k=y*W+x;if(next[k]>=0)continue;const o=pass%2?(x>0?lines[k-1]:-1):(y>0?lines[k-W]:-1);if(o>=0&&owner[k]>=0)next[k]=o;else if(o>=0&&owner[k]<0)next[k]=o;}
  lines=next;
 }
 // The rim around new parts: background or farther pixels within a few pixels of a new part's outline.
 const halo=new Uint8Array(W*H),highlight=rgbOf(options.highlight??'#ffb000');
 if(styles.includes('new')){
  const radius=Math.round(2.6*ss),near=new Float32Array(W*H).fill(-Infinity);
  for(let k=0;k<W*H;k++)if(owner[k]>=0&&styles[owner[k]]==='new')near[k]=depth[k];
  // Separable max filter of the new parts' depth, then: inside the reach, not a new part, and behind it.
  const tmp=new Float32Array(W*H).fill(-Infinity);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){let m=-Infinity;for(let i=Math.max(0,x-radius);i<=Math.min(W-1,x+radius);i++){const v=near[y*W+i];if(v>m)m=v;}tmp[y*W+x]=m;}
  for(let x=0;x<W;x++)for(let y=0;y<H;y++){let m=-Infinity;for(let j=Math.max(0,y-radius);j<=Math.min(H-1,y+radius);j++){const v=tmp[j*W+x];if(v>m)m=v;}const k=y*W+x;if(m>-Infinity&&!(owner[k]>=0&&styles[owner[k]]==='new')&&(owner[k]<0||depth[k]<m))halo[k]=1;}
 }
 // Down-sample with a box filter.
 const ow=options.width,oh=options.height,inv=1/(ss*ss);
 for(let y=0;y<oh;y++)for(let x=0;x<ow;x++){
  let r=0,g=0,b=0;
  for(let j=0;j<ss;j++)for(let i=0;i<ss;i++){
   const k=(y*ss+j)*W+x*ss+i;let c:readonly number[];
   if(lines[k]>=0)c=edgeColours[lines[k]];else if(halo[k])c=highlight;else if(owner[k]>=0)c=[color[k*3],color[k*3+1],color[k*3+2]];else c=bg;
   r+=c[0];g+=c[1];b+=c[2];
  }
  const o=(y*ow+x)*3;out[o]=Math.round(r*inv);out[o+1]=Math.round(g*inv);out[o+2]=Math.round(b*inv);
 }
 return out;
}
