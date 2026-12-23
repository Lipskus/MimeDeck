const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const core=vm.runInNewContext(fs.readFileSync(__dirname+"/../extension/core.js","utf8")+";SyncCore",{URL,crypto:require("crypto").webcrypto});
const apply=p=>core.policySettings(core.normalize({mode:"auto",interval:60}),p);
const source={path:"C:\\PKI",id:"a",interval:15};
for(const policy of [null,[],{mode:"AUTO"},{interval:0},{extra:true},{startup:1},{sources:[source,source]},{sources:[{...source,folders:["../other"]}]},{sources:[{...source,domains:42}]},{ca:{auto:true,pins:[]}},{ca:{pins:["GG"]}},{sources:[{path:"relative"}]}]){
 const r=apply(policy);
 assert.ok(r.policyErrors.length,JSON.stringify(policy));
 assert.equal(r.settings.mode,"audit");
 assert.equal(r.settings.scheduled,false);
}
const p=apply({sources:[source,{path:"\\\\host\\share"},{provider:"https",path:"https://example.org/index.json"}],interval:30,ca:{folder:"C:\\PKI",auto:true,pins:["ab".repeat(32)]}});
assert.equal(p.policyErrors.length,0,JSON.stringify(p.policyErrors));
assert.equal(core.rules(p.settings,p.settings.sources[0],p.locked).interval,30);
assert.equal(p.settings.sources[1].provider,"smb");
console.log("PASS strict managed policy validation and effective rules");
