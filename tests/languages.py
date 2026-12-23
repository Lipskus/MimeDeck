"""Verify persistence, translated views, support links and NSS diagnostics."""
from profile_lab import *
import sys
titles={'en':'Overview','pl':'Przegląd','de':'Übersicht','fr':'Vue d’ensemble','es':'Resumen','it':'Panoramica'}
with tempfile.TemporaryDirectory() as td:
 lab=Lab(td)
 with client(sys.argv[1],lab,'language') as c:
  assert c.open()==VERSION
  assert c.call('diagnostics')['nss']['count']==0
  for lang,title in titles.items():
   c.settings(language=lang)
   c.page('location.hash="#dashboard";return true')
   c.page('const done=arguments[0];refresh().then(()=>done(true));',async_=True)
   assert c.page("return document.documentElement.lang")==lang
   assert c.page("return document.querySelector('h1').innerText")==title
   assert c.page('return document.querySelector(".brand img").naturalWidth')>0
   nav=c.page('const a=document.querySelector("#nav .coffee");return [a.href,a.title,a.getAttribute("aria-label"),a.target,a.rel]')
   assert nav[0]=='https://buycoffee.to/lipskus' and nav[1]==nav[2] and nav[3]=='_blank' and 'noreferrer' in nav[4]
   c.page('const done=arguments[0];about().then(()=>done(true))',async_=True)
   a=c.page('const a=document.querySelector("dialog .coffee");return [a.href,a.rel,a.innerText]')
   assert a[2]==nav[1] and c.page('return document.querySelector(".author-details a").href')=='https://github.com/Lipskus'
   assert a[0]=='https://buycoffee.to/lipskus' and 'noreferrer' in a[1] and len(a[2])>4
   c.page("document.querySelector('dialog').close();return true")
   c.page("navigate('settings','appearance');return true")
   time.sleep(.18)
   assert c.page('return !!document.querySelector("option[value=it]")')
   print('PASS',lang,title,a[2],flush=True)
  c.stop();c.start();c.open(None)
  assert c.call("status")["settings"]["language"]=='it'
  print('PASS restart')
