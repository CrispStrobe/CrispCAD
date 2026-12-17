// SPDX-License-Identifier: BSD-3-Clause
// FreeCAD documents (.FCStd): the clean-room reader (packages/geometry/src/freecad/) on files saved by
// FreeCAD 0.21.2, 1.0.2 and 26.3 (tests/fixtures/freecad/, made by make-fixtures.py; each with
// FreeCAD's own values in a .json beside it): objects, labels, colours, placements, parameters,
// PartDesign steps, sketch outlines, FreeCAD's edge numbering on stored shapes, and the refusals.
import {readFileSync} from 'node:fs';
import {zipSync,strToU8} from 'fflate';
import {describe,expect,it} from 'vitest';
import {setLocale} from '@brickwright/cad-core';
import {FREECAD_LIMITS_TABLET,FreecadError,planFreecadImport,readBrepTopology,readFreecadDocument,sketchLoops} from '@brickwright/cad-geometry';

const VERSIONS=['v0.21.2','v1.0.2','v26.3'] as const;
const fixture=(version:string,name:string)=>new Uint8Array(readFileSync(`tests/fixtures/freecad/${version}/${name}.FCStd`));
type Json={objects:{name:string;label:string;type:string;shape_color?:number[];shape?:{volume?:number;bbox:{min:number[];max:number[]}}}[];fillet_edges?:Record<string,{vertices:number[][];mid:number[]}>;chamfer_edges?:Record<string,{vertices:number[][];mid:number[]}>};
const expected=(version:string,name:string)=>JSON.parse(readFileSync(`tests/fixtures/freecad/${version}/${name}.json`,'utf8')) as Json;
const hex=(rgb:number[])=>'#'+rgb.map(c=>Math.round(c*255).toString(16).padStart(2,'0')).join('');

describe.each(VERSIONS)('FreeCAD %s files',version=>{
 it('reads Part objects with their labels and colours',()=>{
  const doc=readFreecadDocument(fixture(version,'part-primitives')),plan=planFreecadImport(doc),json=expected(version,'part-primitives');
  expect(doc.hasGui).toBe(true);
  expect(plan.bodies.map(b=>b.name)).toEqual(['Red block','Green pin','Blue ball','Turned block','Plate with hole']);
  for(const body of plan.bodies){
   const object=json.objects.find(o=>o.label===body.name)!;
   expect(body.color).toBe(hex(object.shape_color!));
   expect(body.steps).toBeUndefined();
  }
  // The boolean's inputs are hidden and consumed: part of the cut, not bodies of their own.
  expect(plan.leftOut).toEqual([]);
 });
 it('reads PartDesign steps, parameters and expressions',()=>{
  const plan=planFreecadImport(readFreecadDocument(fixture(version,'pd-pad-pocket')));
  expect(plan.parameters.map(p=>[p.name,p.value,p.unit])).toEqual([['length',40,'mm'],['height',10,'mm'],['depth',5,'mm']]);
  const [body]=plan.bodies;
  expect(body.name).toBe('Bracket');
  const steps=body.steps!;
  expect(steps.map(s=>s.kind)).toEqual(['pad','pocket']);
  const [pad,pocket]=steps;
  if(pad.kind!=='pad'||pocket.kind!=='pocket')throw new Error('kinds');
  expect(pad.length).toEqual({value:10,expression:'height'});
  expect(pocket.length).toEqual({value:5,expression:'depth'});
  if('problem' in pad.loops||'problem' in pocket.loops)throw new Error('loops');
  // A 40 × 30 outline with one corner rounded by an arc of radius 5.
  expect(pad.loops.loops).toHaveLength(1);
  const outline=pad.loops.loops[0];
  if(outline.kind!=='outline')throw new Error('outline');
  expect(outline.points).toHaveLength(5);
  expect(outline.bulges.filter(b=>b!==0).map(b=>Math.abs(b))).toEqual([expect.closeTo(Math.tan(Math.PI/8),9)]);
  // The pocket's sketch: a circle and a rectangle.
  expect(pocket.loops.loops.map(l=>l.kind).sort()).toEqual(['circle','outline']);
 });
 it('numbers edges as FreeCAD does (Edge1, Edge2 of the pad, Edge16 of the fillet)',()=>{
  const doc=readFreecadDocument(fixture(version,'pd-fillet-chamfer')),json=expected(version,'pd-fillet-chamfer');
  const steps=planFreecadImport(doc).bodies[0].steps!;
  for(const step of steps){
   if(step.kind!=='fillet'&&step.kind!=='chamfer')continue;
   const topology=readBrepTopology(doc.file(step.baseShape!)!),table=step.kind==='fillet'?json.fillet_edges!:json.chamfer_edges!;
   for(const name of step.edges){
    const edge=topology.edges[Number(name.slice(4))-1],want=table[name];
    for(const [got,ref] of [[edge.start,want.vertices[0]],[edge.end,want.vertices[1]],[edge.middle!,want.mid]])for(let i=0;i<3;i++)expect(got[i]).toBeCloseTo(ref[i],9);
   }
  }
 });
 it('places bodies in App::Part containers and keeps the body placement',()=>{
  const plan=planFreecadImport(readFreecadDocument(fixture(version,'multi-body')));
  expect(plan.bodies.map(b=>[b.name,b.groups.join('/')])).toEqual([['Base plate','Assembly'],['Post','Assembly'],['Loose washer','']]);
  const post=plan.bodies[1];
  expect(post.placement.position).toEqual([100,0,0]);
  expect(post.placement.rotation[2]).toBeCloseTo(Math.sin(Math.PI/12),12);
  expect(post.bodyPlacement.position).toEqual([10,10,4]);
 });
 it('lists the steps it will not replay',()=>{
  const steps=planFreecadImport(readFreecadDocument(fixture(version,'pd-mixed'))).bodies[0].steps!;
  expect(steps.map(s=>s.kind)).toEqual(['pad','pad','pocket','other','other','other']);
  expect(steps.slice(3).map(s=>s.object.type)).toEqual(['PartDesign::Revolution','PartDesign::PolarPattern','PartDesign::Hole']);
  const [plate,boss]=steps;
  if(plate.kind!=='pad'||boss.kind!=='pad')throw new Error('kinds');
  expect(plate.midplane).toBe(true);
  expect(/^(4|TwoLengths)$/.test(boss.type)).toBe(true);
 });
});

