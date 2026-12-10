// SPDX-License-Identifier: BSD-3-Clause
// Original bounded TypeScript type stripper for kernelCAD `.kcad.ts` model scripts, so the browser can
// convert them without the TypeScript compiler. It blanks type syntax with spaces (line and column numbers
// stay those of the source) and leaves every other character as written. It covers the type syntax model
// scripts use: annotations on declarations and parameters (also optional `?`), return types, `as` and
// `satisfies` casts, non-null `!`, `type` aliases, `interface` declarations, type arguments of calls and
// `new`, type parameters of functions, and the types inside them (names, generics, tuples, object types,
// unions, intersections, arrays, function types, literal types, `typeof`, `keyof`, `readonly`).
// Anything else is left alone; the JavaScript parser then reports it. Checked against the TypeScript
// compiler's output on the kernel lab's 2,402 catalog models (tests/kcad-strip-types.test.ts).
import {t} from './i18n.js';

type Token={kind:'name'|'num'|'str'|'tmpl'|'regex'|'punct';value:string;start:number;end:number};
const KEYWORDS_BEFORE_EXPRESSION=new Set(['return','typeof','case','in','of','new','delete','void','instanceof','else','do','throw','yield','await','extends']);
const PUNCT2=['=>','...','?.','**','==','!=','<=','>=','&&','||','??','++','--','+=','-=','*=','/=','%=','|=','&=','^='];

/** Tokens of JavaScript with TypeScript punctuation: comments and white space dropped, template literals and
 * regular expressions kept whole (template expressions are tokenized too). `>` is always one character, so
 * nested type arguments close one at a time. */
function tokenize(source:string):Token[]{
 const tokens:Token[]=[],braces:('{'|'${')[]=[];let i=0;
 const ends=()=>{const last=tokens.at(-1);if(!last)return false;if(last.kind==='name')return !KEYWORDS_BEFORE_EXPRESSION.has(last.value);return last.kind!=='punct'||last.value===')'||last.value===']'||last.value==='}';};
 const template=(from:number)=>{ // from: just after ` or the } closing ${...}
  let j=from;for(;;){if(j>=source.length)throw new Error(t('Unterminated template literal'));const c=source[j];
   if(c==='\\'){j+=2;continue;}if(c==='`'){j++;break;}if(c==='$'&&source[j+1]==='{'){j+=2;braces.push('${');break;}j++;}
  return j;
 };
 while(i<source.length){
  const c=source[i];
  if(/\s/.test(c)){i++;continue;}
  if(c==='/'&&source[i+1]==='/'){const n=source.indexOf('\n',i);i=n<0?source.length:n;continue;}
  if(c==='/'&&source[i+1]==='*'){const n=source.indexOf('*/',i+2);if(n<0)throw new Error(t('Unterminated comment'));i=n+2;continue;}
  const start=i;
  if(/[A-Za-z_$\u00c0-\uffff]/.test(c)){while(i<source.length&&/[\w$\u00c0-\uffff]/.test(source[i]))i++;tokens.push({kind:'name',value:source.slice(start,i),start,end:i});continue;}
  if(/\d/.test(c)||c==='.'&&/\d/.test(source[i+1]??'')){while(i<source.length&&/[\w.]/.test(source[i])||(/[eE]/.test(source[i-1])&&/[+-]/.test(source[i])))i++;tokens.push({kind:'num',value:source.slice(start,i),start,end:i});continue;}
  if(c==='"'||c==="'"){i++;while(i<source.length&&source[i]!==c){if(source[i]==='\\')i++;if(source[i]==='\n')throw new Error(t('Unterminated string'));i++;}i++;tokens.push({kind:'str',value:source.slice(start,i),start,end:i});continue;}
  if(c==='`'){i=template(i+1);tokens.push({kind:'tmpl',value:source.slice(start,i),start,end:i});continue;}
  if(c==='}'&&braces.at(-1)==='${'){braces.pop();i=template(i+1);tokens.push({kind:'tmpl',value:source.slice(start,i),start,end:i});continue;}
  if(c==='/'&&!ends()){i++;let cls=false;while(i<source.length&&(cls||source[i]!=='/')){if(source[i]==='\\')i++;else if(source[i]==='[')cls=true;else if(source[i]===']')cls=false;else if(source[i]==='\n')throw new Error(t('Unterminated regular expression'));i++;}i++;while(/[a-z]/.test(source[i]??''))i++;tokens.push({kind:'regex',value:source.slice(start,i),start,end:i});continue;}
  const two=PUNCT2.find(p=>source.startsWith(p,i)&&!(p==='?.'&&/\d/.test(source[i+2]??'')));
  if(c==='{')braces.push('{');else if(c==='}')braces.pop();
  const value=two&&!(two[0]==='>'||two==='>=')?two:c;i+=value.length;
  // `!==`/`===`: keep the whole operator together so `!` never reads as non-null.
  if((value==='!='||value==='==')&&source[i]==='='){i++;tokens.push({kind:'punct',value:value+'=',start,end:i});continue;}
  tokens.push({kind:'punct',value,start,end:i});
 }
 return tokens;
}

