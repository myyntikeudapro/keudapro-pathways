# Kouluttajarekisteri työtilaan

## Selvityksen tulos

- Uuden kouluttajan perustiedot tallennetaan jo yhteiseen kouluttajarekisteriin: nimi, sähköposti, puhelin, toiminta-alue, sisäinen/ulkoinen ja etäkoulutuksen mahdollisuus.
- Työtilan valikossa eikä nykyisissä sivuosoitteissa ole omaa kouluttajarekisterin sivua. Tietoja käytetään nyt koulutusten kouluttajavalinnoissa.
- Tarkistuksessa rekisterissä ei ollut yhtään henkilöä. Valikoissa näkyvät myös työtilan käyttäjät, joten valikossa näkyminen ei tarkoita, että henkilön perustiedot olisi tallennettu kouluttajarekisteriin.
- Koulutukselle lisääminen ja uuden henkilön rekisteriin tallentaminen ovat erillisiä toimintoja. Rekisteriin lisääminen ei luo kirjautumistunnusta.

## Ehdotettu paikka

Lisätään sivuvalikon **Päivittäinen työ** -ryhmään **Kouluttajat** heti Tuotannon jälkeen. Oma näkymä palvelee sekä myyntiä että tuotantoa, eikä rekisteri jää yhden koulutuksen tai käyttäjäasetusten sisään.

Koulutusten kouluttajavalintojen yhteyteen lisätään myös **Avaa kouluttajarekisteri** -linkki. Valittu koulutus ja keskeneräinen lomake eivät saa kadota linkkiä avatessa.

## Rekisterisivun sisältö

- Haettava lista: nimi, yhteystiedot, toiminta-alue, sisäinen/ulkoinen, etäkoulutus ja aktiivisuus.
- Suodattimet aktiivisille/passiivisille sekä sisäisille/ulkoisille kouluttajille.
- Otsikossa **Lisää kouluttaja**. Sama lisäyslomake kuin koulutuksella; rekisterisivulla painike on **Tallenna kouluttaja**, ei ”Tallenna ja valitse”.
- Henkilön riviltä avautuva tietonäkymä ja kolmen pisteen valikko: **Muokkaa tietoja**, **Merkitse passiiviseksi** ja **Palauta aktiiviseksi**.
- Passiivinen henkilö säilyy historiassa mutta ei ole tarjolla uusiin rekisteristä tehtäviin valintoihin. Passivointi ei poista jo sovittuja kouluttajia, koulutuskertojen varauksia tai toteumia.
- Selkeä tyhjän listan tila sekä tallennuksen onnistumis- ja virheilmoitukset.

## Yksi yhteinen rekisteri

Kaikkialla ”Uusi henkilö rekisteriin” tallentaa samaan rekisteriin, ja uusi henkilö näkyy heti sekä rekisterisivulla että kouluttajavalikoissa. Koulutukselle lisääminen käyttää tallennettua henkilöä eikä tee uutta kopiota.

Työtilan käyttäjät ja rekisterikouluttajat pidetään erillisinä. Käyttäjistä ei muodosteta automaattisesti rekisterihenkilöitä eikä olemassa olevia tilejä yhdistetä nimen tai sähköpostin perusteella. Mahdollinen nykyinen käyttäjäkytkentä näytetään vain lukutietona; tässä työssä ei luoda eikä muuteta kirjautumisoikeuksia.

## Tekniset yksityiskohdat

- Uusi henkilökunnan sivu `/admin/kouluttajat`, nykyisen työtilan ulkoasulla ja käyttöoikeustarkistuksilla.
- Käytetään nykyistä `exp_experts`-taulua ja `aktiivinen`/`passiivinen`-tiloja; ei rinnakkaista rekisteriä.
- Yhteinen lukupolku ja kyselyjen päivitys rekisterisivulle, pikalisäykseen ja koulutusten valikoihin.
- Muokkaus ja passivointi tehdään henkilökunnan oikeudet tarkistavilla tallennustoiminnoilla, jotka säilyttävät käyttäjäkytkennän ja torjuvat vanhentuneen muokkausversion.
- Valintojen täydennys työtilan käyttäjillä ei saa palauttaa passiivista rekisteriin kytkettyä henkilöä uuden kouluttajan valikkoon.
- Henkilökunnan rekisteriä ei avata julkisesti eikä kouluttajille anneta pääsyä muiden yhteystietoihin.

## Varmistus ja rajaus

Testataan lisäys, uudelleenluku, muokkaus, passivointi ja palautus erillisellä koehenkilöllä sekä varmistetaan, että koulutuksen kautta tehty pikalisäys näkyy samassa rekisterissä. Tarkistetaan näkymä myös puhelimen leveydellä ja käyttöoikeuksien rajaus.

Tässä ei lisätä osaamisluokituksia, sopimuksia, palkkioita tai uutta varauskalenteria. Historiallisesti käytettyjä henkilöitä ei poisteta; passivointi riittää rekisterin siivoamiseen.
