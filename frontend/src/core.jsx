import React,{useEffect,useState} from 'react';
import {FileSearch,ScanLine,ShieldCheck} from 'lucide-react';
const configuredBase=import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/,'');
const backend=configuredBase || (import.meta.env.DEV ? '/api' : 'http://localhost:4000/api');
export const apiBase=backend.endsWith('/api') ? backend : backend+'/api';
export async function api(path,options={}) {
  const token=sessionStorage.getItem('ig.token');
  const response=await fetch(apiBase+path,{...options,headers:{...(options.body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{}),...options.headers}});
  if(!response.headers.get('content-type')?.includes('application/json')){
    throw new Error('InvoiceGuard could not reach its API. Check that the backend is running and the frontend API URL points to it.');
  }
  const body=await response.json();
  if(!response.ok) {
    if(response.status===401 && token) window.dispatchEvent(new Event('ig:expired'));
    throw Object.assign(new Error(body.error || 'Request failed ('+response.status+').'),{code:body.code,email:body.email});
  }
  return body;
}
export const post=(path,body={})=>api(path,{method:'POST',body:JSON.stringify(body)});
export function useLoad(fetcher,deps,initial,interval=0) {
  const [state,set]=useState({data:initial,error:'',loading:true});
  useEffect(()=>{
    let active=true,timer;
    set({data:initial,error:'',loading:true});
    async function load(){
      try{const data=await fetcher();if(active)set({data,error:'',loading:false});}
      catch(e){if(active)set(prev=>({...prev,error:e.message,loading:false}));}
      finally{if(active && interval) timer=setTimeout(load,interval);}
    }
    load();
    return ()=>{active=false;clearTimeout(timer);};
  },deps);
  return state;
}
export const agents=[
  {key:'intake',name:'Intake agent',icon:ScanLine,detail:'Validates invoice records and prepares the plan.',tone:'lime'},
  {key:'investigation',name:'Investigation agent',icon:FileSearch,detail:'Matches orders, deliveries and invoice history.',tone:'blue'},
  {key:'verification',name:'Verification agent',icon:ShieldCheck,detail:'Rechecks the evidence and challenges findings.',tone:'violet'}
];
export const samples=[
  {id:'INV-101',title:'Clean invoice',supplier:'Atlas Paper Co.',slug:'clean',value:'50 cartons · ₹120 / unit'},
  {id:'INV-102',title:'Quantity mismatch',supplier:'Meridian Supply',slug:'quantity',value:'100 housings · ₹500 / unit'},
  {id:'INV-103',title:'Possible duplicate',supplier:'Orbit Industrial',slug:'duplicate',value:'30 brackets · ₹240 / unit'},
  {id:'INV-104',title:'Missing delivery',supplier:'Saffron Textiles',slug:'missing-delivery',value:'20 rolls · ₹800 / unit'}
];
export const money=n=>n==null?'Undetermined':new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:n%100?2:0,minimumFractionDigits:n%100?2:0}).format(n/100);
export const date=v=>new Date(v).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
export const human=s=>({awaiting_review:'Awaiting review',needs_clarification:'Needs clarification',possible_duplicate:'Possible duplicate',approve:'Approved',reject:'Rejected',clarify:'Clarification requested'}[s] || s?.replaceAll('_',' '));
export function Tag({children,tone=''}){return <span className={'tag '+tone}><i/>{children}</span>}
export function Notice({message}){return message?<div className="notice" role="alert">{message}</div>:null;}
export function Pipeline({run}) {
  return <section className="pipeline"><div className="sectionline"><div className="heading-icon"><span className="step-badge">2</span><h2>See your checks</h2></div><span className="mono">LANGGRAPH</span></div><div className="agent-grid">{agents.map(({key,name,icon:Icon,detail,tone})=>{
    const last=run?.events?.filter(e=>e.agent===key).at(-1);
    const status=last?.type==='handoff'?'Complete':last?.type==='stopped'?'Stopped':last && run.status==='running'?'Working':last?'Stopped':'Standby';
    return <article className={'agent '+tone} data-stage={status} key={key}><div className="agent-head"><span className={'iconbox '+tone}><Icon size={20}/></span><Tag tone={status==='Working'||status==='Complete'?'live':''}>{status}</Tag></div><h3>{name}</h3><p>{last?.type==='handoff'?last.payload.message:detail}</p></article>
  })}</div></section>;
}
