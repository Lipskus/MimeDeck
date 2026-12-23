const dialog = document.getElementById("dialog");
let dialogKind = "";
dialog.addEventListener("close", () => { if (!dialog.open) dialogKind = ""; });

function modal(title, content, footer = [], kind = "generic") {
  dialogKind = kind;
  dialog.setAttribute("aria-labelledby", "dialog-title");
  dialog.replaceChildren(el("header", { cls: "dialog-head" }, el("strong", { id: "dialog-title" }, title),
    button("", () => dialog.close(), { glyph: "close", cls: "text small", "aria-label": word("CLOSE") })),
  el("div", { cls: "dialog-body stack" }, content),
  el("footer", { cls: "dialog-foot" }, footer));
  if (!dialog.open) dialog.showModal();
}

function closeButton(label = word("CLOSE")) { return button(label, () => dialog.close()); }

function progressText(value) {
  return {
    nss: tr("Odczyt bazy NSS", "Reading NSS database"),
    scan: tr("Skanowanie źródeł", "Scanning sources"),
    import: tr("Import do NSS", "Importing into NSS")
  }[value.phase] || tr("Rozpoczynanie", "Starting");
}

function updateProgress(value) {
  if (dialogKind !== "progress" || !dialog.open) return;
  const target = document.getElementById("progress-content");
  const stop = document.getElementById("progress-cancel");
  if (stop && value === null) stop.disabled = true;
  if (!target || !value) return;
  target.replaceChildren(
    el("div", { cls: "banner" }, icon(runIcons[value.phase] || "sync"), progressText(value),
      value.name && el("strong", {}, value.name)),
    el("progress", { "aria-label": progressText(value), ...(value.total ? { max: value.total, value: value.current } : {}) }),
    value.total > 0 && el("span", { cls: "muted" }, value.current + " / " + value.total),
    el("p", { cls: "muted" }, tr("Rozpoczęto", "Started") + " " + time(value.started)));
}

function showProgress() {
  const box = el("div", { id: "progress-content", cls: "stack", role: "status" },
    el("progress", { "aria-label": tr("Trwa operacja", "Operation in progress") }));
  modal(tr("Operacja w toku", "Operation in progress"), box, [
    closeButton(tr("Działaj w tle", "Run in background")),
    button(tr("Anuluj operację", "Cancel operation"), event => safe(async () => {
      event.target.closest("button").disabled = true;
      await action("cancel");
    }), { cls: "danger", id: "progress-cancel" })
  ], "progress");
  updateProgress(state?.progress);
}

function issuerNotice(){
  return banner(tr("NSS -8179 · Nieznany wystawca. Import tego certyfikatu jest wstrzymany. Sprawdź łańcuch CA z administratorem, a następnie ponów skanowanie.",
    "NSS -8179 · Unknown issuer. Import of this certificate is blocked. Check the CA chain with your administrator, then rescan."),"warn","warning");
}

