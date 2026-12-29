import { ListExport } from '@/components/admin/ListExport';
import { useOpenCustomerTasks } from '@/hooks/useCustomerTasks';
import { usePipelineOrders } from '@/hooks/usePipelineOrders';
import { WorkspaceNav } from '@/components/admin/WorkspaceNav';
import { useMemo, useState, type ReactNode } from "react";
import { Navigate, Link, useLocation, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { MarketingAgents } from '@/components/admin/MarketingAgents';
import { MarketingAudiences } from '@/components/admin/MarketingAudiences';
import { reviewFigures } from '@/lib/marketingReview';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, RefreshCw, Layers, CalendarDays, BarChart3, Inbox, Users, Eye, Target, Clock, GraduationCap } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { SEO } from "@/components/seo/SEO";
import { CrmLeads, TasksPanel, SalesPanel, CampaignPanel } from '@/components/admin/CrmWorkspace';
import { readAll, orderedFunnel, paidPlatform, normalizeCampaign } from '@/lib/crm';
import type { Lead, TeamMember } from '@/lib/crm';
import { DailyPanel, OffersPanel } from '@/components/admin/SalesOperations';
import { campaignReturn } from '@/lib/salesOperations';
import { EmailAutomationPanel } from '@/components/admin/EmailAutomationPanel';
import { SalesGoalsPanel } from '@/components/admin/SalesGoalsPanel';
import { OperationsQueue } from '@/components/admin/OperationsQueue';
import { ILMASTOINTI_M1 } from '@/data/ilmastointiM1';
import { SalesActionBar } from '@/components/admin/SalesActions';
import { useConflictCounts } from '@/hooks/useConflictCounts';
import { salesKpis, filterByOwner } from '@/lib/salesKpis';
import { useProductLists, useProductRefs } from '@/components/admin/catalogData';
import { filterLeadsByCategory, outsideLeadIds, outsideOffer, sortList } from '@/lib/productClassification';
import { SALES_PATH, MARKETING_PATH, SETTINGS_PATH, SALES_TABS, MARKETING_TABS, SETTINGS_TABS, legacyMarketingRedirect, type WorkspaceArea } from '@/lib/workspaceRoutes';
import { money } from '@/lib/crm';

type Ev = { session_id: string; event: string; path: string | null; utm_source: string | null; utm_campaign: string | null; utm_medium: string | null; device: string | null; props: Record<string, unknown>; created_at: string };