describe('the reader refuses',()=>{
 const zip=(files:Record<string,string>)=>zipSync(Object.fromEntries(Object.entries(files).map(([k,v])=>[k,strToU8(v)])));
 const refusal=(bytes:Uint8Array)=>{try{readFreecadDocument(bytes,FREECAD_LIMITS_TABLET);}catch(error){expect(error).toBeInstanceOf(FreecadError);return (error as Error).message;}throw new Error('not refused');};
 it('what is not a FreeCAD document',()=>{
  expect(refusal(new Uint8Array(0))).toBe('The FreeCAD file is empty.');
  expect(refusal(strToU8('hello'))).toBe('The .FCStd file is not a ZIP archive.');
  expect(refusal(zip({'a.txt':'x'}))).toBe('This is not a FreeCAD document: the archive has no Document.xml.');
  expect(refusal(zip({'Document.xml':'<Other/>'}))).toBe('This is not a FreeCAD document: Document.xml does not hold a Document.');
 });
 it('malformed XML and entity tricks',()=>{
  expect(refusal(zip({'Document.xml':'<Document><Objects>'}))).toMatch(/^Document.xml is not valid XML \(line 1\): the element Objects is not closed\.$/);
  expect(refusal(zip({'Document.xml':'<!DOCTYPE x [<!ENTITY a "aaaa">]><Document/>'}))).toMatch(/document type declarations are not accepted/);
  expect(refusal(zip({'Document.xml':'<Document a="&b;"/>'}))).toMatch(/the entity &b; is not defined/);
 });
 it('objects declared twice or data without a declaration',()=>{
  expect(refusal(zip({'Document.xml':'<Document><Objects><Object type="Part::Box" name="A"/><Object type="Part::Box" name="A"/></Objects></Document>'}))).toBe('The FreeCAD file is malformed: the object A is declared twice.');
  expect(refusal(zip({'Document.xml':'<Document><Objects/><ObjectData><Object name="B"/></ObjectData></Document>'}))).toBe('The FreeCAD file is malformed: data for an undeclared object B.');
 });
 it('in German',()=>{
  setLocale('de');
  try{expect(refusal(zip({'a.txt':'x'}))).toBe('Das ist kein FreeCAD-Dokument: Das Archiv enthält keine Document.xml.');expect(refusal(strToU8('hello'))).toBe('Die .FCStd-Datei ist kein ZIP-Archiv.');}
  finally{setLocale('en');}
 });
});

