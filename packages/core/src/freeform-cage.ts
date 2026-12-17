// SPDX-License-Identifier: BSD-3-Clause
/**
 * Freeform modelling, prototype (PLAN.md P12d): a coarse cage of control points and the smooth surface it defines.
 *
 * The cage is a grid of points in rows and columns. Its columns either end (a sheet) or run round and close (a tube,
 * which a box starts as). The smooth result is the uniform bicubic B-spline surface of the cage: in the middle of a
 * cage this is the limit of Catmull–Clark subdivision on the same quads (Catmull & Clark 1978; Stam 1998 shows that the
 * regular patches are uniform B-splines), so the shapes behave as subdivision modellers' do, but every piece is a
 * polynomial surface that the exact kernel holds exactly as a NURBS. Where the cage ends, the points are extended by a
 * phantom point (2·P₀ − P₁), as subdivision schemes do at a boundary, so the surface reaches its border points.
 *
 * A crease is a whole row or column line of the cage. The surface is cut there into pieces that meet along the B-spline
 * curve of that line, with a sharp edge and no smoothness across it; each piece ends at the crease as at a border. In a
 * tensor-product cage a crease can only run across the whole cage: a crease on one edge alone needs subdivision with
 * extraordinary points, which the kernel cannot hold exactly (the reason this is a prototype question).
 *
 * Nothing here is saved in a document: "Add to model" stores the exact solid as an `exact-body` (document version 45).
 * Ideas from public papers and documentation only.
 */
import type {Vec3} from './document.js';

export interface FreeformCage {
 /** `points[row][column]`, millimetres. Rows run along v (a tube: bottom to top), columns along u. */
 readonly points:readonly (readonly Vec3[])[];
 /** The columns run round and close: a tube. Its two ends (first and last row) are open and get caps. */
 readonly closed:boolean;
 /** Creased row lines and column lines, by index. */
 readonly creaseRows:readonly number[];
 readonly creaseColumns:readonly number[];
}
/** A NURBS surface as the exact kernel takes it (`k.sheet.nurbs`): `points[i][j]`, i along u. */
export interface CageNurbs {
 readonly degrees:readonly [3,3];
 readonly knots:readonly [readonly number[],readonly number[]];
 readonly points:readonly (readonly Vec3[])[];
}
export const MAX_CAGE_SIDE=24;

const add=(a:readonly number[],b:readonly number[],s=1)=>a.map((v,i)=>v+s*b[i]);
const lerp=(a:readonly number[],b:readonly number[],t:number)=>a.map((v,i)=>v+(b[i]-v)*t);

/** A box of `size` as a tube cage: a ring of eight points (corners and middles of the sides) at the bottom, the middle and the top.
 * With `crisp: true`, the four vertical corner columns are creased so the box starts crisp and can be smoothed per edge. */
export function boxCage(size:Vec3=[40,40,30],at:Vec3=[0,0,0],options:{crisp?:boolean}={}):FreeformCage{
 const [w,d,h]=size.map(v=>v/2),ring:[number,number][]=[[-w,-d],[0,-d],[w,-d],[w,0],[w,d],[0,d],[-w,d],[-w,0]];
 const points=[0,1,2].map(level=>ring.map(([x,y]):Vec3=>[at[0]+x,at[1]+y,at[2]+level*h]));
 return {points,closed:true,creaseRows:[],creaseColumns:options.crisp?[0,2,4,6]:[]};
}
/** A flat sheet of `width` × `depth` as a grid of `columns` × `rows` points, lying at height `at[2]`. */
export function sheetCage(width=60,depth=40,columns=4,rows=4,at:Vec3=[0,0,0]):FreeformCage{
 const points=Array.from({length:rows},(_,i)=>Array.from({length:columns},(_,j):Vec3=>[at[0]-width/2+width*j/(columns-1),at[1]-depth/2+depth*i/(rows-1),at[2]]));
 return {points,closed:false,creaseRows:[],creaseColumns:[]};
}
/** Fit a freeform cage to an existing body or surface bounding box (`min`..`max`). Thin boxes (< 0.5 mm in Z)
 * become a flat sheet cage; solids become a box cage (crisp by default). */
