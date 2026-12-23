"""Integration utilities. Only disposable local profiles with generated mail identities."""
from pathlib import Path
import tempfile,subprocess,os,time,socket,base64,json
from contextlib import contextmanager
from marionette import Marionette
from cryptography import x509
from cryptography.hazmat.primitives import hashes,serialization as ser
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID,ExtendedKeyUsageOID
from datetime import datetime,timezone,timedelta
ROOT=Path(__file__).resolve().parents[1]
XPI=ROOT/'dist'/'MimeDeck-0.9.7.xpi'
def name(s):return x509.Name([x509.NameAttribute(NameOID.COMMON_NAME,s)])
def key():return rsa.generate_private_key(public_exponent=65537,key_size=2048)
class Lab:
 def __init__(self,dir):
  self.path=Path(dir)
  self.now=datetime.now(timezone.utc)
  self.caKey=key()
  self.ca=self.builder('Test CA',self.caKey,-10,1000).add_extension(x509.BasicConstraints(ca=True,path_length=None),critical=True).sign(self.caKey,hashes.SHA256())
  self.ca64=base64.b64encode(self.ca.public_bytes(ser.Encoding.DER)).decode()
  self.publicKey=key()
 def builder(self,cn,k,start,end):
  return x509.CertificateBuilder().subject_name(name(cn)).issuer_name(name("Test CA")).serial_number(x509.random_serial_number()).public_key(k.public_key()).not_valid_before(self.now+timedelta(days=start)).not_valid_after(self.now+timedelta(days=end))
 def issue(self,folder,label,addr,own=False,aliases=(),start=-1,end=90,wrong=False):
  out=self.path/folder;out.mkdir(exist_ok=True)
  k=key() if own else self.publicKey
  cert=self.builder(label,k,start,end).add_extension(x509.BasicConstraints(ca=False,path_length=None),True).add_extension(x509.SubjectAlternativeName([x509.RFC822Name(e) for e in [addr,*aliases]]),False).add_extension(x509.KeyUsage(True,False,True,False,False,False,False,None,None),True).add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH if wrong else ExtendedKeyUsageOID.EMAIL_PROTECTION]),False).sign(self.caKey,hashes.SHA256())
  (out/(label+'.cer')).write_bytes(cert.public_bytes(ser.Encoding.DER))
  if own:(self.path/(label+'.p12')).write_bytes(pkcs12.serialize_key_and_certificates(label.encode(),k,cert,None,ser.BestAvailableEncryption(b'test')))
  return cert.fingerprint(hashes.SHA256()).hex(':').upper()
class Client:
 def __init__(self,binary,lab,label):
  self.lab=lab;self.env=os.environ.copy();self.env.update(MOZ_REMOTE_ALLOW_SYSTEM_ACCESS='1',TMPDIR=str(lab.path))
  self.binary=binary;self.profile=lab.path/label;self.profile.mkdir()
 def start(self):
  with socket.socket() as sock:
   sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
  (self.profile/'user.js').write_text('user_pref("marionette.port",%s);\nuser_pref("mailnews.start_page.enabled", false);\nuser_pref("app.update.auto", false);\n'%port)
  self.t=time.monotonic()
  self.proc=subprocess.Popen([self.binary,'--headless','--no-remote','--profile',str(self.profile),'--marionette','--remote-allow-system-access'],env=self.env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  for _ in range(250):
   try:self.m=Marionette(port);break
   except ConnectionRefusedError:time.sleep(.1)
  self.m.send("Marionette:SetContext",{"value":"chrome"})
  self.m.send("WebDriver:SetTimeouts",{"script":42000})
  self.js("""Cc["@mozilla.org/security/x509certdb;1"].getService(Ci.nsIX509CertDB).addCertFromBase64(arguments[0],",C,");return true""",self.lab.ca64)
 def stop(self):
  try:self.m.execute('Services.startup.quit(Ci.nsIAppStartup.eForceQuit);return true')
  except Exception:pass
  try:self.proc.wait(timeout=6)
  except subprocess.TimeoutExpired:self.proc.terminate();self.proc.wait(timeout=8)
 def js(self,*args):return self.m.execute(*args)
 def run(self,body,*args):
  out=self.m.execute('''const done=arguments[arguments.length-1],params=Array.from(arguments).slice(0,-1);
 const {MailServices}=ChromeUtils.importESModule("resource:///modules/MailServices.sys.mjs");
 const db=Cc["@mozilla.org/security/x509certdb;1"].getService(Ci.nsIX509CertDB);
 const win=Services.wm.getMostRecentWindow("mail:3pane"),tabs=win.document.getElementById("tabmail");
 const {AddonManager}=ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
 const appID="smime-certificate-sync@sailman.eu";
 (async()=>{'''+body+'''})().then(v=>done({value:v??null})).catch(e=>done({error:String(e),stack:e.stack}));''',*args,async_=True)
  assert 'value' in out,out
  return out['value']
 def open(self,xpi=XPI):
  version=self.run('''if(params[0]){
    const f=Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);f.initWithPath(params[0]);
    const inst=await AddonManager.getInstallForFile(f);await inst.install();}
    const { ExtensionParent }=ChromeUtils.importESModule("resource://gre/modules/ExtensionParent.sys.mjs");
    const ext=ExtensionParent.GlobalManager.getExtension(appID);
    tabs.openTab("contentTab",{url:ext.baseURI.resolve("ui-070/index.html#certificates")});
    return (await AddonManager.getAddonByID(appID)).version;''',str(xpi) if xpi else '')
  for i in range(120):
   try:
    if self.page('return !!document.querySelector("h1")'):return version
   except Exception:pass
   time.sleep(.1)
  raise RuntimeError("Panel not ready")
 def page(self,code,*args,async_=False):
  return self.run('''const t=tabs.currentTabInfo,b=t.browser||tabs.getBrowserForTab(t);
   return b.browsingContext.currentWindowGlobal.getActor("MarionetteCommands").executeScript(params[0],params[1],{async:params[2],timeout:39000});''',code,list(args),async_)
 def call(self,op,**kwargs):
  out=self.page('const [k,p,done]=arguments;action(k,p).then(value=>done({value}),err=>done({error:err.message}));',op,kwargs,async_=True)
  assert 'value' in out,out
  return out['value']
 def settings(self,**change):return self.call('settings',change=change,onboarded=True)
 def identity(self,addr):
  self.run('''const a=MailServices.accounts.createAccount();a.incomingServer=MailServices.accounts.createIncomingServer("demo","example.invalid","imap");
    const id=MailServices.accounts.createIdentity();id.email=params[0];id.fullName="Test";a.addIdentity(id);MailServices.accounts.defaultAccount=a;''',addr)
 def assign(self,label,fp):
  assert self.run('''const f=Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);f.initWithPath(params[0]);return db.importPKCS12File(f,"test");''',str(self.lab.path/(label+'.p12')))==0
  data=self.call("personal")
  crt=next(c for c in data['certs'] if c['fingerprint']==fp)
  ref=dict(dbKey=crt['dbKey'],fingerprint=fp)
  return self.call('assignPersonal',request=dict(before=data['accounts'][0],changes=dict(signing=ref,encryption=ref)))
@contextmanager
def client(binary,lab,label):
 c=Client(binary,lab,label)
 try:c.start();yield c
 finally:c.stop()
