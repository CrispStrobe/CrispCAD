// SPDX-License-Identifier: BSD-3-Clause
// FreeCAD import (.FCStd) with the exact kernel, on files saved by FreeCAD 0.21.2, 1.0.2 and 26.3
// (tests/fixtures/freecad/, made by make-fixtures.py; FreeCAD's own volumes and boxes in the .json
// beside each): bodies with names, colours and placements; PartDesign steps replayed and checked
// against the stored shapes; parameters bound to the replayed features; the report; one Undo step;
// the registry command, MCP and the CLI.
import {execFile} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {strFromU8,strToU8,unzipSync,zipSync} from 'fflate';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,parseDocument,runFreecadImport,serializeDocument,setLocale,validateDocument} from '@brickwright/cad-core';
import type {CadDocument,ExactCommandHost,SolidNode} from '@brickwright/cad-core';
import {createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createCodeHost} from '../apps/mcp/host.mjs';

const VERSIONS=['v0.21.2','v1.0.2','v26.3'] as const;
const FIXTURES='tests/fixtures/freecad';
const fixture=(version:string,name:string)=>new Uint8Array(readFileSync(join(FIXTURES,version,`${name}.FCStd`)));
type Expected={objects:{name:string;label:string;type:string;shape_color?:number[];shape?:{volume?:number;bbox:{min:number[];max:number[]};world_bbox?:{min:number[];max:number[]}}}[]};
const expected=(version:string,name:string)=>JSON.parse(readFileSync(join(FIXTURES,version,`${name}.json`),'utf8')) as Expected;
const hex=(rgb:number[])=>'#'+rgb.map(c=>Math.round(c*255).toString(16).padStart(2,'0')).join('');
const rel=(a:number,b:number)=>Math.abs(a-b)/Math.max(Math.abs(b),1e-12);
const kernels=[exactKernelIdentity];

let exact:ExactBackend;
beforeAll(async()=>{exact=await createExactBackend();},120_000);
const host:ExactCommandHost={run:async request=>runExactRequest(exact,request)};

async function imported(version:string,name:string){
 const session=createCadSession(undefined,{kernels});
 const done=await runFreecadImport(session,host,{name:`${name}.FCStd`,bytes:fixture(version,name)});
 return {session,done,doc:session.state.document};
}
const measured=(doc:CadDocument)=>new Map(exact.measure(doc).bodies.map(b=>[b.name,b]));
const steps=(output:string)=>output.split('\n').filter(line=>line.startsWith('  ')&&line.includes(' › ')).map(line=>line.trim());
const roots=(doc:CadDocument)=>doc.roots.map(id=>doc.nodes[id]);

