from profile_lab import *
import sys,socketserver,threading,smtplib
# Disposable loopback-only SMTP sink. Never routes mail off this host.
def deliver(raw,addr,path):
 class Sink(socketserver.StreamRequestHandler):
  def handle(self):
   self.wfile.write(b'220 localhost test\r\n')
   while line:=self.rfile.readline():
    command=line.split()[0].upper()
    if command==b'QUIT':
     self.wfile.write(b'221 bye\r\n');return
    if command==b'DATA':
     self.wfile.write(b'354 ready\r\n')
     with path.open('wb') as f:
      while part:=self.rfile.readline():
       if part==b'.\r\n':break
       f.write(part[1:] if part.startswith(b'..') else part)
    self.wfile.write(b'250 ok\r\n')
 with socketserver.TCPServer(('127.0.0.1',0),Sink) as server:
  t=threading.Thread(target=server.handle_request,daemon=True);t.start()
  with smtplib.SMTP(*server.server_address,local_hostname="localhost",timeout=8) as smtp:
   smtp.sendmail('test@example.org',[addr],raw)
  t.join(3)
 assert path.read_bytes().rstrip()==raw.rstrip()
 return path
def compose(c,addr,text):
 result=c.run('''const {MimeMessage}=ChromeUtils.importESModule("resource:///modules/MimeMessage.sys.mjs");
 const id=MailServices.accounts.defaultAccount.defaultIdentity;
 const f=Cc["@mozilla.org/messengercompose/composefields;1"].createInstance(Ci.nsIMsgCompFields);
 f.from=id.email;f.to=params[0];f.subject="S/MIME lab";
 const sm=Cc["@mozilla.org/messengercompose/composesecure;1"].createInstance(Ci.nsIMsgComposeSecure);
 sm.requireEncryptMessage=true;sm.signMessage=true;
 const fp=await new Promise(resolve=>sm.asyncFindCertByEmailAddr(params[0],{QueryInterface:ChromeUtils.generateQI(["nsIDoneFindCertForEmailCallback"]),findCertDone(a,c){sm.cacheValidCertForEmail(a,c?.dbKey||"");resolve(c?.sha256Fingerprint)}}));
 if(!fp)throw Error("No recipient");
 f.composeSecure=sm;
 const msg=new MimeMessage(id,f,"","text/plain",params[1]+"\\r\\n",Ci.nsIMsgSend.nsMsgDeliverNow,"",Ci.nsIMsgCompType.New,[],Cc["@mozilla.org/messengercompose/sendreport;1"].createInstance(Ci.nsIMsgSendReport));
 const file=await msg.createMessageFile();return file.path;''',addr,text)
 raw=Path(result).read_bytes()
 assert text.encode() not in raw and b'pkcs7-mime' in raw.lower(),raw[:120]
 print('PASS Thunderbird encrypted MIME',len(raw))
 return deliver(raw,addr,c.lab.path/(text.replace(" ","-")+".eml"))
def read(c,path,text):
 c.run('''const f=Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);f.initWithPath(params[0]);
 const {MailUtils}=ChromeUtils.importESModule("resource:///modules/MailUtils.sys.mjs");
 Services.prefs.setIntPref("mail.openMessageBehavior",0);MailUtils.openEMLFile(win,f,Services.io.newFileURI(f));''',str(path))
 for _ in range(60):
  result=c.run('''const w=Services.wm.getMostRecentWindow("mail:messageWindow");if(!w)return "no window";
 const doc=w.document.getElementById("messageBrowser")?.contentDocument;
 const body=doc?.getElementById("messagepane")?.contentDocument?.body;
 const msg=doc?.defaultView;
 return {text:body?.innerText,signature:msg?.gSignatureStatus,encryption:msg?.gEncryptionStatus,success:Ci.nsICMSMessageErrors.SUCCESS};''')
  if isinstance(result,dict) and text in (result.get("text") or "") and result.get("signature")==result["success"]==result.get("encryption"):break
  time.sleep(.15)
 else:raise AssertionError(result)
 print("PASS SMTP localhost, Thunderbird verified signature and decrypted",text)
with tempfile.TemporaryDirectory() as td:
 lab=Lab(td);alice='alice@example.org';bob='bob@example.org'
 af=lab.issue('a','alice',alice,True)
 bf=lab.issue('b','bob',bob,True)
 new=lab.issue('new','alice2',alice,True,end=365)
 with client(sys.argv[1],lab,"alpha") as a,client(sys.argv[1],lab,"beta") as b:
  for c,label,addr,fp,source,dest,peer in [(a,'alice',alice,af,'b',bob,bf),(b,'bob',bob,bf,'a',alice,af)]:
   assert c.open()==VERSION
   c.identity(addr);c.assign(label,fp)
   c.settings(sources=[dict(path=str(lab.path/source),id='test')],mode='auto',scheduled=False,startup=False)
   assert c.call("sync")['imported']==1
   assert c.call('recipient',email=dest)['selected']==peer
  print('PASS identities and recipient sync')
  original=compose(a,bob,'Blue test 095')
  read(b,original,'Blue test 095')
  reply=compose(b,alice,'Green reply 095')
  read(a,reply,'Green reply 095')
  a.assign('alice2',new)
  a.stop();a.start();assert a.open(None)==VERSION
  assert a.call('personal')['accounts'][0]['encryption']==next(x['dbKey'] for x in a.call('personal')['certs'] if x['fingerprint']==new)
  read(a,reply,'Green reply 095')
