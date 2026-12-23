const main = document.getElementById("main");
const nav = document.getElementById("nav");
const bar = document.getElementById("bar");
const selected = new Set();
const filters = { q: "", status: "", issuer: "", source: "", group: "missing", page: 0, size: 25, sort: "name", desc: false };
let route = { view: "dashboard", section: "general" };
let activeCert = null;
let activeSource = null;
let activeCA = null;
let caQuery = "";
let expiryDays = null;
let renewalsOnly = false;
let activeReport = null;
let historyDays = 7;
let historyResult = "";
let historySource = "";
let historyQuery = "";
let eventTab = false;
let toastTimer;
let draft;
let diagnosticResult = null;
let diagnosticLoading = false;
let configPreview = null;
let requestId = 0;
const exportKeys = new Set(SyncCore.LOCKABLE);

function toast(text, persistent = false) {
  const box = document.getElementById("toast");
  clearTimeout(toastTimer);
  box.textContent = text;
  box.hidden = false;
  if (!persistent) toastTimer = setTimeout(() => { box.hidden = true; }, 4800);
}

async function safe(operation) {
  try { return await operation(); }
  catch (error) {
    toast(word(error.message), true);
    return undefined;
  }
}

async function copy(value) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
  } else {
    const box = el("textarea", { readonly: true }, value);
    (dialog.open ? dialog : document.body).append(box);
    box.select();
    const copied = document.execCommand("copy");
    box.remove();
    if (!copied) throw new Error(tr("Nie udało się skopiować tekstu.", "Could not copy text."));
  }
  toast(tr("Skopiowano do schowka", "Copied to clipboard"));
}

