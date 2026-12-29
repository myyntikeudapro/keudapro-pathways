"""Rules for hand-recorded Netvisor invoice numbers on billing installments (crm_manual_invoices, crm_set_installment_billing,
crm_void_installment_invoice, crm_netvisor_begin), run only against an isolated draft database with invented TESTI data.
Usage: python3 scripts/tests/manual-invoice-numbers.py (needs SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY and the psql env of the draft).
Never calls Netvisor or sends mail: the transfer functions are called directly, without the edge function."""
import json, os, random, secrets, subprocess, sys, uuid, urllib.request, urllib.error

BASE = os.environ.get('DRAFT_BACKEND_URL', 'http://127.0.0.1:8001')
if '127.0.0.1' not in BASE and 'localhost' not in BASE: sys.exit('Refusing to run: not a local draft backend')
ANON, SERVICE = os.environ['SUPABASE_ANON_KEY'], os.environ['SUPABASE_SERVICE_ROLE_KEY']
ADMIN, EDITOR, TRAINER = '10000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003'
ORG, CONTACT = '22000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000001'
N1, N2 = str(random.randint(10**9, 10**10 - 1)), str(random.randint(10**9, 10**10 - 1))
DAY = '2026-12-29'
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
def rpc(fn, token, args, key=ANON): return http('POST', f'/rest/v1/rpc/{fn}', token, args, key=key)
def service(fn, args): return rpc(fn, SERVICE, args, key=SERVICE)
def rest(method, path, body=None): return http(method, '/rest/v1/' + path, SERVICE, body, key=SERVICE)
def sql(q): return subprocess.run(['psql', '-v', 'ON_ERROR_STOP=1', '-Atc', q], capture_output=True, text=True, check=True).stdout.strip()
def ok(cond, label):
    global passed
    if not cond: sys.exit(f'FAILED: {label}')
    passed += 1; print(f'ok {passed}: {label}')
def err(resp, code): return resp[0] >= 400 and code in json.dumps(resp[1], ensure_ascii=False)
def status(i): return sql(f"select payment_status from public.crm_billing_installments where id='{i}'")
def version(o): return int(sql(f"select version from public.crm_billing_plans where order_id='{o}'"))
def active(i): return sql(f"select invoice_number from public.crm_manual_invoices where installment_id='{i}' and voided_at is null")
def mark(token, i, o, st, number=None, date=None, reason=None):
    return rpc('crm_set_installment_billing', token, {'p_installment_id': i, 'p_status': st, 'p_expected_version': version(o), 'p_op_key': str(uuid.uuid4()), 'p_invoice_number': number, 'p_invoice_date': date, 'p_reason': reason})
def old(token, i, o, st): return rpc('crm_set_installment_payment', token, {'p_installment_id': i, 'p_status': st, 'p_expected_version': version(o), 'p_op_key': str(uuid.uuid4())})
def void(token, i, o, reason): return rpc('crm_void_installment_invoice', token, {'p_installment_id': i, 'p_reason': reason, 'p_expected_version': version(o), 'p_op_key': str(uuid.uuid4())})
def begin(i, o): return service('crm_netvisor_begin', {'p_installment': i, 'p_actor': ADMIN, 'p_expected_version': version(o), 'p_snapshot': {'testi': True}, 'p_hash': 'a' * 64, 'p_environment': 'test', 'p_organisation': 'TESTI'})
def finish(t, outcome, number=None): return service('crm_netvisor_finish', {'p_transfer': t, 'p_actor': ADMIN, 'p_outcome': outcome, 'p_key': '777' if outcome == 'verified' else None, 'p_number': number, 'p_error': None})

# Four invented, already due orders on unused TESTI offer versions.
free = sql("select v.id || ':' || o.lead_id from public.crm_offer_versions v join public.crm_offers o on o.id = v.offer_id where v.id::text like '26000000-0000-4000-8000-0000000001%' and not exists (select 1 from public.crm_orders x where x.offer_version_id = v.id) order by v.id limit 4").split('\n')
if len(free) < 4 or not free[0]: sys.exit('No unused TESTI offer versions left in this draft')
orders = []
for f in free:
    v, lead = f.split(':'); oid = str(uuid.uuid4()); orders.append(oid)
    s, d = rest('POST', 'crm_orders', {'id': oid, 'lead_id': lead, 'offer_version_id': v, 'idempotency_key': f'testi-{oid}', 'organization_id': ORG, 'contact_id': CONTACT, 'owner_id': EDITOR, 'service_key': 'osaaminen',
        'vat_rate': 25.5, 'vat_basis': 'yleinen', 'starts_on': '2026-11-26', 'ends_on': '2026-11-27', 'terms': 'TESTI', 'payment_terms': '14 päivää netto', 'total_net': 900, 'confirmed_by': EDITOR}); assert s == 201, d
