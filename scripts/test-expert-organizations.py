"""Synthetic isolated-draft acceptance tests for organisations in the expert network: partner profiles, agreements, references,
admin-only commercial terms, a person's organisation relationships and the organisations of an assignment.
Never runs against a non-loopback backend; sends no email; every person and organisation in it is invented."""
import os, unittest, uuid, urllib.parse, random
import requests
BASE='http://127.0.0.1:8001'
if urllib.parse.urlparse(os.environ.get('SUPABASE_DB_URL','')).hostname not in ('127.0.0.1','localhost'):
 raise RuntimeError('Isolated database required; no writes performed')
if not requests.get(BASE+'/auth/v1/settings',headers={'apikey':os.environ['SUPABASE_ANON_KEY']}).json().get('mailer_autoconfirm'):
 raise RuntimeError('Sign-up here would send a confirmation email; refusing to run')
KEY=os.environ['SUPABASE_ANON_KEY']; SERVICE=os.environ['SUPABASE_SERVICE_ROLE_KEY']; RUN=uuid.uuid4().hex[:8]
def login(email,password):
 r=requests.post(BASE+'/auth/v1/token?grant_type=password',headers={'apikey':KEY},json={'email':email,'password':password});r.raise_for_status();return r.json()
T={n:login(e,p)['access_token'] for n,e,p in [('admin','admin-testi@example.com','Testi-Admin-2026'),('editor','satu-testi@example.com','Testi-Satu-2026'),('trainer','kouluttaja-testi@example.com','Testi-Kouluttaja-2026')]}
EDITOR='10000000-0000-4000-8000-000000000002'; SALES='10000000-0000-4000-8000-000000000001'
def signup(tag):
 r=requests.post(BASE+'/auth/v1/signup',headers={'apikey':KEY},json={'email':f'organisaatio-{tag}-{RUN}@example.com','password':'Koe-'+uuid.uuid4().hex});r.raise_for_status();j=r.json();T[tag]=j['access_token'];S['users'].append(j['user']['id'])
def h(role): return {'apikey':KEY,'Authorization':'Bearer '+(T[role] if role else KEY),'Content-Type':'application/json'}
def call(name,args,role): return requests.post(BASE+'/rest/v1/rpc/'+name,headers=h(role),json=args)
def read(table,params,role): return requests.get(BASE+'/rest/v1/'+table,headers=h(role),params=params)
def must(r):
 if not r.ok: raise AssertionError(str(r.status_code)+' '+r.text[:400])
 return r.json() if r.text else None
def service(method,path,**kw): return requests.request(method,BASE+path,headers={'apikey':SERVICE,'Authorization':'Bearer '+SERVICE,'Content-Type':'application/json','Prefer':'return=representation'},**kw)
def business_id():
 """A syntactically valid Finnish business ID that no real register lookup is made for."""
 while True:
  d=[9,9]+[random.randint(0,9) for _ in range(5)]; r=sum(a*b for a,b in zip(d,[7,9,10,5,8,4,2]))%11
  if r!=1: return ''.join(map(str,d))+'-'+str(0 if r==0 else 11-r)
def member(tag,name):
 """An invented person who applies through the portal and is approved into the network."""
 signup(tag); eid=must(call('exp_portal_start',{'p_name':name},tag))
 must(call('exp_portal_save_profile',{'p':{'name':name,'region':'Uusimaa','delivery_modes':['lähi'],'languages':['suomi']}},tag)); must(call('exp_portal_save_skills',{'p':{'skills':[],'specialties':'Koevalmennus'}},tag))
 must(call('exp_portal_submit',{'p_consent':True},tag)); must(call('exp_staff_review',{'p_id':eid,'p_updated_at':None,'p_action':'approve','p_note':None},'editor')); return eid
S={'orgs':[],'users':[]}
TABLES=['exp_org_partners','exp_org_agreements','exp_org_references','exp_expert_affiliations','exp_org_commercial_terms']
def aff(role,**p): return call('exp_affiliation_save',{'p':p},role)
def row(table,id): return must(read(table,{'id':'eq.'+id,'select':'*'},'editor'))[0]

