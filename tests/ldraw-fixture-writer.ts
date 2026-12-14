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
/** A model: a red block, a yellow (direct colour) one turned and beside it, and a box of its own. */
export const model=()=>['0 Test model','0 Name: model.ldr','0 BFC CERTIFY CCW','1 4 0 0 0 1 0 0 0 1 0 0 0 1 9001.dat','1 0x2FFCC00 0 -24 0 0 0 1 0 1 0 -1 0 0 9001.DAT',...box(50,70,0,24,-10,10).map(l=>l.replace('4 16','4 4'))].join('\r\n');
