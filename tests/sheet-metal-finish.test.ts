// SPDX-License-Identifier: BSD-3-Clause
// Sheet metal, finished (P12c): a bend order called one only when checked, corner reliefs measured from where two bend lines
// meet, and the bend table on drawing sheets (document version 70).
import {afterEach,beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,parseDocument,serializeDocument} from '@brickwright/cad-core';
import type {CadDocument,CadSession,ExactCommandHost,FlatPatternReport} from '@brickwright/cad-core';
import {createExactBackend,createInThreadExactHost,exactKernelIdentity} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createCodeHost} from '../apps/mcp/host.mjs';

let backend:ExactBackend;const host:ExactCommandHost=createInThreadExactHost();
beforeAll(async()=>{backend=await createExactBackend();});
const cleanups:(()=>unknown)[]=[];
afterEach(async()=>{for(const cleanup of cleanups.splice(0).reverse())await cleanup();});
const make=()=>{const session=createCadSession(undefined,{kernels:[exactKernelIdentity]}),runner=createCommandRunner(session,{exact:host});return {session,run:async(line:string)=>(await runner.runAsync(line)).output!};};
const root=(session:CadSession)=>session.state.document.roots[0];
async function edgeAt(session:CadSession,middle:readonly number[]):Promise<number>{
 const result=await host.run({operation:'edges',document:session.state.document,bodies:[root(session)]});
 if(result.operation!=='edges')throw new Error('edges');
 const found=result.bodies[0].edges.find(e=>middle.every((v,i)=>Math.abs((e.points[0][i]+e.points.at(-1)![i])/2-v)<1e-6));
 if(!found)throw new Error(`no edge at ${middle}`);
 return found.number;
}
const flat=async(session:CadSession):Promise<FlatPatternReport>=>{
 const result=await host.run({operation:'flat-pattern',document:session.state.document,bodies:[root(session)],flat:{order:true}});
 if(result.operation!=='flat-pattern')throw new Error('flat');
 return result.bodies[0];
};
const volume=(session:CadSession)=>backend.measure(session.state.document).bodies[0].volume;

describe('the bend order',()=>{
 it('is the order the features were made in when that one checks out',async()=>{
  const {session,run}=make();await run('sheetmetal plate 100x60x2 --radius 3');
  await run(`sheetmetal flange 25 --position edge edges ${await edgeAt(session,[50,0,2])} ${await edgeAt(session,[-50,0,2])}`);
  const report=await flat(session);expect(report.order).toEqual({steps:[0,1],blocked:[]});
  expect(await run('sheetmetal flat')).toContain('Bend order, checked: 1, 2');
 },120000);
 it('says which bend runs into which part, and finds an order that works',async()=>{
  // Wall A, a 38 mm lip on it over the plate, then wall B leaning in at 135°: bent last, B swings through the lip's end.
  const {session,run}=make();await run('sheetmetal plate 100x40x1 --radius 1');
  await run(`sheetmetal flange 20 --position edge edges ${await edgeAt(session,[0,-20,1])}`);
  await run(`sheetmetal flange 38 --position edge edges ${await edgeAt(session,[0,-21,20])}`);
  await run(`sheetmetal flange 24 --angle 135 --position edge edges ${await edgeAt(session,[0,20,1])}`);
  const report=await flat(session),names=report.bends.map(b=>b.feature);
  const doc=session.state.document,ids=Object.values(doc.nodes).filter(n=>n.kind==='exact-feature'&&n.operation==='flange').map(n=>n.id);
  const lip=ids[1],wallB=ids[2],lipName=doc.nodes[lip].name;
  expect(report.order!.blocked).toEqual([{bend:names.indexOf(wallB),by:lipName}]);
  // Found: the lip goes last.
  expect(report.order!.steps!.map(i=>names[i]).at(-1)).toBe(lip);
  const text=await run('sheetmetal flat');expect(text).toContain('Bend order, checked:');expect(text).toContain(`runs into ${lipName}`);
 },180000);
});

describe('corner reliefs, measured from where the two bend lines meet (document version 70)',()=>{
 const t=2,r=2;
 async function corner(option:string){
  const made=make();await made.run('sheetmetal plate 100x60x2 --radius 2');
  await made.run(`sheetmetal flange 30 edges ${await edgeAt(made.session,[50,0,2])}`);
  await made.run(`sheetmetal flange 30 ${option} edges ${await edgeAt(made.session,[-2,30,2])}`);
  return made;
 }
 it('rectangular: a square on the plate, and each bend over its whole width, size along each line',async()=>{
  const plain=await corner(''),without=volume(plain.session),area=(await flat(plain.session)).area;
  expect(without).toBeCloseTo(20088.566,3);expect((await flat(plain.session)).size[0]).toBeCloseTo(126.524,3);
  const {session}=await corner('--corner-relief rectangular --corner-size 3'),report=await flat(session),allowance=Math.PI/2*(r+.44*t);
  expect(without-volume(session)).toBeCloseTo(3*3*t+2*3*Math.PI/2*(r+t/2)*t,4);
  expect(area-report.area).toBeCloseTo(3*3+2*3*allowance,4);
  expect(report.size[0]).toBeCloseTo(126.524,3);expect(report.order!.steps).toHaveLength(2);
  expect(session.state.document.version).toBe(70);
 },180000);
 it('tear: 0.1 mm; round is refused with the reason; a flange with no corner says so',async()=>{
  const plain=await corner(''),{session}=await corner('--corner-relief tear');
  expect(volume(plain.session)-volume(session)).toBeCloseTo(.05*.05*t+2*.05*Math.PI/2*(r+t/2)*t,4);
  await expect(corner('--corner-relief round')).rejects.toThrow('cannot cut that so that the part still lays flat');
  const alone=make();await alone.run('sheetmetal plate 100x60x2 --radius 2');
  await expect(alone.run(`sheetmetal flange 30 --corner-relief rectangular edges ${await edgeAt(alone.session,[50,0,2])}`)).rejects.toThrow('no corner here');
 },180000);
 it('is refused in a document of an older version',async()=>{
  const {session}=await corner('--corner-relief rectangular');
  const copy=structuredClone(session.state.document) as CadDocument;copy.version=69;
  expect(()=>parseDocument(serializeDocument(copy))).toThrow();
 },180000);
});