const nf = new Intl.NumberFormat("fi-FI");
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "–");
const fmt = (iso: string) => new Intl.DateTimeFormat("fi-FI", { timeZone: "Europe/Helsinki", day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const label = (s: string | null) => ({ig:"instagram",fb:"facebook"}[s?.toLowerCase() ?? ""] ?? s?.toLowerCase()) || "suora / tuntematon";
const EVENT_NAMES: Record<string, string> = {
  assessment_opened: "Avasi kartoituksen", assessment_step1_completed: "Täytti kartoituksen vaiheen 1", assessment_submitted: "Lähetti kartoituksen",
  assessment_failed: "Kartoituksen lähetys epäonnistui", assessment_phone_clicked: "Klikkasi puhelinnumeroa", assessment_email_clicked: "Klikkasi sähköpostia",
  lead_submitted: "Jätti yhteydenoton", keuda_external_opened: "Siirtyi maksulliseen koulutukseen", course_selected: "Valitsi koulutuksen",
  course_registration_click: "Klikkasi ilmoittautumista", start_selected: "Valitsi aloituksen", muutosturva_path_selected: "Valitsi asiointipolun",
  ai_assessment_start: "Aloitti tekoälytestin", ai_assessment_complete: "Suoritti tekoälytestin", organization_ai_cta: "Organisaation tekoäly-CTA",
};

function countBy<T>(rows: T[], key: (r: T) => string | null | undefined, unique?: (r: T) => string) {
  const m = new Map<string, Set<string> | number>();
  rows.forEach((r, i) => {
    const k = key(r);
    if (!k) return;
    if (unique) {
      const s = (m.get(k) as Set<string>) ?? new Set<string>();
      s.add(unique(r));
      m.set(k, s);
    } else m.set(k, ((m.get(k) as number) ?? 0) + 1);
    void i;
  });
  return [...m.entries()].map(([k, v]) => [k, typeof v === "number" ? v : v.size] as [string, number]).sort((a, b) => b[1] - a[1]);
}

const SERVICES: Record<string, { label: string; short: string; paths: string[] | null; leadSource?: string; steps: [string, string][] }> = {
  all: { label: "Kaikki palvelut", short: "Koko sivusto", paths: null, steps: [["Kävi sivustolla", "page_view"], ["Jätti yhteydenoton", "lead_submitted"]] },
  muutosturva: { label: "Muutosturva", short: "/muutosturva", paths: ["/muutosturva"], leadSource: "muutosturva-kartoitus", steps: [["Kävi Muutosturva-sivulla", "page_view"], ["Avasi kartoituksen", "assessment_opened"], ["Täytti vaiheen 1", "assessment_step1_completed"], ["Lähetti kartoituksen", "assessment_submitted"]] },
  kasvu: { label: "Kasvu", short:"/kasvu", paths:["/kasvu"], steps:[["Kävi sivulla","page_view"],["Jätti yhteydenoton","lead_submitted"]] },
  hub: {label:"Hub",short:"/hub",paths:["/hub","/hub/tyoelamaverkko"],steps:[["Kävi sivulla","page_view"],["Jätti yhteydenoton","lead_submitted"]]},
  osaaminen: {label:"Osaaminen",short:"/osaaminen",paths:["/osaaminen", ILMASTOINTI_M1.path],steps:[["Kävi sivulla","page_view"],["Jätti yhteydenoton","lead_submitted"]]},
  aly: { label: "Äly – tekoälypätevyydet", short: "/aly", paths: ["/aly"], steps: [["Kävi Äly-sivulla", "page_view"], ["Aloitti tekoälytestin", "ai_assessment_start"], ["Suoritti testin", "ai_assessment_complete"], ["Klikkasi ilmoittautumista", "course_registration_click"]] },
};
type AdRow = { campaign_id?: string; platform: "meta" | "google"; campaign: string; spend: number; impressions: number; clicks: number; currency: string };
const eur = (n: number) => new Intl.NumberFormat("fi-FI", { style: "currency", currency: "EUR", maximumFractionDigits: n < 100 ? 2 : 0 }).format(n);
const LEVELS: Record<string, string> = { coordinator: "AI Coordinator", manager: "AI Manager", director: "AI Director" };

function Bar({ name, value, max, sub, tone = "primary" }: { name: string; value: number; max: number; sub?: string; tone?: "primary" | "blue" | "amber" }) {
  const color = tone === "blue" ? "bg-keuda-blue" : tone === "amber" ? "bg-keuda-amber" : "bg-primary";
  return (
    <div className="space-y-1.5 min-w-0">
      <div className="flex justify-between text-sm gap-3"><span className="truncate min-w-0">{name}</span><span className="tabular-nums font-semibold shrink-0">{nf.format(value)}{sub && <span className="text-muted-foreground font-normal"> · {sub}</span>}</span></div>
      <div className="h-2 rounded-full bg-muted overflow-hidden"><div className={`h-full ${color} rounded-full transition-all`} style={{ width: `${max ? Math.max((value / max) * 100, value ? 2 : 0) : 0}%` }} /></div>
    </div>
  );
}

function Kpi({ title, value, hint, icon: Icon, accent }: { title: string; value: string; hint?: string; icon: typeof Users; accent: string }) {
  return (
    <Card className="relative overflow-hidden border-border/70 shadow-sm">
      <span className={`absolute inset-x-0 top-0 h-1 ${accent}`} />
      <CardContent className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2"><p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground leading-tight">{title}</p><Icon className="h-4 w-4 text-muted-foreground shrink-0" /></div>
        <p className="text-2xl sm:text-3xl font-semibold tabular-nums mt-2 text-keuda-blue">{value}</p>
        {hint && <p className="text-xs text-muted-foreground mt-1">{hint}</p>}
      </CardContent>
    </Card>
  );
}

function Panel({ title, desc, children, className = "" }: { title: string; desc?: string; children: ReactNode; className?: string }) {
  return (
    <Card className={`border-border/70 shadow-sm min-w-0 ${className}`}>
      <CardHeader className="pb-3 border-b bg-muted/30"><CardTitle className="text-sm font-semibold uppercase tracking-wide text-keuda-blue">{title}</CardTitle>{desc && <CardDescription className="text-xs">{desc}</CardDescription>}</CardHeader>
      <CardContent className="pt-4">{children}</CardContent>
    </Card>
  );
}

function List({ rows, empty = "Ei vielä tietoja tältä ajalta.", tone }: { rows: [string, number, string?][]; empty?: string; tone?: "primary" | "blue" | "amber" }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  const max = Math.max(...rows.map((r) => r[1]));
  return <div className="space-y-3">{rows.slice(0, 10).map(([n, v, s]) => <Bar key={n} name={n} value={v} max={max} sub={s} tone={tone} />)}</div>;
}

const AREA_TITLES: Record<WorkspaceArea, string> = { sales: 'Myynti', marketing: 'Markkinointi', settings: 'Asetukset' };
const AREA_PATHS: Record<WorkspaceArea, string> = { sales: SALES_PATH, marketing: MARKETING_PATH, settings: SETTINGS_PATH };
const TAB_LABELS: Record<WorkspaceArea, [string, string][]> = {
  sales: [['leads', 'Myyntiputki'], ['daily', 'Päivän työlista'], ['offers', 'Tarjoukset'], ['tasks', 'Tehtävät'], ['sales', 'Tulokset ja tavoitteet']],
  marketing: [['overview', 'Yleiskuva'], ['kohderyhmat', 'Kohderyhmät'], ['campaigns', 'Kampanjalinkit'], ['apurit', 'Apurit']],
  settings: [['goals', 'Tavoitteet ja asiakasjako'], ['users', 'Käyttäjät'], ['email', 'Sähköpostiautomaatiot']],
};

/** Severan tunnuslukurivi: avoin myynti, kuukauden ennuste, huomiota vaativat ja kuukauden toteutunut myynti. */
function SalesKpis({ kpis, loading, onAttention }: { kpis: ReturnType<typeof salesKpis>; loading: boolean; onAttention: () => void }) {
  const v = (s: string) => (loading ? '…' : s);
  const K = (props: Parameters<typeof Kpi>[0]) => <Kpi {...props} hint={loading ? 'Haetaan…' : props.hint} />;
  return <section aria-label="Myynnin tunnusluvut" className="mb-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
    <K icon={Layers} accent="bg-keuda-blue" title="Avoin myynti" value={v(money(kpis.open.value))} hint={`${nf.format(kpis.open.count)} myyntityötä${kpis.open.missingValues ? ` · ${kpis.open.missingValues} ilman arvoa` : ''}${kpis.open.outside ? ` · ${kpis.open.outside} Keuda kuntayhtymän laskuttamaa ei summassa` : ''}`} />
    <K icon={BarChart3} accent="bg-keuda-amber" title="Ennuste tässä kuussa" value={v(money(kpis.forecast.weighted))} hint={`${kpis.forecast.count} avointa tarjousta · ${money(kpis.forecast.total)} painottamatta`} />
    <button type="button" onClick={onAttention} className="text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Huomiota vaativat: ${kpis.attention.total}. Avaa päivän työlista`}>
      <K icon={Clock} accent={kpis.attention.total ? 'bg-destructive' : 'bg-primary'} title="Huomiota vaativat" value={v(nf.format(kpis.attention.total))} hint={`${kpis.attention.overdueTasks} erääntynyttä tehtävää · ${kpis.attention.unassigned} ilman vastuuta · ${kpis.attention.conflicts} ristiriitaista${kpis.attention.awaitingHandoff ? ` · ${kpis.attention.awaitingHandoff} voitettua luovuttamatta tuotannolle` : ''}`} />
    </button>
    <K icon={Target} accent="bg-primary" title="Voitettu tässä kuussa" value={v(money(kpis.won.revenue))} hint={`${kpis.won.count} kauppaa päätöspäivän mukaan${kpis.won.missingValues ? ` · ${kpis.won.missingValues} ilman arvoa` : ''}`} />
  </section>;
}

export default function AdminMarketingPage({ area = 'marketing' }: { area?: WorkspaceArea }) {
  const { user, loading, isEditor, isAdmin, roleLoading, signOut } = useAuth();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const pipelineOrders = usePipelineOrders();
  const productLists = useProductLists(); const productRefs = useProductRefs(area === 'sales');
  const allowedTabs: readonly string[] = area === 'sales' ? SALES_TABS : area === 'settings' ? SETTINGS_TABS : MARKETING_TABS;
  const requestedTab = params.get('tab') ?? allowedTabs[0];
  const tab = allowedTabs.includes(requestedTab) ? requestedTab : allowedTabs[0];
  const requestedService = params.get('palvelu') ?? 'all';
  const service = SERVICES[requestedService] ? requestedService : 'all';
  const days = [7, 30, 90, 365].includes(Number(params.get("pv"))) ? Number(params.get("pv")) : 30;
  const setParam = (k: string, v: string | null) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n, { replace: true }); };
  const since = useMemo(() => {
    const now = new Date();
    const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Helsinki' }).format(now);
    const start = new Date(`${day}T12:00:00Z`); start.setUTCDate(start.getUTCDate() - days + 1);
    const date = start.toISOString().slice(0,10);
    const summer = new Intl.DateTimeFormat('en-US', { timeZone:'Europe/Helsinki', timeZoneName:'shortOffset' }).format(new Date(`${date}T00:00:00Z`)).includes('GMT+3');
    return new Date(`${date}T00:00:00${summer?'+03:00':'+02:00'}`).toISOString();
  }, [days]);
  const qc = useQueryClient();
  const svc = SERVICES[service];

  const events = useQuery({
    queryKey: ["mkt_events", since],
    enabled: !!user && isEditor && area === 'marketing',
    queryFn: async () => {
      return readAll<Ev>((from,to) => supabase.from('marketing_events').select('session_id,event,path,utm_source,utm_medium,utm_campaign,device,props,created_at').gte('created_at', since).order('created_at', {ascending:true}).order('id').range(from,to) as unknown as PromiseLike<{data:Ev[]|null;error:unknown}>);
    },
  });
  const leads = useQuery({
    queryKey: ["mkt_leads"],
    enabled: !!user && isEditor,
    queryFn: async () => {
      return readAll<Lead>((from,to) => supabase.from('booking_requests').select('*').order('created_at', {ascending:false}).order('id').range(from,to));
    },
  });

  const team = useQuery({queryKey:['crm_team'], enabled:!!user&&isEditor, queryFn:async()=>{const {data,error}=await supabase.functions.invoke('admin-users',{body:{action:'team'}});if(error)throw error;return data.users as TeamMember[];}});
  const customerTasks = useOpenCustomerTasks(!!user&&isEditor&&area==='sales');
  const tasks = useQuery({queryKey:['crm_tasks'],enabled:!!user&&isEditor,queryFn:()=>readAll((from,to)=>supabase.from('crm_tasks').select('*').order('due_at').order('id').range(from,to))});
  const campaigns = useQuery({queryKey:['crm_campaigns'],enabled:!!user&&isEditor,queryFn:()=>readAll((from,to)=>supabase.from('marketing_campaigns').select('*').order('created_at',{ascending:false}).order('id').range(from,to))});
  const offers = useQuery({queryKey:['crm_offers'],enabled:!!user&&isEditor,queryFn:()=>readAll((from,to)=>supabase.from('crm_offers').select('*').order('created_at',{ascending:false}).order('id').range(from,to))});

  const ads = useQuery({
    queryKey: ["ad_spend", days],
    enabled: !!user && isEditor,
    retry: false,
    staleTime: 15 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("ad-spend", { body: { days } });
      if (error || !data?.ok) throw new Error("ad-spend");
      return data as { rows: AdRow[]; status: Record<"meta" | "google", { connected: boolean; error?: string }> };
    },
  });

  const s = useMemo(() => {
    const all = events.data ?? [];
    const allLeads = (leads.data ?? []).filter(l=>l.created_at>=since);
    const ev = svc.paths ? all.filter(e=>e.path && svc.paths?.includes(e.path)) : all;
    const ld = service==='all' ? allLeads : allLeads.filter(l=>l.service_key===service || (!l.service_key && svc.leadSource && l.source===svc.leadSource));
    const views = ev.filter((e) => e.event === "page_view");
    const sessions = new Set(views.map((e) => e.session_id));
    const srcSessions = countBy(views, (e) => label(e.utm_source), (e) => e.session_id);
    const srcLeads = new Map(countBy(ld, (l) => l.session_id ? label(l.utm_source) : "Kohdistus puuttuu"));
    const convertedByChannel = new Map(countBy(ld.filter(l=>l.session_id && sessions.has(l.session_id)),l=>label(l.utm_source),l=>l.session_id ?? l.id));
    const channelRows = [...new Set([...srcSessions.map(c => c[0]), ...srcLeads.keys()])].map(name => ({ name, sessions: srcSessions.find(c => c[0] === name)?.[1] ?? 0, leads: srcLeads.get(name) ?? 0 }));
    const channels = srcSessions.map(([k, v]) => [k, v, `${srcLeads.get(k) ?? 0} yht. (${pct(convertedByChannel.get(k) ?? 0, v)})`] as [string, number, string]);
    srcLeads.forEach((v, k) => { if (!srcSessions.find((c) => c[0] === k)) channels.push([k, 0, `${v} yht.`]); });
    const courseOf = (e: Ev) => { const p = e.props ?? {}; if (typeof p.course === "string") return p.course as string; const lv = (p.level ?? p.result) as string | undefined; return lv ? LEVELS[lv] ?? lv : null; };
    const funnelCounts = orderedFunnel(ev, svc.steps.map(([,k])=>k), svc.paths);
    const funnel = svc.steps.map(([n],i)=>[n,funnelCounts[i]] as [string,number]);
    return {
      sessions: sessions.size,
      views: views.length,
      funnel,
      conversion: pct(funnel[funnel.length - 1][1], funnel[0][1]),
      leadsTotal: ld.length,
      newLeads: ld.filter((l) => l.status === "uusi").length,
      won: ld.filter((l) => l.status === "koulutukseen").length,
      leads: ld,
      channels,
      channelRows,
      campaigns: countBy(views.filter((e) => e.utm_campaign), (e) => e.utm_campaign, (e) => e.session_id),
      pages: countBy(views, (e) => e.path),
      devices: countBy(views, (e) => e.device, (e) => e.session_id),
      courses: countBy(ev.filter((e) => ["course_selected", "assessment_submitted", "keuda_external_opened", "course_registration_click", "ai_assessment_complete"].includes(e.event)), courseOf),
      actions: countBy(ev.filter((e) => e.event !== "page_view" && !e.event.startsWith("ai_result_")), (e) => e.event === "cta_clicked" && e.props?.cta === "m1_lyyti_registration" ? "Siirtyi M1-ilmoittautumiseen Lyytissä" : EVENT_NAMES[e.event] ?? e.event),
      statuses: countBy(ld, (l) => l.status),
    };
  }, [events.data, leads.data, svc, service, since]);

  const category = area === 'sales' && productLists.categories.some(c => c.id === params.get('kategoria')) ? params.get('kategoria')! : 'all';
  const allServiceLeads = filterLeadsByCategory((leads.data ?? []).filter(l=>service==='all'||l.service_key===service||(!l.service_key&&svc.leadSource===l.source)), category, offers.data ?? [], productRefs);
  const outsideSales = outsideLeadIds(offers.data ?? [], productRefs);
  const mapped = campaigns.data ?? [];
  const matchesAd = (c:typeof mapped[number], r:AdRow) => c.platform===r.platform && (c.ad_campaign_id && r.campaign_id ? c.ad_campaign_id===r.campaign_id : c.ad_campaign_name===r.campaign);
  const adRows = (ads.data?.rows ?? []).filter(r=>service==='all'||mapped.some(c=>c.service_key===service&&matchesAd(c,r)));
  const metaSpend = adRows.filter(r=>r.platform==='meta').reduce((a,r)=>a+r.spend,0);
  const googleSpend = adRows.filter(r=>r.platform==='google').reduce((a,r)=>a+r.spend,0);
  const totalSpend = metaSpend+googleSpend;
  const metaOk = !!ads.data?.status.meta.connected && !ads.data?.status.meta.error;
  const googleOk = !!ads.data?.status.google.connected && !ads.data?.status.google.error;
  const metaLeads = s.leads.filter(l=>paidPlatform(l.utm_source,l.utm_medium)==='meta').length;
  const googleLeads = s.leads.filter(l=>paidPlatform(l.utm_source,l.utm_medium)==='google').length;
  const paidLeads=metaLeads+googleLeads;
  const cpl=(sp:number,n:number)=>(n?eur(sp/n):'–');
  const campaignRows=adRows.map(r=>({...r,leads:s.leads.filter(l=>paidPlatform(l.utm_source,l.utm_medium)===r.platform && l.utm_campaign && (mapped.some(c=>matchesAd(c,r)&&c.utm_source===l.utm_source&&c.utm_campaign===l.utm_campaign) || normalizeCampaign(l.utm_campaign)===normalizeCampaign(r.campaign))).length})).sort((a,b)=>b.spend-a.spend);
  const unknownCampaigns=(ads.data?.rows??[]).filter(r=>!mapped.some(c=>matchesAd(c,r))).length;
  const viewSessions = new Set((events.data??[]).filter(e=>e.event==='page_view' && (!svc.paths || (e.path && svc.paths.includes(e.path)))).map(e=>e.session_id));
  const consentSessions = new Set(s.leads.filter(l=>l.session_id && viewSessions.has(l.session_id)).map(l=>l.session_id));
  const knownConversion = pct(consentSessions.size,s.sessions);
  const saved=()=>{qc.invalidateQueries({queryKey:['mkt_leads']});qc.invalidateQueries({queryKey:['crm_tasks']});qc.invalidateQueries({queryKey:['crm_campaigns']});qc.invalidateQueries({queryKey:['lead_activity']});qc.invalidateQueries({queryKey:['crm_offers']});qc.invalidateQueries({queryKey:['crm_notifications']});};

  const conflicts = useConflictCounts(area === 'sales' ? allServiceLeads : [], team.data ?? []);
  const owner = params.get('vastuu') ?? (params.get('oma') === '1' ? 'mine' : 'all');
  const legacy = area === 'marketing' ? legacyMarketingRedirect(location.search) : null;
  if (loading || roleLoading) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (!user) return <Navigate to="/admin/login" replace />;
  if (!isEditor) return <Navigate to="/admin/yhteydenotot" replace />;
  if (legacy) return <Navigate to={legacy} replace />;
  if (area === 'settings' && !isAdmin) return <Navigate to={SALES_PATH} replace />;
  const salesLeads = filterByOwner(allServiceLeads, owner, user.id);
  const kpis = salesKpis({ leads: salesLeads, outsideLeadIds: outsideSales, offers: (offers.data ?? []).filter(o => !outsideOffer(o, productRefs)), tasks: tasks.data ?? [], customerTasks: service === 'all' && category === 'all' ? filterByOwner(customerTasks.data?.tasks ?? [], owner, user.id) : [], conflictLeadIds: [...(conflicts.data?.entries() ?? [])].filter(([, n]) => n > 0).map(([id]) => id), orders: pipelineOrders.data });
  const openLead = (id: string, extra: Record<string, string> = {}) => { const n = new URLSearchParams(params); ['tehtava','tarjous','tilaus','kortti','korjaa','jono'].forEach(k => n.delete(k)); n.set('tab', 'leads'); n.set('asiakas', id); Object.entries(extra).forEach(([k, v]) => n.set(k, v)); setParams(n); };

  const refresh = () => { events.refetch(); leads.refetch(); ads.refetch(); tasks.refetch(); campaigns.refetch(); team.refetch(); offers.refetch(); qc.invalidateQueries({queryKey:['crm_notifications']}); };
  const busy = events.isFetching || leads.isFetching || ads.isFetching;

  const leadExportHeaders = ["Saapui", "Nimi", "Sähköposti", "Puhelin", "Lähde", "Kanava", "Kampanja", "Tila", "Käsittelijä", "Muistiinpanot"];
  const leadExportRows = () => allServiceLeads.map((l) => [fmt(l.created_at), l.name, l.email, l.phone ?? "", l.source ?? l.meeting_format, l.utm_source ?? "", l.utm_campaign ?? "", l.status, l.handled_by ?? "", l.notes ?? ""]);

  return (
    <div className={`ws-page overflow-x-hidden ws-with-nav ${area==='sales'?'ws-area-sales':area==='settings'?'ws-area-content':'ws-area-marketing'}`}><WorkspaceNav />
      <SEO title={`${AREA_TITLES[area]} – KeudaPRO`} description="KeudaPRO-työtila" path={AREA_PATHS[area]} />
      <header className="bg-keuda-hero-surface text-primary-foreground">
        <div className="container mx-auto px-4 pt-5 pb-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex flex-wrap items-end gap-x-6 gap-y-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-keuda-amber">KeudaPRO · Työtila</p>
                <h1 className="text-xl sm:text-2xl font-semibold mt-1 text-primary-foreground">{AREA_TITLES[area]}{area==='sales'&&<span className="font-normal text-keuda-hero-muted"> · Yhteenveto</span>}</h1>
              </div>
              {area==='sales'&&<SalesActionBar leads={allServiceLeads} team={team.data??[]} me={user.id} service={service} onSaved={saved} onOpenLead={openLead}/>}
            </div>
          </div>
          {area!=='settings'&&<div className={`grid grid-cols-1 gap-2 items-end ${area==='sales'?'sm:grid-cols-2 lg:grid-cols-[200px_minmax(0,1fr)_minmax(0,1fr)_190px_auto]':'sm:grid-cols-[minmax(0,1fr)_220px_auto]'}`}>
            {area==='sales'&&<p className="sr-only">Suodattimet</p>}
            {area==='sales'&&<label className="min-w-0"><span className="block text-[11px] font-semibold uppercase tracking-wider text-keuda-hero-muted mb-1">Myyjä</span>
              <Select value={owner} onValueChange={(v) => { const n = new URLSearchParams(params); n.delete('oma'); if (v === 'all') n.delete('vastuu'); else n.set('vastuu', v); setParams(n, { replace: true }); }}>
                <SelectTrigger aria-label="Valitse myyjä" className="h-11 bg-background text-foreground"><Users className="h-4 w-4 mr-2 text-muted-foreground shrink-0" /><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">Kaikki myyjät</SelectItem><SelectItem value="mine">Omat</SelectItem><SelectItem value="none">Ei vastuuhenkilöä</SelectItem>{(team.data??[]).filter(t=>t.id!==user.id).map(t=><SelectItem key={t.id} value={t.id}>{t.email}</SelectItem>)}</SelectContent>
              </Select>
            </label>}
            <label className="min-w-0"><span className={area==='sales'?'block text-[11px] font-semibold uppercase tracking-wider text-keuda-hero-muted mb-1':'sr-only'}>Palvelu</span>
              <Select value={service} onValueChange={(v) => setParam("palvelu", v === "all" ? null : v)}>
                <SelectTrigger aria-label="Valitse palvelu" className="h-11 bg-background text-foreground"><Layers className="h-4 w-4 mr-2 text-muted-foreground shrink-0" /><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(SERVICES).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            {area==='sales'&&<label className="min-w-0"><span className="block text-[11px] font-semibold uppercase tracking-wider text-keuda-hero-muted mb-1">Kategoria</span>
              <Select value={category} onValueChange={(v) => setParam("kategoria", v === "all" ? null : v)}>
                <SelectTrigger aria-label="Valitse kategoria" className="h-11 bg-background text-foreground"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">Kaikki kategoriat</SelectItem>{sortList(productLists.categories).filter(c => c.active || c.id === category).map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </label>}
            <label><span className={area==='sales'?'block text-[11px] font-semibold uppercase tracking-wider text-keuda-hero-muted mb-1':'sr-only'}>Aikaväli</span>
              <Select value={String(days)} onValueChange={(v) => setParam("pv", v === "30" ? null : v)}>
                <SelectTrigger aria-label="Valitse aikaväli" className="h-11 bg-background text-foreground"><CalendarDays className="h-4 w-4 mr-2 text-muted-foreground shrink-0" /><SelectValue /></SelectTrigger>
                <SelectContent>{[[7, "Viimeiset 7 päivää"], [30, "Viimeiset 30 päivää"], [90, "Viimeiset 90 päivää"], [365, "Viimeiset 12 kk"]].map(([d, t]) => <SelectItem key={d} value={String(d)}>{t}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            {area==='sales'
              ? <Button variant="ghost" size="icon" className="h-11 w-11 text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground" onClick={refresh} disabled={busy} aria-label="Päivitä tiedot" title="Päivitä tiedot"><RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} /></Button>
              : <Button variant="secondary" className="h-11" onClick={refresh} disabled={busy}><RefreshCw className={`mr-2 h-4 w-4 ${busy ? "animate-spin" : ""}`} />Päivitä</Button>}
          </div>}
        </div>
      </header>

      <main className="container mx-auto px-4 py-5 sm:py-6">
        <Tabs value={tab} onValueChange={(v) => setParam("tab", v)}>
          {area==='sales'&&!params.has('jono')&&<SalesKpis kpis={kpis} loading={leads.isLoading||offers.isLoading||tasks.isLoading} onAttention={()=>setParam('tab','daily')}/>}
          <TabsList className={`mb-5 grid w-full h-auto p-1 bg-background border shadow-sm ${area==='sales'?'grid-cols-2 sm:grid-cols-5':area==='settings'?'grid-cols-1 sm:grid-cols-3':'grid-cols-2 sm:grid-cols-4'}`}>
            {TAB_LABELS[area].map(([value, text]) => <TabsTrigger key={value} value={value} className="py-2 data-[state=active]:bg-keuda-blue data-[state=active]:text-primary-foreground">{text}</TabsTrigger>)}
          </TabsList>
          {(events.isError||leads.isError||tasks.isError||team.isError||campaigns.isError||offers.isError)&&<p role="alert" className="border border-destructive bg-background text-destructive p-3 rounded-lg mb-4 text-sm">Kaikkia tietoja ei saatu haettua. Puuttuvia tietoja ei voi tulkita nollatulokseksi. Kokeile Päivitä.</p>}
          <TabsContent value="daily"><DailyPanel leads={allServiceLeads} tasks={tasks.data??[]} team={team.data??[]} me={user.id} onOpen={id=>{const n=new URLSearchParams(params);n.set('tab','leads');n.set('asiakas',id);setParams(n);}}/></TabsContent>
          <TabsContent value="goals"><SalesGoalsPanel leads={leads.data??[]} team={team.data??[]} userId={user.id} service={service} unavailable={leads.isLoading||leads.isError||team.isError}/></TabsContent>
          <TabsContent value="offers"><OffersPanel offers={(offers.data??[]).filter(o=>allServiceLeads.some(l=>l.id===o.lead_id))} leads={allServiceLeads} onSaved={saved} outsideOffer={o=>outsideOffer(o,productRefs)}/></TabsContent>
          {area==='marketing'&&<div className="mb-4 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">Käynnit päivitetty: {events.dataUpdatedAt?fmt(new Date(events.dataUpdatedAt).toISOString()):'–'} · Mainoskulut: {ads.dataUpdatedAt?fmt(new Date(ads.dataUpdatedAt).toISOString()):'–'} · Suomen aika</p><ListExport title="Yhteydenotot" headers={leadExportHeaders} criteria={`Palvelu: ${svc.label}. ${allServiceLeads.length} yhteydenottoa.`} rows={leadExportRows} /></div>}

          <TabsContent value="apurit" className="mt-0">{area==='marketing'&&<MarketingAgents serviceKey={service} figuresReady={events.isSuccess&&leads.isSuccess&&!ads.isLoading} figures={reviewFigures({serviceLabel:svc.label,days,sessions:s.sessions,views:s.views,leads:s.leadsTotal,newLeads:s.newLeads,won:s.won,funnel:s.funnel,channels:s.channelRows,paid:{available:metaOk&&googleOk,metaSpend,googleSpend,metaLeads,googleLeads}})}/>}</TabsContent>
          <TabsContent value="overview" className="space-y-4 mt-0">
            <div className="flex flex-wrap items-center gap-2 text-sm"><Badge className="bg-keuda-blue text-primary-foreground hover:bg-keuda-blue">{svc.label}</Badge><span className="text-muted-foreground">{svc.short} · {days === 365 ? "12 kk" : `${days} pv`}</span></div>
            {events.isLoading || leads.isLoading ? <Loader2 className="h-6 w-6 animate-spin mx-auto my-10 text-muted-foreground" /> : events.isError || leads.isError ? <p className="text-muted-foreground">Mittarit eivät ole saatavilla.</p> : <>
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <Kpi icon={Eye} accent="bg-keuda-blue" title="Käynnit" value={nf.format(s.sessions)} hint={`${nf.format(s.views)} sivunäyttöä`} />
                <Kpi icon={Inbox} accent="bg-primary" title="Yhteydenotot" value={nf.format(s.leadsTotal)} hint={`Seuratuista käynneistä ${knownConversion}`} />
                <Kpi icon={Target} accent="bg-keuda-amber" title="Polun konversio" value={s.conversion} hint="Ensimmäisestä viimeiseen vaiheeseen" />
                <Kpi icon={Clock} accent="bg-destructive" title="Käsittelemättä" value={nf.format(s.newLeads)} hint="Tila: uusi" />
                <Kpi icon={GraduationCap} accent="bg-primary" title="Koulutukseen" value={nf.format(s.won)} hint={`Yhteydenotoista ${pct(s.won, s.leadsTotal)}`} />
              </div>

              <Panel title={`Ostopolku – ${svc.label}`} desc="Montako käyntiä eteni kuhunkin vaiheeseen. Prosentti on osuus edellisestä vaiheesta.">
                <ol className="grid gap-3 sm:grid-cols-4">
                  {s.funnel.map(([n, v], i) => (
                    <li key={n} className="rounded-lg border bg-muted/30 p-3 min-w-0">
                      <div className="flex items-center gap-2"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-keuda-blue text-xs font-semibold text-primary-foreground">{i + 1}</span><span className="text-xs text-muted-foreground leading-tight">{n}</span></div>
                      <p className="text-2xl font-semibold tabular-nums mt-2">{nf.format(v)}</p>
                      <div className="h-1.5 rounded-full bg-muted mt-2 overflow-hidden"><div className="h-full bg-keuda-blue rounded-full" style={{ width: `${s.funnel[0][1] ? (v / s.funnel[0][1]) * 100 : 0}%` }} /></div>
                      <p className="text-xs text-muted-foreground mt-1">{i ? `${pct(v, s.funnel[i - 1][1])} edellisestä` : "Lähtötaso"}</p>
                    </li>
                  ))}
                </ol>
              </Panel>


              <Panel title="Mainoskulut ja hinta per yhteydenotto" desc="Meta (Facebook, Instagram) ja Google Ads. Yhteydenotot yhdistetään mainoksiin linkin utm_source- ja utm_campaign-tunnisteilla.">
                {ads.isLoading ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : ads.isError ? <p className="text-sm text-muted-foreground">Mainoskulujen haku epäonnistui. Yritä Päivitä-painikkeella uudelleen.</p> : <div className="space-y-5">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    {([["Mainoskulut yhteensä", metaOk&&googleOk?eur(totalSpend):"Ei saatavilla", `${nf.format(paidLeads)} yhteydenottoa mainoksista`], ["Hinta / yhteydenotto", metaOk&&googleOk?cpl(totalSpend, paidLeads):"–", "Kaikki maksetut kanavat"], ["Meta (FB + IG)", metaOk?eur(metaSpend):"Ei saatavilla", metaOk?`${cpl(metaSpend, metaLeads)} / yhteydenotto`:(ads.data?.status.meta.error??"Ei yhdistetty")], ["Google Ads", !googleOk ? "Ei saatavilla" : eur(googleSpend), !googleOk ? (ads.data?.status.google.error??"Ei yhdistetty") : `${cpl(googleSpend, googleLeads)} / yhteydenotto`]] as [string, string, string][]).map(([t, v, h]) => (
                      <div key={t} className="rounded-lg border bg-muted/30 p-3 min-w-0"><p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{t}</p><p className="text-xl font-semibold tabular-nums mt-1 text-keuda-blue">{v}</p><p className="text-xs text-muted-foreground mt-0.5">{h}</p></div>
                    ))}
                  </div>
                  {campaignRows.length === 0 ? <p className="text-sm text-muted-foreground">{metaOk&&googleOk?`Ei mainoskuluja tällä aikavälillä${service !== "all" ? " tähän palveluun yhdistetyissä kampanjoissa" : ""}.`:"Kaikkien mainosalustojen tietoja ei ole saatavilla. Kokonaiskuluja ei voida vahvistaa."}</p> :
                    <div className="overflow-x-auto -mx-1"><div className="mb-2 flex justify-end px-1"><ListExport title="Mainoskampanjat" headers={['Kampanja','Kanava','Kulut €','Klikit','Yhteydenotot','€ / yhteydenotto']} criteria={`Palvelu: ${svc.label}. Viimeiset ${days} päivää.`} rows={() => campaignRows.map(r => [r.campaign, r.platform === 'meta' ? 'Meta' : 'Google', r.spend.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), r.clicks, r.leads, r.leads ? (r.spend / r.leads).toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''])} /></div><table className="w-full text-sm min-w-[560px]"><thead><tr className="text-left text-xs uppercase tracking-wide text-muted-foreground border-b"><th className="py-2 px-1 font-medium">Kampanja</th><th className="py-2 px-1 font-medium">Kanava</th><th className="py-2 px-1 font-medium text-right">Kulut</th><th className="py-2 px-1 font-medium text-right">Klikit</th><th className="py-2 px-1 font-medium text-right">Yhteydenotot</th><th className="py-2 px-1 font-medium text-right">€ / yht.</th></tr></thead>
                      <tbody>{campaignRows.map((r) => <tr key={r.platform + r.campaign} className="border-b last:border-0"><td className="py-2 px-1 max-w-[220px] truncate">{r.campaign}</td><td className="py-2 px-1">{r.platform === "meta" ? "Meta" : "Google"}</td><td className="py-2 px-1 text-right tabular-nums">{eur(r.spend)}</td><td className="py-2 px-1 text-right tabular-nums">{nf.format(r.clicks)}</td><td className="py-2 px-1 text-right tabular-nums">{r.leads}</td><td className="py-2 px-1 text-right tabular-nums font-semibold">{cpl(r.spend, r.leads)}</td></tr>)}</tbody></table></div>}
                  <p className="text-xs text-muted-foreground">{unknownCampaigns} mainosalustan kampanjaa ilman palvelukohdistusta. Kohdistus tehdään Kampanjalinkit-välilehdellä. Hinta per yhteydenotto perustuu vain maksetun liikenteen tunnistettuihin yhteydenottoihin, ei orgaaniseen Google-liikenteeseen. Ulkoisen koulutuksen klikkaus ei ole vahvistettu kauppa.</p>
                </div>}
              </Panel>
              <div className="grid lg:grid-cols-2 gap-4">
                <Panel title="Kanavat" desc="Käynnit ja yhteydenotot lähteittäin"><List rows={s.channels} tone="blue" /></Panel>
                <Panel title="Kampanjat" desc="Linkit, joissa on utm_campaign-tunniste"><List rows={s.campaigns} tone="amber" empty="Ei kampanjalinkkejä tältä ajalta. Lisää mainoslinkkeihin utm_campaign." /></Panel>
                <Panel title={service === "aly" ? "Kiinnostavimmat tasot" : "Kiinnostavimmat koulutukset"} desc="Valinnat, testitulokset ja ilmoittautumisklikkaukset"><List rows={s.courses} /></Panel>
                <Panel title="Suosituimmat sivut"><List rows={s.pages} tone="blue" /></Panel>
                <Panel title="Toiminnot" desc="Klikkaukset ja lomakkeiden vaiheet"><List rows={s.actions} /></Panel>
                <Panel title="Laitteet ja yhteydenottojen tila"><div className="space-y-6"><List rows={s.devices} tone="blue" /><List rows={s.statuses} tone="amber" empty="Ei yhteydenottoja." /></div></Panel>
              </div>
              <p className="text-xs text-muted-foreground">Seuranta on nimetöntä ja koskee vain kävijöitä, jotka hyväksyvät evästeet. Todellinen kävijämäärä on siksi suurempi. Tiedot kertyvät 21.10.2026 alkaen.</p>
            </>}
          </TabsContent>

          <TabsContent value="leads" className="space-y-3 mt-0">
            {params.has('jono') ? <OperationsQueue userId={user.id}/> : <>

            {leads.isLoading||tasks.isLoading||team.isLoading?<Loader2 className="h-5 w-5 animate-spin"/>:leads.isError||tasks.isError||team.isError?<p>Tiedot eivät ole saatavilla.</p>:<CrmLeads leads={allServiceLeads} tasks={tasks.data??[]} offers={offers.data??[]} openId={params.get('asiakas')??undefined} team={team.data??[]} me={{id:user.id,email:user.email??''}} onSaved={saved}/>}
            </>}
          </TabsContent>
          <TabsContent value="tasks"><TasksPanel tasks={tasks.data??[]} leads={allServiceLeads} team={team.data??[]} me={{id:user.id,email:user.email??''}} onSaved={saved}/></TabsContent>
          <TabsContent value="sales" className="space-y-6"><SalesPanel leads={allServiceLeads} since={since} outsideLeadIds={outsideSales}/><section className="border-t pt-4"><SalesGoalsPanel editable={false} leads={leads.data??[]} team={team.data??[]} userId={user.id} service={service} unavailable={leads.isLoading||leads.isError||team.isError}/></section><section className="border-t pt-4 space-y-3"><h2 className="font-semibold">Markkinoinnin tuotto</h2><p className="text-xs text-muted-foreground">Mainoskulut ja kaupat valitulta ajalta. Tuotto perustuu vahvistettuun myyntiin ja tallennettuun kampanjakohdistukseen, ei klikkauksiin.</p>{adRows.map(r=>{const result=campaignReturn(allServiceLeads,since,r.platform,mapped.filter(c=>matchesAd(c,r)).map(c=>c.utm_campaign));return <div key={`${r.platform}-${r.campaign_id??r.campaign}`} className="border-b py-3"><h3 className="font-semibold text-sm break-words">{r.campaign}</h3><p className="text-sm">Kulut {eur(r.spend)} · {result.count} kauppaa · Myynti {eur(result.revenue)} · ROAS {r.spend>0&&!result.missing?(result.revenue/r.spend).toFixed(2):'–'}{result.missing?` · ${result.missing} kauppaa ilman arvoa`:''}</p></div>;})}<p className="text-sm text-muted-foreground">{allServiceLeads.filter(l=>l.status==='koulutukseen'&&l.sale_closed_at&&l.sale_closed_at>=since&&!adRows.some(r=>paidPlatform(l.utm_source,l.utm_medium)===r.platform&&mapped.some(c=>matchesAd(c,r)&&c.utm_campaign===l.utm_campaign))).length} kauppaa ilman vahvistettua mainoskampanjakohdistusta.</p>{(!metaOk||!googleOk)&&<p role="alert" className="text-destructive text-sm">Kaikkien mainosalustojen kulut eivät ole saatavilla.</p>}</section></TabsContent>
          <TabsContent value="kohderyhmat" className="mt-0">{area==='marketing'&&tab==='kohderyhmat'&&<MarketingAudiences />}</TabsContent>
          <TabsContent value="campaigns"><CampaignPanel campaigns={mapped} ads={ads.data?.rows??[]} service={service} onSaved={saved}/></TabsContent>

          <TabsContent value="users" className="mt-0"><UsersPanel /></TabsContent>
          <TabsContent value="email" className="mt-0"><EmailAutomationPanel userId={user.id}/>{!isAdmin&&<p className="text-sm text-muted-foreground">Sähköpostiautomaatiot ovat vain pääkäyttäjille.</p>}</TabsContent>
        </Tabs>
      </main>
    </div>
  );
}

