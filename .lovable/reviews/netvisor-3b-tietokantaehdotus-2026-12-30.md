# Vaihe 3b: ehdotus tietokantamuutoksesta (ei vielä tehty)

Tämä on ehdotus. Tietokantaan ei ole tehty mitään muutosta, ja oikeiden laskujen siirto on suljettu.

## Miksi muutos tarvitaan

Työtila kirjaa jokaisen Netvisoriin tehtävän siirron kolmeen kirjanpitoon: laskusiirrot, asiakaslinkit ja tuotelinkit. Tällä hetkellä jokainen niistä hyväksyy ainoastaan testiyhtiön kirjauksia. Ilman muutosta oikeaan yhtiöön siirrettyä laskua ei voisi kirjata työtilaan, eikä erää voitaisi merkitä laskutetuksi siirron perusteella.

## Nykytila (tarkistettu tietokannasta 30.12.2026)

- Kaikissa kolmessa kirjanpidossa ympäristöksi kelpaa vain testi.
- Kolme siirron aloittavaa toimintoa hylkää kaiken muun kuin testin.
- Kaikki kolme kirjanpitoa ovat tyhjiä (0 riviä), joten muutos ei koske yhtään olemassa olevaa tietoa.
- Viitenumerolaskuri on kohdassa 20003.

## Mitä ehdotan

1. **Kaksi sallittua kohdetta, tiukasti pareina.** Kirjaus hyväksytään vain, jos se on joko testi + testiyhtiö 4715299-2 tai tuotanto + Keuda Koulutuspalvelut Oy 2764396-2. Muita yhdistelmiä tietokanta ei ota vastaan, joten testikirjaus ei voi vahingossa näyttää oikealta eikä päinvastoin.
2. **Erillinen tietokantalukko tuotannolle, oletuksena kiinni.** Tuotantokirjauksen aloitus hylätään, kunnes lukko avataan. Lukkoa ei voi avata työtilasta eikä selaimesta; se avataan vasta vaiheessa 3d omalla, erikseen hyväksytettävällä muutoksella. Näin oikean laskun siirto vaatii kaksi erillistä avausta: tämän lukon ja ohjelmakoodin lukon.
3. **Kolme aloitustoimintoa** (lasku, asiakas, tuote) tarkistavat kohdan 1 parin ja kohdan 2 lukon. Muut tarkistukset säilyvät ennallaan: vain pääkäyttäjä, erä erääntynyt, ei käsin kirjattua laskunumeroa, ei henkilökohtaista muutosturvatapausta, projektinumero on olemassa.

## Mikä ei muutu

- Yksi erä voidaan siirtää vain kerran, ympäristöstä riippumatta.
- Siirron päättävät toiminnot, lukuoikeudet (vain henkilökunta lukee, kukaan ei kirjoita suoraan) ja kirjausketju.
- Ohjelmakoodi: laskujen lähetys osoittaa yhä vain testiyhtiöön ja on suljettu. Tämä muutos ei avaa mitään.
- Olemassa olevat tiedot: ei poistoja, ei muunnoksia.

## Huomioitavaa ennen vaihetta 3d (ei sisälly tähän muutokseen)

- **Viitenumerosarja.** Työtilan viitenumerot alkavat 20000:sta ja laskuri on yhteinen testille ja tuotannolle. Taloushallinnolta on varmistettava vaiheessa 3c, ettei sarja mene päällekkäin oikean yhtiön nykyisten laskujen viitteiden kanssa. Tarvittaessa aloituskohta vaihdetaan omalla hyväksynnällä.
- **Siirtokirjausten koe testiyhtiössä.** Koska erä siirtyy vain kerran ja onnistunut siirto merkitsee erän laskutetuksi, kokeessa on käytettävä erillistä koetilausta, ei oikeaa asiakaserää.
- **Tuotekoodin lukitus.** Tuotteen koodi lukittuu, kun tuotteella on mikä tahansa Netvisor-linkki, myös testiyhtiöön. Oikeita tuotteita ei siksi kannata linkittää testiyhtiöön.

## Peruutettavuus

Muutos voidaan perua palauttamalla aiemmat rajaukset niin kauan kuin tuotantokirjauksia ei ole. Kun ensimmäinen oikea siirto on kirjattu, rajausta ei enää kavenneta.

## Tekninen luonnos

```sql
-- 1. Tuotantolukko: yksi rivi, oletuksena kiinni, ei asiakaskirjoituksia.
CREATE TABLE public.crm_netvisor_release (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  production_open boolean NOT NULL DEFAULT false,
  changed_at timestamptz NOT NULL DEFAULT now(),
  note text
);
INSERT INTO public.crm_netvisor_release DEFAULT VALUES;
ALTER TABLE public.crm_netvisor_release ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_netvisor_release FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.crm_netvisor_release TO authenticated;
GRANT ALL ON public.crm_netvisor_release TO service_role;
CREATE POLICY "Staff reads Netvisor release" ON public.crm_netvisor_release FOR SELECT TO authenticated
  USING ((SELECT public.is_editor_or_admin((SELECT auth.uid()))));

-- 2. Sallittu kohde: ympäristö ja yhtiö pareina; tuotanto vain lukon ollessa auki.
CREATE FUNCTION public.crm_netvisor_target_ok(p_environment text, p_organisation text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN p_environment = 'test' THEN p_organisation = '4715299-2'
    WHEN p_environment = 'production' THEN p_organisation = '2764396-2'
      AND coalesce((SELECT production_open FROM public.crm_netvisor_release), false)
    ELSE false END
$$;
REVOKE ALL ON FUNCTION public.crm_netvisor_target_ok(text, text) FROM PUBLIC, anon, authenticated;

-- 3. Kolme taulua: sama parirajaus (taulut ovat tyhjiä).
ALTER TABLE public.crm_netvisor_transfers DROP CONSTRAINT crm_netvisor_transfers_environment_check,
  ADD CONSTRAINT crm_netvisor_transfers_environment_check CHECK (
    (environment = 'test' AND organisation_id = '4715299-2') OR (environment = 'production' AND organisation_id = '2764396-2'));
-- sama crm_netvisor_customers ja crm_netvisor_products

-- 4. crm_netvisor_begin, crm_netvisor_customer_begin, crm_netvisor_product_begin:
--    ehto  p_environment IS DISTINCT FROM 'test' OR coalesce(p_organisation,'') = ''
--    korvataan ehdolla  NOT public.crm_netvisor_target_ok(p_environment, p_organisation)
--    ja suljettu tuotanto palauttaa virheen NETVISOR_PRODUCTION_CLOSED. Muu runko säilyy.
```

Lopullinen muutos ajetaan vasta hyväksyntäsi jälkeen, ja sen jälkeen tarkistan tietokannasta, että testikirjaus hyväksytään, tuotantokirjaus hylätään lukon takia ja väärät parit hylätään.
