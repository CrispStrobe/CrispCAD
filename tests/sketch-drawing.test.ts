// SPDX-License-Identifier: BSD-3-Clause
// Drawn sketches (document version 92): the areas their lines close off, their rules through dart_csp, and what is made of them.
import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {arrangeDrawing,brokenDrawnRules,checkSketchDrawing,chosenDrawnAreas,createCadSession,drawingRegions,drawingSolveRequest,evaluateDrawing,featureValue,insideDrawnRegion,readDrawingSolution,validateDocument} from '@brickwright/cad-core';
import type {DrawnCurve,DrawnRule,SketchDrawingProfile,SketchPoint} from '@brickwright/cad-core';

const PI=Math.PI;
/** Points by name, curves as `line a b`, `arc a b bulge`, `circle c r`. */
function drawing(points:Record<string,SketchPoint>,curves:string[],rules?:DrawnRule[]):SketchDrawingProfile{
 return {kind:'drawing',id:'d',points,curves:curves.map((text,i):DrawnCurve=>{const [kind,a,b,c]=text.split(' '),id=`c${i}`;return kind==='circle'?{id,kind,center:a,radius:Number(b)}:kind==='arc'?{id,kind,from:a,to:b,bulge:Number(c)}:{id,kind:'line',from:a,to:b};}),...(rules?{rules}:{})};
}
const box=(name:string,x:number,y:number,w:number,h:number)=>({points:{[name+'1']:[x,y],[name+'2']:[x+w,y],[name+'3']:[x+w,y+h],[name+'4']:[x,y+h]} as Record<string,SketchPoint>,curves:[1,2,3,4].map(i=>`line ${name}${i} ${name}${i%4+1}`)});
const sizes=(p:SketchDrawingProfile)=>arrangeDrawing(p).areas.map(a=>a.area).sort((a,b)=>a-b);
const near=(a:number[],b:number[])=>{expect(a.length).toBe(b.length);a.forEach((v,i)=>expect(v).toBeCloseTo(b[i],5));};
const polygonArea=(loop:SketchPoint[])=>loop.reduce((s,a,i)=>{const b=loop[(i+1)%loop.length];return s+(a[0]*b[1]-b[0]*a[1])/2;},0);

