'use client';

import { useRef } from 'react';
import { short } from './ui';

export function ResponsePlot({title,xLabel,yLabel,points,connect=false}:{
  title:string; xLabel:string; yLabel:string;
  points:{id:string;x:number;y:number;label:string}[]; connect?:boolean;
}){
  const svg=useRef<SVGSVGElement>(null);
  if(!points.length)return <p className="inline-info">No numeric values for this selection.</p>;
  const bounds=(values:number[])=>{
    const min=Math.min(...values),max=Math.max(...values);
    return min===max?[min-0.5,max+0.5]:[min,max];
  };
  const [left,right]=bounds(points.map(point=>point.x));
  const [bottom,top]=bounds(points.map(point=>point.y));
  const x=(value:number)=>100+(value-left)/(right-left)*540;
  const y=(value:number)=>290-(value-bottom)/(top-bottom)*225;
  const ticks=Array.from({length:5},(_,index)=>index/4);

  function download(){
    if(!svg.current)return;
    const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg.current)],{type:'image/svg+xml'}));
    const link=document.createElement('a');
    link.href=url;
    link.download='castlab-response.svg';
    link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  return <div className="section-body">
    <button type="button" className="button secondary" onClick={download}>Download SVG figure</button>
    <svg ref={svg} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 690 360" width="690" height="360" style={{width:'100%',height:'auto'}} role="img" aria-label={title}>
      <rect width="690" height="360" fill="white"/>
      <g fill="#172239" fontFamily="sans-serif" fontSize="13">
        <text x="345" y="25" textAnchor="middle" fontSize="17">{title}</text>
        <text x="370" y="345" textAnchor="middle">{xLabel}</text>
        <text transform="translate(22 178) rotate(-90)" textAnchor="middle">{yLabel}</text>
        {ticks.map(fraction=>{
          const xValue=left+fraction*(right-left),yValue=bottom+fraction*(top-bottom);
          return <g key={fraction}>
            <line x1="100" x2="640" y1={y(yValue)} y2={y(yValue)} stroke="#dce3ef"/>
            <text x="92" y={y(yValue)+4} textAnchor="end">{short(yValue)}</text>
            <text x={x(xValue)} y="313" textAnchor="middle">{short(xValue)}</text>
          </g>;
        })}
        <path d="M100 65 V290 H640" fill="none" stroke="#637189"/>
        {connect&&<polyline points={points.map(point=>x(point.x)+','+y(point.y)).join(' ')} fill="none" stroke="#2849cf" strokeWidth="2"/>}
        {points.map(point=><circle key={point.id} cx={x(point.x)} cy={y(point.y)} r="4.5" fill="#2849cf"><title>{point.label}</title></circle>)}
      </g>
    </svg>
  </div>;
}
