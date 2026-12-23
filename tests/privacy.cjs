const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const core=vm.runInNewContext(fs.readFileSync(__dirname+'/../extension/core.js','utf8')+';SyncCore',{URL});
const privateValue='never-include.example.org';
const fp='EF:'.repeat(31)+'EF';
const source={id:'X',active:true,name:privateValue,path:'https://'+privateValue+'/archive/',provider:'webdav',davRef:privateValue,user:'user@'+privateValue,secret:fp};
const diagnostics={environment:{os:'WINNT',version:'162.0',name:privateValue},nss:{available:true,elapsed:1,fingerprint:fp},checks:[{source,code:'DAV_DENIED',dirs:[privateValue],elapsed:23},{source,code:privateValue}]};
const state={settings:{sources:[source],mode:'auto'},version:'0.9.0',sourceResults:[{sourceId:'X',errors:[{code:privateValue},{code:'DAV_DENIED'}]}],summary:{local:12,missing:privateValue},history:[{name:privateValue}],rows:[{fingerprint:fp}]};
for(const data of [undefined,diagnostics]){
 const report=JSON.stringify(core.supportReport(state,data));
 assert.ok(!report.includes(privateValue)&&!report.includes('EF:')&&!report.includes('davRef')&&!report.includes('https:'));
 assert.ok(report.includes('DAV_DENIED')&&report.includes('OTHER'));
}
const now=Date.now(),a={personal:true,notBefore:now-86400000,notAfter:now+86400000,fingerprint:'A'};
const settings={alertOwn:true,expires:30};
assert.equal(core.expiryPlan([{...a,historical:true}],settings,{},now).fresh.length,0);
const previous=core.expiryPlan([a],settings,{},now);
assert.equal(previous.fresh.length,1);
const muted=core.expiryPlan([{...a,historical:true}],settings,previous.ledger,now);
assert.equal(core.expiryPlan([a],settings,muted.ledger,now).fresh.length,0);
assert.equal(core.normalize({}).theme,'light');
assert.equal(core.normalize({scale:150}).scale,150);
assert.equal(core.policySettings({}, {theme:'system',scale:150}).policyErrors.length,0);
assert.ok(core.policySettings({}, {theme:'other'}).policyErrors.length);
console.log("PASS support report allowlist, historical reminders, restored alerts and theme policy");
