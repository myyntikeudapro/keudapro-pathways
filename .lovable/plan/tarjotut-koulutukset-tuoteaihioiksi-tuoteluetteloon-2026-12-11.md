# Tarjotut koulutukset tuoteaihioiksi Tuoteluetteloon

## Nykytila (tarkistettu)

- Tarjouksella ei ole yhteyttä Tuoteluetteloon. Koulutuksen nimi kirjoitetaan vapaana tekstinä tarjouksen sisältöön ja hintariville (esim. "Edustusruokakurssi").
- Tuoteluettelossa on nyt 25 riviä, kaikki verkkosivujen tuotteita. Työtilassa perustettuja tuotteita ei vielä ole.
- Tarjouksia on neljä (Aseptiikka, SF6-kaasu, Perehdyttäjän perehdyttäminen, Edustusruokakurssi). Yhdestäkään ei ole syntynyt tuotetta, eikä mistään näe, mitä samasta aiheesta on aiemmin tarjottu.
- Tuoteluettelon muistiinpanoissa "tarjouksen tuoterivin valinta luettelosta" on kirjattu myöhemmin tehtäväksi. Tämä suunnitelma toteuttaa sen.

## Ehdotus

Tuoteaihio ei synny automaattisesti jokaisesta tarjouksesta, vaan tarjouksen tekijä päättää yhdellä painalluksella. Syy: sama koulutus kirjoitetaan eri tarjouksiin hieman eri nimillä ("Edustusruokakurssi", "Edustusruokakurssi Puolustusvoimille"), ja automaattinen luonti täyttäisi luettelon kaksoiskappaleilla, joita kukaan ei siivoa.

### 1. Tarjouslomakkeelle kohta "Tuote"

- Kenttä, josta haetaan Tuoteluettelon tuotetta nimellä. Kirjoitettaessa näkyvät osuvat tuotteet, myös luonnokset.
- Jos sopivaa ei ole, painike **Perusta tuoteaihio tästä tarjouksesta**. Aihio saa tarjouksesta nimen, kohderyhmän, keston, toteutustavan ja kuvauksen. Se tallentuu luonnoksena, ei näy verkkosivuilla eikä saa lukittua hintaa.
- Kohta on valinnainen: tarjouksen voi tallentaa ja hyväksyä ilman tuotetta. Jos tuote puuttuu, lomake muistuttaa siitä huomautuksella, ei estä.
- Tarjouksen tuonnissa (tekoälytuonti) sama kohta näkyy tarkistusvaiheessa; tekoäly ei perusta tuotetta itse.

### 2. Tuotekortille osio "Tarjottu aiemmin"

Tuoteluettelon tuotekortilla näkyvät kaikki tarjoukset, joissa tuote on valittu:

- asiakas, päivä, tarjouksen tila (luonnos, lähetetty, voitettu, hävitty)
- osallistujamäärä, kesto ja toteutustapa
- hinta ilman arvonlisäveroa ja hintarivit
- linkki tarjoukseen

Tästä näkee yhdellä silmäyksellä, mitä samasta teemasta on tarjottu ja millä hinnalla.

### 3. Vertailukohta uutta tarjousta tehdessä

Kun tarjoukselle valitaan tuote, lomake näyttää saman tuotteen aiemmat tarjoukset tiiviinä listana (asiakas, päivä, hinta, tila) ja painikkeen **Kopioi pohjaksi**. Kopio on aina luonnos nykyisten kopiointisääntöjen mukaan: asiakasta, päiviä ja hyväksyntöjä ei kopioida.

### 4. Nykyiset neljä tarjousta

Näille ei perusteta tuotteita automaattisesti. Myyntinäkymässä tarjousrivillä näkyy merkintä "Ei tuotetta", ja tuotteen voi valita tai perustaa jälkikäteen myös hyväksytylle tarjoukselle, koska tuotelinkki ei ole sopimuksen sisältöä.

## Mitä ei muuteta

- Tarjouksen hinnat, rivit, hyväksyntä ja tilaus pysyvät ennallaan. Tuotteen valinta ei täytä eikä muuta hintoja.
- Tuotteen suunnitteluhinta ja lukitut hintaversiot pysyvät erillään tarjousten hinnoista.
- Verkkosivut ja julkinen kurssitarjonta eivät muutu. Aihio julkaistaan vain erikseen nykyisellä tavalla.
- Henkilökohtaiset muutosturvatapaukset jäävät ulkopuolelle.

## Tekniset tiedot

- Uusi sarake `crm_offers.product_id` (viittaus `cat_products`-tauluun, tyhjä sallittu). Linkki on tarjouksella eikä versiolla, jotta se ei kuulu lukittuun sopimussisältöön ja sen voi asettaa myös hyväksynnän jälkeen.
- Kirjoitus vain roolitarkistetuilla tietokantafunktioilla:
  - `crm_offer_set_product(p_offer, p_product)` – asettaa tai poistaa linkin, kirjaa muutoslokiin.
  - `crm_offer_create_product_draft(p_offer, p_name)` – luo `listing_kind = 'catalog'`, `status = 'luonnos'` -tuotteen nykyisen tuotteen luontisäännön kautta ja linkittää sen samassa tapahtumassa; toistettu kutsu ei luo toista.
- Luku: `cat_product_offer_history(p_product)` palauttaa tarjoukset, uusimman version tiedot ja summan; vain editor/admin, muutosturvatapaukset suodatettu.
- Käyttöliittymä: tuotevalitsin `OfferDraftFields`- ja `OfferImportDialog`-komponentteihin, "Tarjottu aiemmin" -osio `ProductDialogs`-tuotekorttiin, "Ei tuotetta" -merkintä tarjousriville. Summat lasketaan jaetulla funktiolla `src/lib`-kansiossa, jotta tuotekortti ja tarjouslomake näyttävät saman luvun.
- Testit: säännöt "aihio on aina luonnos", "linkki ei muuta hintoja", "toistettu perustaminen ei luo kaksoiskappaletta" ja historian summalaskenta.
- Koe tehdään TESTI-tarjouksella ja TESTI-tuotteella, jotka poistetaan kokeen jälkeen. Puolustusvoimien tarjoukseen ei kosketa.

## Valinnaiset ideat

- Tuoteluetteloon suodatin "Tarjottu, ei vielä julkaistu", josta näkee aihiot, joista voisi tehdä verkkosivutuotteen.
- Tuotekortille yhteenveto: tarjottu kertaa, voitettu kertaa, hintahaarukka.
- Samankaltaisen nimen varoitus aihiota perustettaessa ("Luettelossa on jo Edustusruokakurssi").
