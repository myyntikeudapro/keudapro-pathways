"""Offer-edit RPC acceptance in a disposable local PostgreSQL cluster; never connects to Cloud.
Runs the real offer-model DDL, immutable guards and editing migrations with synthetic rows.
No auth account, message, invoice or payment is created. Cluster is removed after tests.
"""
import concurrent.futures
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
import uuid

ROOT = Path(__file__).resolve().parents[1]
TMP = Path(tempfile.mkdtemp(prefix='offer-edit-postgres-', dir='/tmp'))
DATA = TMP / 'data'
ENV = {'PATH': os.environ['PATH'], 'HOME': str(TMP), 'LANG': 'C.UTF-8'}
UID = 1000 if os.getuid() == 0 else os.getuid()
if os.getuid() == 0:
    os.chown(TMP, UID, UID)
def owner():
    if os.getuid() == 0:
        os.setgroups([]); os.setgid(UID); os.setuid(UID)
def command(args):
    return subprocess.run(args, env=ENV, preexec_fn=owner, text=True, capture_output=True, check=True)
def query(sql, actor=None, allow_error=False):
    prefix = f"SET request.jwt.claim.sub='{actor}'; SET ROLE authenticated;" if actor else ''
    result = subprocess.run(['psql', '-X', '-h', str(TMP), '-p', '55439', '-U', 'tester', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-Atq', '-c', prefix + sql], env=ENV, text=True, capture_output=True)
    if result.returncode and not allow_error:
        raise AssertionError(result.stderr)
    return result
HEIKKI = '10000000-0000-4000-8000-000000000001'
SATU = '10000000-0000-4000-8000-000000000002'
TRAINER = '10000000-0000-4000-8000-000000000003'
def sqljson(obj): return "'" + json.dumps(obj, ensure_ascii=False).replace("'", "''") + "'::jsonb"

class OfferEditing(unittest.TestCase):
    def setUp(self):
        self.lead, self.offer, self.ver = [str(uuid.uuid4()) for _ in range(3)]
        query(f"INSERT INTO booking_requests(id,mt_personal,owner_id) VALUES('{self.lead}',false,'{HEIKKI}'); INSERT INTO crm_offers(id,lead_id,title,amount) VALUES('{self.offer}','{self.lead}','Synteettinen koulutus',900); INSERT INTO crm_offer_versions(id,offer_id,version_no,content,vat_basis,vat_rate,billing_mode,billing_installments,imported) VALUES('{self.ver}','{self.offer}',1,E'Osallistujia: 20\\nPäivät ja kellonajat: 12.1.2027 klo 9–11\\n\\nSisältö:\\nKäsihygienia','yleinen',25.5,'start','[]',true); INSERT INTO crm_offer_version_lines(version_id,line_no,description,quantity,unit_price) VALUES('{self.ver}',1,'Aseptiikka',1,900);")
        self.contract = dict(content='Osallistujia: 32\nPäivät ja kellonajat: 12.1.2027 klo 13–15\nSisältö:\nKorjattu ohjelma', lines=[dict(description='Koulutus', quantity=2, unit_price=500)], vat_basis='yleinen', vat_rate=25.5, vat_reason=None, starts_on='2027-01-12', ends_on='2027-01-12', terms='Testiehdot', payment_terms='14 pv', billing_mode='start', billing_installments=[])
        self.details = dict(participants='32', schedule='12.1.2027 klo 13–15', target_group='', preferred_timing='', location='Teams', trainer_wish='Anna (toive)', goals='Hygienia', other_requests='Materiaalit')
    def revision(self, ver=None): return int(query(f"SELECT edit_revision FROM crm_offer_versions WHERE id='{ver or self.ver}'").stdout.strip())
    def save(self, actor=HEIKKI, expected=None, key=None, contract=None):
        return query(f"SELECT crm_save_offer_draft('{self.ver}',{self.revision() if expected is None else expected},{sqljson(contract or self.contract)},{sqljson(self.details)},'{key or uuid.uuid4()}')", actor, True)
    def approve(self, expected=None):
        d = dict(startsOn='2027-01-12',endsOn='2027-01-12',terms='Testiehdot',paymentTerms='14 pv',method='sahkoposti',note='Synteettinen hyväksyntä 8.12.2026')
        return query(f"SELECT crm_approve_offer_checked('{self.ver}',{self.revision() if expected is None else expected},{sqljson(d)})", HEIKKI, True)
    def test_fields_lines_readback_and_replay(self):
        rev = self.revision(); key = str(uuid.uuid4())
        first = self.save(expected=rev,key=key); self.assertEqual(first.returncode,0,first.stderr)
        self.assertEqual(first.stdout, self.save(expected=rev,key=key).stdout)
        row=json.loads(query(f"SELECT row_to_json(v) FROM crm_offer_versions v WHERE id='{self.ver}'").stdout)
        self.assertEqual(row['delivery_details']['participants'],'32'); self.assertEqual(row['vat_rate'],25.5)
        self.assertEqual(row['starts_on'],'2027-01-12'); self.assertIsNone(row['approved_at'])
        self.assertEqual(query(f"SELECT quantity*unit_price FROM crm_offer_version_lines WHERE version_id='{self.ver}'").stdout.strip(),'1000')
    def test_invalid_write_is_atomic(self):
        before=self.revision(); bad={**self.contract,'lines':[dict(description='Koulutus',quantity=2,unit_price=-1)]}
        result=self.save(contract=bad); self.assertNotEqual(result.returncode,0); self.assertIn('OFFER_LINES_INVALID',result.stderr)
        self.assertEqual(self.revision(),before)
        self.assertEqual(query(f"SELECT quantity*unit_price FROM crm_offer_version_lines WHERE version_id='{self.ver}'").stdout.strip(),'900')
    def test_roles_and_private_operations(self):
        self.assertEqual(self.save(actor=SATU).returncode,0)
        for actor in [TRAINER,str(uuid.uuid4())]:
            r=self.save(actor=actor); self.assertNotEqual(r.returncode,0); self.assertIn('OFFER_EDIT_FORBIDDEN',r.stderr)
        self.assertNotEqual(query('SELECT * FROM crm_offer_edit_ops',HEIKKI,True).returncode,0)
        self.assertNotEqual(query(f"SET ROLE anon; SELECT crm_offer_change_version('{self.ver}',0,'anonymous-test')",allow_error=True).returncode,0)
    def test_concurrent_writes_and_stale_approval(self):
        rev=self.revision()
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            responses=list(pool.map(lambda actor:self.save(actor=actor,expected=rev),[HEIKKI,SATU]))
        self.assertEqual(sum(r.returncode==0 for r in responses),1)
        self.assertIn('OFFER_CHANGED',next(r.stderr for r in responses if r.returncode))
        self.assertIn('OFFER_CHANGED',self.approve(expected=rev).stderr)
    def test_line_changes_increment_the_concurrency_token(self):
        before=self.revision()
        query(f"UPDATE crm_offer_version_lines SET unit_price=950 WHERE version_id='{self.ver}'",HEIKKI)
        self.assertGreater(self.revision(),before)
        self.assertIn('OFFER_CHANGED',self.save(expected=before).stderr)
    def test_approved_change_version_preserves_order_and_approval(self):
        self.assertEqual(self.save().returncode,0)
        result=self.approve(); self.assertEqual(result.returncode,0,result.stderr)
        source=query(f"SELECT row_to_json(v) FROM crm_offer_versions v WHERE id='{self.ver}'").stdout
        org,con,order=[str(uuid.uuid4()) for _ in range(3)]
        query(f"INSERT INTO crm_organizations(id,name) VALUES('{org}','TESTI Oy'); INSERT INTO crm_contacts(id,organization_id,name,email) VALUES('{con}','{org}','Esimerkki','synthetic@example.com'); INSERT INTO crm_orders(id,lead_id,offer_version_id,idempotency_key,organization_id,contact_id,owner_id,service_key,vat_rate,vat_basis,starts_on,ends_on,terms,payment_terms,total_net,confirmed_by) VALUES('{order}','{self.lead}','{self.ver}','{order}','{org}','{con}','{HEIKKI}','test',25.5,'yleinen','2027-01-12','2027-01-12','Ehdot','14 pv',1000,'{HEIKKI}');")
        key=str(uuid.uuid4()); sql=f"SELECT crm_offer_change_version('{self.ver}',{self.revision()},'{key}')"
        response=query(sql,HEIKKI); self.assertEqual(response.stdout,query(sql,HEIKKI).stdout)
        newid=json.loads(response.stdout)['id']
        row=json.loads(query(f"SELECT row_to_json(v) FROM crm_offer_versions v WHERE id='{newid}'").stdout)
        self.assertEqual(row['version_no'],2); self.assertIsNone(row['approved_at']); self.assertIsNone(row['approved_by'])
        self.assertEqual(query(f"SELECT row_to_json(v) FROM crm_offer_versions v WHERE id='{self.ver}'").stdout,source)
        self.assertEqual(query(f"SELECT offer_version_id FROM crm_orders WHERE id='{order}'").stdout.strip(),self.ver)
        self.assertIn('OFFER_APPROVED',self.save().stderr)
        self.assertNotEqual(query(f"UPDATE crm_offer_versions SET content='changed' WHERE id='{self.ver}'",HEIKKI,True).returncode,0)
    def test_imported_structured_details(self):
        row=json.loads(query(f"SELECT delivery_details FROM crm_offer_versions WHERE id='{self.ver}'").stdout)
        self.assertEqual(row['participants'],'20'); self.assertEqual(row['schedule'],'12.1.2027 klo 9–11')
    def test_installments_use_existing_cent_and_date_rules(self):
        c={**self.contract,'billing_mode':'installments','billing_installments':[dict(amount=400,due_on='2027-01-12'),dict(amount=600,due_on='2027-02-12')]}
        r=self.save(contract=c); self.assertEqual(r.returncode,0,r.stderr)
        for rows in [[dict(amount=999,due_on='2027-01-12')],[dict(amount=1000.001,due_on='2027-01-12')],[dict(amount=500,due_on='2027-02-12'),dict(amount=500,due_on='2027-01-12')]]:
            self.assertNotEqual(self.save(contract={**c,'billing_installments':rows}).returncode,0)

def setup_database():
    command(['initdb','-D',str(DATA),'-U','tester','--auth=trust','--no-locale','--encoding=UTF8'])
    command(['pg_ctl','-D',str(DATA),'-l',str(TMP/'postgres.log'),'-o',f"-k {TMP} -p 55439 -c listen_addresses=''",'-w','start'])
    query("CREATE SCHEMA auth; CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role; CREATE TABLE public.user_roles(user_id uuid,role text); CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; CREATE FUNCTION public.is_editor_or_admin(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT p=auth.uid() AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p AND role IN ('admin','editor')) $$; CREATE TABLE public.booking_requests(id uuid PRIMARY KEY,mt_personal boolean DEFAULT false,owner_id uuid); CREATE TABLE public.crm_offers(id uuid PRIMARY KEY,lead_id uuid REFERENCES booking_requests(id),title text,amount numeric);")
    base=(ROOT/'drizzle/migrations/0017_crm_orders_model.sql').read_text()
    query(base[:base.index('CREATE INDEX crm_audit_row')])
    query("ALTER TABLE crm_offer_versions ADD COLUMN vat_reason text,ADD COLUMN billing_mode text,ADD COLUMN billing_installments jsonb,ADD COLUMN imported boolean DEFAULT false;")
    query(base[base.index('CREATE OR REPLACE FUNCTION public.crm_guard_offer_version'):base.index('CREATE OR REPLACE FUNCTION public.crm_guard_handoff')])
    for number in ['0067','0068','0069']:
        paths=list((ROOT/'drizzle/migrations').glob(number+'_*.sql'))
        if len(paths)!=1:raise RuntimeError('Editing migration missing')
        query(paths[0].read_text())
    query(f"INSERT INTO user_roles VALUES('{HEIKKI}','editor'),('{SATU}','editor'),('{TRAINER}','trainer'); GRANT USAGE ON SCHEMA auth TO authenticated; GRANT SELECT,INSERT,UPDATE,DELETE ON crm_offer_versions,crm_offer_version_lines,crm_offers,booking_requests TO authenticated;")

def stop_database():
    if DATA.exists():
        subprocess.run(['pg_ctl','-D',str(DATA),'-m','immediate','-w','stop'],env=ENV,preexec_fn=owner,text=True,capture_output=True)
    shutil.rmtree(TMP,ignore_errors=True)

if __name__ == "__main__":
    try:
        setup_database()
        suite=unittest.defaultTestLoader.loadTestsFromTestCase(OfferEditing)
        result=unittest.TextTestRunner(verbosity=2).run(suite)
        if not result.wasSuccessful():raise SystemExit(1)
    finally:
        stop_database()
