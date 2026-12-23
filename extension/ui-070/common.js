let state = null;
const schemeQuery=window.matchMedia("(prefers-color-scheme: dark)");
function applyAppearance(settings){
  const root=document.documentElement;
  root.lang=settings.language;
  root.dataset.theme=settings.theme==="system"?(schemeQuery.matches?"dark":"light"):settings.theme||"light";
  root.style.fontSize=(14*settings.scale/100)+"px";
}
schemeQuery.addEventListener("change",()=>{if(state)applyAppearance(typeof draft!=="undefined"&&draft?.theme?draft:state.settings);});

const iconPaths = {
  coffee: "M3 9h14v5a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5z M17 10h2a3 3 0 0 1 0 6h-2 M2 22h17 M6 2c-2 2 2 2 0 4m5-4c-2 2 2 2 0 4m5-4c-2 2 2 2 0 4",
  home: "M3 10 12 3l9 7v11h-7v-7h-4v7H3z",
  cert: "M8 16v6l4-2 4 2v-6 M12 2a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M9 9l2 2 4-4",
  compare: "M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4",
  folder: "M3 20V5h7l3 3h8v12z",
  bank: "M3 9h18L12 3z M5 10v8m5-8v8m4-8v8m5-8v8M3 21h18",
  calendar: "M3 5h18v16H3z M3 10h18M7 3v4m10-4v4M7 14h2m4 0h2m-8 4h2",
  clock: "M12 6v6l4 2 M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z",
  settings: "M9 3h6l1 3 3 1 2 4-2 2v2l2 2-2 4-3-1-2 2H9l-2-2-3 1-2-4 2-2v-2l-2-2 2-4 3-1z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  sync: "M19 11a7 7 0 0 0-12-5L4 9m0-5v5h5m-4 4a7 7 0 0 0 12 5l3-3m0 5v-5h-5",
  check: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M7 12l3 3 7-7",
  warning: "M12 3 22 21H2z M12 9v5m0 3v.2",
  x: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M8 8l8 8m0-8-8 8",
  info: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M12 11v6m0-10v.2",
  add: "M12 4v16M4 12h16",
  up: "M12 20V4m-6 6 6-6 6 6",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  upload: "M12 15V3m-5 5 5-5 5 5M4 16v5h16v-5",
  list: "M9 6h12M9 12h12M9 18h12M3 6h1m-1 6h1m-1 6h1",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3",
  mail: "M3 5h18v14H3z m0 0 9 8 9-8",
  layers: "m12 3 9 5-9 5-9-5z M3 12l9 5 9-5M3 16l9 5 9-5",
  close: "m6 6 12 12M18 6 6 18",
  chevron: "m9 5 7 7-7 7", search: "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm5 12 6 6"
};

