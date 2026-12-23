// SPDX-License-Identifier: BSD-3-Clause
// What can still be changed in a drawn sketch (document version 93): patterns, curves with handles, text, edges of a face.
import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {SketchDraft,brokenDrawnRules,checkSketchDrawing,createCadSession,curvesOfPolylines,drawingFromProfile,drawingRegions,drawnContour,emptyDrawing,facePieces,featureValue,madeCurves,madeHolds,parseDocument,remakeDrawing,replaceMade,solveDrawing,textRunsBack} from '@brickwright/cad-core';
import type {DrawnValue,SketchDrawingProfile,SketchPoint} from '@brickwright/cad-core';
import {textProfileOutlines} from '@brickwright/cad-geometry';

const g=globalThis as unknown as {self?:unknown;solveBrickwrightDrawing?:(input:string)=>string};
const had=g.self;g.self=g;(0,eval)(readFileSync(new URL('../packages/editor/assets/sketch-constraints.dart.js',import.meta.url),'utf8'));if(had===undefined)delete g.self;else g.self=had;
let asked=0;const ask=async(request:unknown)=>{asked++;return JSON.parse(g.solveBrickwrightDrawing!(JSON.stringify(request)));};
const value:DrawnValue=v=>featureValue(v,{});
const start=()=>new SketchDraft(emptyDrawing('sketch'));
const solve=async(p:SketchDrawingProfile)=>{const s=await solveDrawing(p,value,ask,{freedom:true});if(!s.ok)throw new Error('unsolved '+s.rules.join());return s;};
const letters=(text:string,font:'sans'|'serif'|'mono'='sans')=>textProfileOutlines({kind:'text',text,font,size:1,spacing:1,halign:'left',valign:'bottom',curveSteps:4});
const area=(p:SketchDrawingProfile)=>drawingRegions(p).reduce((sum,r)=>sum+[r.outer,...r.holes].map(drawnContour).reduce((s,l,i)=>s+(i?-1:1)*Math.abs(l.reduce((a,q,k)=>{const r=l[(k+1)%l.length];return a+q[0]*r[1]-r[0]*q[1];},0)/2),0),0);
const near=(a:readonly number[],b:readonly number[],digits=5)=>b.forEach((v,i)=>expect(a[i]).toBeCloseTo(v,digits));

