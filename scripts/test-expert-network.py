"""Synthetic isolated-draft acceptance tests for the expert network. Never runs against a non-loopback backend; sends no email."""
import os, unittest, uuid, urllib.parse, datetime
import requests
BASE='http://127.0.0.1:8001'
if urllib.parse.urlparse(os.environ.get('SUPABASE_DB_URL','')).hostname not in ('127.0.0.1','localhost'):
 raise RuntimeError('Isolated database required; no writes performed')
if not requests.get(BASE+'/auth/v1/settings',headers={'apikey':os.environ['SUPABASE_ANON_KEY']}).json().get('mailer_autoconfirm'):
 raise RuntimeError('Sign-up here would send a confirmation email; refusing to run')
KEY=os.environ['SUPABASE_ANON_KEY']; SERVICE=os.environ['SUPABASE_SERVICE_ROLE_KEY']; RUN=uuid.uuid4().hex[:8]
def login(email,password):
 r=requests.post(BASE+'/auth/v1/token?grant_type=password',headers={'apikey':KEY},json={'email':email,'password':password});r.raise_for_status();return r.json()
T={n:login(e,p)['access_token'] for n,e,p in [('admin','admin-testi@example.com','Testi-Admin-2026'),('heikki','heikki-testi@example.com','Testi-Heikki-2026'),('satu','satu-testi@example.com','Testi-Satu-2026'),('trainer','kouluttaja-testi@example.com','Testi-Kouluttaja-2026')]}
SATU='10000000-0000-4000-8000-000000000002'; TRAINER_USER='10000000-0000-4000-8000-000000000003'; LEAD='14000000-0000-4000-8000-000000000001'
def signup(tag):
 r=requests.post(BASE+'/auth/v1/signup',headers={'apikey':KEY},json={'email':f'verkosto-{tag}-{RUN}@example.com','password':'Koe-'+uuid.uuid4().hex});r.raise_for_status();j=r.json();T[tag]=j['access_token'];return j['user']['id']
def h(role): return {'apikey':KEY,'Authorization':'Bearer '+(T[role] if role else KEY),'Content-Type':'application/json'}
def call(name,args,role): return requests.post(BASE+'/rest/v1/rpc/'+name,headers=h(role),json=args)
def read(table,params,role): return requests.get(BASE+'/rest/v1/'+table,headers=h(role),params=params)
def must(r):
 if not r.ok: raise AssertionError(str(r.status_code)+' '+r.text[:400])
 return r.json() if r.text else None
