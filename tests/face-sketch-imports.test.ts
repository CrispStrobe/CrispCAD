// @vitest-environment happy-dom
// SPDX-License-Identifier: BSD-3-Clause
// Sketches from other places land on a face too (document version 62): an SVG (as BrickWright's "Send to CAD" and the
// costume path read it), a DXF outline, and a linked costume whose refresh keeps its face. Each then becomes a pocket on
// the top of a box by the same command, `face-sketch cut … --sketch`.
import {beforeAll,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,identityTransform,runFaceSketchCommand,parseFaceSketchCommand,staleExactFeatures,recomputeExactFeatures} from '@brickwright/cad-core';
import type {CadDocument,ExactCommandHost,SketchProfile} from '@brickwright/cad-core';
import {createExactBackend,exactKernelIdentity,runExactRequest,EXACT_LIMITS_DESKTOP} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {readCostumeProfiles,costumeSketchProfile} from '../packages/editor/src/costume-profiles.js';
import {readSketchDxf} from '../packages/editor/src/import-sketch-dxf.js';
import {artworkSketchTargets,prepareArtworkSketchRefresh} from '../packages/editor/src/costume-refresh.js';

let exact:ExactBackend,host:ExactCommandHost;
beforeAll(async()=>{exact=await createExactBackend();host={run:async request=>runExactRequest(exact,request,0,{limits:EXACT_LIMITS_DESKTOP})};},120_000);
function block(){
 const session=createCadSession(undefined,{kernels:[exactKernelIdentity]});
 session.add({kind:'box',size:[40,30,20]},{name:'Block',transform:identityTransform()});
 return {session,run:(line:string)=>createCommandRunner(session,{exact:host}).runAsync(line)};
}
const volume=(doc:CadDocument)=>exact.measure(doc).bodies[0].volume;
/** The name of the top of the block, as the command finds it. */
async function topOf(session:ReturnType<typeof block>['session']){
 const done=await runFaceSketchCommand(session,host,parseFaceSketchCommand(session,'frame Block --face top'));
 return /\(([^()]+:f\d)\)/.exec(done.output)![1];
}
const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><path d="M0 0H100V50H0Z" fill="#000"/></svg>';
const dxf=(size:number)=>['0','SECTION','2','HEADER','9','$INSUNITS','70','4','0','ENDSEC','0','SECTION','2','ENTITIES','0','LWPOLYLINE','8','0','90','4','70','1',
 '10','0','20','0','10',String(size),'20','0','10',String(size),'20',String(size),'10','0','20',String(size),'0','ENDSEC','0','EOF'].join('\n');

it('puts an SVG on the top of a box and cuts it in as a pocket',async()=>{
 const {session,run}=block(),face=await topOf(session);
 const [region]=readCostumeProfiles(svg).profiles,profile=costumeSketchProfile(region,10);
 // As "Send to CAD" does with a face chosen in the view: the sketch lies on the face.
 const id=session.addSketch(profile,{name:'Logo',plane:{face}});
 expect(session.state.document.sketches![id].plane).toEqual({face});
 await run(`face-sketch cut 2 --sketch ${id}`);
 expect(volume(session.state.document)).toBeCloseTo(24000-10*5*2,5);
},120_000);

it('puts a DXF outline on the top of a box',async()=>{
 const {session,run}=block(),face=await topOf(session);
 const profile=readSketchDxf(dxf(8));
 const id=session.addSketch(profile,{name:'DXF',plane:{face}});
 await run(`face-sketch extrude 3 --sketch ${id}`);
 expect(volume(session.state.document)).toBeCloseTo(24000+8*8*3,5);
 // The DXF square starts at the face's 0, 0: the middle of the top.
 const {max}=exact.measure(session.state.document).bodies[0].bounds;
 expect(max[2]).toBeCloseTo(13,9);
},120_000);

it('refreshes a linked costume on a face and keeps the face; the pocket follows the new shape',async()=>{
 const {session,run}=block(),face=await topOf(session);
 const outline=(width:number):SketchProfile=>({kind:'outline',id:'costume',points:[[0,0],[width,0],[width,4],[0,4]]});
 const sourceId='0b0e4c1a-3f3b-4c8e-9c1d-2b1f5e7a9d10';
 const id=session.addSketch(outline(6),{name:'Costume',plane:{face},artworkSourceId:sourceId,artworkProfile:{mode:'fill',signature:'1:2:3'}});
 await run(`face-sketch cut 2 --sketch ${id}`);
 expect(volume(session.state.document)).toBeCloseTo(24000-6*4*2,5);
 expect(artworkSketchTargets(session.state.document)).toMatchObject([{id,plane:{face},planeLabel:expect.stringMatching(/^Block face \d$/),artworkSourceId:sourceId}]);
 // The editor's check sees the pocket out of date (stale-exact) and goes on: the exact kernel rebuilds it after.
 const review=await prepareArtworkSketchRefresh(session,async draft=>{
  const error=Object.assign(new Error('stale'),{code:'stale-exact'});
  if(staleExactFeatures(draft).length)throw error;
 },id,outline(10),()=>true,{sourceId,profile:{mode:'fill',signature:'1:2:4'}});
 review.apply();
 expect(session.state.document.sketches![id]).toMatchObject({plane:{face},artworkSourceId:sourceId,profile:outline(10)});
 await recomputeExactFeatures(session,host,staleExactFeatures(session.state.document));
 expect(volume(session.state.document)).toBeCloseTo(24000-10*4*2,5);
},120_000);
