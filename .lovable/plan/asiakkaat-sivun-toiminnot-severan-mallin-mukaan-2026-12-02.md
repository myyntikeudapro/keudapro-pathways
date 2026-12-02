# Asiakkaat-sivun toiminnot Severan mallin mukaan

## Nykytila (tarkistettu)

- Asiakkaat-sivulla on vain kolme välilehteä (Organisaatiot, Yhteyshenkilöt, Liittämättömät yhteydenotot) sekä yläpalkissa "Tuo tarjous tai keskustelu" ja "Päivitä".
- Uutta asiakasta tai yhteyshenkilöä ei voi lisätä suoraan. Niitä syntyy vain, kun myyntikortilla painetaan "Valitse asiakas" tai tuodaan tarjous.
- Asiakkaan nimeä, Y-tunnusta tai asiakkuusvastaavaa ei voi muuttaa mistään. Siksi Attendolla lukee "Asiakkuusvastaava: Ei määritelty" ja "1 tarkistustarvetta", eikä kumpaakaan voi korjata.
- Asiakaskortilta ei voi aloittaa uutta myyntityötä, tehtävää tai yhteydenpidon kirjausta. Kortilla on vain linkkejä myyntiin.
- Yhteyshenkilön muokkaus ja tarkistus toimivat jo henkilökortilla, ja ne säilyvät ennallaan.

## Uusi rakenne

```text
Asiakkaat
┌──────────────────────────────────────────────────────────────┐
│ [+ Lisää asiakas]  [Lisää uusi ▾]                            │
│                     Asiakas (organisaatio)                    │
│                     Yhteyshenkilö                             │
│                     Myyntityö asiakkaalle                     │
│                     ─────────                                 │
│                     Tuo tarjous tai keskustelu                │
├──────────────────────────────────────────────────────────────┤
│ Tunnusluvut: Asiakkaita · Aktiiviset · Prospektit ·           │
│              Huomiota vaativat (tarkistus tai jatkotoimi puuttuu) │
├──────────────────────────────────────────────────────────────┤
│ Organisaatiot | Yhteyshenkilöt | Liitettävät yhteydenotot     │
│ haku + suodattimet + lista (kuten nyt)                        │
└──────────────────────────────────────────────────────────────┘

Asiakaskortti (Attendo Oy)
┌──────────────────────────────────────────────────────────────┐
│ Attendo Oy · 1755463-2 · Vastaava: –   [Muokkaa asiakasta]    │
│ [+ Lisää myyntityö] [+ Lisää yhteyshenkilö] [Kirjaa tehtävä ▾]│
│ Tarkistustarpeet: "Asiakkuusvastaava puuttuu" → [Korjaa]      │
│ Välilehdet kuten nyt                                          │
└──────────────────────────────────────────────────────────────┘
```

1. **Asiakkaat-sivun painikerivi** samaan tapaan kuin myyntisivulla: vihreä "Lisää asiakas" ja "Lisää uusi" -valikko. "Tuo tarjous tai keskustelu" siirtyy valikkoon, niin yläpalkissa on vain Päivitä.
2. **Lisää asiakas**: nimi, Y-tunnus (pakollinen ja tarkistettu, koska tilauksen vahvistus vaatii sen) ja asiakkuusvastaava. Jos samalla Y-tunnuksella on jo asiakas, näytetään se ja tarjotaan sen avaamista. Uutta asiakasta ei perusteta. Lomakkeella voi samalla lisätä ensimmäisen yhteyshenkilön.
3. **Lisää yhteyshenkilö** asiakaskortilta tai Yhteyshenkilöt-välilehdeltä: organisaatio, nimi, sähköposti, puhelin, nimike, roolit ja avainhenkilö. Jos organisaatiossa on jo henkilö samalla sähköpostilla, se näytetään eikä tuplaa synny. Markkinointikäyttö jää edelleen tarkistamatta, eli lisäys ei tee henkilöstä uutiskirjeen tilaajaa.
4. **Muokkaa asiakasta**: nimi, Y-tunnus ja asiakkuusvastaava. Jos asiakkaalla on vahvistettu tilaus tai hyväksytty tarjous, nimi ja Y-tunnus lukitaan historian säilyttämiseksi ja vain vastaavan voi vaihtaa. Tarkistustarpeiden "Korjaa"-linkki avaa tämän lomakkeen oikeasta kentästä.
5. **Lisää myyntityö asiakaskortilta**: sama lomake kuin myyntisivulla, mutta asiakas ja yhteyshenkilö on valmiiksi liitetty. Myyntityö ilmestyy myyntiputkeen ja asiakaskortin Myynti-välilehdelle, eikä sitä tarvitse liittää erikseen.
6. **Kirjaa tehtävä / yhteydenpito** asiakaskortilta: valitaan asiakkaan avoin myyntityö, ja sen kortti avautuu oikeaan kohtaan. Tehtävät pysyvät myyntityökohtaisina kuten nyt.
7. **Tunnuslukurivi** listan yläpuolelle: asiakkaiden määrä, aktiiviset, prospektit ja huomiota vaativat. Klikkaus rajaa listan. Luvut lasketaan samoista tiedoista kuin lista.
8. Välilehden nimi "Liittämättömät yhteydenotot" muuttuu muotoon "Liitettävät yhteydenotot", ja välilehdelle lisätään ohje siitä, mitä yhteydenotolle pitää tehdä.

