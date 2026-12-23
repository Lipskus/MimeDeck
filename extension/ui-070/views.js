const navigation = [
  ["dashboard", "home"], ["personal","cert"], ["accounts","mail"], ["certificates", "cert"], ["comparison", "compare"], ["sources", "folder"],
  ["authorities", "bank"], ["expiry", "calendar"], ["tests","search"], ["history", "clock"], ["settings", "settings"]
];
const runIcons = { nss: "layers", scan: "folder", import: "upload" };
const settingsTabs = [
  ["general", "Ogólne", "General"], ["sync", "Synchronizacja", "Synchronization"],
  ["schedule", "Harmonogram", "Schedule"], ["security", "Bezpieczeństwo", "Security"],
  ["notifications", "Powiadomienia", "Notifications"], ["appearance", "Wygląd i język", "Appearance and language"],
  ["admin", "Konfiguracja administracyjna", "Administrative configuration"],
  ["config", "Import i eksport konfiguracji", "Import and export configuration"],
  ["diagnostics", "Diagnostyka", "Diagnostics"]
];
const statusKeys = ["invalid","matched", "missing", "newer", "local", "duplicate", "expiring", "expired", "notYet",
  "unverified", "untrusted", "malformed", "unsupported", "unsuitable", "importError"];

function heading(title, body, note) {
  return [el("div", { cls: "view-head" }, el("div", {}, el("h1", {}, title), note && el("p", { cls: "muted" }, note))), body];
}

function banner(content, tone = "", glyph = "info") {
  return el("div", { cls: "banner " + tone }, icon(glyph), content);
}

function panel(title, glyph, content, padded = true) {
  return el("section", { cls: "panel" }, el("h2", {}, glyph && icon(glyph), title),
    padded ? el("div", { cls: "panel-body" }, content) : content);
}

function table(headers, rows, emptyLabel = word("noData")) {
  const contents = rows.length ? rows : [el("tr", {}, el("td", { colspan: headers.length, cls: "empty" }, emptyLabel))];
  return el("div", { cls: "table-frame" }, el("table", {},
    el("thead", {}, el("tr", {}, headers.map(title => el("th", { scope: "col" }, title)))),
    el("tbody", {}, contents)));
}

function cell(value, cls) { return el("td", { cls }, value ?? "—"); }
function metadata(entries) {
  return el("dl", { cls: "metadata" }, entries.map(([label, value]) => [el("dt", {}, label), el("dd", {}, value ?? "—")]));
}

function metric(label, number, glyph, group, tone = "") {
  return el("button", { type:"button",cls: "metric",onclick:()=>navigate("comparison",group) }, el("strong", { cls: tone }, icon(glyph), count(number)), el("span", {}, label));
}

function lastSync() { return state.history.find(row => row.kind === "sync"); }

function eventText(entry) {
  return [word(entry.code), entry.name, typeof entry.count === "number" ? count(entry.count) : "", entry.detail ? word(entry.detail) : ""]
    .filter(Boolean).join(" · ");
}

function eventList(events) {
  return events.length ? el("ul", { cls: "list" }, events.map(entry => el("li", {},
    el("time", { datetime: new Date(entry.time).toISOString() }, time(entry.time)),
    icon(entry.level === "error" ? "x" : entry.level === "warning" ? "warning" : "info"), eventText(entry))))
    : el("p", { cls: "empty" }, word("noData"));
}

function sourceStatus(source) {
  if (!source.active) return badge("disabled");
  const result = state.sourceResults.find(item => item.sourceId === source.id);
  if (!result) return badge("unverified", tr("Bez pomiaru", "Not checked"));
  if (result.errors[0]?.code === "DENIED") return badge("unavailable", word("DENIED"));
  return badge(result.state);
}

