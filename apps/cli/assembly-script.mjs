// SPDX-License-Identifier: BSD-3-Clause
// Standalone assembly front end. Lower each expression to an ordinary, editable
// CAD Script body. No interpreter extensions or filesystem reads in saved models.
import {readFile,realpath,stat} from 'node:fs/promises';
import {dirname,relative,resolve,isAbsolute} from 'node:path';
import {createDocument,validateDocument,defaultPartPhysics,defaultSimulationSettings,identityTransform,compileCode,codeSourceMap,
 evaluateExpression,evaluateParameters,materialPhysics,localToWorldPoint,rotatePoint,jointAtWorldFrame,normalizeCodeRevisions} from '@brickwright/cad-core';
import {meshPieces,checkPrintability,exportMeshIssues} from '@brickwright/cad-geometry';
import {cavities} from './shells.mjs';
import {hardware} from './library.mjs';

export function requireThat(ok,code,details={}){
 if(!ok)throw Object.assign(new Error(code),{code,details});
}
export async function readText(path,limit=1048576){
 const info=await stat(path);
 requireThat(info.isFile()&&info.size<=limit,'input-size',{path,limit});
 return readFile(path,'utf8');
}
export async function loadScript(path){
 const text=await readText(path);
 if(!text.trimStart().startsWith('{'))return {plain:text};
 const spec=JSON.parse(text);
 requireThat(spec.format==='crispcad-assembly/1','assembly-format');
 const modules=[];
 const root=await realpath(dirname(path));
 requireThat(Array.isArray(spec.use??[])&&(spec.use??[]).length<=16,'module-limit');
 for(const name of spec.use??[]){
  requireThat(typeof name==='string'&&name.endsWith('.cadlib')&&!isAbsolute(name),'module-path',{name});
  const file=await realpath(resolve(root,name)),rel=relative(root,file);
  requireThat(!rel.startsWith('..')&&!isAbsolute(rel),'module-path',{name});
  modules.push(JSON.parse(await readText(file,65536)));
 }
 return {...spec,modules};
}

// Templates only substitute explicit $formal tokens. Nested calls expand
// inside-out with independent depth, output and invocation budgets.
export function expander(libraries){
 const table=new Map();
 for(const lib of [hardware,...libraries])for(const [signature,body] of Object.entries(lib)){
  const match=/^([A-Za-z]\w*)\(([^()]*)\)$/.exec(signature);
  requireThat(match&&typeof body==='string'&&!table.has(match[1]),'function-signature',{signature});
  const args=match[2].trim()?match[2].split(',').map(x=>x.trim()):[];
  requireThat(args.every(a=>/^[A-Za-z]\w*$/.test(a))&&new Set(args).size===args.length,'function-arguments',{signature});
  table.set(match[1],{args,body});
 }
 return source=>{
  let calls=0;
  function expand(text,stack=[]){
   requireThat(typeof text==='string'&&text.length<=32768&&stack.length<=24,'expansion-budget',{stack});
   let out='',start=0;
   const tokens=/"(?:\\.|[^"\\])*"|\/\/[^\n]*|@([A-Za-z]\w*)\s*\(/g;
   for(let m;(m=tokens.exec(text));){
    const name=m[1];if(!name)continue;
    const fn=table.get(name);
    requireThat(fn&&!stack.includes(name)&&++calls<=256,'function-call',{name,stack});
    let level=1,i=tokens.lastIndex,from=i;const values=[];
    for(;i<text.length;i++){
     const c=text[i];
     if(c==='"'){while(++i<text.length&&text[i]!=='"')if(text[i]==='\\')i++;continue;}
     if(c==='/'&&text[i+1]==='/'){while(i<text.length&&text[i]!=='\n')i++;continue;}
     if('([{'.includes(c))level++;
     if(')]}'.includes(c))level--;
     if(!level||level===1&&c===','){
      const arg=text.slice(from,i).trim();
      if(arg||level||values.length)values.push(expand(arg,[...stack,'#']));
      from=i+1;if(!level)break;
     }
    }
    requireThat(!level&&values.length===fn.args.length&&values.every(Boolean),'function-arity',{name,expected:fn.args.length});
    let length=0;
    const body=fn.body.replace(/\$(\w+)/g,(_,key)=>{
     const value=values[fn.args.indexOf(key)];
     requireThat(value!==undefined,'unknown-formal',{name,key});
     requireThat((length+=value.length+2)<=32768,'expansion-budget',{name});
     return '('+value+')';
    });
    out+=text.slice(start,m.index)+expand(body,[...stack,name]);
    requireThat(out.length<=32768,'expansion-budget',{name});
    tokens.lastIndex=start=i+1;
   }
   return out+text.slice(start);
  }
  return expand(source);
 };
}

