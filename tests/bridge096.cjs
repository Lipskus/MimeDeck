"use strict";
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const read=name=>fs.readFileSync(__dirname+"/../extension/"+name,"utf8");
const scripts=JSON.parse(read("manifest.json")).background.scripts;
const schema=JSON.parse(read("experiments/schema.json"))[0].functions;
assert.equal(schema.length,18);
assert.deepEqual(scripts.filter(n=>read(n).includes("browser.smimeNative")),["bridge.js"]);
for(const name of scripts.filter(n=>read(n).includes("SmimeBridge.")))
  assert(scripts.indexOf("bridge.js")<scripts.indexOf(name));
const db={getCerts:async()=>[]};
const host=vm.createContext({ExtensionCommon:{ExtensionAPI:class{}},Cu:{importGlobalProperties(){}},
  ChromeUtils:{importESModule:()=>({setTimeout,clearTimeout})},Services:{appinfo:{OS:"Linux"},ww:{registerNotification(){}}},
  Cc:{"@mozilla.org/security/x509certdb;1":{getService:()=>db}},Ci:{nsIX509CertDB:{TRUSTED_EMAIL:1},nsIX509Cert:{CA_CERT:1,EMAIL_CERT:2,USER_CERT:4}},console});
vm.runInContext(read("experiments/native.js"),host);
const native=new host.smimeNative().getAPI({callOnClose(){}}).smimeNative;
assert.deepEqual(Object.keys(native).sort(),schema.map(f=>f.name).sort());
let platform;
const browser={runtime:{getBrowserInfo:async()=>({name:"Thunderbird",version:"140.0"}),getPlatformInfo:async()=>({os:platform})},
  smimeNative:Object.fromEntries(schema.map(f=>[f.name,(...args)=>[f.name,...args]]))};
const {b,env}=vm.runInNewContext(read("bridge.js")+";({b:SmimeBridge,env:runtimeEnvironment})",{browser});
const source={davRef:"ref",id:"id",path:"path"};
for(const f of schema){
  if(f.name==="davLogin")continue;
  const group=[b,...Object.values(b)].find(g=>typeof g[f.name]==="function");
  const args=f.parameters.filter(p=>!p.optional).map(p=>p.name);
  assert.deepEqual(group[f.name](...args),[f.name,...args]);
}
assert.deepEqual(b.dav.read(source,"url"),["davLogin","read","ref","id","url","",""]);
assert.deepEqual(b.dav.store(source,"u","p"),["davLogin","store","ref","id","path","u","p"]);
assert.deepEqual(b.dav.forget(source),["davLogin","forget","ref","id","path","",""]);
assert.deepEqual(b.certificates.count(),["inventory",true]);
(async()=>{
 for(const [os,label] of [["win","WINNT"],["mac","Darwin"],["linux","Linux"]]){
   platform=os;
   assert.deepEqual({...await env()},{app:"Thunderbird",version:"140.0",os:label});
 }
 assert.equal(await native.inventory(true),0);
 const inventory=vm.runInNewContext(read("experiments/native.js").split("    async function inventory(")[1].split("    function fileError")[0]
   .replace(/^/,"(async function inventory(")+")",{
    Ci:host.Ci,console,db:{isCertTrusted:()=>true},metadata:()=>({}),describe:async()=>({personal:false}),
    fields:()=>({smime:true}),getCertificates:async()=>[{certType:1},{certType:2,getEmailAddresses:()=>["a@example.org"],getRawDER:()=>[]}]
 });
 assert.equal(await inventory(true),1);
 assert.equal((await inventory()).certificates.length,1);
 assert.equal((await inventory()).authorities.length,1);
 db.getCerts=async()=>{throw Error("NSS unavailable")};
 await assert.rejects(native.inventory(true),/NSS unavailable/);
 console.log("PASS bridge, schema, runtime, DAV, NSS count and failure propagation (mock host)");
})();
