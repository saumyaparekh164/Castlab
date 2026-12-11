'use client';
import { useState } from 'react';
import { ArrowDownToLine, Calculator, FileUp, Plus, Trash2 } from 'lucide-react';
import { addButton, Comments, field, find, Head, RecordActions, secondary, select, Table, type Context } from './screens';
import { Chip, Empty, Section, options, post, short, TextLink, type Row } from './ui';
import { NativeDownload, NativeImport, NativeRunMatrix, PilotStudy } from './chitosan-study';
import { DesignActions, RunDetails, RunRegister } from './run-workflow';

type Column={key:string;label:string;type?:string;choices?:string[];default?:string;hint?:string};
const text=(key:string,label:string,hint?:string):Column=>({key,label,hint});
const numeric=(key:string,label:string,value?:string):Column=>({key,label,type:'number',default:value});
const choose=(key:string,label:string,choices:string[],value?:string):Column=>({key,label,choices,default:value||choices[0]});
const nameField=text('label','Record name');
const mixLines=[text('name','Material'),choose('category','Type',['Binder','Activator','Aggregate','Chitosan','Additive','Other']),numeric('mass','Reference kg'),numeric('density','Density kg/m³'),numeric('moisture','Moisture fraction'),numeric('absorption','Absorption fraction'),numeric('na','Na₂O eq. fraction'),numeric('si','SiO₂ fraction'),numeric('water','Water fraction')];
const toolConfig={
  mix:{title:'Mix calculator',intro:'Scale a formulation by volume or required specimens. Calculate material masses and aggregate moisture adjustments.',fields:[nameField,numeric('reference','Reference volume (m³)','1'),numeric('target','Target volume (m³)','1'),numeric('batches','Laboratory batches','1'),numeric('waste','Wastage (%)','0'),numeric('addedWater','Reference added water (kg)','0')],group:'Materials',columns:mixLines},
  hydroxide:{title:'NaOH solution accounting',intro:'Calculate reagent mass from molarity, final solution volume and documented purity.',fields:[nameField,numeric('molarity','Target molarity (mol/L)'),numeric('litres','Final solution volume (L)'),numeric('purity','Mass purity fraction'),numeric('density','Solution density (kg/L, optional)')],group:'',columns:[]},
  activator:{title:'Activator substitution',intro:'Compare sodium silicate and sodium trisilicate on the basis of the actual product specifications.',fields:[nameField,numeric('mass','Baseline product mass (kg)'),choose('objective','Match',['si','na','water','solids','modulus']),numeric('fixedNa','Fixed Na₂O equivalent (kg)','0'),numeric('fixedSi','Fixed SiO₂ (kg)','0')],group:'Product composition',columns:[numeric('si','SiO₂ fraction'),numeric('na','Na₂O equivalent fraction'),numeric('water','Water fraction'),numeric('solids','Solids fraction')]},
  doe:{title:'Experiment design (DOE)',intro:'Import native Design-Expert projects or build a draft for your chitosan and zero-clinker study.',fields:[nameField,text('objective','Research objective'),choose('method','Design method',['Full factorial','Fractional factorial','CCD','Box–Behnken','Mixture lattice','Mixture–process','D-optimal','Custom matrix']),numeric('maxRuns','Maximum independent batches','100'),numeric('replicates','Independent batches per condition','1'),numeric('specimens','Specimens per batch','3'),numeric('seed','Random seed','42'),text('blocks','Block labels, comma-separated'),numeric('controlRun','Control standard run (optional)'),numeric('minutesPerBatch','Estimated minutes per batch'),numeric('kgPerBatch','Estimated kg per batch')],group:'Factors',columns:[text('name','Factor'),text('unit','Unit or unitless'),choose('role','Factor basis',['Process factor','Blend share']),text('levels','Levels, comma-separated')]},
  sustainability:{title:'Cost & sustainability',intro:'Aggregate documented financial and carbon factors for the same batch volume and boundary.',fields:[nameField,numeric('volume','Batch volume (m³)'),text('currency','Currency','INR'),text('boundary','System boundary','e.g. cradle to gate')],group:'Material, transport, energy and water inventory',columns:[text('name','Inventory item'),numeric('amount','Amount'),text('unit','Basis unit'),numeric('cost','Cost per unit'),numeric('carbon','kg CO₂e per unit'),text('source','Source'),text('region','Region'),text('date','Factor date/version'),text('uncertainty','Uncertainty')]},
  optimise:{title:'Optimisation',intro:'Find the Pareto set from comparable observed outcomes or predictions with documented model support.',fields:[nameField],group:'Objectives',columns:[text('name','Response'),choose('goal','Goal',['max','min']),numeric('weight','Weight','1'),numeric('min','Lower bound'),numeric('max','Upper bound')]},
};
type Tool=keyof typeof toolConfig;
type Values=Record<string,string>;
const defaults=(columns:Column[])=>Object.fromEntries(columns.map(column=>[column.key,column.default||'']));

