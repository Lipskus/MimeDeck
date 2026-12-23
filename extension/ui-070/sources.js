"use strict";
Object.assign(words,{
  webdav:["WebDAV · NAS","WebDAV · NAS"],
  DAV_URL:["Podaj adres katalogu HTTPS bez loginu, hasła i parametrów.","Enter an HTTPS folder URL without credentials or query parameters."],
  DAV_LOGIN:["Wpisz login oraz hasło lub odblokuj menedżer haseł Thunderbirda.","Enter your credentials or unlock the Thunderbird password manager."],
  DAV_DENIED:["WebDAV odmówił dostępu. Sprawdź konto, uprawnienia do odczytu i obsługę Basic.","WebDAV denied access. Check the account, read permissions and Basic support."],
  DAV_XML:["Nieprawidłowa odpowiedź WebDAV. Sprawdź adres i dostęp do katalogu.","Invalid WebDAV response. Check the folder URL and access."],
  DAV_STORE:["Nie udało się zapisać danych w menedżerze haseł.","Could not save credentials in the password manager."],
  https:["HTTPS · Plik lub indeks","HTTPS · File or index"],
  HTTPS_URL:["Podaj adres HTTPS pliku .cer lub index.json bez loginu, parametrów i fragmentu.","Enter an HTTPS .cer or index.json URL without credentials, query or fragment."],
  HTTPS_PERMISSION:["Brak dostępu do hosta. Wybierz Dostęp HTTPS lub przejdź do edycji źródła.","Host permission required. Use HTTPS access or edit the source."],
  HTTPS_INDEX:["Błędny indeks. Podaj do 100 unikalnych nazw plików .cer bez podfolderów.","Invalid index. List up to 100 unique .cer filenames without subfolders."],
  HTTPS_FAILED:["Błąd HTTPS. Sprawdź połączenie, certyfikat serwera i przekierowania.","HTTPS failed. Check connectivity, server certificate and redirects."],
  HTTPS_MISSING:["Nie znaleziono pliku na serwerze.","File not found on server."],
  HTTPS_DENIED:["Serwer odmówił dostępu. Wymagany jest odczyt bez logowania.","Access denied. This source requires anonymous read access."],
  mixed:["Różne tryby","Mixed modes"],
  INVALID_DOMAIN:["Podaj domeny bez @, gwiazdek i adresów URL, np. firma.pl.","Enter domains without @, wildcards or URLs, e.g. example.com."],
  FILTERED:["Pominięte przez filtr domen","Excluded by domain filter"],
  SOURCE_AUDIT:["Tylko audyt","Audit only"],STALE_SOURCE:["Ostatni znany wynik","Last known result"],
  inherit:["Z ustawień ogólnych","Use global settings"],
  folder:["Folder lokalny lub dysk mapowany","Local folder or mapped drive"],
  smb:["Udział sieciowy SMB / UNC","SMB / UNC network share"],
  SOURCE_LIMIT:["Limit 100 źródeł.","Limit of 100 sources."],
  SOURCE_CHANGED:["Lista źródeł uległa zmianie. Otwórz kreator ponownie.","Source list changed. Reopen the wizard."]
});
let sourceQuery="";
const scheduleFor=s=>state.schedules.find(a=>a.id===s.id)||SyncCore.rules(state.settings,s,state.locked);
const sourceTime=rule=>rule.scheduled?rule.interval+" min":word("disabled");
const sourceAction=(text,fn,opts={})=>button(text,()=>safe(fn),opts);
const enabledLabel=value=>value?tr("Tak","Yes"):tr("Nie","No");
function sourceDialog(source,setup=false){
  const initialMode=state.settings.mode;
  let globalMode=initialMode;
  const effectiveSettings=()=>({...state.settings,mode:setup?globalMode:state.settings.mode});
  if(state.locked.includes("sources"))return;
  const before=JSON.stringify(state.settings.sources);
  const editor=sourceEditor(source);
  const [nameField,pathField,kindLabel,picker,feedback,tree,recursive]=Array.from(editor.controls.children);
  const path=pathField.querySelector("input");
  const firstStep = source ? 1 : 0;
  let type=source?.provider||"folder",step=firstStep,next,preview,waiting=false;
  const grantedHosts=new Set();
  browser.permissions.getAll().then(({origins})=>origins.forEach(host=>grantedHosts.add(host))).catch(()=>{});
  const address=el("input",{id:"https-url",type:"url",autocomplete:"off",spellcheck:"false",maxlength:4096,
    value:type==="https"?source.path:"",placeholder:"https://pki.example.com/certs/index.json"});
  const davPath=el("input",{id:"dav-url",type:"url",placeholder:"https://nas.example.com:5006/Certyfikaty/",
    value:type==="webdav"?source.path:"",maxlength:4096,autocomplete:"off"});
  const user=el("input",{id:"dav-user",type:"text",maxlength:256,autocomplete:"off"});
  const pass=el("input",{id:"dav-password",type:"password",maxlength:2048,autocomplete:"new-password"});
  dialog.addEventListener("close",()=>{pass.value="";user.value="";},{once:true});
  davPath.addEventListener("input",()=>{pass.value="";});
  const login=()=>user.value||pass.value ? {user:user.value.trim(),secret:pass.value}:undefined;
  const mode=select(["inherit","audit","manual","auto"].map(k=>[k,word(k)]),source?.mode||"inherit",{id:"source-mode"});
  const interval=el("input",{id:"source-interval",type:"number",min:5,max:1440,step:1,value:source?.interval||"",placeholder:String(state.settings.interval),disabled:state.locked.includes("interval")});
  const domains=el("input",{id:"source-domains",type:"text",value:source?.domains.join(", ")||"",placeholder:"example.com, firma.pl"});
  const start=checkbox(tr("Po uruchomieniu","At startup"),source?.startup!==false,()=>{});
  const repeat=checkbox(tr("Cyklicznie","Periodically"),source?.scheduled!==false,()=>{});
  const schedule=()=>({mode:mode.value,interval:interval.value?Number(interval.value):null,domains:domains.value,startup:start.querySelector("input").checked,scheduled:repeat.querySelector("input").checked});
  const steps=[tr("Dostawca","Provider"),tr("Połączenie","Connection"),tr("Foldery","Folders"),tr("Zasady","Rules"),tr("Podgląd","Preview")];
  const title=setup?tr("Pierwsze źródło","First source"):source?tr("Edytuj źródło","Edit source"):tr("Dodaj źródło","Add source");
  function page(){
    const dav=type==="webdav",web=dav||type==="https";
    const route=[0,1,2,3,4].filter(i=>i>=firstStep && !(web&&i===2));
    const position=route.indexOf(step);
    let content;
    if(step===0){
      content=ownStack(el("h2",{},tr("Wybierz typ źródła","Choose a source type")),
        el("div",{cls:"provider-grid"},...["folder","smb","https","webdav"].map(key=>button(word(key),()=>{type=key;page();},{glyph:["https","webdav"].includes(key)?"lock":key==="folder"?"folder":"layers",cls:"source-tile "+(type===key?"marked":""),"aria-pressed":String(key===type)}))),
        banner(dav?tr("Katalog WebDAV przez HTTPS, np. na Synology lub QNAP. Wymaga dostępu do odczytu.","WebDAV over HTTPS, e.g. on Synology or QNAP. Read permission required."):web?tr("Odczyt publicznych certyfikatów .cer przez HTTPS bez logowania.","Read public .cer certificates over HTTPS without signing in."):type==="folder"?tr("Wybierz też lokalną kopię folderu synchronizowanego przez OneDrive lub Google Drive. Pliki muszą być dostępne na tym komputerze.","You can also use a local OneDrive or Google Drive mirror. Files must be available on this computer."):
          tr("Udział korzysta z uprawnień użytkownika systemu Windows. Wtyczka nie zapisuje hasła.","The share uses Windows credentials. No password is stored by this add-on.")));
    }else if(step===1&&dav){
      content=ownStack(nameField,field(tr("Adres katalogu WebDAV (HTTPS)","WebDAV folder URL (HTTPS)"),davPath),
        ownPair(field(tr("Login","Username"),user),field(tr("Hasło aplikacji","App password"),pass)),
        source?.davRef&&el("small",{},tr("Zostaw oba pola puste, aby użyć zapisanego konta. Zmiana adresu wymaga ponownego logowania.","Leave both fields empty to reuse the saved account. A new URL requires credentials.")),
        banner(tr("Basic przez HTTPS. Odczyt do 100 plików .cer bez podfolderów. Dane konta trafią do menedżera haseł po zapisaniu źródła.","Basic over HTTPS. Up to 100 .cer files, no subfolders. Credentials are stored in the password manager when you save.")));
    }else if(step===1&&web){
      content=ownStack(nameField,field(tr("Adres HTTPS","HTTPS URL"),address),
        banner(tr("Wskaż jeden plik .cer lub index.json z listą plików w tym samym katalogu. Bez haseł, tokenów i przekierowań.","Choose a single .cer file or index.json listing files in the same folder. No passwords, tokens or redirects.")),
        el("details",{},el("summary",{},tr("Przykład index.json","Sample index.json")),el("code",{},'{"files":["anna.cer","jan.cer"]}')),
        el("small",{},tr("Dalej poprosi o dostęp HTTPS do hosta. Pierwsze pobranie nastąpi po kliknięciu Pokaż podgląd.","Next requests HTTPS access to this host. The first download starts when you select Show preview.")));
    }else if(step===1){
      path.placeholder=type==="smb"?String.raw`\\serwer\zasob\Certyfikaty`:"C:\\Certyfikaty";
      content=ownStack(el("strong",{},word(type)),nameField,pathField,source ? null : kindLabel,picker,feedback);
    }else if(step===2){
      content=ownStack(el("span",{cls:"code"},path.value),feedback,tree,recursive);
    }else if(step===3){
      const actual=el("div",{role:"status"});
      const explain=()=>{
        const rule=SyncCore.rules(effectiveSettings(),schedule(),state.locked);
        actual.replaceChildren(banner(tr("Aktywne zasady","Effective rules")+" · "+word(rule.mode)+" · "+sourceTime(rule)+" · "+tr("Przy starcie","At startup")+" · "+enabledLabel(rule.startup)));
      };
      for(const node of [mode,start,repeat,interval])node.oninput=explain;
      explain();
      content=ownStack(setup&&modeSelector(globalMode,value=>{globalMode=value;explain();},state.locked.includes("mode")),ownPair(
        panel(tr("Harmonogram","Schedule"),"clock",ownStack(start,repeat,field(tr("Minuty (5–1440)","Minutes (5–1440)"),interval),tr("Puste pole dziedziczy interwał ogólny.","Leave blank to inherit the global interval."))),
        panel(tr("Import","Import"),"lock",ownStack(setup?tr("Pierwsze źródło dziedziczy wybrany tryb.","The first source inherits the selected mode."):field(tr("Tryb źródła","Source mode"),mode),field(tr("Dozwolone domeny","Allowed domains"),domains),
          tr("Puste pole dopuszcza wszystkie domeny. Każdy adres certyfikatu musi pasować dokładnie.","Blank allows all domains. Every certificate address must match exactly.")))),
        actual,el("small",{},tr("Ustawienia ogólne ograniczają tryb importu, harmonogram i uruchamianie.","Global settings limit import mode, scheduling and startup.")));
    }else{
      const rule=SyncCore.rules(effectiveSettings(),next,state.locked);
      const s=preview.summary;
      content=ownStack(el("strong",{},next.name+" · "+word(rule.mode)+" · "+sourceTime(rule)),el("span",{cls:"code"},next.path),
        banner(tr("Podgląd nie importuje certyfikatów.","Preview does not import certificates.")),
        ...preview.errors.slice(0,3).map(e=>banner(word(e.code)+" · "+tr("Możesz zapisać źródło i sprawdzić je później.","Save this source and check it later."),"warn","warning")),
        ownLine(tr("Pliki","Files")+" · "+preview.checked,word("missing")+" · "+s.missing,word("newer")+" · "+s.newer,word("invalid")+" · "+s.invalid,word("matched")+" · "+s.matched,word("FILTERED")+" · "+preview.filtered),
        el("div",{cls:"ca-scroll"},table([word("owner"),word("certState")],preview.rows.map(r=>el("tr",{},cell(r.name),cell(ownLine(...r.statuses.map(k=>badge(k)))))))),
        preview.rows.length===40&&el("small",{},tr("Podgląd do 40 pozycji.","Preview limited to 40 entries.")));
    }
    const error=el("div",{role:"alert"});
    const back=button(tr("Wstecz","Back"),()=>{if(step>firstStep){step=route[position-1];page();}},{disabled:step===firstStep});
    const forward=button(step===4?tr("Zapisz źródło","Save source"):step===3?tr("Pokaż podgląd","Show preview"):tr("Dalej","Next"),async()=>{
      if(waiting)return;
      waiting=true;
      forward.disabled=back.disabled=true;
      try{
        if(step===1&&web){
          const parse=()=>dav?SyncCore.davURL(davPath.value.trim()):SyncCore.httpsURL(address.value.trim());
          const url=parse();
          if(dav){
            const entry=login();
            if(entry ? !entry.user||!entry.secret||entry.user.includes(":") : !source?.davRef||source.path!==url.href)
              throw new Error("DAV_LOGIN");
          }
          const candidate=SyncCore.normalizeSource({...source,provider:type,path:url.href,
            name:nameField.querySelector("input").value.trim()||url.host+url.pathname});
          const host=SyncCore.hostPattern(url);
          const granted=grantedHosts.has(host) ? await browser.permissions.contains({origins:[host]}) :
            await browser.permissions.request({origins:[host]});
          if(granted)grantedHosts.add(host);
          else grantedHosts.delete(host);
          if(!granted)throw new Error("HTTPS_PERMISSION");
          if(parse().href!==url.href)throw new Error("SOURCE_CHANGED");
          next=candidate;
        }else if(step===1){
          if(!path.value.trim())throw new Error("INVALID_SOURCE");
          if(SyncCore.normalizeSource({path:path.value}).provider!==type){
            throw new Error(source
              ? tr("Ścieżka nie pasuje do zapisanego typu. Aby zmienić typ, dodaj nowe źródło.","Path does not match the saved type. To change type, add a new source.")
              : tr("Ścieżka nie pasuje do typu źródła. Popraw ją lub wróć do wyboru typu.","Check the path or go back to choose a different source type."));
          }
          await editor.probe();
        }
        if(step===2)next=await editor.read();
        if(step===3){
          if(!interval.checkValidity())throw new Error(tr("Wpisz od 5 do 1440 minut.","Use 5 to 1440 minutes."));
          next=SyncCore.normalizeSource({...next,...schedule()});
          error.replaceChildren(el("progress",{}));
          preview=await action("sourcePreview",{source:next,login:dav?login():undefined});
          if(dav&&preview.errors.length&&!preview.checked)throw new Error(preview.errors[0].code);
        }
        if(!dialog.open||!error.isConnected)return;
        if(step===4){
          if(before!==JSON.stringify(state.settings.sources))throw new Error("SOURCE_CHANGED");
          const list=state.settings.sources;
          if(!source&&list.length>=100)throw new Error("SOURCE_LIMIT");
          const credentials=dav&&login()?{...login(),id:next.id,path:next.path}:undefined;
          if(setup&&initialMode!==state.settings.mode)throw new Error("SOURCE_CHANGED");
          await save({...(setup?{mode:globalMode}:{}),sources:source?list.map(s=>s.id===next.id?next:s):[...list,next]},true,credentials);
          pass.value="";
          activeSource=next.id;sourceQuery="";dialog.close();navigate("sources");return;
        }
        step=route[position+1];page();
      }catch(e){error.replaceChildren(banner(word(e.message),"bad","x"));}
      finally{waiting=false;forward.disabled=false;back.disabled=step===firstStep;}
    },{cls:"primary"});
    modal(title,[wizardSteps(route.map(i=>steps[i]),position),content,error],
      [setup?sourceAction(tr("Pomiń konfigurację","Skip setup"),async()=>{if(!waiting){await save({},true);dialog.close();}}):closeButton(word("CANCEL")),back,forward],"source");
  }
  page();
}
function sourceView(){
  const locked=state.locked.includes("sources")||Boolean(state.progress);
  const list=state.settings.sources;
  const visible=list.filter(s=>[s.name,s.path,s.provider,...s.domains].join(" ").toLowerCase().includes(sourceQuery.trim().toLowerCase()));
  const chosen=visible.find(s=>s.id===activeSource)||visible[0];
  const info=s=>state.sourceResults.find(x=>x.sourceId===s.id);
  const last=chosen&&info(chosen),rule=chosen&&scheduleFor(chosen);
  const btnEdit=source=>button(tr("Edytuj","Edit"),()=>sourceDialog(source),{cls:"small",disabled:locked});
  const remove=()=>modal(tr("Odłącz źródło","Disconnect source"),[el("strong",{},chosen.name),banner(tr("Pliki źródłowe i certyfikaty w NSS pozostaną bez zmian.","Source files and NSS certificates will remain intact."))],
    [closeButton(),sourceAction(tr("Odłącz","Disconnect"),async()=>{await save({sources:state.settings.sources.filter(s=>s.id!==chosen.id)});dialog.close();})]);
  return heading(word("sources"),ownStack(
    state.locked.includes("sources")&&banner(tr("Źródła są zarządzane przez administratora.","Sources are managed by your administrator."),"","lock"),
    ownLine(el("input",{type:"search",value:sourceQuery,id:"source-search",placeholder:tr("Nazwa, ścieżka, domena…","Name, path, domain…"),oninput:e=>{sourceQuery=e.target.value;renderSearch("source-search");}}),
      button(tr("Testuj dostępność","Test access"),()=>testSource(chosen),{glyph:"sync",disabled:!chosen||!!state.progress}),
      sourceAction(tr("Dostęp HTTPS","HTTPS access"),httpsPermissions,{glyph:"lock"})),
    table([word("source"),tr("Typ","Type"),word("certState"),word("certificates"),tr("Ostatni odczyt","Last checked"),tr("Następny","Next"),tr("Włączone","Enabled"),tr("Operacje","Actions")],
      visible.map(s=>el("tr",{cls:s===chosen?"selected":""},
        cell(button(s.name,()=>{activeSource=s.id;render();},{cls:"text"})),cell(s.provider==="webdav"?"WebDAV":s.provider==="https"?"HTTPS":s.provider==="smb"?"SMB":tr("Folder","Folder")),
        cell(sourceStatus(s)),cell(count(info(s)?.count)),cell(date(info(s)?.time,true)),cell(date(scheduleFor(s).next,true)),
        cell(checkbox(enabledLabel(s.active),s.active,v=>safe(()=>save({sources:list.map(x=>s.id===x.id?{...x,active:v}:x)})),locked)),cell(btnEdit(s))))),
    last?.stale&&banner(tr("Brak bieżącego odczytu. Poprzednie wyniki są wyłącznie do podglądu.","No current read. Previous entries are read-only."),"warn","warning"),
    chosen&&ownPair(
      panel(chosen.name,"folder",ownStack(el("span",{cls:"code"},chosen.path),metadata([
        ...(chosen.provider==="webdav"?[[tr("Typ","Type"),"WebDAV · HTTPS"],[tr("Konto","Account"),chosen.davRef?tr("Zapisane","Saved"):tr("Wymaga konfiguracji","Setup required")]]:chosen.provider==="https" ? [[tr("Typ","Type"),chosen.path.endsWith("/index.json")?"HTTPS · index.json":"HTTPS · .cer"]] : [[tr("Podkatalogi","Subfolders"),enabledLabel(chosen.recursive)],
        [tr("Foldery","Folders"),chosen.folders.map(f=>f||"/").join(", ")],
        [tr("Wykluczenia","Exclusions"),chosen.excluded.join(", ")||"—"]]),
        [tr("Domeny","Domains"),chosen.domains.join(", ")||word("all")]]),
        ownLine(btnEdit(chosen),button(tr("Odłącz","Disconnect"),remove,{disabled:locked})))),
      panel(tr("Synchronizacja","Synchronization"),"sync",ownStack(metadata([
        [tr("Tryb efektywny","Effective mode"),word(rule.mode)],[tr("Harmonogram","Schedule"),sourceTime(rule)],
        [tr("Przy starcie","At startup"),enabledLabel(rule.startup)],
        [tr("Ostatni pełny odczyt","Last full scan"),date(last?.lastGood,true)],
        [tr("Import przy odczycie","Imported on scan"),count(last?.imported)],[word("FILTERED"),count(last?.filtered)],[tr("Czas odczytu","Scan time"),last?.duration!=null?last.duration+" ms":"—"]]),
        last?.errors?.length>0&&banner([word(last.errors[0].code),
          rule.next?tr("Ponowienie","Retry")+" · "+date(rule.next,true):tr("Brak zaplanowanej próby.","No retry scheduled."),
          ["DAV_DENIED","DAV_LOGIN"].includes(last.errors[0].code)&&!locked&&button(tr("Zmień dane logowania","Update credentials"),()=>sourceDialog(chosen),{cls:"small"})],"warn","warning"),
        last?.errors?.length>0&&banner(tr("Kolejne nieudane odczyty","Consecutive failures")+" · "+last.failures,"warn","warning"),
        ownLine(button(tr("Synchronizuj to źródło","Sync this source"),()=>runWithProgress("sync",{sourceId:chosen.id}),{cls:"primary",disabled:!chosen.active||!!state.progress}),
          button(word("history"),()=>{historySource=chosen.id;historyDays=0;historyResult=historyQuery="";eventTab=false;navigate("history");})))))));
}

