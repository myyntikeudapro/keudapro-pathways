# Toimialalista Keudan koulutusalojen mukaiseksi

## Tavoite
Kouluttajan ja asiantuntijan toimiala valitaan samasta jaottelusta, jota Keudan sivuilla käytetään koulutusaloissa. Lisäksi listalla on vaihtoehto muulle alalle.

## Nykytila
- Toimialalistalla on viisi nimeä: Logistiikka, Luonnonvara-ala, Maanrakennus, Sote ja Teollisuus.
- Yhtäkään niistä ei ole valittu kenenkään henkilön tietoihin.
- Sama lista näkyy uuden kouluttajan lomakkeella, asiantuntijan kortilla, asiantuntijaportaalin hakulomakkeella ja asiantuntijaverkoston suodattimessa.

## Muutos
1. Listalle lisätään Keudan 25 koulutusalaa:
   Autot ja logistiikka, Elintarvikeala, Hius- ja kauneudenhoito, ICT, tieto- ja viestintätekniikka, Johtaminen ja esihenkilötyö, Kasvatus ja ohjaus, Kirjastoala, Kone-, tuotantotekniikka- ja metalliala, Laboratorioala ja prosessiteollisuus, Liiketoiminta ja kaupan ala, Luonto ja ympäristö, Maa- ja metsätalous, Matkailu, Media ja taide, Puhtaus- ja kiinteistöala, Puutarha ja floristiikka, Rakentaminen, remontointi ja pintakäsittely, Ravintola, Sosiaali- ja terveysala, Sähkö- ja automaatioala, Talotekniikka, Tekstiili- ja muotiala, Turvallisuus, Valmistava ja yleissivistävä koulutus, Yrittäjyys.
2. Listan loppuun lisätään "Muu koulutus- tai valmennusala". Se näkyy aina viimeisenä, muut aakkosjärjestyksessä.
3. Vanhat viisi nimeä poistetaan, koska uudet alat kattavat ne (esimerkiksi Sote → Sosiaali- ja terveysala, Logistiikka → Autot ja logistiikka) eikä niitä ole käytetty.
4. Valinta pysyy vapaaehtoisena, ja aloja voi valita useita.

## Valmennukset
Erillistä "Valmennukset"-kohtaa ei lisätä toimialalistaan. Valmennus on palvelu, ei toimiala, joten se sekoittaisi listan. Valmentaja, jonka ala ei ole listalla, valitsee kohdan "Muu koulutus- tai valmennusala".

## Tarkistus
- Uuden kouluttajan lomake avataan esikatselussa ja varmistetaan, että pudotusvalikossa on 26 vaihtoehtoa ja "Muu" on viimeisenä.
- Sama tarkistetaan asiantuntijan kortilta ja asiantuntijaverkoston suodattimesta.
- Oikeita henkilöitä ei tallenneta kokeessa.

## Tekniset tiedot
- Rivit lisätään ja vanhat viisi poistetaan `exp_industries`-taulusta (poisto vain nimillä, joita ei ole yhdenkään `exp_experts.industry_tags`-kentän arvona; ehto tarkistetaan samassa lauseessa).
- Järjestys "Muu viimeisenä" tehdään yhdellä jaetulla lajittelufunktiolla `src/lib`-kansiossa, ja sitä käyttävät QuickAddTrainer, ExpertFields ja verkoston suodatin; funktiolle pieni testi.
- Rakenteeseen ei tule uusia sarakkeita eikä tauluja.

## Valinnaisia ideoita
- Palvelun valinta henkilölle (esimerkiksi Nuorten valmennus, Muutosturva) omana kenttänään, samaan tapaan kuin kumppaniorganisaatiolla.
