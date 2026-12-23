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
a=src("first","sources",mode="audit",interval=8,domains=["EXAMPLE.COM"])
b=src("second","renewals",mode="auto",interval=11,domains=["wrong.invalid"])
status=settings(sources=[a,b],mode="auto",startup=False,scheduled=True)
print(status['schedules'],flush=True)
assert all(s["next"] for s in status["schedules"])
assert call("sourcePreview",{"source":b})["filtered"]==1
res=call("sync")
print(res['checked'],res['imported'],flush=True)
assert res['imported']==0
s=call('status')
assert not any(r['eligible'] for r in s['rows'])
b['domains']=['example.com']
settings(sources=[a,b])
assert call("sync",{"sourceId":"second"})['imported']==1
s=call('status')
assert len(s['sourceResults'])==2 and len([r for r in s["rows"] if r.get("sourceId")=="first"])>0
a['mode']="manual"
settings(sources=[a,b])
assert call("sync",{"sourceId":"first"})['imported']==0
s=call('status')
assert len([r for r in s['rows'] if r['eligible']])==1
assert s['summary']['local']==1
settings(mode="audit",sources=[dict(a,mode="auto"),b])
assert call("sync")["imported"]==0 and not any(r['eligible'] for r in call("status")["rows"])
print("PASS per-source modes / preview / isolated scans / domain filtering / audit",flush=True)
def ui(expr):
 return page_eval('return '+expr)
def waitfor(expr):
 for j in range(90):
  if ui(expr)==True:return
  time.sleep(.15)
 raise AssertionError((expr,ui("document.body.innerText.slice(-800)")))
def click(s,root="dialog"):
 waitfor("!![...document.querySelectorAll('"+root+" button')].find(x=>x.textContent.trim()==='"+s+"'&&!x.disabled)")
 page_eval("let b=[...document.querySelectorAll(arguments[0]+' button')].find(x=>x.textContent.trim()===arguments[1]);b.click();return true",root,s)
 time.sleep(.2)
ui("location.hash='sources'")
waitfor("document.querySelector('main').innerText.includes('second')")
page_eval("""let f=document.createElement('iframe');f.id='popupFrame';f.src='popup.html';
f.style='width:364px;height:560px';document.body.append(f);return true""")
waitfor("document.querySelector('#popupFrame').contentDocument?.querySelectorAll('button').length===6")
print('Popup sizes',page_eval("""let d=document.querySelector('#popupFrame').contentDocument;return [d.body.scrollWidth,...Array.from(d.querySelectorAll('button'),b=>[b.offsetHeight,b.scrollWidth,b.clientWidth])]"""),flush=True)
assert page_eval("""let d=document.querySelector('#popupFrame').contentDocument;
let buttons=[...d.querySelectorAll('button')];
return d.body.scrollWidth <= 364 && buttons.every(b=>b.offsetHeight<=42 && b.scrollWidth<=b.clientWidth)""") is True
page_eval("document.querySelector('#popupFrame').remove();return true")
click("Dodaj źródło","#bar")
assert page_eval("""let s=document.querySelector('.own-steps');
return s.querySelectorAll('.step-index').length===5 && s.querySelectorAll('.step-label').length===5 &&
s.scrollWidth<=s.clientWidth && s.querySelector('[aria-current=step] .step-index').textContent==='1'""") is True
click("Dalej")
page_eval("let inputs=document.querySelectorAll('dialog input');inputs[0].value='PreviewLab';inputs[1].value=arguments[0];inputs[1].dispatchEvent(new Event('input'));return true",str(fixture/"renewals"))
click("Dalej")
click("Dalej")
page_eval("document.querySelector('#source-domains').value='example.com';document.querySelector('#source-interval').value='7';return true")
click('Pokaż podgląd')
click('Zapisz źródło')
waitfor("document.querySelector('main').innerText.includes('PreviewLab')")
s=call('status')
assert s['settings']['sources'][-1]['interval']==7
assert len(s['schedules'])==3
print("PASS source wizard")
old=s['sourceResults']
print(page_eval("const done=arguments[0];browser.alarms.create('smime-sync:second',{when:Date.now()+1000});browser.alarms.getAll().then(done)",async_=True),flush=True)
time.sleep(4)
s=call("status")
print("trigger",s["history"][0]["trigger"],flush=True)
assert s["history"][0]["trigger"]=="schedule" and len(s["history"][0]["sourceResults"])==1
assert s["history"][0]["sourceResults"][0]['sourceId']=='second'
print("PASS real alarms")
from tempfile import TemporaryDirectory
import shutil
with TemporaryDirectory() as td:
 target=Path(td)/'directory'
 target.mkdir()
 shutil.copy(fixture/'sources/recipient.cer',target/'recipient.cer')
 f=src("retry",str(target),interval=60)
 settings(mode="manual",sources=[f])
 call("sync")
 target.rename(Path(td)/'gone')
 call("sync")
 s=call("status")
 assert s['sourceResults'][0]['stale'] and s['sourceResults'][0]['failures']==1
 assert not any(x['eligible'] for x in s['rows'])
 assert abs(s['schedules'][0]['next']-s['sourceResults'][0]['time']-300000)<2000
 call('sync')
 s=call('status')
 assert abs(s['schedules'][0]['next']-s['sourceResults'][0]['time']-600000)<2000
 (Path(td)/'gone').rename(target)
 assert page_eval("const done=arguments[0];browser.runtime.getBackgroundPage().then(w=>{w.dispatchEvent(new w.Event('online'));done(true)})",async_=True) is True
 for _ in range(45):
  time.sleep(.2)
  s=call('status')
  if not s['sourceResults'][0]['stale']:break
 assert s['history'][0]['trigger']=='schedule'
 print('PASS simulated network reconnect')
 assert not s['sourceResults'][0]['stale'] and any(x['eligible'] for x in s['rows'])
 print('PASS offline retry 5/10 min and recovery')

