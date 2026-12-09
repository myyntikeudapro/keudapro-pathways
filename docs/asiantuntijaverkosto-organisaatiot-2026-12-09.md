# Asiantuntijaverkosto – organisaatiot, alihankkijat ja hankintakumppanuudet

Päivätty 9.12.2026. Toteutettu vain kehitysluonnoksessa, jolla on oma erillinen testitietokanta. Mitään ei ole julkaistu, eikä sovelluksen oikeita tietoja ole muutettu. Kaikki kokeissa käytetyt henkilöt, tunnukset, sopimukset ja vahvistukset ovat keksittyjä.

## 1. Nykyisen tietomallin katselmus

Tarkistettu luonnoksen tietokannasta ja koodista ennen muutoksia.

| Rakenne | Mitä siinä on | Havainto |
|---|---|---|
| `crm_organizations` | Yhteinen asiakasrekisteri: nimi, Y-tunnus (yksilöllinen), omistaja, YTJ-tiedot | Y-tunnus oli ainoa tunniste, joten ulkomaista organisaatiota ei voinut tallentaa oikein. Organisaatiolla ei ollut kumppani- tai alihankkijatietoa. |
| `crm_contacts`, `crm_contact_affiliations` | Asiakkaan yhteyshenkilöt ja heidän roolinsa asiakasorganisaatiossa (päättäjä, ostaja, HR…) | Koskee asiakkaan yhteyshenkilöitä, ei asiantuntijoita. Yksi rivi henkilöä ja organisaatiota kohti, ei ajallista rajausta. Ei käytetä asiantuntijoiden suhteisiin. |
| `exp_experts` | Yksi asiantuntijarekisteri työtilalle ja portaalille | Organisaatio oli vain vapaa tekstikenttä `organization`. Henkilöllä ei ollut rakenteista yhteyttä mihinkään organisaatioon. |
| Käyttäjätunnukset | `user_id` = työtilan roolitettu käyttäjä, `portal_user_id` = portaalin kirjautuminen | Portaalitili liitetään vain omalla hakemuksella tai kertakäyttöisellä kutsulla, ei sähköpostiosoitetta vertaamalla. Tunnuksilla ei ole mitään yhteyttä organisaatioihin, eikä yrityksen puolesta toimimista ole olemassa. |
| `exp_commercial_terms` | Henkilön päivä- ja tuntihinta, sopimusviite; vain pääkäyttäjät | Sopimusviite on tekstiä. Ei tietoa siitä, minkä organisaation kautta henkilö laskuttaa. |
| `exp_contracts` | Palvelukortin sopimus: tilaajan nimi ja valinnainen linkki organisaatioon | Kuvaa tilaajaa. Ei ryhmittymän jäseniä eikä alihankkijoita. |
| `exp_assignments` | Asiantuntijan toimeksianto koulutuskerralle | Ei toteuttavaa eikä laskuttavaa organisaatiota. |
| `prod_training_resources`, `prod_trainer_bookings` | Koulutuksen kouluttajat, lisäresurssit ja varaukset | Viittaavat henkilöön. Ei organisaatiota. Näihin ei koskettu. |

Johtopäätös: organisaatiotieto on jo yhdessä rekisterissä, mutta asiantuntijoiden ja organisaatioiden välillä ei ollut mitään rakenteista suhdetta. Työnantajaa tai sopimuskumppania ei päätellä missään sähköpostista, eikä sellaista lisätty.

## 2. Ehdotettu tietomalli

Periaate: organisaatio on aina `crm_organizations`-rivi. Uutta yritysrekisteriä ei ole. Kaikki uusi on lisäystä; yhtään saraketta tai taulua ei poistettu eikä muutettu.

### Erä 1 – toteutettu tässä luonnoksessa

```text
crm_organizations (yhteinen rekisteri)
  + country_code, foreign_registration_id        ulkomainen organisaatio ilman Y-tunnusta
  |
  +-- exp_org_partners            1 / organisaatio: kumppani, alihankkija, oma toimija,
  |                               tila, voimassaolo, palvelualueet
  +-- exp_org_agreements          yhteistyösopimukset (laji, viite, voimassaolo,
  |                               KeudaPROn sopijaosapuoli = oma oikeudellinen toimija)
  +-- exp_org_references          referenssit: ilmoitettu -> varmennettu / ei voitu varmentaa
  +-- exp_org_commercial_terms    kaupalliset tiedot, vain pääkäyttäjät
  +-- exp_expert_affiliations     asiantuntija <-> organisaatio: työsuhde, yrittäjä,
  |        |                      alihankinta, muu; alku ja loppu; laskuttaako kautta;
  |        |                      vahvistus (kuka, milloin, peruste); valtuutus
  |   exp_experts (yksi rekisteri)
  |
  +-- exp_assignments.performing_org_id / billing_org_id
                                  toimeksiannon toteuttava ja laskuttava organisaatio
```

