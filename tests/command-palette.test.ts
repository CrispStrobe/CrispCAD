// SPDX-License-Identifier: BSD-3-Clause
import {expect,it} from 'vitest';
import {findPaletteCommands} from '../packages/editor/src/command-palette.js';

it('matches words across labels and aliases, preserving rank and ignoring accents and case',()=>{
 const entries=[
  {label:'Edit pattern',alias:'bolt circle'},
  {label:'Pattern body',alias:'circular bolt circle'},
  {label:'Pattern'},
  {label:'Fläche spiegeln',alias:'mirror surface'}
 ];
 const labels=(query:string)=>findPaletteCommands(entries,query).map(entry=>entry.label);
 expect(labels('pattern')).toEqual(['Pattern','Pattern body','Edit pattern']);
 expect(labels('CiRcLe edit')).toEqual(['Edit pattern']);
 expect(labels('flache MIRROR')).toEqual(['Fläche spiegeln']);
 expect(labels('circle missing')).toEqual([]);
 expect(labels('  ')).toEqual(entries.map(entry=>entry.label));
});

it('finds commands by their registry aliases without changing labels or order',async()=>{
 const {paletteCommands}=await import('../packages/editor/src/command-palette.js');
 const find=(query:string)=>findPaletteCommands(paletteCommands,query).map(entry=>entry.command);
 expect(paletteCommands.find(entry=>entry.command==='delete')).toMatchObject({label:'Delete',aliases:['erase','del']});
 expect(find('erase')).toEqual(['delete']);
 expect(find('del')[0]).toBe('delete');
 expect(find('dup')).toEqual(['duplicate']);
 expect(find('zoom')).toEqual(['fit']);
 expect(find('join')[0]).toBe('union');
 expect(find('sel')).toContain('select');
 // An alias that is the whole query ranks like a label prefix; aliases need a prefix match.
 expect(findPaletteCommands([{label:'Remove things',aliases:['rm']},{label:'Armchair'}],'rm').map(entry=>entry.label)).toEqual(['Remove things','Armchair']);
 expect(findPaletteCommands([{label:'Undo',aliases:['u']}],'ndo').map(entry=>entry.label)).toEqual(['Undo']);
 expect(findPaletteCommands([{label:'Fit',aliases:['zoom']}],'oom')).toEqual([]);
 expect(paletteCommands.map(entry=>entry.label).slice(0,3)).toEqual(['Find a shape','Model library','Sketch & extrude']);
});

it('finds our tools by the names other apps use, ranked first, in English and German (P22)',async()=>{
 const {paletteCommands,otherNameMatched}=await import('../packages/editor/src/command-palette.js');
 const first=(query:string)=>findPaletteCommands(paletteCommands,query)[0]?.command;
 const expected:Record<string,string>={
  'push/pull':'sketch','Push Pull':'sketch','press pull':'sketch','pad':'sketch','group':'union','pocket':'subtract','hole tool':'hole',
  'fillet':'round-edges','chamfer':'bevel-edges','shell':'hollow-body','draft':'tilt-faces','flange':'flange','array':'pattern','lathe':'revolve',
  'Drücken/Ziehen':'sketch','drucken ziehen':'sketch','Gruppieren':'union','Tasche':'subtract','Bohrung':'hole','Verrundung':'round-edges',
  'Fase':'bevel-edges','Wandstärke':'hollow-body','Formschräge':'tilt-faces','Lasche':'flange','Muster':'pattern',
 };
 for(const [query,command] of Object.entries(expected))expect(first(query),query).toBe(command);
 // The tools' own words still come first where they are the label.
 expect(first('round')).toBe('round-edges');expect(first('delete')).toBe('delete');expect(first('shaft')).toBe('revolve');
 // The palette says which name it found the tool by, and nothing when the label matched.
 const sketch=paletteCommands.find(entry=>entry.command==='sketch')!;
 expect(otherNameMatched(sketch,'push/pull')).toBe('push/pull');expect(otherNameMatched(sketch,'sketch')).toBeUndefined();
});

it('registers valid editor command IDs for direct-modeling, view, and printing tools',async()=>{
 const {paletteCommands,findPaletteCommands}=await import('../packages/editor/src/command-palette.js');
 const {editorMenu}=await import('../packages/editor/src/editor-menu.js');
 const valid=new Set<string>([...editorMenu.map(item=>item.command),'edit-mirror','edit-pattern','edit-split','edit-rib','import-freecad','import-step']);
 for(const entry of paletteCommands)expect(valid.has(entry.command),`palette command "${entry.command}" must exist in editor`).toBe(true);
 for(const expected of ['dome-faces','split-face','defeature-faces','offset-faces','move-faces','replace-face','section-analysis','workplane-face','arrange-bed','slice-print','open-in-slicer']){
  expect(paletteCommands.some(e=>e.command===expected),expected).toBe(true);
 }
 expect(findPaletteCommands(paletteCommands,'dome')[0]?.command).toBe('dome-faces');
 expect(findPaletteCommands(paletteCommands,'section analysis')[0]?.command).toBe('section-analysis');
 expect(findPaletteCommands(paletteCommands,'arrange')[0]?.command).toBe('arrange-bed');
});
