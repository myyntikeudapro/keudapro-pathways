# Myyntisivun uudistus Severan mallin mukaan

## Tavoite
Myyntisivulla näkyy heti myyjän tärkein työ: mitä on myynnissä, mitä tehdään seuraavaksi ja miten uusi työ lisätään. Markkinoinnin raportit ja ylläpidon asetukset siirtyvät pois myynnin välilehdiltä.

## Uusi rakenne

```text
┌ Vasen valikko ───────┐ ┌ Myynti ─────────────────────────────────────────────────────┐
│ PÄIVITTÄINEN TYÖ     │ │ Myynti · Yhteenveto   [+ Lisää myyntityö]  [Lisää uusi ▾]   │
│  Tilannekeskus       │ │ Suodattimet: Myyjä | Palvelu | Aikaväli            ⟳        │
│  Myynti         ◀    │ ├─────────────────────────────────────────────────────────────┤
│  Asiakkaat           │ │ Avoin myynti  | Ennuste tässä kk | Huomiota vaativat | Voitettu tässä kk │
│  Tuotanto            │ ├─────────────────────────────────────────────────────────────┤
│ MARKKINOINTI JA      │ │ Myyntiputki | Päivän työlista | Tarjoukset | Tehtävät | Tulokset ja tavoitteet │
│ YLLÄPITO             │ │ [Hae…]                         [Omat | Koko tiimi] [Kanban|Lista] │
│  Markkinointi        │ │ Liidi ›  Yhteydessä ›  Kartoitus / tarjous ›  Suljettu        │
│  Kurssiluettelo      │ │ (kortit: koulutus/otsikko, asiakas, summa, vastuuhenkilö, varoitus) │
│  Sisällöt            │ └─────────────────────────────────────────────────────────────┘
│  Asetukset (admin)   │
└──────────────────────┘
```

## 1. Toiminnot otsikkoalueelle (kuten Severan "Lisää myyntityö" ja "Lisää uusi")
- **+ Lisää myyntityö**, vihreä päätoiminto. Avautuvaan lyhyeen ikkunaan kirjataan asiakas tai yritys, yhteyshenkilö, sähköposti, palvelu, arvioitu arvo ja vastuuhenkilö (oletuksena kirjaaja). Uusi myyntityö syntyy Liidi-sarakkeeseen ja sen myyntikortti avautuu heti.
- **Lisää uusi ▾**, valikko:
  - Tarjous: valitaan ensin myyntityö, sitten tarjouksen tiedot. Tallennus toimii kuten nykyään.
  - Tuo tarjous tai keskustelu: nykyinen tekoälytuonti tarkistusvaiheineen.
  - Tehtävä: valitaan myyntityö, jolloin sen kortti avautuu tehtäväkohtaan.
- Päivitä-painike pienenee kuvakkeeksi.

## 2. Suodatinrivi (Severan "Suodattimet")
- Myyjä (vastuuhenkilö), Palvelu ja Aikaväli yhdellä kompaktilla rivillä.
- Valinnat pysyvät osoitteessa, kuten nyt, joten jaetut linkit säilyvät.

## 3. Avainluvut sivun yläosassa (Severan tunnuslukurivi)
- **Avoin myynti:** avointen myyntitöiden arvo ja määrä.
- **Ennuste tässä kuussa:** tämän kuun avoimet tarjoukset painotettuna todennäköisyydellä.
- **Huomiota vaativat:** erääntyneet tehtävät, myyntityöt ilman vastuuhenkilöä ja kortit, joissa on ristiriitoja. Luvusta pääsee suoraan kyseiseen jonoon.
- **Voitettu tässä kuussa:** kaupat kirjattujen päätöspäivien ja arvojen mukaan. Puuttuvat arvot kerrotaan näkyvästi, eikä mitään päätellä.

## 4. Myynnin välilehdet: viisi yhdeksän sijaan
1. **Myyntiputki** (oletus): kanban ja lista, haku sekä Omat / Koko tiimi samalla rivillä. Sarakkeiden otsikot näyttävät arvon ja määrän, kuten nyt.
2. **Päivän työlista**: nykyinen sisältö.
3. **Tarjoukset**: tarjouslista ja ennuste. Uusi tarjous lisätään yläosan valikosta.
4. **Tehtävät**: nykyinen sisältö.
5. **Tulokset ja tavoitteet**: myyntitulokset ja tavoitteiden toteuma samassa näkymässä. Tavoitteiden asettaminen siirtyy Asetuksiin.

