#!/usr/bin/env node
// SPDX-License-Identifier: BSD-3-Clause
// Headless CLI over the shared command registry. It reuses the MCP host, so it
// has the same writer lock, validation, size limits and atomic history append.
import {resolve,basename,dirname,join} from 'node:path';
import {mkdir,readFile,writeFile,stat} from 'node:fs/promises';
import {t,setLocale,getLocale,bambuSliceProblem} from '@brickwright/cad-core';
import {packLdrawModel} from '@brickwright/cad-geometry';
import {createCodeHost} from '../mcp/host.mjs';
import {repairUsage,runRepair} from './repair.mjs';
import {checkPrinter,gcodeFileName,printerSerial,sendToBambu} from './bambu-client.mjs';

const usage=()=>t('CrispCAD CLI\nnode apps/cli/crispcad.mjs commands\nnode apps/cli/crispcad.mjs run <project.bcad> "<command>" ["<command>" ...] [--dry-run] [--out <directory>]\nnode apps/cli/crispcad.mjs inspect|interference|printability|measure <project.bcad>\nnode apps/cli/crispcad.mjs drawing <project.bcad> <out.pdf|out.svg|out.dxf> [--sheet <id or title>] [--scale 1:2] [--mesh] [--no-dimensions] [--dxf r12|r2000] [--no-hidden] [--zones]\nnode apps/cli/crispcad.mjs manufacturing <project.bcad> [--process fdm|cnc|laser|molding|sheet-metal] [--tool <mm>] [--axes +z,+x] [--depth-ratio <n>] [--min-drill <mm>] [--dogbones] [--pull +z] [--draft <deg>] [--min-wall <mm>] [--max-wall <mm>] [--variation <fraction>] [--min-radius <mm>] [--max-radius <mm>] [--edge-break none|external|internal|all] [--bend-ratio <n>] [--flange <n>] [--k-factor <n>] [--mesh]\nnode apps/cli/crispcad.mjs materials <project.bcad> [--exact]\nnode apps/cli/crispcad.mjs blends <project.bcad>\nnode apps/cli/crispcad.mjs evidence <project.bcad> [<file.step>]\nnode apps/cli/crispcad.mjs step <project.bcad> <file.step>\nnode apps/cli/crispcad.mjs import <project.bcad> <file.step|file.igs|part.cadcode|model.kcad.ts|model.kcad.js|model.scad|model.jscad> [--dry-run]\nnode apps/cli/crispcad.mjs mechanism <project.bcad> [joint] [--range <from>,<to>] [--steps <n>] [--clearance <mm>]\nnode apps/cli/crispcad.mjs assembly <project.bcad>\nOptions: --locale en|de. Output is JSON on stdout. measure, blends, evidence, step, import and the commands fillet, chamfer, shell and recompute exact use the exact B-rep kernel; --out writes files that commands produce, such as export step.\n')
 +t('node apps/cli/crispcad.mjs call [<project.bcad>] <tool> [\'<json>\'] [--out <directory>]\n')
 +t('node apps/cli/crispcad.mjs render <project.bcad> <out.png> [--views iso,top,front,right,back,left,bottom] [--size <px>] [--objects <id>,<id>...]\n')
 +repairUsage()
 +t('node apps/cli/crispcad.mjs stl <project.bcad> <out.stl> [--notes "<modification notes>"]\n')
 +t('node apps/cli/crispcad.mjs 3mf <project.bcad> <out.3mf> [--notes "<modification notes>"]\n')
 +t('node apps/cli/crispcad.mjs slice <project.bcad> <out.gcode|out.gcode.3mf> [--printer bambu-a1|bambu-p1s|prusa-mk3s|prusa-mini|creality-ender3|generic-marlin|generic-klipper] [--layer <mm>] [--walls <n>] [--infill <percent>] [--supports] [--nozzle-temp <C>] [--bed-temp <C>] [--objects <id>,<id>...]\n')
 +t('node apps/cli/crispcad.mjs print <project.bcad> <printer address> [--start] [--name <file>] [--code-file <file>] [--serial <number>] [the options of slice]: slices for a Bambu Lab printer in the local network and stores the file on it; only --start prints it, so clear the bed first. The LAN access code is asked for, or read from --code-file or BAMBU_ACCESS_CODE.\n')
 +t('node apps/cli/crispcad.mjs bom <project.bcad> [--exact] [--csv <out.csv>]\n')
 +t('node apps/cli/crispcad.mjs instructions <project.bcad> <out.pdf> [--locale de] [--paper a4|a5|letter] [--white] [--dpi <72..300>] [--per-page 1|2|auto] [--title <text>] [--non-commercial]: the building instructions booklet; run <project.bcad> "steps new" makes steps to order by hand\n')
 +t('node apps/cli/crispcad.mjs obj <project.bcad> <out.obj> (writes out.obj and out.mtl)\n')
 +t('node apps/cli/crispcad.mjs urdf <project.bcad> <out.urdf.zip> [--objects <id>,<id>...] (URDF mechanism and link STL meshes in metres)\n')
 +t('node apps/cli/crispcad.mjs mjcf <project.bcad> <out.mjcf.zip> [--objects <id>,<id>...] (MuJoCo MJCF mechanism with closed-loop equalities and STL meshes in metres)\n')
 +t('node apps/cli/crispcad.mjs sdf <project.bcad> <out.sdf.zip> [--objects <id>,<id>...] (SDFormat 1.9 mechanism with closed loops and STL meshes in metres)\n')
 +t('stl, 3mf and obj take [--objects <id>,<id>...] for some bodies only. import also reads <file.stl|file.obj|file.ply|file.3mf> as mesh bodies (an OBJ with the .mtl beside it), up to 16 MiB; drawing also writes .dwg.\n')
 +t('node apps/cli/crispcad.mjs dat <project.bcad> <out.dat> [--objects <id>,<id>...] [--title <text>] [--author <name>] [--license <text>] (LDraw part). import also reads LDraw models <file.ldr|file.mpd|file.dat> [--by-colour] [--non-commercial] [--credits <out.txt>], with sub-models beside them; run <project.bcad> "ldraw part 3001" inserts a library part. LDraw files come from LDRAW_LIB or [--ldraw-lib <complete.zip|folder>], or with [--online] from the online mirror.\n')
 +t('node apps/cli/crispcad.mjs sweep <project.bcad> [<parameter> <values> [by <parameter> <values>]] [--interference] [--clearance <mm>] [--printability] [--format json|csv] [--csv <out.csv>] (values: 10,15,20 or 10..30 [step 5|count 5]; no parameter lists them)\n')
 +t('node apps/cli/crispcad.mjs diff <a.bcad> <b.bcad> [--no-geometry] | diff <project.bcad> --revision <serial> [--no-geometry]\n')
 +t('Drawing sheets by command: run <project.bcad> "drawing new <body>", then "drawing dimension \\"sheet\\" <kind> <from> [<to>] at X,Y" or "drawing dimension \\"sheet\\" ordinate|baseline x|y <origin> <anchor>… at X,Y" (drawing anchors \\"sheet\\" lists the anchors; on an assembly sheet, the edges and circles of every body).\n')
 +t('node apps/cli/crispcad.mjs source get <project.bcad> [<out.txt>] | source apply <project.bcad> <source.txt> [--dry-run]\n')
 +t('import <project.bcad> <part.step> --features reads a STEP part into features (holes, pockets, bosses, fillets, chamfers, each with parameters) where they give the imported shape back; the rest stays the imported shape.\n')
 +t('run and source apply refuse a change that removes bodies or parts of a script; name them to allow it: --accept-loss <id or name>,<…> "<reason>" (kept in the history). Every command stops after 120 s without a change; --time-limit <s> sets another limit.\n')
 +t('Requirements kept in the model: run <project.bcad> "require size x max 88 Base" adds one, "require check" names broken ones (each says if it used the mesh, the exact body or the model); every run answer and sweep case reports them.\n')
 +t('printability takes [--nozzle <mm>] [--min-wall <mm>] [--max-overhang <deg>] [--max-bridge <mm>] [--bed X,Y,Z] [--all-overhangs]; interference takes [--min-volume <mm³>] [--clearance <mm>] [--references]. call runs any MCP tool by name with JSON arguments (expectedRevision is filled in when missing) and writes returned files with --out.\n')
 +t('run also takes [--file <commands.txt|->] (skipping blank and # or // comment lines). import of .cadcode/.scad/.jscad takes [--name "<name>"], repeatable [--param key=value], multiple files, or [--manifest <parts.json|->] (JSON array of {file, name?, params?}) in one validation pass. stl and 3mf take [--first-layer-bevel <mm>] and [--per-object] (writing one file per solid body into the output directory). arrange <project.bcad> [bodies…] [--bed X,Y] [--gap <mm>] [--margin <mm>] [--no-rotate] [--export-3mf <dir>] [--first-layer-bevel <mm>] packs bodies onto build plates. printability and interference take [--strict] to exit with code 2 when any issue is found.\n');
