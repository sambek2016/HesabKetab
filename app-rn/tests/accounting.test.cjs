const test=require('node:test');
const assert=require('node:assert/strict');
const {calculateWeightedFxProfit}=require('../.test-build/accounting.js');
const trade=(id,direction,currency_code,foreign_amount,exchange_rate,date='2026-12-06')=>({id,direction,currency_code,foreign_amount,exchange_rate,date});

test('simple sale uses average cost from earlier buy',()=>{
 const result=calculateWeightedFxProfit([trade(1,'BUY','PKR',100,280),trade(2,'SELL','PKR',40,285)],'');
 assert.deepEqual(result,[{currency_code:'PKR',counter_currency_code:'AFN',profit:200,matchedAmount:40,unmatchedAmount:0}]);
});
test('multiple buys calculate weighted average cost',()=>{
 const result=calculateWeightedFxProfit([trade(1,'BUY','PKR',100,280),trade(2,'BUY','PKR',100,300),trade(3,'SELL','PKR',150,295)],'');
 assert.deepEqual(result,[{currency_code:'PKR',counter_currency_code:'AFN',profit:750,matchedAmount:150,unmatchedAmount:0}]);
});
test('sale without prior stock is flagged and earns no matched profit',()=>{
 const result=calculateWeightedFxProfit([trade(1,'SELL','PKR',60,300),trade(2,'BUY','PKR',100,280),trade(3,'SELL','PKR',20,290)],'');
 assert.deepEqual(result,[{currency_code:'PKR',counter_currency_code:'AFN',profit:200,matchedAmount:20,unmatchedAmount:60}]);
});
test('period filters sales but preserves earlier inventory cost',()=>{
 const result=calculateWeightedFxProfit([trade(1,'BUY','USD',100,70,'2026-11-01'),trade(2,'SELL','USD',20,75,'2026-12-05'),trade(3,'SELL','USD',10,74,'2026-11-20')],'2026-12');
 assert.deepEqual(result,[{currency_code:'USD',counter_currency_code:'AFN',profit:100,matchedAmount:20,unmatchedAmount:0}]);
});
test('currencies keep separate inventory',()=>{
 const result=calculateWeightedFxProfit([trade(1,'BUY','PKR',100,280),trade(2,'SELL','USD',10,80),trade(3,'SELL','PKR',10,290)],'');
 assert.deepEqual(result,[{currency_code:'PKR',counter_currency_code:'AFN',profit:100,matchedAmount:10,unmatchedAmount:0},{currency_code:'USD',counter_currency_code:'AFN',profit:0,matchedAmount:0,unmatchedAmount:10}]);
});


test('currency pairs keep separate inventory and report profit in counter currency',()=>{
 const rows=[
  {id:1,direction:'BUY',currency_code:'USD',counter_currency_code:'PKR',foreign_amount:10,exchange_rate:0.25,date:'2026-12-01'},
  {id:2,direction:'SELL',currency_code:'USD',counter_currency_code:'PKR',foreign_amount:4,exchange_rate:0.2,date:'2026-12-05'},
  {id:3,direction:'BUY',currency_code:'USD',counter_currency_code:'AFN',foreign_amount:10,exchange_rate:70,date:'2026-12-01'},
  {id:4,direction:'SELL',currency_code:'USD',counter_currency_code:'AFN',foreign_amount:4,exchange_rate:72,date:'2026-12-05'}
 ];
 const result=calculateWeightedFxProfit(rows,'2026-12-01','2026-12-31');
 assert.deepEqual(result,[
  {currency_code:'USD',counter_currency_code:'AFN',profit:8,matchedAmount:4,unmatchedAmount:0},
  {currency_code:'USD',counter_currency_code:'PKR',profit:4,matchedAmount:4,unmatchedAmount:0}
 ]);
});

const {runBidirectionalSync}=require('../.test-build/sync-orchestrator.js');

