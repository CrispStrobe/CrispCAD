// SPDX-License-Identifier: BSD-3-Clause
/**
 * Joints for printed parts (PLAN.md P37): snap fit, twist lock, print-in-place hinge, dovetail.
 *
 * A joint is placed on a flat face of a top-level body (the first body) at a point; two-body joints reach into the body
 * that lies against that face (the second). Its frame: Z out of the face into the second body, X along the face (the way
 * a snap hook points, a dovetail slides, the cut of a hinge runs across), Y = Z × X.
 *
 * The joint is built from existing node kinds, so it needs no node kind of its own: one CAD Script with the joint's few
 * parameters, written by this module, appears as two or three code objects that differ only in `part` (0: added to the
 * first body, 1: cut from the second, or for a hinge from the same body, 2: cut from the first). Each body becomes a
 * Boolean of itself and its parts, keeping its name. The play is a script parameter that names a printer fit (one per
 * joint kind, P28), so the active printer profile sets it, and a test piece of the joint with a row of plays is "Print a
 * test piece" for that fit. The first line of the script names the kind and the joint's id: that is how the editor and
 * `joint …` find the parts again; an edited first line makes it a plain script.
 *
 * The geometry is our own, from textbook formulas: a cantilever snap arm of constant section (strain ε = 1.5·t·y/L²,
 * deflection y at the free end, thickness t, free length L), a bayonet with radial lugs and L-shaped slots, a hinge whose
 * knuckles hold each other with 45° cones (no overhang above 45° when printed flat), and a dovetail of 15° flanks.
 * Every check states its number and limit; the strain limits are assumptions for PLA until measured (JOINT_LIMITS).
 *
 *   joint kinds | joint list
 *   joint add <snap-fit|twist-lock|hinge|dovetail> "first" ["second"] at X,Y,Z normal X,Y,Z [along X,Y,Z] [<parameter> <value>]…
 *   joint set "joint" <parameter> <value>… | joint check "joint" | joint remove "joint" | joint coupon "joint"|<kind> [around <mm>]
 */
import {t} from './i18n.js';
import {identityTransform,newId} from './document.js';
import type {CadDocument,SolidNode,Vec3} from './document.js';
import type {CodeProgram} from './code.js';
import type {CadSession} from './session.js';
import {commandTokens} from './command-arguments.js';
import {uniqueObjectName} from './fragments.js';
import {matrixEuler} from './print-prep.js';
import type {PrintHost,PrintMesh} from './print-prep.js';
import {activeProfile,findFit,fitSourceText,fitValue,profileLabel} from './printer-fits.js';

export type JointKind='snap-fit'|'twist-lock'|'hinge'|'dovetail'|'finger'|'half-lap';
export const JOINT_KINDS:readonly JointKind[]=['snap-fit','twist-lock','hinge','dovetail','finger','half-lap'];
/** Assumed limits until measured on the owner's printer. Strain: PLA yields at about 4 % elongation along the filament; a
 * snap that is used more than once should stay near half of that. Across the layers a printed part breaks at about half
 * the strain again, so an arm that stands upright on the bed gets half. Walls: three lines of a 0.4 mm nozzle. Bridges:
 * a span a printer such as the A1 bridges cleanly in PLA, kept short on purpose. Overhangs: 45° from vertical. */
export const JOINT_LIMITS=Object.freeze({strainAlong:.02,strainAcross:.01,wallMm:1.2,bridgeMm:10,overhangDeg:45,shortOverhangMm:1,engagementMm:.3});

export interface JointParameter {readonly key:string;readonly label:string;readonly unit:'mm'|'deg'|'scalar';readonly min:number;readonly max:number;readonly whole?:boolean;readonly hint:string}
export interface JointDefinition {
 readonly kind:JointKind;readonly name:string;readonly hint:string;
 /** The printer fit that holds the play (printer-fits.ts). */
 readonly fit:string;
 /** One body (hinge) or two. */
 readonly bodies:1|2;
 readonly parameters:readonly JointParameter[];
 /** The value the arrow in the view pulls. */
 readonly main:string;
 /** Which parts there are: added to the first body, cut from the second (or, for one body, from the first). */
 readonly parts:readonly {readonly part:number;readonly body:'first'|'second';readonly operation:'union'|'subtract'}[];
}
const P=(key:string,label:string,unit:JointParameter['unit'],min:number,max:number,hint:string,whole=false):JointParameter=>({key,label,unit,min,max,hint,...(whole?{whole:true}:{})});
export const JOINTS:Readonly<Record<JointKind,JointDefinition>>=Object.freeze({
 'snap-fit':{kind:'snap-fit',name:'Snap fit',hint:'A springy arm with a hook on the first body snaps through a slot in the second (cantilever snap fit)',fit:'snap-fit',bodies:2,main:'width',
  parameters:[P('width','Arm width','mm',2,40,'Across the arm'),P('thickness','Arm thickness','mm',.8,5,'In the direction the arm bends'),P('hook','Hook','mm',.2,3,'How far the hook reaches over the edge (the undercut)'),
   P('lip','Hook height','mm',.8,6,'Height of the hook with its lead-in'),P('plate','Second body thickness','mm',.8,60,'Measured where the joint is'),P('sunk','Arm sunk into the first body','mm',0,60,'A pocket in the first body makes the arm longer, so it bends less')],
  parts:[{part:0,body:'first',operation:'union'},{part:1,body:'second',operation:'subtract'},{part:2,body:'first',operation:'subtract'}]},
 'twist-lock':{kind:'twist-lock',name:'Twist lock',hint:'Push the second body onto a round boss with lugs and turn it (bayonet)',fit:'twist-lock',bodies:2,main:'diameter',
  parameters:[P('diameter','Boss diameter','mm',4,80,'The round boss on the first body'),P('height','Boss height','mm',2,60,'How far the boss reaches into the second body'),P('lugs','Lugs','scalar',2,4,'Lugs around the boss',true),
   P('lug','Lug reach','mm',.5,5,'How far each lug stands out of the boss'),P('lug_height','Lug height','mm',1,10,'Along the axis'),P('lug_width','Lug width','mm',1,20,'Around the boss'),P('turn','Turn','deg',10,80,'How far it turns to lock'),P('detent','Detent','mm',0,1,'Retaining bump depth at the locked end (0 for none)'),P('plate','Second body thickness','mm',.8,60,'Measured where the joint is')],
  parts:[{part:0,body:'first',operation:'union'},{part:1,body:'second',operation:'subtract'}]},
 'hinge':{kind:'hinge',name:'Print-in-place hinge',hint:'Cuts the body in two along a line and joins the halves with knuckles held by cones, printed in one piece',fit:'print-in-place',bodies:1,main:'length',
  parameters:[P('thick','Body thickness','mm',3,40,'Measured under the face; the knuckles are as thick'),P('length','Hinge length','mm',8,400,'Along the axis'),P('knuckles','Knuckles','scalar',3,15,'An odd number',true),P('reach','Cut size','mm',10,4000,'The cut goes through the whole body')],
  parts:[{part:0,body:'first',operation:'union'},{part:1,body:'first',operation:'subtract'}]},
 'dovetail':{kind:'dovetail',name:'Dovetail',hint:'A tapered rail on the first body slides into a matching groove in the second',fit:'dovetail',bodies:2,main:'width',
  parameters:[P('width','Neck width','mm',2,60,'The narrow side, on the first body'),P('depth','Depth','mm',1,40,'How far the rail reaches into the second body'),P('angle','Flank angle','deg',5,30,'Wider than this, flanks overhang more'),
   P('minus','Length back','mm',1,1000,'Along the slide, behind the point'),P('plus','Length ahead','mm',1,1000,'Along the slide, ahead of the point'),P('plate','Second body thickness','mm',.8,60,'Measured where the joint is')],
  parts:[{part:0,body:'first',operation:'union'},{part:1,body:'second',operation:'subtract'}]},
 'finger':{kind:'finger',name:'Finger joint',hint:'Alternating box-joint tabs on the first body interlock with matching slots in the second (for laser-cut boxes and panels)',fit:'dovetail',bodies:2,main:'length',
  parameters:[P('fingers','Fingers','scalar',2,40,'Number of tabs on the first body',true),P('length','Seam length','mm',6,2000,'Total length along the joint seam'),
   P('depth','Tab depth','mm',.5,60,'How far the fingers reach into the second body (panel thickness)'),P('thickness','Tab thickness','mm',.5,60,'Thickness of the first body across the seam')],
  parts:[{part:0,body:'first',operation:'union'},{part:1,body:'second',operation:'subtract'}]},
 'half-lap':{kind:'half-lap',name:'Half-lap joint',hint:'Cuts matching half-depth notches from two crossing bodies so they interlock flush',fit:'dovetail',bodies:2,main:'width',
  parameters:[P('width','Notch width','mm',1,400,'Width of the second body crossing the first (along X)'),P('depth','Lap depth','mm',.5,100,'Half of the joint thickness cut from each body (along Z)'),
   P('span','Notch span','mm',1,400,'Width of the first body across the crossing (along Y)')],
  parts:[{part:0,body:'first',operation:'subtract'},{part:1,body:'second',operation:'subtract'}]},
});
export const jointKind=(word:string):JointKind|undefined=>{const key=word.trim().toLowerCase().replace(/[\s_]+/g,'-');return JOINT_KINDS.find(k=>k===key||JOINTS[k].name.toLowerCase().replace(/\s+/g,'-')===key||t(JOINTS[k].name).toLowerCase().replace(/\s+/g,'-')===key)??(key==='snap'?'snap-fit':key==='bayonet'||key==='twist'?'twist-lock':key==='print-in-place-hinge'?'hinge':key==='box-joint'||key==='finger-joint'?'finger':key==='lap'||key==='half-lap-joint'||key==='halflap'?'half-lap':undefined);};

export type JointValues=Record<string,number>;
const num=(v:number)=>String(Number(v.toFixed(4))+0);

