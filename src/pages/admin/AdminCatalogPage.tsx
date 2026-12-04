import { WorkspaceHeader } from '@/components/admin/WorkspaceHeader';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { WorkspaceNav } from '@/components/admin/WorkspaceNav';
import { WorkspaceIdentity } from '@/components/admin/WorkspacePerson';
import { SEO } from '@/components/seo/SEO';
import { CohortSchedulePanel } from '@/components/admin/CohortSchedulePanel';
import { Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ProductRegister } from '@/components/admin/ProductRegister';
import { CatalogOfferings } from '@/components/admin/CatalogOfferings';
import { useCatalogAct, useCatalogData } from '@/components/admin/catalogData';

const TABS = ['tuotteet', 'toteutukset', 'ryhmat'] as const;

export default function AdminCatalogPage() {
  const { user, loading, roleLoading, isEditor, signOut } = useAuth();
  if (loading || roleLoading) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" aria-label="Tarkistetaan käyttöoikeutta" /></div>;
  if (!user) return <Navigate to="/admin/login" replace />;
  if (!isEditor) return <main className="mx-auto max-w-lg p-6"><h1 className="text-xl font-semibold">Ei käyttöoikeutta</h1><Button className="mt-4" onClick={signOut}>Kirjaudu ulos</Button></main>;
  return <div className="ws-page ws-with-nav"><WorkspaceNav />
    <SEO title="Tuoteluettelo – KeudaPRO" description="Tuotteet, niiden ajantasaisuus, hinnat ja toteutuskerrat." path="/admin/kurssiluettelo" />
    <WorkspaceHeader title="Tuoteluettelo" subtitle="Verkkosivujen tarjonta ja työtilan tuotteet: ajantasaisuus, hinnat ja toteutuskerrat" onSignOut={signOut} actions={<WorkspaceIdentity />} />
    <main className="container mx-auto space-y-4 px-4 py-8"><Catalog userId={user.id} /></main>
  </div>;
}

function Catalog({ userId }: { userId: string }) {
  const data = useCatalogData();
  const act = useCatalogAct();
  const [params, setParams] = useSearchParams();
  const tab = TABS.find(t => t === params.get('valilehti')) ?? 'tuotteet';
  const setTab = (t: string) => setParams(prev => { const next = new URLSearchParams(prev); if (t === 'tuotteet') next.delete('valilehti'); else next.set('valilehti', t); next.delete('tuote'); return next; }, { replace: true });
  if (data.isPending) return <Loader2 className="h-5 w-5 animate-spin" aria-label="Ladataan" />;
  if (data.isError) return <p role="alert" className="text-destructive">Tietoja ei voitu hakea.</p>;
  const d = data.data;
  return <Tabs value={tab} onValueChange={setTab} className="space-y-4">
    <TabsList className="h-auto flex-wrap justify-start">
      <TabsTrigger value="tuotteet">Tuotteet</TabsTrigger>
      <TabsTrigger value="toteutukset">Toteutuskerrat</TabsTrigger>
      <TabsTrigger value="ryhmat">AI-ohjelmien ryhmät</TabsTrigger>
    </TabsList>
    <TabsContent value="tuotteet"><ProductRegister d={d} act={act} me={userId} /></TabsContent>
    <TabsContent value="toteutukset"><Card>
      <CardHeader className="p-4"><CardTitle className="text-base">Toteutuskerrat</CardTitle></CardHeader>
      <CardContent className="space-y-3 p-4 pt-0">
        <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">Julkaistu työtilan tuote näkyy osoitteessa /kurssit/osoite. Verkkoilmoittautuminen avataan toteutuskerroittain; kiinni olevissa sivun painike ohjaa yhteydenottoon. Verkkomaksu ei ole vielä käytössä eikä ilmoittautujille lähetetä automaattisia viestejä.</p>
        <CatalogOfferings d={d} act={act} />
      </CardContent>
    </Card></TabsContent>
    <TabsContent value="ryhmat"><Card>
      <CardHeader className="p-4"><CardTitle className="text-base">AI-ohjelmien ryhmät ja aikataulut</CardTitle></CardHeader>
      <CardContent className="p-4 pt-0"><CohortSchedulePanel /></CardContent>
    </Card></TabsContent>
  </Tabs>;
}