A, B, C, D = orders
try:
    admin, editor, trainer = login(ADMIN, 'admin-testi@example.com'), login(EDITOR, 'heikki-testi@example.com'), login(TRAINER, 'kouluttaja-testi@example.com')
    inst = {}
    for o in orders:
        s, d = rpc('crm_save_billing_plan', editor, {'p_order_id': o, 'p_mode': 'start', 'p_installments': [], 'p_expected_version': 0, 'p_op_key': str(uuid.uuid4())}); assert s == 200, d
        inst[o] = d['installments'][0]['id']
    a, b, c, dd = (inst[o] for o in orders)

    # 1. Number and date are required when an installment is marked invoiced by hand.
    ok(err(mark(trainer, a, A, 'laskutettu', N1, DAY), 'BILLING_FORBIDDEN'), 'trainer cannot mark an installment')
    ok(err(mark(editor, a, A, 'laskutettu'), 'BILLING_INVOICE_REQUIRED') and status(a) == 'ei_laskutettu', 'invoiced without number and date is refused')
    ok(err(mark(editor, a, A, 'laskutettu', N1), 'BILLING_INVOICE_REQUIRED'), 'number without date is refused')
    ok(err(mark(editor, a, A, 'laskutettu', None, DAY), 'BILLING_INVOICE_REQUIRED'), 'date without number is refused')
    ok(err(mark(editor, a, A, 'maksettu'), 'BILLING_INVOICE_REQUIRED') and status(a) == 'ei_laskutettu', 'paid cannot skip the invoice number either')
    ok(err(old(editor, a, A, 'laskutettu'), 'BILLING_INVOICE_REQUIRED') and status(a) == 'ei_laskutettu', 'the earlier four-value call cannot skip the number')
    ok(err(mark(editor, a, A, 'laskutettu', 'ABC 12', DAY), 'BILLING_INVOICE_NUMBER_INVALID'), 'a number that is not digits is refused')
    s, d = mark(editor, a, A, 'laskutettu', f' {N1} ', DAY)
    ok(s == 200 and status(a) == 'laskutettu' and active(a) == N1 and d['installments'][0]['invoice_number'] == N1 and d['installments'][0]['invoice_date'] == DAY and d['installments'][0]['invoice_source'] == 'manual', 'editor marks invoiced with number and date; both are stored and returned')
    ok(sql(f"select project_number is not null from public.crm_manual_invoices where installment_id='{a}'") == 't', 'the stored number carries the project number')

    # 2. The same number never lands on two installments.
    ok(err(mark(editor, b, B, 'laskutettu', N1, DAY), 'BILLING_INVOICE_NUMBER_DUPLICATE') and status(b) == 'ei_laskutettu' and active(b) == '', 'the same number on a second installment is refused')
    s, t = begin(c, C); assert s == 200, t
    ok(finish(t['id'], 'verified', N2)[0] == 200 and status(c) == 'laskutettu', 'a transfer stores its own invoice number (functions only, no Netvisor call)')
    ok(err(mark(editor, b, B, 'laskutettu', N2, DAY), 'BILLING_INVOICE_NUMBER_DUPLICATE') and status(b) == 'ei_laskutettu', 'a number already saved by a Netvisor transfer is refused by hand')
    s, t = begin(dd, D); assert s == 200, t
    ok(err(finish(t['id'], 'verified', N1), 'NETVISOR_INVOICE_NUMBER_DUPLICATE') and status(dd) == 'ei_laskutettu', 'a transfer cannot store a number that is valid by hand on another installment')
    assert rest('DELETE', f"crm_netvisor_transfers?id=eq.{t['id']}")[0] < 300
    ok(sql(f"select count(*) from public.crm_manual_invoices where invoice_number in ('{N1}','{N2}') and voided_at is null") == '1', 'exactly one valid hand-recorded row exists for the numbers')

    # 3. Going back to "not invoiced" needs an admin and a written reason; the number stays valid.
    ok(err(void(admin, a, A, 'TESTI väärä numero'), 'BILLING_VOID_REQUIRES_REVERT') and active(a) == N1, 'a number cannot be voided while the installment is still invoiced')
    ok(err(mark(editor, a, A, 'ei_laskutettu', reason='TESTI syy'), 'BILLING_REVERT_ADMIN_ONLY') and status(a) == 'laskutettu', 'editor cannot return an installment to not invoiced')
    ok(err(mark(admin, a, A, 'ei_laskutettu'), 'BILLING_REASON_REQUIRED') and err(mark(admin, a, A, 'ei_laskutettu', reason='   '), 'BILLING_REASON_REQUIRED') and status(a) == 'laskutettu', 'admin without a written reason is refused')
    ok(err(old(admin, a, A, 'ei_laskutettu'), 'BILLING_REASON_REQUIRED') and status(a) == 'laskutettu', 'the earlier four-value call cannot return it without a reason')
    ok(mark(admin, a, A, 'ei_laskutettu', reason='TESTI lasku hyvitetty')[0] == 200 and status(a) == 'ei_laskutettu' and active(a) == N1, 'admin with a reason returns it; the invoice number stays valid')
    ok(sql(f"select changes->>'reason' from public.crm_audit where row_id='{a}' and action='manual_payment' order by created_at desc limit 1") == 'TESTI lasku hyvitetty', 'the reason is in the audit log')

    # 4. An installment with a valid number does not open for the Netvisor transfer before the number is voided.
    ok(err(begin(a, A), 'NETVISOR_MANUAL_INVOICE_ACTIVE') and sql(f"select count(*) from public.crm_netvisor_transfers where installment_id='{a}'") == '0', 'the transfer start refuses an installment with a valid hand-recorded number')
    ok(err(rpc('crm_save_billing_plan', editor, {'p_order_id': A, 'p_mode': 'end', 'p_installments': [], 'p_expected_version': version(A), 'p_op_key': str(uuid.uuid4())}), 'BILLING_INVOICE_NUMBER_ACTIVE') and status(a) == 'ei_laskutettu', 'the billing plan cannot be replaced around a valid number')
    ok(err(void(editor, a, A, 'TESTI syy'), 'BILLING_VOID_ADMIN_ONLY') and active(a) == N1, 'editor cannot void an invoice number')
    ok(err(void(admin, a, A, ' '), 'BILLING_REASON_REQUIRED') and active(a) == N1, 'voiding without a reason is refused')
    ok(void(admin, a, A, 'TESTI numero kirjattu väärälle erälle')[0] == 200 and active(a) == '', 'admin voids the number with a reason')
    ok(sql(f"select invoice_number || '|' || void_reason || '|' || (voided_by = '{ADMIN}') from public.crm_manual_invoices where installment_id='{a}'") == f'{N1}|TESTI numero kirjattu väärälle erälle|true', 'the voided number stays in history with reason and actor')
    ok(sql(f"select changes->>'invoice_number' || '|' || (changes->>'reason') from public.crm_audit where row_id='{a}' and action='void_invoice_number'") == f'{N1}|TESTI numero kirjattu väärälle erälle', 'the voiding is in the audit log')
    s, t = begin(a, A)
    ok(s == 200 and sql(f"select count(*) from public.crm_netvisor_transfers where installment_id='{a}'") == '1', 'after voiding the transfer start accepts the installment')
    assert rest('DELETE', f"crm_netvisor_transfers?id=eq.{t['id']}")[0] < 300

    # 5. Existing data: an installment invoiced earlier without a number keeps working.
    assert rest('PATCH', f'crm_billing_installments?id=eq.{b}', {'payment_status': 'laskutettu'})[0] < 300
    s, d = mark(editor, b, B, 'maksettu')
    ok(s == 200 and status(b) == 'maksettu' and d['installments'][0]['invoice_number'] is None, 'an installment invoiced earlier without a number can still be marked paid; no number is invented')
    print(f'{passed} checks passed')
finally:
    ids = ','.join(orders)
    for path in [f'crm_netvisor_transfers?order_id=in.({ids})', f'crm_manual_invoices?order_id=in.({ids})', f'crm_billing_ops?order_id=in.({ids})', f'crm_billing_installments?order_id=in.({ids})', f'crm_billing_plans?order_id=in.({ids})', f'crm_orders?id=in.({ids})']:
        s, d = rest('DELETE', path)
        if s >= 300: print('cleanup skipped:', path.split('?')[0], str(d)[:160])
