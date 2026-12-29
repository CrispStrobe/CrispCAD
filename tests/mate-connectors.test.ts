// SPDX-License-Identifier: BSD-3-Clause
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,identityTransform,MATE_CONNECTOR_DOCUMENT_VERSION,checkMateConnectors,resolveMateConnector} from '@brickwright/cad-core';
import type {CadDocument,MateConnector,Vec3} from '@brickwright/cad-core';
import {createExactBackend,runExactRequest} from '@brickwright/cad-exact';

const connector=(body:string,anchor:MateConnector['anchor']):MateConnector=>({
 id:'connector',name:'Pin',body,anchor,offset:[0,0,0],rotation:[0,0,0]
});
const fail=(why:string):never=>{throw new Error(why);};
function expectPoint(actual:Vec3,expected:Vec3){
 expected.forEach((value,i)=>expect(actual[i]).toBeCloseTo(value,8));
}

it('validates version, ownership, anchor shape, identity and adjustment bounds',()=>{
 const session=createCadSession();
 const body=session.add({kind:'box',size:[10,10,10]});
 const doc={...session.state.document,version:MATE_CONNECTOR_DOCUMENT_VERSION};
 const valid=connector(body,{face:`${body}:f1`});
 expect(()=>checkMateConnectors(doc,[valid],fail)).not.toThrow();
 expect(()=>checkMateConnectors({...doc,version:118},[valid],fail)).toThrow(/119/);
 for(const invalid of [
  {...valid,body:'missing'},
  {...valid,id:'constructor'},
  {...valid,name:' '},
  {...valid,anchor:{...valid.anchor,edge:'also-present'}},
  {...valid,offset:[0,100001,0]},
  {...valid,rotation:[0,NaN,0]},
  {...valid,extra:true},
 ])expect(()=>checkMateConnectors(doc,[invalid],fail)).toThrow();
 expect(()=>checkMateConnectors(doc,[valid,{...valid,id:'different'}],fail)).toThrow(/unique/);
});

describe('connector frames on current exact geometry',()=>{
 let exact:Awaited<ReturnType<typeof createExactBackend>>;
 beforeAll(async()=>{exact=await createExactBackend();},120000);
 const geometry=(document:CadDocument,...bodies:string[])=>{
  const result=runExactRequest(exact,{operation:'faces',document,bodies});
  if(result.operation!=='faces')throw new Error('Expected exact faces');
  return result.bodies;
 };

 it('uses the owner placement and keeps a flat anchor through resizing',()=>{
  const session=createCadSession();
  const part=session.add({kind:'box',size:[20,10,6]},{transform:{...identityTransform(),rotation:[0,0,90],position:[10,20,30]}});
  const doc=()=>session.state.document;
  const before=geometry(doc(),part);
  const top=before[0].faces.find(face=>face.surface==='plane'&&face.normal[2]>0.99)!;
  const pin={...connector(part,{face:top.name}),offset:[1,2,3] as Vec3,rotation:[0,90,0] as Vec3};
  const frame=resolveMateConnector(doc(),pin,before);
  expectPoint(frame.origin,[8,21,36]);
  expectPoint(frame.u,[0,0,-1]);
  expectPoint(frame.v,[-1,0,0]);
  expectPoint(frame.n,[0,1,0]);
  session.update(part,{size:[30,10,12]});
  expectPoint(resolveMateConnector(doc(),pin,geometry(doc(),part)).origin,[8,21,39]);
  expect(()=>resolveMateConnector(doc(),pin,[{...before[0],faces:[]},{...before[0],id:'another'}])).toThrow(/cannot find face/);
 });

 it('anchors to a drilled hole axis and to circular and straight edges',()=>{
  const session=createCadSession();
  const plate=session.add({kind:'box',size:[30,20,10]},{transform:identityTransform()});
  createCommandRunner(session).run(`hole clearance M5 through 10 at 4,3,5 axis 0,0,-1 in ${plate}`);
  const doc=session.state.document,body=doc.roots[0],reports=geometry(doc,body);
  const wall=reports[0].faces.find(face=>face.surface==='cylinder')!;
  const axis=resolveMateConnector(doc,connector(body,{face:wall.name}),reports);
  expect(axis.origin[0]).toBeCloseTo(4,8);
  expect(axis.origin[1]).toBeCloseTo(3,8);
  expectPoint(axis.n,[0,0,1]);

  const rim=reports[0].edges!.find(edge=>edge.curve==='circle'&&edge.point[2]>0)!;
  const circular=resolveMateConnector(doc,connector(body,{edge:rim.name}),reports);
  expectPoint(circular.origin,[4,3,5]);
  expectPoint(circular.n,[0,0,1]);

  const line=reports[0].edges!.find(edge=>edge.curve==='line')!;
  const straight=connector(body,{edge:line.name}),before=resolveMateConnector(doc,straight,reports);
  const reversed={
   ...line,point:line.point.map((v,i)=>v+line.length*line.direction[i]) as Vec3,
   direction:line.direction.map(v=>-v) as Vec3,
  };
  const after=resolveMateConnector(doc,straight,[{...reports[0],edges:[reversed]}]);
  expectPoint(before.origin,after.origin);
  expectPoint(before.n,after.n);
  expectPoint(before.u,after.u);
 });
});
