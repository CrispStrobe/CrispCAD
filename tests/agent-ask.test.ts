// SPDX-License-Identifier: BSD-3-Clause
// P21: an agent's questions (what is selected, point at parts, choose a variant), checked, and the answers.
import {expect,it} from 'vitest';
import {agentAskRefusal,checkPickQuestion,checkVariantLabels,createCadSession,describeSelection,pickFits,readAskAnswer} from '@brickwright/cad-core';

function model(){const s=createCadSession(),plate=s.add({kind:'box',size:[40,30,10]},{name:'Plate'}),post=s.add({kind:'cylinder',radius:3,height:20,segments:32},{name:'Post'});return {s,plate,post};}

it('gives the selection as stable names, with edges and faces of one body',()=>{
 const {s,plate}=model(),doc=s.state.document;
 expect(describeSelection(doc,[plate])).toEqual({bodies:[{id:plate,name:'Plate'}]});
 const picked=describeSelection(doc,[plate],{body:plate,edges:[{number:3,reference:`${plate}:f0+${plate}:f2`}],faces:[`${plate}:f5`]});
 expect(picked.body).toEqual({id:plate,name:'Plate'});
 expect(picked.edges).toEqual([{number:3,reference:`${plate}:f0+${plate}:f2`}]);
 expect(picked.faces?.[0].name).toBe(`${plate}:f5`);expect(picked.faces?.[0].description.length).toBeGreaterThan(0);
 // A choice of a body that is gone is not reported.
 expect(describeSelection(doc,['gone'],{body:'gone',edges:[{number:1}],faces:[]})).toEqual({bodies:[]});
});

it('checks a pick question: what, how many, which body',()=>{
 const {s,plate}=model(),doc=s.state.document;
 expect(checkPickQuestion({question:' Which edge? ',pick:'edges',body:'Plate'},doc)).toEqual({kind:'pick',text:'Which edge?',pick:'edges',min:1,max:1,body:plate});
 expect(checkPickQuestion({question:'Which?',pick:'faces',min:2,max:4},doc)).toMatchObject({min:2,max:4});
 expect(()=>checkPickQuestion({question:'',pick:'edges'},doc)).toThrow('The question is required.');
 expect(()=>checkPickQuestion({question:'x',pick:'vertices'},doc)).toThrow('pick is bodies, edges, faces, points or sketch.');
 expect(()=>checkPickQuestion({question:'x',pick:'edges',min:3,max:2},doc)).toThrow(/min not above max/);
 expect(()=>checkPickQuestion({question:'x',pick:'edges',body:'Nope'},doc)).toThrow('There is no top-level body Nope.');
 expect(()=>checkPickQuestion({question:'x',pick:'bodies',body:'Plate'},doc)).toThrow(/only goes with/);
 expect(()=>checkPickQuestion({question:'x',pick:'sketch',body:'Plate'},doc)).toThrow(/only goes with/);
 expect(checkPickQuestion({question:'Where?',pick:'points',min:1,max:3,body:'Plate'},doc)).toEqual({kind:'pick',text:'Where?',pick:'points',min:1,max:3,body:plate});
 expect(checkPickQuestion({question:'Which sketch?',pick:'sketch'},doc)).toEqual({kind:'pick',text:'Which sketch?',pick:'sketch',min:1,max:1});
 expect(()=>checkPickQuestion({question:'x'.repeat(301),pick:'edges'},doc)).toThrow(/more than 300/);
});

it('says when a pick fits, and reads only answers that fit the question',()=>{
 const {s,plate,post}=model(),doc=s.state.document,q=checkPickQuestion({question:'Which edges?',pick:'edges',min:2,max:3,body:plate},doc);
 const two={bodies:[],body:{id:plate,name:'Plate'},edges:[{number:1},{number:2}]};
 expect(pickFits(q,two)).toBeUndefined();
 expect(pickFits(q,{bodies:[],body:{id:plate,name:'Plate'},edges:[{number:1}]})).toBe('Choose 2 to 3 edges.');
 expect(pickFits(q,{bodies:[],body:{id:post,name:'Post'},edges:[{number:1},{number:2}]})).toBe('Choose them on the body the agent named.');
 expect(readAskAnswer({outcome:'answered',picked:two},q)).toEqual({outcome:'answered',picked:two});
 expect(readAskAnswer({outcome:'answered',picked:{bodies:[],edges:[{number:1}]}},q).outcome).toBe('stale');
 expect(readAskAnswer({outcome:'declined',reason:' later '},q)).toEqual({outcome:'declined',reason:'later'});
 const choose={kind:'choose' as const,text:'Which?',variants:[{label:'A',document:doc},{label:'B',document:doc}]};
 expect(readAskAnswer({outcome:'answered',chosen:2},choose)).toEqual({outcome:'answered',chosen:{index:2,label:'B'}});
 expect(readAskAnswer({outcome:'answered',chosen:3},choose).outcome).toBe('stale');
 expect(readAskAnswer({outcome:'answered',chosen:{index:1,label:'A'}},choose)).toEqual({outcome:'answered',chosen:{index:1,label:'A'}});
 // Points and sketch picks (P21 follow-up).
 const pq=checkPickQuestion({question:'Where?',pick:'points',min:1,max:2,body:plate},doc);
 const onePt={bodies:[],points:[{point:[10,5,10] as readonly [number,number,number],body:{id:plate,name:'Plate'}}]};
 expect(pickFits(pq,onePt)).toBeUndefined();
 expect(pickFits(pq,{bodies:[],points:[{point:[10,5,10],body:{id:post,name:'Post'}}]})).toBe('Choose them on the body the agent named.');
 expect(readAskAnswer({outcome:'answered',picked:onePt},pq)).toEqual({outcome:'answered',picked:onePt});
 expect(readAskAnswer({outcome:'answered',picked:{bodies:[],points:[{point:[NaN,0,0]}]}},pq).outcome).toBe('stale');
 const sq=checkPickQuestion({question:'Which sketch?',pick:'sketch'},doc);
 const oneSk={bodies:[],sketches:[{id:'sk1',name:'Profile',plane:'XY'}]};
 expect(pickFits(sq,oneSk)).toBeUndefined();
 expect(pickFits(sq,{bodies:[],sketches:[]})).toBe('Choose 1 sketches.');
 expect(readAskAnswer({outcome:'answered',picked:oneSk},sq)).toEqual({outcome:'answered',picked:oneSk});
});

it('checks variant labels and words the refusals',()=>{
 expect(checkVariantLabels('Which one?',[{label:'Thin'},{label:'Thick'}])).toEqual({text:'Which one?',labels:['Thin','Thick']});
 expect(()=>checkVariantLabels('x',[{label:'A'}])).toThrow('Offer 2 or 3 variants.');
 expect(()=>checkVariantLabels('x',[{label:'A'},{label:'A'}])).toThrow('Give each variant its own label.');
 expect(()=>checkVariantLabels('x',[{label:'A'},{label:''}])).toThrow('The label of variant 2 is required.');
 expect(agentAskRefusal({outcome:'declined',reason:'Not now'})).toBe('The user did not answer. Their reason: “Not now”.');
 expect(agentAskRefusal({outcome:'declined'})).toMatch(/gave no reason/);
 expect(agentAskRefusal({outcome:'timeout'})).toBe('The user did not answer within 10 minutes.');
 expect(agentAskRefusal({outcome:'stale'})).toMatch(/Read the model again/);
});
