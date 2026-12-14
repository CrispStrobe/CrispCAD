// SPDX-License-Identifier: BSD-3-Clause
// Shortens an expanded CAD Script expression that is over the language's limits: a solid that occurs
// several times becomes a named shape (`let`), and a boolean of more operands than one call takes is
// grouped. The construction stays the same; only its spelling changes. Used by the kernelCAD
// converter, whose scripts place one part many times through loops.
import {CODE_LIMITS} from './code.js';

type Call={name:string;args:(Call|string)[];text:string};
const OPERANDS=60;
/** Functions whose result is a solid: only those can be named (profiles cannot). */
const SOLIDS=new Set(['box','cylinder','frustum','sphere','torus','ellipsoid','roundedCylinder','ellipticFrustum','extrude','extrudeProfile','revolve','loft','smoothLoft','polyhedron','hull','minkowski',
 'union','subtract','intersect','move','rotate','scale','mirror','axisRotate','resize','affine','repeat']);

/** One call expression; arguments that are not calls stay text. */
function parse(source:string):Call{
 let at=0;
 const space=()=>{while(/\s/.test(source[at]??''))at++;};
 function argument():Call|string{
  space();const start=at,word=/^[A-Za-z][A-Za-z0-9_]*/.exec(source.slice(at,at+64))?.[0];
  if(word&&source[at+word.length]==='('){const call=read(word);space();if(at>=source.length||source[at]===','||source[at]===')')return call;at=start;}
  for(let depth=0;at<source.length;at++){
   const c=source[at];
   if(c==='"'){for(at++;at<source.length&&source[at]!=='"';at++)if(source[at]==='\\')at++;continue;}
   if(c==='('||c==='[')depth++;else if(c===')'||c===']'){if(!depth)break;depth--;}else if(c===','&&!depth)break;
  }
  return source.slice(start,at).trim();
 }
 function read(name:string):Call{
  at+=name.length+1;const args:(Call|string)[]=[];space();
  if(source[at]===')')at++;else for(;;){args.push(argument());space();const end=source[at++];if(end===')')break;if(end!==',')throw new SyntaxError('Unexpected end of a CAD Script call');}
  return node(name,args);
 }
 const root=argument();if(typeof root==='string')throw new SyntaxError('Expected a CAD Script call');return root;
}
const node=(name:string,args:(Call|string)[]):Call=>({name,args,text:`${name}(${args.map(a=>typeof a==='string'?a:a.text).join(', ')})`});
/** Booleans in groups of at most OPERANDS: a ∪ b ∪ … is associative, and a − b − c = a − (b ∪ c). */
function group(call:Call):Call{
 const args=call.args.map(a=>typeof a==='string'?a:group(a));
 if(call.name==='union'&&args.length>OPERANDS)return group(node('union',chunks(args).map(part=>part.length===1?part[0]:node('union',part))));
 if(call.name==='subtract'&&args.length>OPERANDS){const [base,...cutters]=args;return node('subtract',[base,...chunks(cutters).map(part=>part.length===1?part[0]:group(node('union',part)))]);}
 return node(call.name,args);
}
const chunks=<T>(items:T[])=>Array.from({length:Math.ceil(items.length/OPERANDS)},(_,i)=>items.slice(i*OPERANDS,(i+1)*OPERANDS));

/** The program (statements and `return`) for an expanded solid expression. */
export function compactCadScript(expression:string):string{
 const root=group(parse(expression)),counts=new Map<string,number>();
 // A repeated solid is counted once per place that would write it out; its inside only once.
 const count=(call:Call)=>{const n=(counts.get(call.text)??0)+1;counts.set(call.text,n);if(n===1)for(const a of call.args)if(typeof a!=='string')count(a);};
 count(root);
 const names=new Map<string,string>(),statements:string[]=[],budget=CODE_LIMITS.statements-1;
 const write=(call:Call):string=>{
  const known=names.get(call.text);if(known)return known;
  const text=`${call.name}(${call.args.map(a=>typeof a==='string'?a:write(a)).join(', ')})`;
  if(call===root||counts.get(call.text)!<2||!SOLIDS.has(call.name)||text.length<24||statements.length>=budget)return text;
  const name=`part${names.size+1}`;names.set(call.text,name);statements.push(`let ${name} = ${text};`);return name;
 };
 const result=write(root);
 return [...statements,`return ${result};`].join('\n');
}
