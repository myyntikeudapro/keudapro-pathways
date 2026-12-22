"""Role checks for customer tasks (crm_customer_tasks + crm_customer_task_* functions), run only against an isolated draft
database with invented TESTI data. Usage: python3 scripts/tests/customer-tasks.py
(needs SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY and the psql env of the draft). Removes the rows it creates."""
import json, os, secrets, subprocess, sys, uuid, urllib.request, urllib.error
from datetime import datetime, timedelta, timezone

BASE = os.environ.get('DRAFT_BACKEND_URL', 'http://127.0.0.1:8001')
if '127.0.0.1' not in BASE and 'localhost' not in BASE: sys.exit('Refusing to run: not a local draft backend')
ANON, SERVICE = os.environ['SUPABASE_ANON_KEY'], os.environ['SUPABASE_SERVICE_ROLE_KEY']
ADMIN, EDITOR, EDITOR2, TRAINER = '10000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003'
ORG, ORG_OWNER = '12000000-0000-4000-8000-0000000000d3', EDITOR2  # TESTI AJ Prospekti Oy
RUN = secrets.token_hex(3); TITLE = f'TESTI-{RUN}'
WATCHED = ['booking_requests', 'crm_offers', 'crm_orders', 'prod_deliveries', 'crm_billing_installments', 'crm_notifications', 'crm_tasks', 'crm_organizations']
passed = 0

def http(method, path, token=None, body=None, key=ANON):
    h = {'apikey': key, 'Content-Type': 'application/json', 'Prefer': 'return=representation'}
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
def sql(q): return subprocess.run(['psql', '-Atc', q], capture_output=True, text=True, check=True).stdout.strip()
def snapshot(): return {t: sql(f"select count(*) || ':' || coalesce(md5(string_agg(md5(x::text), '' order by x::text)), '') from public.{t} x") for t in WATCHED}
def seq(): return sql("select last_value || ':' || is_called from public.crm_project_number_seq")
def ok(cond, label):
    global passed
    if not cond: sys.exit(f'FAILED: {label}')
    passed += 1; print(f'ok {passed}: {label}')
def err(resp, code): return resp[0] >= 400 and code in json.dumps(resp[1], ensure_ascii=False)
def due(days): return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()
def create(token, name='soita asiakkaalle', owner=EDITOR, org=ORG, op=None, **extra):
    return rpc('crm_customer_task_create', token, {'p_organization_id': org, 'p_title': f'{TITLE} {name}', 'p_due_at': due(2), 'p_owner_id': owner, 'p_op_key': op or str(uuid.uuid4()), **extra})
def row(task): return json.loads(sql(f"select row_to_json(t) from public.crm_customer_tasks t where id = '{task}'") or 'null')
def mine(): return int(sql(f"select count(*) from public.crm_customer_tasks where title like '{TITLE}%'"))