// The geometry, as CAD Script expressions over values that are parameter names (the joint's script) or numbers (a test
// piece). Every value is put in brackets, so either works. --------------------------------------------------------------
type Terms=Record<string,string>;
const w=(v:string)=>`(${v})`;
function snapParts(v:Terms){
 const {play,width,thickness,hook,lip,plate,sunk}=Object.fromEntries(Object.entries(v).map(([k,x])=>[k,w(x)]));
 const catchZ=`(${plate} + ${play})`;
 const arm=`move([${thickness} / 2, 0, (${catchZ} + ${lip} - ${sunk} - 0.2 mm) / 2], box(${thickness}, ${width}, ${catchZ} + ${lip} + ${sunk} + 0.2 mm))`;
 const tooth=`move([0, ${width} / 2, 0], rotate([90, 0, 0], extrudeProfile(${width}, polygon2d([[${thickness} - 0.05 mm, ${catchZ}], [${thickness} + ${hook}, ${catchZ}], [${thickness} + ${hook}, ${catchZ} + 0.4 mm], [${thickness} - 0.05 mm, ${catchZ} + ${lip} - 0.05 mm]]))))`;
 const footprint=(z0:string,z1:string)=>`move([(${thickness} - ${hook}) / 2, 0, (${z0} + ${z1}) / 2], box(${thickness} + ${hook} + 2 * ${play}, ${width} + 2 * ${play}, ${z1} - (${z0})))`;
 return {add:`union(${arm}, ${tooth})`,cut:footprint('-1 mm',`${plate} + 0.5 mm`),pocket:`choose(${sunk} > 0.01 mm, ${footprint(`-${sunk}`,'0.5 mm')}, ${footprint('0.05 mm','0.5 mm')})`};
}
function twistParts(v:Terms){
 const {play,diameter,height,lugs,lug,lug_height,lug_width,turn,detent,plate}=Object.fromEntries(Object.entries(v).map(([k,x])=>[k,w(x)]));
 const r=`(${diameter} / 2)`,z0=`(${height} - 0.6 mm - ${lug_height})`,through=`(${height} + ${play} + 1.2 mm > ${plate})`;
 const boss=`move([0, 0, (${height} - 0.2 mm) / 2], cylinder(${r}, ${height} + 0.2 mm, 96))`;
 // A lug with a flat underside: it bears on the groove's flat floor when pulled (a 45° wedge there would spread the socket).
 const lugBody=`move([0, ${lug_width} / 2, 0], rotate([90, 0, 0], extrudeProfile(${lug_width}, polygon2d([[${r} - 0.3 mm, ${z0}], [${r} + ${lug}, ${z0}], [${r} + ${lug}, ${z0} + ${lug_height}], [${r} - 0.3 mm, ${z0} + ${lug_height}]]))))`;
 // Retaining detent nib on the lug's underside (45° ramp in radial section, fits inside the entry channel at 0° and clicks into the locked pocket at `turn`).
 const nibW=`min(${lug_width} * 0.4, 1.2 mm)`;
 const nib=`choose(${detent} > 0.01 mm, move([0, ${nibW} / 2, 0], rotate([90, 0, 0], extrudeProfile(${nibW}, polygon2d([[${r} + 0.1 mm, ${z0} + 0.05 mm], [${r} + ${lug} - 0.05 mm, ${z0} + 0.05 mm], [${r} + ${lug} - 0.05 mm, ${z0} - ${detent}], [${r} + 0.1 mm, ${z0} - ${detent}]])))), empty())`;
 const one=`union(${lugBody}, ${nib})`;
 const ring=(shape:string)=>`forRange(i, 0, ${lugs} - 1, 1, rotate([0, 0, i * 360 / ${lugs}], ${shape}))`;
 const socketTop=`(${through} ? ${plate} + 1 mm : ${height} + ${play})`;
 const bore=`move([0, 0, (${socketTop} - 1 mm) / 2], cylinder(${r} + ${play}, ${socketTop} + 1 mm, 96))`;
 // The entry channel and the groove share one section: a flat floor, and a roof that rises 45° toward the axis, so the
 // socket prints without support when it faces down.
 const outer=`(${r} + ${lug} + ${play})`,roof=`(${z0} + ${lug_height} + ${play})`;
 const section=(bottom:string)=>`polygon2d([[${r} - 0.5 mm, ${bottom}], [${outer}, ${bottom}], [${outer}, ${roof}], [${r} - 0.5 mm, ${roof} + ${lug} + ${play} + 0.5 mm]])`;
 const entry=`move([0, (${lug_width} + 2 * ${play}) / 2, 0], rotate([90, 0, 0], extrudeProfile(${lug_width} + 2 * ${play}, ${section('-1 mm')})))`;
 // The groove the lug turns in: as wide as the lug and its play, turned by `turn` from the entry.
 const spread=`((${lug_width} + 2 * ${play}) / (${r} + ${lug}) * 57.29577951 deg)`;
 const groove=`rotate([0, 0, -${spread} / 2], revolve(${section(`${z0} - ${play}`)}, ${turn} + ${spread}, 96))`;
 // Matching detent pocket at the locked angle (`turn`) so the lug nib seats with `play` clearance.
 const pocketW=`(${nibW} + 2 * ${play})`;
 const detentPocket=`choose(${detent} > 0.01 mm, rotate([0, 0, ${turn}], move([0, ${pocketW} / 2, 0], rotate([90, 0, 0], extrudeProfile(${pocketW}, polygon2d([[${r} - 0.3 mm, ${z0} - ${play} - ${detent}], [${outer}, ${z0} - ${play} - ${detent}], [${outer}, ${z0} + 0.2 mm], [${r} - 0.3 mm, ${z0} + 0.2 mm]]))))), empty())`;
 return {add:`union(${boss}, ${ring(one)})`,cut:`union(${bore}, ${ring(`union(${entry}, ${groove}, ${detentPocket})`)})`};
}
function hingeParts(v:Terms){
 const {gap,thick,length,knuckles,reach}=Object.fromEntries(Object.entries(v).map(([k,x])=>[k,w(x)]));
 const r=`(${thick} / 2)`,seg=`((${length} - (${knuckles} - 1) * ${gap}) / ${knuckles})`,cone=`(${r} * 0.55)`;
 const at=(k:string)=>`(-${length} / 2 + ${k} * (${seg} + ${gap}) + ${seg} / 2)`;
 // A knuckle with a 45° foot down to the bed (the circle and its two 45° tangents, as a profile drawn across the axis and
 // extruded along it), so its underside needs no support. A profile, not a hull, so the exact kernel can build it too; 60
 // sides, so that no corner of the circle lies on the tangent points at 45°.
 const footed=(radius:string,length:string)=>`rotate([90, 0, 0], move([0, 0, -${length} / 2], extrudeProfile(${length}, union2d(circle2d(${radius}, 60), polygon2d([[-${radius} * 0.41421356, -${radius}], [${radius} * 0.41421356, -${radius}], [${radius} * 0.70710678, -${radius} * 0.70710678], [0, 0], [-${radius} * 0.70710678, -${radius} * 0.70710678]])))))`;
 const knuckle=footed(r,seg);
 // A cone (45°) from the end of a knuckle into its neighbour, toward +y or −y.
 const pin=(dir:1|-1)=>`move([0, ${dir} * (${seg} / 2 + ${cone} / 2 - 0.01 mm), 0], rotate([${dir>0?-90:90}, 0, 0], frustum(${cone} + 0.01 mm, 0, ${cone}, 48)))`;
 // Its socket in the neighbour: the cone moved by gap·√2 along the axis, so its 45° faces stand `gap` apart. At the −y
 // end it points +y (it takes the cone of the knuckle before), at the +y end −y.
 const socketH=`(${cone} + ${gap} * 0.41421356 + 0.01 mm)`;
 const socket=(end:1|-1)=>`move([0, ${end} * (${seg} / 2 + 0.01 mm - ${socketH} / 2), 0], rotate([${end<0?-90:90}, 0, 0], frustum(${cone} + ${gap} * 0.41421356 + 0.01 mm, 0, ${socketH}, 48)))`;
 const tab=`(${r} + ${gap} + 0.4 mm)`;
 const left=`forRange(k, 0, ${knuckles} - 1, 2, move([0, ${at('k')}, -${r}], union(${knuckle}, move([-${tab} / 2, 0, 0], box(${tab}, ${seg}, ${thick})), choose(k < ${knuckles} - 1, ${pin(1)}, empty()), choose(k > 0, ${pin(-1)}, empty()))))`;
 const right=`forRange(k, 1, ${knuckles} - 2, 2, move([0, ${at('k')}, -${r}], subtract(union(${knuckle}, move([${tab} / 2, 0, 0], box(${tab}, ${seg}, ${thick}))), ${socket(1)}, ${socket(-1)})))`;
 // The cut: a slab `gap` wide through the whole body, and room around the knuckles with a 45° roof (a teardrop; its sides
 // cross the circle a little below their tangent points, so no vertex lies on the circle).
 const span=`(${length} + 2 * ${gap})`,room=`(${r} + ${gap})`;
 const cutter=`union(box(${gap}, ${reach}, ${reach}), move([0, 0, -${r}], union(${footed(room,span)}, move([0, 0, ${room} * 0.70710678 - 0.05 mm], rotate([0, 45, 0], box(${room}, ${span}, ${room}))))))`;
 return {add:`union(${left}, ${right})`,cut:cutter};
}
function dovetailParts(v:Terms){
 const {play,width,depth,angle,minus,plus}=Object.fromEntries(Object.entries(v).map(([k,x])=>[k,w(x)]));
 const half=`(${width} / 2)`,top=`(${width} / 2 + ${depth} * tan(${angle}))`;
 const profile=(bottom:string)=>`polygon2d([[-${half}, ${bottom}], [${half}, ${bottom}], [${half}, 0], [${top}, ${depth}], [-${top}, ${depth}], [-${half}, 0]])`;
 const along=(length:string,start:string,profile2d:string)=>`move([${start}, 0, 0], rotate([90, 0, 90], extrudeProfile(${length}, ${profile2d})))`;
 return {add:along(`${minus} + ${plus}`,`-${minus}`,profile('-0.2 mm')),cut:along(`${minus} + ${plus} + 2 mm`,`-${minus} - 1 mm`,`offset2d(${play}, 0, 8, ${profile('-1 mm')})`)};
}
function fingerParts(v:Terms){
 const {play,fingers,length,depth,thickness}=Object.fromEntries(Object.entries(v).map(([k,x])=>[k,w(x)]));
 const seg=`(${length} / (2 * ${fingers} - 1))`;
 const at=(k:string)=>`(-${length} / 2 + (2 * ${k} + 0.5) * ${seg})`;
 const add=`forRange(k, 0, ${fingers} - 1, 1, move([${at('k')}, 0, (${depth} - 0.2 mm) / 2], box(${seg}, ${thickness}, ${depth} + 0.2 mm)))`;
 const cut=`forRange(k, 0, ${fingers} - 1, 1, move([${at('k')}, 0, (${depth} - 0.2 mm) / 2], box(${seg} + 2 * ${play}, ${thickness} + 2 * ${play}, ${depth} + 0.8 mm)))`;
 return {add,cut};
}
function halfLapParts(v:Terms){
 const {play,width,depth,span}=Object.fromEntries(Object.entries(v).map(([k,x])=>[k,w(x)]));
 // Part 0 is subtracted from the first body (+Z half of the lap); part 1 is subtracted from the second (-Z half).
 const h=`(${depth} + 0.5 mm + ${play} / 2)`;
 const cutFirst=`move([0, 0, (${depth} + 0.5 mm - ${play} / 2) / 2], box(${width} + 2 * ${play}, ${span} + 1 mm, ${h}))`;
 const cutSecond=`move([0, 0, (-${depth} - 0.5 mm + ${play} / 2) / 2], box(${width} + 1 mm, ${span} + 2 * ${play}, ${h}))`;
 return {add:cutFirst,cut:cutSecond};
}
function partsOf(kind:JointKind,v:Terms):{add:string;cut:string;pocket?:string}{
 return kind==='snap-fit'?snapParts(v):kind==='twist-lock'?twistParts(v):kind==='hinge'?hingeParts(v):kind==='finger'?fingerParts(v):kind==='half-lap'?halfLapParts(v):dovetailParts(v);
}
/** The play parameter's name in the script: `gap` for a hinge, `play` otherwise. */
export const playKey=(kind:JointKind)=>kind==='hinge'?'gap':'play';
const unitText=(p:JointParameter)=>p.unit==='scalar'?'scalar':p.unit;

