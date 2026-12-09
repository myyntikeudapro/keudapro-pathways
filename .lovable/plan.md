# Tiedostojen lisääminen toimimaan

## Mitä löytyi (tarkistettu koodista, tietokannasta ja esikatselusta)

- **Valittu tiedosto katoaa lomakkeelta.** Toistin vian esikatselussa: ensimmäinen valittu tiedosto tuli listalle, toinen valinta ei tullut lainkaan, vaikka tiedostonvalitsin hyväksyi sen. Lomake tyhjentää valintakentän ennen kuin se ehtii lukea valitut tiedostot, joten valinta voi hävitä. Silloin kentässä lukee "Ei valittua tiedostoa" ja "Lisää tiedosto" ilmoittaa vain, ettei mitään ole valittu. Tämä vastaa kuvaasi.
- **Yhtään tiedostoa ei ole koskaan tallentunut.** Tiedostoluettelossa on 0 riviä ja tiedostojen tallennustilassa 0 tiedostoa. Itse latausta en voinut kokeilla suunnittelutilassa, joten sen toimivuus varmistetaan toteutuksen ensimmäisenä askeleena.
- **Sallitut muodot nyt:** PDF, Word, Excel, PowerPoint, PNG, JPG, WebP, TXT ja CSV, enintään 25 Mt. Puhelimen HEIC-kuvat, GIF, ZIP ja OpenDocument-tiedostot hylätään.

## Mitä tehdään

1. **Korjataan valinnan katoaminen.** Valitut tiedostot luetaan talteen heti, ennen kentän tyhjennystä. Useita tiedostoja voi valita kerralla tai lisätä yksi kerrallaan.
2. **Selkeämpi lomake.**
   - Valitut tiedostot näkyvät listana nimen ja koon kanssa, ja kentän teksti kertoo määrän ("2 tiedostoa valittu").
   - Tiedostot voi myös raahata ikkunaan.
   - Tallennuspainikkeen nimi on **"Tallenna tiedosto"** (tai "Tallenna 3 tiedostoa"), jotta se erottuu valinnasta. Painike kertoo, jos mitään ei ole valittu.
   - Latauksen aikana näkyy, mikä tiedosto on menossa. Jos jokin epäonnistuu, sen kohdalla lukee syy ja muut tallentuvat silti.
3. **Lisää tiedostomuotoja.** Nykyisten lisäksi: HEIC/HEIF (iPhonen kuvat), GIF, RTF, OpenDocument (ODT, ODS, ODP) ja ZIP. Kokoraja pysyy 25 Mt:ssa. Ohjeteksti päivitetään vastaamaan listaa.
4. **Varmistetaan koko polku oikeasti.** Lisään esikatselussa kolme koetiedostoa (PDF, kuva ja Excel), tarkistan että ne näkyvät Tiedostot-listalla oikeassa ryhmässä, lataan ne takaisin ja vertaan sisältöä, ja poistan koetiedostot lopuksi. Jos lataus pysähtyy palvelimella, korjaan syyn samassa työssä ja kerron sen.
5. **Tarkistetaan kaikki paikat**, joissa "Lisää tiedosto" on: asiakaskortti, myyntityön kortti ja koulutuksen kortin Tiedostot-välilehti.

## Mikä ei muutu

- Tiedostot näkyvät vain työtilan henkilöstölle, eikä niitä lähetetä asiakkaalle.
- Tuodun tarjouksen lähde-PDF pysyy lukittuna.
- Arkistoidun koulutuksen tiedostoja voi lukea, mutta ei lisätä.

## Tekniset tiedot

- `CustomerFiles.tsx` / `AddForm`: `onChange` lukee `Array.from(e.target.files)` muuttujaan ennen `setFiles`-päivitystä ja `e.target.value = ''` -tyhjennystä (nyt päivitysfunktio lukee jo tyhjennetyn FileListin). Lisätään drop-alue ja tiedostokohtainen tila.
- `src/lib/customerFiles.ts`: `FILE_TYPES`-taulun laajennus; testit uusille muodoille ja valinnan säilymiselle.
- `crm-files`-tallennustilan sallitut MIME-tyypit päivitetään `supabase--storage_update_bucket`illa (ei SQL:llä). INSERT-käytäntö ja `crm_file_add` eivät vaadi muutosta, ellei oikea latauskoe paljasta estettä.
- HEIC näkyy vain ladattuna tiedostona; esikatselukuvaa ei tehdä.
- Koe: kirjautunut Playwright-ajo oikealla tallennuksella omilla koetiedostoilla; poisto `crm_file_remove`-polun kautta tunnisteilla, jotka koe itse sai.

## Valinnaiset ideat

- Kuvien pienoiskuvat ja PDF:n avaaminen selaimessa lataamisen sijaan.
- SVG jätetään pois, koska se voi sisältää suoritettavaa koodia.
