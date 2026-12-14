// SPDX-License-Identifier: BSD-3-Clause
// Document version 59: faces are named after what made them. The kernel lists an extrusion's side faces in an order
// that changes with its memory, and older documents stored those numbers.
import {beforeAll,expect,it} from 'vitest';
import {createDocument,createCadSession,createCommandRunner,shortHash,currentMates,describeFaceName,editExactFeatureWithKernel,exactFeatureKey,formatEdgeReference,identityTransform,parseDocument,recomputeExactFeatures,runExactFeatureCommand,parseExactFeatureCommand,serializeDocument,staleExactFeatures,validateDocument} from '@brickwright/cad-core';
import type {CadDocument,ExactCommandHost,ExactEdgeReference,MateBodyFaces,SolidNode} from '@brickwright/cad-core';
import {createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
let backend:ExactBackend,host:ExactCommandHost;
beforeAll(async()=>{backend=await createExactBackend();host={run:async request=>runExactRequest(backend,request)};},60000);
const code=(source:string,parameters:Record<string,string>={},version:1|2=1)=>({kind:'code',program:{version,language:'brickwright-cad-script',parameters,source}});
const body=(node:object):CadDocument=>validateDocument({...createDocument('t'),version:46,roots:['n'],nodes:{n:{id:'n',name:'Block',color:'#888888',transform:identityTransform(),...node} as unknown as SolidNode}} as CadDocument);
const faces=(document:CadDocument,ids=['n']):MateBodyFaces[]=>{const r=runExactRequest(backend,{operation:'faces',document,bodies:ids});if(r.operation!=='faces')throw new Error('faces');return [...r.bodies];};
/** Other work that moves the kernel's memory about. */
const between=(i:number)=>{const k=backend.kernel;k.scope(()=>{const n=3+i%9,a=k.extrude(k.profile.polygon([Array.from({length:n},(_,j)=>[(5+i%4)*Math.cos(j*2*Math.PI/n),5*Math.sin(j*2*Math.PI/n)] as [number,number])]),3+i%5);if(i%3===0)k.fillet(k.box([9,9,4+i%3]),1,'all');if(i%2)k.subtract(a,k.cylinder(1+i%2,20));});};
const block=(w:number,d:number)=>`extrudeProfile(5, polygon2d([[0, 0], [${w}, 0], [${w}, ${d}], [0, ${d}]]))`;
const place=(f:MateBodyFaces['faces'][number])=>[f.surface,f.area.toFixed(3),...f.normal.map(v=>(+v.toFixed(3)+0)),f.surface==='plane'?(f.point[0]*f.normal[0]+f.point[1]*f.normal[1]+f.point[2]*f.normal[2]).toFixed(3):''].join();
/** A sketched plate with a round end and a hole, as the editor makes it. */
const drawn=():CadDocument=>{const s=createCadSession();s.addSketchExtrusion({kind:'region',id:'r',loops:[{kind:'outline',id:'o',points:[[0,0],[30,0],[30,10],[0,10]],bulges:[0,.4,0,0]},{kind:'circle',id:'c',center:[10,5],radius:2,segments:32}]},{name:'Plate'});return s.state.document;};

it('names and numbers every face and edge the same in 81 evaluations between other models',()=>{
 const shapes:Record<string,CadDocument>={
  extrusion:drawn(),
  block:body(code(`return ${block(10,10)};`)),
  profile:body(code('return extrudeProfile(5, subtract2d(union2d(rectangle2d(40, 20, true), move2d(20, 0, circle2d(10))), offset2d(1, 1, 48, move2d(-5, 0, rectangle2d(4, 4, true)))));')),
  hull:body(code('return extrudeProfile(5, hull2d(circle2d(5), move2d(20, 0, circle2d(3))));')),
  slots:body(code(`return subtract(${block(40,20)}, move([10, 10, 2], box(3, 30, 20)), move([25, 10, 2], box(3, 30, 20)));`)),
  loft:body(code('return loft([[[0,0,0],[10,0,0],[10,10,0],[0,10,0]],[[2,1,8],[9,2,8],[8,9,8],[1,8,8]]]);',{},2)),
 };
 const seen:Record<string,Set<string>>={};
 for(let i=0;i<81;i++){
  for(const [name,document] of Object.entries(shapes)){const [found]=faces(document,[...document.roots]);(seen[name]??=new Set()).add(JSON.stringify([found.faces.map(f=>[f.name,place(f)]),found.edges!.map(e=>[e.number,e.name,e.length.toFixed(3)])]));}
  between(i);
 }
 for(const [name,variants] of Object.entries(seen))expect([name,variants.size]).toEqual([name,1]);
 // Every name is one face.
 for(const document of Object.values(shapes)){const names=faces(document,[...document.roots])[0].faces.map(f=>f.name);expect(new Set(names).size).toBe(names.length);for(const name of names)expect(name).not.toMatch(/~?w\d+\.\d+$/);}
},120000);

it('means the same face after parameters changed, also when faces pass each other',()=>{
 const source='param w: mm = 10;\nparam a: mm = 2;\nparam b: mm = 7;\nreturn subtract(extrudeProfile(5, polygon2d([[0, 0], [w, 0], [w, 10], [0, 10]])), move([a, 5, 2], cylinder(1, 20)), move([b, 5, 2], cylinder(1, 20)));';
 const at=(parameters:Record<string,string>)=>faces(body(code(source,parameters)))[0].faces,first=at({}),holes=(list:typeof first)=>Object.fromEntries(list.filter(f=>f.surface==='cylinder').map(f=>[f.name,+f.axis!.origin[0].toFixed(3)]));
 const before=holes(first),swapped=holes(at({a:'8',b:'3'}));
 expect(Object.values(before).sort()).toEqual([2,7]);
 // The first hole is now right of the second, and still the first.
 for(const [name,x] of Object.entries(before))expect(swapped[name]).toBe(x===2?8:3);
 const right=first.find(f=>f.surface==='plane'&&f.normal[0]>.9)!.name,wide=at({w:'25'}).find(f=>f.name===right)!;expect(wide.normal[0]).toBeCloseTo(1);expect(wide.point[0]).toBeCloseTo(25);
 expect(describeFaceName(body(code(source)),right)).toMatch(/^Block side 2 /);
 // Another number in the text is no other call; another call is.
 const text=(s:string)=>faces(body(code(s)))[0].faces.map(f=>f.name).sort();
 expect(text(source.replace('cylinder(1, 20)','cylinder(1.5, 20)'))).toEqual(first.map(f=>f.name).sort());
 expect(text(source.replace('move([a, 5, 2], cylinder(1, 20))','move([a, 5, 2], cylinder(1, w * 2))')).filter(name=>!first.some(f=>f.name===name)).length).toBeGreaterThan(0);
});

const corner=(document:CadDocument,id:string)=>{const p=(document.nodes[id] as Extract<SolidNode,{kind:'exact-feature'}>).display!.positions,has=(x:number,y:number)=>Array.from({length:p.length/3},(_,i)=>Math.hypot(p[3*i]-x,p[3*i+1]-y)).some(d=>d<1e-6);return (w:number,d:number)=>[has(0,0),has(w,0),has(w,d),has(0,d)];};
const session=(document:CadDocument)=>createCadSession(document,{kernels:[exactKernelIdentity]});
const resize=(s:ReturnType<typeof session>,w:number)=>s.updateCode('n',{...(s.state.document.nodes.n as Extract<SolidNode,{kind:'code'}>).program,parameters:{w:String(w)}});
async function filleted(){
 const s=session(body(code('param w: mm = 10;\nreturn extrudeProfile(5, polygon2d([[0, 0], [w, 0], [w, 10], [0, 10]]));')));
 const listed=await host.run({operation:'edges',document:s.state.document,bodies:['n']});if(listed.operation!=='edges')throw new Error('edges');
 const upright=listed.bodies[0].edges.find(e=>e.points.every(p=>Math.hypot(p[0]-10,p[1]-10)<1e-9))!;
 await runExactFeatureCommand(s,host,parseExactFeatureCommand(s,'fillet',`2 n edges ${upright.number}`));
 return {s,id:s.state.document.roots[0]};
}
it('keeps a fillet on its corner of a symmetric block through recomputes',async()=>{
 const {s,id}=await filleted();expect(s.state.document.version).toBe(59);
 for(let i=0;i<24;i++){
  between(i);const w=10+i%3*5;
  resize(s,w);
  const stale=staleExactFeatures(s.state.document);if(stale.length)await recomputeExactFeatures(s,host,stale);
  expect(corner(s.state.document,id)(w,10)).toEqual([true,true,false,true]);
 }
},120000);

/** The document as a version before 59 stored it: faces by the number the kernel gave them then. */
function aged(document:CadDocument,id:string,shuffle?:Record<string,string>):CadDocument{
 const old=new Map(faces({...document,roots:['n'],nodes:{n:document.nodes.n}} as CadDocument)[0].faces.map(f=>[f.name,f.old!.name])),next=structuredClone(document) as CadDocument;
 const node=next.nodes[id] as Extract<SolidNode,{kind:'exact-feature'}>&{edges:{references:ExactEdgeReference[]}};
 node.edges={references:node.edges.references.map(reference=>({faces:reference.faces.map(name=>{const was=old.get(name)!;return shuffle?was.replace(/f\d$/,f=>shuffle[f]??f):was;}).sort() as [string,string]}))};
 next.version=58;node.display={...node.display!,sourceKey:exactFeatureKey(next,id)};return validateDocument(next);
}
it('opens an older document unchanged and reads its edges off the stored mesh, never off the number alone',async()=>{
 const {s,id}=await filleted();
 // As saved, and as saved when the kernel happened to number the sides the other way round.
 const sides=faces(body(code('param w: mm = 10;\nreturn extrudeProfile(5, polygon2d([[0, 0], [w, 0], [w, 10], [0, 10]]));')))[0].faces.filter(f=>Math.abs(f.normal[2])<.5).sort((a,b)=>Math.atan2(a.normal[1],a.normal[0])-Math.atan2(b.normal[1],b.normal[0])).map(f=>f.old!.name.slice(2));
 const turned=Object.fromEntries(sides.map((f,i)=>[f,sides[(i+2)%4]]));
 for(const shuffle of [undefined,turned]){
  const document=aged(s.state.document,id,shuffle);
  expect(serializeDocument(parseDocument(serializeDocument(document)))).toBe(serializeDocument(document));expect(document.version).toBe(58);
  const opened=session(document);expect(staleExactFeatures(opened.state.document)).toEqual([]);
  // Measured as it is: the corner the mesh shows.
  const volume=await host.run({operation:'measure',document,bodies:[]});if(volume.operation!=='measure')throw new Error('measure');expect(volume.bodies[0].centroid[0]).toBeLessThan(5);
  // A parameter changes: the same corner, under its new name.
  resize(opened,20);
  await recomputeExactFeatures(opened,host,[id]);
  expect(corner(opened.state.document,id)(20,10)).toEqual([true,true,false,true]);expect(opened.state.document.version).toBe(59);
  expect((opened.state.document.nodes[id] as {edges:{references:ExactEdgeReference[]}}).edges).toEqual((s.state.document.nodes[id] as {edges:unknown}).edges);
 }
 // Edited in the dialog: the same edges, another radius.
 const resized=session(aged(s.state.document,id));
 await editExactFeatureWithKernel(resized,host,id,{operation:'fillet',size:3,edges:(resized.state.document.nodes[id] as {edges:{references:ExactEdgeReference[]}}).edges});
 expect(corner(resized.state.document,id)(10,10)).toEqual([true,true,false,true]);
 // Saved out of date: nothing shows what was meant. It is reported, and nothing is rebuilt.
 const lost=structuredClone(aged(s.state.document,id)) as CadDocument;(lost.nodes.n as Extract<SolidNode,{kind:'code'}>).program.parameters={w:'20'};
 const stale=session(validateDocument(lost));
 await expect(recomputeExactFeatures(stale,host,[id])).rejects.toThrow(/chosen in an older version.*Choose the edges again/);expect(stale.state.document.version).toBe(58);
},120000);

it('tells edges between the same two faces apart by what is at their ends, so turning the part changes nothing',()=>{
 const notched=(rotation:number[])=>body({...code(`return subtract(${block(30,10)}, move([12, 0, 5], box(4, 4, 4)));`),transform:{...identityTransform(),rotation}});
 const top=(document:CadDocument)=>Object.fromEntries(faces(document)[0].edges!.filter(e=>e.name.includes('@')).map(e=>[e.name,e.length.toFixed(3)]));
 const straight=top(notched([0,0,0]));expect(Object.keys(straight).length).toBeGreaterThan(1);for(const name of Object.keys(straight))expect(name).toMatch(/@~\(n=[^;]+;n=[^;]+\)$/);
 expect(top(notched([0,0,180]))).toEqual(straight);
});

it('follows an edge told apart by its ends into a copy, and still reads the hash that version 59 stored',async()=>{
 const s=createCadSession(undefined,{kernels:[exactKernelIdentity]}),a=s.add({kind:'box',size:[40,20,10]},{name:'A',transform:identityTransform()}),b=s.add({kind:'box',size:[6,30,4]},{name:'B',transform:{...identityTransform(),position:[5,0,5]}});
 s.combine('subtract',[a,b]);const runner=createCommandRunner(s,{exact:host}),list=(await runner.runAsync('edges '+s.state.document.roots[0])).output;
 await runner.runAsync(`fillet 1 ${s.state.document.roots[0]} edges ${/(\d+): line · 12 mm/.exec(list)![1]}`);
 const [id]=s.state.document.roots;expect(s.state.document.version).toBe(60);
 s.duplicate([id]);const doc=s.state.document,volumes=backend.measure(doc).bodies.map(body=>body.volume);
 expect(volumes).toHaveLength(2);expect(volumes[1]).toBeCloseTo(volumes[0],9);
 // The same edge with the hash of the two end faces, as a version 59 document has it.
 const old=structuredClone(doc) as any,edge=old.nodes[id].edges.references[0],ends=edge.ends.slice(1,-1).split(';').map((name:string)=>name.replace('=',':')).sort();
 edge.ends=shortHash(ends.join('|')).slice(0,8);
 expect(backend.measure(validateDocument(old),[id]).bodies[0].volume).toBeCloseTo(volumes[0],9);
 edge.ends='00000000';expect(()=>backend.measure(validateDocument(old),[id])).toThrow(/no longer/);
},60000);

it('reads the faces of older mates off the bodies’ places, and reports a mate that does not show them',()=>{
 const two=(x:number):CadDocument=>validateDocument({...body(code(`return ${block(10,10)};`)),version:58,roots:['n','m'],nodes:{n:body(code(`return ${block(10,10)};`)).nodes.n,m:{id:'m',name:'Lid',color:'#888888',...code(`return ${block(10,10)};`),transform:{...identityTransform(),position:[x,0,0]}} as unknown as SolidNode}} as CadDocument);
 const document=two(10),found=faces(document,['n','m']),face=(id:string,x:number)=>found.find(b=>b.id===id)!.faces.find(f=>Math.abs(f.normal[0]-x)<1e-6)!;
 const mate=(a:string,b:string,kind='coincident')=>[{id:'x',kind,a:{body:'n',face:a},b:{body:'m',face:b},...(kind==='angle'?{angle:90}:{})}] as Parameters<typeof currentMates>[1];
 const meant={a:{body:'n',face:face('n',1).name},b:{body:'m',face:face('m',-1).name}};
 expect(currentMates(document,mate(face('n',1).old!.name,face('m',-1).old!.name),found)[0]).toMatchObject(meant);
 // Numbers that came out the other way round: the touching faces were meant.
 expect(currentMates(document,mate(face('n',-1).old!.name,face('m',1).old!.name),found)[0]).toMatchObject(meant);
 // Apart, nothing shows it; nor does an angle that several faces have.
 const apart=two(50);expect(()=>currentMates(apart,mate(face('n',1).old!.name,face('m',-1).old!.name),faces(apart,['n','m']))).toThrow(/older version with a face number that can change/);
 expect(()=>currentMates(document,mate(face('n',1).old!.name,face('m',-1).old!.name,'angle'),found)).toThrow(/older version/);
 // Names of now are taken as they are.
 expect(currentMates(apart,mate(meant.a.face,meant.b.face),faces(apart,['n','m']))).toEqual(mate(meant.a.face,meant.b.face));
});

it('keeps the numbers of bodies that never change their order, and refuses new names in older documents',()=>{
 const box=body({kind:'box',size:[4,5,6]});expect(faces(box)[0].faces.map(f=>f.name)).toEqual(['n:f0','n:f1','n:f2','n:f3','n:f4','n:f5']);
 const cut=body(code('return subtract(box(20, 20, 5), cylinder(3, 9));'));for(const f of faces(cut)[0].faces)expect(f.old?.sure).toBe(true);
 const reference:ExactEdgeReference={faces:['n:gabc.b','n:gabc.s1.4']};expect(formatEdgeReference(reference)).toBe('n:gabc.b+n:gabc.s1.4');
 const feature={id:'e',name:'F',color:'#888888',kind:'exact-feature',featureVersion:1,operation:'fillet',size:1,source:'n',edges:{references:[reference]},transform:identityTransform()};
 const document={...cut,roots:['e'],nodes:{...cut.nodes,e:feature}};
 expect(()=>validateDocument({...document,version:58} as never)).toThrow(/version 59/);expect(()=>validateDocument({...document,version:59} as never)).not.toThrow();
});