# Edit starts at connection, including after navigating back. No live SMB connection.
unc=r"\\server.invalid\share"
settings(scheduled=False,sources=[dict(a, name="LocalEdit"),dict(b,name="ShareEdit",path=unc)])
page_eval("location.reload();return true")
time.sleep(1)
waitfor("document.querySelector('main')?.innerText.includes('ShareEdit')")
for label,expected in [('ShareEdit',unc),('LocalEdit',a['path'])]:
 assert page_eval("""let row=[...document.querySelectorAll('main tr')].find(r=>r.innerText.includes(arguments[0]));
 [...row.querySelectorAll('button')].find(b=>b.textContent.trim()==='Edytuj').click();return true""",label) is True
 waitfor("document.querySelector('dialog[open] input')!==null")
 def check_start():
  assert page_eval("""let d=document.querySelector('dialog'),steps=d.querySelectorAll('.own-steps li');
  return steps.length===4 && steps[0].matches('[aria-current=step]') &&
    steps[0].querySelector('.step-label').textContent==='Połączenie' &&
    !d.querySelector('.source-tile') && [...d.querySelectorAll('button')].some(b=>b.textContent==='Wstecz'&&b.disabled) &&
    d.querySelectorAll('input')[1].value===arguments[0]""",expected) is True
 check_start()
 if label=='ShareEdit':
  page_eval("document.querySelectorAll('dialog input')[1].value=arguments[0];return true",a['path'])
  click('Dalej')
  waitfor("document.querySelector('dialog [role=alert]').innerText.includes('zapisanego typu')")
  click('Anuluj')
 else:
  click('Dalej')
  click('Wstecz')
  check_start()
  click('Dalej')
  click('Dalej')
  click('Pokaż podgląd')
  click('Zapisz źródło')
  waitfor("!document.querySelector('dialog[open]')")
saved=call("status")['settings']['sources']
assert [(v['id'],v['provider']) for v in saved]==[('first','folder'),('second','smb')]
print("PASS edit folder and SMB")
page_eval("wizard();return true")
waitfor("document.querySelectorAll('dialog button').length>=5")
assert ui("document.querySelector('dialog').innerText.includes('ShareEdit')")
page_eval("document.querySelector('dialog').close();return true")
settings(sources=[],mode="audit")
page_eval("location.hash='dashboard';return true")
time.sleep(.4)
page_eval("wizard();return true")
waitfor("document.querySelectorAll('dialog .source-tile').length===4")
click('Dalej')
page_eval("let inputs=document.querySelectorAll('dialog input');inputs[0].value='Setup';inputs[1].value=arguments[0];inputs[1].dispatchEvent(new Event('input'));return true",str(fixture/"renewals"))
click("Dalej")
click("Dalej")
assert ui("document.querySelector('dialog input[value=manual]').click() || true")
click("Pokaż podgląd")
click("Zapisz źródło")
waitfor("!document.querySelector('dialog[open]')")
saved=call("status")['settings']
assert saved['mode']=='manual' and saved['sources'][0]['name']=='Setup'
print('PASS first-use shared wizard, explicit source selection and global mode')
