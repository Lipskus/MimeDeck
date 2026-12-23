const alarmName = "smime-sync";
const manifest = browser.runtime.getManifest();
const emptySnapshot = { files: [], local: [], authorities: [], sourceResults: [], errors: [], last: null };
const pendingImports = new Map();
let userSettings;
let snapshot;
let history;
let onboarded;
let progress = null;
let job = null;
let cancelRequested = false;
let settingsWrite = false;

function historyRecord(report){
  return {...report,sourceResults:(report.sourceResults||[]).map(({path,scope,davRef,...safe})=>safe)};
}
const ready = (async () => {
  const saved = await browser.storage.local.get(["settings", "snapshot", "history", "onboarded"]);
  const locale = browser.i18n.getUILanguage().split("-")[0].toLowerCase();
  userSettings = SyncCore.normalize(saved.settings ?? {
    language: Object.hasOwn(SyncCore.LANGUAGES, locale) ? locale : "en"
  });
  snapshot = { ...emptySnapshot, ...saved.snapshot };
  history = Array.isArray(saved.history) ? saved.history.map(historyRecord) : [];
  if(Array.isArray(saved.history)&&saved.history.some(h=>h.sourceResults?.some(r=>r.path||r.scope||r.davRef)))
    await browser.storage.local.set({history});
  onboarded = Boolean(saved.onboarded);
})();

async function configuration(base=userSettings) {
  let policy;
  try {policy=await SmimeBridge.policy();} catch {policy=null;}
  return SyncCore.policySettings(base,policy);
}

const sourceAlarm = alarmName + ":";
function runtimeSources(settings,locked){
  return settings.sources.filter(s=>s.active&&s.folders.length).map(s=>({...s,rule:SyncCore.rules(settings,s,locked)}));
}
let alarmQueue=Promise.resolve();
function ensureSchedule(){
  alarmQueue=alarmQueue.catch(()=>{}).then(async()=>{
    const {settings,locked}=await configuration();
    const wanted=runtimeSources(settings,locked).filter(s=>s.rule.scheduled);
    const alarms=await browser.alarms.getAll();
    for(const a of alarms){
      if(a.name===alarmName||(a.name.startsWith(sourceAlarm)&&!wanted.some(s=>sourceAlarm+s.id===a.name)))await browser.alarms.clear(a.name);
    }
    for(const source of wanted){
      const name=sourceAlarm+source.id;
      const prev=snapshot.sourceResults.find(x=>x.sourceId===source.id);
      const old=alarms.find(a=>a.name===name);
      const delay=SyncCore.delayMinutes(source.rule,prev?.failures);
      const due=prev?prev.time+delay*60000:null;
      if(old&&old.periodInMinutes===delay&&(!due||Math.abs(old.scheduledTime-due)<1500))continue;
      await browser.alarms.create(name,{when:due?Math.max(Date.now()+3000,due):Date.now()+delay*60000,periodInMinutes:delay});
    }
  });
  return alarmQueue;
}
function authorizedLocations(settings,row,automatic=false){
  return (row.locations||[]).filter(loc=>{
    const s=settings.sources.find(x=>x.id===loc.sourceId);
    if(!s?.active||!SyncCore.permitted(s,row))return false;
    const mode=SyncCore.rules(settings,s).mode;
    if(automatic)return mode==="auto";
    const last=snapshot.sourceResults.find(x=>x.sourceId===s.id);
    return mode!=="audit"&&!last?.stale&&(!last?.scope||last.scope===SyncCore.scope(s));
  });
}
function scopedSnapshot(settings){
  const valid=new Map(settings.sources.filter(s=>s.active&&s.folders.length).map(s=>[s.id,s]));
  const results=snapshot.sourceResults.filter(x=>{
    const s=valid.get(x.sourceId);
    return s&&(x.scope?x.scope===SyncCore.scope(s):x.path===s.path);
  });
  const retained=new Map(results.map(x=>[x.sourceId,x]));
  return {results,files:snapshot.files.filter(f=>retained.has(f.sourceId)&&(!f.fingerprint||SyncCore.permitted(valid.get(f.sourceId),f))).map(f=>({...f,stale:!!retained.get(f.sourceId).stale}))};
}
function presentRows(settings) {
  return SyncCore.mergeInventory(scopedSnapshot(settings).files.sort((a,b)=>Number(a.stale)-Number(b.stale)), snapshot.local, Date.now(), settings.expires, snapshot.errors).map(row=>{
    if(row.eligible&&!authorizedLocations(settings,row).length)return {...row,eligible:false,statuses:[...row.statuses,row.stale?"STALE_SOURCE":"SOURCE_AUDIT"]};
    return row;
  });
}