export function cageFromBounds(min:Vec3,max:Vec3,options:{crisp?:boolean}={}):FreeformCage{
 const dx=Math.max(2,max[0]-min[0]),dy=Math.max(2,max[1]-min[1]),dz=max[2]-min[2];
 const cx=(min[0]+max[0])/2,cy=(min[1]+max[1])/2;
 if(dz<0.5)return sheetCage(dx,dy,4,4,[cx,cy,(min[2]+max[2])/2]);
 return boxCage([dx,dy,Math.max(2,dz)],[cx,cy,min[2]],{crisp:options.crisp??true});
}

/** The runs of a direction between creases: indices into it, and whether the run goes round (no crease on a closed direction). */
export interface CageRun {readonly indices:readonly number[];readonly periodic:boolean}
export function cageRuns(count:number,closed:boolean,creases:readonly number[]):CageRun[]{
 const cuts=[...new Set(creases)].filter(i=>Number.isInteger(i)&&(closed?i>=0&&i<count:i>0&&i<count-1)).sort((a,b)=>a-b);
 if(closed&&!cuts.length)return [{indices:Array.from({length:count},(_,i)=>i),periodic:true}];
 if(!closed){
  const bounds=[0,...cuts,count-1];
  return bounds.slice(1).map((end,k)=>({indices:Array.from({length:end-bounds[k]+1},(_,i)=>bounds[k]+i),periodic:false}));
 }
 // Round a closed direction from crease to crease; one crease gives one run that starts and ends at it.
 return cuts.map((start,k)=>{const end=k+1<cuts.length?cuts[k+1]:cuts[0]+count;return {indices:Array.from({length:end-start+1},(_,i)=>(start+i)%count),periodic:false};});
}
/** The control sequence of a run for a uniform cubic B-spline: wrapped round, or with a phantom point at each end. */
function extended<T extends readonly number[]>(run:CageRun,at:(index:number)=>T):number[][]{
 const v=run.indices.map(at);
 if(run.periodic)return [...v,v[0],v[1],v[2]].map(p=>[...p]);
 const n=v.length-1;
 return [add(v[0],add(v[0],v[1],-1)),...v.map(p=>[...p]),add(v[n],add(v[n],v[n-1],-1))];
}
/** Uniform cubic B-spline basis at t in [0, 1]. */
const basis=(t:number)=>{const s=1-t;return [s*s*s/6,(3*t*t*t-6*t*t+4)/6,(-3*t*t*t+3*t*t+3*t+1)/6,t*t*t/6];};

/** One piece of the surface: its extended control grid `[v][u]` (uniform cubic each way). */
export interface CagePiece {readonly grid:readonly (readonly Vec3[])[];readonly rows:CageRun;readonly columns:CageRun}
export function cagePieces(cage:FreeformCage):CagePiece[]{
 const rows=cage.points.length,columns=cage.points[0].length,pieces:CagePiece[]=[];
 for(const rowRun of cageRuns(rows,false,cage.creaseRows))for(const columnRun of cageRuns(columns,cage.closed,cage.creaseColumns)){
  // Extend each row along u, then each column of that along v (both linear, so the order does not matter).
  const alongU=rowRun.indices.map(r=>extended(columnRun,c=>cage.points[r][c]));
  const width=alongU[0].length,columnsOf=Array.from({length:width},(_,j)=>extended({indices:alongU.map((_,i)=>i),periodic:false},i=>alongU[i][j]));
  const grid=Array.from({length:columnsOf[0].length},(_,i)=>columnsOf.map(column=>column[i] as unknown as Vec3));
  pieces.push({grid,rows:rowRun,columns:columnRun});
 }
 return pieces;
}

/** A see-through quick display of the smooth surface: `samples` steps per span, welded within each piece. */
export interface CageMesh {readonly positions:number[];readonly indices:number[];readonly pieces:number;
 /** Where pieces meet (creases) and where the surface ends, as polylines. */
 readonly edges:Vec3[][]}