/** The joint's script: its parameters with the given values, the play bound to the joint's printer fit. */
export function jointSource(kind:JointKind,id:string,values:JointValues,play:number):string{
 const def=JOINTS[kind],fit=findFit(def.fit)!,names:Terms={[playKey(kind)]:playKey(kind)};
 for(const p of def.parameters)names[p.key]=p.key;
 const parts=partsOf(kind,names);
 const lines=[`// CrispCAD joint ${kind} ${id} (PLAN.md P37): ${def.name}. Made by the joint command; "joint set" changes it.`,
  `// Part 0 is added to the first body, part 1 cut from ${def.bodies===2?'the second':'the same body'}${parts.pocket?', part 2 cut from the first (room for the arm to bend)':''}.`,
  '// Frame: Z out of the face into the joint, X along the face.',
  'param part: scalar = 0;',
  `param ${playKey(kind)}: mm = ${num(play)} fit "${fit.name}";`,
  ...def.parameters.map(p=>`param ${p.key}: ${unitText(p)} = ${num(values[p.key])};`),
  `return choose(part == 0, ${parts.add}, ${parts.pocket?`choose(part == 1, ${parts.cut}, ${parts.pocket})`:parts.cut});`];
 return lines.join('\n')+'\n';
}
const HEADER=/^\/\/ CrispCAD joint (snap-fit|twist-lock|hinge|dovetail|finger|half-lap) ([A-Za-z0-9_-]{4,64})\b/;
/** The kind and id a script names in its first line, if it is a joint's. */
export function jointOfProgram(program:CodeProgram):{kind:JointKind;id:string}|undefined{const m=HEADER.exec(program.source);return m?{kind:m[1] as JointKind,id:m[2]}:undefined;}
/** The values written in a joint script's `param` lines. */
export function jointValuesOf(program:CodeProgram,kind:JointKind):JointValues{
 const out:JointValues={};
 for(const p of JOINTS[kind].parameters){const m=new RegExp(`^param ${p.key}: \\w+ = (-?[\\d.]+)`,'m').exec(program.source);if(m)out[p.key]=Number(m[1]);}
 return out;
}

// Frames and rays --------------------------------------------------------------------------------------------------------
const sub=(a:readonly number[],b:readonly number[]):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const add=(a:readonly number[],b:readonly number[]):Vec3=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const mul=(a:readonly number[],k:number):Vec3=>[a[0]*k,a[1]*k,a[2]*k];
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:readonly number[],b:readonly number[]):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=(a:readonly number[]):Vec3=>{const l=Math.hypot(a[0],a[1],a[2]);if(!(l>1e-12))throw new Error(t('Give a direction that is not zero.'));return [a[0]/l,a[1]/l,a[2]/l];};
export interface JointFrame {readonly origin:Vec3;readonly x:Vec3;readonly y:Vec3;readonly z:Vec3}
/** The frame at a point of a face: Z along the normal; X along `along` (made square to Z), else the face's direction
 * closest to world X (or Y on a face square to X). */
export function jointFrame(origin:Vec3,normal:Vec3,along?:Vec3):JointFrame{
 const z=unit(normal);
 let guess=along??(Math.abs(z[0])<.9?[1,0,0]:[0,1,0]);
 let x=sub(guess,mul(z,dot(guess,z)));
 if(Math.hypot(...x)<1e-6){guess=Math.abs(z[0])<.9?[1,0,0]:[0,1,0];x=sub(guess,mul(z,dot(guess,z)));}
 x=unit(x);
 const round=(v:Vec3)=>v.map(c=>Math.abs(c)<1e-12?0:c) as Vec3;
 return {origin,x:round(x),y:round(cross(z,x)),z:round(z)};
}
export const toWorld=(f:JointFrame,p:readonly number[]):Vec3=>add(f.origin,add(mul(f.x,p[0]),add(mul(f.y,p[1]),mul(f.z,p[2]))));
/** The rotation of a frame as Euler XYZ degrees (the node transform's convention). */
export function frameRotation(f:JointFrame):Vec3{return matrixEuler([f.x[0],f.y[0],f.z[0],f.x[1],f.y[1],f.z[1],f.x[2],f.y[2],f.z[2]]);}
/** Where a ray from `origin` along unit `dir` is inside a closed mesh: [enter, leave] distances, sorted. */
export function insideAlong(mesh:Pick<PrintMesh,'positions'|'indices'>,origin:readonly number[],dir:readonly number[]):[number,number][]{
 const hits:{t:number;inward:boolean}[]=[],P=mesh.positions,I=mesh.indices;
 for(let i=0;i+2<I.length;i+=3){
  const a=[P[I[i]*3],P[I[i]*3+1],P[I[i]*3+2]],b=[P[I[i+1]*3],P[I[i+1]*3+1],P[I[i+1]*3+2]],c=[P[I[i+2]*3],P[I[i+2]*3+1],P[I[i+2]*3+2]];
  const e1=sub(b,a),e2=sub(c,a),h=cross(dir,e2),det=dot(e1,h);if(Math.abs(det)<1e-12)continue;
  const s=sub(origin,a),u=dot(s,h)/det;if(u<-1e-9||u>1+1e-9)continue;
  const q=cross(s,e1),v=dot(dir,q)/det;if(v<-1e-9||u+v>1+1e-9)continue;
  const d=dot(e2,q)/det;if(d<=1e-7)continue;
  hits.push({t:d,inward:dot(cross(e1,e2),dir)<0});
 }
 hits.sort((p,q)=>p.t-q.t);
 // Hits a hair apart (a shared edge) count once.
 const merged=hits.filter((h,i)=>i===0||h.t-hits[i-1].t>1e-6||h.inward!==hits[i-1].inward);
 const out:[number,number][]=[];let enter:number|undefined,depth=0;
 for(const h of merged){if(h.inward){if(depth===0)enter=h.t;depth++;}else if(depth>0){depth--;if(depth===0&&enter!==undefined){out.push([enter,h.t]);enter=undefined;}}else out.push([0,h.t]);}
 return out;
}
/** Measured where a joint goes (millimetres); what a kind does not need is left out. */
export interface JointMeasures {
 /** Thickness of the second body (or, for a hinge, of the body) along the joint's axis, and the free room beyond it. */
 readonly plate?:number;readonly room?:number;readonly gapToSecond?:number;
 /** Thickness of the first body under the face. */
 readonly under?:number;
 /** How far the body goes back and ahead along X, and to the sides along Y, at half depth: the dovetail's length, the
  * hinge's length and leaves, the walls beside a slot. */
 readonly minus?:number;readonly plus?:number;readonly left?:number;readonly right?:number;
 /** Twist lock: the least distance from the axis to the second body's outside, at the groove's height. */
 readonly radial?:number;
}
const first=(list:[number,number][],from=0)=>list.find(([,b])=>b>from+1e-6);
/** The bodies' world meshes measured around a joint frame. */
export function measureJoint(kind:JointKind,frame:JointFrame,firstMesh:PrintMesh,secondMesh:PrintMesh|undefined,values:Partial<JointValues>={}):JointMeasures{
 const eps=.02,o=frame.origin,out:Record<string,number>={};
 const extent=(mesh:PrintMesh,at:Vec3,dir:Vec3)=>{const span=first(insideAlong(mesh,at,dir));return span&&span[0]<=1e-6?span[1]:0;};
 const under=first(insideAlong(firstMesh,add(o,mul(frame.z,eps)),mul(frame.z,-1)));
 if(under)out.under=Math.max(0,under[1]-eps);
 if(kind==='hinge'){
  const thick=out.under??0,mid=toWorld(frame,[0,0,-thick/2]);
  out.plate=thick;out.minus=extent(firstMesh,mid,mul(frame.x,-1));out.plus=extent(firstMesh,mid,frame.x);out.left=extent(firstMesh,mid,mul(frame.y,-1));out.right=extent(firstMesh,mid,frame.y);
  return out;
 }
 if(!secondMesh)return out;
 const spans=insideAlong(secondMesh,add(o,mul(frame.z,-eps)),frame.z),wall=first(spans);
 if(!wall)return out;
 out.gapToSecond=Math.max(0,wall[0]-eps);out.plate=wall[1]-wall[0];
 const next=spans.find(([a])=>a>wall[1]+1e-6);out.room=next?next[0]-wall[1]:Number.POSITIVE_INFINITY;
 const half=Math.min(out.plate/2,(values.depth??out.plate)/2),mid=toWorld(frame,[0,0,out.gapToSecond+half]);
 if(kind==='twist-lock'){
  const z=out.gapToSecond+Math.min(out.plate-.1,Math.max(.1,(values.height??out.plate)-.6-(values.lug_height??2)/2));
  let least=Number.POSITIVE_INFINITY;
  for(let i=0;i<24;i++){const a=i*Math.PI/12,dir=unit(add(mul(frame.x,Math.cos(a)),mul(frame.y,Math.sin(a))));least=Math.min(least,extent(secondMesh,toWorld(frame,[0,0,z]),dir));}
  out.radial=least;return out;
 }
 out.minus=extent(secondMesh,mid,mul(frame.x,-1));out.plus=extent(secondMesh,mid,frame.x);out.left=extent(secondMesh,mid,mul(frame.y,-1));out.right=extent(secondMesh,mid,frame.y);
 return out;
}

