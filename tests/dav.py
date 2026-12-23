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
import base64,json
requests=[]
user='test-reader'
secret='SYNTETYCZNE-ł-123'
expected="Basic "+base64.b64encode((user+":"+secret).encode()).decode()
href='/dav/Jan%20Kowalski.cer'
class Handler(BaseHTTPRequestHandler):
 def do_PROPFIND(self):
  self.rfile.read(int(self.headers['content-length']))
  assert self.headers.get("Depth")=="1"
  self.respond(True)
 def do_GET(self): self.respond(False)
 def respond(self,listing):
  requests.append((self.command,self.path))
  if self.headers.get("Authorization")!=expected:
   self.send_error(401)
   return
  if listing:
   self.send_response(207)
   self.send_header("Content-Type","application/xml")
   self.end_headers()
   body=''.join('<d:response><d:href>'+uri+'</d:href><d:propstat><d:prop><d:resourcetype/></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>' for uri in (['/dav/'+str(i)+'.cer' for i in range(101)] if href=='overflow' else ['/dav/','/dav/ignore.pfx','/dav/nested/',href]))
   self.wfile.write(('<d:multistatus xmlns:d="DAV:">'+body+'</d:multistatus>').encode())
  else:
   assert self.path=='/dav/Jan%20Kowalski.cer'
   self.send_response(200)
   self.end_headers()
   self.wfile.write((fixture/'sources/recipient.cer').read_bytes())
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
ctx.load_cert_chain(cert,key)
server.socket=ctx.wrap_socket(server.socket,server_side=True)
threading.Thread(target=server.serve_forever,daemon=True).start()
base='https://127.0.0.1:'+str(server.server_port)
web={'id':'dav1','name':'TestDAV','path':base+'/dav/','provider':'webdav','mode':'auto'}
login=dict(user=user,secret=secret)
def preview(auth):
 return call('sourcePreview',dict(source=web,login=auth))
assert preview(login)['errors'][0]['code']=='HTTPS_PERMISSION' and not requests
print(m.execute("""const done=arguments[0];
(async()=>{const {ExtensionPermissions}=ChromeUtils.importESModule("resource://gre/modules/ExtensionPermissions.sys.mjs");
const {ExtensionParent}=ChromeUtils.importESModule("resource://gre/modules/ExtensionParent.sys.mjs");
const ext=ExtensionParent.GlobalManager.getExtension("smime-certificate-sync@sailman.eu");
await ExtensionPermissions.add(ext.id,{origins:["https://127.0.0.1/*"],permissions:[]},ext);done(true)})().catch(e=>done(String(e)))""",async_=True))
time.sleep(.4)
assert preview(dict(user=user,secret='bad'))['errors'][0]['code']=='DAV_DENIED'
result=preview(login)
assert result['checked']==1 and result['summary']['missing']==1,result
href='https://invalid.example/other.cer'
assert preview(login)['errors'][0]['code']=='DAV_XML'
href='/dav/Jan%20Kowalski.cer'
href='overflow'
assert preview(login)['errors'][0]['code']=='REMOTE_LIMIT'
href='/dav/Jan%20Kowalski.cer'
assert preview(None)['errors'][0]['code']=='DAV_LOGIN'
call('settings',dict(change=dict(sources=[web],mode='auto',startup=False,scheduled=False),onboarded=True,dav=dict(login,id=web['id'],path=web['path'])))
assert call('davCheck',dict(sourceId='dav1'))['files']==1
r=call('sync')
assert r['imported']==1,r['events'][-3:]
stored=page_eval("let done=arguments[0];browser.storage.local.get(null).then(done)",async_=True)
for value in (user,secret,expected):
 assert value not in json.dumps(stored,ensure_ascii=False)
assert not [r for r in requests if r[0]=='GET' and not r[1].endswith('.cer')]
print("PASS WebDAV TLS, credentials, multistatus, NSS, storage",flush=True)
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
waitfor("document.querySelector('main').innerText.includes('TestDAV')")
click('Edytuj','main')
assert ui("document.querySelectorAll('dialog .own-steps li').length")==3
assert ui("document.querySelector('#dav-url').value")==web['path']
assert ui("document.querySelector('#dav-password').value")=='' and ui("document.querySelector('#dav-user').value")==''
click('Dalej')
click('Pokaż podgląd')
click('Zapisz źródło')
waitfor("!document.querySelector('dialog[open]')")
assert call('davCheck',dict(sourceId='dav1'))['files']==1
config=call("status")['settings']['sources'][0]
def has_login(s):
 return page_eval("""let [s,done]=arguments;browser.smimeNative.davLogin('read',s.davRef,s.id,s.path,'','').then(v=>done(!!v))""",s,async_=True)
assert has_login(config)
click('Edytuj','main')
page_eval("document.querySelector('#dav-url').value=arguments[0];return true",base+'/new/')
click('Dalej')
assert ui("document.querySelector('dialog [role=alert]').innerText.includes('login')")
click('Anuluj')
click('Dodaj źródło','#bar')
click('WebDAV · NAS')
click('Dalej')
page_eval("""document.querySelector('#dav-url').value=arguments[0];document.querySelector('#dav-user').value=arguments[1];document.querySelector('#dav-password').value=arguments[2];return true""",web['path'],user,secret)
click('Dalej')
click('Pokaż podgląd')
click('Zapisz źródło')
waitfor("!document.querySelector('dialog[open]')")
items=call("status")["settings"]["sources"]
assert len(items)==2 and has_login(items[1])
ui("location.hash='settings/config'")
waitfor("document.querySelector('main').innerText.includes('Eksportuj JSON')")
exported=page_eval("""
const done=arguments[0];
function capture(e){
  if(e.target.download!=='smime-config.json')return;
  e.preventDefault();
  document.removeEventListener('click',capture,true);
  fetch(e.target.href).then(r=>r.text()).then(done);
}
document.addEventListener('click',capture,true);
[...document.querySelectorAll('main button')].find(b=>b.textContent.trim()==='Eksportuj JSON').click()
""",async_=True)
assert len(json.loads(exported)['settings']['sources'])==2
for value in (user,secret,expected,'davRef',config['davRef']):
 assert value not in exported
print("PASS config JSON privacy",flush=True)
secret='changed-test-password'
expected="Basic "+base64.b64encode((user+":"+secret).encode()).decode()
call("sync")
assert call("status")['sourceResults'][0]['errors'][0]['code']=='DAV_DENIED'
assert call("status")['summary']['local']==1
call('settings',dict(change=dict(sources=[web]),dav=dict(user=user,secret=secret,id=web['id'],path=web['path'])))
call('sync')
assert call('status')['sourceResults'][0]['state']=='available'
assert not has_login(config)
print('PASS WebDAV 101 limit and password rotation')
settings(sources=[])
assert not has_login(config) and not has_login(items[1])
print('PASS add/edit/reuse, path change, disconnect')
server.shutdown()
