import { z } from 'zod';

export const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);
export const integer = z.int().nonnegative();
const quantity = z.int().min(1).max(1_000_000);
const unitPrice = z.int().min(1).max(100_000_000);
const label = z.string().trim().min(1).max(160);
const common = { id, supplier_id: id, item: label };
export const records = {
  invoices: z.strictObject({ ...common, po_id: id, invoice_no: label, quantity, unit_paise: unitPrice,
    currency: z.literal('INR'), description: z.string().max(500), source: z.enum(['sample','upload','history']) }),
  suppliers: z.strictObject({ id, name: label }),
  purchase_orders: z.strictObject({ ...common, quantity, unit_paise: unitPrice, currency: z.literal('INR') }),
  delivery_records: z.strictObject({ id, po_id: id, item: label, quantity })
};
export const ref = (table, row) => table + '/' + row.id;
export const evidenceId = z.string().regex(/^(invoices|suppliers|purchase_orders|delivery_records)\/[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);
export const kinds = ['quantity_mismatch','price_mismatch','possible_duplicate','missing_delivery','missing_order','missing_supplier','ambiguous_match','unsupported_allocation'];
export const finding = z.strictObject({ kind: z.enum(kinds), evidenceIds: z.array(evidenceId).min(1).max(100) });
export const calculation = z.strictObject({
  findings: z.array(finding), evidenceIds: z.array(evidenceId), amountPaise: integer.nullable(),
  billed: quantity, delivered: integer.nullable(), billedUnitPaise: unitPrice,
  orderUnitPaise: unitPrice.nullable(), excessQuantityPaise: integer.nullable(), priceVariancePaise: integer.nullable(),
  clarification: z.boolean()
});

// Each component covers a disjoint set of units. Missing or unallocatable records never imply zero deliveries.
export function reconcile({ invoice, supplier, order, deliveries, previous, allocation }) {
  const invoiceRef = ref('invoices', invoice);
  const orderRefs = order ? [ref('purchase_orders', order)] : [];
  const unique = [...new Map(deliveries.map(row => [row.id, row])).values()];
  const deliveryRefs = unique.map(row => ref('delivery_records', row));
  const findings = [];
  function add(kind, refs) { findings.push({ kind, evidenceIds: [...new Set([invoiceRef, ...refs])].sort() }); }
  if (!supplier) add('missing_supplier', []);
  if (!order) add('missing_order', []);
  if (order && !unique.length) add('missing_delivery', orderRefs);
  if (order && (order.supplier_id !== invoice.supplier_id || order.item !== invoice.item ||
    unique.some(row => row.item !== invoice.item))) add('ambiguous_match', [...orderRefs, ...deliveryRefs]);
  if (allocation.length) add('unsupported_allocation', [...orderRefs, ...allocation.map(row => ref('invoices', row))]);
  if (previous.length) add('possible_duplicate', previous.map(row => ref('invoices', row)));
  const clarification = findings.some(f => f.kind !== 'possible_duplicate');
  const delivered = unique.length ? unique.reduce((n, row) => n + row.quantity, 0) : null;
  let excessQuantityPaise = null, priceVariancePaise = null;
  if (order && supplier && order.supplier_id === invoice.supplier_id && order.item === invoice.item &&
      invoice.unit_paise !== order.unit_paise) add('price_mismatch', orderRefs);
  if (!clarification) {
    const excess = Math.max(0, invoice.quantity - delivered);
    excessQuantityPaise = excess * invoice.unit_paise;
    priceVariancePaise = (invoice.quantity - excess) * Math.max(0, invoice.unit_paise - order.unit_paise);
    if (excess) add('quantity_mismatch', [...orderRefs, ...deliveryRefs]);
  }
  const evidenceIds = [...new Set([invoiceRef, ...orderRefs, ...deliveryRefs, ...(supplier ? [ref('suppliers', supplier)] : []),
    ...findings.flatMap(f => f.evidenceIds)])].sort();
  return calculation.parse({ findings, evidenceIds, billed: invoice.quantity, delivered,
    billedUnitPaise: invoice.unit_paise, orderUnitPaise: order?.unit_paise ?? null,
    excessQuantityPaise, priceVariancePaise, amountPaise: clarification || previous.length ? null : excessQuantityPaise + priceVariancePaise, clarification });
}

export class PublicError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export class Escalation extends PublicError {
  constructor(message) { super(409, message); }
}
export const fieldNames = ['record_id','invoice_no','supplier_id','po_id','item','quantity','unit_price_inr','currency','description'];
