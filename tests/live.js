// Explicit opt-in. Calls the real backend provider and persists synthetic records in the configured Supabase project.
import dotenv from 'dotenv';
import { randomUUID, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { makeStore } from '../server/store.js';
import { createProvider } from '../server/agents.js';
dotenv.config({path:fileURLToPath(new URL('../server/.env',import.meta.url)),quiet:true});
const env=process.env;
if(!env.GEMINI_API_KEY && !env.OPENAI_API_KEY)throw Error('Live test needs GEMINI_API_KEY or OPENAI_API_KEY');
for(const k of ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','JWT_SECRET'])if(!env[k])throw Error('Live test needs backend setting '+k);
const app=createApp({store:makeStore(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY),
  provider:createProvider(env),secret:env.JWT_SECRET,origins:[]});
const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
const base='http://127.0.0.1:'+server.address().port+'/api';let token='';
async function request(path,body){
  const res=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const value=await res.json();if(!res.ok)throw Error('HTTP '+res.status+' '+(value.error || 'request failed'));return value;
}
try {
  const session=await request('/auth/register',{email:'live-'+randomUUID()+'@example.test',password:randomBytes(24).toString('hex')});
  token=session.token;await request('/samples',{});
  for(const invoiceId of ['INV-102','INV-104']){
    const {id}=await request('/runs',{invoiceId,goal:'Review this invoice against the order, deliveries and invoice history for my approval.',requestId:randomUUID()});
    let run;
    const until=Date.now()+210000;
    do {await pause(1500);run=await request('/runs/'+id);} while(run.status==='running' && Date.now()<until);
    console.log(JSON.stringify({mode:'live',invoiceId,id,status:run.status,modelCalls:run.snapshot.calls,
      toolEvents:run.events.filter(e=>e.type==='tool').length,amountPaise:run.snapshot.calculation?.amountPaise,message:run.message}));
    if(invoiceId==='INV-102'){
      assert.equal(run.status,'awaiting_review');assert.equal(run.snapshot.calculation.amountPaise,1000000);
      assert.ok(run.snapshot.findings.some(f=>f.kind==='quantity_mismatch' && f.evidenceIds.includes('delivery_records/GRN-102')));
      assert.ok(run.events.some(e=>e.agent==='verification' && e.payload.name==='get_evidence_record' && e.payload.success));
      await request('/runs/'+id+'/review',{action:'approve',note:'Synthetic live smoke test. Receipt and calculation checked.'});
      assert.equal((await request('/runs/'+id)).decision.action,'approve');
    }else{
      assert.equal(run.status,'needs_clarification');assert.equal(run.snapshot.calculation?.delivered,null);
      assert.equal(run.snapshot.calculation?.amountPaise,null);
    }
    assert.ok((await request('/runs')).some(r=>r.id===id));
  }
}finally{server.close();server.closeIdleConnections();}