export function cageMesh(cage:FreeformCage,samples=8):CageMesh{
 const positions:number[]=[],indices:number[]=[],edges:Vec3[][]=[],pieces=cagePieces(cage);
 const B=Array.from({length:samples+1},(_,s)=>basis(s/samples));
 for(const {grid} of pieces){
  const spansV=grid.length-3,spansU=grid[0].length-3,nv=spansV*samples+1,nu=spansU*samples+1,first=positions.length/3;
  for(let a=0;a<nv;a++){
   const sv=Math.min(spansV-1,Math.floor(a/samples)),bv=B[a-sv*samples];
   for(let b=0;b<nu;b++){
    const su=Math.min(spansU-1,Math.floor(b/samples)),bu=B[b-su*samples];
    let x=0,y=0,z=0;
    for(let i=0;i<4;i++)for(let j=0;j<4;j++){const p=grid[sv+i][su+j],w=bv[i]*bu[j];x+=w*p[0];y+=w*p[1];z+=w*p[2];}
    positions.push(x,y,z);
   }
  }
  for(let a=0;a<nv-1;a++)for(let b=0;b<nu-1;b++){const p=first+a*nu+b;indices.push(p,p+1,p+nu+1,p,p+nu+1,p+nu);}
  const at=(a:number,b:number):Vec3=>{const k=3*(first+a*nu+b);return [positions[k],positions[k+1],positions[k+2]];};
  edges.push(Array.from({length:nu},(_,b)=>at(0,b)),Array.from({length:nu},(_,b)=>at(nv-1,b)),Array.from({length:nv},(_,a)=>at(a,0)),Array.from({length:nv},(_,a)=>at(a,nu-1)));
 }
 return {positions,indices,pieces:pieces.length,edges};
}

/** Insert the knot `u` once (Boehm): control "points" of any length, degree 3. */
function insertKnot(knots:number[],points:number[][],u:number):{knots:number[];points:number[][]}{
 const p=3;let k=knots.length-p-2;
 while(k>p&&knots[k]>u)k--;
 while(k+1<knots.length-p-1&&knots[k+1]<=u)k++;
 const out:number[][]=[];
 for(let i=0;i<=points.length;i++){
  if(i<=k-p)out.push(points[i]);
  else if(i<=k){const a=(u-knots[i])/(knots[i+p]-knots[i]);out.push(lerp(points[i-1],points[i],a));}
  else out.push(points[i-1]);
 }
 return {knots:[...knots.slice(0,k+1),u,...knots.slice(k+1)],points:out};
}
/** The part of a uniform cubic B-spline (knots 0, 1, 2, …) from `lo` to `hi`, clamped at both ends: the same curve. */
function clampTo(points:number[][],lo:number,hi:number):{knots:number[];points:number[][]}{
 let knots=Array.from({length:points.length+4},(_,i)=>i),pts=points;
 const times=(u:number)=>knots.filter(v=>v===u).length;
 for(const u of [lo,hi])while(times(u)<3)({knots,points:pts}=insertKnot(knots,pts,u));
 const f=knots.indexOf(lo),g=knots.lastIndexOf(hi);
 const kept=pts.slice(f-1,g-3+1),kk=knots.slice(f-1,g+2);kk[0]=lo;kk[kk.length-1]=hi;
 return {knots:kk.map(v=>v-lo),points:kept};
}
/** The spans of a run that one NURBS face holds: a run that goes round, or meets itself at a crease, is cut in two halves. */
function spanParts(run:CageRun,closedRound:boolean):[number,number][]{
 const spans=run.periodic?run.indices.length:run.indices.length-1;
 if(!closedRound||spans<2)return [[3,3+spans]];
 const half=Math.floor(spans/2);
 return [[3,3+half],[3+half,3+spans]];
}

/** The exact surface of the cage: one clamped bicubic NURBS per piece (a piece round a tube in two halves). The pieces meet
 * along their edges exactly as the quick display shows them. */
export function cageNurbs(cage:FreeformCage):CageNurbs[]{
 const out:CageNurbs[]=[];
 for(const piece of cagePieces(cage)){
  const {grid}=piece,round=piece.columns.periodic||cage.closed&&piece.columns.indices[0]===piece.columns.indices[piece.columns.indices.length-1];
  for(const [ulo,uhi] of spanParts(piece.columns,round)){
   // Along u: each u-index carries the whole column of the grid as one vector.
   const columns=grid[0].map((_,j)=>grid.flatMap(row=>row[j]));
   const u=clampTo(columns,ulo,uhi);
   // Along v: each v-index carries the whole row (all u control points) as one vector.
   const rowsCount=grid.length,rowVectors=Array.from({length:rowsCount},(_,i)=>u.points.flatMap(column=>column.slice(3*i,3*i+3)));
   const v=clampTo(rowVectors,3,3+(grid.length-3));
   const nu=u.points.length,points=Array.from({length:nu},(_,i)=>v.points.map(row=>[row[3*i],row[3*i+1],row[3*i+2]] as Vec3));
   out.push({degrees:[3,3],knots:[u.knots,v.knots],points});
  }
 }
 return out;
}

