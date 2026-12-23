from marionette import Marionette
from pathlib import Path
import time, sys

port = int(sys.argv[1]) if len(sys.argv)>1 else 28289
for _ in range(90):
    try:
        m = Marionette(port)
        break
    except ConnectionRefusedError:
        time.sleep(.25)
m.send("Marionette:SetContext", {"value":"chrome"})
m.send("WebDriver:SetTimeouts", {"script": 45000})
fixture = Path("fixtures").resolve()
root = "".join((fixture/"ca.pem").read_text().splitlines()[1:-1])
install = m.execute("""
const [root, path, done] = arguments;
(async () => {
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    const { ExtensionParent } = ChromeUtils.importESModule("resource://gre/modules/ExtensionParent.sys.mjs");
    Cc["@mozilla.org/security/x509certdb;1"].getService(Ci.nsIX509CertDB).addCertFromBase64(root, ",C,");
    const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    file.initWithPath(path);
    const packaged = await AddonManager.getInstallForFile(file);
    const addon = await packaged.install();
    const ext = ExtensionParent.GlobalManager.getExtension(addon.id);
    const win = Services.wm.getMostRecentWindow("mail:3pane");
    const tabs = win.document.getElementById("tabmail");
    tabs.openTab("contentTab", {url: ext.baseURI.resolve("ui-070/index.html#certificates")});
    done({version:Services.appinfo.version, id:addon.id, url:ext.baseURI.spec, temporary:addon.temporarilyInstalled});
})().catch(error => done({error:String(error),stack:error.stack}));
""", root, str(Path("../dist/MimeDeck-0.9.8.xpi").resolve()), async_=True)
print(install, flush=True)
assert "id" in install, install


def page_eval(script, *args, async_=False):
    return m.execute("""
const [code, params, asynchronous, done] = arguments;
(async () => {
    const win = Services.wm.getMostRecentWindow("mail:3pane");
    const tabs = win.document.getElementById("tabmail");
    const current = tabs.currentTabInfo;
    const browser = current.browser || tabs.getBrowserForTab(current);
    const actor = browser.browsingContext.currentWindowGlobal.getActor("MarionetteCommands");
    done(await actor.executeScript(code, params, {async:asynchronous, timeout:30000}));
})().catch(error => done({error:String(error)}));
""", script, list(args), async_, async_=True)

for _ in range(60):
    current = page_eval("return {href:document.location.href, title:document.querySelector('h1')?.textContent, text:document.body?.innerText.slice(0,320)};")
    if current and current.get("title"):
        break
    time.sleep(.2)
print("page", current, flush=True)
assert current.get("title") in ("Certificates", "Certyfikaty"), current
page_eval("""const done=arguments[0];action("settings",{change:{language:"pl"}}).then(()=>refresh()).then(()=>done(true),()=>done(false));""",async_=True)
assert page_eval("return document.querySelector('h1').textContent")=="Certyfikaty"

def call(command, args=None):
    result = page_eval("""
const [command, options, done] = arguments;
action(command, options || {}).then(value => done({value}), error => done({error:error.message}));
""", command, args, async_=True)
    assert result and "value" in result, result
    return result["value"]

def settings(**change):
 return call("settings",{"change":change,"onboarded":True})
def src(id,path,**rules):
 return dict(id=id,name=id,path=str(fixture/path),active=True,folders=[""],recursive=True,**rules)
def store_state():
 return page_eval("let done=arguments[0];browser.storage.local.get(['expiryLedger','expirySent','expiryCheck']).then(done)",async_=True)
def alerts():
 return page_eval("let done=arguments[0];browser.alarms.getAll().then(x=>done(x.filter(a=>a.name==='smime-expiry-daily')))",async_=True)
assert not alerts()
assert m.execute("""const f=Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);f.initWithPath(arguments[0]);
return Cc["@mozilla.org/security/x509certdb;1"].getService(Ci.nsIX509CertDB).importPKCS12File(f,"test");""",str(fixture/"own.p12"))==0
settings(sources=[],scheduled=False,startup=False,expires=150,alertOwn=True)
print('alerts',alerts(),store_state(),flush=True)
rows=call('expiryView')['rows']
print('live dates',[(r['name'],r['personal']) for r in rows],flush=True)
assert len(rows)==1 and rows[0]['personal']
assert len(alerts())==1
assert store_state()['expirySent']['count']==1
first=store_state()['expirySent']
settings(expires=151)
assert store_state()['expirySent']==first
settings(sources=[src('new','renewals')],mode='audit')
call("sync")
rows=call('expiryView')['rows']
assert len(rows)==2 and len([r for r in rows if r['present']])==1
settings(alertRecipients=True)
assert store_state()['expirySent']==first
settings(mode='auto')
assert call("sync")["imported"]==1
for _ in range(50):
 if len(store_state()['expiryLedger'])==2:break
 time.sleep(.2)
