import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { records, PublicError, Escalation } from './domain.js';

async function result(query) {
  const {data, error} = await query;
  if (!error) return data;
  if (error.code === '23505') throw new PublicError(409, 'A record with this identifier already exists.');
  if (error.code === 'P0001') throw new PublicError(409, 'This decision conflicts with the saved decision or the current run status.');
  throw new PublicError(503, 'Database request failed. Check the connection and InvoiceGuard migration.');
}
export function makeStore(url, key) {
  const resilientFetch = async (input, init={}) => {
    for (let attempt=0; ; attempt++) {
      try {
        const signal = init.signal
          ? AbortSignal.any([init.signal, AbortSignal.timeout(12000)])
          : AbortSignal.timeout(12000);
        return await fetch(input, {...init, signal});
      } catch (error) {
        if (attempt >= 2 || init.signal?.aborted) throw error;
        await delay(250 * (attempt + 1));
      }
    }
  };
  const db = createClient(url, key, {auth:{persistSession:false, autoRefreshToken:false},
    global:{fetch:resilientFetch}});
  const worker = randomUUID();
  const owned = (table, owner, cols='*') => db.from(table).select(cols).eq('owner_id',owner);
  const fields = table => Object.keys(records[table].shape).join(',');
  return {
    userById: id => result(db.from('users').select('id,email').eq('id',id).maybeSingle()),
    userByEmail: email => result(db.from('users').select('id,email,password_hash').eq('email',email).maybeSingle()),
    addUser: values => result(db.from('users').insert(values).select('id,email').single()),
    record: (owner,table,id) => result(owned(table,owner,fields(table)).eq('id',id).maybeSingle()),
    async related(owner, table, filters, except) {
      let query = owned(table,owner,fields(table));
      for (const [field,value] of Object.entries(filters)) query = query.eq(field,value);
      if (except) query = query.neq('id',except);
      const rows = await result(query.order('id').limit(65));
      if (rows.length > 64) throw new Escalation('Too many related records for a single-line investigation.');
      return rows;
    },
    async invoices(owner) {
      return result(owned('invoices',owner,fields('invoices')).neq('source','history').order('created_at',{ascending:false}).order('id').limit(200));
    },
    seed: owner => result(db.rpc('ig_seed_samples',{p_owner:owner})),
    upload: (owner,rows) => result(db.from('invoices').insert(rows.map(row => ({...row,owner_id:owner})))),
    async recover(owner) {
      const base = (status,message) => db.from('investigations').update({status,message}).eq('owner_id',owner).eq('status','running');
      await result(base('interrupted','Backend restarted. Start a new run to continue.').neq('worker',worker));
      await result(base('needs_clarification','Execution deadline reached. Inspect the preserved evidence.').lt('deadline',new Date().toISOString()));
    },
    async createRun(owner, values) {
      return result(db.from('investigations').insert({...values,owner_id:owner,worker}).select().single());
    },
    byRequest: (owner,key) => result(owned('investigations',owner).eq('request_id',key).maybeSingle()),
    run: (owner,id) => result(owned('investigations',owner).eq('id',id).maybeSingle()),
    history: owner => result(owned('investigations',owner,'id,invoice_id,goal,created_at,status,message').order('created_at',{ascending:false}).limit(100)),
    async save(owner,id,patch) {
      const row = await result(db.from('investigations').update(patch).eq('owner_id',owner).eq('id',id).eq('status','running').eq('worker',worker).select('id').maybeSingle());
      if (!row) throw new Escalation('Run is no longer active.');
    },
    event: (owner,id,event) => result(db.from('trace_events').insert({owner_id:owner,run_id:id,...event})),
    events: (owner,id) => result(owned('trace_events',owner,'id,created_at,agent,type,payload').eq('run_id',id).order('id')),
    decision: (owner,id) => result(owned('review_decisions',owner,'action,note,created_at').eq('run_id',id).maybeSingle()),
    decide: (owner,id,action,note) => result(db.rpc('ig_review',{p_owner:owner,p_run:id,p_action:action,p_note:note}))
  };
}
