// SPDX-License-Identifier: BSD-3-Clause
/**
 * Fits by name, measured per printer (document version 69). A printed hole comes out smaller and a printed peg larger than
 * modelled, by an amount that depends on the printer, the material and the nozzle. So a script says what a size is for
 * (`param stud_diameter: mm = 4.9 fit "Brick stud";`) and the document's active printer profile says what to model for it.
 * A test piece (coupon) of one fit has a row of sizes around the current value, made like the real part (the same number
 * of circle sides, the same depth, the same print direction); the user prints it, finds the one that fits best and picks
 * it: the profile keeps it as measured, with the date.
 *
 * Without a profile a script keeps its own default. Changing the active profile changes every body that names a fit, in
 * one Undo step, and no script has to change. Built-in start values are marked as assumed.
 *
 * The brick fits had other ids and names until document version 73 (`lego-stud`, `lego-socket`, `technic-pin`; "LEGO stud",
 * "LEGO socket", "Technic pin"). Those are read forever: a script that names a fit by its former name, a profile or a hole
 * that keeps a former id, and a command that gives one. What is written now is the new id, and a document that holds one
 * is version 73, so a reader that knows only the former ids refuses it as too new rather than as broken.
 */
import {t} from './i18n.js';
import type {CadDocument} from './document.js';
import {PRINTABLE_THREAD_DOCUMENT_VERSION} from './document-version.js';
import type {CodeProgram} from './code.js';
import type {CadSession} from './session.js';
import {commandTokens} from './command-arguments.js';
import {couponValuesOf,jointCouponSource,jointKindOfFit} from './print-joints.js';

export const PRINTER_FITS_DOCUMENT_VERSION=69;
/** The plays of printed joints (P37) are fits a profile can hold from this version on. */
export const JOINT_FITS_DOCUMENT_VERSION=71;
/** The brick fits under their own names (brick-stud, brick-socket, brick-pin); the former ids stay readable. */
export const BRICK_FIT_DOCUMENT_VERSION=73;
export const MAX_PRINTER_PROFILES=16;

/** How a test piece is made: like the real part. */
export interface FitCoupon {
 /** Number of sizes in the row and the step between them (mm). */
 readonly count:number;
 readonly step:number;
 /** Sides of each circle, as in the part. */
 readonly sides:number;
 /** Depth of a hole or height of a peg (mm), as in the part. */
 readonly depth:number;
 /** `z`: the axis stands upright on the bed, as studs and sockets; `y`: it lies flat, as brick pin bores in a wall. */
 readonly axis:'z'|'y';
 /** A wider, shallow recess at each mouth of a hole, as the part has (a brick pin's collar). */
 readonly recess?:{readonly diameter:number;readonly depth:number};
}
export interface FitDefinition {
 readonly id:string;
 /** English name as a script writes it; German in the locale. */
 readonly name:string;
 /** A printed hole for a real part, a printed peg for a real hole, or the play of a printed joint (P37: per side,
  * between two printed parts; nominal 0). */
 readonly kind:'hole'|'peg'|'play';
 /** The real part's nominal size (mm). */
 readonly nominalMm:number;
 /** Start value when nothing is measured: assumed, not measured. */
 readonly assumedMm:number;
 readonly coupon:FitCoupon;
 /** What the fit is for, in a few words. */
 readonly description:string;
 /** The id this fit had before document version 73: still read in profiles, holes and commands. */
 readonly formerId?:string;
 /** Names a script or command gave this fit before (English and German): still read. */
 readonly formerNames?:readonly string[];
}
/** The fits a script can name. The brick ones (for LEGO®-compatible bricks and Technic-compatible pins) are built like the
 * UNO case's base and lid. */