function UsersPanel() {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("editor");
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const [trainer, setTrainer] = useState<{ email: string; password: string } | null>(null);
  const testTrainer = async () => {
    setBusy(true);
    const { data, error } = await supabase.functions.invoke("admin-users", { body: { action: "test_trainer" } });
    setBusy(false);
    if (error || !data?.ok) return toast.error(data?.error ?? "Testitunnuksen luonti epäonnistui.");
    setTrainer({ email: data.email, password: data.password });
    users.refetch();
  };
  const [busy, setBusy] = useState(false);
  const users = useQuery({
    queryKey: ["admin_users"],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("admin-users", { body: { action: "list" } });
      if (error) throw error;
      return (data?.users ?? []) as { id: string; email: string; role: string; last_sign_in_at: string | null }[];
    },
    retry: false,
  });
  const create = async () => {
    setBusy(true);
    const { data, error } = await supabase.functions.invoke("admin-users", { body: { action: "create", email, role } });
    setBusy(false);
    if (error || !data?.ok) return toast.error(data?.error ?? "Käyttäjän luonti epäonnistui. Vain pääkäyttäjä voi lisätä käyttäjiä.");
    setCreated({ email: data.email, password: data.password });
    setEmail("");
    users.refetch();
  };
  if (users.isError) return <Card><CardContent className="py-8 text-sm text-muted-foreground">Käyttäjien hallinta on vain pääkäyttäjille.</CardContent></Card>;
  return (
    <div className="grid lg:grid-cols-2 gap-4">
      <Card>
        <CardHeader><CardTitle className="text-base">Lisää käyttäjä</CardTitle><CardDescription>Myyjä tai markkinoija näkee seurannan ja voi käsitellä yhteydenottoja. Pääkäyttäjä voi lisäksi hallita käyttäjiä.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <Input type="email" placeholder="etunimi.sukunimi@keuda.fi" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Sähköposti" />
          <select aria-label="Rooli" className="w-full min-h-10 rounded-md border border-input bg-background px-3 text-sm" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="editor">Myynti / markkinointi</option>
            <option value="admin">Pääkäyttäjä</option>
            <option value="trainer">Kouluttaja / valmentaja</option>
          </select>
          <Button onClick={create} disabled={busy || !email}>{busy ? "Luodaan…" : "Luo tunnus"}</Button>
          {created && <div className="rounded-md border p-3 text-sm space-y-1 bg-muted/40"><p className="font-medium">Tunnus luotu – lähetä tiedot käyttäjälle:</p><p>Osoite: keudapro.fi/admin/login</p><p>Käyttäjä: {created.email}</p><p>Salasana: <code>{created.password}</code></p><p className="text-xs text-muted-foreground">Salasana näytetään vain nyt.</p></div>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0"><CardTitle className="text-base">Käyttäjät</CardTitle><ListExport title="Käyttäjät" headers={['Sähköposti','Rooli','Viimeksi kirjautunut']} rows={() => (users.data ?? []).map((u) => [u.email, u.role === "admin" ? "Pääkäyttäjä" : u.role === "trainer" ? "Kouluttaja" : "Myynti", u.last_sign_in_at ? fmt(u.last_sign_in_at) : "ei kirjautunut"])} /></CardHeader>
        <CardContent className="space-y-2">
          {users.isLoading ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : (users.data ?? []).map((u) => (
            <div key={u.id} className="flex justify-between gap-2 text-sm border-b pb-2"><span className="truncate">{u.email}</span><span className="text-muted-foreground shrink-0">{u.role === "admin" ? "Pääkäyttäjä" : u.role === "trainer" ? "Kouluttaja" : "Myynti"} · {u.last_sign_in_at ? fmt(u.last_sign_in_at) : "ei kirjautunut"}</span></div>
          ))}
        </CardContent>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader><CardTitle className="text-base">Testivalmentajan tunnus</CardTitle><CardDescription>Tunnuksella valmennus@keudapro.com voi kokeilla työtilaa kouluttajan tai valmentajan roolissa. Tunnus näkee vain kouluttajan näkymän. Painike luo tunnuksen tai vaihtaa sen salasanan.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <Button variant="outline" onClick={testTrainer} disabled={busy}>{busy ? "Luodaan…" : "Luo testitunnus tai uusi salasana"}</Button>
          {trainer && <div className="rounded-md border p-3 text-sm space-y-1 bg-muted/40"><p className="font-medium">Testitunnus on valmis:</p><p>Osoite: keudapro.fi/admin/login</p><p>Käyttäjä: {trainer.email}</p><p>Salasana: <code>{trainer.password}</code></p><p className="text-xs text-muted-foreground">Salasana näytetään vain nyt.</p></div>}
        </CardContent>
      </Card>
    </div>
  );
}