/** Points of the surface at an evaluated NURBS (de Boor), for checks. */
export function evaluateNurbs(surface:CageNurbs,u:number,v:number):Vec3{
 const along=(knots:readonly number[],t:number,count:number)=>{
  const p=3,top=knots[knots.length-1];let k=p;
  if(t>=top)k=count-1;else while(k<count-1&&knots[k+1]<=t)k++;
  // Basis functions (Cox–de Boor), the non-zero ones from k−p to k.
  const N=[1];const left:number[]=[],right:number[]=[];
  for(let j=1;j<=p;j++){
   left[j]=t-knots[k+1-j];right[j]=knots[k+j]-t;let saved=0;
   for(let r=0;r<j;r++){const d=right[r+1]+left[j-r],temp=d?N[r]/d:0;N[r]=saved+right[r+1]*temp;saved=left[j-r]*temp;}
   N[j]=saved;
  }
  return {k,N};
 };
 const nu=surface.points.length,nv=surface.points[0].length,a=along(surface.knots[0],u,nu),b=along(surface.knots[1],v,nv);
 const out=[0,0,0];
 for(let i=0;i<=3;i++)for(let j=0;j<=3;j++){const p=surface.points[a.k-3+i][b.k-3+j],w=a.N[i]*b.N[j];out[0]+=w*p[0];out[1]+=w*p[1];out[2]+=w*p[2];}
 return out as unknown as Vec3;
}

// Editing the cage. Each returns a new cage.
const copy=(cage:FreeformCage):{points:Vec3[][];closed:boolean;creaseRows:number[];creaseColumns:number[]}=>({points:cage.points.map(row=>row.map(p=>[...p] as Vec3)),closed:cage.closed,creaseRows:[...cage.creaseRows],creaseColumns:[...cage.creaseColumns]});
/** Points by [row, column]. */
export type CagePoint=readonly [number,number];
/** Move points by `by`. */
export function moveCagePoints(cage:FreeformCage,points:readonly CagePoint[],by:Vec3):FreeformCage{
 const out=copy(cage),seen=new Set<string>();
 for(const [r,c] of points){const key=`${r},${c}`;if(seen.has(key)||!out.points[r]?.[c])continue;seen.add(key);out.points[r][c]=add(out.points[r][c],by) as unknown as Vec3;}
 return out;
}
/** Move points by `by` with soft-selection falloff over `reach` cage rings (0 = chosen points only; 1..3 = smooth
 * cosine falloff across neighbouring rows/columns, wrapping columns on closed tubes). */
export function moveCagePointsWithReach(cage:FreeformCage,points:readonly CagePoint[],by:Vec3,reach:number):FreeformCage{
 const rings=Math.max(0,Math.min(3,Math.round(reach)));
 if(rings===0)return moveCagePoints(cage,points,by);
 const out=copy(cage),rows=out.points.length,cols=out.points[0]?.length??0;
 for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
  let dist=Infinity;
  for(const [pr,pc] of points){
   const dr=Math.abs(r-pr),dcRaw=Math.abs(c-pc),dc=cage.closed?Math.min(dcRaw,cols-dcRaw):dcRaw;
   const d=Math.max(dr,dc);
   if(d<dist)dist=d;
  }
  if(dist>rings)continue;
  const weight=dist===0?1:0.5*(1+Math.cos(Math.PI*dist/(rings+1)));
  out.points[r][c]=add(out.points[r][c],by,weight) as unknown as Vec3;
 }
 return out;
}
/** Per-vertex RGB curvature map (values in [0, 1]) for a cage preview mesh: flat = cyan-green, convex = warm amber/red,
 * concave = deep blue/violet, using discrete umbrella-Laplacian mean curvature along vertex normals. */
