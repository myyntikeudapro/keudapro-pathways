# Tärkeimmät korjaustyökalut: esteet, osallistujat ja tarjousluonnokset

## Tavoite

Virheellisen kirjauksen voi korjata tai poistaa samasta paikasta, jossa se näkyy. Työkalut ovat rivin kolmen pisteen valikossa, kuten tehtävissä. Hyväksyttyä tai toteutunutta tietoa ei poisteta.

## Nykytila (tarkistettu)

- Esteet (koulutuskortti → Tehtävät ja esteet): voi lisätä ja merkitä ratkaistuksi. Tekstiä ei voi muokata eikä virheellistä estettä poistaa.
- Osallistujat (koulutuskortti): roskakoripainike on jo olemassa ja se piilottaa osallistujan listalta, kirjaukset säilyvät. Poistettua ei voi palauttaa, eikä nimeä tai sähköpostia voi korjata rivillä.
- Tarjoukset (Myynti → Tarjoukset ja myyntikortti): voi lisätä, nimetä, kopioida ja vaihtaa tilaa. Luonnosta ei voi poistaa eikä perua.
- Tiedoissa on nyt 0 estettä, 0 osallistujaa ja 3 tarjousta (1 luonnos, 2 hyväksyttyä), joten muutos ei koske olemassa olevia kirjauksia.

## Mitä rakennetaan

### 1. Esteet

- Rivin valikko: Muokkaa tekstiä, Vaihda vastuuhenkilö, Merkitse ratkaistuksi, Avaa uudelleen, Poista.
- Poista on tarkoitettu virheelliselle kirjaukselle ja kysyy vahvistuksen. Ratkaistua estettä ei poisteta, koska se on historiaa; valikko kertoo syyn.
- "Lisää este" -painike osion otsikkoon nykyisen pelkän tekstikentän rinnalle, myös tyhjään tilaan.

### 2. Osallistujat

- Roskakoripainikkeen tilalle rivin valikko: Muokkaa nimeä ja sähköpostia, Poista listalta.
- Jos osallistujalla ei ole läsnäolo- tai suorituskirjauksia eikä hän ole tullut kurssi-ilmoittautumisesta, väärin lisätty rivi poistetaan kokonaan.
- Muussa tapauksessa osallistuja poistetaan vain listalta ja kirjaukset säilyvät. Valikko kertoo, kumpi tapahtuu.
- Listan alle "Näytä listalta poistetut" ja niille Palauta listalle.

### 3. Tarjousluonnokset

- Tarjousrivin toiminnot kootaan valikkoon: Muokkaa nimeä, Kopioi uudeksi tarjoukseksi, Peru tarjous, Poista luonnos.
- Poista luonnos on sallittu vain, kun tarjous on luonnos, sillä ei ole asiakkaan hyväksymää versiota eikä siitä ole tehty tilausta. Luonnoksen versiot ja rivit poistuvat mukana; tuodut lähdeaineistot jäävät myyntityölle.
- Peru tarjous on lähetetylle tai muuten poistokelvottomalle avoimelle tarjoukselle: tila muuttuu Peruttu-tilaksi, tarjous jää näkyviin historiaan ja putoaa ennusteesta. Perutun voi palauttaa luonnokseksi.
- Hyväksyttyä tarjousta ei voi poistaa eikä perua; valikko kertoo syyn.

## Tarkistus

- Testit säännöille: ratkaistua estettä ei voi poistaa; kirjauksia sisältävää osallistujaa ei poisteta kokonaan; hyväksyttyä tai tilaukseen johtanutta tarjousta ei voi poistaa eikä perua; peruttu tarjous ei näy ennusteessa.
- Palvelimella kokeillaan kielletyt poistot ja kirjautumattoman pääsy peruttavassa tapahtumassa.
- Esikatselussa käydään läpi valikot tietokoneella ja puhelimella synteettisellä testikirjauksella, joka poistetaan lopuksi. Oikeita tarjouksia ei muuteta.

## Tekniset yksityiskohdat

- Yksi migraatio: roolitarkistetut SECURITY DEFINER -funktiot `prod_blocker_remove`, `prod_participant_remove` (palauttaa `deleted`/`hidden`), `prod_participant_restore`, `crm_offer_delete_draft` ja `crm_offer_withdraw`; `crm_offers_status_check` laajennetaan arvolla `withdrawn`. Ei sarakkeiden poistoja.
- `crm_offer_delete_draft` poistaa rivit, versiot ja tarjouksen samassa tapahtumassa, koska viiteavaimet eivät ketjuta poistoa; `crm_source_documents.offer_id` nollautuu jo nykyisellä säännöllä. Olemassa oleva `guard_offer_version`-laukaisin ja `company_lock_blockers` tarkistetaan ennen funktioiden kirjoittamista, jotta ne eivät estä sallittua poistoa.
- Esteen tekstin ja vastuuhenkilön muokkaus sekä osallistujan nimen korjaus käyttävät nykyisiä henkilöstökäytäntöjä; muutoshistoria kertyy nykyisistä audit-laukaisimista.
- Käyttöliittymä: esteiden ja osallistujien valikot `AdminProductionPage.tsx`:n riveihin olemassa olevalla `RowActions`-komponentilla; `OfferRowActions.tsx` muutetaan valikoksi; `forecast` ja tilavalinta `salesOperations.ts`/`SalesOperations.tsx`:ssä saavat Peruttu-tilan.
- Säännöt omaan `src/lib/correctionRules.ts` -tiedostoon testeineen; puutelista ja `src/components/admin/AGENTS.md` päivitetään.

## Ei kuulu tähän erään

Viestiluonnokset, laatupoikkeamat, yhteydenpitomerkinnät, asiakkaiden arkistointi, kampanjalinkit ja muut puutelistan kohdat 2–3.
