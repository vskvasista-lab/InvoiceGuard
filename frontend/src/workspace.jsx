import React,{useRef,useState} from 'react';
import {useNavigate,Link} from 'react-router-dom';
import {ArrowRight,ChevronRight,Download,FileText,FolderOpen,Play,Upload,Layers,Database,ChevronDown,ListChecks} from 'lucide-react';
import {api,post,useLoad,Pipeline,samples,Notice} from './core.jsx';
const defaultGoal='Review this invoice against its purchase order and delivery records. Identify discrepancies and prepare a recommendation for my approval.';
export default function Workspace({email,health}) {
  const nav=useNavigate();
  const [selected,setSelected]=useState(()=>sessionStorage.getItem('ig.invoice') || '');
  const [goal,setGoal]=useState(()=>sessionStorage.getItem('ig.goal') || defaultGoal);
  const [busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[version,bump]=useState(0);
  const upload=useRef(),lock=useRef(false),request=useRef(null);
  const {data:invoices,error:loadError}=useLoad(()=>email?api('/invoices'):Promise.resolve([]),[email,version],[]);
  const sample=samples.find(x=>x.id===selected);
  function select(id){setSelected(id);sessionStorage.setItem('ig.invoice',id);setError('');}
  async function act(name,fn) {
    if(lock.current)return;
    if(!email){nav('/login',{state:{from:'/'}});return;}
    lock.current=true;setBusy(name);setError('');setNotice('');
    try{await fn();}catch(e){setError(e.message);}finally{lock.current=false;setBusy('');}
  }
  async function run(){
    if(!selected){setError('Choose an invoice from the sample library or upload a CSV.');return;}
    if(goal.trim().length<5){setError('Enter an investigation goal of at least five characters.');return;}
    await act('Starting',async()=>{
      if(!health?.aiConfigured) throw new Error('AI not configured. Set OPENAI_API_KEY on the backend.');
      if(sample && !invoices.some(i=>i.id===selected))await post('/samples');
      const payload={invoiceId:selected,goal:goal.trim()};
      const key=JSON.stringify(payload);
      if(request.current?.key!==key) request.current={key,id:crypto.randomUUID()};
      const saved=await post('/runs',{...payload,requestId:request.current.id});nav('/runs/'+saved.id);
    });
  }
  async function importCsv(file){
    if(!file)return;
    await act('Uploading',async()=>{
      if(!file.name.toLowerCase().endsWith('.csv') || file.size>65536)throw new Error('Choose a .csv file up to 64 KiB.');
      const result=await post('/uploads',{csv:await file.text()});bump(n=>n+1);select(result.ids[0]);setNotice(result.inserted+' new invoice records imported.');
    });
    if(upload.current)upload.current.value='';
  }
  const choices=[...invoices];
  for(const s of samples)if(!choices.some(i=>i.id===s.id)) choices.push({...s,item:s.title});
  return <><header className="pagehead"><div><span className="eyebrow"><i/> 3-Way Invoice Reconciliation</span><h1>Reconcile invoices with precision.</h1><p>Upload an invoice, verify order and delivery quantities, and resolve differences in one workspace.</p></div></header>
    <div className="studio-desk"><section className="panel composer"><div className="panel-title"><div className="heading-icon"><span className="step-badge">1</span><h2>Upload &amp; configure check</h2></div></div>
      <div className="config-grid"><div className="upload-dropzone" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!busy)importCsv(e.dataTransfer.files[0]);}}><FileText/><div><strong>{selected || 'Choose an invoice CSV'}</strong><small>Drop a CSV here or select a sample below</small></div><button className="secondary" disabled={!!busy} onClick={()=>email?upload.current.click():nav('/login')}>Browse</button></div><div className="invoice-field"><label htmlFor="invoice">Invoice record</label><div className="selectwrap"><FileText size={17}/><select id="invoice" value={selected} onChange={e=>select(e.target.value)}><option value="">Select an invoice</option>{choices.map(i=><option key={i.id} value={i.id}>{i.id} · {samples.find(s=>s.id===i.id)?.title || i.item}</option>)}</select><ChevronDown size={15}/></div></div>
      <div className="goal-field"><label htmlFor="goal">Investigation goal</label><textarea id="goal" maxLength={1000} rows={3} value={goal} onChange={e=>{setGoal(e.target.value);sessionStorage.setItem('ig.goal',e.target.value)}}/></div></div>
      <div className="actionrow"><button className="primary" disabled={!!busy} onClick={run}><Play size={15} fill="currentColor"/>{busy==='Starting'?'Starting…':'Run investigation'}</button><input ref={upload} type="file" accept=".csv,text/csv" hidden onChange={e=>importCsv(e.target.files[0])}/></div>
      <details className="template"><summary>CSV template and limits</summary><p>INR · One line per invoice · Up to 50 rows and 64 KiB. Use whole quantities and up to two decimal places for unit prices.</p><code>record_id, invoice_no, supplier_id, po_id, item, quantity, unit_price_inr, currency, description</code><a href="/examples/template.csv" download><Download size={14}/>Download template</a></details>
      <Notice message={error || loadError}/>{notice && <p role="status" className="success">{notice}</p>}
    </section><section className="panel library"><div className="panel-title"><div className="heading-icon"><Layers/><h2>Sample library</h2></div><span className="chip">Synthetic</span></div>
      <div className="sample-list">{samples.map((s,i)=><div key={s.id} className={'sample '+(s.id===selected?'selected':'')}><button onClick={()=>select(s.id)} aria-pressed={s.id===selected}><span className={'recordicon type'+i}><FileText size={19}/></span><span><strong>{s.title}</strong><small>{s.id} <b>·</b> {s.supplier}</small></span></button><a href={'/examples/'+s.slug+'.csv'} download aria-label={'Download '+s.title+' CSV'}><Download size={15}/></a></div>)}</div>
      <button className="loadlink" disabled={!!busy} onClick={()=>act('Loading',async()=>{await post('/samples');bump(v=>v+1);if(!selected)select('INV-102');setNotice('Four synthetic scenarios are available in your workspace.');})}><Database size={14}/>{busy==='Loading'?'Loading…':'Load sample records'}<ArrowRight size={14}/></button>
    </section></div><Pipeline/><section className="empty-trace"><div className="empty-icon"><FolderOpen size={23}/></div><div><h3>Investigation trace</h3><p>Start a run to see the generated plan, tool calls and cited evidence.</p></div><Link to="/history">History <ChevronRight size={15}/></Link></section></>;
}