/** A hinge's frame moved along its axis to the middle of the body there, so the knuckles stay inside it, and the measures
 * as from that point. Other kinds are given back as they are. */
export function centredJoint(kind:JointKind,frame:JointFrame,m:JointMeasures):{frame:JointFrame;measures:JointMeasures}{
 if(kind!=='hinge'||m.left===undefined||m.right===undefined)return {frame,measures:m};
 const shift=(m.right-m.left)/2,half=(m.left+m.right)/2;
 return {frame:{...frame,origin:add(frame.origin,mul(frame.y,shift))},measures:{...m,left:half,right:half}};
}
/** Values to start from, sized to what was measured and to the strain limit. */
export function jointDefaults(kind:JointKind,m:JointMeasures,play:number,upright:boolean,given:Partial<JointValues>={}):JointValues{
 const v:JointValues={};const pick=(key:string,value:number)=>{v[key]=given[key]??Number(value.toFixed(2));};
 if(kind==='snap-fit'){
  pick('width',6);pick('thickness',1.6);pick('hook',.6);pick('lip',1.6);pick('plate',m.plate??3);
  // Long enough that bending by the hook stays under the strain limit: L ≥ √(1.5·t·y/ε).
  const limit=upright?JOINT_LIMITS.strainAcross:JOINT_LIMITS.strainAlong,needed=Math.sqrt(1.5*v.thickness*v.hook/limit);
  pick('sunk',Math.max(0,Math.ceil((needed-(v.plate+play))*2)/2));
 }else if(kind==='twist-lock'){
  const plate=m.plate??8;pick('plate',plate);pick('diameter',12);pick('lugs',2);pick('lug',1);pick('lug_height',2);pick('lug_width',3);pick('turn',30);pick('detent',.3);
  pick('height',plate<8?Math.max(2,plate-.3):6);
 }else if(kind==='hinge'){
  const thick=m.plate??m.under??4;pick('thick',thick);
  const along=(m.left??15)+(m.right??15);pick('length',Math.max(8,Math.min(60,along-4)));pick('knuckles',5);
  pick('reach',Math.ceil(2*Math.max(along,(m.minus??50)+(m.plus??50),thick)+20));
 }else if(kind==='finger'){
  const length=Math.max(6,(m.minus??20)+(m.plus??20));pick('length',length);
  pick('depth',Math.max(.5,m.plate??3));pick('thickness',Math.max(.5,(m.left??1.5)+(m.right??1.5)));
  pick('fingers',Math.max(2,Math.min(15,Math.round(length/10))));
 }else if(kind==='half-lap'){
  pick('width',Math.max(1,(m.minus??6)+(m.plus??6)));
  pick('depth',Math.max(.5,(m.plate??m.under??10)/2));
  pick('span',Math.max(1,(m.left??6)+(m.right??6)));
 }else{
  const plate=m.plate??6;pick('plate',plate);pick('width',6);pick('angle',15);pick('depth',Math.max(1,Math.min(4,plate-1.2)));
  pick('minus',Math.max(1,m.minus??10));pick('plus',Math.max(1,m.plus??10));
 }
 return v;
}
export function checkJointValues(kind:JointKind,v:JointValues){
 for(const p of JOINTS[kind].parameters){
  const x=v[p.key];if(typeof x!=='number'||!Number.isFinite(x))throw new Error(t`${t(p.label)} is missing.`);
  if(x<p.min||x>p.max||p.whole&&!Number.isInteger(x))throw new Error(t`${t(p.label)} takes ${String(p.min)} to ${String(p.max)}${p.unit==='scalar'?'':p.unit==='deg'?'°':' mm'}${p.whole?t(', whole numbers'):''}.`);
 }
 if(kind==='hinge'&&v.knuckles%2!==1)throw new Error(t('A hinge has an odd number of knuckles: the outer ones belong to the same half.'));
}

// Checks -------------------------------------------------------------------------------------------------------------------
export interface JointCheck {readonly key:string;readonly label:string;readonly value:number;readonly unit:'mm'|'%'|'°';readonly limit:string;readonly state:'ok'|'warn'|'fail';readonly note:string}
const f2=(v:number)=>String(Number(v.toFixed(2))+0);
const deg=(r:number)=>r*180/Math.PI;
/**
 * The checks of a joint, with numbers. `printUp` is the print direction (the bed's up) in the joint's own frame: the part
 * printed as it lies in the model has up = world Z. The play is the profile's value; `nozzle` sets the thinnest wall.
 */
