# Markkinoinnin tekoälyapurit työtilassa

## Arvio lyhyesti

Kuvan malli on hyvä jäsennys, mutta kymmentä erillistä agenttia ei kannata rakentaa. Kolme niistä tuottaa KeudaPROlle heti hyötyä, koska tarvittava tieto on jo työtilassa. Loput saavat valmiin paikan, ja osa hoituu paremmin muualla kuin markkinointisivulla.

Tarpeellisuus: kyllä, mutta pienenä. Tiimissä on kolme henkilöä, joten hyöty tulee siitä, että luonnokset ja viikkokatsaus syntyvät valmiiksi – ei siitä, että agentteja on paljon.

## Arvio agenteittain

| # | Agentti | Arvio | Paikka |
|---|---|---|---|
| 08 | Analytiikka | Rakennetaan ensin. Käynnit, yhteydenotot, mainoskulut ja kaupat ovat jo työtilassa. | Markkinointi |
| 03 + 06 | Sisältö ja some | Rakennetaan ensin, yhtenä apurina: sama aihe tuottaa artikkeliluonnoksen ja LinkedIn-julkaisun. | Markkinointi |
| 09 | Tiedonlaatu | Rakennetaan ensin. Kuuluu Asiakkaat-sivulle, ei markkinointiin. Enimmäkseen sääntöpohjainen. | Asiakkaat |
| 02 | Asiakasymmärrys | Toinen erä. Kannattaa vasta, kun kauppoja on kirjattu enemmän. | Markkinointi |
| 10 | ABM | Toinen erä. Asiakaskohtainen viestiluonnos kuuluu myyntikorttiin. | Myynti |
| 05 | Mainonta | Paikka valmiiksi. Mainostekstit ja budjettiehdotus luonnoksina; kampanjat tehdään edelleen erikseen. | Markkinointi |
| 04 | Haku | Paikka valmiiksi. Hakusanatutkimus tehdään tässä keskustelussa; työtilassa näkyy aihelista. | Markkinointi |
| 01 | Strategia | Ei omaa agenttia. Tehdään 1–2 kertaa vuodessa; työtilassa näkyvät tavoitteet ja painopisteet. | Markkinointi |
| 07 | Automaatio | Odottaa. Markkinointiviestit vaativat ensin vahvistetun markkinointiluvan yhteyshenkilöille. | Markkinointi |

## Mitä rakennetaan

### 1. Apurit-välilehti markkinointisivulle
- Kymmenen korttia kuvan jäsennyksellä, jokaisessa tila: Käytössä, Tulossa tai Hoidetaan muualla (linkki oikeaan paikkaan).
- Tulossa-kortti kertoo, mitä apuri tekee ja mitä sen käyttöönotto vaatii.
- Sivun yläosassa sama työnkulku kuin kuvassa: tavoite, luonnos, tarkistus, hyväksyntä, julkaisu, mittaus.

### 2. Analytiikka-apuri
- Painike "Tee viikkokatsaus": mikä kanava ja palvelu toi yhteydenottoja, mikä ei, ja enintään kolme ehdotusta.
- Jokaisen väitteen vieressä luku ja aikaväli, josta se on laskettu. Jos tietoa on liian vähän, apuri sanoo sen.
- Katsaus tallentuu vasta, kun käyttäjä hyväksyy sen.

### 3. Sisältö- ja someapuri
- Käyttäjä antaa aiheen, palvelun ja kohderyhmän. Apuri tekee artikkeliluonnoksen ja LinkedIn-julkaisun KeudaPROn äänellä.
- Luonnokset listassa tiloilla Luonnos, Tarkistettu, Hyväksytty, Julkaistu.
- Apuri ei julkaise mitään. Julkaisu merkitään käsin, ja LinkedIn-teksti kopioidaan itse.
- Hinnat, päivämäärät ja väitteet merkitään tarkistettaviksi, ellei niille ole lähdettä sivuston sisällössä.

### 4. Tiedonlaadun tarkistus Asiakkaat-sivulle
- Lista ehdotuksista: mahdolliset kaksoiskappaleet, puuttuva Y-tunnus, liittämättömät yhteyshenkilöt, puutteelliset tiedot.
- Jokainen rivi vie korjauspaikkaan. Mitään ei yhdistetä tai muuteta automaattisesti.

## Yhteiset säännöt
- Apuri vain ehdottaa. Ihminen hyväksyy ennen kuin mikään tallentuu, julkaistaan tai lähetetään.
- Väitteillä on lähde tai ne merkitään tulkinnaksi.
- Apuri ei lähetä viestejä, ei muuta mainosbudjetteja eikä muuta asiakastietoja.
- Henkilötietoja ei anneta apurille sisältö- ja analytiikkatehtävissä.
- Käyttö on rajattu henkilöstölle, ja käytölle on tuntikohtainen katto.

## Mitä ei tehdä tässä erässä
- Automaattista some- tai sähköpostilähetystä.
- Agenttien keskinäistä ketjutusta tai erillistä orkestrointia.
- Mainoskampanjoiden luontia tai muokkausta työtilasta.

## Tekninen toteutus
- `src/lib/marketingAgents.ts`: kymmenen apurin rekisteri (tunniste, nimi, tila, sijainti, käyttöönoton ehto); Apurit-välilehti ja kortit luetaan siitä.
- `AdminMarketingPage`: uusi välilehti `apurit` MARKETING_TABS-listaan; erillinen komponentti `MarketingAgents.tsx`.
- Tietokanta: `mkt_drafts` (laji, palvelu, aihe, sisältö, lähteet, tila, hyväksyjä, aikaleimat) ja `mkt_reviews` (viikkokatsaukset); RLS vain editor/admin, kirjoitukset roolitarkistettujen funktioiden kautta, tilasiirtymät palvelimella.
- Edge-funktio `marketing-assistant`: palvelimella varmennettu henkilöstöistunto, rajattu syöte, kiinteät tehtävätyypit (`weekly_review`, `content_draft`), Lovable AI Gateway SDK, striimaus; mitään ei tallenneta funktiosta käsin.
- Viikkokatsauksen luvut lasketaan nykyisillä raportointifunktioilla ja annetaan mallille valmiina aggregaatteina, jotta luvut eivät poikkea raporteista.
- Sisältöapurin lähteenä vain julkiset palvelutiedot; ei CRM-tietoja.
- Tiedonlaatu: `src/lib/dataQuality.ts` puhtaana sääntölaskentana asiakasrekisterin nykyisistä lukukyselyistä, ei tekoälyä ensimmäisessä versiossa.
- Erillinen fail-closed-kiintiö ennen jokaista tekoälykutsua.
- Testit: rekisterin tilat, tiedonlaadun säännöt, luonnoksen tilasiirtymät, roolitarkistukset.

## Toteutusjärjestys
1. Apurit-välilehti ja kymmenen paikkaa.
2. Analytiikka-apuri.
3. Sisältö- ja someapuri.
4. Tiedonlaadun tarkistus.

## Valinnaisia ideoita
- Hyväksytyn artikkelin vienti suoraan sisältöeditoriin luonnoksena.
- Sisältökalenteri luonnosten julkaisupäivistä.
- Viikkokatsaus mukaan nykyiseen viikkosähköpostiin.
