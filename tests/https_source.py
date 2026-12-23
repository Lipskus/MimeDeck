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
    Cc["@mozilla.org/security/x509certdb;1"].getService(Ci.nsIX509CertDB).addCertFromBase64(root, "C,C,");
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

def settings(**change):
 return call("settings",{"change":change,"onboarded":True})
def src(id,path,**rules):
 return dict(id=id,name=id,path=str(fixture/path),active=True,folders=[""],recursive=True,**rules)
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import ssl,threading,subprocess,tempfile
temp=tempfile.TemporaryDirectory()
key=Path(temp.name)/'server.key'
cert=Path(temp.name)/'server.pem'
csr=Path(temp.name)/'server.csr'
ext=Path(temp.name)/'server.cnf'
ext.write_text("basicConstraints=CA:FALSE\nsubjectAltName=IP:127.0.0.1\nextendedKeyUsage=serverAuth\n")
subprocess.run(['openssl','req','-new','-newkey','rsa:2048','-nodes','-subj','/CN=localhost','-keyout',key,'-out',csr],check=True,stderr=subprocess.DEVNULL)
subprocess.run(['openssl','x509','-req','-in',csr,'-CA',fixture/'ca.pem','-CAkey',fixture/'ca.key','-set_serial','54321','-days','5','-extfile',ext,'-out',cert],check=True)
paths={'/index.json':b'{"files":["recipient.cer"]}','/recipient.cer':(fixture/'sources/recipient.cer').read_bytes(),'/bad/index.json':b'{"files":["../recipient.cer"]}','/big.cer':b'x'*262145}
requests=[]
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  requests.append(self.path)
  self.send_response(302 if self.path=='/redirect.cer' else 200 if self.path in paths else 404)
  if self.path=='/redirect.cer':self.send_header('Location','/recipient.cer')
  self.end_headers()
  self.wfile.write(paths.get(self.path,b''))
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
ctx.load_cert_chain(cert,key)
server.socket=ctx.wrap_socket(server.socket,server_side=True)
threading.Thread(target=server.serve_forever,daemon=True).start()
base='https://127.0.0.1:'+str(server.server_port)
web={'id':'web','name':'TestTLS','path':base+'/index.json','provider':'https','mode':'auto'}
def preview(path):
 return call('sourcePreview',{'source':dict(web,path=base+path)})
assert preview('/index.json')['errors'][0]['code']=='HTTPS_PERMISSION' and not requests
print(m.execute("""const done=arguments[0];
(async()=>{const {ExtensionPermissions}=ChromeUtils.importESModule("resource://gre/modules/ExtensionPermissions.sys.mjs");
const {ExtensionParent}=ChromeUtils.importESModule("resource://gre/modules/ExtensionParent.sys.mjs");
const ext=ExtensionParent.GlobalManager.getExtension("smime-certificate-sync@sailman.eu");
await ExtensionPermissions.add(ext.id,{origins:["https://127.0.0.1/*"],permissions:[]},ext);done(true)})().catch(e=>done(String(e)))""",async_=True))
time.sleep(.4)
print('contains',page_eval("let done=arguments[0];browser.permissions.getAll().then(done)",async_=True))
print(preview('/index.json'),requests,flush=True)
assert preview('/recipient.cer')['checked']==1
for path,error in [('/bad/index.json','HTTPS_INDEX'),('/big.cer','FILE_LIMIT'),('/missing.cer','HTTPS_MISSING'),('/redirect.cer','HTTPS_FAILED')]:
 n=len(requests)
 result=preview(path)
 assert len(requests)==n+1 and result['errors'][0]['code']==error,result
for path in ['http://127.0.0.1/test.cer',base+'/x.cer?token=abc',base+'/x.p12',base.replace('https://','https://user:pass@')+'/file.cer']:
 result=page_eval("const [path,done]=arguments;action('webCheck',{path}).then(()=>done(false),e=>done(e.message))",path,async_=True)
 assert result=="HTTPS_URL",result
settings(sources=[web],mode='auto',scheduled=False,startup=False)
report=call('sync')
print('sync',report['checked'],report['imported'],report['events'][-1],flush=True)
assert report['imported']==1
assert preview('/index.json')['summary']['matched']==1
import json
paths['/index.json']=json.dumps({'files':[str(i)+'.cer' for i in range(101)]}).encode()
before=len(requests)
call('sync')
s=call('status')
assert len(requests)==before+1 and s['sourceResults'][0]['errors'][0]['code']=='REMOTE_LIMIT'
assert s['sourceResults'][0]['stale'] and s['summary']['local']==1
print('PASS oversized HTTPS index, retained NSS')
paths.pop('/index.json')
call('sync')
assert call('status')['sourceResults'][0]['stale']
paths['/index.json']=b'{"files":["recipient.cer"]}'
call('sync')
assert not call('status')['sourceResults'][0]['stale']
print('PASS TLS preview, validation, import and recovery')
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
waitfor("document.querySelector('main').innerText.includes('TestTLS')")
click('Edytuj','main')
assert ui("document.querySelectorAll('dialog .own-steps li').length")==3
assert ui("document.querySelector('#https-url').value")==web['path']
click('Anuluj')
click('Dodaj źródło','#bar')
click('HTTPS · Plik lub indeks')
click('Dalej')
page_eval("document.querySelector('#https-url').value=arguments[0];return true",base+'/recipient.cer')
click("Dalej")
print(ui("document.querySelector('dialog').innerText.slice(-400)"),flush=True)
click('Pokaż podgląd')
click('Zapisz źródło')
assert len(call('status')['settings']['sources'])==2
print('PASS HTTPS wizard')
click('Dostęp HTTPS','main')
click('Cofnij dostęp')
waitfor("document.querySelector('dialog').innerText.includes('Zezwól')")
assert preview('/index.json')['errors'][0]['code']=='HTTPS_PERMISSION'
print('PASS revoke')
server.shutdown()
