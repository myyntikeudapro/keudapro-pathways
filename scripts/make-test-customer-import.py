"""Builds the invented Severa customer export used to test the customer import (phase B).
Every name starts with TESTI- (except the two internal card names the import must recognise) and every business ID is made up
with a valid check digit only. Never put real customer rows in this file. Usage: python3 scripts/make-test-customer-import.py OUT.xlsx [OUT.csv]"""
import sys, csv
from openpyxl import Workbook

def bid(n):
    """Invented business ID 99xxxxx-c with a valid check digit; numbers whose check digit does not exist are skipped."""
    out, i = [], 0
    while len(out) < n:
        i += 1; d = '99%05d' % i; r = sum(int(a) * b for a, b in zip(d, [7, 9, 10, 5, 8, 4, 2])) % 11
        if r != 1: out.append(d + '-' + str(0 if r == 0 else 11 - r))
    return out

B = bid(30)
H, S, X, T = 'TESTI Heikki Myyjä', 'TESTI Satu Tuottaja', 'TESTI Heidi Poissa', 'TESTI Teemu Lähtenyt'
HEAD = ['Asiakkaan nimi', 'Asiakasnumero', 'Osoite', 'Postinumero', 'Kotipaikka', 'Y-tunnus', 'Asiakasvastaava', 'Avoimet projektit']
rows = []
def add(name, no, b, owner, street='Koekatu 1', pc='00100', city='HELSINKI', proj=None): rows.append([name, no, street, pc, city, b, owner, proj])
# 12 straightforward single-card customers
for i in range(12): add(f'TESTI-Yritys {i + 1:02d} Oy', 9001 + i, B[i], H if i % 3 else S, f'Koekatu {i + 1}', f'00{100 + i * 10}', 'HELSINKI', '1 projekti' if i == 4 else None)
# invisible characters and doubled spaces in a name
add('\u200b\u200bTESTI-Näkymätön  merkki Oy ', 9020, B[12], H)
# one city with five cards and different owners
for j, (unit, owner) in enumerate([('TESTI-Kaupunki', S), ('TESTI-Kaupunki / elinvoimapalvelut', S), ('TESTI-Kaupunki / sivistyspalvelut', H), ('TESTI-Kaupunki (työllisyysalue)', S), ('TESTI-Kaupunki / tekninen toimi', X)]): add(unit, 9030 + j, B[13], owner, 'PL 123', '04200', 'KERAVA')
# two cards with the same owner
add('TESTI-Konserni Oy', 9040, B[14], H); add('TESTI-Konserni Oy, Vantaan yksikkö', 9041, B[14], H, 'Tehdaskuja 2', '01300', 'VANTAA')
# cards for a customer that already exists in the draft's example data (TESTI Hoiva Oy, 0000001-9)
add('TESTI Hoiva Oy', 9050, '0000001-9', H); add('TESTI Hoiva Oy / Kotihoito', 9051, '0000001-9', S)
# business IDs to check: en dash, FI prefix without dash, too short, wrong check digit, missing
add('TESTI-Ajatusviiva Oy', 9060, B[15].replace('-', '–'), H)
add('TESTI-Maatunnus Oy', 9061, 'FI' + B[16].replace('-', ''), S)
add('TESTI-Lyhyt Oy', 9062, '0933845', H)
add('TESTI-Väärä tarkiste Oy', 9063, B[17][:-1] + str((int(B[17][-1]) + 1) % 10), H)
add('TESTI-Ei tunnusta Oy', 9064, None, S)
# possible duplicates: same name with two business IDs, same Severa number twice
add('TESTI-Kaksonen Oy', 9070, B[18], H); add('TESTI-Kaksonen Oy', 9071, B[19], H)
add('TESTI-Sama numero A Oy', 9080, B[20], H); add('TESTI-Sama numero B Oy', 9080, B[21], H)
# internal cards
add('Keuda koulutuspalvelut – Avoimet koulutukset', 9090, B[22], S); add('Keuda projektipohjat', 9091, B[22], S)
# owners without a workspace user
add('TESTI-Vastaavaton 1 Oy', 9100, B[23], X); add('TESTI-Vastaavaton 2 Oy', 9101, B[24], T)
# missing customer number
add('TESTI-Numeroton Oy', None, B[25], H)

wb = Workbook(); ws = wb.active; ws.title = 'Asiakkaat_TESTI'; ws.append(HEAD)
for r in rows: ws.append(r)
wb.save(sys.argv[1])
if len(sys.argv) > 2:
    with open(sys.argv[2], 'w', newline='', encoding='utf-8-sig') as f:
        w = csv.writer(f, delimiter=';'); w.writerow(HEAD); w.writerows([['' if c is None else c for c in r] for r in rows])
print(len(rows), 'rows')