describe('areas of a drawn sketch',()=>{
 it('splits a major arc at both crossings beyond its chord in either direction',()=>{
  // Unit circle with the right quadrant removed. The vertical line lies
  // outside the endpoint box, across the extremum at the negative X axis.
  const h=Math.SQRT1_2,points:Record<string,SketchPoint>={a:[h,h],b:[h,-h],c:[-.8,-2],d:[-.8,2]};
  const bulge=Math.tan(3*PI/8),cap=Math.acos(.8)-.8*.6;
  for(const arc of [`arc a b ${bulge}`,`arc b a ${-bulge}`]){
   near(sizes(drawing(points,[arc,'line a b','line c d'])),[cap,3*PI/4+.5-cap]);
  }
 });
 it('makes a circle in a rectangle a hole and a rectangle in that circle an island',()=>{
  const a=box('a',0,0,40,40),b=box('b',18,18,4,4),p=drawing({...a.points,...b.points,m:[20,20]},[...a.curves,...b.curves,'circle m 10']);
  near(sizes(p),[16,100*PI-16,1600-100*PI]);
  const regions=drawingRegions(p);expect(regions.map(r=>r.holes.length).sort()).toEqual([0,1]);
  const made=evaluateDrawing(p);expect(polygonArea(made.contour)).toBeGreaterThan(0);expect(made.islands).toHaveLength(1);
  for(const {contour,holes} of [made,...made.islands]){expect(polygonArea(contour)).toBeGreaterThan(0);for(const h of holes)expect(polygonArea(h)).toBeLessThan(0);}
 });
 it('splits an area by a line across it, and joins the parts again',()=>{
  const a=box('a',0,0,40,20),p=drawing({...a.points,u:[15,-5],v:[15,25]},[...a.curves,'line u v']);
  near(sizes(p),[300,500]);const {join,ends}=arrangeDrawing(p);expect(ends).toHaveLength(2);
  const [whole,...rest]=join([0,1]);expect(rest).toHaveLength(0);expect(whole.outer.kind==='outline'&&whole.outer.points.length).toBe(4);
 });
 it('finds the areas of crossing circles',()=>{
  const p=drawing({a:[0,0],b:[10,0]},['circle a 10','circle b 10']),lens=200*Math.acos(.5)-5*Math.sqrt(300);
  near(sizes(p),[lens,100*PI-lens,100*PI-lens]);
 });
 it('takes a T junction, touching shapes and shared edges',()=>{
  const a=box('a',0,0,10,10);
  near(sizes(drawing({...a.points,m:[5,0],n:[5,10]},[...a.curves,'line m n'])),[50,50]);
  const b=box('b',10,10,5,5);near(sizes(drawing({...a.points,...b.points},[...a.curves,...b.curves])),[25,100]);
  const c=box('c',10,2,5,5);near(sizes(drawing({...a.points,...c.points},[...a.curves,...c.curves])),[25,100]);
  near(sizes(drawing({...a.points,m:[5,5]},[...a.curves,'circle m 5'])),[...Array(4).fill((100-25*PI)/4),25*PI].sort((x,y)=>x-y));
 });
 it('closes a slot of lines and tangent arcs',()=>{
  const p=drawing({a:[0,0],b:[20,0],c:[20,10],d:[0,10]},['line a b','arc b c 1','line c d','arc d a 1']);near(sizes(p),[200+25*PI]);
 });
 it('leaves out loose ends, bridges and helper lines',()=>{
  const a=box('a',0,0,40,40),b=box('b',10,10,10,10),p=drawing({...a.points,...b.points,x:[50,50]},[...a.curves,...b.curves,'line a1 b1','line a3 x','line a1 a3']);
  p.curves[p.curves.length-1].construction=true;near(sizes(p),[100,1500]);
 });
 it('makes four separate circles four shapes',()=>{
  const p=drawing({a:[0,0],b:[30,0],c:[30,30],d:[0,30]},['a','b','c','d'].map(c=>`circle ${c} 4`));expect(drawingRegions(p)).toHaveLength(4);expect(evaluateDrawing(p).islands).toHaveLength(3);
 });
 it('finds chosen areas again after a change',()=>{
  const a=box('a',0,0,40,20),p=drawing({...a.points,u:[15,0],v:[15,20]},[...a.curves,'line u v']),{areas}=arrangeDrawing(p),small=areas.findIndex(x=>x.area<400);
  const choice=[{at:areas[small].at,curves:areas[small].curves}];
  p.points.u=[5,0];p.points.v=[5,20];const after=arrangeDrawing(p).areas;near(chosenDrawnAreas(after,choice).map(i=>after[i].area),[100]);
  expect(insideDrawnRegion([2,2],after[chosenDrawnAreas(after,choice)[0]])).toBe(true);
 });
 it('refuses what is not a drawing',()=>{
  const p=drawing({a:[0,0],b:[1,0]},['line a b']);expect(()=>checkSketchDrawing(p)).not.toThrow();expect(()=>drawingRegions(p)).toThrow('Nothing is closed');
  expect(()=>checkSketchDrawing({...p,curves:[{id:'c',kind:'line',from:'a',to:'z'}]})).toThrow();
  expect(()=>checkSketchDrawing({...p,rules:[{id:'r',kind:'horizontal',a:'a',b:'a'}]})).toThrow();
 });
 it('arranges a full sketch quickly',()=>{
  const points:Record<string,SketchPoint>={},curves:string[]=[];for(let i=0;i<20;i++){points[`h${i}`]=[-1,i];points[`i${i}`]=[20,i];points[`v${i}`]=[i,-1];points[`w${i}`]=[i,20];curves.push(`line h${i} i${i}`,`line v${i} w${i}`);}
  const began=performance.now();expect(arrangeDrawing(drawing(points,curves)).areas).toHaveLength(361);expect(performance.now()-began).toBeLessThan(1500);
 });
});

const g=globalThis as unknown as {self?:unknown;solveBrickwrightDrawing?:(input:string)=>string};
const had=g.self;g.self=g;(0,eval)(readFileSync(new URL('../packages/editor/assets/sketch-constraints.dart.js',import.meta.url),'utf8'));if(had===undefined)delete g.self;else g.self=had;
const value=(v:number|string)=>featureValue(v,{});
const ask=(p:SketchDrawingProfile,options:Parameters<typeof drawingSolveRequest>[2]={})=>JSON.parse(g.solveBrickwrightDrawing!(JSON.stringify(drawingSolveRequest(p,value,options))));
const solve=(p:SketchDrawingProfile,options:Parameters<typeof drawingSolveRequest>[2]={freedom:true})=>{const raw=ask(p,options),read=readDrawingSolution(p,raw,value);if(!read.ok)throw new Error('unsolved '+JSON.stringify(raw));return read;};
const rules=(...list:object[])=>list.map((r,i)=>({id:`r${i}`,...r}) as DrawnRule);

