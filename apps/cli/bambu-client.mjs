// SPDX-License-Identifier: BSD-3-Clause
// Talks to a Bambu Lab printer in the local network, for the command line: implicit FTPS (990) for the file, MQTT 3.1.1
// over TLS (8883) for starting it. The same steps and answers as apps/shared/BambuPrinter.swift of the Mac and iPad apps;
// both run against scripts/lib/bambu-simulator.mjs. The access code never appears in an error or in the result.
import {connect as tcp} from 'node:net';
import {connect as secure} from 'node:tls';
import {constants,randomInt} from 'node:crypto';
import {basename} from 'node:path';
import {t} from '@brickwright/cad-core';

const BUSY=new Set(['RUNNING','PREPARE','PAUSE','SLICING']),QUIET=20_000;
// A printer's certificate is its own and signed by no public authority, so it is not checked, as in Bambu Lab's own programs in
// LAN mode. TLS 1.2: a session can then be carried from the control to the data connection, which some printers insist on; by its id (no tickets), as the apps do.
const TLS={secureOptions:constants.SSL_OP_NO_TICKET,rejectUnauthorized:false,minVersion:'TLSv1.2',maxVersion:'TLSv1.2'};

export function gcodeFileName(raw){
 const base=basename(String(raw)).replace(/[^A-Za-z0-9._-]/g,'-').replace(/^\.+|\.+$/g,'')||'design';
 return /\.gcode(\.3mf)?$/i.test(base)?base:`${base}.gcode`;
}
/** Address, code and serial number go into FTP and MQTT messages, so nothing that could end a line or a topic. */
export function checkPrinter({host,accessCode,serial=''}){
 if(!/^[A-Za-z0-9.:-]+$/.test(host??''))throw new Error(t('Invalid printer host'));
 if(accessCode!==undefined&&!/^[A-Za-z0-9]{1,64}$/.test(accessCode))throw new Error(t('Invalid LAN access code'));
 if(serial&&!/^[A-Za-z0-9]{1,64}$/.test(serial))throw new Error(t('Invalid printer serial number'));
}

/** A socket read piece by piece: next() gives the following bytes, or undefined when none came in time. */
function reader(socket){
 const pieces=[];let broken=false,wake;
 const stir=()=>{const go=wake;wake=undefined;go?.();};
 socket.on('data',piece=>{pieces.push(piece);stir();});
 for(const event of ['end','close','error'])socket.on(event,()=>{broken=true;stir();});
 return async milliseconds=>{
  const end=Date.now()+milliseconds;
  while(!pieces.length){
   if(broken)throw new Error(t('The connection to the printer broke'));
   const left=end-Date.now();if(left<=0)return undefined;
   await new Promise(done=>{const timer=setTimeout(done,left);wake=()=>{clearTimeout(timer);done();};});
  }
  return pieces.shift();
 };
}
function open(host,port){
 return new Promise((done,fail)=>{
  const socket=tcp({host,port}),stop=()=>{socket.destroy();fail(new Error(t('The printer does not answer')));},timer=setTimeout(stop,10_000);
  socket.once('error',()=>{clearTimeout(timer);stop();});
  socket.once('connect',()=>{clearTimeout(timer);socket.removeAllListeners('error');socket.on('error',()=>{});done(socket);});
 });
}
function shakeHands(socket,session){
 return new Promise((done,fail)=>{
  const made=secure({...TLS,socket,...(session?{session}:{})}),stop=()=>{made.destroy();fail(new Error(t('No secure connection to the printer')));},timer=setTimeout(stop,QUIET);
  made.once('error',()=>{clearTimeout(timer);stop();});made.once('close',()=>{clearTimeout(timer);stop();});
  made.once('secureConnect',()=>{clearTimeout(timer);made.removeAllListeners('error');made.removeAllListeners('close');made.on('error',()=>{});done(made);});
 });
}

/** The serial number the printer names in its own certificate; '' when it names none. Needs no access code. */
export async function printerSerial(host,port=8883){
 checkPrinter({host});
 const socket=await shakeHands(await open(host,port));
 try{const name=socket.getPeerCertificate()?.subject?.CN;return typeof name==='string'&&/^[A-Za-z0-9]{10,64}$/.test(name)?name:'';}finally{socket.destroy();}
}

