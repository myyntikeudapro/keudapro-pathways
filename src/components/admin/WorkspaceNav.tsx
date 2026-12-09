import { Button } from '@/components/ui/button';
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { LayoutDashboard, Users, Megaphone, Factory, FileText, BookOpen, Building2, Settings } from "lucide-react";
import logo from "@/assets/keudapro-logo.png.asset.json";
import { WorkspaceUserMenu } from "@/components/admin/WorkspacePerson";
import { WorkspaceChat } from "@/components/admin/WorkspaceChat";
import { SALES_PATH, MARKETING_PATH, SETTINGS_PATH } from "@/lib/workspaceRoutes";

const GROUPS = [
  { title: "Päivittäinen työ", items: [
    { to: "/admin", label: "Tilannekeskus", icon: LayoutDashboard, area: "ws-area-dashboard" },
    { to: SALES_PATH, label: "Myynti", icon: Users, area: "ws-area-sales" },
    { to: "/admin/asiakkaat", label: "Asiakkaat", icon: Building2, area: "ws-area-sales" },
    { to: "/admin/tuotanto", label: "Tuotanto", icon: Factory, area: "ws-area-production" },
    { to: "/admin/asiantuntijat", label: "Asiantuntijaverkosto", icon: Users, area: "ws-area-experts" },
  ] },
  { title: "Markkinointi ja ylläpito", items: [
    { to: MARKETING_PATH, label: "Markkinointi", icon: Megaphone, area: "ws-area-marketing" },
    { to: "/admin/kurssiluettelo", label: "Tuoteluettelo", icon: BookOpen, area: "ws-area-content" },
    { to: "/admin/sisallot", label: "Sisällöt", icon: FileText, area: "ws-area-content" },
    { to: SETTINGS_PATH, label: "Asetukset", icon: Settings, area: "ws-area-content", adminOnly: true },
  ] },
];

/** Pysyvä työtilavalikko: sama paikka joka sivulla, nykyinen sivu korostettu osion värillä. */
export function WorkspaceNav() {
  const { pathname } = useLocation();
  const salesPage = pathname === SALES_PATH || pathname === "/admin/yhteydenotot";
  const { isEditor, isAdmin, roleLoading } = useAuth();
  const groups = isEditor || roleLoading
    ? GROUPS.map(g => ({ ...g, items: g.items.filter(i => !('adminOnly' in i) || isAdmin) }))
    : [{ title: "Päivittäinen työ", items: GROUPS[0].items.filter(i => i.to === "/admin/tuotanto") }];
  return <nav aria-label="Työtilan valikko" className="ws-nav">
    <Link to="/admin" className="ws-nav-brand"><img src={logo.url} alt="KeudaPRO" className="h-6 w-auto self-start" /><span>Työtila</span></Link>
    {groups.map(g => <div key={g.title} className="ws-nav-group">
      <p className="ws-nav-title">{g.title}</p>
      {g.items.map(({ to, label, icon: Icon, area }) => {
        const active = to === "/admin" ? pathname === "/admin" : to === SALES_PATH ? salesPage : pathname.startsWith(to);
        return <Link key={to} to={to} aria-current={active ? "page" : undefined} className={`${area} ws-nav-link`}><Icon className="h-4 w-4 shrink-0" aria-hidden />{label}</Link>;
      })}
    </div>)}
    {isEditor && !salesPage && !pathname.startsWith('/admin/asiakkaat') && !pathname.startsWith('/admin/tuotanto') && <div className="ws-nav-group"><p className="ws-nav-title">Työjonot</p><Button asChild variant="ghost" size="sm" className="h-auto justify-start whitespace-normal"><Link to={`${SALES_PATH}?tab=daily`}>Avaa myynnin työjono</Link></Button><Button asChild variant="ghost" size="sm" className="h-auto justify-start whitespace-normal"><Link to="/admin/tuotanto?osio=paiva">Avaa tuotannon päivän työ</Link></Button></div>}
    <WorkspaceUserMenu />
    <WorkspaceChat />
  </nav>;
}
