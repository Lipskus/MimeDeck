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
 p.add_init_script("""window.browser={permissions:{getAll:async()=>({origins:[]})},runtime:{onMessage:{addListener(){}},sendMessage:async m=>{
 const settings=SyncCore.normalize({sources:[{id:"s",name:"Team",path:"/test/"+'ab'.repeat(100)}]});
 const a={name:"Test",fingerprint:"A",emails:["name@example.org"],notBefore:1,notAfter:Date.now()+1e11,verification:{state:"trusted"}};
 const rows=SyncCore.mergeInventory([{...a,sourceId:"s",sourceName:"Team"}],[a],Date.now(),30);
 return {value:{settings,schedules:[],sourceResults:[],locked:[],onboarded:true,history:[],rows,summary:SyncCore.summarize(rows)}}
 }}}""")
 p.goto((ui/'index.html').as_uri())
 p.wait_for_selector('.metric')
 for scale in [100,125,150]:
  for w in [1280,950,720,520]:
   p.set_viewport_size(dict(width=w,height=650))
   for lang,theme in [(l,t) for l in ('pl','de','es','it','fr','en') for t in ('light','dark')]:
    p.evaluate('([scale,language,theme])=>{Object.assign(state.settings,{scale,language,theme});render()}',[scale,lang,theme])
    for route in ['dashboard','sources','settings/appearance','comparison/all','settings/diagnostics']:
     p.evaluate('r=>{history.replaceState(null,"","#"+r);readRoute()}',route)
     diff=p.evaluate('document.documentElement.scrollWidth-innerWidth')
     assert diff<=1,(w,lang,scale,route,diff)
     assert p.evaluate("""() => {
       const a=document.querySelector('#nav .coffee');
       return a.href==="https://buycoffee.to/lipskus" && a.title===a.getAttribute('aria-label') &&
         a.scrollWidth<=a.clientWidth+1 && a.querySelector("svg").getBoundingClientRect().width>0;
     }"""),(lang,theme,w,scale,route)
    p.evaluate('sourceDialog()')
    assert p.locator('.source-tile').count()==4
    assert p.evaluate("dialog.scrollWidth<=dialog.clientWidth+1&&dialog.getBoundingClientRect().bottom<=innerHeight+1")
    p.keyboard.press('Escape')
    p.wait_for_selector('dialog',state="hidden")
 p.set_viewport_size(dict(width=1280,height=800))
 p.evaluate('history.replaceState(null,"","#settings/appearance");readRoute()')
 p.select_option('#theme-choice','system')
 for scheme in ['dark','light']:
  p.emulate_media(color_scheme=scheme)
  p.wait_for_function('t=>document.documentElement.dataset.theme===t',arg=scheme)
 p.evaluate('reportMenu()')
 assert p.get_by_role('button',name='CSV').is_disabled()
 p.get_by_role('checkbox').check()
 assert p.get_by_role('button',name='CSV').is_enabled()
 assert not errors,errors
 print('PASS 720 route/size/theme checks, provider dialog, Escape, theme switching and export opt-in')
 b.close()
