from profile_lab import *
import sys
with tempfile.TemporaryDirectory() as td:
 lab=Lab(td)
 addr="main@example.org";alias="alias@example.org"
 old=lab.issue('cases','earlier',addr,aliases=[alias],start=-60,end=15)
 new=lab.issue('cases','later',addr,aliases=[alias],start=-2,end=150)
 lab.issue('cases','expired','expired@example.org',start=-60,end=-10)
 lab.issue('cases','future','future@example.org',start=10,end=100)
 lab.issue('cases','usage','server@example.org',wrong=True)
 with client(sys.argv[1],lab,"matrix") as c:
  c.open()
  c.settings(mode='auto',scheduled=False,startup=False,sources=[dict(path=str(lab.path/'cases'),id='cases')])
  report=c.call('sync')
  rows=c.call('status')['rows']
  print([(r.get('file'),r.get('statuses')) for r in rows])
  assert report['imported']==2 and sum(bool(r['present']) for r in rows)==2
  for email in (addr,alias):
   r=c.call('recipient',email=email)
   assert r['selected'] in (new,old) and {x['fingerprint'] for x in r['matches']}=={new,old}
   print('PASS',email,'selected','later' if r['selected']==new else 'earlier')
  for local in ['expired','future','server','absent']:
   assert not c.call('recipient',email=local+'@example.org')['selected']
  assert c.call('sync')['imported']==0
  print('PASS absent alias, usage, validity, duplicate import')
  # Two independent identities in one account. Changing the second must not affect the first.
  first="first@example.org";second="second@example.org"
  fp1=lab.issue('own','first',first,True)
  fp2=lab.issue('own','second',second,True)
  c.identity(first)
  a=c.assign('first',fp1)
  c.run('''const id=MailServices.accounts.createIdentity();id.email=params[0];id.fullName="Second";
   MailServices.accounts.defaultAccount.addIdentity(id);''',second)
  data=c.call("personal")
  other=next(x for x in data['accounts'] if x['email']==second)
  wrong=next(x for x in data['certs'] if x['fingerprint']==fp1)
  payload=dict(before=other,changes=dict(encryption=dict(dbKey=wrong['dbKey'],fingerprint=fp1)))
  assert c.page('const [request,done]=arguments;action("assignPersonal",{request}).then(()=>done("bad"),err=>done(err.message))',payload,async_=True)=='BAD_CERT'
  assert c.run('''const f=Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);f.initWithPath(params[0]);return db.importPKCS12File(f,"test");''',str(lab.path/'second.p12'))==0
  cert=next(x for x in c.call('personal')['certs'] if x['fingerprint']==fp2)
  ref=dict(dbKey=cert['dbKey'],fingerprint=fp2)
  updated=c.call('assignPersonal',request=dict(before=other,changes=dict(encryption=ref,signing=ref)))
  assert updated['encryption']==cert['dbKey']!=a['encryption']
  assert next(x for x in c.call('personal')['accounts'] if x['email']==first)==a
  print("PASS two identities, wrong certificate refused, first identity unchanged")
