// SPDX-License-Identifier: BSD-3-Clause
// Sizes and rules between the points of a curve through space (document version 99), solved by the real solver.
import {describe,expect,it} from 'vitest';
import {LATEST_DOCUMENT_VERSION,brokenSpaceRules,contradiction,createCadSession,describeSpaceRule,drawnValueIn,findSweepParameter,nameSpacePoints,nextSpaceRule,parseDocument,serializeDocument,sketchCurve,solveSpace,solveSpaceFor,spaceAngle,spaceHolds,spaceRuleError,spaceRulePoints,spaceSizeNow,spaceSolveRequest,sweepVariantAsync,tidySpaceRules} from '@brickwright/cad-core';
import type {CadSession,SpaceProfile,SpaceRule,SpaceSolveOptions,Vec3} from '@brickwright/cad-core';
// @ts-expect-error plain module
import {solveSketch} from '../apps/shared/sketch-solver.mjs';

const signal=new AbortController().signal,plain=drawnValueIn({});
type Loose<T>=T extends unknown?Omit<T,'id'>:never;
/** Points a, b, c, … and rules that name them. */
const curve=(points:(Vec3|[number|string,number|string,number|string])[],...rules:Loose<SpaceRule>[]):SpaceProfile=>({kind:'space',id:'k',points:points.map((at,i)=>({id:'abcdefgh'[i],at:[...at]})),...(rules.length?{rules:rules.map((r,i)=>({id:`r${i+1}`,...r}) as SpaceRule)}:{})});
const ask=(request:unknown)=>solveSketch.drawing(request,signal) as Promise<unknown>;
const solve=(p:SpaceProfile,options?:SpaceSolveOptions)=>solveSpace(p,plain,ask,options);
async function solved(p:SpaceProfile,options?:SpaceSolveOptions){const s=await solve(p,options);if(!s.ok)throw new Error(`unsolved: ${s.rules.join()}`);return s;}
const at=(p:SpaceProfile,i:number)=>p.points[i].at as Vec3,minus=(a:Vec3,b:Vec3)=>a.map((v,i)=>v-b[i]) as Vec3,long=(a:Vec3)=>Math.hypot(...a);
const L:Vec3[]=[[0,0,0],[19,3,2],[24,22,9],[20,30,31]];

describe('each rule by itself',()=>{
 it.each(['x','y','z'] as const)('a line along %s keeps its other two coordinates equal',async axis=>{
  const {profile}=await solved(curve(L,{kind:'along',a:'a',b:'b',axis})),d=minus(at(profile,1),at(profile,0)),i='xyz'.indexOf(axis);
  d.forEach((v,j)=>j===i?expect(Math.abs(v)).toBeGreaterThan(1e-3):expect(v).toBeCloseTo(0,7));
 });
 it('a length',async()=>{const {profile}=await solved(curve(L,{kind:'distance',a:'b',b:'c',value:50}));expect(long(minus(at(profile,2),at(profile,1)))).toBeCloseTo(50,6);});
 it.each(['x','y','z'] as const)('a distance along %s, on the side where the point lies',async axis=>{
  const i='xyz'.indexOf(axis);for(const [a,b] of [['b','c'],['c','b']]){const {profile}=await solved(curve(L,{kind:`distance-${axis}` as 'distance-x',a,b,value:12}));expect(at(profile,2)[i]-at(profile,1)[i]).toBeCloseTo(12,7);}
 });
 it.each([30,90,135,179])('an angle of %s° between two lines',async value=>{const {profile}=await solved(curve(L,{kind:'angle',a:'a',b:'b',c:'c',value}));expect(spaceAngle(at(profile,0),at(profile,1),at(profile,2))).toBeCloseTo(value,4);});
 it('two lines of one length',async()=>{const {profile}=await solved(curve(L,{kind:'equal',a:'a',b:'b',c:'c',d:'d'}));expect(long(minus(at(profile,1),at(profile,0)))).toBeCloseTo(long(minus(at(profile,3),at(profile,2))),6);});
 it('two lines parallel, whichever way they run',async()=>{for(const [c,d] of [['c','d'],['d','c']]){const p=(await solved(curve(L,{kind:'parallel',a:'a',b:'b',c,d}))).profile;expect(Math.abs(spaceAngle(at(p,1),at(p,0),minus(at(p,3),minus(at(p,2),at(p,0))) as Vec3)-90)).toBeCloseTo(90,3);}});
 it('two lines square to each other, also when they share a point',async()=>{for(const [c,d] of [['c','d'],['b','c']]){const p=(await solved(curve(L,{kind:'perpendicular',a:'a',b:'b',c,d}))).profile,i='abcd'.indexOf(c),j='abcd'.indexOf(d),u=minus(at(p,1),at(p,0)),w=minus(at(p,j),at(p,i));expect(u[0]*w[0]+u[1]*w[1]+u[2]*w[2]).toBeCloseTo(0,4);}});
 it('a point that stays, while its line gets longer',async()=>{const {profile}=await solved(curve(L,{kind:'fix',point:'b',at:[19,3,2]},{kind:'distance',a:'a',b:'b',value:40}));expect(at(profile,1)).toEqual([19,3,2]);expect(long(minus(at(profile,0),[19,3,2]))).toBeCloseTo(40,6);});
});

