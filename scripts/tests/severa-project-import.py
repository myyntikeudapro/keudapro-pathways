"""Server checks for the Severa project import, run only against an isolated draft database with invented TESTI data.
Usage: python3 scripts/tests/severa-project-import.py  (needs SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY and psql env of the draft)."""
import hashlib, json, os, secrets, subprocess, sys, urllib.request, urllib.error

BASE = os.environ.get('DRAFT_BACKEND_URL', 'http://127.0.0.1:8001')
if '127.0.0.1' not in BASE and 'localhost' not in BASE: sys.exit('Refusing to run: not a local draft backend')
ANON, SERVICE = os.environ['SUPABASE_ANON_KEY'], os.environ['SUPABASE_SERVICE_ROLE_KEY']
ADMIN, EDITOR, TRAINER = '10000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003'
LEAD_C1, ORG_C1, ORG_C2 = '14000000-0000-4000-8000-0000000000c1', '12000000-0000-4000-8000-0000000000c1', '12000000-0000-4000-8000-0000000000c2'
RUN = secrets.token_hex(3)  # project numbers unique per run, so the script can be repeated
WATCHED = ['booking_requests', 'crm_offers', 'crm_orders', 'prod_deliveries', 'crm_billing_installments', 'crm_notifications', 'crm_organizations', 'crm_org_units']
passed = 0

def http(method, path, token=None, body=None, key=ANON, prefer=None):
    h = {'apikey': key, 'Content-Type': 'application/json'}
    if token: h['Authorization'] = f'Bearer {token}'
    if prefer: h['Prefer'] = prefer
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
def sql(q): return subprocess.run(['psql', '-Atc', q], capture_output=True, text=True, check=True).stdout.strip()
def snapshot(): return {t: sql(f"select count(*) || ':' || coalesce(md5(string_agg(md5(x::text), '' order by x::text)), '') from public.{t} x") for t in WATCHED}
def seq(): return sql("select last_value || ':' || is_called from public.crm_project_number_seq")
def ok(cond, label):
    global passed
    if not cond: sys.exit(f'FAILED: {label}')
    passed += 1; print(f'ok {passed}: {label}')
def err(resp, code): return resp[0] >= 400 and code in json.dumps(resp[1], ensure_ascii=False)
def file_hash(tag): return hashlib.sha256(f'{RUN}-{tag}'.encode()).hexdigest()
def raw(no, name, cno, **k): return {'project_no': f'T{RUN}-{no}', 'name': name, 'customer_name': 'TESTI', 'customer_no': cno, 'project_manager': 'TESTI Satu Tuottaja', 'deadline': '31.12.2030', 'development': '80 %', **k}
def count(): return int(sql(f"select count(*) from public.crm_legacy_projects where source_project_no like 'T{RUN}-%'"))

before, seq_before = snapshot(), seq()
admin, editor, trainer = login(ADMIN, 'admin-testi@example.com'), login(EDITOR, 'heikki-testi@example.com'), login(TRAINER, 'kouluttaja-testi@example.com')
rows = [{'row_no': i + 2, 'raw': r, 'proposal': {'kind': 'projects'}} for i, r in enumerate([
    raw(1, 'TESTI Hygieniakoulutus', '990002'), raw(2, 'TESTI Esihenkilövalmennus', '990001'), raw(3, 'TESTI Avoin koulutus', '2000'),
    raw(4, 'TESTI Sisäinen kehitys', '200001'), raw(5, 'TESTI Projektipohja', '20000'), raw(6, 'TESTI Tuntematon asiakas', '990999'), raw(7, 'TESTI Väärä liitos', '990002')])]
stage = lambda tok, tag, kind, rs: rpc('crm_project_import_stage', tok, {'p_file_name': f'TESTI-{tag}.csv', 'p_file_hash': file_hash(tag), 'p_batch_kind': kind, 'p_rows': rs})

