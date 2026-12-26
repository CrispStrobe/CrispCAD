// SPDX-License-Identifier: BSD-3-Clause
// Patterns along a line (document version 110): where the copies stand, on both kernels, and that they follow the line.
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it,vi} from 'vitest';
import {PATH_PATTERN_DOCUMENT_VERSION,compileModelSource,createCadSession,createCommandRunner,designGraph,evaluatePattern,faceLeafPlacement,generateModelSource,moveMatrix,movesAlong,nearestOnPath,parseDocument,pathLength,reversedPath,serializeDocument,staleExactFeatures} from '@brickwright/cad-core';
import type {CadSession,ExactCommandHost,PathPatternSettings,PatternMove,SweepPath,Vec3} from '@brickwright/cad-core';
import {createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createGeometryKernel} from '@brickwright/cad-geometry';

vi.setConfig({testTimeout:60_000});
let mesh:Awaited<ReturnType<typeof createGeometryKernel>>,exact:ExactBackend,host:ExactCommandHost;
beforeAll(async()=>{mesh=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});exact=await createExactBackend();host={run:async request=>runExactRequest(exact,request)};},120_000);

const at=(position:Vec3)=>({transform:{position,rotation:[0,0,0] as Vec3,scale:[1,1,1] as Vec3}});
const put=(move:PatternMove,p:Vec3)=>{const {m,d}=moveMatrix(move);return [0,1,2].map(i=>m[3*i]*p[0]+m[3*i+1]*p[1]+m[3*i+2]*p[2]+d[i]);};
const near=(a:readonly number[],b:readonly number[],digits=6)=>a.forEach((v,i)=>expect(v).toBeCloseTo(b[i],digits));
const straight=(...p:Vec3[]):SweepPath=>({start:p[0],segments:p.slice(1).map(to=>({kind:'line' as const,to}))});
const half:SweepPath={start:[10,0,0],segments:[{kind:'arc',via:[0,10,0],to:[-10,0,0]}]};
const ring:SweepPath={start:[10,0,0],segments:[{kind:'arc',via:[0,10,0],to:[-10,0,0]},{kind:'arc',via:[0,-10,0],to:[10,0,0]}]};

