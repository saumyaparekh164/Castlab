'use client';

import { useState } from 'react';
import { ArrowDownToLine, FileUp, FlaskConical } from 'lucide-react';
import { waitJob } from './designs';
import { field, Head, Table, type Context } from './screens';
import { Section, post, type Row } from './ui';

type Factor = {id:string;name:string;unit:string;type:string};
type NativeRun = {
  order:number;standard:number;block:string;eligible:boolean;sourceStatus:string;
  factorValues:Record<string,string>;sourceResponses:Record<string,string>;missingFactors:string[];
};
type NativePreview = {
  method:string;studyType:string;studySubType:string;factors:Factor[];responses:Factor[];
  runs:NativeRun[];nativeName:string;
};

export function NativeImport(c:Context){
  const [file,setFile]=useState<File>();
  const [preview,setPreview]=useState<NativePreview>();
  const [upload,setUpload]=useState<{id:string;job:string}>();
  const [included,setIncluded]=useState<number[]>([]);
  const [controls,setControls]=useState<number[]>([]);
  const [units,setUnits]=useState<Record<string,string>>({});
  const [name,setName]=useState('');
  const [specimens,setSpecimens]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');

  async function readFile(){
    if(!file)return;
    setBusy(true);setError('');
    try{
      const form=new FormData();
      form.append('file',file);
      form.append('purpose','import');
      const original=await c.api('/files',{method:'POST',body:form});
      const job=await c.api('/imports/'+original.id,{method:'POST'});
      const result:NativePreview=await waitJob(c,job.id);
      setUpload({id:original.id,job:job.id});setPreview(result);
      setIncluded(result.runs.filter(run=>run.eligible).map(run=>run.order));setControls([]);
      setName(result.nativeName||file.name.replace(/\.[^.]+$/,''));
    }catch(error){setError((error as Error).message);}finally{setBusy(false);}
  }

  async function save(){
    if(!upload)return;
    setBusy(true);setError('');
    try{
      const result=await c.api('/imports/'+upload.id+'/commit',post({data:{job:upload.job,name,included,controls,units,specimens:Number(specimens)}}));
      await c.load();c.navigate('doe',result.id);c.notify('Design-Expert project saved as a DOE plan.');
    }catch(error){setError((error as Error).message);}finally{setBusy(false);}
  }

  function selectRun(order:number,checked:boolean){
    setIncluded(checked?[...included,order]:included.filter(value=>value!==order));
    if(!checked)setControls(controls.filter(value=>value!==order));
  }

  const missing=preview?.factors.filter(factor=>!factor.unit)||[];
  const referenceReadings=preview?.runs.reduce((sum,run)=>sum+Object.values(run.sourceResponses).filter(value=>value&&!['missing','*','n/a'].includes(value.toLowerCase())).length,0)||0;
  return <>
    <Head title="Import Design-Expert project" subtitle="Preview your native run matrix and save a casting plan."/>
    {!preview?<Section title="Native project"><form className="section-body" onSubmit={event=>{event.preventDefault();readFile();}}>
      <label className="dropzone"><FileUp size={24}/><b>{file?.name||'Choose a Design-Expert file'}</b><span>.dxpx project file · up to 8 MB</span><input type="file" accept=".dxpx,.dpdx" disabled={busy} onChange={event=>{setFile(event.target.files?.[0]);setError('');}}/></label>
      <div className="dialog-footer"><button className="button primary" disabled={!file||busy}>{busy?'Reading native project…':'Preview runs'}</button></div>
    </form></Section>:<>
      <Section title={file?.name||'Design-Expert project'} subtitle={[preview.studyType,preview.method,preview.studySubType].filter(Boolean).join(' · ')} action={<button className="button secondary" onClick={()=>{setPreview(undefined);setFile(undefined);setUnits({});setError('');}}>Choose another file</button>}>
        <div className="section-body"><form className="form-grid science-fields" id="native-doe-save" onSubmit={event=>{event.preventDefault();save();}}>
          <label><span>DOE plan name</span><input required value={name} onChange={event=>setName(event.target.value)}/></label>
          <label><span>Planned specimens per run</span><input required type="number" min="1" max="200" step="1" value={specimens} onChange={event=>setSpecimens(event.target.value)}/></label>
          {missing.map(factor=><label key={factor.id}><span>{factor.name} unit</span><input required placeholder="Enter unit or unitless" value={units[factor.id]||''} onChange={event=>setUnits({...units,[factor.id]:event.target.value})}/></label>)}
        </form>
        <p>{preview.runs.length} source runs · {preview.factors.length} {preview.factors.length===1?'factor':'factors'} · {referenceReadings} source readings retained as references.</p>
        {preview.studySubType.toLowerCase().includes('split')&&<p className="warning-note">This is a split-plot project. They need a separate laboratory mapping before scheduling.</p>}
        </div>
      </Section>
      <Section title="Choose runs" subtitle={included.length+' selected · '+controls.length+' marked as controls'}>
        <Table columns={['Include','Run','Standard','Block',...preview.factors.map(factor=>factor.name+(factor.unit?' · '+factor.unit:'')),'Control','Source status']} rows={preview.runs.map(run=>({...run,id:String(run.order),revision:1}))}
          render={row=>[
            <input key="include" type="checkbox" aria-label={'Include run '+row.order} checked={included.includes(row.order)} disabled={!row.eligible} onChange={event=>selectRun(row.order,event.target.checked)}/>,
            row.order,row.standard,row.block,...preview.factors.map(factor=>row.factorValues[factor.id]||'—'),
            <input key="control" type="checkbox" aria-label={'Mark run '+row.order+' as control'} disabled={!included.includes(row.order)} checked={controls.includes(row.order)} onChange={event=>setControls(event.target.checked?[...controls,row.order]:controls.filter(value=>value!==row.order))}/>,
            row.missingFactors.length?'Incomplete factors':row.sourceStatus,
          ]}/>
      </Section>
      <div className="tool-submit"><button className="button primary" type="submit" form="native-doe-save" disabled={busy||!included.length}>{busy?'Saving…':'Save DOE plan'}</button></div>
    </>}
    {error&&<p className="form-error" role="alert">{error}</p>}
  </>;
}

