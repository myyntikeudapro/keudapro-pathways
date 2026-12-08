# Ihmisen muokkausmahdollisuus koko myynti–tuotantoprosessiin

## Tavoite
Jokaisessa vaiheessa käyttäjä voi avata jo annetut tiedot, korjata niitä ja jatkaa ilman tietojen uudelleensyöttöä. Käsin syötetyt ja tekoälyn tuomat tiedot ovat yhtä lailla muokattavissa. Asiakkaan hyväksymä sopimus ja sen historia eivät kuitenkaan muutu huomaamatta.

## Mitä nykyisestä näkymästä tarkistettiin
- Kuvan tarjousnäkymässä sisältö, hintarivit ja ALV näkyvät yhteenvetona. Tarkistuslomakkeen koodissa päivät sekä sopimus- ja maksuehdot ovat muokattavia, mutta sisältö ja hintarivit avautuvat vain luettaviksi.
- Tilauksen vahvistuslomake tarjoaa jo muokattavat sisällön, rivien, ALV:n, päivien ja ehtojen oletusarvot hyväksytyltä tarjoukselta. Erot tarjoukseen näytetään ja niiden asiakkaan hyväksyntä kirjataan erikseen.
- Ohjelmalomake sallii sisällön, aikojen ja vastuuhenkilöiden muokkauksen sekä uuden revision tallennuksen. Ensimmäisen ohjelman sisältö ja päivät ehdotetaan tilauksesta.
- Vahvistetun tilauksen kohdalla tarkistettu näkymä näyttää laskutussuunnitelman, ei samaa tilauksen muokkauslomaketta.

Nämä ovat käyttöliittymäkoodista tarkistettuja havaintoja. Palvelimen ajantasaiset muutosrajat tarkistetaan ennen toteutusta; lukituksia ei poisteta.

## 1. Yhtenäinen muokkaustapa
Osion otsikkoon näkyvä kynäkuvakkeellinen **Muokkaa tietoja**. Kolmen pisteen valikko jää täydentäville toiminnoille, ei ainoaksi tavaksi löytää muokkausta.

Muokkaus avaa kyseisen osion kentät valmiiksi täytettyinä samalla kortilla. Lopuksi **Tallenna muutokset** tai **Peruuta**. Tallennus ei hyväksy tarjousta, vahvista tilausta tai siirrä vaihetta. Vaiheesta poistuttaessa ilmoitetaan tallentamattomista muutoksista.

| Vaihe | Muokattavat tiedot ja toimintatapa |
|---|---|
| Tuonnin tarkistus | Kaikki tekoälyn ehdottamat tarjous- ja toteutustiedot ennen tallennusta. Korttiin lukitun asiakkaan vaihto avaa olemassa olevan asiakasvalinnan, ei muuta yritystä tuontikentässä. |
| Tarjousluonnos / lähetetty tarjous ilman kirjattua hyväksyntää | Sisältö, tavoitteet, osallistujamäärä, kohderyhmä, ajankohtatoiveet, päivät, kellonajat, paikka, tila- ja kouluttajatoiveet, hintarivit, ALV sekä ehdot. |
| Asiakkaan hyväksymä tarjous | **Tee muutosversio**: lähtötiedot kopioituvat saman tarjouksen uudeksi luonnosversioksi. Vanha hyväksytty versio säilyy. Muutos ei ole automaattisesti asiakkaan hyväksymä. |
| Tilauksen vahvistus | Hyödynnetään nykyisiä muokattavia oletuksia ja poikkeamavertailua. Muuttumattomia tietoja ei pyydetä uudestaan. |
| Ohjelma | **Muokkaa ohjelmaa** avaa nykyiset tiedot. Hyväksytyn ohjelman muutokset tallentuvat uudeksi revisioksi; aiempi hyväksyntä jää aiemmalle versiolle. |
| Kapasiteetti ja valmistelu | Osallistujamäärä, kouluttaja, paikka ja toteutuskertojen ajat muokataan niiden omissa osioissa nykyisten oikeuksien puitteissa. |

Yrityksen ja yhteyshenkilön perustiedot muokataan yhteisessä asiakasrekisterissä sen historian suojaukset säilyttäen, ei erillisissä tarjouskohtaisissa kopioissa.

## 2. Tekoälyn tiedot eivät jää pelkäksi tekstiksi
Tarjouksen tarkistukseen lisätään myös toteutustietojen selkeä muokkausosio. Käyttäjän ei tarvitse etsiä osallistujamäärää tai tilatoivetta pitkän ohjelmatekstin sisältä.

- Tieto erotellaan sovituksi tiedoksi tai toiveeksi: kouluttajatoive ei ole kouluttajavaraus, eikä ajankohtatoive ole vahvistettu toteutusaika.
- Kenttä voi näyttää lähteen, tekoälyehdotuksen tai käyttäjän tekemän muutoksen. Käyttäjän korjaus ei poista alkuperäistä lähdeaineistoa.
- Uusi tekoälytarkistus ei korvaa käyttäjän muuttamaa kenttää. Ristiriitainen ehdotus näytetään rinnalla ja käyttäjä päättää sen käytöstä.
- Vanhat tuonnit luetaan yhteensopivasti nykyisistä sisältöteksteistä. Epäselvää osallistujaväliä tai useaa eri kellonaikaa ei muuteta varmaksi yksittäiseksi arvoksi.

