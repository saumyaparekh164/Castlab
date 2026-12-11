'use client';

import { useState } from 'react';
import { ChevronDown, History, Search } from 'lucide-react';
import { type Context, find, Head, secondary } from './screens';
import { Empty, initials, Section, TextLink, type Row } from './ui';

type ChangeEntry={field:string;before:unknown;after:unknown};
const kinds:Record<string,string>={
  sessions:'Casting day',batches:'Batch',specimens:'Specimen',tests:'Test',
  files:'File',designs:'Mix design',lots:'Material lot',protocols:'Test method',
  datasets:'Dataset',analyses:'Analysis',doePlans:'Experiment design',runs:'Run',
  research:'Lab note',evidence:'Evidence',reports:'Report',cracks:'Crack observation',
  curingEvents:'Curing event',predictions:'Prediction',calculations:'Calculation',
  testTemplates:'Test template',instruments:'Instrument',settings:'Settings',
  members:'Team',integrity:'Data quality',
};
const fieldNames:Record<string,string>={
  altText:'Alt text',plannedAmounts:'Planned material quantities',actualAmounts:'Weighed material quantities',
  value:'Reading',fields:'Design fields',targetStrength:'Target strength (MPa)',scaleMm:'Scale (mm)',
  widthMm:'Width (mm)',closure:'Closure (%)',actualDate:'Actual casting date',notes:'Notes',
};
const ignored=new Set(['id','revision','history','created','changed','actor','actorEmail','reason','review','reviewedBy']);
const time=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'});

function label(field:string){
  return fieldNames[field]||field.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,first=>first.toUpperCase());
}
function stamp(value:string){
  const date=new Date(value);
  return Number.isFinite(date.getTime())?time.format(date):'Time unavailable';
}
function changes(before:Row,after:Row):ChangeEntry[]{
  const fields=new Set([...Object.keys(before),...Object.keys(after)]);
  return [...fields].filter(field=>!ignored.has(field)&&JSON.stringify(before[field])!==JSON.stringify(after[field]))
    .map(field=>({field,before:before[field],after:after[field]}));
}
function history(row:Row){
  return [...(row.history||[]),row].sort((a,b)=>a.revision-b.revision) as Row[];
}
function display(value:unknown):string{
  if(value===null||value===undefined||value==='')return '—';
  if(typeof value==='boolean')return value?'Yes':'No';
  if(Array.isArray(value))return value.map(display).join('\n')||'—';
  if(typeof value==='object')return Object.entries(value).map(([key,item])=>label(key)+': '+display(item)).join(' · ')||'—';
  return String(value);
}
function Changes({entries}:{entries:ChangeEntry[]}){
  return entries.length?<div className="change-grid">
    {entries.map(entry=><div className="change-field" key={entry.field}>
      <h3>{label(entry.field)}</h3>
      <dl><div><dt>Before</dt><dd>{display(entry.before)}</dd></div><div><dt>After</dt><dd>{display(entry.after)}</dd></div></dl>
    </div>)}
  </div>:<p className="change-empty">No field values changed in this revision.</p>;
}
function RevisionHistory({row}:{row:Row}){
  const revisions=history(row);
  return <div className="record-timeline">{revisions.slice().reverse().map((revision,index)=>{
    const before=revisions[revisions.length-index-2];
    return <details key={revision.revision||1} open={index===0?true:undefined}>
      <summary><History size={17}/><span><b>{before?'Revision '+revision.revision:'Original record'}</b><small>{revision.actor||'Author unavailable'} · {stamp(revision.changed||revision.at||revision.created)}</small></span><ChevronDown size={16}/></summary>
      {revision.reason&&<p className="change-note">{revision.reason}</p>}
      {before?<Changes entries={changes(before,revision)}/>:<p className="change-empty">This is the first saved version.</p>}
    </details>;
  })}</div>;
}
export function openHistory(c:Context,kind:string,row:Row){
  c.setModal({title:(row.name||row.label||kinds[kind]||'Record')+' history',body:<RevisionHistory row={row}/>});
}
export function HistoryButton({c,kind,row}:{c:Context;kind:string;row:Row}){
  return <button type="button" className="button secondary history-button" onClick={()=>openHistory(c,kind,row)}>
    <History size={16}/> Change history
  </button>;
}

