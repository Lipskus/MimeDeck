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

import base64,hashlib,ssl
folder=Path('catest/authorities').resolve()
source={"id":"caTest","name":"Lab","path":str(folder.parent/"recipients"),"active":True,"recursive":False,"folders":[""]}
call("settings",{"change":{"sources":[source],"mode":"manual","startup":False,"scheduled":False},"onboarded":True})
def scan():
 call("sync")
 row=call("status")["rows"][0]
 print('scan',row['verification']['error'],row['verification']['state'],flush=True)
 return row
def deny(payload):
 r=page_eval("""const [p,done]=arguments;action("caChange",p).then(()=>done("BAD"),e=>done(e.message));""",payload,async_=True)
 print("blocked",r)
 assert r!="BAD"
assert scan()['verification']['error']==-8179
files=call("caFolder",{"folder":str(folder),"remember":True})
print('ca folder',[(f.get('name'),f.get('problem')) for f in files],flush=True)
r=next(f for f in files if f.get('root'))
i=next(f for f in files if f.get('root')==False)
pins=[c['fingerprint'] for c in [r,i]]
assert m.execute("""const key="extensions.smimecertsync.policy";
Services.prefs.getDefaultBranch("").setStringPref(key,JSON.stringify({ca:{auto:true,folder:arguments[0],pins:arguments[1]}}));Services.prefs.lockPref(key);return Services.prefs.prefIsLocked(key);""",str(folder),pins)
deny({'op':'add','input':{'folder':str(folder),'name':r['file']},'fingerprint':'AA:'*31+'AA'})
call("settings",{"change":{"mode":"audit"}})
assert scan()['verification']['error']==-8179
call("settings",{"change":{"mode":"auto"}})
assert call("caCheck")["imported"]==0 and not call("caList")['log']
assert call("sync")["imported"]==1
assert len(call('caList')['log'])==2
assert call('recipient',{'email':'recipient@example.com'})['selected']
assert call('sync')['imported']==0
print("PASS policy pins, audit, automatic chain, dedupe")

# A locked policy may be malformed. Its errors must remain visible in the UI.
import json
def policy(value):
 m.execute("""const k="extensions.smimecertsync.policy";Services.prefs.unlockPref(k);
 if(arguments[0]!==null){Services.prefs.getDefaultBranch("").setStringPref(k,arguments[0]);Services.prefs.lockPref(k);}
 return true""",value)
 return call('refreshPolicy')
bad=policy(json.dumps({'mode':'AUTO','interval':0,'other':True,'ca':{'pins':['ZZ'],'auto':True}}))
assert bad['settings']['mode']=='audit' and not bad['settings']['scheduled']
assert {'mode','interval','other','ca.pins','ca.folder'} <= {e['field'] for e in bad['policyErrors']}
deny({'op':'disable','fingerprint':r['fingerprint']})
assert call("sync")['imported']==0
page_eval("location.hash='settings/admin';return true")
time.sleep(.4)
assert page_eval("return document.querySelector('main').innerText.includes('ca.pins')") is True
bad=policy('{')
assert bad['policyErrors'][0]['field']=='JSON' and not bad['settings']['sources']
good=policy(json.dumps({'interval':45,'mode':'manual','sources':[source]}))
assert not good['policyErrors'] and good['settings']['interval']==45 and good['schedules'][0]['mode']=='manual'
assert call("settings",{"change":{"mode":"auto","interval":7}})['settings']['interval']==45
s=policy(None)
assert not s['locked'] and s['settings']['mode']=='auto'
assert next(x for x in call('caList')['rows'] if x['fingerprint']==r['fingerprint'])['email']
assert not call('caChange',{'op':'disable','fingerprint':r['fingerprint']})['email']
assert not call('recipient',{'email':'recipient@example.com'})['selected']
print('PASS invalid and restored policy, locked fields, retained CA and manual withdrawal')
