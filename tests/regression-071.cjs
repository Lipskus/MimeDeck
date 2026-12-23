const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const read=name=>fs.readFileSync(__dirname+"/../extension/"+name,"utf8");
const c=vm.runInNewContext(read("core.js")+";SyncCore",{URL});
const base={name:"Test",fingerprint:"A",emails:["a@example.org"],notBefore:1,notAfter:1e11,verification:{state:"trusted"}};
const next={...base,fingerprint:"B",notBefore:2};
const untrusted={...next,verification:{state:"untrusted",error:-8179}};
const merge=(files,local=[base])=>c.mergeInventory(files,local,100,30);
const bad=merge([untrusted]);
assert.equal(bad[0].eligible,false);
const summary=c.summarize(bad);
assert.equal(summary.missing,0);assert.equal(summary.newer,0);assert.equal(summary.invalid,1);
const rows=merge([base,next,next,{...next,fingerprint:"C",emails:["b@example.org"]},{problem:"malformed"},
 {...next,fingerprint:"D",notAfter:50},{...next,fingerprint:"E",stale:true},{...next,fingerprint:"F",notBefore:101}]);
const s=c.summarize(rows);
assert.deepEqual([s.matched,s.missing,s.newer,s.invalid,s.duplicates,s.source],[1,1,1,4,1,7]);
for(const r of rows)assert.equal(r.statuses.filter(k=>["matched","missing","newer","invalid"].includes(k)).length,1);
for(const [fp,status,answer] of [["A","trusted","confirmed"],["B","trusted","different"],[null,null,"none"],["A","untrusted","uncertain"]])
 assert.equal(c.selectionState("A",{selected:fp,matches:[{fingerprint:fp,status}]}),answer);
const src=read("experiments/native.js");
const test=vm.runInNewContext(src.slice(src.indexOf("    function composeAddresses"),src.indexOf("    function attachCompose"))+";({composeAddresses,outcome})",{
 validAddress:e=>e.includes("@"),MailServices:{headerParser:{makeFromDisplayAddress:email=>[{email}]}},
 sources:new Map([["a@example.org",[{fp:"B",error:-8179}]]]),options:{days:30}});
const pills=Array.from({length:51},(_,i)=>({fullAddress:i+"@example.org",hasAttribute:()=>false}));
pills.push(pills[0],{isMailList:true});
const input=test.composeAddresses({getElementById:id=>id==="toAddrContainer"?{querySelectorAll:()=>pills}:null});
assert.equal(input.items.length,50);assert.equal(input.skipped,2);
assert.equal(test.outcome("a@example.org",{matches:[]}),"issuer");
assert.equal(test.outcome("a@example.org",{selected:"A",matches:[{fingerprint:"A",status:"trusted",expires:Date.now()+1e11}]}),"ready");
console.log("PASS inventory, selection, private CA, recipient limit, list and duplicate");