async function status() {
  const { settings, locked, policyErrors, caPolicy } = await configuration();
  const alarms=(await browser.alarms.getAll()).filter(a=>a.name.startsWith(sourceAlarm)).sort((a,b)=>a.scheduledTime-b.scheduledTime);
  const next=alarms[0];
  const schedules=settings.sources.map(s=>({id:s.id,...SyncCore.rules(settings,s,locked),next:alarms.find(a=>a.name===sourceAlarm+s.id)?.scheduledTime}));
  const rows = presentRows(settings);
  return {
    settings, locked, policyErrors, caPolicy, onboarded, version: manifest.version, rows, summary: SyncCore.summarize(rows),
    authorities: snapshot.authorities.filter(authority =>
      rows.some(row => row.issuer === authority.subject || row.verification?.chain?.some(node => node.fingerprint === authority.fingerprint))),
    sourceResults: scopedSnapshot(settings).results, schedules, history, last: snapshot.last,
    next: next?.scheduledTime ?? null, progress, nssCheckedAt: snapshot.nssCheckedAt ?? null
  };
}

function signal(type, value) {
  if(type==="changed")updateCompose().catch(console.error);
  browser.runtime.sendMessage({ smimeEvent: type, value }).catch(() => {});
}

function setProgress(value) {
  progress = value;
  signal("progress", value);
}

function event(code, data = {}, level = "info") {
  return { time: Date.now(), level, code, ...data };
}

async function commit(report, nextSnapshot) {
  // Paths, login references and the serialized source scope belong in the live
  // snapshot only. Do not duplicate them in the historical log.
  const nextHistory = [historyRecord(report), ...history].slice(0, 100);
  await browser.storage.local.set({ snapshot: nextSnapshot, history: nextHistory });
  snapshot = nextSnapshot;
  history = nextHistory;
  signal("changed");
}

function startJob(kind, work) {
  if (job || settingsWrite) throw new Error("BUSY");
  pendingImports.clear();
  cancelRequested = false;
  const task = Promise.resolve().then(work).finally(() => {
    job = null;
    setProgress(null);
    signal("changed");
  });
  job = { kind, task };
  task.catch(error => signal("failed", error.message));
  return task;
}

async function notify(report, settings) {
  if (!settings.notify || (report.result === "success" && !report.imported)) return;
  const t = (pl,en) => translate(settings.language,pl,en);
  const message = [
    [t("Sprawdzone","Checked"),report.checked], [t("Import","Imported"),report.imported],
    [t("Ostrzeżenia","Warnings"),report.warnings], [t("Błędy","Errors"),report.failed]
  ].map(([key,value]) => key + ": " + value).join(" · ");
  await browser.notifications.create({
    type: "basic", iconUrl: browser.runtime.getURL("ui-070/icon.png"), title: manifest.name, message
  }).catch(() => {});
}

function reportFor(kind, trigger, mode) {
  return {
    id: crypto.randomUUID(), kind, trigger, mode, started: Date.now(), finished: null,
    checked: 0, imported: 0, skipped: 0, warnings: 0, failed: 0, result: "success",
    events: [], sourceResults: []
  };
}

