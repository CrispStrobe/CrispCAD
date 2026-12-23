// SPDX-License-Identifier: BSD-3-Clause
// The sketcher's drawing tools (sketch-edit.ts), each solved by dart_csp afterwards: what they make must hold together.
import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {SketchDraft,arrangeDrawing,brokenDrawnRules,checkSketchDrawing,drawingFromProfile,drawingRegions,drawingSolveRequest,drawnCircleOf,drawnLength,emptyDrawing,evaluateSketch,featureValue,measuredRule,offeredRules,readDrawingSolution} from '@brickwright/cad-core';
import type {CadDocument,SketchDrawingProfile,SketchPoint,SketchProfile} from '@brickwright/cad-core';

const g=globalThis as unknown as {self?:unknown;solveBrickwrightDrawing?:(input:string)=>string};
const had=g.self;g.self=g;(0,eval)(readFileSync(new URL('../packages/editor/assets/sketch-constraints.dart.js',import.meta.url),'utf8'));if(had===undefined)delete g.self;else g.self=had;
const value=(v:number|string)=>featureValue(v,{});
function solved(draft:SketchDraft|SketchDrawingProfile,targets?:Record<string,SketchPoint>){
 const p=draft instanceof SketchDraft?draft.profile:draft;checkSketchDrawing(p);
 const raw=JSON.parse(g.solveBrickwrightDrawing!(JSON.stringify(drawingSolveRequest(p,value,{freedom:true,...(targets?{targets}:{})})))),read=readDrawingSolution(p,raw,value);
 if(!read.ok)throw new Error('unsolved '+JSON.stringify(raw));return {p:read.profile,...read.freedom!};
}
const start=()=>new SketchDraft(emptyDrawing('d'));
const areas=(p:SketchDrawingProfile)=>arrangeDrawing(p).areas.map(a=>a.area).sort((a,b)=>a-b);
/** The tools themselves leave a sketch whose rules hold. */
const holds=(d:SketchDraft)=>{expect(brokenDrawnRules(d.profile,value)).toEqual([]);return solved(d);};