function dashboard() {
  const s = state.summary;
  const sync = lastSync();
  const statusText = state.progress ? tr("Synchronizacja w toku", "Synchronization in progress") :
    sync ? word(sync.result) : tr("Oczekuje na synchronizację", "Waiting for synchronization");
  const events = state.history.flatMap(item => [...item.events].reverse()).slice(0, 5);
  return heading(word("dashboard"), el("div", { cls: "stack" },
    el("div", { cls: "banner" },
      badge(state.progress ? "unverified" : sync?.result, statusText),
      el("span", {}, tr("Ostatnia", "Last"), " ", el("b", {}, date(state.last, true))),
      el("span", {}, tr("Następna", "Next"), " ", el("b", {}, date(state.next, true))),
      el("span", { cls: "spread" }, icon("settings"), " ", word(state.settings.mode))),
    state.progress && el("div", { cls: "banner" }, icon(runIcons[state.progress.phase] || "sync"),
      progressText(state.progress), button(tr("Pokaż postęp", "View progress"), showProgress, { cls: "small" })),
    !state.settings.sources.length && banner([tr("Skonfiguruj źródło, aby porównać certyfikaty z bazą Thunderbirda.", "Add a source to compare certificates with Thunderbird."),
      button(tr("Dodaj źródło", "Add source"), () => sourceDialog(), { glyph: "add", cls: "small", disabled: state.locked.includes("sources") })]),
    el("section", { cls: "metrics", "aria-label": tr("Podsumowanie certyfikatów", "Certificate summary") },
      metric(tr("W źródłach", "In sources"), s.source, "layers","source"),
      metric(tr("W Thunderbirdzie", "In Thunderbird"), s.local, "mail","present"),
      metric(tr("W obu", "In both"), s.matched, "check","matched", "good"),
      metric(tr("Nowe", "New"), s.missing, "add","missing"),
      metric(tr("Nowsze dostępne", "Newer available"), s.newer, "up","newer"),
      metric(tr("Wygasające", "Expiring"), s.expiring, "warning","expiring", "warn"),
      metric(tr("Wygasłe", "Expired"), s.expired, "calendar","expired", "bad")),
    banner([button(word("invalid")+" · "+count(s.invalid),()=>navigate("comparison","invalid"),{cls:"small",glyph:"warning"}),
      tr("Porównanie plików według SHA-256. Wybór certyfikatu sprawdzisz w oknie wiadomości.",
         "Files compared by SHA-256. Check certificate selection in the compose window.")]),
    el("div", { cls: "columns" },
      panel(word("sources"), "folder", table([word("source"), word("certState"), word("certificates")],
        state.settings.sources.map(source => el("tr", {},
          cell([el("strong", {}, source.name), el("div", { cls: "code muted" }, source.path)]),
          cell(sourceStatus(source)), cell(count(state.sourceResults.find(row => row.sourceId === source.id)?.count), "num")))), false),
      panel(tr("Ostatnie zdarzenia", "Recent events"), "clock", eventList(events), false)),
    state.sourceResults.some(row => row.errors.length) && banner(
      tr("Wynik obejmuje odczytane katalogi. Zaimportowane certyfikaty pozostają w NSS.",
        "The result includes readable folders. Previously imported certificates remain in NSS."), "warn", "warning")
  ));
}

function filteredCerts() {
  const query = filters.q.trim().toLowerCase();
  const grouped = row => {
    if (route.view !== "comparison" || filters.group === "all") return true;
    if (filters.group === "source") return row.category!=="local";
    if (filters.group === "present") return row.present;
    return row.statuses.includes(filters.group);
  };
  return state.rows.filter(row => grouped(row) &&
    (!filters.status || row.statuses.includes(filters.status)) &&
    (!filters.source || (filters.source === "local" ? row.category === "local" : row.locations?.some(location => location.sourceId === filters.source) || row.sourceId === filters.source)) &&
    (!filters.issuer || row.issuer === filters.issuer) &&
    (!query || [row.name, row.file, row.fingerprint, row.issuerName, ...(row.emails || [])].some(value => value?.toLowerCase().includes(query))));
}

function sorted(rows, column, descending) {
  const keys = { name: row => row.name || row.file, sourceName: row => row.sourceName || word("local"), status: row => word(row.statuses[0]) };
  return [...rows].sort((a, b) => {
    const extract = keys[column] || (row => row[column]);
    const av = extract(a) ?? "", bv = extract(b) ?? "";
    const order = typeof av === "number" && typeof bv === "number"
      ? av - bv : String(av).localeCompare(String(bv), tr("pl-PL", "en-GB"), { numeric: true });
    return descending ? -order : order;
  });
}

