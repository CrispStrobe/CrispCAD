// SPDX-License-Identifier: BSD-3-Clause
import {beforeAll,expect,it} from 'vitest';
import {applyMotion,createCadSession,createCommandRunner,identityTransform,parseDocument,planMateMotion,resolveMateConnector,validateDocument} from '@brickwright/cad-core';
import type {ExactCommandHost} from '@brickwright/cad-core';
import {createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

let exact:ExactBackend;
beforeAll(async()=>{exact=await createExactBackend();},120_000);
const host:ExactCommandHost={run:async request=>runExactRequest(exact,request)};

async function fixture(kind:'revolute'|'slider'){
 const session=createCadSession(undefined,{kernels:[exactKernelIdentity]});
 const a=session.add({kind:'box',size:[20,20,10]},{name:'Base',transform:{...identityTransform(),position:[0,0,5]}});
 const b=session.add({kind:'box',size:[12,8,4]},{name:'Carriage',transform:{...identityTransform(),position:[30,5,30]}});
 const run=(text:string)=>createCommandRunner(session,{exact:host}).runAsync(text);
 const doc=()=>session.state.document;
 const top=(body:string)=>exact.faces(doc(),[body]).bodies[0].faces.find(face=>face.surface==='plane'&&face.normal[2]>.999)!.name;
 await run(`mate connector add "Support" "Base" face ${top(a)}`);
 await run(`mate connector add "Pivot" "Carriage" face ${top(b)} offset 0,0,-4`);
 const result=await run(`mate ${kind} ${kind==='revolute'?'-90..90':'3..12'} "Base" "Support" "Carriage" "Pivot"`);
 const mate=doc().assembly!.mates![0],connectors=doc().assembly!.connectors!;
 expect(result.invocation).toContain(connectors[0].id);
 const faces=()=>exact.faces(doc(),doc().roots).bodies;
 return {a,b,session,run,doc,mate,connectors,faces};
}

it('solves and previews a connector-based revolute mate without saving the scrub pose',async()=>{
 const {a,b,session,doc,mate,faces}=await fixture('revolute');
 const saved=session.serialize(),before=doc().nodes[b].transform.position;
 expect(doc().version).toBe(119);
 before.forEach((value,i)=>expect(value).toBeCloseTo([0,0,12][i],6));
 const plan=planMateMotion(doc(),mate.id,faces());
 expect(plan.range).toEqual([-90,90]);
 expect(plan.value).toBeCloseTo(0);
 expect(plan.unit).toBe('deg');
 expect(plan.pose(90).has(a)).toBe(false);
 const [x,y,z]=applyMotion(plan.pose(90).get(b)!,[6,0,12]);
 expect(x).toBeCloseTo(0);expect(y).toBeCloseTo(6);expect(z).toBeCloseTo(12);
 expect(plan.pose(100)).toEqual(plan.pose(90));
 expect(session.serialize()).toBe(saved);
 expect(parseDocument(saved)).toEqual(doc());
 expect(()=>validateDocument({...doc(),version:118})).toThrow('version 119');
},120_000);

it('fits slider limits after shape edits and previews the side opposite the grounded body',async()=>{
 const {a,b,session,run,doc,mate,faces,connectors}=await fixture('slider');
 const fit=()=>planMateMotion(doc(),mate.id,faces());
 expect(fit().value).toBeCloseTo(12);
 session.setGroundedBodies([b]);
 const start=fit(),move=start.pose(3);
 expect(move.has(b)).toBe(false);
 expect(applyMotion(move.get(a)!,[0,0,0])[2]).toBeCloseTo(9);
 session.setGroundedBodies([a]);

 session.update(a,{size:[20,20,16]});
 const resized=faces(),frame=resolveMateConnector(doc(),connectors[0],resized);
 expect(frame.origin[2]).toBeCloseTo(13);
 await run('mate solve');
 expect(fit().value).toBeCloseTo(9);
 await run('fillet 1 "Base"');
 const edited=doc().assembly!.connectors!.find(c=>c.id===connectors[0].id)!;
 expect(edited.body).not.toBe(a);
 expect(edited.anchor).toEqual(connectors[0].anchor);
 expect(doc().assembly!.mates![0].a).toEqual({body:edited.body,connector:edited.id});
 expect(doc().assembly!.grounded).toEqual([edited.body]);
 expect(fit().value).toBeCloseTo(9);

 const fragment=session.fragment([...doc().roots]),copy=createCadSession();
 copy.insert(fragment,[50,0,0]);
 const inserted=copy.state.document.assembly!;
 expect(inserted.connectors).toHaveLength(2);
 expect(inserted.connectors!.map(c=>c.id)).not.toContain(edited.id);
 expect(inserted.mates![0].a).toEqual({body:inserted.connectors![0].body,connector:inserted.connectors![0].id});
 expect(()=>session.setMateConnectors('Delete mate connector',[connectors[1]])).toThrow('before removing it');
 session.remove([edited.body]);
 expect(doc().assembly?.mates).toBeUndefined();
 expect(doc().assembly?.connectors).toEqual([connectors[1]]);
},120_000);