export function PilotStudy(c:Context){
  const start=()=>c.setDialog({
    title:'Draft a chitosan dose pilot',
    hint:'Adjust the proposed levels after checking dispersion and setting in your actual binder and activator.',
    fields:[
      field('name','Study name','text',true,'Zero-clinker chitosan concrete pilot'),
      field('doses','Dry chitosan percentages, including 0','text',true,'0, 0.10, 0.30, 0.50'),
      field('blocks','Independent casting days','number',true,3),field('seed','Randomisation seed','number',true,42),
      field('strengthSpecimens','28-day compression specimens per batch','number',true,3),
      field('healingSpecimens','Crack specimens per batch','number',true,3),
      field('flowSpecimens','Additional water-flow specimens per batch','number',true,0),
    ],
    submit:'Create pilot draft',
    save:async values=>{
      const {name,doses,...quantities}=values;
      const result=await c.api('/doe/chitosan-pilot',post({data:{name,doses,...Object.fromEntries(Object.entries(quantities).map(([key,value])=>[key,Number(value)]))}}));
      await c.load();c.navigate('doe',result.id);c.notify('Chitosan pilot saved.');
    },
  });
  return <Section title="Zero-clinker chitosan study" subtitle="Start with a controlled dose pilot before varying the binder blend or adding a second biochemical component."
    action={c.editable&&<button className="button primary" onClick={start}><FlaskConical size={17}/> Draft chitosan pilot</button>}>
    <details className="study-details">
      <summary>Research rationale, measurements and sources</summary>
      <div className="study-brief">
        <div><h3>Define the comparison</h3><p>Compare zero chitosan with low dose groups in the same clinker-free alkali-activated concrete. Use 0, 0.10, 0.30 and 0.50% of dry precursor as editable screening levels. The low-dose range has precedent in alkali-activated coal gangue sealing material. Crack resistance in that setting answers a different question from post-cracking recovery in your concrete.</p><a href="https://pubs.acs.org/acsodf/article/11/46/72672/5469067/High-Temperature-Resistant-Sealing-Materials-from" target="_blank" rel="noreferrer">Chitosan in alkali-activated coal gangue</a></div>
        <div><h3>Check compatibility first</h3><p>Record chitosan grade, molecular weight, deacetylation, moisture and dispersion route. Check clumping, slump and setting against the zero-dose mix in your actual activator. Chitosan protonation and aqueous solubility depend on pH and formulation. Hold effective water, precursor blend, activator dose and silicate modulus fixed. If the addition uses a carrier, account for carrier water and chemistry and match the zero-dose carrier.</p><a href="https://www.sciencedirect.com/science/article/pii/S0144861706000075" target="_blank" rel="noreferrer">Chitosan protonation study</a> <a href="https://link.springer.com/article/10.1617/s11527-019-1396-z" target="_blank" rel="noreferrer">RILEM alkali-activated concrete round robin</a></div>
        <div><h3>Replicate across casting days</h3><p>Mix each dose independently within each day and randomise the mixing order. Three days with four doses give 12 batches. Three compression specimens plus three crack specimens per batch give 72 specimens before spares and any separate transport testing. Treat specimens within a batch and repeated crack observations as subsamples. Use the pilot to estimate batch variability and plan the confirmation study.</p><a href="https://www.itl.nist.gov/div898/handbook/pri/section3/pri332.htm" target="_blank" rel="noreferrer">NIST randomised block design</a></div>
        <div><h3>Separate closure, sealing and strength</h3><p>Set one cracking age, one measured initial-width window, one healing environment and a primary follow-up interval before casting. Record baseline, 7-, 14- and 28-day healed widths at matching points. Compute closure as 100 × (initial width − later width) / initial width. Follow comparable water flow on cracked specimens if the method permits, using separate matched specimens otherwise. Calculate flow recovery from initial and later flow at a matched head and temperature. Keep negative changes. If baseline flow is below the quantification limit, report the observed flow and detection limit instead of a percentage. Use uncracked companion specimens for 28-day compressive strength. Mechanical recovery requires a separate matched reloading design.</p><a href="https://www.mdpi.com/1996-1944/14/8/2024" target="_blank" rel="noreferrer">Interlaboratory self-healing methods</a> <a href="https://ascelibrary.org/doi/10.1061/%28ASCE%29MT.1943-5533.0003626" target="_blank" rel="noreferrer">Crack healing in NaOH-activated slag</a></div>
        <div><h3>Decide what warrants confirmation</h3><p>Compare dose effects within casting-day blocks. Set a minimum closure or transport improvement and a strength and workability acceptance margin before viewing the results. Carry the best feasible candidate and a same-matrix control into new independent batches. Vary precursor proportions in a constrained mixture study only after compatibility is established. Track activator, curing energy and chitosan burdens before drawing a carbon conclusion.</p><a href="https://www.itl.nist.gov/div898/handbook/pri/section5/pri54.htm" target="_blank" rel="noreferrer">NIST mixture experiments</a> <a href="https://www.sciencedirect.com/science/article/pii/S0950061822026873" target="_blank" rel="noreferrer">Alkali-activated concrete life-cycle study</a></div>
      </div>
    </details>
  </Section>;
}

