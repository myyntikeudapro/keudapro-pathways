# Tuotannon suppilo tuotannon pääsivulle

## Näkemys

Ajatus on hyvä ja kannattaa toteuttaa. Myynnissä putki näyttää yhdellä silmäyksellä, missä kaupat ovat. Tuotannossa sama tieto on nyt hajallaan kolmessa paikassa (Koulutusprojektit-lista, Luovutukset, Laskutusvalmiit), eikä päättyneille koulutuksille ole lainkaan "siivousvaihetta" – ne jäävät listaan tai katoavat näkyvistä rastin taakse.

Yksi tarkennus ehdotukseesi: lisäisin viidennen sarakkeen sijaan arkiston erilliseksi näkymäksi, jotta suppilossa näkyy vain keskeneräinen työ.

## Mitä käyttäjä näkee

Tuotannon pääsivun (Koulutusprojektit) alaosaan tulee suppilo neljällä sarakkeella, samalla ulkoasulla kuin myynnin putki:

```text
| Luovutuksessa | Valmistelussa | Toteutuksessa | Päättyneet        |
| 1 kpl         | 2 kpl         | 1 kpl         | 3 kpl             |
|---------------|---------------|---------------|-------------------|
| Attendo Oy    | Yritys B      | Yritys D      | Yritys E          |
| Odottaa       | 2 aloitus-    | Kirjaa        | Laskutus kesken   |
| vastaanottoa  | ehtoa puuttuu | toteuma       | [Arkistoi]        |
| [Vastaanota]  | [Jatka]       | [Jatka]       |                   |
```

Sarakkeiden sisältö:

1. Luovutuksessa – myynnin luovuttamat koulutukset, joita tuotanto ei ole vielä vastaanottanut tai joiden täydennys (kouluttaja, kapasiteetti, asiakasviesti) on kesken.
2. Valmistelussa – vastaanotetut koulutukset, joita ei ole vielä aloitettu (aikatauluttamatta, aloitusehtoja puuttuu tai valmis odottamaan aloitusta).
3. Toteutuksessa – käynnissä olevat sekä ne, joiden toteumia vielä kirjataan.
4. Päättyneet – toteumat kirjattu, ei vielä arkistoitu.

Jokaisessa kortissa:

- koulutuksen nimi ja asiakas
- liikennevalo (kunnossa / seurattava / este) ja syy
- vastuuhenkilö
- yksi "seuraava askel" -painike, joka vie suoraan oikeaan kohtaan (sama ohjaus kuin listassa ja koulutuskortilla)
- Päättyneet-sarakkeessa lisäksi Arkistoi-painike

Arkistoi-painikkeen toiminta:

- Kysyy vahvistuksen ennen arkistointia.
- Jos laskutus tai maksutila on vielä kesken, painike kertoo sen selkeästi eikä arkistoi (esim. "Laskutus kesken – merkitse laskutetuksi ennen arkistointia"). Näin mikään laskuttamaton ei katoa näkyvistä.
- Arkistoitu koulutus poistuu suppilosta ja listoista, mutta säilyy asiakaskortin historiassa ja löytyy "Näytä arkistoidut" -valinnalla, josta sen voi palauttaa.
- Arkistointi ei poista mitään, ei lähetä viestejä eikä muuta laskutusta.

Suppilon yllä toimivat samat haku- ja vastuuhenkilösuodattimet kuin koulutuslistassa. Puhelimella sarakkeet vieritetään sivusuunnassa kuten myynnissä.

## Rajaukset

- Perutut koulutukset eivät näy suppilossa.
- Suppilossa ei näytetä euroja eikä tunteja (aiemman päätöksen mukaisesti).
- Kortteja ei raahata sarakkeesta toiseen: vaihe määräytyy tehdystä työstä, jotta suppilo ei voi näyttää muuta kuin todellisen tilanteen.
- Nykyinen lista, Gantt ja viikkoaikajana säilyvät ennallaan.

## Tekniset tiedot

Tarkistettu nykytila:

- `prod_deliveries.production_status` sallii arvot suunnittelu, käynnissä, päättynyt, peruttu; arkistointitietoa ei ole. Tuotannossa on tällä hetkellä yksi koulutus (suunnittelu).
- Vaiheet lasketaan jo `src/lib/productionBoard.ts`:ssä (aikatauluttamatta, valmistelu, aloitusvalmis, kaynnissa, toteumat, paattynyt) ja luovutuksen vaiheet `src/lib/handoffSteps.ts`:ssä.

Toteutus:

1. Migraatio: `prod_deliveries.archived_at timestamptz null` ja `archived_by uuid null`. Kaksi roolitarkistettua SECURITY DEFINER -funktiota `prod_delivery_archive(delivery_id)` ja `prod_delivery_unarchive(delivery_id)`; arkistointi sallitaan vain, kun toteumat on kirjattu ja laskutus ei ole kesken; idempotentti. Ei suoria asiakaspuolen päivityksiä.
2. `productionBoard.ts`: uusi `funnelColumns(data, handoffs, now)` joka ryhmittelee olemassa olevat `BoardRow`-vaiheet neljään sarakkeeseen ja lisää luovutusjonon kohteet; `boardRows` ohittaa arkistoidut. Sama laskenta kuin listassa, jotta luvut eivät eroa.
3. Uusi `ProductionFunnel`-komponentti Koulutusprojektit-osion loppuun; käyttää myynnin putken sarake- ja korttityylejä sekä työtilan sävytettyä muotokieltä.
4. "Näytä arkistoidut" -valinta koulutuslistaan ja palautustoiminto.
5. Arkistoidut suljetaan pois päivän työstä, resurssinäkymästä ja tilannekeskuksen luvuista; asiakaskortin historia näyttää ne edelleen.
6. Testit: sarakejako vaiheittain, arkistoinnin esto laskutuksen ollessa kesken, arkistoidun piilotus ja palautus. Tietokantafunktiot kuivaharjoitellaan perutussa transaktiossa; oikeita tietoja ei muuteta.
7. Selaintarkistus 1280 ja 390 pikselin leveyksillä ilman tallennuksia.

## Valinnaiset ideat

- Sarakeotsikkoon keskimääräinen läpimenoaika (vrk) vaiheittain.
- Automaattinen muistutus, kun koulutus on ollut Päättyneet-sarakkeessa yli 30 päivää.