# Roles: only an admin imports; trainers and signed-out visitors see nothing.
ok(http('GET', '/rest/v1/crm_legacy_projects?select=id')[0] in (401, 403) or http('GET', '/rest/v1/crm_legacy_projects?select=id')[1] == [], 'signed-out visitor cannot read Severa projects')
ok(stage(None, 'a', 'projects', rows)[0] >= 400, 'signed-out visitor cannot stage an import')
ok(err(stage(trainer, 'a', 'projects', rows), 'Ei käyttöoikeutta'), 'trainer cannot stage an import')
ok(err(stage(editor, 'a', 'projects', rows), 'Ei käyttöoikeutta'), 'sales user cannot stage an import (admin only)')
s, d = stage(admin, 'a', 'projects', rows); ok(s == 200 and d['reused'] is False, 'admin stages the project file'); batch = d['batch_id']
ok(err(rpc('crm_project_import_apply', editor, {'p_batch_id': batch, 'p_decisions': [{'row_no': 2, 'decision': 'hyvaksy', 'path': 'history'}]}), 'Ei käyttöoikeutta'), 'sales user cannot apply import decisions')
decisions = [{'row_no': 2, 'decision': 'hyvaksy', 'path': 'history', 'contains_person_name': False}, {'row_no': 3, 'decision': 'muuta', 'path': 'active_or_future', 'lead_id': LEAD_C1},
    {'row_no': 4, 'decision': 'hyvaksy', 'path': 'open_training'}, {'row_no': 5, 'decision': 'hyvaksy', 'path': 'internal'}, {'row_no': 6, 'decision': 'ei_tuoda'},
    {'row_no': 7, 'decision': 'hyvaksy', 'path': 'history'}, {'row_no': 8, 'decision': 'hyvaksy', 'path': 'history', 'lead_id': LEAD_C1}]
s, d = rpc('crm_project_import_apply', admin, {'p_batch_id': batch, 'p_decisions': decisions}); out = {r['row_no']: r for r in d['results']} if s == 200 else {}
ok(s == 200 and d['created_projects'] == 4 and [out[i]['outcome'] for i in range(2, 9)] == ['luotu_projekti'] * 4 + ['ei_tuoda', 'virhe', 'virhe'], 'batch: four projects, template recorded as not imported, two rows stopped')
ok('IMPORT_PROJECT_CUSTOMER_MISSING' in out[7]['error'] and 'LEGACY_LEAD_MISMATCH' in out[8]['error'], 'unknown Severa customer number and a lead of another customer are refused')
ok(count() == 4, 'no project row for the template or the stopped rows')
p = json.loads(sql(f"select json_agg(json_build_object('no', source_project_no, 'org', organization_id, 'unit', unit_id, 'path', path, 'status', status, 'lead', lead_id, 'raw', source_raw, 'by', created_by, 'batch', import_batch_id) order by source_project_no) from public.crm_legacy_projects where source_project_no like 'T{RUN}-%'"))
ok(p[0]['org'] == ORG_C2 and p[1]['org'] == ORG_C1 and p[1]['lead'] == LEAD_C1 and p[2]['unit'] is None and p[3]['org'] is None, 'customer comes from the unit Severa number; open and internal rows have no customer')
ok(all(x['status'] is None and x['raw']['deadline'] == '31.12.2030' and x['raw']['kehitys'] == '80 %' and x['by'] == ADMIN and x['batch'] == batch for x in p), 'status stays unconfirmed; Deadline and Kehitys only as source text; actor and batch recorded')

# Replay safety.
s, d = rpc('crm_project_import_apply', admin, {'p_batch_id': batch, 'p_decisions': decisions[:4]})
ok(s == 200 and d['created_projects'] == 0 and all(r['outcome'] == 'jo_tuotu' for r in d['results']) and count() == 4, 'repeating the same decisions creates nothing')
s, d = stage(admin, 'a', 'projects', rows); ok(s == 200 and d['reused'] is True and d['batch_id'] == batch, 'the same file returns the same batch')
ok(err(stage(admin, 'a', 'project_enrichment', rows), 'IMPORT_FILE_KIND_MISMATCH'), 'the same file cannot serve a second kind')
s, d = stage(admin, 'b', 'projects', rows[:1]); s, d = rpc('crm_project_import_apply', admin, {'p_batch_id': d['batch_id'], 'p_decisions': [decisions[0]]})
ok(s == 200 and d['results'][0]['outcome'] == 'jo_tuotu' and count() == 4, 'the same Severa number in another file is not imported twice')
units = sql('select count(*) from public.crm_org_units')
s, d = rpc('crm_import_apply', admin, {'p_batch_id': batch, 'p_decisions': [{'row_no': 7, 'decision': 'hyvaksy', 'unit_name': 'TESTI', 'business_id': '9900012-2'}]})
ok((s >= 400 or d['results'][0]['outcome'] == 'virhe') and sql('select count(*) from public.crm_org_units') == units, 'the customer import cannot be run on a project batch')