function errorCode(error) {
  return String(error?.message || error || "IO_ERROR").slice(0, 200);
}

async function importEntries(entries, report, settings, files, local) {
  const errors = [];
  const sources = new Map(settings.sources.map(source => [source.id, source]));
  const localFingerprints=new Set(local.map(cert=>cert.fingerprint));
  const signature=JSON.stringify(settings);
  let processed = 0;
  for (const [index, entry] of entries.entries()) {
    if (cancelRequested) break;
    processed++;
    setProgress({ phase: "import", current: index, total: entries.length, name: entry.name, started: report.started });
    let stats;
    try {
      const current=await configuration();
      if(current.policyErrors.length||current.settings.mode==="audit"||
         JSON.stringify(current.settings)!==signature)throw new Error("SOURCE_CHANGED");
      let result;
      if (entry.base64) {
        result = await SmimeBridge.certificates.importFile(entry.file, entry.base64, entry.fingerprint);
      } else {
        const location = authorizedLocations(settings,entry,report.kind==="sync")[0];
        if (!location) throw new Error("OUTSIDE_SELECTION");
        const source=sources.get(location.sourceId);
        stats=report.sourceResults.find(x=>x.sourceId===source.id);
        if(!stats){
          stats={sourceId:source.id,name:source.name,mode:"manual",state:"available",count:0,imported:0,errors:[]};
          report.sourceResults.push(stats);
        }
        if(report.kind==="import")stats.count++;
        result = await SourceProviders.provider(source).importOne(source,location,entry.fingerprint);
      }
      if(!localFingerprints.has(result.cert.fingerprint)){
        localFingerprints.add(result.cert.fingerprint);
        local.push(result.cert);
      }
      if (result.outcome === "added") {
        report.imported++;
        if(stats)stats.imported++;
        report.events.push(event("imported", { name: entry.name, fingerprint: entry.fingerprint }));
      } else {
        report.skipped++;
        report.events.push(event("exists", { name: entry.name, fingerprint: entry.fingerprint }));
      }
    } catch (error) {
      report.failed++;
      const detail = errorCode(error);
      if(stats){ stats.failed=(stats.failed||0)+1; stats.state="partial"; }
      const failure = { name: entry.name, fingerprint: entry.fingerprint, detail };
      errors.push(failure);
      report.events.push(event("importError", failure, "error"));
    }
  }
  report.skipped += entries.length - processed;
  return { files, local, errors };
}

async function caRequest(req) {
  const result=await SmimeBridge.certificates.caOperation(req);
  if(result.problem) throw new Error(result.problem);
  return result;
}
async function caState(){
  const data=await caRequest({op:"list"});
  const {caFolder="",caOwned=[],caLog=[]}=await browser.storage.local.get(["caFolder","caOwned","caLog"]);
  return {...data,folder:data.config.managed?data.config.folder:caFolder,owned:caOwned,log:caLog};
}
async function changeCA(req){
  if((await configuration()).policyErrors.length)throw new Error("INVALID_POLICY");
  const {caOwned=[],caLog=[]}=await browser.storage.local.get(["caOwned","caLog"]);
  if(req.op!=="add"&&!caOwned.includes(req.fingerprint))throw new Error("CA_PROTECTED");
  const row=await caRequest(req);
  const entry={time:Date.now(),name:row.name,op:req.op,email:row.email,auto:!!req.auto,fingerprint:row.fingerprint};
  await browser.storage.local.set({caOwned:[...new Set([...caOwned,row.fingerprint])],caLog:[entry,...caLog].slice(0,250)});
  pendingImports.clear();
  return row;
}
async function scanPinned(report){
  if(!(await configuration()).caPolicy?.auto)return;
  try{
    const {config,rows}=await caRequest({op:"list"});
    if(!config.folder||!config.pins.length)return;
    const files=await caRequest({op:"folder",folder:config.folder});
    for(const file of files.rows){
      if(cancelRequested)break;
      if(!file.fingerprint||!config.pins.includes(file.fingerprint.replaceAll(":",""))||rows.some(c=>c.fingerprint===file.fingerprint))continue;
      const saved=await changeCA({op:"add",auto:true,input:{folder:config.folder,name:file.file},fingerprint:file.fingerprint});
      rows.push(saved);
      report.events.push(event("CA_ADDED",{name:saved.name,detail:saved.fingerprint}));
    }
  }catch(e){
    report.warnings++;report.events.push(event("CA_ERROR",{detail:errorCode(e)},"warning"));
  }
}

