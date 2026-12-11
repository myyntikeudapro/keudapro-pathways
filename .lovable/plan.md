# Puitesopimukset työtilaan

## Nykytila (tarkistettu)

- Tuotannon suppilossa on neljä saraketta: Luovutuksessa, Valmistelussa, Toteutuksessa ja Päättyneet. Sarake määräytyy tehdystä työstä, kortteja ei siirretä käsin.
- Jokainen koulutus viittaa yhteen tilaukseen, ja tilaus yhteen hyväksyttyyn tarjoukseen. Työtilassa ei ole paikkaa sopimukselle, josta tilataan toistuvasti samoilla hinnoilla.
- Sana "puitesopimus" on käytössä vain kumppaniorganisaatioiden sopimuksissa (Asiantuntijaverkosto), ja palvelukohtaisilla pätevyysvaatimuksilla on oma asiakassopimusrivinsä. Kumpikaan ei liity tilauksiin tai tuotantoon, ja molemmat ovat tyhjiä.

## Suositus: ei viidettä saraketta, vaan oma välilehti

Puitesopimus ei ole koulutuksen vaihe. Se on voimassa samaan aikaan, kun sen alla on koulutuksia valmistelussa, toteutuksessa ja päättyneinä. Sarakkeena se joko näyttäisi saman koulutuksen kahdessa paikassa tai jäisi kortiksi, joka ei koskaan liiku.

Siksi:

```text
Tuotanto:  Koulutusprojektit | Päivän työ | Luovutukset | Puitesopimukset | Resurssit ja kalenteri | Laskutusvalmiit

Puitesopimus (Keravan kaupunki – ensiapukoulutukset 2026–2028)
   ├─ sovitut hinnat ja toteutusmalli
   ├─ Tilaus 1 → koulutus → suppilo (Valmistelussa → Toteutuksessa → Päättyneet)
   ├─ Tilaus 2 → koulutus → suppilo
   └─ Uusi tilaus puitesopimuksesta
```

Jokainen puitesopimuksesta tilattu koulutus kulkee suppilossa kuten muutkin, ja kortissa on merkintä "Puitesopimus: …". Suppilon yllä on suodatin, jolla näkee vain yhden puitesopimuksen koulutukset.

## Mitä rakennetaan

### 1. Puitesopimus

- Perustetaan hyväksytystä tarjouksesta painikkeella **Tee tästä puitesopimus** (Kerava) tai suoraan asiakkaalle ilman tarjousta (Helsinki, toimittajarekisterit).
- Tiedot: asiakas, nimi, sopimusviite, voimassaolo, vastuuhenkilöt (myynti ja tuotanto), sopimus- ja maksuehdot, laskutustapa, toteutusmalli (kesto, toteutustapa, osallistujamäärä, ohjelman runko) ja hinnasto riveittäin (esim. koulutuspäivä, puolipäivä, valmennustunti).
- Valinnainen enimmäismäärä tai -arvo (esim. 40 päivää tai 80 000 €), jos sopimuksessa on katto.
- Sopimusasiakirja liitetään tiedostona.
- Tilat: luonnos, voimassa, päättynyt. Hinnasto lukittuu, kun sopimus merkitään voimassa olevaksi; hinnanmuutos on uusi hinnastoversio alkamispäivineen, ja aiemmat tilaukset säilyttävät omat hintansa.

### 2. Tilaus puitesopimuksesta

- Painike **Uusi tilaus puitesopimuksesta**: valitaan hinnaston rivit ja määrät, päivät, tilaajan yhteyshenkilö ja kirjataan asiakkaan tilausvahvistus (tapa ja viite, kuten nykyisessä tilauksessa).
- Uutta tarjousta ei tehdä. Hinnat, ALV, ehdot ja toteutusmalli tulevat puitesopimukselta eikä niitä kirjoiteta uudelleen.
- Tulos on tavallinen tilaus ja koulutus: luovutus, kouluttaja, koulutuskerrat, toteumat ja laskutus toimivat nykyisillä säännöillä. Ohjelman runko ja edellisen tilauksen kouluttaja tulevat ehdotuksina.
- Tilausta ei voi tehdä päättyneelle sopimukselle. Jos päivät menevät voimassaolon yli tai katto ylittyy, lomake varoittaa ja vaatii perustelun.