describe('starts that give no direction',()=>{
 const straight:Vec3[]=[[0,0,0],[10,0,0],[20,0,0]];
 it('bends three points in a line to a right angle',async()=>{const {profile}=await solved(curve(straight,{kind:'angle',a:'a',b:'b',c:'c',value:90}));expect(spaceAngle(at(profile,0),at(profile,1),at(profile,2))).toBeCloseTo(90,4);});
 it('turns two lines along each other square',async()=>{const p=(await solved(curve(straight,{kind:'perpendicular',a:'a',b:'b',c:'b',d:'c'}))).profile;expect(spaceAngle(at(p,0),at(p,1),at(p,2))).toBeCloseTo(90,4);});
 it('turns two square lines parallel',async()=>{const {profile}=await solved(curve([[0,0,0],[10,0,0],[10,10,0],[10,10,10]],{kind:'parallel',a:'a',b:'b',c:'c',d:'d'}));expect(spaceHolds(profile,{})).toBe(true);});
});

describe('rules together',()=>{
 /** A pipe run: up, across, back, all along the axes. */
 const run=()=>curve(L,{kind:'fix',point:'a',at:[0,0,0]},{kind:'along',a:'a',b:'b',axis:'z'},{kind:'along',a:'b',b:'c',axis:'x'},{kind:'along',a:'c',b:'d',axis:'y'},{kind:'distance',a:'a',b:'b',value:30},{kind:'distance',a:'b',b:'c',value:50},{kind:'equal',a:'c',b:'d',c:'a',d:'b'});
 it('settles a whole run, and says so',async()=>{
  const s=await solved(run(),{freedom:true});expect(at(s.profile,1).map(Math.abs)).toEqual([0,0,30]);expect(Math.abs(at(s.profile,2)[0])).toBeCloseTo(50,7);expect(Math.abs(at(s.profile,3)[1])).toBeCloseTo(30,7);
  expect(s.freedom).toEqual({degrees:0,spare:[],settled:[0,1,2,3]});
 });
 it('counts what is still free',async()=>{
  expect((await solved(curve(L),{freedom:true})).freedom?.degrees).toBe(12);
  expect((await solved(curve(L,{kind:'along',a:'a',b:'b',axis:'x'}),{freedom:true})).freedom?.degrees).toBe(10);
  expect((await solved(curve(L,{kind:'parallel',a:'a',b:'b',c:'c',d:'d'}),{freedom:true})).freedom?.degrees).toBe(10);
  expect((await solved(curve(L,{kind:'fix',point:'a',at:[0,0,0]},{kind:'distance',a:'a',b:'b',value:20}),{freedom:true})).freedom).toEqual({degrees:8,spare:[],settled:[0]});
 });
 it('names a rule that says nothing new',async()=>{expect((await solved(curve(L,{kind:'along',a:'a',b:'b',axis:'x'},{kind:'distance-z',a:'a',b:'b',value:0}),{freedom:true})).freedom?.spare).toEqual(['r2']);});
 it('names rules that contradict each other, in words',async()=>{
  const p=curve(L,{kind:'distance',a:'a',b:'b',value:30},{kind:'distance',a:'a',b:'b',value:31}),s=await solve(p);expect(s.ok).toBe(false);if(s.ok)return;
  expect(s.rules.length).toBeGreaterThan(0);expect(contradiction(p,s.rules)).toMatch(/length 1–2 = 3[01]/);
 });
 it('refuses three lengths that make no triangle',async()=>{expect((await solve(curve(L.slice(0,3),{kind:'distance',a:'a',b:'b',value:10},{kind:'distance',a:'b',b:'c',value:10},{kind:'distance',a:'a',b:'c',value:30}))).ok).toBe(false);});
 it('leaves points alone that no rule speaks of',async()=>{const {profile}=await solved(curve(L,{kind:'distance',a:'a',b:'b',value:40}));expect(at(profile,2)).toEqual(L[2]);expect(at(profile,3)).toEqual(L[3]);});
 it('asks nothing when all rules hold already',async()=>{let asked=0;const p=curve([[0,0,0],[0,0,5]],{kind:'along',a:'a',b:'b',axis:'z'});expect(await solveSpace(p,plain,async()=>{asked++;return {};})).toEqual({ok:true,profile:p});expect(asked).toBe(0);});
});