const words = {
  LOCKED:["Administrator zablokował tę zmianę.","This change is locked by the administrator."], NO_WINDOW:["Otwórz menedżer ręcznie i sprawdź zaznaczenie.","Open the manager manually and check your selection."], WRITE_FAILED:["Nie udało się zapisać ustawień konta.","Could not save account settings."],
  personal:["Moje certyfikaty","My certificates"], accounts:["Konta pocztowe","Mail accounts"], tests:["Diagnostyka","Diagnostics"],
  BAD_CERT:["Sprawdź adres, klucz prywatny i zaufanie do certyfikatu.","Check the address, private key and certificate trust."], STALE_ACCOUNT:["Konto zmieniło się. Odśwież dane.","Account changed. Refresh first."],
  "-8179":["Nieznany wystawca (NSS -8179). Sprawdź łańcuch CA.","Unknown issuer (NSS -8179). Check the CA chain."],
  dashboard: ["Przegląd", "Overview"], certificates: ["Certyfikaty", "Certificates"],
  comparison: ["Porównanie", "Comparison"], sources: ["Katalogi źródłowe", "Source folders"],
  authorities: ["Urzędy CA", "Certificate authorities"], expiry: ["Ważność", "Expiration"],
  history: ["Historia", "History"], settings: ["Ustawienia", "Settings"],
  diagnostics: ["Diagnostyka", "Diagnostics"], config: ["Import i eksport konfiguracji", "Import and export configuration"],
  invalid: ["Do weryfikacji", "Review needed"], matched: ["W obu", "In both"], missing: ["Nowy", "New"], newer: ["Nowszy dostępny", "Newer available"],
  expiring: ["Wygasający", "Expiring"], expired: ["Wygasły", "Expired"], valid: ["Ważny", "Valid"],
  notYet: ["Jeszcze nieważny", "Not yet valid"], local: ["Tylko lokalny", "Local only"],
  duplicate: ["Duplikat", "Duplicate"], malformed: ["Uszkodzony", "Malformed"],
  unsupported: ["Nieobsługiwany format", "Unsupported format"], unsuitable: ["Poza zakresem S/MIME", "Outside S/MIME scope"],
  untrusted: ["Niezaufany", "Untrusted"], unverified: ["Niezweryfikowany", "Unverified"],
  trusted: ["Zaufany", "Trusted"], importError: ["Błąd importu", "Import error"],
  audit: ["Audyt", "Audit"], manual: ["Ręczny", "Manual"], auto: ["Automatyczny", "Automatic"],
  success: ["Zakończono", "Completed"], warning: ["Z ostrzeżeniami", "With warnings"],
  error: ["Błąd", "Error"], cancelled: ["Anulowano", "Cancelled"],
  available: ["Dostępny", "Available"], unavailable: ["Niedostępny", "Unavailable"],
  partial: ["Częściowy odczyt", "Partial read"], disabled: ["Wyłączony", "Disabled"],
  all: ["Wszystkie", "All"], noData: ["Brak danych do wyświetlenia", "No data to display"],
  SYNC: ["Synchronizuj teraz", "Sync now"], MISSING: ["Pokaż nowe", "Show new"],
  CLOSE: ["Zamknij", "Close"], CANCEL: ["Anuluj", "Cancel"], SAVE: ["Zapisz", "Save"],
  SEARCH: ["Szukaj nazwy, adresu lub odcisku", "Search name, address or fingerprint"],
  owner: ["Właściciel", "Owner"], issuer: ["Wystawca", "Issuer"], from: ["Ważny od", "Valid from"],
  to: ["Ważny do", "Valid until"], source: ["Źródło", "Source"], format: ["Format", "Format"],
  certState: ["Status", "Status"], verified: ["Weryfikacja", "Verification"],
  nssRead: ["Odczytano bazę NSS", "NSS database read"], sourceRead: ["Odczytano katalog", "Folder read"],
  sourceError: ["Błąd dostępu do katalogu", "Folder access error"],
  comparisonReady: ["Porównano odciski SHA-256", "SHA-256 fingerprints compared"],
  syncFinished: ["Zakończono synchronizację", "Synchronization completed"],
  syncError: ["Błąd synchronizacji", "Synchronization error"], imported: ["Zaimportowano certyfikat", "Certificate imported"],
  exists: ["Certyfikat już w NSS", "Certificate already in NSS"], importFinished: ["Zakończono import", "Import completed"],
  AUDIT_MODE: ["W trybie audytu import jest wyłączony.", "Import is disabled in audit mode."],
  BUSY: ["Trwa inna operacja. Spróbuj po jej zakończeniu.", "Another operation is in progress."],
  FILE_CHANGED: ["Plik zmienił się od ostatniego skanowania. Zsynchronizuj ponownie.", "The file changed since the scan. Synchronize again."],
  REMOTE_LIMIT:["Ponad 100 plików .cer. Podziel katalog lub indeks na mniejsze źródła. Nie pobrano plików.","More than 100 .cer files. Split the folder or index into smaller sources. No files downloaded."],
  FILE_LIMIT: ["Przekroczono limit rozmiaru lub liczby plików.", "The file count or size limit was exceeded."],
  INVALID_PATH: ["Podaj poprawną ścieżkę bezwzględną lub UNC.", "Enter a valid absolute or UNC path."],
  NOT_FOUND: ["Nie znaleziono katalogu", "Folder not found"], DENIED: ["Brak uprawnień", "Access denied"],
  TIMEOUT: ["Przekroczono czas dostępu", "Access timed out"], NOT_DIRECTORY: ["Ścieżka nie wskazuje na katalog", "The path is not a folder"],
  IO_ERROR: ["Błąd odczytu", "Read error"], LIMIT: ["Osiągnięto limit skanowania", "Scan limit reached"],
  NOT_VERIFIED: ["Certyfikat nie przeszedł weryfikacji.", "Certificate did not pass verification."],
  PREVIEW_EXPIRED: ["Podgląd wygasł. Otwórz go ponownie.", "The preview expired. Open it again."],
  IMPORT_FAILED: ["Brak certyfikatu w NSS po imporcie.", "The certificate was not present in NSS after import."],
  INVALID_POLICY: ["Zarządzana konfiguracja jest nieprawidłowa.", "The managed configuration is invalid."],
  INVALID_SOURCE: ["Uzupełnij ścieżkę katalogu.", "Enter the folder path."],
  OUTSIDE_SELECTION: ["Plik jest poza wybranym zakresem źródła.", "The file is outside the selected source scope."]
};

