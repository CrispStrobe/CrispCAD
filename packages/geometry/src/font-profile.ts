// SPDX-License-Identifier: BSD-3-Clause
// Original decoder for bundled Apache-2.0 typeface outlines. No system font access.
import sans from './fonts/droid_sans_regular.typeface.json' with {type:'json'};
import serif from './fonts/droid_serif_regular.typeface.json' with {type:'json'};
import mono from './fonts/droid_sans_mono_regular.typeface.json' with {type:'json'};
import {GeometryResourceLimitError} from './limits.js';
import {t} from '@brickwright/cad-core';
import type {CodeProfile} from '@brickwright/cad-core';
type Point=[number,number];
interface Typeface{resolution:number;glyphs:Record<string,{ha:number;o?:string}>}
const fonts:Record<string,Typeface>={sans,serif,mono};
/** A detached copy for hosts that render the same bundled lettering. */
export const getBundledFontData=(font:'sans'|'serif'|'mono')=>structuredClone(fonts[font]);
/** A piece of a letter's outline from the end of the piece before: a line, or a Bézier curve of degree 2 or 3 with its inner control points. */
export interface TextOutlinePiece{to:Point;controls:Point[]}
/** One closed outline of a letter, with the points the mesh kernel draws it by. */
export interface TextOutline{start:Point;pieces:TextOutlinePiece[];points:Point[]}
/** The outlines of a text, letter by letter, placed as its alignment says. */
export function textProfileOutlines(p:Extract<CodeProfile,{kind:'text'}>):TextOutline[][]{
 const font=fonts[p.font],scale=p.size/font.resolution,glyphs:TextOutline[][]=[],all:Point[]=[];let offset=0;
 for(const character of [...p.text]){
  const glyph=font.glyphs[character];if(!glyph)throw new Error(t`The selected font has no glyph for “${character}”`);
  const outlines:TextOutline[]=[],tokens=glyph.o?.trim().split(/\s+/)??[];let cursor=0,points:Point[]=[],pieces:TextOutlinePiece[]=[],last:Point=[0,0];
  const coordinate=():Point=>[Number(tokens[cursor++])*scale+offset,Number(tokens[cursor++])*scale];
  const point=(v:Point)=>{points.push(v);last=v;};
  const close=()=>{
   const start=points[0];
   if(points.length>1&&Math.hypot(points[0][0]-points.at(-1)![0],points[0][1]-points.at(-1)![1])<1e-9)points.pop();
   if(points.length>=3){if(all.length+points.length>16384)throw new GeometryResourceLimitError(t('Evaluated profile exceeds 16384 vertices'));outlines.push({start,pieces,points});all.push(...points);}
   points=[];pieces=[];
  };
  while(cursor<tokens.length){
   const command=tokens[cursor++];
   if(command==='m'){close();point(coordinate());}
   else if(command==='l'){const to=coordinate();pieces.push({to,controls:[]});point(to);}
   else if(command==='q'||command==='b'){
    const end=coordinate(),c1=coordinate(),c2=command==='b'?coordinate():undefined,start=last;pieces.push({to:end,controls:c2?[c1,c2]:[c1]});
    for(let i=1;i<=p.curveSteps;i++){const u=i/p.curveSteps,v=1-u;point(command==='q'?[v*v*start[0]+2*v*u*c1[0]+u*u*end[0],v*v*start[1]+2*v*u*c1[1]+u*u*end[1]]:[v**3*start[0]+3*v*v*u*c1[0]+3*v*u*u*c2![0]+u**3*end[0],v**3*start[1]+3*v*v*u*c1[1]+3*v*u*u*c2![1]+u**3*end[1]]);}
   }else throw new Error(t('Unsupported bundled font outline'));
  }
  close();if(outlines.length)glyphs.push(outlines);offset+=glyph.ha*scale*p.spacing;
 }
 if(!all.length)return [];const min=[Math.min(...all.map(v=>v[0])),Math.min(...all.map(v=>v[1]))],max=[Math.max(...all.map(v=>v[0])),Math.max(...all.map(v=>v[1]))];
 const dx=p.halign==='center'?-(min[0]+max[0])/2:p.halign==='right'?-max[0]:-min[0],dy=p.valign==='top'?-max[1]:p.valign==='center'?-(min[1]+max[1])/2:p.valign==='bottom'?-min[1]:0;
 const put=([x,y]:Point):Point=>[x+dx,y+dy];
 return glyphs.map(outlines=>outlines.map(({start,pieces,points})=>({start:put(start),pieces:pieces.map(piece=>({to:put(piece.to),controls:piece.controls.map(put)})),points:points.map(put)})));
}
export const textProfileContours=(p:Extract<CodeProfile,{kind:'text'}>):Point[][][]=>textProfileOutlines(p).map(outlines=>outlines.map(outline=>outline.points));
/** What the straight sides of a text's curves lose in area, and how far they stand back from them (mm², mm). */
export function textOutlineLoss(p:Extract<CodeProfile,{kind:'text'}>):{area:number;sag:number}{
 let area=0,sag=0;const n=p.curveSteps;
 for(const {start,pieces} of textProfileOutlines(p).flat()){
  let from=start;
  for(const {to,controls} of pieces){
   const [c,d]=controls,bend=(a:Point,b:Point,e:Point)=>Math.hypot(a[0]-2*b[0]+e[0],a[1]-2*b[1]+e[1]);
   // Between a curve of degree 2 and its chord lies a third of |c × e|; n equal steps leave an n²th of that.
   if(c&&!d){area+=Math.abs((c[0]-from[0])*(to[1]-from[1])-(c[1]-from[1])*(to[0]-from[0]))/3/n**2;sag=Math.max(sag,bend(from,c,to)/4/n**2);}
   // Degree 3: no more than its second derivative allows, along the way of its control points.
   else if(c&&d){const off=.75*Math.max(bend(from,c,d),bend(c,d,to))/n**2;area+=off*(Math.hypot(c[0]-from[0],c[1]-from[1])+Math.hypot(d[0]-c[0],d[1]-c[1])+Math.hypot(to[0]-d[0],to[1]-d[1]));sag=Math.max(sag,off);}
   from=to;
  }
 }
 return {area,sag};
}
/** Letters 1 mm high for text in a drawn sketch, from the left end of the base line. */
export const sketchLetters=(text:string,font:'sans'|'serif'|'mono')=>textProfileOutlines({kind:'text',text,font,size:1,spacing:1,halign:'left',valign:'baseline',curveSteps:4});