def me(role): return must(call('exp_portal_me',{},role))
def row(eid): return must(read('exp_experts',{'id':'eq.'+eid,'select':'*'},'satu'))[0]
def review(eid,action,note=None,role='satu'): return call('exp_staff_review',{'p_id':eid,'p_updated_at':row(eid)['updated_at'],'p_action':action,'p_note':note},role)
SKILL=must(read('exp_skills',{'select':'id','limit':'1'},'satu'))[0]['id']
PROFILE={'name':'Koe Hakija','phone':'+358 40 000 0000','region':'Uusimaa','organization':'Koe Oy','delivery_modes':['etä'],'languages':['suomi'],'capacity_note':'2 pv/kk','open_to_work':True}
SKILLS={'skills':[{'skill_id':SKILL,'level':2}],'specialties':'Koeosaaminen','qualifications':'KM 2020','experience':'5 v','industries':'Palvelut','audiences':'Esihenkilöt'}
S={}
class ExpertNetwork(unittest.TestCase):
 @classmethod
 def tearDownClass(cls):
  # Leave the draft's example data as it was: remove only what this run created, by the ids it got back.
  for rid in S.get('res',[]): call('company_trainer_remove',{'p_resource':rid},'heikki')
  for k in ('a','b','x'):
   if k in S: requests.delete(BASE+'/rest/v1/exp_experts',headers={'apikey':SERVICE,'Authorization':'Bearer '+SERVICE},params={'id':'eq.'+S[k]})
 def blocked(self,r,code=None):
  self.assertFalse(r.ok,r.text[:200])
  if code: self.assertIn(code,r.text)
 def test_01_anonymous_sees_nothing(self):
  self.blocked(call('exp_portal_me',{},None)); self.blocked(call('exp_invite_accept',{'p_token':'x'*48},None))
  for t in ['exp_experts','exp_invites','exp_expert_skills','exp_availability','exp_commercial_terms']:
   r=read(t,{'select':'*'},None); self.assertTrue((not r.ok) or r.json()==[],t)
 def test_02_applicant_registers_and_owns_one_profile(self):
  S['a_user']=signup('a'); self.assertIsNone(me('a')['profile'])
  S['a']=must(call('exp_portal_start',{'p_name':'Koe Hakija'},'a')); self.assertEqual(must(call('exp_portal_start',{'p_name':'Toinen'},'a')),S['a'])
  p=me('a')['profile']; self.assertEqual((p['review_state'],p['status'],p['kind']),('keskeneräinen','passiivinen','ulkoinen'))
  self.assertEqual(must(read('user_roles',{'select':'role'},'a')),[])
 def test_03_applicant_cannot_read_registry_or_use_staff_tools(self):
  for t in ['exp_experts','exp_invites','exp_expert_skills','exp_availability','exp_commercial_terms','staff_profiles','booking_requests','prod_training_resources']:
   r=read(t,{'select':'*'},'a'); self.assertTrue((not r.ok) or r.json()==[],t)
  r=requests.patch(BASE+'/rest/v1/exp_experts',headers={**h('a'),'Prefer':'return=representation'},params={'id':'eq.'+S['a']},json={'review_state':'hyväksytty','status':'aktiivinen'}); self.assertTrue((not r.ok) or r.json()==[])
  self.assertEqual(row(S['a'])['review_state'],'keskeneräinen')
  self.blocked(call('exp_staff_review',{'p_id':S['a'],'p_updated_at':None,'p_action':'approve','p_note':None},'a'),'EXP_FORBIDDEN')
  self.blocked(call('exp_staff_verify',{'p_id':S['a'],'p_updated_at':None,'p_note':''},'a'),'EXP_FORBIDDEN'); self.blocked(call('exp_staff_invite',{'p_id':S['a']},'a'),'EXP_FORBIDDEN')
  self.blocked(call('exp_staff_delete',{'p_id':S['a']},'a'),'EXP_FORBIDDEN'); self.blocked(call('exp_staff_set_status',{'p_id':S['a'],'p_updated_at':None,'p_status':'aktiivinen'},'a'),'EXP_FORBIDDEN')
  self.blocked(call('exp_portal_availability_add',{'p_kind':'käytettävissä','p_starts':'2027-01-01T00:00:00Z','p_ends':'2027-01-02T00:00:00Z','p_note':''},'a'),'EXP_NOT_APPROVED')
 def test_04_application_needs_content_and_consent(self):
  self.blocked(call('exp_portal_submit',{'p_consent':False},'a'),'EXP_CONSENT'); self.blocked(call('exp_portal_submit',{'p_consent':True},'a'),'EXP_INCOMPLETE')
  must(call('exp_portal_save_profile',{'p':PROFILE},'a')); self.assertEqual(must(call('exp_portal_save_skills',{'p':SKILLS},'a')),[])
  self.blocked(call('exp_portal_save_profile',{'p':{**PROFILE,'delivery_modes':['posti']}},'a'),'EXP_INVALID')
  must(call('exp_portal_submit',{'p_consent':True},'a')); p=me('a')['profile']; self.assertEqual(p['review_state'],'saapunut'); self.assertIsNotNone(p['consent_at'])
  self.blocked(call('exp_portal_submit',{'p_consent':True},'a'),'EXP_STATE')
 def test_05_staff_handles_the_application(self):
  S['b_user']=signup('b'); S['b']=must(call('exp_portal_start',{'p_name':'Koe Kesken'},'b'))
  self.blocked(review(S['b'],'approve'),'EXP_STATE'); self.blocked(review(S['a'],'approve',role='trainer'),'EXP_FORBIDDEN')
  self.blocked(call('exp_staff_review',{'p_id':S['a'],'p_updated_at':'2020-01-01T00:00:00Z','p_action':'take','p_note':None},'satu'),'EXP_STALE')
  self.assertEqual(must(review(S['a'],'take')),'tarkistuksessa'); self.blocked(review(S['a'],'request',' '),'EXP_NOTE_REQUIRED')
  self.assertEqual(must(review(S['a'],'request','Lisää pätevyyden vuosi')),'täydennettävä')
  p=me('a')['profile']; self.assertEqual((p['review_state'],p['review_note']),('täydennettävä','Lisää pätevyyden vuosi'))
  self.blocked(call('exp_staff_set_status',{'p_id':S['a'],'p_updated_at':None,'p_status':'aktiivinen'},'satu'),'EXP_NOT_APPROVED')
  r=requests.patch(BASE+'/rest/v1/exp_experts',headers=h('satu'),params={'id':'eq.'+S['a']},json={'status':'aktiivinen'}); self.assertFalse(r.ok)
  must(call('exp_portal_submit',{'p_consent':True},'a')); self.assertEqual(must(review(S['a'],'approve')),'hyväksytty')
  e=row(S['a']); self.assertEqual((e['status'],e['review_state'],e['user_id'],e['portal_user_id']),('aktiivinen','hyväksytty',None,S['a_user']))
 def test_06_approved_expert_gets_availability_and_recheck(self):
  aid=must(call('exp_portal_availability_add',{'p_kind':'käytettävissä','p_starts':'2027-01-01T00:00:00Z','p_ends':'2027-02-01T00:00:00Z','p_note':'Arkisin'},'a'))
  self.assertEqual(len(me('a')['availability']),1); self.blocked(call('exp_portal_availability_remove',{'p_id':aid},'b'),'EXP_NOT_APPROVED')
  self.assertEqual(must(call('exp_portal_save_skills',{'p':{**SKILLS,'experience':'6 v'}},'a')),[])
  self.assertEqual(must(call('exp_portal_save_skills',{'p':{**SKILLS,'qualifications':'KM 2020, AmO 2024','skills':[{'skill_id':SKILL,'level':3}]}},'a')),['osaamisalat','tutkinnot ja pätevyydet'])
  e=row(S['a']); self.assertEqual((e['review_state'],e['status']),('hyväksytty','aktiivinen')); self.assertEqual(sorted(e['recheck_fields']),['osaamisalat','tutkinnot ja pätevyydet']); self.assertIsNotNone(e['recheck_since'])
  must(call('exp_staff_verify',{'p_id':S['a'],'p_updated_at':e['updated_at'],'p_note':'Todistus nähty'},'satu')); e=row(S['a']); self.assertEqual(e['recheck_fields'],[]); self.assertEqual(e['verified_by'],SATU)
  must(call('exp_portal_availability_remove',{'p_id':aid},'a')); self.assertEqual(me('a')['availability'],[])
 def test_07_commercial_terms_are_admin_only(self):
  r=requests.post(BASE+'/rest/v1/exp_commercial_terms',headers=h('satu'),json={'expert_id':S['a'],'day_rate':900}); self.assertFalse(r.ok)
  r=requests.post(BASE+'/rest/v1/exp_commercial_terms',headers=h('admin'),json={'expert_id':S['a'],'day_rate':987.5,'note':'Koehinta'}); self.assertTrue(r.ok,r.text)
  self.assertEqual(len(must(read('exp_commercial_terms',{'expert_id':'eq.'+S['a'],'select':'id'},'admin'))),1)
  for role in ['satu','a','trainer']: self.assertEqual(must(read('exp_commercial_terms',{'select':'id'},role)),[],role)
  text=call('exp_portal_me',{},'a').text; self.assertNotIn('987',text); self.assertNotIn('Koehinta',text); self.assertNotIn('verification_note',text); self.assertNotIn('verified_by',text)
 def test_08_invitation_links_once_and_never_by_email(self):
  r=requests.post(BASE+'/rest/v1/exp_experts',headers={**h('satu'),'Prefer':'return=representation'},json={'name':'Koe Kutsuttu '+RUN,'email':f'verkosto-c-{RUN}@example.com','region':'','kind':'ulkoinen','user_id':None}); S['x']=must(r)[0]['id']
  self.assertEqual((row(S['x'])['review_state'],row(S['x'])['status']),('hyväksytty','aktiivinen'))
  S['c_user']=signup('c'); self.assertIsNone(me('c')['profile'])  # same email as the registry row, yet nothing is linked
  old=must(call('exp_staff_invite',{'p_id':S['x']},'satu')); token=must(call('exp_staff_invite',{'p_id':S['x']},'satu')); self.assertRegex(token,'^[a-f0-9]{48}$')
  self.blocked(call('exp_invite_accept',{'p_token':old},'c'),'EXP_INVITE_INVALID'); self.blocked(call('exp_invite_accept',{'p_token':token},'a'),'EXP_INVITE_OTHER_PROFILE')
  self.assertEqual(must(call('exp_invite_accept',{'p_token':token},'c')),S['x']); self.assertEqual(me('c')['profile']['id'],S['x'])
  signup('d'); self.blocked(call('exp_invite_accept',{'p_token':token},'d'),'EXP_INVITE_INVALID')
  e=row(S['x']); self.assertEqual((e['user_id'],e['portal_user_id']),(None,S['c_user'])); self.blocked(call('exp_staff_invite',{'p_id':S['x']},'satu'),'EXP_ALREADY_LINKED')
  self.assertEqual(must(read('user_roles',{'select':'role'},'c')),[]); self.blocked(call('exp_portal_start',{'p_name':'Admin'},'admin'),'EXP_STAFF_USE_INVITE')
  self.assertFalse(read('exp_invites',{'expert_id':'eq.'+S['x'],'select':'token_hash'},'satu').ok); self.assertFalse(read('exp_invites',{'select':'token_hash'},'admin').ok)
  self.assertEqual(len(must(read('exp_invites',{'expert_id':'eq.'+S['x'],'select':'id,expires_at,used_at,revoked_at'},'satu'))),2)
 def test_09_workspace_trainer_keeps_own_profile_without_new_identity(self):
  p=me('trainer')['profile']; self.assertEqual(p['name'],'Kouluttaja Testi'); self.assertEqual(must(call('exp_portal_start',{'p_name':'Kaksoiskappale'},'trainer')),p['id'])
 def test_10_training_choices_follow_approval_and_keep_links(self):
  cur=must(read('booking_requests',{'id':'eq.'+LEAD,'select':'company_programme_id'},'heikki'))[0]['company_programme_id']
  year=datetime.date.today().year+1
  if not cur:
   r=call('company_programme_save',{'p_case':LEAD,'p_expected':None,'p_programme':{'year':year,'text':'Koeohjelma asiantuntijaverkoston testiin','startsAt':f'{year}-03-02T07:00:00Z','endsAt':f'{year}-03-02T14:00:00Z','trainers':[]},'p_capacity':{},'p_resources':[],'p_resource_verified':False,'p_receiver':SATU,'p_trainer':None,'p_source':None},'heikki'); must(r)
  self.blocked(call('company_trainer_add',{'p_case':LEAD,'p_trainer':S['b'],'p_role':'kouluttaja'},'heikki'),'COMPANY_RESPONSIBILITIES_INVALID')  # unsent application
  must(call('company_trainer_add',{'p_case':LEAD,'p_trainer':S['x'],'p_role':'kouluttaja'},'heikki'))  # approved, portal-linked: still chosen by registry id
  must(call('company_trainer_add',{'p_case':LEAD,'p_trainer':S['a'],'p_role':'apukouluttaja'},'heikki'))
  r=call('company_trainer_add',{'p_case':LEAD,'p_trainer':TRAINER_USER,'p_role':'apukouluttaja'},'heikki'); self.assertTrue(r.ok or 'COMPANY_TRAINER_DUPLICATE' in r.text,r.text)  # account-linked trainer still works
  if r.ok: S.setdefault('res',[]).append(r.json())
  must(call('exp_staff_set_status',{'p_id':S['x'],'p_updated_at':None,'p_status':'passiivinen'},'satu'))
  rows=must(read('prod_training_resources',{'case_lead_id':'eq.'+LEAD,'select':'trainer_ref,label'},'heikki')); self.assertIn(S['x'],[x['trainer_ref'] for x in rows]); self.assertIn('Koe Kutsuttu '+RUN,[x['label'] for x in rows])
  self.blocked(call('company_trainer_add',{'p_case':LEAD,'p_trainer':S['x'],'p_role':'kouluttaja'},'satu'))
  for ref in (S['x'],S['a']):
   rid=must(read('prod_training_resources',{'case_lead_id':'eq.'+LEAD,'trainer_ref':'eq.'+ref,'select':'id'},'heikki'))[0]['id']; S.setdefault('res',[]).append(rid)
 def test_11_delete_only_unapproved_and_unreferenced(self):
  self.blocked(call('exp_staff_delete',{'p_id':S['a']},'satu'),'EXP_DELETE_APPROVED')
  for role in ('satu','admin'):
   self.blocked(requests.delete(BASE+'/rest/v1/exp_experts',headers=h(role),params={'id':'eq.'+S['a']}),'EXP_DELETE_APPROVED')
   self.blocked(requests.patch(BASE+'/rest/v1/exp_experts',headers=h(role),params={'id':'eq.'+S['b']},json={'portal_user_id':S['a_user']}),'EXP_PROTECTED_FIELD')
   self.blocked(requests.patch(BASE+'/rest/v1/exp_experts',headers=h(role),params={'id':'eq.'+S['b']},json={'review_state':'hyväksytty'}),'EXP_PROTECTED_FIELD')
  self.assertIsNotNone(row(S['a'])); self.assertTrue(requests.patch(BASE+'/rest/v1/exp_experts',headers=h('satu'),params={'id':'eq.'+S['a']},json={'phone':'+358 40 999 0000'}).ok)
  must(call('exp_portal_save_profile',{'p':PROFILE},'b')); must(call('exp_portal_save_skills',{'p':SKILLS},'b')); must(call('exp_portal_submit',{'p_consent':True},'b'))
  self.assertEqual(must(review(S['b'],'reject','Ei vastaa tarvetta')),'hylätty'); self.blocked(call('exp_portal_save_profile',{'p':PROFILE},'b'),'EXP_LOCKED')
  self.assertEqual(me('b')['profile']['review_note'],'Ei vastaa tarvetta'); must(call('exp_staff_delete',{'p_id':S['b']},'satu')); self.assertIsNone(me('b')['profile'])
if __name__=='__main__': unittest.main(verbosity=1)