### 3. Puitesopimuksen kortti

- Yhteenveto: tilattu, toteutettu ja laskutusvalmis määrä sekä jäljellä oleva osuus katosta.
- Lista tilauksista ja koulutuksista vaiheineen, linkit kortteihin.
- Huomautus, kun voimassaolo päättyy 90 päivän sisällä.
- Sama kortti näkyy asiakaskortilla osiossa "Puitesopimukset" ja myynnissä asiakkaan tiedoissa.

### 4. Myynti

- Voitettu tarjous, josta on tehty puitesopimus, ei jää odottamaan "Voitettu – luovuttamatta" -sarakkeeseen, vaan näkyy merkinnällä "Puitesopimus voimassa".
- Myynnin arvo kirjautuu tilauksista, kuten nyt. Puitesopimuksen arvioitu kokonaisarvo näytetään erikseen eikä sitä lasketa toteutuneeseen myyntiin.

## Mitä ei muuteta

- Suppilon neljä saraketta ja niiden säännöt.
- Laskutusvalmiuden säännöt: jokainen tilaus laskutetaan oman suunnitelmansa mukaan.
- Nykyiset tilaukset ja koulutukset. Keravan ja Helsingin sopimukset perustetaan käsin, kun toiminto on valmis.
- Kumppanien puitesopimukset Asiantuntijaverkostossa pysyvät erillään (ne ovat toimittajasopimuksia, eivät asiakassopimuksia).

## Tekniset tiedot

- Uudet taulut `crm_frameworks` (asiakas, viite, voimassaolo, tila, omistajat, ehdot, toteutusmalli, katto, lähdetarjousversio) ja `crm_framework_prices` (versioitu hinnasto riveittäin); `crm_orders.framework_id` ja `crm_orders.framework_price_version` valinnaisina sarakkeina.
- Kaikki kirjoitukset roolitarkistetuilla, toistoturvallisilla tietokantafunktioilla: `crm_framework_save`, `crm_framework_activate`, `crm_framework_new_prices`, `crm_framework_close` ja `crm_framework_order`, joka luo tilauksen rivit lukitusta hinnastosta ja käyttää olemassa olevaa tilauksen vahvistuspolkua (ostaja Y-tunnuksella, ei nimivertailua). Henkilökohtaiset muutosturvatapaukset suljetaan pois.
- Ensimmäinen toteutusvaihe on selvittää, miten `crm_confirm_company_order` vaatii hyväksytyn tarjousversion, ja valita sen mukaan, tehdäänkö puitetilaukselle oma vahvistusfunktio vai laajennetaanko nykyistä.
- Palvelukohtaisten pätevyysvaatimusten asiakassopimus (`exp_contracts`) linkitetään puitesopimukseen valinnaisella viitteellä, jotta samaa sopimusta ei kirjata kahteen paikkaan.
- Käyttöliittymä: uusi välilehti `/admin/tuotanto?osio=puitesopimukset`, kortti-ikkuna, tilauslomake, merkintä ja suodatin suppilossa, osio asiakaskortilla. Yhteenvedon luvut lasketaan yhdellä jaetulla funktiolla.
- Testit: hinnaston lukitus, tilauksen hinnat tulevat hinnastosta, katon ja voimassaolon varoitukset, päättyneelle sopimukselle ei tilausta, yhteenvedon laskenta.
- Koe tehdään TESTI-asiakkaalla ja TESTI-sopimuksella, jotka poistetaan. Oikeita tilauksia tai Netvisoria ei käytetä.

## Valinnaiset ideat

- Tilaajan tilauspyyntö omalla linkillä (asiakas ehdottaa päiviä, myynti vahvistaa).
- Puitesopimuksen vuosiraportti asiakkaalle: toteutetut päivät, osallistujat ja palaute.
- Muistutus vastuuhenkilölle, kun sopimuksesta ei ole tilattu mitään puoleen vuoteen.
