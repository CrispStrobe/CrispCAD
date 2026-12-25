// SPDX-License-Identifier: BSD-3-Clause
// Slicing and sending to a Bambu Lab printer from the command line, against a printer made of two local servers.
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {bambuSimulator,code,serial} from '../scripts/lib/bambu-simulator.mjs';
import {gcodeFileName,printerSerial,sendToBambu} from '../apps/cli/bambu-client.mjs';

let folder='',printer:any;
beforeAll(async()=>{folder=await mkdtemp(join(tmpdir(),'cad-bambu-'));printer=await bambuSimulator(folder);});
afterAll(()=>rm(folder,{recursive:true,force:true}));

describe('the client of the command line',()=>{
 async function run(how:object,{bytes=300_000,start=false,name='My part.gcode',accessCode=code,serialNumber=serial}={}){
  const made=await printer(how),data=Buffer.from(Uint8Array.from({length:bytes},(_,i)=>i*7&255));let out;
  try{const done=await sendToBambu({host:'127.0.0.1',accessCode,ftpPort:made.ftpPort,mqttPort:made.mqttPort},data,{name,serial:serialNumber,start,confirmMs:1500});out=`ok|${done.filename}|${done.started}|${done.note}`;}
  catch(error){out=`error|${(error as Error).message}`;}
  await new Promise(done=>setTimeout(done,50));made.close();
  return {out,seen:made.seen,whole:made.seen.file.equals(data)};
 }
 it('sends a file whole, encrypted and in the same TLS session, and starts nothing',async()=>{
  const r=await run({reuse:true},{bytes:5_000_000});
  expect(r.out).toBe('ok|My-part.gcode|false|');expect(r.whole).toBe(true);expect(r.seen.reused).toBe(true);expect(r.seen.published).toEqual([]);
  expect(r.seen.commands).toEqual(['USER bblp','PASS','PBSZ 0','PROT P','TYPE I','PASV','STOR My-part.gcode','SIZE My-part.gcode','QUIT']);
 },60_000);
 it('says started only when the printer does',async()=>{
  const r=await run({},{start:true});expect(r.out).toBe('ok|My-part.gcode|true|');expect(r.whole).toBe(true);
  expect(r.seen.published.map((p:any)=>p.topic)).toEqual([`device/${serial}/request`,`device/${serial}/request`]);
  expect(r.seen.published[1].message.print).toEqual({sequence_id:'2',command:'gcode_file',param:'/My-part.gcode'});
  expect((await run({ignores:true},{start:true})).out).toBe('ok|My-part.gcode|false|unconfirmed');
  expect((await run({refuse:'not allowed'},{start:true})).out).toBe('ok|My-part.gcode|false|not allowed');
 },60_000);
 it('leaves a printer at work alone',async()=>{
  for(const state of ['RUNNING','PAUSE']){const r=await run({state},{start:true});expect(r.out).toBe('error|The printer is busy');expect(r.seen.commands).toEqual([]);expect(r.seen.published).toHaveLength(1);}
 },60_000);
 it('names a wrong code, a full card and a missing serial number',async()=>{
  for(const start of [false,true]){const r=await run({},{accessCode:'00000000',start});expect(r.out).toMatch(/^error\|The printer did not accept the access code/);expect(r.out).not.toContain('00000000');expect(r.seen.file).toHaveLength(0);}
  expect((await run({full:true})).out).toBe('error|Only a part of the file arrived on the printer');
  expect((await run({noSize:true})).out).toMatch(/^ok/);
  expect((await run({},{start:true,serialNumber:''})).out).toMatch(/^error\|Enter the printer serial/);
 },60_000);
 it('refuses what could change a message',async()=>{
  expect((await run({},{accessCode:'1\r\nDELE x'})).out).toBe('error|Invalid LAN access code');
  expect((await run({},{serialNumber:'a/#',start:true})).out).toBe('error|Invalid printer serial number');
  expect(['../../a b/ü.gcode','','..','part','Part.GCODE'].map(gcodeFileName)).toEqual(['-.gcode','design.gcode','design.gcode','part.gcode','Part.GCODE']);
 });
 it('reads the serial number from the certificate, without the code',async()=>{
  const made=await printer({});try{expect(await printerSerial('127.0.0.1',made.mqttPort)).toBe(serial);expect(made.seen.commands).toEqual([]);}finally{made.close();}
  await expect(printerSerial('127.0.0.1',made.mqttPort)).rejects.toThrow('The printer does not answer');
 },30_000);
});

describe('slice and print',()=>{
 const cli=(...args:string[])=>promisify(execFile)(process.execPath,[resolve('apps/cli/crispcad.mjs'),...args],{maxBuffer:64*1024*1024});
 it('writes G-code for the A1 with its start sequence, inside the bed',async()=>{
  const project=join(folder,'cube.bcad'),out=join(folder,'cube.gcode');await cli('run',project,'box 20,20,20');const before=await readFile(project);
  const report=JSON.parse((await cli('slice',project,out,'--infill','20','--bed-temp','55')).stdout),gcode=await readFile(out,'utf8');
  expect(report).toMatchObject({printer:'bambu-a1',layers:100,fitsBed:true,path:out,bytes:Buffer.byteLength(gcode)});expect(report.filamentG).toBeGreaterThan(2);expect(report.filamentG).toBeLessThan(10);
  expect(gcode).toContain('Machine: A1');expect(gcode).toMatch(/M1[49]0 S55/);expect(await readFile(project)).toEqual(before);
 },180_000);
 it('refuses other presets and bad addresses before it asks for the code or connects',async()=>{
  const project=join(folder,'other.bcad');await cli('run',project,'box 20,20,20');
  await expect(cli('print',project,'127.0.0.1','--printer','prusa-mini')).rejects.toMatchObject({stderr:expect.stringContaining('Slice for this printer first')});
  await expect(cli('print',project,'127.0.0.1','--serial','01P00A000000001')).rejects.toMatchObject({stderr:expect.stringContaining('This G-code is not for a Bambu Lab P1S.')});
  await expect(cli('print',project,'a b')).rejects.toMatchObject({stderr:expect.stringContaining('Invalid printer host')});
 },180_000);
});
