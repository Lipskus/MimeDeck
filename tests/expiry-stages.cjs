const assert=require("node:assert/strict");
const vm=require("node:vm");
const core=vm.runInNewContext(require("node:fs").readFileSync(__dirname+"/../extension/core.js","utf8")+";SyncCore");
const now=Date.UTC(2026,1,1);
const record=(days,fp="A")=>({notAfter:now+days*core.DAY,notBefore:now-100*core.DAY,fingerprint:fp,personal:true});
const cfg={expires:30,alertOwn:true,alertRecipients:false};
let ledger={};
for(const [days,stage] of [[31,0],[30,1],[29,0],[8,0],[7,2],[6,0],[1,3],[.3,0],[0,4],[-1,0],[-8,0]]){
  const r=record(days);
  const a=core.expiryPlan([r,r],cfg,ledger,now);
  assert.equal(a.fresh.length,stage?1:0);
  assert.equal(a.fresh[0]?.stage||0,stage);
  ledger=a.ledger;
}
assert.equal(Object.keys(ledger).length,0);
assert.equal(core.expiryStage(record(5),now,2),0);
assert.equal(core.expiryStage(record(2),now,2),2);
assert.equal(core.expiryStage(record(-25),now,30),0);
assert.equal(core.expiryStage({...record(10),notBefore:now+1},now,30),0);
assert.equal(core.expiryPlan([{...record(2),personal:false}],cfg,{},now).fresh.length,0);
assert.equal(core.expiryPlan([record(1),record(15,"B")],cfg,{},now).fresh.length,2);
console.log("PASS reminder thresholds and deduplication");