const zero=[0,0,0],up=[0,0,1];
const identifier=id=>requireThat(typeof id==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(id)&&!Object.hasOwn(Object.prototype,id),'identifier',{id});
export function compileAssembly(spec,overrides={}){
 const plain=typeof spec.plain==='string';
 const parts=plain?{part:{source:spec.plain}}:spec.parts;
 requireThat(parts&&Object.keys(parts).length>0&&Object.keys(parts).length<=256,'part-count');
 const expand=expander([...(spec.modules??[]),spec.functions??{}]);
 const definitions=Object.fromEntries(Object.entries(spec.parameters??{}).map(([name,value])=>{
  identifier(name);
  requireThat(/^[A-Za-z]\w*$/.test(name),'parameter-name',{name});
  return [name,{expression:String(overrides[name]??value),unit:'scalar'}];
 }));
 if(!plain)for(const key of Object.keys(overrides))requireThat(Object.hasOwn(definitions,key),'unknown-parameter',{key});
 const quantities=evaluateParameters({version:1,parameters:definitions,bindings:[]});
 const lookup=k=>{requireThat(Object.hasOwn(quantities,k),'unknown-parameter',{key:k});return quantities[k];};
 const number=x=>{
  const q=evaluateExpression(String(x),lookup);
  requireThat(!q.boolean&&Number.isFinite(q.value),'number',{x});
  return q.value;
 };
 const vector=v=>{requireThat(Array.isArray(v)&&v.length===3,'vector',{v});return v.map(number);};
 const prefix=Object.entries(definitions).map(([k,v])=>'param '+k+':scalar='+v.expression+';').join('\n');
 const doc=createDocument(spec.title??'CAD Script');
 doc.id=spec.id??'assembly';doc.version=80;doc.joints=[];
 doc.simulation={...defaultSimulationSettings(),...spec.simulation};
 const frames=new Map(),origins={};
 function point(value){
  if(typeof value!=='string')return vector(value);
  requireThat(frames.has(value),'unknown-frame',{frame:value});
  return frames.get(value).point;
 }
 for(const [id,p] of Object.entries(parts)){
  identifier(id);
  try{
   const source=[prefix,expand(p.source??('return '+p.shape+';'))].filter(Boolean).join('\n');
   const program={version:2,language:'brickwright-cad-script',source,parameters:plain?overrides:{}};
   const compiled=compileCode(program),root=codeSourceMap(compiled)?.shape(compiled.shape);
   const rotation=vector(p.rotation??zero),base=point(p.at??zero),offset=vector(p.offset??zero);
   const origin=rotatePoint(vector(p.origin??zero),rotation);
   const transform={...identityTransform(),rotation,position:base.map((v,i)=>v+offset[i]-origin[i])};
   const physics=materialPhysics(defaultPartPhysics(),p.material??'plastic');
   if(p.static)physics.motion='static';
   if(p.friction!==undefined)physics.friction=number(p.friction);
   if(p.density!==undefined)physics.densityKgM3=number(p.density);
   doc.nodes[id]={id,name:p.name??id,kind:'code',program,transform,physics,color:p.color??'#467f99'};
   doc.roots.push(id);
   for(const [key,f] of Object.entries({origin:{},...p.frames})){
    identifier(key);
    const axis=rotatePoint(vector(f.axis??up),rotation);
    requireThat(Math.hypot(...axis)>1e-8,'frame-axis',{key});
    frames.set(id+'.'+key,{point:localToWorldPoint(vector(f.point??zero),transform),axis});
   }
   const where=source.slice(0,root?.call.at??source.lastIndexOf('return')).split('\n');
   origins[id]={line:where.length,column:where.at(-1).length+1,operation:root?.call.name??compiled.shape.kind,binding:root?.within};
  }catch(error){throw Object.assign(error,{part:id});}
 }
 for(const [id,j] of Object.entries(spec.joints??{})){
  identifier(id);
  const anchor=j.at??j.a+'.origin';
  const a=point(anchor),axis=j.axis?vector(j.axis):frames.get(anchor)?.axis??up;
  const joint=jointAtWorldFrame(doc,j.kind,j.a,j.b,a,axis);
  joint.id=id;
  if(j.limits)joint.limits=j.limits.map(x=>number(x)*(j.kind==='hinge'?Math.PI/180:1));
  if(j.port)joint.control={port:j.port};
  if(j.mesh)joint.gearMesh={joint:j.mesh.joint,ratio:number(j.mesh.ratio)};
  if(j.collide!==undefined)joint.collideConnected=j.collide;
  for(const key of ['spring','drive','coneAngle'])if(j[key]!==undefined)joint[key]=structuredClone(j[key]);
  doc.joints.push(joint);
 }
 normalizeCodeRevisions(createDocument(),doc);
 return {doc:validateDocument(doc),origins,frames:Object.fromEntries(frames),parameters:Object.fromEntries(Object.entries(quantities).map(([k,v])=>[k,v.value]))};
}

