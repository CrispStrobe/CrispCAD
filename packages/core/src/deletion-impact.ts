// SPDX-License-Identifier: BSD-3-Clause
/**
 * What goes with a body when it is deleted, and what breaks: "The rounding and 2 mates go too." The
 * delete is tried on a copy of the session (the same `remove` the editor, the terminal, MCP and the CLI
 * use), and the model before and after are compared, so the answer is what the delete really does, not
 * a guess beside it. Nothing is changed.
 */
import {t} from './i18n.js';
import {createCadSession} from './session.js';
import type {CadDocument,SolidNode} from './document.js';
import {describeRequirement} from './requirements.js';

/** Things that go along with the deleted bodies (counted), in the order they are named. */
export const DELETION_KINDS=['rounding','bevel','hollow','tilt','sheet','flange','bend','cutout','hem','extrusion','face-cut','surface','thickening','join','hole','mirror','pattern','split','rib','part','mate','connector','tracer','parameter-link','explode-step'] as const;
export type DeletionKind=typeof DELETION_KINDS[number];
export interface DeletionImpact {
 /** The top-level bodies that are deleted, by id and name. */
 bodies:{id:string;name:string}[];
 /** What goes with them, by kind, only kinds that occur. */
 goes:{kind:DeletionKind;count:number}[];
 /** Linked instances of a deleted body: they stay, as independent copies. */
 instances:{id:string;name:string}[];
 /** Drawing sheets that refer to a deleted body and will need fixing. */
 drawings:{id:string;title:string}[];
 /** Requirements that name a deleted body: they go too (document version 64). */
 requirements:{id:string;text:string}[];
 /** The plain sentences, in the current language; empty when nothing else is touched. */
 sentence:string;
}

const featureKind=(node:SolidNode):DeletionKind|undefined=>{
 if(node.kind==='exact-feature')return ({fillet:'rounding',chamfer:'bevel',shell:'hollow',draft:'tilt','remove-faces':'face-cut','remove-fillets':'rounding','offset-faces':'face-cut','offset-pull':'face-cut','move-faces':'face-cut','replace-faces':'face-cut','dome-faces':'face-cut','split-faces':'face-cut',mark:'face-cut',sheet:'sheet',flange:'flange',bend:'bend',cutout:'cutout',hem:'hem',
  extrude:'extrusion',cut:'face-cut',thicken:'thickening',join:'join',split:'split','sheet-fillet':'rounding',trim:'split',extend:'surface'} as const satisfies Record<SolidNode&{kind:'exact-feature'} extends {operation:infer O}?O&string:never,DeletionKind>)[node.operation];
 if(node.kind==='surface')return 'surface';
 if(node.kind==='hole'||node.role==='hole')return 'hole';
 if(node.kind==='mirror'||node.kind==='pattern'||node.kind==='split'||node.kind==='rib')return node.kind;
 return undefined;
};
/** Whether a value holds one of the ids as a string anywhere inside it. */
function mentions(value:unknown,ids:ReadonlySet<string>):boolean{
 if(typeof value==='string')return ids.has(value);
 if(Array.isArray(value))return value.some(v=>mentions(v,ids));
 if(value&&typeof value==='object')return Object.values(value).some(v=>mentions(v,ids));
 return false;
}

function noun(kind:DeletionKind,count:number):string{
 const one=count===1;
 switch(kind){
  case 'rounding':return one?t('the rounding'):t`${count} roundings`;
  case 'bevel':return one?t('the bevel'):t`${count} bevels`;
  case 'hollow':return one?t('the hollow'):t`${count} hollows`;
  case 'tilt':return one?t('the tilt'):t`${count} tilts`;
  case 'sheet':return one?t('the sheet'):t`${count} sheets`;
  case 'flange':return one?t('the flange'):t`${count} flanges`;
  case 'bend':return one?t('the bend'):t`${count} bends`;
  case 'cutout':return one?t('the cut-out'):t`${count} cut-outs`;
  case 'hem':return one?t('the hem'):t`${count} hems`;
  case 'extrusion':return one?t('the extrusion'):t`${count} extrusions`;
  case 'face-cut':return one?t('the cut'):t`${count} cuts`;
  case 'surface':return one?t('the surface'):t`${count} surfaces`;
  case 'thickening':return one?t('the thickening'):t`${count} thickenings`;
  case 'join':return one?t('the join'):t`${count} joins`;
  case 'hole':return one?t('the hole'):t`${count} holes`;
  case 'mirror':return one?t('the mirror'):t`${count} mirrors`;
  case 'pattern':return one?t('the pattern'):t`${count} patterns`;
  case 'split':return one?t('the split'):t`${count} splits`;
  case 'rib':return one?t('the rib'):t`${count} ribs`;
  case 'part':return one?t('1 part'):t`${count} parts`;
  case 'mate':return one?t('1 mate'):t`${count} mates`;
  case 'connector':return one?t('1 connector'):t`${count} connectors`;
  case 'tracer':return one?t('1 motion tracer'):t`${count} motion tracers`;
  case 'parameter-link':return one?t('1 link to a parameter'):t`${count} links to parameters`;
  case 'explode-step':return one?t('1 step of an exploded view'):t`${count} steps of exploded views`;
 }
}
const capital=(text:string)=>text.charAt(0).toLocaleUpperCase()+text.slice(1);
/** "a", "a and b", "a, b and c" in the current language. */
export function listInWords(items:readonly string[]):string{
 if(items.length<2)return items.join('');
 return t`${items.slice(0,-1).join(', ')} and ${items[items.length-1]}`;
}

