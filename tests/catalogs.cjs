const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const read=file=>fs.readFileSync(__dirname+'/../extension/'+file,'utf8');
const {catalogs,translate,composeLabels,core}=vm.runInNewContext(read("core.js")+'\n'+read("translations.js")+'\n;({catalogs,translate,composeLabels,core:SyncCore})');
for(const l of Object.keys(core.LANGUAGES)){
  assert(JSON.parse(read('_locales/'+l+'/messages.json')).extensionDescription.message);
  assert.equal(core.normalize({language:l}).language,l);
  assert.equal(core.policySettings(core.normalize(),{language:l}).settings.language,l);
  if(l==='pl'||l==='en') continue;
  assert.deepEqual(Object.keys(catalogs[l]).sort(),Object.keys(catalogs.de).sort());
  for(const v of Object.values(catalogs[l]))assert(v.trim()&&!/[▁�]/u.test(v),v);
  for(const m of read('experiments/native.js').matchAll(/\bt\("[^"]*",\s*"([^"]+)"\)/g))assert(composeLabels(l)[m[1]]);
  for(const file of fs.readdirSync(__dirname+'/../extension/ui-070').filter(n=>n.endsWith('.js'))){
    for(const m of read('ui-070/'+file).matchAll(/\btr\(\s*("(?:[^"\\]|\\.)*")\s*,\s*("(?:[^"\\]|\\.)*")/g)){
      const [pl,en]=m.slice(1).map(JSON.parse);
      if(pl!==en) assert(Object.hasOwn(catalogs[l],en),l+' '+en);
    }
  }
  assert.equal(translate(l,'polski','fallback'),'fallback');
  new Intl.DateTimeFormat(translate(l,'pl-PL','en-GB')).format(0);
}
console.log('PASS languages, policy, compose, translations and formatting');
