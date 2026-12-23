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
""", root, str(Path("../dist/MimeDeck-0.9.7.xpi").resolve()), async_=True)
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
def add(f):
 p={"folder":str(folder),"name":f["file"]}
 assert call('caPreview',{'input':p})['fingerprint']==f['fingerprint']
 a=call('caChange',{'op':'add','input':p,'fingerprint':f['fingerprint']})
 print('added',a['name'],a['email'],a['ssl'],flush=True)
 assert not a['email'] and not a['ssl']
add(r)
fp=r['fingerprint']
def change(op):
 return call('caChange',{'op':op,'fingerprint':fp,'confirm':fp.replace(':','')})
deny({'op':'enable','fingerprint':fp,'confirm':'0'*64})
assert change('enable')['email']
assert scan()['verification']['error']==-8179
add(i)
deny({'op':'enable','fingerprint':i['fingerprint'],'confirm':i['fingerprint'].replace(':','')})
row=scan()
assert row['eligible'] and len(row['verification']['chain'])==3
pre=call("preview",{"ids":[row['id']]})
assert call("import",{"ticket":pre["ticket"]})['imported']==1
def check():
 return call('recipient',{'email':'recipient@example.com'})['selected']
assert check()
assert not change("disable")["email"]
assert not check()
assert change("enable")["email"] and check()
print('PASS CA',len(call("caList")['log']))
page_eval("location.hash='authorities';return true")
time.sleep(1.3)
def textui():
 return page_eval("return document.querySelector('main').innerText")
assert "Lab Root" in textui(),textui()[:230]
def clickui(s):
 assert page_eval("const b=[...document.querySelectorAll('main button')].find(x=>x.textContent.trim().startsWith(arguments[0]));if(!b)return false;b.click();return true",s),textui()[:260]
 time.sleep(.45)
clickui("Lab Root")
clickui("Cofnij zaufanie")
assert page_eval("return document.querySelector('dialog').open")
page_eval("document.querySelector('dialog').close();return true")
clickui('Historia CA')
assert "Lab Intermediate" in textui()
clickui('Folder CA')
clickui('Wczytaj folder')
assert 'root.crt' in textui(),textui()[:450]
clickui("Sprawdź ponownie")
time.sleep(1)
assert "Ponownie sprawdzono" in textui(),textui()[:450]
print("PASS CA UI")
