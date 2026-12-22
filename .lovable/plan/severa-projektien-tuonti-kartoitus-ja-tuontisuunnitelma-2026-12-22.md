# Severa-projektien tuonti – kartoitus ja tuontisuunnitelma

Tämä on vain luku -kartoituksen tulos ja ehdotus. Mitään ei ole tallennettu, muutettu eikä julkaistu.

## 1. Kartoituksen tulos

Aineisto: 178 projektia (Severa-numerot 1003–1556), 59 Severa-asiakaskorttia, projektipäällikköinä Satu Vainio (117) ja Heikki Kallunki (61). Tila, todelliset päivät, sopimusarvo ja laskutus ovat kaikilla riveillä tyhjiä.

Vertailu Työtilan asiakasrekisteriin tehtiin pelkällä Severa-asiakasnumerolla:

| Tulos | Asiakaskortteja | Projekteja |
|---|---|---|
| Asiakaskortti löytyy Työtilasta yksikkönä | 55 | 123 |
| Tekninen kortti "Avoimet koulutukset" (2000), ei tuotu asiakkaaksi | 1 | 47 |
| Tekninen kortti "Keuda projektipohjat" (20000), ei tuotu asiakkaaksi | 1 | 5 |
| Asiakas vielä tuomatta: PKMO ry (2011) odottaa Y-tunnuksen hyväksyntää | 1 | 1 (nro 1288) |
| Asiakas vielä tuomatta: Riihimäen kaupunki (2118), Y-tunnus puuttuu | 1 | 2 (nrot 1507, 1402) |

Havainnot:

- Keravan kaupungin projektit jakautuvat viidelle yksikölle (mm. työllisyysalue 16 projektia). Projekti liitetään yksikköön, jolloin yksikön oma historia säilyy.
- Seitsemän sisäistä projektia on kortilla Keuda Koulutuspalvelut Oy (200001), joka on rekisterissä tavallisena asiakkaana.
- Kolme Severa-projektia voi olla sama työ kuin Työtilan nykyinen projekti: 1539 (Jumisko) ja #2000, 1537 (Romu Keinänen) ja #2003, 1497 (Keravan ensiapukoulutukset) ja #2006. Näitä ei saa tuoda kaksoiskappaleiksi eikä yhdistää nimen perusteella; yhteys vahvistetaan käsin.
- Monen muutosturvaprojektin nimessä on yksityishenkilön sukunimi. Ne vaativat rajatun näkyvyyden.
- Kartoitustiedoston Severa-asiakasnumero on saatu vertaamalla projektiviennin asiakasnimeä asiakasvientiin. Yhteys on siis kartoituksessa tehty nimellä, vaikka tulos on yksiselitteinen. Alkuperäistä projektivientiä ei ollut tämän viestin liitteenä, vain kartoitus.

Nykyiset rakenteet Työtilassa:

- Projektinumero (2000 alkaen) syntyy myyntityölle ensimmäisestä tarjouksesta, eikä sitä voi muuttaa. Numeroituja projekteja on 7 (2000–2006).
- Myyntityöllä on valinnainen Severa-numero, mutta se on vapaasti muokattava tekstikenttä, ei lukittu eikä yksilöllinen.
- Tarjous vaatii summan ja arvioidun päätöspäivän; tilaus vaatii mm. tarjousversion, yhteyshenkilön, ALV:n, alkamispäivän, ehdot ja loppusumman; toteutus liittyy tilaukseen. Tilaus merkitsee myynnin voitetuksi ja käynnistää laskutusvalmiuden seurannan.
- Asiakastuonnin erät ja rivipäätökset (tuontierä, rivi, päätös, tekijä) ovat jo olemassa ja toimivat Severa-lähteelle.

Johtopäätös: historiaprojektia ei voi tallentaa myyntityöksi, tarjoukseksi tai tilaukseksi keksimättä summia ja päiviä, ja se synnyttäisi myyntitapahtumia ja laskutusseurantaa. Tarvitaan oma, erillinen rakenne.

## 2. Ehdotus tietomallista

Uusi Severa-projektien rekisteri, joka on asiakasrekisterin osa eikä rinnakkainen myyntijärjestelmä:

```text
Asiakas (Y-tunnus)
  └─ Yksikkö (Severa-asiakasnumero)
       └─ Severa-projekti (Severa-projektinumero, lukittu)
            ├─ lähdetiedot sellaisenaan (nimi, projektipäällikkö, Deadline, Kehitys)
            ├─ tuontipolku (yksi viidestä)
            ├─ vahvistetut tiedot (tila, päivät, arvo, laskutus) + kuka, milloin, mistä
            └─ valinnainen yhteys Työtilan projektiin (#2000-sarja)
```