async function upload({host,accessCode,ftpPort=990},bytes,file){
 const control=await shakeHands(await open(host,ftpPort)),read=reader(control);let text='',data;
 const reply=async()=>{
  let first;
  for(;;){
   for(let at;(at=text.indexOf('\n'))>=0;){
    const line=text.slice(0,at).trim();text=text.slice(at+1);
    if(!/^\d{3}/.test(line))continue;
    // "230-…" opens an answer of several lines that "230 …" closes.
    if(line[3]==='-'){first??=line.slice(0,3);continue;}
    if(first&&!line.startsWith(first))continue;
    return {code:Number(line.slice(0,3)),line};
   }
   if(text.length>65536)throw new Error(t('The printer sent an unreadable answer'));
   const piece=await read(QUIET);if(!piece)throw new Error(t('The printer does not answer'));text+=piece.toString('utf8');
  }
 };
 const ask=async(command,accepted,failure)=>{control.write(command+'\r\n');const answer=await reply();if(!accepted.includes(answer.code))throw new Error(`${failure} (${answer.line})`);return answer.line;};
 try{
  if((await reply()).code!==220)throw new Error(t('The printer refused the connection'));
  const refused=t('The printer did not accept the access code'),plain=t('The printer does not encrypt transfers'),failed=t('The upload failed');
  control.write('USER bblp\r\n');const user=await reply();
  if(user.code===331)await ask(`PASS ${accessCode}`,[230],refused);else if(user.code!==230)throw new Error(refused);
  await ask('PBSZ 0',[200],plain);await ask('PROT P',[200],plain);await ask('TYPE I',[200],failed);
  const numbers=/\((\d+(?:,\d+){5})\)/.exec((await ask('PASV',[227],failed)).replace(/ /g,''))?.[1].split(',').map(Number);
  if(!numbers||numbers.some(n=>n>255))throw new Error(failed);
  // The address in the answer is ignored: the file goes to the printer that was asked, nowhere else.
  const raw=await open(host,numbers[4]*256+numbers[5]);data=raw;
  await ask(`STOR ${file}`,[150,125],failed);
  data=await shakeHands(raw,control.getSession());data.resume();
  await new Promise((done,fail)=>{
   data.setTimeout(30_000,()=>fail(new Error(t('The printer does not answer'))));
   data.once('error',()=>fail(new Error(t('The connection to the printer broke'))));data.once('close',()=>fail(new Error(t('The connection to the printer broke'))));
   data.end(bytes,done);
  });
  const end=await reply();if(end.code!==226&&end.code!==250)throw new Error(`${failed} (${end.line})`);
  // A full card can end a transfer early without an error; the size says whether all of it arrived.
  control.write(`SIZE ${file}\r\n`);const size=await reply(),stored=size.code===213?Number(size.line.slice(4)):NaN;
  if(Number.isFinite(stored)&&stored!==bytes.length)throw new Error(t('Only a part of the file arrived on the printer'));
  control.write('QUIT\r\n');
 }finally{data?.destroy();control.end();setTimeout(()=>control.destroy(),500).unref();}
}

const word=text=>{const bytes=Buffer.from(text);return Buffer.concat([Buffer.from([bytes.length>>8,bytes.length&255]),bytes]);};
const packet=(type,body)=>{const head=[type];let length=body.length;do{const low=length%128;length=Math.floor(length/128);head.push(length?low|128:low);}while(length);return Buffer.concat([Buffer.from(head),body]);};

