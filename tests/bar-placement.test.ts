// SPDX-License-Identifier: BSD-3-Clause
import {describe,expect,it} from 'vitest';
import {placeBar} from '../packages/editor/dist/bar-placement.js';

const view={width:860,height:726},bar={width:396,height:58};
const toolbar={left:12,top:12,right:64,bottom:322},cube={left:716,top:10,right:848,bottom:150},controls={left:12,top:680,right:848,bottom:716};
const obstacles=[toolbar,cube,controls];
const clear=(at:ReturnType<typeof placeBar>,body:{left:number;top:number;right:number;bottom:number})=>{
 if(at.side==='docked')return;
 const box={left:at.left,top:at.top,right:at.left+bar.width,bottom:at.top+bar.height};
 for(const other of [body,...obstacles])expect(box.left<other.right&&other.left<box.right&&box.top<other.bottom&&other.top<box.bottom).toBe(false);
 expect(box.left).toBeGreaterThanOrEqual(0);expect(box.right).toBeLessThanOrEqual(view.width);expect(box.top).toBeGreaterThanOrEqual(0);expect(box.bottom).toBeLessThanOrEqual(view.height);
};
describe('placing the selection bar',()=>{
 it('sits above a small body, in its middle',()=>{
  const body={left:365,top:288,right:495,bottom:400},at=placeBar(view,bar,body,obstacles);
  expect(at).toMatchObject({side:'above',left:232,top:216});clear(at,body);
 });
 it('slides past the view cube and the toolbar',()=>{
  for(const body of [{left:600,top:110,right:700,bottom:300},{left:90,top:120,right:200,bottom:400}]){const at=placeBar(view,bar,body,obstacles);expect(at.side).toBe('above');clear(at,body);}
 });
 it('goes below a body at the top, and beside one that is tall',()=>{
  const high={left:300,top:20,right:500,bottom:300},tall={left:80,top:20,right:400,bottom:660};
  const below=placeBar(view,bar,high,obstacles),beside=placeBar(view,bar,tall,obstacles);
  expect(below.side).toBe('below');clear(below,high);expect(beside.side).toBe('right');clear(beside,tall);
 });
 it('docks when the body fills the view or reaches behind the eye',()=>{
  expect(placeBar(view,bar,{left:60,top:30,right:820,bottom:700},obstacles)).toEqual({side:'docked'});
  expect(placeBar(view,bar,undefined,obstacles)).toEqual({side:'docked'});
 });
 it('keeps its side while that side still works',()=>{
  const body={left:300,top:200,right:500,bottom:400};
  expect(placeBar(view,bar,body,obstacles).side).toBe('above');
  expect(placeBar(view,bar,body,obstacles,'below').side).toBe('below');
 });
});
