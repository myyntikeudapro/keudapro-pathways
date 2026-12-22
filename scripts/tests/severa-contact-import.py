"""Server checks for the Severa contact import, run only against an isolated draft database with invented TESTI data.
Usage: python3 scripts/tests/severa-contact-import.py  (needs SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY and psql env of the draft)."""
import hashlib, json, os, secrets, subprocess, sys, urllib.request, urllib.error

BASE = os.environ.get('DRAFT_BACKEND_URL', 'http://127.0.0.1:8001')
if '127.0.0.1' not in BASE and 'localhost' not in BASE: sys.exit('Refusing to run: not a local draft backend')
ANON, SERVICE = os.environ['SUPABASE_ANON_KEY'], os.environ['SUPABASE_SERVICE_ROLE_KEY']
ADMIN, EDITOR, TRAINER = '10000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003'
ORG_AJ = '12000000-0000-4000-8000-0000000000d2'  # TESTI AJ Aiempi asiakas Oy, Severa 990102
RUN = secrets.token_hex(3)
WATCHED = ['booking_requests', 'crm_offers', 'crm_offer_versions', 'crm_orders', 'prod_deliveries', 'crm_billing_installments', 'crm_notifications', 'crm_organizations', 'crm_org_units', 'crm_legacy_projects', 'crm_tasks']
passed = 0

def http(method, path, token=None, body=None, key=ANON):
    h = {'apikey': key, 'Content-Type': 'application/json'}
    if token: h['Authorization'] = f'Bearer {token}'
    req = urllib.request.Request(BASE + path, method=method, headers=h, data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req) as r: t = r.read().decode(); return r.status, json.loads(t) if t else None
    except urllib.error.HTTPError as e:
        t = e.read().decode()
        try: return e.code, json.loads(t)
        except ValueError: return e.code, t
def login(uid, email):
    pw = secrets.token_urlsafe(18)
    s, _ = http('PUT', f'/auth/v1/admin/users/{uid}', SERVICE, {'password': pw}, key=SERVICE); assert s == 200, s
    s, d = http('POST', '/auth/v1/token?grant_type=password', None, {'email': email, 'password': pw}); assert s == 200, s
    return d['access_token']
def rpc(fn, token, args): return http('POST', f'/rest/v1/rpc/{fn}', token, args)
def psql(q): return subprocess.run(['psql', '-v', 'ON_ERROR_STOP=1', '-Atc', q], capture_output=True, text=True)
def sql(q):
    r = psql(q)
    if r.returncode: sys.exit(r.stderr)
    return r.stdout.strip()
def snapshot(): return {t: sql(f"select count(*) || ':' || coalesce(md5(string_agg(md5(x::text), '' order by x::text)), '') from public.{t} x") for t in WATCHED}
def seq(): return sql("select last_value || ':' || is_called from public.crm_project_number_seq")
def ok(cond, label):
    global passed
    if not cond: sys.exit(f'FAILED: {label}')
    passed += 1; print(f'ok {passed}: {label}')
def err(resp, code): return resp[0] >= 400 and code in json.dumps(resp[1], ensure_ascii=False)
def file_hash(tag): return hashlib.sha256(f'{RUN}-{tag}'.encode()).hexdigest()
def mail(tag): return f'{tag}-{RUN}@testi.example'
def raw(first, last, email, cno, **k): return {'first_name': f'TESTI {first}', 'last_name': f'{last} {RUN}', 'email': email, 'customer_no': cno, 'customer_name': 'TESTI', 'phones_all': '', 'mobile': '', 'phone': '', 'business_id': '', 'open_projects': 'TESTI projekti', 'updated': '1.12.2026', **k}
def outcome(res, row): return next(x for x in res[1]['results'] if x['row_no'] == row)
def one(q): return sql(q)

before, seq_before = snapshot(), seq()
admin, editor, trainer = login(ADMIN, 'admin-testi@example.com'), login(EDITOR, 'heikki-testi@example.com'), login(TRAINER, 'kouluttaja-testi@example.com')