describe('where the copies stand',()=>{
 it('shares an open line from end to end, and a closed one without doubling the first',()=>{
  expect(movesAlong(straight([0,0,0],[30,0,0]),{count:4}).map(m=>m.to[0])).toEqual([10,20,30]);
  const round=movesAlong(ring,{count:4});near(round[0].to,[0,10,0]);near(round[1].to,[-10,0,0]);near(round[2].to,[0,-10,0]);
 });
 it('turns with an arc about its middle, wherever the body stands',()=>{
  for(const p of [[10,0,0],[14,3,7],[0,0,1]] as Vec3[])movesAlong(ring,{count:8}).forEach((move,i)=>{const a=(i+1)*Math.PI/4;near(put(move,p),[p[0]*Math.cos(a)-p[1]*Math.sin(a),p[0]*Math.sin(a)+p[1]*Math.cos(a),p[2]]);});
 });
 it('keeps the direction of the first where asked',()=>{
  for(const move of movesAlong(ring,{count:5,fixed:true})){expect(move.angle).toBe(0);const p=put(move,[11,2,3]);near(p,[1+move.to[0],2+move.to[1],3]);}
 });
 it('looks along the line that follows at a corner, and does not roll in space',()=>{
  const square=straight([0,0,0],[20,0,0],[20,20,0],[0,20,0],[0,0,0]);
  movesAlong(square,{count:4}).forEach((m,i)=>expect(Math.abs(m.angle)).toBeCloseTo([90,180,90][i],9));
  // Up, then along X: what was in front (Y) stays in front.
  const up=movesAlong(straight([0,0,0],[0,0,20],[20,0,20]),{count:5});near(put(up[3],[0,1,0]),[20,1,20]);near(put(up[3],[0,0,-1]),[19,0,20]);near(put(up[0],[1,1,0]),[1,1,10]);
  // A line that turns straight back.
  near(put(movesAlong(straight([0,0,0],[10,0,0],[0,0,0.001]),{count:2})[0],[1,0,0]),[-1,0,0.001],3);
 });
 it('takes a distance, a start and the other end',()=>{
  expect(movesAlong(straight([0,0,0],[30,0,0]),{count:3,spacing:7,start:5}).map(m=>[m.from[0],m.to[0]])).toEqual([[5,12],[5,19]]);
  expect(movesAlong(straight([0,0,0],[30,0,0]),{count:3,spacing:7,reverse:true}).map(m=>m.to[0])).toEqual([23,16]);
  // A closed line has no end: the copies go on past its first point.
  const quarter=5*Math.PI;near(movesAlong(ring,{count:4,start:3*quarter})[0].to,[10,0,0]);expect(movesAlong(ring,{count:4,start:3*quarter})[1].angle).toBeCloseTo(180,6);
  near(movesAlong(ring,{count:4,reverse:true})[0].to,[0,-10,0]);
 });
 it('refuses what does not fit, with the numbers',()=>{
  const line=straight([0,0,0],[30,0,0]);
  expect(()=>movesAlong(line,{count:5,spacing:8})).toThrow('5 copies 8 mm apart need 32 mm. The line has 30 mm.');expect(movesAlong(line,{count:4,spacing:10})).toHaveLength(3);
  expect(()=>movesAlong(ring,{count:4,spacing:pathLength(ring)/3})).toThrow(/copies/);expect(movesAlong(ring,{count:4,spacing:pathLength(ring)/4})).toHaveLength(3);
  expect(()=>movesAlong(line,{count:2,start:30})).toThrow(/30 mm long/);expect(()=>movesAlong(line,{count:2,start:-1})).toThrow(/first copy/);expect(()=>movesAlong(line,{count:3,spacing:0})).toThrow(/spacing/);
  expect(()=>movesAlong({start:[0,0,0],segments:[]},{count:2})).toThrow(/no length/);
 });
 it('finds the nearest place on lines and arcs',()=>{
  expect(pathLength(half)).toBeCloseTo(10*Math.PI,9);const top=nearestOnPath(half,[0,14,3]);expect(top.along).toBeCloseTo(5*Math.PI,9);expect(top.distance).toBeCloseTo(5,9);
  expect(nearestOnPath(half,[12,-5,0]).along).toBeCloseTo(0,9);expect(nearestOnPath(half,[-12,-5,0]).along).toBeCloseTo(10*Math.PI,9);
  expect(nearestOnPath(straight([0,0,0],[10,0,0],[10,10,0]),[12,4,0])).toMatchObject({along:14,distance:2});expect(reversedPath(reversedPath(half))).toEqual(half);
 });
});