describe('sketch outlines',()=>{
 const sketch=(geometry:string)=>({name:'S',type:'Sketcher::SketchObject',label:'S',properties:new Map([['Geometry',{name:'Geometry',type:'Part::PropertyGeometryList',element:{name:'Property',attributes:{},text:'',children:[{name:'GeometryList',attributes:{},text:'',children:geometry.split('|').map(g=>{const [type,...rest]=g.split(' ');const attributes=Object.fromEntries(rest.map(kv=>kv.split('=')));return {name:'Geometry',attributes:{type},text:'',children:[{name:type==='Part::GeomLineSegment'?'LineSegment':'ArcOfCircle',attributes,text:'',children:[]}]};})}]}}]])});
 const line=(a:number[],b:number[])=>`Part::GeomLineSegment StartX=${a[0]} StartY=${a[1]} EndX=${b[0]} EndY=${b[1]}`;
 it('refuses outlines that do not close or branch',()=>{
  expect(sketchLoops(sketch([line([0,0],[1,0]),line([1,0],[1,1])].join('|')) as never)).toEqual({problem:'the sketch outline does not close'});
  expect(sketchLoops(sketch([line([0,0],[1,0]),line([1,0],[1,1]),line([1,1],[0,0]),line([1,0],[2,0])].join('|')) as never)).toEqual({problem:'the sketch outline branches (more than two sides meet at a point)'});
 });
 it('chains sides drawn in any direction',()=>{
  const result=sketchLoops(sketch([line([0,0],[2,0]),line([2,1],[2,0]),line([2,1],[0,1]),line([0,0],[0,1])].join('|')) as never);
  if('problem' in result)throw new Error(result.problem);
  expect(result.loops[0]).toEqual({kind:'outline',points:[[0,0],[2,0],[2,1],[0,1]],bulges:[0,0,0,0]});
 });
});