# fixture: an existing contact without a phone, created through the normal staff command
s, fx = rpc('crm_create_contact', editor, {'p_organization_id': ORG_AJ, 'p': {'name': f'TESTI Täydennys {RUN}', 'email': mail('tayd')}, 'p_op_key': f'contact-fixture-{RUN}'})
ok(s == 200 and fx.get('contact_id'), 'staff creates a contact through the normal command')
FIX = fx['contact_id']

R = [raw('Aino', 'Uusi', mail('aino'), '990001'),                       # 2 new
     raw('Aino', 'Uusi', mail('aino').upper(), '990002'),               # 3 same person, another customer
     raw('Aino', 'Uusi', mail('aino'), '990003'),                       # 4 same person, same customer, another unit
     raw('Eino', 'Puhelin', '', '990001', mobile='040 000 0001'),        # 5 no email
     raw('Olli', 'Vieras', mail('olli'), '777777'),                     # 6 customer missing
     raw('Aino', 'Toinen Nimi', mail('aino'), '990107'),                # 7 same email, different name
     raw('Täydennys', '', mail('tayd'), '990102', mobile='040 000 0002'),  # 8 fill empty phone (name fixed below)
     raw('Yrjö', 'Ytunnus', mail('yrjo'), '990001', business_id='1111111-1'),  # 9 business ID mismatch
     raw('Aino', 'Uusi', mail('aino-toinen'), '990001'),                # 10 same name, other email, same customer
     raw('Vika', 'Osoite', 'vika(at)testi', '990001'),                  # 11 invalid email
     raw('Tupla', 'Rivi', mail('tupla'), '990001', phones_all='050 1; 09 2')]  # 12 new, phone from "all numbers"
R[6]['first_name'], R[6]['last_name'] = 'TESTI Täydennys', RUN
rows = [{'row_no': i + 2, 'raw': r, 'proposal': {'kind': 'contacts'}} for i, r in enumerate(R)]
stage = {'p_file_name': f'TESTI-yhteyshenkilot-{RUN}.xlsx', 'p_file_hash': file_hash('a'), 'p_rows': rows}

ok(err(http('POST', '/rest/v1/rpc/crm_contact_import_stage', None, stage), '42501') or http('POST', '/rest/v1/rpc/crm_contact_import_stage', None, stage)[0] in (401, 403), 'signed-out caller cannot start an import')
ok(err(rpc('crm_contact_import_stage', trainer, stage), 'Ei käyttöoikeutta'), 'trainer cannot start an import')
ok(err(rpc('crm_contact_import_stage', editor, stage), 'Ei käyttöoikeutta'), 'editor cannot start an import')
s, d = rpc('crm_contact_import_stage', admin, stage)
ok(s == 200 and d['reused'] is False, 'admin starts the import batch')
B = d['batch_id']
s, d2 = rpc('crm_contact_import_stage', admin, stage)
ok(s == 200 and d2['reused'] is True and d2['batch_id'] == B, 'the same file returns the same batch')
ok(err(rpc('crm_project_import_stage', admin, {**stage, 'p_batch_kind': 'projects', 'p_rows': [{'row_no': 2, 'raw': {'project_no': 'X'}}]}), 'IMPORT_FILE_KIND_MISMATCH'), 'a contact file cannot be reused as a project file')
ok(err(rpc('crm_contact_import_apply', editor, {'p_batch_id': B, 'p_decisions': [{'row_no': 2, 'decision': 'hyvaksy'}]}), 'Ei käyttöoikeutta'), 'editor cannot apply import decisions')
ok(err(rpc('crm_contact_import_apply', trainer, {'p_batch_id': B, 'p_decisions': [{'row_no': 2, 'decision': 'hyvaksy'}]}), 'Ei käyttöoikeutta'), 'trainer cannot apply import decisions')
ok(err(rpc('crm_import_apply', admin, {'p_batch_id': B, 'p_decisions': [{'row_no': 2, 'decision': 'hyvaksy'}]}), 'IMPORT') or rpc('crm_import_apply', admin, {'p_batch_id': B, 'p_decisions': [{'row_no': 2, 'decision': 'ohita'}]})[0] >= 400, 'the customer import refuses a contact batch')