async function runSync(trigger,ids=null) {
  const {settings,locked,policyErrors}=await configuration();
  const active=runtimeSources(settings,locked).filter(s=>(!ids||ids.includes(s.id))&&(trigger!=="schedule"||s.rule.scheduled));
  if(ids&&!active.length)throw new Error("INVALID_SOURCE");
  const prior=scopedSnapshot(settings);
  const scannedIds=new Set(active.map(s=>s.id));
  const report = reportFor("sync", trigger, trigger==="caCheck"?"audit":settings.mode);
  if(policyErrors.length){report.warnings++;report.events.push(event("INVALID_POLICY",{},"warning"));}
  if(trigger!=="caCheck"&&active.length)report.mode=new Set(active.map(s=>s.rule.mode)).size>1?"mixed":active[0].rule.mode;
  let files = [];
  let errors = [];
  let currentInventory;
  setProgress({ phase: "nss", current: 0, total: active.length, started: report.started });
  try {
    if(trigger!=="caCheck"&&active.some(s=>s.rule.mode==="auto"))await scanPinned(report);
    currentInventory = await SmimeBridge.certificates.inventory();
    report.events.push(event("nssRead", { count: currentInventory.certificates.length }));
    for (const [index, source] of active.entries()) {
      if (cancelRequested) break;
      setProgress({
        phase: "scan", current: index, total: active.length, name: source.name, started: report.started
      });
      const result = await SourceProviders.scan(source);
      if (result.cancelled) break;
      const scanned=result.rows;
      const previous=prior.results.find(r=>r.sourceId===source.id);
      const stale=!!result.errors.length&&!scanned.length;
      const failures=result.errors.length?(previous?.failures||0)+1:0;
      files.push(...scanned);
      report.checked += scanned.length;
      const sourceResult = {
        sourceId: source.id, name: source.name, path: source.path, time: Date.now(),
        scope:SyncCore.scope(source),mode:trigger==="caCheck"?"audit":source.rule.mode,provider:source.provider,
        duration:result.duration,filtered:result.filtered,failures,stale,imported:0,
        lastGood:result.errors.length?previous?.lastGood:Date.now(),
        count: new Set(scanned.filter(row => row.fingerprint && row.verification?.state !== "unsuitable")
          .map(row => row.fingerprint)).size, errors: result.errors,
        state: result.errors.length ? (scanned.length ? "partial" : "unavailable") : "available"
      };
      if(result.filtered)report.events.push(event("FILTERED",{name:source.name,count:result.filtered}));
      report.sourceResults.push(sourceResult);
      for (const failure of result.errors) {
        report.warnings++;
        report.events.push(event("sourceError", { name: source.name, detail: failure.code, relative: failure.relative }, "warning"));
      }
      for (const row of scanned.filter(row => row.problem)) {
        report.skipped++;
        report.warnings++;
        report.events.push(event(row.problem, { name: row.file, source: source.name, detail: row.code }, "warning"));
      }
      report.events.push(event("sourceRead", { name: source.name, count: sourceResult.count }));
    }
    const local = currentInventory.certificates;
    const rows = SyncCore.mergeInventory(files, local, Date.now(), settings.expires);
    if (!cancelRequested) {
      report.events.push(event("comparisonReady", { count: SyncCore.summarize(rows).source }));
      if (settings.mode === "auto" && trigger!=="caCheck") {
        ({ files, errors } = await importEntries(rows.filter(row => row.eligible && authorizedLocations(settings,row,true).length), report, settings, files, local));
      }
    }
    report.finished = Date.now();
    report.result = cancelRequested ? "cancelled" : report.failed ? "error" : report.warnings ? "warning" : "success";
    report.events.push(event(report.result === "cancelled" ? "cancelled" : "syncFinished"));
    // A cancelled read never replaces the last complete source comparison. Prior imports still exist in NSS.
    const retainComparison = cancelRequested || (policyErrors.length && !active.length);
    const keep=new Set(report.sourceResults.filter(r=>r.stale).map(r=>r.sourceId));
    const retained=prior.files.filter(f=>!scannedIds.has(f.sourceId)||keep.has(f.sourceId));
    const mergedResults=[...prior.results.filter(r=>!scannedIds.has(r.sourceId)),...report.sourceResults];
    const retainedIds=new Set(retained.map(f=>f.fingerprint));
    for(const f of files)retainedIds.delete(f.fingerprint);
    const oldFailures=snapshot.errors.filter(e=>retainedIds.has(e.fingerprint));
    if(!retainComparison)errors.push(...oldFailures);
    await commit(report, {
      files: retainComparison ? snapshot.files : [...retained,...files],
      local, authorities: currentInventory.authorities, errors:retainComparison?snapshot.errors:errors,
      sourceResults: retainComparison ? snapshot.sourceResults : mergedResults,
      last: retainComparison ? snapshot.last : report.finished, nssCheckedAt: report.finished
    });
  } catch (error) {
    report.finished = Date.now();
    report.result = "error";
    report.failed++;
    report.events.push(event("syncError", { detail: errorCode(error) }, "error"));
    await commit(report, snapshot);
  }
  if(report.result!=="cancelled"&&report.result!=="error")await ensureSchedule();
  if(report.imported)ExpiryMonitor.run().catch(console.error);
  if (["startup","schedule"].includes(trigger)) await notify(report, settings);
  return report;
}

