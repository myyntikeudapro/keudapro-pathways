/** The ten marketing assistant slots of the Apurit tab. Only `kaytossa` slots do anything; the rest state what they wait for. */
export type AgentStatus = 'kaytossa' | 'tulossa' | 'muualla';
export type AgentAction = 'katsaus' | 'sisalto';
export type MarketingAgent = {
  no: string; id: string; name: string; scope: string; produces: string; status: AgentStatus;
  /** Opens a panel on the Apurit tab. */
  action?: AgentAction;
  /** Opens another workspace page. */
  href?: string; hrefLabel?: string;
  /** Why the slot is not in use here, or what taking it into use needs. */
  note?: string;
};
export const AGENT_STATUS_LABEL: Record<AgentStatus, string> = { kaytossa: 'Käytössä', tulossa: 'Tulossa', muualla: 'Hoidetaan muualla' };

export const MARKETING_AGENTS: MarketingAgent[] = [
  { no: '01', id: 'strategia', name: 'Strategia', scope: 'Markkinatutkimus ja kasvustrategia', produces: 'Painopisteet ja vuosisuunnitelman luonnos', status: 'muualla', note: 'Tehdään 1–2 kertaa vuodessa työtilan kehityskeskustelussa. Tavoitteet näkyvät Myynnin tavoitteissa.', href: '/admin/asetukset?tab=goals', hrefLabel: 'Avaa tavoitteet' },
  { no: '02', id: 'asiakasymmarrys', name: 'Asiakasymmärrys', scope: 'Ostajaprofiilit ja ostomotiivit', produces: 'Kuvaus siitä, ketkä ostavat mitäkin', status: 'tulossa', note: 'Vaatii enemmän kirjattuja kauppoja, jotta profiilit perustuvat tietoon eivätkä arvaukseen.' },
  { no: '03', id: 'sisalto', name: 'Sisältö', scope: 'Artikkelit ja laskeutumissivujen tekstit', produces: 'Artikkeliluonnos tarkistettavine kohtineen', status: 'kaytossa', action: 'sisalto' },
  { no: '04', id: 'haku', name: 'Haku', scope: 'Hakukoneet ja tekoälyvastaukset', produces: 'Aihekartta ja sivujen hakusanat', status: 'muualla', note: 'Hakusanatutkimus ja sivujen otsikot tehdään työtilan kehityskeskustelussa, jossa hakutiedot ovat käytössä.' },
  { no: '05', id: 'mainonta', name: 'Mainonta', scope: 'Maksettu mainonta', produces: 'Mainostekstit ja budjettiehdotus luonnoksina', status: 'tulossa', note: 'Kampanjat tehdään toistaiseksi erikseen. Kulut ja tulokset näkyvät Yleiskuvassa.', href: '/admin/markkinointi?tab=overview', hrefLabel: 'Avaa mainoskulut' },
  { no: '06', id: 'some', name: 'Some', scope: 'LinkedIn-julkaisut', produces: 'Julkaisuluonnos samasta aiheesta kuin artikkeli', status: 'kaytossa', action: 'sisalto' },
  { no: '07', id: 'automaatio', name: 'Automaatio', scope: 'Sähköpostisarjat', produces: 'Viestisarjojen luonnokset', status: 'tulossa', note: 'Vaatii ensin vahvistetun markkinointiluvan yhteyshenkilöille. Asiakkuus tai tarjous ei ole lupa.' },
  { no: '08', id: 'analytiikka', name: 'Analytiikka', scope: 'Mittaus ja kanavien tulokset', produces: 'Katsaus: mikä toimi, mikä ei ja mitä kokeilla', status: 'kaytossa', action: 'katsaus' },
  { no: '09', id: 'tiedonlaatu', name: 'Tiedonlaatu', scope: 'Asiakasrekisterin laatu', produces: 'Ehdotukset kaksoiskappaleista ja puuttuvista tiedoista', status: 'kaytossa', href: '/admin/asiakkaat?jono=laatu', hrefLabel: 'Avaa tarkistuslista' },
  { no: '10', id: 'abm', name: 'Asiakaskohtainen viestintä', scope: 'Myynnin tuki nimetylle asiakkaalle', produces: 'Asiakaskohtainen viestiluonnos', status: 'tulossa', note: 'Tulee myyntikortille, kun asiakashistoriaa on kertynyt.' },
];
export const WORKFLOW_STEPS = ['Tavoite', 'Luonnos', 'Tarkistus', 'Hyväksyntä', 'Julkaisu', 'Mittaus'] as const;