export const PRINTER_FITS:readonly FitDefinition[]=Object.freeze([
 {id:'brick-stud',name:'Brick stud',formerId:'lego-stud',formerNames:['LEGO stud','LEGO-Noppe'],kind:'peg',nominalMm:4.8,assumedMm:4.8,coupon:{count:5,step:.1,sides:64,depth:1.8,axis:'z'},description:'A printed stud that holds a brick'},
 {id:'brick-socket',name:'Brick socket',formerId:'lego-socket',formerNames:['LEGO socket','LEGO-Kupplung'],kind:'hole',nominalMm:4.8,assumedMm:4.9,coupon:{count:5,step:.1,sides:32,depth:2.2,axis:'z'},description:'A printed socket that grips a brick stud'},
 {id:'brick-pin',name:'Brick pin hole',formerId:'technic-pin',formerNames:['Technic pin','Technic-Pin'],kind:'hole',nominalMm:4.8,assumedMm:5,coupon:{count:5,step:.1,sides:64,depth:7.8,axis:'y',recess:{diameter:6.4,depth:.8}},description:'A bore for a Technic-compatible brick pin, lying flat as in a wall'},
 {id:'m3-loose',name:'M3 loose',kind:'hole',nominalMm:3,assumedMm:3.4,coupon:{count:5,step:.1,sides:48,depth:5,axis:'z'},description:'A hole an M3 screw passes through freely'},
 {id:'bearing-608',name:'608 bearing press fit',kind:'hole',nominalMm:22,assumedMm:22.1,coupon:{count:5,step:.05,sides:96,depth:7,axis:'z'},description:'A seat that holds a 608 ball bearing (22 mm) by pressing'},
 {id:'dowel-3',name:'3 mm dowel pin',kind:'peg',nominalMm:3,assumedMm:2.9,coupon:{count:5,step:.05,sides:48,depth:6,axis:'z'},description:'A printed pin that goes into a 3 mm drilled hole'},
 // Plays of printed joints (P37, document version 71): per side, between the printed parts. Assumed until measured.
 {id:'snap-fit',name:'Snap fit play',kind:'play',nominalMm:0,assumedMm:.2,coupon:{count:5,step:.05,sides:0,depth:0,axis:'z'},description:'Around a snap arm in its slot'},
 {id:'twist-lock',name:'Twist lock play',kind:'play',nominalMm:0,assumedMm:.25,coupon:{count:5,step:.05,sides:96,depth:0,axis:'z'},description:'Around the boss and lugs of a twist lock'},
 {id:'print-in-place',name:'Print-in-place gap',kind:'play',nominalMm:0,assumedMm:.3,coupon:{count:5,step:.05,sides:64,depth:0,axis:'z'},description:'Between parts printed in place, such as hinge knuckles'},
 {id:'dovetail',name:'Dovetail play',kind:'play',nominalMm:0,assumedMm:.15,coupon:{count:5,step:.05,sides:0,depth:0,axis:'z'},description:'Around a dovetail rail in its groove'},
 // Per-side flank clearance for printed screw threads (document version 105).
 {id:'thread-clearance',name:'Thread clearance',kind:'play',nominalMm:0,assumedMm:.2,coupon:{count:5,step:.05,sides:72,depth:10,axis:'z'},description:'Per-side flank clearance for printed screw threads'},
]);
/** Whether a value suits a fit: near the nominal size, or a play of 0.05 to 1 mm. */
export const fitValueOk=(fit:FitDefinition,value:number)=>Number.isFinite(value)&&(fit.kind==='play'?value>=.05&&value<=1:Math.abs(value-fit.nominalMm)<=Math.max(1,fit.nominalMm*.1));
const nearText=(fit:FitDefinition)=>fit.kind==='play'?t`${t(fit.name)} takes 0.05 to 1 mm.`:t`${t(fit.name)} takes a value near ${String(fit.nominalMm)} mm.`;
/** A fit by id or by name (any case, spaces as given), former ids and names included. */
export function findFit(name:string):FitDefinition|undefined{
 const key=name.trim().toLowerCase();
 return PRINTER_FITS.find(f=>f.id===key||f.name.toLowerCase()===key||t(f.name).toLowerCase()===key)
  ??PRINTER_FITS.find(f=>f.formerId===key||!!f.formerNames?.some(n=>n.toLowerCase()===key));
}
/** A fit by the id a profile or a hole stores: the current one or the former one. */
export const fitById=(id:string):FitDefinition|undefined=>PRINTER_FITS.find(f=>f.id===id||f.formerId===id);
/** Whether a fit named so needs document version 73: one of the brick fits by its new id or name (not by a former one). */
export function needsBrickFitVersion(name:string):boolean{
 const fit=findFit(name),key=name.trim().toLowerCase();
 return !!fit?.formerId&&key!==fit.formerId&&!fit.formerNames!.some(n=>n.toLowerCase()===key);
}
/** Whether a fit named so needs document version 105 (`thread-clearance`). */
export const needsThreadFitVersion=(name:string):boolean=>findFit(name)?.id==='thread-clearance';
/** Stores a fit's value in a profile under its current id; a value kept under the former id goes. */
export function storeFitValue(profile:Pick<PrinterProfile,'fits'>,fit:FitDefinition,value:FitValue){
 profile.fits[fit.id]=value;
 if(fit.formerId)delete profile.fits[fit.formerId];
}