export function jointChecks(kind:JointKind,v:JointValues,play:number,m:JointMeasures,printUp:Vec3,nozzleMm=.4):JointCheck[]{
 const out:JointCheck[]=[],L=JOINT_LIMITS,minWall=Math.max(L.wallMm,3*nozzleMm);
 const c=(key:string,label:string,value:number,unit:JointCheck['unit'],limit:string,state:JointCheck['state'],note:string)=>out.push({key,label,value:Number(value.toFixed(3)),unit,limit,state,note});
 /** Overhang of a face whose outward normal is `n` (joint frame): degrees from vertical, 0 for a face that looks up. */
 const overhang=(n:readonly number[])=>deg(Math.asin(Math.max(0,Math.min(1,-dot(unit(n),printUp)))));
 const wallCheck=(key:string,label:string,value:number|undefined,note:string)=>{if(value===undefined)return;c(key,label,value,'mm',t`at least ${f2(minWall)} mm`,value>=minWall?'ok':value>=minWall*.66?'warn':'fail',note);};
 if(kind==='snap-fit'){
  const free=v.sunk+v.plate+play,upright=Math.abs(dot(printUp,[0,0,1]))>.7,limit=upright?L.strainAcross:L.strainAlong,strain=1.5*v.thickness*v.hook/(free*free);
  c('strain',t('Bending strain of the arm'),strain*100,'%',t`${f2(limit*100)} % (PLA, ${upright?t('across the layers'):t('along the layers')}, assumed)`,strain<=limit?'ok':strain<=limit*1.5?'warn':'fail',
   t`ε = 1.5·t·y/L² = 1.5 × ${f2(v.thickness)} × ${f2(v.hook)} / ${f2(free)}² (free length L from the arm's root to the hook)`);
  c('engagement',t('Hook over the edge'),v.hook-play,'mm',t`at least ${f2(L.engagementMm)} mm`,v.hook-play>=L.engagementMm?'ok':v.hook-play>0?'warn':'fail',t`hook ${f2(v.hook)} − play ${f2(play)}`);
  c('arm',t('Arm thickness'),v.thickness,'mm',t`at least ${f2(2*nozzleMm)} mm (two lines)`,v.thickness>=2*nozzleMm?'ok':'fail',t('thinner arms are not printed as solid lines'));
  if(m.under!==undefined)c('floor',t('First body under the pocket'),m.under-v.sunk,'mm',t`at least ${f2(minWall)} mm`,v.sunk<=0.01||m.under-v.sunk>=minWall?'ok':m.under-v.sunk>.4?'warn':'fail',v.sunk>0.01?t`measured ${f2(m.under)} mm, pocket ${f2(v.sunk)} mm deep`:t('no pocket'));
  if(m.room!==undefined)c('room',t('Room for the hook beyond the second body'),Number.isFinite(m.room)?m.room:999,'mm',t`at least ${f2(v.lip+play)} mm`,m.room>=v.lip+play?'ok':'fail',Number.isFinite(m.room)?t('measured along the arm'):t('open'));
  if(m.plate!==undefined&&Math.abs(m.plate-v.plate)>.05)c('plate',t('Second body thickness'),m.plate,'mm',t`${f2(v.plate)} mm as set`,'warn',t('the hook catches at the thickness as set, not as measured'));
  if(m.gapToSecond!==undefined)c('contact',t('Second body against the face'),m.gapToSecond,'mm','0 mm',m.gapToSecond<=.05?'ok':'warn',t('the arm reaches from the face'));
  wallCheck('wall-x',t('Second body beside the slot, ahead'),m.plus===undefined?undefined:m.plus-(v.thickness+play),t('ahead of the hook'));
  wallCheck('wall-back',t('Second body beside the slot, behind'),m.minus===undefined?undefined:m.minus-(v.hook+play),t('behind the arm, where it bends while snapping in'));
  wallCheck('wall-y',t('Second body beside the slot, sides'),m.left===undefined||m.right===undefined?undefined:Math.min(m.left,m.right)-(v.width/2+play),t('to each side of the arm'));
  // The hook's underside: a ledge `hook` wide that looks down when the arm stands upright.
  const ledge=overhang([0,0,-1]);
  c('hook-overhang',t('Underside of the hook'),ledge,'°',t`at most ${String(L.overhangDeg)}°, or ${f2(L.shortOverhangMm)} mm wide`,ledge<=L.overhangDeg||v.hook<=L.shortOverhangMm?'ok':'warn',t`${f2(v.hook)} mm wide`);
  const side=overhang([1,0,0]);
  c('arm-overhang',t('Arm direction'),Math.max(side,overhang([-1,0,0])),'°',t('the arm stands up from the bed'),upright&&dot(printUp,[0,0,1])>0?'ok':upright?'fail':'warn',upright?dot(printUp,[0,0,1])>0?t('it bends across the layers: the strain limit is halved'):t('the arm hangs down: turn the part'):t('the arm lies along the bed: strongest, but its underside needs support unless the face is on the bed'));
 }else if(kind==='twist-lock'){
  const r=v.diameter/2,z0=v.height-.6-v.lug_height,through=v.height+play+1.2>v.plate;
  c('engagement',t('Lug over the groove floor'),v.lug-play,'mm',t`at least ${f2(L.engagementMm)} mm`,v.lug-play>=L.engagementMm?'ok':'fail',t`lug ${f2(v.lug)} − play ${f2(play)}`);
  c('floor',t('Second body under the groove'),z0-play,'mm',t`at least ${f2(minWall)} mm`,z0-play>=minWall?'ok':z0-play>.4?'warn':'fail',t('holds the lugs when pulled'));
  if(m.radial!==undefined)wallCheck('wall',t('Second body around the groove'),m.radial-(r+v.lug+play),t`measured ${f2(m.radial)} mm from the axis`);
  if(m.plate!==undefined&&v.height>m.plate+.05)c('height',t('Boss height'),v.height,'mm',t`at most ${f2(m.plate)} mm`,'fail',t('the boss would stand out of the second body'));
  c('lug-height',t('Lug height'),v.lug_height,'mm',t`at least ${f2(2*nozzleMm*2)} mm`,v.lug_height>=4*nozzleMm?'ok':'fail',t('bears the pull'));
  // The lugs' flat undersides stand out `lug` from an upright boss: a short overhang.
  const under=overhang([0,0,-1]);
  c('lugs-overhang',t('Underside of the lugs'),under,'°',t`at most ${String(L.overhangDeg)}°, or ${f2(L.shortOverhangMm)} mm wide`,under<=L.overhangDeg||v.lug<=L.shortOverhangMm?'ok':'warn',t`${f2(v.lug)} mm wide; the groove's roof rises at 45°`);
  if(!through)c('bridge',t('Roof of the socket'),v.diameter+2*play,'mm',t`at most ${f2(L.bridgeMm)} mm`,v.diameter+2*play<=L.bridgeMm||overhang([0,0,-1])<1?'ok':'warn',t('a round bridge when the second body prints as it lies; turned over, the socket faces up'));
 }else if(kind==='hinge'){
  const r=v.thick/2,seg=(v.length-(v.knuckles-1)*play)/v.knuckles,cone=r*.55,need=2*(cone+play*Math.SQRT2)+.8;
  c('gap',t('Smallest gap'),play,'mm',t`the profile's play, ${f2(play)} mm`,'ok',t('radial, between knuckles, at the cones (45°: gap·√2 along the axis) and between the halves'));
  c('radius',t('Knuckle radius'),r,'mm',t('at least 1.5 mm'),r>=1.5?'ok':'fail',t('half the body thickness'));
  c('segment',t('Knuckle length'),seg,'mm',t`at least ${f2(need)} mm`,seg>=need?'ok':'fail',t('room for a cone from each side'));
  const rho=Math.hypot(r+play+.4,r),fold=180-2*deg(Math.asin(r/rho));
  c('fold',t('Opens each way'),fold,'°',t('about 90° or more'),fold>=90?'ok':'warn',t('until the corners of the halves meet'));
  if(m.minus!==undefined&&m.plus!==undefined)wallCheck('leaves',t('Narrowest half beside the knuckles'),Math.min(m.minus,m.plus)-(r+play+.4),t('material beyond the room around the knuckles'));
  if(m.left!==undefined&&m.right!==undefined&&v.length>m.left+m.right+.05)c('length',t('Hinge length'),v.length,'mm',t`at most ${f2(m.left+m.right)} mm`,'fail',t('longer than the body along the axis'));
  const axis=Math.abs(dot(printUp,[0,1,0]));
  c('axis',t('Axis lies on the bed'),deg(Math.asin(Math.min(1,axis))),'°','0°',axis<.1&&dot(printUp,[0,0,1])>.9?'ok':'warn',t('print the body with this face up, so the cones and the 45° roofs need no support'));
 }else if(kind==='finger'){
  const seg=v.length/(2*v.fingers-1);
  c('finger-width',t('Finger width'),seg,'mm',t`at least ${f2(minWall)} mm`,seg>=minWall?'ok':seg>=.8?'warn':'fail',t`${String(v.fingers)} fingers across ${f2(v.length)} mm`);
  c('finger-play',t('Slot play per side'),play,'mm',t`at least 0 mm`,play>=0?'ok':'fail',t`slots widened by ${f2(2*play)} mm total`);
  if(m.plate!==undefined&&Math.abs(m.plate-v.depth)>.05)c('plate',t('Second body thickness'),m.plate,'mm',t`${f2(v.depth)} mm as set`,'warn',t('fingers are sized to the depth as set, not as measured'));
  if(m.gapToSecond!==undefined)c('contact',t('Second body against the face'),m.gapToSecond,'mm','0 mm',m.gapToSecond<=.05?'ok':'warn',t('fingers reach across the seam from the face'));
 }else if(kind==='half-lap'){
  c('lap-depth',t('Lap depth'),v.depth,'mm',t`at least ${f2(minWall)} mm`,v.depth>=minWall?'ok':v.depth>=.5?'warn':'fail',t('each body keeps half the joint thickness'));
  c('lap-play',t('Lap play per side'),play,'mm',t`at least 0 mm`,play>=0?'ok':'fail',t`notches widened by ${f2(2*play)} mm total`);
  if(m.under!==undefined)c('remaining',t('Remaining thickness'),m.under-v.depth,'mm',t`at least ${f2(minWall)} mm`,m.under-v.depth>=minWall?'ok':m.under-v.depth>.4?'warn':'fail',t`measured ${f2(m.under)} mm, notch ${f2(v.depth)} mm deep`);
 }else{
  const spread=v.depth*Math.tan(v.angle*Math.PI/180),top=v.width+2*spread;
  c('engagement',t('Flank over the neck'),spread-play/Math.cos(v.angle*Math.PI/180),'mm',t`at least ${f2(L.engagementMm)} mm`,spread-play/Math.cos(v.angle*Math.PI/180)>=L.engagementMm?'ok':'fail',t`depth × tan ${f2(v.angle)}° − play`);
  c('neck',t('Neck width'),v.width,'mm',t('at least 3 mm'),v.width>=3?'ok':'fail',t('the narrowest part of the rail'));
  if(m.plate!==undefined)c('roof',t('Second body over the groove'),m.plate-(v.depth+play),'mm',t`at least ${f2(minWall)} mm`,m.plate-(v.depth+play)>=minWall?'ok':m.plate-(v.depth+play)>.4?'warn':'fail',t`measured ${f2(m.plate)} mm`);
  wallCheck('walls',t('Second body beside the groove'),m.left===undefined||m.right===undefined?undefined:Math.min(m.left,m.right)-(v.width/2+v.depth/2*Math.tan(v.angle*Math.PI/180)+play),t('at half depth'));
  // The rail's flanks face outward and down by the flank angle; the groove's roof faces down.
  const ca=Math.cos(v.angle*Math.PI/180),sa=Math.sin(v.angle*Math.PI/180),flank=Math.max(overhang([0,ca,-sa]),overhang([0,-ca,-sa]));
  c('flanks',t('Flanks of the rail'),flank,'°',t`at most ${String(L.overhangDeg)}°`,flank<=L.overhangDeg+.5?'ok':'fail',t('the rail widens upward by the flank angle'));
  const roofDown=overhang([0,0,-1])>89;
  c('bridge',t('Roof of the groove'),top+2*play,'mm',t`at most ${f2(L.bridgeMm)} mm`,!roofDown||top+2*play<=L.bridgeMm?'ok':'warn',roofDown?t('a bridge when the second body prints as it lies'):t('no bridge in this direction'));
 }
 return out;
}
export function formatChecks(checks:readonly JointCheck[]):string{
 const mark={ok:'ok',warn:t('check'),fail:t('fails')};
 return checks.map(k=>`  ${mark[k.state]} · ${k.label}: ${f2(k.value)}${k.unit==='%'?' %':k.unit==='°'?'°':' mm'} (${k.limit}) · ${k.note}`).join('\n');
}

// Joints in a model ----------------------------------------------------------------------------------------------------------
export interface JointInModel {
 readonly id:string;readonly kind:JointKind;readonly name:string;
 /** The code objects by part. */
 readonly parts:Readonly<Record<number,string>>;
 readonly values:JointValues;
 /** The top-level bodies it sits in: the first, and the second for two-body joints. */
 readonly first?:string;readonly second?:string;
}
const parentOf=(doc:CadDocument,id:string)=>Object.values(doc.nodes).find(n=>n.kind==='boolean'&&n.inputs.includes(id));
function topOf(doc:CadDocument,id:string):string|undefined{let at=id;for(let i=0;i<256;i++){if(doc.roots.includes(at))return at;const p=parentOf(doc,at);if(!p)return undefined;at=p.id;}return undefined;}
const partOf=(program:CodeProgram)=>Number(/^\s*([0-9])/.exec(program.parameters.part??'0')?.[1]??0);
export function jointsInModel(doc:CadDocument):JointInModel[]{
 const byId=new Map<string,{kind:JointKind;parts:Record<number,string>;program:CodeProgram}>();
 for(const node of Object.values(doc.nodes)){
  if(node.kind!=='code')continue;const found=jointOfProgram(node.program);if(!found)continue;
  const entry=byId.get(found.id)??{kind:found.kind,parts:{},program:node.program};entry.parts[partOf(node.program)]=node.id;byId.set(found.id,entry);
 }
 return [...byId].map(([id,e])=>{
  const name=doc.nodes[e.parts[0]??Object.values(e.parts)[0]].name.replace(/ · .*$/,'');
  const first=e.parts[0]!==undefined?topOf(doc,e.parts[0]):undefined,second=e.parts[1]!==undefined&&JOINTS[e.kind].bodies===2?topOf(doc,e.parts[1]):undefined;
  return {id,kind:e.kind,name,parts:e.parts,values:jointValuesOf(e.program,e.kind),...(first?{first}:{}),...(second?{second}:{})};
 });
}
export function findJoint(doc:CadDocument,name:string):JointInModel{
 const all=jointsInModel(doc),key=name.trim().toLowerCase();
 const found=all.find(j=>j.id===name)??all.find(j=>j.name.toLowerCase()===key)??all.find(j=>Object.values(j.parts).includes(name));
 if(!found)throw new Error(all.length?t`There is no joint ${name}; joint list shows them.`:t`There is no joint ${name}; the model has none.`);
 return found;
}
/** The joint a code object belongs to, by the object's id. */
export const jointOfNode=(doc:CadDocument,id:string)=>{const node=doc.nodes[id];return node?.kind==='code'&&jointOfProgram(node.program)?jointsInModel(doc).find(j=>Object.values(j.parts).includes(id)):undefined;};