saved=store_state()
assert len(saved['expiryLedger'])==2 and saved['expirySent']['count']==1 and saved['expirySent']['time']>first['time'],saved
page_eval("let done=arguments[0];browser.alarms.create('smime-expiry-daily',{when:Date.now()+1000,periodInMinutes:1440});browser.alarms.getAll().then(done)",async_=True)
for _ in range(60):
 if store_state()['expiryCheck']['checked']>saved['expiryCheck']['checked']:break
 time.sleep(.2)
assert store_state()['expirySent']==saved['expirySent'] and store_state()['expiryCheck']['checked']>saved['expiryCheck']['checked']
print('PASS calendar alarm, deduplication, separate types and no source-only notifications',flush=True)
def wait(expr):
 for _ in range(60):
  if page_eval('return '+expr) is True:return
  time.sleep(.15)
 raise AssertionError(page_eval('return document.body.innerText.slice(-650)'))
page_eval("location.hash='expiry/alerts';return true")
wait("document.querySelectorAll('tr[data-kind]').length===2")
assert page_eval("return Array.from(document.querySelectorAll('#bar button')).some(b=>b.textContent.includes('Eksportuj raport')&&!b.disabled)")
assert page_eval("return document.querySelector('[data-period=alerts]').getAttribute('aria-pressed')==='true' && document.documentElement.scrollWidth<=innerWidth")
page_eval("const s=document.querySelector('#expiry-kind');s.value='own';s.dispatchEvent(new Event('change'));return true")
wait("document.querySelectorAll('tr[data-kind]').length===1 && !!document.querySelector('tr[data-kind=own]')")
page_eval("document.querySelector('#check-expiry').click();return true")
wait("!!document.querySelector('tr[data-kind=own]')&&!document.querySelector('#check-expiry').disabled")
page_eval("location.hash='settings/notifications';return true")
wait("document.querySelectorAll('main input[type=checkbox]').length===4")
settings(alertOwn=False,alertRecipients=False)
assert not alerts()
print('PASS expiration view, settings and disabling alarm')
assert m.execute("""const f=Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);f.initWithPath(arguments[0]);
const db=Cc["@mozilla.org/security/x509certdb;1"].getService(Ci.nsIX509CertDB);
const {MailServices}=ChromeUtils.importESModule("resource:///modules/MailServices.sys.mjs");
const a=MailServices.accounts.createAccount();
a.incomingServer=MailServices.accounts.createIncomingServer("demo","example.invalid","imap");
const id=MailServices.accounts.createIdentity();id.email="recipient@example.com";id.fullName="Test";a.addIdentity(id);
MailServices.accounts.defaultAccount=a;
return db.importPKCS12File(f,"test");""",str(fixture/"renewed.p12"))==0
personal=call("personal")
old,new=sorted([c for c in personal['certs'] if c['key']],key=lambda c:c['notAfter'])
def ref(c):return dict(dbKey=c['dbKey'],fingerprint=c['fingerprint'])
def assign(sign,encrypt):
 a=next(a for a in call("personal")["accounts"] if a["email"]=="recipient@example.com")
 call("assignPersonal",dict(request=dict(before=a,changes=dict(signing=ref(sign),encryption=ref(encrypt)))))
 return next(r for r in call("expiryView")['rows'] if r['fingerprint']==old['fingerprint'])
assert assign(old,new)['assigned']
assert assign(new,new)['historical']
assert not assign(new,old).get('historical')
print('PASS personal renewal, split roles and reactivation',flush=True)
settings(sources=[src('reissued','replacement')])
assert call("sync")["imported"]==1
def older():
 return next(r for r in call('expiryView')['rows'] if not r['personal'] and r.get('replacement'))
r=older()
assert not r['historical']
call('archiveRecipient',dict(fingerprint=r['fingerprint'],replacement=r['replacement']))
assert older()['historical']
call('archiveRecipient',dict(fingerprint=r['fingerprint'],replacement=None))
assert not older()['historical']
print('PASS recipient renewal, manual mute and restore')