res = rpc('crm_contact_import_apply', admin, {'p_batch_id': B, 'p_decisions': [{'row_no': n, 'decision': 'hyvaksy'} for n in range(2, 13)]})
ok(res[0] == 200, 'admin applies the batch')
o = {n: outcome(res, n) for n in range(2, 13)}
ok(o[2]['outcome'] == 'luotu_yhteyshenkilo', 'a new person is created under the customer of the Severa customer number')
ok(o[3]['outcome'] == 'liitetty_yhteyshenkilo' and o[3]['contact_id'] == o[2]['contact_id'], 'the same email on another customer links the same person')
ok(o[4]['outcome'] == 'liitetty_yhteyshenkilo' and o[4]['contact_id'] == o[2]['contact_id'], 'the same person on another unit of one customer is stored once')
ok(one(f"select count(*) from crm_contacts where lower(email)='{mail('aino')}'") == '1', 'one contact row for one email')
ok(one(f"select count(*) from crm_contact_affiliations where contact_id='{o[2]['contact_id']}'") == '2', 'one affiliation per customer (2 customers)')
ok(one(f"select count(*) || ':' || count(*) filter (where source_system='Severa' and import_batch_id='{B}' and created_by='{ADMIN}') from crm_contact_units where contact_id='{o[2]['contact_id']}'") == '3:3', 'every unit is recorded with source, batch and author')
ok(o[5]['outcome'] == 'luotu_yhteyshenkilo' and one(f"select email is null and phone='040 000 0001' from crm_contacts where id='{o[5]['contact_id']}'") == 't', 'a person without an email is imported with the mobile number')
ok(o[6]['outcome'] == 'virhe' and 'IMPORT_CONTACT_CUSTOMER_MISSING' in o[6]['error'], 'an unknown Severa customer number stops the row; no match by name')
ok(o[7]['outcome'] == 'virhe' and 'IMPORT_CONTACT_NAME_CONFLICT' in o[7]['error'], 'the same email under another name is not merged silently')
ok(o[8]['outcome'] == 'taydennetty' and o[8]['contact_id'] == FIX and one(f"select phone from crm_contacts where id='{FIX}'") == '040 000 0002', 'an empty phone is filled from Severa')
ok(o[9]['outcome'] == 'virhe' and 'IMPORT_CONTACT_BUSINESS_ID_MISMATCH' in o[9]['error'], 'a business ID that differs from the customer stops the row')
ok(o[10]['outcome'] == 'virhe' and 'IMPORT_CONTACT_NAME_EXISTS' in o[10]['error'], 'a same-named person on the customer is not created without a decision')
ok(o[11]['outcome'] == 'virhe' and 'IMPORT_CONTACT_EMAIL_INVALID' in o[11]['error'], 'an invalid email is refused')
ok(o[12]['outcome'] == 'luotu_yhteyshenkilo' and one(f"select phone from crm_contacts where id='{o[12]['contact_id']}'") == '050 1', 'the first of all numbers is used when no mobile or phone exists')

res = rpc('crm_contact_import_apply', admin, {'p_batch_id': B, 'p_decisions': [
    {'row_no': 7, 'decision': 'muuta', 'same_person': True}, {'row_no': 9, 'decision': 'muuta', 'confirm_customer': True},
    {'row_no': 10, 'decision': 'muuta', 'distinct': True}, {'row_no': 11, 'decision': 'muuta', 'email': ''}, {'row_no': 6, 'decision': 'ohita'}]})
