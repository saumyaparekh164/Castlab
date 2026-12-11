'use client';

import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { HistoryButton } from './activity';
import { addButton, field, find, Head, launch, secondary, select, Table, today, type Context } from './screens';
import { Chip, Empty, Section, TextLink, formatDate, options, short, type Row } from './ui';

export const specimenStatuses=['Planned','Cast','Demoulded','Curing','Ready for testing','Tested','Damaged','Excluded'];

export function specimenFields(){
  return [select('geometry','Geometry',['Cube','Cylinder','Beam','Other'].map(value=>({value,label:value}))),
    field('dimensions','Measured dimensions and units'),field('demouldedOn','Demoulded on','date'),
    select('status','Specimen status',specimenStatuses.map(value=>({value,label:value})),true,'Planned'),
    field('curing','General curing notes'),field('condition','Specimen condition'),field('notes','Notes','textarea')];
}

export function ResearchChain({c,batch,specimen,test}:{c:Context;batch:Row;specimen?:Row;test?:Row}){
  const design=find(c,'designs',batch.designId);
  const session=find(c,'sessions',batch.sessionId);
  const run=find(c,'runs',batch.runKey);
  const plan=find(c,'doePlans',batch.doePlanId);
  const buttons=[
    ...(plan?[{name:plan.name, action:()=>c.navigate('doe',plan.id)}]:[]),
    ...(run?[{name:'Run '+run.order+' · '+run.block,action:()=>c.navigate('doe','run-'+run.id)}]:[]),
    ...(design?[{name:design.code+' · r'+batch.designRevision,action:()=>c.navigate('designs',design.id+'~r'+batch.designRevision)}]:[]),
    ...(session?[{name:session.name,action:()=>c.navigate('casting',session.id)}]:[]),
    {name:batch.label,action:()=>c.navigate('casting','batch-'+batch.id)},
    ...(specimen?[{name:specimen.label,action:()=>c.navigate('specimens',specimen.id)}]:[]),
  ];
  const evidence=(c.data.evidence as Row[]).filter(item=>item.links?.some((link:{kind:string;id:string})=>
    [batch.id,specimen?.id,test?.id,run?.id,plan?.id].includes(link.id)));
  return <Section title="Research trace"><div className="section-body">
    <div className="inline-actions trace-links">{buttons.map(button=><button key={button.name} className="button secondary" onClick={button.action}>{button.name}</button>)}</div>
    {evidence.length>0&&<div className="inline-actions trace-links">{evidence.map(item=><TextLink key={item.id} onClick={()=>c.navigate('library',item.id)}>{item.name}</TextLink>)}</div>}
  </div></Section>;
}

export function CuringPanel({c,specimen}:{c:Context;specimen:Row}){
  const edit=(event?:Row)=>{
    const batch=find(c,'batches',specimen.batchId);
    const photos=(c.data.files as Row[]).filter(item=>item.purpose==='photo'&&item.target===batch?.sessionId&&(!item.specimen||item.specimen===specimen.id));
    launch(c,'curingEvents',event?'Revise curing event':'Record curing event',[
      field('method','Curing method','text',true),field('startDate','Start date','date',true,today()),
      field('endDate','End date','date'),field('temperature','Temperature (°C)','number'),
      field('humidity','Relative humidity (%)','number'),field('environment','Environment'),
      select('fileId','Supporting photograph',options(photos)),field('observations','Observations','textarea'),
      field('deviation','Deviation and reason','textarea'),
    ],event,{specimenId:specimen.id});
  };
  const events=(c.data.curingEvents as Row[]).filter(row=>row.specimenId===specimen.id).sort((a,b)=>a.startDate.localeCompare(b.startDate));
  return <Section title="Curing history" action={c.editable&&addButton('Record curing event',()=>edit())}>
    {events.length>0?<Table columns={['Method','Started','Ended','Conditions','Observations','Recorded by','Photo']} rows={events} render={row=>[
      row.method,formatDate(row.startDate),formatDate(row.endDate),[
        row.temperature!=null&&row.temperature!==''?row.temperature+' °C':'',
        row.humidity!=null&&row.humidity!==''?row.humidity+'% RH':'',row.environment
      ].filter(Boolean).join(' · ')||'—',
      [row.observations,row.deviation].filter(Boolean).join(' · ')||'—',row.actor,
      row.fileId?<button key="photo" type="button" className="table-link" onClick={event=>{event.stopPropagation();c.download('/files/'+row.fileId,find(c,'files',row.fileId)?.name||'curing-photo');}}>Open photo</button>:'—'
    ]} onClick={c.editable?row=>edit(row):undefined}/>:<Empty title="No curing events" text="Record when curing started, the measured conditions and any deviations."/>}
  </Section>;
}
type Amount = {material:string;value:string|number;unit:string;lotId:string};