/** A fit's value in a profile. `measured`: picked from a printed test piece, with the date. `assumed`: not measured; with a
 * date it was set by hand that day (the arrow of a fit-bound number in a script, `printer set … by-hand`), without one it is
 * a start value. */
export interface FitValue {readonly value:number;readonly source:'measured'|'assumed';/** yyyy-mm-dd when measured or set by hand. */readonly date?:string}
/** "measured 2026-12-14", "set by hand 2026-12-15" or "assumed". */
export const fitSourceText=(v:FitValue):string=>v.source==='measured'?t`measured ${v.date??''}`.trim():v.date?t`set by hand ${v.date}`:t('assumed');
/** "Bambu Lab A1 PLA": a profile as the panel names it. */
export const profileLabel=(profile:Pick<PrinterProfile,'name'|'material'>):string=>`${profile.name} ${profile.material}`;
/** A fit of a profile set by hand: not measured, with the date. The profile's own date stays that of its last measurement. */
export function setFitByHand(settings:PrinterSettings,profile:string,fit:string,value:number,date:string){
 const found=settings.profiles.find(p=>p.id===profile);if(!found)throw new Error(t`There is no printer profile ${profile}; printer list shows them.`);
 const definition=fitById(fit);if(!definition)throw new Error(t`There is no fit “${fit}”; printer fits lists them.`);
 if(!fitValueOk(definition,value))throw new Error(nearText(definition));
 storeFitValue(found,definition,{value,source:'assumed',date});
}
/** The script objects and holes whose size follows fit `fit` (by id): what changes when its value changes. */
export function fitUsers(doc:CadDocument,fit:string,fitsOf:(program:CodeProgram)=>Readonly<Record<string,string>>|undefined):string[]{
 return Object.values(doc.nodes).filter(node=>node.kind==='code'?Object.values(fitsOf(node.program)??{}).some(name=>findFit(name)?.id===fit):node.kind==='hole'&&!!node.standard.printerFit&&findFit(node.standard.printerFit)?.id===fit).map(node=>node.id);
}
export interface PrinterProfile {
 id:string;
 /** "Bambu Lab A1", "Prusa MK4 0.6". */
 name:string;
 /** PLA, PETG, ASA, …: part of the profile, since it changes the fit. */
 material:string;
 nozzleMm:number;
 /** yyyy-mm-dd: when the profile was made or last measured. */
 date:string;
 /** By fit id; a fit not listed has its assumed value. */
 fits:Record<string,FitValue>;
 note?:string;
}
export interface PrinterSettings {
 /** The profile the model is built for; absent: scripts keep their defaults. */
 active?:string;
 profiles:PrinterProfile[];
}