Säännöt:

- Sama yritys voi olla yhtä aikaa asiakas, kumppani ja alihankkija. Asiakkuus päätellään tilauksista, kumppanuus ja alihankinta kirjataan. Rooli yksittäisessä hankinnassa ei ole organisaation pysyvä ominaisuus (erä 2).
- Jokainen Y-tunnus on oma oikeudellinen toimijansa. Keuda Koulutuspalvelut Oy ja Keuda-kuntayhtymä ovat kaksi eri organisaatiota, ja kumpikin merkitään KeudaPROn omaksi toimijaksi. Merkinnän tekee vain pääkäyttäjä.
- Suomalainen organisaatio vaatii kelvollisen Y-tunnuksen, eikä samaa Y-tunnusta tallenneta kahdesti. Ulkomainen organisaatio saa maan ja oman maansa rekisteritunnuksen, ei koskaan suomalaista Y-tunnusta.
- Organisaatiosuhteen kirjaa henkilökunta. Se on vahvistamaton, kunnes henkilökunta vahvistaa sen ja kirjaa perusteen. Lajin, alkamispäivän tai laskutuksen muutos purkaa vahvistuksen. Vahvistettua tai käytettyä suhdetta ei poisteta, vaan sille merkitään päättymispäivä, jolloin historia säilyy.
- Toimeksiannon toteuttavaksi organisaatioksi kelpaa vain vahvistettu suhde, joka on voimassa toteutuspäivänä. Laskuttava organisaatio on toteuttava tai sellainen, jonka kautta henkilö laskuttaa.
- Valtuutus toimia organisaation puolesta (tietojen hallinta tai sitoumusten antaminen) on erillinen, vain pääkäyttäjän tekemä kirjaus vahvistettuun suhteeseen. Se ei vielä avaa mitään portaalissa.
- Referenssi on ilmoitettu, kunnes henkilökunta varmentaa sen perustelulla. Muokkaus palauttaa sen varmentamattomaksi.

### Erä 2 – suunnitelma, ei toteutettu: hankinta- ja tarjouskilpailukortti

```text
exp_procurements            hankinta: tilaaja (organisaatio), tarjouksen ja sopimuksen
  |                         tunnisteet, tila, linkki palvelukorttiin ja sen sopimukseen
  +-- exp_procurement_parties     organisaatio + rooli TÄSSÄ hankinnassa:
  |                               ryhmittymän jäsen | voimavarayksikkö |
  |                               alihankkija | muu kumppani;
  |                               toteutusosuus, vastuut, voimavarasitoumus,
  |                               ESPD ja muut selvitykset (tila + asiakirja)
  +-- exp_procurement_reliances   mihin soveltuvuusvaatimukseen minkä osapuolen
  |                               voimavaroja käytetään
  +-- exp_procurement_experts     nimetyt asiantuntijat: henkilö + organisaatiosuhde + rooli
  +-- exp_procurement_events      päätökset, muutokset ja hyväksynnät, vain lisättävä loki
```

- Organisaatiota koskevat vaatimukset käyttävät samaa vaatimuskirjastoa kuin henkilöiden vaatimukset: vaatimukselle lisätään kohde (henkilö tai organisaatio) ja organisaatiolle oma näyttö, joka varmennetaan samalla tavalla.
- Alihankkija ei ole automaattisesti voimavarayksikkö: rooli valitaan hankinnalle erikseen, ja voimavarasitoumus vaaditaan vain, kun organisaation voimavaroihin vedotaan soveltuvuusvaatimuksessa.
- Tilaajan hyväksyntä pysyy nykyisessä hyväksyntärekisterissä (sopimus- ja roolikohtainen päätös). Hankintakortti ei tee päätöksiä.
- Yrityksen edustajan pääsy portaaliin omien organisaatiotietojen hallintaan rakennetaan vasta vahvistetun valtuutuksen varaan ja vaatii omistajan erillisen päätöksen.

### Kuusi erillistä tosiasiaa (toimeksiannon kohta 5)