const stateIcons = {
  good: new Set(["matched", "valid", "trusted", "success", "available"]),
  warn: new Set(["invalid","warning", "expiring", "duplicate", "notYet", "unverified", "partial", "unsupported"]),
  bad: new Set(["error", "expired", "malformed", "untrusted", "unavailable", "importError"])
};

function tr(pl, en) { return translate(state?.settings?.language || "pl", pl, en); }
function word(key) { const pair = words[key]; return pair ? tr(...pair) : String(key ?? ""); }

function el(tag, attrs = {}, ...items) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs)) {
    if (val === null || val === undefined || val === false) continue;
    if (key === "cls") node.className = val;
    else if (key.startsWith("on") && typeof val === "function") node.addEventListener(key.slice(2), val);
    else if (val === true) node.setAttribute(key, "");
    else node.setAttribute(key, val);
  }
  for (const child of items.flat(Infinity)) {
    if (child instanceof Node) node.append(child);
    else if (child !== null && child !== undefined && child !== false) node.append(document.createTextNode(String(child)));
  }
  return node;
}

function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  for (const [attribute, value] of Object.entries({
    d: iconPaths[name] || iconPaths.info, fill: "none", stroke: "currentColor",
    "stroke-width": "1.65", "stroke-linecap": "round", "stroke-linejoin": "round"
  })) path.setAttribute(attribute, value);
  svg.append(path);
  return svg;
}

function button(label, fn, options = {}) {
  const { glyph, cls = "", disabled = false, ...rest } = options;
  return el("button", { type: "button", cls, disabled, onclick: fn, ...rest }, glyph && icon(glyph), label);
}

function badge(key, label = word(key)) {
  const tone = Object.keys(stateIcons).find(name => stateIcons[name].has(key));
  const symbol = { good: "check", warn: "warning", bad: "x" }[tone] || (key === "newer" ? "up" : "info");
  return el("span", { cls: "badge " + (tone || "") }, icon(symbol), label);
}

function select(options, selected, attrs = {}) {
  const node = el("select", attrs, options.map(([key, title]) => el("option", { value: key }, title)));
  node.value = String(selected ?? "");
  return node;
}

function checkbox(label, checked, onChange, disabled = false) {
  return el("label", { cls: "check" },
    el("input", { type: "checkbox", checked, disabled, onchange: input => onChange(input.target.checked) }), label);
}

function field(label, child) { return el("label", { cls: "field" }, label, child); }

function date(value, withTime = false) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(tr("pl-PL", "en-GB"), {
    dateStyle: "short", ...(withTime ? { timeStyle: "short" } : {})
  }).format(value);
}

function time(value) {
  return value ? new Intl.DateTimeFormat(tr("pl-PL", "en-GB"), { timeStyle: "short" }).format(value) : "—";
}

function count(value) {
  return typeof value === "number" ? new Intl.NumberFormat(tr("pl-PL", "en-GB")).format(value) : "—";
}

async function action(smimeAction, args = {}) {
  const reply = await browser.runtime.sendMessage({ smimeAction, ...args });
  if (!reply || reply.error) throw new Error(reply?.error || "NSS_API");
  return reply.value;
}

function wizardSteps(labels, current) {
  return el("ol", {cls: "own-steps", "aria-label": tr("Kroki", "Steps")},
    labels.map((label, i) => el("li", {
      cls: i === current ? "current" : i < current ? "done" : "",
      "aria-current": i === current ? "step" : null
    }, el("span", {cls: "step-index", "data-total": labels.length}, i < current ? icon("check") : String(i + 1)),
       el("span", {cls: "step-label"}, label))));
}
