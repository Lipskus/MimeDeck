/* Privileged bridge. Personal key import and backup stay in the native manager. */
this.smimeNative = class extends ExtensionCommon.ExtensionAPI {
  onShutdown(appShutdown) {
    if (!appShutdown) Services.obs.notifyObservers(null, "startupcache-invalidate");
  }

  getAPI(context) {
    Cu.importGlobalProperties(["TextEncoder","TextDecoder", "atob", "btoa"]);
    const { setTimeout, clearTimeout } = ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs");
    const db = Cc["@mozilla.org/security/x509certdb;1"].getService(Ci.nsIX509CertDB);
    const windows = Services.appinfo.OS === "WINNT";
    const maxBytes = 256 * 1024;
    const maxFiles = 10000;
    let activeScan = null;
    context.callOnClose({ close() { if (activeScan) activeScan.cancelled = true; } });

    function timeout(promise, interval = 15000) {
      let timer;
      const limit = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("TIMEOUT")), interval);
      });
      return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
    }

    function fail(code) {
      throw new Error(code);
    }

    function rootPath(input) {
      if (typeof input !== "string" || input.length > 4096 || /[\x00-\x1f]/.test(input)) fail("INVALID_PATH");
      const path = input.trim();
      if (windows) {
        const winPath = path.replaceAll("/", "\\");
        const unc = /^\\\\[^\\:?*<>|"]+\\[^\\:?*<>|"]+/u.test(winPath);
        const drive = /^[a-z]:\\/i.test(winPath);
        if (!unc && !drive) fail("INVALID_PATH");
        const tail = drive ? winPath.slice(3) : winPath.slice(2);
        if (tail.split("\\").some(part => part === "." || part === ".." ||
            /[:?*<>|"]/.test(part) || (part && /[ .]$/.test(part)))) fail("INVALID_PATH");
        return winPath;
      }
      if (!path.startsWith("/") || path.startsWith("//") || path.split("/").some(part => part === "." || part === "..")) fail("INVALID_PATH");
      return path;
    }

    function relativeParts(relative) {
      if (typeof relative !== "string" || relative.length > 4096) fail("INVALID_PATH");
      if (relative === "") return [];
      const parts = relative.split("/");
      if (parts.some(part => !part || part === "." || part === ".." || /[\\:\x00-\x1f]/.test(part) ||
          (windows && /[?*<>|"]|[ .]$/.test(part)))) fail("INVALID_PATH");
      return parts;
    }

    function childPath(root, relative) {
      return PathUtils.join(root, ...relativeParts(relative));
    }

    async function stat(path) {
      return timeout(IOUtils.stat(path));
    }

    async function children(path) {
      if ((await stat(path)).type !== "directory") fail("NOT_DIRECTORY");
      return timeout(IOUtils.getChildren(path));
    }

    async function readCertificate(path) {
      const file = await stat(path);
      if (file.type !== "regular") fail("NOT_FILE");
      if (!file.size || file.size > maxBytes) fail(file.size ? "FILE_LIMIT" : "MALFORMED");
      const bytes = await timeout(IOUtils.read(path, { maxBytes: maxBytes + 1 }));
      if (bytes.length > maxBytes) fail("FILE_LIMIT");
      return bytes;
    }

    function binary(bytes) {
      let result = "";
      for (let i = 0; i < bytes.length; i += 8192) {
        result += String.fromCharCode(...bytes.slice(i, i + 8192));
      }
      return result;
    }

    // Only the single DER Certificate structure is accepted. Reject bundles and trailing data.
    function element(bytes, at, limit = bytes.length) {
      if (at + 2 > limit) fail("MALFORMED");
      const tag = bytes[at++];
      let length = bytes[at++];
      if (length & 128) {
        const width = length & 127;
        if (width < 1 || width > 4 || at + width > limit || bytes[at] === 0) fail("MALFORMED");
        length = 0;
        for (let i = 0; i < width; i++) length = length * 256 + bytes[at++];
        if (length < 128) fail("MALFORMED");
      }
      const end = at + length;
      if (end > limit) fail("MALFORMED");
      return { tag, start: at, end };
    }

    function members(bytes, parent) {
      const entries = [];
      for (let at = parent.start; at < parent.end;) {
        const entry = element(bytes, at, parent.end);
        entries.push(entry);
        at = entry.end;
      }
      return entries;
    }

    function expect(entry, tag) {
      if (entry?.tag !== tag) fail("MALFORMED");
      return entry;
    }

    function hex(bytes, entry) {
      return Array.from(bytes.slice(entry.start, entry.end), byte => byte.toString(16).padStart(2, "0")).join("");
    }

    function fields(bytes) {
      const root = expect(element(bytes, 0), 48);
      if (root.end !== bytes.length) fail("MALFORMED");
      const parts = members(bytes, root);
      if (parts.length !== 3) fail("MALFORMED");
      const tbs = members(bytes, expect(parts[0], 48));
      expect(parts[1], 48);
      expect(parts[2], 3);
      let version = 1;
      if (tbs[0]?.tag === 160) {
        const versionField = expect(members(bytes, tbs.shift())[0], 2);
        version = bytes[versionField.start] + 1;
      }
      if (tbs.length < 6) fail("MALFORMED");
      const signature = hex(bytes, expect(members(bytes, parts[1])[0], 6));
      const spki = members(bytes, expect(tbs[5], 48));
      const publicKey = hex(bytes, expect(members(bytes, expect(spki[0], 48))[0], 6));
      let isCA = false;
      const eku = [];
      const keyUsage = [];
      const seenExtensions = new Set();
      const extensions = tbs.slice(6).find(entry => entry.tag === 163);
      if (extensions) {
        for (const ext of members(bytes, expect(members(bytes, extensions)[0], 48))) {
          const columns = members(bytes, expect(ext, 48));
          const oid = hex(bytes, expect(columns[0], 6));
          if (seenExtensions.has(oid)) fail("MALFORMED");
          seenExtensions.add(oid);
          const octets = expect(columns.at(-1), 4);
          if (!["551d13", "551d25", "551d0f"].includes(oid)) continue;
          const value = element(bytes, octets.start, octets.end);
          if (value.end !== octets.end) fail("MALFORMED");
          if (oid === "551d13") {
            const ca = members(bytes, expect(value, 48))[0];
            isCA = ca?.tag === 1 && bytes[ca.start] !== 0;
          }
          if (oid === "551d25") {
            for (const entry of members(bytes, expect(value, 48))) eku.push(hex(bytes, expect(entry, 6)));
          }
          if (oid === "551d0f") {
            expect(value, 3);
            if (value.end - value.start < 2) fail("MALFORMED");
            const bits = bytes[value.start + 1];
            for (const [mask, label] of [[128, "Digital Signature"], [32, "Key Encipherment"], [16, "Data Encipherment"], [8, "Key Agreement"], [4, "Key Cert Sign"]]) {
              if (bits & mask) keyUsage.push(label);
            }
          }
        }
      }
      const smime = eku.includes("2b06010505070304");
      const algorithmLabels = {
        "2a864886f70d01010b": "SHA-256 / RSA", "2a864886f70d01010c": "SHA-384 / RSA",
        "2a864886f70d01010d": "SHA-512 / RSA", "2a864886f70d010101": "RSA",
        "2a8648ce3d0201": "EC", "2a8648ce3d040302": "ECDSA / SHA-256",
        "2a8648ce3d040303": "ECDSA / SHA-384", "2a864886f70d01010a": "RSA-PSS"
      };
      return { version, isCA, smime, keyUsage, eku: eku.map(oid => oid === "2b06010505070304" ? "E-mail Protection" : oid),
        signature: algorithmLabels[signature] || signature, publicKey: algorithmLabels[publicKey] || publicKey };
    }

    function formatCertificate(name, bytes) {
      if (!/\.cer$/i.test(name)) fail("UNSUPPORTED");
      if (!bytes.length || bytes.length > maxBytes) fail("MALFORMED");
      if (bytes[0] === 48) return { bytes, format: "DER" };
      const pem = new TextDecoder().decode(bytes).match(/^\s*-----BEGIN CERTIFICATE-----\s+([A-Za-z0-9+/=\s]+?)\s+-----END CERTIFICATE-----\s*$/);
      if (!pem) fail(/-----BEGIN /.test(new TextDecoder().decode(bytes)) ? "UNSUPPORTED" : "MALFORMED");
      return { bytes: Uint8Array.from(atob(pem[1].replace(/\s/g, "")), char => char.charCodeAt(0)), format: "PEM" };
    }

    function metadata(cert) {
      const emails = [...new Set(cert.getEmailAddresses().map(email => email.trim().toLowerCase()).filter(Boolean))];
      return {
        name: cert.commonName || emails[0] || cert.displayName || cert.subjectName,
        emails, subject: cert.subjectName, issuer: cert.issuerName,
        issuerName: cert.issuerCommonName || cert.issuerOrganization || cert.issuerName,
        fingerprint: cert.sha256Fingerprint.toUpperCase(),
        serial: cert.serialNumber,
        notBefore: Math.floor(cert.validity.notBefore / 1000),
        notAfter: Math.floor(cert.validity.notAfter / 1000)
      };
    }

    async function verify(cert, requestedUsage) {
      const now = Math.floor(Date.now() / 1000);
      const usage = requestedUsage ?? Ci.nsIX509CertDB.verifyUsageEmailRecipient ?? 0x20;
      const flags = Ci.nsIX509CertDB.FLAG_LOCAL_ONLY;
      if (flags !== 1) return { state: "unverified", error: "NSS_API" };
      try {
        return await timeout(new Promise((resolve, reject) => {
          const callback = (error, chain) => {
            try {
              resolve({
                state: error === 0 ? "trusted" : "untrusted", error,
                chain: error === 0 ? Array.from(chain || [], node => ({
                  name: node.commonName || node.subjectName, subject: node.subjectName,
                  fingerprint: node.sha256Fingerprint, notAfter: Math.floor(node.validity.notAfter / 1000)
                })) : []
              });
            } catch (reason) { reject(reason); }
          };
          const args = [cert, usage, flags, "", now];
          if (db.asyncVerifyCertAtTime.length >= 7) args.push([]);
          db.asyncVerifyCertAtTime(...args, callback);
        }), 5000);
      } catch {
        return { state: "unverified", error: "NSS_VERIFY" };
      }
    }

    async function describe(cert, x509) {
      const info = metadata(cert);
      let verification;
      if (x509.isCA || !x509.smime || !info.emails.length ||
          (x509.keyUsage.length && !x509.keyUsage.some(use => ["Key Encipherment", "Key Agreement"].includes(use)))) {
        verification = { state: "unsuitable", error: "EMAIL_USAGE" };
      } else if (info.notAfter <= Date.now() || info.notBefore > Date.now()) {
        verification = { state: "unverified", error: "CERT_DATE" };
      } else {
        verification = await verify(cert);
      }
      return { ...info, x509, verification };
    }

    async function parse(name, bytes) {
      const input = formatCertificate(name, bytes);
      const x509 = fields(input.bytes);
      if (fields(input.bytes).isCA) fail("UNSUPPORTED");
      const cert = db.constructX509FromBase64(btoa(binary(input.bytes)));
      return { ...input, info: { ...await describe(cert, x509), format: input.format } };
    }

    async function getCertificates() {
      const result = await db.getCerts();
      if (typeof result[Symbol.iterator] === "function") return [...result];
      return Array.from({ length: result.length }, (_, i) => result.queryElementAt(i, Ci.nsIX509Cert));
    }

    // Keep dbKeys, addresses and identity details inside the native expiry check.
    async function dateInventory(){
      const all=await getCertificates();
      const accounts=identities().map(accountInfo);
      const items=[],byEmail=new Map();
      for(const cert of all){
        try{
          if(cert.certType===Ci.nsIX509Cert.CA_CERT)continue;
          const info=metadata(cert);
          if(!info.emails.length)continue;
          const x509=fields(Uint8Array.from(cert.getRawDER()));
          if(x509.isCA||!(x509.smime||(cert.certType&(Ci.nsIX509Cert.EMAIL_CERT|Ci.nsIX509Cert.USER_CERT))))continue;
          const personal=cert.certType===Ci.nsIX509Cert.USER_CERT;
          const assigned=personal&&accounts.some(a=>roles.some(r=>a[r]&&a[r]===cert.dbKey));
          const item={info,cert,personal,assigned};
          items.push(item);
          for(const email of info.emails){
            if(!byEmail.has(email))byEmail.set(email,[]);
            byEmail.get(email).push(item);
          }
        }catch{continue;}
      }
      const result=[],now=Date.now();
      for(const item of items){
        const {personal,assigned,info}=item;
        const {fingerprint,notBefore,notAfter,emails}=info;
        const row={personal,assigned,fingerprint,notBefore,notAfter};
        result.push(row);
        if(assigned)continue;
        // A later date alone never establishes that an old key was replaced.
        const newer=byEmail.get(emails[0]).filter(c=>c.personal===personal&&c.info.notAfter>notAfter&&
          c.info.notBefore>=notBefore&&c.info.notBefore<=now&&c.info.notAfter>now&&emails.every(e=>c.info.emails.includes(e)))
          .sort((a,b)=>b.info.notAfter-a.info.notAfter);
        for(const c of newer){
          if(personal&&(!c.assigned||!emails.every(e=>{
            const same=accounts.filter(a=>a.email.toLowerCase()===e);
            return same.length&&same.every(a=>roles.every(r=>a[r]&&a[r]===c.cert.dbKey));
          })))continue;
          c.encryption??=await verify(c.cert);
          if(c.encryption.state!=="trusted")continue;
          if(personal){
            c.signing??=await verify(c.cert,Ci.nsIX509CertDB.verifyUsageEmailSigner);
            if(c.signing.state!=="trusted")continue;
          }
          row.replacement=c.info.fingerprint;
          row.historical=personal;
          break;
        }
      }
      return result;
    }

    async function inventory(countOnly = false) {
      const all = await getCertificates();
      const contacts = [];
      const authorities = [];
      for (const cert of all) {
        try {
          if (cert.certType === Ci.nsIX509Cert.CA_CERT) {
            if (db.isCertTrusted(cert, Ci.nsIX509Cert.CA_CERT, Ci.nsIX509CertDB.TRUSTED_EMAIL)) {
              authorities.push({ ...metadata(cert), builtIn: cert.tokenName === "Builtin Object Token" });
            }
          } else if (cert.getEmailAddresses().length) {
            const x509 = fields(Uint8Array.from(cert.getRawDER()));
            if (!x509.isCA && (x509.smime || (cert.certType & (Ci.nsIX509Cert.EMAIL_CERT | Ci.nsIX509Cert.USER_CERT)))) {
              const personal=cert.certType===Ci.nsIX509Cert.USER_CERT;
              contacts.push({ ...await describe(cert, x509), personal, format: "DER" });
            }
          }
        } catch (error) {
          console.warn("MimeDeck: NSS certificate skipped", error.name);
        }
      }
      return countOnly ? contacts.length : { certificates: contacts, authorities };
    }

    function fileError(error) {
      const message = String(error?.message || "");
      if (["MALFORMED", "UNSUPPORTED", "FILE_LIMIT", "INVALID_PATH", "TIMEOUT", "NOT_DIRECTORY", "LIMIT"].includes(message)) return message;
      if (error?.name === "NotFoundError" || /not found|file_not_found|does not exist|no such file/i.test(message)) return "NOT_FOUND";
      if (error?.name === "NotAllowedError" || error?.name === "NoModificationAllowedError" ||
          /access.{0,6}denied|permission|0x80070005/i.test(message)) return "DENIED";
      console.warn("MimeDeck: native operation failed", error.name);
      return "IO_ERROR";
    }

    async function browse(input, relative) {
      const root = rootPath(input);
      const list = await children(childPath(root, relative));
      const dirs = [];
      let files = 0;
      for (const path of list.slice(0, 10000)) {
        const name = PathUtils.filename(path);
        if (name.includes("\\")) continue;
        const entry = await stat(path).catch(() => null);
        if (entry?.type === "directory") dirs.push({ name, relative: relative ? relative + "/" + name : name });
        if (entry?.type === "regular" && /\.cer$/i.test(name)) files++;
      }
      return { dirs: dirs.sort((a, b) => a.name.localeCompare(b.name)), files, limited: list.length > 10000 };
    }

    async function scanSource(source) {
      if (activeScan) fail("BUSY");
      const controller = activeScan = { cancelled: false };
      const rows = [];
      const errors = [];
      try {
        const root = rootPath(source.path);
        const queue = [...new Set(source.folders)];
        const excluded = source.excluded || [];
        const visited = new Set();
        let scannedDirs = 0;
        while (queue.length && !controller.cancelled) {
          const relative = queue.shift();
          if (visited.has(relative) || excluded.some(folder => relative === folder || relative.startsWith(folder + "/"))) continue;
          visited.add(relative);
          if (++scannedDirs > 2000 || rows.length >= maxFiles) {
            errors.push({ relative, code: "LIMIT" });
            break;
          }
          let list;
          try {
            list = await children(childPath(root, relative));
          } catch (error) {
            errors.push({ relative, code: fileError(error) });
            if (error.message === "TIMEOUT") break;
            continue;
          }
          for (const path of list) {
            if (controller.cancelled) break;
            const name = PathUtils.filename(path);
            if (name.includes("\\")) continue;
            const leaf = relative ? relative + "/" + name : name;
            const candidate = /\.(cer|pfx|p12|crt|pem|p7b|p7c|der)$/i.test(name);
            if (!candidate && !source.recursive) continue;
            try {
              const entry = await stat(path);
              if (entry.type === "directory") {
                if (source.recursive && relativeParts(leaf).length < 32) queue.push(leaf);
                continue;
              }
              if (entry.type !== "regular" || !candidate) continue;
              if (rows.length >= maxFiles) fail("LIMIT");
              if (!/\.cer$/i.test(name)) fail("UNSUPPORTED");
              const cert = await parse(name, await readCertificate(path));
              rows.push({ ...cert.info, relative: leaf, file: name });
            } catch (error) {
              const code = fileError(error);
              if (["TIMEOUT", "LIMIT"].includes(code)) {
                errors.push({ relative: leaf, code });
                queue.length = 0;
                break;
              }
              rows.push({ relative: leaf, file: name, problem: code === "UNSUPPORTED" ? "unsupported" : "malformed", code });
            }
          }
        }
        return { rows, errors, cancelled: controller.cancelled };
      } catch (error) {
        return { rows, errors: [{ relative: "", code: fileError(error) }], cancelled: controller.cancelled };
      } finally {
        activeScan = null;
      }
    }

    async function importCert(name, bytes, fingerprint) {
      const { info, bytes: der } = await parse(name, bytes);
      if (info.fingerprint !== fingerprint) fail("FILE_CHANGED");
      if (info.verification.state !== "trusted") fail("NOT_VERIFIED");
      const existing = (await getCertificates()).some(cert => cert.sha256Fingerprint.toUpperCase() === fingerprint);
      if (existing) return { outcome: "exists", cert: info };
      // The decoded input is exactly one verified leaf, with no imported CA or private key.
      db.importEmailCertificate(Array.from(der), der.length, null);
      const stored = (await getCertificates()).some(cert => cert.sha256Fingerprint.toUpperCase() === fingerprint);
      if (!stored) fail("IMPORT_FAILED");
      return { outcome: "added", cert: info };
    }

    function decode(name, base64) {
      if (base64.length > Math.ceil(maxBytes / 3) * 4 + 8) fail("FILE_LIMIT");
      if (!/\.cer$/i.test(name)) fail("UNSUPPORTED");
      return Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    }

    function policy() {
      const key = "extensions.smimecertsync.policy";
      if (!Services.prefs.prefIsLocked(key)) return {};
      let raw;
      try { raw = JSON.parse(Services.prefs.getStringPref(key)); }
      catch { fail("INVALID_POLICY"); }
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail("INVALID_POLICY");
      return raw;
    }

    async function chooseFolder() {
      const win = Services.wm.getMostRecentWindow("mail:3pane");
      if (!win) fail("NO_WINDOW");
      const picker = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
      picker.init(win.browsingContext, "MimeDeck", Ci.nsIFilePicker.modeGetFolder);
      const result = await new Promise(resolve => picker.open(resolve));
      return result === Ci.nsIFilePicker.returnOK ? picker.file.path : null;
    }

    const { MailServices } = ChromeUtils.importESModule("resource:///modules/MailServices.sys.mjs");
    const roles = ["signing", "encryption"];
    function identities() {
      return Array.from(MailServices.accounts.allIdentities).filter(id => id.email);
    }
    function accountInfo(id) {
      const row = {key:id.key, email:id.email, name:id.fullName, sign:id.signMail, policy:id.encryptionPolicy};
      for (const role of roles) {
        row[role] = id.getCharAttribute(role+"_cert_dbkey") || "";
        row[role+"Name"] = id.getUnicharAttribute(role+"_cert_name") || "";
      }
      return row;
    }
    async function personal() {
      const accounts = identities().map(accountInfo);
      const addresses = new Set(accounts.map(a=>a.email.toLowerCase()));
      const certs = [];
      for (const cert of await getCertificates()) {
        if (cert.certType === Ci.nsIX509Cert.CA_CERT) continue;
        const key = cert.certType === Ci.nsIX509Cert.USER_CERT;
        const info = metadata(cert);
        if (!key && !info.emails.some(e=>addresses.has(e)) && !accounts.some(a=>roles.some(r=>a[r]===cert.dbKey))) continue;
        const signing = await verify(cert, Ci.nsIX509CertDB.verifyUsageEmailSigner);
        const encryption = await verify(cert);
        certs.push({...info, key, dbKey:cert.dbKey, token:cert.tokenName, signing, encryption});
      }
      return {accounts,certs:certs.sort((a,b)=>b.notBefore-a.notBefore)};
    }
    let assigning = false;
    async function assignPersonal(request) {
      if (assigning) fail("BUSY");
      assigning = true;
      try {
        const {before,changes} = request;
        const id = identities().find(item=>item.key===before.key);
        const fresh = () => {
          if (!id || !identities().some(i=>i.key===id.key)) fail("STALE_ACCOUNT");
          const now = accountInfo(id);
          if (Object.keys(now).some(k=>now[k]!==before[k])) fail("STALE_ACCOUNT");
        };
        fresh();
        const edits = [];
        const selected = [];
        for (const role of roles) {
          if (!changes[role]) continue;
          const cert = db.findCertByDBKey(changes[role].dbKey);
          if (!cert || cert.sha256Fingerprint.toUpperCase()!==changes[role].fingerprint ||
              cert.certType!==Ci.nsIX509Cert.USER_CERT ||
              !metadata(cert).emails.includes(id.email.toLowerCase())) fail("BAD_CERT");
          const usage = role==="signing" ? Ci.nsIX509CertDB.verifyUsageEmailSigner : Ci.nsIX509CertDB.verifyUsageEmailRecipient;
          if ((await verify(cert, usage)).state!=="trusted") fail("BAD_CERT");
          selected.push(cert);
          edits.push([role+"_cert_name",cert.displayName,role+"Name"],[role+"_cert_dbkey",cert.dbKey,role]);
        }
        if (typeof changes.sign==="boolean" && changes.sign!==before.sign) {
          if (changes.sign && !changes.signing) fail("BAD_CERT");
          edits.push(["sign_mail",changes.sign,"sign"]);
        }
        if ([0,2].includes(changes.policy) && changes.policy!==before.policy) {
          if (changes.policy===2 && !changes.encryption) fail("BAD_CERT");
          edits.push(["encryptionpolicy",changes.policy,"policy"]);
        }
        fresh();
        if (selected.some(c=>c.certType!==Ci.nsIX509Cert.USER_CERT)) fail("BAD_CERT");
        const prefix = "mail.identity."+id.key+".";
        if (edits.some(([field])=>Services.prefs.prefIsLocked(prefix+field))) fail("LOCKED");
        const write = (field,value) => {
          if (field==="sign_mail") id.signMail=value;
          else if (field==="encryptionpolicy") id.encryptionPolicy=value;
          else if (field.endsWith("_name")) id.setUnicharAttribute(field,value);
          else id.setCharAttribute(field,value);
        };
        const undo=[];
        try {
          for (const [field,value,k] of edits) {
            undo.push([field,before[k],Services.prefs.prefHasUserValue(prefix+field)]);
            write(field,value);
          }
          const after = accountInfo(id);
          if (edits.some(([,v,k])=>after[k]!==v)) fail("WRITE_FAILED");
          Services.prefs.savePrefFile(null);
          return after;
        } catch (error) {
          for (const [field,v,had] of undo.reverse()) {
            if(had) write(field,v);
            else Services.prefs.clearUserPref(prefix+field);
          }
          throw error;
        }
      } finally { assigning=false; }
    }

    async function personalManager(fingerprints) {
      const win = Services.wm.getMostRecentWindow("mail:3pane");
      if (!win) fail("NO_WINDOW");
      const popup = win.openDialog("chrome://pippki/content/certManager.xhtml","_blank",
        "chrome,dialog=no,resizable,centerscreen,width=850,height=620");
      await timeout(new Promise(resolve=>popup.addEventListener("load",resolve,{once:true})));
      const doc = popup.document;
      doc.getElementById("certmanagertabs").selectedIndex=0;
      // Newer Thunderbird loads NSS data asynchronously after window load.
      for (let attempt=0;attempt<200;attempt++) {
        if(popup.closed) fail("NO_WINDOW");
        if(popup.userTreeView?.selection && doc.getElementById("user-tree").view === popup.userTreeView) break;
        await new Promise(resolve=>setTimeout(resolve,50));
      }
      const tree = doc.getElementById("user-tree").view;
      if (!tree || tree!==popup.userTreeView) fail("NO_WINDOW");
      tree.selection.clearSelection();
      let count=0;
      if (fingerprints.length) {
        for(let i=0;i<tree.rowCount;i++){
          if(tree.isContainer(i)){
            if(!tree.isContainerOpen(i)) tree.toggleOpenState(i);
          } else if (fingerprints.includes(tree.getCert(i).sha256Fingerprint.toUpperCase())) {
            tree.selection.rangedSelect(i,i,true);
            count++;
          }
        }
        if(count!==fingerprints.length) {tree.selection.clearSelection();fail("BAD_CERT");}
      }
      popup.focus();
      return count;
    }

    // Keep authority handling separate from recipient scans. Return metadata only.
    function describeCA(cert) {
      const row = metadata(cert);
      const isTrusted = usage => db.isCertTrusted(cert,Ci.nsIX509Cert.CA_CERT,usage);
      const email = isTrusted(Ci.nsIX509CertDB.TRUSTED_EMAIL);
      const ssl = isTrusted(Ci.nsIX509CertDB.TRUSTED_SSL);
      const builtin = cert.isBuiltInRoot || cert.tokenName === "Builtin Object Token";
      return {...row, root:row.subject===row.issuer, email, ssl, builtin:Boolean(builtin)};
    }

    // Avoid constructing an NSS temporary issuer while merely previewing a folder.
    function inspectCA(bytes) {
      const der=formatCertificate("authority.cer",bytes).bytes;
      const x=fields(der);
      if(!x.isCA||!x.keyUsage.includes("Key Cert Sign"))fail("CA_REQUIRED");
      const tbs=members(der,members(der,element(der,0))[0]);
      if(tbs[0].tag===160)tbs.shift();
      const decodeName = node => {
        const name=[];
        for(const set of members(der,expect(node,48))){
          for(const pair of members(der,expect(set,49))){
            const [oid,value]=members(der,expect(pair,48));
            const label=({"550403":"CN","55040a":"O","55040b":"OU","550406":"C","550407":"L"})[hex(der,expect(oid,6))];
            const text=new TextDecoder(value.tag===30?"utf-16be":"utf-8").decode(der.slice(value.start,value.end));
            name.push([label||hex(der,oid),text.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,"")]);
          }
        }
        return {name:name.find(([k])=>k==="CN")?.[1]||name[0]?.[1]||"—",dn:name.map(([k,v])=>k+"="+v).join(", ")};
      };
      const dates=members(der,expect(tbs[3],48)).map(node=>{
        let raw=new TextDecoder().decode(der.slice(node.start,node.end));
        if(node.tag===23)raw=(Number(raw.slice(0,2))<50?"20":"19")+raw;
        if(!/^\d{14}Z$/.test(raw))fail("CERT_DATE");
        return Date.parse(raw.replace(/^(....)(..)(..)(..)(..)(..)Z$/,"$1-$2-$3T$4:$5:$6Z"));
      });
      if(!(dates[0]<=Date.now()&&dates[1]>Date.now()))fail("CERT_DATE");
      const hash=Cc["@mozilla.org/security/hash;1"].createInstance(Ci.nsICryptoHash);
      hash.init(hash.SHA256);
      hash.update(der,der.length);
      const fingerprint=Array.from(hash.finish(false),ch=>ch.charCodeAt(0).toString(16).padStart(2,"0")).join(":").toUpperCase();
      const subject=decodeName(tbs[4]);
      return {fingerprint,name:subject.name,subject:subject.dn,issuer:decodeName(tbs[2]).dn,
        root:hex(der,tbs[2])===hex(der,tbs[4]),notBefore:dates[0],notAfter:dates[1]};
    }
    function parseCA(bytes) {
      const der = formatCertificate("authority.cer",bytes).bytes;
      const x = fields(der);
      if (!x.isCA || !x.keyUsage.includes("Key Cert Sign")) fail("CA_REQUIRED");
      const encoded=btoa(binary(der));
      const cert=db.constructX509FromBase64(encoded);
      const row=metadata(cert);
      if (row.notBefore>Date.now() || row.notAfter<=Date.now()) fail("CERT_DATE");
      return {cert, encoded, row:{...row, root:row.subject===row.issuer}};
    }

    function caConfig() {
      const cfg=policy().ca;
      if (cfg===undefined) return {managed:false,pins:[]};
      if (!cfg || !Array.isArray(cfg.pins) || cfg.pins.some(x=>typeof x!=="string"||!/^[a-f0-9]{64}$/i.test(x.replaceAll(":","")))) fail("INVALID_POLICY");
      return {managed:true,folder:cfg.folder?rootPath(cfg.folder):"",pins:cfg.pins.map(x=>x.replaceAll(":","").toUpperCase()),auto:cfg.auto===true};
    }
    function caPath(cfg,folder){
      if(cfg.managed && (!cfg.folder || folder!==cfg.folder)) fail("LOCKED");
      return rootPath(folder);
    }
    async function caInput(input,cfg){
      if(input.folder){
        const folder=caPath(cfg,input.folder);
        const name=input.name;
        if(!/^[^\\/:]+\.(cer|crt|pem|der)$/i.test(name))fail("INVALID_PATH");
        return readCertificate(childPath(folder,name));
      }
      if(!/\.(cer|crt|pem|der)$/i.test(input.name))fail("UNSUPPORTED");
      return decode("authority.cer",input.base64);
    }
    async function caOperation(req){
      try{
        const cfg=caConfig();
        if(req.op==="list"){
          const rows=[];
          for(const cert of await getCertificates()){
            if(cert.certType===Ci.nsIX509Cert.CA_CERT) rows.push(describeCA(cert));
          }
          return {rows,config:cfg};
        }
        if(req.op==="folder"){
          const folder=caPath(cfg,req.folder);
          const paths=(await children(folder)).filter(p=>/\.(cer|crt|pem|der)$/i.test(p));
          if(paths.length>100)fail("LIMIT");
          const rows=[];
          for(const path of paths){
            const name=PathUtils.filename(path);
            try {rows.push({...inspectCA(await readCertificate(path)),file:name});}
            catch(e){rows.push({file:name,problem:e.message||"IO_ERROR"});}
          }
          return {rows};
        }
        if(req.op==="preview")return inspectCA(await caInput(req.input,cfg));
        const fp=req.fingerprint;
        if(!/^([A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(fp))fail("BAD_CERT");
        const pinned=cfg.pins.includes(fp.replaceAll(":",""));
        if(cfg.managed&&!pinned&&req.op!=="disable")fail("CA_POLICY");
        if(req.auto&&(!cfg.auto||!pinned||!cfg.folder||req.input?.folder!==cfg.folder))fail("CA_POLICY");
        let incoming;
        if(req.op==="add"){
          const raw=await caInput(req.input,cfg);
          if(inspectCA(raw).fingerprint!==fp)fail("FILE_CHANGED");
          incoming=parseCA(raw);
        }
        const lookup=async()=> (await getCertificates()).find(c=>c.sha256Fingerprint.toUpperCase()===fp);
        let current=await lookup();
        if (JSON.stringify(cfg)!==JSON.stringify(caConfig()))fail("STALE_ACCOUNT");
        if(req.op==="add"){
          if(current)fail("CA_EXISTS");
          if(incoming.row.fingerprint!==fp)fail("FILE_CHANGED");
          // Never set explicit trust for intermediates.
          const trust=!!req.auto && incoming.row.root;
          db.addCertFromBase64(incoming.encoded,trust?",C,":",,");
          current=await lookup();
          if(!current || current.certType!==Ci.nsIX509Cert.CA_CERT)fail("IMPORT_FAILED");
          const saved=describeCA(current);
          if(saved.email!==trust||saved.ssl)fail("WRITE_FAILED");
          return saved;
        }
        if(!current||current.certType!==Ci.nsIX509Cert.CA_CERT)fail("BAD_CERT");
        const old=describeCA(current);
        if(!old.root||old.builtin||old.ssl||!["enable","disable"].includes(req.op))fail("CA_PROTECTED");
        const enable=req.op==="enable";
        if(old.email===enable)fail("STALE_ACCOUNT");
        if(enable){
          parseCA(Uint8Array.from(current.getRawDER()));
          if(req.confirm!==fp.replaceAll(":",""))fail("CA_MISMATCH");
        }
        db.setCertTrust(current,Ci.nsIX509Cert.CA_CERT,enable?Ci.nsIX509CertDB.TRUSTED_EMAIL:0);
        const changed=describeCA(await lookup());
        if(changed.email!==enable||changed.ssl)fail("WRITE_FAILED");
        return changed;
      }catch(e){return {problem:e.message||"IO_ERROR"};}
    }

    // Separate login namespace. Never query web passwords or account credentials.
    async function davLogin(op,ref,id,path,user,secret) {
      try {
        if(!/^[a-f0-9-]{36}$/.test(ref)||!/^https:\/\//.test(path)||!/^[-\w]{1,80}$/.test(id))return "";
        const origin="smime-dav://"+ref;
        const httpRealm="S/MIME WebDAV "+id+" "+path;
        const manager=Services.logins;
        const records=(await manager.searchLoginsAsync({origin,httpRealm}))
          .filter(l=>l.origin===origin && l.httpRealm===httpRealm);
        if(op==="store"&&!records.length&&user&&secret&&!user.includes(":")){
          const login=Cc["@mozilla.org/login-manager/loginInfo;1"].createInstance(Ci.nsILoginInfo);
          login.init(origin,null,httpRealm,user,secret,"","");
          await manager.addLoginAsync(login);
          return "ok";
        }
        if(op==="forget"){
          for(const login of records){
            if(manager.removeLoginAsync)await manager.removeLoginAsync(login);
            else manager.removeLogin(login);
          }
          return "ok";
        }
        if(op==="read"&&records.length===1){
          const login=records[0];
          const bytes=new TextEncoder().encode(login.username+":"+login.password);
          return btoa(String.fromCharCode(...bytes));
        }
      } catch {}
      return "";
    }

    async function lookupRecipient(email,all){
        if (email.length > 320 || !/^[^\s@,;<>]+@[^\s@,;<>]+$/u.test(email)) fail("INVALID_EMAIL");
        const sm = Cc["@mozilla.org/messengercompose/composesecure;1"].createInstance(Ci.nsIMsgComposeSecure);
        const selected = await timeout(new Promise(resolve => {
          sm.asyncFindCertByEmailAddr(email, {
            QueryInterface: ChromeUtils.generateQI(["nsIDoneFindCertForEmailCallback"]),
            findCertDone(address, cert) { resolve(cert ? cert.sha256Fingerprint.toUpperCase() : null); }
          });
        }), 15000);
        const matches = [];
        for (const cert of all||await getCertificates()) {
          if (!cert.getEmailAddresses().some(addr => addr.toLowerCase() === email.toLowerCase())) continue;
          const item = metadata(cert);
          const check = await verify(cert);
          matches.push({ fingerprint:item.fingerprint, starts:item.notBefore, expires:item.notAfter,
            status:item.notAfter <= Date.now() ? "expired" : item.notBefore > Date.now() ? "notYet" : check.state,
            error:check.error });
        }
        return { selected, matches };
      }
    // Read only recipient widgets. No message editor, attachment or send hooks.
    const windowsById=new Map(), tickets=new Map();
    let options={enabled:false}, sources=new Map(), stopped=false;
    const validAddress=value=>value.length<=320 && /^[^\s@,;<>]+@[^\s@,;<>]+$/u.test(value);
    function openRecipient(email){
      const win=Services.wm.getMostRecentWindow("mail:3pane");
      const tabs=win?.document.getElementById("tabmail");
      if(!tabs)return false;
      const key=Services.uuid.generateUUID().toString().slice(1,-1);
      tickets.set(key,email);
      setTimeout(()=>tickets.delete(key),30000);
      tabs.openTab("contentTab",{url:context.extension.baseURI.resolve("ui-070/index.html#settings/diagnostics/"+key)});
      win.focus();
      return true;
    }
    function consumeRecipient(key){
      const email=tickets.get(key)||"";
      tickets.delete(key);
      return email;
    }
    function composeAddresses(doc){
      const items=new Map();
      let skipped=0;
      for(const field of ["to","cc","bcc"]){
        const box=doc.getElementById(field+"AddrContainer");
        if(!box)continue;
        function add(value,final){
          if(!value?.trim())return;
          let parsed=[];
          try{parsed=MailServices.headerParser.makeFromDisplayAddress(value);}catch{}
          if(!parsed.length){skipped++;return;}
          for(const row of parsed){
            const email=(row.email||"").trim().toLowerCase();
            if(!validAddress(email)||(!final&&!email.split("@")[1].includes("."))){skipped++;continue;}
            if(!items.has(email))items.set(email,field);
          }
        }
        for(const pill of box.querySelectorAll("mail-address-pill")){
          if(pill.isMailList || pill.hasAttribute("editing")){skipped++;continue;}
          add(pill.fullAddress||pill.getAttribute("fullAddress")||pill.emailAddress,true);
        }
        add(doc.getElementById(field+"AddrInput")?.value,false);
      }
      return {items:[...items].slice(0,50),skipped:skipped+Math.max(0,items.size-50)};
    }
    function outcome(email,{selected,matches}){
      const now=Date.now();
      const chosen=matches.find(c=>c.fingerprint===selected&&c.status==="trusted");
      const catalog=(sources.get(email)||[]).filter(s=>!matches.some(m=>m.fingerprint===s.fp));
      const live=catalog.filter(s=>!s.stale);
      const valid=live.filter(s=>s.trusted&&s.from<=now&&now<s.to);
      if(chosen){
        if(valid.some(s=>s.from>chosen.starts))return "newer";
        if(chosen.expires-now<=options.days*86400000)return "soon";
        return "ready";
      }
      if(valid.length)return "source";
      if(matches.some(m=>Number(m.error)===-8179)||live.some(s=>Number(s.error)===-8179))return "issuer";
      if(matches.some(c=>c.status==="untrusted")||live.some(s=>!s.trusted&&s.from<=now&&now<s.to))return "trust";
      if(matches.some(c=>c.status==="expired")||live.some(s=>s.to<=now))return "expired";
      if(matches.length||live.length||selected)return "unusable";
      return catalog.length?"stale":"missing";
    }
    function attachCompose(win){
      if(stopped||!options.enabled||windowsById.has(win)||win.closed)return;
      const doc=win.document;
      if(doc.documentElement.getAttribute("windowtype")!=="msgcompose")return;
      const target=doc.getElementById("subject-box"), area=doc.getElementById("recipientsContainer");
      if(!target||!area)return;
      const make=(tag,style="",text="")=>{
        const el=doc.createElementNS("http://www.w3.org/1999/xhtml",tag);
        el.style.cssText=style;
        el.textContent=text;
        return el;
      };
      // Older compose headers use one grid track, newer versions share three
      // via subgrid. Never let the status text size the native label track.
      const box=make("div",`
        display:none;grid-column:1 / -1;justify-self:stretch;align-self:start;
        contain:inline-size;box-sizing:border-box;min-width:0;overflow-wrap:anywhere;
        margin:3px 8px;padding:5px 10px;border:1px solid light-dark(#bacce1,#565b68);
        border-radius:6px;color-scheme:light dark;color:light-dark(#143453,#eceff6);
        background:light-dark(#f4f8ff,#303139);font:13px/1.4 system-ui;text-align:start;
        --ok:light-dark(#096533,#85e7af);--warn:light-dark(#805100,#ffcf82);
        --bad:light-dark(#a03528,#ffada4);--info:light-dark(#075db9,#9ecaff);
      `);
      box.id="smime-sync-compose";
      target.before(box);
      const t=(pl,en)=>options.lang==="pl"?pl:(options.labels?.[en] || en);
      const action=(text,handler)=>{
        const btn=make("button","font:inherit;font-weight:600;background:light-dark(white,#40424d);color:var(--info);border:1px solid light-dark(#b5cbe3,#626876);padding:3px 9px;border-radius:4px;cursor:pointer;margin:0;white-space:normal;overflow-wrap:anywhere;max-width:100%;",text);
        btn.type="button";btn.addEventListener("click",handler);return btn;
      };
      const line="display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;";
      let revision=0,timer,expanded=false,last="",removed=false;
      function paint(results,skipped){
        const labels={
          ready:t("Zaufany · wybrany","Trusted · selected"),source:t("Certyfikat tylko w źródle","Available in source"),
          newer:t("Dostępny nowszy","Newer available"),soon:t("Wkrótce wygasa","Expires soon"),
          expired:t("Wygasł","Expired"),missing:t("Brak certyfikatu","Missing certificate"),
          issuer:t("Nieznany wystawca · NSS -8179","Unknown issuer · NSS -8179"),trust:t("Niezaufany certyfikat","Trust problem"),unusable:t("Niewybrany lub nieważny","Not selected or invalid"),
          stale:t("Nieaktualne źródło","Stale source"),error:t("Błąd sprawdzania","Check failed")
        };
        const good=results.filter(r=>["ready","newer","soon"].includes(r.status)).length;
        const notes=results.filter(r=>["newer","soon"].includes(r.status)).length;
        const unchecked=skipped+results.filter(r=>r.status==="error").length;
        const ok=good===results.length&&!unchecked;
        const head=make("div",line);
        const summary=[t("Odbiorcy z wybranym certyfikatem","Selected by Thunderbird")+" "+good+"/"+(results.length+skipped)];
        if(results.length===1)summary.push(labels[results[0].status]);
        else if(notes)summary.push(t("Uwagi","Notices")+" "+notes);
        if(unchecked)summary.push(t("Nie sprawdzono","Unchecked")+" "+unchecked);
        const title=make("span","flex:1 1 190px;font-weight:600;color:"+(ok&&!notes?"var(--ok)":ok?"var(--warn)":"var(--bad)"),summary.join(" · "));
        title.setAttribute("role","status");
        const detail=make("div","max-height:min(28vh,12em);overflow:auto;display:"+(expanded?"block":"none"));
        detail.id="smime-sync-details";
        const toggle=action("",()=>{
          expanded=!expanded;detail.style.display=expanded?"block":"none";updateToggle();
        });
        function updateToggle(){
          toggle.textContent=expanded?t("Zwiń","Collapse"):t("Szczegóły","Details");
          toggle.setAttribute("aria-expanded",String(expanded));
          toggle.setAttribute("aria-controls",detail.id);
        }
        updateToggle();
        head.append(make("strong","","S/MIME"),title,toggle,action(t("Sprawdź ponownie","Recheck"),()=>schedule(true)));
        for(const {email,field,status} of results){
          const row=make("div",line+"padding:5px 0;border-top:1px solid light-dark(#d6e1ef,#505361);");
          row.dataset.check=status==="issuer"?"trust":status;
          if(status==="issuer")row.dataset.nssError="-8179";
          const name=make("span","flex:1 1 160px;overflow-wrap:anywhere;",({to:t("Do","To"),cc:t("DW","Cc"),bcc:t("UDW","Bcc")})[field]+" · "+email);
          row.append(name,make("strong","color:"+({ready:"var(--ok)",source:"var(--info)",newer:"var(--warn)",soon:"var(--warn)"}[status]||"var(--bad)"),labels[status]),
            action(status==="ready"?t("Diagnostyka","Diagnostics"):t("Rozwiąż problem","Resolve issue"),()=>{
              if(!openRecipient(email))title.textContent=t("Otwórz główne okno Thunderbirda.","Open the main Thunderbird window.");
            }));
          detail.append(row);
        }
        if(skipped)detail.append(make("div","",t("Sprawdź niepełne adresy i listy ręcznie. Limit to 50 adresów.","Check incomplete addresses and lists manually. Limit: 50 addresses.")));
        detail.append(make("div","color:light-dark(#43586e,#cbd1dd);font-size:.92em;",t("Wynik dotyczy certyfikatów odbiorców. Nie potwierdza włączenia szyfrowania.","Recipient certificates only. This does not confirm encryption is enabled.")));
        box.replaceChildren(head,detail);
      }
      async function check({items,skipped},id){
        const results=[];
        try{
          // Index only addresses in this revision. No address cache across windows.
          const wanted=new Map(items.map(([address])=>[address,[]]));
          for(const cert of await getCertificates()){
            if(id!==revision)return;
            for(const addr of new Set(cert.getEmailAddresses().map(a=>a.toLowerCase())))
              wanted.get(addr)?.push(cert);
          }
          for(let offset=0;offset<items.length;offset+=4){
            if(id!==revision)return;
            results.push(...await Promise.all(items.slice(offset,offset+4).map(async ([email,field])=>{
              let status="error";
              try{status=outcome(email,await lookupRecipient(email,wanted.get(email)));}catch{}
              return {email,field,status};
            })));
          }
        }catch{skipped+=items.length-results.length;}
        if(id!==revision||removed)return;
        if(JSON.stringify(composeAddresses(doc))!==last){schedule(true);return;}
        paint(results,skipped);
      }
      function schedule(force=false){
        if(removed)return;
        box.style.colorScheme=["light","dark"].includes(options.theme)?options.theme:"light dark";
        box.style.fontSize=(13*(options.scale||100)/100)+"px";
        const input=composeAddresses(doc),key=JSON.stringify(input);
        if(!force&&key===last)return;
        last=key;
        clearTimeout(timer);
        const id=++revision;
        const visible=input.items.length||input.skipped;
        box.style.display=visible?"block":"none";
        box.textContent=visible?t("S/MIME · Sprawdzanie…","S/MIME · Checking…"):"";
        if(!visible){expanded=false;return;}
        timer=setTimeout(()=>check(input,id),force?30:400);
      }
      const changed=()=>schedule(),focus=()=>schedule(true);
      const observer=new win.MutationObserver(changed);
      observer.observe(area,{childList:true,subtree:true,attributes:true,attributeFilter:["fullAddress","fulladdress","emailAddress","emailaddress","editing"]});
      area.addEventListener("input",changed,true);
      win.addEventListener("focus",focus);
      function detach(){
        removed=true;revision++;clearTimeout(timer);observer.disconnect();
        area.removeEventListener("input",changed,true);
        win.removeEventListener("focus",focus);win.removeEventListener("unload",detach);
        box.remove();windowsById.delete(win);
      }
      win.addEventListener("unload",detach,{once:true});
      windowsById.set(win,{detach,focus});
      schedule();
    }
    const watcher={observe(win,topic){
      if(topic==="domwindowopened"&&options.enabled)win.addEventListener("load",()=>attachCompose(win),{once:true});
    }};
    Services.ww.registerNotification(watcher);
    context.callOnClose({close(){
      stopped=true;Services.ww.unregisterNotification(watcher);
      for(const item of windowsById.values())item.detach();
      tickets.clear();sources.clear();
    }});
    function configureCompose(config){
      options=config;sources=new Map();
      for(const s of config.rows)for(const email of s.emails){
        if(!sources.has(email))sources.set(email,[]);
        sources.get(email).push(s);
      }
      for(const item of windowsById.values())options.enabled?item.focus():item.detach();
      if(options.enabled)for(const win of Services.wm.getEnumerator("msgcompose"))attachCompose(win);
      return true;
    }
    return { smimeNative: {
      davLogin,
      caOperation,
      personal,
      assignPersonal: async request => {
        try { return await assignPersonal(request); }
        catch(error){ return {problem:error.message}; }
      },
      personalManager: async list => {
        try { return await personalManager(list); }
        catch(error){ return {problem:error.message}; }
      },
      policy: async () => policy(),
      chooseFolder,
      browse: async (root, relative) => {
        try { return await browse(root, relative); }
        catch (error) { return { code: fileError(error), dirs: [], files: 0 }; }
      },
      scanSource,
      cancel: async () => { if (activeScan) activeScan.cancelled = true; },
      inventory: async countOnly => inventory(countOnly),
      expiryDates:dateInventory,
      recipient: async email => lookupRecipient(email),
      configureCompose:async config=>configureCompose(config),
      consumeRecipient:async key=>consumeRecipient(key),
      inspectFile: async (name, base64) => {
        try { return (await parse(name, decode(name, base64))).info; }
        catch (error) {
          return { name, problem: error.message === "UNSUPPORTED" ? "unsupported" : "malformed", code: fileError(error) };
        }
      },
      importSource: async (source, relative, fingerprint) => {
        const parts = relativeParts(relative);
        if (!parts.length) fail("INVALID_PATH");
        const parent = parts.slice(0, -1).join("/");
        if ((source.excluded || []).some(folder => parent === folder || parent.startsWith(folder + "/")) ||
            !source.active || !source.folders.some(folder => folder === parent ||
            (source.recursive && (!folder || parent.startsWith(folder + "/"))))) fail("OUTSIDE_SELECTION");
        const name = parts.at(-1);
        if (!/\.cer$/i.test(name)) fail("UNSUPPORTED");
        return importCert(name, await readCertificate(childPath(rootPath(source.path), relative)), fingerprint);
      },
      importFile: async (name, base64, fingerprint) => importCert(name, decode(name, base64), fingerprint)
    } };
  }
};
