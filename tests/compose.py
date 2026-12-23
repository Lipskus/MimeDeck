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
a=src('sample','sources')
settings(sources=[a],mode='audit',scheduled=False,startup=False)
call('sync')
print([(r.get("emails"),r.get("verification",{}).get("state")) for r in call("status")["rows"]],flush=True)
print(m.execute("""
const {MailServices}=ChromeUtils.importESModule("resource:///modules/MailServices.sys.mjs");
const a=MailServices.accounts.createAccount();
a.incomingServer=MailServices.accounts.createIncomingServer("demo","example.invalid","imap");
const id=MailServices.accounts.createIdentity();id.email="sender@example.com";id.fullName="Test";a.addIdentity(id);
MailServices.accounts.defaultAccount=a;
const params=Cc["@mozilla.org/messengercompose/composeparams;1"].createInstance(Ci.nsIMsgComposeParams);
params.identity=id;params.type=Ci.nsIMsgCompType.New;params.format=Ci.nsIMsgCompFormat.Default;
params.composeFields=Cc["@mozilla.org/messengercompose/composefields;1"].createInstance(Ci.nsIMsgCompFields);
params.composeFields.to="Test <recipient@example.com>";params.composeFields.cc="other@example.com";params.composeFields.bcc="hidden@example.org";
MailServices.compose.OpenComposeWindowWithParams(null,params);return true;
"""),flush=True)
def compose(code,*args):
 return m.execute("""const w=Services.wm.getMostRecentWindow("msgcompose");
 if(!w)return null;const d=w.document,b=d.getElementById("smime-sync-compose");"""+code,*args)
def wait(expr):
 for _ in range(70):
  if compose("return "+expr):return
  time.sleep(.2)
 raise AssertionError(compose("return [b?.outerHTML?.slice(0,600),d.documentElement.getAttribute('windowtype'),d.querySelectorAll('mail-address-pill').length]"))
wait("b?.querySelector('[data-check]')")
print(compose("""return [b.innerText,b.textContent,b.getBoundingClientRect().width,b.getBoundingClientRect().height,Array.from(d.querySelectorAll('mail-address-pill'),p=>p.fullAddress)]"""),flush=True)
def states():
 return compose("return Array.from(b.querySelectorAll('[data-check]'),r=>r.dataset.check)")
assert states()==['source','trust','missing'],states()
def check_geometry():
 result=compose("""const ids=['toAddrContainer','ccAddrContainer','bccAddrContainer','msgSubject'];
 const fields=()=>ids.map(id=>d.getElementById(id).getBoundingClientRect().left);
 const visible=fields(),rect=b.getBoundingClientRect(),width=b.parentNode.getBoundingClientRect().width;
 const old=b.style.display;b.style.display='none';const baseline=fields();b.style.display=old;
 return {baseline,visible,width,bar:rect.width,overflow:b.scrollWidth-b.clientWidth,theme:w.getComputedStyle(b).backgroundColor}""")
 print('Layout',result,flush=True)
 assert max(abs(a-b) for a,b in zip(result['baseline'],result['visible']))<1,result
 assert result['bar']>=result['width']-24 and result['overflow']<=1,result
check_geometry()
assert compose("return b.clientWidth>=b.scrollWidth && !b.innerText.includes('hidden@example.org')")
compose("b.querySelector('button').click();return true")
assert compose("return b.innerText.includes('UDW') && b.clientWidth>=b.scrollWidth")
check_geometry()
compose("b.querySelector('[data-check=source] button').click();return true")
def until_page(expr):
 for _ in range(70):
  if page_eval('return '+expr) is True:return
  time.sleep(.2)
 raise AssertionError(page_eval("return [document.location.href,document.body.innerText.slice(-450)]"))
until_page("document.querySelector('#recipient-result')?.textContent.includes('NSS')")
assert page_eval("return document.querySelector('#recipient-address').value==='recipient@example.com'&&!location.href.includes('recipient')&&!location.href.includes('@')")
page_eval("document.querySelector('#recipient-result button').click();return true")
until_page("document.querySelector('#cert-search')?.value==='recipient@example.com'")
print("PASS recipient details, private diagnostic handoff and comparison",flush=True)
def enter(value):
 compose("""const input=d.getElementById('toAddrInput');w.focus();input.focus();input.value=arguments[0];input.dispatchEvent(new w.InputEvent('input',{bubbles:true,inputType:'insertText'}));return true""",value)
def remove_added():
 compose("""const input=d.getElementById('toAddrInput');input.value='';
 for(const pill of d.querySelectorAll('#toAddrContainer mail-address-pill')){
    if(pill.fullAddress.endsWith('@example.org'))pill.remove();
 }
 input.dispatchEvent(new w.Event('input',{bubbles:true}));return true""")
 wait("b.querySelectorAll('[data-check]').length===3")