describe('shapes',()=>{
 it('a rectangle keeps its right angles when a corner is dragged',()=>{const d=start(),{corners}=d.rectangle([0,0],[20,10]);const s=holds(d);expect(s.degrees).toBe(4);const q=solved(d,{[corners[2]]:[33,14]}).p;expect(areas(q)[0]).toBeCloseTo(33*14,0);});
 it('a rectangle from its middle keeps the middle',()=>{const d=start(),m=d.centredRectangle([5,5],[15,9]);expect(holds(d).degrees).toBe(4);expect(d.points[m.middle]).toEqual([5,5]);expect(areas(d.profile)).toEqual([160]);});
 it.each([3,5,6,8])('a polygon with %i sides stays regular',sides=>{const d=start(),m=d.polygon([3,4],[13,4],sides);const s=holds(d);expect(s.degrees).toBe(4);const q=solved(d,{[m.corners[0]]:[18,8]}).p,l=m.curves.map(id=>drawnLength(q,q.curves.find(c=>c.id===id)!));for(const v of l)expect(v).toBeCloseTo(l[0],5);});
 it('a star',()=>{const d=start();d.star([0,0],[0,10],5);expect(holds(d).degrees).toBe(5);expect(drawingRegions(d.profile)).toHaveLength(1);});
 it('a slot stays a slot when it is turned by its middle',()=>{const d=start();d.slot([0,0],[20,0],4);const s=holds(d);expect(s.degrees).toBe(5);expect(areas(d.profile)[0]).toBeCloseTo(160+16*Math.PI,6);const end=Object.keys(d.points).find(id=>d.points[id][0]===20&&d.points[id][1]===0)!;expect(brokenDrawnRules(solved(d,{[end]:[15,15]}).p,value)).toEqual([]);});
 it('a smooth curve through points, open and closed, and an ellipse',()=>{
  const d=start();d.smooth([[0,0],[10,8],[22,3],[30,12]]);holds(d);
  const c=start();c.smooth([[0,0],[10,-3],[20,6],[8,14]],true);holds(c);expect(drawingRegions(c.profile)).toHaveLength(1);
  const e=start();e.ellipse([2,3],[22,3],8);holds(e);expect(areas(e.profile)[0]/(Math.PI*160)).toBeCloseTo(1,3);
 });
});
describe('changing',()=>{
 it('rounds a corner and keeps sizes measured to it',()=>{
  const d=start(),{corners:c}=d.rectangle([0,0],[20,10]);d.rule({kind:'distance',a:c[0],b:c[1],value:20});d.rule({kind:'distance',a:c[1],b:c[2],value:10});d.fillet(c[2],3);
  const s=holds(d);expect(s.degrees).toBe(2);expect(areas(s.p)[0]).toBeCloseTo(200-9*(1-Math.PI/4),6);
  const wider=new SketchDraft(s.p);wider.setValue(wider.rules.find(r=>r.kind==='distance')!.id,30);expect(areas(solved(wider).p)[0]).toBeCloseTo(300-9*(1-Math.PI/4),5);
 });
 it('rounds four corners with one radius',()=>{const d=start(),{corners}=d.rectangle([0,0],[40,30]);d.rule({kind:'distance',a:corners[0],b:corners[1],value:40});d.rule({kind:'distance',a:corners[1],b:corners[2],value:30});d.fillets(corners,5);expect(holds(d).degrees).toBe(2);const id=d.rules.find(r=>r.kind==='radius')!.id;d.setValue(id,8);expect(areas(solved(d).p)[0]).toBeCloseTo(1200-4*64*(1-Math.PI/4),5);expect(()=>d.fillet(corners[0],3)).toThrow();});
 it('rounds a corner between a line and an arc, and refuses what does not fit',()=>{const d=start(),a=d.point([0,0]),b=d.point([20,0]),c=d.point([20,20]);d.line(a,b);d.arc(b,c,.5);d.fillet(b,2);holds(d);const e=start(),r=e.rectangle([0,0],[10,5]);expect(()=>e.fillet(r.corners[0],6)).toThrow('does not fit');});
 it('bevels a corner',()=>{const d=start(),{corners}=d.rectangle([0,0],[20,10]);d.chamfer(corners[0],2);expect(areas(holds(d).p)[0]).toBeCloseTo(198,9);});
 it('trims a line between two others, and a circle',()=>{
  const d=start(),{curves}=d.rectangle([0,0],[20,10]),l=d.line(d.point([5,-5]),d.point([5,15]));d.rule({kind:'vertical',a:(d.curve(l) as {from:string}).from,b:(d.curve(l) as {to:string}).to});
  d.trim(l,[5,-3]);d.trim(l,[5,14]);holds(d);expect(areas(d.profile)).toEqual([50,150]);expect(d.ends).toEqual([]);
  d.trim(curves[0],[12,0]);holds(d);expect(areas(d.profile)).toEqual([50]);
  const e=start(),a=e.circle(e.point([0,0]),10),b=e.circle(e.point([10,0]),10);e.trim(b,[1,0]);holds(e);expect(areas(e.profile)).toHaveLength(2);expect(e.curve(b).kind).toBe('arc');expect(e.curve(a).kind).toBe('circle');
 });
 it('cuts the middle out of a line',()=>{const d=start(),l=d.line(d.point([0,0]),d.point([30,0]));d.line(d.point([10,-5]),d.point([10,5]));d.line(d.point([20,-5]),d.point([20,5]));d.trim(l,[15,0]);holds(d);expect(d.curves).toHaveLength(4);expect(d.curves.map(c=>drawnLength(d,c)).sort()).toEqual([10,10,10,10]);});
 it('splits and joins',()=>{const d=start(),{curves,corners}=d.rectangle([0,0],[20,10]);const m=d.split(curves[0],[7,1]);expect(d.points[m]).toEqual([7,0]);holds(d);expect(areas(d.profile)).toEqual([200]);d.remove([curves[1]]);expect(d.ends).toHaveLength(2);const [x]=[corners[1]];expect(d.points[x]).toBeDefined();});
 it('offsets a closed chain both ways, with one size for all sides',()=>{
  const d=start(),{curves,corners}=d.rectangle([0,0],[20,10]);d.rule({kind:'distance',a:corners[0],b:corners[1],value:20});d.rule({kind:'distance',a:corners[1],b:corners[2],value:10});d.fillet(corners[2],3);const chain=d.chain(curves[0]);expect(chain).toHaveLength(5);
  d.offset(chain,2);holds(d);expect(areas(d.profile)[0]).toBeCloseTo(16*6-1*(1-Math.PI/4),5);
  const rule=d.rules.find(r=>r.kind==='line-distance')!;d.setValue(rule.id,1);expect(areas(solved(d).p).at(-1)).toBeCloseTo(18*8-4*(1-Math.PI/4),4);
  expect(()=>d.offset(chain,6)).toThrow('leaves nothing');
  const o=start(),q=o.rectangle([0,0],[20,10]);o.offset(o.chain(q.curves[0]),-3);holds(o);expect(areas(o.profile).reduce((a,b)=>a+b)).toBeCloseTo(26*16,6);
 });
 it('offsets an open chain and a circle',()=>{const d=start(),a=d.point([0,0]),b=d.point([10,0]),c=d.point([10,10]),l=d.line(a,b);d.line(b,c);d.offset(d.chain(l),2);holds(d);expect(d.curves).toHaveLength(4);const e=start();e.offset([e.circle(e.point([0,0]),8)],3);expect(areas(holds(e).p)[0]).toBeCloseTo(25*Math.PI,6);});
 it('mirrors, and both sides stay the same',()=>{
  const d=start(),axis=d.line(d.point([0,-20]),d.point([0,20]),true),c=d.circle(d.point([10,5]),3),l=d.line(d.point([5,0]),d.point([9,-6])),r=d.arc(d.point([9,-6]),d.point([15,0]),.4);
  for(const point of Object.keys(d.points).filter(id=>d.points[id][0]===0))d.rule({kind:'fix',point,at:d.points[point]});expect(d.mirror([c,l,r],axis)).toHaveLength(3);holds(d);const p=Object.keys(d.points).find(id=>d.points[id][0]===10)!,q=solved(d,{[p]:[14,9]}).p;expect(Object.values(q.points).some(v=>Math.abs(v[0]+14)<1e-4&&Math.abs(v[1]-9)<1e-4)).toBe(true);
 });
 it('repeats in rows and round a middle',()=>{
  const d=start(),c=d.circle(d.point([0,0]),2);d.repeat([c],{kind:'rows',count:3,across:10,rows:2,up:10},value);holds(d);expect(drawingRegions(d.profile)).toHaveLength(6);
  const e=start(),r=e.rectangle([10,-1],[14,1]);e.repeat(r.curves,{kind:'round',middle:e.point([0,0]),count:6,angle:360},value);holds(e);expect(drawingRegions(e.profile)).toHaveLength(6);
 });
 it('turns, sizes and flips',()=>{
  const d=start(),{curves,corners}=d.rectangle([0,0],[20,10]);d.rule({kind:'distance',a:corners[0],b:corners[1],value:20});
  d.transform(curves,p=>[2*p[0],2*p[1]],{scale:2});holds(d);expect(areas(d.profile)).toEqual([800]);expect(d.rules.find(r=>r.kind==='distance')).toMatchObject({value:40});
  const c=Math.cos(.5),s=Math.sin(.5);d.transform(curves,p=>[p[0]*c-p[1]*s,p[0]*s+p[1]*c]);holds(d);expect(d.rules.map(r=>r.kind)).toEqual(['distance']);
 });
 it('joins two loose ends, bends a line and smooths a corner',()=>{
  const d=start(),a=d.point([0,0]),b=d.point([10,0]),c=d.point([10,10]),e=d.point([.5,.5]),l=d.line(a,b);d.line(b,c);d.line(c,e);expect(d.ends).toHaveLength(2);d.merge(a,e);expect(d.ends).toHaveLength(0);
  d.bend(l,[5,-3]);const k=d.curve(l);expect(k.kind).toBe('arc');expect(drawnCircleOf(d,k)!.radius).toBeCloseTo((25+9)/6,6);d.bend(l,[5,0]);expect(d.curve(l).kind).toBe('line');
  d.smoothAt(b,true);holds(d);d.smoothAt(b,false);expect(d.rules).toHaveLength(0);
 });
});
describe('rules and sizes by what is chosen',()=>{
 it('offers what fits and measures it',()=>{
  const d=start(),{curves,corners}=d.rectangle([0,0],[20,10]),c=d.circle(d.point([5,5]),2),m=(d.curve(c) as {center:string}).center;
  expect(offeredRules(d,[],[curves[0],curves[1]]).map(r=>r.kind)).toEqual(['parallel','perpendicular','equal','collinear']);expect(offeredRules(d,[],[curves[0],c]).map(r=>r.kind)).toEqual(['tangent']);expect(offeredRules(d,[m],[curves[0]]).map(r=>r.kind)).toEqual(['on','midpoint']);
  expect(measuredRule(d,[],[curves[0]])).toMatchObject({kind:'distance',value:20});expect(measuredRule(d,[],[c])).toMatchObject({kind:'diameter',value:4});expect(measuredRule(d,[],[curves[0],curves[2]])).toMatchObject({kind:'line-distance',value:10});expect(measuredRule(d,[],[curves[0],curves[1]])).toMatchObject({kind:'angle',value:90});
  expect(measuredRule(d,[],[c,curves[3]])).toMatchObject({kind:'line-distance',value:5});expect(measuredRule(d,[corners[0],corners[2]],[],'x')).toMatchObject({kind:'distance-x',value:20});
 });
});
describe('older sketches',()=>{
 const doc={version:92,parametric:{version:1,parameters:{},bindings:[]}} as unknown as CadDocument,area=(p:SketchProfile)=>{const {contour,holes=[]}=evaluateSketch({version:1,id:'s',name:'S',plane:'XY',profile:p},doc);const one=(l:SketchPoint[])=>Math.abs(l.reduce((s,a,i)=>{const b=l[(i+1)%l.length];return s+(a[0]*b[1]-b[0]*a[1])/2;},0));return one(contour)-holes.reduce((s,h)=>s+one(h),0);};
 it.each<[string,SketchProfile]>([
  ['rectangle',{kind:'rectangle',id:'r',width:'2 * 12',depth:9}],['circle',{kind:'circle',id:'r',radius:'3 + 2',segments:64,center:[4,1]}],
  ['outline with arcs',{kind:'outline',id:'r',points:[[0,0],[20,0],[20,10],[0,10]],bulges:[0,1,0,.3]}],
  ['outline with rules',{kind:'outline',id:'r',points:[[0,0],[20,0],[20,10],[0,10]],vertexIds:['a','b','c','d'],relations:[{kind:'horizontal',edge:['a','b']},{kind:'length',edge:['a','b'],length:'4 * 5'},{kind:'perpendicular',edge:['a','b'],other:['b','c']},{kind:'equal',edge:['a','b'],other:['c','d']}]}],
  ['region',{kind:'region',id:'r',loops:[{kind:'outline',id:'a',points:[[0,0],[20,0],[20,20],[0,20]]},{kind:'circle',id:'b',center:[10,10],radius:4,segments:64}]}],
 ])('%s opens as a drawing of the same size, twice alike',(_,profile)=>{const p=drawingFromProfile(profile,doc);solved(p);expect(area(p)/area(profile)).toBeCloseTo(1,3);expect(drawingFromProfile(profile,doc)).toEqual(p);});
});
