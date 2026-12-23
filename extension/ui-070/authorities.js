"use strict";
let caView=null;
Object.assign(words,{
  CA_REQUIRED:["Wymagany certyfikat CA z uprawnieniem Key Cert Sign.","A CA certificate with Key Cert Sign is required."],
  CA_EXISTS:["Ten certyfikat już jest w NSS.","Certificate already present in NSS."],
  CA_POLICY:["Odcisk poza listą administratora.","Fingerprint not approved by administrator."],
  CA_PROTECTED:["Chronione ustawienia urzędu CA.","Protected CA settings."],
  CA_MISMATCH:["Nieprawidłowy odcisk SHA-256.","SHA-256 mismatch."],
  CA_ADDED:["Dodano urząd CA","CA added"],CA_ERROR:["Błąd źródła CA","CA source error"],
  CERT_DATE:["Poza okresem ważności.","Outside validity period."],
  NSS_VERIFY:["Nie udało się wykonać weryfikacji NSS.","NSS verification failed."],
  NSS_API:["Niedostępny tryb lokalny NSS.","NSS local mode unavailable."],
  "-8181":["Certyfikat wygasł (NSS -8181)","Expired certificate (NSS -8181)"],
  "-8180":["Certyfikat unieważniony (NSS -8180)","Revoked certificate (NSS -8180)"],
  "-8172":["Niezaufany wystawca (NSS -8172)","Untrusted issuer (NSS -8172)"],
  "-8162":["Wygasł certyfikat wystawcy (NSS -8162)","Expired issuer certificate (NSS -8162)"]
});
const caButton=(label,fn,primary=false,disabled=false,glyph)=>button(label,()=>safe(fn),{cls:primary?"primary":"",disabled:!!(disabled||state.progress||caView?.saving),glyph});
function reloadCA(tab="list",note=""){
  const view=caView={tab,note};
  action("caList").then(data=>{view.data=data;},e=>{view.error=e.message;}).finally(()=>{if(view===caView)render();});
}
const caDigest=s=>s.replace(/[:\s]/g,"").toUpperCase();
const caAllowed=c=>!caView.data.config.managed||caView.data.config.pins.includes(caDigest(c.fingerprint));
function caFacts(c){
  return metadata([[tr("Podmiot","Subject"),c.subject],[word("issuer"),c.issuer],
    [word("from"),date(c.notBefore)],[word("to"),date(c.notAfter)],["SHA-256",el("span",{cls:"code",style:"overflow-wrap:anywhere"},c.fingerprint)]]);
}
const caType=c=>c.root?tr("Główny","Root"):tr("Pośredni","Intermediate");
async function caWrite(c,op,input,confirm){
  const view=caView;
  if(view.saving)return;
  view.saving=true;
  try{
    await action("caChange",{op,input,confirm,fingerprint:c.fingerprint});
    dialog.close();
    if(view!==caView)return;
    activeCA=c.fingerprint;caQuery="";
    reloadCA("list",tr("Zapisano zmianę. Sprawdź ponownie certyfikaty odbiorców.","Change saved. Recheck recipient certificates."));
    render();
  }finally{view.saving=false;}
}
async function previewCA(input){
  const c=await action("caPreview",{input});
  if(!caView?.data)return;
  const duplicate=caView.data.rows.some(row=>row.fingerprint===c.fingerprint);
  const allowed=caAllowed(c);
  modal(tr("Importuj certyfikat CA","Import CA certificate"),[
    el("strong",{},c.name+" · "+caType(c)),caFacts(c),
    banner(duplicate?word("CA_EXISTS"):!allowed?word("CA_POLICY"):tr("Import zapisze publiczny certyfikat w NSS bez nadawania zaufania. Sprawdź jego źródło.","Import stores a public certificate in NSS without granting trust. Verify its origin."))
  ],[closeButton(),caButton(tr("Dodaj do NSS","Add to NSS"),()=>caWrite(c,"add",input),true,duplicate||!allowed)]);
}
function caFile(){
  const file=el("input",{type:"file",accept:".cer,.crt,.pem,.der"});
  modal(tr("Wybierz certyfikat CA","Choose a CA certificate"),[file,
    tr("Jeden certyfikat publiczny DER lub PEM do 256 KiB.","One DER or PEM public certificate up to 256 KiB.")],
    [closeButton(),caButton(tr("Podgląd","Preview"),async()=>{
      const f=file.files[0];
      if(!f||!/[.](cer|crt|pem|der)$/i.test(f.name)||f.size>262144)throw new Error("CA_REQUIRED");
      await previewCA(await readFile(f));
    },true)]);
}
function caTrust(c){
  const input=el("input",{type:"text",autocomplete:"off",placeholder:"SHA-256","aria-label":"SHA-256",maxlength:140});
  const submit=caButton(c.email?tr("Cofnij zaufanie","Remove trust"):tr("Zaufaj dla S/MIME","Trust for S/MIME"),
    ()=>caWrite(c,c.email?"disable":"enable",null,caDigest(input.value)),true,!c.email);
  input.oninput=()=>{submit.disabled=caDigest(input.value)!==caDigest(c.fingerprint);};
  modal(tr("Zaufanie dla S/MIME","S/MIME trust"),[
    el("strong",{},c.name),caFacts(c),
    banner(c.email?tr("Odbiorcy zależni od tego urzędu mogą przestać przechodzić weryfikację. Certyfikat pozostanie w NSS.","Dependent recipients may fail verification. The CA stays in NSS."):
      tr("Zmiana dotyczy całego profilu i wszystkich adresów objętych tym CA. Nie nadaje zaufania TLS.","This applies to the whole profile and all addresses covered by this CA. TLS trust is not granted."),"warn","warning"),
    !c.email&&field(tr("Wklej SHA-256 potwierdzony niezależnie u administratora CA","Paste the SHA-256 independently confirmed by the CA administrator"),input)
  ],[closeButton(),submit]);
}
async function caRecheck(){
  const report=await action("caCheck");
  if(report.result==="error")throw new Error("IO_ERROR");
  await refresh();
  if(caView)caView.note=tr("Ponownie sprawdzono źródła odbiorców bez importu. Wynik","Recipient sources checked without importing. Result")+" · "+word(report.result);
  render();
}
function caDirectory(){
  const view=caView;
  const input=el("input",{type:"text",value:view.data.folder,readonly:view.data.config.managed});
  const read=async folder=>{
    const files=await action("caFolder",{folder,remember:!view.data.config.managed});
    view.files=files;view.data.folder=folder;render();
  };
  return ownStack(
    field(tr("Osobny folder CA","Dedicated CA folder"),input),
    ownLine(!view.data.config.managed&&caButton(tr("Wybierz folder","Choose folder"),async()=>{
      const folder=await action("pick");if(folder)await read(folder);
    }),caButton(tr("Wczytaj folder","Read folder"),()=>read(input.value.trim()),true),
    !view.data.config.managed&&caButton(tr("Odłącz folder","Disconnect folder"),async()=>{await action("forgetCAFolder");reloadCA("folder");render();})),
    banner(tr("Lista obejmuje do 100 plików w katalogu głównym. Ręczne wczytanie folderu nie zmienia zaufania.","Up to 100 files in the top folder. Reading this folder manually does not change trust.")),
    view.files&&table([tr("Plik","File"),word("issuer"),tr("Typ","Type"),tr("Operacja","Action")],view.files.map(c=>
      el("tr",{},cell(c.file),cell(c.name),cell(c.problem?word(c.problem):caType(c)),cell(c.problem?"—":view.data.rows.some(x=>x.fingerprint===c.fingerprint)?tr("W NSS","In NSS"):caButton(tr("Podgląd","Preview"),()=>previewCA({folder:view.data.folder,name:c.file})))))));
}
function caListView(data){
  const related=c=>state.rows.filter(r=>r.verification?.chain?.some(n=>n.fingerprint===c.fingerprint));
  const rows=data.rows.filter(c=>[c.subject,c.issuer,c.fingerprint,caDigest(c.fingerprint)].join(" ").toLowerCase().includes(caQuery.trim().toLowerCase()))
    .sort((a,b)=>Number(data.owned.includes(b.fingerprint))-Number(data.owned.includes(a.fingerprint))||Number(a.builtin)-Number(b.builtin)||a.name.localeCompare(b.name));
  const c=rows.find(x=>x.fingerprint===activeCA)||rows[0];
  const editable=c&&c.root&&!c.builtin&&!c.ssl&&data.owned.includes(c.fingerprint);
  const links=c?related(c):[];
  return ownStack(el("input",{type:"search",id:"ca-search",value:caQuery,placeholder:tr("Szukaj nazwy lub SHA-256","Search by name or SHA-256"),oninput:e=>{caQuery=e.target.value;renderSearch("ca-search");}}),
    el("div",{cls:"ca-scroll"},table([tr("Urząd","Authority"),tr("Typ","Type"),tr("Bezpośrednie zaufanie S/MIME","Direct S/MIME trust"),word("to")],rows.map(x=>
      el("tr",{cls:x===c?"selected":""},cell(button(x.name,()=>{activeCA=x.fingerprint;render();},{cls:"text",glyph:"bank"})),cell(caType(x)),cell(x.email?badge("trusted"):tr("Nie","No")),cell(date(x.notAfter)))))),
    c&&ownPair(panel(c.name,"bank",ownStack(caFacts(c),
      editable?caButton(c.email?tr("Cofnij zaufanie","Remove trust"):tr("Nadaj zaufanie S/MIME","Grant S/MIME trust"),()=>caTrust(c),true,!c.email&&!caAllowed(c)):
      tr("Tylko podgląd. Edytować można główne CA dodane przez wtyczkę bez zaufania TLS.","Read only. Only root CAs added through the extension without TLS trust are editable."))),
      panel(tr("Zweryfikowane łańcuchy","Verified chains")+" · "+links.length,"layers",ownStack(
        tr("Dane z ostatniego skanowania odbiorców.","From the last recipient scan."),
        ...links.slice(0,20).map(r=>button(r.verification.chain.map(n=>n.name).join(" → "),()=>certDialog(r),{cls:"text"})),
        links.length>20&&tr("Pokazano 20 pierwszych wpisów.","Showing first 20 entries.")))));
}
function authorities(){
  if(!caView)reloadCA();
  const {tab,data,note,error}=caView;
  const title=tr("Urzędy certyfikacji","Certificate authorities");
  if(error)return heading(title,ownStack(banner(word(error),"bad","x"),caButton(tr("Ponów","Retry"),()=>{reloadCA();render();})));
  if(!data)return heading(title,el("progress",{}));
  const failures=state.rows.filter(c=>c.verification?.error===-8179);
  return heading(title,ownStack(
    ownLine(caButton(tr("Importuj CA","Import CA"),caFile,true,false,"upload"),caButton(tr("Sprawdź ponownie","Recheck recipients"),caRecheck,false,false,"sync"),
      caButton(tr("Odśwież NSS","Refresh NSS"),()=>{reloadCA(tab);render();})),
    note&&banner(note),
    data.rows.some(c=>c.email&&data.owned.includes(c.fingerprint)&&(data.config.managed||data.log.some(e=>e.auto&&e.fingerprint===c.fingerprint))&&!data.config.pins.includes(caDigest(c.fingerprint)))&&
      banner(tr("W profilu są zaufane CA dodane przez wtyczkę poza bieżącą listą odcisków. Aby wycofać zaufanie, wybierz urząd i użyj „Cofnij zaufanie”.","This profile trusts extension-added CAs outside the current pin list. Select a CA and choose Remove trust to revoke it."),"warn","warning"),
    data.config.managed&&banner(tr("Polityka administratora · zatwierdzone odciski","Admin policy · approved fingerprints")+" · "+data.config.pins.length),
    ownLine(...[["list",tr("Magazyn NSS","NSS store")],["errors",tr("Nieznany wystawca","Unknown issuer")+" ("+failures.length+")"],["folder",tr("Folder CA","CA folder")],["log",tr("Historia CA","CA history")]].map(([key,label])=>caButton(label,()=>{caView.tab=key;render();},key===tab))),
    tab==="list"?caListView(data):tab==="folder"?caDirectory():tab==="errors"?ownStack(
      banner(tr("NSS -8179. Sprawdź łańcuch od wystawcy do głównego CA. Błąd nie wskazuje, którego elementu brakuje.","NSS -8179. Check the entire issuer chain. This code does not identify the missing link.")),
      table([word("owner"),word("issuer"),word("source")],failures.map(r=>el("tr",{},cell(button(r.name,()=>certDialog(r),{cls:"text"})),cell(r.issuer),cell(r.sourceName||word("local")))))):
      table([tr("Data","Date"),tr("Urząd","CA"),tr("Zmiana","Change"),"S/MIME","SHA-256"],data.log.map(r=>el("tr",{},cell(date(r.time,true)),cell(r.name),cell((r.op==="add"?word("CA_ADDED"):tr("Zmiana zaufania","Trust change"))+(r.auto?" · Auto":"")),cell(r.email?tr("Tak","Yes"):tr("Nie","No")),cell(r.fingerprint,"code"))))));
}