export function reviewAssembly(kernel,spec,overrides={}){
 const result=compileAssembly(spec,overrides),{doc,origins}=result;
 let geometry;
 try{geometry=kernel.evaluate(doc);}catch(error){
  // Identify a failing root without re-evaluating the whole assembly on success.
  for(const id of doc.roots)try{kernel.evaluate({...doc,roots:[id],nodes:{[id]:doc.nodes[id]},joints:[],simulation:defaultSimulationSettings()});}
  catch(cause){throw Object.assign(cause,{part:id,details:origins[id]});}
  throw error;
 }
 const issues=[],bodies=new Map(geometry.bodies.map(b=>[b.id,b]));
 for(const {id,...issue} of exportMeshIssues(geometry.bodies))issues.push({code:'open-solid',id,...origins[id],...issue});
 for(const id of doc.roots){
  const b=bodies.get(id);
  if(!b||!(b.volume>0))issues.push({code:'empty-solid',id,...origins[id]});
  else if(!spec.allowMultiple?.includes(id)&&meshPieces(b)>1+cavities(b).length)issues.push({code:'multiple-shells',id,...origins[id]});
 }
 const part=id=>{requireThat(bodies.has(id),'unknown-part',{id});return bodies.get(id);};
 for(const [index,test] of (spec.assert??[]).entries()){
  const entry={index,...test};
  if(test.expression!==undefined){
   const q=evaluateExpression(test.expression,k=>{requireThat(Object.hasOwn(result.parameters,k),'unknown-parameter',{key:k});return {value:result.parameters[k],angle:0,length:0};});
   if(!q.boolean||!q.value)issues.push({...entry,code:'assert-expression'});
  }else if(test.clearance!==undefined){
   requireThat(Number.isFinite(test.clearance)&&test.clearance>=0&&test.a!==test.b,'clearance',entry);
   const {interfering,closerThanClearance}=kernel.interference([part(test.a),part(test.b)],{clearanceMm:test.clearance});
   if(interfering.length||closerThanClearance.length)issues.push({...entry,code:'assert-clearance',interfering,closerThanClearance});
  }else if(test.minWall!==undefined){
   requireThat(Number.isFinite(test.minWall)&&test.minWall>0,'min-wall',entry);
   const b=part(test.body),wall=checkPrintability([b],{minWallMm:test.minWall}).bodies[0].minWall;
   if(wall.violations.length||wall.thinnestMm===null)issues.push({...entry,code:'assert-wall',wall,...origins[b.id]});
  }else if(test.connected!==undefined){
   if(meshPieces(part(test.connected))!==1+cavities(part(test.connected)).length)issues.push({...entry,code:'assert-connected',...origins[test.connected]});
  }else requireThat(false,'unknown-assertion',entry);
 }
 return {...result,geometry,issues,passed:!issues.length};
}