async function preview(message) {
  if (job || settingsWrite) throw new Error("BUSY");
  const { settings } = await configuration();
  if (settings.mode === "audit") throw new Error("AUDIT_MODE");
  const entries = [];
  if (Array.isArray(message.files)) {
    if (message.files.length > 100) throw new Error("FILE_LIMIT");
    for (const file of message.files) {
      const row = await SmimeBridge.certificates.inspectFile(file.name, file.base64);
      const exists = snapshot.local.some(cert => cert.fingerprint === row.fingerprint);
      entries.push({ ...row, file: file.name, eligible: !exists && row.verification?.state === "trusted", present: exists, base64: file.base64 });
    }
  } else {
    const ids = new Set(message.ids || []);
    entries.push(...presentRows(settings).filter(row => ids.has(row.id)));
  }
  if (job || settingsWrite) throw new Error("BUSY");
  const seen = new Set();
  for (const entry of entries) {
    if (!entry.eligible) continue;
    if (seen.has(entry.fingerprint)) {
      entry.eligible = false;
      entry.duplicate = true;
    }
    seen.add(entry.fingerprint);
  }
  pendingImports.clear();
  const ticket = crypto.randomUUID();
  pendingImports.set(ticket, { entries, expires: Date.now() + 10 * 60_000 });
  return { ticket, entries: entries.map(({ base64, previous, locations, ...row }) => row) };
}

