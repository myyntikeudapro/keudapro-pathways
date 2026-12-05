# Tuoteluettelon hinnat ja kannattavuusarvio

## Tavoite
Tuoteluettelosta näkee tuotteen verottoman hinnan, määritettävän ALV:n ja sen, millä osallistujamäärällä toteutuksen arvioitu kate on vähintään 0 %. Laskenta auttaa suunnittelussa, mutta ei päätä toteutuksen käynnistämisestä eikä muuta sopimuksia.

## Tarkistettu nykytila
- Tuotekortin hintatieto on vapaamuotoinen teksti; luettelon rivi näyttää saman tekstin.
- Toteutuskerroilla on erilliset hintaversiot. Toteutuskerran lisäys käyttää tällä hetkellä kiinteää verottoman koulutuksen veroperustetta.
- Verkkosivuilta tuodun tuotteen tietojen muokkaus ei muuta verkkosivua. Tämä rajaus säilytetään.

## 1. Hinta ja verotus
Tuotekortille ja uuden tuotteen lomakkeeseen lisätään **Hinta ja kannattavuus**:
- **Yksikköhinta ilman ALV:tä (€)**.
- **Hinnoitteluyksikkö:** osallistuja tai koko ryhmä/toteutus.
- **Verokohtelu:** verollinen (määritettävä ALV-prosentti), 0 % verokanta tai arvonlisäveroton toiminta. Viimeiset kaksi erotetaan toisistaan; verottomuudelle voi kirjata perusteen.
- Lasketut **ALV euroina** ja **hinta ALV:n kanssa**.
- Nykyinen hintateksti säilyy lisätietona, esimerkiksi ”alkaen” tai ”sisältää materiaalit”. Sen perusteella ei arvata numeroita eikä verokohtelua.

Puuttuva hinta tai verokohtelu näkyy puuttuvana, ei nollana. Maksuton tuote voidaan merkitä hinnalla 0 € tietoisesti.

## 2. Kustannukset ja nollakatteen raja
Kannattavuuden laskentaan syötetään:
- **Kiinteät kustannukset / toteutus (€)**: esimerkiksi kouluttaja, valmistelu, tilat, matkat ja hallinto.
- **Muuttuvat kustannukset / osallistuja (€)**: esimerkiksi materiaalit, tarjoilu ja osallistujakohtaiset lisenssit.
- **Suunniteltu osallistujamäärä** ja **enimmäisosallistujamäärä**.
- Valinnainen **tavoitekate (%)** ja **laskelman huomio**.

Näytetään:
- pienin kokonaislukuosallistujamäärä, jolla arvioitu kate on vähintään 0 %;
- arvioitu myynti ilman ALV:tä, kustannukset, kate euroina ja kateprosentti suunnitellulla osallistujamäärällä;
- tavoitekatteeseen tarvittava osallistujamäärä osallistujahinnoittelussa;
- varoitus, jos nollakatteen tai tavoitekatteen raja ylittää enimmäisosallistujamäärän.

**Ryhmäkohtainen hinnoittelu käsitellään erikseen:** osallistujien lisääminen ei kasvata ryhmähinnan myyntiä. Näytetään ryhmän kate valitulla osallistujamäärällä ja mahdollinen suurin kustannusten puolesta kannattava osallistujamäärä, ei harhaanjohtavaa osallistujamyyntiin perustuvaa vähimmäisrajaa.

Kustannukset syötetään todellisina kustannuksina: vähennettävä ALV jätetään pois, vähennyskelvoton ALV sisällytetään. Kyse on syötettyihin kustannuksiin perustuvasta katteesta, ei automaattisesti yrityksen lopullisesta voitosta.

## 3. Paikat ja käyttötapa
- Luettelon riville tiivis yhteenveto: **veroton hinta / yksikkö · ALV · nollakatteen raja** tai tieto puuttuvasta laskelmasta.
- Varsinainen muokkaus ja laskenta tuotekortilla; samat kentät uuden tuotteen lomakkeessa.
- Tuotteen laskelma on oletusarvio. Se ei muuta jo olemassa olevien toteutuskertojen lukittuja hintoja, tarjouksia, tilauksia tai laskutusta.
- Toteutuskerran hinnan ja verokohtelun jatkointegraatio rajataan erilliseen vaiheeseen; ensimmäinen erä ei muuta julkista ilmoittautumista tai sen verotusta.
- Tekoälytuonti säilyy nykyisenä: hinnan ja kustannusten numerot vahvistetaan tässä erässä käsin. Tekoälypoiminnan laajennus voidaan tehdä myöhemmin.

## Tekninen toteutus
- Varmistetaan ennen muutoksia tietokannan nykyiset sarakkeet, hintaversioiden verokäsittely ja tuotteen kirjoitussäännöt.
- Tuotekohtaiset hinta- ja kustannusarviot tallennetaan saman tuotteen tietoihin lisäävällä muutoksella; vanhat kentät ja hintaversiot säilyvät.
- Tallennukset tehdään nykyisten henkilöstörajattujen tuotetoimintojen kautta, samanaikaiset muutokset tarkistaen. Sisäiset kustannukset eivät kuulu julkisten tuotehakujen vastauksiin.
- Kannattavuus lasketaan yhteisellä deterministisellä laskennalla, ei tekoälyllä. Tallennettavia lähtöarvoja validoidaan myös palvelimella.
- Osallistujahinnoittelu: kate = n × (hinta − osallistujakustannus) − kiinteät kustannukset. Nollakatteen raja pyöristetään ylöspäin kokonaiseksi osallistujaksi, vähintään yhdeksi.
- Kateprosentti = kate / veroton myynti × 100. Nollamyynnillä prosenttia ei esitetä.
- Jos osallistujakohtainen kate on negatiivinen, osallistujien lisääminen ei ratkaise kannattavuutta. Jos se on nolla ja kiinteät kustannuksetkin ovat nolla, kate on 0 % jokaisella positiivisella osallistujamäärällä; muuten nollakatetta ei saavuteta.
- Rahalaskenta tehdään senttitarkasti, ja suomalainen numeroesitystapa säilytetään.

## Hyväksymistestit
- 100 € / osallistuja, ALV 25,5 % → ALV 25,50 € ja verollinen hinta 125,50 €.
- Kiinteät kustannukset 900 €, hinta 100 € ja osallistujakustannus 10 € → nollakatteen raja 10 osallistujaa. Yhdeksällä kate −90 €, kymmenellä 0 € ja yhdellätoista 90 €.
- Samoilla arvoilla 20 % tavoitekate → vähintään 13 osallistujaa.
- Enimmäismäärä 8 ja nollakatteen raja 10 → näkyvä varoitus.
- Ryhmähinta 900 €, kiinteät kustannukset 700 € ja osallistujakustannus 10 € → kymmenellä osallistujalla kate 100 €; lisäosallistuja pienentää katetta 10 €.
- Puuttuvat kustannukset eivät muutu nollaksi: laskelma kertoo, mitä pitää täydentää. Nollakustannukset hyväksytään tietoisesti syötettyinä.
- Tarkistetaan tallennus ja uudelleenavaus synteettisellä testituotteella sekä toimivuus tietokoneella ja puhelimella. Oikeiden tuotteiden hintoja ei muuteta testissä.

## Rajaus
Ensimmäiseen erään kuuluvat hinta, verokohtelu ja suunnittelun kannattavuusarvio. Toteutuskohtaiset kustannuserittelyt, toteutuneiden kulujen seuranta, tarjousrivien tuotevalinta ja automaattinen toteutuspäätös eivät kuulu tähän erään. Julkaisu tehdään erikseen.