ok(res[0] == 200, 'admin applies the row decisions')
ok(outcome(res, 7)['outcome'] == 'liitetty_yhteyshenkilo' and outcome(res, 7)['contact_id'] == o[2]['contact_id'] and 'Severassa nimellä' in one(f"select conflict from crm_contact_units where contact_id='{o[2]['contact_id']}' and source_customer_no='990107'"), 'a confirmed same person is linked and the name difference is recorded')
ok(one(f"select name from crm_contacts where id='{o[2]['contact_id']}'") == f'TESTI Aino Uusi {RUN}', 'the stored name is not replaced')
ok(outcome(res, 9)['outcome'] == 'luotu_yhteyshenkilo' and 'Y-tunnus' in one(f"select conflict from crm_contact_units where contact_id='{outcome(res, 9)['contact_id']}'"), 'a confirmed customer is linked and the business ID difference is recorded')
ok(outcome(res, 10)['outcome'] == 'luotu_yhteyshenkilo' and outcome(res, 10)['contact_id'] != o[2]['contact_id'], 'a same-named person is created separately only by decision')
ok(outcome(res, 11)['outcome'] == 'luotu_yhteyshenkilo' and one(f"select email is null from crm_contacts where id='{outcome(res, 11)['contact_id']}'") == 't', 'a row with a bad address can be imported without an email')
ok(outcome(res, 6)['outcome'] == 'ohitettu', 'a row can be skipped')

n_contacts, n_units = one('select count(*) from crm_contacts'), one('select count(*) from crm_contact_units')
res = rpc('crm_contact_import_apply', admin, {'p_batch_id': B, 'p_decisions': [{'row_no': n, 'decision': 'hyvaksy'} for n in (2, 3, 4, 5, 8, 12)]})
ok(res[0] == 200 and all(x['outcome'] == 'jo_tuotu' for x in res[1]['results']), 'repeating the decisions reports every row as already imported')
# a second file with the same people: nothing is created twice and a stored phone is never replaced
rows2 = [{'row_no': 2, 'raw': raw('Aino', 'Uusi', mail('aino'), '990001'), 'proposal': {}}, {'row_no': 3, 'raw': {**R[6], 'mobile': '040 888 8888'}, 'proposal': {}}]
s, d = rpc('crm_contact_import_stage', admin, {'p_file_name': f'TESTI-yhteyshenkilot-{RUN}-b.xlsx', 'p_file_hash': file_hash('b'), 'p_rows': rows2})
res = rpc('crm_contact_import_apply', admin, {'p_batch_id': d['batch_id'], 'p_decisions': [{'row_no': 2, 'decision': 'hyvaksy'}, {'row_no': 3, 'decision': 'hyvaksy'}]})
ok(res[0] == 200 and [x['outcome'] for x in res[1]['results']] == ['jo_tuotu', 'jo_tuotu'], 'another file with the same people creates nothing')
ok(one('select count(*) from crm_contacts') == n_contacts and one('select count(*) from crm_contact_units') == n_units, 'no duplicate contacts or unit links')
ok(one(f"select phone from crm_contacts where id='{FIX}'") == '040 000 0002', 'an existing phone is never replaced')

# access
ok(http('POST', '/rest/v1/crm_contact_units', admin, {'contact_id': FIX, 'organization_id': ORG_AJ, 'unit_id': one("select id from crm_org_units where source_customer_no='990001'")})[0] in (401, 403), 'no direct write to unit links, even for an admin')
ok(len(http('GET', f"/rest/v1/crm_contact_units?contact_id=eq.{o[2]['contact_id']}", editor)[1]) == 4, 'staff read unit links')
ok(http('GET', f"/rest/v1/crm_contact_units?contact_id=eq.{o[2]['contact_id']}", trainer)[1] == [], 'a trainer reads no unit links')
ok(http('GET', f'/rest/v1/crm_import_rows?batch_id=eq.{B}', editor)[1] == [], 'import rows are visible to admins only')