export function CastingMaterials({c,batches}:{c:Context;batches:Row[]}){
  const included=batches.filter(batch=>batch.status!=='Cancelled');
  const withQuantities=included.filter(batch=>batch.plannedAmounts?.length);
  const totals=new Map<string,Row>();
  for(const batch of withQuantities){
    for(const amount of batch.plannedAmounts as Amount[]){
      const unit=amount.unit==='g'?'kg':amount.unit==='mL'?'L':amount.unit;
      const value=Number(amount.value)/(unit===amount.unit?1:1000);
      const key=JSON.stringify([amount.material.trim().toLowerCase(),unit,amount.lotId||'']);
      const previous=totals.get(key);
      totals.set(key,{id:key,revision:1,material:amount.material,lotId:amount.lotId,unit,value:(previous?.value||0)+value});
    }
  }
  if(!included.length)return null;
  return <Section title="Materials to prepare" subtitle={withQuantities.length+' of '+included.length+' batches have planned quantities'}>
    {totals.size>0?<Table columns={['Material','Lot','Day total']} rows={[...totals.values()]} render={row=>[row.material,find(c,'lots',row.lotId)?.code||'—',short(row.value)+' '+row.unit]}/>:<p className="inline-info">Add planned quantities to each batch to build the casting-day weigh sheet.</p>}
    {totals.size>0&&withQuantities.length<included.length&&<p className="inline-info">Totals cover the batches with recorded quantities.</p>}
  </Section>;
}