const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const dateOk=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v);
const textOk=(v:unknown,max=80)=>typeof v==='string'&&!!v.trim()&&v.length<=max;
/** Validates `doc.printers` (checkDocument). */
export function checkPrinterSettings(doc:CadDocument){
 const raw=(doc as {printers?:unknown}).printers;
 if(raw===undefined)return;
 const bad=(why:string)=>new Error(t`Invalid printer profiles: ${why}`);
 if((doc.version as number)<PRINTER_FITS_DOCUMENT_VERSION)throw new Error(t('Printer profiles need document version 69'));
 if(!record(raw)||Object.keys(raw).some(k=>k!=='active'&&k!=='profiles')||!Array.isArray(raw.profiles)||!raw.profiles.length||raw.profiles.length>MAX_PRINTER_PROFILES)throw bad('list');
 const ids=new Set<string>();
 for(const p of raw.profiles){
  if(!record(p)||Object.keys(p).some(k=>!['id','name','material','nozzleMm','date','fits','note'].includes(k)))throw bad('fields');
  if(typeof p.id!=='string'||!/^[A-Za-z0-9_.:-]{1,64}$/.test(p.id)||ids.has(p.id))throw bad('id');ids.add(p.id);
  if(!textOk(p.name)||!textOk(p.material,40)||typeof p.nozzleMm!=='number'||!(p.nozzleMm>=.1&&p.nozzleMm<=2)||!dateOk(p.date)||p.note!==undefined&&!textOk(p.note,200))throw bad(String(p.id));
  if(!record(p.fits))throw bad(`${p.id}.fits`);
  for(const [id,f] of Object.entries(p.fits)){
   const fit=fitById(id);
   if(fit?.formerId&&Object.hasOwn(p.fits,fit.id)&&Object.hasOwn(p.fits,fit.formerId))throw bad(`${p.id}.${id}`);
   if(fit?.formerId&&id===fit.id&&(doc.version as number)<BRICK_FIT_DOCUMENT_VERSION)throw new Error(t('The brick fits under their new names need document version 73'));
   if(!fit||!record(f)||Object.keys(f).some(k=>!['value','source','date'].includes(k))||typeof f.value!=='number'||!fitValueOk(fit,f.value)||(f.source!=='measured'&&f.source!=='assumed')||f.date!==undefined&&!dateOk(f.date))throw bad(`${p.id}.${id}`);
   if(fit.id==='thread-clearance'&&(doc.version as number)<PRINTABLE_THREAD_DOCUMENT_VERSION)throw new Error(t('The thread clearance fit needs document version 111'));
   if(fit.kind==='play'&&(doc.version as number)<JOINT_FITS_DOCUMENT_VERSION)throw new Error(t('The plays of printed joints need document version 71'));
  }
 }
 if(raw.active!==undefined&&!ids.has(String(raw.active)))throw bad('active');
}
/** The value a profile gives a fit: measured or set, else the assumed start value. */
export function fitValue(profile:PrinterProfile|undefined,fit:FitDefinition):FitValue{
 return profile?.fits[fit.id]??(fit.formerId?profile?.fits[fit.formerId]:undefined)??{value:fit.assumedMm,source:'assumed'};
}
export const activeProfile=(doc:Pick<CadDocument,'printers'>):PrinterProfile|undefined=>doc.printers?.profiles.find(p=>p.id===doc.printers!.active);
/** A size as a script parameter's expression. */
export const fitExpression=(value:number)=>`${Number(value.toFixed(4))} mm`;

/**
 * After every change (session commit): every coded body's parameter that names a fit takes the active profile's value as
 * its override; with no active profile the override goes and the script's default holds. `fits` are the compiled
 * programs' parameter→fit names. Returns the bodies changed.
 */
export function applyPrinterFits(doc:CadDocument,fitsOf:(program:CodeProgram)=>Readonly<Record<string,string>>|undefined):string[]{
 const profile=activeProfile(doc),changed:string[]=[];
 for(const [id,node] of Object.entries(doc.nodes)){
  if(node.kind!=='code')continue;
  const named=fitsOf(node.program);if(!named||!Object.keys(named).length)continue;
  const next={...node.program.parameters};
  for(const [parameter,name] of Object.entries(named)){
   const fit=findFit(name);if(!fit)continue;
   if(profile)next[parameter]=fitExpression(fitValue(profile,fit).value);else delete next[parameter];
  }
  if(JSON.stringify(next)!==JSON.stringify(node.program.parameters)){doc.nodes[id]={...node,program:{...node.program,parameters:next}};changed.push(id);}
 }
 // Standard holes with a printer fit: the bore follows the active profile (without one it keeps its last size).
 if(profile)for(const [id,node] of Object.entries(doc.nodes)){
  if(node.kind!=='hole'||!node.standard.printerFit)continue;
  const fit=findFit(node.standard.printerFit),value=fit?fitValue(profile,fit).value:undefined;
  if(value!==undefined&&value!==node.diameter){doc.nodes[id]={...node,diameter:value};changed.push(id);}
 }
 return changed;
}

/** Built-in profiles to start from: the first is assumed values only; the A1 one holds the owner's measured values (P28). */
export function starterProfiles(today:string):PrinterProfile[]{
 return [
  {id:'generic-pla',name:'Generic FDM printer',material:'PLA',nozzleMm:.4,date:today,fits:{},note:'Assumed start values; print the test pieces and pick the best.'},
  {id:'bambu-a1-pla',name:'Bambu Lab A1',material:'PLA',nozzleMm:.4,date:'2026-12-14',note:'Standard mode. Measured with the UNO case coupons.',fits:{
   'brick-stud':{value:4.9,source:'measured',date:'2026-12-14'},'brick-socket':{value:5.1,source:'measured',date:'2026-12-14'},'brick-pin':{value:5.1,source:'measured',date:'2026-12-14'}}},
 ];
}

