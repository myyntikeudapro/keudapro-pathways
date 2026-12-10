# Kouluttajien pätevyystiedot koulutuksen suunnitteluun – raportti 10.12.2026

Tila: toteutettu erillisessä kehitysluonnoksessa. Ei hyväksytty pääprojektiin, ei julkaistu.

## Toteutus
- Kouluttajan kohdalla näkyy kolme erillistä tietoa: vaatimukset, KeudaPROn päätös ja tilaajan päätös. Lisäksi avoimet pakolliset vaatimukset, ehdot, voimassaolo, vertailupäivä ja Avaa arvio (uusi välilehti, sama henkilö, palvelu, sopimus ja rooli).
- Sama yhteenveto: myynnin kouluttajalista ja Lisää kouluttaja -valinta, luovutuksen vastuukouluttajavalinta ja kouluttajalista, Aikataulu ja kouluttajat -välilehden lista sekä koulutuskerran Varaa kouluttaja -valinta ja varatut kouluttajat (koulutuskerran omalla päivällä).
- Arvion rajaus (palvelu, sopimus, palvelukortin rooli) valitaan näkyvästi ja kulkee osoitteessa saman koulutuksen näkymien välillä. Mitään ei tallenneta. Palvelu esitäytetään vain täsmällisestä tunnisteesta, joka osuu yhteen palvelukorttiin; sopimusta ei esitäytetä koskaan.
- Erilliset selitteet: palvelua ei valittu, ei julkaistua vaatimusversiota, roolia ei valittu, henkilö ei ole asiantuntijaverkostossa, tietoja ei voitu ladata. Mikään näistä ei näy hyväksyntänä.
- Tulevaisuuteen päivätty päätös ei näy voimassa olevana ennen päätöspäivää; päättynyt hyväksyntä ei kata myöhempää koulutuskertaa.
- Ei tietorakenteen muutoksia, uusia tallennuksia, käyttöoikeuksia eikä estoja. Valinta-, kapasiteetti-, varaus- ja käynnistyssäännöt ovat ennallaan.

## Testit
- Eristys varmistettu ennen tallennuksia: luonnoksen oma tietokanta, vain keksittyjä tietoja.
- Sääntötestit: 17 uutta (trainerQualification.test.ts), kaikki läpi. Regressiot src/lib ja src/components/admin: 63 tiedostoa, 565/565 läpi. Käännöksen viimeisin tila: OK.
- Kirjautunut selainkoe keksityllä koulutuksella (TESTI 3 Oy), oikeat tallennukset:
  1. palvelua ei valittu valmiiksi; 2. palvelun valinta, yleisarvio, rajaus osoitteessa; 3. vastuukouluttaja (TESTI Valmentaja A) tallennettu ja luettu takaisin; 4. toinen kouluttaja (TESTI Valmentaja C) tallennettu ja luettu takaisin, Avaa arvio -linkin parametrit; 5. sopimuksen valinta tuo sopimuksen lisävaatimuksen ja linkkiin sopimuksen; 6. pääkäyttäjänä oikeasti kirjattu tilaajan ehdollinen koepäätös näkyy ehtoineen ja voimassaoloineen sivun uudelleenlatauksen jälkeen; 7. Aikataulu ja 8. myynti näyttävät samat tiedot samalla rajauksella; 9. 390 px ilman vaakavieritystä; 10. kouluttaja, portaalin asiantuntija ja kirjautumaton eivät saa päätöksiä, näyttöjä tai vaatimuksia eivätkä näe yhteenvetoja.
- Koekoulutus perustettiin palvelimen omilla toiminnoilla koekäyttäjinä (ohjelman tallennus, hyväksyntä, luovutus, vastaanotto); kouluttajien lisäykset tehtiin käyttöliittymässä. Koekoulutus on vain tämän luonnoksen tiedoissa.

## Testaamatta tai avoinna
- Varatun kouluttajan yhteenveto koulutuskerran rivillä: selaimessa ei varattu kouluttajaa koulutuskerralle (koehenkilöillä ei ole työtilatunnusta); päiväsäännöt on katettu sääntötesteillä ja varausvalikon tekstit luettiin selaimesta.
- Päivittyminen ilman uudelleenlatausta, kun päätös kirjataan toisessa välilehdessä: toteutettu (haku päivittyy välilehteen palatessa ja saman välilehden muutoksista), mutta kokeiltu vain uudelleenlatauksella.
- Palvelun esitäyttö oikealla tunnisteella selaimessa: esimerkkipalvelukorteilla ei ole tunnisteita; katettu sääntötesteillä.
- Myyntinäkymästä tuotantoon vievät muut linkit eivät vielä kuljeta rajausta; luovutuksen linkit Aikatauluun ja myyntiin kuljettavat.
- Pysyvä koulutuksen ja sopimuksen kytkentä: myöhempi vaihe.
