export const ALERT_HOURS = 48;
export type EmailLead = {id:string;created_at:string;status:string;owner_id:string|null;service_key:string|null;sale_closed_at:string|null;deal_value:number|string|null;utm_source:string|null;utm_medium:string|null;utm_campaign:string|null};
export function staleLeads(leads:EmailLead[], contacted:Set<string>, now:number) {
  return leads.filter(l=>l.status==='uusi' && now-Date.parse(l.created_at)>=ALERT_HOURS*3600000 && !contacted.has(l.id));
}
export function helsinkiDay(now:Date) { return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Helsinki'}).format(now); }
export function previousWeek(now:Date) {
  const day=helsinkiDay(now);const until=new Date(`${day}T12:00:00Z`);const weekday=until.getUTCDay()||7;until.setUTCDate(until.getUTCDate()-weekday);
  const since=new Date(until);since.setUTCDate(since.getUTCDate()-6);
  return {since:since.toISOString().slice(0,10),until:until.toISOString().slice(0,10)};
}
export function inWindow(timestamp:string, since:string,until:string) {const day=timestamp.length===10?timestamp:helsinkiDay(new Date(timestamp));return day>=since&&day<=until;}
export function mappedReturn(leads:EmailLead[],since:string,until:string,platform:string,keys:string[]) {
 const paid=['cpc','ppc','paid','paid_social','paid-social','paid_search','display','cpm'];
 const sources=platform==='meta'?['meta','facebook','instagram','fb','ig']:['google'];
 const wins=leads.filter(l=>l.status==='koulutukseen'&&l.sale_closed_at&&inWindow(l.sale_closed_at,since,until)&&sources.includes((l.utm_source??'').toLowerCase())&&paid.includes((l.utm_medium??'').toLowerCase())&&keys.includes(l.utm_campaign??''));
 return {revenue:wins.reduce((sum,l)=>sum+Number(l.deal_value??0),0),missing:wins.filter(l=>l.deal_value===null).length};
}
// Customer tasks (crm_customer_tasks): tasks directly on a customer, without a sales case.
export type EmailCustomerTask = {id:string;organization_id:string;owner_id:string;due_at:string;completed_at:string|null;created_at?:string};
/** Open and past its due time, oldest first. A completed task is never overdue. */
export function overdueCustomerTasks<T extends Pick<EmailCustomerTask,'id'|'due_at'|'completed_at'>>(tasks:T[], now:number):T[] {
  return tasks.filter(t=>!t.completed_at&&Date.parse(t.due_at)<now).sort((a,b)=>Date.parse(a.due_at)-Date.parse(b.due_at)||a.id.localeCompare(b.id));
}
/** Weekly digest figures: created and completed inside the Helsinki-date window, open and overdue as of now. */
export function customerTaskWeek(tasks:EmailCustomerTask[], since:string, until:string, now:number) {
  const open=tasks.filter(t=>!t.completed_at);
  return {created:tasks.filter(t=>t.created_at&&inWindow(t.created_at,since,until)).length,completed:tasks.filter(t=>t.completed_at&&inWindow(t.completed_at,since,until)).length,open:open.length,overdue:overdueCustomerTasks(open,now).length};
}