/** Puts a joint into `doc` (one edit): its code objects placed at the frame, each body a Boolean of itself and its parts. */
export function applyJoint(doc:CadDocument,kind:JointKind,firstBody:string,secondBody:string|undefined,frame:JointFrame,values:JointValues,play:number,name?:string):{id:string;name:string;parts:Record<number,string>;firstRoot:string;secondRoot?:string}{
 const def=JOINTS[kind];checkJointValues(kind,values);
 const top=(id:string|undefined,which:string)=>{if(!id||!doc.roots.includes(id))throw new Error(t`Choose a top-level body as the ${which}.`);const node=doc.nodes[id];if(node.reference||node.role==='hole')throw new Error(t`${node.name} is a reference or a hole; a joint needs a solid body.`);
  if(doc.joints?.some(j=>j.bodyA===id||j.bodyB===id))throw new Error(t('Detach this body’s joints before adding a printed joint'));return id;};
 top(firstBody,t('first body'));if(def.bodies===2){top(secondBody,t('second body'));if(secondBody===firstBody)throw new Error(t('Choose two different bodies.'));}
 const id=newId().replace(/[^A-Za-z0-9_-]/g,'').slice(0,12)||'joint',names=new Set(Object.values(doc.nodes).map(n=>n.name));
 let jointName=name?.trim()||'';
 if(!jointName){let i=1;while(names.has(`${t(def.name)} ${i}`)||jointsInModel(doc).some(j=>j.name===`${t(def.name)} ${i}`))i++;jointName=`${t(def.name)} ${i}`;}
 const source=jointSource(kind,id,values,play),transform={position:frame.origin.map(v=>Number(v.toFixed(6))) as Vec3,rotation:frameRotation(frame),scale:[1,1,1] as Vec3};
 const parts:Record<number,string>={};
 const label=(part:number)=>part===0?t('added'):part===2||def.bodies===1?t('cut'):t('cut out');
 for(const {part,body} of def.parts){
  const nid=newId(),owner=doc.nodes[body==='first'?firstBody:secondBody!];
  doc.nodes[nid]={id:nid,kind:'code',program:{version:2,language:'brickwright-cad-script',parameters:{part:String(part)},source},name:`${jointName} · ${label(part)}`,color:owner.color,transform:structuredClone(transform)} as SolidNode;
  parts[part]=nid;
 }
 // first = union(subtract(first, part 2 or 1), part 0); second = subtract(second, part 1).
 const wrap=(body:string,operation:'union'|'subtract',inputs:string[])=>{
  const node=doc.nodes[body],nid=newId(),index=doc.roots.indexOf(body);
  doc.nodes[nid]={id:nid,kind:'boolean',operation,inputs:[body,...inputs],name:node.name,color:node.color,transform:identityTransform(),...(node.physics?{physics:structuredClone(node.physics)}:{})} as SolidNode;
  doc.nodes[body]={...node,name:uniqueObjectName(t`${node.name} before ${jointName}`,names)};
  if(index>=0)doc.roots.splice(index,1,nid);else{const parent=parentOf(doc,body);if(parent&&parent.kind==='boolean')doc.nodes[parent.id]={...parent,inputs:parent.inputs.map(x=>x===body?nid:x)};}
  return nid;
 };
 // Apply each part according to its declared body and Boolean operation (union or subtract).
 let a=firstBody,b=secondBody;
 const firstSubs=def.parts.filter(p=>p.body==='first'&&p.operation==='subtract').map(p=>parts[p.part]);
 const firstAdds=def.parts.filter(p=>p.body==='first'&&p.operation==='union').map(p=>parts[p.part]);
 if(firstSubs.length)a=wrap(a,'subtract',firstSubs);
 if(firstAdds.length)a=wrap(a,'union',firstAdds);
 if(def.bodies===2&&b){
  const secondSubs=def.parts.filter(p=>p.body==='second'&&p.operation==='subtract').map(p=>parts[p.part]);
  const secondAdds=def.parts.filter(p=>p.body==='second'&&p.operation==='union').map(p=>parts[p.part]);
  if(secondSubs.length)b=wrap(b,'subtract',secondSubs);
  if(secondAdds.length)b=wrap(b,'union',secondAdds);
 }
 // Names: the outermost keeps the body's name; inner Booleans say what they hold.
 for(const nid of Object.keys(doc.nodes)){const n=doc.nodes[nid];if(n.kind==='boolean'&&!doc.roots.includes(nid)&&n.inputs.some(x=>Object.values(parts).includes(x)))doc.nodes[nid]={...n,name:uniqueObjectName(t`${n.name} with ${jointName}`,names)};}
 return {id,name:jointName,parts,firstRoot:a,...(b?{secondRoot:b}:{})};
}
/** Takes a joint out again (one edit): its code objects go, each Boolean left with one input gives way to it. */
export function removeJoint(doc:CadDocument,joint:JointInModel){
 for(const part of Object.values(joint.parts)){
  const parent=parentOf(doc,part);delete doc.nodes[part];
  if(!parent||parent.kind!=='boolean')continue;
  const inputs=parent.inputs.filter(x=>x!==part);
  if(inputs.length>1){doc.nodes[parent.id]={...parent,inputs};continue;}
  const only=inputs[0],grand=parentOf(doc,parent.id),index=doc.roots.indexOf(parent.id);
  doc.nodes[only]={...doc.nodes[only],name:index>=0?parent.name:doc.nodes[only].name};
  if(index>=0)doc.roots.splice(index,1,only);
  else if(grand&&grand.kind==='boolean')doc.nodes[grand.id]={...grand,inputs:grand.inputs.map(x=>x===parent.id?only:x)};
  delete doc.nodes[parent.id];
 }
 // An outer Boolean whose inner one gave way keeps the body's name; the restored body takes it back.
 for(const root of doc.roots){const n=doc.nodes[root];if(n.kind!=='boolean'&&/ before /.test(n.name))doc.nodes[root]={...n,name:n.name.replace(/ before .*$/,'')};}
}
/** A joint's code objects with new values (one edit); optional `playOverride` updates the play value in mm. */
export function setJointValues(doc:CadDocument,joint:JointInModel,values:JointValues,playOverride?:number){
 checkJointValues(joint.kind,values);
 for(const part of Object.values(joint.parts)){
  const node=doc.nodes[part];if(node.kind!=='code')continue;
  const current=/^param (?:play|gap): mm = (-?[\d.]+)/m.exec(node.program.source)?.[1]??'0.2';
  const nextPlay=playOverride!==undefined?playOverride:Number(current);
  doc.nodes[part]={...node,program:{...node.program,source:jointSource(joint.kind,joint.id,values,nextPlay)}};
 }
}

// Test pieces ----------------------------------------------------------------------------------------------------------------
/**
 * A test piece for a joint kind: a row of the joint at the given plays, each pair made like the real part (the same values,
 * the same print direction: the first part stands as on its face, the second lies beside it as it would lie on the first),
 * the play engraved on both. The owner prints it, tries each pair, and picks the play that works best.
 */
