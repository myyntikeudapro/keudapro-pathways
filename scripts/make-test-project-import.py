"""Builds the invented Severa project file and enrichment file used to test the project import (phase B).
Every name starts with TESTI and every Severa number is made up; the customer numbers match the example units in db/seed.sql.
Never put real project rows here. Usage: python3 scripts/make-test-project-import.py OUT.xlsx ENRICH.csv"""
import csv, sys
from openpyxl import Workbook

HEAD = ['Projektinumero', 'Projektin nimi', 'Asiakas', 'Asiakasnumero', 'Projektipäällikkö', 'Deadline', 'Kehitys']
S, H = 'TESTI Satu Tuottaja', 'TESTI Heikki Myyjä'
ROWS = [
    ['990101', 'TESTI Hygieniakoulutus 2025', 'TESTI Kaupunki / työllisyys', '990002', S, '31.12.2025', '100 %'],
    ['990102', 'TESTI Ensiapukoulutus', 'TESTI Kaupunki / sivistys', '990003', H, '30.6.2030', '20 %'],
    ['990103', 'TESTI Muutosturva Sukunimi', 'TESTI Kaupunki / työllisyys', '990002', S, '1.3.2026', '60 %'],   # person-name proposal
    ['990104', 'TESTI Esihenkilövalmennus', 'TESTI Projektiasiakas Oy', '990001', H, '1.2.2027', '10 %'],        # customer already has workspace project
    ['990105', 'TESTI Työturvallisuuskoulutus', 'TESTI Projektiasiakas Oy', '990001', H, '1.5.2024', '100 %'],   # same customer, a different piece of work
    ['990106', 'TESTI Avoin koulutus kevät', 'TESTI Avoimet koulutukset', '2000', S, '15.5.2026', ''],           # open training card
    ['990107', 'TESTI Sisäinen kehitys', 'TESTI Oma yhtiö', '200001', H, '', ''],                                # internal card
    ['990108', 'TESTI Projektipohja', 'TESTI Projektipohjat', '20000', S, '', ''],                               # template card, never imported
    ['990109', 'TESTI Tuntematon asiakas', 'TESTI Puuttuva Oy', '990999', S, '1.1.2026', ''],                    # customer number not in the register
    ['990110', 'TESTI Nimellä ei yhdistetä', 'TESTI Kaupunki', '', S, '1.1.2026', ''],                           # name matches a customer, number missing
    ['990111', 'TESTI Kaksoisrivi A', 'TESTI Kaupunki / sivistys', '990003', H, '', ''],
    ['990111', 'TESTI Kaksoisrivi B', 'TESTI Kaupunki / sivistys', '990003', H, '', ''],                         # duplicate project number
    ['990112', 'TESTI Pitkä koulutusohjelma', 'TESTI Kaupunki / sivistys', '990003', H, '31.12.2031', '5 %'],
]
ENRICH = [['Projektinumero', 'Asiakasnumero', 'Tila', 'Alkupäivä', 'Päättymispäivä', 'Sopimusarvo', 'Laskutuksen tila'],
    ['990101', '990002', 'Päättynyt', '1.2.2025', '30.6.2025', '4 000,00', 'Laskutettu'],
    ['990102', '990003', 'Käynnissä', '', '', '', ''],            # status confirmed by hand in the test -> protected
    ['990777', '990002', 'Päättynyt', '', '', '', ''],            # unknown number
    ['990112', '990002', 'Päättynyt', '', '', '', ''],            # customer number changed
    ['990106', '', 'ehkä', '', '', '', '']]                       # unreadable value
wb = Workbook(); ws = wb.active; ws.append(HEAD)
for r in ROWS: ws.append(r)
wb.save(sys.argv[1])
with open(sys.argv[2], 'w', newline='', encoding='utf-8-sig') as f: csv.writer(f, delimiter=';').writerows(ENRICH)
print(len(ROWS), 'project rows,', len(ENRICH) - 1, 'enrichment rows')
