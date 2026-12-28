// SPDX-License-Identifier: BSD-3-Clause
// Exercise the distributed worker and WASM with the projects actually shipped by CrispWright.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {join,resolve} from 'node:path';
import {chromium} from '@playwright/test';
import {extractCadProject} from '@brickwright/cad-brickwright';
import {Quaternion,Vector3} from 'three';

const root=resolve(process.argv[2]??'../local/lite-work','overlay/scratch-gui/static');
const sdk=join(root,'cad-sdk');
const manifest=JSON.parse(readFileSync(join(sdk,'manifest.json'),'utf8'));
const assets=Object.keys(manifest.files);
function asset(pattern){
 const matches=assets.filter(name=>pattern.test(name));
 assert.equal(matches.length,1,String(pattern));
 return matches[0];
}
const worker=asset(/^assets\/simulation\.worker-[\w-]+\.js$/);
const wasm=asset(/^assets\/manifold-[\w-]+\.wasm$/);
const project=name=>extractCadProject(readFileSync(join(root,'cad-robots',name+'.sb3')));
const server=createServer((req,res)=>{
 if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html>');return;}
 const file=req.url.slice(1);
 if(!assets.includes(file)||!/^assets\/[\w.-]+\.(js|wasm)$/.test(file)){res.writeHead(404).end();return;}
 res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':'application/wasm'}).end(readFileSync(join(sdk,file)));
});
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
try{
 await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.evaluate(path=>{
  const simulation=new Worker(path,{type:'module'});
  let request=0;
  window.send=command=>new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(new Error('Worker timed out on '+command.op)),180000);
   simulation.onerror=e=>{clearTimeout(timer);reject(new Error(e.message));};
   simulation.onmessage=({data})=>{
    clearTimeout(timer);
    if(data.request!==request)return reject(new Error('Mismatched worker reply'));
    if(data.error)reject(new Error(data.error));else resolve(data.frame);
   };
   simulation.postMessage({...command,request:++request});
  });
 },worker);
 const send=command=>page.evaluate(cmd=>window.send(cmd),command);
 const start=async name=>{
  const document=project(name);
  assert.ok(document?.roots.length,name);
  const frame=await send({op:'start',document,locale:'en',wasmURL:new URL(wasm,page.url()).href,fixBase:true});
  assert.equal(frame.time,0);
 };
 const motor=(id,speedDps,torqueNm)=>send({op:'motor',id,speedDps,torqueNm});
 const slider=(id,speedMmS,forceN)=>send({op:'slider',id,speedMmS,forceN});
 const advance=n=>page.evaluate(async n=>{
  let frame;
  for(let i=0;i<n;i++)frame=await window.send({op:'step',seconds:.05});
  return frame;
 },n);
 const park=async()=>{
  await send({op:'stop-motors',action:'brake'});
  assert.deepEqual((await send({op:'park'})).poses,[]);
 };
 function point(frame,id,xyz){
  const pose=frame.poses.find(p=>p.id===id);
  return new Vector3(...xyz).applyQuaternion(new Quaternion(...pose.quaternion)).add(new Vector3(...pose.positionMm));
 }

 await start('quasar');
 await motor('dial-a',30,.25);
 const dial=(await advance(1)).angles['dial-a'];
 console.log('Quasar dial at 50 ms (deg)',dial);
 assert.ok(Math.abs(dial-1.5)<.05);
 await park();

 // Restart from the parked scene without sending the document again.
 const reset=await send({op:'start',locale:'en',wasmURL:new URL(wasm,page.url()).href,fixBase:true});
 assert.equal(reset.time,0);
 const press=seconds=>page.evaluate(async seconds=>{
  let frame;
  for(let i=0;i<seconds*200;i++){
   const angleRad=Math.min(Math.PI/2,window.pressTime*Math.PI/3);
   frame=await window.send({op:'actuator-step',impulses:[],servos:[{id:'dial-a',angleRad,torqueNm:.35,enabled:true}],telemetryOnly:i+1<seconds*200});
   window.pressTime=frame.time;
  }
  return frame;
 },seconds);
 await page.evaluate(()=>{window.pressTime=0;});
 await slider('ram-b',20,.2);
 assert.ok(Math.abs((await press(3)).angles['dial-a']-90)<.5);
 await slider('ram-b',-20,.1);
 const contact=(await press(1)).linearPositions['ram-b'];
 assert.ok(contact>-6&&contact<-3);
 await slider('ram-b',20,.2);
 await press(1);
 await slider('ram-b',0,.2);
 await slider('eject-c',60,.05);
 const out=await press(2);
 const blank=frame=>point(frame,'blank',[0,-20,46.2]);
 console.log('Quasar ejector and blank at 7 s (mm)',out.linearPositions['eject-c'],blank(out).toArray());
 assert.ok(Math.abs(out.linearPositions['eject-c']-80)<.5&&blank(out).x>36);
 await slider('eject-c',-60,.05);
 await press(2);
 await slider('eject-c',0,.05);
 const home=await press(.5);
 assert.ok(Math.abs(home.linearPositions['eject-c'])<1&&blank(home).z<20&&blank(home).z>5);
 await park();

 await start('titan');
 await motor('indexer-a',4.5*180/Math.PI,.25);
 await advance(2);
 await slider('jaw-left-b',120,25);
 await slider('jaw-right-c',120,25);
 for(const ms of [250,600]){
  const vise=await advance(ms===250?3:7);
  const stock=point(vise,'workpiece',[0,0,50.2]);
  const opening=50-vise.linearPositions['jaw-left-b']-vise.linearPositions['jaw-right-c'];
  console.log(`Titan opening and stock at ${ms} ms (mm)`,opening,stock.toArray());
  assert.ok(vise.angles['indexer-a']>60&&Math.abs(opening-16)<.5);
  assert.ok(Math.hypot(stock.x,stock.y)<.4&&Math.abs(stock.z-50)<.25);
  if(ms===600)assert.ok(Math.abs(vise.angles['indexer-a']-120)<.5);
 }
 await park();

 await start('cyclone');
 await slider('gantry-a',80,15);
 await slider('gantry-b',120,15);
 await motor('sweeper-c',3.5*180/Math.PI,.2);
 const sweep=await advance(5);
 const puck=point(sweep,'puck-1',[34,24,6]);
 console.log('Cyclone paddle (deg) and puck at 250 ms (mm)',sweep.angles['sweeper-c'],puck.toArray());
 assert.ok(sweep.angles['sweeper-c']>10&&puck.y>42&&Math.abs(puck.z-6)<.5);
 await park();
 console.log('PASS packaged simulation worker',manifest.commit);
}finally{
 await browser.close();
 server.close();
}
