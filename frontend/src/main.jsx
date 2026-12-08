import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Routes,Route,NavLink,Link,useNavigate,useLocation,Navigate} from 'react-router-dom';
import {ShieldCheck,LayoutDashboard,History as HistoryIcon,BookOpen,ArrowRight,LogIn,LogOut,Menu,ChevronRight,Database,Activity,FileText,LockKeyhole,PanelLeft,Network} from 'lucide-react';
import Workspace from './workspace.jsx';
import Run from './run.jsx';
import {api,post,useLoad,Pipeline,Notice,date,Tag,human} from './core.jsx';
import './style.css';
import './studio.css';

function Login({onSession,health}) {
  const [register,toggle]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const nav=useNavigate(),loc=useLocation();
  async function submit(e){
    e.preventDefault();setBusy(true);setError('');
    try{const values=Object.fromEntries(new FormData(e.target));const session=await post('/auth/'+(register?'register':'login'),values);onSession(session);nav(loc.state?.from || (new URLSearchParams(loc.search).get('next')==='investigate'?'/investigate':'/'));}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <section className="auth panel"><div className="brandmark"><ShieldCheck size={28}/></div><h1>{register?'Create an account':'Sign in'}</h1><p>Access your private investigation workspace.</p><form onSubmit={submit}><label htmlFor="email">Email address</label><input id="email" name="email" type="email" autoComplete="email" required maxLength={254}/><label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete={register?'new-password':'current-password'} required minLength={8} maxLength={72}/>{register && <small>Use at least 8 characters.</small>}<button className="primary" disabled={busy}>{busy?'Please wait…':register?'Create account':'Sign in'}<ArrowRight size={16}/></button></form><button className="textlink" onClick={()=>{toggle(!register);setError('');}}>{register?'Already registered? Sign in':'New to InvoiceGuard? Create an account'}</button><Notice message={error}/>{health && (!health.databaseConfigured || !health.authConfigured) && <p className="config-hint">Local setup required. Configure Supabase and JWT_SECRET in server/.env to enable accounts.</p>}</section>;
}
function HistoryPage({email}) {
  const {data,error,loading}=useLoad(()=>email?api('/runs'):Promise.resolve([]),[email],[]);
  return <><header className="pagehead"><div><span className="eyebrow"><i/> SAVED RECORDS</span><h1>Investigation history</h1><p>Reopen a run to inspect its evidence, trace and review decision.</p></div></header><section className="panel"><h2>Saved investigations</h2><Notice message={error}/>{loading?<p>Loading history…</p>:data.length?data.map(r=><Link className="historyrow" to={'/runs/'+r.id} key={r.id}><FileText/><span><strong>{r.invoice_id}</strong><small>{date(r.created_at)} · {r.goal}</small></span><Tag>{human(r.status)}</Tag><ChevronRight size={15}/></Link>):<div className="history-empty"><HistoryIcon/><h3>{email?'No saved investigations':'Sign in to view history'}</h3><p>{email?'Completed and interrupted runs will appear here.':'Your investigations and review decisions are private.'}</p><Link className="secondary" to={email?'/':'/login'}>{email?'Open workspace':'Sign in'}<ArrowRight size={15}/></Link></div>}</section></>;
}
function Guide(){
  return <><header className="pagehead"><div><span className="eyebrow"><i/> WORKSPACE GUIDE</span><h1>How it works</h1><p>Follow one supplier invoice from intake to a recorded decision.</p></div></header><Pipeline/><section className="panel block guide"><h2>Review an invoice</h2><ol><li><strong>Choose the records.</strong> Load the four synthetic scenarios or upload an INR invoice CSV with exact supplier and order IDs. Each investigation covers one single-line invoice.</li><li><strong>Set the goal.</strong> Run the investigation and inspect the intake plan. Expand tool events for the actual database observations and calculation results.</li><li><strong>Check the verification.</strong> The verifier retrieves source records again and can request one correction. Missing delivery evidence leaves the amount undetermined.</li><li><strong>Record your decision.</strong> Approve, reject or ask for clarification after verification. History preserves the evidence and decision.</li></ol><Link className="textlink" to="/">Open workspace <ArrowRight size={15}/></Link></section></>;
}
function StudioHome(){useEffect(()=>{location.replace('/')},[]);return null;}
function App(){
  const [email,setEmail]=useState(()=>sessionStorage.getItem('ig.email') || ''),[menu,setMenu]=useState(false);
  const [texture,setTexture]=useState(()=>localStorage.getItem('ig.texture') || 'mesh');
  const [paused,setPaused]=useState(()=>localStorage.getItem('ig.motion')==='paused' || window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const loc=useLocation(),nav=useNavigate();
  const {data:health,error}=useLoad(()=>api('/health'),[],null,15000);
  const signout=()=>{['ig.token','ig.email','ig.goal','ig.invoice'].forEach(k=>sessionStorage.removeItem(k));setEmail('');nav('/login');};
  useEffect(()=>{window.addEventListener('ig:expired',signout);return()=>window.removeEventListener('ig:expired',signout);},[]);
  useEffect(()=>setMenu(false),[loc.pathname]);
  const links=[['/','Workspace',LayoutDashboard],['/history','History',HistoryIcon],['/guide','How it works',BookOpen]];
  const current=links.find(([path])=>path===loc.pathname)?.[1] || (loc.pathname==='/login'?'Account':'Investigation');
  return <div className="shell"><div aria-hidden="true" className={"studio-texture texture-mode-"+texture+(paused?" texture-paused":"")}/><div aria-hidden="true" className="grain-layer"/>{menu && <button className="scrim" aria-label="Close navigation" onClick={()=>setMenu(false)}/>}<aside className={menu?'open':''}><Link className="brand" to="/"><span className="brandmark"><ShieldCheck/></span>Invoice<span className="brand-light">Guard</span></Link><div className="navlabel">NAVIGATION</div><nav>{links.map(([path,name,Icon])=><NavLink to={path} end key={path}><Icon size={18}/>{name}</NavLink>)}</nav>
  <div className="connections"><div className="navlabel">CONNECTIONS</div><div><Activity size={15}/><span>OpenAI</span><i className={health?.aiConfigured?'on':'off'}/></div><small>{error?'Status unavailable':health?(health.aiConfigured?'Configured':'AI not configured'):'Checking…'}</small><div><Database size={15}/><span>Database</span><i className={health?.databaseConfigured?'on':'off'}/></div><small>{error?'Status unavailable':health?(health.databaseConfigured?'Configured':'Database not configured'):'Checking…'}</small></div></aside>
  <div className="main"><header className="topbar"><button className="mobile-menu" aria-label="Open navigation" onClick={()=>setMenu(true)}><Menu size={19}/></button><span className="crumb"><PanelLeft size={16}/>InvoiceGuard <ChevronRight size={13}/><b>{current}</b></span><div className="texture-controls" role="group" aria-label="Background texture">{[['mesh','Mesh'],['scanlines','Scanlines'],['crosshatch','Hatch']].map(([key,label])=><button key={key} aria-pressed={texture===key} onClick={()=>{setTexture(key);localStorage.setItem('ig.texture',key)}}>{label}</button>)}<button aria-label={paused?'Resume texture':'Pause texture'} onClick={()=>{setPaused(!paused);localStorage.setItem('ig.motion',paused?'playing':'paused')}}>{paused?'▷':'Ⅱ'}</button></div><div className="topright"><Tag tone={error?'bad':health?'live':''}>{error?'API offline':health?'API online':'Connecting'}</Tag>{email?<button className="account" title={'Sign out '+email} onClick={signout}>{email.split('@')[0]} <LogOut size={14}/></button>:<Link className="account" to="/login">Sign in <LogIn size={14}/></Link>}</div></header>
  <main><Routes><Route path="/" element={<StudioHome/>}/><Route path="/investigate" element={<Workspace email={email} health={health}/>}/><Route path="/history" element={<HistoryPage email={email}/>}/><Route path="/guide" element={<Guide/>}/><Route path="/login" element={<Login health={health} onSession={({email,token})=>{sessionStorage.setItem('ig.token',token);sessionStorage.setItem('ig.email',email);setEmail(email);}}/>}/><Route path="/runs/:id" element={email?<Run/>:<Navigate to="/login" state={{from:loc.pathname}} replace/>}/><Route path="*" element={<Navigate to="/" replace/>}/></Routes></main></div></div>;
}
createRoot(document.getElementById('root')).render(<BrowserRouter><App/></BrowserRouter>);
