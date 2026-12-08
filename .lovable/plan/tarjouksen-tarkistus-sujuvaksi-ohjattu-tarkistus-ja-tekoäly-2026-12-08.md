# Tarjouksen tarkistus sujuvaksi – ohjattu tarkistus ja tekoäly täydentäjänä

## Miksi nyt takkuaa

Tarkistin nykyisen toteutuksen ja SF6-tarjouksen (Romu Keinänen Oy):

- "Tarkista tuotu tarjous" -painike vain vierittää tarjouslistan kohdalle. Se ei avaa mitään lomaketta eikä kerro, mitä pitää tehdä.
- Luonnosvaiheessa ainoa tapa edetä on huomata pieni tilavalikko ja vaihtaa siitä itse Luonnos → Lähetetty → Hyväksytty. Vasta sen jälkeen hyväksynnän kirjauslomake ilmestyy.
- Hyväksynnän lomakkeessa alkamis- ja päättymispäivä, sopimusehdot, maksuehto, hyväksyntätapa ja viite ovat tyhjiä, vaikka tieto olisi jo tuodussa PDF:ssä, sähköpostissa tai puhelumuistiossa. Tuonti poimii toivotun ajankohdan ja laskutustavan, mutta niitä ei viedä näihin kenttiin.
- SF6-tarjouksella on tallessa kaksi lähdeaineistoa, joita ei hyödynnetä tässä vaiheessa lainkaan.

## Tavoite

Yksi painike avaa yhden tarkistusnäkymän, jossa kaikki tiedossa oleva on valmiiksi täytetty, puuttuvat kohdat näkyvät selvästi ja jokaisessa vaiheessa on yksi selkeä jatkopainike.

## Mitä rakennetaan

### 1. Ohjattu "Tarjouksen tarkistus" -näkymä

Painike avaa tarjouksen kohdalle tarkistusnäkymän (ei pelkkää vieritystä):

```text
Tarjouksen tarkistus – SF6-kaasun turvallinen käsittely …
 ✓ Asiakas ja yhteyshenkilö      Romu Keinänen Oy · Kristiina Tuomenoksa
 ✓ Sisältö ja hintarivit         1 860,00 € (alv 0)
 ✓ ALV                           25,5 %
 ! Ajankohta                     [alkaa] [päättyy]      ← tekoälyn ehdotus + lähde
 ! Sopimusehdot                  [...]
 ! Maksuehto                     [...]
 [ Tekoäly: tarkista ja täydennä ]

 Missä vaiheessa tarjous on?
 [ Merkitse lähetetyksi ]   [ Asiakas hyväksyi → kirjaa hyväksyntä ]
```

- Tilavalikon tilalle selkeät vaihepainikkeet: luonnoksesta "Merkitse lähetetyksi" tai suoraan "Asiakas hyväksyi"; lähetetystä "Asiakas hyväksyi" / "Asiakas hylkäsi". Tilavalikko jää tarjouksen kolmen pisteen valikkoon korjauksia varten.
- "Asiakas hyväksyi" avaa samassa näkymässä hyväksynnän kirjauksen (tapa + viite) valmiiksi täytetyillä tiedoilla, ja tallennuksen jälkeen tilauksen vahvistuslomake avautuu suoraan ja näkymä siirtyy siihen.
- Puuttuvat kohdat nimetään, ja painike vie ensimmäiseen puuttuvaan kenttään (sama toimintatapa kuin muissa vaihepainikkeissa).

### 2. Automaattinen esitäyttö jo olemassa olevasta tiedosta (ilman tekoälyä)

Ennen tekoälyä täytetään se, mikä on jo varmaa:

- tuonnissa tarkistetut kentät (ajankohta, laskutustapa, hyväksynnän todiste) viedään vastaaviin kohtiin
- sopimus- ja maksuehdot ehdotetaan saman asiakkaan edellisestä hyväksytystä tarjouksesta, jos sellainen on
- asiakas ja yhteyshenkilö asiakasrekisteristä

Esitäytetyt kentät merkitään "Esitäytetty – tarkista", ja niitä voi muokata.

### 3. Tekoäly tarkistajana ja täydentäjänä

