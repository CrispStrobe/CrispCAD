// SPDX-License-Identifier: BSD-3-Clause
// The link between this host and one open CrispCAD editor. The editor connects to a loopback address
// with a one-time token and stays the owner of its model: it sends every change here, and an edit
// made by a tool is proposed to it as one Undo step. The editor refuses a proposal when the user has
// changed the model since the tool read it, so neither side overwrites the other. Plain HTTP with
// long polling keeps this free of dependencies. Nothing listens until a tool asks for it.
import {createServer} from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {t} from '@brickwright/cad-core';

const MAX_BODY=16*1024*1024,POLL_MS=20_000,SILENT_MS=60_000,ANSWER_MS=30_000;
/** `adopt(document,label)` takes the editor's model into the host; called in order. */
export async function createLiveLink({adopt}){
 const token=randomBytes(24).toString('hex');let editor,pending,wake,proposals=0,closed=false;
 const alive=()=>!!editor&&Date.now()-editor.seen<SILENT_MS;
 const allowed=value=>{const given=Buffer.from(String(value??'')),wanted=Buffer.from(`Bearer ${token}`);return given.length===wanted.length&&timingSafeEqual(given,wanted);};
 const body=request=>new Promise((resolve,reject)=>{const chunks=[];let size=0;request.on('data',chunk=>{size+=chunk.length;if(size>MAX_BODY){reject(Object.assign(new Error('Too large'),{status:413}));request.destroy();}else chunks.push(chunk);});request.on('end',()=>{try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}'));}catch{reject(Object.assign(new Error('Invalid JSON'),{status:400}));}});request.on('error',reject);});
 const refuse=(status,message)=>Object.assign(new Error(message),{status});
 const settle=(error)=>{const current=pending;pending=undefined;if(!current)return;clearTimeout(current.timer);error?current.reject(error):current.resolve();};
 const drop=()=>{editor=undefined;wake?.();wake=undefined;settle(new Error(t('The editor disconnected before it applied the change. Nothing was changed.')));};
 async function route(request,url){
  if(request.method==='POST'&&url.pathname==='/connect'){
   const input=await body(request);
   if(alive())throw refuse(409,t('Another editor window is already connected.'));
   if(!input.document||!Number.isSafeInteger(input.version))throw refuse(400,'document and version required');
   if(editor)drop();
   const next={id:randomBytes(12).toString('hex'),seen:Date.now(),version:input.version,title:String(input.document.title??'')};
   await adopt(input.document,'Connected editor');editor=next;return {session:next.id};
  }
  if(!editor||request.headers['x-session']!==editor.id)throw refuse(410,t('This connection has ended. Connect again.'));
  editor.seen=Date.now();
  if(request.method==='POST'&&url.pathname==='/change'){
   const input=await body(request);if(!input.document||!Number.isSafeInteger(input.version)||input.version<=editor.version)throw refuse(400,'a newer version is required');
   editor.version=input.version;editor.title=String(input.document.title??'');
   await adopt(input.document,typeof input.label==='string'?input.label.slice(0,200):'Edit');return {};
  }
  if(request.method==='GET'&&url.pathname==='/next'){
   wake?.();
   if(!pending||pending.sent)await new Promise(resolve=>{const timer=setTimeout(done,POLL_MS);function done(){clearTimeout(timer);if(wake===done)wake=undefined;resolve();}wake=done;request.on('close',done);});
   if(editor)editor.seen=Date.now();
   if(!pending||pending.sent)return {};
   pending.sent=true;return {proposal:{id:pending.id,label:pending.label,base:pending.base,document:pending.document}};
  }
  if(request.method==='POST'&&url.pathname==='/answer'){
   const input=await body(request);if(!pending||input.id!==pending.id)return {};
   if(input.applied===true&&Number.isSafeInteger(input.version)){editor.version=input.version;settle();}
   else settle(new Error(t('The user changed the model in the editor. Read the model again and retry.')));
   return {};
  }
  if(request.method==='POST'&&url.pathname==='/disconnect'){drop();return {};}
  throw refuse(404,'Not found');
 }
 const server=createServer((request,response)=>{
  const port=server.address()?.port,origin=request.headers.origin,headers={'content-type':'application/json','cache-control':'no-store',...(origin?{'access-control-allow-origin':origin,vary:'Origin'}:{})};
  const send=(status,value)=>{if(response.destroyed)return;response.writeHead(status,headers);response.end(JSON.stringify(value));};
  // A page that rebinds its own name to 127.0.0.1 does not get past the Host header; the token stops the rest.
  if(![`127.0.0.1:${port}`,`localhost:${port}`].includes(request.headers.host))return send(403,{error:'Forbidden'});
  if(request.method==='OPTIONS'){response.writeHead(204,{...headers,'access-control-allow-headers':'authorization,content-type,x-session','access-control-allow-methods':'GET,POST','access-control-allow-private-network':'true','access-control-max-age':'600'});return response.end();}
  if(!allowed(request.headers.authorization))return send(401,{error:t('Wrong or expired connection code.')});
  route(request,new URL(request.url,'http://127.0.0.1')).then(value=>send(200,value),error=>send(error.status??500,{error:error.message}));
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 return {
  address:`http://127.0.0.1:${server.address().port}/#${token}`,
  get connected(){return alive();},get title(){return alive()?editor.title:undefined;},
  /** Hands an edit to the editor; resolves when it is in the editor's model. */
  propose(document,label){
   if(!alive()){if(editor)drop();return Promise.reject(new Error(t('No editor is connected any more. Connect it again, or start without a live session.')));}
   return new Promise((resolve,reject)=>{pending={id:++proposals,document,label,base:editor.version,resolve,reject,sent:false,timer:setTimeout(()=>settle(new Error(t('The editor did not answer. Nothing was changed.'))),ANSWER_MS)};wake?.();});
  },
  async close(){if(closed)return;closed=true;drop();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));},
 };
}
