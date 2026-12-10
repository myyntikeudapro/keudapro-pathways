# Kouluttajien pätevyystiedot koulutuksen suunnitteluun

## Tavoite
Kouluttajaa valittaessa ja jo valittujen kouluttajien kohdalla näkyvät palvelun vaatimusten täyttyminen, KeudaPROn päätös ja tilaajan hyväksyntä. Samoja tietoja ei kirjata uudelleen eri vaiheissa.

## Tarkistettu lähtötilanne
- Asiantuntijaverkostossa ovat jo palvelukortit, versioidut vaatimukset, osaamisnäytöt, arviot ja erilliset hyväksyntäpäätökset. `expertRequirements.ts` sisältää yhteiset vertailusäännöt.
- Myynti ja tuotannon luovutus käyttävät yhteistä kouluttajalistaa (`TrainingTrainers`). Luovutuksessa on myös erillinen vastuukouluttajavalinta.
- Tuotannon Aikataulu-välilehdellä on yhteinen kouluttajalista sekä koulutuskertakohtainen varausvalinta. Varausvalinta käyttää tällä hetkellä työtilan käyttäjiä.
- Palvelukortilla voi olla tuotteen ja toteutuspohjan tunniste. Sopimuksella on asiakasorganisaation tunniste, mutta pelkkä sama asiakas ei yksilöi koulutukseen kuuluvaa sopimusta.

## 1. Oikea palvelu, sopimus ja rooli
- Hyödynnetään koulutuksesta saatavat täsmälliset tuotteen ja toteutuspohjan tunnisteet. Yksiselitteinen palveluyhteys esitäytetään; nimeä tai toimialaa ei käytetä päättelemiseen.
- Jos palvelua ei voida yksilöidä, näytetään **Valitse arvioitava palvelu**. Useasta osumasta ei valita ensimmäistä automaattisesti.
- Sopimus ja palvelukortin rooli valitaan näkyvästi. Ilman sopimusvalintaa näytetään vain palvelun yleinen arvio ja maininta, ettei sopimuskohtaisia tarkennuksia ole arvioitu.
- Koulutuksen vastuukouluttaja/apukouluttaja-roolia ei rinnasteta automaattisesti palvelukortin samantapaiseen roolinimeen.
- Tässä erässä arvioinnin rajaus välitetään saman koulutuksen näkymiin ja osoitteen valintoihin. Sitä ei tallenneta uutena sopimussitoumuksena. Pysyvä koulutus–sopimuskytkentä rajataan myöhemmäksi.

## 2. Yhteinen pätevyysyhteenveto
Kouluttajasta näytetään kolme erillistä tietoa:

1. **Vaatimukset:** täyttyvät todennetusti / puuttuu tai todentamaton / ei täyty / vaatii ihmisen arvion.
2. **KeudaPROn päätös:** hyväksytty, hyväksytty ehdoin, hylätty tai ei kirjattu.
3. **Tilaajan päätös:** hyväksytty, hyväksytty ehdoin, hylätty, puuttuu tai ei vaadita.

Näytetään avoimet pakolliset vaatimukset, hyväksynnän ehdot ja voimassaolo. **Avaa arvio** avaa saman henkilön, palvelun, sopimuksen ja roolin asiantuntijaverkostossa uuteen välilehteen.

Puuttuva palveluyhteys, julkaisematon vaatimusversio, puuttuva rekisteriyhteys ja tietojen latausvirhe erotetaan toisistaan. Mikään niistä ei näytä henkilöä hyväksyttynä. Rekisteriin linkittämätöntä työtilan käyttäjää ei yhdistetä henkilöön nimellä tai sähköpostilla.

## 3. Näkyvyys kaikissa kouluttajavalinnoissa
- **Myynti:** koulutuksen kouluttajalista ja Lisää kouluttaja -valinta.
- **Tuotannon luovutus:** vastuukouluttajan valinta, valittu vastuukouluttaja ja muiden kouluttajien lisääminen.
- **Aikataulu ja kouluttajat:** koulutuksen koko kouluttajalista sekä koulutuskertakohtaisen varausvalinnan yhteenveto.

