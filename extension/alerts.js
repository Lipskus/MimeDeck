"use strict";
// Independent of source schedules. Nothing here scans a source or imports a file.
const ExpiryMonitor=(()=>{
  const alarm="smime-expiry-daily", notice="smime-expiry";
  let queue=Promise.resolve();
  function serial(fn){
    const task=queue.then(fn);
    queue=task.catch(()=>{});
    return task;
  }
  async function send(items,settings){
    const own=items.filter(x=>x.personal).length;
    const expired=items.filter(x=>x.stage===4).length;
    const t=(pl,en)=>translate(settings.language,pl,en);
    const message=[
      t("Osobiste","Personal")+" · "+own,
      t("Odbiorcy","Recipients")+" · "+(items.length-own),
      t("W tym wygasłe","Already expired")+" · "+expired
    ].join("   |   ");
    await browser.notifications.create(notice,{type:"basic",
      iconUrl:browser.runtime.getURL("ui-070/icon.png"),
      title:t("S/MIME – sprawdź ważność certyfikatów","S/MIME – review certificate expiration"),message});
  }
  async function dates(){
    const items=await SmimeBridge.certificates.expiryDates();
    const {archivedRecipients={}}=await browser.storage.local.get("archivedRecipients");
    for(const c of items)if(!c.personal)c.historical=!!c.replacement&&archivedRecipients[c.fingerprint]===c.replacement;
    return items;
  }
  async function archive(fingerprint,replacement){
    return serial(async()=>{
      const {archivedRecipients={}}=await browser.storage.local.get("archivedRecipients");
      if(replacement){
        const c=(await dates()).find(r=>r.fingerprint===fingerprint&&!r.personal);
        if(!c||replacement!==c.replacement)throw new Error("STALE_ACCOUNT");
        archivedRecipients[fingerprint]=replacement;
      }else delete archivedRecipients[fingerprint];
      await browser.storage.local.set({archivedRecipients});
      return true;
    });
  }
  async function evaluate(){
    const {settings}=await configuration();
    if(!settings.alertOwn&&!settings.alertRecipients)return;
    const certs=await dates();
    const {expiryLedger={}}=await browser.storage.local.get("expiryLedger");
    const now=Date.now();
    const {ledger,fresh}=SyncCore.expiryPlan(certs,settings,expiryLedger,now);
    const record={checked:now,count:certs.length};
    if(fresh.length){
      try{await send(fresh,settings);}
      catch{
        await browser.storage.local.set({expiryCheck:{...record,failed:true}});
        return;
      }
    }
    await browser.storage.local.set({expiryLedger:ledger,expiryCheck:record,
      ...(fresh.length?{expirySent:{time:now,count:fresh.length}}:{})});
  }
  function run(){
    return serial(async()=>{
      try{await evaluate();}
      catch{await browser.storage.local.set({expiryCheck:{checked:Date.now(),unavailable:true}});}
    });
  }
  async function setup(){
    await ready;
    const {settings}=await configuration();
    if(!settings.alertOwn&&!settings.alertRecipients){
      await browser.alarms.clear(alarm);
      await browser.notifications.clear(notice).catch(()=>{});
      return;
    }
    if(!await browser.alarms.get(alarm))await browser.alarms.create(alarm,{periodInMinutes:1440,delayInMinutes:1440});
    await run();
  }
  async function view(){
    const {settings}=await configuration();
    const {certificates}=await SmimeBridge.certificates.inventory();
    const life=new Map((await dates()).map(r=>[r.fingerprint,r]));
    const local=new Map(certificates.map(c=>[c.fingerprint,c]));
    const rows=SyncCore.mergeInventory(scopedSnapshot(settings).files,certificates,Date.now(),settings.expires)
      .filter(c=>c.notAfter).map(c=>{
        const present=local.get(c.fingerprint);
        return {...c,...life.get(c.fingerprint),personal:!!present?.personal,verification:present?.verification||c.verification};
      });
    const {expiryCheck,expirySent}=await browser.storage.local.get(["expiryCheck","expirySent"]);
    return {rows,stamp:Date.now(),expiryCheck,expirySent};
  }
  browser.alarms.onAlarm.addListener(a=>{
    if(a.name===alarm)ready.then(run).catch(console.error);
  });
  browser.notifications.onClicked.addListener(id=>{
    if(id===notice)browser.tabs.create({url:browser.runtime.getURL("ui-070/index.html#expiry/alerts")}).catch(console.error);
  });
  return {setup,run,view,archive};
})();
