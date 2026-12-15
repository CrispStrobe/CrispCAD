// SPDX-License-Identifier: BSD-3-Clause
// examples/uno-r3-brick-case/drawing.txt: a part made only of CAD Script, dimensioned by commands alone
// (the MCP host that the CLI's `run` uses too). 670 faces, so this also guards that the sheet's exact
// data is computed once for the whole script.
import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
// @ts-expect-error: plain JavaScript module
import {createCodeHost} from '../apps/mcp/host.mjs';

it('draws the UNO R3 case base with the dimensions its source gives',async()=>{
 const host=await createCodeHost({outputLimitBytes:2**26}),read=(name:string)=>readFileSync(`examples/uno-r3-brick-case/${name}`,'utf8');
 try{
  const revision=async()=>(await host.call('cad_get_model')).revision;
  await host.call('cad_create_code_object',{source:read('base.cadcode'),name:'base',expectedRevision:await revision()});
  const {results}=await host.call('cad_run_commands',{commands:read('drawing.txt'),expectedRevision:await revision()});
  expect(results).toHaveLength(15);
  const shown=(await host.call('cad_drawing_sheet',{action:'show',sheet:'base-sheet'})).output as string;
  expect(shown.match(/ {2}Dimension \d+ ·/g)).toHaveLength(14);
  const svg=Buffer.from((await host.call('cad_drawing',{format:'svg',sheet:'base-sheet'})).base64,'base64').toString('utf8');
  const values=[...svg.matchAll(/>((?:Ø)?[\d.]+ mm)</g)].map(match=>match[1]).sort();
  // Overall 87.8 × 71.8 × 21; posts: pcb_x + 13.97 - 0.1 = 22.12 and so on, then the UNO hole pattern
  // (52.07, 27.94, 48.26); pin holes on the 8 mm stud grid, rows 15.4 - 5.8 apart, bore 5.1, recess 6.4.
  expect(values).toEqual(['87.8 mm','71.8 mm','21 mm','22.12 mm','52.07 mm','16.85 mm','27.94 mm','11.77 mm','48.26 mm','23.39 mm','8 mm','9.6 mm','Ø5.1 mm','Ø6.4 mm'].sort());
  // The anchors by MCP arguments: the four circles of the first post, nearest first.
  const near=(await host.call('cad_drawing_sheet',{action:'anchors',sheet:'base-sheet',body:'base',view:'top',anchorKind:'circle',near:[22.22,11.87],limit:3})).output as string;
  expect(near.split('\n').slice(1,4).map(line=>/circle Ø[\d.]+/.exec(line)![0])).toEqual(['circle Ø1.7','circle Ø5','circle Ø6.387']);
 }finally{await host.dispose();}
},400_000);
