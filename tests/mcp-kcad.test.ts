// SPDX-License-Identifier: BSD-3-Clause
// kernelCAD model scripts through the MCP host: cad_convert_code with inputFormat 'kcad' and cad_import_kcad.
import {afterEach,expect,it} from 'vitest';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCodeHost} from '../apps/mcp/host.mjs';
const cleanups:Array<()=>Promise<unknown>>=[];afterEach(async()=>{for(const cleanup of cleanups.splice(0).reverse())await cleanup();});

it('converts and imports a .kcad.ts model with its licence gate and provenance header',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'cad-mcp-kcad-')),path=join(folder,'project.bcad');cleanups.push(()=>rm(folder,{recursive:true,force:true}));
 const host=await createCodeHost({project:path});cleanups.push(()=>host.dispose());
 const source="meta({ name: 'crate', license: 'CC0-1.0' });\nconst size: number = param('size', 20, { min: 10, max: 40 });\nconst a = assembly('crate');\na.part('body', box(size, size, size).color('#aa5522'));\na.part('lid', box(size, size, 2).translate(0, 0, size) as Shape);\nreturn a.model();\n";
 const converted=await host.call('cad_convert_code',{inputFormat:'kcad',outputFormat:'cadcode',source});
 expect(converted.licence).toBe('CC0-1.0');expect(converted.parts.map((part:{name:string})=>part.name)).toEqual(['body','lid']);expect(converted.source).toContain('union(');
 await expect(host.call('cad_convert_code',{inputFormat:'kcad',outputFormat:'cadcode',source:source.replace('CC0-1.0','CC-BY-NC-4.0')})).rejects.toThrow(/non-commercial use only/);
 const revision=(await host.call('cad_get_model')).revision;
 const preview=await host.call('cad_import_kcad',{name:'crate.kcad.ts',source,parameters:{size:30},expectedRevision:revision,preview:true});
 expect(preview.committed).toBe(false);expect(preview.objectIds).toHaveLength(2);expect(preview.geometry.volumeMm3).toBeCloseTo(30*30*30+30*30*2,3);
 const imported=await host.call('cad_import_kcad',{name:'crate.kcad.ts',source,expectedRevision:revision});
 expect(imported.committed).toBe(true);expect(imported.licence).toBe('CC0-1.0');
 const body=await host.call('cad_get_code_object',{objectId:imported.objectIds[0]});
 expect(body.name).toBe('crate · body');expect(body.program.source).toContain(`crate.kcad.ts (SHA-256 ${imported.sha256}); content licence CC0-1.0`);
 expect((await host.call('cad_get_model')).objects.filter((o:{name:string})=>o.name.startsWith('crate · '))).toHaveLength(2);
},120000);
it('computes fillets and shells of a kernelCAD script on the exact kernel',async()=>{
 const host=await createCodeHost({});cleanups.push(()=>host.dispose());const revision=(await host.call('cad_get_model')).revision;
 const source="meta({ license: 'CC0-1.0' });\nreturn box(20, 10, 5).fillet(2, { parallel: 'z' }).shell(1, { face: 'top' });";
 const imported=await host.call('cad_import_kcad',{name:'tray.kcad.ts',source,expectedRevision:revision});
 expect(imported.committed).toBe(true);expect(imported.exactFeatures).toBe(2);expect(imported.objectIds).toHaveLength(1);
 const step=await host.call('cad_export_step',{});expect(Buffer.from(step.base64??'','base64').toString('utf8')||step.text||JSON.stringify(step)).toContain('ISO-10303-21');
},120000);