function sortButton(label, column) {
  return button(label + (filters.sort === column ? (filters.desc ? " ↓" : " ↑") : ""), () => {
    if (filters.sort === column) filters.desc = !filters.desc;
    else { filters.sort = column; filters.desc = false; }
    filters.page = 0;
    render();
  }, { cls: "text" });
}

function filterControl(key, caption, options) {
  return select([["", caption], ...options], filters[key], {
    "aria-label": caption,
    onchange: event => { filters[key] = event.target.value; filters.page = 0; render(); }
  });
}

function issuerOptions(rows = state.rows) {
  return [...new Map(rows.filter(row => row.issuer).map(row => [row.issuer, row.issuerName])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1]));
}

function sourceOptions() {
  return [...state.settings.sources.map(row => [row.id, row.name]), ["local", word("local")]];
}

function rowButton(row) {
  return button(row.name || row.file, () => {
    activeCert = row.id;
    render();
    document.getElementById("selected-certificate")?.scrollIntoView({ block: "nearest" });
  }, { cls: "text" });
}

function certDetailsPanel(row) {
  return el("section", { id: "selected-certificate", cls: "panel" },
    el("h2", {}, icon("cert"), row.name || row.file),
    el("div", { cls: "panel-body columns equal" },
      metadata([[tr("Adres e-mail", "Email address"), row.emails?.join(", ") || "—"],
        [word("issuer"), row.issuerName], [tr("Odcisk SHA-256", "SHA-256 fingerprint"), el("span", { cls: "code" }, row.fingerprint || "—")]]),
      el("div", { cls: "stack" },
        el("div", { cls: "badges" }, row.fingerprint && badge(row.present ? "success" : "missing",
          row.present ? tr("Obecny w NSS", "Present in NSS") : tr("Brak w NSS", "Absent from NSS")),
          badge(row.verification?.state || row.problem || "unverified")),
        el("div", { cls: "inline" },
          row.fingerprint && button(tr("Szczegóły X.509", "X.509 details"), () => certDialog(row), { glyph: "info" }),
          row.previous && button(tr("Porównaj wersje", "Compare versions"), () => compareDialog(row), { glyph: "compare" }),
          row.eligible && button(tr("Podgląd importu", "Preview import"), () => previewIds([row.id]), {
            glyph: "upload", disabled: Boolean(state.progress) || state.settings.mode === "audit"
          })))));
}

