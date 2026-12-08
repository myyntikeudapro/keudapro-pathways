# Toteutuskerrat tuotannolle, myynnille vain karkea ajankohta

## Mistä tökkääminen johtuu (tarkistettu)

- Ohjelmalla on nyt vain yksi Alkaa- ja yksi Päättyy-kenttä kellonaikoineen. Monipäiväinen koulutus (esim. Mitsubishi: 19.5.–16.9., neljä toteutusta, kaksi ryhmää päivässä) ei mahdu siihen.
- Hyväksyntä vertaa jokaista ohjelmatekstin "klo …" -mainintaa tuohon yhteen kellonaikaan. Kun tekstissä on useita päiviä eri ajoilla, tarkistus hylkää ohjelman aina, eikä myyjä voi korjata sitä muuten kuin poistamalla tekstistä tietoa.
- Käynnistyksessä koulutukselle syntyy vain yksi toteutuskerta koko aikavälille, ja tuotanto joutuu rakentamaan loput käsin.
- Luovutus ilman kapasiteettia on nyt poikkeuspolku, joka vaatii kirjallisen riskiperustelun, vaikka se on käytännössä tavallinen tilanne.

## Ehdotus: työnjako

```text
MYYNTI                                   TUOTANTO
Tarjous -> Tilaus -> Ohjelman sisältö -> Luovutus -> Vastaanotto -> Kouluttaja
           (alku- ja loppupäivä,                      -> Toteutuskerrat (päivät, kellonajat, tila)
            toteutuskertojen määrä,                   -> Kapasiteetti -> Asiakasviesti -> Valmistelu
            osallistujamäärä)
```

Suositus: kyllä, kellonajat ja yksittäiset päivät kuuluvat tuotannolle. Myynti vastaa siitä, mitä asiakkaalle on myyty; tuotanto siitä, milloin ja miten se toteutetaan.

## Mitä muuttuu

### 1. Myynnin ohjelmavaihe kevenee
- Alkaa ja Päättyy ovat pelkkiä päivämääriä (tulevat valmiiksi tilaukselta, muokattavissa). Kellonaikaa ei kysytä.
- Uudet kentät: toteutuskertojen määrä ja osallistujamäärä, esitäytettyinä tarjouksen tiedoista.
- Ohjelmatekstin kellonaikoja ei enää verrata mihinkään myynnin vaiheessa. Vuosiluku-, asiakas- ja kouluttajanimitarkistukset säilyvät.
- Myyjän hyväksyntä tarkoittaa: sisältö ja laajuus vastaavat asiakkaan hyväksymää tarjousta.

### 2. Toteutuskerrat omaksi listakseen
- Uusi osio "Toteutuskerrat": rivi per kerta, jossa päivä, alkaa, päättyy, ryhmä tai otsikko ja paikka. Rivejä voi lisätä, kopioida (esim. "sama viikon välein") ja poistaa, joten 4 tai 20 päivää hoituu samalla tavalla.
- Tekoäly esitäyttää rivit tarjouksesta, sähköpostiketjusta ja liitteistä:
  - tarkat päivät ja ajat löytyvät -> valmiit rivit lähdeotteineen
  - vain määrä ja karkea toive ("4 x 0,5 pv, startti keväällä, jatko syksyllä") -> oikea määrä rivejä tilassa "Ajankohta sovitaan", toive näkyvissä rivillä
- Rivit ovat ehdotuksia: näkyvästi merkittyjä, muokattavia, ja tallentuvat vasta ihmisen toimesta. Tekoäly ei hyväksy mitään.
- Myyjä näkee listan ja voi täydentää sen, jos ajat on jo sovittu, mutta se ei estä luovutusta.

### 3. Luovutus aikaisemmaksi ja tavalliseksi poluksi
- Luovutus onnistuu, kun tilaus on vahvistettu ja ohjelman sisältö hyväksytty. Kouluttaja, kapasiteetti ja toteutuskerrat eivät ole myynnin ehtoja.
- Pakollinen riskiperustelu poistuu tavalliselta polulta; tilalle vapaaehtoinen "Viesti tuotannolle". Tämä muuttaa aiemman päätöksen (perustelu pakollinen) – kerro, jos haluat sen säilyvän.
- Myynnin etenemisjana lyhenee: Tarjous -> Tilaus -> Ohjelma -> Luovutus. Kapasiteetti ja tilauskytkentä eivät näy myyjälle erillisinä vaiheina; tilaus kytketään luovutuksen yhteydessä.