async function runManualImport(prepared) {
  const { settings } = await configuration();
  if (settings.mode === "audit") throw new Error("AUDIT_MODE");
  const report = reportFor("import", "user", settings.mode);
  report.checked = prepared.entries.length;
  const entries = prepared.entries.filter(row => row.eligible);
  const local = [...snapshot.local];
  const result = await importEntries(entries, report, settings, snapshot.files, local);
  report.skipped += prepared.entries.length - entries.length;
  report.finished = Date.now();
  report.result = cancelRequested ? "cancelled" : report.failed ? "error" : "success";
  report.events.push(event("importFinished"));
  const importedFingerprints = new Set(entries.map(row => row.fingerprint));
  const otherErrors = snapshot.errors.filter(row => !importedFingerprints.has(row.fingerprint));
  await commit(report, { ...snapshot, local, errors: [...otherErrors, ...result.errors] });
  if(report.imported)ExpiryMonitor.run().catch(console.error);
  return report;
}

async function saveSettings(change, markOnboarded,dav) {
  if (job || settingsWrite) throw new Error("BUSY");
  settingsWrite = true;
  try {
    const current = await configuration();
    const editable = Object.fromEntries(Object.entries(change || {}).filter(([key]) =>
      SyncCore.LOCKABLE.includes(key) && !current.locked.includes(key)));
    const nextUser = SyncCore.normalize({ ...userSettings, ...editable });
    const priorDav=userSettings.sources.filter(s=>s.provider==="webdav"&&s.davRef);
    let fresh;
    for(const s of nextUser.sources.filter(s=>s.provider==="webdav")){
      const same=priorDav.find(old=>old.id===s.id&&old.path===s.path);
      delete s.davRef;
      if(same)s.davRef=same.davRef;
      if(dav&&s.id===dav.id&&s.path===dav.path&&editable.sources){
        if(!dav.user||!dav.secret||dav.user.includes(":")||dav.user.length>256||dav.secret.length>2048)
          throw new Error("DAV_LOGIN");
        s.davRef=crypto.randomUUID();
        fresh=s;
      }
    }
    if(dav&&!fresh)throw new Error("SOURCE_CHANGED");
    const effective = (await configuration(nextUser)).settings;
    const scope=SyncCore.scope;
    const old = new Map(current.settings.sources.map(source => [source.id, scope(source)]));
    const valid = new Map(effective.sources.filter(source => source.active && old.get(source.id) === scope(source))
      .map(source => [source.id, source.name]));
    const nextSnapshot = current.policyErrors.length && current.locked.includes("sources") ? snapshot : {
      ...snapshot,
      files: snapshot.files.filter(row => valid.has(row.sourceId)).map(row => ({ ...row, sourceName: valid.get(row.sourceId) })),
      sourceResults: snapshot.sourceResults.filter(row => valid.has(row.sourceId))
        .map(row => ({ ...row, name: valid.get(row.sourceId) }))
    };
    const nextOnboarded = onboarded || Boolean(markOnboarded);
    const forget=s=>SmimeBridge.dav.forget(s).catch(()=>"");
    if(fresh){
      const ok=await SmimeBridge.dav.store(fresh,dav.user,dav.secret).catch(()=>"");
      if(ok!=="ok")throw new Error("DAV_STORE");
    }
    try{
      await browser.storage.local.set({ settings: nextUser, onboarded: nextOnboarded, snapshot: nextSnapshot });
    }catch(error){
      if(fresh)await forget(fresh);
      throw error;
    }
    let cleanupFailed=false;
    for(const old of priorDav){
      if(!nextUser.sources.some(s=>s.davRef===old.davRef)&&await forget(old)!=="ok")cleanupFailed=true;
    }

    userSettings = nextUser;
    onboarded = nextOnboarded;
    snapshot = nextSnapshot;
    pendingImports.clear();
    await ensureSchedule();
    signal("changed");
    if(["alertOwn","alertRecipients","expires"].some(k=>current.settings[k]!==effective[k]))await ExpiryMonitor.setup().catch(console.error);
    return {...await status(),cleanupFailed};
  } finally { settingsWrite = false; }
}

