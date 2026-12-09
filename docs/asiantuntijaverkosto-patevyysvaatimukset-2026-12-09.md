# Asiantuntijaverkosto: palvelukohtaiset pätevyysvaatimukset (kehitysluonnos 9.12.2026)

Tila: toteutettu kehitysluonnoksessa, jolla on oma erillinen testitietokanta. Ei julkaistu. Kaikki koehenkilöt ovat keksittyjä (”TESTI …”).

## 1. Lähtötilanne (selvitetty ennen muutoksia)

- Yksi henkilörekisteri: `exp_experts`. Työtilan kytkentä on `user_id` (roolitettu käyttäjä), portaalin kirjautuminen `portal_user_id`. Rekisteriä lukee yhteinen `registered_trainers`-kysely, josta kaikki kouluttajavalinnat tulevat.
- Tuotantolinkit: `company_assign_trainer` (vastuukouluttaja), `prod_training_resources` (koulutuksen kouluttajat ja lisäresurssit), `prod_trainer_bookings` (koulutuskertakohtaiset varaukset). Palvelut ovat tuoteluettelossa (`cat_products`) ja toteutuspohjat taulussa `prod_templates`.
- `exp_template_fit` oli pohjakohtainen kyllä/ei-merkintä ilman perustetta, näyttöä tai tilaajan päätöstä.

## 2. Tietomalli (migraatiot 0083–0084, kaikki additiivisia)

```text
exp_req_templates        yhteinen vaatimuskirjasto: luokka + tarkistussääntö
        │
exp_service_cards ──► exp_card_versions (versio, tila luonnos/voimassa/korvattu, roolit, voimassaolo)
        │                     │
        │                     └─► exp_requirements  kortin vaatimus: pakollisuus, rooli, sääntö, tarkistettava tulkinta
        │                                 ▲   contract_id + overrides_id + waived = sopimuskohtainen tarkennus
        └─► exp_contracts ────────────────┘
exp_experts ──► exp_evidence   näyttö: laji, taso, jaksot, voimassaolo, liite, tila, kohdistus vaatimuksiin (template_ids)
            ├─► exp_judgments  ihmisen arvio yhdestä vaatimuksesta perusteluineen
            └─► exp_approvals  hyväksyntärekisteri: osapuoli keudapro | tilaaja, päätös, ehdot, hyväksyjä, päivä, asiakirja, vaatimusversio
exp_industries + exp_experts.industry_tags   toimialojen valintalista
```

- **Vaatimusluokat:** tutkinto, työkokemus, sertifikaatti, menetelmäosaaminen, kohderyhmäkokemus, kielitaito, asiakashyväksyntä, muu.
- **Tarkistussäännöt** (yksi JSON-kenttä `rule`, ei palvelukohtaisia tauluja): `näyttö` (näyttö vaaditaan), `kesto` (vähimmäiskuukaudet ja tarkastelujakso vuosina), `voimassa` (voimassa oleva todistus), `taso` (vähimmäistaso), `arvio` (ihmisen tapauskohtainen arvio), `hyväksyntä` (tilaajan päätös hyväksyntärekisterissä).
- **Versiointi:** julkaistu versio on lukittu. Muutos tehdään uutena versiona (`exp_version_draft` kopioi vaatimukset ja sopimustarkennukset), ja julkaisu merkitsee edellisen korvatuksi. Päätökset sidotaan versioon, joten uusi versio vaatii uudet päätökset ja vanhat jäävät luettaviksi.
- **Näytön tila:** `ilmoitettu` (itse ilmoitettu, ei todistetta), `tarkistamaton` (todiste toimitettu), `varmennettu` (KeudaPROn henkilökunta tarkistanut, kirjattu kuka, milloin ja miten), `hylätty` (ei voitu varmentaa). Tila johdetaan palvelimella: asiantuntija ei voi asettaa sitä, ja muokkaus palauttaa tiedon tarkistettavaksi.
- **`exp_template_fit` säilyy** kapasiteettilukuja varten. Uusi malli täydentää sitä: trigger `exp_fit_guard` estää merkinnän ”hyväksytty”, jos pohjaan liitetyllä julkaistulla palvelukortilla ei ole vaadittuja hyväksyntärekisterin päätöksiä.

## 3. Vertailun säännöt (`src/lib/expertRequirements.ts`)

- Vaatimukseen kelpaa vain näyttö, joka on **nimenomaisesti kohdistettu** siihen (`template_ids`). Otsikon tai kuvauksen sanoja ei verrata.
- Tulos on vaatimuskohtainen ja sisältää aina perusteen ja käytetyn näytön:
  - **Täyttyy todennetusti:** varmennettu näyttö läpäisee säännön, ihminen on arvioinut täyttyväksi, tai tilaajan hyväksyvä päätös on rekisterissä.
  - **Puuttuu tai todentamaton:** näyttöä ei ole, tai ilmoitettu tieto riittäisi mutta sitä ei ole varmennettu.
  - **Ei täyty:** ilmoitetutkaan tiedot eivät riitä, näyttöä ei voitu varmentaa, ihminen on arvioinut ettei täyty, tai tilaaja on hylännyt.
  - **Vaatii ihmisen arvion:** säännön tyyppi on `arvio` eikä arviota ole kirjattu.
  - **Muu tukeva osaaminen:** näyttö, jota ei ole kohdistettu palvelun vaatimuksiin, sekä itse ilmoitetut osaamisalat. Näytetään erikseen, ei vaikuta tuloksiin.
