"""Synthetic isolated-draft acceptance tests for the Severa customer import and customer units: who may run it, what it creates,
that an existing customer is never changed and that repeating a row or a file creates nothing twice.
Never runs against a non-loopback backend; sends no email; every organisation in it is invented (TESTI-, business IDs 98xxxxx)."""
import os, unittest, uuid, urllib.parse, random, hashlib
import requests
BASE='http://127.0.0.1:8001'
if urllib.parse.urlparse(os.environ.get('SUPABASE_DB_URL','')).hostname not in ('127.0.0.1','localhost'):
 raise RuntimeError('Isolated database required; no writes performed')
KEY=os.environ['SUPABASE_ANON_KEY']; SERVICE=os.environ['SUPABASE_SERVICE_ROLE_KEY']; RUN=uuid.uuid4().hex[:8]
def login(email,password):
 r=requests.post(BASE+'/auth/v1/token?grant_type=password',headers={'apikey':KEY},json={'email':email,'password':password});r.raise_for_status();return r.json()
T={n:login(e,p)['access_token'] for n,e,p in [('admin','admin-testi@example.com','Testi-Admin-2026'),('editor','satu-testi@example.com','Testi-Satu-2026'),('trainer','kouluttaja-testi@example.com','Testi-Kouluttaja-2026')]}
SATU='10000000-0000-4000-8000-000000000002'; HEIKKI='10000000-0000-4000-8000-000000000001'; TRAINER='10000000-0000-4000-8000-000000000003'
def h(role): return {'apikey':KEY,'Authorization':'Bearer '+(T[role] if role else KEY),'Content-Type':'application/json'}
def call(name,args,role): return requests.post(BASE+'/rest/v1/rpc/'+name,headers=h(role),json=args)
def read(table,params,role): return requests.get(BASE+'/rest/v1/'+table,headers=h(role),params=params)
def must(r):
 if not r.ok: raise AssertionError(str(r.status_code)+' '+r.text[:400])
 return r.json() if r.text else None
def service(method,path,**kw): return requests.request(method,BASE+path,headers={'apikey':SERVICE,'Authorization':'Bearer '+SERVICE,'Content-Type':'application/json','Prefer':'return=representation'},**kw)
def business_id():
 while True:
  d=[9,8]+[random.randint(0,9) for _ in range(5)]; r=sum(a*b for a,b in zip(d,[7,9,10,5,8,4,2]))%11
  if r!=1: return ''.join(map(str,d))+'-'+str(0 if r==0 else 11-r)
def no(): return 'T'+RUN+'-'+uuid.uuid4().hex[:6]
def raw(name,number,bid,owner=''): return {'name':name,'customer_no':number,'street':'Koekatu 1','postal_code':'00100','city':'HELSINKI','business_id':bid,'owner':owner,'open_projects':'3 projektia'}
def file_hash(): return hashlib.sha256(uuid.uuid4().bytes).hexdigest()
def start(rows,role='admin',hash=None): return call('crm_import_batch_start',{'p_file_name':'TESTI-'+RUN+'.xlsx','p_file_hash':hash or file_hash(),'p_rows':[{'row_no':i+2,'raw':r,'proposal':{}} for i,r in enumerate(rows)]},role)
def apply(batch,decisions,role='admin'): return call('crm_import_apply',{'p_batch_id':batch,'p_decisions':decisions},role)
def count(table): return int(service('GET','/rest/v1/'+table,params={'select':'id'},).headers.get('content-range','0-0/0').split('/')[-1]) if False else len(service('GET','/rest/v1/'+table,params={'select':'id'}).json())
S={'batches':[],'orgs':set()}

