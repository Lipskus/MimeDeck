"""Local UI integration tests with simulated extension messages, no user profile."""
from pathlib import Path
import shutil, os
from playwright.sync_api import sync_playwright
ui=Path(__file__).resolve().parents[1]/'extension'/'ui-070'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
 p=b.new_page(viewport={"width":1280,"height":800})
 p.set_default_timeout(3000)
 errors=[]
 p.on('pageerror',lambda e: errors.append(str(e)))
 p.add_init_script("""window.browser={runtime:{onMessage:{addListener(){}},sendMessage:async m=>{
 if(m.smimeAction==="recipient"){
 const i=Number(m.email[0]);if(window.simulateTimeout)throw new Error("TIMEOUT");return {value:{selected:["A","B",null,"A","A"][i],matches:[{fingerprint:"A",status:i===3?"untrusted":"trusted"}]}}}
 const a={name:"Test",fingerprint:"A",emails:Array.from({length:5},(_,i)=>i+"@example.org"),notBefore:1,notAfter:Date.now()+1e11,verification:{state:"trusted"}};
 const files=[{...a,fingerprint:"B",notBefore:2,verification:{state:"untrusted",error:-8179}}];
 const rows=SyncCore.mergeInventory(files,[a],Date.now(),30);
 return {value:{settings:SyncCore.DEFAULTS,sourceResults:[],locked:[],onboarded:true,history:[],rows,summary:SyncCore.summarize(rows)}}
 }}}""")
 p.goto((ui/'index.html').as_uri())
 p.wait_for_selector('.metric')
 for scale in [100,125,150]:
  p.evaluate('(x)=>{state.settings.scale=x;render()}',scale)
  assert p.evaluate("Array.from(document.querySelectorAll('.metric')).every(x=>x.scrollWidth<=x.clientWidth+1)")
 p.get_by_text("Do weryfikacji · 1").click()
 p.wait_for_selector('#main tbody tr')
 assert p.locator('#main tbody tr').count()==1
 p.evaluate("""reportDialog({kind:"import",checked:1,imported:1,skipped:0,warnings:0,failed:0,finished:Date.now(),result:"success",mode:"manual",events:[{code:"imported",fingerprint:"A"}],sourceResults:[]})""")
 for txt in ['Wybrano zaimportowany','Wybrano inny','brak wyboru','zaufanie niepotwierdzone']:
  assert txt in p.locator('dialog').inner_text(),p.locator('dialog').inner_text()
 p.get_by_text("Sprawdź kolejne").click()
 assert '4@example.org' in p.locator('dialog').inner_text()
 p.evaluate("window.simulateTimeout=true")
 p.get_by_text("Sprawdź ponownie").click()
 assert 'Nie udało się potwierdzić wyboru' in p.locator('dialog').inner_text()
 p.evaluate("window.simulateTimeout=false")
 p.evaluate("dialog.close();navigate('settings','diagnostics')")
 p.fill('#recipient-address','0@example.org')
 p.press('#recipient-address','Enter')
 p.wait_for_selector('#recipient-result .banner')
 assert '-8179' in p.locator('#recipient-result').inner_text()
 assert not errors,errors
 print("PASS UI dashboard, filters, import checks, pagination and issuer notice")
 b.close()