"Tekoäly: tarkista ja täydennä" (käynnistyy itsestään kerran, kun näkymä avataan ja siinä on puutteita ja lähdeaineistoa):

- lukee tarjouksen tallennetut lähteet (tuotu PDF-teksti, sähköpostikeskustelu, puhelumuistion litterointi), tarjouksen nykyiset tiedot ja kortin yhteydenpitomerkinnät
- ehdottaa puuttuvat kohdat (päivät, sopimusehdot, maksuehto, hyväksyntätapa ja -viite) sanatarkan lähdeotteen kanssa
- tekee ristiintarkistuksen: huomauttaa, jos lähteessä on eri summa, ALV, ajankohta tai osallistujamäärä kuin tarjouksella
- kertoo suoraan, jos jotain tietoa ei löydy mistään lähteestä ("Maksuehtoa ei mainita aineistossa – kysy asiakkaalta tai kirjaa itse")

Rajat pysyvät samoina kuin muussakin tekoälykäytössä: tekoäly vain ehdottaa ja täyttää kentät näkyvästi merkittyinä, ihminen painaa tallennuksen ja hyväksynnän. Tekoäly ei merkitse tarjousta hyväksytyksi, ei vahvista tilausta, ei laskuta eikä viesti. Jos lähteessä näkyy asiakkaan hyväksyntä, se näytetään ehdotuksena hyväksynnän viitteeksi – kirjaus on aina ihmisen.

### 4. Sama sujuvuus seuraavaan vaiheeseen

- Hyväksynnän jälkeen tilauslomake aukeaa heti samoilla tiedoilla, ja prosessijanan painike vaihtuu muotoon "Vahvista tilaus".
- Tyhjä "lomake ilmestyy tähän, kun…" -laatikko korvataan painikkeella, joka vie tarkistusnäkymän oikeaan kohtaan.

## Rajaukset

- Ei muutoksia hyväksyntä-, tilaus- tai laskutussääntöihin eikä tietokannan rakenteeseen.
- Hyväksytty ja lukittu tarjousversio pysyy muuttumattomana kuten nyt.
- Muut vaiheet (ohjelma, kapasiteetti, luovutus) eivät muutu tässä erässä; sama tarkistaja voidaan lisätä niihin myöhemmin.

## Tekniset yksityiskohdat

- Ensimmäinen askel: varmistetaan SF6-tarjouksen version kentät ja lähteiden sisältö kyselyllä (mitä puuttuu, mitä lähteistä löytyy) ja käytetään sitä testitapauksena.
- Uusi `src/lib/offerCheck.ts`: tarkistuslista (kohdat, tila, puutteet), deterministinen esitäyttö ja ehdotusten yhdistäminen; yksikkötestit. `workspaceNextStep` osoittaa samaan tehtävään, mutta kohde on uusi `OfferCheckPanel`.
- `OfferCheckPanel.tsx` korvaa tarjousrivin tilavalikon myyntikortilla; `OfferVersionApproval` saa alkuarvot paneelista. Vaihepainikkeet käyttävät `StepButton`ia ja `stepChecks`-puutteita.
- Tekoäly: `offer-import-extract`-funktioon uusi tila `check` (henkilöstölle rajattu, sama `crm_ai_import_consume`-kiintiö, tiukka skeema: arvo + varmuus + lainaus, ei tallennusta eikä lokitusta). Syötteenä `crm_source_documents.text_content`, tarjousversion kentät ja kortin yhteydenpitomerkinnät rajatulla pituudella. Malli ja kutsutapa säilyvät nykyisinä.
- Tallennus nykyisillä poluilla: luonnosversion kentät päivittyvät vain käyttäjän tallennuksesta, hyväksyntä `approveOfferVersion`in kautta; palvelimen tarkistukset pysyvät ratkaisevina.
- Tarkistus selaimessa SF6-tapauksella tallentamatta lopullista hyväksyntää; AGENTS.md:ään sääntö tarkistusnäkymästä.

## Valinnaisia jatkoideoita

- Oletusehdot (esim. vakiomaksuehto) asetuksiin, jolloin ne esitäyttyvät myös ensimmäisellä kaupalla.
- Sama tekoälytarkistaja ohjelman hyväksyntään ja luovutukseen.
