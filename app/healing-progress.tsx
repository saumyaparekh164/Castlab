'use client';

import { useState } from 'react';
import { find, secondary, type Context } from './screens';
import { Section, formatDate, short, type Row } from './ui';
import { ResponsePlot } from './response-plot';

export function crackBaseline(c:Context,reading:Row):Row|undefined{
  const current=find(c,'cracks',reading.baselineId);
  return current?.revision===(reading.baselineRevision??current?.revision) ? current :
    current?.history?.find((row:Row)=>row.revision===reading.baselineRevision);
}

export function HealingProgress({c}:{c:Context}){
  const [selection,setSelection]=useState('');
  const [comparisonId,setComparisonId]=useState('');
  const observations=c.data.cracks as Row[];
  const groups=new Map<string,{baseline:Row;readings:Row[]}>();
  for(const reading of observations){
    const baseline=reading.baselineId?crackBaseline(c,reading):reading;
    if(!baseline)continue;
    const key=baseline.id+'~'+baseline.revision;
    const group=groups.get(key)||{baseline,readings:[] as Row[]};
    if(reading.baselineId)group.readings.push(reading);
    groups.set(key,group);
  }
  const group=groups.get(selection)||[...groups.values()].find(item=>item.readings.length)||groups.values().next().value;
  if(!group)return null;
  const {baseline}=group;
  const specimen=find(c,'specimens',baseline.specimenId);
  const readings=[...group.readings].sort((a,b)=>a.date.localeCompare(b.date));
  const latest=readings.at(-1);
  const points=[baseline,...readings].map(row=>({
    id:row.id,x:(Date.parse(row.date)-Date.parse(baseline.date))/86400000,y:row.closure??0,
    label:formatDate(row.date)+' · '+short(row.widthMm)+' mm · '+short(row.closure??0)+'% closure',
  }));
  const observationAge=(row:Row,reference:Row)=>(Date.parse(row.date)-Date.parse(reference.date))/86400000;
  const age=latest?observationAge(latest,baseline):null;
  const batch=find(c,'batches',specimen?.batchId);
  const comparisons=age===null?[]:[...groups.entries()].flatMap(([key,item])=>{
    const other=find(c,'specimens',item.baseline.specimenId);
    const otherBatch=find(c,'batches',other?.batchId);
    if(!otherBatch||otherBatch.id===batch?.id||otherBatch.designId===batch?.designId)return [];
    const matched=item.readings.filter(row=>observationAge(row,item.baseline)===age);
    return matched.map(reading=>({id:key+'~'+reading.id,reading,label:(other?.label||'Specimen')+' · '+(find(c,'designs',otherBatch.designId)?.code||otherBatch.label)+' · '+item.baseline.name+' / '+item.baseline.point}));
  });
  const comparison=comparisons.find(item=>item.id===comparisonId);

  return <Section title="Crack closure over time" action={secondary('Download measurements CSV',()=>c.download('/exports?format=healing','castlab-healing.csv'))}>
    <div className="section-body">
      <label><span>Specimen, crack and measurement point</span><select value={baseline.id+'~'+baseline.revision} onChange={event=>setSelection(event.target.value)}>
        {[...groups].map(([key,{baseline:item}])=><option key={key} value={key}>{find(c,'specimens',item.specimenId)?.label} · {item.name} · {item.point} · {formatDate(item.date)} · r{item.revision}</option>)}
      </select></label>
      {latest?<p>Baseline {short(baseline.widthMm)} mm · latest {short(latest.widthMm)} mm on {formatDate(latest.date)} · <strong>{short(latest.closure)}% closure</strong> · {short(baseline.widthMm-latest.widthMm)} mm reduction.</p>:<p>Add a follow-up at this measurement point to calculate the change from baseline.</p>}
      {latest&&comparisons.length>0&&<label><span>Compare another formulation at {age} days after baseline</span>
        <select value={comparison?.id||''} onChange={event=>setComparisonId(event.target.value)}><option value="">Choose a comparison measurement</option>
          {comparisons.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>}
      {comparison&&latest&&<p>Comparison {short(comparison.reading.closure)}% closure · difference {short(latest.closure-comparison.reading.closure)} percentage points across the two measurement points.</p>}
      <p>Closure measures visible crack width. Mechanical recovery and water tightness use their own test results.</p>
    </div>
    {latest&&<ResponsePlot title={(specimen?.label||'Specimen')+' · '+baseline.name+' · '+baseline.point} xLabel="Days since baseline" yLabel="Crack closure (%)" points={points} connect/>}
  </Section>;
}
