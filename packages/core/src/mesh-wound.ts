// SPDX-License-Identifier: BSD-3-Clause
// A mesh whose points lie in equal rows, each row the one before it turned about Z and moved up by the same amount: a thread's
// ridge, a wire wound to a spring, a tube bent about Z. Such a mesh has thousands of small faces; what it stands for has a few
// smooth ones. Found from the points alone, so that it holds for saved models and for copies, and checked by its volume.
type Vec2=[number,number];
export interface WoundForm {
 readonly kind:'wound';
 /** The distance of the section from Z, the climb of a turn (0 for a bend), and how many turns (a part of one for a bend). */
 readonly radius:number;readonly pitch:number;readonly turns:number;readonly left:boolean;
 /** Where the first section stands: its angle about Z and its height. */
 readonly start:number;readonly base:number;
 /** Straight steps of a full turn in the mesh. */
 readonly steps:number;
 /** A round wire about (radius, 0), square to its way; or closed outlines as (distance from Z, height) in the half plane through Z. */
 readonly section:{readonly wire:number;readonly sides:number}|{readonly loops:Vec2[][]};
}
const MIN_ROWS=8,MAX_ROW=600,MIN_WIRE_SIDES=8;
const area=(ring:readonly Vec2[])=>ring.reduce((s,p,i)=>{const q=ring[(i+1)%ring.length];return s+p[0]*q[1]-q[0]*p[1];},0)/2;
/** ∫ r dA of an outline. */
const moment=(ring:readonly Vec2[])=>ring.reduce((s,p,i)=>{const q=ring[(i+1)%ring.length];return s+(p[0]*p[0]+p[0]*q[0]+q[0]*q[0])*(q[1]-p[1]);},0)/6;

