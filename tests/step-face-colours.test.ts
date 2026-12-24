// SPDX-License-Identifier: BSD-3-Clause
// Colours of single faces in STEP files (written, read, read into features) and from FreeCAD files.
import {readFileSync} from 'node:fs';
import {strFromU8,unzipSync,zipSync} from 'fflate';
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createDocument,faceLooks,runFreecadImport,runStepFeatureImport,runStepImport} from '@brickwright/cad-core';
import type {CadDocument,CadSession,ExactCommandHost,Vec3} from '@brickwright/cad-core';
import {createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {bodyAndFaceColours,readStepFaceColours,sameFaces,writeStepFaceColours} from '../packages/exact/src/step-colours.js';

let exact:ExactBackend;
beforeAll(async()=>{exact=await createExactBackend();},120_000);
const host:ExactCommandHost={run:async request=>runExactRequest(exact,request)};
const session=()=>createCadSession(createDocument('Colours'),{kernels:[exactKernelIdentity]});
const bytes=(text:string)=>new TextEncoder().encode(text);
const faces=(doc:CadDocument,id:string)=>exact.faces(doc,[id]).bodies[0].faces;
/** The face of a body that looks one way, the outermost of them. */
const facing=(doc:CadDocument,id:string,n:Vec3)=>faces(doc,id).filter(f=>f.surface==='plane'&&f.normal.every((v,i)=>Math.abs(v-n[i])<1e-6)).sort((a,b)=>b.point.reduce((s,v,i)=>s+v*n[i],0)-a.point.reduce((s,v,i)=>s+v*n[i],0))[0].name;
/** What is to be seen: per coloured face its surface, place and colour. */
const seen=(doc:CadDocument,id:string)=>{
 const looks=faceLooks(doc,id);
 return faces(doc,id).flatMap(f=>{const color=looks.get(f.name)?.color;return color?[`${f.surface} ${f.surface==='plane'?f.normal.map(v=>Math.round(v)||0).join():''} ${f.area.toFixed(3)} ${color}`]:[];}).sort();
};
const read=async(step:string,features=false):Promise<{s:CadSession;ids:string[];output:string}>=>{
 const s=session(),done=await(features?runStepFeatureImport:runStepImport)(s,host,{name:'part.step',bytes:bytes(step)});return {s,ids:done.ids,output:done.output};
};
/** A plate with a hole, its top red and the wall of the hole blue. */
const plate=()=>{
 const s=session(),block=s.add({kind:'box',size:[40,30,10]},{name:'Plate'}),pin=s.add({kind:'cylinder',radius:5,height:30,segments:64},{name:'Pin'});
 const id=s.combine('subtract',[block,pin]),wall=faces(s.state.document,id).find(f=>f.surface==='cylinder')!.name;
 s.paintFaces(id,[facing(s.state.document,id,[0,0,1])],{color:'#ff0000'});s.paintFaces(id,[wall],{color:'#0000ff'});return {s,id};
};

describe('the text of a STEP file',()=>{
 const file=(styles:string)=>`ISO-10303-21;\nDATA;\n#1=MANIFOLD_SOLID_BREP('a;b #9',#2);\n#2=CLOSED_SHELL('',(#3,#4));\n#3=ADVANCED_FACE('',(#20),#5,.T.);\n#4=ADVANCED_FACE('',(#21),#6,.T.);\n#5=PLANE('',#30);\n#6=CYLINDRICAL_SURFACE('',#30,2.);\n${styles}\nENDSEC;\nEND-ISO-10303-21;`;
 const rgb=(at:number,values:string)=>`#${at}=COLOUR_RGB('',${values});\n#${at+1}=FILL_AREA_STYLE_COLOUR('',#${at});\n#${at+2}=FILL_AREA_STYLE('',(#${at+1}));\n#${at+3}=SURFACE_STYLE_FILL_AREA(#${at+2});\n#${at+4}=SURFACE_SIDE_STYLE('',(#${at+3}));\n#${at+5}=SURFACE_STYLE_USAGE(.BOTH.,#${at+4});\n#${at+6}=PRESENTATION_STYLE_ASSIGNMENT((#${at+5}));\n`;
 const colours=(styles:string)=>readStepFaceColours(file(styles),[1])[0]?.colours;
 it('gives each face its colour, in the order of the shell',()=>{
  const got=readStepFaceColours(file(rgb(40,'1.,0.,0.')+"#50=STYLED_ITEM('it''s, (x)',(#46),#4);"),[1])[0]!;
  expect(got).toEqual({ids:[3,4],kinds:['plane','cylinder'],colours:[undefined,'#ff0000']});
 });
 it('knows named colours, overriding styles, exponents and the colour of a whole shell',()=>{
  expect(colours("#40=DRAUGHTING_PRE_DEFINED_COLOUR('green');\n#41=FILL_AREA_STYLE_COLOUR('',#40);\n#42=STYLED_ITEM('',(#41),#3);")).toEqual(['#00ff00',undefined]);
  expect(colours(rgb(40,'1.,0.,0.')+rgb(50,'2.E-1,0.,1.')+"#60=OVER_RIDING_STYLED_ITEM('',(#56),#3,#61);\n#61=STYLED_ITEM('',(#46),#3);\n#62=STYLED_ITEM('',(#46),#2);")).toEqual(['#3300ff','#ff0000']);
 });
 it('leaves the colours of lines and of the solid alone',()=>{
  expect(colours(rgb(40,'1.,0.,0.')+"#50=STYLED_ITEM('',(#46),#1);")).toBeUndefined();
  expect(colours("#40=COLOUR_RGB('',1.,0.,0.);\n#41=CURVE_STYLE('',#7,#8,#40);\n#42=PRESENTATION_STYLE_ASSIGNMENT((#41));\n#43=STYLED_ITEM('',(#42),#3);")).toBeUndefined();
  expect(colours('')).toBeUndefined();
 });
 it('says when the faces are not those of the solid',()=>{
  const listed={ids:[3,4],kinds:['plane',undefined]},face=(surface:string)=>({surface}) as never;
  expect(sameFaces([face('plane'),face('cone')],listed)).toBe(true);expect(sameFaces([face('cone'),face('plane')],listed)).toBe(false);expect(sameFaces([face('plane')],listed)).toBe(false);
  const step=file("#50=MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(#49),#14);");
  expect(writeStepFaceColours(step,[{faces:[face('plane')],pieces:1,colours:['#ff0000']}])).toEqual({step,lost:[0]});
  expect(writeStepFaceColours(step,[{faces:[],pieces:1}])).toEqual({step,lost:[]});
 });
 it('takes the colour of most of the surface for a body without one, and for one with too many colours',()=>{
  const face=(area:number)=>({area}) as never;
  expect(bodyAndFaceColours([face(5),face(1),face(3)],['#111111','#222222',undefined],null)).toEqual({color:'#111111',looks:[[1,'#222222']]});
  expect(bodyAndFaceColours([face(5),face(1)],['#111111',undefined],'#333333')).toEqual({color:'#333333',looks:[[0,'#111111']]});
  const many=Array.from({length:600},(_,i)=>face(i?1:.5)),got=bodyAndFaceColours(many,many.map((_,i)=>i?'#111111':undefined),'#333333');
  expect(got).toEqual({color:'#111111',looks:[[0,'#333333']]});
 });
});

describe('STEP files',()=>{
 it('writes the colours of faces and reads them back on the same faces',async()=>{
  const {s,id}=plate(),want=seen(s.state.document,id),{step,plain}=exact.exportStep(s.state.document,[id]);
  expect(plain).toBeUndefined();expect(want).toHaveLength(2);expect(step.match(/STYLED_ITEM\(/g)).toHaveLength(3);
  const back=await read(step),doc=back.s.state.document;expect(back.ids).toHaveLength(1);
  expect(doc.nodes[back.ids[0]].color).toBe(s.state.document.nodes[id].color);expect(seen(doc,back.ids[0])).toEqual(want);
  // And once more from the imported body.
  const again=await read(exact.exportStep(doc,back.ids).step);expect(seen(again.s.state.document,again.ids[0])).toEqual(want);
  back.s.undo();expect(back.s.state.document.roots).toEqual([]);
 },120_000);
 it('keeps them on features rebuilt from the file',async()=>{
  const {s,id}=plate(),back=await read(exact.exportStep(s.state.document,[id]).step,true),doc=back.s.state.document;
  expect(doc.nodes[back.ids[0]].kind).not.toBe('exact-body');expect(seen(doc,back.ids[0])).toEqual(seen(s.state.document,id));
 },120_000);
 it('keeps them apart for several bodies, for placed copies and for a body in two pieces',async()=>{
  const {s,id}=plate(),copy=s.addInstances(id,[{position:[100,0,0],rotation:[0,0,90]}])[0];
  const a=s.add({kind:'box',size:[5,5,5]},{name:'A',transform:{position:[0,60,0],rotation:[0,0,0],scale:[1,1,1]}}),b=s.add({kind:'box',size:[5,5,8]},{name:'B',transform:{position:[0,80,0],rotation:[0,0,0],scale:[1,1,1]}});
  const two=s.combine('union',[a,b]),plain=s.add({kind:'box',size:[4,4,4]},{name:'Plain',transform:{position:[0,-60,0],rotation:[0,0,0],scale:[1,1,1]}});
  s.paintFaces(two,[facing(s.state.document,two,[0,0,1])],{color:'#00ff00'});
  const check=async(ids:string[])=>{
   const doc=s.state.document,{step,plain:lost}=exact.exportStep(doc,ids);expect(lost).toBeUndefined();
   const back=await read(step),got=back.s.state.document;return {doc,got,ids:back.ids};
  };
  const linked=await check([id,copy,plain]);expect(linked.ids.map(k=>linked.got.nodes[k].kind).filter(kind=>kind==='instance')).toHaveLength(1);
  expect(linked.ids.map(k=>seen(linked.got,k))).toEqual([id,copy,plain].map(k=>seen(linked.doc,k)));
  // The copy has a face of its own colour: it is a part of its own in the file.
  s.paintFaces(copy,[facing(s.state.document,copy,[0,0,-1])],{color:'#ffff00'});
  const own=await check([id,copy]);expect(own.ids.map(k=>seen(own.got,k))).toEqual([id,copy].map(k=>seen(own.doc,k)));expect(seen(own.doc,copy)).toHaveLength(3);
  const pieces=await check([two]);expect(pieces.ids.flatMap(k=>seen(pieces.got,k))).toEqual(['plane 0,0,1 25.000 #00ff00']);
 },180_000);
 it('reads those of a real board, and the file stays as the kernel wrote it without any',async()=>{
  const board=readFileSync('library/sources/adafruit-electronics/4739 MPM3610 5V Buck.step'),s=session(),done=await runStepImport(s,host,{name:'board.step',bytes:board});
  const looks=done.ids.flatMap(id=>s.state.document.nodes[id].looks??[]);expect(looks.length).toBeGreaterThan(20);expect(done.output).not.toMatch(/could not be matched/);
  const painted=done.ids.find(id=>s.state.document.nodes[id].looks)!,back=await read(exact.exportStep(s.state.document,[painted]).step);
  expect(seen(back.s.state.document,back.ids[0])).toEqual(seen(s.state.document,painted));
  const bare=session(),box=bare.add({kind:'box',size:[1,2,3]});expect(exact.exportStep(bare.state.document,[box]).step.match(/STYLED_ITEM\(/g)).toHaveLength(1);
 },180_000);
});

describe('FreeCAD files',()=>{
 it.each(['v0.21.2','v1.0.2','v26.3'])('gives the wall of the hole its yellow (%s)',async version=>{
  const s=session();const done=await runFreecadImport(s,host,{name:'part-primitives.FCStd',bytes:new Uint8Array(readFileSync(`tests/fixtures/freecad/${version}/part-primitives.FCStd`))});
  const doc=s.state.document,painted=doc.roots.filter(id=>doc.nodes[id].looks);expect(painted).toHaveLength(1);
  expect(doc.nodes[painted[0]].color).toBe('#808080');const got=seen(doc,painted[0]);expect(got).toHaveLength(1);expect(got[0]).toMatch(/^cylinder .*#ffff00$/);
  expect(done.output).toContain('kept the FreeCAD colours of single faces (1).');
 },120_000);
 it.each([['pd-pad-pocket','Body'],['multi-body','Body']])('puts them on the faces of a body whose steps were replayed (%s)',async(file,name)=>{
  const files=unzipSync(new Uint8Array(readFileSync(`tests/fixtures/freecad/v1.0.2/${file}.FCStd`))),objects=strFromU8(files['Document.xml']);
  const shape=new RegExp(`<Object name="${name}"[\\s\\S]*?name="Shape"[\\s\\S]*?file="([^"]+)"`).exec(objects)![1];
  const {kernel}=exact as unknown as {kernel:{scope<T>(run:()=>T):T;importBrepBodies(data:Uint8Array):{bodies:{solid:never}[]};topology(solid:never):{faces:{surface:string;area:number}[]}}};
  const listed=kernel.scope(()=>kernel.topology(kernel.importBrepBodies(files[shape]).bodies[0].solid).faces.map(({surface,area})=>({surface,area})));
  const at=listed.reduce((best,face,i)=>face.area<listed[best].area?i:best,0),list=new Uint8Array(4+24*listed.length),view=new DataView(list.buffer);view.setUint32(0,listed.length,true);
  listed.forEach((_,i)=>view.setUint32(8+24*i,i===at?0xff0000ff:0x446688ff,true));
  const look=new RegExp(`<ViewProvider name="${name}"[\\s\\S]*?MaterialList file="([^"]+)"`).exec(strFromU8(files['GuiDocument.xml']))![1];files[look]=list;
  const s=session();await runFreecadImport(s,host,{name:'painted.FCStd',bytes:zipSync(files)});
  const doc=s.state.document,painted=doc.roots.filter(id=>doc.nodes[id].looks);expect(painted).toHaveLength(1);expect(doc.nodes[painted[0]]).toMatchObject({color:'#446688'});expect(doc.nodes[painted[0]].kind).not.toBe('exact-body');
  const got=seen(doc,painted[0]);expect(got).toHaveLength(1);expect(got[0]).toContain(listed[at].surface);expect(got[0]).toContain(`${listed[at].area.toFixed(3)} #ff0000`);
 },120_000);
});