# a contact without an email: allowed in the register, refused on offers and orders
s, ne = rpc('crm_create_contact', editor, {'p_organization_id': ORG_AJ, 'p': {'name': f'TESTI Sähköpostiton {RUN}', 'email': '', 'phone': '040 000 0003'}, 'p_op_key': f'contact-noemail-{RUN}'})
ok(s == 200 and one(f"select email is null from crm_contacts where id='{ne['contact_id']}'") == 't', 'staff can add a contact with a name and phone only')
ok(err(rpc('crm_create_contact', editor, {'p_organization_id': ORG_AJ, 'p': {'name': 'TESTI Kaksoiskappale', 'email': mail('tayd').upper()}, 'p_op_key': f'contact-dup-{RUN}'}), 'CONTACT_EXISTS'), 'the same email stays unique within a customer')
ok(err(rpc('crm_create_contact', editor, {'p_organization_id': ORG_AJ, 'p': {'name': 'TESTI Huono', 'email': 'ei-osoite'}, 'p_op_key': f'contact-bad-{RUN}'}), 'CONTACT_EMAIL_REQUIRED'), 'a given email must still be valid')
r = psql(f"begin; insert into crm_offer_versions(offer_id,version_no,organization_id,contact_id,service_key,vat_rate,vat_basis,starts_on,payment_terms,terms) select id,9999,'{ORG_AJ}','{ne['contact_id']}','muu',25.5,'standard',current_date,'14 pv netto','TESTI' from crm_offers limit 1; rollback;")
ok(r.returncode != 0 and 'CONTACT_EMAIL_REQUIRED' in r.stderr, 'a contact without an email is refused on an offer version')
ok(one("select count(*) from pg_trigger t join pg_proc p on p.oid=t.tgfoid where p.proname='crm_contact_email_required' and t.tgrelid in ('public.crm_orders'::regclass,'public.crm_offer_versions'::regclass) and t.tgenabled='O' and (t.tgtype & 2) = 2") == '2', 'the same email rule guards orders and offer versions before every write')
oc = one("select c.id || '|' || c.updated_at || '|' || c.name from crm_contacts c join crm_orders o on o.contact_id=c.id limit 1").split('|')
ok(rpc('crm_update_contact', editor, {'p_contact_id': oc[0], 'p_expected_updated_at': oc[1], 'p': {'name': oc[2], 'email': ''}})[0] >= 400, "an order contact's email cannot be removed")
s, up = rpc('crm_update_contact', editor, {'p_contact_id': ne['contact_id'], 'p_expected_updated_at': one(f"select updated_at from crm_contacts where id='{ne['contact_id']}'"), 'p': {'name': f'TESTI Sähköpostiton {RUN}', 'email': mail('lisatty'), 'phone': '040 000 0003'}})
ok(s == 200 and one(f"select email from crm_contacts where id='{ne['contact_id']}'") == mail('lisatty'), 'the email can be added later on the person card')

ok(snapshot() == before, 'sales work, offers, orders, deliveries, billing, notifications, customers, units, Severa history and tasks are unchanged')
ok(seq() == seq_before, 'the project number sequence did not move')
# remove what this run created (service role, draft only)
def rm(path): return http('DELETE', '/rest/v1/' + path, SERVICE, key=SERVICE)[0]
ids = [x for x in sql(f"select id from crm_contacts where name like 'TESTI %{RUN}'").split('\n') if x]
batches = [x for x in sql(f"select id from crm_import_batches where file_name like 'TESTI-yhteyshenkilot-{RUN}%'").split('\n') if x]
for b in batches: rm(f'crm_import_rows?batch_id=eq.{b}')
part = ','.join(ids)
for t, c in (('crm_contact_units', 'contact_id'), ('crm_contact_affiliations', 'contact_id'), ('crm_contacts', 'id')): rm(f'{t}?{c}=in.({part})')
for b in batches: rm(f'crm_import_batches?id=eq.{b}')
ok(sql(f"select count(*) from crm_contacts where name like 'TESTI %{RUN}'") == '0', 'the invented rows of this run were removed')
print(f'All {passed} server checks passed.')