function download(name, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = el("a", { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function exportReport(format) {
  const historyViewOpen = route.view === "history";
  const rows = route.view==="expiry"?expiryVisible:historyViewOpen ? state.history : (route.view === "certificates" || route.view === "comparison" ? filteredCerts() : state.rows);
  const scope = route.view==="expiry"?"expiry":historyViewOpen ? "history" : "certificates";
  if (format === "json") {
    download("smime-" + scope + ".json", JSON.stringify({ generatedAt: new Date().toISOString(), rows }, null, 2), "application/json");
  } else {
    const lines = historyViewOpen ? [
      ["started", "finished", "mode", "kind", "checked", "imported", "skipped", "warnings", "failed", "result"],
      ...rows.map(row => [new Date(row.started).toISOString(), new Date(row.finished).toISOString(), row.mode, row.kind,
        row.checked, row.imported, row.skipped, row.warnings, row.failed, row.result])
    ] : [
      ["owner", "email", "issuer", "valid_from", "valid_until", "source", "format", "sha256", "in_nss", "status", "verification"],
      ...rows.map(row => [row.name || row.file, row.emails?.join("; "), row.issuerName,
        row.notBefore ? new Date(row.notBefore).toISOString() : "", row.notAfter ? new Date(row.notAfter).toISOString() : "",
        row.sourceName, row.format, row.fingerprint, Boolean(row.present), row.statuses.join("; "), row.verification?.state])
    ];
    download("smime-" + scope + ".csv", SyncCore.csv(lines), "text/csv;charset=utf-8");
  }
}

function reportMenu() {
  const summary=JSON.stringify(SyncCore.supportReport(state),null,2);
  const csv=button("CSV",()=>{exportReport("csv");dialog.close();},{disabled:true});
  const json=button("JSON",()=>{exportReport("json");dialog.close();},{disabled:true});
  modal(tr("Eksportuj raport","Export report"),[
    el("strong",{},tr("Raport dla wsparcia","Support report")),
    tr("Zawiera zbiorcze liczby i kody błędów. Pomija nazwy, adresy, ścieżki i odciski.","Includes totals and error codes. Omits names, addresses, paths and fingerprints."),
    el("details",{},el("summary",{},tr("Podgląd JSON","Preview JSON")),el("pre",{},summary)),
    ownLine(button(tr("Pobierz raport dla wsparcia","Download support report"),()=>{download("smime-support.json",summary,"application/json");dialog.close();},{cls:"primary",glyph:"download"}),
      button(tr("Kopiuj","Copy"),()=>safe(()=>copy(summary)))),
    panel(tr("Pełny eksport lokalny","Full local export"),"lock",ownStack(
      banner(tr("Może zawierać dane osobowe, adresy e-mail, ścieżki i odciski certyfikatów.","May contain personal data, email addresses, paths and certificate fingerprints."),"warn","warning"),
      checkbox(tr("Chcę wyeksportować szczegółowe dane","Export detailed data"),false,on=>{csv.disabled=json.disabled=!on;}),
      ownLine(csv,json)))
  ],[closeButton()]);
}

function modeSelector(current, onChange, locked = false) {
  const descriptions = {
    audit: tr("Porównuje certyfikaty bez zapisu w NSS.", "Compares certificates without writing into NSS."),
    manual: tr("Import wymaga zatwierdzenia po podglądzie.", "Import requires approval after preview."),
    auto: tr("Importuje brakujące, zweryfikowane certyfikaty odbiorców.", "Imports missing, verified recipient certificates.")
  };
  return el("fieldset", { cls: "form" }, el("legend", {}, tr("Tryb pracy", "Operating mode")),
    SyncCore.MODES.map(key => el("label", { cls: "check" },
      el("input", { type: "radio", name: "operating-mode", value: key, checked: current === key, disabled: locked,
        onchange: () => onChange(key) }),
      el("span", {}, word(key), el("div", { cls: "muted" }, descriptions[key])))));
}

function adminView(){
  const errors=state.policyErrors||[];
  const hints={json:tr("Wymagany poprawny obiekt JSON.","A valid JSON object is required."),
    unknown:tr("Nieznane pole","Unknown field"),dav:tr("Skonfiguruj konto WebDAV lokalnie.","Set up WebDAV credentials locally.")};
  const ranges={interval:"5–1440 min",mode:"audit / manual / auto",expires:"1–180",theme:"light / dark / system",scale:"85–150",language:Object.keys(SyncCore.LANGUAGES).join(" / "),pins:"SHA-256"};
  const label=v=>typeof v==="boolean"?enabledLabel(v):String(v);
  return [
    ownLine(el("code",{},"extensions.smimecertsync.policy"),button(tr("Odczytaj ponownie","Reload policy"),()=>safe(async()=>{
      state=await action("refreshPolicy");draft=null;render();
    }),{glyph:"sync",disabled:!!state.progress})),
    errors.length?banner(tr("Tryb ochronny. Wstrzymano import odbiorców, automatyczne skany i zmiany CA. Popraw politykę i odczytaj ją ponownie.",
      "Protection mode. Recipient imports, scheduled scans and CA changes are paused. Correct and reload the policy."),"bad","warning"):
      banner(state.locked.length||state.caPolicy?tr("Polityka zastosowana.","Policy applied."):tr("Brak wymuszonych ustawień.","No enforced settings."),"","lock"),
    errors.length>0&&table([tr("Pole","Field"),tr("Problem","Issue")],errors.map(e=>el("tr",{},cell(e.field,"code"),
      cell(hints[e.reason]||tr("Niewłaściwa wartość","Invalid value")+" · "+(ranges[e.field.split(".").pop()]||tr("Sprawdź format","Check format")))))),
    table([tr("Ustawienie","Setting"),tr("Obowiązująca wartość","Effective value"),tr("Edycja","Editing")],
      SyncCore.LOCKABLE.map(k=>el("tr",{},cell(k,"code"),cell(k==="sources"?state.settings.sources.length:label(state.settings[k])),
        cell(state.locked.includes(k)?tr("Zablokowane","Locked"):tr("Lokalnie","Local"))))),
    state.caPolicy&&banner("CA · "+tr("Liczba odcisków","Fingerprints")+" "+state.caPolicy.pins+" · Auto "+enabledLabel(state.caPolicy.auto)),
    state.schedules?.length>0&&table([word("source"),tr("Tryb","Mode"),tr("Start","Startup"),tr("Cykl","Schedule")],
      state.settings.sources.map(s=>{const r=scheduleFor(s);return el("tr",{},cell(s.name),cell(s.active?word(r.mode):word("disabled")),cell(enabledLabel(s.active&&r.startup)),cell(s.active?sourceTime(r):word("disabled")));})),
    banner(tr("Usunięcie polityki lub odcisku CA nie cofa zapisanego zaufania w profilu.","Removing a policy or CA fingerprint does not revoke trust stored in the profile."),"warn","warning")
  ];
}

function settingsContent() {
  const key = route.section;
  if (key === "config") return configurationView();
  if (key === "diagnostics") return diagnosticsView();
  draft ||= { ...state.settings };
  const s = draft;
  const disabled = name => state.locked.includes(name) || Boolean(state.progress);
  const userField = (title, name, control) => el("div", { cls: "field" }, field(title, control),
    state.locked.includes(name) && el("small", {}, icon("lock"), " ", tr("Ustawienie administratora", "Managed by administrator")));
  switch (key) {
    case "sync": return [modeSelector(s.mode, value => { s.mode = value; }, disabled("mode")),
      banner(tr("Porównanie korzysta z odcisków SHA-256 certyfikatów, a weryfikacja z lokalnej bazy NSS.",
        "Comparisons use certificate SHA-256 fingerprints and verification uses the local NSS database."))];
    case "schedule": return [
      checkbox(tr("Po uruchomieniu Thunderbirda", "At Thunderbird startup"), s.startup, value => { s.startup = value; }, disabled("startup")),
      checkbox(tr("Cyklicznie", "Periodically"), s.scheduled, value => { s.scheduled = value; }, disabled("scheduled")),
      userField(tr("Interwał w minutach", "Interval in minutes"), "interval",
        el("input", { type: "number", min: 5, max: 1440, value: s.interval, disabled: disabled("interval"),
          oninput: event => { s.interval = Number(event.target.value); } })),
      banner(tr("Następna synchronizacja", "Next synchronization") + " · " + date(state.next, true))];
    case "security": return el("ul", { cls: "list" },
      [tr("Sprawdzanie przeznaczenia do szyfrowania S/MIME i lokalnego łańcucha NSS.", "S/MIME encryption usage and local NSS chain verification."),
        tr("Synchronizacja nie pobiera online informacji o unieważnieniu.", "Synchronization does not fetch revocation data online."),
        tr("Synchronizacja katalogów obejmuje wyłącznie publiczne certyfikaty odbiorców.", "Folder sync imports public recipient certificates only."),
        tr("Istniejące certyfikaty, prywatne klucze i ustawienia zaufania pozostają w NSS.", "Existing certificates, private keys and trust settings are retained in NSS."),
        tr("Katalogi źródłowe są odczytywane bez zapisu.", "Source directories are read-only to the extension.")]
        .map(item => el("li", {}, icon("lock"), item)));
    case "notifications": return [
      checkbox(tr("Sprawdzaj certyfikaty S/MIME odbiorców podczas pisania wiadomości","Check recipients’ S/MIME certificates while composing"),
        s.composeChecks,value=>{s.composeChecks=value;},disabled("composeChecks")),
      el("small",{},tr("Dotyczy pól Do, DW i UDW. Dodatek nie włącza szyfrowania ani nie blokuje wysyłki.","Checks To, Cc and Bcc. Does not enable encryption or block sending.")),
      checkbox(tr("Powiadom po imporcie lub problemie podczas pracy w tle",
        "Notify after an import or a background synchronization issue"), s.notify, value => { s.notify = value; }, disabled("notify")),
      el("fieldset",{cls:"form"},el("legend",{},tr("Przypomnienia o ważności","Expiration reminders")),
        checkbox(tr("Certyfikaty osobiste w NSS","Personal certificates in NSS"),s.alertOwn,v=>{s.alertOwn=v;},disabled("alertOwn")),
        checkbox(tr("Certyfikaty odbiorców w NSS","Recipient certificates in NSS"),s.alertRecipients,v=>{s.alertRecipients=v;},disabled("alertRecipients")),
        el("small",{},tr("Sprawdzamy terminy przy uruchomieniu i co 24 godziny. Po osiągnięciu progu przypomnimy także 7 dni i 1 dzień przed terminem oraz po wygaśnięciu. Powiadomienie zawiera tylko liczby.",
        "Checked at startup and every 24 hours. Grouped reminders at your threshold, 7 days, 1 day and expiration. Earlier stages are skipped for shorter thresholds. No names or addresses."))),
      userField(tr("Oznacz wygasanie na tyle dni wcześniej", "Mark expiration this many days in advance"), "expires",
        el("input", { type: "number", min: 1, max: 180, value: s.expires, disabled: disabled("expires"),
          oninput: event => { s.expires = Number(event.target.value); } }))];
    case "appearance": return [
      userField(tr("Język", "Language"), "language", select(Object.entries(SyncCore.LANGUAGES), s.language, {
        disabled: disabled("language"), onchange: event => { s.language = event.target.value; }
      })),
      userField(tr("Skala interfejsu (%)", "Interface scale (%)"), "scale",
        el("input", { type: "number", min: 85, max: 150, value: s.scale, disabled: disabled("scale"),
          oninput: event => { s.scale = Number(event.target.value); } })),
      userField(tr("Motyw","Theme"),"theme",select([["light",tr("Jasny","Light")],["dark",tr("Ciemny","Dark")],["system",tr("Automatyczny","Automatic")]],s.theme,{
        id:"theme-choice",disabled:disabled("theme"),onchange:e=>{s.theme=e.target.value;applyAppearance(s);}
      })),banner(tr("Automatyczny dopasowuje kolory do schematu udostępnionego przez Thunderbirda. Zapisz zmiany, aby zastosować je we wszystkich oknach.",
        "Automatic uses the color scheme provided by Thunderbird. Save to apply changes in all windows."))];
    case "admin": return adminView();
    default: return [
      metadata([[tr("Tryb pracy", "Operating mode"), word(s.mode)], [word("sources"), s.sources.length],
        [tr("Interwał", "Interval"), s.interval + " min"], [tr("Wersja", "Version"), state.version]]),
      el("div", { cls: "inline" }, button(tr("Kreator konfiguracji", "Setup wizard"), wizard, { glyph: "settings" }),
        button(tr("Informacje o rozszerzeniu", "About the extension"), about, { glyph: "info" }))];
  }
}

function settingsView() {
  const current = settingsTabs.find(([key]) => key === route.section) || settingsTabs[0];
  return heading(word("settings"), el("div", { cls: "settings" },
    el("nav", { "aria-label": word("settings") }, settingsTabs.map(([key, pl, en]) =>
      el("a", { href: "#settings/" + key, "aria-current": route.section === key ? "page" : null }, tr(pl, en)))),
    panel(tr(current[1], current[2]), "settings", el("div", { cls: "stack" }, settingsContent()))));
}

function coffeeLink() {
  const label = tr("Postaw mi kawę", "Buy me a coffee");
  return el("a", {
    cls: "coffee", href: "https://buycoffee.to/lipskus", target: "_blank",
    rel: "noopener noreferrer", title: label, "aria-label": label
  }, icon("coffee"), el("span", {cls:"nav-label"}, label));
}

async function about() {
  await safe(async () => {
    const environment = await action("environment");
    const rows = [
      [tr("Wersja", "Version"), state.version], [tr("Profil uruchomiony w", "Profile running in"), environment.app + " " + environment.version],
      [tr("System", "Platform"), environment.os], [tr("Integracja", "Integration"), "MailExtension + Experiment API"],
      [tr("Magazyn certyfikatów", "Certificate store"), "Mozilla NSS"], [tr("Formaty", "Formats"), ".cer (DER / PEM)"],
      [tr("Telemetria", "Telemetry"), tr("Brak", "None")]
    ];
    modal(tr("Informacje o rozszerzeniu", "About the extension"),
      [el("div", { cls: "inline" }, el("img", {src:"icon.png", width:40, height:40, alt:""}), el("h2", {}, "MimeDeck")), metadata(rows),
        el("section", {cls:"author-panel", "aria-labelledby":"author-heading"},
          el("div", {cls:"author-details"},
            el("h3", {id:"author-heading"}, tr("O autorze", "About the author")),
            el("a", {href:"https://github.com/Lipskus", target:"_blank", rel:"noopener noreferrer"}, "@Lipskus"),
            el("a", {href:"https://github.com/Lipskus/MimeDeck", target:"_blank", rel:"noopener noreferrer"}, "GitHub · MPL 2.0")),
          coffeeLink())],
      [button(tr("Kopiuj informacje", "Copy information"), () => safe(() => copy(rows.map(row => row.join(": ")).join("\n")))), closeButton()]);
  });
}

function exportConfig() {
  const settings = Object.fromEntries([...exportKeys].map(key => [key, state.settings[key]]));
  if(settings.sources)settings.sources=settings.sources.map(({davRef,...s})=>s);
  download("smime-config.json", JSON.stringify({ version: 1, settings }, null, 2), "application/json");
}

function configurationView() {
  const keyLabels = {
    mode: tr("Tryb pracy", "Operating mode"), sources: word("sources"), schedule: tr("Harmonogram", "Schedule"),
    interval: tr("Interwał", "Interval"), language: tr("Język", "Language"), theme:tr("Motyw","Theme"), scale: tr("Skala", "Scale"),
    startup: tr("Synchronizacja przy starcie", "Sync at startup"), scheduled: tr("Synchronizacja cykliczna", "Periodic synchronization"),
    alertOwn:tr("Przypomnienia osobiste","Personal reminders"),alertRecipients:tr("Przypomnienia odbiorców","Recipient reminders"),
    composeChecks:tr("Kontrola odbiorców","Recipient checks"),notify: tr("Powiadomienia", "Notifications"), expires: tr("Próg wygasania", "Expiration threshold")
  };
  const value = (key, val) => {
    if (key === "mode") return word(val);
    if (key === "sources") return val?.length?el("div",{cls:"stack"},val.map(source=>el("div",{},
      el("strong",{},source.name),el("div",{cls:"code"},source.path),
      [word(source.mode),source.interval?source.interval+" min":word("inherit"),source.domains.join(", ")||word("all")].join(" · ")))):"—";
    if (typeof val === "boolean") return val ? tr("Tak", "Yes") : tr("Nie", "No");
    return val;
  };
  const upload = el("input", { type: "file", accept: ".json,application/json",
    "aria-label": tr("Plik konfiguracji JSON", "JSON configuration file"), onchange: event => safe(async () => {
      const file = event.target.files[0];
      if (!file) return;
      if (file.size > 256 * 1024) throw new Error("FILE_LIMIT");
      const data = JSON.parse(await file.text());
      if (data.version !== 1 || !data.settings || Array.isArray(data.settings) || typeof data.settings !== "object") {
        throw new Error(tr("Nieprawidłowy plik konfiguracji.", "Invalid configuration file."));
      }
      const accepted = Object.keys(data.settings).filter(key => SyncCore.LOCKABLE.includes(key));
      const normalized = SyncCore.normalize({ ...state.settings, ...Object.fromEntries(accepted.map(key => [key, data.settings[key]])) });
      configPreview = { name: file.name, entries: accepted.map(key => ({ key, val: normalized[key], current: state.settings[key] })) };
      render();
    }) });
  return [
    el("div", { cls: "columns equal" },
      panel(tr("Eksport", "Export"), "download", el("div", { cls: "form" },
        SyncCore.LOCKABLE.map(key => checkbox(keyLabels[key], exportKeys.has(key), checked => {
          checked ? exportKeys.add(key) : exportKeys.delete(key);
        })), button(tr("Eksportuj JSON", "Export JSON"), exportConfig, { glyph: "download" }))),
      panel(tr("Import", "Import"), "upload", el("div", { cls: "form" }, upload,
        configPreview && badge("success", configPreview.name)))),
    configPreview && table([tr("Ustawienie", "Setting"), tr("Obecna wartość", "Current value"), tr("Z pliku", "From file"), tr("Decyzja", "Decision")],
      configPreview.entries.map(({ key, val, current }) => el("tr", {}, cell(keyLabels[key]),
        cell(value(key, current)), cell(value(key, val)), cell(state.locked.includes(key)
          ? el("span", { cls: "inline" }, icon("lock"), tr("Zablokowane przez administratora", "Managed by administrator"))
          : badge("success", tr("Zastosuj", "Apply")))))),
    configPreview && el("div", { cls: "actions" },
      button(word("CANCEL"), () => { configPreview = null; render(); }),
      button(tr("Zastosuj zmiany", "Apply changes"), () => safe(async () => {
        await save(Object.fromEntries(configPreview.entries.map(({ key, val }) => [key, val])));
        configPreview = null; render();
      }), { cls: "primary", disabled: !configPreview.entries.some(row => !state.locked.includes(row.key)) || Boolean(state.progress) }))
  ];
}

function recipientTest() {
  const input = el("input", { type:"text", id:"recipient-address", required:true, maxlength:320,
    placeholder:"adres@example.com", autocomplete:"off", "aria-label":tr("Adres odbiorcy","Recipient address") });
  const result = el("div", { id:"recipient-result", role:"status" });
  const submit = el("button", {type:"submit", cls:"primary"}, tr("Sprawdź odbiorcę","Check recipient"));
  input.addEventListener("input", () => result.replaceChildren());
  return el("form", {onsubmit(event) {
    event.preventDefault();
    const email = input.value.trim();
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+$/u.test(email)) {
      result.textContent = tr("Wpisz jeden adres e-mail bez nazwy.","Enter one bare email address.");
      return;
    }
    input.readOnly = submit.disabled = true;
    result.textContent = tr("Sprawdzanie…","Checking…");
    safe(async () => {
      try {
        const {selected,matches} = await action("recipient",{email});
        const found = state.rows.filter(r => r.emails?.includes(email.toLowerCase()) && r.locations?.length &&
          !matches.some(c=>c.fingerprint===r.fingerprint));
        const issuerProblem = matches.some(c=>Number(c.error)===-8179)||found.some(c=>Number(c.verification?.error)===-8179);
        const confirmed = SyncCore.selectionState(null,{selected,matches})==="confirmed";
        const message = selected && !confirmed ? tr("Thunderbird wskazał certyfikat bez potwierdzonego zaufania.","Thunderbird returned a certificate without confirmed trust.") : selected ? tr("Thunderbird wybrał certyfikat odbiorcy.","Thunderbird selected a recipient certificate.")
          : matches.length ? tr("Adres jest w bazie, ale Thunderbird nie wybrał certyfikatu.","Address found, but Thunderbird did not select a certificate.")
          : tr("Brak certyfikatu dla tego adresu w bazie Thunderbirda. Sprawdź adres i aliasy.","No certificate for this address in Thunderbird. Check the address and aliases.");
        result.replaceChildren(el("p",{},badge(confirmed?"available":"unavailable",message)),
          el("p",{},tr("W bazie NSS","NSS matches")+" · "+matches.length+"   |   "+tr("Tylko w źródłach po ostatnim skanowaniu","Source only at last scan")+" · "+found.length));
        if (issuerProblem) result.append(issuerNotice());
        if (selected) result.append(el("p",{style:"overflow-wrap:anywhere"},"SHA-256 · "+selected));
        for (const row of matches) result.append(el("p",{},row.fingerprint.slice(0,17)+"… · "+date(row.expires)+" · "+word(row.status)+(row.error?" · NSS "+row.error:"")));
        for (const row of found) result.append(el("p",{},row.fingerprint.slice(0,17)+"… · "+tr("Źródło","Source")+" · "+word(row.verification?.state||"unverified")+(row.verification?.error?" · "+word(row.verification.error):"")));
        const actions=el("div",{cls:"inline"});
        if(found.length)actions.append(button(tr("Porównaj certyfikaty","Compare certificates"),()=>{
          window.history.pushState(null,"","#comparison/all");
          readRoute();
          filters.q=email;render();
        }));
        if(issuerProblem||matches.some(c=>c.status==="untrusted")||found.some(c=>c.verification?.state==="untrusted"))
          actions.append(button(tr("Sprawdź urzędy CA","Check authorities"),()=>navigate("authorities")));
        if(!selected&&!found.length)actions.append(button(tr("Sprawdź źródła","Check sources"),()=>navigate("sources")));
        result.append(actions);
      } catch (e) {
        result.textContent = tr("Nie udało się wykonać testu. ","Test failed. ")+e.message;
      } finally { input.readOnly = submit.disabled = false; }
    });
  }},el("h3",{},tr("Szyfrowanie S/MIME","S/MIME encryption")),
    el("div",{cls:"inline"},input,submit),result);
}

function diagnosticsView() {
  const result = diagnosticResult;
  const failure = state.history.flatMap(item => [...item.events].reverse()).find(entry => entry.code === "importError");
  return [
    recipientTest(),
    el("div", { cls: "inline" },
      button(tr("Uruchom testy", "Run checks"), () => safe(async () => {
        diagnosticLoading = true; render();
        try { diagnosticResult = await action("diagnostics"); }
        finally { diagnosticLoading = false; render(); }
      }), { cls: "primary", glyph: "sync", disabled: diagnosticLoading }),
      button(tr("Kopiuj raport dla wsparcia", "Copy support report"), () => safe(() => copy(JSON.stringify(SyncCore.supportReport(state,result), null, 2))), { disabled: !result })),
    result&&el("details",{},el("summary",{},tr("Podgląd raportu dla wsparcia","Preview support report")),el("pre",{},JSON.stringify(SyncCore.supportReport(state,result),null,2))),
    diagnosticLoading && el("progress", { "aria-label": tr("Trwają testy", "Checks are running") }),
    result && table([tr("Test", "Check"), tr("Wynik", "Result"), tr("Czas", "Duration"), tr("Szczegóły", "Details")],
      [
        el("tr", {}, cell(tr("Baza NSS", "NSS database")), cell(badge(result.nss.available ? "available" : "unavailable")),
          cell(result.nss.elapsed + " ms"), cell(result.nss.available ? count(result.nss.count) : word(result.nss.code))),
        ...result.checks.map(check => el("tr", {}, cell(check.source.name), cell(check.code ? badge("unavailable", word(check.code)) : badge("available")),
          cell(check.elapsed + " ms"), cell(el("span", { cls: "code" }, check.source.path))))
      ]),
    failure && banner(tr("Ostatni błąd importu", "Latest import error") + " · " + eventText(failure), "bad", "x")
  ];
}

async function save(change, mark = false,dav) {
  state = await action("settings", { change, onboarded: mark,dav });
  draft = null;
  render();
  if(state.cleanupFailed)toast(tr("Zapisano zmiany. Usuń poprzedni wpis smime-dav z menedżera haseł.","Changes saved. Remove the old smime-dav entry from the password manager."),true);
  else toast(tr("Zapisano ustawienia", "Settings saved"));
}

function runWithProgress(smimeAction, args = {}) {
  safe(async () => {
    showProgress();
    try {
      const result = await action(smimeAction, args);
      await refresh();
      if (dialogKind === "progress") reportDialog(result);
      else toast(result.kind === "import" ? tr("Zakończono import", "Import completed") : tr("Zakończono synchronizację", "Sync completed"));
    } catch (error) {
      if (dialogKind === "progress") dialog.close();
      throw error;
    }
  });
}

function toolbar() {
  const busy = Boolean(state.progress);
  const sync = button(word("SYNC"), () => runWithProgress("sync"), { cls: "primary", glyph: "sync", disabled: busy });
  const report = button(tr("Eksportuj raport", "Export report"), reportMenu, { glyph: "download" });
  switch (route.view) {
    case "personal": case "accounts": case "tests": return [sync,button(word("MISSING"),()=>navigate("comparison","missing"),{glyph:"list"})];
    case "dashboard": return [sync, button(word("MISSING"), () => navigate("comparison", "missing"), { glyph: "list" })];
    case "certificates": return [button(tr("Importuj plik", "Import file"), fileImport, {
      cls: "primary", glyph: "upload", disabled: busy || state.settings.mode === "audit"
    }), report];
    case "comparison": return [sync, report];
    case "sources": return [button(tr("Dodaj źródło", "Add source"), () => sourceDialog(), {
      cls: "primary", glyph: "add", disabled: busy || state.locked.includes("sources")
    }), sync];
    case "expiry": report.disabled=!expiryData||expiryError||!expiryData.rows.length;return [sync, report];
    case "authorities": return [sync, report];
    case "history": return [report];
    default: return ["diagnostics", "config", "admin", "security", "general"].includes(route.section) ? [] : [
      button(tr("Zapisz zmiany", "Save changes"), () => safe(() => save(draft)), { cls: "primary", glyph: "check", disabled: busy }),
      button(tr("Anuluj zmiany", "Discard changes"), () => { draft = null; render(); })
    ];
  }
}

function navigate(view, option) {
  const hash = "#" + view + (option ? "/" + option : "");
  if (location.hash === hash) readRoute();
  else location.hash = hash;
}

function readRoute() {
  caView=null;
  resetPersonal();
  const [view, sub] = location.hash.slice(1).split("/");
  resetExpiry();
  expiryKind="";renewalsOnly=false;expiryDays=sub==="alerts"?"alerts":null;
  route = {
    view: navigation.some(([id]) => id === view) ? view : "dashboard",
    section: settingsTabs.some(([id]) => id === sub) ? sub : "general"
  };
  draft = null;
  diagnosticResult=null;
  selected.clear();
  activeCert = null;
  filters.page = 0;
  filters.source = "";
  filters.issuer = "";
  filters.status = "";
  filters.q = "";
  if (route.view === "comparison") filters.group = ["matched", "missing", "newer", "local", "duplicate", "invalid", "expiring", "expired", "source", "present", "all"].includes(sub) ? sub : "missing";
  if (state) render();
}

function renderSearch(id = "cert-search") {
  const previous = document.getElementById(id);
  const start = previous?.selectionStart;
  const end = previous?.selectionEnd;
  render();
  const next = document.getElementById(id);
  next?.focus();
  if (next && typeof start === "number") next.setSelectionRange(start, end);
}

function render() {
  applyAppearance(route.view==="settings"&&route.section==="appearance"&&draft?draft:state.settings);
  bar.replaceChildren(
    el("div", { cls: "brand" }, el("img", { src: "icon.png", alt: "" }), "MimeDeck"),
    el("div", { cls: "toolbar" }, toolbar()),
    el("div", { cls: "top-right" }, state.progress
      ? button(tr("W toku", "In progress"), showProgress, { glyph: "sync" })
      : button(tr("Informacje", "About"), about, { glyph: "info" })));
  nav.setAttribute("aria-label", tr("Nawigacja", "Navigation"));
  nav.replaceChildren(...navigation.map(([view, glyph]) => el("a", {
    href: "#" + view, title: word(view), "aria-label": word(view), "aria-current": route.view === view ? "page" : null
  }, icon(glyph), el("span", { cls: "nav-label" }, word(view)))));
  nav.append(el("div", {cls:"support-link"}, coffeeLink()));
  const views = { personal:personalView, accounts:personalView, tests:personalView, dashboard, certificates: () => certificates(), comparison: () => certificates(true), sources: sourceView,
    authorities, expiry, history: historyView, settings: settingsView };
  main.replaceChildren(...views[route.view]().flat());
  if(state.policyErrors?.length&&!(route.view==="settings"&&route.section==="admin"))
    main.prepend(banner([word("INVALID_POLICY"),button(tr("Pokaż błędy polityki","Show policy errors"),()=>navigate("settings","admin"),{cls:"small"})],"bad","warning"));
}

async function refresh() {
  const version = ++requestId;
  const current = await action("status");
  if (requestId !== version) return;
  state = current;
  if(route.view==="expiry")resetExpiry();
  render();
}

function showRequestedRecipient(){
  if(!state)return;
  const key=location.hash.match(/^#settings\/diagnostics\/([0-9a-f-]{36})$/i)?.[1];
  if(key){
    window.history.replaceState(null,"","#settings/diagnostics");
    safe(async()=>{
      const address=await action("consumeRecipient",{key});
      const input=document.getElementById("recipient-address");
      if(input&&address){input.value=address;input.form.requestSubmit();}
    });
  }
}
window.addEventListener("hashchange",()=>{readRoute();showRequestedRecipient();});
browser.runtime.onMessage.addListener(message => {
  if (message.smimeEvent === "progress" && state) {
    const wasRunning = Boolean(state.progress);
    state.progress = message.value;
    updateProgress(message.value);
    if (wasRunning !== Boolean(state.progress) || route.view === "dashboard") render();
  } else if (message.smimeEvent === "changed") safe(refresh);
  else if (message.smimeEvent === "failed") toast(word(message.value), true);
});
readRoute();
refresh().then(() => {
  showRequestedRecipient();
  if (!state.onboarded && !state.locked.includes("sources") && !state.policyErrors?.length && route.view === "dashboard" && !state.settings.sources.length) wizard();
}).catch(error => {
  main.replaceChildren(el("h1", {}, "MimeDeck"), banner(word(error.message), "bad", "x"));
});