describe('pulling a point',()=>{
 it('goes where it is pulled and takes along what hangs on it',async()=>{const {profile}=await solved(curve(L,{kind:'along',a:'a',b:'b',axis:'z'}),{targets:{1:[7,8,40]}});expect(at(profile,1).map(v=>Math.round(v*1e6)/1e6)).toEqual([7,8,40]);expect(at(profile,0)[0]).toBeCloseTo(7,6);expect(at(profile,0)[1]).toBeCloseTo(8,6);});
 it('goes as near as its rules allow',async()=>{const {profile}=await solved(curve(L,{kind:'fix',point:'a',at:[0,0,0]},{kind:'distance',a:'a',b:'b',value:10}),{targets:{1:[30,0,0]}});at(profile,1).forEach((v,i)=>expect(v).toBeCloseTo([10,0,0][i],3));});
 it('pulls a point without rules as well',async()=>{const {profile}=await solved(curve(L),{targets:{2:[1,2,3]}});at(profile,2).forEach((v,i)=>expect(v).toBeCloseTo([1,2,3][i],6));});
});

describe('formulas',()=>{
 const doc={parametric:{version:1,parameters:{h:{expression:'40',unit:'mm'}},bindings:[]}} as never;
 it('hold a coordinate and size a line',async()=>{
  const p=curve([[0,0,0],[3,4,'h']],{kind:'distance',a:'a',b:'b',value:'h+10 mm'});
  const s=await solveSpace(p,drawnValueIn(doc),ask);if(!s.ok)throw new Error(s.rules.join());expect(s.profile.points[1].at[2]).toBe('h');
  const q=s.profile.points.map(e=>e.at.map(v=>v==='h'?40:v as number) as Vec3);expect(long(minus(q[1],q[0]))).toBeCloseTo(50,6);
 });
 it('say no when a formula and a size do not go together',async()=>{const s=await solveSpace(curve([['0',0,0],['30',0,0]],{kind:'distance-x',a:'a',b:'b',value:31}),plain,ask);expect(s.ok).toBe(false);if(!s.ok)expect(s.rules.every(id=>!id.startsWith('_'))).toBe(true);});
});

describe('measuring',()=>{
 const p=curve([[0,0,0],[3,4,0],[3,4,12]]);
 it('reads lengths, distances and angles',()=>{
  const now=(r:Loose<SpaceRule>)=>spaceSizeNow(p,{id:'x',...r} as SpaceRule,plain);
  expect([now({kind:'distance',a:'a',b:'b',value:1}),now({kind:'distance-x',a:'b',b:'a',value:1}),now({kind:'distance-y',a:'a',b:'b',value:1}),now({kind:'distance-z',a:'a',b:'c',value:1}),now({kind:'angle',a:'a',b:'b',c:'c',value:1})]).toEqual([5,3,4,12,90]);
 });
 it('says how far every rule is off',()=>{
  const off=(r:Loose<SpaceRule>)=>spaceRuleError(p,{id:'x',...r} as SpaceRule,plain);
  expect(off({kind:'along',a:'a',b:'b',axis:'x'})).toBe(4);expect(off({kind:'along',a:'b',b:'c',axis:'z'})).toBe(0);expect(off({kind:'fix',point:'c',at:[3,4,10]})).toBe(2);expect(off({kind:'equal',a:'a',b:'b',c:'b',d:'c'})).toBe(7);
  expect(off({kind:'perpendicular',a:'a',b:'b',c:'b',d:'c'})).toBe(0);expect(off({kind:'parallel',a:'a',b:'b',c:'b',d:'c'})).toBeCloseTo(5,9);
 });
 it('tells every rule in words',()=>{for(const [r,words] of [[{kind:'along',a:'a',b:'b',axis:'z'},'1–2 along Z'],[{kind:'distance-y',a:'a',b:'c',value:4},'Y from 1 to 3 = 4'],[{kind:'angle',a:'a',b:'b',c:'c',value:90},'angle at 2 = 90°'],[{kind:'fix',point:'c',at:[0,0,0]},'point 3 stays']] as [Loose<SpaceRule>,string][])expect(describeSpaceRule(p,{id:'x',...r} as SpaceRule)).toBe(words);});
});

