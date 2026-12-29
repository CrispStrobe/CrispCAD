// SPDX-License-Identifier: BSD-3-Clause
/**
 * Stable references to individual B-rep edges for exact fillets and chamfers (document version 44).
 *
 * Design (after the generated/modified naming in the CrispCAD kernel lab's
 * docs/internals/STABLE_NAMING.md; original code):
 *
 * - **Faces are named where they are made.** When the exact backend lowers the source of an exact
 *   feature that holds edge references, every face of every leaf construction (box, cylinder,
 *   sphere, extrusion, revolution, CAD Script object) gets a name. Boxes, cylinders, spheres and
 *   imported exact bodies always have the same faces in the same order: `<leaf node id>:f<k>`. All
 *   others are named after what made the face (document version 59): `<leaf node id>:g<token>`, the token
 *   naming the outline segment, cap or script call (packages/exact/src/face-names.ts). A pattern copy
 *   prefixes its faces with `<pattern id>#<copy>/`.
 * - **Older numbers.** Until version 58 every leaf used `f<k>`, the kernel's own order. That order depends on
 *   the kernel's memory for anything extruded, so such a number on an extrusion or script is only followed
 *   where something stored with it proves what it meant; otherwise it is reported (isOldFaceName). The exact kernel keeps a name on the face and on its pieces through
 *   Booleans, transforms, mirrors and nested fillets, chamfers and shells; faces an operation
 *   makes anew (a fillet's round) have none.
 * - **An edge is named by the two faces it bounds**, sorted. Where several edges bound the same
 *   two faces (a face split by a cut meets another face more than once), the reference also
 *   records the faces that meet the edge at its ends (`ends`: their names, document version 60; a hash of them in 59).
 *   Only where those are the same too does it count: `index`, 0-based, in the order of the edges' sample
 *   centroids by x, then y, then z, and how many there were (`of`).
 * - **Resolution happens at every recompute**, on the exact B-rep of the current model. Upstream
 *   parameter edits move faces but keep their names, so the reference still finds its edge. If the
 *   two faces no longer share an edge, or now share a different number of edges than recorded,
 *   the reference is stale: the feature is not rebuilt and the error names the reference. Another
 *   edge is never picked silently.
 * - Node ids in face names are rewritten when a feature is pasted or duplicated with its source,
 *   and `exactFeatureKey` replaces them by their position in the source subtree, so a pasted
 *   feature keeps its display mesh.
 */
import {t} from './i18n.js';
import {shortHash} from './hash.js';
import type {CadDocument} from './document.js';

/** A fixed row width keeps existing B-rep face names when the column count changes. */
export const PATTERN_GRID_ROW_STRIDE=64;
/** Point slots have their own range so a linear or circular copy cannot acquire a point face name. */
export const PATTERN_POINT_COPY_BASE=4096;

/** The first document version whose exact features may select edges by reference. */
export const EXACT_EDGE_REFERENCE_DOCUMENT_VERSION=44;
/** At most this many edge references per feature (the kernel limits in packages/exact still apply). */
export const MAX_EXACT_EDGE_REFERENCES=256;
export const STALE_EDGE_REFERENCE_CODE='stale-edge-reference';

/** One edge: the names of the two faces it bounds (sorted), and which of several such edges. */
export interface ExactEdgeReference {faces:[string,string];index?:number;of?:number;ends?:string}
/**
 * A rule the edges were chosen by (document version 72, fillets and chamfers only; edge-group-rule.ts): along the line from an
 * edge, of the same size as an edge, or around a face, with the number of edges it held. Kept only when the edges chosen are
 * exactly the rule's edges, so `count` is always the number of `references`.
 */
export type ExactEdgeGroup={readonly kind:'line'|'size';readonly edge:ExactEdgeReference;readonly count:number}|{readonly kind:'face';readonly face:string;readonly count:number};
export interface ExactEdgeReferences {references:ExactEdgeReference[];group?:ExactEdgeGroup}