// Live, temporary lookup results. Do not copy recipient addresses into history.
function importChecks(report){
  if(!report.imported)return null;
  const added=new Set(report.events.filter(e=>e.code==="imported").map(e=>e.fingerprint));
  const entries=state.rows.filter(r=>added.has(r.fingerprint)&&r.present)
    .flatMap(r=>(r.emails||[]).map(email=>({email,expected:r.fingerprint})));
  const section=el("section",{cls:"stack"},el("strong",{},tr("Wybór certyfikatu po imporcie","Certificate selection after import")),
    el("small",{},tr("Wynik wyszukania w Thunderbirdzie nie potwierdza włączenia szyfrowania.","Thunderbird lookup does not confirm encryption is enabled.")));
  if(!entries.length){
    section.append(banner(tr("Brak danych do sprawdzenia. Użyj diagnostyki adresu.","No lookup data. Use recipient diagnostics."),"warn"));
    return section;
  }
  const body=el("div",{cls:"stack","aria-live":"polite"});
  const pageSize=4;
  function show(start){
    const cards=entries.slice(start,start+pageSize).map(({email,expected})=>{
      const output=el("div",{cls:"stack"});
      const run=button(tr("Sprawdź ponownie","Recheck"),check,{cls:"small"});
      async function check(){
        run.disabled=true;
        output.textContent=tr("Sprawdzanie…","Checking…");
        try{
          const answer=await action("recipient",{email});
          const kind=SyncCore.selectionState(expected,answer);
          const labels={
            confirmed:tr("Wybrano zaimportowany certyfikat","Imported certificate selected"),
            different:tr("Wybrano inny certyfikat","Different certificate selected"),
            none:tr("Zapisano w NSS · brak wyboru","Saved in NSS · no selection"),
            uncertain:tr("Wybrany · zaufanie niepotwierdzone","Selected · trust not confirmed")
          };
          output.replaceChildren(badge(kind==="confirmed"?"success":"warning",labels[kind]),
            el("div",{cls:"code"},tr("Import","Imported")+" · "+expected));
          if(kind==="different")output.append(el("div",{cls:"code"},tr("Wybór","Selected")+" · "+answer.selected));
          if(kind==="none")output.append(tr("Sprawdź alias, ważność, zastosowanie i łańcuch CA.","Check alias, validity, usage and CA chain."));
        }catch{
          output.textContent=tr("Nie udało się potwierdzić wyboru. Ponów sprawdzenie.","Could not confirm selection. Retry the lookup.");
        }finally{run.disabled=false;}
      }
      check();
      return el("div",{cls:"stack",style:"overflow-wrap:anywhere"},el("div",{cls:"inline"},el("strong",{},email),run),output);
    });
    const end=start+cards.length;
    body.replaceChildren(el("div",{cls:"inline"},
      button(tr("Wstecz","Previous"),()=>show(start-pageSize),{disabled:start===0,cls:"small"}),
      (start+1)+"–"+end+" / "+entries.length,
      button(tr("Sprawdź kolejne","Check next"),()=>show(end),{disabled:end===entries.length,cls:"small"})),...cards);
  }
  section.append(body);
  show(0);
  return section;
}

function reportDialog(report) {
  modal(report.kind === "sync" ? tr("Podsumowanie synchronizacji", "Synchronization summary") :
    tr("Podsumowanie importu", "Import summary"), [
    banner([badge(report.result), date(report.finished, true), word(report.mode)], report.result === "error" ? "bad" : "", "clock"),
    table([tr("Sprawdzone", "Checked"), tr("Zaimportowane", "Imported"), tr("Pominięte", "Skipped"),
      tr("Ostrzeżenia", "Warnings"), tr("Błędy", "Errors")],
    [el("tr", {}, ...[report.checked, report.imported, report.skipped, report.warnings, report.failed].map(value => cell(count(value))))]),
    importChecks(report),
    report.sourceResults.length > 0 && table([word("source"),tr("Tryb","Mode"),word("certState"),word("certificates"),word("FILTERED"),"Import"],
      report.sourceResults.map(source => el("tr", {}, cell(source.name),cell(word(source.mode||report.mode)), cell(badge(source.state)), cell(count(source.count)),cell(count(source.filtered)),cell(count(source.imported))))),
    report.events.some(entry => ["error", "warning"].includes(entry.level)) &&
      panel(tr("Ostrzeżenia i błędy", "Warnings and errors"), "warning",
        eventList(report.events.filter(entry => ["error", "warning"].includes(entry.level)).slice(0, 60)), false)
  ], [closeButton(), button(tr("Otwórz historię", "Open history"), () => {
    dialog.close(); activeReport = report.id; navigate("history");
  }, { cls: "primary" })], "result");
}

function certDialog(row) {
  const x = row.x509 || {};
  const code = row.verification?.error;
  modal(tr("Szczegóły certyfikatu", "Certificate details"), [
    el("div", { cls: "banner" }, icon("cert"), el("strong", {}, row.name),
      badge(row.present ? "success" : "missing", row.present ? tr("Obecny w NSS", "Present in NSS") : tr("Brak w NSS", "Absent from NSS")),
      badge(row.verification?.state || "unverified"), row.age && badge(row.age)),
    el("div", { cls: "columns equal" },
      metadata([[tr("Podmiot", "Subject"), row.subject], [tr("Adresy w certyfikacie", "Certificate addresses"), row.emails?.join(", ")],
        [word("issuer"), row.issuer], [tr("Numer seryjny", "Serial number"), row.serial],
        [tr("Wersja", "Version"), "X.509 v" + (x.version || "—")], [word("format"), row.format]]),
      metadata([[word("from"), date(row.notBefore)], [word("to"), date(row.notAfter)],
        [tr("Klucz publiczny", "Public key"), x.publicKey], [tr("Podpis", "Signature"), x.signature],
        ["Key Usage", x.keyUsage?.join(", ") || "—"], ["Extended Key Usage", x.eku?.join(", ") || "—"]])),
    metadata([[tr("Odcisk SHA-256", "SHA-256 fingerprint"), el("span", { cls: "code" }, row.fingerprint)],
      [word("source"), row.locations?.map(location => location.sourceName + " / " + location.relative).join(" · ") || word("local")],
      [tr("Wynik NSS", "NSS result"), code ? word(code) : word(row.verification?.state)]]),
    Boolean(row.verification?.chain?.length) && panel(tr("Zweryfikowany łańcuch", "Verified chain"), "bank",
      el("ol", { cls: "list" }, row.verification.chain.map(node => el("li", {}, icon("cert"), node.name))))
  ], [button(tr("Kopiuj odcisk", "Copy fingerprint"), () => safe(() => copy(row.fingerprint))), closeButton()]);
}