describe('rules of a drawn sketch, solved by dart_csp',()=>{
 it('makes a crooked rectangle straight and gives it its size',()=>{
  const p=drawing({a:[0,0],b:[21,1],c:[20,9],d:[-1,11]},['line a b','line b c','line c d','line d a'],rules({kind:'fix',point:'a',at:[0,0]},{kind:'horizontal',a:'a',b:'b'},{kind:'vertical',a:'b',b:'c'},{kind:'horizontal',a:'c',b:'d'},{kind:'vertical',a:'d',b:'a'},{kind:'distance',a:'a',b:'b',value:25},{kind:'distance',a:'b',b:'c',value:'20 / 2'}));
  const s=solve(p);near(s.profile.points.c as number[],[25,10]);expect(s.freedom).toMatchObject({degrees:0,spare:[]});expect(s.freedom!.settledPoints.sort()).toEqual(['a','b','c','d']);expect(s.freedom!.settledCurves).toHaveLength(4);
 });
 it('names a rule that says nothing new, and what is still free',()=>{
  const p=drawing({a:[0,0],b:[10,0]},['line a b'],rules({kind:'fix',point:'a',at:[0,0]},{kind:'horizontal',a:'a',b:'b'},{kind:'horizontal',a:'b',b:'a'}));
  expect(solve(p).freedom).toMatchObject({degrees:1,spare:['r2'],settledPoints:['a']});
 });
 it('reports rules that contradict each other',()=>{
  const p=drawing({a:[0,0],b:[10,0]},['line a b'],rules({kind:'distance',a:'a',b:'b',value:10},{kind:'distance',a:'b',b:'a',value:12}));
  const read=readDrawingSolution(p,ask(p),value);expect(read.ok).toBe(false);expect(!read.ok&&read.rules.length).toBeGreaterThan(0);
 });
 const L={a:[0,0],b:[20,3],c:[1,15],d:[22,19],m:[30,8],n:[45,10],q:[9,9]} as Record<string,SketchPoint>,C=['line a b','line c d','circle m 6','circle n 9','arc b d 0.4'];
 const cases:[string,object][]=[
  ['parallel',{kind:'parallel',a:'c0',b:'c1'}],['perpendicular',{kind:'perpendicular',a:'c0',b:'c1'}],['collinear',{kind:'collinear',a:'c0',b:'c1'}],
  ['equal lines',{kind:'equal',a:'c0',b:'c1'}],['equal circles',{kind:'equal',a:'c2',b:'c3'}],['equal arc and circle',{kind:'equal',a:'c4',b:'c2'}],
  ['concentric',{kind:'concentric',a:'c2',b:'c4'}],['tangent line and circle',{kind:'tangent',a:'c0',b:'c2'}],['tangent line and arc',{kind:'tangent',a:'c4',b:'c0'}],['tangent circles',{kind:'tangent',a:'c2',b:'c3'}],
  ['point on line',{kind:'on',point:'q',curve:'c0'}],['point on arc',{kind:'on',point:'q',curve:'c4'}],['middle of a line',{kind:'midpoint',point:'q',curve:'c0'}],['middle of an arc',{kind:'midpoint',point:'q',curve:'c4'}],
  ['symmetric',{kind:'symmetric',a:'q',b:'m',about:'c0'}],['distance x',{kind:'distance-x',a:'d',b:'a',value:12}],['distance y',{kind:'distance-y',a:'a',b:'d',value:30}],
  ['point to line',{kind:'line-distance',point:'q',curve:'c0',value:4}],['radius',{kind:'radius',curve:'c4',value:14}],['diameter',{kind:'diameter',curve:'c2',value:9}],['angle',{kind:'angle',a:'c0',b:'c1',value:35}]];
 it.each(cases)('%s',(_,rule)=>{const p=drawing(L,C,rules(rule));expect(brokenDrawnRules(p,value)).toHaveLength(1);const s=solve(p);expect(s.freedom!.degrees).toBe(14+3-(['collinear','concentric','midpoint','symmetric'].includes((rule as {kind:string}).kind)?2:1));});
 it('follows a dragged corner and keeps the rules, fast enough to draw with',()=>{
  // Twelve boxes in a row, each tied to the next: 48 points.
  const points:Record<string,SketchPoint>={},curves:string[]=[],list:object[]=[];
  for(let i=0;i<12;i++){const b=box(`b${i}x`,i*12,0,10,8);Object.assign(points,b.points);curves.push(...b.curves);const n=(k:number)=>`b${i}x${k}`;list.push({kind:'horizontal',a:n(1),b:n(2)},{kind:'vertical',a:n(2),b:n(3)},{kind:'horizontal',a:n(3),b:n(4)},{kind:'vertical',a:n(4),b:n(1)});if(i)list.push({kind:'distance-x',a:`b${i-1}x2`,b:n(1),value:2},{kind:'horizontal',a:`b${i-1}x2`,b:n(1)},{kind:'equal',a:`c${i*4-3}`,b:`c${i*4+1}`});}
  let p=drawing(points,curves,rules(...list));solve(p,{key:'k'});const times:number[]=[];
  for(let i=1;i<=10;i++){const to:SketchPoint=[142+i,8+i],began=performance.now();const s=solve(p,{key:'k',targets:{b11x3:to}});times.push(performance.now()-began);p=s.profile;near(p.points.b11x3 as number[],to);}
  console.log('drag of 48 points, ms:',times.map(t=>t.toFixed(0)).join(' '));near([p.points.b0x4[1]-p.points.b0x1[1]],[p.points.b11x4[1]-p.points.b11x1[1]]);
 });
});