/** The values of a test piece: `count` sizes around the current one (it in the middle), `step` apart, two decimals. */
export function couponValues(fit:FitDefinition,around:number):number[]{
 const {count,step}=fit.coupon,first=fit.kind==='play'?Math.max(.05,around-step*Math.floor(count/2)):around-step*Math.floor(count/2);
 return Array.from({length:count},(_,i)=>Number((first+i*step).toFixed(3)));
}
const n=(v:number)=>String(Number(v.toFixed(4)));
/**
 * A test piece for a fit as CAD Script: the sizes in a row along X, each with its value engraved beside it (raised 0.6 mm),
 * made like the real part. Upright holes go through a bar as deep as the fit; flat ones (`y`) through a wall standing on
 * the bed, as in a case wall; pegs stand on a base plate.
 */
export function couponSource(fit:FitDefinition,values:readonly number[]):string{
 // A joint's play: the joint itself at each play, made like the real part (print-joints.ts).
 const joint=jointKindOfFit(fit.id);
 if(joint)return jointCouponSource(joint,couponValuesOf(joint,values[Math.floor(values.length/2)]),values);
 if(fit.id==='thread-clearance'){
  const pitch=24,band=6,depth=fit.coupon.depth,sides=fit.coupon.sides,width=pitch*values.length;
  const boltGap=Math.max(.05,Math.min(...values)),x=(i:number)=>n(pitch/2+i*pitch);
  const holes=values.map((v,i)=>`move([${x(i)}, 0, 0], thread(16, 3, ${n(depth)}, {type: "internal", angle: 90, clearance: ${n(Math.max(0,2*v-boltGap))}, ends: "both", segments: ${sides}}))`).join(', ');
  const labels=values.map((v,i)=>`move([${x(i)}, ${n(-(pitch/2+band/2))}, ${n(depth)}], extrudeProfile(0.6, text2d("${n(v)}", 3, "sans", "center")))`).join(', ');
  return `// Test piece for the fit "${fit.name}" (per-side flank clearance, M16x3 printable 45-deg flanks): ${values.map(n).join(', ')} mm, left to right.\n`
   +`// Print both the test bolt and the nut bar as they lie, try the bolt in each nut, and pick the smoothest fit without wobble.\n`
   +`let bolt = union(move([-16, 0, 3.5], cylinder(10, 7, 6)), move([-16, 0, 6.5], thread(16, 3, 18.5, {angle: 90, clearance: ${n(boltGap)}, ends: "end", segments: ${sides}})));\n`
   +`let bar = move([${n(width/2)}, ${n(-band/2)}, ${n(depth/2)}], box(${n(width)}, ${n(pitch+band)}, ${n(depth)}));\n`
   +`let nuts = subtract(bar, union(${holes}));\n`
   +`let labels = union(${labels});\n`
   +`return union(bolt, nuts, labels);\n`;
 }
 const {sides,depth,axis}=fit.coupon,max=Math.max(...values),pitch=Math.max(max+4,8),width=pitch*values.length,band=5;
 const x=(i:number)=>n(pitch/2+i*pitch);
 const labels=(y:number,z:number)=>`let labels = union(${values.map((v,i)=>`move([${x(i)}, ${n(y)}, ${n(z)}], extrudeProfile(0.6, text2d("${n(v)}", 3, "sans", "center")))`).join(', ')});\n`;
 // The recess at both mouths, as wide and deep as in the part, centred on each hole.
 const recesses=(at:readonly (readonly [number,number])[],along:'y'|'z')=>!fit.coupon.recess?'':at.flatMap(([a,b])=>[-1,1].map(side=>{const r=fit.coupon.recess!,c=side*(depth/2-r.depth/2+.1);
  return along==='y'?`, move([${n(a)}, ${n(c)}, ${n(b)}], rotate([90, 0, 0], cylinder(${n(r.diameter/2)}, ${n(r.depth+.2)}, ${sides})))`:`, move([${n(a)}, ${n(b)}, ${n(depth/2+c)}], cylinder(${n(r.diameter/2)}, ${n(r.depth+.2)}, ${sides}))`;})).join('');
 const head=`// Test piece for the fit "${fit.name}" (${fit.kind}, nominal ${n(fit.nominalMm)} mm): ${values.map(n).join(', ')} mm, left to right.\n`
  +`// Made like the real part: ${sides} sides, ${n(depth)} mm ${fit.kind==='peg'?'high':'deep'}, ${axis==='z'?'upright':'lying flat'}. Print it as it lies.\n`;
 if(fit.kind==='peg'){
  // Base plate: the pegs on its back half, the values on its front band.
  const base=2,deep=pitch+band;
  return head+`let base = move([${n(width/2)}, ${n(-band/2)}, ${n(base/2)}], box(${n(width)}, ${n(deep)}, ${base}));\n`
   +`let pegs = union(${values.map((v,i)=>`move([${x(i)}, 0, ${n(base+depth/2)}], cylinder(${n(v/2)}, ${n(depth)}, ${sides}))`).join(', ')});\n`
   +labels(-(pitch/2+band/2),base)+`return union(base, pegs, labels);\n`;
 }
 if(axis==='y'){
  // A wall standing on the bed, the bores through it along Y; a foot in front carries the values.
  const height=max+6;
  return head+`let wall = move([${n(width/2)}, 0, ${n(height/2)}], box(${n(width)}, ${n(depth)}, ${n(height)}));\n`
   +`let bores = union(${values.map((v,i)=>`move([${x(i)}, 0, ${n(height/2)}], rotate([90, 0, 0], cylinder(${n(v/2)}, ${n(depth+1)}, ${sides})))`).join(', ')}${recesses(values.map((_,i)=>[Number(x(i)),height/2]),'y')});\n`
   +`let foot = move([${n(width/2)}, ${n(-(depth/2+band/2))}, 0.5], box(${n(width)}, ${n(band)}, 1));\n`
   +labels(-(depth/2+band/2),1)+`return union(subtract(wall, bores), foot, labels);\n`;
 }
 // Upright holes through a bar as deep as the fit; the values on the bar's front band.
 const deep=pitch+band;
 return head+`let bar = move([${n(width/2)}, ${n(-band/2)}, ${n(depth/2)}], box(${n(width)}, ${n(deep)}, ${n(depth)}));\n`
  +`let holes = union(${values.map((v,i)=>`move([${x(i)}, 0, ${n(depth/2)}], cylinder(${n(v/2)}, ${n(depth+1)}, ${sides}))`).join(', ')}${recesses(values.map((_,i)=>[Number(x(i)),0]),'z')});\n`
  +labels(-(pitch/2+band/2),depth)+`return union(subtract(bar, holes), labels);\n`;
}

