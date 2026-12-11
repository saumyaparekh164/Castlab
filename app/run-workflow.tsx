'use client';

import { useState } from 'react';
import { ArrowDownToLine, FileText, Search } from 'lucide-react';
import { addButton, Comments, field, find, Head, launch, RecordActions, secondary, select, Table, type Context } from './screens';
import { Chip, Empty, Section, TextLink, formatDate, options, post, short, type Row } from './ui';

export function RunRegister({c,plan}:{c:Context;plan:Row}){
  const [query,setQuery]=useState('');
  const [status,setStatus]=useState('');
  const [order,setOrder]=useState('run');
  const [selection,setSelection]=useState<number[]>([]);
  const rows=(c.data.runs as Row[]).filter(run=>run.planId===plan.id);
  const visible=rows.filter(run=>(!status||run.status===status)&&[run.order,run.standard,run.block,...Object.values(run.factorValues)].join(' ').toLowerCase().includes(query.toLowerCase())).sort((a,b)=>order==='standard'?a.standard-b.standard:order==='block'?a.block.localeCompare(b.block)||a.order-b.order:a.order-b.order);
  const ready=(run:Row)=>!run.batchIds.length&&run.status==='Planned';
  const maySchedule=c.editable&&!plan.result.studyPilot&&!plan.result.splitPlot&&!plan.archived;
  const selected=rows.filter(run=>selection.includes(run.order)&&ready(run));
  function schedule(){
    const block=selected[0]?.block;
    c.setDialog({title:'Schedule selected runs',hint:'All selected runs must belong to the same source block.',fields:[select('sessionId','Casting session',options(c.data.sessions.filter((row:Row)=>!['Complete','Cancelled'].includes(row.status))),true)],submit:'Create planned batches',
      save:async ({sessionId})=>{if(selected.some(run=>run.block!==block))throw new Error('Choose runs from only one block.');const result=await c.api('/doe/'+plan.id+'/schedule',post({data:{sessionId,block,orders:selected.map(run=>run.order)}}));await c.load();c.notify(result.length+' runs scheduled.');c.navigate('casting',sessionId);}});
  }
  return <Section title="Run execution" subtitle={rows.filter(row=>row.status==='Completed').length+' complete · '+rows.length+' total'} action={maySchedule&&selected.length>0&&secondary('Schedule '+selected.length+' selected',schedule)}>
    <div className="filter-bar"><Search size={16}/><input aria-label="Search runs" placeholder="Run, block or factor value…" value={query} onChange={event=>setQuery(event.target.value)}/>
      <select aria-label="Run status" value={status} onChange={event=>setStatus(event.target.value)}><option value="">All statuses</option>{['Planned','Scheduled','In preparation','Cast','Testing','Completed','On hold','Excluded'].map(value=><option key={value}>{value}</option>)}</select>
      <select aria-label="Sort runs" value={order} onChange={event=>setOrder(event.target.value)}><option value="run">Run order</option><option value="standard">Standard order</option><option value="block">Block</option></select>
    </div>
    {visible.length?<Table columns={['Run','Standard','Block','Status','Batches','Specimens','Tests',...(maySchedule?['Select']:[])]} rows={visible} render={row=>[row.order,row.standard,row.block,<Chip key="s">{row.status}</Chip>,row.batchIds.length,row.specimenIds.length,row.testIds.length,...(maySchedule?[<input key="p" type="checkbox" aria-label={'Select run '+row.order} checked={selection.includes(row.order)} disabled={!ready(row)} onClick={event=>event.stopPropagation()} onChange={event=>setSelection(event.target.checked?[...selection,row.order]:selection.filter(id=>id!==row.order))}/>]:[])]} onClick={row=>c.navigate('doe','run-'+row.id)}/>:<Empty title="No matching runs" text="Change the run or status filter."/>}
  </Section>;
}