interface Way {radius:number;start:number;base:number;turn:number;climb:number}
/** The way of points that go evenly round Z and up, or undefined. `at` gives the point of a row. */
function wayOf(rows:number,at:(row:number)=>readonly [number,number,number],near:number):Way|undefined{
 const [x,y,base]=at(0),radius=Math.hypot(x,y),start=Math.atan2(y,x);if(!(radius>10*near))return;
 const angle=new Float64Array(rows);angle[0]=start;
 for(let i=1;i<rows;i++){const p=at(i);let step=Math.atan2(p[1],p[0])-angle[i-1];step-=2*Math.PI*Math.round(step/(2*Math.PI));angle[i]=angle[i-1]+step;}
 const turn=(angle[rows-1]-start)/(rows-1),climb=(at(rows-1)[2]-base)/(rows-1);if(!(Math.abs(turn)>1e-4&&Math.abs(turn)<Math.PI/3))return;
 for(let i=0;i<rows;i++){const p=at(i);if(Math.abs(Math.hypot(p[0],p[1])-radius)>near||Math.abs(angle[i]-start-turn*i)*radius>2*near||Math.abs(p[2]-base-climb*i)>near)return;}
 return {radius,start,base,turn,climb};
}
export function woundForm(positions:ArrayLike<number>,indices:ArrayLike<number>):WoundForm|undefined{
 const count=positions.length/3;let size=0;for(let i=0;i<positions.length;i++)size=Math.max(size,Math.abs(positions[i]));
 const near=Math.max(1e-5,size*2e-6),point=(i:number):[number,number,number]=>[positions[3*i],positions[3*i+1],positions[3*i+2]];
 const same=(a:number,b:number)=>[0,1,2].every(k=>Math.abs(positions[3*a+k]-positions[3*b+k])<=near);
 let volume=0;
 for(let i=0;i<indices.length;i+=3){const [a,b,c]=[point(indices[i]),point(indices[i+1]),point(indices[i+2])];volume+=(a[0]*(b[1]*c[2]-b[2]*c[1])-a[1]*(b[0]*c[2]-b[2]*c[0])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;}
 if(!(volume>0))return;
 const made=(way:Way,rows:number,section:WoundForm['section'],expected:number):WoundForm|undefined=>{
  if(!(Math.abs(expected/volume-1)<.02))return;
  // Told from its lower end, so that it climbs.
  const down=way.climb<-near/rows,turn=down?-way.turn:way.turn,climb=Math.abs(way.climb)*(rows-1)>near?Math.abs(way.climb):0,steps=2*Math.PI/Math.abs(turn);
  if(!climb&&turn<0)return bendBack(way,rows,section,steps);
  return {kind:'wound',radius:way.radius,pitch:climb*steps,turns:(rows-1)/steps,left:turn<0,start:down?way.start+way.turn*(rows-1):way.start,base:down?way.base+way.climb*(rows-1):way.base,steps,section};
 };
 const bendBack=(way:Way,rows:number,section:WoundForm['section'],steps:number):WoundForm=>({kind:'wound',radius:way.radius,pitch:0,turns:(rows-1)/steps,left:false,start:way.start+way.turn*(rows-1),base:way.base,steps,section});
 for(let row=3;row<=MAX_ROW&&row*MIN_ROWS<=count;row++){
  // Rows only, or rows and the middle points of the two ends.
  const spare=count%row;if(spare!==0&&spare!==2)continue;const rows=(count-spare)/row;if(rows<MIN_ROWS)continue;
  const first=wayOf(Math.min(rows,MIN_ROWS),i=>point(i*row),near);
  // A flat section through Z: every point of it goes round at its own distance.
  if(first&&!spare){
   const ways:Way[]=[];for(let j=0;j<row;j++){const way=wayOf(rows,i=>point(i*row+j),near);if(!way)break;ways.push(way);}
   const [w]=ways,flat=ways.length===row&&ways.every(v=>Math.abs(v.start-w.start-2*Math.PI*Math.round((v.start-w.start)/(2*Math.PI)))*v.radius<=2*near&&Math.abs(v.turn-w.turn)*rows*v.radius<=4*near);
   if(flat){
    const loops:Vec2[][]=[];let begin=0,open=true;
    for(let j=1;j<row;j++)if(j>begin+2&&same(begin,j)){loops.push(ways.slice(begin,j).map((v):Vec2=>[v.radius,v.base]));begin=j+1;open=begin<row;}
    if(open)loops.push(ways.slice(begin).map((v):Vec2=>[v.radius,v.base]));
    if(loops.every(loop=>loop.length>=3)){
     const [outer,...holes]=loops.sort((a,b)=>Math.abs(area(b))-Math.abs(area(a))),whole=Math.abs(moment(outer))-holes.reduce((s,h)=>s+Math.abs(moment(h)),0),middle=Math.abs(moment(outer)/area(outer)),a=Math.abs(w.turn);
     const way={...w,radius:middle,base:0};
     // The straight steps of the mesh take a sine of the angle where the true way takes the angle.
     const form=made(way,rows,{loops},whole*(rows-1)*Math.sin(a));if(form)return {...form,base:w.climb<-near/rows?w.climb*(rows-1):0};
    }
   }
  }
  // A ring square to its way: its middle goes round.
  if(row>MIN_WIRE_SIDES&&same(0,row-1)){
   const sides=row-1,middle=(i:number):[number,number,number]=>{const m:[number,number,number]=[0,0,0];for(let j=0;j<sides;j++){const p=point(i*row+j);for(let k=0;k<3;k++)m[k]+=p[k]/sides;}return m;};
   const way=wayOf(rows,middle,near);if(!way)continue;
   const wire=Math.hypot(...point(0).map((v,k)=>v-middle(0)[k]));let round=wire>10*near&&wire<way.radius;
   for(let i=0;i<rows&&round;i++){const m=middle(i);for(let j=0;j<sides&&round;j++){const p=point(i*row+j);round=Math.abs(Math.hypot(p[0]-m[0],p[1]-m[1],p[2]-m[2])-wire)<=2*near;}}
   if(!round)continue;
   const length=Math.hypot(way.radius*way.turn,way.climb)*(rows-1),form=made(way,rows,{wire,sides},sides/2*wire*wire*Math.sin(2*Math.PI/sides)*length);if(form)return form;
  }
 }
 return;
}