describe.each(VERSIONS)('FreeCAD %s',version=>{
 it('Part objects come in with their names, colours, places and FreeCAD\'s volumes, primitives as primitives',async()=>{
  const {session,doc,done}=await imported(version,'part-primitives'),json=expected(version,'part-primitives');
  // Boxes, cylinders and spheres become editable primitives, the cut a Boolean of them (they match FreeCAD's shapes).
  expect(roots(doc).map(n=>[n.name,n.kind])).toEqual([['Red block','box'],['Green pin','cylinder'],['Blue ball','sphere'],['Turned block','box'],['Plate with hole','boolean']]);
  expect(roots(doc)[4]).toMatchObject({operation:'subtract'});
  expect((roots(doc)[4] as Extract<SolidNode,{kind:'boolean'}>).inputs.map(id=>doc.nodes[id].kind)).toEqual(['box','cylinder']);
  expect(roots(doc)[0]).toMatchObject({size:[20,10,5],transform:{position:[10,5,2.5]}});
  expect(roots(doc)[3].transform.rotation[2]).toBeCloseTo(30,9);
  const bodies=measured(doc);
  for(const node of roots(doc)){
   const object=json.objects.find(o=>o.label===node.name)!;
   expect(node.color).toBe(hex(object.shape_color!));
   expect(rel(bodies.get(node.name)!.volume,object.shape!.volume!)).toBeLessThan(1e-6);
   if(node.name!=='Green pin'&&node.name!=='Blue ball')for(let i=0;i<3;i++){
    expect(bodies.get(node.name)!.bounds.min[i]).toBeCloseTo(object.shape!.bbox.min[i],5);
    expect(bodies.get(node.name)!.bounds.max[i]).toBeCloseTo(object.shape!.bbox.max[i],5);
   }
  }
  expect(done.output).toMatch(/^Read part-primitives\.FCStd \(FreeCAD .+\): 5 bodies, 0 parameters\./);
  // One Undo step takes the whole import back.
  session.undo();expect(session.state.document.roots).toEqual([]);
  session.dispose();
 },300_000);

 it('replays pad, fillet and chamfer, each matching the stored shape, on the edges FreeCAD named',async()=>{
  const {session,doc,done}=await imported(version,'pd-fillet-chamfer'),json=expected(version,'pd-fillet-chamfer');
  expect(steps(done.output)).toEqual([expect.stringMatching(/^Rounded block › Pad: replayed/),expect.stringMatching(/^Rounded block › Fillet: replayed/),expect.stringMatching(/^Rounded block › Chamfer: replayed/)]);
  const [root]=roots(doc);
  expect(root).toMatchObject({name:'Rounded block',kind:'exact-feature',operation:'chamfer',size:1,color:'#cc4d4d'});
  const fillet=doc.nodes[(root as Extract<SolidNode,{kind:'exact-feature'}>).source];
  expect(fillet).toMatchObject({kind:'exact-feature',operation:'fillet',size:2,edges:{references:[expect.anything(),expect.anything()]}});
  expect(doc.nodes[(fillet as Extract<SolidNode,{kind:'exact-feature'}>).source]).toMatchObject({kind:'extrusion',distance:15});
  const body=json.objects.find(o=>o.type==='PartDesign::Body')!;
  expect(rel(measured(doc).get('Rounded block')!.volume,body.shape!.volume!)).toBeLessThan(1e-9);
  // Saved and loaded unchanged.
  expect(validateDocument(parseDocument(serializeDocument(doc))).nodes[root.id]).toEqual(doc.nodes[root.id]);
  session.dispose();
 },300_000);

 it('keeps spreadsheet aliases as parameters, bound to the pad and pocket, and the edit follows them',async()=>{
  const {session,doc,done}=await imported(version,'pd-pad-pocket'),json=expected(version,'pd-pad-pocket');
  expect(doc.parametric?.parameters).toMatchObject({length:{expression:'40 mm',unit:'mm'},height:{expression:'10 mm',unit:'mm'},depth:{expression:'5 mm',unit:'mm'}});
  const extrusions=Object.values(doc.nodes).filter(n=>n.kind==='extrusion');
  expect(extrusions.map(n=>(n as Extract<SolidNode,{kind:'extrusion'}>).distance).sort()).toEqual(['depth','depth','height']);
  expect(steps(done.output)).toEqual([expect.stringMatching(/Pad: replayed/),expect.stringMatching(/Pocket: replayed/)]);
  const body=json.objects.find(o=>o.type==='PartDesign::Body')!;
  const before=measured(doc).get('Bracket')!.volume;
  expect(rel(before,body.shape!.volume!)).toBeLessThan(1e-9);
  // The pocket's sketch lies on the pad's top face: it follows the height, as in FreeCAD.
  const pocketTool=extrusions.find(n=>(n as Extract<SolidNode,{kind:'extrusion'}>).distance==='depth')!;
  expect(doc.parametric!.bindings.filter(b=>b.nodeId===pocketTool.id).map(b=>b.expression).join(' ')).toContain('height');
  // Height 12 instead of 10: the bracket grows by its outline's area × 2, and is 12 high.
  const top=measured(doc).get('Bracket')!.bounds.max[2];expect(top).toBeCloseTo(10,9);
  session.setParametric({...doc.parametric!,parameters:{...doc.parametric!.parameters,height:{expression:'12 mm',unit:'mm'}}});
  const pad=json.objects.find(o=>o.label==='Pad')!.shape!.volume!;
  const after=measured(session.state.document).get('Bracket')!;
  expect(after.volume).toBeCloseTo(before+pad/10*2,6);
  expect(after.bounds.max[2]).toBeCloseTo(12,9);
  // The pocket still opens at the top: its tools now start 5 below the new top (z 7 to 12).
  for(const n of Object.values(session.state.document.nodes))if(n.kind==='extrusion'&&n.distance==='depth')expect(n.transform.position[2]).toBeCloseTo(7,9);
  session.dispose();
 },300_000);

 it('replays what it can and names every step it took from FreeCAD instead',async()=>{
  const {session,doc,done}=await imported(version,'pd-mixed'),json=expected(version,'pd-mixed');
  const lines=steps(done.output);
  expect(lines).toHaveLength(6);
  expect(lines.slice(0,3).every(line=>/: replayed/.test(line))).toBe(true);
  expect(lines[3]).toMatch(/Turned knob: FreeCAD's tool shape .*does not replay Revolution/);
  expect(lines[4]).toMatch(/Pocket pattern: the change FreeCAD made in this step.*does not replay PolarPattern/);
  expect(lines[5]).toMatch(/M3 hole: FreeCAD's tool shape .*does not replay Hole/);
  const body=json.objects.find(o=>o.type==='PartDesign::Body')!;
  expect(rel(measured(doc).get('Mixed part')!.volume,body.shape!.volume!)).toBeLessThan(1e-9);
  session.dispose();
 },300_000);

 it('places bodies in App::Part containers as groups, with the body placement',async()=>{
  const {session,doc}=await imported(version,'multi-body'),json=expected(version,'multi-body');
  expect(roots(doc).map(n=>n.name)).toEqual(['Base plate','Post','Loose washer']);
  expect(doc.assembly?.groups).toEqual([expect.objectContaining({name:'Assembly',members:[doc.roots[0],doc.roots[1]]})]);
  const bodies=measured(doc);
  for(const name of ['Base plate','Post','Loose washer']){
   const object=json.objects.find(o=>o.label===name)!;
   expect(rel(bodies.get(name)!.volume,object.shape!.volume!)).toBeLessThan(1e-6);
  }
  // The base plate (a box) turned 30° about Z and moved to x = 100 by its App::Part.
  const plate=json.objects.find(o=>o.label==='Base plate')!.shape!.world_bbox!;
  for(let i=0;i<3;i++){expect(bodies.get('Base plate')!.bounds.min[i]).toBeCloseTo(plate.min[i],5);expect(bodies.get('Base plate')!.bounds.max[i]).toBeCloseTo(plate.max[i],5);}
  // The post: a cylinder r 3 × 20 turned 90° about X at (10, 10, 4) in the body, then by the part.
  const post=bodies.get('Post')!;
  expect(post.bounds.min[2]).toBeCloseTo(1,6);expect(post.bounds.max[2]).toBeCloseTo(7,6);
  session.dispose();
 },300_000);
});

describe('report, refusals and German',()=>{
 it('says what it read in German',async()=>{
  setLocale('de');
  try{
   const {done,session}=await imported('v1.0.2','pd-mixed');
   expect(done.output).toMatch(/^pd-mixed.FCStd gelesen \(FreeCAD 1.0/);
   expect(done.output).toContain('Mixed part › Midplane plate: nachgebaut');
   session.dispose();
  }finally{setLocale('en');}
 },300_000);
 it('refuses what is not a FreeCAD file, importing nothing',async()=>{
  const session=createCadSession(undefined,{kernels});
  await expect(runFreecadImport(session,host,{name:'x.FCStd',bytes:new TextEncoder().encode('hello')})).rejects.toThrow('The .FCStd file is not a ZIP archive.');
  await expect(runFreecadImport(session,host,{name:'x.step',bytes:fixture('v1.0.2','multi-body')})).rejects.toThrow('Import FreeCAD file accepts .FCStd files.');
  expect(session.state.document.roots).toEqual([]);
  session.dispose();
 },120_000);
});

describe('commands: registry, MCP and CLI',()=>{
 let dir:string;
 beforeAll(()=>{dir=mkdtempSync(join(tmpdir(),'crispcad-freecad-import-'));});
 afterAll(()=>rmSync(dir,{recursive:true,force:true}));
 it('runs import freecad <file> where the host reads files',async()=>{
  const session=createCadSession(undefined,{kernels});
  const files=createCommandRunner(session,{exact:host,readFile:async path=>({name:path,bytes:fixture('v1.0.2',path.replace(/\.FCStd$/,''))})});
  const result=await files.runAsync('import freecad pd-fillet-chamfer.FCStd');
  expect(result).toMatchObject({command:'import',invocation:'import freecad pd-fillet-chamfer.FCStd',edited:true});
  await expect(createCommandRunner(session,{exact:host}).runAsync('import freecad x.FCStd')).rejects.toThrow(/import freecad needs a host that can read files/);
  await expect(files.runAsync('import freecad')).rejects.toThrow(/Usage: import freecad <file>/);
  session.dispose();
 },300_000);
 it('imports over MCP (cad_import_freecad) as one saved step, and the CLI import verb',async()=>{
  const project=join(dir,'mcp.bcad'),mcp=await createCodeHost({project});
  try{
   const {revision}=await mcp.call('cad_get_model');
   const base64=Buffer.from(fixture('v1.0.2','pd-pad-pocket')).toString('base64');
   const preview=await mcp.call('cad_import_freecad',{name:'pd-pad-pocket.FCStd',base64,expectedRevision:revision,preview:true});
   expect(preview.committed).toBe(false);
   expect(preview.output).toContain('Bracket › Pocket: replayed');
   const done=await mcp.call('cad_import_freecad',{name:'pd-pad-pocket.FCStd',base64,expectedRevision:revision});
   expect(done).toMatchObject({committed:true});
   expect((await mcp.call('cad_get_model')).revision).toBe(done.revision);
  }finally{await mcp.dispose();}
  const cli=join(dir,'cli.bcad');
  const {stdout}=await promisify(execFile)(process.execPath,['apps/cli/crispcad.mjs','import',cli,join(FIXTURES,'v26.3','part-primitives.FCStd')],{timeout:240_000});
  expect(JSON.parse(stdout)).toMatchObject({committed:true});
 },600_000);
});

describe('App::Link, per-face colours and datum/side-face attachments',()=>{
 function patchFcstd(version:string,name:string,edit:(files:Record<string,Uint8Array>)=>void):Uint8Array{
  const files=unzipSync(fixture(version,name));
  edit(files);
  return zipSync(files);
 }
 it('imports App::Link as linked instances with exact placements and reports external links',async()=>{
  const bytes=patchFcstd('v1.0.2','part-primitives',files=>{
   let xml=strFromU8(files['Document.xml']);
   xml=xml.replace('</Objects>',`<Object type="App::Link" name="LinkA"/><Object type="App::Link" name="LinkB"/><Object type="App::Link" name="ExtLink"/></Objects>`);
   xml=xml.replace('</ObjectData>',`
    <Object name="LinkA"><Properties>
     <Property name="Label" type="App::PropertyString"><String value="Block copy"/></Property>
     <Property name="LinkedObject" type="App::PropertyXLink"><XLink file="" name="Box"/></Property>
     <Property name="Placement" type="App::PropertyPlacement"><PropertyPlacement Px="50" Py="0" Pz="0" Q0="0" Q1="0" Q2="0" Q3="1"/></Property>
     <Property name="LinkTransform" type="App::PropertyBool"><Bool value="false"/></Property>
    </Properties></Object>
    <Object name="LinkB"><Properties>
     <Property name="Label" type="App::PropertyString"><String value="Turned copy"/></Property>
     <Property name="LinkedObject" type="App::PropertyXLink"><XLink file="" name="Box001"/></Property>
     <Property name="Placement" type="App::PropertyPlacement"><PropertyPlacement Px="0" Py="40" Pz="0" Q0="0" Q1="0" Q2="0" Q3="1"/></Property>
     <Property name="LinkTransform" type="App::PropertyBool"><Bool value="true"/></Property>
    </Properties></Object>
    <Object name="ExtLink"><Properties>
     <Property name="Label" type="App::PropertyString"><String value="External copy"/></Property>
     <Property name="LinkedObject" type="App::PropertyXLink"><XLink file="other.FCStd" name="Box"/></Property>
    </Properties></Object>
   </ObjectData>`);
   files['Document.xml']=strToU8(xml);
  });
  const session=createCadSession(undefined,{kernels});
  const done=await runFreecadImport(session,host,{name:'links.FCStd',bytes});
  const doc=session.state.document;
  const linkA=roots(doc).find(n=>n.name==='Block copy')!,linkB=roots(doc).find(n=>n.name==='Turned copy')!;
  const redBlock=roots(doc).find(n=>n.name==='Red block')!,turnedBlock=roots(doc).find(n=>n.name==='Turned block')!;
  expect(linkA).toMatchObject({kind:'instance',source:redBlock.id,color:redBlock.color});
  expect(linkB).toMatchObject({kind:'instance',source:turnedBlock.id,color:turnedBlock.color});
  const bodies=measured(doc);
  expect(bodies.get('Block copy')!.volume).toBeCloseTo(bodies.get('Red block')!.volume,6);
  expect(bodies.get('Block copy')!.bounds.min).toEqual([expect.closeTo(50,5),expect.closeTo(0,5),expect.closeTo(0,5)]);
  expect(bodies.get('Block copy')!.bounds.max).toEqual([expect.closeTo(70,5),expect.closeTo(10,5),expect.closeTo(5,5)]);
  // LinkB has LinkTransform=true: preserves Turned block's 30° rotation and shifts it by +40 in Y.
  expect(bodies.get('Turned copy')!.volume).toBeCloseTo(bodies.get('Turned block')!.volume,6);
  expect(bodies.get('Turned copy')!.bounds.min[1]).toBeCloseTo(bodies.get('Turned block')!.bounds.min[1]+40,5);
  expect(bodies.get('Turned copy')!.bounds.max[1]).toBeCloseTo(bodies.get('Turned block')!.bounds.max[1]+40,5);
  expect(done.output).toContain('Not imported: External copy (links to objects in other files are not imported).');
  expect(validateDocument(parseDocument(serializeDocument(doc))).roots).toHaveLength(7);
  session.dispose();
 },300_000);

 it('names a body whose list of face colours does not fit its faces, and keeps the first colour',async()=>{
  const bytes=patchFcstd('v1.0.2','part-primitives',files=>{
   const gui=strFromU8(files['GuiDocument.xml']);
   const m=/ViewProvider name="Box"[\s\S]*?MaterialList file="([^"]+)"/.exec(gui);
   if(!m)throw new Error('no ShapeAppearance file for Box');
   const buf=new Uint8Array(4+2*24),view=new DataView(buf.buffer);
   view.setUint32(0,2,true);
   view.setUint32(4+4,0xcc3322ff,true);
   view.setUint32(4+24+4,0x22cc33ff,true);
   files[m[1]]=buf;
  });
  const session=createCadSession(undefined,{kernels});
  const done=await runFreecadImport(session,host,{name:'face-colors.FCStd',bytes});
  expect(done.output).toContain('Red block: has 2 face colours that could not be matched to its faces; it has one colour (the first is used).');
  expect(roots(session.state.document).find(n=>n.name==='Red block')!.color).toBe('#cc3322');
  session.dispose();
 },300_000);

 it('follows parametric PartDesign::Plane datum offsets and reports fixed datum attachments by name',async()=>{
  const makeDatum=(parametric:boolean)=>patchFcstd('v1.0.2','pd-pad-pocket',files=>{
   let xml=strFromU8(files['Document.xml']);
   xml=xml.replace('</Objects>','<Object type="PartDesign::Plane" name="DatumPlane"/></Objects>');
   const expr=parametric?`<Property name="ExpressionEngine" type="App::PropertyExpressionEngine"><ExpressionEngine count="1"><Expression path="AttachmentOffset.Base.z" expression="Spreadsheet.height"/></ExpressionEngine></Property>`:'';
   xml=xml.replace('</ObjectData>',`<Object name="DatumPlane"><Properties><Property name="Label" type="App::PropertyString"><String value="Top datum"/></Property><Property name="AttachmentSupport" type="App::PropertyLinkSubList"><LinkSubList count="1"><Link obj="XY_Plane" sub=""/></LinkSubList></Property><Property name="AttachmentOffset" type="App::PropertyPlacement"><PropertyPlacement Px="0" Py="0" Pz="10" Q0="0" Q1="0" Q2="0" Q3="1"/></Property>${expr}</Properties></Object></ObjectData>`);
   // Re-point Sketch001's AttachmentSupport from Pad to DatumPlane.
   xml=xml.replace('<Link obj="Pad" sub="Face7"','<Link obj="DatumPlane" sub=""');
   if(!xml.includes('obj="DatumPlane"'))throw new Error('failed to re-point Sketch001 to DatumPlane');
   files['Document.xml']=strToU8(xml);
  });
  // Parametric datum plane: changing height from 10 to 12 moves the pocket from z=5..10 to z=7..12.
  const s1=createCadSession(undefined,{kernels});
  const d1=await runFreecadImport(s1,host,{name:'datum-param.FCStd',bytes:makeDatum(true)});
  expect(d1.output).toContain('Bracket › Pocket: replayed');
  expect(d1.output).not.toContain('stays where FreeCAD placed it');
  s1.setParametric({...s1.state.document.parametric!,parameters:{...s1.state.document.parametric!.parameters,height:{expression:'12 mm',unit:'mm'}}});
  for(const n of Object.values(s1.state.document.nodes))if(n.kind==='extrusion'&&n.distance==='depth')expect(n.transform.position[2]).toBeCloseTo(7,9);
  s1.dispose();
  // Fixed datum plane (no expression): replays and reports by name that it stays where FreeCAD placed it.
  const s2=createCadSession(undefined,{kernels});
  const d2=await runFreecadImport(s2,host,{name:'datum-fixed.FCStd',bytes:makeDatum(false)});
  expect(d2.output).toContain('Bracket › Pocket: replayed');
  expect(d2.output).toContain('Bracket › Pocket: its sketch is attached to Top datum and stays where FreeCAD placed it.');
  s2.dispose();
 },300_000);

 it('imports App::Link arrays (PlacementList, ElementList, VisibilityList) and refuses scaled arrays (P65)',async()=>{
  const bytes=patchFcstd('v1.0.2','part-primitives',files=>{
   let xml=strFromU8(files['Document.xml']);
   xml=xml.replace('</Objects>',`<Object type="App::Link" name="ArrPlac"/><Object type="App::LinkElement" name="El1"/><Object type="App::LinkElement" name="El2"/><Object type="App::Link" name="ArrElem"/><Object type="App::Link" name="ArrScaled"/></Objects>`);
   xml=xml.replace('</ObjectData>',`
    <Object name="ArrPlac"><Properties>
     <Property name="Label" type="App::PropertyString"><String value="Bolt row"/></Property>
     <Property name="LinkedObject" type="App::PropertyXLink"><XLink file="" name="Box"/></Property>
     <Property name="ElementCount" type="App::PropertyInteger"><Integer value="3"/></Property>
     <Property name="Placement" type="App::PropertyPlacement"><PropertyPlacement Px="0" Py="50" Pz="0" Q0="0" Q1="0" Q2="0" Q3="1"/></Property>
     <Property name="PlacementList" type="App::PropertyPlacementList"><PlacementList count="3">
      <Placement Px="0" Py="0" Pz="0" Q0="0" Q1="0" Q2="0" Q3="1"/>
      <Placement Px="30" Py="0" Pz="0" Q0="0" Q1="0" Q2="0" Q3="1"/>
      <Placement Px="60" Py="0" Pz="0" Q0="0" Q1="0" Q2="0" Q3="1"/>
     </PlacementList></Property>
     <Property name="VisibilityList" type="App::PropertyBoolList"><BoolList value="101"/></Property>
    </Properties></Object>
    <Object name="El1"><Properties>
     <Property name="Label" type="App::PropertyString"><String value="Left peg"/></Property>
     <Property name="Placement" type="App::PropertyPlacement"><PropertyPlacement Px="100" Py="0" Pz="0" Q0="0" Q1="0" Q2="0" Q3="1"/></Property>
    </Properties></Object>
    <Object name="El2"><Properties>
     <Property name="Label" type="App::PropertyString"><String value="Right peg"/></Property>
     <Property name="Placement" type="App::PropertyPlacement"><PropertyPlacement Px="140" Py="0" Pz="0" Q0="0" Q1="0" Q2="0" Q3="1"/></Property>
    </Properties></Object>
    <Object name="ArrElem"><Properties>
     <Property name="Label" type="App::PropertyString"><String value="Peg pair"/></Property>
     <Property name="LinkedObject" type="App::PropertyXLink"><XLink file="" name="Box"/></Property>
     <Property name="ElementCount" type="App::PropertyInteger"><Integer value="2"/></Property>
     <Property name="ElementList" type="App::PropertyLinkList"><LinkList count="2"><Link value="El1"/><Link value="El2"/></LinkList></Property>
    </Properties></Object>
    <Object name="ArrScaled"><Properties>
     <Property name="Label" type="App::PropertyString"><String value="Big row"/></Property>
     <Property name="LinkedObject" type="App::PropertyXLink"><XLink file="" name="Box"/></Property>
     <Property name="ElementCount" type="App::PropertyInteger"><Integer value="2"/></Property>
     <Property name="Scale" type="App::PropertyFloat"><Float value="2"/></Property>
    </Properties></Object>
   </ObjectData>`);
   files['Document.xml']=strToU8(xml);
  });
  const session=createCadSession(undefined,{kernels});
  const done=await runFreecadImport(session,host,{name:'link-arrays.FCStd',bytes});
  const doc=session.state.document;
  const redBlock=roots(doc).find(n=>n.name==='Red block')!;
  const row1=roots(doc).find(n=>n.name==='Bolt row 1')!,row2=roots(doc).find(n=>n.name==='Bolt row 2')!,row3=roots(doc).find(n=>n.name==='Bolt row 3')!;
  const leftPeg=roots(doc).find(n=>n.name==='Left peg')!,rightPeg=roots(doc).find(n=>n.name==='Right peg')!;
  for(const n of [row1,row2,row3,leftPeg,rightPeg])expect(n).toMatchObject({kind:'instance',source:redBlock.id});
  expect(doc.assembly?.suppressed).toContain(row2.id);
  expect(doc.assembly?.suppressed??[]).not.toContain(row1.id);
  expect(doc.assembly?.groups?.some(g=>g.name==='Bolt row'&&g.members.length===3)).toBe(true);
  expect(doc.assembly?.groups?.some(g=>g.name==='Peg pair'&&g.members.length===2)).toBe(true);
  const bodies=measured(doc);
  expect(bodies.get('Bolt row 1')!.bounds.min).toEqual([expect.closeTo(0,5),expect.closeTo(50,5),expect.closeTo(0,5)]);
  expect(bodies.get('Bolt row 3')!.bounds.min).toEqual([expect.closeTo(60,5),expect.closeTo(50,5),expect.closeTo(0,5)]);
  expect(bodies.get('Right peg')!.bounds.min).toEqual([expect.closeTo(140,5),expect.closeTo(0,5),expect.closeTo(0,5)]);
  expect(done.output).toContain('Not imported: Big row (scaled links are not imported yet).');
  expect(done.output).not.toContain('LinkElement');
  expect(validateDocument(parseDocument(serializeDocument(doc))).roots).toHaveLength(10);
  session.dispose();
 },300_000);

 it('replays two-distance and distance-and-angle PartDesign::Chamfer and PartDesign::Thickness shells (P65)',async()=>{
  // 1. Two-distance chamfer (ChamferType=1) and distance-and-angle chamfer (ChamferType=2) on pd-fillet-chamfer.
  for(const [ct,expectedProp,expectedVal] of [[1,'distance2',1],[2,'angle',45]] as const){
   const bytes=patchFcstd('v1.0.2','pd-fillet-chamfer',files=>{
    let xml=strFromU8(files['Document.xml']);
    xml=xml.replace(/(<Property name="ChamferType" type="App::PropertyEnumeration">\s*<Integer value=")0(")/,`$1${ct}$2`);
    files['Document.xml']=strToU8(xml);
   });
   const session=createCadSession(undefined,{kernels});
   const done=await runFreecadImport(session,host,{name:`chamfer-${ct}.FCStd`,bytes});
   expect(steps(done.output)).toEqual([expect.stringMatching(/Pad: replayed/),expect.stringMatching(/Fillet: replayed/),expect.stringMatching(/Chamfer: replayed/)]);
   const [root]=roots(session.state.document);
   expect(root).toMatchObject({kind:'exact-feature',operation:'chamfer',size:1,[expectedProp]:expectedVal,measuredOn:[{face:expect.any(String)}]});
   expect(validateDocument(parseDocument(serializeDocument(session.state.document))).nodes[root.id]).toEqual(root);
   session.dispose();
  }

  // 2. PartDesign::Thickness (hollowing 30x20x15 Pad by 2 mm with open top Face6 -> V = 9000 - 26*16*13 = 3592).
  // Build an exact planar "CASCADE Topology V1" .brep for the 11-face hollowed tray.
  const writePlanarBrep=(faces:{normal:[number,number,number];loops:[number,number,number][][]}[]):string=>{
   const pts:[number,number,number][]=[],pMap=new Map<string,number>();
   const ptIdx=(p:[number,number,number])=>{const k=p.map(v=>v.toFixed(9)).join(',');const h=pMap.get(k);if(h!==undefined)return h;const i=pts.length;pts.push(p);pMap.set(k,i);return i;};
   const lines:{p:[number,number,number];d:[number,number,number]}[]=[],eMap=new Map<string,{id:number;a:number;b:number;len:number;curve:number}>();
   const edgeList:{a:number;b:number;len:number;curve:number}[]=[];
   const edgeOf=(a:number,b:number)=>{
    const key=a<b?`${a}:${b}`:`${b}:${a}`,hit=eMap.get(key);
    if(hit)return {id:hit.id,forward:a===hit.a};
    const pa=pts[a],pb=pts[b],dx=pb[0]-pa[0],dy=pb[1]-pa[1],dz=pb[2]-pa[2],l=Math.hypot(dx,dy,dz);
    const curve=lines.length+1;lines.push({p:pa,d:[dx/l,dy/l,dz/l]});
    const id=edgeList.length;edgeList.push({a,b,len:l,curve});eMap.set(key,{id,a,b,len:l,curve});
    return {id,forward:true};
   };
   const surfs:{o:[number,number,number];n:[number,number,number];x:[number,number,number];y:[number,number,number]}[]=[];
   const builtFaces=faces.map(f=>{
    const o=f.loops[0][0],n=f.normal;
    const x:[number,number,number]=Math.abs(n[2])<0.9?[-n[1],n[0],0]:[1,0,0];
    const xl=Math.hypot(...x);x[0]/=xl;x[1]/=xl;x[2]/=xl;
    const y:[number,number,number]=[n[1]*x[2]-n[2]*x[1],n[2]*x[0]-n[0]*x[2],n[0]*x[1]-n[1]*x[0]];
    const sIdx=surfs.length+1;surfs.push({o,n,x,y});
    const loops=f.loops.map(loop=>loop.map((p,i)=>edgeOf(ptIdx(p),ptIdx(loop[(i+1)%loop.length]))));
    return {sIdx,loops};
   });
   const tshapes:string[]=[];
   const refOf=(idx0:number)=>tshapes.length-idx0; // placeholder until finalized
   void refOf;
   // Emit in reverse-dependency order (Ve, Ed, Wi, Fa, Sh, So) using 0-based indices then map to 1-based reverse index.
   type Rec={body:string;refs:{sign:'+'|'-';idx:number}[]};
   const recs:Rec[]=[];
   const vRec=pts.map(p=>{const i=recs.length;recs.push({body:`Ve\n1e-7\n${p[0]} ${p[1]} ${p[2]}\n0 0\n\n0101101`,refs:[]});return i;});
   const eRec=edgeList.map(e=>{const i=recs.length;recs.push({body:`Ed\n1e-7 1 1 0\n1 ${e.curve} 0 0 ${e.len}\n0\n\n0101000`,refs:[{sign:'+',idx:vRec[e.a]},{sign:'-',idx:vRec[e.b]}]});return i;});
   const fRec=builtFaces.map(f=>{
    const wRecs=f.loops.map(loop=>{const wi=recs.length;recs.push({body:`Wi\n\n0101100`,refs:loop.map(seg=>({sign:seg.forward?'+':'-',idx:eRec[seg.id]}))});return wi;});
    const fi=recs.length;recs.push({body:`Fa\n0 1e-7 ${f.sIdx} 0\n\n0101000`,refs:wRecs.map(wi=>({sign:'+',idx:wi}))});
    return fi;
   });
   const shIdx=recs.length;recs.push({body:`Sh\n\n0101100`,refs:fRec.map(fi=>({sign:'+',idx:fi}))});
   const soIdx=recs.length;recs.push({body:`So\n\n1100000`,refs:[{sign:'+',idx:shIdx}]});
   const N=recs.length;
   const linesOut=[
    'CASCADE Topology V1, (c) Matra-Datavision',
    'Locations 0',
    'Curve2ds 0',
    `Curves ${lines.length}`,
    ...lines.map(c=>`1 ${c.p.join(' ')} ${c.d.join(' ')}`),
    'Polygon3D 0',
    'PolygonOnTriangulations 0',
    `Surfaces ${surfs.length}`,
    ...surfs.map(s=>`1 ${s.o.join(' ')} ${s.n.join(' ')} ${s.x.join(' ')} ${s.y.join(' ')}`),
    'Triangulations 0',
    `TShapes ${N}`,
    ...recs.map(r=>`${r.body}\n${r.refs.map(x=>`${x.sign}${N-x.idx} 0`).join(' ')}${r.refs.length?' ':''}*`),
    '',
    `+${N-soIdx} 0`,
   ];
   return linesOut.join('\n')+'\n';
  };
  const [W,D,H,T]=[30,20,15,2];
  const hollowBrep=writePlanarBrep([
   // 5 outer faces (CCW viewed from outside)
   {normal:[0,0,-1],loops:[[[0,0,0],[0,D,0],[W,D,0],[W,0,0]]]},
   {normal:[0,-1,0],loops:[[[0,0,0],[W,0,0],[W,0,H],[0,0,H]]]},
   {normal:[1,0,0],loops:[[[W,0,0],[W,D,0],[W,D,H],[W,0,H]]]},
   {normal:[0,1,0],loops:[[[W,D,0],[0,D,0],[0,D,H],[W,D,H]]]},
   {normal:[-1,0,0],loops:[[[0,D,0],[0,0,0],[0,0,H],[0,D,H]]]},
   // Top rim (outer CCW + inner CW hole)
   {normal:[0,0,1],loops:[[[0,0,H],[W,0,H],[W,D,H],[0,D,H]],[[T,T,H],[T,D-T,H],[W-T,D-T,H],[W-T,T,H]]]},
   // 5 inner cavity faces (CCW viewed from inside the cavity)
   {normal:[0,0,1],loops:[[[T,T,T],[W-T,T,T],[W-T,D-T,T],[T,D-T,T]]]},
   {normal:[0,1,0],loops:[[[T,T,T],[T,T,H],[W-T,T,H],[W-T,T,T]]]},
   {normal:[-1,0,0],loops:[[[W-T,T,T],[W-T,T,H],[W-T,D-T,H],[W-T,D-T,T]]]},
   {normal:[0,-1,0],loops:[[[W-T,D-T,T],[W-T,D-T,H],[T,D-T,H],[T,D-T,T]]]},
   {normal:[1,0,0],loops:[[[T,D-T,T],[T,D-T,H],[T,T,H],[T,T,T]]]},
  ]);
  const thickBytes=patchFcstd('v1.0.2','pd-fillet-chamfer',files=>{
   files['Thickness.Shape.brp']=strToU8(hollowBrep);
   files['Body.Shape.brp']=strToU8(hollowBrep);
   let xml=strFromU8(files['Document.xml']);
   xml=xml.replace('</Objects>','<Object type="PartDesign::Thickness" name="Thickness"/></Objects>');
   xml=xml.replace(/<Link value="Fillet"\/>\s*<Link value="Chamfer"\/>/,'<Link value="Thickness"/>');
   xml=xml.replace(/(<Property name="Tip" type="App::PropertyLink">\s*<Link value=")Chamfer(")/,'$1Thickness$2');
   xml=xml.replace('</ObjectData>',`
    <Object name="Thickness"><Properties>
     <Property name="Label" type="App::PropertyString"><String value="Shell"/></Property>
     <Property name="BaseFeature" type="App::PropertyLink"><Link value="Pad"/></Property>
     <Property name="Base" type="App::PropertyLinkSub"><LinkSub value="Pad" count="1"><Sub value="Face6"/></LinkSub></Property>
     <Property name="Value" type="App::PropertyLength"><Float value="2"/></Property>
     <Property name="Reversed" type="App::PropertyBool"><Bool value="true"/></Property>
     <Property name="Mode" type="App::PropertyEnumeration"><Integer value="0"/></Property>
     <Property name="Join" type="App::PropertyEnumeration"><Integer value="2"/></Property>
     <Property name="Shape" type="Part::PropertyPartShape"><Part file="Thickness.Shape.brp"/></Property>
    </Properties></Object>
   </ObjectData>`);
   files['Document.xml']=strToU8(xml);
  });
  const ts=createCadSession(undefined,{kernels});
  const td=await runFreecadImport(ts,host,{name:'thickness.FCStd',bytes:thickBytes});
  expect(steps(td.output)).toEqual([expect.stringMatching(/Pad: replayed/),expect.stringMatching(/Shell: replayed/)]);
  const [tRoot]=roots(ts.state.document);
  expect(tRoot).toMatchObject({kind:'exact-feature',operation:'shell',size:2,corners:'sharp',openFaces:[{face:expect.any(String)}]});
  expect(rel(measured(ts.state.document).get('Rounded block')!.volume,3592)).toBeLessThan(1e-9);
  expect(validateDocument(parseDocument(serializeDocument(ts.state.document))).nodes[tRoot.id]).toEqual(tRoot);
  ts.dispose();

  // 3. PartDesign::Draft (5° inward taper on side faces Face1..Face4 about neutral bottom Face5).
  const deg=5,rad=deg*Math.PI/180,dx=H*Math.tan(rad),cs=Math.cos(rad),sn=Math.sin(rad);
  const draftBrep=writePlanarBrep([
   {normal:[0,0,-1],loops:[[[0,0,0],[0,D,0],[W,D,0],[W,0,0]]]},
   {normal:[0,0,1],loops:[[[dx,dx,H],[W-dx,dx,H],[W-dx,D-dx,H],[dx,D-dx,H]]]},
   {normal:[0,-cs,sn],loops:[[[0,0,0],[W,0,0],[W-dx,dx,H],[dx,dx,H]]]},
   {normal:[cs,0,sn],loops:[[[W,0,0],[W,D,0],[W-dx,D-dx,H],[W-dx,dx,H]]]},
   {normal:[0,cs,sn],loops:[[[W,D,0],[0,D,0],[dx,D-dx,H],[W-dx,D-dx,H]]]},
   {normal:[-cs,0,sn],loops:[[[0,D,0],[0,0,0],[dx,dx,H],[dx,D-dx,H]]]},
  ]);
  const draftBytes=patchFcstd('v1.0.2','pd-fillet-chamfer',files=>{
   files['Draft.Shape.brp']=strToU8(draftBrep);
   files['Body.Shape.brp']=strToU8(draftBrep);
   let xml=strFromU8(files['Document.xml']);
   xml=xml.replace('</Objects>','<Object type="PartDesign::Draft" name="Draft"/></Objects>');
   xml=xml.replace(/<Link value="Fillet"\/>\s*<Link value="Chamfer"\/>/,'<Link value="Draft"/>');
   xml=xml.replace(/(<Property name="Tip" type="App::PropertyLink">\s*<Link value=")Chamfer(")/,'$1Draft$2');
   xml=xml.replace('</ObjectData>',`
    <Object name="Draft"><Properties>
     <Property name="Label" type="App::PropertyString"><String value="Taper"/></Property>
     <Property name="BaseFeature" type="App::PropertyLink"><Link value="Pad"/></Property>
     <Property name="Base" type="App::PropertyLinkSub"><LinkSub value="Pad" count="4"><Sub value="Face1"/><Sub value="Face2"/><Sub value="Face3"/><Sub value="Face4"/></LinkSub></Property>
     <Property name="NeutralPlane" type="App::PropertyLinkSub"><LinkSub value="Pad" count="1"><Sub value="Face5"/></LinkSub></Property>
     <Property name="Angle" type="App::PropertyAngle"><Float value="5"/></Property>
     <Property name="Reversed" type="App::PropertyBool"><Bool value="false"/></Property>
     <Property name="Shape" type="Part::PropertyPartShape"><Part file="Draft.Shape.brp"/></Property>
    </Properties></Object>
   </ObjectData>`);
   files['Document.xml']=strToU8(xml);
  });
  const ds=createCadSession(undefined,{kernels});
  const dd=await runFreecadImport(ds,host,{name:'draft.FCStd',bytes:draftBytes});
  expect(steps(dd.output)).toEqual([expect.stringMatching(/Pad: replayed/),expect.stringMatching(/Taper: replayed/)]);
  const [dRoot]=roots(ds.state.document);
  expect(dRoot).toMatchObject({kind:'exact-feature',operation:'draft',size:5,neutral:{face:expect.any(String)}});
  const expectedDraftVol=(H/6)*(W*D+4*(W-dx)*(D-dx)+(W-2*dx)*(D-2*dx));
  expect(rel(measured(ds.state.document).get('Rounded block')!.volume,expectedDraftVol)).toBeLessThan(1e-9);
  expect(validateDocument(parseDocument(serializeDocument(ds.state.document))).nodes[dRoot.id]).toEqual(dRoot);
  ds.dispose();
 },300_000);
});