| Kysymys | Mistä vastaus tulee | Tila |
|---|---|---|
| Täyttääkö henkilö palvelun osaamisvaatimukset | Soveltuvuusvertailu vaatimus kerrallaan | Käytössä |
| Minkä organisaation kautta henkilö on käytettävissä | Voimassa olevat organisaatiosuhteet, vahvistamaton merkitty | Käytössä: näkyy vertailussa ja kapasiteetissa |
| Onko tilaajan hyväksyntä voimassa | Hyväksyntärekisteri | Käytössä |
| Onko henkilöllä saatavuutta | Saatavuusjaksot | Käytössä |
| Täyttääkö organisaatio sitä koskevat vaatimukset | Organisaation vaatimukset ja näyttö | Erä 2 |
| Onko voimavaran käyttöön tarvittava sitoumus | Hankinnan osapuolen sitoumus | Erä 2 |

Tosiasioita ei yhdistetä yhdeksi tilaksi eikä pisteiksi. Mikään ei merkitse henkilöä tai organisaatiota hyväksytyksi automaattisesti.

## 3. Käyttöliittymä

Toteutettu:

- **Asiantuntijaverkosto → Kumppaniorganisaatiot**: luettelo, haku ja roolisuodatin (kumppani, alihankkija, myös asiakas, omat toimijat). Uusi organisaatio valitaan rekisteristä tai lisätään Y-tunnuksella; ulkomaiselle annetaan maa ja rekisteritunnus.
- **Organisaatiokortti**: perustiedot, yhteistyön tila, voimassaolo ja palvelualueet, yhteyshenkilöt (luetaan asiakasrekisteristä), organisaatioon liittyvät asiantuntijat, yhteistyösopimukset, referenssit ja niiden varmennus, toimeksiannot organisaation kautta, kaupalliset tiedot (vain pääkäyttäjät). Tarjouskilpailut näkyvät paikkana, joka täyttyy erässä 2.
- **Asiantuntijan kortti → Organisaatiosuhteet**: suhteen lisäys, muokkaus, päättäminen, vahvistus perusteella ja valtuutus.
- **Soveltuvuusarviot ja Kapasiteetti**: rivi "Käytettävissä organisaation kautta" soveltuvuuden, hyväksynnän ja saatavuuden rinnalla.
- **Portaali → Oma profiili**: asiantuntija näkee omat organisaatiosuhteensa, ei voi muuttaa niitä eikä näe henkilökunnan perusteluja.

Suunniteltu erään 2: Hankinnat-näkymä ja hankintakortti (osapuolet rooleineen, nimetyt asiantuntijat, vaatimukset ja sitoumukset, selvitykset, päätösloki) sekä hankinnan yhteenveto organisaatiokortilla.

## 4. Tietokantamuutokset

Yksi lisäävä muutos (0085). Se siirtyy sovellukseen, kun luonnos hyväksytään; luonnoksen esimerkkitiedot eivät siirry.

- `crm_organizations`: kaksi uutta saraketta (maa, ulkomainen rekisteritunnus). Kaikki nykyiset rivit saavat maaksi Suomen; muu ei muutu.
- Viisi uutta taulua (yllä) ja kaksi uutta saraketta toimeksiannoissa.
- Käyttöoikeudet: muokkaajat ja pääkäyttäjät lukevat; kaikki muutokset tehdään roolin tarkistavilla toiminnoilla; kaupalliset tiedot vain pääkäyttäjille; kouluttaja, portaalin asiantuntija ja kirjautumaton eivät näe tauluja. Portaali saa omat organisaatiosuhteensa vain omien tietojen lukutoiminnon kautta.
- Kaikista muutoksista jää rivi muutoshistoriaan.

## 5. Ensimmäisen erän hyväksymiskriteerit ja tulos

