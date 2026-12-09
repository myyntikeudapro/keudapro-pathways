# Useampi kouluttaja ja lisäresurssit koulutukselle

## Nykytila (tarkistettu koodista ja tietokannasta)

- **Myynnin ohjelmalomake:** yksi valinnainen "Vastuukouluttaja". Valikossa on vain työtilan käyttäjät.
- **Tuotannon luovutuskortti, vaihe 2:** nimetään täsmälleen yksi vastuukouluttaja. Nykyinen "Lisää kouluttaja" lisää uuden henkilön kouluttajarekisteriin, ei toista kouluttajaa koulutukselle.
- **Koulutuksen kortti, Aikataulu ja kouluttajat:** samalle koulutuskerralle voi jo varata useamman kouluttajan, mutta vain yksi kerta kerrallaan, vain kirjautumistunnuksen omaavia henkilöitä eikä rekisteriin voi lisätä uutta.
- Koulutuksella ei ole yhtä paikkaa, jossa näkyisi "tämän koulutuksen kouluttajat".
- **Vaihe 4, rastit ja harjoitusvuorot:** yhdelläkään koulutuksella ei ole tallennettuna rastia, harjoitusvuoroa tai resurssivarausta (0/9 ohjelmaversiota), eikä resurssirekisterissä ole rivejä. Kapasiteetin hyväksyntä ei vaadi niitä.

## Mitä muuttuu

Koulutuksella on jatkossa **yksi vastuukouluttaja ja vapaa määrä muita kouluttajia**. Sama lista näkyy ja sitä voi täydentää kaikissa kolmessa kohdassa.

```text
Kouluttajat
  Juha Ylinen            Vastuukouluttaja        [Vaihda]
  Maija Meikäläinen      Kouluttaja              [...] Tee vastuukouluttajaksi / Poista
  Pekka Esimerkki        Apukouluttaja           [...]
  [+ Lisää kouluttaja]
```

1. **"Lisää kouluttaja" lisää kouluttajan koulutukselle.** Painike avaa valinnan: valitse rekisteristä tai lisää uusi henkilö rekisteriin (nykyinen pikalisäys). Roolin voi valita: kouluttaja tai apukouluttaja.
2. **Luovutuskortin vaihe 2:** vastuukouluttajan alle tulee lista muista kouluttajista ja sama painike. Vaihe on tehty, kun vastuukouluttaja on nimetty; muut ovat valinnaisia.
3. **Myynnin ohjelmalomake:** sama lista. Myyjä voi kirjata toiveet, tuotanto vahvistaa. Valikkoon tulevat myös rekisterin kouluttajat.
4. **Koulutuksen kortti, Aikataulu ja kouluttajat:** välilehden alkuun sama lista ja painike. Lisätty kouluttaja varataan kerralla kaikille koulutuskerroille, joiden toteumaa ei ole kirjattu. Yksittäisen kerran varauksen voi edelleen perua tai lisätä rivikohtaisesti.
5. **Poisto ja vaihto:** muun kouluttajan voi poistaa koulutukselta; hänen vahvistamattomat varauksensa perutaan. Toisen kouluttajan voi nostaa vastuukouluttajaksi. Koulutuskertaa, jolle on kirjattu toteuma, ei muuteta.

## Rastit pois, tilalle lisäresurssit (päätökseni)

Rastit ja harjoitusvuorot **poistetaan näkyvistä**. Niitä ei ole käytetty kertaakaan, ne on tehty minuuttitason konekoulutusten aikataulutukseen, ja ne vievät tilaa vaiheesta, jonka ydin on osallistujamäärä. Niiden siirto valmisteluun vain siirtäisi käyttämättömän lomakkeen toiseen paikkaan.

Vaihe 4 saa nimen **"Osallistujamäärä ja lisäresurssit"**:

```text
Osallistujamäärä   [ 10 ]

Lisäresurssit (valinnainen)
  Työpaikkaohjaaja   Anna Asiakas, Mitsubishi     kaikki koulutuskerrat   [...]
  Tila               Keuda Kerava, luokka B12     19.5. ja 10.6.          [...]
  Kone tai laite     Vastapainotrukki 2 kpl       kaikki koulutuskerrat   [...]
  [+ Lisää lisäresurssi]

[Tallenna ja hyväksy kapasiteetti]
```

- Rivin tiedot: tyyppi (työpaikkaohjaaja, tila, kone tai laite, muu), kuka tai mikä vapaana tekstinä, mille koulutuskerroille (kaikille tai valituille) ja lisätieto.
- Apukouluttaja ja muut kouluttajat lisätään kouluttajalistaan (yllä), ei tänne. Vaiheessa 4 on linkki kouluttajalistaan.
- Tyhjä lista on normaali tilanne. Lisäresurssit eivät estä kapasiteetin hyväksyntää eivätkä käynnistystä.
- Rivin voi muokata ja poistaa rivivalikosta. Sama lista näkyy koulutuksen kortin Aikataulu-välilehdellä.
- Konekoulutuksen koneet kirjataan riviksi "Kone tai laite". Jos minuuttitason harjoitusvuoroja joskus tarvitaan, ne voidaan palauttaa: palvelimen säännöt jäävät paikalleen.