describe('names of points',()=>{
 it('are given only to points that need one, and once',()=>{const points=L.map(at=>({at:[...at] as Vec3}));expect(nameSpacePoints(points,[1,3])).toEqual(['p1','p2']);expect(nameSpacePoints(points,[0,1])).toEqual(['p3','p1']);expect('id' in points[2]).toBe(false);});
 it('go with the rules when a point is taken out',()=>{const p=curve(L,{kind:'distance',a:'a',b:'b',value:1},{kind:'fix',point:'d',at:[0,0,0]});p.points.splice(0,1);const left=tidySpaceRules(p);expect(left.rules?.map(r=>r.id)).toEqual(['r2']);expect(left.points.map(q=>q.id)).toEqual([undefined,undefined,'d']);p.points.pop();expect('rules' in tidySpaceRules(p)).toBe(false);});
 it('count rules on without using a name twice',()=>{expect(nextSpaceRule(curve(L,{kind:'fix',point:'a',at:[0,0,0]}).rules!)).toBe('r2');expect(nextSpaceRule([{id:'r2',kind:'fix',point:'a',at:[0,0,0]}])).toBe('r3');});
 it('a request holds only what takes part',()=>{const r=spaceSolveRequest(curve(L,{kind:'distance',a:'b',b:'d',value:3}),plain);expect(Object.keys(r.points)).toEqual(['p1','p3']);expect(r.rules).toEqual([{id:'r1',kind:'distance',a:'p1',b:'p3',value:3}]);expect(spaceRulePoints(curve(L,{kind:'equal',a:'a',b:'b',c:'c',d:'d'}).rules![0])).toEqual(['a','b','c','d']);});
});

