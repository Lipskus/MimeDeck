const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const script=fs.readFileSync(__dirname+'/../extension/background.js','utf8');
const sources=[
 {id:'late',rule:{scheduled:true,interval:10}},
 {id:'healthy',rule:{scheduled:true,interval:60}},
 {id:'failed',rule:{scheduled:true,interval:10}},
 {id:'off',rule:{scheduled:false,interval:10}}
];
let tick,queued,now=0;
const dueSources=new Set();
const mock={Date:{now:()=>now},window:{addEventListener(){}},setInterval:f=>tick=f,
 setTimeout:f=>queued=f,clearTimeout(){},job:null,settingsWrite:false,ready:Promise.resolve(),
 configuration:async()=>({}),runtimeSources:()=>sources,drainDue:async()=>{},dueSources,
 SyncCore:{delayMinutes:r=>r.interval},scopedSnapshot:()=>({results:sources.map(s=>({sourceId:s.id,time:s.id==='failed'?now:0,failures:s.id==='failed'?1:0}))})};
const recover=vm.runInNewContext(script.slice(script.indexOf('let wakeTimer'),script.indexOf('let composeVersion'))+';recoverSources',mock);
(async()=>{
 now=60000;tick();assert.equal(queued,undefined);
 now=1200000;tick();assert.equal(typeof queued,'function');
 queued();await new Promise(r=>setImmediate(r));assert.deepEqual([...dueSources],['late']);
 dueSources.clear();await recover(true);assert.deepEqual([...dueSources],['late','failed']);
 console.log('PASS simulated resume, online retry, disabled and healthy sources');
})().catch(err=>{console.error(err);process.exitCode=1;});