async function diagnostics() {
  const { settings } = await configuration();
  const start = Date.now();
  const nss = await SmimeBridge.certificates.count().then(
    count => ({ available: true, count }),
    error => ({ available: false, code: errorCode(error) })
  );
  nss.elapsed = Date.now() - start;
  const checks = [];
  for (const source of settings.sources.filter(item => item.active)) {
    const started = Date.now();
    const result = await SourceProviders.provider(source).browse(source, "");
    checks.push({ source, ...result, elapsed: Date.now() - started });
  }
  return { environment: await runtimeEnvironment(), nss, checks };
}

browser.runtime.onMessage.addListener((message, sender) => {
  if (!message?.smimeAction || sender.id !== browser.runtime.id) return undefined;
  return (async () => {
    await ready;
    switch (message.smimeAction) {
      case "caCheck": return startJob("sync",()=>runSync("caCheck"));
      case "caList": return caState();
      case "caPreview": return caRequest({op:"preview",input:message.input});
      case "caFolder": {
        const result=await caRequest({op:"folder",folder:message.folder});
        if(message.remember)await browser.storage.local.set({caFolder:message.folder});
        return result.rows;
      }
      case "forgetCAFolder": await browser.storage.local.remove("caFolder");return true;
      case "caChange": {
        if(!["add","enable","disable"].includes(message.op))throw new Error("BAD_CERT");
        return startJob("ca",()=>changeCA({op:message.op,input:message.input,fingerprint:message.fingerprint,confirm:message.confirm}));
      }
      case "status": return status();
      case "refreshPolicy":
        if(job||settingsWrite)throw new Error("BUSY");
        pendingImports.clear();
        await ensureSchedule();
        await ExpiryMonitor.setup();
        signal("changed");
        return status();
      case "sync": {
        if (job || settingsWrite) throw new Error("BUSY");
        return startJob("sync", () => runSync("user",message.sourceId?[message.sourceId]:null));
      }
      case "cancel":
        cancelRequested = true;
        HttpsSource.cancel();
        await SmimeBridge.files.cancel();
        return true;
      case "settings": return saveSettings(message.change, message.onboarded,message.dav);
      case "sourcePreview": return startJob("preview",async()=>{
        const {settings,locked}=await configuration();
        if(locked.includes("sources"))throw new Error("LOCKED");
        const source=SyncCore.normalizeSource(message.source);
        const result=await SourceProviders.scan(source,message.login);
        const {certificates}=await SmimeBridge.certificates.inventory();
        const rows=SyncCore.mergeInventory(result.rows,certificates,Date.now(),settings.expires);
        return {summary:SyncCore.summarize(rows),rows:rows.slice(0,40).map(r=>({name:r.name||r.file,statuses:r.statuses})),filtered:result.filtered,errors:result.errors,checked:result.rows.length+result.filtered};
      });
      case "davCheck": {
        const {settings}=await configuration();
        const s=settings.sources.find(s=>s.id===message.sourceId&&s.provider==="webdav");
        if(!s)throw new Error("INVALID_SOURCE");
        return HttpsSource.browse(s);
      }
      case "webCheck": return HttpsSource.browse(SyncCore.normalizeSource({provider:"https",path:message.path}));
      case "browse": return SmimeBridge.files.browse(message.path, message.relative || "");
      case "pick": return SmimeBridge.files.chooseFolder();
      case "preview": return preview(message);
      case "import": {
        const prepared = pendingImports.get(message.ticket);
        if (!prepared || prepared.expires < Date.now()) throw new Error("PREVIEW_EXPIRED");
        return startJob("import", () => runManualImport(prepared));
      }
      case "archiveRecipient": {
        await ExpiryMonitor.archive(message.fingerprint,message.replacement);
        signal("changed");
        return true;
      }
      case "expiryView": return ExpiryMonitor.view();
      case "personal": return SmimeBridge.identities.personal();
      case "assignPersonal":
      case "personalManager": {
        const result = message.smimeAction === "assignPersonal"
          ? await SmimeBridge.identities.assignPersonal(message.request)
          : await SmimeBridge.identities.personalManager(message.fingerprints || []);
        if (result?.problem) throw new Error(result.problem);
        if(message.smimeAction==="assignPersonal")ExpiryMonitor.run().catch(console.error);
        return result;
      }
      case "consumeRecipient": return SmimeBridge.compose.consumeRecipient(message.key);
      case "recipient": return SmimeBridge.compose.recipient(message.email);
      case "diagnostics": return diagnostics();
      case "environment": return runtimeEnvironment();
      default: throw new Error("UNKNOWN_ACTION");
    }
  })().then(value => ({ value }), error => ({ error: errorCode(error) }));
});