enter("changed@example.org")
wait("b.textContent.includes('changed@example.org')")
assert len(states())==4
remove_added()
assert compose("return !b.textContent.includes('changed@example.org')")
compose("""const input=d.getElementById('toAddrInput');for(const v of ['temp@example.org','final@example.org']){
 input.value=v;input.dispatchEvent(new w.InputEvent('input',{bubbles:true,inputType:'insertText'}));}return true""")
wait("b.textContent.includes('final@example.org')")
assert compose("return !b.textContent.includes('temp@example.org')&&!b.textContent.includes('changed@example.org')")
remove_added()
assert states()==['source','trust','missing']
print("PASS typed address, rapid replacement, deletion",flush=True)
enter(",".join(f"address{i}@example.org" for i in range(48)))
wait("b.querySelectorAll('[data-check]').length===50 && b.textContent.includes('/51') && b.textContent.includes('Nie sprawdzono 1')")
remove_added()
print("PASS compose 51 recipients",flush=True)
settings(mode="auto")
report=call("sync")
assert report["imported"]==1
page_eval("const [report,done]=arguments;refresh().then(()=>{reportDialog(report);done(true)})",report,async_=True)
until_page("document.querySelector('dialog').innerText.includes('Wybrano zaimportowany certyfikat')")
assert page_eval("document.querySelector('dialog').close();return true")
print("PASS native post-import fingerprint check",flush=True)
wait("b?.querySelector('[data-check=ready]')")
assert states()==['ready','trust','missing']
settings(expires=150,language='en')
wait("b?.querySelector('[data-check=soon]')")
assert compose("return b.textContent.includes('Expires soon')")
settings(composeChecks=False)
wait("!b")
settings(composeChecks=True,expires=30)
wait("b?.querySelector('[data-check=ready]')")
assert compose("return d.querySelectorAll('#smime-sync-compose').length===1")
assert compose("return Array.from(d.querySelectorAll('mail-address-pill'),p=>p.fullAddress)")==['Test <recipient@example.com>','other@example.com','hidden@example.org']
stored=page_eval("const done=arguments[0];browser.storage.local.get(null).then(s=>done(JSON.stringify(s)))",async_=True)
assert not any(v in stored for v in ['hidden@example.org','final@example.org','changed@example.org'])
print('PASS selected cert, expiration threshold, PL/EN, disabled/re-enabled, no recipients persisted')
# Remove only the test CA's trust in this disposable profile.
m.execute("""const db=Cc["@mozilla.org/security/x509certdb;1"].getService(Ci.nsIX509CertDB);
const ca=db.constructX509FromBase64(arguments[0]);db.setCertTrust(ca,Ci.nsIX509Cert.CA_CERT,0);return true;""",root)
compose("b.firstChild.lastChild.click();return true")
wait("b?.querySelector('[data-check]')?.dataset.check==='trust'")
assert 'ready' not in states()
compose("""for(const pill of d.querySelectorAll('mail-address-pill'))pill.remove();
for(const id of ['to','cc','bcc'])d.getElementById(id+'AddrInput').value='';
return true""")
wait("b.style.display==='none'")
assert compose("return !b.textContent")
print("PASS loss of trust and empty recipient list",flush=True)
settings(theme="dark",scale=150)
assert m.execute("""
const {MailServices}=ChromeUtils.importESModule("resource:///modules/MailServices.sys.mjs");
const p=Cc["@mozilla.org/messengercompose/composeparams;1"].createInstance(Ci.nsIMsgComposeParams);
p.identity=MailServices.accounts.defaultAccount.defaultIdentity;p.type=Ci.nsIMsgCompType.New;p.format=Ci.nsIMsgCompFormat.Default;
p.composeFields=Cc["@mozilla.org/messengercompose/composefields;1"].createInstance(Ci.nsIMsgCompFields);
p.composeFields.bcc="u".repeat(60)+"@"+"test.".repeat(15)+"example.org";
MailServices.compose.OpenComposeWindowWithParams(null,p);return true;""")
wait("b?.querySelector('[data-check]') && b.style.colorScheme==='dark'")
compose("b.querySelector('button').click();return true")
check_geometry()
for theme in ['dark','light','system']:
 settings(theme=theme,scale=150)
 for _ in range(50):
  bars=m.execute("""return Array.from(Services.wm.getEnumerator("msgcompose"),w=>w.document.getElementById("smime-sync-compose")?.style.colorScheme);""")
  if len(bars)==2 and all(x==('light dark' if theme=='system' else theme) for x in bars): break
  time.sleep(.1)
 else:raise AssertionError(bars)
print('PASS two compose windows, long Bcc, all theme modes and 150%')