test('failed local upload does not block server pull and local merge',async()=>{
 const calls=[];
 const result=await runBidirectionalSync(
  async()=>{calls.push('upload');throw new Error('blocked outbox item');},
  async()=>{calls.push('pull');return true;},
  async()=>{calls.push('merge');return true;}
 );
 assert.deepEqual(calls,['upload','pull','merge']);
 assert.equal(result.pullSucceeded,true);
 assert.equal(result.mergeSucceeded,true);
 assert.match(result.uploadError.message,/blocked outbox item/);
});

test('failed server pull does not attempt merge',async()=>{
 const calls=[];
 const result=await runBidirectionalSync(
  async()=>{calls.push('upload');},
  async()=>{calls.push('pull');return false;},
  async()=>{calls.push('merge');return true;}
 );
 assert.deepEqual(calls,['upload','pull']);
 assert.equal(result.pullSucceeded,false);
 assert.equal(result.mergeSucceeded,false);
 assert.equal(result.uploadError,null);
});

test('successful upload, pull and merge complete normally',async()=>{
 const calls=[];
 const result=await runBidirectionalSync(
  async()=>{calls.push('upload');},
  async()=>{calls.push('pull');return true;},
  async()=>{calls.push('merge');return true;}
 );
 assert.deepEqual(calls,['upload','pull','merge']);
 assert.equal(result.pullSucceeded,true);
 assert.equal(result.mergeSucceeded,true);
 assert.equal(result.uploadError,null);
});


test('daily close carries previous counted cash forward, not the unreconciled book total',()=>{
 const {calculateDailySystemClosing}=require('../.test-build/accounting.js');
 assert.equal(calculateDailySystemClosing(1300,1000,900),1200);
 assert.equal(calculateDailySystemClosing(1300,1000,1100),1400);
 assert.equal(calculateDailySystemClosing(1300,null,null),1300);
});


test('counter-currency conversion follows the displayed rate convention for AFN and cross-currency pairs',()=>{
 const {calculateCounterAmount}=require('../.test-build/accounting.js');
 assert.equal(calculateCounterAmount(10,70,'USD','AFN'),700);
 assert.equal(calculateCounterAmount(2800,280,'PKR','USD'),10);
 assert.equal(calculateCounterAmount(100,0.25,'USD','PKR'),400);
 assert.equal(calculateCounterAmount(700,0.25,'AFN','PKR'),2800);
});

const {
  LEGACY_DATABASE_NAME,
  createVerifiedCenterNamespace,
  getLocalDatabaseName,
  decideOutboxUploadNamespace,
}=require('../.test-build/center-isolation.js');

const centerA='11111111-1111-4111-8111-111111111111';
const centerB='22222222-2222-4222-8222-222222222222';
const managerA={user_id:'manager-a',center_id:centerA,is_active:true};
const managerB={user_id:'manager-b',center_id:centerB,is_active:true};

test('legacy database name remains unchanged and fixed',()=>{
 assert.equal(getLocalDatabaseName({kind:'legacy',key:'legacy'}),LEGACY_DATABASE_NAME);
 assert.equal(LEGACY_DATABASE_NAME,'hesab-ketab-rn.db');
});

test('center database names are derived only from valid server profile UUIDs',()=>{
 const namespace=createVerifiedCenterNamespace(managerA,'manager-a');
 assert.deepEqual(namespace,{kind:'center',key:'center:'+centerA,centerId:centerA});
 assert.equal(getLocalDatabaseName(namespace),'hesab-ketab-center-'+centerA+'.db');
 assert.equal(createVerifiedCenterNamespace(managerA,'manager-b'),null);
 assert.equal(createVerifiedCenterNamespace({...managerA,is_active:false},'manager-a'),null);
 assert.equal(createVerifiedCenterNamespace({...managerA,center_id:'not-a-uuid'},'manager-a'),null);
 assert.equal(createVerifiedCenterNamespace(null,'manager-a'),null);
});