function certificates(compare = false) {
  const s = state.summary;
  const groups = [["matched", tr("W obu", "In both"), s.matched], ["missing", tr("Nowe", "New"), s.missing],
    ["newer", tr("Nowsze dostępne", "Newer available"), s.newer], ["local", word("local"), s.localOnly],
    ["duplicate", tr("Duplikaty", "Duplicates"), s.duplicates], ["invalid", word("invalid"), s.invalid]];
  const extras={source:[tr("W źródłach","In sources"),s.source],present:[tr("W Thunderbirdzie","In Thunderbird"),s.local],expired:[word("expired"),s.expired],expiring:[word("expiring"),s.expiring],all:[tr("Wszystkie","All"),state.rows.length]};
  if(Object.hasOwn(extras,filters.group))groups.unshift([filters.group,...extras[filters.group]]);
  const rows = sorted(filteredCerts(), filters.sort, filters.desc);
  const maximum = Math.max(0, Math.ceil(rows.length / filters.size) - 1);
  filters.page = Math.min(maximum, filters.page);
  const visible = rows.slice(filters.page * filters.size, (filters.page + 1) * filters.size);
  const chosen = state.rows.filter(row => selected.has(row.id));
  const eligible = chosen.filter(row => row.eligible).length;
  const selectVisible = el("input", { type: "checkbox", checked: visible.length && visible.every(row => selected.has(row.id)),
    disabled: !visible.length, "aria-label": tr("Zaznacz stronę", "Select page"),
    onchange: event => { for (const row of visible) event.target.checked ? selected.add(row.id) : selected.delete(row.id); render(); }
  });
  const selectedRow = state.rows.find(row => row.id === activeCert);
  const body = table([
    selectVisible, sortButton(word("owner"), "name"), sortButton(word("issuer"), "issuerName"),
    ...(compare ? [tr("Odcisk SHA-256", "SHA-256 fingerprint"), tr("W NSS", "In NSS")] :
      [sortButton(word("from"), "notBefore"), sortButton(word("to"), "notAfter")]),
    sortButton(word("source"), "sourceName"), sortButton(word("certState"), "status"),
    compare ? word("verified") : word("format")
  ], visible.map(row => el("tr", { cls: (activeCert === row.id || selected.has(row.id)) ? "selected" : "" },
    cell(el("input", { type: "checkbox", checked: selected.has(row.id), "aria-label": row.name || row.file,
      onchange: event => { event.target.checked ? selected.add(row.id) : selected.delete(row.id); render(); } })),
    cell([rowButton(row), el("div", { cls: "muted" }, row.emails?.join(", ") || (row.name ? row.file : ""))]),
    cell(row.issuerName),
    ...(compare ? [cell(el("span", { cls: "code", title: row.fingerprint }, row.fingerprint ? row.fingerprint.slice(0, 23) + "…" : "—")),
      cell(row.fingerprint ? badge(row.present ? "success" : "missing", row.present ? tr("Obecny", "Present") : tr("Brak", "Absent")) : "—")] :
      [cell(date(row.notBefore), "nowrap"), cell(date(row.notAfter), "nowrap")]),
    cell([row.sourceName || word("local"), row.locations?.length > 1 && el("small", {}, " +" + (row.locations.length - 1))]),
    cell(el("div", { cls: "badges" }, row.statuses.filter(status => status !== "valid").map(status => badge(status)))),
    cell(compare ? badge(row.verification?.state || row.problem || "unverified") : row.format))));
  return heading(word(compare ? "comparison" : "certificates"), el("div", { cls: "stack" },
    compare && el("div", { cls: "tabs" }, groups.map(([key, title, size]) => button(title + " " + count(size), () => {
      navigate("comparison",key);
    }, { "aria-pressed": String(filters.group === key) }))),
    compare && banner([tr("Porównanie według SHA-256", "Comparison by SHA-256"),
      el("span", { cls: "spread muted" }, state.sourceResults.some(source => source.errors.length)
        ? tr("Wynik częściowy", "Partial result") : "")]),
    el("div", { cls: "filters" },
      el("input", { id: "cert-search", type: "search", value: filters.q, placeholder: word("SEARCH"),
        "aria-label": word("SEARCH"), oninput: event => { filters.q = event.target.value; filters.page = 0; renderSearch(); } }),
      filterControl("status", word("certState"), statusKeys.map(key => [key, word(key)])),
      filterControl("issuer", word("issuer"), issuerOptions()),
      filterControl("source", word("source"), sourceOptions()),
      button(tr("Wyczyść", "Clear"), () => { Object.assign(filters, { q: "", status: "", issuer: "", source: "", page: 0 }); render(); })),
    chosen.length > 0 && banner([tr("Zaznaczono", "Selected") + " " + chosen.length,
      button(tr("Podgląd importu", "Preview import") + " (" + eligible + ")", () => previewIds(chosen.map(row => row.id)), {
        glyph: "upload", cls: "small primary", disabled: !eligible || Boolean(state.progress) || state.settings.mode === "audit"
      }),
      button(tr("Wyczyść zaznaczenie", "Clear selection"), () => { selected.clear(); render(); }, { cls: "text small" })]),
    body,
    el("div", { cls: "pagination" },
      el("span", { cls: "muted" }, rows.length ? (filters.page * filters.size + 1) + "–" +
        Math.min(rows.length, (filters.page + 1) * filters.size) + " " + tr("z", "of") + " " + count(rows.length) : "0"),
      el("div", { cls: "inline" }, select([10, 25, 50, 100].map(size => [size, size + " " + tr("na stronę", "per page")]), filters.size, {
        "aria-label": tr("Wiersze na stronę", "Rows per page"),
        onchange: event => { filters.size = Number(event.target.value); filters.page = 0; render(); }
      }),
      button("‹", () => { filters.page--; render(); }, { disabled: filters.page <= 0, "aria-label": tr("Poprzednia strona", "Previous page") }),
      el("span", {}, (filters.page + 1) + " / " + (maximum + 1)),
      button("›", () => { filters.page++; render(); }, { disabled: filters.page >= maximum, "aria-label": tr("Następna strona", "Next page") }))),
    selectedRow && certDetailsPanel(selectedRow)));
}



