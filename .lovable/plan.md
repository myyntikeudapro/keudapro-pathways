# Visuaalinen prosessiohjaus asiakas- ja koulutuskorteille

## Tavoite
Uudistetaan kuvassa näkyvä kortin yläosan **Seuraava vaihe** -alue. Pelkän tilatekstin ja painikkeen sijaan se näyttää yhdellä silmäyksellä, missä prosessi on, mikä odottaa tekemistä ja kuka jatkaa.

## Ehdotettu näkymä
- Yläosaan selkeä **Olet tässä: Kapasiteetin hyväksyntä** -otsikko ja nykyiseen kohtaan korostuva etenemisjana.
- Yrityskoulutuksen vaiheet: **Tarjous → Tilaus → Ohjelma → Kapasiteetti → Tilauskytkentä → Luovutus → Vastaanotto**.
- Vahvistetut vaiheet merkitään rastilla, nykyinen vaihe korostetaan sinisellä ja tulevat vaiheet näytetään hillittyinä. Tekstit ja symbolit erottavat tilat myös ilman värejä.
- Janan alle jää selkeä toimintopainike, esimerkiksi **Tarkista kapasiteetti →**, sekä vastuuhenkilö ja mahdollinen odotustila.
- Puuttuvat tiedot säilyvät avattavassa **Tarkistettavaa (3)** -listassa. Nykyinen vaihe ei tarkoita, että kaikki sen edellytykset on jo täytetty.
- Sopimuslaskutus säilyy erillisenä linkkinä, ei koulutuksen etenemisjanan vaiheena.

## Toiminta ja rajaus
1. Uudistus tehdään yhteiseen vaiheohjaukseen, jota myynti-, asiakas- ja tuotantokortit jo käyttävät. Sama ulkoasu seuraa mukana kortilta toiselle.
2. Näytetään vain kyseiselle tapaukselle soveltuvat vaiheet. Tuotantokortilla korostetaan tuotannon omaa etenemistä nykyisten tilalaskentojen perusteella; henkilöasiakkaalle ei näytetä yrityskoulutuksen hyväksyntäketjua.
3. Vain nykyisen tehtävän toimintopainike vie oikeaan lomakekohtaan. Jana näyttää tilanteen eikä ohita pakollisia vaiheita, hyväksy tai tallenna mitään.
4. Jos käsiteltävä tarjous tai tilaus on valitsematta tai tiedot eivät lataudu, näytetään valintapyyntö tai virheilmoitus — valmistumista ei päätellä.
5. Nykyinen erillinen **Vaiheiden tilanne** -esitys yhdistetään uuteen ohjaukseen siellä, missä se näyttäisi saman ketjun kahdesti.

## Puhelin ja ulkoasu
- Tietokoneella koko jana näkyy luettavana kortin leveydellä.
- Puhelimella nykyinen vaihe ja toimintopainike näkyvät aina; koko ketjun saa avattua **Näytä vaiheet** -valinnasta ilman vaakavieritystä.
- Käytetään työtilan nykyisiä vaaleita taustasävyjä, vasemman reunan korostusta ja yhteisiä värejä. Alue ei peitä lomakekenttiä.

## Tekninen toteutus ja tarkistus
- Hyödynnetään nykyisiä `NextStep`, `FlowStepper`, `caseNextStep`, `companyFlow` ja `productionBoard` -rakenteita. Esitystapa uudistuu, hyväksyntäehdot ja käyttöoikeudet eivät muutu.
- Täydennetään tarvittaessa esityksen vaihetunnisteet nykyisistä tiedoista; ei uusia tietokantatauluja tai migraatioita.
- Testataan vaiheiden vastaavuus erityisesti puuttuvalla asiakkaalla, hyväksytyllä tarjouksella, kapasiteettia odottavalla ohjelmalla, palautetulla luovutuksella ja vastaanotetulla koulutuksella.
- Tarkistetaan kirjautuneena tietokoneella ja puhelimella, että nykyinen vaihe näkyy oikein ja toimintopainike vie oikeaan kenttään myös uudelleen painettaessa. Oikeita hyväksyntöjä, laskuja tai maksuja ei tehdä testissä.
- Muutos tehdään esikatseluun; julkaiseminen ei kuulu tähän erään.