- Severa-projektinumero on lukittu ja yksilöllinen lähdetunniste. Historiaprojekti ei saa Työtilan projektinumeroa eikä kuluta numerosarjaa.
- Deadline ja Kehitys tallennetaan vain lähdearvoina ja näytetään otsikolla "Severan lähdetieto, ei vahvistettu". Niistä ei lasketa tilaa, valmiutta eikä euroja.
- Tila, todellinen alku ja loppu, sopimusarvo ja laskutuksen tila ovat tyhjiä, kunnes ne vahvistetaan. Jokaisella on lähde: Severa-vienti (tiedosto ja erä) tai käsin vahvistettu (henkilö ja päivä).
- Rekisteri ei luo myyntitöitä, tarjouksia, tilauksia, laskutuseriä, tehtäviä, ilmoituksia eikä viestejä, eikä sen arvoja lasketa myynnin tunnuslukuihin tai tavoitteisiin.

Tuontipolut:

1. Käynnissä olevat ja tulevat asiakasprojektit: tuodaan rekisteriin tilalla "vahvistamatta". Kun tila on vahvistettu käynnissä olevaksi, projektin voi erillisellä toiminnolla "Jatka Työtilassa" liittää olemassa olevaan tai uuteen myyntityöhön. Työtilan projektinumero syntyy vasta nykyisen säännön mukaan ensimmäisestä tarjouksesta. Tämä ei ole osa tuontia.
2. Päättyneet projektit: asiakkuushistoriaa asiakaskortin ja yksikön alla, vain luettavissa.
3. Avoimien koulutusten toteutukset (47): historiarivejä ilman asiakasta, oma ryhmänsä. Ei luoda tuotteita eikä toteutusajankohtia, koska tuotteiden luonti on pysäytetty täsmäytyslistaan asti. Tuoteyhteys lisätään myöhemmin.
4. Sisäiset kehittämisprojektit (7): oma ryhmänsä, ei näy asiakkuushistoriassa eikä myyntiluvuissa.
5. Tekniset projektipohjat (5): ei tuoda. Rivipäätös "ei tuoda" jää talteen, jotta sama tiedosto ei ehdota niitä uudelleen.

Polkuja 1 ja 2 ei eroteta tuonnissa, koska tila puuttuu. Kaikki 119 asiakasprojektia tuodaan tilalla "vahvistamatta" ja jakautuvat vasta vahvistuksen jälkeen.

## 3. Ehdotus tuontinäkymästä

Paikka: Asiakkaat → Tuonti Severasta, uusi välilehti "Projektit". Vain pääkäyttäjälle, sama toimintatapa kuin asiakastuonnissa.

Esikatselun ryhmät:

- Valmiit: asiakaskortti löytyi numerolla (rivillä näkyy asiakas, yksikkö ja Y-tunnus)
- Asiakas puuttuu: PKMO ry ja Riihimäen kaupunki, linkki asiakastuonnin riviin
- Mahdollinen sama työ Työtilassa: samalla asiakkaalla on jo projekti; valinta "liitä projektiin #…" tai "eri työ"
- Avoimet koulutukset
- Sisäiset
- Projektipohjat (ei tuoda)
- Jo tuotu

Rivillä: hyväksy, muuta polkua tai ohita. Henkilön nimen sisältävä projekti merkitään "sisältää henkilön nimen" ja näkyy vain myynnille ja pääkäyttäjälle. Hyväksyntä erissä, erän yhteenveto ennen tallennusta ja sen jälkeen.

Asiakaskortille uusi osio "Severa-historia" yksiköittäin: Severa-numero, nimi, projektipäällikkö, tila tai "tila vahvistamatta". Haku löytää projektin myös Severa-numerolla.

## 4. Tietojen täydentäminen myöhemmin

- Täydennys Severa-viennistä: uusi tiedosto täsmätään vain Severa-projektinumerolla. Näkymä näyttää rivikohtaisen eron (nykyinen arvo → tiedoston arvo). Tyhjät kentät täyttyvät hyväksynnällä; käsin vahvistettua arvoa ei korvata ilman rivikohtaista päätöstä. Tuntematon numero tai muuttunut asiakasnumero pysäyttää rivin.
- Käsin vahvistus: projektin rivillä "Vahvista tiedot" (tila, päivät, arvo, laskutus), tallentuu tekijä ja päivä.
- Täydennys ei missään tilanteessa luo tilauksia tai laskutuseriä. Jos käynnissä olevan projektin laskutus halutaan Työtilaan, se tehdään erikseen "Jatka Työtilassa" -polulla.