# Locked source number and no direct writes.
pid = sql(f"select id from public.crm_legacy_projects where source_project_no = 'T{RUN}-1'")
ok(http('PATCH', f'/rest/v1/crm_legacy_projects?id=eq.{pid}', admin, {'name': 'x'})[0] >= 400 and http('POST', '/rest/v1/crm_legacy_projects', admin, {'source_project_no': f'T{RUN}-99', 'name': 'x', 'path': 'internal'})[0] >= 400 and http('DELETE', f'/rest/v1/crm_legacy_projects?id=eq.{pid}', admin)[0] >= 400, 'admin has no direct insert, update or delete')
ok(err(http('PATCH', f'/rest/v1/crm_legacy_projects?id=eq.{pid}', SERVICE, {'source_project_no': f'T{RUN}-77'}, key=SERVICE), 'LEGACY_PROJECT_SOURCE_LOCKED'), 'guard trigger locks the Severa project number even for the service role')
ok(err(http('PATCH', f'/rest/v1/crm_legacy_projects?id=eq.{pid}', SERVICE, {'import_batch_id': None}, key=SERVICE), 'LEGACY_PROJECT_SOURCE_LOCKED'), 'guard trigger locks the import batch')
ok(err(http('POST', '/rest/v1/crm_legacy_projects', SERVICE, {'source_project_no': f'T{RUN}-1', 'name': 'x', 'path': 'internal'}, key=SERVICE), '23505'), 'a Severa project number is unique')
ok(err(http('POST', '/rest/v1/crm_legacy_projects', SERVICE, {'source_project_no': f'T{RUN}-98', 'name': 'x', 'path': 'history'}, key=SERVICE), 'LEGACY_PROJECT_CUSTOMER_REQUIRED'), 'a customer project needs a unit')

# Confirmation and linking: sales and admin, never a trainer.
verify = lambda tok, **k: rpc('crm_legacy_project_verify', tok, {'p_project_id': pid, 'p_status': None, 'p_started_on': None, 'p_ended_on': None, 'p_contract_value': None, 'p_billing_state': None, 'p_path': None, **k})
ok(err(verify(trainer, p_status='completed'), 'Ei käyttöoikeutta') and err(rpc('crm_legacy_project_link_lead', trainer, {'p_project_id': pid, 'p_lead_id': None}), 'Ei käyttöoikeutta'), 'trainer cannot confirm or link')
ok(http('GET', '/rest/v1/crm_legacy_projects?select=id', trainer)[1] == [] and len(http('GET', f'/rest/v1/crm_legacy_projects?select=id&id=eq.{pid}', editor)[1]) == 1, 'trainer reads nothing; sales reads the register')
ok(err(verify(editor, p_started_on='2026-05-01', p_ended_on='2026-04-01'), 'LEGACY_PROJECT_DATES') and err(verify(editor, p_status='ehkä'), 'LEGACY_PROJECT_FIELD_INVALID'), 'confirmation rejects impossible dates and unknown states')
s, _ = verify(editor, p_status='active', p_started_on='2026-04-01', p_contract_value=4000)
v = json.loads(sql(f"select json_build_object('status', status, 'path', path, 'value', contract_value, 'v', verified) from public.crm_legacy_projects where id = '{pid}'"))
ok(s in (200, 204) and v['status'] == 'active' and v['path'] == 'active_or_future' and v['v']['status'] == {**v['v']['status'], 'source': 'manual', 'by': EDITOR} and 'ended_on' not in v['v'], 'sales confirms status, date and value; each field records who and when; path follows the confirmed status')
ok(err(rpc('crm_legacy_project_link_lead', editor, {'p_project_id': pid, 'p_lead_id': LEAD_C1}), 'LEGACY_LEAD_MISMATCH'), 'a Severa project cannot be linked to another customer\'s workspace project')
pid2 = sql(f"select id from public.crm_legacy_projects where source_project_no = 'T{RUN}-2'")
s1, _ = rpc('crm_legacy_project_link_lead', editor, {'p_project_id': pid2, 'p_lead_id': None}); s2, _ = rpc('crm_legacy_project_link_lead', editor, {'p_project_id': pid2, 'p_lead_id': LEAD_C1})
ok(s1 in (200, 204) and s2 in (200, 204) and sql(f"select lead_id from public.crm_legacy_projects where id = '{pid2}'") == LEAD_C1, 'sales unlinks and links a workspace project of the same customer')