export function cageCurvatureColors(mesh:Pick<CageMesh,'positions'|'indices'>):number[]{
 const n=mesh.positions.length/3,p=mesh.positions,idx=mesh.indices;
 const nx=new Float64Array(n),ny=new Float64Array(n),nz=new Float64Array(n);
 const sx=new Float64Array(n),sy=new Float64Array(n),sz=new Float64Array(n),deg=new Int32Array(n);
 for(let t=0;t<idx.length;t+=3){
  const a=idx[t],b=idx[t+1],c=idx[t+2];
  const ax=p[3*a],ay=p[3*a+1],az=p[3*a+2],bx=p[3*b],by=p[3*b+1],bz=p[3*b+2],cx=p[3*c],cy=p[3*c+1],cz=p[3*c+2];
  const ux=bx-ax,uy=by-ay,uz=bz-az,vx=cx-ax,vy=cy-ay,vz=cz-az;
  const fx=uy*vz-uz*vy,fy=uz*vx-ux*vz,fz=ux*vy-uy*vx;
  for(const k of [a,b,c]){nx[k]+=fx;ny[k]+=fy;nz[k]+=fz;}
  const addEdge=(i:number,j:number)=>{sx[i]+=p[3*j];sy[i]+=p[3*j+1];sz[i]+=p[3*j+2];deg[i]++;};
  addEdge(a,b);addEdge(b,a);addEdge(b,c);addEdge(c,b);addEdge(c,a);addEdge(a,c);
 }
 const colors:number[]=new Array(n*3);
 for(let i=0;i<n;i++){
  const nl=Math.hypot(nx[i],ny[i],nz[i])||1,d=deg[i]||1;
  const lx=sx[i]/d-p[3*i],ly=sy[i]/d-p[3*i+1],lz=sz[i]/d-p[3*i+2];
  // Signed mean curvature proxy: positive when surface curves toward normal (concave), negative when convex.
  const h=(lx*nx[i]+ly*ny[i]+lz*nz[i])/nl;
  const s=Math.max(-1,Math.min(1,Math.tanh(h*1.2)));
  let r:number,g:number,b:number;
  if(s>=0){r=0.22+0.25*s;g=0.78-0.44*s;b=0.65+0.28*s;}
  else{const t=-s;r=0.22+0.73*t;g=0.78-0.38*t;b=0.65-0.48*t;}
  colors[3*i]=r;colors[3*i+1]=g;colors[3*i+2]=b;
 }
 return colors;
}
/** Scale points about their middle (within their plane and out of it alike). */
export function scaleCagePoints(cage:FreeformCage,points:readonly CagePoint[],factor:number,about?:Vec3):FreeformCage{
 const out=copy(cage),middle=about??cageCentre(cage,points);
 for(const [r,c] of points){const p=out.points[r]?.[c];if(p)out.points[r][c]=lerp(middle,p,factor) as unknown as Vec3;}
 return out;
}
export const cageCentre=(cage:FreeformCage,points:readonly CagePoint[]):Vec3=>{
 const sum=[0,0,0];for(const [r,c] of points){const p=cage.points[r][c];sum[0]+=p[0];sum[1]+=p[1];sum[2]+=p[2];}
 return sum.map(v=>v/Math.max(1,points.length)) as unknown as Vec3;
};
/** Crease a row or column line, or make it smooth again. Lines on a sheet's border are always where the surface ends. */
export function setCrease(cage:FreeformCage,line:'row'|'column',index:number,crease:boolean):FreeformCage{
 const out=copy(cage),list=line==='row'?out.creaseRows:out.creaseColumns,set=new Set(list);
 if(crease)set.add(index);else set.delete(index);
 list.splice(0,list.length,...[...set].sort((a,b)=>a-b));return out;
}
export const isCreased=(cage:FreeformCage,line:'row'|'column',index:number)=>(line==='row'?cage.creaseRows:cage.creaseColumns).includes(index);
/** Whether a line can carry a crease: on a sheet the border lines cannot (the surface ends there anyway); on a tube the first
 * and last rows are where the caps meet it, which is always sharp. */
