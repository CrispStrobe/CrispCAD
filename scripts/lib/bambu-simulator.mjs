// SPDX-License-Identifier: BSD-3-Clause
// A Bambu Lab printer made of two local TLS servers (FTPS and MQTT), for the Swift client of the apps
// (scripts/verify-bambu.mjs) and the client of the command line (tests/bambu-client.test.ts).
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:tls';
import {join} from 'node:path';

export const code='12345678',serial='03900A000000001';
/** Makes the printer's own certificate in `dir`; the result starts one printer, `how` says what it does differently. */
export async function bambuSimulator(dir){
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','2','-subj',`/CN=${serial}`,'-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem')],{stdio:'ignore'});
 const tls={key:await readFile(join(dir,'key.pem')),cert:await readFile(join(dir,'cert.pem')),maxVersion:'TLSv1.2',sessionIdContext:'printer'};
 const listen=server=>new Promise(done=>server.listen(0,'127.0.0.1',()=>done(server.address().port)));
 return async function printer(how={}){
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
     if(message.print){const {command}=message.print;if(how.refuse)report({command,result:'failed',reason:how.refuse});else if(!how.silent&&!how.ignores){report({command,result:'success'});setTimeout(()=>report({command:'push_status',gcode_state:'PREPARE'}),100);}}
    }}});
  });
  const [ftpPort,mqttPort]=[await listen(ftp),await listen(mqtt)];
  return {ftpPort,mqttPort,seen,close(){for(const s of sockets)s.destroy();for(const server of [ftp,mqtt,...servers])server.close();}};
 };
}