before, seq_before = snapshot(), seq()
lead = sql("select id from public.booking_requests where mt_personal = false order by id limit 1")
try:
    admin, editor, trainer = login(ADMIN, 'admin-testi@example.com'), login(EDITOR, 'heikki-testi@example.com'), login(TRAINER, 'kouluttaja-testi@example.com')

    # Who may create.
    ok(create(None)[0] >= 400 and mine() == 0, 'signed-out visitor cannot add a customer task')
    ok(err(create(trainer), 'CUSTOMER_TASK_FORBIDDEN') and mine() == 0, 'trainer cannot add a customer task')
    s, d = http('GET', '/rest/v1/crm_customer_tasks?select=id'); ok(s in (401, 403) or d == [], 'signed-out visitor cannot read customer tasks')

    # Exactly one target; valid owner; valid content.
    ok(err(create(editor, p_lead_id=lead), 'CUSTOMER_TASK_TARGET_BOTH'), 'a customer and a sales case at the same time is refused')
    ok(err(create(editor, org=None), 'CUSTOMER_TASK_TARGET_MISSING'), 'no target at all is refused')
    ok(err(create(editor, org=str(uuid.uuid4())), 'CUSTOMER_TASK_CUSTOMER_NOT_FOUND'), 'an unknown customer is refused')
    ok(err(create(editor, owner=TRAINER), 'CUSTOMER_TASK_OWNER'), 'a trainer as responsible person is refused')
    ok(err(create(editor, owner=str(uuid.uuid4())), 'CUSTOMER_TASK_OWNER'), 'an unknown responsible person is refused')
    ok(err(rpc('crm_customer_task_create', editor, {'p_organization_id': ORG, 'p_title': ' x ', 'p_due_at': due(1), 'p_owner_id': EDITOR, 'p_op_key': str(uuid.uuid4())}), 'CUSTOMER_TASK_TITLE'), 'a one-letter title is refused')
    ok(mine() == 0, 'no refused call left a row')

    # Editor and admin create; replay is safe; the owner notice is a marker on the row.
    op = str(uuid.uuid4()); s, task = create(editor, owner=ADMIN, op=op)
    ok(s == 200 and row(task)['owner_id'] == ADMIN and row(task)['organization_id'] == ORG and row(task)['created_by'] == EDITOR, 'sales user adds a task to the customer for another staff member')
    ok(create(editor, owner=ADMIN, op=op) == (200, task) and mine() == 1, 'repeating the same save creates nothing twice')
    ok(row(task)['owner_seen_at'] is None, 'the responsible person has an unseen notice')
    s, own = create(admin, name='oma tehtävä', owner=ADMIN); ok(s == 200 and row(own)['owner_seen_at'] is not None, 'admin adds a task; a task given to oneself raises no notice')
    s, dflt = create(editor, name='oletusvastuu', owner=None); ok(s == 200 and row(dflt)['owner_id'] == ORG_OWNER, 'without a chosen person the task goes to the account owner')

    # Reading.
    s, d = http('GET', f'/rest/v1/crm_customer_tasks?select=id&title=like.{TITLE}*', editor); ok(s == 200 and len(d) == 3, 'sales user reads customer tasks')
    s, d = http('GET', '/rest/v1/crm_customer_tasks?select=id', trainer); ok(s == 200 and d == [], 'trainer reads no customer tasks')

    # Direct table writes are closed for everyone.
    s, _ = http('POST', '/rest/v1/crm_customer_tasks', editor, {'organization_id': ORG, 'title': f'{TITLE} suora', 'owner_id': EDITOR, 'due_at': due(1), 'created_by': EDITOR}); ok(s >= 400 and mine() == 3, 'direct insert is refused')
    s, d = http('PATCH', f'/rest/v1/crm_customer_tasks?id=eq.{task}', editor, {'title': f'{TITLE} suora muutos'}); ok((s >= 400 or d == []) and 'suora' not in row(task)['title'], 'direct update is refused')
    s, d = http('DELETE', f'/rest/v1/crm_customer_tasks?id=eq.{task}', admin); ok((s >= 400 or d == []) and row(task) is not None, 'direct delete is refused')

    # Notice: only the responsible person acknowledges.
    rpc('crm_customer_task_seen', editor, {'p_id': task}); ok(row(task)['owner_seen_at'] is None, 'someone else cannot acknowledge the notice')
    ok(err(rpc('crm_customer_task_seen', trainer, {'p_id': task}), 'CUSTOMER_TASK_FORBIDDEN'), 'trainer cannot acknowledge')
    rpc('crm_customer_task_seen', admin, {'p_id': task}); ok(row(task)['owner_seen_at'] is not None, 'the responsible person acknowledges the notice')

    # Edit.
    stamp = row(task)['updated_at']; args = lambda **k: {'p_id': task, 'p_title': f'{TITLE} soita uudelleen', 'p_due_at': due(3), 'p_owner_id': ADMIN, 'p_updated_at': stamp, **k}
    ok(err(rpc('crm_customer_task_update', trainer, args()), 'CUSTOMER_TASK_FORBIDDEN'), 'trainer cannot edit')
    ok(err(rpc('crm_customer_task_update', editor, args(p_updated_at=due(-1))), 'CUSTOMER_TASK_CHANGED'), 'an edit based on an old version is refused')
    ok(err(rpc('crm_customer_task_update', editor, args(p_owner_id=TRAINER)), 'CUSTOMER_TASK_OWNER'), 'a trainer cannot be made responsible by an edit')
    s, _ = rpc('crm_customer_task_update', admin, args(p_owner_id=EDITOR2)); r = row(task)
    ok(s == 200 and r['owner_id'] == EDITOR2 and r['title'].endswith('soita uudelleen') and r['owner_seen_at'] is None, 'admin edits; a new responsible person gets a new notice')

    # Done, reopen, delete.
    ok(err(rpc('crm_customer_task_set_done', trainer, {'p_id': task, 'p_done': True}), 'CUSTOMER_TASK_FORBIDDEN'), 'trainer cannot mark done')
    s, _ = rpc('crm_customer_task_set_done', editor, {'p_id': task, 'p_done': True}); r = row(task); ok(s == 200 and r['completed_at'] and r['completed_by'] == EDITOR, 'sales user marks the task done')
    ok(err(rpc('crm_customer_task_update', editor, args(p_updated_at=r['updated_at'])), 'CUSTOMER_TASK_DONE') and err(rpc('crm_customer_task_delete', editor, {'p_id': task}), 'CUSTOMER_TASK_DONE'), 'a done task is neither edited nor deleted')
    s, _ = rpc('crm_customer_task_set_done', editor, {'p_id': task, 'p_done': False}); ok(s == 200 and row(task)['completed_at'] is None, 'a done task can be reopened')
    ok(err(rpc('crm_customer_task_delete', trainer, {'p_id': task}), 'CUSTOMER_TASK_FORBIDDEN') and rpc('crm_customer_task_delete', None, {'p_id': task})[0] >= 400 and row(task) is not None, 'trainer and signed-out visitor cannot delete')
    s, _ = rpc('crm_customer_task_delete', editor, {'p_id': task}); ok(s in (200, 204) and row(task) is None, 'an open task is deleted')
    ok(int(sql(f"select count(*) from public.crm_audit where table_name = 'crm_customer_tasks' and row_id = '{task}'")) >= 4, 'every change is in the audit history')
finally:
    # Cleanup through the service role of the local draft backend: the table has no direct write grant for anyone else.
    left = http('GET', f'/rest/v1/crm_customer_tasks?select=id&title=like.{TITLE}*', SERVICE, key=SERVICE)[1] or []
    http('DELETE', f'/rest/v1/crm_customer_tasks?title=like.{TITLE}*', SERVICE, key=SERVICE)
    http('DELETE', f'/rest/v1/crm_audit?table_name=eq.crm_customer_tasks&changes->>old=like.*{TITLE}*', SERVICE, key=SERVICE)
    http('DELETE', f'/rest/v1/crm_audit?table_name=eq.crm_customer_tasks&changes->>new=like.*{TITLE}*', SERVICE, key=SERVICE)
ok(mine() == 0, 'test rows removed')
ok(snapshot() == before, 'sales cases, offers, orders, trainings, billing installments, notifications and sales tasks are unchanged')
ok(seq() == seq_before, 'the project number sequence did not move')
print(f'Customer-task checks passed ({passed})')