function AmountEditor({c,batch,kind}:{c:Context;batch:Row;kind:'plannedAmounts'|'actualAmounts'}){
  const blank={material:'',value:'',unit:'kg',lotId:''};
  const [rows,setRows]=useState<Amount[]>(()=>batch[kind]?.length?batch[kind]:[{...blank}]);
  const [reason,setReason]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [calculation,setCalculation]=useState(batch.mixCalculationId||'');
  const [edited,setEdited]=useState(false);
  const mixes=(c.data.calculations as Row[]).filter(row=>row.tool==='mix'&&row.result.correctedAddedWaterKg!=null);
  function change(index:number,data:Partial<Amount>){setEdited(true);setRows(rows.map((row,i)=>index===i?{...row,...data}:row));}
  function loadMix(id:string){
    setCalculation(id);
    const mix=mixes.find(row=>row.id===id);
    if(!mix)return;
    const rows:Amount[]=mix.result.lines.map((line:{name:string;weighKgPerBatch:number})=>({material:line.name,value:line.weighKgPerBatch,unit:'kg',lotId:''}));
    if(mix.result.correctedAddedWaterKg>0){
      rows.push({material:'Added water',value:mix.result.correctedAddedWaterKg/mix.result.batches,unit:'kg',lotId:''});
    }
    setEdited(false);
    setRows(rows);
  }
  return <form className="section-body" onSubmit={async event=>{
    event.preventDefault();setBusy(true);setError('');
    try{await c.save('batches',{[kind]:rows,...(kind==='plannedAmounts'?{mixCalculationId:calculation}: {})},batch,reason);c.setModal(null);}catch(error){setError((error as Error).message);}finally{setBusy(false);}
  }}>
  {kind==='plannedAmounts'&&mixes.length>0&&<label><span>Copy quantities per batch from a saved mix calculation</span>
    <select value={calculation} onChange={event=>loadMix(event.target.value)}><option value="">Manual quantities</option>{mixes.map(mix=><option key={mix.id} value={mix.id}>{mix.name}</option>)}</select>
    {calculation&&<small>{edited?'Quantities edited after copying.':'Check material lots and moisture before weighing.'}</small>}
  </label>}
  <div className="table-wrap"><table><thead><tr>{['Material','Quantity','Unit','Lot',''].map(column=><th key={column}>{column}</th>)}</tr></thead><tbody>
  {rows.map((row,index)=><tr key={index}>
    <td><input aria-label={'Material '+(index+1)} required value={row.material} onChange={event=>change(index,{material:event.target.value})}/></td>
    <td><input aria-label={'Quantity '+(index+1)} required min="0" type="number" step="any" value={row.value} onChange={event=>change(index,{value:event.target.value})}/></td>
    <td><select aria-label={'Unit '+(index+1)} value={row.unit} onChange={event=>change(index,{unit:event.target.value})}>{['kg','g','L','mL'].map(unit=><option key={unit}>{unit}</option>)}</select></td>
    <td><select aria-label={'Material lot '+(index+1)} value={row.lotId||''} onChange={event=>change(index,{lotId:event.target.value})}><option value="">Optional</option>{(c.data.lots as Row[]).map(lot=><option key={lot.id} value={lot.id}>{lot.code}</option>)}</select></td>
    <td><button type="button" className="icon-btn" aria-label={'Remove material '+(index+1)} onClick={()=>setRows(rows.filter((_,i)=>i!==index))}><X size={16}/></button></td>
  </tr>)}</tbody></table></div>
  <div className="section-body"><button type="button" className="button secondary" onClick={()=>setRows([...rows,{...blank}])}><Plus size={16}/> Add material</button></div>
  <label><span>Change note (optional)</span><input value={reason} onChange={event=>setReason(event.target.value)}/></label>
  {error&&<p className="form-error" role="alert">{error}</p>}<div className="dialog-footer"><button className="button primary" disabled={busy}>{busy?'Saving…':'Save quantities'}</button></div></form>;
}

export function openBatchAmounts(c:Context,batch:Row,kind:'plannedAmounts'|'actualAmounts'){
  c.setModal({title:kind==='plannedAmounts'?'Plan material quantities':'Record weighed quantities',body:<AmountEditor c={c} batch={batch} kind={kind}/>});
}

export function StrengthTarget({c,batch}:{c:Context;batch:Row}){
  const predictions=(c.data.predictions as Row[]).filter(row=>row.designId===batch.designId&&row.designRevision===batch.designRevision&&row.name.trim().toLowerCase()==='compressive strength'&&row.unit==='MPa');
  return <div><b>Compressive strength target</b><p>{batch.targetStrength==null||batch.targetStrength===''?'Target pending':short(batch.targetStrength)+' MPa at '+batch.targetStrengthAge+' days'}</p>
    {batch.targetStrengthBasis&&<small>{batch.targetStrengthBasis}</small>}
    {predictions.map(row=>{
      const model=find(c,'analyses',row.analysisId);
      const revision=model?.revision===row.analysisRevision?model:model?.history?.find((item:Row)=>item.revision===row.analysisRevision);
      return <p key={row.id}><strong>Model prediction</strong> · {short(row.value)} MPa{revision?.config?.age!=null?' at '+revision.config.age+' days':''}. Prediction interval {short(row.lower)} to {short(row.upper)} MPa.</p>;
    })}
  </div>;
}