export const canCrease=(cage:FreeformCage,line:'row'|'column',index:number)=>line==='row'?index>0&&index<cage.points.length-1:cage.closed||index>0&&index<cage.points[0].length-1;
/**
 * Add a loop: a new row (between rows `index` and `index + 1`) or column of points, halfway between its neighbours. As in
 * subdivision modelling, the surface draws a little closer to the cage there. Creases after it move along.
 */
export function insertCageLoop(cage:FreeformCage,line:'row'|'column',index:number):FreeformCage{
 const out=copy(cage),rows=out.points.length,columns=out.points[0].length;
 if(line==='row'){
  if(!(index>=0&&index<rows-1))throw new Error('No row follows that one.');
  if(rows>=MAX_CAGE_SIDE)throw new Error(`A cage holds at most ${MAX_CAGE_SIDE} rows.`);
  out.points.splice(index+1,0,out.points[index].map((p,j)=>lerp(p,out.points[index+1][j],.5) as unknown as Vec3));
  out.creaseRows=out.creaseRows.map(i=>i>index?i+1:i);
 }else{
  const next=(index+1)%columns;
  if(!(index>=0&&(out.closed?index<columns:index<columns-1)))throw new Error('No column follows that one.');
  if(columns>=MAX_CAGE_SIDE)throw new Error(`A cage holds at most ${MAX_CAGE_SIDE} columns.`);
  for(const row of out.points)row.splice(index+1,0,lerp(row[index],row[next],.5) as unknown as Vec3);
  out.creaseColumns=out.creaseColumns.map(i=>i>index?i+1:i);
 }
 return out;
}
/** The quads of the cage as [row, column] of their first corner; a tube's last column wraps round. */
export function cageFaces(cage:FreeformCage):{row:number;column:number;corners:CagePoint[]}[]{
 const rows=cage.points.length,columns=cage.points[0].length,faces:{row:number;column:number;corners:CagePoint[]}[]=[];
 for(let r=0;r<rows-1;r++)for(let c=0;c<(cage.closed?columns:columns-1);c++){const n=(c+1)%columns;faces.push({row:r,column:c,corners:[[r,c],[r,n],[r+1,n],[r+1,c]]});}
 return faces;
}
/** The edges of the cage: along a row (between columns) or along a column (between rows). */
export interface CageEdge {readonly line:'row'|'column';readonly index:number;readonly from:CagePoint;readonly to:CagePoint}
export function cageEdges(cage:FreeformCage):CageEdge[]{
 const rows=cage.points.length,columns=cage.points[0].length,edges:CageEdge[]=[];
 for(let r=0;r<rows;r++)for(let c=0;c<(cage.closed?columns:columns-1);c++)edges.push({line:'row',index:r,from:[r,c],to:[r,(c+1)%columns]});
 for(let c=0;c<columns;c++)for(let r=0;r<rows-1;r++)edges.push({line:'column',index:c,from:[r,c],to:[r+1,c]});
 return edges;
}
/** The volume a closed tube's quick display encloses with flat caps over its two ends (the divergence theorem on the
 * triangles, the caps as fans from their middles): the twin the exact solid is checked against. */
export function cageMeshVolume(cage:FreeformCage,samples=24):number{
 const mesh=cageMesh(cage,samples),{positions:p,indices:f}=mesh;let six=0;
 const tri=(a:readonly number[],b:readonly number[],c:readonly number[])=>{six+=a[0]*(b[1]*c[2]-b[2]*c[1])-a[1]*(b[0]*c[2]-b[2]*c[0])+a[2]*(b[0]*c[1]-b[1]*c[0]);};
 for(let i=0;i<f.length;i+=3)tri(p.slice(3*f[i],3*f[i]+3),p.slice(3*f[i+1],3*f[i+1]+3),p.slice(3*f[i+2],3*f[i+2]+3));
 if(cage.closed){
  // The two end loops: the first and last rows of samples of every piece that touches them, in u order.
  const ends=[0,cage.points.length-1].map(row=>cageLoop(cage,row,samples));
  ends.forEach((loop,k)=>{const m=[0,1,2].map(i=>loop.reduce((s,q)=>s+q[i],0)/loop.length);for(let i=0;i<loop.length;i++){const a=loop[i],b=loop[(i+1)%loop.length];if(k===0)tri(m,b,a);else tri(m,a,b);}});
 }
 return Math.abs(six/6);
}
/** The curve a row line of the cage gives (the surface's edge there), sampled along u. */
export function cageLoop(cage:FreeformCage,row:number,samples=16):Vec3[]{
 const out:Vec3[]=[],B=Array.from({length:samples},(_,s)=>basis(s/samples));
 const runs=cageRuns(cage.points[0].length,cage.closed,cage.creaseColumns);
 runs.forEach((run,k)=>{
  const e=extended(run,c=>cage.points[row][c]),spans=e.length-3;
  for(let s=0;s<spans;s++)for(const b of B){const p=[0,0,0];for(let j=0;j<4;j++)for(let i=0;i<3;i++)p[i]+=b[j]*e[s+j][i];out.push(p as unknown as Vec3);}
  // An open line ends at its last point; a closed one comes back to where it started.
  if(!cage.closed&&k===runs.length-1){const last=e[e.length-2];out.push([last[0],last[1],last[2]]);}
 });
 return out;
}

