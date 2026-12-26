// SPDX-License-Identifier: BSD-3-Clause
import {it,expect} from 'vitest';
import {unzlibSync} from 'fflate';
import {BoxGeometry,Matrix4,TorusGeometry} from 'three';
import type {BufferGeometry} from 'three';
import {studio} from '../apps/cli/studio.mjs';

function part(id:string,color:string,shape:BufferGeometry){
 return {id,color,positions:shape.getAttribute('position').array,indices:shape.index!.array};
}
function scene(){
 const doc={id:'review',roots:['case','core'],nodes:{
  case:{kind:'box',finish:'satin'},core:{kind:'box',physics:{material:'steel'}},
 }};
 const geometry={bodies:[
  part('case','#1d52aa',new BoxGeometry(20,18,12)),
  part('core','#c93415',new BoxGeometry(10,8,6)),
 ]};
 return {doc,geometry};
}
// encodePNG produces one unfiltered RGBA image with a single IDAT chunk.
function sample(png:Uint8Array){
 const data=Buffer.from(png),size=data.readUInt32BE(16);
 expect(data.readUInt32BE(20)).toBe(size);
 const pixels=unzlibSync(data.subarray(41,41+data.readUInt32BE(33)));
 return (x:number,y:number)=>[...pixels.slice((size*4+1)*y+x*4+1,(size*4+1)*y+x*4+4)];
}
const frame={min:[-15,-15,-15],max:[15,15,15]};
const options={size:96,view:'top',frame};

it('shows the enclosed body through a selected housing and honours the body finish',async()=>{
 const {doc,geometry}=scene();
 const opaque=sample(await studio(doc,geometry,options));
 const glass=await studio(doc,geometry,{...options,transparent:['case']});
 const inside=sample(glass);
 expect(opaque(48,48)[2]).toBeGreaterThan(opaque(48,48)[0]);
 expect(inside(48,48)[0]).toBeGreaterThan(inside(48,48)[2]);
 doc.nodes.case.finish='glass';
 expect(await studio(doc,geometry,options)).toEqual(glass);
});

it('hatches an actual section and leaves the bore open',async()=>{
 const {doc}=scene();
 const ring=part('case','#1d52aa',new TorusGeometry(10,3,16,40));
 const image=sample(await studio(doc,{bodies:[ring]},{...options,section:0}));
 expect(image(48,48)[2]).toBeGreaterThan(210);
 const material=image(75,48);
 expect(material[0]).toBeGreaterThan(material[2]*2);
});

it('keeps the frame stable for motion, preserves geometry and rejects missing selections',async()=>{
 const {doc,geometry}=scene();
 const before=structuredClone(geometry);
 const selected={...options,objectIds:['core']};
 const first=await studio(doc,geometry,selected);
 const motion=new Map([['core',new Matrix4().makeTranslation(8,0,0)]]);
 const moved=sample(await studio(doc,geometry,{...selected,motion}));
 expect(sample(first)(48,48)[1]).toBeLessThan(150);
 expect(moved(48,48)[1]).toBeGreaterThan(200);
 expect(moved(70,48)[1]).toBeLessThan(150);
 expect(await studio(doc,geometry,selected)).toEqual(first);
 expect(geometry).toEqual(before);
 await expect(studio(doc,geometry,{objectIds:['missing']})).rejects.toThrow('missing');
 await expect(studio(doc,geometry,{size:8192})).rejects.toThrow('--size');
});

it('separates concentric bodies and changes the projection without editing the model',async()=>{
 const {doc,geometry}=scene(),before=structuredClone(doc);
 const base=await studio(doc,geometry,{size:96});
 expect(await studio(doc,geometry,{size:96,explode:1})).not.toEqual(base);
 expect(await studio(doc,geometry,{size:96,perspective:true})).not.toEqual(base);
 expect(doc).toEqual(before);
});
