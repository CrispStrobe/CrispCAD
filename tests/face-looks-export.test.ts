// SPDX-License-Identifier: BSD-3-Clause
// Face colours outside the editor: `cad_paint` over MCP, and 3MF files with a colour per triangle, which come back whole.
import {strFromU8,unzipSync} from 'fflate';
import {afterEach,expect,it} from 'vitest';
import {createCadSession,exactFaceName} from '@brickwright/cad-core';
import {createGeometryKernel,export3MF,withFaceColours} from '@brickwright/cad-geometry';
import {prepareMeshExport} from '../packages/editor/src/export-policy.js';
import {createCodeHost} from '../apps/mcp/host.mjs';

const cleanups:(()=>unknown)[]=[];
afterEach(async()=>{for(const cleanup of cleanups.splice(0).reverse())await cleanup();});
const model=(bytes:Uint8Array)=>strFromU8(unzipSync(bytes)['3D/3dmodel.model']);
const triangles=(xml:string)=>[...xml.matchAll(/<triangle [^>]*>/g)].map(m=>/pid="1" p1="(\d+)"/.exec(m[0])?.[1]);
const colours=(xml:string)=>[...xml.matchAll(/displaycolor="([^"]+)"/g)].map(m=>m[1]);

it('paints over MCP and writes the colours of faces into 3MF, not into the others',async()=>{
 const host=await createCodeHost();cleanups.push(()=>host.dispose());
 const call=async(name:string,args:object)=>host.call(name,{...args,expectedRevision:(await host.call('cad_get_model')).revision});
 await call('cad_run_commands',{commands:'box 20,20,20'});const body=(await host.call('cad_get_model')).objects[0].id;
 await call('cad_paint',{objectId:body,faces:['top','front'],color:'#00ff00'});await call('cad_paint',{objectId:body,faces:['top'],finish:'metal'});
 const node=(await host.call('cad_get_model')).objects[0];expect(node.looks).toHaveLength(2);expect(node.looks.find((l:{finish?:string})=>l.finish)).toMatchObject({color:'#00ff00',finish:'metal'});
 const file=await host.call('cad_export_3mf',{}),xml=model(Buffer.from(file.base64,'base64')),green=String(colours(xml).indexOf('#00FF00'));
 expect(file.withoutFaceColours).toBeUndefined();expect(colours(xml)).toHaveLength(2);expect(triangles(xml).filter(c=>c===green)).toHaveLength(4);expect(triangles(xml).filter(c=>c===undefined)).toHaveLength(8);
 await expect(call('cad_paint',{objectId:body})).rejects.toThrow(/colour/);await expect(call('cad_paint',{objectId:body,color:'#00ff00',clear:true})).rejects.toThrow(/colour/);
 await call('cad_paint',{objectId:body,clear:true});expect(colours(model(Buffer.from((await host.call('cad_export_3mf',{})).base64,'base64')))).toHaveLength(1);
},120_000);
it('names the bodies whose face colours a file cannot hold',async()=>{
 const kernel=await createGeometryKernel(),s=createCadSession(),box=s.add({kind:'box',size:[10,10,10]},{name:'Painted'});s.add({kind:'box',size:[5,5,5]},{name:'Plain'});
 const get=(format:'obj'|'3mf'|'stl')=>prepareMeshExport(s.state.document,format,async doc=>kernel.evaluate(doc),()=>{});
 expect((await get('obj')).plain).toEqual([]);s.paintFaces(box,[exactFaceName(box,1)],{finish:'metal'});expect((await get('obj')).plain).toEqual([]);
 s.paintFaces(box,[exactFaceName(box,1)],{color:'#ff0000'});expect((await get('obj')).plain).toEqual(['Painted']);
 // Without the kernel the bodies are written in their own colour, and that is said.
 const file=await get('3mf');expect(file.plain).toEqual(['Painted']);expect(triangles(model(file.bytes)).every(c=>c===undefined)).toBe(true);
 const {bodies,plain}=await withFaceColours(s.state.document,kernel.evaluate(s.state.document).bodies,undefined);expect(plain).toEqual(['Painted']);expect(export3MF(bodies)).toEqual(export3MF(kernel.evaluate(s.state.document).bodies));
 const abort=new AbortController();abort.abort();await expect(withFaceColours(s.state.document,bodies,{run:async()=>{throw new Error('stopped');}} as never,abort.signal)).rejects.toThrow('stopped');
});
