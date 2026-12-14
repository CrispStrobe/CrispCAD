// SPDX-License-Identifier: BSD-3-Clause
// What the licence of somebody else's model asks of the user, and the records that carry it.
// This tells users what a licence's own summary says; it is not legal advice and cannot verify a claim.
import {modelInputs,newId} from './document.js';
import type {CadDocument,SolidNode} from './document.js';
import {sha256HexSync} from './hash.js';
import {t} from './i18n.js';
import {DECLARED_CONTENT_LICENCES} from './model-library.js';
import type {ModelLibraryAsset} from './model-library.js';
import type {ModelProvenanceRecord} from './model-provenance.js';

export interface LicenceTerms {
 readonly id:string;
 readonly url:string;
 readonly attribution:boolean;
 readonly shareAlike:boolean;
 readonly nonCommercial:boolean;
 readonly noDerivatives:boolean;
}
export {DECLARED_CONTENT_LICENCES};
const SPDX:Record<string,string>={'mit':'MIT','apache-2.0':'Apache-2.0','apache 2.0':'Apache-2.0','bsd-2-clause':'BSD-2-Clause','bsd-3-clause':'BSD-3-Clause'};

/** The licence a name stands for: an SPDX id, "CC BY-NC 4.0", "Creative Commons - Attribution -
 * NonCommercial 4.0" or a creativecommons.org address. Undefined when it is not one we know. A
 * Creative Commons licence without a version is not guessed. */
export function licenceTerms(name:string):LicenceTerms|undefined{
 const text=name.trim().toLowerCase().replace(/\s+/g,' ');
 if(SPDX[text]||text==='mit license'){const id=SPDX[text]??'MIT';return {id,url:`https://spdx.org/licenses/${id}.html`,attribution:true,shareAlike:false,nonCommercial:false,noDerivatives:false};}
 if(/\bcc[ -]?0\b|publicdomain\/zero|public domain dedication/.test(text))return {id:'CC0-1.0',url:'https://creativecommons.org/publicdomain/zero/1.0/',attribution:false,shareAlike:false,nonCommercial:false,noDerivatives:false};
 if(!/^cc[ -]?by\b|creative ?commons/.test(text))return undefined;
 const version=/(?:^|[^0-9.])([234]\.[05])(?:[^0-9]|$)/.exec(text)?.[1];
 if(!version)return undefined;
 const nonCommercial=/\bnc\b|non-?\s?commercial/.test(text),noDerivatives=/\bnd\b|no-?\s?deriv/.test(text),shareAlike=/\bsa\b|share-?\s?alike/.test(text);
 const parts=['BY',...(nonCommercial?['NC']:[]),...(noDerivatives?['ND']:[]),...(shareAlike?['SA']:[])];
 return {id:`CC-${parts.join('-')}-${version}`,url:`https://creativecommons.org/licenses/${parts.join('-').toLowerCase()}/${version}/`,attribution:true,shareAlike,nonCommercial,noDerivatives};
}

/** The use needs the user's word that it is not commercial. Hosts ask, then repeat with `nonCommercial`. */
export class NonCommercialUseError extends Error {
 readonly code='non-commercial-confirmation';
 constructor(readonly items:readonly string[],action:'import'|'export'){
  super(action==='import'
   ?t`${items.join(', ')}: this licence allows non-commercial use only. Confirm that you use it non-commercially to import it.`
   :t`Contains parts licensed for non-commercial use only: ${items.join(', ')}. Confirm that this export is for non-commercial use.`);
  this.name='NonCommercialUseError';
 }
}
/** Terms of a licence for something about to be imported and edited; throws when that is not allowed. */
export function assertLicenceForImport(name:string,title:string,confirmed:{nonCommercial?:boolean}={}):LicenceTerms{
 const terms=licenceTerms(name);
 if(!terms)throw new Error(t`${title}: the licence “${name}” is not one CrispCAD knows. Ask the author, or import it under a Creative Commons, MIT, BSD or Apache licence they gave you.`);
 if(terms.noDerivatives)throw new Error(t`${title}: ${terms.id} does not allow sharing changed versions, so CrispCAD does not import it as an editable model.`);
 if(!(DECLARED_CONTENT_LICENCES as readonly string[]).includes(terms.id))throw new Error(t`${title}: ${terms.id} is not supported.`);
 if(terms.nonCommercial&&!confirmed.nonCommercial)throw new NonCommercialUseError([`${title} (${terms.id})`],'import');
 return terms;
}

export interface LicencedSource {title:string;author?:string;sourceUrl?:string;licence:LicenceTerms}
/** The document version whose provenance records hold licences beyond the curated library's, and
 * records the user declared. */
