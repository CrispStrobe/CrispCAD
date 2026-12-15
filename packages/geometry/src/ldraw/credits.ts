// SPDX-License-Identifier: BSD-3-Clause
// Credits for meshes made from the LDraw.org Parts Library. Every library file is CC BY 4.0, or
// CC BY 2.0 and CC BY 4.0 (CAreadme.txt). A mesh made from them is an adaptation, so it names, per
// source file, the creator, the licence, where the file comes from, and that it was changed. In a
// CrispCAD model the credits stay with each body as a provenance record (model-provenance.ts, the
// record STL exports carry as their attribution file), so no new saved field is needed.
//
// Adapted from ldraw-stl (https://github.com/CrispStrobe/ldraw-stl, src/core/credits.mjs at defa2e2)
// by its author, CrispStrobe, the sole copyright holder, who contributes this adaptation to CrispCAD
// under BSD-3-Clause (ldraw-stl itself is published under MPL-2.0). See THIRD-PARTY-NOTICES.md and
// docs/LDRAW.md. Changes: TypeScript, the provenance record.
import {sha256HexSync} from '@brickwright/cad-core';
import type {ModelLibraryAsset} from '@brickwright/cad-core';
import type {LdrawOrigin} from './parse.js';

export const LDRAW_LIBRARY_URL='https://library.ldraw.org';
export const LICENSE_URLS:Readonly<Record<string,string>>={'CC BY 4.0':'https://creativecommons.org/licenses/by/4.0/','CC BY 2.0':'https://creativecommons.org/licenses/by/2.0/'};
export const LDRAW_TRADEMARKS='Not affiliated with or endorsed by LDraw.org. LEGO® and Technic are trademarks of the LEGO Group, which does not sponsor, authorize or endorse this project. LDraw™ is a trademark of the Estate of James Jessiman.';
export const LDRAW_CHANGES='The LDraw files were combined and converted to a triangle mesh in millimetres (1 LDU = 0.4 mm, Z up) by CrispCAD; vertices were welded, T-junctions split and open loops capped so that each part is a closed solid where possible.';

export interface LdrawFileCredit {readonly rel:string;readonly title:string;readonly author:string;editors:string[];readonly license:string;readonly licenses:readonly string[];readonly url:string}
export interface LdrawCredits {
 readonly library:readonly LdrawFileCredit[];
 /** The model's own files (not from the library): their licence is the user's to state. */
 readonly local:readonly {readonly name:string;readonly title:string;readonly author:string|null;readonly license:string|null}[];
 readonly authors:readonly string[];
 readonly licenses:readonly string[];
 /** Library files without a CC BY 4.0 licence line (unofficial or very old files). */
 readonly unlicensed:readonly string[];
}
const ORDER=['parts/s/','parts/','p/48/','p/8/','p/','models/'];
const rank=(rel:string)=>{const i=ORDER.findIndex(d=>rel.startsWith(d));return i===1?0:i===0?1:i<0?9:i;};
export const licencesOf=(text:string|null)=>Object.keys(LICENSE_URLS).filter(l=>text?.includes(l));
const sanitize=(s:string)=>s.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim();

/** The credits of the files a model (or one part of it) used. */
export function collectCredits(used:readonly (LdrawOrigin&{name:string})[]):LdrawCredits{
 const library=used.filter(f=>f.source==='library').sort((a,b)=>rank(a.rel)-rank(b.rel)||a.rel.localeCompare(b.rel)).map((f):LdrawFileCredit=>({
  rel:f.rel,title:sanitize(f.header.title),author:sanitize(f.header.author??'unknown'),editors:f.header.editors.map(sanitize),
  license:sanitize(f.header.license??'see CAreadme.txt'),licenses:licencesOf(f.header.license),url:`${LDRAW_LIBRARY_URL}/library/${/^Unofficial_/i.test(f.header.org??'')?'unofficial':'official'}/${f.rel}`}));
 // Editors appear as bare user names: show them as "Real Name [user]" where an author line knows them.
 const fullName=new Map<string,string>();
 for(const f of library){const m=/^(.*?)\s*\[([^\]]+)\]$/.exec(f.author);if(m&&m[1])fullName.set(m[2].toLowerCase(),f.author);}
 for(const f of library)f.editors=[...new Set(f.editors.map(e=>fullName.get(e.toLowerCase())??e))].filter(e=>e!==f.author);
 const local=used.filter(f=>f.source==='local').map(f=>({name:f.name,title:sanitize(f.header.title),author:f.header.author?sanitize(f.header.author):null,license:f.header.license?sanitize(f.header.license):null}));
 const authors=[...new Set(library.flatMap(f=>[f.author,...f.editors]))].sort((a,b)=>a.localeCompare(b));
 const licenses=[...new Set(library.flatMap(f=>f.licenses))];
 return {library,local,authors,licenses,unlicensed:library.filter(f=>!f.licenses.includes('CC BY 4.0')).map(f=>f.rel)};
}