### 4. Tuotannon tehtävälista
1. Vastaanota
2. Nimeä kouluttaja
3. Sovi toteutuskerrat (uusi) – esitäytetty lista tarkistetaan ja täydennetään
4. Osallistujamäärä ja kapasiteetti
5. Ilmoita asiakkaalle ja kuittaa
6. Avaa valmistelu

Koulutusta ei voi käynnistää ennen kuin jokaisella toteutuskerralla on päivä ja kellonajat, kouluttaja on nimetty, kapasiteetti hyväksytty ja asiakasviesti kuitattu. Käynnistyksessä toteutuskerrat syntyvät suoraan listasta (ei enää yhtä koko jakson mittaista kertaa).

### 5. Nykyiset keskeneräiset koulutukset
- Mitsubishi ja Attendo: nykyinen alku- ja loppuaika muutetaan päiviksi ja toteutuskerrat ehdotetaan tarjouksesta. Mitään ei hyväksytä tai luovuteta puolestasi.

## Toteutusjärjestys
1. Kellonaikatarkistus pois myynnin hyväksynnästä ja päivämääräkentät – poistaa nykyisen jumin heti.
2. Toteutuskerrat-lista ja esitäyttö tarjouksen tiedoista.
3. Luovutuksen ehdot ja etenemisjanat (myynti ja tuotanto).
4. Tuotannon uusi vaihe ja käynnistyksen esto.
5. Testit synteettisellä datalla; kuivaharjoitus Mitsubishin kortilla tallentamatta.

## Tekniset tiedot
- `company_programme_defects`: poistetaan `conflicting_clock`-vertailut; `programme_date_invalid` tarkistaa vain päivät ja vuoden. Sama muutos `programmeReview`-funktioon (src/lib/companyTraining.ts) ja `stepChecks.ts`.
- Ohjelman `programme`-jsoniin `sessions`-taulukko (päivä, alku, loppu, otsikko/ryhmä, paikka, tila sovittu/avoin) ja `plannedSessions`, `plannedParticipants`. Tuotantovastaava saa tallentaa toteutuskerrat luovutuksen jälkeen ilman, että myynnin sisältöhyväksyntä raukeaa (kuten deferred-luovutus seuraa nyt revisioita).
- Uusi palvelinfunktio toteutuskertojen tallennukseen (roolitarkistus, revisiotunniste, Helsingin aika helsinkiTime-säännöin, DST-aukot hylätään).
- `company_ready`: uusi este `sessions_unscheduled`. Käynnistysfunktio luo `prod_sessions`-rivit listasta nykyisen yhden rivin sijaan.
- `company_handoff_submit`: ehdoiksi ohjelman hyväksyntä + tilaus; tilauskytkentä samassa kutsussa. `company_handoff_submit_deferred` jää yhteensopivuuden vuoksi mutta ei näy käyttöliittymässä.
- Esitäyttö: `delivery_details` (päivät ja kellonajat) jäsennetään deterministisesti riveiksi; `offer-import-extract` palauttaa lisäksi rakenteisen `sessions`-ehdotuksen lähdeotteineen. `agreedTimes` jää vain yhden yhteisen kellonajan oletukseksi riveille.
- Päivitettävät: `handoffSteps.ts`, `productionFunnel.ts` (vaiheet), `CompanyTrainingSales.tsx`, luovutuskortti, testit; AGENTS.md- ja muistisäännöt (handoff-deferral, lean-next-step).
- Ei muutoksia tilaukseen, laskutukseen tai asiakasviestien lähetykseen.

## Avoin valinta
- Pidetäänkö kirjallinen perustelu pakollisena, kun luovutetaan ennen kouluttajaa ja kapasiteettia? Suunnitelmassa se on vapaaehtoinen viesti.
