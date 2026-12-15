// SPDX-License-Identifier: BSD-3-Clause
// Broken meshes as downloaded STLs come: made here, so that each fault is known exactly.
export type Soup=number[];// 9 numbers per triangle
const CUBE_V=[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
const CUBE_F=[[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
/** A cube of `size` mm at `at`, outward, two triangles per side (12). */
export function cube(size=10,at=[0,0,0]):Soup{return CUBE_F.flatMap(f=>f.flatMap(v=>CUBE_V[v].map((c,k)=>c*size+at[k])));}
/** A UV sphere, outward. */
export function sphere(radius=10,rings=16,sides=24,at=[0,0,0]):Soup{
 const p=(i:number,j:number)=>{const a=Math.PI*i/rings,b=2*Math.PI*j/sides;return [radius*Math.sin(a)*Math.cos(b)+at[0],radius*Math.sin(a)*Math.sin(b)+at[1],radius*Math.cos(a)+at[2]];};
 const out:number[]=[];
 for(let i=0;i<rings;i++)for(let j=0;j<sides;j++){
  const a=p(i,j),b=p(i+1,j),c=p(i+1,j+1),d=p(i,j+1);
  if(i>0)out.push(...a,...b,...d);
  if(i<rings-1)out.push(...b,...c,...d);
 }
 return out;
}
export const triangles=(soup:Soup)=>soup.length/9;
export const without=(soup:Soup,drop:readonly number[])=>soup.filter((_,i)=>!drop.includes(Math.floor(i/9)));
export function flip(soup:Soup,which:readonly number[]):Soup{const out=[...soup];for(const t of which)for(let k=0;k<3;k++)[out[t*9+3+k],out[t*9+6+k]]=[out[t*9+6+k],out[t*9+3+k]];return out;}
export const flipAll=(soup:Soup)=>flip(soup,Array.from({length:triangles(soup)},(_,i)=>i));
/** Triangles of a sphere whose centre lies above `z`: a cap to cut away. */
export function capAbove(soup:Soup,z:number):number[]{const out:number[]=[];for(let t=0;t<triangles(soup);t++)if((soup[t*9+2]+soup[t*9+5]+soup[t*9+8])/3>z)out.push(t);return out;}
export function asciiSTL(soup:Soup,name='broken'):string{
 let s=`solid ${name}\n`;
 for(let t=0;t<triangles(soup);t++){s+=' facet normal 0 0 0\n  outer loop\n';for(let k=0;k<3;k++)s+=`   vertex ${soup[t*9+k*3]} ${soup[t*9+k*3+1]} ${soup[t*9+k*3+2]}\n`;s+='  endloop\n endfacet\n';}
 return s+`endsolid ${name}\n`;
}
export const indexed=(soup:Soup)=>({positions:soup,indices:Array.from({length:soup.length/3},(_,i)=>i)});
/** A cube whose top has a corner in the middle of the front edge that the front side does not have (a T-junction). */
export function tJunctionCube(size=10):Soup{
 const V=[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1],[0.5,0,1]].map(p=>p.map(c=>c*size));
 const F=[[0,2,1],[0,3,2],[4,8,7],[8,5,6],[8,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
 return F.flatMap(f=>f.flatMap(v=>V[v]));
}
/** A cube with its top back corner pushed down through the bottom: the surface crosses itself. */
export function crossedCube(size=10):Soup{
 const V=CUBE_V.map(p=>p.map(c=>c*size));V[6]=[0.6*size,0.4*size,-0.5*size];
 return CUBE_F.flatMap(f=>f.flatMap(v=>V[v]));
}
/** The soup mirrored at the plane x = `at` (turned, so that it still faces outward). */
export const mirrorX=(soup:Soup,at:number)=>flipAll(soup.map((v,i)=>i%3===0?2*at-v:v));
