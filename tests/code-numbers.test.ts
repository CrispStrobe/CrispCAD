// SPDX-License-Identifier: BSD-3-Clause
// Numbers inside a script body (PLAN.md P13): the text range of each call and argument, the numbers that made a face, one
// number changed with the text it expects, parameters, loops, comments, face names and features built on the body.
import {beforeAll,describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {codeSourceMap,compileCode,createCadSession,createCommandRunner,editScriptNumber,scriptFace,scriptNumberMotion,scriptNumberMotions,scriptNumberReach,scriptNumbersOfBody,scriptNumbersOfFace,sourcePosition,staleExactFeatures} from '@brickwright/cad-core';
import type {CadSession,CodeProgram,ExactCommandHost,MateFaceGeometry,ScriptNumber} from '@brickwright/cad-core';
import {handleStep} from '../packages/editor/src/tool-handle.js';
import {createExactBackend,exactKernelIdentity,runExactRequest,EXACT_LIMITS_DESKTOP} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

let exact:ExactBackend,host:ExactCommandHost;
beforeAll(async()=>{exact=await createExactBackend();host={run:async request=>runExactRequest(exact,request,0,{limits:EXACT_LIMITS_DESKTOP})};},120_000);

const PLATE=`param h: mm = 20;   // height
// The plate.
let plate = move([0, 0, h/2],
                 box(40, 30, h));      // keep this comment
let holes = move([-10,0,h/2], repeat(3,[10,0,0], cylinder( 2.5 , h*2)));
return subtract(plate, holes);
`;
const program=(source:string,parameters:Record<string,string>={}):CodeProgram=>({version:2,language:'brickwright-cad-script',parameters,source});
function plate(source=PLATE,parameters:Record<string,string>={}){
 const session=createCadSession(undefined,{kernels:[exactKernelIdentity]}),id=session.addCode(program(source,parameters),'Plate');
 return {session,id,runner:createCommandRunner(session,{exact:host})};
}
async function faces(session:CadSession,id:string):Promise<readonly MateFaceGeometry[]>{
 const doc=session.state.document,root=doc.roots.find(root=>root===id||JSON.stringify(doc.nodes[root]).includes(id))!;
 const result=await host.run({operation:'faces',document:doc,bodies:[root]});
 if(result.operation!=='faces')throw new Error('faces');
 return result.bodies[0].faces;
}
const byLabel=(numbers:readonly ScriptNumber[],label:string)=>{const found=numbers.find(number=>number.label===label);if(!found)throw new Error(`${label} not in ${numbers.map(n=>n.label)}`);return found;};
const code=(session:CadSession,id:string)=>(session.state.document.nodes[id] as {program:CodeProgram}).program;

describe('the text range of each call and argument',()=>{
 it('gives every call its start and end and every argument where it is written',()=>{
  const compiled=compileCode(program(PLATE)),map=codeSourceMap(compiled)!;
  expect(map.calls.map(call=>call.name)).toEqual(['move','box','move','repeat','cylinder','subtract']);
  for(const call of map.calls){
   expect(PLATE.slice(call.at,call.at+call.name.length)).toBe(call.name);
   expect(PLATE[map.end(call)-1]).toBe(')');
   for(const scalar of [...call.scalars,...call.vector??[]])expect(PLATE.slice(scalar.at,scalar.at+scalar.text.length)).toBe(scalar.text);
  }
  const box=map.calls.find(call=>call.name==='box')!;
  expect(PLATE.slice(box.at,map.end(box))).toBe('box(40, 30, h)');
  expect(sourcePosition(PLATE,box.at)).toEqual({line:4,column:18});
  expect(map.calls.find(call=>call.name==='cylinder')!.scalars.map(s=>s.text)).toEqual(['2.5','h*2']);
  expect(map.declarations).toEqual([{kind:'param',name:'h',unit:'mm',at:0,value:{text:'20',at:14}}]);
  // Each shape knows its call; the loop values are those around it.
  expect(map.shape(compiled.shape)?.call.name).toBe('subtract');
 });
 it('does not change the names of faces, which ignore numbers',async()=>{
  const {session,id,runner}=plate(),before=(await faces(session,id)).map(face=>face.name).sort();
  await runner.runAsync(`script-number set "Plate" @${PLATE.indexOf('40')} 40 55`);
  await runner.runAsync('script-number set "Plate" h 20 26');
  expect((await faces(session,id)).map(face=>face.name).sort()).toEqual(before);
 },120_000);
});

describe('the numbers that made a face',()=>{
 it('lists the call that made it first, then the calls around it, with what each changes',async()=>{
  const {session,id}=plate(),all=await faces(session,id),doc=session.state.document;
  const side=all.find(face=>face.surface==='plane'&&face.normal[0]===1)!,numbers=scriptNumbersOfFace(doc,side.name);
  expect(numbers.slice(0,3).map(n=>[n.label,n.value,n.target?.kind,n.target?.name])).toEqual([['Width',40,'literal',undefined],['Depth',30,'literal',undefined],['Height',20,'parameter','h']]);
  expect(numbers.filter(n=>n.own).length).toBe(3);
  // Position Z is h / 2: the parameter h, at half the rate.
  const z=numbers.find(n=>n.label==='Position Z')!;
  expect(z.target).toMatchObject({kind:'parameter',name:'h',slope:.5,value:20});
  // The arrow for the width stands on this side and pulls outward; the face moves half as fast as the width grows.
  const face=scriptFace(doc,side.name),motion=scriptNumberMotion(doc,face,byLabel(numbers,'Width'),side.point,side.normal)!;
  expect(motion.direction.map(v=>Math.round(v))).toEqual([1,0,0]);expect(motion.perMm).toBeCloseTo(2,9);expect(motion.at[0]).toBeCloseTo(20,9);
  // h moves the top: its box grows by h and moves up by h / 2, so the top moves 1 mm per mm.
  const height=scriptNumberMotion(doc,face,byLabel(numbers,'Height'),side.point,side.normal)!;
  expect(height.direction.map(v=>Math.round(v))).toEqual([0,0,1]);expect(height.perMm).toBeCloseTo(1,9);
 },120_000);
 it('calls the cutters holes and says how many copies a number changes',async()=>{
  const {session,id}=plate(),doc=session.state.document,bore=(await faces(session,id)).find(face=>face.surface==='cylinder')!;
  const numbers=scriptNumbersOfFace(doc,bore.name),radius=byLabel(numbers,'Hole Radius');
  expect(radius.target).toMatchObject({kind:'literal',text:'2.5'});
  expect(scriptNumberReach(doc,id,radius.target!)).toBe(3);
  expect(scriptNumberReach(doc,id,byLabel(numbers,'Hole Height').target!)).toBe(4);
  const motion=scriptNumberMotion(doc,scriptFace(doc,bore.name),radius,bore.point,bore.normal)!;
  expect(motion.perMm).toBeCloseTo(1,9);
  expect(Math.hypot(...motion.direction.slice(0,2))).toBeCloseTo(1,9);
 },120_000);
});

describe('one number changed',()=>{
 it('changes only the digits: comments, spaces and line breaks stay',()=>{
  const {session,id,runner}=plate(),at=PLATE.indexOf('2.5');
  const done=runner.run(`script-number set "Plate" @${at} 2.5 3.25`);
  expect(code(session,id).source).toBe(PLATE.replace('cylinder( 2.5 ,','cylinder( 3.25 ,'));
  expect(done.output).toContain('2.5 → 3.25');
  expect(done.output).toContain('3 shapes changed');
 });
 it('refuses a change when the script reads otherwise at that place, and changes nothing',()=>{
  const {session,runner}=plate(),revision=session.state.revision,at=PLATE.indexOf('2.5');
  expect(()=>runner.run(`script-number set "Plate" @${at} 2.4 3`)).toThrow(/reads 2\.5 there now, not 2\.4/);
  expect(()=>runner.run(`script-number set "Plate" @${PLATE.indexOf('The plate')} 2 3`)).toThrow(/no number/);
  // A number in a comment is not one the script reads.
  expect(()=>runner.run(`script-number set "Plate" @${PLATE.indexOf('// height')+3} 2 3`)).toThrow(/no number/);
  expect(()=>runner.run(`script-number set "Plate" @${at} 2.5 -1`)).toThrow(/does not work with -1/);
  expect(()=>runner.run(`script-number set "Plate" @${at} 2.5 2.5mm`)).toThrow(/plain number/);
  expect(session.state.revision).toBe(revision);
 });
 it('changes a parameter where its value is set: the script, or the object’s own parameters',()=>{
  const first=plate();
  first.runner.run(`script-number set "Plate" h 20 24`);
  expect(code(first.session,first.id).source).toBe(PLATE.replace('param h: mm = 20;','param h: mm = 24;'));
  const own=plate(PLATE,{h:'18 mm'});
  // Given at the script's own number, the object's value changes, since that is the one in use.
  own.runner.run(`script-number set "Plate" @${PLATE.indexOf('20')} 20 22`);
  expect(code(own.session,own.id)).toMatchObject({source:PLATE,parameters:{h:'22 mm'}});
  expect(()=>own.runner.run('script-number set "Plate" h 20 23')).toThrow(/reads 22 mm there now/);
  own.runner.run('script-number set "Plate" h 22 23');
  expect(code(own.session,own.id).parameters).toEqual({h:'23 mm'});
  const formula=plate(PLATE,{h:'10 mm * 2'}),doc=formula.session.state.document;
  expect(scriptNumbersOfBody(doc,formula.id).find(n=>n.label==='Height')!.refused).toMatch(/formula 10 mm \* 2/);
 });
 it('changes a design parameter that drives a script parameter, and refuses multi-parameter expressions',async()=>{
  const {session,id,runner}=plate();
  runner.run('param wall 21 mm');runner.run(`param drive "Plate" code:h wall`);
  const numbers=scriptNumbersOfBody(session.state.document,id);
  const height=numbers.find(n=>n.label==='Height')!;
  expect(height.target).toMatchObject({kind:'design-parameter',name:'wall',site:'param:wall',text:'21',value:21,via:'parametric'});
  // Directly targeting the script parameter behind the design parameter's back is still refused.
  expect(()=>runner.run('script-number set "Plate" h 20 22')).toThrow(/driven/);
  // Changing via param:wall updates the design parameter in one Undo step.
  const rev=session.state.revision;
  const done=await runner.runAsync('script-number set "Plate" param:wall 21 24');
  expect(done.output).toMatch(/design parameter “wall”: 21 → 24/);
  expect(session.state.revision).toBe(rev+1);
  expect(session.state.document.parametric!.parameters.wall.expression).toBe('24');
  expect(code(session,id).parameters.h).toBe('24 mm');
  session.undo();
  expect(session.state.document.parametric!.parameters.wall.expression).toBe('21');
  // A binding referencing several design parameters is still refused by name.
  runner.run('param extra 2 mm');runner.run(`param drive "Plate" code:h "wall + extra"`);
  expect(scriptNumbersOfBody(session.state.document,id).find(n=>n.label==='Height')!.refused).toMatch(/driven by the design parameter/);
 });
 it('is one Undo step, and keeps a rounding on a picked edge attached',async()=>{
  const {session,id,runner}=plate();
  const edges=await runner.runAsync('edges "Plate"'),edge=/^\s*(\d+):.*line/m.exec(edges.output!)![1];
  await runner.runAsync(`fillet 1 "Plate" edges ${edge}`);
  const feature=session.state.document.roots[0],revision=session.state.revision,before=JSON.stringify(session.state.document.nodes[feature]);
  expect(session.state.document.nodes[feature].kind).toBe('exact-feature');
  const done=await runner.runAsync(`script-number set "Plate" @${PLATE.indexOf('40')} 40 50`);
  expect(done.output).toMatch(/computed again/);
  expect(session.state.revision).toBe(revision+1);
  expect(staleExactFeatures(session.state.document)).toEqual([]);
  const after=session.state.document.nodes[feature] as {edges:unknown;display:{positions:number[]}};
  expect(JSON.stringify(after.edges)).toBe(JSON.stringify((JSON.parse(before) as {edges:unknown}).edges));
  // The rounding moved out with the wider plate.
  expect(Math.max(...after.display.positions.filter((_,i)=>i%3===0))).toBeCloseTo(25,6);
  session.undo();
  expect(code(session,id).source).toBe(PLATE);expect(JSON.stringify(session.state.document.nodes[feature])).toBe(before);
 },180_000);
});

describe('loops and values worked out from others',()=>{
 const LOOPS=`param pitch: mm = 8;
const base = 3.2 mm;
const top = base + pitch;
let pegs = forRange(i, 0, 5, 1, move([4 + 8*i, 0, base], cylinder(1.5, 2)));
let posts = forRange(j, 0, 2, 1, move([j*pitch, 20, 0], box(2, 2, top)));
return union(pegs, posts);
`;
 it('maps a number added in a loop, refuses one worked out from the loop variable, and says how far a change reaches',()=>{
  const {session,id}=plate(LOOPS),doc=session.state.document,numbers=scriptNumbersOfBody(doc,id);
  const pegX=numbers.find(n=>n.argument.text==='4 + 8*i')!;
  expect(pegX.target).toMatchObject({kind:'literal',text:'4',slope:1});
  expect(scriptNumberReach(doc,id,pegX.target!)).toBe(6);
  const postX=numbers.find(n=>n.argument.text==='j*pitch')!;
  expect(postX.refused).toMatch(/loop’s “j”/);
  // A constant that is one number: the constant changes, everywhere it is used.
  const pegZ=numbers.find(n=>n.argument.text==='base')!;
  expect(pegZ.target).toMatchObject({kind:'constant',name:'base',text:'3.2'});
  expect(scriptNumberReach(doc,id,pegZ.target!)).toBe(9);
  // A constant worked out from two names is refused with them.
  expect(numbers.find(n=>n.argument.text==='top')!.refused).toMatch(/constant “top”: .*“pitch”, “base”/);
 });
 it('refuses several numbers that add up, and a value that is not in proportion',()=>{
  const {session,id}=plate(`param d: mm = 4;
return union(move([1 mm + 2 mm, 0, 0], box(d*d/(1 mm), 1, 1)), box(3, 3, 3));
`),numbers=scriptNumbersOfBody(session.state.document,id);
  expect(numbers.find(n=>n.argument.text==='1 mm + 2 mm')!.refused).toMatch(/Several numbers add up here \(1, 2\)/);
  expect(numbers.find(n=>n.argument.text==='d*d/(1 mm)')!.refused).toMatch(/not in proportion/);
 });
});

describe('the UNO R3 case base',()=>{
 const source=readFileSync(new URL('../examples/uno-r3-brick-case/base.cadcode',import.meta.url),'utf8');
 it('changes pin_bore when the wall’s pin hole is dragged: it is a parameter',async()=>{
  const {session,id,runner}=plate(source),doc=session.state.document,all=await faces(session,id);
  // The bore of a pin hole: a cylinder face whose own numbers start with the hole's diameter, pin_bore.
  const bore=all.find(face=>face.surface==='cylinder'&&scriptNumbersOfFace(doc,face.name)[0]?.target?.name==='pin_bore')!;
  expect(bore).toBeDefined();
  const numbers=scriptNumbersOfFace(doc,bore.name),diameter=numbers[0];
  expect(diameter).toMatchObject({label:'Hole Ø',value:2.55,target:{kind:'parameter',name:'pin_bore',via:'source',value:5.1,slope:.5}});
  expect(scriptNumberReach(doc,id,diameter.target!)).toBe(51);
  const motion=scriptNumberMotion(doc,scriptFace(doc,bore.name),diameter,bore.point,bore.normal)!;
  expect(motion.perMm).toBeCloseTo(2,6);
  const done=await runner.runAsync(`script-number set "Plate" ${diameter.target!.site} 5.1 5.15`);
  expect(done.output).toContain('pin_bore');
  // The default before the fit clause changes (the base names its printer fit since P28).
  expect(code(session,id).source).toBe(source.replace('param pin_bore: mm = 5.1 fit','param pin_bore: mm = 5.15 fit'));
  // Outside the range the script asserts, it does not build, and nothing changes.
  expect(()=>editScriptNumber(session.state.document,id,{site:diameter.target!.site,expected:'5.15',value:'5.4'})).toThrow(/Outside the checked range/);
 },180_000);
});

describe('a number bound to a printer fit (P13 with P28)',()=>{
 // A plate with two studs whose diameter names the fit "Brick stud"; a second body names the same fit.
 const STUDS=`param stud_diameter: mm = 4.9 fit "Brick stud";
let plate = move([0, 0, 1], box(40, 20, 2));
let studs = move([-8, 0, 2.9], repeat(2, [16, 0, 0], cylinder(stud_diameter / 2, 1.8, 64)));
return union(plate, studs);
`;
 const today=new Date().toISOString().slice(0,10);
 const studs=()=>{const all=plate(STUDS);const other=all.session.addCode(program('param d: mm = 4.9 fit "Brick stud";\nreturn cylinder(d / 2, 2, 64);'),'Peg');return {...all,other};};
 it('without a profile changes the script’s default',()=>{
  const {session,id,runner}=studs();
  const number=scriptNumbersOfBody(session.state.document,id).find(n=>n.label==='Ø')!;
  expect(number.target).toMatchObject({kind:'parameter',name:'stud_diameter',via:'source',value:4.9});
  runner.run(`script-number set "Plate" ${number.target!.site} 4.9 4.95`);
  expect(code(session,id).source).toBe(STUDS.replace('= 4.9 fit','= 4.95 fit'));
  expect(session.state.document.printers).toBeUndefined();
 });
 it('with a profile changes the fit in the profile, set by hand with the date, for every part that names it; one Undo step',async()=>{
  const {session,id,other,runner}=studs();
  runner.run('printer add "A1" from bambu-a1-pla');
  const doc=session.state.document,number=scriptNumbersOfBody(doc,id).find(n=>n.label==='Ø')!;
  expect(number.target).toMatchObject({kind:'fit',name:'stud_diameter',via:'profile',site:'fit:brick-stud',text:'4.9',value:4.9,fit:{id:'brick-stud',name:'Brick stud',profileName:'A1 PLA'}});
  // The face of a stud offers the same: its diameter is the fit.
  const stud=(await faces(session,id)).find(face=>face.surface==='cylinder')!;
  expect(scriptNumbersOfFace(doc,stud.name)[0].target).toMatchObject({kind:'fit',site:'fit:brick-stud'});
  expect(scriptNumberReach(doc,id,number.target!)).toBe(2);
  // The arrow still moves the face: the trial builds with the fit's new value.
  const motion=scriptNumberMotion(doc,scriptFace(doc,stud.name),scriptNumbersOfFace(doc,stud.name)[0],stud.point,stud.normal)!;
  expect(motion.perMm).toBeCloseTo(2,6);
  const revision=session.state.revision,source=code(session,id).source;
  const done=await runner.runAsync('script-number set "Plate" fit:brick-stud 4.9 5');
  expect(done.output).toMatch(/fit “Brick stud” in the profile A1 PLA: 4\.9 → 5 mm \(set by hand\)/);
  expect(done.output).toMatch(/2 parts use it; all change/);
  expect(session.state.revision).toBe(revision+1);
  // The script is unchanged; the profile holds the value, not measured, with today's date; both bodies follow.
  expect(code(session,id).source).toBe(source);
  expect(session.state.document.printers!.profiles[0].fits['brick-stud']).toEqual({value:5,source:'assumed',date:today});
  expect(code(session,id).parameters).toEqual({stud_diameter:'5 mm'});expect(code(session,other).parameters).toEqual({d:'5 mm'});
  expect(runner.run('printer list').output).toContain(`Brick stud: 5 mm · set by hand ${today}`);
  // The measured values of the profile stay measured.
  expect(runner.run('printer list').output).toMatch(/Brick socket: 5\.1 mm · measured 2026-12-14/);
  // A stale read is refused and nothing changes.
  expect(()=>runner.run('script-number set "Plate" fit:brick-stud 4.9 5.2')).toThrow(/reads 5 there now, not 4\.9/);
  session.undo();
  expect(session.state.document.printers!.profiles[0].fits['brick-stud']).toMatchObject({value:4.9,source:'measured'});
  expect(code(session,id).parameters).toEqual({stud_diameter:'4.9 mm'});
  // The literal of the param line is not changed behind the profile's back.
  expect(()=>runner.run(`script-number set "Plate" @${STUDS.indexOf('4.9')} 4.9 5`)).toThrow(/comes from the printer profile A1 PLA/);
  // A command recorded before the brick fits were renamed (fit:lego-stud) still applies, to the new id.
  await runner.runAsync('script-number set "Plate" fit:lego-stud 4.9 5');
  expect(session.state.document.printers!.profiles[0].fits['brick-stud']).toEqual({value:5,source:'assumed',date:today});
 },180_000);
 it('keeps a rounding on the body computed again when the fit changes',async()=>{
  const {session,runner}=plate(`param w: mm = 4.9 fit "Brick stud";\nreturn box(w * 4, 10, 5);\n`);
  runner.run('printer add "A1" from bambu-a1-pla');
  const edges=await runner.runAsync('edges "Plate"'),edge=/^\s*(\d+):.*line/m.exec(edges.output!)![1];
  await runner.runAsync(`fillet 1 "Plate" edges ${edge}`);
  const feature=session.state.document.roots[0];
  const done=await runner.runAsync('script-number set "Plate" fit:brick-stud 4.9 5');
  expect(done.output).toMatch(/computed again/);
  expect(staleExactFeatures(session.state.document)).toEqual([]);
  const after=session.state.document.nodes[feature] as {display:{positions:number[]}};
  expect(Math.max(...after.display.positions.filter((_,i)=>i%3===0))).toBeCloseTo(10,6);
 },180_000);
 it('P13b: arrows for point lists, profile numbers, repeat spacing on copy 0, hidden bores and small steps',async()=>{
  // 1. Point list (extrude polygon): each vertex coordinate gets an arrow at that vertex.
  const poly=plate(`return extrude(10, [[0, 0], [20, 0], [20, 15], [0, 15]]);\n`);
  const polyFaces=await faces(poly.session,poly.id);
  const polyFace=scriptFace(poly.session.state.document,polyFaces[0].name!);
  const polyNums=scriptNumbersOfFace(poly.session.state.document,polyFaces[0].name!,polyFace);
  const p2x=polyNums.find(n=>n.role==='point-x:1')!;
  expect(p2x.label).toBe('Point 2 X');
  const p2m=scriptNumberMotion(poly.session.state.document,polyFace,p2x,polyFaces[0].point,polyFaces[0].normal)!;
  expect(p2m.at[0]).toBeCloseTo(20,6);expect(p2m.direction[0]).toBeCloseTo(1,6);expect(p2m.perMm).toBeCloseTo(1,6);

  // 2. Profile numbers (extrudeProfile with rectangle2d & polygon2d): width gets an arrow along X.
  const prof=plate(`return extrudeProfile(10, rectangle2d(24, 14, true));\n`);
  const profFaces=await faces(prof.session,prof.id);
  const profFace=scriptFace(prof.session.state.document,profFaces[0].name!);
  const profNums=scriptNumbersOfFace(prof.session.state.document,profFaces[0].name!,profFace);
  const rw=profNums.find(n=>n.role==='profile-width')!;
  const rwm=scriptNumberMotion(prof.session.state.document,profFace,rw,profFaces[0].point,profFaces[0].normal)!;
  expect(Math.abs(rwm.direction[0])).toBeCloseTo(1,6);

  // 3. Repeat spacing on copy 0: places the spacing arrow on copy 1 along +X.
  const rep=plate(`return repeat(3, [15, 0, 0], box(6, 6, 6));\n`);
  const repFaces=await faces(rep.session,rep.id);
  const copy0=repFaces.find(f=>f.name!.includes('~0'))!;
  const repFace=scriptFace(rep.session.state.document,copy0.name!);
  const spx=scriptNumbersOfFace(rep.session.state.document,copy0.name!,repFace).find(n=>n.role==='spacing-x')!;
  const spm=scriptNumberMotion(rep.session.state.document,repFace,spx,copy0.point,copy0.normal)!;
  expect(spm.direction[0]).toBeCloseTo(1,6);expect(spm.perMm).toBeCloseTo(1,6);
  expect(spm.at[0]).toBeCloseTo(copy0.point[0]+15,4);

  // 4. Hidden bore: scriptNumberMotions offers multiple rim points around both ends of the bore.
  const bore=plate();
  const boreFaces=await faces(bore.session,bore.id);
  const cylFace=boreFaces.find(f=>f.surface==='cylinder')!;
  const bf=scriptFace(bore.session.state.document,cylFace.name!);
  const br=scriptNumbersOfFace(bore.session.state.document,cylFace.name!,bf).find(n=>n.role==='radius')!;
  const motions=scriptNumberMotions(bore.session.state.document,bf,br,cylFace.point,cylFace.normal);
  expect(motions.length).toBeGreaterThanOrEqual(8);
  expect(new Set(motions.map(m=>Math.round(m.at[2]))).size).toBeGreaterThanOrEqual(2);

  // 5. Finer steps for small values: < 2 mm drag / < 1 mm nudge step in 0.01–0.05 mm instead of 0.1 mm.
  expect(handleStep(.2,.2,false,false)).toBeLessThanOrEqual(.05);
  expect(handleStep(.2,.2,true,false)).toBeLessThanOrEqual(.01);
  expect(handleStep(0,.2,false,true)).toBe(.02);
  expect(handleStep(0,.2,true,true)).toBe(.001);
  expect(handleStep(0,20,false,true)).toBe(2);
 },180_000);
});