export function BatchDetails({c,batch,onEdit,onAddSpecimen}:{c:Context;batch:Row;onEdit:()=>void;onAddSpecimen:()=>void}){
  const planned:Amount[]=batch.plannedAmounts||[];
  const actual:Amount[]=batch.actualAmounts||[];
  const keys=[...new Set([...planned,...actual].map(item=>item.material+' / '+(item.lotId||'')))];
  const read=(amounts:Amount[],key:string)=>amounts.filter(item=>item.material+' / '+(item.lotId||'')===key).map(item=>short(Number(item.value))+' '+item.unit).join(' + ')||'—';
  const specimens=c.data.specimens.filter((row:Row)=>row.batchId===batch.id);
  const tests=c.data.tests.filter((row:Row)=>row.batchId===batch.id);
  const amounts=(type:'actualAmounts'|'plannedAmounts')=>openBatchAmounts(c,batch,type);
  return <><TextLink onClick={()=>c.navigate('casting',batch.sessionId)}>Casting day</TextLink>
    <Head title={batch.label} subtitle="Preparation, measured quantities and linked specimens."><HistoryButton c={c} kind="batches" row={batch}/>{c.editable&&secondary('Edit batch',onEdit)}{c.editable&&addButton('Register specimen',onAddSpecimen)}</Head>
    <Section title="Batch execution" action={<Chip>{batch.status||'Planned'}</Chip>}><div className="section-body detail-fields">
      <StrengthTarget c={c} batch={batch}/>
      <div><b>Actual casting date</b><p>{formatDate(batch.actualDate)}</p></div><div><b>Yield</b><p>{batch.yieldLitres?batch.yieldLitres+' L':'—'}</p></div>
      <div><b>Activator preparation</b><p>{batch.activatorPreparation||'—'}</p></div><div><b>Mixing sequence</b><p>{batch.mixing||'—'} {batch.duration?batch.duration+' min':''}</p></div>
      <div><b>Workability</b><p>{batch.workability||'—'}</p></div><div><b>Deviation</b><p>{batch.deviation||batch.notes||'—'}</p></div>
    </div></Section>
    <Section title="Mixture quantities" action={c.editable&&<div className="inline-actions">{secondary('Plan quantities',()=>amounts('plannedAmounts'))}{secondary('Record actual',()=>amounts('actualAmounts'))}</div>}>
      {keys.length>0?<Table columns={['Material','Lot','Planned','Actual']} rows={keys.map((key,index)=>({id:key,revision:1,index}))} render={row=>{
        const material=[...planned,...actual].find(item=>item.material+' / '+(item.lotId||'')===row.id);
        return [material?.material,find(c,'lots',material?.lotId||'')?.code||'—',read(planned,row.id),read(actual,row.id)];
      }}/>:<div className="section-body detail-fields"><div><b>Planned notes</b><p>{batch.planned||'—'}</p></div><div><b>Actual notes</b><p>{batch.actual||'—'}</p></div></div>}
      {batch.mixCalculationId&&<div className="section-body"><TextLink onClick={()=>c.navigate('mix',batch.mixCalculationId)}>Open source mix calculation</TextLink></div>}
    </Section>
    <ResearchChain c={c} batch={batch}/>
    <Section title="Specimens">{specimens.length?<Table columns={['Specimen','Geometry','Status']} rows={specimens} render={row=>[row.label,row.geometry||'—',<Chip key="s">{row.status||'Planned'}</Chip>]} onClick={row=>c.navigate('specimens',row.id)}/>:<Empty title="No specimens registered" text="Register a specimen after confirming its batch and geometry."/>}</Section>
    {tests.length>0&&<Section title="Batch and specimen tests"><Table columns={['Test','Specimen','Result','Status']} rows={tests} render={row=>[row.name,find(c,'specimens',row.specimenId)?.label||'Batch result',row.value==null?'—':short(row.value)+' '+row.unit,row.status]} onClick={row=>c.navigate('specimens','test-'+row.id)}/></Section>}
  </>;
}