function compareDialog(row) {
  const old = row.previous;
  if (!old) return;
  const keys = [
    [tr("Adresy", "Addresses"), cert => cert.emails?.join(", ")], [word("issuer"), cert => cert.issuerName],
    [word("from"), cert => date(cert.notBefore)], [word("to"), cert => date(cert.notAfter)],
    [tr("Numer seryjny", "Serial number"), cert => cert.serial], ["SHA-256", cert => el("span", { cls: "code" }, cert.fingerprint)],
    [word("verified"), cert => badge(cert.verification?.state || "unverified")]
  ];
  modal(tr("Porównanie wersji certyfikatu", "Compare certificate versions"), [
    el("div", { cls: "banner" }, icon("cert"), el("strong", {}, row.name), row.emails?.join(", ")),
    table([tr("Właściwość", "Property"), tr("W Thunderbirdzie", "In Thunderbird"), tr("W katalogu", "In source")],
      keys.map(([label, extract]) => el("tr", {}, cell(el("strong", {}, label)), cell(extract(old)), cell(extract(row))))),
    banner(tr("Import doda nowy certyfikat, zachowując istniejący wpis w NSS.", "Import adds the new certificate and preserves the existing NSS entry."))
  ], [closeButton(), button(tr("Przejdź do podglądu importu", "Open import preview"), () => previewIds([row.id]), {
    cls: "primary", disabled: !row.eligible || state.settings.mode === "audit" || Boolean(state.progress)
  })]);
}

function previewDialog(preview) {
  const eligible = preview.entries.filter(row => row.eligible).length;
  modal(tr("Podgląd przed importem", "Import preview"), [
    el("div", { cls: "banner" }, badge("success", eligible + " " + tr("gotowe do importu", "ready to import")),
      badge("warning", (preview.entries.length - eligible) + " " + tr("pominięte", "skipped"))),
    preview.entries.some(r=>Number(r.verification?.error)===-8179) && issuerNotice(),
    table([tr("Certyfikat lub plik", "Certificate or file"), word("format"), word("verified"), tr("Decyzja", "Decision")],
      preview.entries.map(row => el("tr", {}, cell(row.name || row.file), cell(row.format),
        cell(badge(row.problem || row.verification?.state || "unverified")),
        cell(row.eligible ? badge("success", tr("Importuj", "Import")) :
          row.present ? badge("matched", tr("Już w NSS", "Already in NSS")) :
            badge(row.duplicate ? "duplicate" : "warning", row.duplicate ? word("duplicate") : tr("Pomiń", "Skip")))))),
    banner(tr("Import obejmuje wyłącznie publiczne certyfikaty odbiorców S/MIME.",
      "Only public S/MIME recipient certificates can be imported."))
  ], [closeButton(word("CANCEL")), button(tr("Importuj", "Import") + " (" + eligible + ")", () =>
    runWithProgress("import", { ticket: preview.ticket }), { cls: "primary", glyph: "upload", disabled: !eligible })]);
}

function previewIds(ids) { safe(async () => previewDialog(await action("preview", { ids }))); }

async function readFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let raw = "";
  for (let at = 0; at < bytes.length; at += 8192) raw += String.fromCharCode(...bytes.slice(at, at + 8192));
  return { name: file.name, base64: btoa(raw) };
}