describe('drawn sketches in the model',()=>{
 it('are saved with version 92, and only when their rules hold',()=>{
  const session=createCadSession(),a=box('a',0,0,20,10),id=session.addSketch(drawing({...a.points,m:[10,5]},[...a.curves,'circle m 3'],rules({kind:'radius',curve:'c4',value:3})),{name:'Plate'});
  expect(session.state.document.version).toBe(92);validateDocument(JSON.parse(JSON.stringify(session.state.document)));
  const broken=JSON.parse(JSON.stringify(session.state.document));broken.sketches[id].profile.curves[4].radius=4;expect(()=>validateDocument(broken)).toThrow('rules do not hold');
  const old=JSON.parse(JSON.stringify(session.state.document));old.version=91;expect(()=>validateDocument(old)).toThrow();
 });
 it('is solved again when a parameter it uses changes, with angles in degrees',async()=>{
  const p=drawing({a:[0,0],b:[20,0],c:[0,10]},['line a b','line a c','line b c'],rules({kind:'fix',point:'a',at:[0,0]},{kind:'horizontal',a:'a',b:'b'},{kind:'distance',a:'a',b:'b',value:'wide'},{kind:'angle',a:'c0',b:'c1',value:'lean'},{kind:'distance',a:'a',b:'c',value:10}));
  const design=(wide:string,lean:string)=>({version:1 as const,parameters:{wide:{expression:wide,unit:'mm' as const},lean:{expression:lean,unit:'deg' as const}},bindings:[]});
  const session=createCadSession();session.setParametric(design('20 mm','90 deg'));const id=session.addSketch(p,{name:'Wedge'});
  expect(()=>session.setParametric(design('30 mm','90 deg'))).toThrow('requires solving');
  const solver=Object.assign(async()=>{throw new Error('no outline here');},{drawing:async(request:unknown)=>JSON.parse(g.solveBrickwrightDrawing!(JSON.stringify(request)))});
  await session.setParametricWithOutlineSolve(design('30 mm','60 deg'),solver,new AbortController().signal);
  const now=()=>(session.state.document.sketches![id].profile as SketchDrawingProfile).points;near(now().b as number[],[30,0]);near(now().c as number[],[5,10*Math.sin(Math.PI/3)]);
  session.undo();near(now().b as number[],[20,0]);
  await expect(session.setParametricWithOutlineSolve(design('30 mm','60 deg'),Object.assign(async()=>[],{}),new AbortController().signal)).rejects.toThrow('Wedge');
 });
 it('can be saved while still open',()=>{const session=createCadSession();expect(()=>session.addSketch(drawing({a:[0,0],b:[5,5]},['line a b']),{name:'Open'})).not.toThrow();});
});