async function httpsPermissions(){
  const {origins}=await browser.permissions.getAll();
  const hosts=[...new Set([...origins.filter(o=>o.startsWith("https://")),
    ...state.settings.sources.filter(s=>["https","webdav"].includes(s.provider)).map(s=>SyncCore.hostPattern(new URL(s.path)))])].sort();
  const rows=hosts.map(origin=>{
    const names=state.settings.sources.filter(s=>["https","webdav"].includes(s.provider) &&
      SyncCore.hostPattern(new URL(s.path))===origin).map(s=>s.name);
    const grant=sourceAction(tr("Zezwól","Allow"),async()=>{
      if(!await browser.permissions.request({origins:[origin]}))throw new Error("HTTPS_PERMISSION");
      await httpsPermissions();
    },{disabled:Boolean(state.progress)});
    const revoke=sourceAction(tr("Cofnij dostęp","Revoke access"),async()=>{
      await browser.permissions.remove({origins:[origin]});
      await httpsPermissions();
    },{disabled:Boolean(state.progress)});
    return el("tr",{},cell(origin),cell(names.join(", ")||"—"),cell(origins.includes(origin)?revoke:grant));
  });
  modal(tr("Dostęp HTTPS","HTTPS access"),[
    banner(tr("Cofnięcie dostępu zatrzyma pobieranie ze wszystkich źródeł na tym hoście. Kliknij Zezwól, aby przywrócić zgodę.","Revoking access stops downloads from every source on this host. Click Allow to grant access again.")),
    rows.length ? table([tr("Host","Host"),word("sources"),""],rows) :
      el("p",{},tr("Brak przyznanych uprawnień HTTPS.","No HTTPS access granted."))
  ],[closeButton()]);
}
