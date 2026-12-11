'use client';

import { useEffect, useId, useState } from 'react';
import { ArrowDown, ArrowUp, CornerDownLeft, Search } from 'lucide-react';
import type { Navigate } from './ui';

export type SearchItem={page:string;id:string;title:string;set:string;search?:string};
const quickActions:SearchItem[]=[
  {page:'casting',id:'new',title:'Schedule casting',set:'Quick action'},
  {page:'specimens',id:'new',title:'Record a test',set:'Quick action'},
  {page:'specimens',id:'scan',title:'Scan specimen',set:'Quick action'},
  {page:'documents',id:'upload',title:'Upload a document',set:'Quick action'},
  {page:'activity',id:'',title:'Project activity',set:'Workspace'},
];

export function ProjectSearch({items,navigate}:{items:SearchItem[];navigate:Navigate}){
  const [query,setQuery]=useState('');
  const [active,setActive]=useState(0);
  const id=useId();
  const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches=words.length
    ?[...quickActions,...items].filter(item=>words.every(word=>[item.title,item.set,item.search].join(' ').toLowerCase().includes(word))).slice(0,14)
    :quickActions;
  const selected=Math.min(active,matches.length-1);
  const chosen=matches[selected];
  useEffect(()=>{
    if(selected>=0)document.getElementById(id+'-'+selected)?.scrollIntoView({block:'nearest'});
  },[id,selected]);
  return <div className="project-search">
    <div className="project-search-input"><Search size={20} aria-hidden="true"/><input
      autoFocus role="combobox" aria-label="Search the project" aria-controls={id}
      aria-expanded aria-autocomplete="list" aria-activedescendant={chosen?id+'-'+selected:undefined}
      placeholder="Search records or start a task" value={query}
      onChange={event=>{setQuery(event.target.value);setActive(0);}}
      onKeyDown={event=>{
        if(event.nativeEvent.isComposing||!matches.length)return;
        if(event.key==='ArrowDown'||event.key==='ArrowUp'){
          event.preventDefault();setActive((selected+(event.key==='ArrowDown'?1:-1)+matches.length)%matches.length);
        }else if(event.key==='Enter'&&chosen){
          event.preventDefault();navigate(chosen.page,chosen.id);
        }
      }}
    /></div>
    <div id={id} className="project-search-results" role="listbox" aria-label="Matching records and actions">
      {matches.map((item,index)=><div key={item.page+'/'+item.id+'/'+index} role="option" aria-selected={index===selected}
        id={id+'-'+index} onMouseEnter={()=>setActive(index)} onClick={()=>navigate(item.page,item.id)}>
        <span><b>{item.title}</b><small>{item.set}</small></span><CornerDownLeft size={17} aria-hidden="true"/>
      </div>)}
    </div>
    {!matches.length&&<p className="change-empty" role="status">No matching records or actions.</p>}
    {matches.length>0&&<div className="project-search-keys"><span><ArrowUp size={14}/><ArrowDown size={14}/> Choose</span><span><CornerDownLeft size={14}/> Open</span></div>}
  </div>;
}