class ExpertOrganizations(unittest.TestCase):
 @classmethod
 def tearDownClass(cls):
  # Remove only what this run created, by the ids it got back, so the draft's example data stays as it was.
  if 'delivery' in S: service('DELETE','/rest/v1/prod_deliveries',params={'id':'eq.'+S['delivery']})
  for k in ('a','b'):
   if k in S: service('DELETE','/rest/v1/exp_expert_affiliations',params={'expert_id':'eq.'+S[k]})
  for o in S['orgs']:
   for t in ('exp_expert_affiliations','exp_org_commercial_terms','exp_org_references','exp_org_agreements','exp_org_partners'): service('DELETE','/rest/v1/'+t,params={'organization_id':'eq.'+o})
   service('DELETE','/rest/v1/crm_organizations',params={'id':'eq.'+o})
  for k in ('a','b'):
   if k in S: service('DELETE','/rest/v1/exp_experts',params={'id':'eq.'+S[k]})
  for u in S['users']: service('DELETE','/auth/v1/admin/users/'+u)
 def blocked(self,r,code=None):
  self.assertFalse(r.ok,r.text[:200])
  if code: self.assertIn(code,r.text)
 def empty(self,r,what=''): self.assertTrue((not r.ok) or r.json()==[],what+' '+r.text[:200])

 def test_01_one_shared_organisation_register(self):
  before=must(read('crm_organizations',{'select':'id,name,business_id,country_code'},'editor')); self.assertTrue(all(o['country_code']=='FI' for o in before if o['business_id']))
  S['bid']=business_id(); save=lambda p,role='editor': call('exp_org_partner_save',{'p':p},role)
  out=must(save({'name':'TESTI Kumppani Oy '+RUN,'country_code':'FI','business_id':S['bid'],'relations':['kumppani']})); S['fi']=out['id']; S['orgs'].append(out['id']); self.assertFalse(out['existing'])
  again=must(save({'name':'TESTI Sama Yritys Toisella Nimellä','country_code':'FI','business_id':S['bid'].replace('-',''),'relations':['kumppani','alihankkija']}))  # the same business ID is never stored twice
  self.assertEqual((again['id'],again['existing']),(S['fi'],True)); self.assertEqual(len(must(read('crm_organizations',{'business_id':'eq.'+S['bid'],'select':'id,name'},'editor'))),1)
  self.assertEqual(sorted(must(read('exp_org_partners',{'organization_id':'eq.'+S['fi'],'select':'relations'},'editor'))[0]['relations']),['alihankkija','kumppani'])
  self.blocked(save({'name':'TESTI Ilman Tunnusta Oy','country_code':'FI','relations':['kumppani']}),'INVALID_BUSINESS_ID'); self.blocked(save({'name':'TESTI Väärä Tunnus Oy','country_code':'FI','business_id':'1234567-8','relations':[]}),'INVALID_BUSINESS_ID')
  self.blocked(save({'organization_id':S['fi'],'relations':['ryhmittymän jäsen']}),'EXP_INVALID')  # a procurement role is not a permanent property of an organisation
  out=must(save({'name':'TESTI Utländsk AB '+RUN,'country_code':'se','foreign_registration_id':'SE-'+RUN,'relations':['alihankkija']})); S['se']=out['id']; S['orgs'].append(out['id'])
  o=must(read('crm_organizations',{'id':'eq.'+S['se'],'select':'business_id,country_code,foreign_registration_id'},'editor'))[0]; self.assertEqual(o,{'business_id':None,'country_code':'SE','foreign_registration_id':'SE-'+RUN})
  self.assertEqual(must(save({'name':'TESTI Sama Ulkomainen','country_code':'SE','foreign_registration_id':'se-'+RUN}))['id'],S['se'])
  r=service('PATCH','/rest/v1/crm_organizations',params={'id':'eq.'+S['se']},json={'business_id':S['bid']}); self.assertFalse(r.ok,'a foreign organisation never carries a Finnish business ID')
  # The existing customer functions still work, and a customer created there can become a partner without a copy.
  made=must(call('crm_create_organization',{'p_name':'TESTI Asiakas Oy '+RUN,'p_business_id':business_id(),'p_owner_id':None,'p_contact':None,'p_op_key':'koe-org-'+RUN},'editor')); cid=made.get('organization_id') or made.get('id'); self.assertTrue(cid,made); S['orgs'].append(cid)
  self.assertEqual(must(save({'organization_id':cid,'relations':['alihankkija'],'state':'aktiivinen','valid_from':'2026-01-01','service_areas':['Valmennus','Valmennus',' ']}))['id'],cid)
  self.assertEqual(must(read('exp_org_partners',{'organization_id':'eq.'+cid,'select':'state,service_areas'},'editor'))[0],{'state':'aktiivinen','service_areas':['Valmennus']})
  self.blocked(save({'organization_id':cid,'valid_from':'2026-05-01','valid_to':'2026-04-01'}),'EXP_INVALID'); self.blocked(save({'organization_id':str(uuid.uuid4()),'relations':[]}),'EXP_NOT_FOUND')

 def test_02_own_legal_entities_and_commercial_terms_are_admin_only(self):
  self.blocked(call('exp_org_partner_save',{'p':{'organization_id':S['fi'],'own_entity':True}},'editor'),'EXP_ADMIN_ONLY')
  must(call('exp_org_partner_save',{'p':{'organization_id':S['se'],'own_entity':True}},'admin')); must(call('exp_org_partner_save',{'p':{'organization_id':S['se'],'note':'koe'}},'editor'))  # an editor's edit keeps the flag
  self.assertTrue(must(read('exp_org_partners',{'organization_id':'eq.'+S['se'],'select':'own_entity'},'editor'))[0]['own_entity'])
  terms={'organization_id':S['fi'],'day_rate':1000,'contract_ref':'KOE-'+RUN}
  for role in ['editor','trainer',None]: self.assertFalse(requests.post(BASE+'/rest/v1/exp_org_commercial_terms',headers=h(role),json=terms).ok,role)
  self.assertTrue(requests.post(BASE+'/rest/v1/exp_org_commercial_terms',headers=h('admin'),json=terms).ok)
  self.assertEqual(len(must(read('exp_org_commercial_terms',{'organization_id':'eq.'+S['fi'],'select':'id'},'admin'))),1); self.empty(read('exp_org_commercial_terms',{'select':'*'},'editor'),'editor commercial')
  S['ag']=must(call('exp_org_agreement_save',{'p':{'organization_id':S['fi'],'kind':'alihankintasopimus','title':'TESTI sopimus '+RUN,'own_entity_id':S['se'],'valid_from':'2026-01-01','valid_to':'2026-12-31'}},'editor'))
  self.blocked(call('exp_org_agreement_save',{'p':{'organization_id':S['se'],'kind':'muu','title':'x','own_entity_id':S['fi']}},'editor'),'EXP_INVALID')  # the KeudaPRO party must be one of its own legal entities
  self.blocked(call('exp_org_agreement_save',{'p':{'organization_id':S['fi'],'kind':'kauppakirja','title':'x'}},'editor'),'EXP_INVALID')

 def test_03_roles_without_staff_rights_see_and_change_nothing(self):
  S['a']=member('a','TESTI Asiantuntija A '+RUN); S['b']=member('b','TESTI Asiantuntija B '+RUN)
  for role in [None,'trainer','a']:
   for t in TABLES: self.empty(read(t,{'select':'*'},role),f'{role} {t}')
   for t in ['exp_org_partners','exp_expert_affiliations','exp_org_references','exp_org_agreements']: self.assertFalse(requests.post(BASE+'/rest/v1/'+t,headers=h(role),json={'organization_id':S['fi'],'expert_id':S['a'],'kind':'muu','title':'x'}).ok,f'{role} insert {t}')
   self.blocked(call('exp_org_partner_save',{'p':{'organization_id':S['fi'],'state':'päättynyt'}},role)); self.blocked(aff(role,expert_id=S['a'],organization_id=S['fi'],kind='yrittäjä'))
   self.blocked(call('exp_affiliation_confirm',{'p_id':str(uuid.uuid4()),'p_confirmed':True,'p_authority':'sitoumukset','p_note':'koe'},role)); self.blocked(call('exp_org_reference_save',{'p':{'organization_id':S['fi'],'title':'x'}},role))
   self.blocked(call('exp_org_agreement_remove',{'p_id':S['ag']},role)); self.blocked(call('exp_assignment_set_orgs',{'p_id':str(uuid.uuid4()),'p_performing':S['fi'],'p_billing':None},role)); self.blocked(call('exp_portal_affiliations',{'p_expert':S['b']},role))
  for role in ['editor','admin']:  # staff read, but no role writes the tables directly
   for t in TABLES[:4]: self.assertTrue(read(t,{'select':'id','limit':'1'},role).ok,t)
   self.assertFalse(requests.post(BASE+'/rest/v1/exp_expert_affiliations',headers=h(role),json={'organization_id':S['fi'],'expert_id':S['a'],'kind':'työsuhde','confirmed_at':'2026-01-01T00:00:00Z','confirmed_by':EDITOR,'confirm_note':'ohitus'}).ok,role)
   r=requests.patch(BASE+'/rest/v1/exp_org_partners',headers={**h(role),'Prefer':'return=representation'},params={'organization_id':'eq.'+S['fi']},json={'own_entity':True}); self.assertTrue((not r.ok) or r.json()==[],role)

 def test_04_relationships_are_time_limited_entered_and_confirmed_by_staff(self):
  S['f1']=must(aff('editor',expert_id=S['a'],organization_id=S['fi'],kind='alihankinta',valid_from='2026-01-01',invoices=True)); S['f2']=must(aff('editor',expert_id=S['a'],organization_id=S['se'],kind='työsuhde',valid_from='2024-01-01',valid_to='2025-12-31'))
  f=row('exp_expert_affiliations',S['f1']); self.assertEqual((f['confirmed_at'],f['authority']),(None,'ei'))  # nothing is confirmed by being entered
  self.blocked(aff('editor',expert_id=S['a'],organization_id=S['fi'],kind='omistaja'),'EXP_INVALID'); self.blocked(aff('editor',expert_id=S['a'],organization_id=S['fi'],kind='muu',valid_from='2026-05-01',valid_to='2026-01-01'),'EXP_INVALID')
  confirm=lambda role,ok=True,authority='ei',note='Koe: sopimus nähty',id=None: call('exp_affiliation_confirm',{'p_id':id or S['f1'],'p_confirmed':ok,'p_authority':authority,'p_note':note},role)
  self.blocked(confirm('editor',note=' '),'EXP_REASON_REQUIRED'); self.blocked(confirm('editor',authority='sitoumukset'),'EXP_ADMIN_ONLY'); self.blocked(confirm('admin',ok=False,authority='tiedot'),'EXP_ADMIN_ONLY')
  must(confirm('editor')); f=row('exp_expert_affiliations',S['f1']); self.assertEqual((f['confirmed_by'],f['confirm_note'],f['authority']),(EDITOR,'Koe: sopimus nähty','ei'))
  must(confirm('admin',authority='sitoumukset')); self.assertEqual(row('exp_expert_affiliations',S['f1'])['authority'],'sitoumukset')
  must(aff('editor',id=S['f1'],kind='alihankinta',valid_from='2026-01-01',valid_to='2027-12-31',invoices=True)); f=row('exp_expert_affiliations',S['f1']); self.assertTrue(f['confirmed_at'] and f['authority']=='sitoumukset','an end date keeps the confirmation')
  self.blocked(aff('editor',id=S['f1'],organization_id=S['se'],kind='alihankinta'),'EXP_AFFILIATION_FIXED'); self.blocked(aff('editor',id=S['f1'],expert_id=S['b'],kind='alihankinta'),'EXP_AFFILIATION_FIXED')
  self.blocked(call('exp_affiliation_remove',{'p_id':S['f1']},'editor'),'EXP_AFFILIATION_IN_USE')
  must(aff('editor',id=S['f1'],kind='yrittäjä',valid_from='2026-01-01',valid_to='2027-12-31',invoices=True)); f=row('exp_expert_affiliations',S['f1']); self.assertEqual((f['confirmed_at'],f['confirmed_by'],f['authority']),(None,None,'ei'))  # a changed fact is confirmed again
  must(confirm('editor')); extra=must(aff('editor',expert_id=S['b'],organization_id=S['fi'],kind='muu')); must(call('exp_affiliation_remove',{'p_id':extra},'editor')); self.assertEqual(must(read('exp_expert_affiliations',{'id':'eq.'+extra,'select':'id'},'editor')),[])

 def test_05_expert_sees_only_own_relationships_and_cannot_change_them(self):
  mine=must(call('exp_portal_me',{},'a'))['affiliations']; self.assertEqual(sorted((x['organization'],x['kind'],x['confirmed']) for x in mine),sorted([('TESTI Kumppani Oy '+RUN,'yrittäjä',True),('TESTI Utländsk AB '+RUN,'työsuhde',False)]))
  self.assertFalse(any(k in x for x in mine for k in ('confirm_note','confirmed_by','note','id','organization_id')),'no staff notes or ids in the portal')
  self.assertEqual(must(call('exp_portal_me',{},'b'))['affiliations'],[]); self.assertEqual(must(call('exp_portal_me',{},'trainer')).get('affiliations'),[])
  self.blocked(aff('a',id=S['f1'],kind='yrittäjä',valid_to='2030-01-01')); self.blocked(call('exp_affiliation_remove',{'p_id':S['f2']},'a'))

 def test_06_reference_is_reported_until_staff_verify_it(self):
  rid=must(call('exp_org_reference_save',{'p':{'organization_id':S['fi'],'title':'TESTI referenssi '+RUN,'customer_name':'TESTI Tilaaja','started_on':'2025-01-01','ended_on':'2025-06-30'}},'editor'))
  self.assertEqual(row('exp_org_references',rid)['state'],'ilmoitettu'); verify=lambda state,note: call('exp_org_reference_verify',{'p_id':rid,'p_state':state,'p_note':note},'editor')
  self.blocked(verify('varmennettu',''),'EXP_REASON_REQUIRED'); self.blocked(verify('hyväksytty','x'),'EXP_INVALID'); must(verify('varmennettu','Koe: tilaajan todistus nähty'))
  r=row('exp_org_references',rid); self.assertEqual((r['state'],r['verified_by']),('varmennettu',EDITOR))
  must(call('exp_org_reference_save',{'p':{'id':rid,'title':'TESTI referenssi muutettu '+RUN}},'editor')); r=row('exp_org_references',rid); self.assertEqual((r['state'],r['verified_by'],r['verify_note']),('ilmoitettu',None,None))
  must(call('exp_org_reference_remove',{'p_id':rid},'editor'))

 def test_07_assignment_names_performing_and_billing_organisation(self):
  tpl=service('GET','/rest/v1/prod_templates',params={'select':'key','limit':'1'}).json()[0]['key']
  d=service('POST','/rest/v1/prod_deliveries',json={'title':'KOE toteutus '+RUN,'template_key':tpl,'production_owner_id':EDITOR,'sales_owner_id':SALES,'offering_group':'koe-'+RUN}); self.assertTrue(d.ok,d.text[:300]); S['delivery']=d.json()[0]['id']
  s=service('POST','/rest/v1/prod_sessions',json={'delivery_id':S['delivery'],'seq':1,'title':'KOE koulutuskerta','starts_at':'2027-02-01T08:00:00+02:00','ends_at':'2027-02-01T15:00:00+02:00'}); self.assertTrue(s.ok,s.text[:300])
  a=service('POST','/rest/v1/exp_assignments',json={'session_id':s.json()[0]['id'],'expert_id':S['a'],'requested_by':EDITOR}); self.assertTrue(a.ok,a.text[:300]); aid=a.json()[0]['id']
  orgs=lambda p,b,role='editor': call('exp_assignment_set_orgs',{'p_id':aid,'p_performing':p,'p_billing':b},role)
  self.blocked(orgs(S['se'],None),'EXP_AFFILIATION_REQUIRED')  # ended in 2025 and never confirmed
  self.blocked(orgs(None,S['fi']),'EXP_INVALID'); self.blocked(orgs(S['orgs'][-1],None),'EXP_AFFILIATION_REQUIRED')  # no relationship with that organisation at all
  must(orgs(S['fi'],S['fi'])); x=must(read('exp_assignments',{'id':'eq.'+aid,'select':'performing_org_id,billing_org_id'},'editor'))[0]; self.assertEqual(x,{'performing_org_id':S['fi'],'billing_org_id':S['fi']})
  must(call('exp_affiliation_confirm',{'p_id':S['f1'],'p_confirmed':False,'p_authority':'ei','p_note':None},'editor')); self.blocked(orgs(S['fi'],None),'EXP_AFFILIATION_REQUIRED')  # an unconfirmed relationship is never used
  self.blocked(call('exp_affiliation_remove',{'p_id':S['f1']},'editor'),'EXP_AFFILIATION_IN_USE'); must(orgs(None,None))
if __name__=='__main__': unittest.main(verbosity=2)
