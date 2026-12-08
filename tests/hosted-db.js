// Real Supabase integration, without a model or agent run. Only its isolated synthetic owner receives records.
import assert from 'node:assert/strict';
import { randomUUID,randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { makeStore } from '../server/store.js';
import { createTools } from '../server/tools.js';
dotenv.config({path:fileURLToPath(new URL('../server/.env',import.meta.url)),quiet:true});
const store=makeStore(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY);
const owner=await store.addUser({email:'db-check-'+randomUUID()+'@example.test',password_hash:await bcrypt.hash(randomBytes(32).toString('hex'),12)});
await store.seed(owner.id);await store.seed(owner.id);
assert.equal((await store.invoices(owner.id)).length,4);
for(const [invoice_id,kind,amount] of [['INV-101',null,0],['INV-102','quantity_mismatch',1000000],['INV-103','possible_duplicate',null],['INV-104','missing_delivery',null]]){
  const events=[];
  const tools=createTools({store,owner:owner.id,run:{invoice_id},evidence:{},signal:AbortSignal.timeout(30000),
    event:async (agent,type,payload)=>events.push({agent,type,payload})});
  const value=await tools.execute('investigation','calculate_line_variance','{}');
  assert.equal(events[0].payload.success,true);
  assert.deepEqual(value.findings.map(f=>f.kind),kind?[kind]:[]);assert.equal(value.amountPaise,amount);
  console.log('Hosted database tool check',invoice_id,JSON.stringify({findings:value.findings.map(f=>f.kind),amountPaise:value.amountPaise,delivered:value.delivered}));
}
assert.equal(await store.record(randomUUID(),'invoices','INV-102'),null);
console.log('Owner isolation and idempotent seeding verified. No model calls in this check.');