/** The credits as a text file (what ldraw-stl writes as <name>.credits.txt and 3MF Metadata/credits.txt). */
export function creditsText(credits:LdrawCredits,{title,libraryDate=''}:{title:string;libraryDate?:string}):string{
 const lines:string[]=[`Credits and licences for: ${title}`,''];
 if(credits.library.length){
  lines.push(`This 3D model is an adaptation of ${credits.library.length} files of the LDraw.org Parts Library`,
   `(${LDRAW_LIBRARY_URL}${libraryDate?`, library update ${libraryDate}`:''}), made with CrispCAD.`,'',`Changes: ${LDRAW_CHANGES}`,'',
   'The source files are licensed as stated on each file below:',...credits.licenses.map(l=>`  ${l}: ${LICENSE_URLS[l]}`),
   '  (CC BY 2.0 and CC BY 4.0: parts of the file are under either licence, see CAreadme.txt in the library)','',
   `Authors: ${credits.authors.join(', ')}`,'','Files used (path - title - author [later edits] - licence - source):');
  for(const f of credits.library)lines.push(`  ${f.rel} - ${f.title} - ${f.author}${f.editors.length?` [edits: ${f.editors.join(', ')}]`:''} - ${f.license} - ${f.url}`);
  lines.push('');
 }
 if(credits.local.length){
  lines.push('Files of the model itself (not from the LDraw library; a licence is what the file states):');
  for(const f of credits.local)lines.push(`  ${f.name}${f.title?` - ${f.title}`:''}${f.author?` - ${f.author}`:''}${f.license?` - ${f.license}`:''}`);
  lines.push('');
 }
 lines.push(LDRAW_TRADEMARKS,'');
 return lines.join('\n');
}

/** Cut a list to fit `max` characters, saying how many were left out. */
function fit(items:readonly string[],max:number,join=', '){
 let out='';
 for(let i=0;i<items.length;i++){
  const rest=items.length-i,more=` and ${rest} more`,next=(out?out+join:'')+items[i];
  if(next.length+(rest>1?` and ${rest-1} more`.length:0)>max)return out?out+more:items[0].slice(0,Math.max(0,max-more.length))+more;
  out=next;
 }
 return out;
}
/** Today as YYYY-MM-DD (UTC). */
export const isoDate=(date=new Date())=>date.toISOString().slice(0,10);
/**
 * The provenance record for one body made from library files (a part, or a body of one colour): the
 * main library file as the original, every author and file in the attribution. Only for files that
 * all carry a CC BY 4.0 licence line; null otherwise (the import reports those files).
 */
export function ldrawAsset(credits:LdrawCredits,root:{title:string;rel?:string},textOf:(rel:string)=>string|undefined,options:{date:string;libraryDate?:string}):ModelLibraryAsset|null{
 if(!credits.library.length||credits.unlicensed.length)return null;
 const main=credits.library.find(f=>f.rel===root.rel)??credits.library[0],text=textOf(main.rel);
 if(!text)return null;
 const bytes=new TextEncoder().encode(text);
 const title=sanitize(root.title||main.title||main.rel).slice(0,200)||main.rel;
 const libraryNote=options.libraryDate?`library update ${options.libraryDate}`:'LDraw.org Parts Library';
 const mixed=credits.licenses.includes('CC BY 2.0');
 const attributionHead=`"${title}" (${main.rel}) adapted from ${credits.library.length} file${credits.library.length===1?'':'s'} of the LDraw.org Parts Library (${LDRAW_LIBRARY_URL}, ${libraryNote}). Licensed under CC BY 4.0 (${LICENSE_URLS['CC BY 4.0']})${mixed?'; some files also under CC BY 2.0 (see CAreadme.txt)':''}. Authors: `;
 const filesPart=`. Files: `,tail=`. ${LDRAW_TRADEMARKS}`;
 const budget=4000-attributionHead.length-filesPart.length-tail.length;
 const authors=fit(credits.authors,Math.floor(budget*0.6)),files=fit(credits.library.map(f=>f.rel),budget-authors.length);
 const id=`ldraw-${main.rel.replace(/\.dat$/i,'').replace(/[^a-zA-Z0-9_-]+/g,'-')}`.replace(/-+$/,'').slice(0,96);
 return {
  id,version:sanitize(options.libraryDate?`LDraw.org Parts Library ${options.libraryDate}`:'LDraw.org Parts Library').slice(0,96),title,
  author:fit(credits.authors,1000)||'unknown',sourceUrl:main.url,
  licence:{spdx:'CC-BY-4.0',scope:'asset',attribution:attributionHead+authors+filesPart+files+tail,evidenceUrl:main.url,capturedOn:options.date,review:'accepted',
   reviewer:'CrispCAD LDraw import licence gate: every library file used carries a !LICENSE line naming CC BY 4.0'},
  // The original is the main library file exactly as it was read.
  original:{url:main.url,format:'ldraw',sha256:sha256HexSync(bytes),bytes:bytes.length},
  derivatives:[],
  modificationNotes:LDRAW_CHANGES,
  conversion:{sourceUnits:'ldu',unitAssumption:'1 LDU = 0.4 mm (LDraw convention).',sourceUpAxis:'-Y',toMillimetresZUp:[0.4,0,0,0,0,0,-0.4,0,0,0.4,0,0,0,0,0,1]},
 };
}
