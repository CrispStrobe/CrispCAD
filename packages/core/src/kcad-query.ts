// SPDX-License-Identifier: BSD-3-Clause
// The query values of kernelCAD scripts (`q.face(…).and(q.withLabel('lid'))`): what a script can see of them (their
// operation tree, their text), and which faces or edges of an exact solid they mean. A query is answered once, on
// the solid the feature is applied to; what is stored afterwards names those faces and edges one by one.

export type KcadQueryKind='face'|'edge'|'vertex'|'connector'|'part'|'solid';
export type KcadQueryTree=
 |{op:'nothing'}|{op:'everything';kind:KcadQueryKind}
 |{op:'createdBy'|'newSince'|'derivedFrom';id:string;kind?:KcadQueryKind}
 |{op:'ownedByPart'|'ownerPart';query:KcadQueryTree}
 |{op:'union'|'intersection';queries:KcadQueryTree[]}
 |{op:'subtraction';a:KcadQueryTree;b:KcadQueryTree}
 |{op:'containsPoint';query:KcadQueryTree;point:number[]}
 |{op:'closestTo';query:KcadQueryTree;point:number[];k?:number}
 |{op:'geometryType';query:KcadQueryTree;geomType:string}
 |{op:'entityFilter';query:KcadQueryTree;kind:KcadQueryKind}
 |{op:'withLabel';query:KcadQueryTree;label:string}
 |{op:'withFeatureName';query:KcadQueryTree;name:string}
 |{op:'nthElement';query:KcadQueryTree;index:number}
 |{op:'fromString';ref:string};
export class KcadQuery {constructor(readonly target:KcadQueryKind|'any',readonly ast:KcadQueryTree,readonly lenient=false){}}
export const KCAD_QUERY_KINDS=['face','edge','vertex','connector','part','solid'] as const;

/** `q.face(a, b)`: everything of a kind, narrowed by every filter. */
export function kindQuery(kind:KcadQueryKind,filters:readonly KcadQuery[]):KcadQuery{
 if(!filters.length)return new KcadQuery(kind,{op:'everything',kind});
 return new KcadQuery(kind,{op:'entityFilter',query:filters.length===1?filters[0].ast:{op:'intersection',queries:filters.map(f=>f.ast)},kind});
}
/** The text `toString()` gives. */
export function queryText(query:KcadQuery):string{
 const text=(ast:KcadQueryTree):string=>{
  switch(ast.op){
   case 'nothing':return 'nothing()';
   case 'everything':return `everything(${ast.kind})`;
   case 'createdBy':case 'newSince':case 'derivedFrom':return `${ast.op}("${ast.id}"${ast.kind?`, ${ast.kind}`:''})`;
   case 'containsPoint':return `containsPoint([${ast.point.join(',')}])`;
   case 'closestTo':return `closestTo([${ast.point.join(',')}]${ast.k!==undefined?`, ${ast.k}`:''})`;
   case 'geometryType':return `geometryType(${ast.geomType})`;
   case 'withLabel':return `withLabel("${ast.label}")`;
   case 'withFeatureName':return `withFeatureName("${ast.name}")`;
   case 'fromString':return `fromString("${ast.ref}")`;
   case 'ownedByPart':case 'ownerPart':return `${ast.op}(${text(ast.query)})`;
   case 'union':case 'intersection':return `${ast.op}(${ast.queries.map(text).join(', ')})`;
   case 'subtraction':return `subtraction(${text(ast.a)}, ${text(ast.b)})`;
   case 'nthElement':return `nthElement(${text(ast.query)}, ${ast.index})`;
   case 'entityFilter':return ast.query.op==='intersection'?`${ast.kind}(${ast.query.queries.map(text).join(', ')})`:ast.query.op==='everything'&&ast.query.kind===ast.kind?`${ast.kind}()`:`${ast.kind}(${text(ast.query)})`;
  }
 };
 return `@kcq[${text(query.ast)}]`;
}

/** The solid a query is answered on. */
export interface KcadQueryScene {
 all(kind:'face'|'edge'):number[];
 /** Faces or edges with a label, of the features a `createdBy`, `derivedFrom` or name condition leaves. */
 labelled(kind:'face'|'edge',label:string,scope:{createdBy?:string;derivedFrom?:string;owner?:string}):number[];
 /** Whether the shape with this id is the solid itself. */
 is(id:string):boolean;
 distance(kind:'face'|'edge',index:number,point:readonly number[]):number;
 /** The type in the source format's words ('PLANE', 'CIRCLE', …). */
 type(kind:'face'|'edge',index:number):string;
 refuse(what:string):never;
}
/** The faces or edges a query means. Conditions are narrowed in order; what needs more than labels, types and
 * distances is refused by name. */
export function answerQuery(ast:KcadQueryTree,kind:'face'|'edge',scene:KcadQueryScene):number[]{
 const leaves=(node:KcadQueryTree):KcadQueryTree[]=>node.op==='intersection'?node.queries.flatMap(leaves):node.op==='entityFilter'&&node.kind===kind?leaves(node.query):[node];
 const conditions=leaves(ast).filter(c=>!(c.op==='everything'&&c.kind===kind)),scope:{createdBy?:string;derivedFrom?:string;owner?:string}={};
 for(const c of conditions){
  if(c.op==='createdBy'||c.op==='derivedFrom'){if(c.kind&&c.kind!==kind)return scene.refuse(`query ${c.op} of another kind`);if(scope[c.op]!==undefined)return scene.refuse(`query with two ${c.op} conditions`);scope[c.op]=c.id;}
  else if(c.op==='withFeatureName'){if(scope.owner!==undefined)return scene.refuse('query with two feature names');scope.owner=c.name;}
 }
 const labels=conditions.filter((c):c is Extract<KcadQueryTree,{op:'withLabel'}>=>c.op==='withLabel');
 // Who made a face or edge is only known together with its label, or when it is the solid itself.
 if(!labels.length&&(scope.owner!==undefined||[scope.createdBy,scope.derivedFrom].some(id=>id!==undefined&&!scene.is(id))))return scene.refuse('query by the feature that made a face or edge, without a label');
 let found=scene.all(kind);
 const keep=(set:readonly number[])=>{const s=new Set(set);found=found.filter(i=>s.has(i));};
 for(const {label,query} of labels){if(query.op!=='nothing')keep(answerQuery(query,kind,scene));keep(scene.labelled(kind,label,scope));}
 for(const c of conditions)switch(c.op){
  case 'withLabel':case 'createdBy':case 'derivedFrom':case 'withFeatureName':break;
  case 'union':keep(c.queries.flatMap(q=>answerQuery(q,kind,scene)));break;
  case 'subtraction':{const without=new Set(answerQuery(c.b,kind,scene));keep(answerQuery(c.a,kind,scene).filter(i=>!without.has(i)));break;}
  case 'geometryType':keep(found.filter(i=>scene.type(kind,i)===c.geomType));break;
  case 'containsPoint':keep(found.filter(i=>scene.distance(kind,i,c.point)<1e-3));break;
  case 'closestTo':{
   const k=c.k??1,near=found.map(i=>({i,d:scene.distance(kind,i,c.point)})).sort((a,b)=>a.d-b.d);
   if(!(Number.isInteger(k)&&k>0)||near.length>k&&near[k].d-near[k-1].d<1e-6)return scene.refuse('query closestTo with several equally near');
   keep(near.slice(0,k).map(n=>n.i));break;
  }
  default:return scene.refuse(`query ${c.op}`);
 }
 return found;
}