let expiryVisible=[], expiryData=null, expiryLoading=false, expiryError=false, expiryKind="", expiryRequest=0;
function resetExpiry(){
  expiryVisible=[];expiryData=null;expiryError=false;expiryLoading=false;expiryRequest++;
}
async function readExpiry(){
  const id=++expiryRequest;
  expiryLoading=true;expiryError=false;
  try{
    const response=await action("expiryView");
    if(id===expiryRequest)expiryData=response;
  }catch{if(id===expiryRequest)expiryError=true;}
  finally{
    if(id===expiryRequest){
      expiryLoading=false;
      if(route.view==="expiry")render();
    }
  }
}
function expiry() {
  const title=tr("Ważność certyfikatów", "Certificate expiration");
  const s=state.settings;
  if(expiryDays===null)expiryDays=s.expires;
  if(!expiryData&&!expiryLoading&&!expiryError)readExpiry();
  const reload=button(tr("Odśwież NSS","Refresh NSS"),()=>{readExpiry();render();},{glyph:"sync",disabled:expiryLoading,id:"check-expiry"});
  if(!expiryData)return heading(title,expiryError?ownStack(banner(tr("Nie udało się odczytać magazynu NSS.","Could not read the NSS store."),"bad","x"),reload):el("progress",{}));
  const now=Date.now();
  const {rows:candidates,stamp,expiryCheck,expirySent}=expiryData;
  const kind=r=>r.personal?"own":r.present?"recipient":"source";
  const names={own:tr("Osobiste","Personal"),recipient:tr("Odbiorcy w NSS","Recipients in NSS"),source:tr("Tylko w źródłach","Source only")};
  const monitoring=[s.alertOwn&&names.own,s.alertRecipients&&names.recipient].filter(Boolean);
  const attention=r=>r.present&&!r.historical&&(r.personal?s.alertOwn:s.alertRecipients)&&SyncCore.expiryStage(r,now,s.expires)>0;
  const eligible=(r,n)=>n==="alerts"?attention(r):n==="all"?true:n===0?r.notAfter<=now:r.notAfter>now&&r.notAfter<=now+n*SyncCore.DAY;
  const byKind=candidates.filter(r=>!expiryKind||kind(r)===expiryKind);
  const renewals=new Map(candidates.filter(r=>r.previous&&r.category==="newer").map(r=>[r.previous.fingerprint,r]));
  const rows=byKind.filter(r=>eligible(r,expiryDays)&&
    (!filters.issuer||r.issuer===filters.issuer)&&
    (!filters.source||(filters.source==="local"?r.present:r.locations?.some(l=>l.sourceId===filters.source)))&&
    (!renewalsOnly||r.replacement||r.category==="newer"||renewals.has(r.fingerprint)))
    .sort((a,b)=>a.notAfter-b.notAfter);
  expiryVisible=rows;
  const periods=["alerts",0,...[...new Set([7,14,30,90,s.expires])].sort((a,b)=>a-b),"all"];
  const daysText=n=>n===1?tr("1 dzień","1 day"):n+tr(" dni"," days");
  const label=n=>n==="alerts"?tr("Przypomnienia","Reminders"):n==="all"?word("all"):n===0?tr("Wygasłe","Expired"):n===1?tr("Do 1 dnia","Up to 1 day"):tr("Do ","Up to ")+daysText(n);
  const markers=expiryDays>0?rows.slice(0,60).map(r=>{
    const point=el("span",{cls:"point",title:r.name+" · "+date(r.notAfter)});
    point.style.left=Math.max(0,Math.min(98,(r.notAfter-now)/(expiryDays*SyncCore.DAY)*100))+"%";
    return point;
  }):[];
  return heading(title,ownStack(
    el("div",{cls:"banner"},icon("calendar"),
      el("div",{cls:"expiry-info"},el("strong",{},monitoring.length?
        tr("Przypomnienia · ","Reminders · ")+monitoring.join(", ")+" · "+daysText(s.expires):tr("Przypomnienia wyłączone","Reminders off")),
        el("div",{cls:"muted expiry-stamps"},
          el("span",{},tr("Odczyt NSS","NSS read")+" · "+date(stamp,true)),
          monitoring.length>0&&expiryCheck&&el("span",{},tr("Kontrola w tle","Background check")+" · "+date(expiryCheck.checked,true)),
          expirySent&&el("span",{},tr("Ostatni alert","Last alert")+" · "+date(expirySent.time,true)))),
      reload,button(tr("Ustaw powiadomienia","Notification settings"),()=>navigate("settings","notifications"),{glyph:"settings"})),
    expiryError&&banner(tr("Odświeżanie nie powiodło się. Widoczne są poprzednie dane.","Refresh failed. Previous results shown."),"warn","warning"),
    monitoring.length>0&&(expiryCheck?.failed||expiryCheck?.unavailable)&&banner(tr("Ostatnia kontrola lub wysłanie powiadomienia nie powiodło się.","The last check or notification failed."),"warn","warning"),
    el("div",{cls:"tabs",id:"expiry-periods"},periods.map(n=>button(label(n)+" · "+byKind.filter(r=>eligible(r,n)).length,
      ()=>{expiryDays=n;render();},{"aria-pressed":String(n===expiryDays),"data-period":n}))),
    el("div",{cls:"filters"},
      select([["",tr("Wszystkie typy","All types")],...Object.entries(names)],expiryKind,
        {id:"expiry-kind","aria-label":tr("Typ certyfikatu","Certificate type"),onchange:e=>{expiryKind=e.target.value;render();}}),
      filterControl("issuer",word("issuer"),issuerOptions(candidates)),
      filterControl("source",word("source"),sourceOptions()),
      checkbox(tr("Tylko z odnowieniem","Renewal available only"),renewalsOnly,value=>{renewalsOnly=value;render();})),
    markers.length>0&&panel(tr("Terminy wygaśnięcia","Expiration dates"),"calendar",
      el("div",{cls:"timeline"},el("div",{cls:"ticks"},date(now),date(now+expiryDays*SyncCore.DAY)),markers)),
    table([word("owner"),tr("Typ","Type"),word("issuer"),word("source"),word("to"),tr("Pozostało","Remaining"),tr("Odnowienie","Renewal")],
      rows.map(row=>{
        const renewal=renewals.get(row.fingerprint)||(row.category==="newer"?row:null);
        const change=()=>safe(async()=>{
          await action("archiveRecipient",{fingerprint:row.fingerprint,replacement:row.historical?null:row.replacement});
          if(dialog.open)dialog.close();
          await readExpiry();
        });
        const archive=()=>modal(tr("Wycisz starszy certyfikat","Mute older certificate"),[
          banner(tr("Potwierdź użycie nowego certyfikatu u odbiorcy. Wyłączysz przypomnienia tylko dla starszego wpisu. Oba pozostaną w NSS.",
            "Confirm that the recipient uses the new certificate. This mutes only the older entry. Both remain in NSS."),"warn","warning"),
          metadata([[tr("Starszy","Older"),row.fingerprint],[tr("Nowszy","Newer"),row.replacement]])
        ],[closeButton(word("CANCEL")),button(tr("Wycisz","Mute"),change,{cls:"primary"})]);
        const days=Math.ceil((row.notAfter-now)/SyncCore.DAY);
        return el("tr",{"data-kind":kind(row)},cell(button(row.name,()=>certDialog(row),{cls:"text"})),cell(ownStack(names[kind(row)],row.historical?badge("local",tr("Historyczny","Historical")):
            row.assigned?badge("success",tr("Przypisany","Assigned")):null)),cell(row.issuerName),
          cell(row.sourceName||word("local")),cell(date(row.notAfter,true)),
          cell(days<=0?badge("expired"):days<=s.expires?badge("expiring",daysText(days)):daysText(days)),
          cell(ownLine(renewal?button(tr("Porównaj wersje","Compare versions"),()=>compareDialog(renewal),{cls:"small",glyph:"compare"}):!row.replacement&&"—",
            row.replacement&&(row.personal?tr("Zastąpiony na koncie","Replaced on account"):
              button(row.historical?tr("Przywróć alerty","Restore alerts"):tr("Wycisz starszy","Mute older"),row.historical?change:archive,{cls:"small"})))));
      })),
    el("small",{},tr("Przypomnienia obejmują tylko certyfikaty w NSS. Dane ze źródeł pochodzą z ostatniej synchronizacji.",
      "Only certificates in NSS trigger reminders. Source data comes from the last synchronization."))
  ));
}

