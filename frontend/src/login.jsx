import React,{useEffect,useRef,useState} from 'react';
import {useLocation,useNavigate} from 'react-router-dom';
import {ArrowRight,ShieldCheck} from 'lucide-react';
import {Notice,post} from './core.jsx';

let sdk;
function loadGoogle(){
  if(window.google?.accounts?.id)return Promise.resolve(window.google.accounts.id);
  if(!sdk)sdk=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://accounts.google.com/gsi/client';
    script.async=true;
    script.onload=()=>resolve(window.google.accounts.id);
    script.onerror=()=>{script.remove();sdk=null;reject(new Error('Google sign-in could not load. Refresh to retry.'));};
    document.head.appendChild(script);
  });
  return sdk;
}

export default function Login({onSession,health,healthError}){
  const location=useLocation(),navigate=useNavigate();
  const register=location.pathname==='/signup';
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [confirmation,setConfirmation]=useState(null);
  const host=useRef(null),pending=useRef(false),callback=useRef(null);
  async function authenticate(endpoint,fields){
    if(pending.current)return;
    pending.current=true;setBusy(true);setError('');
    try{
      const session=await post('/auth/'+endpoint,fields);
      if(session.receipt){try{localStorage.setItem('ig.googleReceipt',session.receipt);}catch{/* Browser storage is optional. */}}
      onSession(session);
      navigate(location.state?.from || (new URLSearchParams(location.search).get('next')==='investigate'?'/investigate':'/'),{replace:true});
    }catch(e){
      if(endpoint==='google' && e.code==='confirm_password'){
        setConfirmation({email:e.email,credential:fields.credential});
      }else setError(e.message);
    }
    finally{pending.current=false;setBusy(false);}
  }
  callback.current=({credential})=>{
    let receipt;
    try{receipt=localStorage.getItem('ig.googleReceipt') || undefined;}catch{/* Storage unavailable. */}
    authenticate('google',{credential,receipt});
  };
  const clientId=health?.googleClientId;
  useEffect(()=>{
    let active=true;
    const element=host.current;
    if(clientId && element)loadGoogle().then(id=>{
      if(!active)return;
      id.initialize({client_id:clientId,callback:reply=>{if(active)callback.current(reply);}});
      id.renderButton(element,{theme:'outline',size:'large',shape:'rectangular',text:register?'signup_with':'signin_with',width:Math.min(350,element.clientWidth)});
    }).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;element?.replaceChildren();};
  },[clientId,register,confirmation]);
  function switchPage(){
    setError('');
    navigate((register?'/login':'/signup')+location.search,{state:location.state});
  }
  if(confirmation)return <section className="auth panel" aria-busy={busy}>
    <div className="brandmark"><ShieldCheck/></div>
    <h1>Confirm your account</h1>
    <p>Google verified {confirmation.email}. Enter your existing InvoiceGuard password to open your workspace and remember Google sign-in on this browser for 30 days.</p>
    <form onSubmit={e=>{e.preventDefault();authenticate('google',{credential:confirmation.credential,password:new FormData(e.currentTarget).get('password')});}}>
      <label htmlFor="confirm-password">InvoiceGuard password</label>
      <input autoFocus id="confirm-password" name="password" type="password" autoComplete="current-password" required maxLength={72}/>
      <button className="primary" disabled={busy}>Continue with Google <ArrowRight size={16}/></button>
    </form>
    <button className="textlink" disabled={busy} onClick={()=>{setConfirmation(null);setError('');}}>Back to sign in</button>
    <Notice message={error}/>
  </section>;
  return <section className="auth panel" aria-busy={busy}>
    <div className="brandmark"><ShieldCheck/></div>
    <h1>{register?'Create an account':'Sign in'}</h1>
    <p>{register?'Create your private invoice review workspace.':'Reopen your investigations and review decisions.'}</p>
    <div className="google-control"><div ref={host}/>{!clientId && <button disabled className="google-placeholder">{register?'Sign up with Google':'Sign in with Google'}</button>}</div>
    {!clientId && <small className="google-status">{healthError?'The sign-in service is unavailable. Retrying the connection…':health?'Google sign-in needs configuration. Email access is available below.':'Checking Google availability…'}</small>}
    <div className="auth-divider"><span>or use email</span></div>
    <form onSubmit={e=>{e.preventDefault();authenticate(register?'register':'login',Object.fromEntries(new FormData(e.currentTarget)));}}>
      <label htmlFor="email">Email address</label><input id="email" name="email" type="email" autoComplete="email" required maxLength={254}/>
      <label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete={register?'new-password':'current-password'} required minLength={8} maxLength={72}/>
      {register && <small>Use at least 8 characters.</small>}
      <button className="primary" disabled={busy}>{busy?'Please wait…':register?'Create account':'Sign in'}<ArrowRight size={16}/></button>
    </form>
    <button className="textlink" disabled={busy} onClick={switchPage}>{register?'Already registered? Sign in':'New to InvoiceGuard? Create an account'}</button>
    <Notice message={error}/>
    {health && (!health.databaseConfigured || !health.authConfigured) && <p className="config-hint">Configure Supabase and JWT_SECRET on the backend to enable accounts.</p>}
  </section>;
}