export function jointCouponSource(kind:JointKind,values:JointValues,plays:readonly number[]):string{
 const def=JOINTS[kind],v:JointValues={...values};
 // Small pieces: only as much body as each part needs around it.
 if(kind==='snap-fit'){v.plate=Math.min(v.plate,4);}
 if(kind==='dovetail'){v.minus=6;v.plus=6;v.plate=Math.max(v.depth+1.6,Math.min(v.plate,v.depth+2.4));}
 if(kind==='hinge'){v.length=Math.min(v.length,24);v.reach=200;}
 if(kind==='twist-lock'){v.plate=Math.max(v.height+.3,Math.min(v.plate,v.height+3));}
 if(kind==='finger'){v.length=Math.min(v.length,24);v.fingers=Math.min(v.fingers,3);}
 if(kind==='half-lap'){v.width=Math.min(v.width,10);v.span=Math.min(v.span,10);v.depth=Math.min(v.depth,4);}
 const lines=[`// Test piece for the joint "${def.name}" (fit "${findFit(def.fit)!.name}"): plays ${plays.map(num).join(', ')} mm, left to right.`,
  `// Each pair is made like the real part; print it as it lies, try each pair and pick the play that works best.`];
 // A hinge is long as text: one piece in a loop over the plays (forValues), the plays engraved beside it, within the token limit.
 if(kind==='hinge'){
  const leaf=12,width=v.length+8,pitch=width+6,step=plays.length>1?plays[1]-plays[0]:1;
  const terms:Terms=Object.fromEntries([...Object.entries(v).map(([k,x])=>[k,num(x)+(def.parameters.find(q=>q.key===k)?.unit==='scalar'?'':' mm')]),['gap','g * 1 mm']]);
  const p=partsOf(kind,terms),plateBox=`move([0, 0, -${num(v.thick)} / 2], box(${num(2*leaf)}, ${num(width)}, ${num(v.thick)}))`;
  const at=`(g - ${num(plays[0])}) / ${num(step)} * ${num(pitch)} + ${num(width/2)}`;
  const piece=`forValues(g, [${plays.map(num).join(', ')}], move([${at}, 0, ${num(v.thick)}], rotate([0, 0, 90], union(subtract(${plateBox}, ${p.cut}), ${p.add}))))`;
  const labels=plays.map((q,i)=>`move([${num(i*pitch+width/2)}, ${num(leaf/2+1)}, ${num(v.thick)}], extrudeProfile(0.6, text2d("${num(q)}", 3, "sans", "center")))`);
  return lines.join('\n')+'\n'+`return union(${piece},\n  ${labels.join(',\n  ')});\n`;
 }
 const pieces:string[]=[];
 let x=0;
 plays.forEach((play,i)=>{
  const units=Object.fromEntries(def.parameters.map(p=>[p.key,p.unit==='scalar'?'':` ${p.unit}`])),terms:Terms=Object.fromEntries([...Object.entries(v).map(([k,x])=>[k,num(x)+(units[k]??'')]),[playKey(kind),`${num(play)} mm`]]);
  const p=partsOf(kind,terms),label=(at:string,z:number)=>`move(${at.replace(']',`, ${num(z)}]`)}, extrudeProfile(0.6, text2d("${num(play)}", 3, "sans", "center")))`;
  if(kind==='snap-fit'){
   const bx=v.thickness+v.hook+2*play+6,by=v.width+2*play+6,depth=v.sunk+1.6,pitch=Math.max(bx,14)+6,cx=`(${num(v.thickness)} - ${num(v.hook)}) / 2`;
   // A tab of 7 mm on each piece carries the play on its top (the text is a little taller than its size).
   const block=`subtract(move([${cx}, 0, -${num(depth)} / 2], box(${num(bx)}, ${num(by)}, ${num(depth)})), ${p.pocket})`;
   const first=`union(${block}, ${p.add}, move([${cx}, -${num(by/2+3.25)}, -${num(depth)} / 2], box(${num(bx-.4)}, 7.5, ${num(depth)})), ${label(`[${cx}, -${num(by/2+3.5)}]`,0)})`;
   const plateBox=`move([${cx}, 0, ${num(v.plate)} / 2], box(${num(bx)}, ${num(by)}, ${num(v.plate)}))`;
   // The second part lies beside the first, as it lies on it in the model.
   const second=`move([0, ${num(by+14)}, -${num(depth)}], union(subtract(${plateBox}, ${p.cut}), move([${cx}, ${num(by/2+3.25)}, ${num(v.plate)} / 2], box(${num(bx-.4)}, 7.5, ${num(v.plate)})), ${label(`[${cx}, ${num(by/2+3.5)}]`,v.plate)}))`;
   pieces.push(`move([${num(x)}, 0, ${num(depth)}], union(${first}, ${second}))`);x+=pitch;return;
  }
  if(kind==='twist-lock'){
   const size=v.diameter+2*(v.lug+play)+8,base=2,pitch=size+6;
   const first=`union(move([0, 0, -${num(base)} / 2], box(${num(size)}, ${num(size)}, ${num(base)})), ${p.add}, ${label(`[0, -${num(size/2-2)}]`,0)})`;
   // The second part beside the first, on the bed as it lies on the first in the model.
   const second=`move([0, ${num(size+6)}, -${num(base)}], union(subtract(move([0, 0, ${num(v.plate)} / 2], box(${num(size)}, ${num(size)}, ${num(v.plate)})), ${p.cut}), ${label(`[0, -${num(size/2-2)}]`,v.plate)}))`;
   pieces.push(`move([${num(x+size/2)}, 0, ${num(base)}], union(${first}, ${second}))`);x+=pitch;return;
  }
  if(kind==='finger'){
   const len=v.length,th=v.thickness,dep=v.depth,base=8,pitch=len+6;
   const first=`union(move([0, 0, -${num(base/2)}], box(${num(len)}, ${num(th)}, ${num(base)})), ${p.add}, ${label(`[0, 0]`,0)})`;
   const second=`move([0, ${num(th+10)}, -${num(base)}], subtract(move([0, 0, ${num(dep/2)}], box(${num(len+4)}, ${num(th+6)}, ${num(dep)})), ${p.cut}))`;
   pieces.push(`move([${num(x+len/2)}, 0, ${num(base)}], union(${first}, ${second}))`);x+=pitch;return;
  }
  if(kind==='half-lap'){
   const w_=v.width,s_=v.span,d_=v.depth,len=w_+12,pitch=len+6;
   const first=`subtract(move([0, 0, 0], box(${num(len)}, ${num(s_)}, ${num(2*d_)})), ${p.add})`;
   const second=`move([0, ${num(s_+10)}, 0], subtract(move([0, 0, 0], box(${num(w_)}, ${num(s_+12)}, ${num(2*d_)})), ${p.cut}))`;
   pieces.push(`move([${num(x+len/2)}, 0, ${num(d_)}], union(${first}, ${second}, ${label(`[0, -${num(s_/2+3)}]`,d_)}))`);x+=pitch;return;
  }
  const len=v.minus+v.plus,size=v.width+2*v.depth*Math.tan(v.angle*Math.PI/180)+10,pitch=len+6,base=2;
  const first=`union(move([0, 0, -${num(base)} / 2], box(${num(len)}, ${num(size)}, ${num(base)})), ${p.add}, ${label(`[0, -${num(size/2-2)}]`,0)})`;
  const second=`move([0, ${num(size+6)}, -${num(base)}], union(subtract(move([0, 0, ${num(v.plate)} / 2], box(${num(len)}, ${num(size)}, ${num(v.plate)})), ${p.cut}), ${label(`[0, -${num(size/2-2)}]`,v.plate)}))`;
  pieces.push(`move([${num(x+len/2)}, 0, ${num(base)}], union(${first}, ${second}))`);x+=pitch;
 });
 return lines.join('\n')+'\n'+(pieces.length===1?`return ${pieces[0]};\n`:`return union(${pieces.join(',\n  ')});\n`);
}
/** The values a test piece of a joint kind uses when no joint is given: those of a typical part. */
export function couponValuesOf(kind:JointKind,play:number):JointValues{
 if(kind==='snap-fit')return jointDefaults(kind,{plate:3,under:20},play,true);
 if(kind==='twist-lock')return jointDefaults(kind,{plate:6},play,true);
 if(kind==='hinge')return jointDefaults(kind,{plate:4,under:4,left:15,right:15,minus:12,plus:12},play,true);
 if(kind==='finger')return jointDefaults(kind,{plate:3,left:1.5,right:1.5,minus:12,plus:12},play,true);
 if(kind==='half-lap')return jointDefaults(kind,{plate:8,under:8,left:5,right:5,minus:5,plus:5},play,true);
 return jointDefaults(kind,{plate:6,minus:6,plus:6},play,true);
}
export const jointKindOfFit=(fit:string):JointKind|undefined=>JOINT_KINDS.find(k=>JOINTS[k].fit===fit);