export function RunDetails({c,run}:{c:Context;run:Row}){
  const plan=find(c,'doePlans',run.planId);
  const batches=(c.data.batches as Row[]).filter(row=>row.runKey===run.id);
  const tests=(c.data.tests as Row[]).filter(row=>run.testIds.includes(row.id));
  const change=()=>c.setDialog({title:'Update run disposition',fields:[
    select('disposition','Disposition',[{value:'active',label:'Resume'},{value:'On hold',label:'On hold'},{value:'Excluded',label:'Excluded'}],true,run.disposition||'active'),
    field('deviation','Deviation or exclusion details','textarea'),field('reason','Reason for change','textarea',true),
  ],initial:{deviation:run.deviation||''},submit:'Save disposition',save:async ({reason,disposition,deviation})=>{await c.save('runs',{disposition:disposition==='active'?'':disposition,deviation},run,reason);}});
  return <><TextLink onClick={()=>c.navigate('doe',run.planId)}>{plan?.name||'Experimental design'}</TextLink>
    <Head title={'Run '+run.order} subtitle={run.block+' · source standard '+run.standard}>{c.editable&&secondary('Update disposition',change)}</Head>
    <Section title="Original factor settings" action={<Chip>{run.status}</Chip>}><div className="section-body detail-fields">{Object.entries(run.factorValues).map(([name,value])=><div key={name}><b>{name}</b><p>{String(value)} {plan?.inputs?.factors?.find((factor:{name:string;unit:string})=>factor.name===name)?.unit||''}</p></div>)}</div>
    {run.deviation&&<p className="inline-info">{run.deviation}</p>}</Section>
    <Section title="Casting batches">{batches.length?<Table columns={['Batch','Casting day','Actual casting','Status']} rows={batches} render={row=>[row.label,find(c,'sessions',row.sessionId)?.name||'—',formatDate(row.actualDate),row.status||'Planned']} onClick={row=>c.navigate('casting','batch-'+row.id)}/>:<Empty title="No batch assigned" text="Schedule this run from the saved experimental design."/>}</Section>
    <Section title="Tests from this run">{tests.length?<Table columns={['Test','Specimen','Reading','Status']} rows={tests} render={row=>[row.name,find(c,'specimens',row.specimenId)?.label||'Batch result',row.value==null?'—':short(row.value)+' '+row.unit,row.status]} onClick={row=>c.navigate('specimens','test-'+row.id)}/>:<Empty title="No tests yet" text="Tests appear after registration against this run’s batches or specimens."/>}</Section></>;
}

export function DesignActions({c,plan}:{c:Context;plan:Row}){
  function manage(action:string,label:string){
    c.setDialog({title:label,fields:[...(['duplicate','rename'].includes(action)?[field('name','Design name','text',true,action==='duplicate'?plan.name+' copy':plan.name)]:[]),field('reason','Change note (optional)','textarea')],submit:label,
      save:async ({name,reason})=>{const result=await c.api('/doe/'+plan.id+'/manage',post({expected:plan.revision,reason,data:{action,name}}));await c.load();c.navigate('doe',result.id);c.notify('Design library updated.');}});
  }
  return c.editable?<div className="inline-actions">{secondary('Rename',()=>manage('rename','Rename design'))}{secondary('Duplicate',()=>manage('duplicate','Duplicate design'))}{secondary(plan.archived?'Restore':'Archive',()=>manage(plan.archived?'restore':'archive',plan.archived?'Restore design':'Archive design'))}</div>:null;
}

export function ResearchReports(c:Context){
  const create=()=>c.setDialog({title:'Create research report',hint:'Select a saved dataset and its analyses.',fields:[field('name','Report title','text',true),
    select('datasetId','Dataset',options(c.data.datasets),true),
    {...field('analysisIds','Saved analyses','multi'),options:options(c.data.analyses)},field('interpretation','Research interpretation','textarea')],
    submit:'Save report',save:async values=>{await c.api('/reports',post({data:values}));await c.load();c.notify('Research report saved.');}});
  const rows=(c.data.reports as Row[])||[];
  const download=(row:Row)=>c.download('/exports?format=zip&report='+row.id,'castlab-report.zip');
  const report=rows.find(row=>row.id===c.id);
  if(report){
    const edit=()=>launch(c,'reports','Revise interpretation',[field('name','Report title','text',true),field('interpretation','Research interpretation','textarea')],report);
    return <><TextLink onClick={()=>c.navigate('publish')}>Publication exports</TextLink>
      <Head title={report.name} subtitle={'Revision '+report.revision+' · '+report.actor}>
        {c.editable&&secondary('Revise interpretation',edit)}
        {secondary('Download report package',()=>download(report))}
      </Head>
      <Section title="Interpretation"><div className="section-body"><p>{report.interpretation||'Interpretation pending.'}</p></div></Section>
      <Section title="Pinned research records"><div className="section-body">
        <TextLink onClick={()=>c.navigate('analysis',report.datasetId)}>{(find(c,'datasets',report.datasetId)?.name||'Dataset')+' · revision '+report.datasetRevision}</TextLink>
        {report.analysisRefs.map((item:Row)=><p key={item.id}><TextLink onClick={()=>c.navigate('analysis',item.id)}>{(find(c,'analyses',item.id)?.name||item.id)+' · revision '+item.revision}</TextLink></p>)}
      </div></Section>
      <Section title="Comments and history"><div className="section-body"><RecordActions c={c} kind="reports" row={report}/><Comments c={c} kind="reports" row={report}/></div></Section>
    </>;
  }
  return <Section title="Research reports" action={c.editable&&addButton('Create report',create)}>{rows.length?<Table columns={['Report','Dataset','Analyses','Export']} rows={rows} render={row=>[
    <span key="title"><FileText size={15}/> {row.name}</span>,find(c,'datasets',row.datasetId)?.name||'—',row.analysisRefs.length,
    <button key="download" className="button secondary" onClick={event=>{event.stopPropagation();download(row);}}><ArrowDownToLine size={15}/> Package</button>,
  ]} onClick={row=>c.navigate('publish',row.id)}/>:<Empty title="No research reports" text="Link saved datasets and analyses to a report."/>}</Section>;
}