## 3. Muutos kulkee eteenpäin ilman ylikirjoituksia
- Seuraavan vaiheen tyhjät kentät saavat oletukset oikeasta, nimenomaisesti liitetystä tarjous-, tilaus- tai ohjelmaversiosta.
- Jo tallennettu tai käsin muokattu seuraavan vaiheen tieto ei vaihdu itsestään.
- Jos aiemman vaiheen tieto muuttuu, seuraava vaihe näyttää **Aiemmassa vaiheessa muuttunut tieto** ja vertailun vanhasta ja uudesta. Käyttäjä voi ottaa muutoksen käyttöön tai säilyttää nykyisen tiedon.
- Päivä, kellonaika, ohjelman aikaväli ja yksittäinen toteutuskerta erotetaan toisistaan. Monipäiväisestä koulutuksesta ei tehdä yhtä pitkää toteutuskertaa eikä kaikkia sessioita siirretä automaattisesti.
- Ennen tallennusta kerrotaan vain todelliset vaikutukset: esimerkiksi ohjelman uuden revision vaatima hyväksyntä tai ajanmuutoksen aiheuttama varausten tarkistus. Muuttumattomia tietoja ei varmenneta uudelleen.

## 4. Vahvistetun tilauksen muutokset erilliseksi jatkoeräksi
Ensimmäinen toteutuserä ei avaa vahvistettua tilausta suoraan muokattavaksi. Sen kohdalle lisätään selkeä tieto siitä, mikä on sopimukseen lukittua ja mikä on tuotannon muokattava suunnitelma.

Vahvistetun tilauksen sisältö-, hinta-, ALV-, sopimuspäivä- tai laskutusehtomuutoksiin suunnitellaan erikseen **Kirjaa sopimusmuutos**: vanha ja uusi tieto, asiakkaan hyväksyntäviite, versiohistoria sekä vaikutukset tuotantoon ja laskutussuunnitelmaan. Sen toteutus edellyttää erillistä hyväksyntää laskutukseen ja sopimussääntöihin vaikuttaville muutoksille. Tässä erässä ei muuteta laskutusvalmiuden sääntöjä, lähetetä viestejä, tehdä laskuja eikä maksuja.

## Tekninen toteutus
- Yhteinen muokkaus- ja muutosvertailukäytäntö nykyisille korteille, ei uutta rinnakkaista asiakasrekisteriä.
- Toteutustiedoille tarvittavat rakenteiset, versionkohtaiset kentät lisätään säilyttäen nykyinen sisältö ja alkuperäiset lähteet. Lopullinen tallennusmalli valitaan palvelimen nykyisten funktioiden tarkistuksen jälkeen.
- Tarjousluonnoksen kentät ja rivit sekä muutosversion luonti tallennetaan yhtenä kokonaisuutena palvelimen oikeustarkistuksilla. Samanaikainen muutos ei saa ylikirjoittaa toisen käyttäjän tallennusta.
- Ohjelman ja kapasiteetin nykyistä revisiopolkua käytetään uudelleen; hyväksyntä- ja aloituslukituksia ei ohiteta.
- Hyväksytyn tarjouksen uusi luonnos erotetaan tilauksen käyttämästä hyväksytystä versiosta. Olemassa olevia tilaus- ja luovutuslinkkejä ei vaihdeta automaattisesti.

## Hyväksymistestaus
Testataan erillisillä synteettisillä tapauksilla ja testikäyttäjillä, ilman oikeiden asiakastietojen muuttamista:
1. Tekoälyn osallistujamäärän, sisällön, ALV:n ja aikojen korjaus tallentuu ja luetaan takaisin.
2. Tekoälyn uudelleentarkistus ei ylikirjoita käyttäjän korjausta.
3. Muokkaus voidaan perua; tallentamattomat muutokset eivät katoa varoittamatta.
4. Korjatut tiedot täyttyvät seuraavaan vaiheeseen, mutta eivät korvaa siellä jo tehtyä muutosta.
5. Hyväksytyn tarjouksen muutosversio säilyttää alkuperäisen hyväksynnän ja tilausviitteet.
6. Ohjelman muutos, kapasiteetti ja luovutus noudattavat nykyisiä hyväksyntä- ja aloitusrajoja.
7. Heikin ja Sadun oikeudet sekä samanaikainen muokkaus toimivat; kouluttaja ei saa myynnin muokkausoikeuksia.
8. Keskeinen tuonti → tarjous → tilaus → ohjelma → kapasiteetti -polku kokeillaan tietokoneella ja puhelimella.

**Tämän suunnitelman hyväksyntä koskee kohtien 1–3 toteutusta ja testausta. Vahvistetun tilauksen sopimusmuutokset ja julkaisu hyväksytään erikseen.**