/** The sentences for an impact: what goes, what becomes independent, what needs fixing. */
export function describeDeletion(impact:Omit<DeletionImpact,'sentence'>):string{
 const out:string[]=[];
 if(impact.goes.length){
  const list=capital(listInWords(impact.goes.map(g=>noun(g.kind,g.count))));
  out.push(impact.goes.length===1&&impact.goes[0].count===1?t`${list} goes too.`:t`${list} go too.`);
 }
 if(impact.requirements.length)out.push(impact.requirements.length===1?t`The requirement “${impact.requirements[0].text}” goes too.`:t`${impact.requirements.length} requirements go too: ${impact.requirements.map(r=>`“${r.text}”`).join(', ')}.`);
 if(impact.instances.length)out.push(impact.instances.length===1?t`Its linked instance ${impact.instances[0].name} stays, as an independent copy.`:t`Its ${impact.instances.length} linked instances stay, as independent copies.`);
 for(const sheet of impact.drawings)out.push(t`The drawing sheet “${sheet.title}” shows it and has to be fixed.`);
 return out.join(' ');
}

/**
 * What deleting these top-level bodies takes along. Ids that are not top-level are left out, as the
 * delete itself does. Throws what the delete would throw (for example "Select a top-level body").
 */
export function deletionImpact(doc:CadDocument,ids:readonly string[]):DeletionImpact{
 const chosen=[...new Set(ids)].filter(id=>doc.roots.includes(id));
 const trial=createCadSession(doc);
 trial.remove(chosen);
 const after=trial.state.document,removed=new Set(Object.keys(doc.nodes).filter(id=>!Object.hasOwn(after.nodes,id)));
 const counts=new Map<DeletionKind,number>(),add=(kind:DeletionKind,n=1)=>{if(n>0)counts.set(kind,(counts.get(kind)??0)+n);};
 for(const id of removed){
  const node=doc.nodes[id],kind=featureKind(node);
  // A deleted hole cutter is the body itself, not something that goes with it.
  if(kind){if(!(kind==='hole'&&chosen.includes(id)))add(kind);continue;}
  // A body that was a part of a combination (and is no feature itself) goes with it.
  if(!chosen.includes(id)&&Object.values(doc.nodes).some(n=>n.kind==='boolean'&&n.inputs.includes(id)&&removed.has(n.id)))add('part');
 }
 add('mate',(doc.assembly?.mates?.length??0)-(after.assembly?.mates?.length??0));
 add('connector',(doc.joints?.length??0)-(after.joints?.length??0));
 add('tracer',(doc.tracers?.length??0)-(after.tracers?.length??0));
 add('parameter-link',(doc.parametric?.bindings.length??0)-(after.parametric?.bindings.length??0));
 const steps=(d:CadDocument)=>(d.assembly?.views??[]).reduce((n,v)=>n+v.steps.length,0);
 add('explode-step',steps(doc)-steps(after));
 const goes=DELETION_KINDS.filter(kind=>counts.has(kind)).map(kind=>({kind,count:counts.get(kind)!}));
 const instances=after.roots.filter(id=>doc.nodes[id]?.kind==='instance'&&removed.has((doc.nodes[id] as {source:string}).source)).map(id=>({id,name:after.nodes[id].name}));
 const drawings=(after.drawings??[]).filter(sheet=>mentions(sheet,removed)).map(sheet=>({id:sheet.id,title:sheet.title}));
 const kept=new Set((after.requirements??[]).map(r=>r.id));
 const requirements=(doc.requirements??[]).filter(r=>!kept.has(r.id)).map(r=>({id:r.id,text:describeRequirement(doc,r)}));
 const impact={bodies:chosen.map(id=>({id,name:doc.nodes[id].name})),goes,instances,drawings,requirements};
 return {...impact,sentence:describeDeletion(impact)};
}

/** When the impact cannot be worked out: the bodies, and a sentence that says so, so that the delete is still asked about. */
export function unknownDeletionImpact(doc:CadDocument,ids:readonly string[],error:unknown):DeletionImpact{
 const message=error instanceof Error?error.message:String(error);
 return {bodies:ids.filter(id=>doc.roots.includes(id)).map(id=>({id,name:doc.nodes[id].name})),goes:[],instances:[],drawings:[],requirements:[],
  sentence:t`What else goes with it could not be worked out (${message}).`};
}
