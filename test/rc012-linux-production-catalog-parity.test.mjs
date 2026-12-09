import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Exercise the exact Linux production filter and integrity guard in a source
// fragment, without loading host-private keys or starting the native runtime.
const source=readFileSync(new URL(
  '../src/rc012-owner-native-scoped-canary-bootstrap-linux.mjs',
  import.meta.url
),'utf8');
const begin=source.indexOf(
  '  const productionCatalog=production?coreToolCatalog.filter(item=>');
const end=source.indexOf('  const isMutation=',begin);
assert.ok(begin>=0&&end>begin,'Linux production source sequence present');
const statement=source.slice(begin,end);
const evaluate=new Function('production','coreToolCatalog','fail',
  statement+'\nreturn productionCatalog;');
const fail=code=>{throw Object.assign(new Error(code),{code});};
const check=(production,catalog)=>evaluate(production,catalog,fail);

test('Linux production refuses invalid/reserved installed Core names',()=>{
  const valid=Array.from({length:128},(_,i)=>({name:'tool_'+i}));
  assert.equal(check(true,valid).length,128);
  for(const invalid of [
    null,{}, {name:'worker.register'}, {name:'bad/tool'}, {name:''},
    {name:'x'.repeat(81)}
  ]){
    assert.throws(()=>check(true,[...valid.slice(0,127),invalid]),
      {code:'RC012_PRODUCTION_OWNER_CATALOG_INVALID'});
    assert.throws(()=>check(true,[...valid,invalid]),
      {code:'RC012_PRODUCTION_OWNER_CATALOG_INVALID'});
  }
});

test('Linux NO_GRANT canary catalog remains empty',()=>{
  assert.deepEqual(check(false,[{name:'bad/tool'}]),[]);
  assert.deepEqual(check(false,undefined),[]);
});
