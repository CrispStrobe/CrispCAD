// SPDX-License-Identifier: BSD-3-Clause
// Each vertex-connected shell of a closed oriented mesh has a signed volume.
// Inward-facing shells bound voids. Open channels remain part of the outside.
export function cavities({positions:p,indices:t}){
 const parent=Int32Array.from({length:p.length/3},(_,i)=>i),seen=new Map();
 function find(i){while(i!==parent[i]){parent[i]=parent[parent[i]];i=parent[i];}return i;}
 for(let i=0;i<parent.length;i++){
  const k=p[3*i]+','+p[3*i+1]+','+p[3*i+2];
  if(seen.has(k))parent[i]=seen.get(k);else seen.set(k,i);
 }
 for(let i=0;i<t.length;i+=3)for(let k=1;k<3;k++)parent[find(t[i+k])]=find(t[i]);
 const parts=new Map();
 for(let i=0;i<t.length;i+=3){
  const key=find(t[i]),a=3*t[i],b=3*t[i+1],c=3*t[i+2];
  if(!parts.has(key))parts.set(key,{point:Array.from(p.slice(a,a+3)),volume:0});
  parts.get(key).volume+=(p[a]*(p[b+1]*p[c+2]-p[b+2]*p[c+1])+p[a+1]*(p[b+2]*p[c]-p[b]*p[c+2])+p[a+2]*(p[b]*p[c+1]-p[b+1]*p[c]))/6;
 }
 return [...parts.values()].filter(r=>r.volume< -1e-6).map(r=>({point:r.point,volumeMm3:-r.volume}));
}
