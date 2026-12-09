"""Synthetic isolated-draft acceptance tests for service-specific expert requirements, evidence and the approval register.
Never runs against a non-loopback backend; sends no email; every person in it is invented."""
import os, unittest, uuid, urllib.parse, datetime
import requests
BASE='http://127.0.0.1:8001'
if urllib.parse.urlparse(os.environ.get('SUPABASE_DB_URL','')).hostname not in ('127.0.0.1','localhost'):
 raise RuntimeError('Isolated database required; no writes performed')
if not requests.get(BASE+'/auth/v1/settings',headers={'apikey':os.environ['SUPABASE_ANON_KEY']}).json().get('mailer_autoconfirm'):
 raise RuntimeError('Sign-up here would send a confirmation email; refusing to run')
KEY=os.environ['SUPABASE_ANON_KEY']; SERVICE=os.environ['SUPABASE_SERVICE_ROLE_KEY']; RUN=uuid.uuid4().hex[:8]; TODAY=datetime.date.today().isoformat()
def login(email,password):
 r=requests.post(BASE+'/auth/v1/token?grant_type=password',headers={'apikey':KEY},json={'email':email,'password':password});r.raise_for_status();return r.json()
T={n:login(e,p)['access_token'] for n,e,p in [('admin','admin-testi@example.com','Testi-Admin-2026'),('editor','satu-testi@example.com','Testi-Satu-2026'),('trainer','kouluttaja-testi@example.com','Testi-Kouluttaja-2026')]}
def signup(tag):
 r=requests.post(BASE+'/auth/v1/signup',headers={'apikey':KEY},json={'email':f'vaatimus-{tag}-{RUN}@example.com','password':'Koe-'+uuid.uuid4().hex});r.raise_for_status();j=r.json();T[tag]=j['access_token'];return j['user']['id']
def h(role,json=True): return {'apikey':KEY,'Authorization':'Bearer '+(T[role] if role else KEY),**({'Content-Type':'application/json'} if json else {})}
def call(name,args,role): return requests.post(BASE+'/rest/v1/rpc/'+name,headers=h(role),json=args)
def read(table,params,role): return requests.get(BASE+'/rest/v1/'+table,headers=h(role),params=params)
def must(r):
 if not r.ok: raise AssertionError(str(r.status_code)+' '+r.text[:400])
 return r.json() if r.text else None
def service(method,path,**kw): return requests.request(method,BASE+path,headers={'apikey':SERVICE,'Authorization':'Bearer '+SERVICE,'Content-Type':'application/json'},**kw)
def upload(path,role,body=b'%PDF-1.4 koe'): return requests.post(BASE+'/storage/v1/object/exp-evidence/'+path,headers={**h(role,False),'Content-Type':'application/pdf'},data=body)
def download(path,role): return requests.get(BASE+'/storage/v1/object/authenticated/exp-evidence/'+path,headers=h(role,False))
def me(role): return must(call('exp_portal_me',{},role))
def status(expert,role='editor',contract=None): return call('exp_final_status',{'p_expert':expert,'p_version':S['v1'],'p_contract':contract,'p_role':'valmentaja'},role)
def member(tag,name):
 """An invented person who applies through the portal and is approved into the network."""
 signup(tag); eid=must(call('exp_portal_start',{'p_name':name},tag))
 must(call('exp_portal_save_profile',{'p':{'name':name,'region':'Uusimaa','delivery_modes':['lähi'],'languages':['suomi']}},tag)); must(call('exp_portal_save_skills',{'p':{'skills':[],'specialties':'Koevalmennus'}},tag))
 must(call('exp_portal_submit',{'p_consent':True},tag)); must(call('exp_staff_review',{'p_id':eid,'p_updated_at':None,'p_action':'approve','p_note':None},'editor')); return eid