describe('patterns that can be changed',()=>{
 it('follow their original, and keep names when the count changes',async()=>{
  const d=start(),m=d.point([5,5]),c=d.circle(m,2);d.rule({kind:'diameter',curve:c,value:4});const id=d.repeat([c],{kind:'rows',count:3,across:10,rows:2,up:12},value);
  checkSketchDrawing(d.profile);expect(drawingRegions(d.profile)).toHaveLength(6);const before=madeCurves(d,id).map(k=>k.id);
  d.setRepeat(id,{count:4},value);const now=madeCurves(d,id).map(k=>k.id);expect(now).toHaveLength(7);for(const k of before)expect(now).toContain(k);
  d.setValue(d.rules[0].id,6);const s=await solve(d.profile);expect(s.profile.curves.every(k=>k.kind==='circle'&&Math.abs(k.radius-3)<1e-9)).toBe(true);expect(madeHolds(s.profile,value)).toBe(true);
 });
 it('carry lines and rules that are drawn to a copy, and these follow',async()=>{
  const d=start(),m=d.point([0,0]);d.rule({kind:'fix',point:m,at:[0,0]});const c=d.circle(m,2);const id=d.repeat([c],{kind:'rows',count:3,across:10},value);
  const last=madeCurves(d,id).at(-1)!;expect(last.kind==='circle'&&d.points[last.center]).toEqual([20,0]);
  const end=d.point([20,15]);d.line((last as {center:string}).center,end);d.rule({kind:'vertical',a:(last as {center:string}).center,b:end});
  d.setRepeat(id,{across:12},value);const s=await solve(d.profile);near(s.profile.points[end],[24,15]);expect(brokenDrawnRules(s.profile,value)).toEqual([]);
 });
 it('go round a point, and a pattern of a pattern works',async()=>{
  const d=start(),m=d.point([0,0]),r=d.rectangle([10,-1],[14,1]),id=d.repeat(r.curves,{kind:'round',middle:m,count:6,angle:360},value);expect(drawingRegions(d.profile)).toHaveLength(6);
  d.repeat([...r.curves,...madeCurves(d,id).map(c=>c.id)],{kind:'rows',count:2,across:40},value);expect(drawingRegions(d.profile)).toHaveLength(12);
  d.setRepeat(id,{count:8},value);d.remake(value);expect(drawingRegions(d.profile)).toHaveLength(16);checkSketchDrawing(d.profile);
 });
 it('hold still: nothing they made goes to the solver without need',async()=>{
  const d=start(),r=d.rectangle([0,0],[4,4]);d.repeat(r.curves,{kind:'rows',count:20,across:6,rows:10,up:6},value);const began=performance.now();await solve(d.profile);expect(performance.now()-began).toBeLessThan(1500);
 });
 it('become lines when one of them is trimmed, and go when the original goes',()=>{
  const d=start(),r=d.rectangle([0,0],[4,4]),id=d.repeat(r.curves,{kind:'rows',count:3,across:6},value),one=madeCurves(d,id)[0].id;
  const e=new SketchDraft(d.profile);e.fillet((e.curve(one) as {from:string}).from,1);expect(e.made).toEqual([]);expect(drawingRegions(e.profile)).toHaveLength(3);
  d.remove(r.curves);expect(d.made).toEqual([]);expect(drawingRegions(d.profile)).toHaveLength(2);
 });
 it('change with a parameter, also without a solver, and are chosen where the original is',async()=>{
  const session=createCadSession(),design=(n:number)=>({version:1 as const,parameters:{holes:{expression:String(n),unit:'scalar' as const}},bindings:[]});session.setParametric(design(3));
  const doc=session.state.document,v:DrawnValue=(x,unit)=>featureValue(x,doc,unit),d=start();d.rectangle([-5,-5],[60,5]);const c=d.circle(d.point([0,0]),2);d.areas=[{at:[0,0],curves:[c]}];d.repeat([c],{kind:'rows',count:'holes',across:8},v);
  expect(drawingRegions(d.profile)).toHaveLength(3);const id=session.addSketch(d.profile,{name:'Dots'});expect(session.state.document.version).toBe(93);
  expect(()=>session.setParametric(design(5))).toThrow('requires solving');
  await session.setParametricWithOutlineSolve(design(5),Object.assign(async()=>[] as SketchPoint[],{}),new AbortController().signal);
  expect(drawingRegions(session.state.document.sketches![id].profile as SketchDrawingProfile)).toHaveLength(5);
  parseDocument(session.serialize());
  const broken=JSON.parse(session.serialize());broken.sketches[id].profile.made[0].across=9;expect(()=>parseDocument(JSON.stringify(broken))).toThrow('rules do not hold');
  broken.version=92;expect(()=>parseDocument(JSON.stringify(broken))).toThrow();
 });
});
describe('curves with handles',()=>{
 it('go through their points smoothly and follow them',async()=>{
  const d=start(),p=[[0,0],[10,8],[25,-3],[40,5]].map(q=>d.point(q as SketchPoint)),id=d.curveThrough(p,value);checkSketchDrawing(d.profile);
  const made=madeCurves(d,id);expect(made).toHaveLength(36);
  for(let i=1;i<made.length;i++){const out=(c:typeof made[0],end:0|1):number=>{if(c.kind==='circle')return 0;const a=d.points[c.from],b=d.points[c.to];return Math.atan2(b[1]-a[1],b[0]-a[0])+(end?1:-1)*(c.kind==='arc'?2*Math.atan(c.bulge):0);};expect(Math.abs(Math.sin(out(made[i-1],1)-out(made[i],0)))).toBeLessThan(1e-6);}
  d.points[p[1]]=[10,12];d.remake(value);expect(madeCurves(d,id).some(c=>c.kind!=='circle'&&c.to===p[1])).toBe(true);await solve(d.profile);
 });
 it('are true to the curve of their handles, turn both handles, and can have a corner',()=>{
  const d=start(),p=[[0,0],[30,0]].map(q=>d.point(q as SketchPoint)),id=d.curveThrough(p,value,false,[[10,20,0,0],[0,0,-10,20]]);
  const q=(t:number)=>{const s=1-t;return [3*s*s*t*10+3*s*t*t*20+30*t**3,3*s*s*t*20+3*s*t*t*20];},pts=madeCurves(d,id).flatMap(c=>{if(c.kind==='circle')return [];return [d.points[c.to]];});
  for(const r of pts)expect(Math.min(...Array.from({length:3001},(_,i)=>{const w=q(i/3000);return Math.hypot(w[0]-r[0],w[1]-r[1]);}))).toBeLessThan(.02);
  const e=start(),m=[[0,0],[10,0],[20,0]].map(v=>e.point(v as SketchPoint)),k=e.curveThrough(m,value);e.setHandle(k,1,0,[0,5],value);near(e.handles(k)[1],[0,5,0,-10/3]);e.setHandle(k,1,1,[-4,0],value,true);near(e.handles(k)[1],[0,5,-4,0]);e.setHandle(k,1,0,undefined,value);expect(e.made[0]).not.toHaveProperty('handles');
 });
 it('close, and are moved, turned and flipped with their handles',()=>{
  const d=start(),p=[[10,0],[0,10],[-10,0],[0,-10]].map(q=>d.point(q as SketchPoint)),id=d.curveThrough(p,value,true),a=area(d.profile);expect(a).toBeGreaterThan(290);expect(a).toBeLessThan(330);
  const all=()=>madeCurves(d,id).map(c=>c.id);d.transform(all(),q=>[-q[0]+3,q[1]],{turned:true});expect(area(d.profile)).toBeCloseTo(a,3);d.transform(all(),q=>[2*q[0],2*q[1]],{scale:2});expect(area(d.profile)).toBeCloseTo(4*a,2);expect(d.made).toHaveLength(1);
  const two=d.copy(all(),q=>[q[0]+60,q[1]],{rules:true});expect(d.made).toHaveLength(2);expect(two.curves.size).toBe(48);d.remake(value);expect(area(d.profile)).toBeCloseTo(8*a,2);checkSketchDrawing(d.profile);
 });
});
describe('text in a sketch',()=>{
 it.each(['sans','serif','mono'] as const)('has the letters of the font %s with their holes',font=>{
  const d=start(),id=d.text(d.point([0,0]),{text:'CrispCAD & 80',font,size:10,angle:0},letters('CrispCAD & 80',font),value);checkSketchDrawing(d.profile);
  const outline=letters('CrispCAD & 80',font).flat().map(o=>o.points.reduce((s,p,i)=>{const q=o.points[(i+1)%o.points.length];return s+p[0]*q[1]-q[0]*p[1];},0)/2),want=Math.abs(outline.reduce((a,b)=>a+b,0))*100;
  expect(Math.abs(area(d.profile)-want)/want).toBeLessThan(.01);expect(madeCurves(d,id).length).toBeLessThan(1000);
 });
 it('a long text is quick enough to draw with',()=>{
  const words='The quick brown fox jumps over the lazy dog 0123456789',d=start();d.text(d.point([0,0]),{text:words,font:'sans',size:8,angle:0},letters(words),value);const p=d.profile;let t=performance.now();const n=drawingRegions(p).length,arranged=performance.now()-t;t=performance.now();d.points[(d.made[0] as {at:string}).at]=[1,0];d.remake(value);const moved=performance.now()-t;
  expect(n).toBe(47);console.log(`${p.curves.length} curves: areas ${arranged.toFixed(0)} ms, moved ${moved.toFixed(0)} ms`);expect(arranged).toBeLessThan(1000);expect(moved).toBeLessThan(200);
 });
 it('moves with its point, changes size and angle, and its words',async()=>{
  const d=start(),at=d.point([0,0]),id=d.text(at,{text:'Ab',font:'sans',size:10,angle:0},letters('Ab'),value),a=area(d.profile);
  d.points[at]=[5,5];d.remake(value);expect(area(d.profile)).toBeCloseTo(a,4);d.transform(madeCurves(d,id).map(c=>c.id),p=>[-2*p[1],2*p[0]],{scale:2,value});
  const m=d.maker(id)!;expect(m).toMatchObject({size:20,angle:90});near(d.points[at],[-10,10]);expect(area(d.profile)).toBeCloseTo(4*a,3);
  d.text(at,{text:'Abc',font:'sans',size:20,angle:90},letters('Abc'),value,id);expect(d.made).toHaveLength(1);expect(drawingRegions(d.profile)).toHaveLength(3);await solve(d.profile);expect(()=>d.text(at,{text:' ',font:'sans',size:5,angle:0},letters(' '),value)).toThrow();
 });
});
describe('text along a line',()=>{
 /** The middle of the base line of each letter, and how far it is turned. */
 const places=(d:SketchDraft,id:string)=>(d.maker(id) as unknown as {letters:{at:SketchPoint;angle:number}[]}).letters;
 const put=(d:SketchDraft,at:string,text:string,line:string,size=5)=>{const along=d.lineAt({on:[line]})!;return d.text(at,{text,font:'sans',size,angle:0,along,flip:textRunsBack(d,along,d.points[at])},letters(text),value);};
 it('goes round a circle outside at the top and inside at the bottom, and keeps its size',()=>{
  const plain=start();plain.text(plain.point([0,0]),{text:'Rund',font:'sans',size:5,angle:0},letters('Rund'),value);
  for(const [y,sign] of [[20,1],[-20,-1]] as const){
   const d=start(),line=d.circle(d.point([0,0]),20,true),at=d.point([0,y]),id=put(d,at,'Rund',line);checkSketchDrawing(d.profile);
   const p=places(d,id);expect(p).toHaveLength(4);for(const l of p)expect(Math.hypot(...l.at)).toBeCloseTo(20,6);
   expect(p.every((l,i)=>!i||l.at[0]>p[i-1].at[0])).toBe(true);expect(Math.abs(p[0].angle)).toBeLessThan(15);expect(Math.sign(p[3].angle)).toBe(-sign);
   const far=madeCurves(d,id).flatMap(c=>c.kind==='circle'?[]:[Math.hypot(...d.points[c.from])]);expect(sign>0?Math.min(...far):Math.max(...far)).toBeCloseTo(20,0);expect(area(d.profile)).toBeCloseTo(area(plain.profile),4);
   // The circle grows: the letters keep their size and their distance.
   (d.curve(line) as {radius:number}).radius=30;d.points[at]=[0,y*1.5];d.remake(value);for(const l of places(d,id))expect(Math.hypot(...l.at)).toBeCloseTo(30,6);expect(area(d.profile)).toBeCloseTo(area(plain.profile),4);expect(madeHolds(d.profile,value)).toBe(true);
  }
 });
 it('runs on past the end of a line, and is a straight text again without it',()=>{
  const d=start(),line=d.line(d.point([0,0]),d.point([6,8]),true),at=Object.keys(d.points)[0],id=put(d,at,'Lang',line);
  for(const l of places(d,id)){expect(l.angle).toBeCloseTo(Math.atan2(8,6)*180/Math.PI,6);expect(l.at[1]*6-l.at[0]*8).toBeCloseTo(0,5);}
  const size=area(d.profile);d.remove([line]);d.remake(value);const m=d.maker(id) as {along?:unknown;letters?:unknown};expect([m.along,m.letters]).toEqual([undefined,undefined]);checkSketchDrawing(d.profile);
  const same=start();same.text(same.point([0,0]),{text:'Lang',font:'sans',size:5,angle:0},letters('Lang'),value);const box=(s:SketchDraft)=>{const q=Object.values(s.points);return [0,1].flatMap(i=>[Math.min(...q.map(p=>p[i])),Math.max(...q.map(p=>p[i]))]);};
  box(d).forEach((v,i)=>expect(v).toBeCloseTo(box(same)[i],5));expect(area(d.profile)).toBeCloseTo(size,4);
 });
 it('follows a curve with handles, also when it is taken apart, and its copies follow the copied curve',async()=>{
  const d=start(),pts=[[0,0],[20,10],[40,0]].map(p=>d.point(p as SketchPoint)),curve=d.curveThrough(pts,value),first=madeCurves(d,curve)[0].id,id=put(d,pts[0],'Welle',first);
  expect(d.maker(id)).toMatchObject({along:[curve]});const before=places(d,id).map(l=>l.at);d.points[pts[1]]=[20,20];d.remake(value);expect(places(d,id).some((l,i)=>Math.hypot(l.at[0]-before[i][0],l.at[1]-before[i][1])>1)).toBe(true);
  const solved=await solve(d.profile);expect(solved.ok).toBe(true);checkSketchDrawing(solved.profile);
  const all=d.curves.map(c=>c.id);d.copy(all,p=>[p[0]+100,p[1]],{rules:true});const copy=d.made.find(m=>m.kind==='text'&&m.id!==id) as {id:string;along:string[]};expect(copy.along).toEqual([d.made.find(m=>m.kind==='curve'&&m.id!==curve)!.id]);expect(madeHolds(d.profile,value)).toBe(true);
  places(d,copy.id).forEach((l,i)=>expect(l.at[0]-places(d,id)[i].at[0]).toBeCloseTo(100,5));checkSketchDrawing(d.profile);
  const now=places(d,id).map(l=>l.at);d.release(curve);d.remake(value);expect((d.maker(id) as unknown as {along:string[]}).along.length).toBeGreaterThan(2);places(d,id).forEach((l,i)=>expect(l.at[0]).toBeCloseTo(now[i][0],5));checkSketchDrawing(d.profile);
 });
 it('refuses a text whose letters are not all there',()=>{
  const d=start(),line=d.line(d.point([0,0]),d.point([30,0])),id=put(d,Object.keys(d.points)[0],'Ab',line),p=d.profile,m=p.made!.find(m=>m.id===id) as unknown as {letters:{curves:number}[]};m.letters[0].curves++;expect(()=>checkSketchDrawing(p)).toThrow();
 });
});
describe('edges of the face',()=>{
 it('are kept by name and replaced with new ones; lines on them follow',async()=>{
  const d=start(),edge=(w:number)=>[[[0,0],[w,0]],[[w,0],[w,20]]].map(line=>curvesOfPolylines([line as SketchPoint[]])),p=d.profile;p.made=[{id:'facefc',kind:'face',edges:[{faces:['b:f1','b:f2']},{faces:['b:f1','b:f3']}]}];replaceMade(p,'facefc',facePieces('facefc',edge(30)));
  checkSketchDrawing(p);expect(p.curves.map(c=>c.id)).toEqual(['facefcx00','facefcx01']);expect(Object.keys(p.points)).toHaveLength(3);
  const e=new SketchDraft(p),end=e.point([10,8]);const corner=(e.curve('facefcx01') as {to:string}).to;e.line(corner,end);e.rule({kind:'distance-x',a:end,b:corner,value:20});e.rule({kind:'distance-y',a:end,b:corner,value:12});
  const next=e.profile;replaceMade(next,'facefc',facePieces('facefc',edge(50)));const s=await solve(next);near(s.profile.points[corner],[50,20]);near(s.profile.points[end],[30,8]);
 });
});
it('older sketches open as before',()=>{const p=drawingFromProfile({kind:'rectangle',id:'r',width:10,depth:5},{});expect(p.made).toBeUndefined();expect(remakeDrawing(p,value)).toBe(p);expect(asked).toBeGreaterThan(0);});