const ID='[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}';
/** The first document version with faces named after what made them (`<node>:g…`) and edges told apart by their ends. */
export const FACE_PROVENANCE_DOCUMENT_VERSION=59;
/**
 * `<pattern id>#<copy>/` (at most 8 levels) then `<leaf node id>:f<k>` or `<leaf node id>:g<token>`. Since document
 * version 60 also the faces an exact feature makes: `<feature id>:g(<faces>)` the face a fillet or chamfer puts
 * between named faces (all of those it touches, sorted, joined by `!`), `<feature id>:go(<face>)` the inner or outer
 * side a shell gives a face. The names inside are spelled with `=`, `*` and `|` for `:`, `#` and `/`. They are written
 * out, not hashed, so that ids can follow a copy and another face never takes the name.
 */
const FACE_NAME=new RegExp(`^(?:${ID}#\\d{1,5}/){0,8}${ID}:(?:f\\d{1,6}|g[0-9a-z][0-9a-z.~]{0,159}|go?\\([0-9a-zA-Z_=*|!()~.-]{1,900}\\))$`);
/** The longest name a feature gives a face it makes. */
export const MAX_FEATURE_FACE_NAME=940;
const inner=(name:string)=>name.replace(/[:#/]/g,c=>c===':'?'=':c==='#'?'*':'|');
/** The other way round; what stands in parentheses is a name inside that name and stays. */
const outer=(name:string)=>{const at=name.indexOf('('),head=at<0?name:name.slice(0,at);return head.replace(/[=*|]/g,c=>c==='='?':':c==='*'?'#':'/')+(at<0?'':name.slice(at));};
/** The name of a face that an exact feature made, after the faces it lies between or the one it runs along. */
export const exactFeatureFaceName=(nodeId:string,kind:'between'|'along',faces:readonly string[]):string=>`${nodeId}:g${kind==='along'?'o':''}(${[...faces].sort().map(inner).join('!')})`;
/** Text cut at a separator that stands outside parentheses. */
function splitOutside(text:string,separator:string):string[]{
 const out:string[]=[];let depth=0,from=0;
 for(let i=0;i<=text.length;i++){const c=text[i];if(c==='(')depth++;else if(c===')')depth--;else if(c===undefined||c===separator&&!depth){out.push(text.slice(from,i));from=i+1;}}
 return out;
}
/** The faces such a name was made after, or undefined for other names. */
export function featureFaceSources(name:string):{kind:'between'|'along';faces:string[]}|undefined{
 const match=/:(go?)\((.*)\)$/.exec(name);if(!match)return undefined;
 return {kind:match[1]==='go'?'along':'between',faces:splitOutside(match[2],'!').map(outer)};
}
export const isExactFaceName=(name:unknown):name is string=>typeof name==='string'&&name.length<=1000&&FACE_NAME.test(name);
export const exactFaceName=(nodeId:string,face:number)=>`${nodeId}:f${face}`;
export const exactMadeFaceName=(nodeId:string,token:string)=>`${nodeId}:g${token}`;
/** Leaf bodies whose faces are numbered: their faces always come in the same order. */
export const NUMBERED_FACE_KINDS:ReadonlySet<string>=new Set(['box','cylinder','sphere','exact-body','mesh']);
/** Whether a face name is a number from before version 59 on a body whose faces have had names since. */
export function isOldFaceName(doc:{readonly nodes:Readonly<Record<string,{readonly kind:string}|undefined>>},name:string):boolean{
 if(!/:f\d+$/.test(name))return false;
 const kind=doc.nodes[name.slice(name.lastIndexOf('/')+1).split(':')[0]]?.kind;
 return kind!==undefined&&!NUMBERED_FACE_KINDS.has(kind);
}
/** The same for either face of an edge reference. */
export const isOldEdgeReference=(doc:Parameters<typeof isOldFaceName>[0],reference:ExactEdgeReference)=>reference.faces.some(name=>isOldFaceName(doc,name));
/** Whether an edge selection, a drawing or a mate names a face or edge as only document version 59 does. */
export function usesFaceProvenance(value:unknown):boolean{
 if(Array.isArray(value))return value.some(usesFaceProvenance);
 if(!value||typeof value!=='object')return false;
 return Object.entries(value).some(([key,item])=>{
  if(key==='ends')return true;
  if(['face','edge','target','faces','origin'].includes(key)){const names=Array.isArray(item)?item.filter(v=>typeof v==='string'):typeof item==='string'?[item]:[];if(names.some(name=>/:g[0-9a-z(]|@~|~[fg]\./.test(name)))return true;}
  return typeof item==='object'&&usesFaceProvenance(item);
 });
}
/** The same for a whole document: exact features, mates and drawings. */
export const documentUsesFaceProvenance=(doc:Pick<CadDocument,'nodes'|'assembly'|'drawings'>):boolean=>
 Object.values(doc.nodes).some(node=>node.kind==='exact-feature'&&isEdgeReferences(node.edges)&&usesFaceProvenance(node.edges))||usesFaceProvenance(doc.assembly?.mates)||usesFaceProvenance(doc.drawings);
const namesFeatureFace=(value:unknown):boolean=>Array.isArray(value)?value.some(namesFeatureFace):!!value&&typeof value==='object'&&Object.entries(value).some(([key,item])=>
 ['face','edge','target','faces'].includes(key)&&[item].flat().some(name=>typeof name==='string'&&/:go?\(|@~\(/.test(name))||key==='ends'&&typeof item==='string'&&item.startsWith('(')||typeof item==='object'&&namesFeatureFace(item));
/** Whether a document names a face that an exact feature made, or writes out the faces at an edge's ends (document version 60). */
export const documentUsesFeatureFaces=(doc:Pick<CadDocument,'nodes'|'assembly'|'drawings'>):boolean=>
 Object.values(doc.nodes).some(node=>node.kind==='exact-feature'&&[node.edges,node.openFaces,node.measuredOn,node.faces,node.neutral].some(namesFeatureFace))||namesFeatureFace(doc.assembly?.mates)||namesFeatureFace(doc.drawings);
export const exactCopyFaceName=(patternId:string,copy:number,name:string)=>`${patternId}#${copy}/${name}`;

/**
 * Which operation made a face, for recognising it after parameters changed: `<node>~<group>.<face>`, with
 * the copy prefixes of a face name. For a CAD Script object `group` is a hash of its source text and
 * `face` names the call (its place in the source, loop iterations and copies, hashed) and the face of the
 * box, cylinder, cone or sphere it made; for a primitive node `group` is its kind. Only operations
 * whose faces are always the same have one. The same origin is the same face of the same operation,
 * whatever its size and place; another source text gives other groups, which cannot be compared.
 */
export type ExactFaceOrigin=string;
const FACE_ORIGIN=new RegExp(`^((?:${ID}#\\d{1,5}/){0,8}${ID}~[a-z0-9]{1,16})\\.[0-9a-z~./]{1,400}$`);
export const isExactFaceOrigin=(value:unknown):value is ExactFaceOrigin=>typeof value==='string'&&value.length<=1500&&FACE_ORIGIN.test(value);
/** The part of an origin that must be equal for two origins to be comparable. */
export const exactOriginGroup=(origin:ExactFaceOrigin):string=>FACE_ORIGIN.exec(origin)?.[1]??'';

/** The faces at the two ends of an edge, written out: `(a!b;c)`, each end and both ends in order (document version 60).
 * Version 59 stored a hash of them, which a copy with other ids could not follow. */
const endsText=(ends:readonly (readonly string[])[]):string=>`(${ends.map(names=>[...names].sort().map(inner).join('!')).sort().join(';')})`;
const endsFaces=(text:string):string[][]|undefined=>{
 if(!/^\(.*\)$/.test(text)||text.length>MAX_FEATURE_FACE_NAME)return undefined;
 const ends=splitOutside(text.slice(1,-1),';').map(end=>splitOutside(end,'!').map(outer));
 return ends.length===2&&ends.flat().every(isExactFaceName)&&endsText(ends)===text?ends:undefined;
};
const isEnds=(value:unknown):value is string=>typeof value==='string'&&(/^[0-9a-f]{8}$/.test(value)||endsFaces(value)!==undefined);
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export const isEdgeReferences=(v:unknown):v is ExactEdgeReferences=>record(v)&&Object.hasOwn(v,'references');

/** Validated, canonical (sorted faces, `index`/`of` only when there are several) references. `group`: a fillet or chamfer may
 * keep the rule its edges were chosen by (version 72); everything else refuses one. */
export function checkEdgeReferences(value:unknown,group=false):ExactEdgeReferences{
 const bad=()=>{throw new Error(t('Choose edges by references to the two faces each one bounds.'));};
 if(!record(value)||Object.keys(value).some(key=>key!=='references'&&(key!=='group'||!group))||!Array.isArray(value.references)||!value.references.length)bad();
 const refs=(value as {references:unknown[]}).references;
 if(refs.length>MAX_EXACT_EDGE_REFERENCES)throw new Error(t`Select at most ${MAX_EXACT_EDGE_REFERENCES} edges for one exact feature.`);
 const references=refs.map(ref=>{
  if(!record(ref)||Object.keys(ref).some(key=>!['faces','index','of','ends'].includes(key))||!Array.isArray(ref.faces)||ref.faces.length!==2||!ref.faces.every(isExactFaceName)||ref.faces[0]===ref.faces[1])return bad();
  const faces=[...ref.faces as string[]].sort() as [string,string];
  if(ref.ends!==undefined)return isEnds(ref.ends)&&ref.index===undefined&&ref.of===undefined?{faces,ends:ref.ends}:bad();
  if(ref.index===undefined&&ref.of===undefined)return {faces};
  const {index,of}=ref;
  if(!Number.isInteger(of)||!Number.isInteger(index)||(of as number)<2||(of as number)>10000||(index as number)<0||(index as number)>=(of as number))return bad();
  return {faces,index:index as number,of:of as number};
 });
 const keys=references.map(formatEdgeReference);
 if(new Set(keys).size!==keys.length)throw new Error(t('Each edge may be selected once.'));
 const given=(value as {group?:unknown}).group;
 if(given===undefined)return {references};
 const rule=checkEdgeGroup(given);
 if(rule.count!==references.length)throw new Error(t`A rule for the edges is kept only with exactly its ${rule.count} edges, not ${references.length}.`);
 return {references,group:rule};
}
/** A validated rule; its edge is canonical like any reference. */
export function checkEdgeGroup(value:unknown):ExactEdgeGroup{
 const bad=():never=>{throw new Error(t('An edge group is along the line or of the same size from an edge, or around a face, with the number of its edges.'));};
 if(!record(value)||!Number.isInteger(value.count)||(value.count as number)<2||(value.count as number)>MAX_EXACT_EDGE_REFERENCES)return bad();
 const count=value.count as number;
 if(value.kind==='face'){if(Object.keys(value).some(key=>!['kind','face','count'].includes(key))||!isExactFaceName(value.face))bad();return {kind:'face',face:value.face as string,count};}
 if(value.kind!=='line'&&value.kind!=='size'||Object.keys(value).some(key=>!['kind','edge','count'].includes(key)))return bad();
 return {kind:value.kind,edge:checkEdgeReferences({references:[value.edge]}).references[0],count};
}

/** Text form used by commands: `faceA+faceB`, when several edges match with `@~<ends>` or `@k/n` (1-based). */
export function formatEdgeReference(ref:ExactEdgeReference):string{
 return `${ref.faces[0]}+${ref.faces[1]}${ref.ends?`@~${ref.ends}`:ref.of?`@${(ref.index??0)+1}/${ref.of}`:''}`;
}
export function parseEdgeReference(text:string):ExactEdgeReference{
 const match=/^([^+@\s]+)\+([^+@\s]+)(?:@(\d{1,5})\/(\d{1,5})|@~([0-9a-f]{8}|\([^+@\s]+\)))?$/.exec(text.trim());
 if(!match)throw new Error(t`Not an edge reference: ${text}. Use an edge number from the edges command or faceA+faceB.`);
 const value={faces:[match[1],match[2]],...(match[5]?{ends:match[5]}:match[3]?{index:Number(match[3])-1,of:Number(match[4])}:{})};
 return checkEdgeReferences({references:[value]}).references[0];
}

/** The part of the exact kernel's topology that naming needs (see @crispcad/exact-kernel). */
export interface EdgeNamingTopology {
 readonly faces:readonly {readonly name:string|null}[];
 readonly edges:readonly {readonly faces:readonly number[];readonly points:readonly (readonly number[])[]}[];
}
type Pair=readonly [string,string];
/** The sorted pair of our face names an edge bounds, or why it has none. */
function edgeFaces(topology:EdgeNamingTopology,edge:EdgeNamingTopology['edges'][number]):Pair|'unnamed'|'seam'{
 if(edge.faces.length!==2)return 'seam';
 const [a,b]=edge.faces.map(i=>topology.faces[i]?.name);
 if(!isExactFaceName(a)||!isExactFaceName(b))return 'unnamed';
 if(a===b)return 'seam';
 return a<b?[a,b]:[b,a];
}
const centroid=(points:readonly (readonly number[])[])=>{
 const c=[0,0,0];for(const p of points)for(let i=0;i<3;i++)c[i]+=p[i]/points.length;
 return c.map(v=>Math.round(v*1e6)/1e6);
};
const byPosition=(topology:EdgeNamingTopology)=>(a:number,b:number)=>{
 const p=centroid(topology.edges[a].points),q=centroid(topology.edges[b].points);
 return p[0]-q[0]||p[1]-q[1]||p[2]-q[2]||a-b;
};
/** Edge indices grouped by the face pair they bound, each group in canonical order. */
function edgeGroups(topology:EdgeNamingTopology):Map<string,number[]>{
 const groups=new Map<string,number[]>();
 topology.edges.forEach((edge,i)=>{
  const pair=edgeFaces(topology,edge);
  if(typeof pair==='string')return;
  const key=pair.join('+');
  const group=groups.get(key);if(group)group.push(i);else groups.set(key,[i]);
 });
 const order=byPosition(topology);
 for(const group of groups.values())group.sort(order);
 return groups;
}

/** The names of the faces that meet an edge at its two ends (besides its own two), or undefined for a closed edge or an
 * end at an unnamed face. */
function edgeEnds(topology:EdgeNamingTopology,index:number):{text:string;hash:string}|undefined{
 const edge=topology.edges[index],a=edge.points[0],b=edge.points.at(-1)!,near=(p:readonly number[],q:readonly number[])=>Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2])<1e-5*Math.max(1,Math.abs(p[0]),Math.abs(p[1]),Math.abs(p[2]));
 if(near(a,b))return undefined;
 const ends=[a,b].map(p=>{
  const found=new Set<string>();
  for(const other of topology.edges)if(other!==edge&&(near(p,other.points[0])||near(p,other.points.at(-1)!)))for(const f of other.faces)if(!edge.faces.includes(f)){const name=topology.faces[f]?.name;if(!isExactFaceName(name))return undefined;found.add(name);}
  return found.size?[...found].sort():undefined;
 });
 if(!ends.every(end=>end!==undefined))return undefined;
 const text=endsText(ends);return text.length<=MAX_FEATURE_FACE_NAME?{text,hash:shortHash(ends.map(end=>end!.join('&')).sort().join('|')).slice(0,8)}:undefined;
}
export type EdgeReferenceResult={reference:ExactEdgeReference}|{reference?:undefined;reason:'unnamed'|'seam'};
/** The stable reference of edge `index` of `topology`, or why it cannot have one. */
export function edgeReferenceAt(topology:EdgeNamingTopology,index:number,groups=edgeGroups(topology),numbered=false):EdgeReferenceResult{
 const edge=topology.edges[index];
 if(!edge)throw new Error(t`Edge ${index+1} does not exist.`);
 const pair=edgeFaces(topology,edge);
 if(typeof pair==='string')return {reason:pair};
 const group=groups.get(pair.join('+'))!,faces:[string,string]=[pair[0],pair[1]];
 if(group.length===1)return {reference:{faces}};
 const ends=numbered?undefined:edgeEnds(topology,index)?.text;
 if(ends&&group.every(i=>i===index||edgeEnds(topology,i)?.text!==ends))return {reference:{faces,ends}};
 return {reference:{faces,index:group.indexOf(index),of:group.length}};
}
/** Every edge's reference (or reason), indexed like `topology.edges`. `numbered`: as before version 59, edges between
 * the same two faces counted by position. */
export function edgeReferences(topology:EdgeNamingTopology,numbered=false):EdgeReferenceResult[]{
 const groups=edgeGroups(topology);
 return topology.edges.map((_,i)=>edgeReferenceAt(topology,i,groups,numbered));
}

export interface StaleEdgeReference {reference:ExactEdgeReference;reason:'missing'|'count';found:number}
/** A reference that no longer resolves (see the module header). */
export class ExactEdgeReferenceError extends Error {
 readonly code:string=STALE_EDGE_REFERENCE_CODE;
 constructor(readonly stale:readonly StaleEdgeReference[],message:string){super(message);this.name='ExactEdgeReferenceError';}
}

/**
 * Edge indices of `topology` for `references`, in order. Throws ExactEdgeReferenceError naming
 * each reference whose two faces no longer share an edge, or share another number of edges than
 * recorded. `describe` turns a face name into text for the message.
 */
export function resolveEdgeReferences(topology:EdgeNamingTopology,references:readonly ExactEdgeReference[],describe:(face:string)=>string=face=>face):number[]{
 const groups=edgeGroups(topology),stale:StaleEdgeReference[]=[],indices:number[]=[];
 for(const reference of references){
  const all=groups.get(reference.faces.join('+'))??[],group=reference.ends?all.filter(i=>{const ends=edgeEnds(topology,i);return ends?.text===reference.ends||ends?.hash===reference.ends;}):all,expected=reference.of??1;
  if(reference.ends&&group.length!==1){stale.push({reference,reason:'missing',found:group.length});continue;}
  if(group.length!==expected){stale.push({reference,reason:group.length?'count':'missing',found:group.length});continue;}
  indices.push(group[reference.index??0]);
 }
 if(stale.length){
  const lines=stale.map(({reference,reason,found})=>{
   const faces=`${describe(reference.faces[0])} / ${describe(reference.faces[1])}`;
   return reason==='missing'?t`the faces ${faces} no longer meet`:t`the faces ${faces} now meet at ${found} edges, not ${reference.of??1}`;
  });
  throw new ExactEdgeReferenceError(stale,t`${stale.length} of ${references.length} selected edges no longer exist after an upstream change (${lines.join('; ')}). Choose the edges again; nothing was rebuilt.`);
 }
 return indices;
}

const idPart=new RegExp(`(^|/)(${ID})(?=[#:])`,'g');
/** Rewrite the node ids inside face names (paste, duplicate, regenerate). Unknown ids stay. */
export function mapFaceNameIds(name:string,map:(id:string)=>string|undefined):string{
 const made=featureFaceSources(name),way=(made?name.slice(0,name.indexOf(':')):name).replace(made?new RegExp(`(^|/)(${ID})(?=#|$)`,'g'):idPart,(_,lead:string,id:string)=>lead+(map(id)??id));
 // The faces inside are put in order again: their order follows their ids.
 return made?exactFeatureFaceName(way,made.kind,made.faces.map(face=>mapFaceNameIds(face,map))):way;
}
export function mapEdgeReferenceIds(references:ExactEdgeReferences,map:(id:string)=>string|undefined):ExactEdgeReferences{
 const one=(ref:ExactEdgeReference)=>{const ends=ref.ends&&endsFaces(ref.ends);return {...ref,faces:ref.faces.map(face=>mapFaceNameIds(face,map)),...(ends?{ends:endsText(ends.map(names=>names.map(face=>mapFaceNameIds(face,map))))}:{})};};
 const {group}=references;
 return checkEdgeReferences({references:references.references.map(one),...(group?{group:group.kind==='face'?{...group,face:mapFaceNameIds(group.face,map)}:{...group,edge:one(group.edge)}}:{})},!!group);
}
/** The node ids on the way to a face (leaf last; not those of the faces a feature's face was made after). */
export const exactFaceNameIds=(name:string):string[]=>[...name.replace(/\(.*$/,'').matchAll(idPart)].map(match=>match[2]);
/** A face name → the leaf node id and its face (a number from 0, or the token of what made it), with the copy path. */
export function splitExactFaceName(name:string):{copies:{pattern:string;copy:number}[];node:string;face:number|string}{
 const parts=name.split('/'),leaf=parts.pop()!,[node,face]=leaf.split(':');
 return {copies:parts.map(part=>{const [pattern,copy]=part.split('#');return {pattern,copy:Number(copy)};}),node,face:face[0]==='g'?face.slice(1):Number(face.slice(1))};
}
/** A face of a flange or of the side a fold moved (packages/exact/src/sheet-metal.ts). */
function sheetFace(body:string,face:string,edge:number):string{
 const label=face==='i'?t`${body} inside`:face==='o'?t`${body} outside`:face==='e'?t`${body} free edge`:face==='s'?t`${body} start`:face==='z'?t`${body} end`:face==='bi'?t`${body} bend, inside`:face==='bo'?t`${body} bend, outside`:face==='bs'?t`${body} bend, start`:t`${body} bend, end`;
 return edge?`${label} ${edge+1}`:label;
}
/** A face in words: "Plate face 3", "Plate side 2", "Plate top (a1b2)" (with pattern copies). */
export function describeFaceName(doc:CadDocument,name:string):string{
 try{
  const {copies,node,face}=splitExactFaceName(name),body=doc.nodes[node]?.name??node;
  let label:string;const made=featureFaceSources(name);
  if(made){const [a,b]=made.faces.map(f=>describeFaceName(doc,f));label=made.kind==='along'?t`${body}, along ${a}`:made.faces.length===2?t`${body}, between ${a} and ${b}`:t`${body}, at ${made.faces.map(f=>describeFaceName(doc,f)).join(', ')}`;}
  else if(typeof face==='number')label=t`${body} face ${face+1}`;
  else{
   // `<call>.<part>` in a script, `<part>` alone on other bodies; `~` starts copies and pieces.
   const [made,...pieces]=face.split('~'),call=/^([0-9a-f]{10}(?:x\d+\.\d+)?)\.(.+)$/.exec(made),part=call?call[2]:made,side=/(?:^|\.)s(?:\d+\.)?(\d+)\.\d+$/.exec(part);
   const sheet=/^f(i|o|e|s|z|bi|bo|bs|bz)(\d+)$/.exec(made);
   label=sheet?sheetFace(body,sheet[1],Number(sheet[2])):part==='b'?t`${body} base`:part==='t'?t`${body} top`:side?t`${body} side ${Number(side[1])+1}`:/^\d+\.\d+$/.test(part)?t`${body} face ${parseInt(part)+1}`:t`${body} face ${part}`;
   const more=[...(call?[call[1].slice(0,4)+call[1].slice(10)]:[]),...pieces];if(more.length)label+=` (${more.join(' ')})`;
  }
  const copyLabels=copies.map(({pattern,copy})=>{
   const node=doc.nodes[pattern],name=node?.name??pattern;
   if(node?.kind==='pattern'&&node.pattern.mode==='points'){
    const point=node.pattern.points[copy-PATTERN_POINT_COPY_BASE];if(point!==null&&point!==undefined)return t`point ${point} of ${name}`;
   }
   if(node?.kind==='pattern'&&node.pattern.mode==='linear'&&node.pattern.axis2!==undefined){
    const row=Math.floor(copy/PATTERN_GRID_ROW_STRIDE)+1,column=copy%PATTERN_GRID_ROW_STRIDE+1;
    return t`row ${row}, column ${column} of ${name}`;
   }
   return t`copy ${copy+1} of ${name}`;
  });
  return copyLabels.length?label+' ('+copyLabels.join(', ')+')':label;
 }catch{return name;}
}
