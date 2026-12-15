// SPDX-License-Identifier: BSD-3-Clause
// A small, bounded XML reader for the XML files inside a FreeCAD document (Document.xml,
// GuiDocument.xml): elements, attributes, text, comments, CDATA and processing instructions.
// Document type declarations are refused (no entity expansion of any kind beyond the five
// predefined entities and character references), so a file cannot make the reader expand text.
//
// Original CrispCAD code, written from the XML 1.0 specification (W3C). See docs/FREECAD-IMPORT.md.
import {t} from '@brickwright/cad-core';

export interface XmlElement {
 readonly name:string;
 readonly attributes:Readonly<Record<string,string>>;
 readonly children:readonly XmlElement[];
 /** The element's own text (outside its child elements), trimmed. */
 readonly text:string;
}
export interface XmlLimits {readonly maxElements:number;readonly maxDepth:number}

export class XmlError extends Error{constructor(message:string){super(message);this.name='XmlError';}}

const NAME=/[A-Za-z_:][-A-Za-z0-9_:.]*/y;
const SPACE=/\s*/y;
const ENTITIES:Record<string,string>={lt:'<',gt:'>',amp:'&',quot:'"',apos:"'"};

/** `&…;` references in text and attribute values. Refuses unknown named entities. */
function decode(text:string,file:string):string{
 if(!text.includes('&'))return text;
 return text.replace(/&([^;&\s<]{0,32})(;?)/g,(_whole,ref:string,semicolon:string)=>{
  if(!semicolon)throw new XmlError(t`${file} is not valid XML: a character reference without its closing semicolon.`);
  if(/^#(x[0-9A-Fa-f]{1,6}|[0-9]{1,7})$/.test(ref)){
   const code=ref[1]==='x'?parseInt(ref.slice(2),16):parseInt(ref.slice(1),10);
   if(!(code>0&&code<=0x10ffff)||(code>=0xd800&&code<=0xdfff))throw new XmlError(t`${file} is not valid XML: a character reference out of range.`);
   return String.fromCodePoint(code);
  }
  const value=Object.hasOwn(ENTITIES,ref)?ENTITIES[ref]:undefined;
  if(value===undefined)throw new XmlError(t`${file} is not valid XML: the entity &${ref}; is not defined.`);
  return value;
 });
}

/** Parse `text` (one root element) into a tree. `file` names the file in messages. */
export function parseXml(text:string,file:string,limits:XmlLimits):XmlElement{
 let at=0,count=0;
 const fail=(what:string):never=>{
  const line=text.slice(0,at).split('\n').length;
  throw new XmlError(t`${file} is not valid XML (line ${line}): ${what}.`);
 };
 const skipSpace=()=>{SPACE.lastIndex=at;SPACE.exec(text);at=SPACE.lastIndex;};
 const name=()=>{NAME.lastIndex=at;const m=NAME.exec(text);if(!m)fail(t('a name was expected'));at=NAME.lastIndex;return m![0];};
 /** Skips comments, processing instructions and white space between elements. */
 const misc=()=>{
  for(;;){
   skipSpace();
   if(text.startsWith('<!--',at)){const end=text.indexOf('-->',at+4);if(end<0)fail(t('a comment is not closed'));at=end+3;}
   else if(text.startsWith('<?',at)){const end=text.indexOf('?>',at+2);if(end<0)fail(t('a processing instruction is not closed'));at=end+2;}
   else if(text.startsWith('<!DOCTYPE',at)||text.startsWith('<!ENTITY',at))fail(t('document type declarations are not accepted'));
   else return;
  }
 };
 const element=(depth:number):XmlElement=>{
  if(depth>limits.maxDepth)fail(t`elements nest deeper than ${limits.maxDepth} levels`);
  if(++count>limits.maxElements)fail(t`more than ${limits.maxElements} elements`);
  if(text[at]!=='<')fail(t('an element was expected'));
  at++;
  const tag=name(),attributes:Record<string,string>=Object.create(null);
  for(;;){
   skipSpace();
   if(text.startsWith('/>',at)){at+=2;return {name:tag,attributes,children:[],text:''};}
   if(text[at]==='>'){at++;break;}
   const key=name();skipSpace();
   if(text[at]!=='=')fail(t`the attribute ${key} has no value`);
   at++;skipSpace();
   const quote=text[at];
   if(quote!=='"'&&quote!=="'")fail(t`the value of ${key} is not quoted`);
   const end=text.indexOf(quote,at+1);
   if(end<0)fail(t`the value of ${key} is not closed`);
   const raw=text.slice(at+1,end);
   if(raw.includes('<'))fail(t`the value of ${key} contains <`);
   if(Object.hasOwn(attributes,key))fail(t`the attribute ${key} is given twice`);
   attributes[key]=decode(raw,file);
   at=end+1;
  }
  const children:XmlElement[]=[];let own='';
  for(;;){
   const next=text.indexOf('<',at);
   if(next<0)fail(t`the element ${tag} is not closed`);
   own+=text.slice(at,next);at=next;
   if(text.startsWith('</',at)){
    at+=2;const closing=name();skipSpace();
    if(closing!==tag||text[at]!=='>')fail(t`the element ${tag} is closed by ${closing}`);
    at++;
    return {name:tag,attributes,children,text:decode(own,file).trim()};
   }
   if(text.startsWith('<!--',at)){const end=text.indexOf('-->',at+4);if(end<0)fail(t('a comment is not closed'));at=end+3;continue;}
   if(text.startsWith('<![CDATA[',at)){const end=text.indexOf(']]>',at+9);if(end<0)fail(t('a CDATA section is not closed'));own+=text.slice(at+9,end).replace(/&/g,'&amp;');at=end+3;continue;}
   if(text.startsWith('<?',at)){const end=text.indexOf('?>',at+2);if(end<0)fail(t('a processing instruction is not closed'));at=end+2;continue;}
   if(text.startsWith('<!',at))fail(t('document type declarations are not accepted'));
   children.push(element(depth+1));
  }
 };
 if(text.charCodeAt(0)===0xfeff)at=1;
 misc();
 const root=element(1);
 misc();
 if(at<text.length)fail(t('text after the root element'));
 return root;
}

/** The first child element named `name`, or undefined. */
export const child=(element:XmlElement|undefined,name:string)=>element?.children.find(c=>c.name===name);
/** Every child element named `name`. */
export const childrenNamed=(element:XmlElement|undefined,name:string)=>element?.children.filter(c=>c.name===name)??[];