- Prosenttia tai pisteitä ei ole. Listan yhteenveto nimeää avoimet pakolliset vaatimukset.
- Kokemuksen kesto: täydet kuukaudet tarkastelujakson sisällä, päällekkäiset jaksot kerran. Jatkuva varmennettu kokemus lasketaan varmennuspäivään asti.

## 4. Päätökset

- KeudaPROn sisäinen päätös ja tilaajan päätös ovat eri rivejä (`party`). Lopullinen tila lasketaan aina (`exp_final_status` palvelimella, `finalStatus` käyttöliittymässä), eikä sitä tallenneta tai aseteta käsin.
- Jos palvelun (tai sopimuksen) vaatimuksissa on pakollinen tilaajan hyväksyntä, tila on ”odottaa tilaajan hyväksyntää”, kunnes tilaajan hyväksyvä päätös on kirjattu. Sopimus voi poistaa vaatimuksen omalta osaltaan.
- Päätös vaatii hyväksyjän nimen ja päivän; ehdollinen vaatii ehdot, hylkäävä perustelun. Päätökseen voi liittää asiakirjan. Uusi päätös korvaa saman osapuolen aiemman; kumottu päätös jää rekisteriin.
- Mikään ei päätä automaattisesti: vertailu ei kirjaa päätöksiä, ja KeudaPROn hyväksyvä päätös avoimista vaatimuksista huolimatta vaatii kirjallisen perustelun.

## 5. Oikeudet

- Uusiin tauluihin on vain lukuoikeus kirjautuneelle käyttäjälle, RLS rajaa luvun henkilökuntaan (pääkäyttäjä, muokkaaja). Kaikki kirjoitukset kulkevat roolitarkistettujen `exp_*`-funktioiden kautta.
- Portaali lukee edelleen vain `exp_portal_me`-funktiota: omat näytöt (ilman varmentajan muistiinpanoa) ja omat hyväksyvät päätökset (ilman asiakirjaa ja sisäistä perustelua). Kirjoitukset: `exp_portal_evidence_save` / `exp_portal_evidence_remove`. Varmennettua näyttöä asiantuntija ei voi muuttaa.
- Liitteet: yksityinen tallennustila `exp-evidence`. Polku `<asiantuntijan id>/…` on asiantuntijan oma näyttö (oma + henkilökunta), `paatokset/<asiantuntijan id>/…` päätösasiakirja (vain henkilökunta). Rekisteriin kirjattua tiedostoa ei voi poistaa.

## 6. Käyttöliittymä

Työtila `/admin/asiantuntijat` (`nakyma`-parametri): Asiantuntijat, Hakemukset, Seuranta, **Palvelut ja vaatimukset** (`palvelut`), **Soveltuvuusarviot** (`arviot`), **Hyväksynnät** (`hyvaksynnat`), **Kapasiteetti** (`kapasiteetti`). Portaali: uusi sivu `/asiantuntijat/naytto`.

## 7. Kytkentä tuotantoon (suunnitelma; toteutettu vain lukevat näkymät)

Neljä erillistä käsitettä, joilla on eri lähde:

| Käsite | Kysymys | Lähde |
|---|---|---|
| Kelpoisuus | Onko henkilö verkoston hyväksytty, aktiivinen jäsen? | `exp_experts.review_state` + `status` (nykyinen `selectable`) |
| Soveltuvuus | Täyttyvätkö palvelun vaatimukset todennetusti? | vertailu: vaatimukset + näyttö + arviot |
| Tilaajan hyväksyntä | Onko tilaaja hyväksynyt hänet tähän palveluun/sopimukseen? | `exp_approvals`, osapuoli tilaaja |
| Saatavuus | Ehtiikö hän? | `exp_availability`, `prod_trainer_bookings` |

Ehdotettu kytkentä, ei rinnakkaista rekisteriä:
1. Palvelukortti liitetään tuoteluettelon tuotteeseen (`product_id`) ja toteutuspohjaan (`template_key`). Kentät ovat jo kortilla.
2. Koulutuksen kouluttajavalinnoissa (luovutuskortti, myynnin ohjelmalomake, Aikataulu-välilehti) näytetään nimen vieressä lukeva merkintä: hyväksytty palveluun / odottaa tilaajan hyväksyntää / ei arvioitu, ja linkki arvioon. Valinta ei esty.
3. Myöhemmin, omistajan päätöksellä: varoitus tai esto `company_assign_trainer`- ja `company_trainer_add`-funktioissa, kun koulutuksen palvelulla on pakollinen tilaajan hyväksyntä.
4. Sopimus kytketään tilaukseen (`exp_contracts.organization_id` on olemassa; tilauslinkki lisätään, kun ensimmäinen oikea sopimus on kirjattu).

Koulutuksen käynnistyksen, kapasiteetin ja luovutuksen ehtoihin ei ole koskettu.

## 8. Hyväksymistestit

- `src/lib/expertRequirements.test.ts`: vertailun, sopimustarkennusten, päätösten ja lomakkeiden säännöt.
- `scripts/test-expert-requirements.py`: palvelinpuolen oikeudet rooleilla pääkäyttäjä, muokkaaja, kouluttaja, portaalin asiantuntija (oma ja toisen tiedot) ja kirjautumaton. Ajetaan vain eristetyssä luonnoksessa.

## 9. Hyväksynnän yhteydessä huomioitava

- Tallennustila `exp-evidence` ei siirry luonnoksesta: se luodaan sovellukseen erikseen (yksityinen, 25 Mt, PDF/Word/kuvat). Käyttöoikeussäännöt tulevat migraation mukana.
- Migraatio lisää sovellukseen viisi toimialaa (Teollisuus, Logistiikka, Maanrakennus, Luonnonvara-ala, Sote). Muu esimerkkitieto ei siirry.