// The printer command: terminal, MCP cad_run_commands and the CLI run.
export const PRINTER_USAGE='printer [list] | printer fits | printer add "name" [material <name>] [nozzle <mm>] [from generic-pla|bambu-a1-pla] | printer use "name"|none | printer remove "name" | printer set "fit" <mm> [measured|by-hand|assumed] | printer coupon "fit" [around <mm>] | printer pick "fit" <mm>';
const usage=()=>new Error(t`Usage: ${PRINTER_USAGE}`);
const today=()=>new Date().toISOString().slice(0,10);
const quoted=(value:string)=>/^[A-Za-z0-9_.:-]+$/.test(value)?value:JSON.stringify(value);
const fitName=(fit:FitDefinition)=>t(fit.name);
function profileByName(doc:CadDocument,name:string):PrinterProfile{
 const list=doc.printers?.profiles??[],key=name.trim().toLowerCase();
 const found=list.find(p=>p.id===name)??list.find(p=>p.name.toLowerCase()===key);
 if(!found)throw new Error(t`There is no printer profile ${name}; printer list shows them.`);
 return found;
}
function fitByName(name:string):FitDefinition{const fit=findFit(name);if(!fit)throw new Error(t`There is no fit “${name}”; printer fits lists them.`);return fit;}
/** One line per fit of a profile: value, measured or assumed, date. */
export function formatProfile(profile:PrinterProfile,active:boolean):string{
 const head=t`${profile.name} · ${profile.material} · nozzle ${String(profile.nozzleMm)} mm · ${profile.date}${active?t` (active)`:''}`;
 return [head,...PRINTER_FITS.map(fit=>{const v=fitValue(profile,fit);return `  ${fitName(fit)}: ${fitExpression(v.value)} · ${fitSourceText(v)}`;})].join('\n');
}
export function formatFits():string{
 return [t('Fits a script can name (param d: mm = 4.9 fit "Brick stud";):'),...PRINTER_FITS.map(f=>`  ${fitName(f)} · ${f.kind==='hole'?t('hole'):f.kind==='peg'?t('peg'):t('play')} · ${f.kind==='play'?t`assumed ${String(f.assumedMm)} mm per side`:t`nominal ${String(f.nominalMm)} mm, assumed ${String(f.assumedMm)} mm`} · ${t(f.description)}`)].join('\n');
}
export interface PrinterCommand {readonly invocation:string;readonly edits:boolean;run(session:CadSession):string}
/** Parses `printer …`; nothing changes until run. */
export function parsePrinterCommand(session:CadSession,tail:string):PrinterCommand{
 const tokens=commandTokens(tail),word=(i:number)=>tokens[i]&&!tokens[i].quoted?tokens[i].value.toLowerCase():undefined,doc=session.state.document;
 const action=word(0)??'list';
 const read=(text:string):PrinterCommand=>({invocation:`printer ${action}`,edits:false,run:()=>text});
 if(action==='list'&&tokens.length<=1){
  const list=doc.printers?.profiles??[];
  return {invocation:'printer list',edits:false,run(target){const d=target.state.document;return list.length?(d.printers?.profiles??[]).map(p=>formatProfile(p,p.id===d.printers?.active)).join('\n')+(d.printers?.active?'':'\n'+t('No profile is active: scripts keep their own defaults.')):t('No printer profiles. printer add "name" makes one; scripts keep their own defaults until then.');}};
 }
 if(action==='fits'&&tokens.length===1)return read(formatFits());
 if(action==='add'){
  const name=tokens[1]?.value;if(!name||!name.trim()||name.length>80)throw usage();
  let material='PLA',nozzle=.4,from:PrinterProfile|undefined;
  for(let i=2;i<tokens.length;i+=2){
   const key=word(i),value=tokens[i+1]?.value;if(value===undefined)throw usage();
   if(key==='material'){if(!value.trim()||value.length>40)throw usage();material=value;}
   else if(key==='nozzle'){nozzle=Number(value);if(!(nozzle>=.1&&nozzle<=2))throw usage();}
   else if(key==='from'){from=starterProfiles(today()).find(p=>p.id===value)??doc.printers?.profiles.find(p=>p.id===value||p.name.toLowerCase()===value.toLowerCase());if(!from)throw new Error(t`There is no profile ${value} to start from: generic-pla, bambu-a1-pla or one of the model's.`);}
   else throw usage();
  }
  const invocation=['printer','add',quoted(name),'material',quoted(material),'nozzle',String(nozzle),...(from?['from',quoted(from.id)]:[])].join(' ');
  return {invocation,edits:true,run(target){
   target.addPrinterProfile({name:name.trim(),material,nozzleMm:nozzle,date:today(),fits:structuredClone(from?.fits??{}),...(from?.note?{note:from.note}:{})});
   return t`Added the printer profile ${name.trim()} (${material}, nozzle ${String(nozzle)} mm); it is active. Scripts that name a fit now take its values.`;
  }};
 }
 if(action==='use'){
  const name=tokens[1]?.value;if(!name||tokens.length>2)throw usage();
  if(word(1)==='none')return {invocation:'printer use none',edits:true,run(target){target.editPrinters('Use printer profile',s=>{delete s.active;});return t('No printer profile is active: scripts keep their own defaults.');}};
  const profile=profileByName(doc,name);
  return {invocation:`printer use ${quoted(profile.id)}`,edits:true,run(target){target.editPrinters('Use printer profile',s=>{s.active=profile.id;});return t`The model is now built for ${profile.name}.`;}};
 }
 if(action==='remove'){
  const name=tokens[1]?.value;if(!name||tokens.length>2)throw usage();const profile=profileByName(doc,name);
  return {invocation:`printer remove ${quoted(profile.id)}`,edits:true,run(target){target.editPrinters('Remove printer profile',s=>{s.profiles=s.profiles.filter(p=>p.id!==profile.id);});return t`Removed the printer profile ${profile.name}.`;}};
 }
 if(action==='set'||action==='pick'){
  const fit=fitByName(tokens[1]?.value??''),value=Number(tokens[2]?.value);
  if(!fitValueOk(fit,value))throw new Error(nearText(fit));
  // Set by hand: not measured, with the date (an assumed value that has a date).
  const how=action==='pick'?'measured':word(3)===undefined?'measured':word(3)==='measured'||word(3)==='assumed'||word(3)==='by-hand'?word(3)!:(()=>{throw usage();})();
  if(tokens.length>(action==='pick'?3:4))throw usage();
  const active=activeProfile(doc);if(!active)throw new Error(t('No printer profile is active: printer add "name" or printer use "name" first.'));
  const date=today(),stored:FitValue={value,source:how==='measured'?'measured':'assumed',...(how==='assumed'?{}:{date})};
  return {invocation:`printer ${action} ${quoted(fit.id)} ${String(value)}${action==='set'?` ${how}`:''}`,edits:true,run(target){
   target.editPrinters(action==='pick'?'Set fit from test piece':how==='by-hand'?'Set fit by hand':'Edit printer profile',s=>{const p=s.profiles.find(x=>x.id===active.id)!;storeFitValue(p,fit,stored);if(how==='measured')p.date=date;});
   return t`${active.name}: ${fitName(fit)} is ${fitExpression(value)} (${fitSourceText(stored)}). Every script that names it follows.`;
  }};
 }
 if(action==='coupon'){
  const fit=fitByName(tokens[1]?.value??'');let around=fitValue(activeProfile(doc),fit).value;
  if(word(2)==='around'){around=Number(tokens[3]?.value);if(!fitValueOk(fit,around))throw usage();}
  else if(tokens.length>2)throw usage();
  const values=couponValues(fit,around);
  return {invocation:`printer coupon ${quoted(fit.id)} around ${String(around)}`,edits:true,run(target){
   target.addCode({version:1,language:'brickwright-cad-script',parameters:{},source:couponSource(fit,values)},t`Test piece · ${fitName(fit)}`,{position:[0,-80,0]});
   return t`Added a test piece for ${fitName(fit)}: ${values.map(v=>fitExpression(v)).join(', ')}, left to right. Print it as it lies, try the real part in each, and give the one that fits best: printer pick ${quoted(fit.id)} <mm>.`;
  }};
 }
 throw usage();
}

