// SPDX-License-Identifier: BSD-3-Clause
// `paint`: the colour and finish of a body or of single faces of it, as one Undo step. Faces are told by a word (top, front, …)
// or by the name the `faces` command lists; only then is the exact kernel asked.
import {commandTokens} from './command-arguments.js';
import type {CommitWrapper,ExactCommandHost,ExactKernelReport} from './exact-commands.js';
import {describeFaceName,isExactFaceName} from './exact-edge-references.js';
import {bodyAlone,chooseFace} from './face-sketch-commands.js';
import {FINISHES,isFinish} from './face-looks.js';
import type {FacePaint,Finish} from './face-looks.js';
import type {CadDocument} from './document.js';
import type {CadSession} from './session.js';
import {t} from './i18n.js';

export interface PaintCommand {readonly body:string;readonly faces:readonly string[];readonly color?:string|null;readonly finish?:Finish|null}
export interface PaintOutput {readonly output:string;readonly invocation:string;readonly ids:readonly string[];readonly kernel?:ExactKernelReport}
export function parsePaintCommand(doc:CadDocument,tail:string):PaintCommand{
 const usage=t`Usage: paint "Body" [top|bottom|left|right|front|back|<face name> …] [<#rrggbb>] [${FINISHES.join('|')}] | paint "Body" [faces] none.`,[first,...rest]=commandTokens(tail);
 if(!first||!rest.length)throw new Error(usage);
 const found=doc.roots.filter(id=>id===first.value||doc.nodes[id].name===first.value);
 if(found.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${first.value}`);
 const faces:string[]=[];let color:string|null|undefined,finish:Finish|null|undefined;
 for(const {value} of rest){
  const word=value.toLowerCase();
  if(word==='none'){if(color!==undefined||finish!==undefined)throw new Error(usage);color=finish=null;}
  else if(isFinish(word)){if(finish!==undefined)throw new Error(usage);finish=word;}
  else if(/^#?[0-9a-f]{6}$/.test(word)){if(color!==undefined)throw new Error(usage);color='#'+word.replace('#','');}
  else if(color===undefined&&finish===undefined&&!value.startsWith('-'))faces.push(value);
  else throw new Error(usage);
 }
 if(color===undefined&&finish===undefined)throw new Error(usage);
 return {body:found[0],faces,...(color===undefined?{}:{color}),...(finish===undefined?{}:{finish})};
}
const quote=(text:string)=>JSON.stringify(text);
export async function runPaintCommand(session:CadSession,host:ExactCommandHost|undefined,command:PaintCommand,options:{signal?:AbortSignal;record?:CommitWrapper}={}):Promise<PaintOutput>{
 const {body,color,finish}=command,doc=session.state.document,name=doc.nodes[body].name,record=options.record??((_line:string,commit:()=>unknown)=>commit());
 const cleared=color===null&&finish===null,look=cleared?t('as before'):[color,finish&&t(finish)].filter(Boolean).join(', ');
 const line=(faces:readonly string[])=>['paint',quote(body),...faces.map(quote),...(cleared?['none']:[color,finish].filter(Boolean) as string[])].join(' ');
 if(!command.faces.length){
  // The colour of a body is always there; only its finish and the looks of its faces can be taken away.
  record(line([]),()=>session.dressBodies(cleared?{finish:null,faces:null}:{...(color?{color}:{}),...(finish?{finish}:{})},[body]));
  return {output:t`${name}: ${look}.`,invocation:line([]),ids:[body]};
 }
 if(!host)throw new Error(t('The exact kernel is not available in this host.'));
 const {revision}=session.state,listed=await host.run({operation:'faces',document:bodyAlone(doc,body),bodies:[body]},options.signal);
 if(listed.operation!=='faces')throw new Error(t('The exact kernel returned an unexpected result.'));
 const known=listed.bodies[0]?.faces??[],faces=[...new Set(command.faces.map(face=>{
  if(!isExactFaceName(face))return chooseFace(doc,body,known,face).name;
  if(!known.some(f=>f.name===face))throw new Error(t`${name} has no face ${describeFaceName(doc,face)}.`);return face;
 }))];
 if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
 record(line(faces),()=>session.paintFaces(body,faces,{...(color===undefined?{}:{color}),...(finish===undefined?{}:{finish})} as FacePaint));
 return {output:t`${faces.map(face=>describeFaceName(doc,face)).join(', ')}: ${look}.`,invocation:line(faces),ids:[body],kernel:listed.kernel};
}