function recordLink(c:Context,kind:string,row:Row){
  const routes:Record<string,[string,string]>={sessions:['casting',row.id],batches:['casting','batch-'+row.id],
    tests:['specimens','test-'+row.id],specimens:['specimens',row.id],designs:['designs',row.id],doePlans:['doe',row.id],
    runs:['doe','run-'+row.id],analyses:['analysis',row.id],datasets:['analysis',row.id],reports:['publish',row.id],
    evidence:['library',row.id],curingEvents:['specimens',row.specimenId],cracks:['healing',''],
    files:row.purpose==='photo'?['casting',row.target]:row.purpose==='doe-results'?['doe-results',row.id]:['documents',row.id]};
  const route=routes[kind];
  return route&&<TextLink onClick={()=>c.navigate(...route)}>Open record</TextLink>;
}

export function ProjectActivity(c:Context){
  const [query,setQuery]=useState('');
  const [person,setPerson]=useState('');
  const [category,setCategory]=useState('');
  const [page,setPage]=useState(1);
  const activity=c.data.activity as Row[];
  const people=[...new Map(activity.map(row=>[row.actorEmail||row.actor,row.actor])).entries()];
  const categories=[...new Set(activity.map(row=>String(row.kind)))].sort((a,b)=>(kinds[a]||a).localeCompare(kinds[b]||b));
  const visible=activity.filter(row=>(!person||(row.actorEmail||row.actor)===person)&&(!category||row.kind===category)
    &&[row.message,row.actor,kinds[row.kind]].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <><Head title="Project activity" subtitle="See who changed a record, when, and what was updated.">
    {secondary('Project team',()=>c.navigate('settings'))}
  </Head>
  <Section title="Change log" subtitle={visible.length+' '+(visible.length===1?'entry':'entries')}>
    <div className="filter-bar activity-filters">
      <label><Search size={16}/><input aria-label="Search changes" placeholder="Search changes" value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}}/></label>
      <select aria-label="Filter by person" value={person} onChange={event=>{setPerson(event.target.value);setPage(1);}}><option value="">Everyone</option>
        {people.map(([id,name])=><option key={id} value={id}>{name}</option>)}
      </select>
      <select aria-label="Filter by record type" value={category} onChange={event=>{setCategory(event.target.value);setPage(1);}}><option value="">All record types</option>
        {categories.map(kind=><option key={kind} value={kind}>{kinds[kind]||kind}</option>)}
      </select>
    </div>
    {visible.length?<div className="activity-timeline">{visible.slice(0,page*20).map(entry=>{
      const row=find(c,entry.kind,entry.target);
      const revisions=entry.revision&&row?history(row):[];
      const revision=revisions.find(item=>item.revision===entry.revision);
      const previous=revisions.find(item=>item.revision===entry.revision-1);
      const diffs=entry.changes||(revision&&previous?changes(previous,revision):undefined);
      return <details key={entry.id} open={entry.id===c.id?true:undefined}>
        <summary><span className="avatar" aria-hidden="true">{initials(entry.actor||'Project')}</span><span><b>{entry.message}</b><small>{entry.actor} · {kinds[entry.kind]||entry.kind}</small></span><time dateTime={entry.at}>{stamp(entry.at)}</time><ChevronDown size={17}/></summary>
        {diffs&&<Changes entries={diffs}/>}
        <div className="activity-entry-actions">
          {revision?.reason&&revision.reason!==entry.message&&<p>{revision.reason}</p>}
          {row&&<>{recordLink(c,entry.kind,row)}<HistoryButton c={c} kind={entry.kind} row={row}/></>}
        </div>
      </details>;
    })}</div>:<Empty title={activity.length?'No matching changes':'No activity yet'} text={activity.length?'Try a different search or filter.':'New files and changes to project records will appear here.'}/>}
    {visible.length>page*20&&<div className="section-body">{secondary('Show more changes',()=>setPage(page+1))}</div>}
  </Section></>;
}