function fileImport() {
  const input = el("input", { type: "file", multiple: true, accept: ".cer",
    "aria-label": tr("Pliki certyfikatów", "Certificate files") });
  modal(tr("Import plików", "Import files"), [
    el("p", {}, tr("Wybierz publiczne certyfikaty .cer w formacie DER lub PEM.", "Choose public .cer certificates in DER or PEM format.")), input
  ], [closeButton(word("CANCEL")), button(tr("Sprawdź pliki", "Check files"), event => safe(async () => {
    const files = Array.from(input.files);
    if (!files.length) throw new Error(tr("Wybierz co najmniej jeden plik.", "Choose at least one file."));
    if (files.some(f=>!/\.cer$/i.test(f.name))) throw new Error(tr("Tutaj wybierz .cer. Pliki P12/PFX otwórz w Moje certyfikaty.","Choose .cer here. Use My certificates for P12/PFX."));
    if (files.length > 100 || files.some(file => file.size > 256 * 1024)) throw new Error("FILE_LIMIT");
    event.target.closest("button").disabled = true;
    try { previewDialog(await action("preview", { files: await Promise.all(files.map(readFile)) })); }
    finally { event.target.closest("button").disabled = false; }
  }), { cls: "primary" })]);
}

function sourceEditor(source) {
  const name = el("input", { type: "text", required: true, maxlength: 100, value: source?.name || "" });
  const path = el("input", { type: "text", required: true, maxlength: 4096, value: source?.path || "",
    placeholder: String.raw`\\files.example.org\PKI\Certyfikaty` });
  const tree = el("div", { cls: "tree", "aria-label": tr("Drzewo katalogów", "Folder tree") });
  const feedback = el("div", { role: "status" });
  let selectedFolders = new Set(source?.folders || [""]);
  let excluded = new Set(source?.excluded || []);
  let recursive = source?.recursive || false;
  const treeData = new Map();
  const expanded = new Set([""]);
  let request = 0;

  const under = (folder, options) => [...options].some(item => item === "" || folder === item || folder.startsWith(item + "/"));
  const included = folder => !under(folder, excluded) &&
    (selectedFolders.has(folder) || (recursive && under(folder, selectedFolders)));
  function toggle(folder, active) {
    if (active) {
      selectedFolders.add(folder);
      excluded.delete(folder);
      for (const previous of [...excluded]) if (folder.startsWith(previous + "/")) excluded.delete(previous);
    } else {
      for (const old of [...selectedFolders]) if (old === folder || (folder && old.startsWith(folder + "/"))) selectedFolders.delete(old);
      if (folder && recursive && under(folder, selectedFolders)) excluded.add(folder);
    }
    drawTree();
  }

  async function load(relative) {
    const current = request;
    const value = path.value.trim();
    if (!value) {
      feedback.replaceChildren(badge("warning", word("INVALID_SOURCE")));
      return false;
    }
    feedback.replaceChildren(el("span", { cls: "muted" }, tr("Odczyt katalogu…", "Reading folder…")));
    const listing = await action("browse", { path: value, relative });
    if (request !== current || value !== path.value.trim()) return false;
    feedback.replaceChildren(listing.code ? badge("unavailable", word(listing.code)) : badge("available", tr("Odczyt katalogu działa", "Folder is readable")));
    if (listing.code) return false;
    treeData.set(relative, listing);
    drawTree();
    return true;
  }

  function renderBranch(relative, label) {
    const listing = treeData.get(relative);
    const open = expanded.has(relative);
    const control = el("input", { type: "checkbox", checked: included(relative),
      "aria-label": label, onchange: event => toggle(relative, event.target.checked) });
    const children = [...selectedFolders].some(folder => folder !== relative && (relative === "" || folder.startsWith(relative + "/")));
    const hasExclusions = [...excluded].some(folder => relative === "" || folder.startsWith(relative + "/"));
    if ((children && !control.checked) || (control.checked && hasExclusions)) control.indeterminate = true;
    return el("li", {}, el("div", { cls: "node" },
      button(open ? "▾" : "▸", () => safe(async () => {
        if (open) expanded.delete(relative);
        else { expanded.add(relative); if (!listing) await load(relative); }
        drawTree();
      }), { cls: "small text", disabled: !relative || (listing && !listing.dirs.length),
        "aria-label": (open ? tr("Zwiń ", "Collapse ") : tr("Rozwiń ", "Expand ")) + label, "aria-expanded": String(open) }),
      control, icon("folder"), label,
      listing && el("small", {}, " · " + listing.files + " .cer")),
      open && listing?.dirs.length > 0 && el("ul", {}, listing.dirs.map(row => renderBranch(row.relative, row.name))));
  }

  function drawTree() {
    tree.replaceChildren(el("ul", {}, renderBranch("", tr("Katalog główny", "Root folder"))));
  }

  function reset() {
    request++;
    treeData.clear();
    expanded.clear(); expanded.add("");
    selectedFolders = new Set([""]);
    excluded = new Set();
    feedback.replaceChildren();
    drawTree();
  }
  path.addEventListener("input", reset);
  drawTree();
  const probe = () => safe(() => load(""));
  const kind = () => /^[\\/]{2}/.test(path.value.trim()) ? tr("Udział sieciowy UNC", "UNC network share") :
    tr("Katalog lokalny lub dysk mapowany", "Local folder or mapped drive");
  const kindLabel = el("small", {}, kind());
  path.addEventListener("input", () => { kindLabel.textContent = kind(); });
  const controls = el("div", { cls: "form" },
    field(tr("Nazwa źródła", "Source name"), name), field(tr("Ścieżka katalogu", "Folder path"), path), kindLabel,
    el("div", { cls: "inline" }, button(tr("Wybierz folder", "Choose folder"), () => safe(async () => {
      const chosen = await action("pick");
      if (chosen) { path.value = chosen; reset(); kindLabel.textContent = kind(); await load(""); }
    }), { glyph: "folder" }), button(tr("Testuj dostępność", "Test access"), probe, { glyph: "sync" })),
    feedback, tree,
    checkbox(tr("Przeszukuj podkatalogi rekurencyjnie", "Scan subfolders recursively"), recursive, value => {
      recursive = value; drawTree();
    }));
  return {
    controls,
    probe,
    async read() {
      if (!path.value.trim()) throw new Error("INVALID_SOURCE");
      if (!selectedFolders.size) throw new Error(tr("Zaznacz co najmniej jeden katalog.", "Select at least one folder."));
      const test = await action("browse", { path: path.value.trim(), relative: "" });
      if (["INVALID_PATH", "NOT_DIRECTORY"].includes(test.code)) throw new Error(test.code);
      if (test.code) feedback.replaceChildren(badge("unavailable", word(test.code)));
      return SyncCore.normalizeSource({
        ...source, name: name.value, path: path.value, recursive,
        folders: [...selectedFolders], excluded: [...excluded]
      });
    }
  };
}


