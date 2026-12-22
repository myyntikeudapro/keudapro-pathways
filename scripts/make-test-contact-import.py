"""Builds the invented Severa contact list used to test the contact import.
Every person and customer name starts with TESTI, every address ends in @testi.example and every number is made up;
the customer numbers match the example units in db/seed.sql. Never put real people here. Usage: python3 scripts/make-test-contact-import.py OUT.xlsx"""
import sys
from openpyxl import Workbook

HEAD = ['Etunimi', 'Sukunimi', 'Sähköposti', 'Kaikki puhelinnumerot', 'Asiakkaan nimi', 'Osoite', 'Postinumero', 'Kaupunki', 'Maa', 'Asiakasnumero', 'Asiakkaan tila', 'Asiakkaan toimiala', 'Matkapuhelin', 'Y-tunnus', 'Avoimet projektit', 'Viimeisin päivitys', 'Puhelin']
def row(first, last, email, no, customer, bid='', mobile='', phone='', allp=''):
    return [first, last, email, allp, customer, 'Testikatu 1', '00100', 'Testilä', 'Finland', no, 'Aktiivinen', '', mobile, bid, 'TESTI projekti', '1.12.2026 10:00', phone]
P, KT, KS, AJ, SH = 'TESTI Projektiasiakas Oy', 'TESTI Kaupunki / työllisyys', 'TESTI Kaupunki / sivistys', 'TESTI AJ Aiempi asiakas Oy', 'TESTI AJ Severa-historia Oy'
ROWS = [
    row('TESTI Aino', 'Uusi', 'aino.uusi@testi.example', '990001', P, '9900011-4', '040 000 0101'),            # 2 new
    row('TESTI Kaisa', 'Kaupunki', 'kaisa.kaupunki@testi.example', '990002', KT, '9900012-2', '040 000 0102'),  # 3 new
    row('TESTI Kaisa', 'Kaupunki', 'kaisa.kaupunki@testi.example', '990003', KS, '9900012-2'),                  # 4 same person, another unit
    row('TESTI Moni', 'Asiakas', 'moni.asiakas@testi.example', '990001', P, '9900011-4'),                       # 5 new, also on another customer
    row('TESTI Moni', 'Asiakas', 'moni.asiakas@testi.example', '990107', SH, '9900108-8'),                      # 6 same person, another customer
    row('TESTI Eino', 'Puhelin', '', '990107', SH, '9900108-8', '040 000 0103'),                                # 7 no email
    row('TESTI Aapo', 'Aiempi', 'aapo.aiempi@example.com', '990102', AJ, '9900102-9', '040 000 0104'),          # 8 already in the workspace, empty phone is filled
    row('TESTI Vika', 'Osoite', 'vika.osoite(at)testi', '990001', P, '9900011-4'),                              # 9 invalid email
    row('TESTI Yksi', 'Nimi', 'yhteinen@testi.example', '990002', KT, '9900012-2'),                             # 10 same email ...
    row('TESTI Toinen', 'Nimi', 'yhteinen@testi.example', '990003', KS, '9900012-2'),                           # 11 ... under another name
    row('TESTI Sama', 'Nimi', 'sama.nimi1@testi.example', '990001', P, '9900011-4'),                            # 12 same name ...
    row('TESTI Sama', 'Nimi', 'sama.nimi2@testi.example', '990001', P, '9900011-4'),                            # 13 ... on one customer, other email
    row('TESTI Yrjö', 'Ytunnus', 'yrjo.ytunnus@testi.example', '990001', P, '1111111-1'),                       # 14 business ID differs
    row('TESTI Olli', 'Vieras', 'olli.vieras@testi.example', '990999', 'TESTI Puuttuva Oy', '9900999-9'),       # 15 customer card not imported
    row('TESTI Nimi', 'Eiriitä', 'nimi.eiriita@testi.example', '', 'TESTI Kaupunki', '9900012-2'),              # 16 name matches a customer, number missing
    row('TESTI Lanka', 'Puhelin', 'lanka.puhelin@testi.example', '990003', KS, '9900012-2', '', '', '09 000 0105; 050 000 0106'),  # 17 phone from all numbers
]
wb = Workbook(); ws = wb.active; ws.title = 'Yhteystietoluettelo'; ws.append(HEAD)
for r in ROWS: ws.append(r)
wb.save(sys.argv[1]); print(f'{len(ROWS)} invented rows -> {sys.argv[1]}')