class CustomerImport(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.before={t:count(t) for t in ('crm_contacts','booking_requests','crm_contact_affiliations')}
 @classmethod
 def tearDownClass(cls):
  # Remove only what this run created, so the draft's example data stays as it was.
  for b in S['batches']:
   for u in service('GET','/rest/v1/crm_org_units',params={'import_batch_id':'eq.'+b,'select':'organization_id'}).json(): S['orgs'].add(u['organization_id'])
   service('DELETE','/rest/v1/crm_org_units',params={'import_batch_id':'eq.'+b}); service('DELETE','/rest/v1/crm_import_batches',params={'id':'eq.'+b})
  for o in S['orgs']:
   if o==S.get('keep'): service('DELETE','/rest/v1/crm_org_units',params={'organization_id':'eq.'+o})
   else:
    service('DELETE','/rest/v1/crm_org_units',params={'organization_id':'eq.'+o}); service('DELETE','/rest/v1/crm_organizations',params={'id':'eq.'+o,'name':'like.TESTI-*'})
 def blocked(self,r,code=None):
  self.assertFalse(r.ok,r.text[:200])
  if code: self.assertIn(code,r.text)

 def test_01_only_admin_may_import(self):
  rows=[raw('TESTI-Rooli Oy',no(),business_id())]
  for role in ('editor','trainer',None):
   self.blocked(start(rows,role)); self.blocked(call('crm_import_staff',{},role))
  b=must(start(rows)); S['batches'].append(b['batch_id']); self.assertFalse(b['reused'])
  d=[{'row_no':2,'decision':'hyvaksy','business_id':rows[0]['business_id'],'org_name':'TESTI-Rooli Oy','unit_name':'TESTI-Rooli Oy'}]
  for role in ('editor','trainer',None): self.blocked(apply(b['batch_id'],d,role))
  self.assertEqual(must(read('crm_organizations',{'business_id':'eq.'+rows[0]['business_id'],'select':'id'},'admin')),[])
  # The audit trail is for admins only; nobody writes the tables directly.
  for role in ('editor','trainer',None):
   for t in ('crm_import_batches','crm_import_rows'):
    r=read(t,{'select':'id'},role); self.assertTrue((not r.ok) or r.json()==[],t)
  r=read('crm_org_units',{'select':'id'},'trainer'); self.assertTrue((not r.ok) or r.json()==[])
  self.assertEqual(len(must(read('crm_import_rows',{'batch_id':'eq.'+b['batch_id'],'select':'id'},'admin'))),1)
  self.blocked(requests.post(BASE+'/rest/v1/crm_org_units',headers=h('admin'),json={'organization_id':str(uuid.uuid4()),'name':'TESTI suora'}))
  self.blocked(requests.post(BASE+'/rest/v1/crm_import_batches',headers=h('admin'),json={'source_system':'Severa','file_name':'x','file_hash':file_hash(),'row_count':1,'created_by':SATU}))
  self.assertTrue(any(s['display_name']=='TESTI Satu Tuottaja' for s in must(call('crm_import_staff',{},'admin'))))

 def test_02_creates_customer_and_units_once(self):
  bid=business_id(); n=[no(),no(),no()]; hsh=file_hash()
  rows=[raw('TESTI-Kunta',n[0],bid,'TESTI Satu Tuottaja'),raw('TESTI-Kunta / sivistys',n[1],bid),raw('TESTI-Kunta / tekninen',n[2],bid)]
  b=must(start(rows,hash=hsh))['batch_id']; S['batches'].append(b)
  dec=lambda i,**k: {'row_no':i+2,'decision':'hyvaksy','business_id':bid,'org_name':'TESTI-Kunta','unit_name':rows[i]['name'],**k}
  res=must(apply(b,[dec(0,owner_id=SATU,org_owner_id=SATU,with_address=True),dec(1)]))
  self.assertEqual((res['created_organizations'],res['created_units']),(1,2)); self.assertEqual([r['outcome'] for r in res['results']],['luotu_asiakas','lisatty_yksikko'])
  org=must(read('crm_organizations',{'business_id':'eq.'+bid,'select':'*'},'editor')); self.assertEqual(len(org),1); self.assertEqual((org[0]['name'],org[0]['owner_id']),('TESTI-Kunta',SATU)); S['orgs'].add(org[0]['id']); S['kunta']=org[0]['id']
  units=must(read('crm_org_units',{'organization_id':'eq.'+org[0]['id'],'select':'*','order':'name'},'editor'))
  self.assertEqual([(u['name'],u['source_system'],u['source_customer_no'],u['owner_id'],u['street']) for u in units],[('TESTI-Kunta','Severa',n[0],SATU,'Koekatu 1'),('TESTI-Kunta / sivistys','Severa',n[1],None,None)]); S['unit']=units[0]
  # Same rows again, the same file again and another file carrying an already imported number: nothing is created twice.
  again=must(apply(b,[dec(0),dec(1)])); self.assertEqual((again['created_organizations'],again['created_units']),(0,0)); self.assertTrue(all(r['outcome']=='jo_tuotu' for r in again['results']))
  same=must(start(rows,hash=hsh)); self.assertEqual((same['batch_id'],same['reused']),(b,True))
  b2=must(start([raw('TESTI-Kunta uusi nimi',n[0],bid)]))['batch_id']; S['batches'].append(b2)
  other=must(apply(b2,[{'row_no':2,'decision':'hyvaksy','business_id':bid,'org_name':'TESTI-Väärä','unit_name':'TESTI-Väärä'}])); self.assertEqual(other['results'][0]['outcome'],'jo_tuotu')
  self.assertEqual(len(must(read('crm_org_units',{'organization_id':'eq.'+org[0]['id'],'select':'id'},'editor'))),2)
  rowlog=must(read('crm_import_rows',{'batch_id':'eq.'+b,'select':'row_no,raw,decision,outcome,decided_by,unit_id','order':'row_no'},'admin'))
  self.assertEqual([(r['decision'],r['outcome']) for r in rowlog],[('hyvaksy','luotu_asiakas'),('hyvaksy','lisatty_yksikko'),(None,None)]); self.assertEqual(rowlog[0]['raw']['open_projects'],'3 projektia')

 def test_03_existing_customer_is_never_changed(self):
  org=must(read('crm_organizations',{'id':'eq.'+S['kunta'],'select':'*'},'editor'))[0]; n=no()
  b=must(start([raw('TESTI-Kunta / hyvinvointi',n,org['business_id'],'TESTI Heikki Myyjä')]))['batch_id']; S['batches'].append(b)
  res=must(apply(b,[{'row_no':2,'decision':'muuta','business_id':org['business_id'],'org_name':'TESTI-Korvattu nimi','org_owner_id':HEIKKI,'unit_name':'TESTI-Hyvinvointi','owner_id':HEIKKI}]))
  self.assertEqual(res['results'][0]['outcome'],'lisatty_yksikko'); self.assertEqual(res['created_organizations'],0)
  after=must(read('crm_organizations',{'id':'eq.'+S['kunta'],'select':'*'},'editor'))[0]
  self.assertEqual((after['name'],after['business_id'],after['owner_id'],after['updated_at']),(org['name'],org['business_id'],org['owner_id'],org['updated_at']))
  u=must(read('crm_org_units',{'source_customer_no':'eq.'+n,'select':'*'},'editor'))[0]; self.assertEqual((u['name'],u['owner_id'],u['organization_id']),('TESTI-Hyvinvointi',HEIKKI,S['kunta']))
  # An explicitly chosen customer works for a row without a business ID.
  n2=no(); b2=must(start([raw('TESTI-Kunta / tunnukseton',n2,'')]))['batch_id']; S['batches'].append(b2)
  self.assertEqual(must(apply(b2,[{'row_no':2,'decision':'muuta','organization_id':S['kunta'],'unit_name':'TESTI-Tunnukseton'}]))['results'][0]['outcome'],'lisatty_yksikko')

 def test_04_errors_and_skips_are_recorded_without_side_effects(self):
  good=business_id(); n=[no(),no(),no(),no()]
  b=must(start([raw('TESTI-Virhe 1',n[0],'0933845'),raw('TESTI-Virhe 2',n[1],good),raw('TESTI-Ohitettava',n[2],good),raw('TESTI-Numeroton','',good)]))['batch_id']; S['batches'].append(b)
  res=must(apply(b,[{'row_no':2,'decision':'hyvaksy','business_id':'0933845','org_name':'TESTI-Virhe 1','unit_name':'TESTI-Virhe 1'},
   {'row_no':3,'decision':'hyvaksy','business_id':good,'org_name':'TESTI-Virhe 2','unit_name':'TESTI-Virhe 2','owner_id':TRAINER},
   {'row_no':4,'decision':'ohita'},{'row_no':5,'decision':'hyvaksy','business_id':good,'org_name':'TESTI-Numeroton','unit_name':'TESTI-Numeroton'}]))
  self.assertEqual([(r['outcome'],r.get('error')) for r in res['results']],[('virhe','INVALID_BUSINESS_ID'),('virhe','INVALID_ACCOUNT_OWNER'),('ohitettu',None),('virhe','IMPORT_CUSTOMER_NO_REQUIRED')])
  self.assertEqual((res['created_organizations'],res['created_units']),(0,0)); self.assertEqual(must(read('crm_organizations',{'business_id':'eq.'+good,'select':'id'},'admin')),[])
  # A skipped or failed row can be corrected and approved later.
  fix=must(apply(b,[{'row_no':4,'decision':'hyvaksy','business_id':good,'org_name':'TESTI-Ohitettava','unit_name':'TESTI-Ohitettava'},{'row_no':3,'decision':'muuta','business_id':good,'org_name':'TESTI-Ohitettava','unit_name':'TESTI-Virhe 2'}]))
  self.assertEqual([r['outcome'] for r in fix['results']],['luotu_asiakas','lisatty_yksikko']); S['orgs'].add(fix['results'][0]['organization_id'])
  self.blocked(apply(b,[{'row_no':99,'decision':'hyvaksy'}]),'IMPORT_ROW_NOT_FOUND'); self.blocked(apply(b,[{'row_no':2,'decision':'poista'}]),'IMPORT_DECISION_INVALID')
  self.blocked(apply(b,[{'row_no':2,'decision':'ohita'}]*101),'IMPORT_BATCH_SIZE')

 def test_05_units_on_the_customer_card(self):
  org=S['kunta']; save=lambda id,exp,p,role='editor': call('crm_unit_save',{'p_id':id,'p_organization_id':org,'p_expected_updated_at':exp,'p':p},role)
  self.blocked(save(None,None,{'name':'TESTI-Kouluttajan yksikkö'},'trainer')); self.blocked(save(None,None,{'name':'TESTI-Anonyymi'},None)); self.blocked(save(None,None,{'name':''}),'UNIT_NAME_REQUIRED')
  self.blocked(save(None,None,{'name':'TESTI-Väärä vastaava','owner_id':TRAINER}),'INVALID_ACCOUNT_OWNER')
  uid=must(save(None,None,{'name':'TESTI-Käsin lisätty','owner_id':SATU})); u=must(read('crm_org_units',{'id':'eq.'+uid,'select':'*'},'editor'))[0]; self.assertEqual((u['source_system'],u['source_customer_no'],u['import_batch_id']),(None,None,None))
  self.blocked(save(uid,'2000-01-01T00:00:00Z',{'name':'TESTI-Vanha versio'}),'UNIT_CHANGED')
  self.blocked(save(uid,u['updated_at'],{'name':'TESTI-Käsin','customer_no':S['unit']['source_customer_no']}),'UNIT_SOURCE_TAKEN')
  must(save(uid,u['updated_at'],{'name':'TESTI-Käsin muokattu'})); self.assertEqual(must(read('crm_org_units',{'id':'eq.'+uid,'select':'name,owner_id'},'editor'))[0],{'name':'TESTI-Käsin muokattu','owner_id':None})
  self.blocked(call('crm_unit_delete',{'p_id':uid},'trainer')); must(call('crm_unit_delete',{'p_id':uid},'editor')); self.assertEqual(must(read('crm_org_units',{'id':'eq.'+uid,'select':'id'},'editor')),[])
  # An imported unit keeps its Severa number and is archived, never deleted.
  imp=must(read('crm_org_units',{'id':'eq.'+S['unit']['id'],'select':'*'},'editor'))[0]
  self.blocked(call('crm_unit_delete',{'p_id':imp['id']},'admin'),'UNIT_ARCHIVE_ONLY'); self.blocked(save(imp['id'],imp['updated_at'],{'name':imp['name'],'customer_no':no()}),'UNIT_SOURCE_LOCKED')
  must(save(imp['id'],imp['updated_at'],{'name':'TESTI-Kunta, keskushallinto','customer_no':imp['source_customer_no'],'owner_id':HEIKKI}))
  self.blocked(call('crm_unit_archive',{'p_id':imp['id'],'p_archive':True},'trainer')); must(call('crm_unit_archive',{'p_id':imp['id'],'p_archive':True},'editor'))
  a=must(read('crm_org_units',{'id':'eq.'+imp['id'],'select':'archived_at,name,source_customer_no'},'editor'))[0]; self.assertTrue(a['archived_at']); self.assertEqual(a['source_customer_no'],imp['source_customer_no'])
  must(call('crm_unit_archive',{'p_id':imp['id'],'p_archive':False},'editor')); self.assertIsNone(must(read('crm_org_units',{'id':'eq.'+imp['id'],'select':'archived_at'},'editor'))[0]['archived_at'])

 def test_06_search_finds_customer_by_unit_and_number(self):
  for q in (S['unit']['source_customer_no'],'keskushallinto'):
   hits=must(call('crm_find_organization_candidates',{'p_query':q},'editor')); self.assertEqual([x['id'] for x in hits],[S['kunta']],q)
  self.blocked(call('crm_find_organization_candidates',{'p_query':'keskushallinto'},'trainer'))

 def test_07_nothing_else_is_created(self):
  self.assertEqual({t:count(t) for t in self.before},self.before)

if __name__=='__main__': unittest.main(verbosity=1)
