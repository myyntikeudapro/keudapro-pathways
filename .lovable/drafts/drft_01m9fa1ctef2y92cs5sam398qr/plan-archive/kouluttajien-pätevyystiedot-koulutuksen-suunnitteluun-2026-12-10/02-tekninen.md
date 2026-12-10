## Tekninen toteutus
- `src/lib/trainerQualification.ts` (uusi, puhdas laskenta):
  - `serviceLink(cards, { templateKey, productId })`: yksi täsmäävä arkistoimaton kortti → esitäyttö; nolla tai useita → ei valintaa.
  - `expertFor(registry, ref)`: haku `user_id`- tai `id`-viitteellä, ei koskaan `portal_user_id`, nimi tai sähköposti.
  - `qualificationSummary(input)`: palauttaa tilan `ok | ei palvelua | ei julkaistua versiota | ei rekisteriyhteyttä | latausvirhe` ja ok-tilassa kolme riviä käyttäen nykyisiä `compare`, `readiness`, `decisionInForce`, `customerApprovalNeeded` ja `fitLink`. Vain `voimassa`-tilainen versio kelpaa (ei `cardVersion`-luonnosvarausta). Päätökset, joiden `decided_on` on vertailupäivän jälkeen, suodatetaan pois ennen laskentaa; yhteistä `decisionInForce`-funktiota ja tietokannan `exp_final_status`-peiliä ei muuteta.
  - `scopeParams` / `readScope`: rajauksen luku ja kirjoitus osoitteen parametreihin (`arvio_palvelu`, `arvio_sopimus`, `arvio_rooli`), validoituna ladattuja kortteja, sopimuksia ja rooleja vasten.
- `src/lib/trainerQualificationData.ts` (uusi): yksi yhteinen haku. Kortit, versiot, sopimukset ja vaatimukset nykyisillä `reqQueries`-avaimilla; näyttö, arviot ja päätökset sivutettuna `readAll`-haulla rajattuna arvioitaviin henkilöihin (`expert_id in …`) ja valittuun korttiin, avaimen etuliitteenä nykyiset `exp_evidence` / `exp_judgments` / `exp_approvals`, jolloin `useRequirementRefresh` päivittää myös koulutusten yhteenvedot. Ei valikkorivikohtaisia hakuja.
- `src/components/admin/TrainerQualification.tsx` (uusi): `QualificationScope` (kolme valintaa), `QualificationSummary` (kolme riviä, Badge + semanttiset tokenit) ja `qualificationShort` valikkoteksteille.
- `TrainingTeam.tsx`: rajaus ja yhteenveto `TrainingTrainers`-listaan ja Lisää kouluttaja -dialogiin; `TrainingTeamByProgramme` välittää toteutuspohjan tunnisteen.
- `CompanyTrainingSales.tsx`, `CompanyTrainingProduction.tsx` (vastuukouluttajan valinta ja valittu henkilö), `AdminProductionPage.tsx` (lista ja Varaa kouluttaja -valinnan yhteenveto koulutuskerran päivällä). Varaussääntöihin ei kosketa.
- Linkit myynnistä tuotantoon ja luovutuksesta Aikatauluun kuljettavat rajausparametrit.
- `src/lib/AGENTS.md`: yksi sääntö (yhteinen ohjaava yhteenveto, ei estoja, täsmälliset tunnisteet). `roadmap.md` ja raportti `docs/`-kansioon.

## Testaus
- Sääntötestit `trainerQualification.test.ts`: yksi- ja moniselitteinen palveluyhteys; rekisteri-id ja `user_id`; varmennettu ja tarkistamaton näyttö; puuttuva, ehdollinen, hylätty, kumottu ja vanhentunut päätös; väärä sopimus, rooli ja vaatimusversio; sopimustarkennukset; tilaajan hyväksyntää vaatimaton palvelu; tyhjä vaatimusjoukko ja latausvirhe eivät anna hyväksyntää; koulutuskerran päivä ja voimassaolo; tulevaisuuteen päivätty päätös.
- Kohdennetut testit ja regressiot (enintään 2 työntekijää), build-lokin viimeisin tila.
- Oikea kirjautunut selainpolku tämän luonnoksen omassa tietokannassa: esimerkkikoulutus esimerkkitietoihin, vastuukouluttajan ja toisen kouluttajan lisäys oikealla tallennuksella ja takaisinluku, samat yhteenvedot kolmessa näkymässä, koepäätöksen muutos ja päivittymisen varmistus, Avaa arvio -linkin parametrit, tietokone ja 390 px, henkilökunta ja muut käyttäjät. Stubbausta ei raportoida tallennuskokeena.

## Lopuksi
Commit, katselmoitava luonnos ja lyhyt suomenkielinen raportti: toteutus, testitulokset ja avoimet esteet.