describe('in a model',()=>{
 const model=()=>{const s=createCadSession();s.setParametric({version:1,parameters:{h:{expression:'30',unit:'mm'}},bindings:[]} as never);const id=s.addSketch(curve([[0,0,0],[0,0,30],[40,0,30]],{kind:'along',a:'a',b:'b',axis:'z'},{kind:'distance',a:'a',b:'b',value:'h'},{kind:'fix',point:'a',at:[0,0,0]},{kind:'along',a:'b',b:'c',axis:'x'}),{name:'Run'});return {s,id};};
 const spots=(s:CadSession,id:string)=>(s.state.document.sketches![id].profile as SpaceProfile).points.map(p=>p.at);
 it('asks for document version 99, a curve without rules for 98',()=>{const {s}=model();expect(s.state.document.version).toBe(99);expect(LATEST_DOCUMENT_VERSION).toBeGreaterThanOrEqual(99);const o=createCadSession();o.addSketch({kind:'space',id:'k',points:[{at:[0,0,0]},{at:[1,0,0]}]});expect(o.state.document.version).toBe(98);});
 it('comes back from a file as it was, and not as version 98',()=>{const {s}=model(),text=serializeDocument(s.state.document);expect(parseDocument(text)).toEqual(s.state.document);expect(()=>parseDocument(JSON.stringify({...JSON.parse(text),version:98}))).toThrow(/version 99/);});
 it('follows a parameter in one Undo step, with the pipe along it',async()=>{
  const {s,id}=model();s.addSweep({path:id,diameter:4},'Pipe');
  await s.setParametricWithOutlineSolve({version:1,parameters:{h:{expression:'50',unit:'mm'}},bindings:[]} as never,solveSketch,signal);
  expect(spots(s,id)[1]).toEqual([0,0,50]);expect((spots(s,id)[2] as Vec3)[2]).toBeCloseTo(50,7);expect(sketchCurve(s.state.document,s.state.document.sketches![id]).path.segments[0].to[2]).toBeCloseTo(50,7);
  s.undo();expect(spots(s,id)).toEqual([[0,0,0],[0,0,30],[40,0,30]]);
 });
 it('refuses a parameter without the solver, and rules that do not hold',()=>{const {s,id}=model(),before=s.state.document;expect(()=>s.setParametric({version:1,parameters:{h:{expression:'50',unit:'mm'}},bindings:[]} as never)).toThrow(/solving/);const p=structuredClone(s.state.document.sketches![id].profile) as SpaceProfile;p.points[1].at=[1,1,1];expect(()=>s.updateSketch(id,{profile:p})).toThrow(/rules do not hold/);expect(s.state.document).toEqual(before);});
 it('keeps the model when a parameter contradicts the rules',async()=>{const {s,id}=model(),p=structuredClone(s.state.document.sketches![id].profile) as SpaceProfile;p.rules!.push({id:'r9',kind:'fix',point:'b',at:[0,0,30]});s.updateSketch(id,{profile:p});const before=s.state.document;await expect(s.setParametricWithOutlineSolve({version:1,parameters:{h:{expression:'50',unit:'mm'}},bindings:[]} as never,solveSketch,signal)).rejects.toThrow(/Run/);expect(s.state.document).toEqual(before);});
 it('is solved for each variant of a parameter sweep',async()=>{const {s,id}=model(),doc=await sweepVariantAsync(s.state.document,[{parameter:findSweepParameter(s.state.document,'h'),value:45}],{solveOutline:solveSketch});expect((doc.sketches![id].profile as SpaceProfile).points[1].at[2]).toBeCloseTo(45,7);});
 it('keeps a parameter that a size uses',()=>{const {s}=model(),before=s.state.document;expect(()=>s.setParametric({version:1,parameters:{},bindings:[]})).toThrow();expect(s.state.document).toBe(before);});
 it('solves with solveSpaceFor or says which rules fight',async()=>{const p=curve(L,{kind:'distance',a:'a',b:'b',value:3},{kind:'distance',a:'a',b:'b',value:4});await expect(solveSpaceFor(p,{},solveSketch,signal)).rejects.toThrow(/do not go together/);await expect(solveSpaceFor(p,{},undefined,signal)).rejects.toThrow(/No sketch solver/);});
});

describe('damaged files',()=>{
 const good=()=>curve(L,{kind:'distance',a:'a',b:'b',value:19.339});
 const broken:[string,(p:any)=>void][]=[['two points of one name',p=>{p.points[1].id='a';}],['a name with blanks',p=>{p.points[1].id='a b';}],['an unknown kind',p=>{p.rules[0].kind='glue';}],['a missing point',p=>{p.rules[0].b='z';}],['a line from a point to itself',p=>{p.rules[0].b='a';}],['a size below zero',p=>{p.rules[0].value=-1;}],['a field too many',p=>{p.rules[0].more=1;}],['a missing size',p=>{delete p.rules[0].value;}],['two rules of one name',p=>{p.rules.push({...p.rules[0]});}],['no rules in the list',p=>{p.rules=[];}],['an angle over 180',p=>{p.rules=[{id:'r',kind:'angle',a:'a',b:'b',c:'c',value:181}];}],['the same line twice',p=>{p.rules=[{id:'r',kind:'equal',a:'a',b:'b',c:'b',d:'a'}];}],['an axis that is none',p=>{p.rules=[{id:'r',kind:'along',a:'a',b:'b',axis:'w'}];}],['rules on a laid curve',p=>{p.on={sketch:'s',body:'b',place:[1,0,0,0,0,1,0,0,0,0,1,0],was:'x',line:'y'};}]];
 it.each(broken)('are refused: %s',(_,harm)=>{const s=createCadSession(),p=good() as any;p.points[1].at=[19.339,0,0];s.addSketch(structuredClone(p));harm(p);const doc=structuredClone(s.state.document) as any,key=Object.keys(doc.sketches)[0];doc.sketches[key].profile={...p,id:doc.sketches[key].profile.id};expect(()=>parseDocument(JSON.stringify(doc))).toThrow();});
});
it('brokenSpaceRules finds just those that are off',()=>{expect(brokenSpaceRules(curve(L,{kind:'distance',a:'a',b:'b',value:1},{kind:'fix',point:'a',at:[0,0,0]}),plain)).toEqual(['r1']);});
