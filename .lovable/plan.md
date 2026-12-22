# Asiakkuusvastaavan oletus ja näkyvä projektinumero

## Tavoite
Puuttuva asiakkuusvastaava täytetään aina Heikki Kallungilla. Sama projektinumero näkyy läpi myynnin, tarjouksen, tilauksen, tuotannon ja laskutuksen sekä asiakaskortin projektikohtaisissa huomioissa.

## Varmistettu nykytila
- Asiakasrekisterissä on 704 asiakasta, joista 11:ltä puuttuu asiakkuusvastaava.
- Heikki Kallungin tunnus on työtilan pääkäyttäjä.
- Projekteilla 2000–2006 on jo pysyvät numerot. Numeron esitys on käytössä myynnin ja tuotannon näkymissä.
- Asiakasrekisterin yhteydenottohaku ei hae projektinumeroa. Asiakaskortin yhteydenottojen ja huomioiden tunnisteena käytetään tällä hetkellä henkilön nimeä, eikä numero kulje näiden mukana.

## Toteutus
1. **Täydennä nykyiset asiakkaat.** Asetetaan Heikki Kallunki vain niille 11 asiakkaalle, joiden asiakkuusvastaava puuttuu. Nimettyjä vastaavia, yksiköiden vastaavia, myyjää tai tuotannon vastuuhenkilöä ei vaihdeta.
2. **Tee oletuksesta pysyvä.** Uuden asiakkaan perustaminen, Severa-tuonti ja asiakastietojen tallennus käyttävät Heikkiä, jos asiakkuusvastaava on tyhjä. Oletus tallennetaan oikeasti asiakkaan tietoihin, ei pelkästään näytetä Heikin nimeä. Muu nimetty vastaava säilyy ja sen voi edelleen valita.
3. **Tuo projektinumero asiakaskortille ja korjauspolkuihin.** Yhteydenotot, tarjoukset, tilaukset, koulutukset ja projektikohtaiset tehtävät sekä huomiosyyt näyttävät saman numeron ja projektin/tarjouksen nimen, kun sellainen on saatavilla. Yhteyshenkilön nimi jää erilliseksi tiedoksi. Asiakkaan yleisille tietopuutteille ei keksitä projektinumeroa.
4. **Varmista jatkuvuus eri vaiheissa.** Tarkistetaan myynnin kortti ja listat, tarjous, tilaus, luovutus, tuotannon näkymät, koulutuskortti sekä laskutusjono ja laskutuksen esikatselu. Lisätään numero niihin projektikohtaisiin kohtiin, joista se puuttuu. Numerointi ei muutu eikä uusia numeroita anneta olemassa oleville projekteille.

## Tekniset yksityiskohdat
- Oletus toteutetaan Lovable Cloudin asiakastietojen kirjoitussääntöihin. Heikki tunnistetaan vahvistetulla käyttäjätunnisteella ja henkilöstöoikeus tarkistetaan palvelinpuolella. Jos oletusvastuuhenkilö ei enää ole kelvollinen, tallennus ilmoittaa ongelmasta eikä jätä vastuuta huomaamatta tyhjäksi.
- Asiakasrekisterin hakuun ja tietotyyppeihin lisätään olemassa oleva `booking_requests.project_number`.
- Tilausten ja toteutusten numero johdetaan samasta projektista; erillisiä numerokenttiä tai rinnakkaista numerointia ei luoda.
- Netvisor-yhteyden testitila ja laskujen siirtokielto säilyvät. Tämä työ ei lisää laskujen lähetystä.

## Tarkistukset
- Testataan: tyhjä vastaava saa Heikin, nimetty vastaava säilyy, oletusta käytetään myös tuonnissa ja oikeudeton vastuuhenkilö hylätään.
- Tarkistetaan tallennetut tiedot: 11 puuttuvaa täydennetty, aiemmat nimetyt vastaavat ennallaan.
- Testataan numeron kulku projektista tilaukseen, koulutukseen ja huomiosyyhyn sekä numeroimaton yhteydenotto ilman keksittyä tunnistetta.
- Kokeillaan esikatselussa saman projektin näkyminen eri vaiheissa ja huomion korjauslinkki. Tarkistukset eivät lähetä viestejä tai laskuja eivätkä muuta projektien vaiheita.
- Muutos tehdään esikatseluun; julkaisu odottaa erillistä hyväksyntää.
