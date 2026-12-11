'use client';

import { useEffect, useState } from 'react';
import { addButton, find, Head, secondary, Table, type Context } from './screens';
import { Empty, Section, options, short, type Row } from './ui';
import { ResponsePlot } from './response-plot';

type Column={id:string;name:string;unit:string;type:string};
type SourceRun={
  order:number; standard:number; block:string; sourceStatus:string; eligible:boolean;
  factorValues:Record<string,string>; sourceResponses:Record<string,string>;
};
type SourceProject={method:string;factors:Column[];responses:Column[];runs:SourceRun[]};

function numeric(value:string|undefined){
  const token=value?.trim()||'';
  return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(token)&&Number.isFinite(Number(token))&&Math.abs(Number(token))<=1e250?Number(token):null;
}

function SourcePlots({c,source}:{c:Context;source:Row}){
  const [project,setProject]=useState<SourceProject>();
  const [error,setError]=useState('');
  const [response,setResponse]=useState('');
  const [factor,setFactor]=useState('');
  useEffect(()=>{
    let active=true;
    c.api('/doe-results/'+source.id).then(result=>{if(active)setProject(result);}).catch(error=>{if(active)setError(error.message);});
    return ()=>{active=false;};
  },[source.id,c.api]);
  const label=(column:Column)=>column.name+(column.unit?' ('+column.unit+')':'');
  const chosen=project?.responses.find(item=>item.id===response)||project?.responses.find(item=>project.runs.some(run=>numeric(run.sourceResponses[item.id])!==null))||project?.responses[0];
  const xColumn=project?.factors.find(item=>item.id===factor);
  const points=project&&chosen?project.runs.flatMap(run=>{
    const x=xColumn?numeric(run.factorValues[xColumn.id]):run.order;
    const y=numeric(run.sourceResponses[chosen.id]);
    return run.eligible&&x!==null&&y!==null?[{id:String(run.order),x,y,label:'Run '+run.order+' · '+run.block+' · '+short(y)}]:[];
  }):[];
  return <Section title={source.name} subtitle={project?.method} action={secondary('Download original',()=>c.download('/files/'+source.id,source.name))}>
    {source.target&&<p className="inline-info">Casting plan · {find(c,'doePlans',source.target)?.name}</p>}
    {error?<p role="alert" className="inline-info">{error}</p>:!project?<p className="inline-info">Reading source results…</p>:<>
      {chosen?<><div className="section-body form-grid">
        <label><span>Response</span><select value={chosen.id} onChange={event=>setResponse(event.target.value)}>{project.responses.map(item=><option key={item.id} value={item.id}>{label(item)}</option>)}</select></label>
        <label><span>Horizontal axis</span><select value={factor} onChange={event=>setFactor(event.target.value)}><option value="">Run order</option>{project.factors.filter(item=>['Numeric','Mixture'].includes(item.type)).map(item=><option key={item.id} value={item.id}>{label(item)}</option>)}</select></label>
      </div><p className="inline-info">{points.length} of {project.runs.length} source runs plotted. Only normal runs with complete numeric values for the selected axes are plotted. Source responses stay in this file.</p>
      <ResponsePlot title={chosen.name+' by '+(xColumn?.name||'run order')} xLabel={xColumn?label(xColumn):'Run order'} yLabel={label(chosen)} points={points}/></>:<p className="inline-info">The source file has no response columns.</p>}
      <Table columns={['Run','Standard','Block',...project.factors.map(label),...(chosen?[label(chosen)]:[]),'Source status']}
        rows={project.runs.map(run=>({...run,id:String(run.order),revision:1}))}
        render={run=>[run.order,run.standard,run.block,...project.factors.map(item=>run.factorValues[item.id]||'—'),...(chosen?[run.sourceResponses[chosen.id]||'—']:[]),run.sourceStatus]}/>
    </>}
  </Section>;
}

export function DoeResults(c:Context){
  const planId=c.id.startsWith('plan-')?c.id.slice(5):'';
  const plan=find(c,'doePlans',planId);
  const [file,setFile]=useState<File>();
  const [target,setTarget]=useState(plan?.id||'');
  const [uploading,setUploading]=useState(false);
  const [error,setError]=useState('');
  const sources=(c.data.files as Row[]).filter(row=>row.purpose==='doe-results'&&(!plan||row.target===plan.id));
  const selected=sources.find(row=>row.id===c.id)||sources.at(-1);
  async function upload(){
    if(!file)return;
    setUploading(true);setError('');
    try{
      const body=new FormData();
      body.append('file',file);body.append('purpose','doe-results');body.append('target',target);
      const saved=await c.api('/files',{method:'POST',body});
      await c.load();
      setFile(undefined);
      c.navigate('doe-results',saved.id);
      c.notify('Design-Expert results saved.');
    }catch(error){setError((error as Error).message);}finally{setUploading(false);}
  }
  return <><Head title="Design-Expert results" subtitle="Open a processed project to plot response values by run or numeric factor.">
    {plan&&secondary('Open casting plan',()=>c.navigate('doe',plan.id))}
  </Head>
    {c.editable&&<Section title="Upload processed project"><form className="section-body form-grid" onSubmit={event=>{event.preventDefault();upload();}}>
      <label><span>Design-Expert file (.dpdx or .dxpx)</span><input type="file" accept=".dpdx,.dxpx" disabled={uploading} onChange={event=>setFile(event.target.files?.[0])}/>{file&&<small>{file.name}</small>}</label>
      <label><span>Related casting plan (optional)</span><select value={target} disabled={uploading} onChange={event=>setTarget(event.target.value)}><option value="">Choose a plan</option>{options(c.data.doePlans).map(item=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      <div><button className="button primary" disabled={uploading||!file}>{uploading?'Uploading…':'Upload results'}</button></div>
      {error&&<p role="alert" className="form-error">{error}</p>}
    </form></Section>}
    {selected?<><Section title="Saved results" action={plan&&addButton('Show all results',()=>c.navigate('doe-results'))}><div className="section-body"><label><span>Source file</span><select value={selected.id} onChange={event=>c.navigate('doe-results',event.target.value)}>{sources.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label></div></Section><SourcePlots key={selected.id} c={c} source={selected}/></>:<Empty title="No processed projects uploaded" text="Upload a Design-Expert project with response values to view its results."/>}
  </>;
}
