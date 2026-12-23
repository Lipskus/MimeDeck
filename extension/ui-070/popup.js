const root = document.getElementById("popup-main");

function openPanel(fragment = "") {
  browser.tabs.create({ url: browser.runtime.getURL("ui-070/index.html") + fragment }).then(() => window.close());
}

function renderPopup() {
  applyAppearance(state.settings);
  const latest = state.history.find(row => row.kind === "sync");
  const current = state.progress ? tr("Synchronizacja w toku", "Synchronization in progress") :
    latest ? word(latest.result) : tr("Oczekuje na synchronizację", "Waiting for synchronization");
  const list = [
    ["invalid",word("invalid"),state.summary.invalid],
    ["missing", tr("Nowe", "New"), state.summary.missing],
    ["newer", tr("Nowsze dostępne", "Newer available"), state.summary.newer],
    ["expiring", tr("Wygasające", "Expiring"), state.summary.expiring]
  ];
  root.replaceChildren(el("div", { cls: "stack" },
    el("div", { cls: "banner" }, badge(latest?.result || "unverified", current),
      el("small", {}, word(state.settings.mode)),
      el("div", { cls: "schedule" },
        el("span", {}, tr("Ostatnia", "Last"), el("b", {}, time(state.last))),
        el("span", {}, tr("Następna", "Next"), el("b", {}, time(state.next))))),
    el("ul", { cls: "list panel" }, list.map(([key, label, total]) => el("li", {},el("button",{type:"button",cls:"text",onclick:()=>openPanel("#comparison/"+key)},badge(key,label),el("b",{},count(total)))))),
    state.policyErrors?.length>0&&button(tr("Błąd polityki · sprawdź","Policy error · inspect"),()=>openPanel("#settings/admin"),{glyph:"warning"}),
    state.sourceResults.some(row => row.errors.length) && el("div", { cls: "banner warn" }, icon("warning"),
      tr("Część katalogów jest niedostępna.", "Some folders are unavailable.")),
    el("div", { cls: "actions" }, button(word("SYNC"), async () => {
      const response = action("sync");
      openPanel("#dashboard");
      await response.catch(() => {});
    }, { glyph: "sync", cls: "primary", disabled: Boolean(state.progress) }),
    button(tr("Otwórz panel", "Open panel"), () => openPanel(), { glyph: "list" }))
  ));
}

browser.runtime.onMessage.addListener(msg=>{
  if(msg.smimeEvent==="changed")action("status").then(r=>{state=r;renderPopup();}).catch(()=>{});
});
action("status").then(result => { state = result; renderPopup(); }).catch(error => {
  root.replaceChildren(el("p", { cls: "bad" }, word(error.message)));
});
