"use strict";
// One public certificate or a bounded flat list on the same HTTPS origin.
const HttpsSource = (() => {
  const running = new Set();
  async function get(url, limit, signal, auth, propfind=false) {
    if(!await browser.permissions.contains({origins:[SyncCore.hostPattern(url)]}))throw new Error("HTTPS_PERMISSION");
    const options=auth ? {headers:{Authorization:auth}} : {};
    if(propfind){
      options.method="PROPFIND";
      options.headers.Depth="1";
      options.headers["Content-Type"]="application/xml; charset=utf-8";
      options.body='<propfind xmlns="DAV:"><prop><resourcetype/></prop></propfind>';
    }
    const response = await fetch(url, {...options,credentials:"omit", cache:"no-store",
      redirect:"error", referrerPolicy:"no-referrer", signal});
    if (response.status !== (propfind?207:200) || !response.body) {
      await response.body?.cancel();
      throw new Error(response.status===404 ? "HTTPS_MISSING" :
        [401,403].includes(response.status) ? (auth?"DAV_DENIED":"HTTPS_DENIED") : "HTTPS_FAILED");
    }
    const reader = response.body.getReader();
    const data = new Uint8Array(limit);
    let offset=0;
    try {
      if(Number(response.headers.get("content-length"))>limit)throw new Error("FILE_LIMIT");
      for (;;) {
        const {done,value}=await reader.read();
        if(done)break;
        if(offset+value.length>limit)throw new Error("FILE_LIMIT");
        data.set(value,offset);
        offset+=value.length;
      }
    } finally { await reader.cancel().catch(()=>{}); }
    return data.subarray(0,offset);
  }
  async function connection(source,login) {
    if(source.provider!=="webdav")return {url:SyncCore.httpsURL(source.path)};
    const url=SyncCore.davURL(source.path);
    if(!await browser.permissions.contains({origins:[SyncCore.hostPattern(url)]}))throw new Error("HTTPS_PERMISSION");
    let value;
    if(login){
      if(!login.user||!login.secret||login.user.includes(":")||login.user.length>256||login.secret.length>2048||
         /[\r\n\0]/.test(login.user+login.secret))throw new Error("DAV_LOGIN");
      value=btoa(String.fromCharCode(...new TextEncoder().encode(login.user+":"+login.secret)));
    }else if(source.davRef){
      value=await SmimeBridge.dav.read(source,url.href);
    }
    if(!value)throw new Error("DAV_LOGIN");
    return {url,auth:"Basic "+value};
  }
  async function davList(url,signal,auth){
    const data=await get(url,524288,signal,auth,true);
    const xml=new TextDecoder().decode(data);
    if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw new Error("DAV_XML");
    const root=new DOMParser().parseFromString(xml,"application/xml").documentElement;
    const children=(node,name)=>Array.from(node.children).filter(e=>e.namespaceURI==="DAV:"&&e.localName===name);
    if(root.namespaceURI!=="DAV:"||root.localName!=="multistatus")throw new Error("DAV_XML");
    const files=new Set();
    const responses=children(root,"response");
    if(!responses.length)throw new Error("DAV_XML");
    for(const entry of responses){
      const href=children(entry,"href")[0]?.textContent.trim();
      if(!href||/[\\?#]|%2f|%5c/i.test(href))throw new Error("DAV_XML");
      let target;
      try{target=new URL(href,url);}catch{throw new Error("DAV_XML");}
      if(target.origin!==url.origin||target.username||target.password)throw new Error("DAV_XML");
      const status=children(entry,"status")[0]?.textContent;
      const props=children(entry,"propstat").filter(p=>/\s2\d\d\b/.test(children(p,"status")[0]?.textContent||""));
      if((status&&!/\s2\d\d\b/.test(status))||(!status&&!props.length))throw new Error("DAV_XML");
      if(target.pathname===url.pathname||target.pathname+"/"===url.pathname)continue;
      if(!target.pathname.startsWith(url.pathname))throw new Error("DAV_XML");
      if(target.pathname.endsWith("/")||props.some(p=>p.getElementsByTagNameNS("DAV:","collection").length))continue;
      let name;
      try{name=decodeURIComponent(target.pathname.slice(url.pathname.length));}catch{throw new Error("DAV_XML");}
      if(!/\.cer$/i.test(name))continue;
      if(!davName(name))throw new Error("DAV_XML");
      files.add(name);
      if(files.size>100)throw new Error("REMOTE_LIMIT");
    }
    return [...files];
  }
  function davName(name){
    return typeof name==="string"&&name.length<=255&&/\.cer$/i.test(name)&&!/[\\/%?#\x00-\x1f]/.test(name);
  }
  async function list(url,signal,auth) {
    if(auth)return davList(url,signal,auth);
    if(url.pathname.endsWith("/index.json")){
      const bytes=await get(url,32768,signal);
      let files;
      try { files=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)).files; }
      catch { throw new Error("HTTPS_INDEX"); }
      if(Array.isArray(files)&&files.length>100)throw new Error("REMOTE_LIMIT");
      if(!Array.isArray(files)||new Set(files).size!==files.length||
        files.some(name=>!SyncCore.cerName(name)))throw new Error("HTTPS_INDEX");
      return files;
    }
    return [url.pathname.split("/").pop()];
  }
  async function certificate(url,name,signal,auth) {
    const bytes=await get(new URL(auth?encodeURIComponent(name):name,url),262144,signal,auth);
    let binary="";
    for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(binary);
  }
  function code(e,signal){
    if(signal.aborted)return "TIMEOUT";
    return /^(HTTPS_(INDEX|PERMISSION|MISSING|DENIED|FAILED|URL)|DAV_(LOGIN|DENIED|XML|URL)|REMOTE_LIMIT|FILE_LIMIT)$/.test(e.message)?e.message:"HTTPS_FAILED";
  }
  async function bounded(operation,tracked=true) {
    const c=new AbortController();
    if(tracked)running.add(c);
    const timer=setTimeout(()=>c.abort(),30000);
    try {return await operation(c.signal);}
    finally {clearTimeout(timer);running.delete(c);}
  }
  function scan(source,checkOnly=false,login) {
    return bounded(async signal=>{
      const rows=[],errors=[];
      let count=0;
      try {
        const {url,auth}=await connection(source,login);
        const files=await list(url,signal,auth);
        count=files.length;
        for(const name of files){
          if(checkOnly && (auth||url.pathname.endsWith("/index.json")))break;
          try {
            const base64=await certificate(url,name,signal,auth);
            const info=await SmimeBridge.certificates.inspectFile(name,base64);
            rows.push({...info,relative:name,file:name});
            if(checkOnly&&info.problem)errors.push({relative:name,code:info.code||"MALFORMED"});
          } catch(e) {
            errors.push({relative:name,code:code(e,signal)});
            if(signal.aborted||e.message==="DAV_DENIED")break;
          }
        }
      } catch(e) {errors.push({relative:"",code:code(e,signal)});}
      return {rows,errors,count,cancelled:signal.aborted && signal.reason==="cancel"};
    },!checkOnly);
  }
  async function browse(source) {
    const result=await scan(source,true);
    return {dirs:[],files:result.count,code:result.errors[0]?.code};
  }
  function importOne(source,location,fp){
    return bounded(async signal=>{
      const {url,auth}=await connection(source);
      const name=location.relative;
      if(!source.active || !(auth?davName(name):SyncCore.cerName(name)))throw new Error("OUTSIDE_SELECTION");
      let data;
      try {
        if(!(await list(url,signal,auth)).includes(name))throw new Error("HTTPS_MISSING");
        data=await certificate(url,name,signal,auth);
      } catch(e) {throw new Error(code(e,signal));}
      // Native bridge requires the previewed SHA-256 and checks NSS trust again.
      return SmimeBridge.certificates.importFile(name,data,fp);
    });
  }
  return {scan,browse,importOne,cancel:()=>running.forEach(c=>c.abort("cancel"))};
})();
