"""Capture actual MimeDeck panels in a disposable Thunderbird profile."""
from profile_lab import *
import sys
out=ROOT/'docs/images'
out.mkdir(parents=True,exist_ok=True)
with tempfile.TemporaryDirectory() as td:
 lab=Lab(td)
 groups=['Engineering','Operations','Partners']
 for i,n in enumerate('Avery Jordan Taylor Jamie Morgan Noel Cameron Riley Casey Robin Alex Sam Charlie Erin Marley Jules'.split()):
  lab.issue(groups[i%3],n,n.lower()+'@example.org',end=12 if i in (0,4) else 320)
 with client(sys.argv[1],lab,"showcase") as c:
  c.open()
  c.run("win.resizeTo(1510,1040);")
  sources=[dict(id='group'+str(i),name=g,path=str(lab.path/g),interval=60) for i,g in enumerate(groups)]
  c.settings(language='en',theme='light',startup=False,scheduled=True,mode='auto',sources=sources)
  assert c.call('sync')['imported']==16
  for n in ['Leslie','Frankie','Drew']:lab.issue(groups[1],n,n.lower()+'@example.org',end=165)
  lab.issue(groups[0],'Avery Renewed','avery@example.org',end=355)
  lab.issue(groups[2],'Past','past@example.org',start=-90,end=-10)
  c.settings(mode='manual')
  c.call('sync')
  for name,route,theme in [('overview','dashboard','light'),('comparison','comparison/all','dark'),('expiry','expiry','light'),('support','dashboard','light')]:
   c.settings(theme=theme)
   c.page("location.hash=arguments[0];return true",route)
   time.sleep(.5)
   c.page("const done=arguments[0];refresh().then(()=>done(true));",async_=True)
   if name=='support':
    c.page('about();return true')
   time.sleep(.45)
   assert c.page('return document.documentElement.lang')=='en'
   raw=c.run("""
   const b=tabs.currentTabInfo.browser||tabs.getBrowserForTab(tabs.currentTabInfo);
   const bitmap=await b.browsingContext.currentWindowGlobal.drawSnapshot(null,1,"rgb(255,255,255)");
   const canvas=win.document.createElementNS("http://www.w3.org/1999/xhtml","canvas");
   canvas.width=bitmap.width;canvas.height=bitmap.height;
   canvas.getContext("2d").drawImage(bitmap,0,0);bitmap.close();
   return canvas.toDataURL("image/png").split(",")[1];""")
   (out/(name+'.png')).write_bytes(base64.b64decode(raw))
   print(name, c.page('return document.body.innerText.slice(0,140)'))
