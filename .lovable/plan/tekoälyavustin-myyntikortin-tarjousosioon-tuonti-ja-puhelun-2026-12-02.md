# Tekoälyavustin myyntikortin tarjousosioon: tuonti ja puhelun sanelu

## Tavoite
Myyjä voi täyttää tarjouksen tiedot suoraan myyntikortilta kahdella tavalla:
- tuomalla tarjouskeskustelun, sähköpostin tai vanhan tarjouksen
- sanelemalla puhelun aikana tai heti sen jälkeen sovitut asiat

Tekoäly litteroi ja poimii tiedot ehdotukseksi lähdelainauksineen. Mitään ei tallenneta ennen kuin myyjä tarkistaa ja vahvistaa. Kuten nykyisessä tuonnissa, tekoäly ei koskaan hyväksy tarjousta, voita kauppaa, vahvista tilausta, laskuta tai lähetä viestejä.

## Käyttäjän näkökulma
1. Myyntikortin Tarjous ja tilaus -välilehdellä, Tarjoukset ja ennuste -osion yläreunassa on rivi "Täytä tekoälyllä", jossa on kaksi painiketta:
   - **Tuo tarjous tai keskustelu** (sähköposti, liitetty teksti tai PDF)
   - **Sanele puhelun muistiinpanot** (mikrofoni)
   Käsin täytettävä "Uusi tarjous" säilyy niiden rinnalla.
2. Tuonti avautuu kortin asiakkaaseen lukittuna: yritys, Y-tunnus ja kortti on valmiiksi valittu. Jos lähteessä on eri Y-tunnus, siitä varoitetaan, eikä tietoja voi kirjata tälle kortille.
3. Sanelu: myyjä painaa Aloita, puhuu (enintään 10 minuuttia, ajastin näkyy) ja painaa Lopeta. Litteroitu teksti näkyy muokattavana, ja myyjä voi korjata sen ennen poimintaa. Muistiinpanot voi myös kirjoittaa tai liittää käsin. Sanelu toimii myös puhelimen selaimessa (iPhone ja Android): painikkeet ovat isot, tarkistusnäkymä mahtuu kapealle näytölle, ja jos yhteys katkeaa, litteroitu teksti säilyy ruudulla uutta yritystä varten.
4. Poiminta täyttää saman tarkistusnäkymän kuin nykyinen tuonti: palvelu, toteutusten määrä, kesto, toteutustapa, hinta, alv, laskutustapa, ajankohta ja yhteyshenkilö. Epävarmat kentät on korostettu, ja jokaisen kentän alla näkyy lainaus lähteestä. Sanelusta poimitaan lisäksi lyhyt yhteenveto puhelusta ja sovitut jatkotoimet.
5. Kun myyjä painaa **Vahvista ja kirjaa**, samalle kortille tallentuvat tarjousluonnos ja tarjousversio, puhelun yhteenveto yhteydenpitomerkinnäksi ja valitut jatkotoimet tehtäviksi. Litteroitu teksti tallentuu kortin lähdeaineistoksi samaan tapaan kuin sähköposti. Ääntä ei tallenneta.
6. Kortin Seuraava vaihe päivittyy tavalliseen tapaan: seuraavaksi tarjous hyväksytetään asiakkaalla.

Ohjeteksti sanelun vieressä: "Sanele omat muistiinpanosi. Älä nauhoita asiakasta ilman hänen lupaansa."

## Samalla korjataan
Kuvassa näkyvä punainen ilmoitus "Korjauskohdetta ei löytynyt tältä kortilta" tulee todennäköisesti siitä, että asiakkaan valinnan jälkeen osoitteeseen jää korjauslinkki, jonka kohde on jo poistunut, koska asiakas on liitetty. Syy varmistetaan ensin. Sen jälkeen korjauslinkki poistetaan onnistuneen liittämisen jälkeen, eikä jo korjattua kohdetta näytetä virheenä.