function ValueInput({column,value,set,id}:{column:Column;value:string;set:(value:string)=>void;id?:string}){
  return column.choices?<select id={id} aria-label={column.label} value={value} onChange={event=>set(event.target.value)}>{column.choices.map(choice=><option key={choice}>{choice}</option>)}</select>:<input id={id} aria-label={column.label} type={column.type||'text'} step={column.type==='number'?'any':undefined} placeholder={column.hint} value={value} onChange={event=>set(event.target.value)}/>;
}
function Grid({columns,rows,onChange,fixed,labels}:{columns:Column[];rows:Values[];onChange:(rows:Values[])=>void;fixed?:boolean;labels?:string[]}){
  return <><div className="table-wrap tool-grid"><table><thead><tr>{labels&&<th scope="col">Product</th>}{columns.map(column=><th scope="col" key={column.key}>{column.label}</th>)}{!fixed&&<th scope="col">Remove</th>}</tr></thead><tbody>{rows.map((row,index)=><tr key={index}>{labels&&<th scope="row">{labels[index]}</th>}{columns.map(column=><td key={column.key}><ValueInput column={column} value={row[column.key]??column.default??''} set={value=>onChange(rows.map((item,i)=>i===index?{...item,[column.key]:value}:item))}/></td>)}{!fixed&&<td><button type="button" className="icon-btn" aria-label={'Remove row '+(index+1)} disabled={rows.length===1} onClick={()=>onChange(rows.filter((_,i)=>i!==index))}><Trash2 size={16}/></button></td>}</tr>)}</tbody></table></div>{!fixed&&<button className="button secondary" type="button" onClick={()=>onChange([...rows,defaults(columns)])}><Plus size={16}/> Add row</button>}</>;
}
const labels:Record<string,string>={targetM3:'Total batch volume (m³)',scaleFactor:'Batch scale factor',batchCount:'Independent batches',estimatedBatchHours:'Estimated batch hours',estimatedMaterialsKg:'Estimated materials (kg)',specimenCount:'Specimens',binderKg:'Dry binder (kg)',activatorKg:'Activator (kg)',activatorBinderMassRatio:'Activator / binder by mass',absoluteVolumeM3:'Estimated absolute volume (m³)',correctedAddedWaterKg:'Corrected added water (kg)',effectiveWaterKg:'Effective water (kg)',candidateMassKg:'Candidate activator (kg)',baselineModulus:'Baseline molar modulus',candidateModulus:'Candidate molar modulus',pureNaOHKg:'Pure NaOH (kg)',reagentKg:'Reagent mass (kg)',solutionKg:'Solution mass (kg)',na2oEquivalentKg:'Na₂O equivalent (kg)',siO2Kg:'SiO₂ (kg)',modulus:'Activator molar modulus',costPerM3:'Cost per m³',kgCo2ePerM3:'kg CO₂e per m³',documentedBatchCost:'Documented batch cost',documentedBatchKgCo2e:'Documented batch kg CO₂e',feasibleCount:'Feasible candidates',excludedCount:'Excluded candidates'};
function jsonDownload(row:Row){
  const url=URL.createObjectURL(new Blob([JSON.stringify(row,null,2)],{type:'application/json'}));
  const anchor=document.createElement('a');anchor.href=url;anchor.download='castlab-calculation.json';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function Output({c,row}:{c:Context;row:Row}){
  const result=row.result;
  const valueList={...result,...result.chemistry};
  const measures=Object.keys(labels).filter(key=>key in valueList);
  const types=[
    {key:'lines',label:'Material or inventory quantities'},
    {key:'balances',label:'Chemical balances'},
    {key:'pareto',label:'Pareto candidates'},
    ...(!result.nativeFormat?[{key:'runs',label:'Randomised run matrix'}]:[]),
  ];
  function generate(){
    const blocks=[...new Set<string>(result.runs.map((run:Row)=>run.block))];
    c.setDialog({title:'Send DOE runs to casting',hint:'Choose a session and the block to schedule. Existing runs will be skipped.',fields:[select('sessionId','Casting session',options(c.data.sessions.filter((item:Row)=>item.status!=='Complete')),true),select('block','Block',blocks.map(label=>({value:label,label})),true,blocks[0])],submit:'Create planned batches',save:async values=>{const created=await c.api('/doe/'+row.id+'/schedule',post({data:values}));await c.load();c.notify(created.length+' planned batches created.');c.navigate('casting',values.sessionId);}});
  }
  const printable=(value:unknown):string=>typeof value==='object'&&value!==null?Object.entries(value).map(([key,item])=>key+': '+short(item)).join(' · '):short(value);
  return <><Section title={row.name} subtitle={result.method} action={result.nativeFormat?<NativeDownload c={c} plan={row}/>:row.tool!=='doe'&&<button className="button secondary" onClick={()=>jsonDownload(row)}><ArrowDownToLine size={16}/> JSON</button>}><div className="section-body">{measures.length>0&&<div className="science-measures">{measures.map(key=><div key={key}><b>{labels[key]}</b><strong>{short(valueList[key])}</strong></div>)}</div>}{result.missingCost?.length>0&&<p>Missing cost factors · {result.missingCost.join(', ')}</p>}{result.missingCarbon?.length>0&&<p>Missing carbon factors · {result.missingCarbon.join(', ')}</p>}{result.warnings?.map((message:string)=><p className="warning-note" key={message}>{message}</p>)}<details className="method-details"><summary>Method, assumptions and inputs</summary><ul>{result.basis?.map((entry:string)=><li key={entry}>{entry}</li>)}</ul><pre>{JSON.stringify(row.inputs,null,2)}</pre></details></div></Section>
    {types.map(({key,label})=>{const rows=result[key];if(!Array.isArray(rows)||!rows.length)return null;const keys=Object.keys(rows[0]);return <Section key={key} title={label}><Table columns={keys.map(key=>({totalKg:'Total kg',weighKgPerBatch:'Weigh kg / batch',kgPerM3:'kg/m³',factorValues:'Factor settings',standard:'Standard order',order:'Randomised order',plannedSpecimens:'Specimens',batchReplicate:'Independent replicate',weightedScore:'Weighted score',values:'Responses',kgCo2e:'kg CO₂e'}[key]||key))} rows={rows.map((item:Row,index:number)=>({...item,id:String(index),revision:1}))} render={item=>keys.map(key=>printable(item[key]))}/></Section>;})}
    {row.tool==='doe'&&<Section title="Post-casting results"><div className="section-body">{secondary('Open processed Design-Expert results',()=>c.navigate('doe-results','plan-'+row.id))}</div></Section>}
    {row.tool==='doe'&&<RunRegister c={c} key={row.id} plan={row}/>}
    {result.nativeFormat&&<NativeRunMatrix plan={row}/>}
    {row.tool==='doe'&&<Section title="Schedule and history"><div className="section-body"><RecordActions c={c} kind="doePlans" row={row}/><Comments c={c} kind="doePlans" row={row}/>{c.editable&&!result.splitPlot&&!row.archived&&addButton('Schedule runs',generate)}</div></Section>}
  </>;
}
function ToolForm({c,kind}:{c:Context;kind:Tool}){
  const config=toolConfig[kind];
  const [form,setForm]=useState<Values>(()=>defaults(config.fields));
  const [rows,setRows]=useState<Values[]>(()=>Array.from({length:['activator','optimise','doe'].includes(kind)?2:1},()=>defaults(config.columns)));
  const [specimens,setSpecimens]=useState<Values[]>([]);
  const [candidates,setCandidates]=useState<Values[]>([{name:'',source:'',values:''},{name:'',source:'',values:''}]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const addColumns=kind==='doe'?(form.method==='Fractional factorial'?[text('generator','Fraction generator (e.g. a b c abc)')]:['Mixture lattice','Mixture–process'].includes(form.method)?[numeric('degree','Lattice degree')]:form.method==='D-optimal'?[numeric('optimalRuns','Selected runs')]:['CCD','Box–Behnken'].includes(form.method)?[numeric('centers','Centre runs')]:[]):[];
  const sampleColumns=[choose('shape','Geometry',['Cube','Cylinder','Beam / rectangular']),numeric('a','Side / diameter (mm)'),numeric('b','Height / width (mm)'),numeric('c','Length (mm)'),numeric('count','Count','1')];
  const input=(column:Column)=><label key={column.key}><span>{column.label}</span><ValueInput column={column} value={form[column.key]??''} set={value=>setForm({...form,[column.key]:value})}/></label>;
  async function submit(){
    setBusy(true);setError('');
    const values:Record<string,any>=Object.fromEntries(Object.entries(form).filter(([,value])=>value!==''));
    if(kind==='mix'){values.lines=rows;values.specimens=specimens;}
    if(kind==='activator'){values.baseline=rows[0];values.candidate=rows[1];}
    if(kind==='doe')values.factors=rows.map(row=>({...row,levels:row.levels.split(',').map(value=>value.trim()).filter(Boolean)}));
    if(kind==='sustainability')values.lines=rows;
    if(kind==='optimise'){
      values.objectives=rows;
      values.candidates=candidates.map(candidate=>({...candidate,values:Object.fromEntries(candidate.values.split(',').map((value,index)=>[rows[index]?.name,value.trim()]).filter(([key])=>key))}));
    }
    try{
      const result=await c.api('/tools/'+kind,post({data:values}));
      await c.load();
      c.navigate(kind==='hydroxide'?'activator':kind,result.id);
      c.notify(kind==='doe'?'Run matrix saved.':'Calculation saved.');
    }catch(err){setError((err as Error).message);}finally{setBusy(false);}
  }
  return <form className="science-form" onSubmit={event=>{event.preventDefault();submit();}}><Section title={kind==='doe'?'Design settings':'Calculation inputs'}><div className="section-body"><div className="form-grid science-fields">{[...config.fields,...addColumns].map(input)}</div></div></Section>
  {kind==='doe'&&<div className="guide-note">Use factorial designs for independent factors, a mixture lattice for blend fractions, or a quadratic design for eligible quantitative factors. Check limits, aliases and the number of independent batches before approving.</div>}
  {!!config.columns.length&&<Section title={config.group}><div className="section-body"><Grid columns={config.columns} rows={rows} onChange={setRows} fixed={kind==='activator'} labels={kind==='activator'?['Baseline product','Candidate product']:undefined}/></div></Section>}
  {kind==='mix'&&<Section title="Specimen demand" subtitle="Optional. Dimensions determine target volume when specimens are listed."><div className="section-body">{specimens.length?<><Grid columns={sampleColumns} rows={specimens} onChange={setSpecimens}/><button type="button" className="text-link" onClick={()=>setSpecimens([])}>Use target volume instead</button></>:<button type="button" className="button secondary" onClick={()=>setSpecimens([defaults(sampleColumns)])}><Plus size={16}/> Add specimen geometry</button>}</div></Section>}
  {kind==='optimise'&&<Section title="Candidates" subtitle="Enter responses in objective order. Include a dataset or model reference and any uncertainty in the source field."><div className="section-body"><Grid columns={[text('name','Candidate'),text('source','Evidence and uncertainty'),text('values','Responses, comma-separated')]} rows={candidates} onChange={setCandidates}/></div></Section>}
  <div className="tool-submit">{error&&<p className="form-error" role="alert">{error}</p>}<button className="button primary" disabled={busy}><Calculator size={18}/>{busy?'Working…':kind==='doe'?'Generate run matrix':'Calculate and save'}</button></div></form>;
}
export function ScienceTools(c:Context & {tool:string}){
  const [activator,setActivator]=useState<Tool>('activator');
  const [showArchived,setShowArchived]=useState(false);
  const kind=(c.tool==='activator'?activator:c.tool) as Tool;
  const config=toolConfig[kind];
  const row=find(c,c.tool==='doe'?'doePlans':'calculations',c.id);
  const history=(c.tool==='doe'?c.data.doePlans.filter((item:Row)=>showArchived||!item.archived):c.data.calculations.filter((record:Row)=>record.tool===kind)).slice().reverse();
  const run=c.tool==='doe'&&c.id.startsWith('run-')?find(c,'runs',c.id.slice(4)):undefined;
  if(run)return <RunDetails c={c} run={run}/>;
  if(c.tool==='doe'&&c.id.startsWith('runs-')){const filter=c.id.slice(5);const rows=(c.data.runs as Row[]).filter(run=>filter==='complete'?run.status==='Completed':['Planned','Scheduled','In preparation'].includes(run.status));return <><TextLink onClick={()=>c.navigate('doe')}>Experiment design</TextLink><Head title={filter==='complete'?'Completed runs':'Planned runs'}/><Section title='Experimental runs'>{rows.length?<Table columns={['Run','Design','Block','Status']} rows={rows} render={run=>[run.order,find(c,'doePlans',run.planId)?.name,run.block,run.status]} onClick={run=>c.navigate('doe','run-'+run.id)}/>:<Empty title='No matching runs' text='Runs will appear here after saving a DOE draft and recording its execution.'/>}</Section></>;}
  if(c.tool==='doe'&&c.id==='import'&&c.editable)return <><TextLink onClick={()=>c.navigate('doe')}>Experiment design</TextLink><NativeImport {...c}/></>;
  return <>{row&&<TextLink onClick={()=>c.navigate(c.tool)}>Back to {config.title.toLowerCase()}</TextLink>}<Head title={config.title} subtitle={config.intro}>{c.tool==='doe'&&!row&&c.editable&&<button className="button secondary" onClick={()=>c.navigate('doe','import')}><FileUp size={16}/> Import Design-Expert</button>}</Head>{c.tool==='activator'&&!row&&<div className="research-tabs" aria-label="Activator tools">{[['activator','Product substitution'],['hydroxide','NaOH quantities']].map(([id,name])=><button key={id} className={kind===id?'selected':''} onClick={()=>setActivator(id as Tool)}>{name}</button>)}</div>}{row?<>{c.tool==='doe'&&<DesignActions c={c} plan={row}/>}<Output row={row} c={c}/></>:<>{kind==='doe'&&<PilotStudy {...c}/>} {c.editable&&(kind==='doe'?<details className="study-details other-doe"><summary>Other experiment designs</summary><ToolForm key={kind} kind={kind} c={c}/></details>:<ToolForm key={kind} kind={kind} c={c}/>) }<Section title={c.tool==='doe'?'Saved experimental designs':'Saved calculations'} action={c.tool==='doe'&&<label className='inline-actions'><input type='checkbox' checked={showArchived} onChange={event=>setShowArchived(event.target.checked)}/> Include archived</label>}>{history.length?<Table columns={c.tool==='doe'?['Name','Method','Source','Runs','Factors / responses','Blocks','Execution','Status']:['Name','Method','Prepared by']} rows={history} render={item=>c.tool==='doe'?[item.name,item.result.method,item.sourceFile?'Design-Expert':'CastLab',item.result.runs?.length||0,(item.inputs?.factors?.length||0)+' / '+(item.result.responses?.length||0),new Set(item.result.runs?.map((run:Row)=>run.block)).size,(c.data.runs as Row[]).filter(run=>run.planId===item.id&&run.status==='Completed').length+' complete',<Chip key='r'>{item.archived?'Archived':'Active'}</Chip>]:[item.name,item.result.method,item.actor,'—']} onClick={item=>c.navigate(c.tool,item.id)}/>:<Empty title="No saved work" text="Results appear here after the project team runs a calculation."/>}</Section></>}</>;
}