describe('App::Link, per-face colours and datum/side-face attachments',()=>{
 const materialList=(colors:number[])=>{
  const buf=new Uint8Array(4+colors.length*24),view=new DataView(buf.buffer);
  view.setUint32(0,colors.length,true);
  colors.forEach((c,i)=>{view.setUint32(4+i*24+4,c,true);});
  return buf;
 };
 const colorList=(colors:number[])=>{
  const buf=new Uint8Array(4+colors.length*4),view=new DataView(buf.buffer);
  view.setUint32(0,colors.length,true);
  colors.forEach((c,i)=>view.setUint32(4+i*4,c,true));
  return buf;
 };
 it('counts distinct per-face colours in ShapeAppearance (1.0+) and DiffuseColor (0.21)',()=>{
  const docXml=`<Document SchemaVersion="4" ProgramVersion="1.0"><Objects><Object type="Part::Box" name="A"/><Object type="Part::Box" name="B"/></Objects><ObjectData><Object name="A"><Properties><Property name="Shape" type="Part::PropertyPartShape"><Part file="a.brp"/></Property></Properties></Object><Object name="B"><Properties><Property name="Shape" type="Part::PropertyPartShape"><Part file="b.brp"/></Property></Properties></Object></ObjectData></Document>`;
  const guiXml=`<Document><ViewProviderData><ViewProvider name="A"><Properties><Property name="ShapeAppearance" type="App::PropertyMaterialList"><MaterialList file="ShapeAppearance"/></Property></Properties></ViewProvider><ViewProvider name="B"><Properties><Property name="DiffuseColor" type="App::PropertyColorList"><ColorList file="DiffuseColor"/></Property></Properties></ViewProvider></ViewProviderData></Document>`;
  const bytes=zipSync({'Document.xml':strToU8(docXml),'GuiDocument.xml':strToU8(guiXml),'a.brp':strToU8('x'),'b.brp':strToU8('x'),'ShapeAppearance':materialList([0xff0000ff,0x00ff00ff,0xff0000ff]),'DiffuseColor':colorList([0x112233ff,0x445566ff,0x778899ff,0x112233ff])});
  const doc=readFreecadDocument(bytes),plan=planFreecadImport(doc);
  expect(doc.views.get('A')).toMatchObject({color:'#ff0000',faceColorCount:2});
  expect(doc.views.get('B')).toMatchObject({color:'#112233',faceColorCount:3});
  expect(plan.bodies.map(b=>[b.name,b.color,b.faceColorCount])).toEqual([['A','#ff0000',2],['B','#112233',3]]);
 });
 it('plans local App::Link objects and reports external, array, scaled and missing links',()=>{
  const docXml=`<Document SchemaVersion="4" ProgramVersion="1.0"><Objects>
   <Object type="Part::Box" name="Box"/>
   <Object type="App::Link" name="GoodLink"/>
   <Object type="App::Link" name="ExtLink"/>
   <Object type="App::Link" name="ArrLink"/>
   <Object type="App::Link" name="ScaledLink"/>
   <Object type="App::Link" name="MissingLink"/>
  </Objects><ObjectData>
   <Object name="Box"><Properties><Property name="Label" type="App::PropertyString"><String value="Base"/></Property><Property name="Shape" type="Part::PropertyPartShape"><Part file="box.brp"/></Property></Properties></Object>
   <Object name="GoodLink"><Properties><Property name="Label" type="App::PropertyString"><String value="Copy"/></Property><Property name="LinkedObject" type="App::PropertyXLink"><XLink file="" name="Box"/></Property><Property name="Placement" type="App::PropertyPlacement"><PropertyPlacement Px="30" Py="0" Pz="0" Q0="0" Q1="0" Q2="0" Q3="1"/></Property><Property name="LinkTransform" type="App::PropertyBool"><Bool value="true"/></Property></Properties></Object>
   <Object name="ExtLink"><Properties><Property name="Label" type="App::PropertyString"><String value="External"/></Property><Property name="LinkedObject" type="App::PropertyXLink"><XLink file="other.FCStd" name="Box"/></Property></Properties></Object>
   <Object name="ArrLink"><Properties><Property name="Label" type="App::PropertyString"><String value="Array"/></Property><Property name="LinkedObject" type="App::PropertyXLink"><XLink file="" name="Box"/></Property><Property name="ElementCount" type="App::PropertyInteger"><Integer value="3"/></Property></Properties></Object>
   <Object name="ScaledLink"><Properties><Property name="Label" type="App::PropertyString"><String value="Scaled"/></Property><Property name="LinkedObject" type="App::PropertyXLink"><XLink file="" name="Box"/></Property><Property name="Scale" type="App::PropertyFloat"><Float value="2"/></Property></Properties></Object>
   <Object name="MissingLink"><Properties><Property name="Label" type="App::PropertyString"><String value="Broken"/></Property><Property name="LinkedObject" type="App::PropertyXLink"><XLink file="" name="NoSuch"/></Property></Properties></Object>
  </ObjectData></Document>`;
  const plan=planFreecadImport(readFreecadDocument(zipSync({'Document.xml':strToU8(docXml),'box.brp':strToU8('x')})));
  expect(plan.bodies.map(b=>b.name)).toEqual(['Base']);
  expect(plan.links).toHaveLength(1);
  expect(plan.links[0]).toMatchObject({name:'Copy',target:'Box',linkTransform:true,linkPlacement:{position:[30,0,0]}});
  expect(plan.leftOut).toEqual([
   {label:'External',type:'App::Link',reason:'links to objects in other files are not imported'},
   {label:'Array',type:'App::Link',reason:'link arrays are not imported yet'},
   {label:'Scaled',type:'App::Link',reason:'scaled links are not imported yet'},
   {label:'Broken',type:'App::Link',reason:'its linked object is missing'},
  ]);
 });
});
