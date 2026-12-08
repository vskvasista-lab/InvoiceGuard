import { parse } from 'csv-parse/sync';
import { fieldNames, records, PublicError } from './domain.js';
export function parseUpload(csv) {
  if (typeof csv !== 'string' || Buffer.byteLength(csv) > 64 * 1024) throw new PublicError(400, 'CSV must be under 64 KiB.');
  let rows;
  try { rows = parse(csv, { bom:true, skip_empty_lines:true, trim:true, relax_column_count:true }); }
  catch (e) { throw new PublicError(400, 'Malformed CSV near line ' + (e.lines || 1) + '.'); }
  const header = rows.shift() || [];
  if (header.length !== fieldNames.length || fieldNames.some(key => !header.includes(key))) {
    throw new PublicError(400, 'Expected exactly these columns: ' + fieldNames.join(', '));
  }
  if (!rows.length || rows.length > 50) throw new PublicError(400, 'Upload between 1 and 50 invoice rows.');
  const seen = new Set();
  return rows.map((cells, index) => {
    const fail = message => { throw new PublicError(400, 'Row ' + (index+2) + ': ' + message); };
    if (header.length !== cells.length) fail('Wrong number of columns.');
    const row = Object.fromEntries(header.map((key, i) => [key, cells[i]]));
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(row.unit_price_inr)) fail('Use a positive INR price with up to two decimals.');
    if (!/^[1-9]\d{0,6}$/.test(row.quantity)) fail('Quantity must be a positive whole number.');
    const [rupees, paise = ''] = row.unit_price_inr.split('.');
    const data = records.invoices.safeParse({ id: row.record_id, invoice_no:row.invoice_no, supplier_id:row.supplier_id,
      po_id:row.po_id, item:row.item, quantity:Number(row.quantity), unit_paise:Number(rupees)*100+Number(paise.padEnd(2,'0')),
      currency:row.currency, description:row.description, source:'upload' });
    if (!data.success) fail(data.error.issues.map(i => i.path.join('.') + ': ' + i.message).join(', '));
    if (seen.has(data.data.id)) fail('Repeated record_id. Use one line item per invoice record.');
    seen.add(data.data.id);
    return data.data;
  });
}