const argv=process.argv.slice(2),positional=[];let dryRun=false,outDir,materialsExact=false,notes,objectIds,csvPath,format,sweepChecks={},diffRevision,noGeometry=false;let acceptLoss,commandSeconds,recogniseFeatures=false;let commandFile,importName,importManifest,perObject=false,strictCheck=false,export3mfDir;const importParams={},arrangeOptions={};
// Keep existing host commands and read-only review verbs independent.
const action=argv[0]==='--locale'?argv[2]:argv[0]?.startsWith('--locale=')?argv[1]:argv[0];
if(action==='repair'){
 await runRepair(argv);
}else if(['build','variants','validate','clearance','simulate','manufacture','export','explode','animate'].includes(action)||
   action==='render'&&argv.some(a=>['--studio','--path','--at','--section','--transparent','--perspective','--explode'].includes(a.split('=')[0]))){
 const {runEngineering}=await import('./engineering.mjs');
 await runEngineering(argv);
}else{
// Options of the review verbs (printability, interference, render).
// The user's word that the use is not commercial (imports and exports of -NC licensed parts).
let nonCommercial=false;
// The first-layer bevel of stl and 3mf exports (mm).
let firstLayerBevelMm;
const ldraw={},ldrawHeader={};let ldrawLibrary,creditsPath;
const printability={},interference={},render={},booklet={};
const slice={},printer={},sliceNumbers={'--layer':'layerMm','--walls':'walls','--infill':'infillPercent','--nozzle-temp':'nozzleC','--bed-temp':'bedC'};
// Manufacturing check options (read-only; the CLI's "manufacturing" verb).
const drawing={},check={},mechanism={},numberOptions={'--bend-ratio':'minBendRadiusRatio','--flange':'minFlangeThicknesses','--k-factor':'kFactor','--tool':'toolDiameterMm','--min-wall':'minWallMm','--min-radius':'minRadiusMm','--max-radius':'maxRadiusMm','--nozzle':'nozzleMm','--min-hole':'minHoleMm','--min-drill':'minDrillMm','--depth-ratio':'maxPocketDepthRatio','--draft':'minDraftDeg','--max-wall':'maxWallMm','--variation':'wallVariation'};
for(let i=0;i<argv.length;i++){
 if(argv[i]==='--locale'&&['en','de'].includes(argv[i+1]))setLocale(argv[++i]);
 else if(argv[i]==='--dry-run')dryRun=true;
 else if(argv[i]==='--features')recogniseFeatures=true;
 else if(argv[i]==='--accept-loss'&&argv[i+1]&&argv[i+2]){acceptLoss={bodies:argv[++i].split(',').map(v=>v.trim()).filter(Boolean),reason:argv[++i]};}
 else if(argv[i]==='--time-limit'&&Number(argv[i+1])>0)commandSeconds=Number(argv[++i]);
 else if(argv[i]==='--non-commercial')nonCommercial=true;
 else if(argv[i]==='--first-layer-bevel'&&Number(argv[i+1])>=0)firstLayerBevelMm=Number(argv[++i]);
 else if(argv[i]==='--file'&&argv[i+1])commandFile=argv[++i];
 else if(argv[i]==='--name'&&argv[i+1]){const n=argv[++i];importName=printer.name=n;}
 else if(argv[i]==='--manifest'&&argv[i+1])importManifest=argv[++i];
 else if(argv[i]==='--param'&&argv[i+1]){const entry=argv[++i],eq=entry.indexOf('=');if(eq<=0||eq===entry.length-1){process.stderr.write(t`Invalid --param (use key=value): ${entry}\n`);process.exit(1);}importParams[entry.slice(0,eq).trim()]=entry.slice(eq+1).trim();}
 else if(argv[i]==='--per-object')perObject=true;
 else if(argv[i]==='--strict')strictCheck=true;
 else if(argv[i]==='--gap'&&argv[i+1])arrangeOptions.gapMm=Number(argv[++i]);
 else if(argv[i]==='--margin'&&argv[i+1])arrangeOptions.marginMm=Number(argv[++i]);
 else if(argv[i]==='--no-rotate')arrangeOptions.allowRotate=false;
 else if(argv[i]==='--export-3mf'&&argv[i+1])export3mfDir=resolve(argv[++i]);
 else if(argv[i]==='--out'&&argv[i+1])outDir=resolve(argv[++i]);
 else if(argv[i]==='--process'&&argv[i+1])check.process=argv[++i];
 else if(Object.hasOwn(numberOptions,argv[i])&&argv[i+1])check[numberOptions[argv[i]]]=Number(argv[++i]);
 else if(argv[i]==='--axes'&&argv[i+1])check.approachAxes=argv[++i].split(',').map(a=>/^[xyz]$/i.test(a)?'+'+a.toLowerCase():a.toLowerCase());
 else if(argv[i]==='--edge-break'&&argv[i+1])check.edgeBreak=argv[++i];
 else if(argv[i]==='--pull'&&argv[i+1]){const axis=argv[++i].toLowerCase();check.pullAxis=/^[xyz]$/.test(axis)?'+'+axis:axis;}
 else if(argv[i]==='--dogbones')check.dogbones=true;
 else if(argv[i]==='--mesh')check.exact=false;
 // Drawing options (the "drawing" verb).
 else if(argv[i]==='--sheet'&&argv[i+1])drawing.sheet=argv[++i];
 else if(argv[i]==='--scale'&&argv[i+1])drawing.scale=argv[++i];
 else if(argv[i]==='--no-dimensions')drawing.autoDimensions=false;
 else if(argv[i]==='--no-hidden')drawing.hiddenLines=false;
 else if(argv[i]==='--zones')drawing.zones=true;
 else if(argv[i]==='--dxf'&&argv[i+1])drawing.dxfVersion=argv[++i].toUpperCase();
 else if(argv[i]==='--exact')materialsExact=true;
 else if(argv[i]==='--steps'&&argv[i+1])mechanism.steps=Number(argv[++i]);
 else if(argv[i]==='--clearance'&&argv[i+1])mechanism.clearanceMm=Number(argv[++i]);
 else if(argv[i]==='--range'&&argv[i+1])mechanism.range=argv[++i].split(',').map(Number);
 else if(argv[i]==='--max-overhang'&&argv[i+1])printability.maxOverhangDeg=Number(argv[++i]);
 else if(argv[i]==='--max-bridge'&&argv[i+1])printability.maxBridgeMm=Number(argv[++i]);
 else if(argv[i]==='--bed'&&argv[i+1]){const parts=argv[++i].split(',').map(Number);arrangeOptions.bed=parts.slice(0,2);Object.assign(printability,{bedXMm:parts[0],bedYMm:parts[1],...(parts[2]!==undefined?{bedZMm:parts[2]}:{})});}
 else if(argv[i]==='--all-overhangs')printability.allOverhangs=true;
 else if(argv[i]==='--references')interference.includeReferences=true;
 else if(argv[i]==='--min-volume'&&argv[i+1])interference.minVolumeMm3=Number(argv[++i]);
 else if(argv[i]==='--views'&&argv[i+1])render.views=argv[++i].split(',').map(v=>v.trim().toLowerCase());
 else if(argv[i]==='--size'&&argv[i+1])render.size=Number(argv[++i]);
 else if(argv[i]==='--notes'&&argv[i+1])notes=argv[++i];
 else if(argv[i]==='--objects'&&argv[i+1])objectIds=argv[++i].split(',').map(v=>v.trim()).filter(Boolean);
 else if(argv[i]==='--csv'&&argv[i+1])csvPath=resolve(argv[++i]);
 else if(argv[i]==='--format'&&['json','csv'].includes(argv[i+1]))format=argv[++i];
 else if(argv[i]==='--interference')sweepChecks.interference=true;
 else if(argv[i]==='--printability')sweepChecks.printability=true;
 else if(argv[i]==='--revision'&&argv[i+1])diffRevision=Number(argv[++i]);
 else if(argv[i]==='--ldraw-lib'&&argv[i+1])ldrawLibrary=argv[++i];
 else if(argv[i]==='--online')ldraw.online=true;
 else if(argv[i]==='--by-colour')ldraw.split='colour';
 else if(argv[i]==='--credits'&&argv[i+1])creditsPath=resolve(argv[++i]);
 else if(['--title','--author','--license'].includes(argv[i])&&argv[i+1])ldrawHeader[argv[i].slice(2)]=argv[++i];
 else if(Object.hasOwn(sliceNumbers,argv[i])&&argv[i+1])slice[sliceNumbers[argv[i]]]=Number(argv[++i]);
 else if(argv[i]==='--supports')slice.supports=true;
 else if(argv[i]==='--printer'&&argv[i+1])slice.printer=argv[++i];
 else if(argv[i]==='--start')printer.start=true;
 else if(argv[i]==='--serial'&&argv[i+1])printer.serial=argv[++i].trim();
 else if(argv[i]==='--code-file'&&argv[i+1])printer.codeFile=resolve(argv[++i]);
 else if(argv[i]==='--no-geometry')noGeometry=true;
 else if(argv[i]==='--paper'&&['a4','a5','letter'].includes(argv[i+1]))booklet.paper=argv[++i];
 else if(argv[i]==='--white')booklet.background='white';
 else if(argv[i]==='--dpi'&&argv[i+1])booklet.dpi=Number(argv[++i]);
 else if(argv[i]==='--per-page'&&['1','2','auto'].includes(argv[i+1])){const v=argv[++i];booklet.stepsPerPage=v==='auto'?'auto':Number(v);}
 else if(argv[i]==='--help'||argv[i]==='-h'){process.stdout.write(usage()+'\n'+(await import('./engineering.mjs')).help());process.exit(0);}
 else if(argv[i].startsWith('--')){process.stderr.write(t`Unknown argument: ${argv[i]}\n`);process.exit(1);}
 else positional.push(argv[i]);
}
// call takes an optional project before the tool: `call cad_get_model` or `call p.bcad cad_get_model '{}'`.
if(positional[0]==='call'&&positional[1]&&/^cad_/.test(positional[1]))positional.splice(1,0,undefined);
// source takes its action before the project: `source get p.bcad`.
if(positional[0]==='source'&&(positional[1]==='get'||positional[1]==='apply'))[positional[1],positional[2]]=[positional[2],positional[1]];
const [verb,project,...commands]=positional;
const tools={inspect:'cad_inspect',interference:'cad_check_interference',printability:'cad_check_printability',measure:'cad_measure_exact',manufacturing:'cad_check_manufacturing',mechanism:'cad_check_mechanism',assembly:'cad_assembly',materials:'cad_inspect_materials',blends:'cad_surface_blends'};
const counts={arrange:[0,64],instructions:[1,1],sweep:[0,8],diff:[0,1],'3mf':[1,1],dat:[1,1],obj:[1,1],urdf:[1,1],mjcf:[1,1],sdf:[1,1],bom:[0,0],step:[1,1],import:[importManifest?0:1,importManifest?0:64],drawing:[1,1],evidence:[0,1],render:[1,1],stl:[1,1],slice:[1,1],print:[1,1],call:[1,2],source:[1,2],run:[commandFile?0:1,Infinity]};
const known=['arrange','instructions','commands','run','sweep','diff','3mf','dat','obj','urdf','mjcf','sdf','bom','step','import','drawing','evidence','call','render','stl','slice','print','source',...Object.keys(tools)];
const [least,most]=counts[verb]??[0,Infinity];
if(!verb||!known.includes(verb)||verb!=='commands'&&verb!=='call'&&!project||commands.length<least||commands.length>most||verb==='diff'&&(commands.length===1)===(diffRevision!==undefined)||verb==='source'&&!(commands[0]==='get'&&commands.length<=2||commands[0]==='apply'&&commands.length===2)){process.stderr.write(usage());process.exit(1);}
// diff a.bcad b.bcad: the host opens b (the later state) and compares it with a; neither file is changed,
// and neither may be created by opening it.
let diffBase;
if(verb==='diff'){
 if(commands.length)diffBase=resolve(project);
 for(const file of [project,commands[0]].filter(Boolean)){const info=await stat(resolve(file)).catch(()=>undefined);if(!info?.isFile()){process.stderr.write(t`Not a project file: ${file}\n`);process.exit(1);}}
}
const opened=verb==='diff'&&commands.length?commands[0]:project;
// The CLI writes the files it gets, so its host returns files up to 256 MiB instead of the MCP 3 MiB,
// and reads files to import up to the editor's 16 MiB.
const host=await createCodeHost({...(opened?{project:resolve(opened)}:{}),outputLimitBytes:256*1024*1024,inputLimitBytes:16*1024*1024,commandLineLimit:256,...(commandSeconds?{commandSeconds}:{}),...(ldrawLibrary?{ldrawLibrary}:{})});
/** Files in a tool result ({name, base64}) are written to --out; the JSON keeps their names, sizes and paths. */
async function writeFiles(value){
 if(Array.isArray(value)){for(const item of value)await writeFiles(item);return;}
 if(!value||typeof value!=='object')return;
 if(typeof value.base64==='string'&&typeof value.name==='string'){
  const bytes=Buffer.from(value.base64,'base64');delete value.base64;value.bytes=bytes.length;
  if(outDir){await mkdir(outDir,{recursive:true});const path=join(outDir,basename(value.name));await writeFile(path,bytes);value.path=path;}
  return;
 }
 for(const item of Object.values(value))await writeFiles(item);
}
/** The LAN access code: from a file or the environment, else asked for without showing it. Never an argument, which other programs can read. */
async function accessCode(){
 if(printer.codeFile)return (await readFile(printer.codeFile,'utf8')).trim();
 if(process.env.BAMBU_ACCESS_CODE)return process.env.BAMBU_ACCESS_CODE.trim();
 const input=process.stdin;if(!input.isTTY)throw new Error(t('Give the LAN access code in a file (--code-file) or in BAMBU_ACCESS_CODE; it is on the printer\'s screen, in the network settings.'));
 process.stderr.write(t('LAN access code: '));input.setRawMode(true);input.resume();
 try{return await new Promise((done,fail)=>{let typed='';input.on('data',bytes=>{for(const c of bytes.toString('utf8')){if(c==='\r'||c==='\n')return done(typed.trim());if(c==='\u0003')return fail(new Error(t('Cancelled')));typed=c==='\u007f'?typed.slice(0,-1):typed+c;}});});}
 finally{input.setRawMode(false);input.pause();input.removeAllListeners('data');process.stderr.write('\n');}
}
async function readStdin(){
 const chunks=[];for await (const chunk of process.stdin)chunks.push(Buffer.from(chunk));
 return Buffer.concat(chunks).toString('utf8');
}
function slugFor(name,fallback,used){
 const base=(name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||fallback);
 let candidate=base,n=2;while(used.has(candidate))candidate=`${base}-${n++}`;used.add(candidate);return candidate;
}
let code=0;
try{
 let result;
 if(verb==='commands')result=await host.call('cad_list_commands',{});
 else if(verb==='run'){
  const lines=[];
  if(commandFile){
   const raw=commandFile==='-'?await readStdin():await readFile(resolve(commandFile),'utf8');
   for(const line of raw.split(/\r?\n/)){const trimmed=line.trim();if(trimmed&&!trimmed.startsWith('#')&&!trimmed.startsWith('//'))lines.push(trimmed);}
  }
  lines.push(...commands);
  if(!lines.length)throw new Error(t('No commands to run.'));
  const {revision}=await host.call('cad_get_model');result=await host.call('cad_run_commands',{commands:lines.join('\n'),expectedRevision:revision,...(dryRun?{preview:true}:{}),...(acceptLoss?{acceptLoss}:{})});
  // Files (export step) are written with --out; the JSON keeps only their names and sizes.
  for(const entry of result.results??[])if(entry.file){
   const bytes=Buffer.from(entry.file.base64,'base64');
   if(outDir){await mkdir(outDir,{recursive:true});const path=join(outDir,basename(entry.file.name));await writeFile(path,bytes);entry.file={name:entry.file.name,mime:entry.file.mime,bytes:bytes.length,path};}
   else entry.file={name:entry.file.name,mime:entry.file.mime,bytes:bytes.length};
  }
 }
 else if(verb==='call'){
  // Any MCP tool, with the MCP validation; a missing expectedRevision is the current one.
  const [tool,json='{}']=commands;let args;
  try{args=JSON.parse(json);}catch{throw new Error(t('The tool arguments are not valid JSON.'));}
  const definition=host.definitions.find(d=>d.name===tool);
  if(!definition)throw new Error(t`Unknown tool: ${tool}. Tools: ${host.definitions.map(d=>d.name).join(', ')}`);
  if(args&&typeof args==='object'&&!Array.isArray(args)&&definition.inputSchema.properties.expectedRevision&&args.expectedRevision===undefined&&(definition.inputSchema.required.includes('expectedRevision')||args.add||args.remove))args.expectedRevision=(await host.call('cad_get_model')).revision;
  result=await host.call(tool,args);
  if(tool!=='cad_render')await writeFiles(result);
  else for(const image of result.images){const bytes=Buffer.from(image.data,'base64');delete image.data;image.bytes=bytes.length;if(outDir){await mkdir(outDir,{recursive:true});image.path=join(outDir,`${image.view}.png`);await writeFile(image.path,bytes);}}
 }
 else if(verb==='render'){
  // One view writes the named file; several write <name>-<view>.png beside it.
  const path=resolve(commands[0]),rendered=await host.call('cad_render',{...render,...(objectIds?{objectIds}:{})}),many=rendered.images.length>1;
  await mkdir(dirname(path),{recursive:true});
  const images=[];
  for(const image of rendered.images){const bytes=Buffer.from(image.data,'base64'),target=many?path.replace(/(\.png)?$/i,`-${image.view}.png`):path;await writeFile(target,bytes);images.push({view:image.view,path:target,bytes:bytes.length});}
  result={revision:rendered.revision,images};
 }
 else if(verb==='slice'){
  const path=resolve(commands[0]),{base64,name:_name,...rest}=await host.call('cad_slice',{...slice,...(/\.3mf$/i.test(path)?{format:'gcode.3mf'}:{}),...(objectIds?{objectIds}:{})}),bytes=Buffer.from(base64,'base64');
  await mkdir(dirname(path),{recursive:true});
  await writeFile(path,bytes);result={...rest,path,bytes:bytes.length};
 }
 else if(verb==='print'){
  // Everything that can be wrong is found before the code is asked for, and the code before anything is sent.
  const [address]=commands;checkPrinter({host:address,serial:printer.serial});
  const wanted={engine:'kiri',printerProfile:slice.printer??'bambu-a1'},early=bambuSliceProblem(wanted,printer.serial);if(early)throw new Error(early);
  // The number the printer names itself decides, so that a mistyped one cannot let another model's G-code through.
  const own=await printerSerial(address),serial=own||printer.serial||'';
  if(own&&printer.serial&&own.toUpperCase()!==printer.serial.toUpperCase())throw new Error(t`The printer at ${address} has the serial number ${own}.`);
  const problem=bambuSliceProblem(wanted,serial);if(problem)throw new Error(problem);
  const {base64,name:_name,...rest}=await host.call('cad_slice',{...slice,format:'gcode.3mf',...(objectIds?{objectIds}:{})});
  if(!rest.fitsBed)throw new Error(rest.warnings.join(' '));
  const bytes=Buffer.from(base64,'base64'),name=gcodeFileName(printer.name??basename(project).replace(/\.bcad$/i,'')).replace(/\.gcode$/i,'.gcode.3mf');
  const sent=await sendToBambu({host:address,accessCode:await accessCode()},bytes,{name,serial,start:printer.start===true});
  result={...rest,address,...(serial?{serial}:{}),filename:sent.filename,bytes:bytes.length,sent:true,started:sent.started,...(sent.note?{note:sent.note==='unconfirmed'?t('The printer did not confirm the start; look at its screen.'):sent.note}:{})};
  if(printer.start&&!sent.started)code=1;
 }
 else if(verb==='stl'||verb==='3mf'){
  const shared={...(firstLayerBevelMm?{firstLayerBevelMm}:{}),...(notes?{modificationNotes:notes}:{}),...(nonCommercial?{nonCommercial:true}:{})};
  if(perObject){
   const dir=resolve(commands[0]);await mkdir(dir,{recursive:true});
   const model=await host.call('cad_get_model'),used=new Set(),exported=[];
   const targets=(model.objects??[]).filter(o=>!o.reference&&!o.suppressed&&(!objectIds||objectIds.includes(o.id)||objectIds.includes(o.name)));
   for(const obj of targets){
    const slug=slugFor(obj.name,obj.id,used),target=join(dir,`${slug}.${verb}`);
    if(verb==='stl'){
     const res=await host.call('cad_export_stl',{...shared,objectIds:[obj.id]}),files=res.files??[res],written=[];
     for(const [index,file] of files.entries()){const bytes=Buffer.from(file.base64,'base64'),out=index?`${target}.attribution.json`:target;await writeFile(out,bytes);written.push({name:file.name,mime:file.mime,path:out,bytes:bytes.length});}
     exported.push({id:obj.id,name:obj.name,path:target,bytes:written[0].bytes,files:written,...(res.meshIssues?{meshIssues:res.meshIssues}:{})});
    }else{
     const {base64,...rest}=await host.call('cad_export_3mf',{...shared,objectIds:[obj.id]}),bytes=Buffer.from(base64,'base64');
     await writeFile(target,bytes);exported.push({id:obj.id,name:obj.name,...rest,path:target,bytes:bytes.length});
    }
   }
   result={format:verb,directory:dir,exported};
  }else if(verb==='stl'){
   const exported=await host.call('cad_export_stl',{...shared,...(objectIds?{objectIds}:{})}),path=resolve(commands[0]);
   await mkdir(dirname(path),{recursive:true});
   // An attributed export is the STL and its attribution JSON; both are written, side by side.
   const files=exported.files??[exported],written=[];
   for(const [index,file] of files.entries()){const bytes=Buffer.from(file.base64,'base64'),target=index?`${path}.attribution.json`:path;await writeFile(target,bytes);written.push({name:file.name,mime:file.mime,path:target,bytes:bytes.length});}
   result={...(exported.files?{format:exported.format,distribution:exported.distribution}:{}),files:written};
  }else{
   const {base64,...rest}=await host.call('cad_export_3mf',{...shared,...(objectIds?{objectIds}:{})}),path=resolve(commands[0]),bytes=Buffer.from(base64,'base64');
   await mkdir(dirname(path),{recursive:true});
   await writeFile(path,bytes);result={...rest,path,bytes:bytes.length};
  }
 }
 else if(verb==='dat'){
  // One LDraw part file; the JSON keeps its report.
  const path=resolve(commands[0]),{base64,...rest}=await host.call('cad_export_ldraw',{title:basename(path).replace(/\.dat$/i,''),...ldrawHeader,...(nonCommercial?{nonCommercial:true}:{}),...(objectIds?{objectIds}:{})}),bytes=Buffer.from(base64,'base64');
  await writeFile(path,bytes);result={...rest,path,bytes:bytes.length};
 }
 else if(verb==='obj'){
  // The OBJ and the MTL its mtllib line names, side by side.
  const path=resolve(commands[0]),base=basename(path).replace(/\.obj$/i,''),exported=await host.call('cad_export_obj',{name:base,...(nonCommercial?{nonCommercial:true}:{}),...(objectIds?{objectIds}:{})}),written=[];
  for(const file of exported.files){const bytes=Buffer.from(file.base64,'base64'),target=resolve(dirname(path),file.name);await writeFile(target,bytes);written.push({name:file.name,mime:file.mime,path:target,bytes:bytes.length});}
  result={revision:exported.revision,bodies:exported.bodies,files:written};
 }
 else if(verb==='urdf'){
  // One ZIP holding <name>.urdf and meshes/<link>.stl in metres.
  const path=resolve(commands[0]),base=basename(path).replace(/(\.urdf)?\.zip$/i,'').replace(/\.urdf$/i,''),{base64,...rest}=await host.call('cad_export_urdf',{name:base,...(nonCommercial?{nonCommercial:true}:{}),...(objectIds?{objectIds}:{})}),bytes=Buffer.from(base64,'base64');
  await writeFile(path,bytes);result={...rest,path,bytes:bytes.length};
 }
 else if(verb==='mjcf'){
  // One ZIP holding <name>.xml (MuJoCo MJCF) and meshes/<body>.stl in metres.
  const path=resolve(commands[0]),base=basename(path).replace(/(\.mjcf)?\.zip$/i,'').replace(/\.xml$/i,''),{base64,...rest}=await host.call('cad_export_mjcf',{name:base,...(nonCommercial?{nonCommercial:true}:{}),...(objectIds?{objectIds}:{})}),bytes=Buffer.from(base64,'base64');
  await writeFile(path,bytes);result={...rest,path,bytes:bytes.length};
 }
 else if(verb==='sdf'){
  // One ZIP holding <name>.sdf (SDFormat 1.9) and meshes/<link>.stl in metres.
  const path=resolve(commands[0]),base=basename(path).replace(/(\.sdf)?\.zip$/i,'').replace(/\.sdf$/i,''),{base64,...rest}=await host.call('cad_export_sdf',{name:base,...(nonCommercial?{nonCommercial:true}:{}),...(objectIds?{objectIds}:{})}),bytes=Buffer.from(base64,'base64');
  await writeFile(path,bytes);result={...rest,path,bytes:bytes.length};
 }
 else if(verb==='instructions'){
  // instructions p.bcad out.pdf: the booklet of the model's building steps.
  const out=resolve(commands[0]);
  result=await host.call('cad_instructions',{pdf:true,locale:getLocale(),...booklet,...(ldrawHeader.title?{title:ldrawHeader.title}:{}),...(nonCommercial?{nonCommercial:true}:{})});
  await writeFile(out,Buffer.from(result.file.base64,'base64'));result={...result,file:{name:result.file.name,mime:result.file.mime,path:out}};
 }
 else if(verb==='bom'){
  // JSON on stdout; --csv also writes the table for spreadsheets.
  result=await host.call('cad_bom',{...(materialsExact?{exact:true}:{}),...(csvPath?{format:'csv'}:{})});
  if(csvPath){await writeFile(csvPath,result.csv);const {csv:_csv,...rest}=result;result={...rest,csvPath};}
 }
 else if(verb==='sweep'){
  // sweep p.bcad <parameter> <values> [by <parameter> <values>]: values 10,15,20 or 10..30 [step 5|count 5].
  const args={...sweepChecks,...(sweepChecks.interference&&mechanism.clearanceMm!==undefined?{clearanceMm:mechanism.clearanceMm}:{}),...(format==='csv'||csvPath?{format:'csv'}:{})};
  let i=0;
  const axis=suffix=>{
   const parameter=commands[i++],text=commands[i++];
   if(parameter===undefined||text===undefined)throw new Error(usage());
   args['parameter'+suffix]=parameter;
   const range=/^(.+?)\.\.(.+)$/.exec(text);
   if(range){
    args['from'+suffix]=Number(range[1]);args['to'+suffix]=Number(range[2]);
    if(commands[i]==='step'||commands[i]==='count'){const key=commands[i++]+suffix;args[key]=Number(commands[i++]);}
   }else args['values'+suffix]=text.split(',').map(Number);
  };
  if(commands.length){axis('');if(commands[i]==='by'){i++;axis('2');}if(i!==commands.length)throw new Error(usage());}
  else if(Object.keys(args).length)throw new Error(usage());
  result=await host.call('cad_parameter_sweep',args);
  if(csvPath){await writeFile(csvPath,result.csv);const {csv:_csv,...rest}=result;result={...rest,csvPath};}
  else if(format==='csv'){process.stdout.write(result.csv);result=undefined;}
 }
 else if(verb==='diff'){
  // diff a.bcad b.bcad (changes from a to b), or diff p.bcad --revision <serial> (from that revision to the head).
  const geometry=noGeometry?{geometry:false}:{};
  if(diffBase)result=await host.call('cad_diff',{base64:(await readFile(diffBase)).toString('base64'),name:basename(diffBase),currentName:basename(resolve(commands[0])),...geometry});
  else result=await host.call('cad_diff',{serial:diffRevision,...geometry});
  if(format==='csv')throw new Error(t('diff writes JSON; --format csv is for sweep.'));
 }
 else if(verb==='source'){
  if(commands[0]==='get'){
   const source=await host.call('cad_get_model_source');
   if(commands[1]){const path=resolve(commands[1]);await writeFile(path,source.source);result={revision:source.revision,projectId:source.projectId,language:source.language,path,characters:source.source.length};}
   else result=source;
  }else{
   const text=await readFile(resolve(commands[1]),'utf8'),{revision}=await host.call('cad_get_model');
   result=await host.call('cad_apply_model_source',{source:text,expectedRevision:revision,...(dryRun?{preview:true}:{}),...(acceptLoss?{acceptLoss}:{})});
  }
 }
 else if(verb==='import'){
  // Batch import of .cadcode/.scad/.jscad via --manifest <parts.json|-> or multiple files in one validation pass.
  const {revision}=await host.call('cad_get_model');
  const readCodeSpec=async(filePath,nameOverride,paramMap)=>{
   if(!/\.(cadcode|scad|jscad)$/i.test(filePath))throw new Error(t`Batch import only supports .cadcode, .scad and .jscad files: ${filePath}`);
   const ext=/\.([a-z]+)$/i.exec(filePath)[1].toLowerCase(),text=await readFile(filePath,'utf8');
   const converted=ext==='cadcode'?undefined:await host.call('cad_convert_code',{source:text,inputFormat:ext==='scad'?'openscad':'jscad',outputFormat:'cadcode'});
   const params={};for(const [k,v] of Object.entries(paramMap??{}))params[k]=String(v);
   return {item:{source:converted?.source??text,parameters:params,name:nameOverride??basename(filePath).replace(/\.[^.]+$/,'')},warnings:converted?.warnings??[]};
  };
  if(importManifest||commands.length>1){
   let entries;
   if(importManifest){
    const raw=importManifest==='-'?await readStdin():await readFile(resolve(importManifest),'utf8');
    let parsed;try{parsed=JSON.parse(raw);}catch{throw new Error(t('The import manifest is not valid JSON.'));}
    if(!Array.isArray(parsed)||!parsed.length||parsed.length>64)throw new Error(t('The import manifest must be a JSON array of 1 to 64 objects with a file field.'));
    const baseDir=importManifest==='-'?process.cwd():dirname(resolve(importManifest));
    entries=parsed.map(entry=>{if(!entry||typeof entry!=='object'||typeof entry.file!=='string'||!entry.file.trim())throw new Error(t('Each manifest entry needs a non-empty file path.'));return {file:resolve(baseDir,entry.file),name:typeof entry.name==='string'?entry.name:undefined,params:entry.params&&typeof entry.params==='object'&&!Array.isArray(entry.params)?entry.params:undefined};});
   }else{
    entries=commands.map(f=>({file:resolve(f),name:undefined,params:importParams}));
   }
   const objects=[],warnings=[];
   for(const entry of entries){const built=await readCodeSpec(entry.file,entry.name,entry.params);objects.push(built.item);warnings.push(...built.warnings);}
   result={...await host.call('cad_create_code_objects',{objects,expectedRevision:revision,...(dryRun?{preview:true}:{})}),...(warnings.length?{warnings}:{})};
  }else{
  // kernelCAD scripts (.kcad.ts/.kcad.js; --non-commercial for -NC licences) become editable code bodies through cad_import_kcad;
  // layerling projects (.lyl, .skf) their objects through cad_import_lyl; FreeCAD documents (.FCStd) through cad_import_freecad; LDraw models through cad_import_ldraw;
  // STEP or IGES (by the extension) exact bodies through cad_import_step or cad_import_iges (strict: all
  // bodies or none); STL, OBJ, PLY and 3MF mesh bodies through cad_import_mesh, an OBJ with the .mtl
  // file its mtllib names when that file is beside it.
  const path=resolve(commands[0]),iges=/\.(igs|iges)$/i.test(path),bytes=await readFile(path);
  if(/\.kcad\.(?:ts|js)$/i.test(path))result=await host.call('cad_import_kcad',{name:basename(path),source:bytes.toString('utf8'),expectedRevision:revision,...(dryRun?{preview:true}:{}),...(nonCommercial?{nonCommercial:true}:{})});
  else if(/\.(cadcode|scad|jscad)$/i.test(path)){
   // Our own CAD Script as one code body; OpenSCAD and JSCAD sources are converted to it first.
   const {item,warnings}=await readCodeSpec(path,importName,importParams),warn=warnings.length?{warnings}:{};
   result=dryRun?{committed:false,...await host.call('cad_preview_code',{source:item.source,parameters:item.parameters}),...warn}:{committed:true,...await host.call('cad_create_code_object',{...item,expectedRevision:revision}),...warn};
  }
  else if(/\.(ldr|mpd|dat)$/i.test(path)){
   // An LDraw model with the sub-models beside it, packed as one MPD (cad_import_ldraw).
   if(bytes.length>16*1024*1024)throw new Error(t('The file exceeds the 16 MiB import limit.'));
   const folder=dirname(path),text=await packLdrawModel(basename(path),bytes.toString('utf8'),async ref=>{
    const name=ref.replace(/\\/g,'/');if(name.startsWith('/')||/^[A-Za-z]:/.test(name)||name.split('/').includes('..'))return null;
    const file=join(folder,name),info=await stat(file).catch(()=>undefined);return info?.isFile()&&info.size<=8*1024*1024?readFile(file,'utf8'):null;
   });
   const {credits,...rest}=await host.call('cad_import_ldraw',{name:basename(path),base64:Buffer.from(text).toString('base64'),...ldraw,...(nonCommercial?{nonCommercial:true}:{}),expectedRevision:revision,...(dryRun?{preview:true}:{})});
   if(creditsPath)await writeFile(creditsPath,credits);
   result={...rest,...(creditsPath?{creditsPath}:{credits})};
  }
  else if(/\.fcstd$/i.test(path)){
   // A FreeCAD document: bodies, replayed PartDesign steps and parameters in one step (cad_import_freecad).
   if(bytes.length>16*1024*1024)throw new Error(t('The file exceeds the 16 MiB import limit.'));
   result=await host.call('cad_import_freecad',{name:basename(path),base64:bytes.toString('base64'),expectedRevision:revision,...(dryRun?{preview:true}:{})});
  }
  else if(/\.(lyl|skf)$/i.test(path)){
   // A layerling project: its objects in one step (cad_import_lyl).
   if(bytes.length>16*1024*1024)throw new Error(t('The file exceeds the 16 MiB import limit.'));
   result=await host.call('cad_import_lyl',{name:basename(path),base64:bytes.toString('base64'),expectedRevision:revision,...(dryRun?{preview:true}:{})});
  }
  else if(/\.kicad_pcb$/i.test(path)){
   // A KiCad PCB board as reference bodies: outline, holes and component heights (cad_import_kicad).
   if(bytes.length>16*1024*1024)throw new Error(t('The file exceeds the 16 MiB import limit.'));
   result=await host.call('cad_import_kicad',{name:basename(path),base64:bytes.toString('base64'),expectedRevision:revision,...(dryRun?{preview:true}:{})});
  }
  else{
  if(bytes.length>16*1024*1024)throw new Error(t('The file exceeds the 16 MiB import limit.'));
  if(/\.(stl|obj|ply|3mf)$/i.test(path)){
   let mtl;const library=/\.obj$/i.test(path)&&/^mtllib\s+(.+?)\s*$/m.exec(bytes.toString('utf8'))?.[1];
   if(library&&!/[\\/]/.test(library))try{mtl=await readFile(resolve(dirname(path),library),'utf8');}catch{}
   result=await host.call('cad_import_mesh',{name:basename(path),base64:bytes.toString('base64'),...(mtl!==undefined?{mtl}:{}),...(nonCommercial?{nonCommercial:true}:{}),expectedRevision:revision,...(dryRun?{preview:true}:{})});
  }
  else result=await host.call(iges?'cad_import_iges':'cad_import_step',{name:basename(path),base64:bytes.toString('base64'),expectedRevision:revision,...(dryRun?{preview:true}:{}),...(recogniseFeatures?{features:true}:{})});
  }
  }
 }
 else if(verb==='drawing'){
  // The format from the file's extension; --mesh draws from the display meshes instead of exact edges.
  const path=resolve(commands[0]),format=path.toLowerCase().match(/\.(pdf|svg|dxf|dwg)$/)?.[1];
  if(!format)throw new Error(t('Name a .pdf, .svg, .dxf or .dwg file for the drawing.'));
  const {base64,...rest}=await host.call('cad_drawing',{format,...drawing,...(check.exact===false?{exact:false}:{})}),bytes=Buffer.from(base64,'base64');
  await writeFile(path,bytes);result={...rest,path,bytes:bytes.length};
 }
 else if(verb==='step'){
  const {base64,...rest}=await host.call('cad_export_step',nonCommercial?{nonCommercial:true}:{}),path=resolve(commands[0]),bytes=Buffer.from(base64,'base64');
  await writeFile(path,bytes);result={...rest,path,bytes:bytes.length};
 }
 else if(verb==='evidence'){
  // STEP evidence of a file, or (no file) a round trip of the project's bodies. Read-only.
  if(commands.length){
   const path=resolve(commands[0]),bytes=await readFile(path);
   if(bytes.length>3*1024*1024)throw new Error(t('The STEP file exceeds the 3 MiB limit of this host; open it in the editor.'));
   result=await host.call('cad_step_evidence',{name:basename(path),base64:bytes.toString('base64')});
  }else result=await host.call('cad_step_evidence',{});
 }
 else if(verb==='arrange'){
  const {revision}=await host.call('cad_get_model'),targets=commands.length?commands:objectIds;
  result=await host.call('cad_arrange_bed',{...arrangeOptions,...(targets?.length?{objectIds:targets}:{}),expectedRevision:revision,...(dryRun?{preview:true}:{})});
  if(export3mfDir&&!dryRun&&result.plates?.length){
   await mkdir(export3mfDir,{recursive:true});
   const exportedPlates=[],shared={...(firstLayerBevelMm?{firstLayerBevelMm}:{}),...(notes?{modificationNotes:notes}:{}),...(nonCommercial?{nonCommercial:true}:{})};
   for(const plate of result.plates){
    const target=join(export3mfDir,`plate-${plate.plate}.3mf`);
    const offset=plate.centerXMm?{offsetMm:[-plate.centerXMm,0,0]}:{};
    const {base64,...rest}=await host.call('cad_export_3mf',{...shared,...offset,objectIds:plate.bodies}),bytes=Buffer.from(base64,'base64');
    await writeFile(target,bytes);
    exportedPlates.push({plate:plate.plate,path:target,bytes:bytes.length,bodies:plate.names,...(rest.meshIssues?{meshIssues:rest.meshIssues}:{})});
   }
   result={...result,exportedPlates};
  }
 }
 else result=await host.call(tools[verb],verb==='manufacturing'?{process:'cnc',...check}:verb==='printability'?{...printability,...(check.nozzleMm!==undefined?{nozzleMm:check.nozzleMm}:{}),...(check.minWallMm!==undefined?{minWallMm:check.minWallMm}:{})}:verb==='interference'?{...interference,...(mechanism.clearanceMm!==undefined?{clearanceMm:mechanism.clearanceMm}:{})}:verb==='materials'?{exact:materialsExact}:verb==='mechanism'?{joint:commands[0]??'1',...mechanism}:{});
 if(result!==undefined)process.stdout.write(JSON.stringify(result,null,2)+'\n');
 if(strictCheck&&verb==='interference'&&result){
  const clashes=result.interfering??[],near=result.closerThanClearance??[];
  if(clashes.length||near.length){
   for(const p of clashes)process.stderr.write(t`Interference: ${p.aName??p.a} <-> ${p.bName??p.b} (${p.volumeMm3.toFixed(2)} mm³)\n`);
   for(const p of near)process.stderr.write(t`Clearance violation: ${p.aName??p.a} <-> ${p.bName??p.b} (${p.gapMm.toFixed(2)} mm)\n`);
   code=2;
  }
 }
 if(strictCheck&&verb==='printability'&&result){
  const issues=[];
  for(const b of result.bodies??[]){
   const z=b.orientations?.find(o=>o.label==='+z'),topo=b.topology;
   if(topo&&(!topo.watertight||topo.openEdges||topo.nonManifoldEdges||topo.degenerateTriangles))issues.push(t`${b.name}: mesh defect (open=${topo.openEdges}, nonManifold=${topo.nonManifoldEdges}, degenerate=${topo.degenerateTriangles})`);
   if(z&&!z.fitsBed)issues.push(t`${b.name}: exceeds bed size`);
   if(z&&z.unsupportedAreaMm2>0)issues.push(t`${b.name}: ${z.unsupportedAreaMm2.toFixed(2)} mm² unsupported overhangs`);
  }
  if(issues.length){for(const line of issues)process.stderr.write(line+'\n');code=2;}
 }
}catch(error){process.stderr.write((error instanceof Error?error.message:String(error))+'\n');code=1;}
finally{await host.dispose();}
process.exit(code);

}
