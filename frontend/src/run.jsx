import React,{useState} from 'react';
import {Link,useParams,useNavigate} from 'react-router-dom';
import {ArrowLeft,ArrowRight,ChevronDown,Check,Activity,FileText,RefreshCw,ShieldCheck} from 'lucide-react';
import {api,post,useLoad,Pipeline,Tag,human,money,date,Notice} from './core.jsx';
const explanations={
  quantity_mismatch:'Billed units exceed verified deliveries.',
  price_mismatch:'The billed unit price differs from the purchase order.',
  possible_duplicate:'Another invoice has the same supplier and invoice number. Confirm whether the two refer to the same obligation.',
  missing_delivery:'No delivery record was found. Request the receipt before assessing billed quantity.',
  missing_order:'The referenced purchase order is unavailable.',missing_supplier:'The supplier ID has no matching supplier record.',
  ambiguous_match:'Supplier or item details differ across the linked records.',unsupported_allocation:'Multiple invoices reference one order. Their allocation needs human clarification.'
};
function Evidence({id,records}) {
  return <details className="evidence"><summary><FileText size={13}/>{id}</summary><pre>{JSON.stringify(records[id],null,2)}</pre></details>;
}
export default function Run(){
  const {id}=useParams(),nav=useNavigate();
  const [refresh,setRefresh]=useState(0),[note,setNote]=useState(''),[working,setWorking]=useState(false),[error,setError]=useState('');
  const [settled,setSettled]=useState('');
  const {data:run,error:fetchError}=useLoad(async()=>{
    const value=await api('/runs/'+id);
    if(value.status!=='running')setSettled(id);
    return value;
  },[id,refresh,settled],null,settled===id?0:1500);
  if(!run)return <section className="panel"><Notice message={fetchError}/>{!fetchError && 'Loading investigation…'}<Link className="textlink" to="/history">Back to history</Link></section>;
  const s=run.snapshot,c=s.calculation,reviewable=run.status==='awaiting_review' && !run.decision;
  const review=async action=>{if(working)return;setWorking(true);setError('');try{await post('/runs/'+id+'/review',{action,note});setRefresh(x=>x+1);}catch(e){setError(e.message);}finally{setWorking(false);}};
  function rerun(){sessionStorage.setItem('ig.goal',run.goal);sessionStorage.setItem('ig.invoice',run.invoice_id);nav('/');}
  return <><Link to="/history" className="back"><ArrowLeft size={14}/>History</Link><header className="pagehead compact"><div><span className="eyebrow"><i/> INVESTIGATION RECORD</span><h1>{run.invoice_id}</h1><p>{run.goal}</p></div><Tag tone={run.status==='running'?'live':run.status==='failed'?'bad':'warm'}>{human(run.status)}</Tag></header>
  <div className="metabar"><span>Run {id.slice(0,8)}</span><span>{date(run.created_at)}</span><span>{s.calls} / 20 model calls</span><span>Revision {s.revisions} / 1</span></div><Notice message={fetchError}/>
  <Pipeline run={run}/>
  <div className="result-grid"><section className="panel"><h2>Investigation plan</h2>{s.plan?.length ? <ol className="plan">{s.plan.map(p=><li key={p.agent}><span><strong>{p.task}</strong><small>{p.agent} · {p.status}</small></span></li>)}</ol>:<p>Waiting for the intake agent’s validated plan.</p>}
  {s.outputs?.map((o,i)=><details className="template" key={i}><summary>{o.agent} handoff · revision {o.revision}</summary><p>{o.output.handoff || o.output.feedback}</p>{o.output.questions?.map(q=><p key={q}>{q}</p>)}</details>)}</section>
  <section className="panel"><h2>Verification and recommendation</h2>{s.feedback?.map((f,i)=><div className="feedback" key={i}><Tag tone="warm">{f.verdict}</Tag><p>{f.feedback}</p></div>)}<p>{run.message || 'Waiting for independent verification.'}</p></section></div>
  <section className="panel block"><div className="sectionline"><div className="heading-icon"><span className="step-badge">3</span><h2>Review the result</h2></div>{c && <span className="amount">{money(c.amountPaise)} <small>amount requiring review</small></span>}</div>
  {c && <section className="compare"><h3>The records, side by side</h3>{[['Billed',c.billed],['Received',c.delivered]].map(([label,value])=><div key={label}><span>{label}</span><strong>{value??'Unknown'}</strong><div className="record-track">{value!=null && <i style={{width:100*value/Math.max(c.billed,c.delivered??0,1)+'%'}}/>}</div></div>)}</section>}{c && <div className="breakdown">{[['Billed',c.billed],['Verified delivered',c.delivered??'Unknown'],['Invoice / unit',money(c.billedUnitPaise)],['Order / unit',money(c.orderUnitPaise)],['Excess quantity',money(c.excessQuantityPaise)],['Price variance',money(c.priceVariancePaise)]].map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>}
  {s.findings?.length ? s.findings.map((f,i)=><article className="finding" key={i}><h3>{human(f.kind)}</h3><p>{explanations[f.kind]}</p><div className="refs">{f.evidenceIds.map(ref=><Evidence key={ref} id={ref} records={s.evidence}/>)}</div></article>):<p>{c && run.status==='awaiting_review'?'No discrepancy found in the checked records.':'No findings submitted for this run yet.'}</p>}
  <details className="template"><summary>All retrieved evidence ({Object.keys(s.evidence || {}).length})</summary>{Object.keys(s.evidence || {}).map(ref=><Evidence key={ref} id={ref} records={s.evidence}/>)}</details></section>
  <section className="panel block"><div className="sectionline"><div className="heading-icon"><Activity/><h2>Execution trace</h2></div><span className="mono">{run.events.length} EVENTS</span></div>{run.events.map(e=><details className="trace" key={e.id}><summary><span className={'dot '+(e.payload.success===false?'red':'')}/><span><strong>{e.payload.name || human(e.type)}</strong><small>{e.agent} · {date(e.created_at)}{e.type==='tool'?' · '+e.payload.durationMs+' ms':''}</small></span><ChevronDown size={15}/></summary><pre>{JSON.stringify(e.payload,null,2)}</pre></details>)}{!run.events.length && <p>Waiting for the first persisted event.</p>}</section>
  <section className="panel block"><div className="heading-icon"><ShieldCheck/><h2>Human approval</h2></div>
  {run.decision?<><h3 className="decision">{human(run.decision.action)}</h3><p>{run.decision.note || 'Decision recorded.'} · {date(run.decision.created_at)}</p></>:reviewable?<><p>Record your review decision. Payments and supplier communications require a separate process.</p><label htmlFor="note">Review note</label><textarea id="note" value={note} maxLength={500} onChange={e=>setNote(e.target.value)} placeholder="Add your reasoning or clarification question"/><div className="actionrow"><button className="primary" onClick={()=>review('approve')} disabled={working}><Check size={15}/>Approve</button><button className="secondary" onClick={()=>review('reject')} disabled={working}>Reject</button><button className="secondary" disabled={working || !note.trim()} onClick={()=>review('clarify')}>Request clarification</button></div></>:<p>{run.status==='running'?'Approval opens after independent verification.':'This investigation needs attention before approval.'}</p>}
  {run.status!=='running' && <button className="textlink" onClick={rerun}><RefreshCw size={14}/>Prepare a new run</button>}<Notice message={error}/></section></>;
}