function historyView() {
  const start = historyDays ? Date.now() - historyDays * SyncCore.DAY : 0;
  const query = historyQuery.trim().toLowerCase();
  const reports = state.history.filter(report => report.started >= start && (!historyResult || report.result === historyResult) &&
    (!historySource || report.sourceResults.some(source => source.sourceId === historySource)) &&
    (!query || report.events.some(entry => eventText(entry).toLowerCase().includes(query))));
  const report = reports.find(row => row.id === activeReport) || reports[0];
  return heading(tr("Historia i dziennik zdarzeń", "History and event log"), el("div", { cls: "stack" },
    el("div", { cls: "tabs" },
      button(tr("Operacje", "Operations"), () => { eventTab = false; render(); }, { "aria-pressed": String(!eventTab) }),
      button(tr("Dziennik zdarzeń", "Event log"), () => { eventTab = true; render(); }, { "aria-pressed": String(eventTab) })),
    el("div", { cls: "filters" },
      select([[7, tr("Ostatnie 7 dni", "Last 7 days")], [30, tr("Ostatnie 30 dni", "Last 30 days")], [0, word("all")]], historyDays,
        { "aria-label": tr("Zakres", "Range"), onchange: event => { historyDays = Number(event.target.value); render(); } }),
      select([["", tr("Wynik: wszystkie", "Result: all")], ...["success", "warning", "error", "cancelled"].map(key => [key, word(key)])], historyResult,
        { "aria-label": tr("Wynik", "Result"), onchange: event => { historyResult = event.target.value; render(); } }),
      select([["", tr("Źródło: wszystkie", "Source: all")], ...sourceOptions().filter(([key]) => key !== "local")], historySource,
        { "aria-label": word("source"), onchange: event => { historySource = event.target.value; render(); } }),
      el("input", { type: "search", id: "history-search", value: historyQuery, placeholder: tr("Szukaj zdarzeń", "Search events"),
        "aria-label": tr("Szukaj zdarzeń", "Search events"), oninput: event => { historyQuery = event.target.value; renderSearch("history-search"); } })),
    eventTab ? panel(tr("Dziennik zdarzeń", "Event log"), "list", eventList(reports.flatMap(row => [...row.events].reverse())
      .filter(entry => !query || eventText(entry).toLowerCase().includes(query)).slice(0, 250)), false) :
      table([tr("Data i godzina", "Date and time"), tr("Tryb", "Mode"), tr("Czas", "Duration"), tr("Sprawdzone", "Checked"),
        tr("Import", "Imported"), tr("Pominięte", "Skipped"), tr("Ostrzeżenia", "Warnings"), tr("Błędy", "Errors"), tr("Wynik", "Result")],
      reports.map(row => el("tr", { cls: row === report ? "selected" : "" },
        cell(button(date(row.started, true), () => { activeReport = row.id; render(); }, { cls: "text" })),
        cell(word(row.mode) + (row.kind === "import" ? " · " + tr("Import", "Import") : "")),
        cell(Math.max(0, Math.round((row.finished - row.started) / 1000)) + " s"), cell(row.checked, "num"),
        cell(row.imported, "num"), cell(row.skipped, "num"), cell(row.warnings, "num"), cell(row.failed, "num"), cell(badge(row.result))))),
    !eventTab && report && panel(tr("Szczegóły operacji", "Operation details") + " · " + date(report.started, true), "list",
      eventList(report.events), false)));
}
