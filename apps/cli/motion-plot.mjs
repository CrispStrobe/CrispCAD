// SPDX-License-Identifier: BSD-3-Clause
// Standalone, inert SVG. Plot the solver samples even if the JSON trace is sparse.
import {getLocale} from '@brickwright/cad-core';
import {requireThat} from './assembly-script.mjs';

const escape=s=>String(s).replace(/[\x00-\x1f]/g,' ').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const fit=(s,n)=>s.length>n?s.slice(0,n-1)+'…':s;
const val=n=>Math.abs(n)>=10000?n.toExponential(2):String(+n.toFixed(3));
const coord=x=>+x.toFixed(2);
export function motionPlot(title,scenario,report,samples){
 const de=getLocale()==='de';
 const {motion,phases,issues,passed,solverHz=200,convergence}=report;
 const deltas=new Map(convergence?.channels.map(c=>[c.id,c]));
 const ids=Object.keys(motion.units);
 requireThat(ids.length>0&&ids.length<=64&&samples.length===motion.samples,'plot-channels');
 const drives=ids.filter(id=>phases.some(p=>Object.hasOwn(p.actuators??{},id)));
 const relations=motion.relations??[];
 const width=1060,row=92,top=128,height=top+(ids.length+drives.length+relations.length)*row+44;
 const start=244,end=884,duration=phases.at(-1).time;
 const x=t=>coord(start+(end-start)*t/duration);
 const dark='#122c42',sub='#486478',teal='#00786f',blue='#295db4',red='#b22f25';
 const svg=[`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">`,
  '<title>'+escape(title)+'</title>',
  '<rect width="100%" height="100%" fill="#f3f7fa"/>',
  '<g font-family="Helvetica, Arial, sans-serif" font-size="14" fill="'+dark+'">'];
 function text(px,py,value,color=dark,size=14,weight=400,anchor='start'){
  svg.push(`<text x="${px}" y="${py}" text-anchor="${anchor}" font-size="${size}" font-weight="${weight}" fill="${color}">${escape(value)}</text>`);
 }
 text(24,38,fit(title,64),dark,title.length>48?20:24,700);
 text(1036,36,passed?(de?'BESTANDEN':'PASS'):(de?'FEHLER':'FAIL'),passed?teal:red,18,700,'end');
 const clearance=motion.clearance;
 const gravity=report.gravityRampSeconds?(de?'   ·   Schwerkraftrampe ':'   ·   Gravity ramp ')+report.gravityRampSeconds+' s':'';
 const extra=motion.smallRotationSteps===undefined?'':(de?'   ·   Kleine Drehschritte ':'   ·   Small rotations ')+motion.smallRotationSteps;
 const caption=clearance?(de?'Geprüfte Posen':'Poses checked')+' '+clearance.samples:(de?'Keine Geometrieprüfung':'No mesh checks');
 text(25,65,solverHz+' Hz   ·   '+motion.samples+' '+(de?'Messpunkte':'samples')+'   ·   '+caption+'   ·   '+issues.length+' '+(de?'Befunde':'issues')+gravity+extra,sub);
 if(convergence){
  const prefix=de?'Vergleich mit ':'Compared with ';
  const label=de?'gemeinsame Zeitpunkte':'shared samples';
  const suffix=de?'Befunde im zweiten Lauf':'issues in the second run';
  const n=convergence.reference.issues.length;
  text(25,86,prefix+convergence.solverHz+' Hz   ·   '+convergence.compared+' '+label+'   ·   '+n+' '+suffix,n?red:sub,13);
 }
 text(24,111,de?'Achse oder Messpunkt':'Joint or probe',sub,13,600);
 text(1036,111,de?'Endwert':'Final value',sub,13,600,'end');
 for(let i=0;i<=5;i++)text(x(duration*i/5),111,val(duration*i/5)+' s',sub,13,400,'middle');
 const stepLegend=convergence?.efforts.some(c=>c.metric==='effort');
 const directionLegend=convergence?.efforts.some(c=>c.metric==='direction');
 if(directionLegend)text(1036,65,de?'Kreis = entgegengesetzte Vorzeichen':'Circle = opposite signs',sub,12,400,'end');
 if(stepLegend)text(1036,86,de?'Raute = Mittelwert im zweiten Lauf bei größtem Schrittfehler':
  'Diamond = refined mean at largest step difference',blue,12,400,'end');
 const failures=new Set(issues.flatMap(issue=>[issue.id,issue.joint]));
 for(const [index,id] of ids.entries()){
  const y0=top+index*row,unit=motion.units[id]==='deg'?'°':' mm';
  const ranges=motion.ranges.map(r=>r[id]),low=Math.min(...ranges.map(r=>r.min)),high=Math.max(...ranges.map(r=>r.max));
  const bands=scenario.phases.map(p=>Object.hasOwn(p.during??{},id)?p.during[id]:undefined);
  const targets=phases.map(p=>Object.hasOwn(p.actuators??{},id)?p.actuators[id].target:undefined);
  const bounds=[...bands.filter(Boolean).flat(),...targets.filter(Number.isFinite)];
  const min=Math.min(low,...bounds),max=Math.max(high,...bounds);
  const span=Math.max(.002,max-min);
  const y=v=>coord(y0+43-(v-(min+max)/2)*54/span);
  const color=failures.has(id)?red:unit==='°'?blue:teal;
  svg.push(`<rect x="14" y="${y0}" width="1032" height="86" rx="6" fill="white"/>`);
  const diff=deltas.get(id);
  text(27,y0+(diff?25:35),fit(id,21),dark,16,600);
  text(27,y0+(diff?47:59),val(low)+' … '+val(high)+unit,sub,13);
  if(diff){
   const label='max Δ '+Number(diff.delta.toPrecision(3))+unit+' · '+diff.time+' s';
   const shade=diff.delta>diff.limit?red:sub;
   text(27,y0+69,label,shade,12);
   svg.push(`<path d="M${x(diff.time)} ${y0+5}v76" stroke="${shade}" stroke-dasharray="2 2"><title>${escape(label)}</title></path>`);
  }
  text(1033,y0+49,val(samples.at(-1).values[id])+unit,color,16,600,'end');
  for(const [i,p] of phases.entries()){
   const x0=i?x(phases[i-1].time):start,x1=x(p.time);
   if(bands[i]){
    const [a,b]=bands[i];
    svg.push(`<rect x="${x0}" y="${y(b)}" width="${coord(x1-x0)}" height="${Math.max(1,coord(y(a)-y(b)))}" fill="#dbf3ee"/>`);
   }
   if(Number.isFinite(targets[i])){
    const last=Math.round(p.time*solverHz),first=i?Math.round(phases[i-1].time*solverHz):0;
    const points=[x0+','+y(samples[first+1].targets[id])];
    for(let n=first+1;n<=last;n++)points.push(x(samples[n].time)+','+y(samples[n].targets[id]));
    svg.push(`<polyline points="${points.join(' ')}" fill="none" stroke="#99580e" stroke-width="2" stroke-dasharray="6 4"/>`);
   }
   if(i)svg.push(`<path d="M${x0} ${y0+5}v76" stroke="#7993a6" stroke-dasharray="3 4"/>`);
  }
  if(min<=0&&max>=0)svg.push(`<path d="M${start} ${y(0)}H${end}" stroke="#c7d5df"/>`);
  const points=samples.map(p=>x(p.time)+','+y(p.values[id])).join(' ');
  svg.push(`<polyline points="${points}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round"><title>${escape(id)}</title></polyline>`);
  for(const p of phases)svg.push(`<circle cx="${x(p.time)}" cy="${y(p.values[id])}" r="3.5" fill="${color}"/>`);
 }
 for(const [index,id] of drives.entries()){
  const y0=top+(ids.length+index)*row,center=y0+43;
  const readings=phases.map(p=>Object.hasOwn(p.actuators,id)?p.actuators[id]:null);
  const peak=Math.max(...readings.map(r=>r?.peak??0));
  const compared=convergence?.efforts.filter(e=>e.id===id)??[];
  const intervals=compared.filter(c=>c.metric==='effort');
  const opposite=compared.filter(c=>c.metric==='direction'&&c.delta>0);
  const span=Math.max(peak,...[...intervals,...opposite].map(c=>Math.abs(c.refined)));
  const scale=Math.max(1e-10,span);
  // Keep the entire row, including comparison labels and tooltips, in
  // one unit. Small wrist moments used to round to a misleading zero.
  const [prefix,factor]=span===0||span>=.1?['',1]:span>=.001?['m',1e3]:['µ',1e6];
  const unit=' '+prefix+readings.find(Boolean).unit;
  const amount=(value,digits=4)=>Number((value*factor).toPrecision(digits));
  const y=v=>coord(center-32*v/scale);
  const color=failures.has(id)?red:'#85439b';
  svg.push(`<rect x="14" y="${y0}" width="1032" height="86" rx="6" fill="white"/>`);
  text(27,y0+(compared.length?25:35),fit(id,20)+' · '+unit.trim(),dark,15,600);
  text(27,y0+(compared.length?47:59),(de?'Spitze ':'Peak ')+amount(peak)+unit,sub,13);
  if(intervals.length){
   const worst=intervals.reduce((a,b)=>a.delta>=b.delta?a:b);
   const label=(de?'Schritt':'Step')+' Δ '+amount(worst.delta,3);
   const shade=worst.delta>worst.limit?red:sub;
   text(1033,y0+24,label,shade,12,400,'end');
   text(1033,y0+69,worst.time+' s',shade,12,400,'end');
  }
  const summaries=compared.filter(c=>c.metric==='peak'||c.metric==='rms');
  if(summaries.length){
   const labels=[];
   for(const metric of ['peak','rms']){
    const diffs=summaries.filter(c=>c.metric===metric).map(c=>c.delta);
    if(diffs.length)labels.push((metric==='rms'?'RMS':de?'Spitze':'Peak')+' '+amount(Math.max(...diffs),3));
   }
   text(27,y0+69,'Δ '+labels.join(' · '),summaries.some(c=>c.delta>c.limit)?red:sub,12);
  }
  svg.push(`<path d="M${start} ${center}H${end}" stroke="#c7d5df"/>`);
  let first=0;
  for(const [i,p] of phases.entries()){
   const x0=i?x(phases[i-1].time):start;
   if(i)svg.push(`<path d="M${x0} ${y0+5}v76" stroke="#7993a6" stroke-dasharray="3 4"/>`);
   const last=Math.round(p.time*solverHz);
   if(readings[i]){
    const points=[];
    for(let n=first+1;n<=last;n++){
     const effort=samples[n].efforts[id];
     points.push(x(samples[n-1].time)+','+y(effort),x(samples[n].time)+','+y(effort));
    }
    svg.push(`<polyline points="${points.join(' ')}" fill="none" stroke="${color}" stroke-width="1.8"><title>${escape(id+unit)}</title></polyline>`);
   }
   first=last;
  }
  for(const c of intervals){
   const px=x((c.from+c.time)/2),py=y(c.refined),shade=c.delta>c.limit?red:blue;
   const label=c.from+'–'+c.time+' s · '+solverHz+' Hz '+amount(c.value)+unit+
    ' · '+convergence.solverHz+' Hz '+(de?'Mittelwert ':'mean ')+amount(c.refined)+unit;
   svg.push(`<g><title>${escape(label)}</title><path d="M${px} ${y(c.value)}V${py}" stroke="${shade}" stroke-width="2"/>`,
    `<path d="M${coord(px-4)} ${py}l4 -4 4 4 -4 4Z" fill="${shade}"/></g>`);
  }
  for(const c of opposite){
   const px=x((c.from+c.time)/2),shade=c.delta>c.limit?red:sub;
   const label=(de?'Entgegengesetzte Vorzeichen':'Opposite signs')+' · '+c.from+'–'+c.time+' s · '+
    amount(c.value)+unit+' / '+amount(c.refined)+unit;
   svg.push(`<circle cx="${px}" cy="${y(c.refined)}" r="6" fill="none" stroke="${shade}" stroke-width="2"><title>${escape(label)}</title></circle>`);
  }
  const final=samples.at(-1).efforts?.[id];
  text(1033,y0+49,Number.isFinite(final)?amount(final)+unit:'—',color,16,600,'end');
 }
 // Plot signed geometric error on its own scale. The full travel can
 // conceal deviations of a few microns when both curves share an axis.
 for(const [index,r] of relations.entries()){
  const {id,tolerance,peak}=r,unit=r.unit==='mm'?' mm':'°';
  const ref=convergence?.reference.motion.relations.find(q=>q.id===id);
  const y0=top+(ids.length+drives.length+index)*row,center=y0+43;
  const scale=Math.max(peak,tolerance,ref?.peak??0,1e-10);
  const y=v=>coord(center-32*(v/scale));
  const short=v=>Number(v.toPrecision(3))+unit;
  const color=peak>tolerance?red:teal;
  svg.push(`<g><title>${escape(id+' − ('+r.expression+')')}</title><rect x="14" y="${y0}" width="1032" height="86" rx="6" fill="white"/>`);
  text(27,y0+24,(de?'Fehler · ':'Error · ')+fit(id,15),dark,15,600);
  text(27,y0+46,(de?'Toleranz ±':'Tolerance ±')+short(tolerance),sub,13);
  text(27,y0+68,(de?'Spitze ':'Peak ')+short(peak)+' · '+r.time+' s',color,12);
  svg.push(`<rect x="${start}" y="${y(tolerance)}" width="${end-start}" height="${coord(y(-tolerance)-y(tolerance))}" fill="#dbf3ee"/>`);
  svg.push(`<path d="M${start} ${center}H${end}" stroke="#93abb6"/>`);
  const points=samples.map(p=>x(p.time)+','+y(p.residuals[id])).join(' ');
  svg.push(`<polyline points="${points}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`);
  svg.push(`<circle cx="${x(r.time)}" cy="${y(r.actual-r.expected)}" r="3" fill="${color}"/>`);
  text(1033,y0+49,short(samples.at(-1).residuals[id]),color,15,600,'end');
  if(ref){
   const shade=ref.peak>tolerance?red:blue;
   const label=convergence.solverHz+' Hz · '+short(ref.peak)+' · '+ref.time+' s';
   svg.push(`<path d="M${x(ref.time)-4} ${y(ref.actual-ref.expected)}l4 -4 4 4 -4 4Z" fill="${shade}"><title>${escape(label)}</title></path>`);
  }
  svg.push('</g>');
 }
 text(24,height-16,de?'Punkte zeigen Phasenenden, Grün den Sollbereich, Braun die Zielposition. Jede Zeile hat eine eigene Skala.':
  'Dots mark phase ends. Green bands show allowed ranges. Brown dashes mark targets. Each row has its own scale.',sub,13);
 svg.push('</g></svg>');
 return svg.join('\n');
}