/** A clamped cubic NURBS curve, as the exact kernel takes it (`kind: 'nurbs'` segments). */
export interface CageCurve {readonly degree:3;readonly knots:readonly number[];readonly points:readonly Vec3[]}
/**
 * The surface's edge along a row line (`line: 'row'`, the curve runs along u) or a column line (along v): one clamped NURBS
 * per run between creases. On a border, or at a crease, this is exactly where the pieces end.
 */
export function cageLineCurves(cage:FreeformCage,line:'row'|'column',index:number):CageCurve[]{
 const closed=line==='row'&&cage.closed,count=line==='row'?cage.points[0].length:cage.points.length;
 const at=(k:number)=>line==='row'?cage.points[index][k]:cage.points[k][index];
 return cageRuns(count,closed,line==='row'?cage.creaseColumns:cage.creaseRows).map(run=>{
  const e=extended(run,at),c=clampTo(e,3,e.length);
  return {degree:3,knots:c.knots,points:c.points.map(p=>[p[0],p[1],p[2]] as Vec3)};
 });
}
/**
 * The cage moved by `thickness` along the smooth surface's normals at its points (where the surface passes nearest to them).
 * At a crease the two sides' normals are mitred, so both faces stay `thickness` away. The smooth surface of the moved cage
 * runs about `thickness` from the first one: close to it where the surface bends gently, not an exact offset.
 */
export function offsetCage(cage:FreeformCage,thickness:number):FreeformCage{
 const rows=cage.points.length,columns=cage.points[0].length,normals=Array.from({length:rows},()=>Array.from({length:columns},()=>[] as Vec3[]));
 const value=[1/6,4/6,1/6],slope=[-.5,0,.5];
 for(const {grid,rows:rowRun,columns:columnRun} of cagePieces(cage)){
  rowRun.indices.forEach((r,i)=>columnRun.indices.forEach((c,j)=>{
   if(columnRun.periodic&&j>=columns)return;
   const su=[0,0,0],sv=[0,0,0];
   for(let a=0;a<3;a++)for(let b=0;b<3;b++){const p=grid[i+a][j+b];for(let k=0;k<3;k++){su[k]+=value[a]*slope[b]*p[k];sv[k]+=slope[a]*value[b]*p[k];}}
   const n=[su[1]*sv[2]-su[2]*sv[1],su[2]*sv[0]-su[0]*sv[2],su[0]*sv[1]-su[1]*sv[0]],length=Math.hypot(...n);
   if(length>1e-12)normals[r][c].push(n.map(v=>v/length) as unknown as Vec3);
  }));
 }
 const out=copy(cage);
 for(let r=0;r<rows;r++)for(let c=0;c<columns;c++){
  const list=normals[r][c];if(!list.length)continue;
  const sum=[0,1,2].map(k=>list.reduce((s,n)=>s+n[k],0)),length=Math.hypot(...sum);if(length<1e-9)continue;
  const m=sum.map(v=>v/length),least=Math.max(.35,Math.min(...list.map(n=>n[0]*m[0]+n[1]*m[1]+n[2]*m[2])));
  out.points[r][c]=add(out.points[r][c],m,thickness/least) as unknown as Vec3;
 }
 return out;
}
