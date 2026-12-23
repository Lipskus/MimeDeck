"use strict";
// Keep identity metadata in the current view only. Native dialogs handle key material.
let own;
function resetPersonal(){
  own={data:null,step:0,busy:false,error:"",key:"",fp:"",query:"",backup:new Set(),edit:null};
}
const ownButton=(label,fn,primary=false,disabled=false,glyph)=>button(label,()=>safe(fn),{cls:primary?"primary":"",disabled:disabled||own.busy,glyph});
const ownStack=(...children)=>el("div",{cls:"stack"},children);
const ownLine=(...children)=>el("div",{cls:"inline"},children);
const ownPair=(...children)=>el("div",{cls:"columns equal"},children);
const ownAccount=()=>own.data.accounts.find(a=>a.key===own.key);
const ownCert=()=>own.data.certs.find(c=>c.fingerprint===own.fp);
const ownMatches=(c,a)=>Boolean(c&&a&&c.emails.includes(a.email.toLowerCase()));
const canUse=(c,a,r)=>ownMatches(c,a)&&c.key&&c[r].state==="trusted"&&c.notBefore<=Date.now()&&c.notAfter>Date.now();
const roleName=r=>r==="signing"?tr("Podpisywanie","Signing"):tr("Szyfrowanie","Encryption");
const purposes=["signing","encryption"];
const linked=(a,r)=>own.data.certs.find(c=>c.dbKey===a[r]);
const brief=c=>c?c.name+" · "+date(c.notAfter)+" · "+c.fingerprint.slice(0,11):"—";
const testBadge=(ok,text)=>badge(ok?"available":"unavailable",text);
const accountLabel=a=>a.email+" · "+(a.name||a.key)+" ("+a.key+")";
function chooseAccount(a){
  own.key=a?.key||"";
  own.edit=a?{signing:a.signing,encryption:a.encryption,sign:a.sign,policy:a.policy}:null;
}
function chooseCert(c){
  own.fp=c?.fingerprint||"";
  own.use={};
  for(const r of purposes) own.use[r]=canUse(c,ownAccount(),r);
}
function pickCert(c){
  chooseAccount(own.data.accounts.find(a=>purposes.some(r=>a[r]===c.dbKey))||own.data.accounts.find(a=>ownMatches(c,a)));
  chooseCert(c);
}
async function loadPersonal(afterImport=false){
  const current=own;
  current.busy=true;
  current.error="";
  try {
    const data=await action("personal");
    if(current!==own)return;
    const added=data.certs.filter(c=>c.key&&!own.previous?.has(c.fingerprint));
    own.data=data;
    chooseAccount(ownAccount()||data.accounts[0]);
    if(afterImport){
      chooseCert(added.find(c=>ownMatches(c,ownAccount()))||added[0]||data.certs.find(c=>ownMatches(c,ownAccount())));
      own.step=3;
      own.newKeys=added.length;
    }else{
      own.step=0;
      const c=ownCert()||data.certs[0];
      if(c&&route.view==="personal")pickCert(c);
    }
  }catch(e){current.error=word(e.message);}
  finally{current.busy=false;if(current===own)render();}
}
function personalView(){
  if(own.error)return heading(word(route.view),ownStack(banner(own.error,"bad","x"),ownButton(tr("Ponów","Retry"),()=>loadPersonal())));
  if(!own.data){
    if(!own.busy)void loadPersonal();
    return heading(word(route.view),el("progress",{}));
  }
  if(own.step==="backup")return backupView();
  if(own.step==="renew")return renewView();
  if(own.step)return personalWizard();
  if(route.view==="accounts")return accountsView();
  if(route.view==="tests")return heading(word("tests"),ownStack(accountTests(),...diagnosticsView()));
  const c=ownCert();
  const rows=own.data.certs.filter(x=>[x.name,...x.emails,x.issuerName,x.fingerprint].join(" ").toLowerCase().includes(own.query.toLowerCase()));
  return heading(word("personal"),ownStack(
    ownLine(ownButton(tr("Importuj P12 / PFX","Import P12 / PFX"),()=>startPersonal(),true,false,"upload"),
      ownButton(tr("Kopia zapasowa","Backup"),()=>{
        own.backup=new Set(c?.key?[c.fingerprint]:[]);own.step="backup";render();
      },false,!own.data.certs.some(x=>x.key),"download"),refreshOwn(),
      el("input",{id:"own-search",type:"search",placeholder:tr("Szukaj certyfikatu…","Find certificate…"),value:own.query,oninput:e=>{own.query=e.target.value;renderSearch("own-search");}})),
    table([tr("Konto / właściciel","Account / owner"),word("issuer"),word("to"),tr("Klucz prywatny","Private key"),tr("Stan","Status")],rows.map(x=>{
      const assigned=own.data.accounts.some(a=>purposes.some(r=>a[r]===x.dbKey));
      const age=x.notAfter<=Date.now()?"expired":x.notBefore>Date.now()?"notYet":x.notAfter-Date.now()<state.settings.expires*86400000?"expiring":null;
      return el("tr",{cls:x===c?"selected":""},cell(button(x.emails.join(", ")||x.name,()=>{pickCert(x);render();},{cls:"text"})),
        cell(x.issuerName),cell(date(x.notAfter)),cell(keyBadge(x)),cell(age?badge(age):!x.key?badge("missing"):!purposes.some(r=>x[r].state==="trusted")?badge("unverified"):assigned?badge("success",tr("Przypisany","Assigned")):badge("local",tr("Nieprzypisany","Unassigned"))));
    })),
    c&&rows.includes(c)&&ownPair(panel(tr("Szczegóły certyfikatu","Certificate details"),"cert",ownStack(certFacts(c),
      ownButton(tr("Pokaż szczegóły","Show details"),()=>modal(c.name,ownStack(certFacts(c),metadata([["SHA-256",c.fingerprint],[tr("Wystawca","Issuer"),c.issuer],[tr("Podmiot","Subject"),c.subject]]),verificationTable(c,ownAccount())),[closeButton()])))),
      panel(tr("Przypisanie do konta","Account assignment"),"mail",ownStack(
        ...purposes.map(r=>el("div",{},el("strong",{},roleName(r)+" · "),own.data.accounts.filter(a=>a[r]===c.dbKey).map(a=>a.email).join(", ")||"—")),
        ownLine(ownButton(tr("Przypisz do konta","Assign to account"),()=>{own.step=3;own.newKeys=null;render();},false,!c.key||!own.data.accounts.length),
        ownButton(tr("Odnów","Renew"),()=>{own.old=c;own.step="renew";render();},false,!ownAccount())))))
  ));
}
function certFacts(c){
  return metadata([[tr("Właściciel","Owner"),c.name],["E-mail",c.emails.join(", ")],[word("issuer"),c.issuerName],
    [word("from"),date(c.notBefore)],[word("to"),date(c.notAfter)],[tr("Numer seryjny","Serial"),c.serial],[tr("Magazyn","Token"),c.token]]);
}
function keyBadge(c){return testBadge(c.key,c.key?tr("Dostępny","Available"):tr("Brak","Missing"));}
function refreshOwn(){return ownButton(tr("Odśwież","Refresh"),()=>loadPersonal(),false,false,"sync");}
function accountSelect(){
  return field(tr("Konto pocztowe","Mail account"),select(own.data.accounts.map(a=>[a.key,accountLabel(a)]),own.key,{id:"own-account",onchange:e=>{
    chooseAccount(own.data.accounts.find(a=>a.key===e.target.value));chooseCert(ownCert());render();
  }}));
}
function verificationTable(c,a){
  const valid=c.notAfter>Date.now()&&c.notBefore<=Date.now();
  return table([tr("Test","Check"),tr("Wynik","Result"),tr("Szczegóły","Details")],[
    ["E-mail",testBadge(ownMatches(c,a),ownMatches(c,a)?tr("Zgodny","Match"):tr("Sprawdź konto","Check account")),c.emails.join(", ")],
    [word("expiry"),badge(valid?"valid":c.notAfter<=Date.now()?"expired":"notYet"),date(c.notAfter)],
    [tr("Klucz prywatny","Private key"),keyBadge(c),c.token],
    ...purposes.map(r=>[roleName(r),badge(c[r].state),c[r].error?word(c[r].error):c[r].chain?.map(n=>n.name).join(" → ")])
  ].map(row=>el("tr",{},row.map(v=>cell(v)))));
}
function startPersonal(){
  own.previous=new Set(own.data.certs.filter(c=>c.key).map(c=>c.fingerprint));
  own.step=1;own.newKeys=null;render();
}
function cancelOwn(){return ownButton(tr("Anuluj","Cancel"),()=>{resetPersonal();render();});}
function manager(backup=false){
  return ownButton(backup?tr("Otwórz eksport w Thunderbirdzie","Open backup in Thunderbird"):tr("Otwórz menedżer","Open certificate manager"),async()=>{
    await action("personalManager",{fingerprints:backup?[...own.backup]:[]});
  },true,backup&&!own.backup.size,"lock");
}
function backupView(){
  return heading(tr("Kopia zapasowa","Backup"),ownStack(
    table([tr("Certyfikat","Certificate"),"E-mail",word("to"),tr("Magazyn","Token")],own.data.certs.filter(c=>c.key).map(c=>
      el("tr",{},cell(checkbox(brief(c),own.backup.has(c.fingerprint),on=>{if(on)own.backup.add(c.fingerprint);else own.backup.delete(c.fingerprint);render();})),cell(c.emails.join(", ")),cell(date(c.notAfter)),cell(c.token)))),
    panel(tr("Eksport PKCS#12","PKCS#12 export"),"lock",tr("Sprawdź zaznaczenie w menedżerze, wybierz kopię zapasową i ustaw silne hasło. Klucze sprzętowe mogą nie pozwalać na eksport.","Review the selection in the manager, choose Backup and set a strong password. Hardware keys may not allow export.")),
    banner(tr("Kopia zawiera klucze prywatne. Nie zapisuj jej w udostępnionym folderze.","The backup contains private keys. Keep it out of shared folders."),"warn","warning"),
    ownLine(cancelOwn(),manager(true))));
}
function noIdentity(){
  return banner(tr("Dodaj konto pocztowe w Thunderbirdzie, a następnie odśwież listę.","Add a mail account in Thunderbird, then refresh."),"warn","warning");
}
function useOptions(c,a){
  return ownStack(...purposes.map(r=>checkbox(roleName(r),own.use[r],on=>{own.use[r]=on;render();},!canUse(c,a,r))));
}
function saveOwn(a,changes){
  const current=own;
  current.busy=true;render();
  return safe(async()=>{
    try{
      const updated=await action("assignPersonal",{request:{before:a,changes}});
      if(own!==current)return;
      own.data.accounts=own.data.accounts.map(x=>x.key===updated.key?updated:x);
      chooseAccount(updated);own.step=0;
      toast(tr("Zapisano ustawienia konta","Account settings saved"));
    }finally{current.busy=false;if(current===own)render();}
  });
}
function refFor(c){return {dbKey:c.dbKey,fingerprint:c.fingerprint};}
function commitOwn(c,a){
  return ownButton(tr("Zapisz przypisanie","Save assignment"),()=>{
    const changes={};
    for(const r of purposes)if(own.use[r]&&canUse(c,a,r))changes[r]=refFor(c);
    return saveOwn(a,changes);
  },true,!purposes.some(r=>own.use[r]&&canUse(c,a,r)));
}
function certSelector(list){
  return field(tr("Certyfikat","Certificate"),select(list.map(c=>[c.fingerprint,brief(c)]),own.fp,{id:"own-cert",onchange:e=>{chooseCert(list.find(c=>c.fingerprint===e.target.value));render();}}));
}
function retained(){return banner(tr("Poprzedni klucz pozostanie w Thunderbirdzie do odczytu wcześniejszych wiadomości.","Thunderbird keeps the previous key to read earlier messages."));}
function renewView(){
  const old=own.old,a=ownAccount();
  const options=own.data.certs.filter(c=>c!==old&&c.key&&c.notAfter>old.notAfter&&purposes.some(r=>canUse(c,a,r)));
  if(!options.includes(ownCert()))chooseCert(options[0]);
  const c=ownCert();
  return heading(tr("Odnowienie certyfikatu","Certificate renewal"),ownStack(el("strong",{},accountLabel(a)),
    ownPair(panel(tr("Dotychczasowy certyfikat","Previous certificate"),"cert",certFacts(old)),
      panel(tr("Nowy certyfikat","New certificate"),"cert",c?ownStack(certSelector(options),certFacts(c),useOptions(c,a)):tr("Zaimportuj odnowiony certyfikat od wystawcy.","Import a renewed certificate from your issuer."))),
    retained(),ownLine(cancelOwn(),ownButton(tr("Importuj P12 / PFX","Import P12 / PFX"),startPersonal),c&&commitOwn(c,a))));
}
function personalWizard(){
  const step=own.step,a=ownAccount(),c=ownCert();
  const go=(n,label,disabled=false)=>ownButton(label,()=>{own.step=n;render();},n>step,disabled);
  const next=tr("Dalej","Next");
  const items=[tr("Konto","Account"),tr("Import","Import"),tr("Weryfikacja","Verification"),tr("Przypisanie","Assignment")];
  const body=[wizardSteps(items, step - 1)];
  const footer=[cancelOwn()];
  if(step>1)footer.push(go(step-1,tr("Wstecz","Back")));
  if(step===1){
    body.push(a?accountSelect():noIdentity(),banner(tr("Po imporcie sprawdzimy zgodność adresu z certyfikatem.","We will compare the address with the imported certificate.")));
    footer.push(go(2,next,!a));
  }else if(step===2){
    own.previous??=new Set(own.data.certs.filter(x=>x.key).map(x=>x.fingerprint));
    body.push(ownPair(panel(tr("Import w Thunderbirdzie","Import in Thunderbird"),"mail",ownStack(el("strong",{},a?.email),
      tr("Otwórz menedżer. W zakładce z własnymi certyfikatami wybierz import, wskaż plik P12 lub PFX i podaj hasło w oknie Thunderbirda. Zamknij menedżer i sprawdź wynik.","Open the manager. Under Your Certificates choose Import, select a P12 or PFX and enter the password in Thunderbird. Close the manager and check the result."),manager())),
      panel(tr("Ochrona klucza prywatnego","Private key protection"),"lock",tr("Hasło i klucz obsługuje Thunderbird. Pliki P12 i PFX są pomijane przez synchronizację folderów.","Thunderbird handles the password and key. Folder sync skips P12 and PFX files."))));
    footer.push(ownButton(tr("Sprawdź po imporcie","Check after import"),()=>loadPersonal(true),true));
  }else if(step===3){
    const ok=purposes.some(r=>canUse(c,a,r));
    if(own.newKeys===0)body.push(banner(tr("Nie wykryto nowego klucza. Możesz wybrać istniejący certyfikat.","No new key detected. You can choose an existing certificate."),"warn","warning"));
    body.push(ownPair(a?accountSelect():noIdentity(),certSelector(own.data.certs)));
    if(c){
      body.push(ok?banner(tr("Certyfikat pasuje do konta","Certificate matches the account"),"good","check"):
        banner(!ownMatches(c,a)?tr("Adres w certyfikacie nie pasuje do konta. Wybierz inny adres lub certyfikat.","Certificate address mismatch. Select another account or certificate."):
        !c.key?tr("Brak klucza prywatnego. Sprawdź plik P12 lub PFX.","Private key missing. Check the P12 or PFX file."):tr("Nie można przypisać certyfikatu. Sprawdź ważność i łańcuch CA.","Cannot assign this certificate. Check validity and the CA chain."),"warn","warning"),
        verificationTable(c,a));
    }else body.push(banner(tr("Wybierz certyfikat z listy albo wróć do importu.","Choose a certificate or go back to import.")));
    footer.push(go(4,next,!ok));
  }else{
    body.push(ownPair(panel(accountLabel(a),"mail",certFacts(c)),panel(tr("Zastosowanie","Usage"),"lock",useOptions(c,a))),retained());
    footer.push(commitOwn(c,a));
  }
  return heading(tr("Import certyfikatu osobistego","Personal certificate import"),ownStack(...body,ownLine(...footer)));
}
function accountsView(){
  const {accounts,certs}=own.data,a=ownAccount(),edit=own.edit;
  if(!a)return heading(word("accounts"),ownStack(noIdentity(),refreshOwn()));
  const changes={};
  if(a.sign!==edit.sign)changes.sign=edit.sign;
  if(a.policy!==edit.policy)changes.policy=edit.policy;
  let invalid=false;
  const selectors=purposes.map(r=>{
    const candidates=certs.filter(c=>canUse(c,a,r));
    const chosen=candidates.find(c=>c.dbKey===edit[r]);
    const required=r==="signing"?changes.sign:changes.policy===2;
    if(edit[r]!==a[r]||required){
      if(chosen)changes[r]=refFor(chosen);else invalid=true;
    }
    const options=candidates.map(c=>[c.dbKey,brief(c)]);
    if(!candidates.some(c=>c.dbKey===a[r]))options.unshift([a[r],a[r]?tr("Obecne przypisanie wymaga uwagi","Review current assignment"):"—"]);
    return field(roleName(r),select(options,edit[r],{id:"role-"+r,onchange:e=>{edit[r]=e.target.value;render();}}));
  });
  const policies=[[0,tr("Wybieraj przy pisaniu","Choose when composing")],[2,tr("Wymagaj szyfrowania","Require encryption")]];
  if(![0,2].includes(a.policy))policies.unshift([a.policy,tr("Obecne ustawienie","Current setting")]);
  return heading(word("accounts"),ownStack(
    table([tr("Konto","Account"),...purposes.map(roleName),tr("Stan","Status")],accounts.map(x=>{
      const ok=purposes.every(r=>canUse(linked(x,r),x,r));
      return el("tr",{cls:x===a?"selected":""},cell(button(accountLabel(x),()=>{chooseAccount(x);render();},{cls:"text"})),
        purposes.map(r=>cell(linked(x,r)?.issuerName||x[r+"Name"]||"—")),cell(badge(ok?"success":"partial",ok?tr("Poprawny","OK"):tr("Sprawdź","Review"))));
    })),
    ownPair(panel(tr("Certyfikaty konta","Account certificates"),"cert",ownStack(selectors)),
      panel(tr("Domyślne ustawienia konta","Account defaults"),"settings",ownStack(
        checkbox(tr("Podpisuj wiadomości","Sign messages"),edit.sign,v=>{edit.sign=v;render();}),
        field(roleName("encryption"),select(policies,edit.policy,{onchange:e=>{edit.policy=Number(e.target.value);render();}})),
        tr("Te ustawienia mogą też wpływać na OpenPGP. Preferowana technologia pozostaje bez zmian.","These settings may also affect OpenPGP. Preferred technology stays unchanged.")))),
    invalid&&banner(tr("Wybierz odpowiedni certyfikat przed włączeniem tej opcji.","Choose a suitable certificate first."),"warn","warning"),
    ownLine(refreshOwn(),ownButton(tr("Testuj konfigurację","Test configuration"),()=>modal(accountLabel(a),accountTests(false),[closeButton()])),
      ownButton(tr("Anuluj","Cancel"),()=>{chooseAccount(a);render();}),
      ownButton(tr("Zapisz zmiany","Save changes"),()=>saveOwn(a,changes),true,invalid||!Object.keys(changes).length))));
}
function accountTests(withSelector=true){
  const a=ownAccount();
  if(!a)return noIdentity();
  const matches=own.data.certs.filter(c=>ownMatches(c,a));
  return panel(tr("Diagnostyka zapisanych ustawień konta","Saved account settings"),"mail",ownStack(
    withSelector&&ownLine(accountSelect(),refreshOwn()),
    ...purposes.map(r=>{
      const c=linked(a,r);
      return ownStack(el("strong",{},roleName(r)),c?verificationTable(c,a):banner(a[r]?tr("Brak przypisanego certyfikatu w magazynie.","Assigned certificate missing from storage."):tr("Nie przypisano certyfikatu.","No certificate assigned."),"warn","warning"));
    }),
    !matches.some(c=>c.key)&&banner(tr("Brak klucza prywatnego dla tego adresu. Sprawdź token lub przywróć kopię P12/PFX. Sam plik CER nie zawiera klucza.","No private key for this address. Check the token or restore a P12/PFX backup. CER files do not contain a private key."),"warn","warning"),
    withSelector&&ownButton(tr("Importuj P12 / PFX","Import P12 / PFX"),startPersonal)));
}