export const DECLARED_LICENCE_DOCUMENT_VERSION=56;
const clean=(text:string,max:number)=>text.replace(/[\u0000-\u001f]+/g,' ').trim().slice(0,max);
/** A source as the user or the imported file states it. `content` identifies what was licensed: the
 * file's bytes, or the body as it was when the licence was recorded. */
export function declaredRecord(source:LicencedSource,content:{bytes:Uint8Array;format:string},notes:string,date=new Date()):ModelProvenanceRecord{
 const title=clean(source.title,240)||t('Untitled'),author=clean(source.author??'',1000)||'not stated',sha256=sha256HexSync(content.bytes),urn=`urn:sha256:${sha256}`,sourceUrl=source.sourceUrl?.trim()||urn;
 if(sourceUrl!==urn&&!/^https:\/\/[^\s]+$/.test(sourceUrl))throw new Error(t('The source address must start with https://'));
 const file={url:sourceUrl,format:content.format,sha256,bytes:content.bytes.length};
 const asset:ModelLibraryAsset={
  id:`declared-${sha256.slice(0,24)}`,version:'as imported',title,author,sourceUrl,
  licence:{spdx:source.licence.id as ModelLibraryAsset['licence']['spdx'],scope:'asset',attribution:`“${title}” by ${author}${sourceUrl===urn?'':` (${sourceUrl})`}, licensed under ${source.licence.id} (${source.licence.url})`,evidenceUrl:source.licence.url,capturedOn:date.toISOString().slice(0,10),review:'declared',reviewer:'Stated by the imported file or the user; not verified'},
  original:file,derivatives:[],modificationNotes:'None recorded at import',
  conversion:{sourceUnits:'mm',unitAssumption:'Millimetres, as modelled in CrispCAD.',sourceUpAxis:'Z',toMillimetresZUp:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]},
 };
 return {id:newId(),asset,selectedFile:structuredClone(file),modificationNotes:clean(notes,4096)||'unchanged'};
}

/** Records behind these bodies (default: everything printed or exported), boolean operands and instance sources included. */
export function recordedSources(document:CadDocument,rootIds?:readonly string[]):ModelProvenanceRecord[]{
 if(document.version<5||!document.provenance)return [];
 const ids=new Set<string>(),seen=new Set<string>();
 const visit=(id:string)=>{
  if(seen.has(id))return;seen.add(id);const node:SolidNode|undefined=document.nodes[id];if(!node)return;
  node.provenance?.forEach(ref=>ids.add(ref));modelInputs(node).forEach(visit);
 };
 (rootIds??document.roots.filter(id=>!document.nodes[id].reference&&document.nodes[id].role!=='hole')).forEach(visit);
 return document.provenance.records.filter(record=>ids.has(record.id));
}
export interface ExportTerms {
 /** Titles with their licence, for the question the host asks. */
 nonCommercial:string[];
 /** What the user has to do with the exported file, one sentence each. */
 obligations:string[];
 /** Share-alike licences that cannot be combined in one shared work. */
 conflicts:string[];
}
export const exportTerms=(document:CadDocument,rootIds?:readonly string[])=>recordTerms(recordedSources(document,rootIds));
/** What these sources' licences ask for together. */
export function recordTerms(sources:readonly ModelProvenanceRecord[]):ExportTerms{
 const records=sources.map(record=>({title:record.asset.title,terms:licenceTerms(record.asset.licence.spdx)})).filter((r):r is {title:string;terms:LicenceTerms}=>!!r.terms);
 const unique=(list:string[])=>[...new Set(list)],share=unique(records.filter(r=>r.terms.shareAlike).map(r=>r.terms.id));
 const restricted=records.filter(r=>r.terms.nonCommercial&&!r.terms.shareAlike);
 const free=share.filter(id=>!id.includes('-NC-'));
 return {
  nonCommercial:unique(records.filter(r=>r.terms.nonCommercial).map(r=>`${r.title} (${r.terms.id})`)),
  obligations:[
   ...(records.some(r=>r.terms.attribution)?[t('Keep the credits with every copy you share: authors, sources, licences and your changes.')]:[]),
   ...records.filter(r=>/^(MIT|BSD|Apache)/.test(r.terms.id)).slice(0,1).map(r=>t`${r.terms.id}: include the author’s copyright notice and the licence text.`),
   ...(records.some(r=>r.terms.nonCommercial)?[t('Do not sell the file or prints of it, and do not use it commercially in another way.')]:[]),
   ...share.map(id=>t`If you share it, share it under ${id}.`),
  ],
  conflicts:[
   ...(share.length>1?[t`These share-alike licences each ask for themselves and cannot be combined in one shared model: ${share.join(', ')}.`]:[]),
   ...(free.length&&restricted.length?[t`${free.join(', ')} does not allow the non-commercial limit that ${unique(restricted.map(r=>r.terms.id)).join(', ')} adds, so this combination cannot be shared.`]:[]),
  ],
 };
}
