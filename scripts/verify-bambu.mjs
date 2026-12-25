// SPDX-License-Identifier: BSD-3-Clause
// Runs apps/shared/BambuPrinter.swift against a printer made of two local TLS servers (FTPS and MQTT). macOS only.
import {execFileSync, spawn} from 'node:child_process';
import {mkdtemp, writeFile, readFile, rm} from 'node:fs/promises';
import {createServer} from 'node:tls';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
if(process.platform!=='darwin')throw Error('This check needs macOS and the Xcode command line tools');
const dir=await mkdtemp(join(tmpdir(),'crispcad-bambu-'));
const code='12345678',serial='03900A000000001';
try{
 await writeFile(join(dir,'main.swift'),`import Foundation
let a = CommandLine.arguments
let printer = BambuPrinter(host: "127.0.0.1", accessCode: a[3], ftpPort: UInt16(a[1])!, mqttPort: UInt16(a[2])!, confirmSeconds: 2)
do {
    let done = try printer.send(Data((0..<Int(a[4])!).map { UInt8($0 * 7 & 255) }), name: a[7], serial: a[5], start: a[6] == "1")
    print("ok|\\(done.filename)|\\(done.started)|\\(done.note)")
} catch { print("error|\\(error.localizedDescription)") }
`);
 execFileSync('xcrun',['swiftc','-swift-version','5','-suppress-warnings','apps/shared/BambuPrinter.swift',join(dir,'main.swift'),'-o',join(dir,'probe')],{stdio:'inherit'});
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','2','-subj',`/CN=${serial}`,'-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem')],{stdio:'ignore'});
 const tls={key:await readFile(join(dir,'key.pem')),cert:await readFile(join(dir,'cert.pem')),maxVersion:'TLSv1.2',sessionIdContext:'printer'};
 const listen=server=>new Promise(done=>server.listen(0,'127.0.0.1',()=>done(server.address().port)));

 /** One run against one printer; `how` says what this printer does differently. */
 async function run(how,{bytes=300_000,start=false,name='My part.gcode',password=code,serialNumber=serial}={}){
  const seen={commands:[],file:Buffer.alloc(0),reused:undefined,published:[]},sockets=new Set(),keep=s=>{sockets.add(s);s.on('close',()=>sockets.delete(s));s.on('error',()=>{});};
  // Like a real server, control and data connections share the sessions they know.
  const known=new Map(),remember=server=>{server.on('newSession',(id,data,done)=>{known.set(id.toString('hex'),data);done();});server.on('resumeSession',(id,done)=>done(null,known.get(id.toString('hex'))??null));return server;};
  const servers=[],ftp=createServer(tls,socket=>{
   keep(socket);let text='',protectedData=false,data;socket.write('220-Welcome\r\n220 ready\r\n');
   socket.on('data',async chunk=>{text+=chunk;for(let at;(at=text.indexOf('\r\n'))>=0;){
    const line=text.slice(0,at);text=text.slice(at+2);seen.commands.push(line.startsWith('PASS')?'PASS':line);const [verb,rest]=[line.split(' ')[0],line.slice(line.indexOf(' ')+1)];
    if(verb==='USER')socket.write('331 password\r\n');
    else if(verb==='PASS')socket.write(rest===code?'230 in\r\n':'530 Login incorrect.\r\n');
    else if(verb==='PBSZ'||verb==='TYPE')socket.write('200 ok\r\n');
    else if(verb==='PROT'){protectedData=rest==='P';socket.write('200 ok\r\n');}
    else if(verb==='PASV'){
     data=remember(createServer(tls));servers.push(data);const port=await listen(data);
     data.on('secureConnection',one=>{keep(one);seen.reused=one.isSessionReused();
      if(how.reuse&&!seen.reused){one.destroy();socket.write('522 SSL connection failed; session reuse required\r\n');return;}
      one.on('data',part=>{seen.file=Buffer.concat([seen.file,part]);});
      one.on('end',()=>{one.end();data.close();if(how.full)seen.file=seen.file.subarray(0,1000);socket.write('226 done\r\n');});});
     // Some printers name an address of their own that is of no use here.
     socket.write(`227 Entering Passive Mode (10,9,8,7,${port>>8},${port&255}).\r\n`);
    }else if(verb==='STOR')socket.write(protectedData?'150 go\r\n':'521 PROT P required\r\n');
    else if(verb==='SIZE')socket.write(how.noSize?'550 no\r\n':`213 ${seen.file.length}\r\n`);
    else socket.write('221 bye\r\n');
   }});
  });
  remember(ftp);
  const mqtt=createServer(tls,socket=>{
   keep(socket);let pending=Buffer.alloc(0);
   const packet=(type,body)=>{const head=[type];let n=body.length;do{const low=n%128;n=Math.floor(n/128);head.push(n?low|128:low);}while(n);return Buffer.concat([Buffer.from(head),body]);};
   const text=value=>{const b=Buffer.from(value);return Buffer.concat([Buffer.from([b.length>>8,b.length&255]),b]);};
   const report=print=>{const p=packet(0x30,Buffer.concat([text(`device/${serial}/report`),Buffer.from(JSON.stringify({print}))]));socket.write(p.subarray(0,5));setTimeout(()=>socket.write(p.subarray(5)),10);};
   socket.on('data',chunk=>{pending=Buffer.concat([pending,chunk]);for(;;){
    if(pending.length<2)return;let n=0,shift=0,at=1;for(;;){if(at>=pending.length)return;const b=pending[at++];n+=(b&127)<<shift;shift+=7;if(b<128)break;}
    if(pending.length<at+n)return;const type=pending[0],body=pending.subarray(at,at+n);pending=pending.subarray(at+n);
    if(type===0x10)socket.write(Buffer.from([0x20,2,0,body.includes(code)?0:5]));
    else if(type===0x82)socket.write(Buffer.from([0x90,3,0,1,0]));
    else if(type===0x30){const length=body.readUInt16BE(0),message=JSON.parse(body.subarray(2+length));seen.published.push({topic:body.subarray(2,2+length).toString(),message});
     if(message.pushing&&!how.silent)report({command:'push_status',filler:'x'.repeat(20_000),gcode_state:how.state??'IDLE'});
     if(message.print){if(how.refuse)report({command:'gcode_file',result:'failed',reason:how.refuse});else if(!how.silent&&!how.ignores){report({command:'gcode_file',result:'success'});setTimeout(()=>report({command:'push_status',gcode_state:'PREPARE'}),100);}}
    }}});
  });
  const ports=[await listen(ftp),await listen(mqtt)];
  const out=await new Promise(done=>{let all='';const child=spawn(join(dir,'probe'),[...ports.map(String),password,String(bytes),serialNumber,start?'1':'0',name]);child.stdout.on('data',d=>all+=d);const limit=setTimeout(()=>{all+=`hangs after ${seen.commands.join(', ')}`;child.kill('SIGKILL');},40_000);child.on('close',()=>{clearTimeout(limit);done(all.trim());});});
  for(const s of sockets)s.destroy();for(const server of [ftp,mqtt,...servers])server.close();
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
  'a printer that ignores the start is not called started':async()=>{assert.equal((await run({ignores:true},{start:true})).out,'ok|My-part.gcode|false|unconfirmed');},
  'the reason of a refusal is passed on':async()=>{assert.equal((await run({refuse:'not allowed'},{start:true})).out,'ok|My-part.gcode|false|not allowed');},
  'a printer at work gets neither file nor job':async()=>{for(const state of ['RUNNING','PAUSE']){const r=await run({state},{start:true});assert.equal(r.out,'error|The printer is busy');assert.equal(r.seen.commands.length,0);assert.equal(r.seen.published.length,1);}},
  'a start without a serial number is refused':async()=>{assert.match((await run({},{start:true,serialNumber:''})).out,/^error\|Enter the printer serial/);},
 };
 const results=await Promise.all(Object.entries(cases).map(async([name,check])=>{try{await check();return `PASS: ${name}`;}catch(error){process.exitCode=1;return `FAIL: ${name}\n${error.message}`;}}));
 console.log(results.join('\n'));
}finally{await rm(dir,{recursive:true,force:true});}