Valintalistassa näytetään lyhyt tila; valitun henkilön alla tarkempi yhteenveto. Jo nimetyt henkilöt säilyvät näkyvissä, vaikka hyväksyntä myöhemmin vanhenisi. Usean kouluttajan tuki säilyy.

Koulutuskertojen nykyisiä varaussääntöjä ei laajenneta: ilman työtilatunnusta toimiva rekisterikouluttaja saa pätevyysy yhteenvedon koulutuksen kouluttajalistalla, mutta hänelle ei luoda tunnusta tai uutta varauspolkua.

## 4. Rajat
- Tiedot ovat tässä erässä ohjaavia: puuttuva pätevyys tai tilaajan hyväksyntä ei luo uutta estoa kouluttajan valinnalle, luovutukselle tai käynnistykselle.
- Nykyiset valinta-, kapasiteetti-, varaus- ja käynnistysrajat säilyvät.
- Ei automaattisia hyväksyntöjä, pistelukuja, tekoälyarvioita, sähköposteja tai laskutusmuutoksia.
- Oikeita kouluttajia, päätöksiä tai PDF-liitteitä ei muuteta tämän toteutuksen yhteydessä.

## Tekniset toteutusperiaatteet
- Yksi yhteinen pätevyysyhteenvedon laskenta ja esitystapa; hyödynnetään `compare`, `decisionInForce`, `finalStatus` ja `fitLink` -toimintoja.
- Kouluttajaviite ratkaistaan rekisterin `id`/`user_id`-yhteydellä, ei portaalitunnuksesta.
- Haut ovat yhteisiä, välimuistitettuja ja sivutettuja; ei erillistä tietokantahakua jokaiselle valikkoriville. Näyttöjen ja päätösten haut rajataan arvioitaviin henkilöihin ja palveluun.
- Päätöksen, näytön tai arvion muutoksen jälkeen yhteenvedot päivittyvät myös koulutuksen näkymissä.
- Päivärajat tulkitaan Helsingin ajassa. Yleisarviolle ilmoitetaan vertailupäivä; koulutuskerralla voimassaolo tarkistetaan sen päivälle. Tulevaisuudessa päättyvä hyväksyntä ei näytä kattavan myöhempää koulutuskertaa.
- Käytetään nykyisiä henkilökunnan lukuoikeuksia. Uutta henkilörekisteriä, taulua, kirjoitustoimintoa tai käyttöoikeutta ei lisätä.

## Testaus ja toimitus
Toteutus tehdään erillisessä kehitysluonnoksessa, jonka testitietokannan eristys varmistetaan ennen koetietojen luomista.

Sääntötesteillä tarkistetaan vähintään:
- täsmällinen palveluyhteys ja moniselitteisen yhteyden käsittely;
- rekisteritunnuksellinen ja työtilatunnukseen linkitetty kouluttaja;
- varmennettu ja tarkistamaton näyttö;
- puuttuva, ehdollinen, hylätty, kumottu ja vanhentunut päätös;
- väärän sopimuksen, roolin tai vaatimusversion päätöksen poissulkeminen;
- sopimustarkennukset sekä palvelu, joka ei vaadi tilaajan hyväksyntää;
- tyhjä vaatimusjoukko ja latausvirhe eivät anna perusteetonta hyväksyntää.

Kirjautuneessa selainkokeessa lisätään synteettiselle koulutukselle vastuukouluttaja ja toinen kouluttaja, luetaan tallennus takaisin ja tarkistetaan samat pätevyystiedot myynnissä, luovutuksessa ja Aikataulu-välilehdellä. Muutetaan koepäätöstä ja varmistetaan tiedon päivittyminen sekä Avaa arvio -linkin oikea kohde. Tarkistetaan tietokone ja puhelin sekä henkilökunnan ja muiden käyttäjien tietorajaus.

Lopuksi toimitetaan testitulokset ja katselmoitava luonnos. Pääprojektiin hyväksyminen ja julkaiseminen tehdään vain erillisellä luvalla.
