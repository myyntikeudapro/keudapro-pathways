# Severa-projektien tuonti kartoitustiedoston asiakasnumeroilla

## Tarkistuksen tulos (tehty, vain luku)

Kävin kaikki 178 projektia läpi rivi riviltä kolmesta lähteestä: alkuperäinen projektivienti, kartoitustiedosto ja Severan asiakasvienti.

- Kaikki 178 projektinumeroa löytyvät molemmista tiedostoista, ja projektin nimi, asiakas ja projektipäällikkö ovat niissä samat.
- Jokaisen projektin asiakasnimi vastaa Severan asiakasviennissä täsmälleen yhtä asiakaskorttia, ja sen numero on sama kuin kartoitustiedostossa. Yhtään moniselitteistä tai poikkeavaa numeroa ei löytynyt.
- 123 projektin asiakasnumerolla on Työtilassa jo yksikkö, jonka nimi on sama kuin projektiviennin asiakasnimi.
- 55 projektilla ei ole yksikköä: Avoimet koulutukset 47, Keuda projektipohjat 5, Riihimäen kaupunki 2 (1507, 1402) ja PKMO ry 1 (1288).
- Työtilan Severa-historiassa ei ole vielä yhtään projektia.

## Mitä tuodaan ja mihin

| Ryhmä | Määrä | Käsittely |
|---|---|---|
| Asiakasprojektit, asiakas löytyy | 113 | Tuodaan asiakkaan Severa-historiaan polulle "päättynyt", tila vahvistamatta |
| Sisäiset kehittämisprojektit (kortti 200001) | 7 | Tuodaan polulle "sisäinen" |
| Avoimet koulutukset (kortti 2000) | 47 | Tuodaan polulle "avoimen koulutuksen toteutus" ilman asiakasta |
| Mahdollinen sama työ: 1539, 1537, 1497 | 3 | Ei tuoda vielä, jäävät esikatseluun päätöstäsi varten |
| Asiakas puuttuu: 1507, 1402, 1288 | 3 | Ei tuoda ennen kuin asiakas on rekisterissä |
| Projektipohjat (kortti 20000) | 5 | Ei tuoda |

Tuotavia on yhteensä 167, tuomatta jää 11.

## Vaiheet

1. Muodostan tuontitiedoston: alkuperäisen viennin rivit ja niiden viereen tarkistettu Severa-asiakasnumero. Tallennan tiedoston ja rivikohtaisen tarkistusraportin Tiedostoihin, jotta näet, mistä jokainen numero tuli.
2. Varmistan ennen tuontia vielä, että kartoituksen Y-tunnus on sama kuin Työtilan asiakkaalla. Poikkeava rivi jää tuomatta ja raportoidaan.
3. Tuon ensimmäisen 10 asiakasprojektin erän tuontinäkymän kautta pääkäyttäjänä ja tarkistan tietokannasta: Severa-numero, asiakas, yksikkö ja polku täsmäävät, eikä myyntitöihin, tarjouksiin, tilauksiin, toteutuksiin, laskutuseriin, ilmoituksiin tai projektinumerosarjaan tullut muutoksia.
4. Jos ensimmäinen erä on virheetön, tuon loput 25 rivin erissä ja pysähdyn vain virheeseen. Jokaisen erän jälkeen sama tarkistus.
5. Lopuksi raportti: tuodut määrät poluittain, tuomatta jääneet syineen ja tiivisteet ennen ja jälkeen.

## Mitä ei tehdä

- Tilaa, päivämääriä, sopimusarvoa tai laskutusta ei päätellä; Deadline ja Kehitys tallentuvat vain Severan lähdetietoina.
- Ei uusia myyntitöitä, tarjouksia, tilauksia, laskutuseriä, viestejä eikä Netvisor-siirtoja.
- Ei uusia Työtilan projektinumeroita; Severa-numero pysyy lukittuna.
- Ei julkaisua. Tuontinäkymä ja Severa-historia näkyvät julkaistussa sovelluksessa vasta, kun julkaiset erikseen.

## Avoimet kohdat

- Viestisi katkesi kohtaan "Ja niin kuin oli puhetta aiemmin, että...". Jos siinä oli lisäehto, kerro se ennen hyväksyntää.
- Ovatko Severan 1539, 1537 ja 1497 samoja töitä kuin Työtilan #2000, #2003 ja #2006? Päätöksen jälkeen ne liitetään tai tuodaan erillisinä.
- Riihimäen kaupunki ja PKMO ry tarvitsevat ensin Y-tunnuksen hyväksynnän asiakastuonnissa.

## Tekniset tiedot

- Tuontitiedosto muodostetaan /tmp:ssä; sarakkeet Projektinumero, Projektin nimi, Asiakas, Asiakasnumero, Projektipäällikkö, Deadline, Kehitys. Sovelluskoodiin ei tarvita muutoksia, ellei esikatselu paljasta puutetta.
- Tuonti ajetaan kirjautuneena selaimessa olemassa olevien funktioiden `crm_project_import_stage` ja `crm_project_import_apply` kautta; suoria tietokantakirjoituksia ei tehdä.
- Ennen ja jälkeen -tiivisteet tauluista `booking_requests`, `crm_offers`, `crm_orders`, `prod_deliveries`, `crm_billing_installments`, `crm_notifications` sekä sekvenssin `crm_project_number_seq` arvo.
