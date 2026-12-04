# Työtilan lisää–muokkaa–poista-työkalujen läpikäynti

## Haaste

Työtilassa on paljon kohtia, joissa asioita voi seurata, mutta ei lisätä, muokata tai poistaa samassa paikassa. Selvin esimerkki on kuvan Päivän työ: tehtävän voi kuitata tehdyksi ja sen määräaikaa voi siirtää, mutta omaa tehtävää ei voi lisätä mistään. Tehtävät syntyvät nyt vain koulutuspohjasta.

Toimintoja on lisätty sivu kerrallaan, joten ne ovat eri paikoissa ja eri näköisiä. Kolmen pisteen valikko on käytössä vain Myynnin ja Asiakkaiden "Lisää uusi" -toiminnoissa.

## Kartoituksen havainnot

| Kohde | Lisää | Muokkaa | Poista / peru |
|---|---|---|---|
| Tuotannon tehtävät (Päivän työ, koulutuskortti, kanban) | puuttuu | vain tila ja määräaika | puuttuu |
| Sessiot | on | on | on |
| Esteet | on | vain ratkaisu | puuttuu |
| Osallistujat | on | on | puuttuu |
| Viestiluonnokset, laatupoikkeamat | on | on | puuttuu |
| Myynnin tehtävät | on | vain kuittaus | puuttuu |
| Yhteydenpitomerkinnät | on | puuttuu | puuttuu |
| Tarjoukset | on (myös kopio) | on | puuttuu |
| Asiakkaat ja yhteyshenkilöt | on | on | puuttuu (ei arkistointia) |
| Kampanjalinkit | on | puuttuu | on |
| Sisältö- ja someluonnokset | on | tila | tarkistetaan |

Taulukko perustuu koodin ja käyttöoikeuksien lukemiseen. Jokainen rivi varmistetaan vielä näytöltä vaiheessa 1.

## Yhteinen sääntö kaikille sivuille

1. Jokaisella listalla ja kortin osiolla on otsikon oikeassa reunassa näkyvä "Lisää …" -painike.
2. Jokaisella rivillä ja kortilla on kolmen pisteen valikko: Muokkaa, Kopioi (jos kopiointi on olemassa), Poista tai Peru.
3. Tyhjä lista kertoo, mistä ensimmäisen voi lisätä ("Ei avoimia tehtäviä. Lisää tehtävä").
4. Poisto on aina varmistettava. Hyväksyttyä, vahvistettua, toteutunutta tai laskutettua tietoa ei poisteta, vaan se perutaan tai arkistoidaan, ja valikko kertoo syyn.
5. Pohjasta tulleita aloitusta edellyttäviä tehtäviä ei voi poistaa. Ne voi merkitä "Ei tarvita" perustelulla, jotta aloitusvalmius pysyy luotettavana.
6. Valikko näyttää vain ne toiminnot, joihin käyttäjällä on oikeus.

## Vaiheet

### Vaihe 1: Läpikäynti näytöltä

Käydään jokainen sivu ja välilehti läpi (Tilannekeskus, Myynti, Asiakkaat, Tuotanto, Markkinointi, Kurssiluettelo, Sisällöt, Asetukset) ja kirjataan puutelista: kohde, mitä puuttuu, tärkeys. Lista tulee hyväksyttäväksesi ennen kuin kaikkea rakennetaan.

### Vaihe 2: Tehtävät

- "Lisää tehtävä" Päivän työ -näkymään, koulutuskortin Tehtävät ja esteet -välilehdelle (lista ja kanban) ja tuotannon suppilon korttiin.
- Lisättäessä valitaan koulutus, otsikko, vastuuhenkilö, määräaika ja se, edellyttääkö tehtävä aloitusta.
- Rivin valikko: muokkaa otsikkoa, vaihda vastuuhenkilö, siirrä määräaikaa, poista itse lisätty tehtävä, merkitse pohjatehtävä tarpeettomaksi.
- Sama Myynnin tehtäville: muokkaus ja poisto.

### Vaihe 3: Yhteinen valikko ja lisäyspainike muihin kohtiin

Rakennetaan yksi yhteinen rivivalikko ja otsikkopainike, ja otetaan ne käyttöön tärkeysjärjestyksessä:

1. Tuotanto: esteet, osallistujat, viestiluonnokset, laatupoikkeamat, kouluttajavaraukset.
2. Myynti: yhteydenpitomerkinnät, tarjousluonnokset, lähdeaineistot.
3. Asiakkaat: yhteyshenkilön ja asiakkaan arkistointi (ei poistoa, historia säilyy).
4. Markkinointi: kampanjalinkkien muokkaus, luonnosten poisto.

### Vaihe 4: Tarkistus

Jokainen uusi toiminto kokeillaan esikatselussa tietokoneella ja puhelimella koetiedolla, eikä Attendon oikeita tietoja muuteta. Säännöille (mitä saa poistaa, mitä ei) tehdään testit.

## Tekniset tiedot

- prod_tasks: nykyiset oikeudet sallivat vain luvun ja muokkauksen, eikä lisäysfunktiota ole. Tarvitaan roolitarkistetut funktiot prod_task_add / prod_task_update / prod_task_remove sekä sarakkeet käsin lisätylle tehtävälle ja "ei tarvita" -merkinnälle (skipped_at, skipped_by, skip_reason). code ja template_task_id erottavat pohjatehtävät käsin lisätyistä.
- prod_recompute ja company_ready päivitetään niin, että tarpeettomaksi merkitty tehtävä ei estä aloitusta, mutta vain perustelulla. Asiakasviestitehtävää (kouluttaja_asiakasviesti) ei voi ohittaa.
- Poistot muille tauluille tehdään funktioilla, jotka tarkistavat tilan: esimerkiksi osallistujaa, jolla on läsnäolomerkintä, tai estettä, joka on ratkaistu, ei poisteta.
- Asiakkaiden ja yhteyshenkilöiden arkistointi noudattaa nykyisiä lukituksia (crm_guard_organization, guard_contact_update).
- Uusi yhteinen komponentti RowActions (DropdownMenu) ja SectionAdd, sekä src/lib/rowActions.ts, joka päättää sallitut toiminnot tilasta. Sama logiikka testataan ja palvelin pysyy lopullisena tarkistajana.
- AGENTS.md:ään yksi sääntö yhteisestä valikosta ja poiston rajoista.

## Rajaukset

- Hyväksyntöjä, tilausvahvistuksia, laskutusta ja viestien lähetystä ei muuteta.
- Laskuja ei käsitellä työtilassa, koska ne tehdään Netvisorissa.
- Julkisiin sivuihin ei kosketa.