| # | Kriteeri | Tulos |
|---|---|---|
| 1 | Organisaatiot ovat yksi rekisteri: sama Y-tunnus ei tallennu kahdesti, ja asiakkaasta voi tehdä kumppanin ilman kopiota | Läpi (palvelinkoe 1) |
| 2 | Ulkomainen organisaatio tallentuu ilman Y-tunnusta, eikä sille voi antaa suomalaista Y-tunnusta | Läpi (palvelinkoe 1, selain) |
| 3 | Sama yritys voi olla asiakas, kumppani ja alihankkija; hankintarooli ei ole organisaation ominaisuus | Läpi (sääntötesti, palvelinkoe 1) |
| 4 | Omat oikeudelliset toimijat ovat erillisiä organisaatioita, ja merkinnän tekee vain pääkäyttäjä | Läpi (palvelinkoe 2, selain) |
| 5 | Henkilöllä voi olla useita ajallisesti rajattuja suhteita eri lajeissa; päättynyt suhde säilyy historiana | Läpi (sääntötesti, palvelinkoe 4) |
| 6 | Suhde on vahvistamaton, kunnes henkilökunta vahvistaa sen perusteella; olennaisen tiedon muutos purkaa vahvistuksen | Läpi (palvelinkoe 4, selain) |
| 7 | Valtuutuksen kirjaa vain pääkäyttäjä ja vain vahvistettuun suhteeseen | Läpi (palvelinkoe 4) |
| 8 | Toimeksiannon toteuttava ja laskuttava organisaatio vaativat vahvistetun, toteutuspäivänä voimassa olevan suhteen | Läpi (sääntötesti, palvelinkoe 7). Valintaa ei ole vielä näytöllä. |
| 9 | Kaupalliset tiedot näkee ja tallentaa vain pääkäyttäjä | Läpi (palvelinkoe 2, selain) |
| 10 | Kouluttaja, portaalin asiantuntija ja kirjautumaton eivät näe eivätkä muuta mitään | Läpi (palvelinkoe 3) |
| 11 | Portaalin asiantuntija näkee vain omat suhteensa ilman henkilökunnan perusteluja eikä voi muuttaa niitä | Läpi (palvelinkoe 5, selain) |
| 12 | Referenssi on ilmoitettu, kunnes se varmennetaan perustelulla; muokkaus palauttaa sen | Läpi (palvelinkoe 6, selain) |
| 13 | Nykyiset asiakas-, henkilö-, kouluttaja- ja sopimustoiminnot toimivat ennallaan | Läpi (aiemmat palvelinkokeet ja koko testisarja) |
| 14 | Näkymät toimivat tietokoneella ja puhelimella | Läpi (1280 ja 390 px) |

## 6. Esimerkkitapaus: Nuorten valmennus

Luonnoksen esimerkkitiedoissa:

- Keuda Koulutuspalvelut Oy ja Keuda-kuntayhtymä ovat kaksi eri organisaatiota, kumpikin oma toimija. Cleodia Group Oy on kumppani. Y-tunnuksia, sopimuksia tai yhteistyön ehtoja ei ole kirjattu, koska niitä ei ole toimitettu.
- Keksityt valmentajat: A on Keuda Koulutuspalvelut Oy:n työntekijä, B Cleodia Group Oy:n työntekijä, C Cleodian alihankkija vahvistamattomana.
- Oman Y-tunnuksen kautta toimiva kouluttaja: keksitty henkilö ja keksitty toiminimi, yrittäjäsuhde, laskuttaa yrityksensä kautta.
- Keuda-kuntayhtymän työntekijä: keksitty sisäinen asiantuntija työsuhteessa.

Näin sopimukseen liitetään osapuolet nyt ja erässä 2:

1. Nyt: palvelukortin sopimus kertoo tilaajan ja sopimuskohtaiset vaatimukset. Valmentajakohtaiset vaatimukset ja tilaajan hyväksynnät ovat vertailussa ja hyväksyntärekisterissä. Vertailu näyttää, minkä organisaation kautta kukin valmentaja on käytettävissä.
2. Erä 2: hankintakortti liittää samaan sopimukseen Keuda Koulutuspalvelut Oy:n ja Cleodia Group Oy:n ryhmittymän jäseninä, heidän nimetyt valmentajansa organisaatiosuhteineen sekä sitoumukset ja selvitykset.

Ryhmittymää ei ole kirjattu mihinkään, koska hankintakorttia ei vielä ole, eikä sopimustietoja ole vahvistettu.

## 7. Auki ja omistajan päätettävät

- Oikeiden organisaatioiden Y-tunnukset ja se, mitkä Keudan toimijat merkitään omiksi toimijoiksi.
- Oikeiden henkilöiden organisaatiosuhteet: kirjataan vasta vahvistetuista tiedoista ja erillisellä luvalla.
- Saako asiantuntija itse ehdottaa organisaatiosuhdetta portaalissa (nyt ei; vain henkilökunta kirjaa).
- Saako muokkaaja vahvistaa suhteen (nyt saa) vai vain pääkäyttäjä.
- Sopimusasiakirjojen ja referenssitodisteiden liitteet (nyt vain tekstitieto).
- Toimeksiannon toteuttavan ja laskuttavan organisaation valinta näytöllä: säännöt ja tallennus ovat valmiina, valinta lisätään toimeksiantojen käsittelyn yhteyteen.
- Erän 2 aloitus.
