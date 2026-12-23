from profile_lab import *
import sys
for ver in sys.argv[2:] or ['0.9.6']:
 with tempfile.TemporaryDirectory() as td:
  prefix='MimeDeck-' if tuple(map(int,ver.split('-')[0].split('.'))) >= (0,9,7) else 'SMIME-Certificate-Sync-'
  previous=ROOT/'dist'/(prefix+ver+'.xpi')
  if not previous.exists():raise FileNotFoundError('Put the previous release XPI in dist: '+previous.name)
  lab=Lab(td);alice='alice@example.org';bob='bob@example.org'
  af=lab.issue('a','alice',alice,True)
  bf=lab.issue('b','bob',bob)
  with client(sys.argv[1],lab,"alpha") as c:
   assert c.open(previous)==ver.split('-')[0]
   c.identity(alice);a=c.assign('alice',af)
   source=dict(id='partners',path=str(lab.path/'b'),interval=57,domains=['example.org'])
   c.settings(sources=[source],mode='auto',startup=False,scheduled=True,scale=120,language='en',theme='dark')
   assert c.call('sync')['imported']==1
   dav=dict(id='mydav',provider='webdav',path='https://nas.example.org/certs/',active=False)
   before=c.call('settings',change=dict(sources=[source,dav]),onboarded=True,dav=dict(id='mydav',path=dav['path'],user='synthetic-user',secret='lab-secret-095'))
   ref=before['settings']['sources'][1]['davRef']
   def login_count():
    return c.run('return (await Services.logins.searchLoginsAsync({origin:"smime-dav://"+params[0]})).length;',ref)
   assert login_count()==1
   assert c.open()==VERSION
   c.stop();c.start();assert c.open(None)==VERSION
   after=c.call('status')
   assert after['settings']==dict(before['settings'],theme='light' if ver.startswith('0.7') else 'dark')
   assert after['schedules'][0]['interval']==57 and after['schedules'][0]['next']
   assert after['history'][0]['imported']==1
   assert all('path' not in s and 'scope' not in s for h in after['history'] for s in h['sourceResults'])
   assert login_count()==1 and after['summary']['local']==2
   assert c.call('recipient',email=bob)['selected']==bf
   assert c.call('personal')['accounts'][0]['signing']==a['signing']
   data=c.page("const done=arguments[0];browser.storage.local.get(null).then(s=>done(JSON.stringify(s)))",async_=True)
   assert not any(term in data for term in ['synthetic-user','lab-secret-095'])
   print('PASS upgrade',ver,f'to {VERSION}, restart, NSS, assignment, schedule, history and WebDAV')
   clean=ver.startswith('0.7') or ver=='0.9.6'
   if clean:c.settings(sources=[source])
   c.run("const addon=await AddonManager.getAddonByID(appID);await addon.uninstall();")
   c.stop();c.start()
   assert c.run('return !(await AddonManager.getAddonByID(appID));')
   assert login_count()==(0 if clean else 1)
   assert c.run('const fps=Array.from(await db.getCerts(),c=>c.sha256Fingerprint);return params.every(fp=>fps.includes(fp));',af,bf)
   print('PASS uninstall with disconnect' if clean else 'PASS uninstall without disconnect', 'WebDAV entries',login_count(),'NSS retained')