it('puts the bend table on a drawing sheet, with the checked order (document version 70)',async()=>{
 const mcp=await createCodeHost();cleanups.push(()=>mcp.dispose());
 let {revision}=await mcp.call('cad_get_model');
 const act=async(name:string,args:object)=>{const done=await mcp.call(name,{...args,expectedRevision:revision});revision=(await mcp.call('cad_get_model')).revision;return done;};
 await act('cad_sheet_metal',{action:'plate',size:[100,60,2],radius:3});
 const edges=(await mcp.call('cad_run_commands',{commands:'edges Sheet',expectedRevision:revision})).results[0].output as string;
 const x=(value:number)=>Number(new RegExp(`^ +(\\d+): line · 60 mm · \\[${value}, -?30, 2\\]`,'m').exec(edges)![1]);
 await act('cad_sheet_metal',{action:'flange',length:25,position:'edge',edges:[x(50),x(-50)]});
 const flatPattern=await mcp.call('cad_flat_pattern',{});expect(flatPattern.order).toEqual({steps:[0,1],blocked:[]});
 await act('cad_drawing_sheet',{action:'new',source:'assembly',id:'bends',title:'Channel',bendTable:true});
 // The views on the first page, the bend table on the second.
 const pdf=await mcp.call('cad_drawing',{format:'pdf',sheet:'Channel'}),raw=Buffer.from(pdf.base64,'base64').toString('latin1');
 // The texts of the PDF: hex strings shown with Tj.
 const text=[...raw.matchAll(/<([0-9a-f]+)> Tj/g)].map(m=>Buffer.from(m[1].length%2?m[1]+'0':m[1],'hex').toString('latin1')).join('\n');
 expect(pdf.pages).toBe(2);
 for(const word of ['Bend table','Step','Bend order, checked: 1, 2','6.095'])expect(text).toContain(word);
 const doc=(await mcp.call('cad_get_model')).document as CadDocument|undefined;if(doc)expect(doc.version).toBe(70);
 const listed=(await mcp.call('cad_drawing_sheet',{})).text as string|undefined;if(listed)expect(listed).toContain('Bend table on');
},180000);

it('P12c2: checks bend order against straight press-brake punch clearance',async()=>{
 const {checkBendOrder}=await import('../packages/exact/src/bend-order.js');
 const rect=(x0:number,y0:number,x1:number,y1:number):[[number,number],[number,number],[number,number]][]=>[[[x0,y0],[x1,y0],[x1,y1]],[[x0,y0],[x1,y1],[x0,y1]]];
 // 1. An open U-channel (base + two upright walls): straight press-brake punch clears both bends.
 const uChannel=[
  {frame:{origin:[0,0,0],u:[1,0,0],v:[0,1,0],n:[0,0,1]},flat:{o:[0,0] as const,u:[1,0] as const,v:[0,1] as const},triangles:rect(0,0,40,30)},
  {frame:{origin:[40,0,0],u:[0,0,1],v:[0,1,0],n:[-1,0,0]},flat:{o:[40,0] as const,u:[1,0] as const,v:[0,1] as const},triangles:rect(40,0,60,30)},
  {frame:{origin:[0,0,0],u:[0,0,-1],v:[0,1,0],n:[1,0,0]},flat:{o:[0,0] as const,u:[-1,0] as const,v:[0,1] as const},triangles:rect(-20,0,0,30)},
 ];
 expect(checkBendOrder(uChannel,[{from:0,to:1},{from:0,to:2}],1)).toEqual({steps:[0,1],blocked:[]});
 // 2. A deep C-channel (base + wall + overhanging return lip): self-collision-free, but straight punch hits the
 // overhanging return lip / base (needs a gooseneck punch), reported in toolingBlocked.
 const cChannel=[
  {frame:{origin:[0,0,0],u:[1,0,0],v:[0,1,0],n:[0,0,1]},flat:{o:[0,0] as const,u:[1,0] as const,v:[0,1] as const},triangles:rect(0,0,40,30)},
  {frame:{origin:[40,0,0],u:[0,0,1],v:[0,1,0],n:[-1,0,0]},flat:{o:[40,0] as const,u:[1,0] as const,v:[0,1] as const},triangles:rect(40,0,60,30)},
  {frame:{origin:[40,0,20],u:[-1,0,0],v:[0,1,0],n:[0,0,-1]},flat:{o:[60,0] as const,u:[1,0] as const,v:[0,1] as const},triangles:rect(60,0,90,30)},
 ];
 const checked=checkBendOrder(cChannel,[{from:1,to:2},{from:0,to:1}],1);
 expect(checked.steps).toEqual([0,1]);expect(checked.blocked).toEqual([]);
 expect(checked.toolingBlocked).toEqual([{bend:1,region:2}]);
});