## Mikä ei muutu

- Koulutuksen käynnistyksen ehdot: tarvitaan edelleen yksi nimetty vastuukouluttaja, koulutuskerrat, hyväksytty kapasiteetti ja kuitattu asiakasviesti. Muut kouluttajat eivät ole ehto.
- Kapasiteetin hyväksyy edelleen vastuukouluttaja tai tuotannon vastuuhenkilö.
- Rekisteriin lisätty henkilö ei saa kirjautumistunnusta, eikä kenellekään lähde viestejä automaattisesti.
- Laskutus- ja hyväksyntäsäännöt.

## Rajaus

- Vain rekisterissä oleva kouluttaja (ilman kirjautumistunnusta) näkyy koulutuksen kouluttajalistassa nimellä, mutta häntä ei varata yksittäisille koulutuskerroille. Tämä on sama raja kuin vastuukouluttajalla nyt.
- Lisäresurssi on muistiinpano ja näkyvä sopimus, ei varausjärjestelmä: päällekkäisiä tila- tai laitevarauksia ei tarkisteta.

## Tekniset tiedot

- Uusi taulu `prod_training_resources` (case_lead_id, kind `kouluttaja|apukouluttaja|tyopaikkaohjaaja|tila|laite|muu`, trainer_ref vain kouluttajariveillä, label, note, session_scope jsonb: kaikki tai valitut koulutuskerrat, added_by; uniikki case + trainer_ref kouluttajariveillä). Kouluttajalista ja lisäresurssit ovat saman taulun kaksi näkymää. `trainer_ref` noudattaa samaa käytäntöä kuin `responsible_trainer_id`: käyttäjä-ID tunnuksellisilla, `exp_experts.id` muilla. Avain on tapaus, joten lista säilyy ohjelman revisioiden yli. GRANT authenticated/service_role, RLS: henkilökunta lukee; kirjoitus vain funktioilla.
- Funktiot `company_trainer_add(p_id, p_trainer, p_role)`, `company_trainer_remove(p_id, p_trainer)`, `company_trainer_promote(p_id, p_trainer)` (kutsuu nykyistä `company_assign_trainer` ja siirtää aiemman vastuukouluttajan listalle). Roolitarkistus `company_require`-polun kautta kuten nykyisissä; myynti saa lisätä ennen luovutusta, tuotanto sen jälkeen. Sama aktiivisen rekisterikouluttajan / roolitetun käyttäjän validointi kuin `company_assign_trainer`issa.
- `company_book_responsible_trainer` laajennetaan varaamaan myös listan tunnukselliset kouluttajat (lisäys olemassa olevan varauksen rinnalle, ei korvaa); poisto peruu vain `varattu`-tilaiset varaukset kerroilta, joilla ei ole toteumaa.
- `programme.trainers` (nimilista) päivitetään samassa yhteydessä, jotta kouluttajan näkymä ja nimien näyttö pysyvät yhtenäisinä.
- Lisäresurssit: `company_resource_add / _update / _remove` samalla roolitarkistuksella; eivät luo ohjelmarevisiota eivätkä koske `resource_plan`-kenttään (sen muoto on tiukka konevarausmalli, tyhjä kaikilla). `CapacityForm`ista poistetaan rasti- ja vuorolomake; kapasiteetti tallennetaan edelleen tyhjillä `stations`/`slots`-listoilla, joten `company_capacity_defects` ja `company_resource_defects` jäävät muuttamatta. Ei pudotettavia tauluja tai sarakkeita.
- Käyttöliittymä: yksi yhteinen `TrainingTrainers`-komponentti (lista + `QuickAddTrainer` + rivivalikko `RowActions`), käytössä `CompanyTrainingProduction` (vaihe 2), `CompanyTrainingSales` ja `AdminProductionPage` (Aikataulu). Valinnat `registeredTrainerOptions`ista. Päivitys mitätöi `company_handoffs`, `production_data`, `flow_board`.
- `handoffSteps`-säännöt ennallaan (vaihe "trainer" = vastuukouluttaja nimetty).
- Testit: säännöt (lisäys ei muuta vaiheen tilaa, kaksoislisäys estetty, poiston rajat), selaintarkistus stubatuilla tallennuksilla; oikeita asiakastietoja ei muuteta. AGENTS.md-sääntö ja muistiinpano päätöksestä.

## Valinnaiset ideat

- Rekisterikouluttajan (ilman tunnusta) merkitseminen yksittäisille koulutuskerroille, jolloin aloitusvalmius täyttyy myös hänen kohdallaan.
- Kouluttajakohtainen lisätieto, esimerkiksi "vain ryhmä 2" tai "taustatuki ryhmätöissä".
