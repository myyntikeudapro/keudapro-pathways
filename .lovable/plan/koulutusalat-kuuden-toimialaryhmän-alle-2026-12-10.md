# Koulutusalat kuuden toimialaryhmän alle

## Tavoite
Keudan 25 koulutusalaa näytetään ryhmiteltyinä kuuden päätoimialan alle, jotta listasta löytää oikean alan nopeasti ja asiantuntijoita voi hakea myös koko päätoimialalla.

## Ehdotettu ryhmittely
- **Teollisuus:** Kone-, tuotantotekniikka- ja metalliala · Laboratorioala ja prosessiteollisuus · Sähkö- ja automaatioala · Elintarvikeala
- **Logistiikka:** Autot ja logistiikka
- **Maanrakennus:** Rakentaminen, remontointi ja pintakäsittely · Talotekniikka
- **Luonnonvara-ala:** Luonto ja ympäristö · Maa- ja metsätalous · Puutarha ja floristiikka
- **Sote:** Sosiaali- ja terveysala · Kasvatus ja ohjaus
- **Muut toimialat:** ICT, tieto- ja viestintätekniikka · Johtaminen ja esihenkilötyö · Liiketoiminta ja kaupan ala · Yrittäjyys · Turvallisuus · Puhtaus- ja kiinteistöala · Ravintola · Matkailu · Hius- ja kauneudenhoito · Tekstiili- ja muotiala · Media ja taide · Kirjastoala · Valmistava ja yleissivistävä koulutus · Muu koulutus- tai valmennusala

Kolme kohtaa on tulkinnanvaraisia ja ne voi siirtää: Talotekniikka (nyt Maanrakennus), Kasvatus ja ohjaus (nyt Sote) ja Elintarvikeala (nyt Teollisuus). Ryhmää voi myöhemmin vaihtaa työtilan Toimialat-ikkunasta ilman uutta kehitystyötä.

## Miten se näkyy
1. **Uuden kouluttajan lomake:** pudotusvalikossa on kuusi väliotsikkoa ja alat niiden alla. Valinta on edelleen vapaaehtoinen ja aloja voi valita useita.
2. **Asiantuntijan kortti ja asiantuntijaportaalin hakulomake:** alat näkyvät samojen kuuden otsikon alla.
3. **Asiantuntijaverkoston suodatin:** voi valita joko koko päätoimialan (esimerkiksi "Teollisuus – kaikki") tai yksittäisen alan.
4. **Toimialat-ikkuna:** uutta alaa lisättäessä valitaan, mihin kuudesta ryhmästä se kuuluu; oletus on Muut toimialat. Olemassa olevan alan ryhmän voi vaihtaa.
5. Ryhmien järjestys on aina sama: Teollisuus, Logistiikka, Maanrakennus, Luonnonvara-ala, Sote, Muut toimialat. Ryhmän sisällä alat ovat aakkosjärjestyksessä ja "Muu koulutus- tai valmennusala" viimeisenä.

Henkilölle tallennetaan edelleen yksittäiset alat, ei ryhmää. Ryhmä on vain tapa näyttää ja hakea.

## Tarkistus
- Uuden kouluttajan lomake, asiantuntijan kortti ja suodatin avataan esikatselussa: kuusi otsikkoa oikeassa järjestyksessä ja alat oikeiden otsikoiden alla.
- Suodattimen päätoimialavalinta kokeillaan säännön testillä (henkilö, jolla on ryhmän yksi ala, löytyy ryhmällä; muun ryhmän henkilö ei).
- Oikeita henkilöitä ei tallenneta kokeessa.

## Tekniset tiedot
- `exp_industries` saa sarakkeen `group_name` (text, NOT NULL, oletus 'Muut toimialat', CHECK kuuteen sallittuun arvoon); nykyiset 26 riviä päivitetään yllä olevan ryhmittelyn mukaan samassa migraatiossa.
- `exp_portal_me` palauttaa `industry_list`-kentän rinnalla alat ryhmineen (uusi kenttä, vanha säilyy), jotta portaali näyttää saman ryhmittelyn.
- `src/lib/expertNetwork.ts`: ryhmien vakiojärjestys, `groupIndustries` (ryhmittely + nykyinen `sortIndustries` ryhmän sisällä) ja `matchesFilters` hyväksyy ryhmäsuodattimen; testit näille.
- Käyttökohdat: QuickAddTrainer (optgroup), ExpertFields, AdminExpertsPage (suodatin ja Toimialat-ikkuna). Ryhmäsuodatin kulkee URL-parametrissa `toimialaryhma`.
- `exp_experts.industry_tags` ei muutu.