/** The printer's own message channel. */
async function channel({host,accessCode,mqttPort=8883},serial){
 const socket=await shakeHands(await open(host,mqttPort)),read=reader(socket);let pending=Buffer.alloc(0);
 const next=async end=>{
  for(;;){
   let length=0,shift=0,at=1,whole=false;
   while(at<pending.length&&at<=4){const byte=pending[at++];length|=(byte&127)<<shift;shift+=7;if(byte<128){whole=true;break;}}
   if(!whole&&at>4||length>4*1024*1024)throw new Error(t('The printer sent an unreadable answer'));
   if(whole&&pending.length>=at+length){const found={type:pending[0],body:pending.subarray(at,at+length)};pending=pending.subarray(at+length);return found;}
   const left=end-Date.now(),piece=left>0?await read(left):undefined;if(!piece)return undefined;
   pending=Buffer.concat([pending,piece]);
  }
 };
 const publish=message=>socket.write(packet(0x30,Buffer.concat([word(`device/${serial}/request`),Buffer.from(JSON.stringify(message))])));
 const report=async end=>{
  for(let message;(message=await next(end));){
   if((message.type&0xf0)!==0x30||message.body.length<3)continue;
   try{const print=JSON.parse(message.body.subarray(2+message.body.readUInt16BE(0)+(message.type&6?2:0)).toString('utf8'))?.print;if(print&&typeof print==='object')return print;}catch{/* not a report */}
  }
  return undefined;
 };
 const close=()=>{socket.end(Buffer.from([0xe0,0]));setTimeout(()=>socket.destroy(),500).unref();};
 try{
  // Version 3.1.1; user, password, clean session; 60 s.
  socket.write(packet(0x10,Buffer.concat([word('MQTT'),Buffer.from([4,0xc2,0,60]),word(`crispcad-${randomInt(1,2**32)}`),word('bblp'),word(accessCode)])));
  const answer=await next(Date.now()+10_000);
  if(answer?.type!==0x20||answer.body.length!==2||answer.body[1]!==0)throw new Error(t('The printer did not accept the access code'));
  socket.write(packet(0x82,Buffer.concat([Buffer.from([0,1]),word(`device/${serial}/report`),Buffer.from([0])])));
 }catch(error){close();throw error;}
 return {
  close,
  /** What the printer is doing now; undefined when it does not say. */
  async state(milliseconds){
   publish({pushing:{sequence_id:'1',command:'pushall',version:1,push_target:1}});const end=Date.now()+milliseconds;
   for(let print;(print=await report(end));)if(typeof print.gcode_state==='string')return print.gcode_state.toUpperCase();
   return undefined;
  },
  /** Empty when the printer reported that it prints; otherwise the reason it does not, as far as it says. */
  async start(file,milliseconds){
   // A package names the plate in it. No AMS: the G-code has one filament. The level of the bed is measured; the G-code asks for that flag.
   const packed=/\.3mf$/i.test(file),command=packed?'project_file':'gcode_file';
   publish({print:packed?{sequence_id:'2',command,param:'Metadata/plate_1.gcode',url:`file:///sdcard/${file}`,subtask_name:file.replace(/\.gcode\.3mf$/i,''),project_id:'0',profile_id:'0',task_id:'0',subtask_id:'0',
    use_ams:false,timelapse:false,bed_leveling:true,flow_cali:false,vibration_cali:false,layer_inspect:false}:{sequence_id:'2',command,param:`/${file}`}});const end=Date.now()+milliseconds;
   for(let print;(print=await report(end));){
    const state=typeof print.gcode_state==='string'?print.gcode_state.toUpperCase():'';if(state==='RUNNING'||state==='PREPARE')return '';
    if(print.command===command&&typeof print.result==='string'&&print.result.toLowerCase()!=='success')return typeof print.reason==='string'&&print.reason||print.result;
   }
   return 'unconfirmed';
  }
 };
}

/**
 * Stores G-code or a .gcode.3mf on the printer and, only with `start`, prints it. `started` is true only when the printer itself reported the print;
 * a printer at work gets neither file nor job.
 */
export async function sendToBambu(printer,bytes,{name,serial='',start=false,confirmMs=20_000}){
 checkPrinter({...printer,serial});if(printer.accessCode===undefined)throw new Error(t('Invalid LAN access code'));
 const file=gcodeFileName(name);
 if(!start){await upload(printer,bytes,file);return {filename:file,started:false,note:''};}
 if(!serial)throw new Error(t('Enter the printer serial number to start the print'));
 const messages=await channel(printer,serial);
 try{
  if(BUSY.has(await messages.state(8000)))throw new Error(t('The printer is busy'));
  await upload(printer,bytes,file);
  const note=await messages.start(file,confirmMs);
  return {filename:file,started:!note,note};
 }finally{messages.close();}
}