// The joint command ---------------------------------------------------------------------------------------------------------
export const JOINT_USAGE='joint kinds | joint list | joint add <snap-fit|twist-lock|hinge|dovetail|finger|half-lap> "first" ["second"] at X,Y,Z normal X,Y,Z [along X,Y,Z] [name "name"] [play <mm>] [<parameter> <value>]… | joint set "joint" [play <mm>] <parameter> <value>… | joint check "joint" | joint remove "joint" | joint coupon "joint"|<kind> [around <mm>]';
const usage=()=>new Error(t`Usage: ${JOINT_USAGE}`);
const quoted=(value:string)=>/^[A-Za-z0-9_.:-]+$/.test(value)?value:JSON.stringify(value);
const vec=(text:string|undefined):Vec3=>{const parts=(text??'').split(',').map(Number);if(parts.length!==3||parts.some(x=>!Number.isFinite(x)))throw usage();return parts as Vec3;};
type Record_=<T>(line:string,commit:()=>T)=>T;
export interface JointCommand {readonly invocation:string;readonly edits:boolean;run(session:CadSession,host?:PrintHost,signal?:AbortSignal,record?:Record_):Promise<string>}
const recorded=<T,>(record:Record_|undefined,line:string,commit:()=>T):T=>record?record(line,commit):commit();
function bodyByName(doc:CadDocument,name:string):string{
 const key=name.trim().toLowerCase(),found=doc.roots.filter(id=>id===name||doc.nodes[id].name.toLowerCase()===key);
 if(found.length!==1)throw new Error(t`Choose one top-level body by its ID or unique name: ${name}`);return found[0];
}
export const playOf=(doc:CadDocument,kind:JointKind)=>fitValue(activeProfile(doc),findFit(JOINTS[kind].fit)!);
export const playText=(doc:CadDocument,kind:JointKind)=>{const v=playOf(doc,kind),profile=activeProfile(doc);return profile?t`play ${f2(v.value)} mm from the profile ${profileLabel(profile)} (${fitSourceText(v)})`:t`play ${f2(v.value)} mm (assumed; no printer profile is active)`;};
/** The print direction in a joint's frame: up = world +Z, the part printed as it lies. */
export const printUpIn=(frame:JointFrame):Vec3=>[frame.x[2],frame.y[2],frame.z[2]];
/** The frame of a joint already in the model, from its added part's placement (the first body's own frame). */
export function frameOfJoint(doc:CadDocument,joint:JointInModel):JointFrame{
 const node=doc.nodes[joint.parts[0]],r=node.transform.rotation.map(v=>v*Math.PI/180);
 const [cx,cy,cz]=r.map(Math.cos),[sx,sy,sz]=r.map(Math.sin);
 // R = Rz·Ry·Rx (matrixEuler's convention); its columns are the frame's axes.
 const m=[cz*cy,cz*sy*sx-sz*cx,cz*sy*cx+sz*sx,sz*cy,sz*sy*sx+cz*cx,sz*sy*cx-cz*sx,-sy,cy*sx,cy*cx];
 return {origin:[...node.transform.position] as Vec3,x:[m[0],m[3],m[6]],y:[m[1],m[4],m[7]],z:[m[2],m[5],m[8]]};
}
async function meshesOf(host:PrintHost|undefined,doc:CadDocument,signal?:AbortSignal){if(!host)return undefined;return (await host.evaluate(doc,signal)).bodies;}
/** The body that lies against the face, along its normal: the first one the ray enters within 1 mm. */
export function bodyAgainst(meshes:readonly PrintMesh[],firstBody:string,frame:JointFrame):string|undefined{
 let best:{id:string;at:number}|undefined;
 for(const mesh of meshes){if(mesh.id===firstBody||mesh.reference||mesh.hole)continue;const span=first(insideAlong(mesh,add(frame.origin,mul(frame.z,-.02)),frame.z));if(span&&span[0]<=1.05&&(!best||span[0]<best.at))best={id:mesh.id,at:span[0]};}
 return best?.id;
}
export function parseJointCommand(session:CadSession,tail:string):JointCommand{
 const tokens=commandTokens(tail),word=(i:number)=>tokens[i]&&!tokens[i].quoted?tokens[i].value.toLowerCase():undefined,doc=session.state.document;
 const action=word(0)??'list';
 const read=(invocation:string,text:()=>string):JointCommand=>({invocation,edits:false,run:async()=>text()});
 if(action==='kinds'&&tokens.length===1)return read('joint kinds',()=>JOINT_KINDS.map(k=>{const d=JOINTS[k];return `${k} · ${t(d.name)} · ${t(d.hint)}\n  ${d.parameters.map(p=>`${p.key} (${t(p.label)}${p.unit==='scalar'?'':`, ${p.unit==='deg'?'°':'mm'}`})`).join(', ')}; ${t`play from the fit “${findFit(d.fit)!.name}”`}`;}).join('\n'));
 if(action==='list'&&tokens.length===1)return read('joint list',()=>{const d=session.state.document,all=jointsInModel(d);if(!all.length)return t('No joints. joint add … makes one.');
  return all.map(j=>`${j.name} · ${t(JOINTS[j.kind].name)} · ${[j.first,j.second].filter(Boolean).map(id=>d.nodes[id!].name).join(' + ')} · ${JOINTS[j.kind].parameters.map(p=>`${p.key} ${f2(j.values[p.key]??NaN)}`).join(', ')} · ${playText(d,j.kind)}`).join('\n');});
 if(action==='add'){
  const kind=jointKind(tokens[1]?.value??'');if(!kind)throw new Error(t`There is no joint kind ${tokens[1]?.value??''}: snap-fit, twist-lock, hinge, dovetail, finger or half-lap.`);
  const def=JOINTS[kind];let i=2;
  const firstName=tokens[i++]?.value;if(!firstName)throw usage();const firstBody=bodyByName(doc,firstName);
  let secondBody:string|undefined;
  if(def.bodies===2&&tokens[i]&&(tokens[i].quoted||!['at','normal','along','name','play'].includes(tokens[i].value.toLowerCase())&&!def.parameters.some(p=>p.key===tokens[i].value)))secondBody=bodyByName(doc,tokens[i++].value);
  let at:Vec3|undefined,normal:Vec3|undefined,along:Vec3|undefined,name:string|undefined,playOverride:number|undefined;const given:Partial<JointValues>={};
  for(;i<tokens.length;i+=2){
   const key=tokens[i].value,value=tokens[i+1]?.value;if(value===undefined)throw usage();
   if(key==='at')at=vec(value);else if(key==='normal')normal=vec(value);else if(key==='along')along=vec(value);else if(key==='name')name=value;
   else if(key==='play'){const n=Number(value);if(!Number.isFinite(n)||n<0||n>2)throw new Error(t('Play takes 0 to 2 mm.'));playOverride=n;}
   else{const p=def.parameters.find(x=>x.key===key);if(!p)throw new Error(t`${def.name} has no parameter ${key}; joint kinds lists them.`);const n=Number(value);if(!Number.isFinite(n))throw usage();given[key]=n;}
  }
  if(!at||!normal)throw new Error(t('Give the point on the face and its normal: at X,Y,Z normal X,Y,Z.'));
  let frame=jointFrame(at,normal,along);
  const invocation=['joint','add',kind,quoted(doc.nodes[firstBody].name),...(secondBody?[quoted(doc.nodes[secondBody].name)]:[]),'at',at.join(','),'normal',normal.join(','),...(along?['along',along.join(',')]:[]),...(name?['name',quoted(name)]:[]),...(playOverride!==undefined?['play',String(playOverride)]:[]),...Object.entries(given).flatMap(([k,v])=>[k,String(v)])].join(' ');
  return {invocation,edits:true,async run(target,host,signal,record){
   const d=target.state.document,revision=target.state.revision,meshes=await meshesOf(host,d,signal);
   let second=secondBody;
   if(def.bodies===2&&!second){if(!meshes)throw new Error(t('Name the second body: this host cannot find the body against the face.'));second=bodyAgainst(meshes,firstBody,frame);if(!second)throw new Error(t('No body lies against this face. Name the second body, or place it against the face.'));}
   const firstMesh=meshes?.find(b=>b.id===firstBody),secondMesh=second?meshes?.find(b=>b.id===second):undefined;
   const placed=centredJoint(kind,frame,firstMesh?measureJoint(kind,frame,firstMesh,secondMesh,given):{});frame=placed.frame;const measures=placed.measures;
   if(def.bodies===2&&kind!=='half-lap'&&secondMesh&&measures.plate===undefined)throw new Error(t`${d.nodes[second!].name} does not lie against this face along its normal.`);
   const play=playOverride!==undefined?playOverride:playOf(d,kind).value,up=printUpIn(frame),upright=Math.abs(up[2])>.7;
   const values=jointDefaults(kind,measures,play,upright,given);
   for(const p of def.parameters)if(values[p.key]===undefined||!Number.isFinite(values[p.key]))throw new Error(t`Give ${p.key}: this host cannot measure the bodies.`);
   if(target.state.revision!==revision)throw new Error(t('The model changed meanwhile. Try again.'));
   let made:ReturnType<typeof applyJoint>={id:'',name:'',parts:{},firstRoot:firstBody};
   recorded(record,invocation,()=>target.editAssembly('Add joint',draft=>{made=applyJoint(draft,kind,firstBody,second,frame,values,play,name);}));
   const nextSelection=target.state.selection.map(id=>id===firstBody?made.firstRoot:second&&id===second&&made.secondRoot?made.secondRoot:id);
   if(nextSelection.some((id,i)=>id!==target.state.selection[i]))target.select(nextSelection);
   const checks=jointChecks(kind,values,play,measures,up,activeProfile(target.state.document)?.nozzleMm);
   return [t`Added ${made.name} (${t(def.name)}): ${[firstBody,second].filter(Boolean).map(id=>d.nodes[id!].name).join(' + ')}; ${playText(target.state.document,kind)}.`,
    t`Values: ${def.parameters.map(p=>`${p.key} ${f2(values[p.key])}`).join(', ')}.`,t('Checks (as the parts lie, printed with world Z up):'),formatChecks(checks)].join('\n');
  }};
 }
 if(action==='set'){
  const joint=findJoint(doc,tokens[1]?.value??''),def=JOINTS[joint.kind],values={...joint.values};let playOverride:number|undefined;
  if(tokens.length<4||tokens.length%2)throw usage();
  for(let i=2;i<tokens.length;i+=2){
   const key=tokens[i].value,n=Number(tokens[i+1].value);
   if(key==='play'){if(!Number.isFinite(n)||n<0||n>2)throw new Error(t('Play takes 0 to 2 mm.'));playOverride=n;continue;}
   const p=def.parameters.find(x=>x.key===key);if(!p)throw new Error(t`${def.name} has no parameter ${key}; joint kinds lists them.`);if(!Number.isFinite(n))throw usage();values[p.key]=n;
  }
  checkJointValues(joint.kind,values);
  return {invocation:['joint','set',quoted(joint.name),...tokens.slice(2).map(x=>quoted(x.value))].join(' '),edits:true,async run(target,_host,_signal,record){
   recorded(record,this.invocation,()=>target.editAssembly('Change joint',draft=>setJointValues(draft,findJoint(draft,joint.id),values,playOverride)));
   const frame=frameOfJoint(target.state.document,joint);
   const effectivePlay=playOverride!==undefined?playOverride:playOf(target.state.document,joint.kind).value;
   return [t`${joint.name}: ${def.parameters.map(p=>`${p.key} ${f2(values[p.key])}`).join(', ')}; ${playText(target.state.document,joint.kind)}.`,formatChecks(jointChecks(joint.kind,values,effectivePlay,{},printUpIn(frame),activeProfile(target.state.document)?.nozzleMm))].join('\n');
  }};
 }
 if(action==='check'){
  const joint=findJoint(doc,tokens[1]?.value??'');if(tokens.length>2)throw usage();
  return {invocation:`joint check ${quoted(joint.name)}`,edits:false,async run(target,host,signal){
   const d=target.state.document,frame=frameOfJoint(d,joint),play=playOf(d,joint.kind).value;
   let measures:JointMeasures={};
   if(host){
    // Measured on the bodies without this joint, as when it was added.
    const without=structuredClone(d) as CadDocument;removeJoint(without,findJoint(without,joint.id));
    const meshes=await meshesOf(host,without,signal),firstId=joint.first?without.roots.find(r=>without.nodes[r].name===d.nodes[joint.first!].name):undefined,secondId=joint.second?without.roots.find(r=>without.nodes[r].name===d.nodes[joint.second!].name):undefined;
    const fm=meshes?.find(b=>b.id===firstId),sm=meshes?.find(b=>b.id===secondId);
    if(fm)measures=measureJoint(joint.kind,frame,fm,sm,joint.values);
   }
   return [t`${joint.name} (${t(JOINTS[joint.kind].name)}), ${playText(d,joint.kind)}${host?'':t('; not measured in this host')}:`,formatChecks(jointChecks(joint.kind,joint.values,play,measures,printUpIn(frame),activeProfile(d)?.nozzleMm))].join('\n');
  }};
 }
 if(action==='remove'){
  const joint=findJoint(doc,tokens[1]?.value??'');if(tokens.length>2)throw usage();
  return {invocation:`joint remove ${quoted(joint.name)}`,edits:true,async run(target,_host,_signal,record){recorded(record,this.invocation,()=>target.editAssembly('Remove joint',draft=>removeJoint(draft,findJoint(draft,joint.id))));return t`Removed ${joint.name}; the bodies are as before it.`;}};
 }
 if(action==='coupon'){
  const what=tokens[1]?.value??'';const kind=jointKind(what);
  const joint=kind&&!tokens[1]?.quoted?undefined:(()=>{try{return findJoint(doc,what);}catch(e){if(kind)return undefined;throw e;}})();
  const k=joint?.kind??kind;if(!k)throw usage();
  let around=playOf(doc,k).value;
  if(word(2)==='around'){around=Number(tokens[3]?.value);if(!(around>=.05&&around<=1))throw new Error(t('A play is between 0.05 and 1 mm.'));}else if(tokens.length>2)throw usage();
  const fit=findFit(JOINTS[k].fit)!,plays=couponPlays(fit.coupon.step,fit.coupon.count,around);
  return {invocation:`joint coupon ${joint?quoted(joint.name):k}${word(2)==='around'?` around ${String(around)}`:''}`,edits:true,async run(target,_host,_signal,record){
   recorded(record,this.invocation,()=>target.addCode({version:2,language:'brickwright-cad-script',parameters:{},source:jointCouponSource(k,joint?.values??couponValuesOf(k,around),plays)},t`Test piece · ${t(JOINTS[k].name)}`,{position:[0,-120,0]}));
   return t`Added a test piece for ${t(JOINTS[k].name)}: plays ${plays.map(f2).join(', ')} mm, left to right. Print it as it lies, try each pair, and give the play that works best: printer pick ${quoted(fit.id)} <mm>.`;
  }};
 }
 throw usage();
}
/** `count` plays `step` apart around `around`, none below 0.05 mm. */
export function couponPlays(step:number,count:number,around:number):number[]{
 const firstPlay=Math.max(.05,around-step*Math.floor(count/2));
 return Array.from({length:count},(_,i)=>Number((firstPlay+i*step).toFixed(3)));
}
