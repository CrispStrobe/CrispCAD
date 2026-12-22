// SPDX-License-Identifier: BSD-3-Clause
import {describe,expect,it} from 'vitest';
import {codeCompletions} from '../packages/editor/src/code-completions.js';
import {codeLanguageOfFile,codeStarter,convertCode,detectCodeLanguage,readProgram} from '../packages/editor/src/code-languages.js';

const scad='width = 20;\ndifference() {\n  cube([width, 10, 5]);\n  cylinder(h = 20, d = 4);\n}\n';
describe('languages of the code dialog',()=>{
 it('recognises every starter and none of them in plain words',()=>{
  for(const language of ['cadcode','scad','jscad','kcad'] as const)expect(detectCodeLanguage(codeStarter(language)),language).toBe(language);
  expect(detectCodeLanguage('a sentence about boxes')).toBeUndefined();expect(detectCodeLanguage('box(')).toBeUndefined();
 });
 it('goes by the file name first and tells the two kinds of .js apart',()=>{
  expect(codeLanguageOfFile('part.scad','')).toBe('scad');expect(codeLanguageOfFile('part.kcad.ts','')).toBe('kcad');expect(codeLanguageOfFile('part.js',codeStarter('kcad'))).toBe('kcad');expect(codeLanguageOfFile('part.js',codeStarter('jscad'))).toBe('jscad');
 });
 it('reads OpenSCAD with live parameters and drops values for names that are gone',()=>{
  const read=readProgram('scad',scad,{width:'30',gone:'1'});expect(read.program.parameters).toEqual({width:'30'});expect(String(read.defaults.width)).toBe('20');
 });
 it('converts where a converter exists and says so where none does',()=>{
  expect(convertCode('scad','cadcode',scad,{})!.text).toContain('subtract(');expect(convertCode('scad','cadcode',scad,{width:'30'})!.text).toMatch(/width[^;]*30;/);expect(convertCode('cadcode','scad','return box(1, 2, 3);',{})!.text).toMatch(/cube|polyhedron|linear_extrude/);expect(convertCode('cadcode','kcad','return box(1, 2, 3);',{})).toBeUndefined();
  expect(()=>convertCode('scad','cadcode','cube([1, 2',{})).toThrow();
 });
 it('completes functions, parameters and local names, and nothing inside a comment',()=>{
  const text='param width: mm = 4;\nlet wall = 2;\nreturn box(w',names=codeCompletions('cadcode',text,text.length,true)!.options.map(option=>option.name);
  expect(names).toContain('width');expect(names).toContain('wall');
  const call='return extr';expect(codeCompletions('cadcode',call,call.length,false)!.options.map(option=>option.name)).toContain('extrudeProfile');
  const comment='// extr';expect(codeCompletions('cadcode',comment,comment.length,false)?.options.length??0).toBe(0);
 });
});
