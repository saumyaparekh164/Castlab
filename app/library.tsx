'use client';
import { useEffect, useState } from 'react';
import { ArrowDownToLine, FileText, ScanLine, Search, Upload } from 'lucide-react';
import { waitJob } from './designs';
import { addButton, attachment, choices, Comments, field, find, Head, launch, RecordActions, secondary, select, Table, type Context } from './screens';
import { Chip, Empty, Section, TextLink, formatDate, options, post, type Row } from './ui';
import { ResearchReports } from './run-workflow';

const targets:Record<string,string>={designs:'designs',protocols:'plan',lots:'plan',tests:'specimens',datasets:'analysis',sessions:'casting',research:'library',analyses:'analysis',batches:'casting',doePlans:'doe',evidence:'library',predictions:'validation',runs:'doe',specimens:'specimens',curingEvents:'specimens',reports:'publish'};
const targetOptions=(c:Context)=>Object.keys(targets).filter(key=>!['batches','doePlans','evidence','predictions'].includes(key)).flatMap(key=>(c.data[key]||[]).map((row:Row)=>({value:key+'/'+row.id,label:key+' · '+row.name})));
const linked=(c:Context,kind:string,id:string)=>c.navigate(targets[kind]||'today',kind==='tests'?'test-'+id:kind==='batches'?'batch-'+id:kind==='runs'?'run-'+id:kind==='curingEvents'?find(c,'curingEvents',id)?.specimenId:id);
const multiTargets=(c:Context)=>Object.keys(targets).filter(key=>!['research','evidence','predictions'].includes(key)).flatMap(key=>(c.data[key]||[]).map((row:Row)=>({value:key+'/'+row.id,label:key+' · '+(row.name||row.label||row.method||(row.order!=null?'Run '+row.order+' · '+row.block:row.id))})));
const evidenceTypes=['Paper','Technical datasheet','Safety datasheet','Chemical specification','Protocol','Design-Expert project','Laboratory photograph','Test result','Calibration document','Research note','Manuscript','Reference','Laboratory source','Extracted field','Decision evidence'];
const evidenceFields=(c:Context)=>[field('name','Evidence title','text',true),select('category','Type',choices(...evidenceTypes),true,'Paper'),field('authors','Authors'),field('year','Publication year'),field('doi','DOI'),field('url','Original source URL'),select('fileId','Original document',options(c.data.files)),field('locator','Source location'),field('excerpt','Original excerpt','textarea'),field('normalizedValue','Verified value'),field('unit','Confirmed unit'),{...field('related','Linked research records','multi'),options:multiTargets(c)},field('tagText','Tags, comma-separated'),field('findings','Finding or observation','textarea'),field('notes','Limitations and notes','textarea')];
function editEvidence(c:Context,row?:Row,initial:Record<string,any>={}){
  c.setDialog({title:row?'Revise evidence':'Add evidence',fields:[...evidenceFields(c),...(row?[field('reason','Change note (optional)','textarea')]:[])],initial:{...row,reason:'',related:row?.links?.map((link:{kind:string;id:string})=>link.kind+'/'+link.id)||(row?.targetKind&&row?.targetId?[row.targetKind+'/'+row.targetId]:[]),tagText:row?.tags?.join(', ')||'',...initial},submit:row?'Save revision':'Save evidence',
    save:async ({reason,related,tagText,...values})=>{const links=(related||[]).map((value:string)=>{const [kind,id]=value.split('/');return {kind,id};});const tags=String(tagText||'').split(',').map(tag=>tag.trim()).filter(Boolean);const result=await c.save('evidence',{...values,targetKind:'',targetId:'',links,tags},row,reason);c.navigate('library',result.id);},
  });
}
function Documents(c:Context){
  const [segments,setSegments]=useState<{locator:string;text:string;confidence:number|null}[]>([]);
  const [warnings,setWarnings]=useState<string[]>([]);
  const [query,setQuery]=useState('');
  const [fileQuery,setFileQuery]=useState('');
  const [type,setType]=useState('all');
  const [busy,setBusy]=useState(false);
  const [selected,setSelected]=useState<Row>();
  useEffect(()=>{if(c.id==='upload'&&c.editable){c.navigate('documents');attachment(c,'reference');}},[c.id]);
  const files=(c.data.files as Row[]).slice().sort((a,b)=>String(b.at).localeCompare(String(a.at)));
  const source=files.find(row=>row.id===c.id);
  const category=(row:Row)=>row.purpose==='photo'?'Photo':['doe-results','import'].includes(row.purpose)?'Design-Expert':'Document';
  const visible=files.filter(row=>(type==='all'||category(row)===type)&&[row.name,row.caption,row.altText].join(' ').toLowerCase().includes(fileQuery.trim().toLowerCase()));
  async function extract(item:Row){
    setBusy(true);setSelected(item);setSegments([]);setWarnings([]);
    try{const job=await c.api('/documents/'+item.id+'/extract',{method:'POST'});const result=await waitJob(c,job.id);setSegments(result.segments);setWarnings(result.warnings);}
    catch(error){c.notify((error as Error).message,true);}finally{setBusy(false);}
  }
  return <><Head title="Files" subtitle="Find casting photos, project documents and downloads.">
    {secondary('Paper exports',()=>c.navigate('publish'))}
    {c.editable&&<button className="button primary" onClick={()=>attachment(c,'reference')}><Upload size={17}/> Upload document</button>}
  </Head>
  <Section title="Project files" action={<TextLink onClick={()=>c.navigate('library')}>References and notes</TextLink>}>
    {!!files.length&&<div className="filter-bar lab-file-filters"><Search size={18}/><input aria-label="Find a file" placeholder="Search names or photo captions" value={fileQuery} onChange={event=>setFileQuery(event.target.value)}/>
      <select aria-label="File type" value={type} onChange={event=>setType(event.target.value)}><option value="all">All files</option><option>Photo</option><option>Document</option><option>Design-Expert</option></select>
    </div>}
    {visible.length?<Table columns={['File','Type','Added','']} rows={visible} render={row=>[
      row.caption||row.name,category(row),formatDate(row.at),
      <button key="download" className="table-link" onClick={event=>{event.stopPropagation();c.download('/files/'+row.id,row.name);}}><ArrowDownToLine size={16}/> Download</button>,
    ]} onClick={row=>{if(row.purpose==='photo')c.navigate('casting',row.target);else if(row.purpose==='doe-results')c.navigate('doe-results',row.id);else c.navigate('documents',row.id);}}/>:
    <Empty title={files.length?'No matching files':'No files yet'} text={files.length?'Change the file type or search text.':'Upload a document here or add photos from a casting day.'}/>}
  </Section>
  {source&&category(source)==='Document'&&<Section title={source.name} action={secondary('Download original',()=>c.download('/files/'+source.id,source.name))}>
    {c.editable&&<div className="section-body"><button className="button secondary" disabled={busy} onClick={()=>extract(source)}><ScanLine size={16}/> Read text and values</button></div>}
  </Section>}
  {selected&&<Section title={'Review '+selected.name} subtitle={busy?'Reading source locations…':'Select a source segment to save a linked evidence record.'} action={secondary('Open original',()=>c.download('/files/'+selected.id,selected.name))}>{warnings.map(message=><p className="inline-info" key={message}>{message}</p>)}{segments.length>0&&<><div className="filter-bar"><Search size={17}/><input aria-label="Find extracted content" placeholder="Find extracted text or source location…" value={query} onChange={event=>setQuery(event.target.value)}/></div><Table columns={['Source location','Extracted content','OCR confidence']} rows={segments.filter(row=>(row.locator+' '+row.text).toLowerCase().includes(query.toLowerCase())).map((row,index)=>({...row,id:String(index),revision:1}))} render={row=>[row.locator,row.text,row.confidence==null?'—':row.confidence+'%']} onClick={row=>editEvidence(c,undefined,{name:selected.name+' · '+row.locator,category:'Extracted field',fileId:selected.id,locator:row.locator,excerpt:row.text})}/></>}{!busy&&!segments.length&&<Empty title="No text extracted" text="Open the retained original to check whether it needs OCR or manual transcription." action={c.editable?secondary('Enter verified evidence',()=>editEvidence(c,undefined,{fileId:selected.id,category:'Laboratory source'})):undefined}/>}</Section>}</>;
}
function Library(c:Context){
  const [query,setQuery]=useState('');
  const [category,setCategory]=useState('');
  const record=find(c,'evidence',c.id);
  const notes=c.data.research.filter((item:Row)=>!['Lab task','Laboratory observation','Crack generation','Demoulding','Curing','Healing observation'].includes(item.category));
  const openRecord=(row?:Row)=>c.setDialog({title:row?'Revise research record':'Add research record',fields:[field('name','Title','text',true),select('category','Type',choices('Objective','Research question','Hypothesis','Scope','Research gap','Limitation','Methodology','Milestone','Supervisor feedback','Decision','Conclusion'),true,'Objective'),select('status','Status',choices('Proposed','Approved','Ongoing','Completed','Validated'),true,'Proposed'),field('due','Target date','date'),select('target','Link related record',targetOptions(c)),field('notes','Details','textarea'),...(row?[field('reason','Change note (optional)','textarea')]:[])],initial:{...row,reason:'',target:row?.targetKind&&row?.targetId?row.targetKind+'/'+row.targetId:''},submit:'Save research record',save:async ({reason,target,...values})=>{const [targetKind,targetId]=(target||'/').split('/');await c.save('research',{...values,targetKind,targetId},row,reason);}});
  if(record){
    const original=find(c,'files',record.fileId);
    return <><TextLink onClick={()=>c.navigate('library')}>Literature & evidence</TextLink><Head title={record.name} subtitle={record.category+' · revision '+record.revision}>{original&&secondary('Open original',()=>c.download('/files/'+original.id,original.name))}{c.editable&&secondary('Revise evidence',()=>editEvidence(c,record))}</Head><Section title="Evidence record"><div className="section-body"><dl className="detail-fields">{[['Authors',record.authors],['Year',record.year],['DOI',record.doi],['Original source',record.url],['Location',record.locator],['Verified quantity',[record.normalizedValue,record.unit].filter(Boolean).join(' ')],['Finding',record.findings],['Limitations',record.notes]].filter(([,value])=>value).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>{record.excerpt&&<blockquote>{record.excerpt}</blockquote>}{record.tags?.length>0&&<p>Tags · {record.tags.join(', ')}</p>}{record.links?.map((link:{kind:string;id:string})=><p key={link.kind+link.id}><TextLink onClick={()=>linked(c,link.kind,link.id)}>{find(c,link.kind,link.id)?.name||find(c,link.kind,link.id)?.label||link.kind+' · '+link.id}</TextLink></p>)}{record.targetId&&<TextLink onClick={()=>linked(c,record.targetKind,record.targetId)}>Open linked research record</TextLink>}</div></Section><Section title="Comments and history"><div className="section-body"><RecordActions c={c} kind="evidence" row={record}/><Comments c={c} kind="evidence" row={record}/></div></Section></>;
  }
  const entries=c.data.evidence.filter((row:Row)=>(!category||row.category===category)&&[row.name,row.category,row.findings,row.doi,row.authors,find(c,'files',row.fileId)?.name,...(row.tags||[])].join(' ').toLowerCase().includes(query.toLowerCase()));
  return <><Head title="Literature & evidence" subtitle="Link objectives, source documents and findings to the work they inform.">{c.editable&&addButton('Add evidence',()=>editEvidence(c))}</Head><Section title="Research workspace" action={c.editable&&addButton('Add research record',()=>openRecord())}>{notes.length?<Table columns={['Title','Type','Due','Status','Linked work']} rows={notes} render={row=>[row.name,row.category,formatDate(row.due),<Chip key="status">{row.status}</Chip>,row.targetId?<button className="table-link" key="linked" onClick={event=>{event.stopPropagation();linked(c,row.targetKind,row.targetId);}}>Open record</button>:'—']} onClick={c.editable?row=>openRecord(row):undefined}/>:<Empty title="No research records" text="Record objectives, milestones, feedback and decisions as the project develops."/>}</Section><Section title="Evidence matrix"><div className="filter-bar"><Search size={17}/><input aria-label="Search evidence" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search title, author, DOI, filename or tags…"/><select aria-label="Evidence type" value={category} onChange={event=>setCategory(event.target.value)}><option value="">All types</option>{evidenceTypes.map(value=><option key={value}>{value}</option>)}</select></div>{entries.length?<Table columns={['Title','Type','Linked record']} rows={entries} render={row=>[row.name,row.category,row.links?.length?row.links.length+' linked':row.targetKind||'—']} onClick={row=>c.navigate('library',row.id)}/>:<Empty title="No matching evidence" text="Attach a source or add a reference with its original citation."/>}</Section></>;
}

function parseCsv(text:string){
  const rows:string[][]=[];
  let row:string[]=[], value='',quoted=false;
  for(let i=0;i<text.length;i++){
    const char=text[i];
    if(char==='"'){if(quoted&&text[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}
    else if(char===','&&!quoted){row.push(value.trim());value='';}
    else if((char==='\n'||char==='\r')&&!quoted){if(char==='\r'&&text[i+1]==='\n')i++;row.push(value.trim());if(row.some(Boolean))rows.push(row);row=[];value='';}
    else value+=char;
  }
  if(quoted)throw new Error('A quoted field is incomplete.');
  row.push(value.trim());if(row.some(Boolean))rows.push(row);
  return rows;
}
function Bulk({c}:{c:Context}){
  const [text,setText]=useState('');
  const [preview,setPreview]=useState<string[][]>([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const cols=['Specimen label','Test name','Test date','Value','Unit','Planned age','Notes'];
  const commit=async()=>{setBusy(true);setError('');try{const rows=preview.map(([specimenLabel,name,testDate,value,unit,plannedAge,notes])=>({specimenLabel,name,testDate,value,unit,plannedAge,notes,status:'Recorded'}));await c.api('/bulk-tests',post({data:{rows}}));await c.load();c.setModal(null);c.navigate('specimens');c.notify(rows.length+' test readings added.');}catch(err){setError((err as Error).message);}finally{setBusy(false);}};
  const previewCsv=()=>{try{setError('');const rows=parseCsv(text);const values=rows[0]?.[0]?.toLowerCase()==='specimen label'?rows.slice(1):rows;if(!values.length||values.some(row=>row.length<5||row.slice(0,5).some(value=>!value)))throw new Error('Each data row needs a specimen label, test name, date, value and unit.');setPreview(values);}catch(err){setPreview([]);setError((err as Error).message);}};
  return <div className="upload-dialog"><label><span>CSV rows · one specimen reading per row</span><textarea value={text} onChange={event=>{setText(event.target.value);setPreview([]);}} placeholder={cols.join(', ')} rows={7}/></label><p>Use YYYY-MM-DD dates. Review every row before adding it.</p>{preview.length>0&&<Table columns={cols} rows={preview.map((values,index)=>({id:String(index),revision:1,values}))} render={row=>cols.map((_,index)=>row.values[index]??'—')}/>}<div className="dialog-footer"><button className="button secondary" onClick={previewCsv}>Preview rows</button><button className="button primary" onClick={commit} disabled={!preview.length||busy}>{busy?'Saving…':'Record '+preview.length+' readings'}</button></div>{error&&<p className="form-error">{error}</p>}</div>;
}
function LabRecords(c:Context){
  const instrument=[field('name','Instrument','text',true),field('code','Instrument code','text',true),field('resolution','Resolution and unit'),field('accuracy','Accuracy and unit'),field('calibratedOn','Calibrated on','date'),field('validThrough','Valid through','date'),select('fileId','Calibration certificate',options(c.data.files)),field('notes','Notes','textarea')];
  const template=[field('name','Test name','text',true),select('category','Category',choices('Fresh properties','Mechanical properties','Durability','Self-healing'),true),field('unit','Response unit','text',true),field('rawFields','Required raw fields and their units','textarea'),select('protocolId','Protocol',options(c.data.protocols)),field('notes','Instructions and applicability','textarea')];
  const categories=['Lab task','Laboratory observation','Crack generation','Demoulding','Curing','Healing observation'];
  const entry=(row?:Row,initial?:Record<string,any>)=>c.setDialog({
    title:row?'Revise lab entry':'Add lab entry',
    fields:[
      field('name','Task or observation','text',true),select('category','Type',choices(...categories),true,'Lab task'),
      select('status','Status',choices('Proposed','Ongoing','Completed'),true,'Proposed'),
      field('due','Date','date'),field('observedAt','Time','time'),
      select('assignee','Assigned to',c.data.team.map(member=>({value:member.email,label:member.name}))),
      {...field('related','Related batches, specimens and tests','multi'),options:multiTargets(c).filter(item=>/^(sessions|batches|specimens|tests)\//.test(item.value))},
      select('fileId','Photo, measurement or equipment file',options(c.data.files)),
      field('ambient','Environmental conditions'),field('notes','Lab notes','textarea'),
      field('deviation','Protocol deviation','textarea'),field('followUp','Follow-up actions','textarea'),
      ...(row?[field('reason','Change note (optional)','textarea')]:[]),
    ],
    initial:{...row,reason:'',related:row?.links?.map((link:{kind:string;id:string})=>link.kind+'/'+link.id)||[],...initial},
    submit:'Save lab entry',
    save:async ({reason,related,...values})=>{
      const links=related.map((value:string)=>{const [kind,id]=value.split('/');return {kind,id};});
      const result=await c.save('research',{...values,links},row,reason);
      c.navigate('lab-records',result.id);
    },
  });
  const entries=c.data.research.filter((row:Row)=>categories.includes(row.category)).sort((a:Row,b:Row)=>String(a.due||'').localeCompare(b.due||''));
  useEffect(()=>{if(c.id==='new'&&c.editable){c.navigate('lab-records');entry(undefined,{category:'Laboratory observation'});}},[c.id]);
  const selected=entries.find((row:Row)=>row.id===c.id);
  if(selected)return <><TextLink onClick={()=>c.navigate('lab-records')}>Lab records</TextLink><Head title={selected.name} subtitle={[selected.category,formatDate(selected.due),selected.observedAt,selected.actor].filter(Boolean).join(' · ')}>{c.editable&&secondary('Revise entry',()=>entry(selected))}</Head><Section title="Journal entry" action={<Chip>{selected.status}</Chip>}><div className="section-body"><dl className="detail-fields">{[['Lab notes',selected.notes],['Environmental conditions',selected.ambient],['Protocol deviation',selected.deviation],['Follow-up actions',selected.followUp]].filter(([,value])=>value).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>{selected.fileId&&secondary('Open supporting file',()=>c.download('/files/'+selected.fileId,find(c,'files',selected.fileId)?.name||'lab-record'))}{selected.links?.map((link:{kind:string;id:string})=><p key={link.kind+link.id}><TextLink onClick={()=>linked(c,link.kind,link.id)}>{find(c,link.kind,link.id)?.label||find(c,link.kind,link.id)?.name||link.id}</TextLink></p>)}</div></Section></>;
  const visible=c.id==='outstanding'?entries.filter((row:Row)=>row.status!=='Completed'&&row.category.includes('observation')):entries;
  return <><Head title="Lab records" subtitle="Manage notebook entries, scheduled activities, calibration and test templates.">{c.editable&&secondary('Bulk test readings',()=>c.setModal({title:'Record tests in bulk',body:<Bulk c={c}/>}))}{c.editable&&addButton('Add lab entry',()=>entry())}</Head><Section title="Notebook & laboratory schedule">{visible.length?<Table columns={['Activity','Type','Date','Assigned','Status']} rows={visible} render={row=>[row.name,row.category,formatDate(row.due),c.data.team.find(member=>member.email===row.assignee)?.name||'—',<Chip key="s">{row.status}</Chip>]} onClick={row=>c.navigate('lab-records',row.id)}/>:<Empty title="No lab entries" text="Record casting observations or schedule demoulding, curing and healing activities."/>}</Section><Section title="Instruments & calibration" action={c.editable&&addButton('Add instrument',()=>launch(c,'instruments','Register instrument',instrument))}>{c.data.instruments.length?<Table columns={['Instrument','Code','Resolution','Accuracy','Valid through']} rows={c.data.instruments} render={row=>[row.name,row.code,row.resolution||'—',row.accuracy||'—',formatDate(row.validThrough)]} onClick={c.editable?row=>launch(c,'instruments','Revise instrument record',instrument,row):undefined}/>:<Empty title="No instruments registered" text="Register calibration and measurement uncertainty before recording tests."/>}</Section><Section title="Test templates" action={c.editable&&addButton('Add template',()=>launch(c,'testTemplates','Create test template',template))}>{c.data.testTemplates.length?<Table columns={['Test','Category','Unit','Protocol']} rows={c.data.testTemplates} render={row=>[row.name,row.category,row.unit,find(c,'protocols',row.protocolId)?.name||'—']} onClick={c.editable?row=>launch(c,'testTemplates','Revise test template',template,row):undefined}/>:<Empty title="No test templates" text="Add the fresh, mechanical, durability or healing responses in your protocol."/>}</Section></>;
}
function Integrity(c:Context){
  const [rows,setRows]=useState<Row[]>([]);
  const [loaded,setLoaded]=useState(false);
  const [show,setShow]=useState('Open');
  const refresh=()=>c.api('/integrity').then(setRows).catch(error=>c.notify(error.message,true)).finally(()=>setLoaded(true));
  useEffect(()=>{refresh();},[]);
  const acknowledge=(row:Row)=>c.setDialog({title:'Acknowledge research issue',hint:row.message,fields:[field('reason','Recorded justification','textarea',true)],submit:'Save acknowledgement',save:async ({reason})=>{await c.api('/integrity/acknowledge',post({data:{id:row.id},expected:row.revision,reason}));await refresh();c.notify('Acknowledgement saved.');}});
  const visible=rows.filter(row=>show==='All'||!row.acknowledgement);
  return <><Head title="Data quality" subtitle="Review source gaps, protocol deviations and claims that still require validation.">{secondary('Refresh checks',refresh)}</Head><Section title="Research integrity findings" action={<select aria-label="Finding filter" value={show} onChange={event=>setShow(event.target.value)}><option>Open</option><option>All</option></select>}>{!loaded?<p className="inline-info">Checking research records…</p>:visible.length?<Table columns={['Finding','Severity','Record','Resolution']} rows={visible} render={row=>[row.message,<Chip key="severity">{row.severity}</Chip>,<button key="open" className="table-link" onClick={()=>linked(c,row.kind,row.target)}>Open source</button>,row.acknowledgement?row.acknowledgement.reason:row.severity==='Calculation blocked'?'Correct the source value':<button className="button secondary" key="resolve" onClick={()=>acknowledge(row)}>Acknowledge</button>]}/>:<Empty title="No open findings" text="Checks report issues once there are matching research records."/>}</Section></>;
}
function Publication(c:Context){
  const [dataset,setDataset]=useState('');
  const [response,setResponse]=useState('');
  const [dpi,setDpi]=useState('300');
  const [width,setWidth]=useState('6.5');
  const [height,setHeight]=useState('4.2');
  const [grayscale,setGrayscale]=useState(false);
  const rows=find(c,'datasets',dataset)?.rows||c.data.tests.filter((row:Row)=>row.status==='Recorded');
  const responses=[...new Set<string>(rows.map((row:Row)=>row.name+'|'+row.unit))];
  const download=(format:string)=>{const [name='',unit='']=response.split('|');const query=new URLSearchParams({format,dataset,response:name,unit,dpi,width,height,grayscale:String(grayscale)});c.download('/exports?'+query.toString(),format==='zip'?'castlab-evidence.zip':'castlab.'+format);};
  return <><Head title="Publication exports" subtitle="Use recorded data and preserve the source chain behind each figure and table."/><Section title="Choose source data"><div className="section-body form-grid"><label><span>Dataset</span><select value={dataset} onChange={event=>{setDataset(event.target.value);setResponse('');}}><option value="">All recorded observations</option>{c.data.datasets.map((row:Row)=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label><label><span>Figure response</span><select value={response} onChange={event=>setResponse(event.target.value)}><option value="">First available response</option>{responses.map(value=><option key={value} value={value}>{value.replace('|',' · ')}</option>)}</select></label></div></Section>
  <Section title="Casting photo evidence"><div className="section-body inline-actions">
    {c.data.sessions.filter((day:Row)=>c.data.files.some((file:Row)=>file.purpose==='photo'&&file.target===day.id)).map((day:Row)=>
      <button key={day.id} className="button secondary" onClick={()=>c.download('/exports?format=photos&session='+day.id,'casting-photos-'+day.date+'.zip')}><ArrowDownToLine size={16}/>{formatDate(day.date)} · {day.name}</button>
    )}
    {!c.data.files.some((file:Row)=>file.purpose==='photo')&&<p>Upload photographs from a casting day to export their originals and captions here.</p>}
  </div></Section>
  <Section title="Figures" subtitle={rows.length+' available observations'}><div className="section-body"><div className="form-grid science-fields"><label><span>Width (in)</span><input value={width} onChange={event=>setWidth(event.target.value)} type="number" step=".1" min="2" max="12"/></label><label><span>Height (in)</span><input value={height} onChange={event=>setHeight(event.target.value)} type="number" step=".1" min="2" max="12"/></label><label><span>Raster DPI</span><select value={dpi} onChange={event=>setDpi(event.target.value)}><option>300</option><option>600</option></select></label><label><span>Grayscale</span><input type="checkbox" checked={grayscale} onChange={event=>setGrayscale(event.target.checked)}/></label></div><div className="inline-actions export-actions">{['png','svg','pdf'].map(format=><button key={format} className="button secondary" disabled={!rows.length} onClick={()=>download(format)}><ArrowDownToLine size={16}/>{format.toUpperCase()}</button>)}</div></div></Section>
  <Section title="Data, reports & reproducibility"><div className="section-body"><div className="inline-actions">{[['csv','CSV'],['xlsx','Excel'],['json','JSON'],['docx','Word draft'],['tex','LaTeX draft'],['ipynb','Notebook'],['zip','Evidence package']].map(([format,label])=><button className={'button '+(format==='zip'?'primary':'secondary')} key={format} onClick={()=>download(format)}><ArrowDownToLine size={16}/>{label}</button>)}</div></div></Section></>;
}
export function ResearchLibrary(c:Context & {section:string}){
  if(c.section==='documents')return <Documents {...c}/>;
  if(c.section==='lab-records')return <LabRecords {...c}/>;
  if(c.section==='integrity')return <Integrity {...c}/>;
  if(c.section==='publish')return <>{!c.id&&<Publication {...c}/>}<ResearchReports {...c}/></>;
  return <Library {...c}/>;
}
