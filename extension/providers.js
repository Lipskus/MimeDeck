"use strict";
// Filesystem and OS-authenticated SMB share the native bridge.
const SourceProviders = (() => {
  const filesystem = {
    browse: (source,relative) => SmimeBridge.files.browse(source.path,relative),
    scan: source => SmimeBridge.files.scanSource(source),
    importOne: (source,location,fp) => SmimeBridge.certificates.importSource(source,location.relative,fp)
  };
  const registry = new Map([["folder",filesystem],["smb",filesystem],["https",HttpsSource],["webdav",HttpsSource]]);
  function provider(source){
    const instance=registry.get(source.provider);
    if(!instance)throw new Error("INVALID_SOURCE");
    return instance;
  }
  async function scan(source,login) {
    const start=Date.now();
    const result=await provider(source).scan(source,false,login);
    let filtered=0;
    const rows=result.rows.filter(row=>{
      if(!row.fingerprint||SyncCore.permitted(source,row))return true;
      filtered++;
      return false;
    }).map(row=>({...row,sourceId:source.id,sourceName:source.name}));
    return {...result,rows,filtered,duration:Date.now()-start};
  }
  return {provider,scan};
})();