function testSource(source) {
  safe(async () => {
    modal(tr("Test dostępu", "Access test"), el("progress", { "aria-label": tr("Test dostępu", "Access test") }), [closeButton()], "test");
    const result = source.provider==="webdav"?await action("davCheck",{sourceId:source.id}):await action(source.provider==="https"?"webCheck":"browse", { path: source.path });
    if (dialogKind !== "test") return;
    modal(source.name, [
      el("span", { cls: "code" }, source.path),
      result.code ? badge("unavailable", word(result.code)) : badge("available", tr("Odczyt katalogu działa", "Folder is readable")),
      !result.code && (["https","webdav"].includes(source.provider) ? el("p",{},tr("Liczba pozycji w źródle","Entries in source")+" · "+result.files) : el("p", {}, result.files + " .cer · " + result.dirs.length + " " + tr("podkatalogów", "subfolders")))
    ], [closeButton()], "test");
  });
}

function wizard() {
  const sources=state.settings.sources;
  const locked=state.locked.includes("sources");
  if(!sources.length&&!locked)return sourceDialog(null,true);
  modal(tr("Kreator konfiguracji","Setup wizard"),[
    locked?banner(tr("Źródła ustala administrator.","Sources are managed by your administrator."),"","lock"):
      el("strong",{},tr("Które źródło chcesz edytować?","Which source do you want to edit?")),
    sources.map(s=>el("div",{cls:"stack"},ownLine(el("strong",{},s.name),word(s.provider),
      !locked&&button(tr("Edytuj","Edit"),()=>sourceDialog(s),{cls:"small"})),el("span",{cls:"code"},s.path))),
    button(tr("Ogólny tryb synchronizacji","Global synchronization mode"),()=>{dialog.close();navigate("settings","sync");}),
    button(tr("Harmonogram ogólny","Global schedule"),()=>{dialog.close();navigate("settings","schedule");})
  ],[closeButton(),!locked&&button(tr("Dodaj źródło","Add source"),()=>sourceDialog(),{cls:"primary",glyph:"add"})],"wizard");
}
