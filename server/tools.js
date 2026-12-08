import { z } from 'zod';
import { records, evidenceId, finding, calculation, reconcile, ref, Escalation, PublicError } from './domain.js';
const empty = z.strictObject({});
const recordEnvelope = z.strictObject({ id:evidenceId, record:z.union(Object.values(records)) });
const snapshots = z.array(recordEnvelope);
export const permissions = {
  intake:['read_invoice','lookup_supplier'],
  investigation:['read_invoice','lookup_supplier','lookup_purchase_order','lookup_delivery_records','find_previous_invoices','calculate_line_variance'],
  verification:['get_evidence_record','find_previous_invoices','calculate_line_variance']
};
export const toolSchemas = {
  read_invoice:[empty,records.invoices,'Read the invoice selected by the authenticated owner.'],
  lookup_supplier:[empty,records.suppliers.nullable(),'Look up the exact supplier ID on the invoice.'],
  lookup_purchase_order:[empty,records.purchase_orders.nullable(),'Fetch the invoice’s referenced purchase order.'],
  lookup_delivery_records:[empty,z.array(records.delivery_records),'Fetch delivery records for its order.'],
  find_previous_invoices:[empty,z.strictObject({previous:z.array(records.invoices),allocation:z.array(records.invoices)}),'Find other invoices with the same supplier and invoice number, plus other allocations on this order.'],
  calculate_line_variance:[empty,calculation,'Re-read the underlying records, compute integer-paise variances and return the applicable finding kinds and their evidence references.'],
  get_evidence_record:[z.strictObject({ids:z.array(evidenceId).min(1).max(100)}),snapshots,'Retrieve fresh database copies of cited evidence by exact reference, including invoice, supplier, order and deliveries.']
};
export function modelTools(agent) {
  return permissions[agent].map(name => ({type:'function',function:{name,description:toolSchemas[name][2],
    parameters:z.toJSONSchema(toolSchemas[name][0],{target:'draft-7'}),strict:true}}));
}

export function createTools({store,owner,run,event,signal,evidence}) {
  const seen = new Map();
  const remember = (table,row) => {
    if (!row) return null;
    const valid = records[table].parse(row);
    evidence[ref(table,valid)] = valid;
    return valid;
  };
  const one = async (table,id) => remember(table,await store.record(owner,table,id));
  const many = async (table,filters,except) => (await store.related(owner,table,filters,except)).map(row => remember(table,row));
  async function invoke(name,args) {
    if (name === 'get_evidence_record') {
      const list = [];
      for (const id of new Set(args.ids)) {
        signal.throwIfAborted();
        if (!Object.hasOwn(evidence,id)) throw new PublicError(400,'Unknown evidence reference.');
        const [table,key] = id.split('/');
        const record = await one(table,key);
        if (!record) throw new Escalation('Previously retrieved evidence is unavailable.');
        list.push({id,record});
      }
      return list;
    }
    const invoice = await one('invoices',run.invoice_id);
    if (!invoice) throw new Escalation('Selected invoice unavailable.');
    const supplier = () => one('suppliers',invoice.supplier_id);
    const order = () => one('purchase_orders',invoice.po_id);
    const deliveries = () => many('delivery_records',{po_id:invoice.po_id});
    async function history() {
      const [previous,allocation] = await Promise.all([
        many('invoices',{supplier_id:invoice.supplier_id,invoice_no:invoice.invoice_no},invoice.id),
        many('invoices',{po_id:invoice.po_id},invoice.id)]);
      return {previous,allocation};
    }
    switch(name) {
      case 'read_invoice': return invoice;
      case 'lookup_supplier': return supplier();
      case 'lookup_purchase_order': return order();
      case 'lookup_delivery_records': return deliveries();
      case 'find_previous_invoices': return history();
      case 'calculate_line_variance': {
        const [s,o,d,h] = await Promise.all([supplier(),order(),deliveries(),history()]);
        return reconcile({invoice,supplier:s,order:o,deliveries:d,...h});
      }
    }
  }
  return {seen, async execute(agent,name,raw) {
    signal.throwIfAborted();
    const start=Date.now();
    let args=null, observation, failure;
    try {
      if (!permissions[agent].includes(name)) throw new PublicError(400,'Tool unavailable to this agent.');
      const [input,output] = toolSchemas[name];
      args=input.parse(JSON.parse(raw));
      observation=output.parse(await invoke(name,args));
    } catch(e) {
      failure=e;
      observation={error:e instanceof PublicError ? e.message : 'Invalid tool input or record shape.'};
    }
    await event(agent,'tool',{name:permissions[agent].includes(name)?name:'unavailable',args,result:observation,
      success:!failure,durationMs:Date.now()-start});
    if (failure instanceof Escalation || failure?.status === 503) throw failure;
    if (!failure) seen.set(name,observation);
    return observation;
  }};
}
export function sameFindings(proposed, expected) {
  const key = f => [f.kind,...new Set(f.evidenceIds.slice().sort())].join('|');
  return JSON.stringify(z.array(finding).parse(proposed).map(key).sort()) === JSON.stringify(expected.map(key).sort());
}
