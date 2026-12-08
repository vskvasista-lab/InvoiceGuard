// Test-only adapter. Every reported tool result still comes from the production tool executor.
import { randomUUID } from 'node:crypto';
export function fixtureProvider(mode='normal') {
  let sequence=0,attempts=0;
  function calls(specs){return {role:'assistant',content:null,tool_calls:specs.map(([name,args={}])=>({
    id:'call_'+randomUUID(),type:'function',function:{name,arguments:JSON.stringify(args)}
  }))};}
  return async ({agent,messages})=>{
    if(mode==='auth-error')throw Object.assign(new Error('Provider fixture'),{status:401});
    if(mode==='exhausted')throw Object.assign(new Error('Credit fixture'),{status:429,code:'credit_balance_exhausted'});
    if(mode==='transient' && attempts++<2)throw Object.assign(new Error('Rate fixture'),{status:429});
    if(mode==='tool-limit')return calls(Array.from({length:9},()=>['read_invoice']));
    if(mode==='call-limit')return calls([['read_invoice']]);
    if(mode==='bad-output')return {role:'assistant',content:'invalid JSON'};
    const context=JSON.parse(messages[1].content);
    const observations=new Map();
    for(const turn of messages.filter(m=>m.tool_calls)){
      for(const c of turn.tool_calls){
        const result=messages.find(m=>m.tool_call_id===c.id);
        if(result)observations.set(c.function.name,JSON.parse(result.content));
      }
    }
    if(!observations.size) {
      if(agent==='intake')return calls([['read_invoice'],['lookup_supplier']]);
      if(agent==='investigation')return calls([['lookup_purchase_order'],['lookup_delivery_records'],['find_previous_invoices'],['calculate_line_variance']]);
      return calls([['get_evidence_record',{ids:context.evidenceIds}],['find_previous_invoices'],['calculate_line_variance']]);
    }
    let output;
    if(agent==='intake') output={plan:['intake','investigation','verification'].map((a,i)=>({agent:a,task:['Validate invoice','Reconcile source records','Independently verify evidence'][i]})),handoff:'Invoice and supplier lookup completed.',questions:[]};
    else if(agent==='investigation')output={findings:mode==='unsupported-finding'?[]:observations.get('calculate_line_variance').findings,handoff:'Invoice, order, deliveries and history reconciled.'};
    else {
      const c=observations.get('calculate_line_variance');
      const revise=mode==='always-revise' || (mode==='revise' && sequence++===0);
      output={verdict:revise?'revise':c.clarification?'clarify':'accept',feedback:revise?'Recheck the source references.':'Records and arithmetic independently checked.',
        recommendation:c.clarification?'Request the missing or ambiguous records.':'Review the cited records before authorizing the invoice.'};
    }
    return {role:'assistant',content:JSON.stringify(output)};
  };
}
