# Kouluttajien pätevyystiedot koulutuksen suunnitteluun

## Tavoite
Kouluttajan valinnassa ja jo valitun henkilön kohdalla näkyy kolme erillistä tietoa: palvelun vaatimusten täyttyminen, KeudaPROn päätös ja tilaajan hyväksyntä. Sama yhteenveto näkyy myynnissä, tuotannon luovutuksessa ja Aikataulu ja kouluttajat -välilehdellä. Usean kouluttajan tuki säilyy.

## Tarkistettu nykytila
- Tämä luonnos käyttää omaa erillistä tietokantaansa, jossa on vain esimerkkitietoja (10 asiantuntijaa, 2 palvelukorttia, 5 päätöstä, ei yhtään koulutusta). Synteettiset tallennuskokeet voidaan siis tehdä täällä.
- Vertailu, päätöksen voimassaolo, lopullinen tila ja Avaa arvio -linkki ovat jo olemassa asiantuntijaverkostossa, ja linkki avaa oikean henkilön, palvelun, sopimuksen ja roolin.
- Koulutuksen ainoa täsmällinen palvelutunniste on toteutuspohjan tunniste, ja se syntyy vasta toteutukselle. Myynnin ja luovutuksen vaiheessa täsmällistä tunnistetta ei ole, joten niissä palvelu valitaan käsin.
- Sopimuksella on asiakas, mutta ei kytkentää yksittäiseen koulutukseen.
- Nykyinen päätöksen voimassaolotarkistus ei huomioi päätöspäivää: tulevaisuuteen päivätty päätös näyttäisi jo voimassa olevalta. Tämä korjataan uudessa yhteenvedossa.
- Kouluttajavalinnat ovat kolmessa paikassa: myynnin kouluttajalista, luovutuksen vastuukouluttajavalinta ja kouluttajalista sekä Aikataulu-välilehden lista ja koulutuskertojen Varaa kouluttaja -valinta.

## Mitä käyttäjä näkee
1. **Arvion rajaus** jokaisen kouluttajalistan yläpuolella: arvioitava palvelu, sopimus ja palvelukortin rooli.
   - Palvelu esitäytetään vain, kun toteutuspohjan tunniste osuu täsmälleen yhteen palvelukorttiin. Muuten näkyy "Valitse arvioitava palvelu" eikä mitään valita valmiiksi.
   - Sopimus valitaan aina itse. Ilman sopimusta näytetään yleisarvio ja teksti "Sopimuskohtaisia tarkennuksia ei arvioitu".
   - Rooli valitaan palvelukortin rooleista; koulutuksen vastuukouluttaja- tai apukouluttajaroolia ei rinnasteta siihen.
   - Valinta kulkee saman koulutuksen näkymien välillä osoitteen mukana. Se ei tallennu eikä luo sopimussitoumusta.
2. **Yhteenveto henkilön alla** kolmena erillisenä rivinä:
   - Vaatimukset: täyttyvät todennetusti / puuttuu tai todentamaton / ei täyty / vaatii ihmisen arvion
   - KeudaPROn päätös: hyväksytty / hyväksytty ehdoin / hylätty / ei kirjattu
   - Tilaajan päätös: hyväksytty / hyväksytty ehdoin / hylätty / puuttuu / ei vaadita
   - Lisäksi avoimet pakolliset vaatimukset, ehdot, voimassaolo, vertailupäivä ja Avaa arvio (uusi välilehti).
3. **Lyhyt tila valikoissa**: Lisää kouluttaja -dialogissa, vastuukouluttajan valinnassa ja koulutuskerran Varaa kouluttaja -valinnassa. Koulutuskerralla vertailupäivä on kyseisen koulutuskerran päivä.
4. **Erilliset selitteet** tilanteille, joissa arviota ei voida näyttää: palvelua ei ole valittu, vaatimusversiota ei ole julkaistu, henkilöllä ei ole rekisteriyhteyttä, tietoja ei voitu ladata. Mikään näistä ei näy hyväksyntänä.
5. Jo nimetty kouluttaja pysyy listalla, vaikka hyväksyntä vanhenisi; tila vain näkyy.

## Rajat
- Vain ohjaavaa tietoa: ei uusia estoja valinnalle, luovutukselle, kapasiteetille tai käynnistykselle.
- Ei pisteitä, tekoälyarvioita, sähköposteja, laskutusta eikä automaattisia hyväksyntöjä.
- Ei uusia tauluja, kirjoitustoimintoja, käyttöoikeuksia eikä tietorakenteen muutoksia.
- Oikeita kouluttajia, päätöksiä tai liitteitä ei muuteta. Luonnosta ei hyväksytä eikä julkaista ilman erillistä lupaa.
- Pysyvä koulutuksen ja sopimuksen kytkentä jää myöhempään vaiheeseen.