const dueSources=new Set();
let retryTimer;
async function drainDue(){
  if(!dueSources.size)return;
  if(job||settingsWrite){
    clearTimeout(retryTimer);
    retryTimer=setTimeout(()=>drainDue().catch(console.error),2000);
    return;
  }
  const ids=[...dueSources];dueSources.clear();
  await startJob("sync",()=>runSync("schedule",ids));
}
browser.runtime.onStartup.addListener(()=>ready.then(async()=>{
  await ensureSchedule();
  const {settings,locked}=await configuration();
  const ids=runtimeSources(settings,locked).filter(s=>s.rule.startup).map(s=>s.id);
  if(ids.length&&!job&&!settingsWrite)await startJob("sync",()=>runSync("startup",ids));
}).catch(console.error));
browser.runtime.onInstalled.addListener(()=>ready.then(ensureSchedule).catch(console.error));
browser.alarms.onAlarm.addListener(alarm=>{
  if(!alarm.name.startsWith(sourceAlarm))return;
  dueSources.add(alarm.name.slice(sourceAlarm.length));
  clearTimeout(retryTimer);
  retryTimer=setTimeout(()=>ready.then(drainDue).catch(console.error),300);
});
ready.then(ensureSchedule).catch(console.error);

// Retry failed scheduled sources on reconnect and catch up missed timers after sleep.
let wakeTimer, networkRestored=false;
async function recoverSources(reconnected){
  await ready;
  const {settings,locked}=await configuration();
  const prior=new Map(scopedSnapshot(settings).results.map(r=>[r.sourceId,r]));
  for(const s of runtimeSources(settings,locked)){
    const last=prior.get(s.id);
    if(!s.rule.scheduled||!last)continue;
    const due=last.time+SyncCore.delayMinutes(s.rule,last.failures)*60000;
    if((reconnected&&last.failures)||due<=Date.now())dueSources.add(s.id);
  }
  await drainDue();
}
function queueRecovery(online){
  clearTimeout(wakeTimer);
  networkRestored ||= online;
  wakeTimer=setTimeout(()=>{
    if(job||settingsWrite){queueRecovery(false);return;}
    const retry=networkRestored;
    networkRestored=false;
    recoverSources(retry).catch(console.error);
  },3000);
}
window.addEventListener("online",()=>queueRecovery(true));
let lastTick=Date.now();
setInterval(()=>{
  const now=Date.now();
  if(now-lastTick>90000)queueRecovery(false);
  lastTick=now;
},60000);

let composeVersion=0;
async function updateCompose(){
  const version=++composeVersion;
  const {settings}=await configuration();
  if(version!==composeVersion)return;
  const rows=settings.composeChecks?scopedSnapshot(settings).files
    .filter(r=>r.fingerprint&&r.emails?.length&&r.verification?.state!=="unsuitable")
    .map(r=>({emails:r.emails,fp:r.fingerprint,error:r.verification?.error,stale:r.stale,trusted:r.verification?.state==="trusted",from:r.notBefore,to:r.notAfter})):[];
  await SmimeBridge.compose.configureCompose({enabled:settings.composeChecks,lang:settings.language,labels:composeLabels(settings.language),theme:settings.theme,scale:settings.scale,days:settings.expires,rows});
}
ready.then(updateCompose).catch(console.error);
ready.then(ExpiryMonitor.setup).catch(console.error);