S={'files':[]}
TABLES=['exp_req_templates','exp_service_cards','exp_card_versions','exp_contracts','exp_requirements','exp_evidence','exp_judgments','exp_approvals']
class ExpertRequirements(unittest.TestCase):
 @classmethod
 def tearDownClass(cls):
  # Remove only what this run created, by the ids it got back, so the draft's example data stays as it was.
  for k in ('a','b','c'):
   if k in S:
    for t in ('exp_approvals','exp_template_fit'): service('DELETE','/rest/v1/'+t,params={'expert_id':'eq.'+S[k]})
  if 'card' in S: service('DELETE','/rest/v1/exp_service_cards',params={'id':'eq.'+S['card']})
  for k in ('a','b','c'):
   if k in S: service('DELETE','/rest/v1/exp_experts',params={'id':'eq.'+S[k]})
  for k in ('t_deg','t_exp','t_cust','t_extra'):
   if k in S: service('DELETE','/rest/v1/exp_req_templates',params={'id':'eq.'+S[k]})
  for f in S['files']: requests.delete(BASE+'/storage/v1/object/exp-evidence/'+f,headers={'apikey':SERVICE,'Authorization':'Bearer '+SERVICE})
  service('DELETE','/rest/v1/exp_industries',params={'name':'eq.Koeala '+RUN})
 def blocked(self,r,code=None):
  self.assertFalse(r.ok,r.text[:200])
  if code: self.assertIn(code,r.text)
 def empty(self,r,what=''): self.assertTrue((not r.ok) or r.json()==[],what+' '+r.text[:200])

 def test_01_editor_builds_library_card_and_versions(self):
  tpl=lambda p: call('exp_req_template_save',{'p':p},'editor')
  S['t_deg']=must(tpl({'category':'tutkinto','name':'TESTI soveltuva tutkinto '+RUN,'rule':{'check':'arvio'}}))
  S['t_exp']=must(tpl({'category':'työkokemus','name':'TESTI valmennuskokemus '+RUN,'rule':{'check':'kesto','minMonths':24,'withinYears':5}}))
  S['t_cust']=must(tpl({'category':'asiakashyväksyntä','name':'TESTI tilaajan hyväksyntä '+RUN,'rule':{'check':'hyväksyntä'}}))
  S['t_extra']=must(tpl({'category':'muu','name':'TESTI sopimuksen lisävaatimus '+RUN}))
  self.blocked(tpl({'category':'tutkinto','name':'TESTI väärä sääntö '+RUN,'rule':{'check':'hyväksyntä'}}),'EXP_INVALID'); self.blocked(tpl({'category':'työkokemus','name':'TESTI kesto puuttuu '+RUN,'rule':{'check':'kesto'}}),'EXP_INVALID')
  self.blocked(tpl({'category':'muu','name':'TESTI soveltuva tutkinto '+RUN}),'EXP_DUPLICATE')
  S['card']=must(call('exp_card_save',{'p':{'name':'TESTI palvelukortti '+RUN,'template_key':'yrityskoulutus_tilaus','roles':['valmentaja','vastuuvalmentaja'],'source_note':'Keksitty koeaineisto'}},'editor'))
  v=must(read('exp_card_versions',{'card_id':'eq.'+S['card'],'select':'*'},'editor')); self.assertEqual([(x['version'],x['state'],sorted(x['roles'])) for x in v],[(1,'luonnos',['valmentaja','vastuuvalmentaja'])]); S['v1']=v[0]['id']
  self.blocked(call('exp_version_publish',{'p_version':S['v1'],'p_valid_from':TODAY},'editor'),'EXP_EMPTY_CARD')
  rq=lambda p: call('exp_requirement_save',{'p':{'version_id':S['v1'],**p}},'editor')
  S['r_deg']=must(rq({'template_id':S['t_deg'],'open_interpretation':'Tarkista palvelukuvauksesta, mitkä tutkinnot kelpaavat'})); S['r_exp']=must(rq({'template_id':S['t_exp']})); S['r_cust']=must(rq({'template_id':S['t_cust']}))
  self.blocked(rq({'template_id':S['t_exp'],'role':'siivooja'}),'EXP_INVALID'); self.blocked(rq({'template_id':S['t_exp'],'rule':{'check':'taso','minLevel':9}}),'EXP_INVALID')
  must(call('exp_version_publish',{'p_version':S['v1'],'p_valid_from':TODAY},'editor'))
  self.blocked(rq({'template_id':S['t_extra']}),'EXP_VERSION_LOCKED'); self.blocked(call('exp_requirement_remove',{'p_id':S['r_exp']},'editor'),'EXP_VERSION_LOCKED')
  self.blocked(call('exp_requirement_save',{'p':{'id':S['r_exp'],'rule':{'check':'kesto','minMonths':1}}},'editor'),'EXP_VERSION_LOCKED')
  S['contract']=must(call('exp_contract_save',{'p':{'card_id':S['card'],'name':'TESTI sopimus '+RUN,'customer_name':'TESTI Tilaaja'}},'editor'))
  must(rq({'template_id':S['t_extra'],'contract_id':S['contract']}))

 def test_02_roles_without_staff_rights_see_and_change_nothing(self):
  S['a']=member('a','TESTI Valmentaja A'); S['b']=member('b','TESTI Valmentaja B'); S['c']=member('c','TESTI Valmentaja C')
  for role in [None,'trainer','a']:
   for t in TABLES: self.empty(read(t,{'select':'*'},role),f'{role} {t}')
   for t in ['exp_evidence','exp_approvals','exp_requirements']: self.assertFalse(requests.post(BASE+'/rest/v1/'+t,headers=h(role),json={}).ok,f'{role} insert {t}')
   self.blocked(status(S['a'],role)); self.blocked(call('exp_req_template_save',{'p':{'category':'muu','name':'x'}},role)); self.blocked(call('exp_card_save',{'p':{'name':'x'}},role))
   self.blocked(call('exp_requirement_save',{'p':{'version_id':S['v1'],'template_id':S['t_extra'],'contract_id':S['contract']}},role)); self.blocked(call('exp_version_draft',{'p_card':S['card']},role))
   self.blocked(call('exp_staff_evidence_save',{'p_expert':S['a'],'p':{'kind':'muu','title':'x'}},role)); self.blocked(call('exp_judgment_save',{'p_expert':S['a'],'p_requirement':S['r_deg'],'p_decision':'täyttyy','p_reason':'koe','p_evidence':[]},role))
   self.blocked(call('exp_approval_record',{'p':{'expert_id':S['a'],'version_id':S['v1'],'role':'valmentaja','party':'tilaaja','decision':'hyväksytty','approver_name':'x','decided_on':TODAY}},role))
  for role in ['trainer','a']:
   for fn,args in [('exp_staff_evidence_verify',{'p_id':str(uuid.uuid4()),'p_state':'varmennettu','p_note':'koe'}),('exp_approval_revoke',{'p_id':str(uuid.uuid4()),'p_reason':'koe'})]: self.blocked(call(fn,args,role),'EXP_FORBIDDEN')
  for role in ['editor','admin']:  # staff may read, but no role writes the tables directly
   for t in TABLES: self.assertTrue(read(t,{'select':'id','limit':'1'},role).ok,t)
   r=requests.patch(BASE+'/rest/v1/exp_requirements',headers={**h(role),'Prefer':'return=representation'},params={'id':'eq.'+S['r_exp']},json={'mandatory':False}); self.assertTrue((not r.ok) or r.json()==[],role)
   self.assertTrue(must(read('exp_requirements',{'id':'eq.'+S['r_exp'],'select':'mandatory'},'editor'))[0]['mandatory'])
   self.assertFalse(requests.post(BASE+'/rest/v1/exp_approvals',headers=h(role),json={'expert_id':S['a'],'card_id':S['card'],'version_id':S['v1'],'role':'valmentaja','party':'tilaaja','decision':'hyväksytty','approver_name':'x','decided_on':TODAY,'recorded_by':str(uuid.uuid4())}).ok)

 def test_03_expert_keeps_own_evidence_and_only_own(self):
  save=lambda p,role='a': call('exp_portal_evidence_save',{'p':p},role)
  S['e_deg']=must(save({'kind':'tutkinto','title':'TESTI tutkinto A','level':3,'template_ids':[S['t_deg']]}))
  S['e_exp']=must(save({'kind':'työkokemus','title':'TESTI valmentajana A','started_on':'2022-01-01','ended_on':'2025-12-31','template_ids':[S['t_exp']]}))
  rows={x['id']:x for x in me('a')['evidence']}; self.assertEqual({x['state'] for x in rows.values()},{'ilmoitettu'}); self.assertEqual(rows[S['e_exp']]['source'],'asiantuntija')
  self.blocked(save({'kind':'muu','title':'x','template_ids':[S['t_cust']]}),'EXP_INVALID'); self.blocked(save({'kind':'salainen','title':'x'}),'EXP_INVALID'); self.blocked(save({'kind':'työkokemus','title':'x','started_on':'2030-01-01'}),'EXP_INVALID')
  path=f"{S['a']}/{uuid.uuid4()}-tutkintotodistus.pdf"; other=f"{S['b']}/{uuid.uuid4()}-vieras.pdf"; decision=f"paatokset/{S['a']}/{uuid.uuid4()}-paatos.pdf"
  self.assertTrue(upload(path,'a').ok); S['files'].append(path); self.assertFalse(upload(other,'a').ok); self.assertFalse(upload(decision,'a').ok); self.assertFalse(upload(path,None).ok); self.assertFalse(upload(f"{S['a']}/{uuid.uuid4()}-x.pdf",'trainer').ok)
  self.blocked(save({'id':S['e_deg'],'kind':'tutkinto','title':'TESTI tutkinto A','level':3,'template_ids':[S['t_deg']],'file_path':other}),'EXP_FILE_INVALID')
  must(save({'id':S['e_deg'],'kind':'tutkinto','title':'TESTI tutkinto A','level':3,'template_ids':[S['t_deg']],'file_path':path,'file_name':'tutkintotodistus.pdf'}))
  self.assertEqual({x['id']:x['state'] for x in me('a')['evidence']}[S['e_deg']],'tarkistamaton')
  self.assertEqual(download(path,'a').content,b'%PDF-1.4 koe'); self.assertTrue(download(path,'editor').ok)
  for role in ['b','trainer',None]: self.assertFalse(download(path,role).ok,role)
  self.assertFalse(requests.delete(BASE+'/storage/v1/object/exp-evidence/'+path,headers=h('b',False)).ok and not download(path,'editor').ok); self.assertTrue(download(path,'editor').ok)
  self.blocked(save({'id':S['e_deg'],'kind':'tutkinto','title':'Kaapattu','level':5},'b'),'EXP_NOT_FOUND'); self.blocked(call('exp_portal_evidence_remove',{'p_id':S['e_deg']},'b'),'EXP_NOT_FOUND')
  self.assertEqual(me('b')['evidence'],[]); self.assertNotIn('TESTI tutkinto A',call('exp_portal_me',{},'b').text)
  self.assertEqual(sorted(x['title'] for x in must(read('exp_evidence',{'expert_id':'eq.'+S['a'],'select':'title'},'editor'))),['TESTI tutkinto A','TESTI valmentajana A'])

 def test_04_only_staff_verifies_and_verified_evidence_is_locked(self):
  verify=lambda eid,state,note,role='editor': call('exp_staff_evidence_verify',{'p_id':eid,'p_state':state,'p_note':note},role)
  self.blocked(verify(S['e_deg'],'varmennettu','Todistus nähty','a'),'EXP_FORBIDDEN'); self.blocked(verify(S['e_deg'],'varmennettu',' '),'EXP_NOTE_REQUIRED')
  must(verify(S['e_deg'],'varmennettu','Alkuperäinen todistus nähty')); must(verify(S['e_exp'],'hylätty','Työnantajaa ei tavoitettu'))
  rows={x['id']:x for x in me('a')['evidence']}; self.assertEqual((rows[S['e_deg']]['state'],rows[S['e_exp']]['state'],rows[S['e_exp']]['reason'],rows[S['e_deg']]['reason']),('varmennettu','hylätty','Työnantajaa ei tavoitettu',None))
  self.assertNotIn('Alkuperäinen todistus nähty',call('exp_portal_me',{},'a').text)
  self.blocked(call('exp_portal_evidence_save',{'p':{'id':S['e_deg'],'kind':'tutkinto','title':'Muutettu','level':5}},'a'),'EXP_EVIDENCE_LOCKED'); self.blocked(call('exp_portal_evidence_remove',{'p_id':S['e_deg']},'a'),'EXP_EVIDENCE_LOCKED')
  must(call('exp_portal_evidence_save',{'p':{'id':S['e_exp'],'kind':'työkokemus','title':'TESTI valmentajana A','started_on':'2022-01-01','ended_on':'2025-12-31','template_ids':[S['t_exp']]}},'a'))
  self.assertEqual({x['id']:x['state'] for x in me('a')['evidence']}[S['e_exp']],'ilmoitettu'); must(verify(S['e_exp'],'varmennettu','Työtodistus nähty'))
  row=must(read('exp_evidence',{'id':'eq.'+S['e_exp'],'select':'state,verified_by,verify_note'},'editor'))[0]; self.assertEqual((row['state'],row['verify_note']),('varmennettu','Työtodistus nähty')); self.assertIsNotNone(row['verified_by'])

 def test_05_human_judgment_needs_a_reason_and_a_judgeable_requirement(self):
  j=lambda req,dec,reason,ev,role='editor': call('exp_judgment_save',{'p_expert':S['a'],'p_requirement':req,'p_decision':dec,'p_reason':reason,'p_evidence':ev},role)
  self.blocked(j(S['r_exp'],'täyttyy','Riittää',[]),'EXP_NOT_JUDGEABLE'); self.blocked(j(S['r_deg'],'täyttyy',' ',[S['e_deg']]),'EXP_NOTE_REQUIRED'); self.blocked(j(S['r_deg'],'ehkä','Koe',[]),'EXP_INVALID')
  other=must(call('exp_staff_evidence_save',{'p_expert':S['b'],'p':{'kind':'tutkinto','title':'TESTI tutkinto B','level':4,'template_ids':[S['t_deg']]}},'editor')); self.blocked(j(S['r_deg'],'täyttyy','Toisen näyttö',[other]),'EXP_INVALID')
  must(j(S['r_deg'],'täyttyy','Tutkinto soveltuu tehtävään',[S['e_deg']])); must(j(S['r_deg'],'täyttyy','Tutkinto soveltuu tehtävään, tarkistettu uudelleen',[S['e_deg']]))
  rows=must(read('exp_judgments',{'expert_id':'eq.'+S['a'],'select':'decision,reason'},'editor')); self.assertEqual(len(rows),1); self.assertIn('uudelleen',rows[0]['reason'])
  self.blocked(call('exp_staff_evidence_remove',{'p_id':S['e_deg']},'editor'),'EXP_EVIDENCE_IN_USE')

 def test_06_final_approval_needs_both_decisions(self):
  rec=lambda expert,party,decision='hyväksytty',role='editor',**extra: call('exp_approval_record',{'p':{'expert_id':expert,'version_id':S['v1'],'role':'valmentaja','party':party,'decision':decision,'approver_name':'TESTI Hyväksyjä','decided_on':'2026-09-29' if TODAY>='2026-09-29' else TODAY,**extra}},role)
  fit=lambda expert,role='editor': requests.post(BASE+'/rest/v1/exp_template_fit',headers={**h(role),'Prefer':'resolution=merge-duplicates'},json={'expert_id':expert,'template_key':'yrityskoulutus_tilaus','status':'hyväksytty','approved_by':must(requests.get(BASE+'/auth/v1/user',headers=h(role)))['id']})
  self.assertEqual(must(status(S['a'])),'ei sisäistä hyväksyntää'); self.blocked(fit(S['a']),'EXP_FIT_NEEDS_APPROVAL')
  self.blocked(rec(S['a'],'keudapro',decided_on='2999-01-01'),'EXP_INVALID'); self.blocked(rec(S['a'],'keudapro','ehdollinen'),'EXP_CONDITIONS_REQUIRED'); self.blocked(rec(S['a'],'keudapro','hylätty'),'EXP_NOTE_REQUIRED')
  self.blocked(call('exp_approval_record',{'p':{'expert_id':S['a'],'version_id':S['v1'],'role':'johtaja','party':'keudapro','decision':'hyväksytty','approver_name':'x','decided_on':TODAY}},'editor'),'EXP_INVALID')
  for k in ('a','b','c'): must(rec(S[k],'keudapro'))
  for k in ('a','b','c'): self.assertEqual(must(status(S[k])),'odottaa tilaajan hyväksyntää',k)  # KeudaPRO's own decision alone never completes the approval
  self.blocked(fit(S['a']),'EXP_FIT_NEEDS_APPROVAL'); self.blocked(fit(S['a'],'admin'),'EXP_FIT_NEEDS_APPROVAL')
  doc=f"paatokset/{S['a']}/{uuid.uuid4()}-hyvaksymisasiakirja.pdf"; self.assertTrue(upload(doc,'editor').ok); S['files'].append(doc)
  self.blocked(rec(S['a'],'tilaaja',document_path=f"paatokset/{S['b']}/{uuid.uuid4()}-x.pdf"),'EXP_FILE_INVALID')
  S['ap_a']=must(rec(S['a'],'tilaaja',document_path=doc,document_name='hyväksymisasiakirja.pdf')); S['ap_b']=must(rec(S['b'],'tilaaja'))
  self.assertEqual([must(status(S[k])) for k in ('a','b','c')],['hyväksytty','hyväksytty','odottaa tilaajan hyväksyntää'])  # two documented customer approvals, one without any decision
  self.assertTrue(fit(S['a']).ok); self.blocked(fit(S['c']),'EXP_FIT_NEEDS_APPROVAL')
  S['contract2']=must(call('exp_contract_save',{'p':{'card_id':S['card'],'name':'TESTI sopimus ilman tilaajahyväksyntää '+RUN,'customer_name':'TESTI Tilaaja 2'}},'editor'))
  waive={'p':{'version_id':S['v1'],'contract_id':S['contract2'],'overrides_id':S['r_cust'],'waived':True}}; must(call('exp_requirement_save',waive,'editor')); self.blocked(call('exp_requirement_save',waive,'editor'),'EXP_DUPLICATE')
  self.assertEqual(must(status(S['c'],contract=S['contract2'])),'hyväksytty'); self.assertEqual(must(status(S['c'])),'odottaa tilaajan hyväksyntää')  # only that contract waives the customer approval
  rows=must(read('exp_approvals',{'expert_id':'eq.'+S['a'],'select':'party,decision,document_name,revoked_at,approver_name,decided_on','order':'created_at'},'editor'))
  self.assertEqual([(x['party'],x['decision']) for x in rows],[('keudapro','hyväksytty'),('tilaaja','hyväksytty')]); self.assertEqual(rows[1]['document_name'],'hyväksymisasiakirja.pdf')
  for role in ['a','trainer',None]: self.assertFalse(download(doc,role).ok,role)
  self.assertFalse(requests.delete(BASE+'/storage/v1/object/exp-evidence/'+doc,headers=h('editor',False)).ok and not download(doc,'editor').ok); self.assertTrue(download(doc,'editor').ok)  # a listed decision document cannot be removed
  own=me('a')['approvals']; self.assertEqual(sorted((x['party'],x['decision']) for x in own),[('keudapro','hyväksytty'),('tilaaja','hyväksytty')]); self.assertNotIn('document',str(own)); self.assertEqual(me('c')['approvals'][0]['party'],'keudapro')
  self.blocked(call('exp_approval_revoke',{'p_id':S['ap_a'],'p_reason':' '},'editor'),'EXP_NOTE_REQUIRED'); must(call('exp_approval_revoke',{'p_id':S['ap_a'],'p_reason':'Koe: päätös kirjattu väärälle henkilölle'},'editor'))
  self.assertEqual(must(status(S['a'])),'odottaa tilaajan hyväksyntää'); must(rec(S['a'],'tilaaja','ehdollinen',conditions='Perehdytys ennen aloitusta')); self.assertEqual(must(status(S['a'])),'hyväksytty ehdoin')
  must(rec(S['b'],'tilaaja','hylätty',note='Koe: tilaaja ei hyväksynyt')); self.assertEqual(must(status(S['b'])),'tilaaja hylännyt')
  self.assertEqual(len([x for x in must(read('exp_approvals',{'expert_id':'eq.'+S['b'],'party':'eq.tilaaja','select':'revoked_at'},'editor')) if x['revoked_at'] is None]),1)

 def test_07_new_version_keeps_history_and_resets_approval(self):
  S['v2']=must(call('exp_version_draft',{'p_card':S['card']},'editor')); self.assertEqual(must(call('exp_version_draft',{'p_card':S['card']},'editor')),S['v2'])
  copied=must(read('exp_requirements',{'version_id':'eq.'+S['v2'],'select':'name,contract_id,overrides_id,waived'},'editor')); self.assertEqual(len(copied),5); self.assertEqual(len([x for x in copied if x['waived'] and x['overrides_id']]),1)
  self.blocked(call('exp_approval_record',{'p':{'expert_id':S['a'],'version_id':S['v2'],'role':'valmentaja','party':'keudapro','decision':'hyväksytty','approver_name':'x','decided_on':TODAY}},'editor'),'EXP_VERSION_NOT_CURRENT')
  must(call('exp_version_publish',{'p_version':S['v2'],'p_valid_from':TODAY},'editor'))
  states={x['version']:x['state'] for x in must(read('exp_card_versions',{'card_id':'eq.'+S['card'],'select':'version,state'},'editor'))}; self.assertEqual(states,{1:'korvattu',2:'voimassa'})
  self.assertEqual(must(status(S['a'])),'vaatimusversio ei voimassa'); self.assertEqual(must(call('exp_final_status',{'p_expert':S['a'],'p_version':S['v2'],'p_contract':None,'p_role':'valmentaja'},'editor')),'ei sisäistä hyväksyntää')
  self.assertEqual(len(must(read('exp_approvals',{'expert_id':'eq.'+S['a'],'version_id':'eq.'+S['v1'],'select':'id'},'editor'))),3)  # old decisions stay readable

 def test_08_industries_are_a_selection_list(self):
  names=[x['name'] for x in must(read('exp_industries',{'select':'name'},'editor'))]
  for n in ['Teollisuus','Logistiikka','Maanrakennus','Luonnonvara-ala','Sote']: self.assertIn(n,names)
  for n in ['Teollisuus','Sote']: self.assertIn(n,me('a')['industry_list'])
  self.empty(read('exp_industries',{'select':'name'},'a')); self.assertFalse(requests.post(BASE+'/rest/v1/exp_industries',headers=h('trainer'),json={'name':'Koeala '+RUN}).ok)
  must(call('exp_portal_save_skills',{'p':{'skills':[],'specialties':'Koevalmennus','industry_tags':['Sote','Logistiikka']}},'a')); self.assertEqual(me('a')['profile']['industry_tags'],['Logistiikka','Sote'])
  self.blocked(call('exp_portal_save_skills',{'p':{'skills':[],'specialties':'Koevalmennus','industry_tags':['Keksitty ala']}},'a'),'EXP_INVALID')
  must(call('exp_portal_save_skills',{'p':{'skills':[],'specialties':'Koevalmennus'}},'a')); self.assertEqual(me('a')['profile']['industry_tags'],['Logistiikka','Sote'])  # an older form that does not send the list keeps it
  self.assertTrue(requests.post(BASE+'/rest/v1/exp_industries',headers=h('editor'),json={'name':'Koeala '+RUN}).ok)
  must(call('exp_staff_save',{'p_id':S['b'],'p_updated_at':None,'p':{'name':'TESTI Valmentaja B','delivery_modes':['lähi'],'industry_tags':['Koeala '+RUN,'Teollisuus']}},'editor'))
  self.assertEqual(must(read('exp_experts',{'id':'eq.'+S['b'],'select':'industry_tags'},'editor'))[0]['industry_tags'],['Koeala '+RUN,'Teollisuus'])
if __name__=='__main__': unittest.main(verbosity=2)
