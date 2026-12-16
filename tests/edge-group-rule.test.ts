// SPDX-License-Identifier: BSD-3-Clause
// Edge groups kept as a rule (P15 part two, document version 72): a fillet or chamfer may keep the rule its edges were
// chosen by, applied again at every rebuild; when it finds another number of edges nothing is rebuilt and the user is asked.
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,createDocument,identityTransform,parseDocument,serializeDocument,validateDocument,checkEdgeReferences,staleExactFeatures,recomputeExactFeatures,EDGE_GROUP_CHANGED_CODE,EDGE_GROUP_DOCUMENT_VERSION} from '@brickwright/cad-core';
import type {CadDocument,ExactCommandHost,SolidNode} from '@brickwright/cad-core';
import {createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

let backend:ExactBackend,host:ExactCommandHost;
beforeAll(async()=>{backend=await createExactBackend();host={run:async request=>runExactRequest(backend,request)};},120_000);
/** A prism with `sides` sides from a script parameter. */
const prism=`param sides: scalar = 6;\nreturn extrudeProfile(10, polygonGenerated2d(pointRange(i, 0, sides - 1, 1, point(20 * cos(i * 360 / sides), 20 * sin(i * 360 / sides)))));`;
function start(){
 const session=createCadSession(undefined,{kernels:[exactKernelIdentity]}),id=session.addCode({version:1,language:'brickwright-cad-script',parameters:{},source:prism},'Prism');
 return {session,id,runner:createCommandRunner(session,{exact:host})};
}
const feature=(doc:CadDocument)=>Object.values(doc.nodes).find((node):node is Extract<SolidNode,{kind:'exact-feature'}>=>node.kind==='exact-feature')!;
const sides=(session:ReturnType<typeof start>['session'],id:string,n:number)=>session.updateCode(id,{...(session.state.document.nodes[id] as Extract<SolidNode,{kind:'code'}>).program,parameters:{sides:String(n)}});

/** A block with a hole whose place is a parameter: far away it misses the block. */
const holed=`param x: mm = 100;\nreturn subtract(extrudeProfile(10, polygon2d([[0, 0], [40, 0], [40, 20], [0, 20]])), move([x, 10, -12], cylinder(3, 50)));`;
async function faceNamed(runner:ReturnType<typeof start>['runner'],id:string,ending:string){const listed=await runner.runAsync(`faces ${id}`);return new RegExp(`(\\S+:g[0-9a-f]+\\.${ending.replace('.','\\.')}) `).exec(listed.output)![1];}
function block(){
 const session=createCadSession(undefined,{kernels:[exactKernelIdentity]}),id=session.addCode({version:1,language:'brickwright-cad-script',parameters:{},source:holed},'Block');
 return {session,id,runner:createCommandRunner(session,{exact:host})};
}
const move=(session:ReturnType<typeof start>['session'],id:string,x:number)=>session.updateCode(id,{...(session.state.document.nodes[id] as Extract<SolidNode,{kind:'code'}>).program,parameters:{x:String(x)}});

describe('edge groups kept as a rule',()=>{
 it('keeps the rule with exactly its edges, in version 72 only, on fillets and chamfers only',()=>{
  const a={faces:['n:f0','n:f1'] as [string,string]},b={faces:['n:f0','n:f2'] as [string,string]};
  expect(checkEdgeReferences({references:[a,b],group:{kind:'face',face:'n:f0',count:2}},true).group).toEqual({kind:'face',face:'n:f0',count:2});
  expect(()=>checkEdgeReferences({references:[a,b],group:{kind:'face',face:'n:f0',count:2}})).toThrow();
  expect(()=>checkEdgeReferences({references:[a,b],group:{kind:'face',face:'n:f0',count:3}},true)).toThrow(/exactly its 3 edges, not 2/);
  expect(()=>checkEdgeReferences({references:[a,b],group:{kind:'line',face:'n:f0',count:2}},true)).toThrow();
  expect(checkEdgeReferences({references:[a,b],group:{kind:'size',edge:{faces:['n:f1','n:f0']},count:2}},true).group).toEqual({kind:'size',edge:a,count:2});
  expect(EDGE_GROUP_DOCUMENT_VERSION).toBe(72);
  const doc=(version:number,operation:string)=>({...createDocument('t'),version,roots:['f'],nodes:{n:{id:'n',kind:'box',size:[10,10,10],name:'Box',color:'#888888',transform:identityTransform()},
   f:{id:'f',kind:'exact-feature',featureVersion:1,operation,size:1,source:'n',edges:{references:[a,b],group:{kind:'face',face:'n:f0',count:2}},name:'F',color:'#888888',transform:identityTransform()}}});
  expect(validateDocument(doc(72,'chamfer')).version).toBe(72);
  expect(()=>validateDocument(doc(71,'chamfer'))).toThrow();
  expect(()=>validateDocument(doc(72,'flange'))).toThrow();
 });
 it('chooses the edges around a face by command, asks when there are more, and takes them all or keeps those chosen',async()=>{
  const {session,id,runner}=block(),top=await faceNamed(runner,id,'t');
  const made=await runner.runAsync(`chamfer 1 ${id} group around ${top}`);
  expect(made.invocation).toBe(`chamfer 1 ${id} group around ${top}`);
  let node=feature(session.state.document);
  expect(node.edges).toMatchObject({group:{kind:'face',face:top,count:4}});expect((node.edges as {references:unknown[]}).references).toHaveLength(4);
  expect(session.state.document.version).toBe(72);
  expect(parseDocument(serializeDocument(session.state.document)).nodes[node.id]).toEqual(node);
  expect((await runner.runAsync(`edge-group ${node.id}`)).output).toMatch(/4 edges around Block top .*as chosen/);
  // The hole moves into the block: the top now has a fifth edge, its rim. Nothing is rebuilt; both ways out are named.
  move(session,id,20);
  const stale=staleExactFeatures(session.state.document);expect(stale).toEqual([node.id]);
  const failure=await recomputeExactFeatures(session,host,stale).then(()=>undefined,(error:unknown)=>error as {diagnostic?:{reason?:string;message?:string}});
expect(failure?.diagnostic?.reason).toBe(EDGE_GROUP_CHANGED_CODE);
  expect(failure?.diagnostic?.message).toMatch(new RegExp(`4 edges around Block top \\(.*\\) were chosen, now there are 5\\. Take all 5 \\(edge-group ${node.id} take\\) or keep the 4 chosen \\(edge-group ${node.id} keep\\); nothing was rebuilt\\.`));
  expect((await runner.runAsync(`edge-group ${node.id}`)).output).toMatch(/were chosen, now there are 5/);
  const revision=session.state.revision,took=await runner.runAsync(`edge-group ${node.id} take`);
  expect(took.output).toMatch(/now has all 5 edges around Block top/);expect(session.state.revision).toBe(revision+1);
  node=feature(session.state.document);
  expect(node.edges).toMatchObject({group:{kind:'face',count:5}});expect(staleExactFeatures(session.state.document)).toEqual([]);
  // Undo is one step; keep drops the rule and keeps the four.
  session.undo();expect(feature(session.state.document).edges).toMatchObject({group:{count:4}});
  const kept=await runner.runAsync(`edge-group ${node.id} keep`);
  expect(kept.output).toMatch(/keeps its 4 edges; the rule \(around Block top.*\) is dropped/);
  node=feature(session.state.document);expect(node.edges).not.toHaveProperty('group');expect((node.edges as {references:unknown[]}).references).toHaveLength(4);
  expect(staleExactFeatures(session.state.document)).toEqual([]);
  await expect(runner.runAsync(`edge-group ${node.id}`)).rejects.toThrow(/keeps no rule for its edges/);
 },240_000);
 it('follows a rule whose count stays: 6 edges around the top of a prism, then 8 asks',async()=>{
  const {session,id,runner}=start(),top=await faceNamed(runner,id,'t');
  await runner.runAsync(`fillet 1 ${id} group around ${top}`);
  const node=feature(session.state.document);expect(node.edges).toMatchObject({group:{count:6}});
  sides(session,id,8);
  await expect(recomputeExactFeatures(session,host,[node.id])).rejects.toThrow(/6 edges around Prism top .* were chosen, now there are 8/);
  await runner.runAsync(`edge-group ${node.id} take`);
  expect(feature(session.state.document).edges).toMatchObject({group:{count:8}});
 },240_000);
 it('chooses the edges of the same size from an edge number, kept by reference',async()=>{
  const {session,id,runner}=block(),listed=await runner.runAsync(`edges ${id}`);
  const upright=/^\s+(\d+): line · 10 mm/m.exec(listed.output)![1];
  const made=await runner.runAsync(`fillet 2 ${id} group size ${upright}`);
  expect(made.invocation).toMatch(new RegExp(`^fillet 2 ${id} group size \\S+\\+\\S+$`));
  expect(feature(session.state.document).edges).toMatchObject({group:{kind:'size',count:4}});
  await expect(runner.runAsync(`fillet 2 ${id} group around nonsense`)).rejects.toThrow(/Not a face name/);
 },240_000);
 it('lets a kernel-aware edit (script-number, remove-feature) go through and follows with the edge-group question (P15c)',async()=>{
  // 1) script-number moves the hole into the block: the edit commits, the chamfer stays stale with the rule question, then take rebuilds it.
  const {session,id,runner}=block(),top=await faceNamed(runner,id,'t');
  await runner.runAsync(`chamfer 1 ${id} group around ${top}`);
  const chamfer=feature(session.state.document);
  const edited=await runner.runAsync(`script-number set ${id} x 100 20`);
  expect(edited.output).toMatch(new RegExp(`4 edges around Block top .* were chosen, now there are 5\\. Take all 5 \\(edge-group ${chamfer.id} take\\)`));
  expect(staleExactFeatures(session.state.document)).toEqual([chamfer.id]);
  await runner.runAsync(`edge-group ${chamfer.id} take`);
  expect(feature(session.state.document).edges).toMatchObject({group:{count:5}});
  expect(staleExactFeatures(session.state.document)).toEqual([]);
  // 2) editExactFeatureWithKernel (face-sketch edit) and remove-feature below a chamfer with a rule:
  //    each commits and leaves the chamfer stale with the rule question (5 -> 8, then 8 -> 4), and take rebuilds it.
  const session2=createCadSession(undefined,{kernels:[exactKernelIdentity]}),box=session2.add({kind:'box',size:[40,20,10],name:'Plate'}),runner2=createCommandRunner(session2,{exact:host});
  await runner2.runAsync(`face-sketch cut 5 ${box} --face top --circle 6`);
  const cutId=session2.state.document.roots[0];
  const facesRes=await host.run({operation:'faces',document:session2.state.document,bodies:[cutId]});
  const plateTop=(facesRes.operation==='faces'?facesRes.bodies[0].faces:[]).find(f=>f.normal&&f.normal[2]>0.99&&f.point[2]>4)!.name;
  await runner2.runAsync(`chamfer 1 ${cutId} group around ${plateTop}`);
  const topChamfer=session2.state.document.roots[0];
  expect((session2.state.document.nodes[topChamfer] as Extract<SolidNode,{kind:'exact-feature'}>).edges).toMatchObject({group:{count:5}});
  const editedCut=await runner2.runAsync(`face-sketch edit ${cutId} --face front`);
  expect(editedCut.output).toMatch(new RegExp(`5 edges around .* were chosen, now there are 4\\. Take all 4 \\(edge-group ${topChamfer} take\\)`));
  expect(staleExactFeatures(session2.state.document)).toEqual([topChamfer]);
  await runner2.runAsync(`edge-group ${topChamfer} take`);
  expect((session2.state.document.nodes[topChamfer] as Extract<SolidNode,{kind:'exact-feature'}>).edges).toMatchObject({group:{count:4}});
  expect(staleExactFeatures(session2.state.document)).toEqual([]);
  // Move the cut back to the top face (4 -> 5), take all 5, then remove-feature (5 -> 4).
  const back=await runner2.runAsync(`face-sketch edit ${cutId} --face top`);
  expect(back.output).toMatch(new RegExp(`4 edges around .* were chosen, now there are 5\\. Take all 5 \\(edge-group ${topChamfer} take\\)`));
  await runner2.runAsync(`edge-group ${topChamfer} take`);
  const removed=await runner2.runAsync(`remove-feature ${cutId}`);
  expect(removed.output).toMatch(new RegExp(`5 edges around .* were chosen, now there are 4\\. Take all 4 \\(edge-group ${topChamfer} take\\)`));
  expect(staleExactFeatures(session2.state.document)).toEqual([topChamfer]);
  await runner2.runAsync(`edge-group ${topChamfer} take`);
  expect((session2.state.document.nodes[topChamfer] as Extract<SolidNode,{kind:'exact-feature'}>).edges).toMatchObject({group:{count:4}});
  expect(staleExactFeatures(session2.state.document)).toEqual([]);
 },240_000);
});