test('legacy outbox rows remain legacy-only and cannot replay into a new center',()=>{
 const legacy={kind:'legacy',key:'legacy'};
 assert.deepEqual(decideOutboxUploadNamespace(null,legacy),{allowed:true,namespaceKey:'legacy'});
 assert.deepEqual(decideOutboxUploadNamespace(centerA,legacy),{allowed:false,reason:'center_row_in_legacy'});
 const newCenter=createVerifiedCenterNamespace(managerA,'manager-a');
 assert.deepEqual(decideOutboxUploadNamespace(null,newCenter),{allowed:false,reason:'legacy_row_in_center'});
});

test('a center outbox row can upload only within its exact center namespace',()=>{
 const namespaceA=createVerifiedCenterNamespace(managerA,'manager-a');
 assert.deepEqual(decideOutboxUploadNamespace(centerA,namespaceA),{allowed:true,namespaceKey:'center:'+centerA});
 assert.deepEqual(decideOutboxUploadNamespace(centerB,namespaceA),{allowed:false,reason:'center_mismatch'});
 const namespaceB=createVerifiedCenterNamespace(managerB,'manager-b');
 assert.deepEqual(decideOutboxUploadNamespace(centerB,namespaceB),{allowed:true,namespaceKey:'center:'+centerB});
});

test('missing or inconsistent namespace fails closed',()=>{
 assert.deepEqual(decideOutboxUploadNamespace(centerA,null),{allowed:false,reason:'missing_center_context'});
 assert.deepEqual(decideOutboxUploadNamespace(centerA,{kind:'center',key:'center:'+centerB,centerId:centerA}),{allowed:false,reason:'missing_center_context'});
});


const {getAccountScopedSecureKey}=require('../.test-build/center-isolation.js');

test('legacy secure-store keys remain unchanged for backward compatibility',()=>{
 assert.equal(getAccountScopedSecureKey('hesab-ketab-offline-profile-v1','legacy-admin',{kind:'legacy',key:'legacy'}),'hesab-ketab-offline-profile-v1');
});

test('new center secure-store keys are isolated by center and user',()=>{
 const nsA=createVerifiedCenterNamespace(managerA,'manager-a');
 const nsB=createVerifiedCenterNamespace(managerB,'manager-b');
 const keyA=getAccountScopedSecureKey('offline-profile','manager-a',nsA);
 const keyB=getAccountScopedSecureKey('offline-profile','manager-b',nsB);
 assert.notEqual(keyA,keyB);
 assert.match(keyA,/center:11111111-1111-4111-8111-111111111111:user:manager-a/);
 assert.throws(()=>getAccountScopedSecureKey('offline-profile','',{kind:'legacy',key:'legacy'}),/Missing/);
});


test('center namespace rejects malformed runtime values and forged namespace keys',()=>{
 assert.equal(createVerifiedCenterNamespace({user_id:'manager-a',center_id:42,is_active:true},'manager-a'),null);
 assert.equal(createVerifiedCenterNamespace({user_id:'manager-a',center_id:centerA,is_active:1},'manager-a'),null);
 assert.throws(()=>getLocalDatabaseName({kind:'center',key:'center:'+centerB,centerId:centerA}),/Invalid/);
 assert.deepEqual(
  decideOutboxUploadNamespace(centerA,{kind:'center',key:'center:'+centerB,centerId:centerA}),
  {allowed:false,reason:'missing_center_context'}
 );
});

test('center UUID matching is case-insensitive but row values must be strings',()=>{
 const namespace=createVerifiedCenterNamespace(managerA,'manager-a');
 assert.deepEqual(
  decideOutboxUploadNamespace(centerA.toUpperCase(),namespace),
  {allowed:true,namespaceKey:'center:'+centerA}
 );
 assert.deepEqual(
  decideOutboxUploadNamespace(123,namespace),
  {allowed:false,reason:'center_mismatch'}
 );
});

test('legacy namespace rejects a forged key instead of silently selecting legacy storage',()=>{
 assert.throws(()=>getLocalDatabaseName({kind:'legacy',key:'other'}),/Invalid/);
 assert.deepEqual(
  decideOutboxUploadNamespace(null,{kind:'legacy',key:'other'}),
  {allowed:false,reason:'missing_center_context'}
 );
});