export function NativeRunMatrix({plan}:{plan:Row}){
  const result=plan.result;
  const factors=result.factors as Factor[];
  const responses=result.responses as Factor[];
  const rows=result.runs.map((run:Row)=>({...run,id:String(run.order),revision:1}));
  return <>
    <Section title="Run matrix" subtitle={result.batchCount+' independent batches · '+result.specimenCount+' planned specimens'}>
      <Table columns={['Run','Standard','Block',...factors.map(factor=>factor.name+' · '+factor.unit),'Comparison','Specimens']} rows={rows}
        render={row=>[row.order,row.standard,row.block,...factors.map(factor=>row.factorValues[factor.name]),row.control?'Control':'Treatment',row.plannedSpecimens]}/>
    </Section>
    {responses.length>0&&<Section title={plan.sourceFile?'Source responses':'Planned responses'}>
      <div className="section-body"><p>{responses.map(response=>response.name+(response.unit?' ('+response.unit+')':'')).join(' · ')}</p>
      {plan.sourceFile&&<details className="method-details"><summary>Show reference values from the original project</summary>
        <Table columns={['Run',...responses.map(response=>response.name+(response.unit?' · '+response.unit:''))]} rows={rows}
          render={row=>[row.order,...responses.map(response=>{const value=row.sourceResponses?.[response.id];return value&&value.toLowerCase()!=='missing'?value:'—';})]}/>
      </details>}</div>
    </Section>}
  </>;
}

export function NativeDownload({c,plan}:{c:Context;plan:Row}){
  const filename=plan.sourceFile?(c.data.files.find((file:Row)=>file.id===plan.sourceFile)?.name||'design-expert.dxpx'):'chitosan-pilot.dxpx';
  return <button className="button secondary" onClick={()=>c.download('/doe/'+plan.id+'/native',filename)}><ArrowDownToLine size={16}/>{plan.sourceFile?'Download original':'Download .dxpx'}</button>;
}
