// SPDX-License-Identifier: BSD-3-Clause
// P18 step one: what the shipped outline solver (packages/editor/assets/sketch-constraints.dart.js, dart_csp pin 894a11d)
// does today, measured in Node on synthetic closed outlines. Usage: node measure.mjs [solver.js] > result.json
import {readFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import vm from 'node:vm';
const file=process.argv[2]??new URL('../../../packages/editor/assets/sketch-constraints.dart.js',import.meta.url);
const context={console,Date,Math,JSON,Float64Array,Uint8Array,Int32Array,Array,Object,Error,setTimeout,clearTimeout};context.self=context;context.globalThis=context;
vm.createContext(context);vm.runInContext(readFileSync(file,'utf8'),context);
const solve=request=>JSON.parse(context.solveBrickwrightOutline(JSON.stringify(request)));
const loadavg=(await import('node:os')).loadavg();
const median=values=>{const s=[...values].sort((a,b)=>a-b);return s[Math.floor(s.length/2)];};
function timed(request,samples=7){
 solve(request);solve(request);const times=[];let result;
 for(let i=0;i<samples;i++){const t0=performance.now();result=solve(request);times.push(performance.now()-t0);}
 return {result,ms:+median(times).toFixed(2),max:+Math.max(...times).toFixed(2)};
}
/** A rectilinear staircase with n (even) points: horizontal and vertical edges in turn, each of length 10 + its index. */
function staircase(n){
 const points=[],lengths=[];let x=0,y=0;const half=n/2;
 for(let i=0;i<half;i++){points.push([x,y]);x+=10+i;points.push([x,y]);y+=10+i;}
 // close: move the last point to x=0 so the closing edge is vertical
 points[n-1]=[0,y];
 return points;
}
const jitter=(points,amount)=>points.map(([x,y],i)=>i===0?[x,y]:[x+amount*Math.sin(i*1.3),y+amount*Math.cos(i*1.7)]);
const edgeLength=(p,i)=>{const a=p[i],b=p[(i+1)%p.length];return Math.hypot(b[0]-a[0],b[1]-a[1]);};
const out={solver:String(file),node:process.version,loadavg,cases:[]};
/** The largest violation of a hard relation in a returned outline (mm, or the sine of the angle error). */
function residual(request,p){
 if(!p)return null;let worst=0;const dir=i=>{const a=p[i],b=p[(i+1)%p.length],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1;return [(b[0]-a[0])/l,(b[1]-a[1])/l];};
 for(const c of request.constraints){
  const a=p[c.edge],b=p[(c.edge+1)%p.length];
  const r=c.kind==='horizontal'?Math.abs(b[1]-a[1]):c.kind==='vertical'?Math.abs(b[0]-a[0]):c.kind==='length'?Math.abs(edgeLength(p,c.edge)-c.length)
   :c.kind==='equal'?Math.abs(edgeLength(p,c.edge)-edgeLength(p,c.other)):c.kind==='parallel'?Math.abs(dir(c.edge)[0]*dir(c.other)[1]-dir(c.edge)[1]*dir(c.other)[0])
   :c.kind==='perpendicular'?Math.abs(dir(c.edge)[0]*dir(c.other)[0]+dir(c.edge)[1]*dir(c.other)[1]):0;
  worst=Math.max(worst,r);
 }
 return worst;
}
const record=(name,request,extra={})=>{const {result,ms,max}=timed(request);extra={residual:residual(request,result.points),...extra};const worst=result.points?Math.max(...(request.check??[]).map(([i,l])=>Math.abs(edgeLength(result.points,i)-l)),0):null;
 out.cases.push({name,points:request.points.length,constraints:request.constraints.length,status:result.status,degrees:result.degrees??null,medianMs:ms,maxMs:max,worstLengthError:worst,...extra});};
for(const n of [4,8,16,24,32,34,64]){
 const exact=staircase(n),seed=jitter(exact,1.5);
 const hv=exact.map((_,i)=>({kind:i%2===0?'horizontal':'vertical',edge:i}));
 // Lengths for all edges but the two closing ones: the outline is then fully determined.
 const lengths=exact.slice(0,n-2).map((_,i)=>({kind:'length',edge:i,length:edgeLength(exact,i)}));
 const check=lengths.map(c=>[c.edge,c.length]);
 record(`staircase ${n}: horizontal/vertical only`,{points:seed,constraints:hv});
 record(`staircase ${n}: horizontal/vertical + lengths (fully determined)`,{points:seed,constraints:[...hv,...lengths],check});
 record(`staircase ${n}: lengths only, first 48 constraints`,{points:seed,constraints:[...hv,...lengths].slice(0,48),check:check.filter(([e])=>[...hv,...lengths].slice(0,48).some(c=>c.kind==='length'&&c.edge===e))});
 // Edge 0 and edge 2 equal, but given 10 and 30 mm: no outline can do both.
 const contradiction=[...hv,{kind:'equal',edge:0,other:2},{kind:'length',edge:0,length:10},{kind:'length',edge:2,length:30}].slice(-48);
 record(`staircase ${n}: contradicting lengths`,{points:seed,constraints:contradiction});
 record(`staircase ${n}: drag point ${n>>1} far`,{points:seed,constraints:hv.slice(0,48),target:{index:n>>1,point:[500,500]}});
}
// Equal and parallel on a free polygon (not rectilinear): a regular n-gon seed with all edges equal.
for(const n of [5,12,32]){
 const pts=Array.from({length:n},(_,i)=>[20*Math.cos(2*Math.PI*i/n)-20,20*Math.sin(2*Math.PI*i/n)]);
 record(`polygon ${n}: all edges equal`,{points:jitter(pts,1),constraints:Array.from({length:n-1},(_,i)=>({kind:'equal',edge:i,other:i+1})).slice(0,48)});
}
// Nearly degenerate: a zero-length edge asked for.
record('rectangle with a 0.001 mm edge',{points:[[0,0],[10,0],[10,5],[0,5]],constraints:[{kind:'length',edge:0,length:.001},{kind:'horizontal',edge:0},{kind:'vertical',edge:1}]});
console.log(JSON.stringify(out,null,1));
