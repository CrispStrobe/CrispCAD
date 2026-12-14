// SPDX-License-Identifier: BSD-3-Clause
// A tiny LDraw library written for the tests: made-up parts, no file of the LDraw.org library.
import {strToU8,zipSync} from 'fflate';

const header=(title:string,name:string,org:string,author:string,license='Licensed under CC BY 4.0 : see CAreadme.txt')=>
 [`0 ${title}`,`0 Name: ${name}`,`0 Author: ${author}`,`0 !LDRAW_ORG ${org} UPDATE 2026-01`,...(license?[`0 !LICENSE ${license}`]:[]),'','0 BFC CERTIFY CCW',''];
/** A box's faces (LDU, −Y up, outward, counter-clockwise), leaving out the named sides. */
function box(x0:number,x1:number,y0:number,y1:number,z0:number,z1:number,without:readonly string[]=[]){
 const sides:Record<string,number[][]>={
  top:[[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]],bottom:[[x0,y1,z0],[x0,y1,z1],[x1,y1,z1],[x1,y1,z0]],
  front:[[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],[x1,y0,z0]],back:[[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]],
  left:[[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]],right:[[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[x1,y0,z1]]};
 return Object.entries(sides).filter(([side])=>!without.includes(side)).map(([,c])=>`4 16 ${c.map(p=>p.join(' ')).join(' ')}`);
}
const SIDES=['top','bottom','front','back','left','right'];
const only=(...sides:string[])=>SIDES.filter(s=>!sides.includes(s));
const part=(name:string,title:string,faces:readonly string[])=>[...header(title,name,'Part','Part Maker [maker]'),...faces].join('\r\n');
/** Parts authored the ways real ones are (docs/LDRAW.md, "Closing parts"), without their hidden faces. */
export const gapParts=():Record<string,string>=>({
 // A rib over a block's edge, open where it lies on the block: its rim bends around the corner.
 'parts/9101.dat':part('9101.dat','Test Rib',[...box(-20,20,0,24,-10,10),
  '4 16 16 0 -5 16 -2 -5 16 -2 5 16 0 5','4 16 16 -2 -5 22 -2 -5 22 -2 5 16 -2 5','4 16 22 -2 -5 22 4 -5 22 4 5 22 -2 5','4 16 22 4 -5 20 4 -5 20 4 5 22 4 5',
  '4 16 20 0 -5 22 -2 -5 16 -2 -5 16 0 -5','4 16 20 4 -5 22 4 -5 22 -2 -5 20 0 -5','4 16 16 -2 5 22 -2 5 20 0 5 16 0 5','4 16 22 -2 5 22 4 5 20 4 5 20 0 5']),
 // Two blocks with a web between them that is only drawn as its two flat sides.
 'parts/9102.dat':part('9102.dat','Test Web',[...box(-20,-5,0,20,-10,10),...box(5,20,0,20,-10,10),...box(-5,5,5,15,-2,2,only('front','back'))]),
 // A square ring without the wall of its bore.
 'parts/9103.dat':part('9103.dat','Test Ring',[...box(-20,20,0,8,-20,20,['top','bottom']),...([[-20,20,-20,-10],[-20,20,10,20],[-20,-10,-10,10],[10,20,-10,10]] as const).flatMap(([a,b,c,d])=>box(a,b,0,8,c,d,only('top','bottom')))]),
 // Two blocks that touch along one edge.
 'parts/9104.dat':part('9104.dat','Test Touching',[...box(-20,0,0,20,-10,0),...box(0,20,0,20,0,10)]),
 // A block without its underside; two blocks that run into each other.
 'parts/9105.dat':part('9105.dat','Test Open Box',box(-10,10,0,20,-10,10,['bottom'])),
 'parts/9106.dat':part('9106.dat','Test Overlap',[...box(-20,5,0,20,-10,10),...box(-5,20,2,18,-8,8)]),
});
/** Files by library path. 9001: a 40 × 24 × 20 LDU block with a knob that has no underside, the
 * block's top split so it meets the sides in T-junctions. 9002: a block with a fin of no thickness
 * on one edge (does not close). 9003: an alias of two 9001. 9004: no licence line. */
export const libraryFiles=():Record<string,string>=>({
 'LDConfig.ldr':'0 LDraw.org Configuration File\r\n0 !COLOUR Main_Colour CODE 16 VALUE #FFFF80 EDGE #333333\r\n0 !COLOUR Red CODE 4 VALUE #C91A09 EDGE #333333\r\n0 !COLOUR Grey CODE 71 VALUE #969696 EDGE #333333\r\n',
 'p/knob.dat':[...header('Knob without underside','knob.dat','Primitive','Prim Maker [prim]'),...box(-6,6,-4,0,-6,6,['bottom'])].join('\r\n'),
 'parts/s/9001s01.dat':[...header('~Block without top','s\\9001s01.dat','Subpart','Part Maker [maker]','Licensed under CC BY 2.0 and CC BY 4.0 : see CAreadme.txt'),'0 !HISTORY 2026-01-02 [prim] Checked','',...box(-20,20,0,24,-10,10,['top'])].join('\r\n'),
 'parts/9001.dat':[...header('Test Block  1 x  2','9001.dat','Part','Part Maker [maker]'),'1 16 0 0 0 1 0 0 0 1 0 0 0 1 s\\9001s01.dat','1 16 0 0 0 1 0 0 0 1 0 0 0 1 knob.dat',
  ...box(-20,0,0,24,-10,10,['bottom','front','back','left','right']),...box(0,20,0,24,-10,10,['bottom','front','back','left','right'])].join('\r\n'),
 'parts/9002.dat':[...header('Test Shell','9002.dat','Part','Part Maker [maker]'),...box(-10,10,0,20,-10,10),'4 16 -10 0 -10 10 0 -10 10 -10 -10 -10 -10 -10'].join('\r\n'),
 'parts/9003.dat':[...header('Test Pair','9003.dat','Shortcut','Part Maker [maker]'),'1 16 -30 0 0 1 0 0 0 1 0 0 0 1 9001.dat','1 16 30 0 0 -1 0 0 0 1 0 0 0 1 9001.dat'].join('\r\n'),
 'parts/9004.dat':[...header('Test Unlicensed','9004.dat','Unofficial_Part','Someone',''),...box(-10,10,0,20,-10,10)].join('\r\n'),
});
/** The library as complete.zip holds it, under ldraw/. */
export const libraryZip=(files=libraryFiles())=>zipSync(Object.fromEntries(Object.entries(files).map(([path,text])=>[`ldraw/${path}`,strToU8(text)])));
/** Parts with licences of their own (made-up authors); 9201 is official, the rest unofficial or the user's. */
export const licensedParts=():Record<string,string>=>{
 const made=(name:string,org:string,license:string)=>[...header(`Test ${name}`,`${name}.dat`,org,'Maker Two [two]',license),...box(-10,10,0,20,-10,10)].join('\r\n');
 return {'parts/9201.dat':made('9201','Part','Licensed under CC BY 2.0 and CC BY 4.0 : see CAreadme.txt'),'parts/9202.dat':made('9202','Unofficial_Part','CC BY-NC 4.0'),'parts/9203.dat':made('9203','Unofficial_Part','Licensed under CC BY-ND 4.0'),
  'parts/9204.dat':made('9204','Part','Not redistributable : see NonCAreadme.txt'),'parts/9205.dat':made('9205','Unofficial_Part','Ask me first'),'parts/9206.dat':made('9206','Part','Redistributable under CCAL version 2.0 : see CAreadme.txt'),
  'parts/9207.dat':made('9207','Unofficial_Part','https://creativecommons.org/licenses/by-sa/4.0/'),'parts/9208.dat':made('9208','Part','Marked with CC0 1.0 : see CAreadme.txt')};
};
/** A model: a red block, a yellow (direct colour) one turned and beside it, and a box of its own. */
export const model=()=>['0 Test model','0 Name: model.ldr','0 BFC CERTIFY CCW','1 4 0 0 0 1 0 0 0 1 0 0 0 1 9001.dat','1 0x2FFCC00 0 -24 0 0 0 1 0 1 0 -1 0 0 9001.DAT',...box(50,70,0,24,-10,10).map(l=>l.replace('4 16','4 4'))].join('\r\n');