## Rajaukset
- Tuonti ja sanelu ovat vain henkilöstön (admin/editor) käytössä, ja niihin sovelletaan nykyistä tekoälyn käyttörajaa.
- Kortilta tehty tuonti ei perusta uutta asiakasta eikä vaihda kortin asiakasta.
- Jos korttia ei ole vielä liitetty asiakkaaseen, painike ohjaa ensin valitsemaan asiakkaan (nykyinen Valitse asiakas -polku).
- Puhelun reaaliaikaista nauhoitusta puhelimesta ei tehdä. Myyjä sanelee omat muistiinpanonsa selaimessa.

## Tekniset yksityiskohdat
- **Käyttöliittymä:** `OfferImportDialog` saa kortin tilan (`lockedLead`: lead id, organisaation nimi ja Y-tunnus). Lukitussa tilassa asiakaskentät ovat vain luettavia, ja `lead_id` ja Y-tunnus tulevat kortilta. Uusi `CallNotesRecorder` käyttää MediaRecorderia ja valitsee selaimen tukeman muodon `MediaRecorder.isTypeSupported`-tarkistuksella (webm/opus, iOS Safarissa mp4/aac). Raja on enintään 10 min / 15 Mt. Komponentti hoitaa mikrofonin luvan, estetyn luvan ohjeen ja virhetilat. Tallennus pysähtyy siististi, jos näyttö lukittuu tai välilehti vaihtuu, ja jo saatu ääni voidaan silti litteroida. Asettelu tarkistetaan 402 px:n leveydellä. Painikkeet lisätään `SalesOperations`-osioon, kun `fixedLead` on asetettu.
- **Litterointi:** uusi henkilöstölle rajattu edge function `call-notes-transcribe`, joka käyttää `requireStaff`-tarkistusta, kokorajaa ja `crm_ai_import_consume`-rajaa. Se kutsuu `transcribeAudio`-funktiota oletusmallilla `openai/gpt-transcribe` (malli varmistetaan `listModels()`-kutsulla ja tyypit generoidaan). Ääntä tai tekstiä ei tallenneta eikä lokiteta. Live-ääntä ei tarvita.
- **Poiminta:** `offer-import-extract` saa valinnaisen `source_kind`-kentän (`document` | `call`). Strict-skeemaan lisätään `call_summary` (value, confidence, quote) ja `next_steps` (taulukko: title, due_date|null, quote). Lainaukset tarkistetaan lähdetekstiä vasten kuten nyt (`quoteInSource`).
- **Tietokanta (migraatio):** `crm_source_documents.kind` saa uuden arvon `call` (CHECK-ehto ja `crm_import_offer_with_sources`-tarkistus, enintään yksi lähde kutakin lajia). `crm_import_offer_with_sources` kirjaa samassa transaktiossa vapaaehtoisen puheluyhteenvedon `crm_interactions`-tauluun (kind `call`) ja hyväksytyt jatkotoimet CRM-tehtäviksi kortin myyjälle. Toiminto pysyy idempotenttina op_keyn avulla, eikä tila- tai hyväksyntälogiikkaa muuteta. Nykyinen `crm_import_offer` jo hylkää toiseen organisaatioon liitetyn kortin (`LEAD_LINKED_ELSEWHERE`).
- **Testit:** `offerImport`-testeihin lisätään tapaukset: lukittu kortti ja eri Y-tunnus estää kirjauksen, `call`-lähteen muodostus ja jatkotoimien normalisointi (keksitty lainaus hylätään). Selaintarkistus tehdään kirjautuneena synteettisellä kortilla tekstisanelun polulla. Mikrofoni ei toimi testiselaimessa, joten litterointi testataan erikseen funktiokutsulla.
- **AGENTS.md:** sääntö siitä, että litteroinnin ääntä ei tallenneta, kortilta tehty tuonti on lukittu kortin asiakkaaseen ja tekoäly vain ehdottaa tiedot.
