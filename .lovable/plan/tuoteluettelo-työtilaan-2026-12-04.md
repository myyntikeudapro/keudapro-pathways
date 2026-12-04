# Tuoteluettelo työtilaan

## Arvio: kannattaa, mutta ei uutena rinnakkaisena rekisterinä

Työtilassa on jo Kurssiluettelo (/admin/kurssiluettelo), jossa voi perustaa tuotteen, hinnan ja toteutuskerran. Se on tällä hetkellä tyhjä: 0 tuotetta, 0 hintaa, 0 toteutuskertaa. Verkkosivujen noin 30 palvelua ja koulutusta (esim. AI-Director, Työturvallisuuskortti, Aseptiikka hoitotyössä, Muutosturva) ovat puolestaan vain sivujen sisällössä, eikä niistä ole työtilassa mitään listaa.

Ehdotus: Kurssiluettelo laajennetaan Tuoteluetteloksi, jossa näkyvät samassa listassa sekä verkkosivujen tarjonta että työtilassa perustetut tuotteet. Näin myynti, tuotanto ja markkinointi puhuvat samoista tuotteista samoilla nimillä.

## Mitä käyttäjä näkee

1. Tuoteluettelo-sivu (nykyisen Kurssiluettelon paikalla, sama valikkokohta uudella nimellä)
   - Lista kaikista tuotteista: nimi, palvelualue (Äly, Osaaminen, Noste, Kasvu), linkki verkkosivulle, hinta jos tiedossa, vastuuhenkilö.
   - Haku ja suodattimet: palvelualue, tila, "Vain tarkistettavat".
   - Pieni lukurivi: tuotteita yhteensä, tarkistus vanhentunut, luonnoksia.

2. Ajantasaisuus joka tuotteella
   - Tila: Ajan tasalla, Tarkistettava pian, Tarkistus vanhentunut, Ei tarkistettu.
   - "Merkitse tarkistetuksi" -toiminto tallentaa tarkistajan ja päivän; halutessa lyhyt huomio (esim. "hinta muuttuu 1.1.").
   - Tarkistusväli tuotekohtaisesti, oletus 6 kuukautta.
   - Tila on aina ihmisen kuittaus, sitä ei päätellä automaattisesti.

3. Lisää tuote
   - Näkyvä "Lisää tuote" -painike otsikossa ja tyhjässä tilassa.
   - Kolme tapaa tuoda tiedot: kirjoita tai liitä teksti, lataa tiedosto (PDF, Word), sanele puhumalla (toimii myös puhelimella).
   - Tekoäly ehdottaa kentät lähdeotteineen: nimi, kuvaus, kohderyhmä, kesto, toteutustapa, hinta, palvelualue. Käyttäjä tarkistaa ja korjaa ennen tallennusta.
   - Tuote tallentuu aina luonnoksena. Tekoäly ei julkaise tuotetta, ei lukitse hintaa eikä muuta verkkosivuja. Ääntä ei tallenneta.

4. Tuotekortti ja rivin valikko
   - Muokkaa tietoja, kopioi tuote uudeksi luonnokseksi, arkistoi ja palauta.
   - Tuotetta, jolla on toteutuskertoja, ilmoittautumisia tai lukittu hinta, ei poisteta vaan arkistoidaan; valikko kertoo syyn. Kirjaukseton luonnos voidaan poistaa.
   - Nykyiset hintaversiot ja toteutuskerrat siirtyvät tuotekortin sisään.

## Rajaus ensimmäisessä erässä

- Verkkosivujen sisältö ei muutu luettelosta käsin. Luettelo kertoo, mikä on tarkistettu ja mikä vaatii päivitystä; itse sivun muutos tehdään erikseen.
- Verkkosivujen nykyiset tuotteet tuodaan luetteloon kertaalleen tilaan "Ei tarkistettu", jotta ne voi käydä läpi.
- Tarjouksen tuoterivin valinta luettelosta ei kuulu tähän erään.

## Toteutusjärjestys

1. Tarkistetaan, miten julkinen kurssisivu (/kurssit/…) valitsee näytettävät tuotteet, jotta verkkosivuilta tuodut rivit eivät ilmesty sinne kahteen kertaan.
2. Lisätään tuotteille ajantasaisuus-, arkistointi- ja verkkosivulinkkitiedot sekä tuodaan nykyinen tarjonta luetteloon.
3. Rakennetaan Tuoteluettelo-lista, suodattimet, lukurivi ja "Merkitse tarkistetuksi".
4. Rakennetaan tuotekortti sekä muokkaus, kopiointi, arkistointi ja poisto.
5. Rakennetaan "Lisää tuote" tekstillä, tiedostolla ja sanelulla.
6. Testit säännöille ja tarkistus esikatselussa tietokoneella ja puhelimella ilman oikean datan muutoksia.

## Tekniset tiedot

- Laajennetaan olemassa olevaa `cat_products`-taulua nullable/default-sarakkeilla: `listing_kind` ('catalog' oletus | 'site_page'), `public_path`, `target_group`, `duration_text`, `delivery_mode`, `reviewed_at`, `reviewed_by`, `review_interval_months` (oletus 6), `review_note`, `archived_at`, `archived_by`, `copied_from_id`. Ei uutta rinnakkaistaulua.
- `cat_public_catalog` ja ilmoittautumis-RPC:t rajataan arvoon `listing_kind = 'catalog'`; vaihe 1 varmistaa nykyisen määrittelyn ennen muutosta.
- Verkkosivujen tuotteet siemennetään samassa migraatiossa `src/data/searchIndex.ts`:n palvelulistan pohjalta (nimi, polku, palvelualue), slug-ristiriidat ohitetaan.
- Kirjoitukset roolitarkistetuilla SECURITY DEFINER -funktioilla nykyisen käytännön mukaan: `cat_product_save`, `cat_product_mark_reviewed`, `cat_product_archive` / `_restore`, `cat_product_delete_draft`, `cat_product_copy`; execute vain authenticated ja service_role. Nykyiset suorat insert/update-kutsut `AdminCatalogPage.tsx`:ssä korvataan näillä.
- Ajantasaisuuden laskenta ja poistoehdot `src/lib/productRegister.ts` -tiedostoon testeineen (tilat reviewed_at + välin perusteella; poisto vain ilman toteutuskertoja, ilmoittautumisia ja lukittuja hintoja).
- Tekoälytuonti uudelleenkäyttää tarjoustuonnin ja sanelun rakenteen (henkilöstörajattu, kiintiövalvottu, mitään ei tallenneta ennen ihmisen vahvistusta) uudella tuotekenttien poimintafunktiolla Lovable AI Gatewayn kautta.
- Käyttöliittymä: `AdminCatalogPage.tsx` jaetaan lista-, kortti- ja lisäysosiin; `RowActions`-valikko riveille; navigaation ja tilannekeskuksen nimi "Tuoteluettelo", reitti säilyy ja `/admin/tuoteluettelo` ohjataan samaan.

## Valinnaiset jatkoideat

- Tarjouksen ja myyntityön tuote valitaan luettelosta, jolloin nimi ja hinta tulevat valmiiksi.
- Markkinoinnin tiedonlaadun apuri nostaa vanhentuneet tuotetarkistukset omalle listalleen.
- Verkkosivun tuotetekstin päivitysehdotus luettelosta ihmisen hyväksyttäväksi.