Ennallaan säilyvät: asiakkuuden elinkaari (prospekti/aktiivinen/aiempi) lasketaan tilauksista, ei käsin. Asiakkaita ei yhdistetä nimen perusteella. Tilaukset, laskutus ja tuotanto eivät muutu.

## Tekniset yksityiskohdat

- Uudet tietokantafunktiot (SECURITY DEFINER, vain editor/admin, idempotenssiavain uudessa palvelupuolen `crm_register_ops`-taulussa, jossa ei ole asiakasoikeuksia):
  - `crm_create_organization(name, business_id, owner_id, contact jsonb|null, op_key)`: Y-tunnus normalisoidaan ja on pakollinen. Olemassa oleva Y-tunnus palauttaa `ORGANIZATION_EXISTS` ja id:n. Vastaavan tarkistaa nykyinen `crm_guard_organization`-trigger. Valinnainen ensimmäinen yhteyshenkilö luodaan samassa transaktiossa.
  - `crm_update_organization(id, expected_updated_at, name, business_id, owner_id)`: samanaikaisuustunniste. Nimi ja Y-tunnus lukitaan, kun organisaatiolla on `crm_orders`-rivi tai hyväksytty `crm_offer_versions`-rivi. Trigger valvoo saman lukituksen myös suorissa päivityksissä.
  - `crm_create_contact(organization_id, name, email, phone, job_title, roles, is_key_person, op_key)`: sama validointi kuin `crm_update_contact`. Sähköpostin tuplat organisaation sisällä estetään. Affiliaatiorivi luodaan samassa transaktiossa.
  - `crm_create_sales_work` saa valinnaiset `p_organization_id`/`p_contact_id`: liitos tehdään samassa transaktiossa nykyisen `crm_link_lead_customer`-logiikan kautta, joten `crm_guard_lead_customer_link` pysyy ainoana liitospolkuna.
- Käyttöliittymä: uusi `CustomerActions.tsx` (painikerivi + dialogit), `OrganizationEditDialog.tsx` ja `ContactCreateDialog.tsx`. `AdminCustomersPage` ja `CustomerCard` käyttävät niitä. `SalesActions`-myyntityölomake saa valinnaisen esivalitun asiakkaan.
- Tarkistussäännöt `src/lib/customerRegister.ts`- ja `contactRegister.ts`-tiedostoihin (Y-tunnus, lukitut kentät, tunnusluvut), ja niille yksikkötestit.
- Varmistus: synteettinen, aina peruttava DO-lohko (anon kielletty, tupla-Y-tunnus, lukittu nimi tilauksen jälkeen, idempotenssi, sähköpostituplat) ja Playwright-tarkistus kirjautuneena työpöydällä ja puhelinleveydellä. Oikeaan dataan ei tehdä testikirjauksia.
- AGENTS.md-säännöt ja muistin päivitys (asiakasrekisterin lisäyspolut).

## Valinnaisia jatkoideoita

- Organisaatiotason tehtävät ilman myyntityötä (vaatisi tehtäville organisaatiolinkin).
- Tuplaorganisaatioiden yhdistäminen ja arkistointi.
- Henkilön useampi organisaatio (työpaikan vaihto) nykyisen affiliaatiorakenteen päälle.
