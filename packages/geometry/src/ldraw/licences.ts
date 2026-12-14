// SPDX-License-Identifier: BSD-3-Clause
// What the `0 !LICENSE` lines of an LDraw model and its files allow, judged by the licence policy in
// core (content-licence.ts). See docs/LDRAW.md, "Licences".
import {NonCommercialUseError,assertLicenceForImport,licenceTerms,t} from '@brickwright/cad-core';
import type {LicenceTerms} from '@brickwright/cad-core';
import {LdrawError} from './parse.js';
import type {LdrawOrigin} from './parse.js';

export type LdrawLicence=
 /** No licence line: nothing is known. */
 |{readonly kind:'none'}
 /** An official library file under CC BY 4.0 (some also under CC BY 2.0): a reviewed source. */
 |{readonly kind:'official'}
 /** What the file states about itself. With two licences named, the one that asks for more. */
 |{readonly kind:'stated';readonly terms:LicenceTerms};
/** The Creative Commons licences a line names, in LDraw.org's wording or as an id or address. */
function namedLicences(line:string):string[]{
 const found=[...line.matchAll(/\bCC0\b(?:[ -]?1\.0)?|\bCC[ -]BY(?:[ -](?:NC|ND|SA))*[ -]\d\.\d\b/gi)].map(m=>m[0]);
 // "Redistributable under CCAL version 2.0", the older wording, is the Creative Commons Attribution License 2.0.
 return found.length?found:/^redistributable under ccal version 2\.0\b/i.test(line)?['CC BY 2.0']:[line.replace(/\s*:\s*see \S+\s*$/i,'')];
}
const weight=(terms:LicenceTerms)=>Number(terms.noDerivatives)*4+Number(terms.nonCommercial)*2+Number(terms.shareAlike);
/** Judges one file; throws for a licence line that does not allow importing it. Non-commercial ones pass here (see checkLdrawLicences). */
export function ldrawLicence(origin:LdrawOrigin,name:string):LdrawLicence{
 const line=origin.header.license?.replace(/[\u0000-\u001f\u007f]/g,' ').trim();
 if(!line)return {kind:'none'};
 const short=line.length>120?line.slice(0,119)+'…':line;
 if(/\bnot\s+redistributable\b|\ball rights reserved\b|\bno redistribution\b/i.test(line))throw new LdrawError(t`${name}: its licence line says “${short}”, so it must not be passed on, and CrispCAD does not import it. Ask its author for another licence, or use another part.`);
 const names=namedLicences(line),terms=names.map(licenceTerms);
 const official=origin.source==='library'&&/^(?!Unofficial_)/i.test(origin.header.org??'Unofficial_')&&terms.every(x=>x&&/^CC-BY-[24]\.0$/.test(x.id))&&terms.some(x=>x!.id==='CC-BY-4.0');
 if(official)return {kind:'official'};
 const strictest=names.map((id,i)=>({id:terms[i]?id:short,terms:terms[i]})).sort((a,b)=>(b.terms?weight(b.terms):9)-(a.terms?weight(a.terms):9))[0];
 return {kind:'stated',terms:assertLicenceForImport(strictest.id,name,{nonCommercial:true})};
}
/** Judges every file of a model at once: refusals first, then the non-commercial ones in one question. */
export function checkLdrawLicences(files:readonly {readonly name:string;readonly title:string;readonly origin:LdrawOrigin}[],confirmed:{nonCommercial?:boolean}):Map<string,LdrawLicence>{
 const found=new Map<string,LdrawLicence>(),nonCommercial:string[]=[];
 for(const {name,title,origin} of files){
  const licence=ldrawLicence(origin,title);found.set(name,licence);
  if(licence.kind==='stated'&&licence.terms.nonCommercial)nonCommercial.push(`${title} (${licence.terms.id})`);
 }
 if(nonCommercial.length&&!confirmed.nonCommercial){
  const shown=[...new Set(nonCommercial)];
  throw new NonCommercialUseError(shown.length>20?[...shown.slice(0,20),t`${shown.length-20} more`]:shown,'import');
 }
 return found;
}