/** Strip TypeScript type syntax from a model script; the result is JavaScript for importKernelCAD. */
export function stripKcadTypes(source:string):string{
 const tokens=tokenize(source),blank:[number,number][]=[],dead=new Set<number>();
 const at=(k:number)=>tokens[k],is=(k:number,value:string)=>tokens[k]?.kind==='punct'&&tokens[k].value===value||tokens[k]?.kind==='name'&&tokens[k].value===value;
 const kill=(from:number,to:number)=>{if(to<=from)return;blank.push([tokens[from].start,tokens[to-1].end]);for(let k=from;k<to;k++)dead.add(k);};
 const match=(k:number)=>{const open=tokens[k].value,close=open==='('?')':open==='['?']':open==='{'?'}':'>';let depth=0;for(let j=k;j<tokens.length;j++){const v=tokens[j].kind==='punct'?tokens[j].value:'';if(v===open)depth++;else if(v===close&&--depth===0)return j;if(open==='<'&&(v===';'||v==='{'&&false))return -1;}return -1;};
 // A type from token k: the index after it, or -1 when the tokens there are not a type.
 function type(k:number):number{
  if(is(k,'|')||is(k,'&'))k++;
  let j=postfix(k);if(j<0)return -1;
  while(is(j,'|')||is(j,'&')){j=postfix(j+1);if(j<0)return -1;}
  // A conditional type `A extends B ? C : D`.
  if(is(j,'extends')){const b=type(j+1);if(b<0||!is(b,'?'))return j;const c=type(b+1);if(c<0||!is(c,':'))return -1;return type(c+1);}
  return j;
 }
 function postfix(k:number):number{
  let j=primary(k);if(j<0)return -1;
  while(is(j,'[')){if(is(j+1,']'))j+=2;else{const m=match(j);if(m<0)return -1;j=m+1;}}
  return j;
 }
 function primary(k:number):number{
  const tok=at(k);if(!tok)return -1;
  if(tok.kind==='name'){
   if(['typeof','keyof','readonly','unique','infer'].includes(tok.value)&&at(k+1)&&!is(k+1,',')&&!is(k+1,')')&&!is(k+1,'>')&&!is(k+1,']')){
    if(tok.value==='typeof'){let j=k+1;if(at(j)?.kind!=='name')return -1;j++;while(is(j,'.')&&at(j+1)?.kind==='name')j+=2;return args(j);}
    return postfix(k+1);
   }
   if(tok.value==='new'&&is(k+1,'('))return fn(k+1);
   let j=k+1;while(is(j,'.')&&at(j+1)?.kind==='name')j+=2;return args(j);
  }
  if(tok.kind==='str'||tok.kind==='num'||tok.kind==='tmpl')return k+1;
  if(is(k,'-')&&at(k+1)?.kind==='num')return k+2;
  if(is(k,'[')||is(k,'{')){const m=match(k);return m<0?-1:m+1;}
  if(is(k,'(')){const m=match(k);if(m<0)return -1;if(is(m+1,'=>'))return type(m+2);return m+1;}
  if(is(k,'<'))return fn(k);
  return -1;
 }
 function fn(k:number):number{ // (params) => type, or <T>(params) => type
  if(is(k,'<')){const m=match(k);if(m<0)return -1;k=m+1;}
  if(!is(k,'('))return -1;const m=match(k);if(m<0||!is(m+1,'=>'))return -1;return type(m+2);
 }
 function args(j:number):number{ // optional <type, ...> after a type name
  if(!is(j,'<'))return j;let k=j+1;
  for(;;){k=type(k);if(k<0)return -1;if(is(k,','))k++;else break;}
  return is(k,'>')?k+1:-1;
 }
 const expressionEnd=(k:number)=>{let p=k;while(p>=0&&dead.has(p))p--;const tok=tokens[p];if(!tok)return false;if(tok.kind==='name')return !KEYWORDS_BEFORE_EXPRESSION.has(tok.value)&&!is(p-1,'.')||is(p-1,'.');return tok.kind!=='punct'||[')',']','}'].includes(tok.value);};
 const statementStart=(k:number)=>k===0||is(k-1,';')||is(k-1,'}')||is(k-1,'{');
 // Parameters of a list from `(` at k to its `)` at m: `?` and `: type` after each binding are blanked.
 function parameters(k:number,m:number){
  let j=k+1;
  while(j<m){
   if(is(j,'...'))j++;
   if(at(j)?.kind==='name')j++;else if(is(j,'[')||is(j,'{')){const e=match(j);if(e<0)return;j=e+1;}else return;
   if(is(j,'?')){kill(j,j+1);j++;}
   if(is(j,':')){const e=type(j+1);if(e<0)throw new Error(t('Unsupported TypeScript parameter type'));kill(j,e);j=e;}
   // A default value runs to the next comma at this depth.
   let depth=0;while(j<m&&!(depth===0&&is(j,','))){const v=at(j).kind==='punct'?at(j).value:'';if(v==='('||v==='['||v==='{')depth++;else if(v===')'||v===']'||v==='}')depth--;j++;}
   if(is(j,','))j++;
  }
 }
 for(let k=0;k<tokens.length;k++){
  if(dead.has(k))continue;
  const tok=tokens[k];
  // type Alias<T> = ...;   interface Name { ... }
  if(tok.kind==='name'&&statementStart(k)&&at(k+1)?.kind==='name'){
   if(tok.value==='type'&&(is(k+2,'=')||is(k+2,'<'))){let j=k+2;if(is(j,'<')){j=match(j);if(j<0)continue;j++;}if(!is(j,'='))continue;const e=type(j+1);if(e<0)throw new Error(t('Unsupported TypeScript type alias'));kill(k,is(e,';')?e+1:e);continue;}
   if(tok.value==='interface'){let j=k+2;while(j<tokens.length&&!is(j,'{'))j++;const e=match(j);if(e<0)throw new Error(t('Unsupported TypeScript interface'));kill(k,e+1);continue;}
  }
  // let/const/var binding: type
  if(tok.kind==='name'&&['let','const','var'].includes(tok.value)){
   // Every declarator of the list: `const a: A = …, b: B = …`. An initializer runs to the next comma at
   // its own depth (a comma inside it is always within brackets) and stops at `;` or a closing bracket.
   let j=k+1;
   for(let n=0;n<256;n++){
    if(at(j)?.kind==='name')j++;else if(is(j,'[')||is(j,'{')){const e=match(j);if(e<0)break;j=e+1;}else break;
    if(is(j,'!'))kill(j,j+1),j++;
    if(is(j,':')){const e=type(j+1);if(e<0)throw new Error(t('Unsupported TypeScript variable type'));kill(j,e);j=e;}
    if(!is(j,'='))break;
    let depth=0;j++;
    while(j<tokens.length){const v=at(j).kind==='punct'?at(j).value:'';if(v==='('||v==='['||v==='{'||v==='${')depth++;else if(v===')'||v===']'||v==='}'){if(--depth<0)break;}else if(depth===0&&(v===';'||v===','))break;else if(depth===0&&at(j).kind==='name'&&['let','const','var','function','return','if','for','while'].includes(at(j).value))break;j++;}
    if(!is(j,','))break;j++;
   }
   continue;
  }
  // function name<T>(params): type {
  if(tok.kind==='name'&&tok.value==='function'){
   let j=k+1;if(at(j)?.kind==='name')j++;if(is(j,'<')){const e=match(j);if(e<0)continue;kill(j,e+1);j=e+1;}
   if(!is(j,'('))continue;const m=match(j);if(m<0)continue;parameters(j,m);
   if(is(m+1,':')){const e=type(m+2);if(e<0||!is(e,'{'))throw new Error(t('Unsupported TypeScript return type'));kill(m+1,e);}
   continue;
  }
  if(tok.kind==='punct'&&tok.value==='('){
   const m=match(k);if(m<0)continue;
   // (params) => …  or  (params): type => …
   if(is(m+1,'=>')){parameters(k,m);continue;}
   if(is(m+1,':')){const e=type(m+2);if(e>0&&is(e,'=>')){parameters(k,m);kill(m+1,e);}continue;}
   continue;
  }
  // <T>(params) => … (a generic arrow function)
  if(tok.kind==='punct'&&tok.value==='<'&&!expressionEnd(k-1)){const m=match(k);if(m>0&&is(m+1,'(')){const e=match(m+1);if(e>0&&(is(e+1,'=>')||is(e+1,':'))){kill(k,m+1);}}continue;}
  // expr as Type, expr satisfies Type
  if(tok.kind==='name'&&(tok.value==='as'||tok.value==='satisfies')&&!is(k-1,'.')&&expressionEnd(k-1)){
   const e=is(k+1,'const')?k+2:type(k+1);if(e<0)throw new Error(t`Unsupported TypeScript type after “${tok.value}”`);kill(k,e);continue;
  }
  // expr! (non-null)
  if(tok.kind==='punct'&&tok.value==='!'&&expressionEnd(k-1)&&tokens[k-1].end===tok.start){kill(k,k+1);continue;}
  // f<Type>(…), new Map<K, V>()
  if(tok.kind==='punct'&&tok.value==='<'&&at(k-1)?.kind==='name'&&!KEYWORDS_BEFORE_EXPRESSION.has(at(k-1).value)){
   const e=args(k);if(e>0&&is(e,'(')&&tokens[k-1].end===tok.start)kill(k,e);
  }
 }
 const out=source.split('');
 for(const [from,to] of blank)for(let i=from;i<to;i++)if(out[i]!=='\n')out[i]=' ';
 return out.join('');
}
