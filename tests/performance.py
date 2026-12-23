from profile_lab import *
import sys,statistics
with tempfile.TemporaryDirectory() as td:
 lab=Lab(td)
 for i in range(1000):lab.issue('pool',str(i),'test%d@example.org'%i)
 for count in (100,1000):
  with client(sys.argv[1],lab,"profile"+str(count)) as c:
   folder=lab.path/str(count);folder.mkdir()
   for i in range(count):os.link(lab.path/'pool'/('%d.cer'%i),folder/('%d.cer'%i))
   c.open();c.identity("sender@example.org")
   c.settings(sources=[dict(path=str(folder),id='bench')],mode='audit',scheduled=False,startup=False)
   for off in range(0,count,100):
    c.run('''for(const v of params[0])db.addCertFromBase64(v,",,");''',[base64.b64encode((folder/('%d.cer'%i)).read_bytes()).decode() for i in range(off,off+100)])
   start=time.monotonic()
   report=c.call('sync')
   assert report['checked']==count and report['result']=='success',str(report)[:230]
   assert c.page('const done=arguments[0];action("status").then(x=>done(x.summary.matched))',async_=True)==count
   c.stop();c.start();c.open(None)
   startup=time.monotonic()-c.t
   start=time.monotonic();report=c.call('sync')
   scan=time.monotonic()-start
   assert report['checked']==count and report['result']=='success'
   c.run('''const p=Cc["@mozilla.org/messengercompose/composeparams;1"].createInstance(Ci.nsIMsgComposeParams);
    p.identity=MailServices.accounts.defaultAccount.defaultIdentity;p.type=Ci.nsIMsgCompType.New;p.format=Ci.nsIMsgCompFormat.Default;
    p.composeFields=Cc["@mozilla.org/messengercompose/composefields;1"].createInstance(Ci.nsIMsgCompFields);
    p.composeFields.to=Array.from({length:10},(_,i)=>'test'+i+'@example.org').join(', ');
    MailServices.compose.OpenComposeWindowWithParams(null,p);''')
   for _ in range(80):
    if c.js('return Services.wm.getMostRecentWindow("msgcompose")?.document.querySelectorAll("[data-check=ready]").length===10'):break
    time.sleep(.15)
   else:raise AssertionError(c.js('return Services.wm.getMostRecentWindow("msgcompose")?.document.getElementById("smime-sync-compose")?.textContent'))
   times=[c.run('''const w=Services.wm.getMostRecentWindow("msgcompose"),b=w.document.getElementById("smime-sync-compose");
    return new Promise(resolve=>{const t=w.performance.now(),o=new w.MutationObserver(()=>{
      if(b.querySelectorAll("[data-check=ready]").length===10){o.disconnect();resolve(w.performance.now()-t)}});
      o.observe(b,{childList:true});b.firstChild.lastChild.click()});''') for _ in range(5)]
   print('PASS performance',json.dumps(dict(size=count,startup_ms=round(startup*1000),scan_ms=round(scan*1000),compose10_ms=round(statistics.median(times)),measurements=times)))
