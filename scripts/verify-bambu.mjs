// SPDX-License-Identifier: BSD-3-Clause
// Runs apps/shared/BambuPrinter.swift against a printer made of two local TLS servers (FTPS and MQTT). macOS only.
import {execFileSync, spawn} from 'node:child_process';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {bambuSimulator, code, serial} from './lib/bambu-simulator.mjs';
if(process.platform!=='darwin')throw Error('This check needs macOS and the Xcode command line tools');
const dir=await mkdtemp(join(tmpdir(),'crispcad-bambu-'));
try{
 await writeFile(join(dir,'main.swift'),`import Foundation
let a = CommandLine.arguments
if a[1] == "serial" {
    do { print("serial|\\(try BambuPrinter.serial(host: "127.0.0.1", port: UInt16(a[2])!))") } catch { print("error|\\(error.localizedDescription)") }
    exit(0)
}
let printer = BambuPrinter(host: "127.0.0.1", accessCode: a[3], ftpPort: UInt16(a[1])!, mqttPort: UInt16(a[2])!, confirmSeconds: 2)
do {
    let done = try printer.send(Data((0..<Int(a[4])!).map { UInt8($0 * 7 & 255) }), name: a[7], serial: a[5], start: a[6] == "1")
    print("ok|\\(done.filename)|\\(done.started)|\\(done.note)")
} catch { print("error|\\(error.localizedDescription)") }
`);
 execFileSync('xcrun',['swiftc','-swift-version','5','-suppress-warnings','apps/shared/BambuPrinter.swift',join(dir,'main.swift'),'-o',join(dir,'probe')],{stdio:'inherit'});
 const printer=await bambuSimulator(dir);

 /** One run against one printer; `how` says what this printer does differently. */
 async function run(how,{bytes=300_000,start=false,name='My part.gcode',password=code,serialNumber=serial}={}){
  const {ftpPort,mqttPort,seen,close}=await printer(how),ports=[ftpPort,mqttPort];
  const out=await new Promise(done=>{let all='';const child=spawn(join(dir,'probe'),[...ports.map(String),password,String(bytes),serialNumber,start?'1':'0',name]);child.stdout.on('data',d=>all+=d);const limit=setTimeout(()=>{all+=`hangs after ${seen.commands.join(', ')}`;child.kill('SIGKILL');},40_000);child.on('close',()=>{clearTimeout(limit);done(all.trim());});});
  close();
  return {out,seen,whole:seen.file.length===bytes&&seen.file.every((b,i)=>b===(i*7&255))};
 }
 const cases={
  'sends a file whole, encrypted and in the same TLS session':async()=>{const r=await run({reuse:true},{bytes:5_000_000});assert.equal(r.out,'ok|My-part.gcode|false|');assert.ok(r.whole);assert.equal(r.seen.reused,true);assert.deepEqual(r.seen.commands,['USER bblp','PASS','PBSZ 0','PROT P','TYPE I','PASV','STOR My-part.gcode','SIZE My-part.gcode','QUIT']);assert.equal(r.seen.published.length,0);},
  'an empty name and a name with a path stay one plain file':async()=>{assert.match((await run({},{name:'../../a b/ü.gcode',bytes:10})).out,/^ok\|u?-\.gcode\|/);},
  'a printer that knows no SIZE is fine':async()=>{assert.match((await run({noSize:true})).out,/^ok/);},
  'a full card is noticed':async()=>{assert.equal((await run({full:true})).out,'error|Only a part of the file arrived on the printer');},
  'a wrong access code is named, nothing is sent':async()=>{const r=await run({},{password:'00000000'});assert.match(r.out,/^error\|The printer did not accept the access code/);assert.equal(r.seen.file.length,0);const s=await run({},{password:'00000000',start:true});assert.match(s.out,/^error\|The printer did not accept the access code/);},
  'a code or serial number that could change a message is refused':async()=>{assert.equal((await run({},{password:'1\r\nDELE x'})).out,'error|Invalid LAN access code');assert.equal((await run({},{serialNumber:'a/#',start:true})).out,'error|Invalid printer serial number');},
  'started only when the printer says so':async()=>{const r=await run({},{start:true});assert.equal(r.out,'ok|My-part.gcode|true|');assert.ok(r.whole);assert.deepEqual(r.seen.published.map(p=>p.topic),[`device/${serial}/request`,`device/${serial}/request`]);assert.deepEqual(r.seen.published[1].message.print,{sequence_id:'2',command:'gcode_file',param:'/My-part.gcode'});},
  'a package is started as the plate in it':async()=>{const r=await run({},{start:true,name:'My part.gcode.3mf'});assert.equal(r.out,'ok|My-part.gcode.3mf|true|');const p=r.seen.published[1].message.print;assert.deepEqual([p.command,p.param,p.url,p.subtask_name,p.use_ams,p.bed_leveling],['project_file','Metadata/plate_1.gcode','file:///sdcard/My-part.gcode.3mf','My-part',false,true]);assert.equal((await run({refuse:'not allowed'},{start:true,name:'a.gcode.3mf'})).out,'ok|a.gcode.3mf|false|not allowed');},
  'a printer that ignores the start is not called started':async()=>{assert.equal((await run({ignores:true},{start:true})).out,'ok|My-part.gcode|false|unconfirmed');},
  'the reason of a refusal is passed on':async()=>{assert.equal((await run({refuse:'not allowed'},{start:true})).out,'ok|My-part.gcode|false|not allowed');},
  'a printer at work gets neither file nor job':async()=>{for(const state of ['RUNNING','PAUSE']){const r=await run({state},{start:true});assert.equal(r.out,'error|The printer is busy');assert.equal(r.seen.commands.length,0);assert.equal(r.seen.published.length,1);}},
  'the serial number comes from the certificate, without the code':async()=>{const one=await printer({}),ask=()=>new Promise(done=>{let all='';const child=spawn(join(dir,'probe'),['serial',String(one.mqttPort)]);child.stdout.on('data',d=>all+=d);child.on('close',()=>done(all.trim()));});assert.equal(await ask(),`serial|${serial}`);assert.equal(one.seen.commands.length+one.seen.published.length,0);one.close();assert.match(await ask(),/^error\|No printer found at this address/);},
  'a start without a serial number is refused':async()=>{assert.match((await run({},{start:true,serialNumber:''})).out,/^error\|Enter the printer serial/);},
 };
 const results=await Promise.all(Object.entries(cases).map(async([name,check])=>{try{await check();return `PASS: ${name}`;}catch(error){process.exitCode=1;return `FAIL: ${name}\n${error.message}`;}}));
 console.log(results.join('\n'));
}finally{await rm(dir,{recursive:true,force:true});}