## 5. Toiminnot uusille paikoilleen
- **Markkinointi** (vasen valikko): Yleiskuva (kävijät, ostopolku, kanavat ja mainoskulut), Kampanjalinkit ja Excel-lataus. Markkinointisivun otsikoksi tulee "Markkinointi".
- **Asetukset** (uusi kohta ylläpitoon, vain pääkäyttäjälle): Käyttäjät sekä Tavoitteet ja jako. Lisäksi sähköpostiautomaatiot, jos ne ovat nyt Päivän työlistan alla.
- Vanhat linkit ohjataan oikealle välilehdelle, esimerkiksi ilmoitusten ja Tilannekeskuksen jonolinkit.

## 6. Ilme
- Työtilan nykyinen sävytetty muotokieli säilyy: kevyt tausta, värillinen vasen reuna ja korostetut otsikot.
- Kanban-kortteihin tulee Severan tapaan otsikoksi koulutus tai tarjous, sen alle asiakas linkkinä, sitten summa ja oikeaan yläkulmaan vastuuhenkilön nimikirjaimet. Varoitusmerkki näkyy, kun kortilla on ristiriitoja tai erääntynyt tehtävä.
- Pitkät ohjetekstit lyhenevät yhdeksi riviksi.

## Ei muutu
- Myyntityön vaiheet, tarjousten ja kauppojen säännöt, ristiriitatarkistukset, käyttöoikeudet ja Seuraava vaihe -ohjaus.
- Asiakkaat-sivu ja Tuotanto.

## Technical details
- `src/pages/admin/AdminMarketingPage.tsx` jaetaan kahteen sivuun:
  - `AdminSalesPage`, uusi reitti `/admin/myynti`, välilehdet `putki|paiva|tarjoukset|tehtavat|tulokset`
  - `AdminMarketingPage`, `/admin/markkinointi`, välilehdet `yleiskuva|kampanjat`
  - uusi `AdminSettingsPage` reitille `/admin/asetukset`, jossa `UsersPanel`, `SalesGoalsPanel` hallintatilassa ja `EmailAutomationPanel`.
  - Yhteinen datahaku (`booking_requests`, `crm_tasks`, `crm_offers`, `crm_team`, mainoskulut) siirretään hookiin `useSalesData`, joka käyttää samoja queryKeyjä, joten invalidoinnit pysyvät ennallaan.
- Vanhat osoitteet: `/admin/markkinointi?tab=leads|daily|offers|tasks|sales|goals|users` ohjataan uusiin osoitteisiin niin, että muut parametrit (`asiakas`, `tehtava`, `tarjous`, `korjaa` jne.) säilyvät. `salesTaskHref`, `WorkspaceNav`, `operationsCenter`-linkit ja ilmoituslinkit päivitetään. Kaikki `/admin/markkinointi?tab=` -viittaukset käydään läpi `rg`:llä.
- Lisää myyntityö: staffilla ei nyt ole insert-oikeutta `booking_requests`-tauluun, ja asiakaskohteita syntyy vain tekoälytuonnin kautta. Lisätään migraatio `crm_create_sales_work(...)`, joka on SECURITY DEFINER, sallii vain editorit ja adminit (`is_editor_or_admin(auth.uid())`), käyttää idempotenssiavainta, asettaa `source='manual'`, `status='uusi'` ja `service_key` ja validoi syötteet. Vastuuhenkilön roolin tarkistaa olemassa oleva `validate_crm_owner`, ja tyhjän omistajan jakaa round-robin-trigger. Manuaalinen kirjaus ei lähetä asiakkaalle kuittausviestiä (kuittaukset lähtevät vain julkisesta lomakefunktiosta). Ei suoria taulukirjoitusoikeuksia. AGENTS.md-sääntö lisätään.
- Avainluvut lasketaan puhtaana funktiona tiedostossa `src/lib/salesSummary.ts` (avoin arvo, kuukauden painotettu ennuste Helsingin kalenterikuukaudesta, huomiota vaativat, voitettu kuussa `sale_closed_at` + `deal_value` sekä puuttuvien arvojen määrä). Funktiolle tehdään testit.
- "Hitrate" jätetään pois, koska hävityille kaupoille ei tallenneta päätöspäivää, eikä kuukauden osuutta voi laskea totuudenmukaisesti.
- Testit: salesSummary, uudelleenohjausten parametrien säilyminen, RPC:n roolirajaus (anon ja editor eri omistajalle) synteettisellä datalla, sekä Playwright-tarkistus kirjautuneena myyntisivulla työpöydällä ja puhelimella.

## Optional ideas
- Hävitylle kaupalle päätöspäivä, jolloin voidaan näyttää Severan tapainen hitrate.
- Suljettu-sarakkeen jako Severan tapaan alaryhmiin (Voitettu / Hylätty, syy).