describe('in a model',()=>{
 const start=()=>{const session=createCadSession(undefined,{kernels:[exactKernelIdentity]}),runner=createCommandRunner(session,{exact:host});return {session,run:(line:string)=>runner.runAsync(line),doc:()=>session.state.document};};
 const curve=(session:CadSession,points:Vec3[],closed=false)=>session.addSketch({kind:'space',id:'c',points:points.map(p=>({at:p})),...(closed?{closed:true as const}:{})},{name:'Way'});
 /** Bounds and volume from both kernels. */
 function both(session:CadSession,digits=3,facets=1){
  const doc=session.state.document,a=mesh.evaluate(doc).bodies[0],b=exact.measure(doc,[doc.roots[0]]).bodies[0];
  near([...a.bounds.min,...a.bounds.max],[...b.bounds.min,...b.bounds.max],digits);expect(a.volume/b.volume/facets).toBeCloseTo(1,digits);return {bounds:a.bounds,volume:b.volume};
 }
 it('stands the same on both kernels, along lines in space',()=>{
  const {session,doc}=start(),box=session.add({kind:'box',size:[2,4,6]}),way=curve(session,[[0,0,0],[30,0,0],[30,40,0],[30,40,25]]);
  const id=session.patternBody(box,{mode:'path',path:way,count:5});expect(doc().version).toBe(PATH_PATTERN_DOCUMENT_VERSION);
  const {bounds,volume}=both(session);expect(volume).toBeCloseTo(5*48,6);near(bounds.max,[32,43,26],4);
  session.editPattern(id,{mode:'path',path:way,count:5,fixed:true});near(both(session).bounds.max,[31,42,28],4);
  session.editPattern(id,{mode:'path',path:way,count:3,spacing:10,reverse:true});both(session);
  expect(parseDocument(serializeDocument(doc()))).toEqual(doc());
 });
 it('follows a round sketch like a bolt circle',()=>{
  const {session}=start(),pin=session.add({kind:'cylinder',radius:2,height:5,segments:48},at([20,0,0]));
  const round=session.addSketch({kind:'circle',id:'r',radius:20,segments:64},{name:'Round'});session.patternBody(pin,{mode:'path',path:round,count:6});
  const other=start(),same=other.session.add({kind:'cylinder',radius:2,height:5,segments:48},at([20,0,0]));other.session.patternBody(same,{mode:'circular',axis:'Z',count:6,center:[0,0],sweep:360});
  const f=Math.PI/24,facets=Math.sin(f)/f,a=both(session,3,facets),b=both(other.session,3,facets);near(a.bounds.min,b.bounds.min,4);near(a.bounds.max,b.bounds.max,4);expect(a.volume).toBeCloseTo(b.volume,6);
 });
 it('follows the line, its parameters and Undo',()=>{
  const {session,doc}=start();session.setParametric({version:1,parameters:{reach:{unit:'mm',expression:'40'},n:{unit:'scalar',expression:'3'},gap:{unit:'mm',expression:'8'}},bindings:[]});
  const box=session.add({kind:'box',size:[2,2,2]}),way=session.addSketch({kind:'space',id:'c',points:[{at:[0,0,0]},{at:['reach',0,0]}]},{name:'Way'}),id=session.patternBody(box,{mode:'path',path:way,count:'n'});
  const right=()=>mesh.evaluate(doc()).bodies[0].bounds.max[0];expect(right()).toBeCloseTo(41,4);
  session.setParametric({...doc().parametric!,parameters:{...doc().parametric!.parameters,reach:{unit:'mm',expression:'60'}}});expect(right()).toBeCloseTo(61,4);
  session.updateSketch(way,{profile:{kind:'space',id:'c',points:[{at:[0,0,0]},{at:[25,0,0]}]}});expect(right()).toBeCloseTo(26,4);session.undo();expect(right()).toBeCloseTo(61,4);
  session.editPattern(id,{mode:'path',path:way,count:'n',spacing:'gap',start:'gap / 2'});expect(right()).toBeCloseTo(17,4);
  expect(designGraph(doc()).find(e=>e.id===id)!.dependencies).toEqual(expect.arrayContaining([`sketch:${way}`,'parameter:n','parameter:gap']));
  expect(compileModelSource(generateModelSource(doc()),doc()).nodes[id]).toEqual(doc().nodes[id]);
  // A shorter line that the copies no longer fit on is refused as a whole.
  const before=serializeDocument(doc());expect(()=>session.updateSketch(way,{profile:{kind:'space',id:'c',points:[{at:[0,0,0]},{at:[15,0,0]}]}})).toThrow(/copies/);expect(serializeDocument(doc())).toBe(before);
 });
 it('keeps its line: deleting it is refused, copies bring their own',()=>{
  const {session,doc}=start(),box=session.add({kind:'box',size:[2,2,2]}),way=curve(session,[[0,0,0],[30,0,0]]),id=session.patternBody(box,{mode:'path',path:way,count:3});
  expect(()=>session.removeSketchPath(way)).toThrow(/follows this line/);
  session.duplicate([id]);const copy=doc().nodes[session.state.selection[0]] as unknown as {pattern:PathPatternSettings};expect(copy.pattern.path).not.toBe(way);expect(doc().sketches![copy.pattern.path].name).toBe('Way');
  const target=createCadSession();target.insert(session.fragment([id]),[0,50,0]);const pasted=Object.values(target.state.document.nodes).find(n=>n.kind==='pattern') as unknown as {pattern:PathPatternSettings};
  expect(target.state.document.version).toBe(110);expect(target.state.document.sketches![pasted.pattern.path].name).toBe('Way');expect(mesh.evaluate(target.state.document).bodies[0].bounds.max[0]).toBeCloseTo(31,4);
 });
 it('makes later exact steps out of date when the line changes, and names faces of its copies',async()=>{
  const {session,run,doc}=start(),box=session.add({kind:'box',size:[4,4,4]}),way=curve(session,[[0,0,0],[0,30,0]]);session.patternBody(box,{mode:'path',path:way,count:3});
  const pattern=doc().roots[0],faces=exact.faces(doc(),[pattern]).bodies[0].faces;expect(new Set(faces.map(f=>f.name)).size).toBe(18);
  const last=faces.find(f=>f.name?.includes('#2/')&&f.normal[1]>.99)!;near(faceLeafPlacement(doc(),pattern,last.name!).d,[0,30,0]);
  await run(`fillet 0.5 ${pattern} edges 1`);expect(staleExactFeatures(doc())).toEqual([]);
  session.updateSketch(way,{profile:{kind:'space',id:'c',points:[{at:[0,0,0]},{at:[0,40,0]}]}});expect(staleExactFeatures(doc())).toEqual([doc().roots[0]]);
 });
 it('is made by command, and the command it records makes it again',async()=>{
  const {session,run,doc}=start();session.add({kind:'box',size:[2,2,2]},{name:'Post'});const way=curve(session,[[0,0,0],[30,0,0],[30,30,0]]);
  const said=await run('pattern "Post" path "Way" 4 spacing 10 start 5 reverse upright');expect(said.output).toMatch(/along Way \(4 instances\)/);
  const made=(doc().nodes[doc().roots[0]] as unknown as {pattern:unknown}).pattern;expect(made).toEqual({mode:'path',path:way,count:4,spacing:10,start:5,reverse:true,fixed:true});
  session.undo();await run(said.invocation!);expect((doc().nodes[doc().roots[0]] as unknown as {pattern:unknown}).pattern).toEqual(made);
  session.undo();for(const [line,why] of [['pattern "Post" path "Nowhere" 4',/unique name/],['pattern "Post" path "Way"',/Usage/],['pattern "Post" path "Way" 4 sideways',/Usage/],['pattern "Post" path "Way" 9 spacing 10',/The line has 60 mm/],['pattern "Post" path "Way" 1',/2 to 64/]] as const)await expect(run(line)).rejects.toThrow(why);
 });
 it('needs version 110 and a line that is there',()=>{
  const {session,doc}=start(),box=session.add({kind:'box',size:[2,2,2]}),way=curve(session,[[0,0,0],[30,0,0]]),id=session.patternBody(box,{mode:'path',path:way,count:3});
  const raw=()=>JSON.parse(serializeDocument(doc()));const old=raw();old.version=109;expect(()=>parseDocument(JSON.stringify(old))).toThrow(/110/);
  const lost=raw();lost.nodes[id].pattern.path='gone';expect(()=>parseDocument(JSON.stringify(lost))).toThrow(/line/);const odd=raw();odd.nodes[id].pattern.roll=5;expect(()=>parseDocument(JSON.stringify(odd))).toThrow();
  expect(()=>evaluatePattern({kind:'pattern',id,source:box,pattern:{mode:'path',path:way,count:2.5}},doc())).toThrow(/whole number/);
 });
});
