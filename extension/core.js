/* Shared model for the background process and extension pages. */
const SyncCore = (() => {
  const LANGUAGES = Object.freeze({pl:"Polski", en:"English", de:"Deutsch", fr:"Français", es:"Español", it:"Italiano"});
  const DAY = 86_400_000;
  const DEFAULTS = Object.freeze({
    mode: "audit", startup: true, scheduled: true, interval: 30,
    composeChecks: true, alertOwn:false, alertRecipients:false, notify: false, language: "pl", theme:"light", scale: 100, expires: 30, sources: []
  });
  const LOCKABLE = Object.keys(DEFAULTS);
  const MODES = ["audit", "manual", "auto"];

  function boundedInt(value, fallback, min, max) {
    return Number.isInteger(value) ? Math.max(min, Math.min(max, value)) : fallback;
  }

  function domains(value){
    const items=Array.isArray(value)?value:String(value??"").split(/[\s,;]+/);
    const list=[...new Set(items.map(x=>String(x).trim().toLowerCase()).filter(Boolean))];
    if(list.length>100||list.some(d=>d.length>253||!d.split(".").every(l=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l))))throw new Error("INVALID_DOMAIN");
    return list;
  }
  function permitted(source,row){
    // A multi-address certificate is indivisible. Every address must be in scope.
    return !source.domains.length || Boolean(row.emails?.length&&row.emails.every(e=>{
      const parts=e.toLowerCase().split("@");
      return parts.length===2 && parts[0] && source.domains.includes(parts[1]);
    }));
  }
  function rules(settings,source,locked=[]){
    const rank=source.mode==="inherit"?MODES.indexOf(settings.mode):Math.min(MODES.indexOf(source.mode),MODES.indexOf(settings.mode));
    return {
      mode:MODES[rank]||"audit",
      startup:settings.startup&&source.startup!==false,
      scheduled:settings.scheduled&&source.scheduled!==false,
      interval:locked.includes("interval")?settings.interval:source.interval||settings.interval
    };
  }
  function scope(s){return JSON.stringify([s.provider,s.path,s.recursive,s.folders,s.excluded,s.domains,...(s.provider==="webdav"?[s.davRef]:[])]);}
  function delayMinutes(rule,failures){
    return failures?Math.min(rule.interval,5*2**Math.min(8,failures-1)):rule.interval;
  }
  function cerName(name){
    return typeof name==="string" && /^[a-z0-9][a-z0-9@._+-]{0,180}\.cer$/i.test(name);
  }
  function hostPattern(url){return "https://"+url.hostname+"/*";}
  function davURL(path){
    let u;
    try{u=new URL(path);}catch{throw new Error("DAV_URL");}
    if(!/^https:\/\//i.test(path)||u.protocol!=="https:"||u.username||u.password||
       /[\\?#\x00-\x1f]|%2f|%5c|%00/i.test(path)||/\/\.{1,2}(\/|$)/.test(path))throw new Error("DAV_URL");
    if(!u.pathname.endsWith("/"))u.pathname+="/";
    return u;
  }
  function httpsURL(path){
    let u;
    try { u=new URL(path); } catch { throw new Error("HTTPS_URL"); }
    if(!/^https:\/\//i.test(path)||/[\\?#\s\x00-\x1f]/.test(path)||u.username||u.password||
       !(u.pathname.endsWith("/index.json")||cerName(u.pathname.split("/").pop())))
      throw new Error("HTTPS_URL");
    return u;
  }
  function normalizeSource(source) {
    if (!source || typeof source !== "object" || typeof source.path !== "string") {
      throw new Error("INVALID_SOURCE");
    }
    let path = source.path.trim();
    if (!path || path.length > 4096) throw new Error("INVALID_SOURCE");
    if(["https","webdav"].includes(source.provider)){
      path=(source.provider==="webdav"?davURL(path):httpsURL(path)).href;
      source={...source,folders:[""],excluded:[],recursive:false};
    }else if(/^[a-z][a-z0-9+.-]+:\/\//i.test(path)) throw new Error("INVALID_SOURCE");
    if(source.provider&&!["folder","smb","https","webdav"].includes(source.provider))throw new Error("INVALID_SOURCE");
    if(source.mode!=null&&source.mode!=="inherit"&&!MODES.includes(source.mode))throw new Error("INVALID_SOURCE");
    return {
      ...(source.provider==="webdav" && /^[a-f0-9-]{36}$/.test(source.davRef||"") ? {davRef:source.davRef}:{}),
      provider:["https","webdav"].includes(source.provider)?source.provider:/^[\\/]{2}/.test(path)?"smb":"folder",
      mode:source.mode||"inherit", domains:domains(source.domains),
      startup:source.startup!==false, scheduled:source.scheduled!==false,
      interval:source.interval==null?null:boundedInt(source.interval,null,5,1440),
      id: typeof source.id === "string" && /^[\w-]{1,80}$/.test(source.id) ? source.id : crypto.randomUUID(),
      name: (typeof source.name === "string" ? source.name.trim() : "").slice(0, 100) || path,
      path,
      active: source.active !== false,
      recursive: source.recursive === true,
      excluded: [...new Set((Array.isArray(source.excluded) ? source.excluded : [])
        .filter(folder => typeof folder === "string" && folder && folder.length <= 2048))].slice(0, 500),
      folders: [...new Set((Array.isArray(source.folders) ? source.folders : [""])
        .filter(folder => typeof folder === "string" && folder.length <= 2048))].slice(0, 500)
    };
  }

  function normalize(settings = {}) {
    const sourceList = Array.isArray(settings.sources) ? settings.sources.slice(0, 100) : [];
    const sources = [...new Map(sourceList.map(source => {
      const normalized = normalizeSource(source);
      return [normalized.id, normalized];
    })).values()];
    return {
      mode: MODES.includes(settings.mode) ? settings.mode : DEFAULTS.mode,
      startup: typeof settings.startup === "boolean" ? settings.startup : DEFAULTS.startup,
      scheduled: typeof settings.scheduled === "boolean" ? settings.scheduled : DEFAULTS.scheduled,
      interval: boundedInt(settings.interval, DEFAULTS.interval, 5, 1440),
      composeChecks: settings.composeChecks !== false,
      alertOwn:settings.alertOwn===true, alertRecipients:settings.alertRecipients===true,
      notify: settings.notify === true,
      language: Object.keys(LANGUAGES).includes(settings.language) ? settings.language : "pl",
      theme:["dark","system"].includes(settings.theme)?settings.theme:"light",
      scale: boundedInt(settings.scale, DEFAULTS.scale, 85, 150),
      expires: boundedInt(settings.expires, DEFAULTS.expires, 1, 180),
      sources
    };
  }

  function policySettings(settings, policy) {
    // Managed values are checked before normalization. Never silently clamp a policy.
    const errors=[], locks={};
    const issue=(field,reason="value")=>errors.push({field,reason});
    const object=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
    const range=(x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max;
    const unknown=(obj,keys,prefix="")=>{
      for(const k of Object.keys(obj))if(!keys.includes(k))issue(prefix+k.slice(0,80),"unknown");
    };
    if(!object(policy)){issue("JSON","json");policy={};}
    unknown(policy,[...LOCKABLE,"ca"]);
    for(const key of LOCKABLE){
      if(!Object.hasOwn(policy,key)||key==="sources")continue;
      const v=policy[key];
      const valid=key==="mode"?MODES.includes(v):key==="language"?Object.keys(LANGUAGES).includes(v):
        key==="interval"?range(v,5,1440):key==="theme"?["light","dark","system"].includes(v):key==="scale"?range(v,85,150):
        key==="expires"?range(v,1,180):typeof v==="boolean";
      if(valid)locks[key]=v;
      else issue(key);
    }
    const absolute=p=>typeof p==="string"&&p.length<=4096&&/^(?:[a-z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+|\/(?!\/))/i.test(p.trim())&&
      !/[\x00-\x1f]/.test(p)&&!p.split(/[\\/]/).some(s=>s==="."||s==="..");
    if(Object.hasOwn(policy,"sources")){
      const start=errors.length, ids=new Set(), sources=[];
      if(!Array.isArray(policy.sources)||policy.sources.length>100)issue("sources");
      else policy.sources.forEach((s,i)=>{
        const prefix="sources["+i+"].";
        if(!object(s)){issue("sources["+i+"]");return;}
        unknown(s,["id","name","provider","path","active","recursive","folders","excluded","mode","domains","startup","scheduled","interval"],prefix);
        const id=Object.hasOwn(s,"id")?s.id:"managed-"+i;
        if(typeof id!=="string"||!/^[-\w]{1,80}$/.test(id)||ids.has(id))issue(prefix+"id");
        ids.add(id);
        for(const k of ["active","recursive","startup","scheduled"])
          if(k in s&&typeof s[k]!=="boolean")issue(prefix+k);
        if("name" in s&&(typeof s.name!=="string"||s.name.length>100))issue(prefix+"name");
        if("mode" in s&&![...MODES,"inherit"].includes(s.mode))issue(prefix+"mode");
        if(s.interval!=null&&!range(s.interval,5,1440))issue(prefix+"interval");
        if("domains" in s&&typeof s.domains!=="string"&&!(Array.isArray(s.domains)&&s.domains.every(d=>typeof d==="string")))issue(prefix+"domains");
        for(const k of ["folders","excluded"])if(k in s&&(!Array.isArray(s[k])||s[k].length>500||
          s[k].some(f=>typeof f!=="string"||f.length>2048||(!f?k==="excluded":f.split("/").some(part=>!part||part==="."||part===".."||/[\\:\x00-\x1f]/.test(part))))))issue(prefix+k);
        if(s.provider==="webdav")issue(prefix+"provider","dav");
        if(!["https","webdav"].includes(s.provider)&&!absolute(s.path))issue(prefix+"path");
        try{
          const source=normalizeSource({...s,id});
          if("provider" in s&&source.provider!==s.provider)issue(prefix+"provider");
          sources.push(source);
        }catch(e){issue(prefix+(e.message==="INVALID_DOMAIN"?"domains":"path"));}
      });
      locks.sources=errors.length===start?sources:[];
    }
    const ca=policy.ca;
    if("ca" in policy){
      if(!object(ca))issue("ca");
      else{
        unknown(ca,["auto","folder","pins"],"ca.");
        if("auto" in ca&&typeof ca.auto!=="boolean")issue("ca.auto");
        if((ca.auto===true||ca.folder!==undefined)&&!absolute(ca.folder))issue("ca.folder");
        if(!Array.isArray(ca.pins)||(ca.auto===true&&!ca.pins.length)||ca.pins.some(pin=>typeof pin!=="string"||
          !/^(?:[a-f0-9]{64}|(?:[a-f0-9]{2}:){31}[a-f0-9]{2})$/i.test(pin)))issue("ca.pins");
      }
    }
    if(errors.length){
      Object.assign(locks,{mode:"audit",startup:false,scheduled:false});
      if(errors.some(e=>e.reason==="json"))locks.sources=[];
    }
    return {settings:normalize({...settings,...locks}),locked:Object.keys(locks),policyErrors:errors,
      caPolicy:object(ca)?{auto:ca.auto===true&&!errors.length,pins:Array.isArray(ca.pins)?ca.pins.length:0}:null};
  }

  // Suppress repeated alerts for the same fingerprint and urgency level.
  function expiryStage(row,now,days){
    if(!row.notAfter||row.notBefore>now)return 0;
    const left=row.notAfter-now;
    if(left<=0)return left>=-7*DAY?4:0;
    if(left>days*DAY)return 0;
    return left<=DAY?3:left<=7*DAY?2:1;
  }
  function expiryPlan(certs,settings,previous,now){
    const ledger={},fresh=[],seen=new Set();
    for(const c of certs){
      const fp=c.fingerprint;
      if(!fp||seen.has(fp))continue;
      seen.add(fp);
      const prior=previous[fp]||0;
      if(prior&&c.notAfter>=now-7*DAY)ledger[fp]=prior;
      if(c.historical)continue;
      if(!(c.personal?settings.alertOwn:settings.alertRecipients))continue;
      const stage=expiryStage(c,now,settings.expires);
      if(stage<=prior)continue;
      fresh.push({personal:c.personal,stage});
      ledger[fp]=stage;
    }
    return {ledger,fresh};
  }
  function ageStatus(cert, now, days) {
    if (!cert.notAfter) return null;
    if (cert.notAfter <= now) return "expired";
    if (cert.notBefore > now) return "notYet";
    return cert.notAfter <= now + days * DAY ? "expiring" : "valid";
  }

  function mergeInventory(files, local, now, warningDays, importErrors = []) {
    const matches = new Map(local.map(cert => [cert.fingerprint, cert]));
    const newest = new Map();
    for (const cert of local) {
      for (const email of cert.emails) {
        if (!newest.has(email) || newest.get(email).notBefore < cert.notBefore) newest.set(email, cert);
      }
    }

    const unique = new Map();
    const invalid = [];
    const failed = new Set(importErrors.map(row => row.fingerprint));
    for (const file of files) {
      if (!file.fingerprint) {
        invalid.push({ ...file, category:"invalid", id: file.sourceId + "/" + file.relative, eligible: false, present: false, statuses: ["invalid", file.problem || "malformed"] });
        continue;
      }
      const entry = unique.get(file.fingerprint);
      const location = { sourceId: file.sourceId, sourceName: file.sourceName, relative: file.relative };
      if (entry) {
        entry.locations.push(location);
      } else {
        unique.set(file.fingerprint, { ...file, locations: [location] });
      }
    }

    const rows = [...unique.values()].map(cert => {
      const present = matches.has(cert.fingerprint);
      const previous = present ? null : cert.emails.map(email => newest.get(email))
        .filter(old => old && old.notBefore < cert.notBefore)
        .sort((a, b) => b.notBefore - a.notBefore)[0];
      const review = cert.verification?.state !== "trusted" || cert.stale ||
        !(cert.notBefore <= now && now < cert.notAfter) || failed.has(cert.fingerprint);
      const category = review ? "invalid" :
        present ? "matched" : previous ? "newer" : "missing";
      return {
        ...cert, id: cert.fingerprint, present, category, previous,
        duplicate: cert.locations.length > 1, age: ageStatus(cert, now, warningDays),
        statuses: [
          category,
          cert.stale ? "STALE_SOURCE" : null,
          cert.locations.length > 1 ? "duplicate" : null,
          ageStatus(cert, now, warningDays),
          cert.verification?.state === "trusted" ? null : cert.verification?.state || "unverified",
          failed.has(cert.fingerprint) ? "importError" : null
        ].filter(Boolean),
        eligible: !present && !cert.stale && cert.verification?.state === "trusted" && cert.notBefore <= now && cert.notAfter > now
      };
    });

    for (const cert of matches.values()) {
      if (unique.has(cert.fingerprint)) continue;
      const age = ageStatus(cert, now, warningDays);
      rows.push({
        ...cert, id: cert.fingerprint, present: true, category: "local", age, eligible: false,
        statuses: ["local", age, cert.verification?.state === "trusted" ? null : cert.verification?.state || "unverified"].filter(Boolean)
      });
    }
    return rows.concat(invalid);
  }

  function summarize(rows) {
    const count = status => rows.filter(row => row.statuses.includes(status)).length;
    const matched = count("matched");
    const newer = count("newer");
    const missing = count("missing");
    const invalid = count("invalid");
    const source = matched + missing + newer + invalid;
    return {
      source, matched, missing, newer, local: rows.filter(row => row.present).length,
      localOnly: count("local"), expiring: count("expiring"), expired: count("expired"),
      duplicates: count("duplicate"),
      invalid
    };
  }

  function csv(rows) {
    const cell = value => {
      const safe = String(value ?? "");
      const normalized = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(safe) ? "'" + safe : safe;
      return '"' + normalized.replaceAll('"', '""') + '"';
    };
    return "\uFEFF" + rows.map(row => row.map(cell).join(",")).join("\r\n");
  }

  function selectionState(expected, {selected, matches}) {
    if (!selected) return "none";
    if (expected && selected !== expected) return "different";
    return matches.some(m => m.fingerprint === selected && m.status === "trusted") ? "confirmed" : "uncertain";
  }

  // Construct from approved scalar fields only. Never copy a source, certificate or event.
  function supportReport(state,diagnostics){
    const number=x=>Number.isSafeInteger(x)&&x>=0?x:0;
    const providers=["folder","smb","https","webdav"];
    const known=["DENIED","NOT_FOUND","TIMEOUT","IO_ERROR","HTTPS_PERMISSION","HTTPS_INDEX","HTTPS_MISSING","HTTPS_DENIED","HTTPS_FAILED","DAV_DENIED","DAV_LOGIN","DAV_XML","REMOTE_LIMIT","FILE_LIMIT","INVALID_PATH","NSS_API"];
    const code=x=>!x?"OK":known.includes(x)?x:"OTHER";
    const version=x=>typeof x==="string"&&/^\d+(?:\.\d+){1,3}$/.test(x)?x:"unknown";
    const env=diagnostics?.environment;
    return {
      format:1,extension:version(state.version),
      ...(env?{thunderbird:version(env.version),os:["WINNT","Linux","Darwin"].includes(env.os)?env.os:"other"}:{}),
      mode:MODES.includes(state.settings.mode)?state.settings.mode:"unknown",
      policyErrors:number(state.policyErrors?.length),
      inventory:Object.fromEntries(["source","local","matched","missing","newer","invalid","expired","expiring"].map(k=>[k,number(state.summary[k])])),
      sources:providers.map(type=>{
        const list=state.settings.sources.filter(s=>s.provider===type);
        const results=state.sourceResults.filter(r=>list.some(s=>s.id===r.sourceId));
        return {type,total:list.length,enabled:list.filter(s=>s.active).length,stale:results.filter(r=>r.stale).length,
          errors:[...new Set(results.flatMap(r=>(r.errors||[]).map(e=>code(e.code))))]};
      }).filter(t=>t.total),
      ...(diagnostics?{nss:{available:diagnostics.nss?.available===true,elapsedMs:number(diagnostics.nss?.elapsed)},
        checks:diagnostics.checks.map(r=>({type:providers.includes(r.source.provider)?r.source.provider:"other",status:code(r.code),elapsedMs:number(r.elapsed)}))}:{})
    };
  }

  return { LANGUAGES, supportReport, selectionState, expiryStage, expiryPlan, davURL, hostPattern, cerName, httpsURL, rules, domains, permitted, scope, delayMinutes, DAY, DEFAULTS, LOCKABLE, MODES, normalizeSource, normalize, policySettings, mergeInventory, summarize, csv };
})();
