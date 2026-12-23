"use strict";
// Preserve the diagnostic labels used before 0.9.7, including privacy reports.
async function runtimeEnvironment() {
  const [app, platform] = await Promise.all([
    browser.runtime.getBrowserInfo(), browser.runtime.getPlatformInfo()
  ]);
  const labels = {win:"WINNT", mac:"Darwin", linux:"Linux", android:"Android", openbsd:"OpenBSD"};
  return {app:app.name, version:app.version, os:labels[platform.os] || platform.os};
}

// Only background entry point to the Experiment. Explicit calls keep the
// supported operations auditable. This adapter is not a security boundary.
const SmimeBridge = (() => {
  const api = browser.smimeNative;
  return Object.freeze({
    policy: () => api.policy(),
    files: Object.freeze({
      chooseFolder: () => api.chooseFolder(),
      browse: (root, relative) => api.browse(root, relative),
      scanSource: source => api.scanSource(source),
      cancel: () => api.cancel()
    }),
    certificates: Object.freeze({
      inventory: () => api.inventory(),
      count: () => api.inventory(true),
      expiryDates: () => api.expiryDates(),
      inspectFile: (name, data) => api.inspectFile(name, data),
      importFile: (name, data, fp) => api.importFile(name, data, fp),
      importSource: (source, relative, fp) => api.importSource(source, relative, fp),
      caOperation: request => api.caOperation(request)
    }),
    identities: Object.freeze({
      personal: () => api.personal(),
      assignPersonal: request => api.assignPersonal(request),
      personalManager: list => api.personalManager(list)
    }),
    compose: Object.freeze({
      recipient: email => api.recipient(email),
      configureCompose: config => api.configureCompose(config),
      consumeRecipient: key => api.consumeRecipient(key)
    }),
    dav: Object.freeze({
      read: (source, url) => api.davLogin("read", source.davRef, source.id, url, "", ""),
      store: (source, user, secret) => api.davLogin("store", source.davRef, source.id, source.path, user, secret),
      forget: source => api.davLogin("forget", source.davRef, source.id, source.path, "", "")
    })
  });
})();
