// SPDX-License-Identifier: BSD-3-Clause
// P16: what the user sees of an agent's change before it applies, and what the agent is told.
import {afterAll,expect,it} from 'vitest';
import {AGENT_PREVIEW_TRIANGLES,agentRefusal,createCadSession,previewOnRequest,readAgentAnswer,reviewAgentChange,reviewTotals,setLocale} from '@brickwright/cad-core';
import type {ReviewBody} from '@brickwright/cad-core';

afterAll(()=>setLocale('en'));
const body=(id:string,name:string,min:number[],max:number[],extra:Partial<ReviewBody>={}):ReviewBody=>({id,name,volume:(max[0]-min[0])*(max[1]-min[1])*(max[2]-min[2]),bounds:{min,max},...extra});

it('counts parts, volume and the size of the box around them; helpers and cutters are not parts',()=>{
 expect(reviewTotals([body('a','A',[0,0,0],[10,10,10]),body('b','B',[20,0,0],[30,5,5]),body('h','Hole',[0,0,0],[1,1,1],{hole:true}),body('r','Ref',[-50,0,0],[0,1,1],{reference:true})]))
  .toEqual({parts:2,volumeMm3:1250,sizeMm:[30,10,10]});
 expect(reviewTotals([])).toEqual({parts:0,volumeMm3:0});
});

it('says what the agent adds and changes, before and after, and marks the bodies in each picture',()=>{
 const session=createCadSession();
 const plate=session.add({kind:'box',size:[20,10,10]},{name:'Plate'});
 const before=session.state.document;
 session.addCode({version:1,language:'brickwright-cad-script',parameters:{},source:'return box(5,5,5);'},'Agent part',{position:[30,0,0]});
 const recoloured=structuredClone(session.state.document);recoloured.nodes[plate].color='#ff0000';session.replaceDocument(recoloured,'Colour');
 const after=session.state.document,added=after.roots.find(id=>id!==plate)!;
 const review=reviewAgentChange(before,after,'Add code object',{before:[body(plate,'Plate',[-10,-5,-5],[10,5,5])],after:[body(plate,'Plate',[-10,-5,-5],[10,5,5]),body(added,'Agent part',[27.5,-2.5,-2.5],[32.5,2.5,2.5])]});
 expect(review.lines).toEqual(['Parts: 1 → 2','Volume: 2,000 → 2,125 mm³ (+125)','Size: 20 × 10 × 10 mm → 42.5 × 10 × 10 mm','Added: Agent part','Changed: Plate (colour)']);
 expect(review.marked).toEqual({before:[],after:[added]});
 expect(review.before).toMatchObject({parts:1,volumeMm3:2000});
 // Without built bodies (a large model before its preview): the structure only, both pictures marked by node.
 const quick=reviewAgentChange(before,after,'Add code object');
 expect(quick.lines).toEqual(['Added: Agent part','Changed: Plate (colour)']);
 expect(quick.marked.before).toEqual([plate]);expect([...quick.marked.after].sort()).toEqual([added,plate].sort());
 setLocale('de');
 expect(reviewAgentChange(before,after,'x',{before:[body(plate,'Plate',[-10,-5,-5],[10,5,5])],after:[body(plate,'Plate',[-10,-5,-5],[10,5,5])]}).lines.slice(0,3)).toEqual(['Teile: 1, unverändert','Volumen: 2.000 mm³, unverändert','Größe: 20 × 10 × 10 mm, unverändert']);
 setLocale('en');
});

it('marks a removed body in the picture before, and says nothing changes when nothing does',()=>{
 const session=createCadSession(),a=session.add({kind:'box',size:[10,10,10]},{name:'A'}),b=session.add({kind:'box',size:[10,10,10]},{name:'B'});
 const before=session.state.document;session.remove([b]);const after=session.state.document;
 const review=reviewAgentChange(before,after,'Delete',{before:[body(a,'A',[0,0,0],[10,10,10]),body(b,'B',[20,0,0],[30,10,10])],after:[body(a,'A',[0,0,0],[10,10,10])]});
 expect(review.lines).toEqual(['Parts: 2 → 1','Volume: 2,000 → 1,000 mm³ (−1,000)','Size: 30 × 10 × 10 mm → 10 × 10 × 10 mm','Removed: B']);
 expect(review.marked).toEqual({before:[b],after:[]});
 expect(reviewAgentChange(after,after,'Nothing').lines).toEqual(['The change leaves the model as it is.']);
});

it('builds the preview at once unless the model is large',()=>{
 expect(previewOnRequest(1000)).toBe(false);expect(previewOnRequest(AGENT_PREVIEW_TRIANGLES+1)).toBe(true);
});

it('reads the editor\'s answer strictly and tells the agent why nothing changed',()=>{
 expect(readAgentAnswer({outcome:'applied',by:'user',reason:' fine '})).toEqual({outcome:'applied',by:'user',reason:'fine'});
 expect(readAgentAnswer({applied:true})).toEqual({outcome:'applied',by:'automatic'});
 expect(readAgentAnswer({applied:false})).toEqual({outcome:'stale'});
 expect(readAgentAnswer({outcome:'whatever'})).toEqual({outcome:'stale'});
 expect(readAgentAnswer({outcome:'discarded',reason:'x'.repeat(900)}).reason).toHaveLength(500);
 expect(agentRefusal({outcome:'discarded',reason:'Too thick'})).toBe('The user looked at this change and discarded it. Their reason: “Too thick”. Nothing was changed.');
 expect(agentRefusal({outcome:'discarded'})).toMatch(/without a reason.*ask them/);
 expect(agentRefusal({outcome:'stale'})).toMatch(/Read the model again/);
 expect(agentRefusal({outcome:'timeout'})).toBe('The user did not decide within 10 minutes. Nothing was changed.');
 expect(agentRefusal({outcome:'busy'})).toMatch(/middle of an edit/);
 expect(agentRefusal({outcome:'failed',reason:'Geometry exceeded 30 seconds.'})).toBe('The change did not build in the editor: Geometry exceeded 30 seconds. Nothing was changed.');
});