## 5. Puuttuvat tiedot

Severasta tarvitaan projektikohtaisesti: tila, todellinen alku- ja päättymispäivä, sopimusarvo, laskutettu ja laskuttamatta oleva määrä, projektityyppi, tuote, asiakkaan yhteyshenkilö sekä Kehitys-kentän määritelmä. Avoimista koulutuksista lisäksi osallistujamäärä.

Muuta:

- Projektivienti, jossa on Severan asiakasnumero suoraan rivillä. Jos sitä ei saa, asiakaskartan 59 riviä vahvistetaan kerran ennen tuontia.
- Riihimäen kaupungin Y-tunnus ja PKMO ry:n Y-tunnuksen hyväksyntä asiakastuonnissa.

## 6. Päätettävät asiat

1. Hyväksytäänkö erillinen Severa-projektien rekisteri (ei myyntitöitä, tarjouksia eikä tilauksia historiasta)?
2. Tuodaanko avoimien koulutusten 47 toteutusta historiariveiksi ilman asiakasta?
3. Saavatko kouluttajat nähdä Severa-historian? Ehdotus: eivät.
4. Ovatko 1539, 1537 ja 1497 samoja töitä kuin #2000, #2003 ja #2006?

## 7. Eteneminen ja ensimmäinen turvallinen erä

1. Tämän suunnitelman hyväksyntä. Ei vielä muutoksia tuotantoon.
2. Rakenne ja tuontinäkymä erilliseen testiympäristöön keksityllä aineistolla (TESTI-nimet), kuten asiakastuonnissa. Testit: lukittu Severa-numero, ei kaksoiskappaleita samasta tiedostosta, roolit, ei yhtään uutta myyntityötä, tarjousta, tilausta, laskutuserää tai ilmoitusta.
3. Erillinen hyväksyntä käyttöönotolle.
4. Ensimmäinen erä: 10 projektia, joilla asiakaskortti löytyi numerolla, asiakkaalla on yksi yksikkö, nimessä ei ole henkilön nimeä, Deadline ei ole tulevaisuudessa eikä asiakkaalla ole nykyistä Työtilan projektia. Tila jää "vahvistamatta". Tuloksen tarkistus ennen jatkoa: 10 uutta Severa-projektia, myyntityöt, tarjoukset, tilaukset ja projektinumerosarja täsmälleen ennallaan.
5. Sen jälkeen 25 rivin erissä; tekniset ja epäselvät ryhmät viimeisenä erillisillä päätöksillä.

## Tekniset tiedot

- Uusi taulu `crm_legacy_projects`: `source_system` ('Severa'), `source_project_no` (yksilöllinen, muuttumaton vartijatriggerillä), `name`, `unit_id` → `crm_org_units`, `organization_id`, `path`, `owner_id`, `source_raw` jsonb (Deadline, Kehitys, projektipäällikkö), `status`, `started_on`, `ended_on`, `contract_value`, `billing_state` sekä kenttäkohtainen `verified` jsonb (lähde, tekijä, aika, erä), `lead_id` (valinnainen yhteys `booking_requests`-riviin), `contains_person_name`, `import_batch_id`.
- `crm_import_batches` saa lajin (asiakkaat, projektit, projektitäydennys); rivipäätökset käyttävät nykyistä `crm_import_rows`-taulua.
- Kirjoitukset vain roolitarkistetuilla SECURITY DEFINER -funktioilla (`crm_project_import_stage`, `crm_project_import_apply`, `crm_legacy_project_verify`, `crm_legacy_project_link_lead`); suora kirjoitus estetty, luku RLS:llä myynnille ja pääkäyttäjälle.
- Asiakasyhteys: `crm_org_units.source_system = 'Severa'` ja `source_customer_no`; ei nimitäsmäystä.
- Tauluun ei tule triggereitä, jotka koskevat `booking_requests`-, `crm_offers`-, `crm_orders`- tai laskutustauluja; `crm_project_number_seq` ei ole käytössä.
- `booking_requests.severa_number` jää ennalleen; näkyvä Severa-yhteys luetaan jatkossa `lead_id`-linkistä.
- Puhdas tuontilogiikka `src/lib/projectImport.ts` testeineen, näkymä `CustomerImport.tsx`:n rinnalle.