export const PRINTER_PROFILE_FILE_FORMAT='crispcad-printer-profile';
/** Serializes one printer profile as a portable JSON file for sharing between projects (P28b). */
export function serializePrinterProfile(profile:PrinterProfile):string{
 const {id:_,...rest}=profile;
 return JSON.stringify({format:PRINTER_PROFILE_FILE_FORMAT,version:1,profile:rest},null,2)+'\n';
}
/** Parses and validates a shared printer profile JSON file, canonicalizing any former fit IDs. */
export function parsePrinterProfileJson(text:string):Omit<PrinterProfile,'id'>{
 if(typeof text!=='string'||text.length>65536)throw new Error(t('Invalid printer profile file.'));
 let raw:unknown;
 try{raw=JSON.parse(text);}catch{throw new Error(t('Invalid printer profile file.'));}
 if(!record(raw)||raw.format!==PRINTER_PROFILE_FILE_FORMAT||raw.version!==1||!record(raw.profile))throw new Error(t('Invalid printer profile file.'));
 const p=raw.profile;
 if(!textOk(p.name)||!textOk(p.material,40)||typeof p.nozzleMm!=='number'||!(p.nozzleMm>=.1&&p.nozzleMm<=2)||!dateOk(p.date)||(p.note!==undefined&&!textOk(p.note,200))||!record(p.fits)){
  throw new Error(t('Invalid printer profile file.'));
 }
 const fits:Record<string,FitValue>={};
 for(const [id,f] of Object.entries(p.fits)){
  const fit=fitById(id);
  if(!fit||!record(f)||Object.keys(f).some(k=>!['value','source','date'].includes(k))||typeof f.value!=='number'||!fitValueOk(fit,f.value)||(f.source!=='measured'&&f.source!=='assumed')||(f.date!==undefined&&!dateOk(f.date))){
   throw new Error(t`Invalid fit value in printer profile: ${id}`);
  }
  fits[fit.id]={value:f.value,source:f.source,...(f.date!==undefined?{date:f.date as string}:{})};
 }
 return {name:(p.name as string).trim(),material:(p.material as string).trim(),nozzleMm:p.nozzleMm,date:p.date as string,fits,...(p.note!==undefined?{note:(p.note as string).trim()}:{})};
}
