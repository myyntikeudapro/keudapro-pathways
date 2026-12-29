import { contractBilling, type BillingOrder, type BillingPlan, type BillingInstallment } from './contractBilling';
import { NETVISOR_PAYMENT_TERM_DAYS } from '../../supabase/functions/_shared/netvisor/invoice';
export type QueueOrder = BillingOrder & { organization_id?: string; lead_id?: string; service_key?: string; cancelled_at?: string | null; product_id?: string | null; vat_rate?: number | string | null; vat_basis?: string | null };
export type QueueProduct = { id: string; name: string; product_code: string | null };
export type ActiveManualInvoice = { installment_id: string; invoice_number: string; invoice_date: string };
/** Shown instead of a value the workspace does not have. Nothing is filled in on the user's behalf. */
export const MISSING = 'puuttuu';
const VAT_BASIS: Record<string, string> = { yleinen: 'yleinen verokanta', koulutus_veroton: 'veroton koulutuspalvelu', kaannetty: 'käännetty verovelvollisuus', muu: 'muu peruste' };
/** What a person needs to type the invoice into Netvisor by hand, read only from existing records. */
export function invoiceFacts(o: QueueOrder, d: Pick<BillingQueueData, 'projectNumbers' | 'products'>) {
  const product = o.product_id ? d.products?.find(p => p.id === o.product_id) : undefined;
  const rate = o.vat_rate === null || o.vat_rate === undefined || o.vat_rate === '' ? NaN : Number(o.vat_rate);
  const basis = o.vat_basis ? VAT_BASIS[o.vat_basis] : undefined;
  return {
    projectNumber: d.projectNumbers?.[o.id] ? `#${d.projectNumbers[o.id]}` : MISSING,
    productCode: product?.product_code?.trim() || MISSING,
    productName: product?.name ?? null,
    vat: Number.isFinite(rate) && basis ? `${rate.toLocaleString('fi-FI')} % (${basis})` : MISSING,
    paymentTerm: `${NETVISOR_PAYMENT_TERM_DAYS} päivää netto`,
  };
}
export type InvoiceFacts = ReturnType<typeof invoiceFacts>;
export type QueueDelivery = { id:string; order_id:string; title:string; production_status?:string; production_owner_id?:string|null };
export type BillingQueueData = { orders?:QueueOrder[]; billingPlans?:BillingPlan[]; billingInstallments?:BillingInstallment[]; deliveries:QueueDelivery[]; projectNumbers?:Record<string,number>; products?:QueueProduct[]; manualInvoices?:ActiveManualInvoice[] };
export function orderBillingQueue(d:BillingQueueData,now=new Date(),filter:{ownerId?:string;service?:string}={}) {
  /* The row names whoever holds the project now: the production owner once a training exists, the order owner before that. "Own" scope matches either. */
  return (d.orders??[]).filter(o=>(!filter.ownerId||o.owner_id===filter.ownerId||d.deliveries.some(x=>x.order_id===o.id&&x.production_owner_id===filter.ownerId))&&(!filter.service||filter.service==='all'||o.service_key===filter.service)).flatMap(o=>{
    const deliveries=d.deliveries.filter(x=>x.order_id===o.id);
    const cancelled=!!o.cancelled_at||deliveries.some(x=>x.production_status==='peruttu');
    const plan=d.billingPlans?.find(p=>p.order_id===o.id);
    const state=contractBilling(o,plan,d.billingInstallments??[],now,cancelled);
    const facts=invoiceFacts(o,d);
    return state.due.map(i=>({id:i.id,orderId:o.id,deliveryId:deliveries[0]?.id??null,deliveryIds:deliveries.map(x=>x.id),title:deliveries[0]?.title??`Tilaus ${o.id.slice(0,8)}`,detail:`${d.projectNumbers?.[o.id]?`#${d.projectNumbers[o.id]} · `:''}Erä ${i.seq} · ${i.due_on} · ${Number(i.amount).toLocaleString('fi-FI')} € (alv 0 %)${deliveries.length?'':' · Toteutus ei vielä tuotannossa'}`,ownerId:deliveries.find(x=>x.production_owner_id)?.production_owner_id??o.owner_id??null,dueOn:i.due_on,amount:Number(i.amount),facts,planVersion:plan?.version??0,invoiceNumber:d.manualInvoices?.find(m=>m.installment_id===i.id)?.invoice_number??null,href:o.organization_id?`/admin/asiakkaat/${encodeURIComponent(o.organization_id)}?osio=tilaukset&tilaus=${encodeURIComponent(o.id)}`:o.lead_id?`/admin/myynti?tab=leads&asiakas=${encodeURIComponent(o.lead_id)}`:'/admin/asiakkaat'}));
  }).sort((a,b)=>a.dueOn.localeCompare(b.dueOn)||a.id.localeCompare(b.id));
}