# Enrichment: matched by Severa project number only; a hand-confirmed value needs an explicit choice.
erows = [{'row_no': 2, 'raw': {'project_no': f'T{RUN}-1', 'customer_no': '990002', 'status': 'Päättynyt'}, 'proposal': {'kind': 'project_enrichment', 'values': {'status': 'completed', 'ended_on': '2026-06-30', 'billing_state': 'billed'}}},
    {'row_no': 3, 'raw': {'project_no': f'T{RUN}-404', 'customer_no': '990002'}, 'proposal': {'values': {'status': 'completed'}}},
    {'row_no': 4, 'raw': {'project_no': f'T{RUN}-2', 'customer_no': '990003'}, 'proposal': {'values': {'status': 'completed'}}},
    {'row_no': 5, 'raw': {'project_no': f'T{RUN}-3', 'customer_no': ''}, 'proposal': {'values': {'status': 'completed', 'contract_value': '1255.5'}}}]
s, d = stage(admin, 'e', 'project_enrichment', erows); eb = d['batch_id']
apply = lambda ds: rpc('crm_project_import_apply', admin, {'p_batch_id': eb, 'p_decisions': ds})
s, d = apply([{'row_no': 2, 'decision': 'hyvaksy', 'fields': ['status', 'ended_on']}, {'row_no': 3, 'decision': 'hyvaksy', 'fields': ['status']}, {'row_no': 4, 'decision': 'hyvaksy', 'fields': ['status']}, {'row_no': 5, 'decision': 'hyvaksy', 'fields': ['contract_value']}])
e = {r['row_no']: r for r in d['results']}
ok('IMPORT_VERIFIED_PROTECTED' in e[2]['error'] and 'IMPORT_PROJECT_UNKNOWN' in e[3]['error'] and 'IMPORT_PROJECT_CUSTOMER_CHANGED' in e[4]['error'] and e[5]['outcome'] == 'taydennetty' and d['updated_projects'] == 1, 'enrichment stops a protected value, an unknown number and a changed customer number')
v = json.loads(sql(f"select json_build_object('status', status, 'ended', ended_on, 'path', path) from public.crm_legacy_projects where id = '{pid}'"))
o = json.loads(sql(f"select json_build_object('status', status, 'value', contract_value, 'src', verified->'contract_value'->>'source') from public.crm_legacy_projects where source_project_no = 'T{RUN}-3'"))
ok(v == {'status': 'active', 'ended': None, 'path': 'active_or_future'} and o == {'status': None, 'value': 1255.5, 'src': 'severa_export'}, 'a stopped row changes nothing; only the chosen field is filled and its source recorded')
s, d = apply([{'row_no': 2, 'decision': 'muuta', 'fields': ['status', 'ended_on'], 'overwrite': ['status']}])
v = json.loads(sql(f"select json_build_object('status', status, 'ended', ended_on, 'path', path, 'bill', billing_state, 'src', verified->'status'->>'source') from public.crm_legacy_projects where id = '{pid}'"))
ok(d['results'][0]['outcome'] == 'taydennetty' and v == {'status': 'completed', 'ended': '2026-06-30', 'path': 'history', 'bill': None, 'src': 'severa_export'}, 'an explicit choice replaces the hand-confirmed status; unselected fields stay untouched')
s, d = apply([{'row_no': 2, 'decision': 'hyvaksy', 'fields': ['billing_state']}]); ok(d['results'][0]['outcome'] == 'jo_tuotu' and sql(f"select billing_state is null from public.crm_legacy_projects where id = '{pid}'") == 't', 'a finished enrichment row is not applied twice')
ok(int(sql(f"select count(*) from public.crm_audit where table_name = 'crm_legacy_projects' and row_id = '{pid}'")) >= 3, 'every change is in the audit trail')

# Nothing else moved.
after = snapshot()
ok(after == before, 'sales cases, offers, orders, deliveries, billing installments, notifications, customers and units are byte-for-byte unchanged')
ok(seq() == seq_before, 'the workspace project number sequence was not used')
# Remove what this run created (service role only; staff have no delete path).
for path in [f'/rest/v1/crm_legacy_projects?source_project_no=like.T{RUN}-*', f'/rest/v1/crm_import_batches?file_name=like.TESTI-*&file_hash=in.({file_hash("a")},{file_hash("b")},{file_hash("e")})']:
    ok(http('DELETE', path, SERVICE, key=SERVICE)[0] in (200, 204), 'test rows removed')
ok(count() == 0, 'no test project left behind')
print(f'Severa project import server checks passed ({passed})')
