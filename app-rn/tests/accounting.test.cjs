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

const fs=require('node:fs');
const path=require('node:path');

test('editing a forwarded remittance reads only the original remittance commission, not forwarded broker fee',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes("description='کارمزد صراف حواله ارسالی' LIMIT 1"),'edit form must read only the original remittance commission');
 assert.ok(!app.includes("description LIKE 'کارمزد صراف حواله%' LIMIT 1"),'edit form must not treat forwarded broker commission as original commission');
});

test('editing a forwarded pending remittance preserves its forwarded broker ledger entries',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes("DELETE FROM broker_ledger WHERE remittance_id=? AND description NOT LIKE 'حواله پاس‌شده به صراف%' AND description NOT LIKE 'کارمزد صراف حواله پاس‌شده%'"),'editing must remove stale base remittance rows without deleting forwarded broker principal/fee entries');
});

test('forwarded incoming payouts are excluded from center cash exactly once in the migration',()=>{
 const root=path.resolve(__dirname,'../..');
 const original=fs.readFileSync(path.join(root,'supabase/migrations/0056_center_cash_excludes_employee_and_broker_activity.sql'),'utf8');
 const migration=fs.readFileSync(path.join(root,'supabase/migrations/20261221120000_center_cash_excludes_forwarded_incoming_remittances.sql'),'utf8');
 const addedPredicate="        -- A forwarded incoming payout is physically paid by the forwarded broker;\n        -- get_broker_physical_cash_balances() already deducts it from that broker.\n        and coalesce(nullif(r.payload->>'forwarded_broker_uuid',''),'') = ''\n";
 assert.ok(migration.includes(addedPredicate),'forwarded broker exclusion predicate is missing');
 assert.equal((migration.match(/forwarded_broker_uuid/g)||[]).length,1,'predicate must occur exactly once');
 assert.ok(migration.includes("and r.payload->>'status' = 'PAID'\n        and r.payload->>'direction' = 'INCOMING'\n"+addedPredicate+"        and r.payload->>'payment_currency_code' = c.code"),'predicate must scope only the paid incoming payout deduction');
 assert.equal(migration.replace(addedPredicate,''),original,'migration must preserve the prior cash function apart from the targeted predicate');
 assert.match(migration,/SECURITY DEFINER/i);
 assert.match(migration,/SET search_path TO ''/i);
});


const {auditRemittanceTerminalPostings}=require('../.test-build/accounting.js');
const paidOutgoing={
 status:'PAID',direction:'OUTGOING',broker_id:7,broker_fee:3,
 broker_fee_currency_code:'USD',currency_code:'AFN',payment_amount:0,
 payment_currency_code:'AFN',amount:100,date:'2026-12-22',actual:[]
};

test('offline remittance terminal transition rechecks pending status atomically before audit or ledger postings',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('if(isLocalOnlyMode){',app.indexOf('const changeStatus=async(r:Remittance'));
 const end=app.indexOf('  let serverPayload:',start);
 assert.ok(start>=0&&end>start,'local terminal transition block must exist');
 const block=app.slice(start,end);
 const guard=block.indexOf("SELECT status FROM remittances WHERE id=?");
 const conditional=block.indexOf("WHERE id=? AND status=\\'PENDING\\'");
 const audit=block.indexOf("INSERT INTO audit_logs");
 const brokerPosting=block.indexOf("INSERT INTO broker_ledger");
 assert.ok(guard>=0&&conditional>guard,'local transition must re-read and conditionally update only a pending row inside the transaction');
 assert.ok(block.includes('transition.changes!==1'),'a lost concurrent transition must abort');
 assert.ok(audit>conditional&&brokerPosting>conditional,'audit and ledger postings must happen only after the guarded transition succeeds');
});

test('paid outgoing remittance audit identifies missing commission without inventing base postings',()=>{
 const audit=auditRemittanceTerminalPostings(paidOutgoing);
 assert.deepEqual(audit.missing,[{broker_id:7,currency_code:'USD',amount:3,description:'کارمزد صراف حواله ارسالی',date:'2026-12-22'}]);
 assert.deepEqual(audit.mismatched,[]);
 assert.deepEqual(audit.duplicates,[]);
});
test('paid incoming remittance audit expects a negative payout on forwarded broker in payout currency',()=>{
 const audit=auditRemittanceTerminalPostings({
  ...paidOutgoing,status:'PAID',direction:'INCOMING',broker_id:4,forwarded_broker_id:9,
  broker_fee:0,payment_amount:850,payment_currency_code:'PKR',currency_code:'USD',amount:10
 });
 assert.deepEqual(audit.missing,[{broker_id:9,currency_code:'PKR',amount:-850,description:'پرداخت حواله دریافتی به گیرنده',date:'2026-12-22'}]);
});
test('terminal posting audit distinguishes wrong semantic values from missing and duplicate rows',()=>{
 const expected={broker_id:7,currency_code:'USD',amount:3,description:'کارمزد صراف حواله ارسالی',date:'2026-12-22'};
 const mismatch=auditRemittanceTerminalPostings({...paidOutgoing,actual:[{...expected,amount:30}]});
 assert.equal(mismatch.missing.length,0);
 assert.equal(mismatch.mismatched.length,1);
 const duplicate=auditRemittanceTerminalPostings({...paidOutgoing,actual:[expected,{...expected}]});
 assert.equal(duplicate.duplicates.length,1);
 assert.equal(duplicate.duplicates[0].actual.length,2);
});
test('pending and cancelled remittances do not expect paid-only postings',()=>{
 for(const status of ['PENDING','CANCELLED']){
  const audit=auditRemittanceTerminalPostings({...paidOutgoing,status});
  assert.deepEqual(audit,{missing:[],mismatched:[],duplicates:[]});
 }
});


test('terminal posting audit reports a conflicting extra row even when one exact row exists',()=>{
 const expected={broker_id:7,currency_code:'USD',amount:3,description:'کارمزد صراف حواله ارسالی',date:'2026-12-22'};
 const audit=auditRemittanceTerminalPostings({...paidOutgoing,actual:[expected,{...expected,broker_id:8}]});
 assert.equal(audit.missing.length,0);
 assert.equal(audit.duplicates.length,0);
 assert.equal(audit.mismatched.length,1);
 assert.deepEqual(audit.mismatched[0].actual,[{...expected,broker_id:8}]);
});

test('cloud merge runs the read-only terminal audit after tombstone processing',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const mergeStart=app.indexOf('const mergeCloudInbox=async');
 const tombstoneLoop=app.indexOf('for(const table of [...order].reverse())',mergeStart);
 const auditCall=app.indexOf('auditRemittanceTerminalPostings({...remittance,actual:',mergeStart);
 const mergeSuccess=app.indexOf('setSyncMessage((activeLanguage',auditCall);
 assert.ok(mergeStart>=0&&tombstoneLoop>mergeStart&&auditCall>tombstoneLoop&&mergeSuccess>auditCall,'audit must run after the complete table/tombstone merge and before merge success');
 assert.ok(app.includes('no financial rows were changed')||app.includes('هیچ گردش مالی تغییر نکرد'),'audit warning must explicitly state that it does not mutate ledger rows');
});


test('broker transfers use NULL remittance identity and legacy zero rows are migrated and requeued',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes('remittance_id INTEGER,currency_code TEXT NOT NULL'),'rebuilt broker ledger must allow standalone rows');
 assert.ok(app.includes('NULLIF(remittance_id,0)'),'legacy transfer sentinel must be converted to NULL');
 assert.ok(app.includes('WHERE remittance_id=0'),'legacy standalone rows must be identified');
 assert.ok(app.includes("VALUES(?,NULL,?,?,?,?)"),'new transfer legs must use NULL remittance_id');
 assert.ok(app.includes("VALUES('broker_ledger',?,'upsert',?,CURRENT_TIMESTAMP)"),'converted transfer legs must be queued for cloud upload');
});


test('standalone conversion defaults to no Supabase client unless the server phase is explicitly enabled',()=>{
 const root=path.resolve(__dirname,'../..');
 const module=fs.readFileSync(path.join(root,'app-rn','supabase.ts'),'utf8');
 assert.ok(module.includes("process.env.EXPO_PUBLIC_LOCAL_ONLY !== 'false'"),'local-only must be the default on the conversion branch');
 assert.ok(module.includes('!isLocalOnlyMode && SUPABASE_PUBLISHABLE_KEY'),'Supabase client creation must be disabled in local-only mode');
});

test('local-only owner mode is distinct from server auth and cannot invoke cloud sync',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes("id:'local-only-owner',email:'local@device.invalid'"),'standalone mode must use a device-local identity');
 assert.ok(app.includes('if(session.localOnly){setProfile('),'local profile must not depend on a cached server profile');
 assert.ok(app.includes('if(session.localOnly){setDeviceState(\'approved\')'),'local-only identity must not be treated as a server-approved device');
 assert.ok(app.includes('value={isLocalOnlyMode?null:syncNow}'),'cloud sync action must be unavailable in standalone mode');
 assert.ok(app.includes("setCurrentUserId('local-only-owner')")&&app.includes("setIsAdmin(true)"),'local shell must expose local manager permissions');
});

test('server-only admin and support destinations are hidden in standalone mode',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes("...(!isLocalOnlyMode&&isAdmin?[{key:'inbox'"),'cloud inbox must be hidden');
 assert.ok(app.includes("...(!isLocalOnlyMode?[{key:'support'"),'remote support tickets must be hidden');
 assert.ok(app.includes("...(!isLocalOnlyMode&&isAdmin?[{key:'devices'"),'device administration must be hidden');
});

test('local-only cash opening and counted closing are saved locally, not blocked',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes('disabled={openingBusy||openingRegistered||!openingAmount.trim()}'),'opening save must be available in local-only mode');
 assert.ok(app.includes('disabled={closingBusy||!closingCounted.trim()}'),'counted closing save must be available in local-only mode');
 assert.ok(app.includes("'OPENING',amount,'افتتاحیهٔ محلی'"),'opening must be persisted to the local cash count table');
 assert.ok(app.includes("'CLOSING',counted,closingNote.trim()||null"),'counted closing must be persisted locally');
 assert.ok(app.includes('بیلانس سیستمی و اختلاف تا تکمیل دفتر گردش نقد محاسبه نمی‌شوند'),'the UI must not present a fabricated system balance or variance');
});


test('customer and remittance photos are copied into device storage in local-only mode',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes("async function storeLocalMedia(uri:string,folder:string,extension:string)"),'local media copier must exist');
 assert.ok(app.includes("if(isLocalOnlyMode)return storeLocalMedia(uri,'customers',ext)"),'customer photos must not require remote storage');
 assert.ok(app.includes("if(isLocalOnlyMode)return storeLocalMedia(uri,folder,ext)"),'remittance receipt and receiver ID photos must use device storage');
 assert.ok(app.includes("if(!isLocalOnlyMode&&(!onRefreshFromCloud||!(await onRefreshFromCloud())))"),'local photo save must not require a cloud refresh');
});


test('new remittances receive collision-checked device-local numbers without a server',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes("const prefix='LOCAL-'+localBrokerId+'-'"),'offline remittances must use a distinct local number namespace');
 assert.ok(app.includes("while(used.has(prefix+String(sequence).padStart(6,'0')))sequence++"),'offline number generation must check existing local numbers');
 assert.ok(app.includes("if(isLocalOnlyMode){\n      const localBrokerId=Number(brokerId)||0;"),'local numbering must be used only in standalone mode');
});


test('standalone home navigation defers retail products and invoices',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes("(!isLocalOnlyMode||!['products','invoices'].includes(item.key))"),'local home must expose exchange-house modules only');
 assert.ok(app.includes("{isLocalOnlyMode?'مدیر محلی':isAdmin?'مدیر اصلی':'کارمند'}"),'local identity must be labelled as a local manager');
});


test('local cash opening and counted daily closing persist on-device without server RPCs',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes('CREATE TABLE IF NOT EXISTS local_cash_counts'),'local cash count table must be created in SQLite initialization');
 assert.ok(app.includes("record_type TEXT NOT NULL CHECK(record_type IN ('OPENING','CLOSING'))"),'opening and closing records must be distinguished');
 assert.ok(app.includes("'OPENING',amount,'افتتاحیهٔ محلی'"),'local opening must be stored in SQLite');
 assert.ok(app.includes("'CLOSING',counted,closingNote.trim()||null"),'counted close must be stored in SQLite');
 assert.ok(app.includes('if(isLocalOnlyMode){\n   try{\n    const scopeType='),'local close history must load from SQLite without Supabase');
 assert.ok(app.includes("NULL system_closing,amount counted_closing,NULL difference"),'local count history must not fabricate a system balance or difference');
});


test('local cash counts reject invalid dates and negative physical amounts',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes("isLocalOnlyMode&&(!isValidLocalDate(closingDate)||amount<0)"),'local opening must reject invalid date and negative cash');
 assert.ok(app.includes("(isLocalOnlyMode&&counted<0)"),'local closing must reject negative counted cash');
});


test('local cash count data is included in full offline backup and restore',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes("const tableRows=await db.getAllAsync<{name:string}>(\"SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name\")"),'backup must enumerate all local SQLite tables, including the cash count ledger');
 assert.ok(app.includes("tables[table]=await db.getAllAsync<Record<string,unknown>>('SELECT * FROM \"'+table+'\"')"),'backup must serialize each discovered table');
 assert.ok(app.includes("const importTables=Object.keys(parsed.tables).filter(t=>allowed.has(t)"),'restore must import the local cash count table when present in a compatible backup');
});


test('local cash movement ledger records both currency legs for center exchange trades and replaces edits',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes('CREATE TABLE IF NOT EXISTS local_cash_movements'),'local cash movement table must exist');
 assert.ok(app.includes('DELETE FROM local_cash_movements WHERE source_type=')&&app.includes('source_id=?'),'editing an exchange trade must replace its prior local movement rows');
 assert.ok(app.includes("const foreignMovement=direction==='BUY'?amount:-amount"),'BUY adds and SELL subtracts the foreign currency leg');
 assert.ok(app.includes("const counterMovement=direction==='BUY'?-counterAmount:counterAmount"),'BUY subtracts and SELL adds the counter currency leg');
 assert.ok(app.includes('if(brokerId===null&&customerId===null){'),'only unlinked center trades may affect center physical cash');
});


test('offline payment and expense attribution adds only explicitly cash-tagged center movements',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes('CREATE TABLE IF NOT EXISTS local_cash_attributions'),'local-only attribution table must exist');
 assert.ok(app.includes("payment_method IN ('CASH','ACCOUNT','UNSPECIFIED')"),'legacy and undecided records must remain explicitly unspecified');
 assert.ok(app.includes("if(paymentMethod==='CASH')"),'payments enter physical cash only when explicitly marked cash');
 assert.ok(app.includes("kind==='RECEIVE'?n:-n"),'cash received increases center cash and cash paid decreases it');
 assert.ok(app.includes("if(expensePaymentMethod==='CASH'&&!isEmployee&&!ownerFilterUserId&&!brokerUuid)"),'only explicit cash expenses owned by the center reduce center cash');
 assert.ok(app.includes("if(isLocalOnlyMode){"),'cash attribution is isolated to local-only mode');
 assert.ok(app.includes('DELETE FROM local_cash_attributions WHERE source_type=')&&app.includes('source_id=?'),'deleting a payment removes its local attribution');
 assert.ok(app.includes('DELETE FROM local_cash_attributions WHERE source_type=')&&app.includes('source_id=?'),'deleting an expense removes its local attribution');
});


test('offline center cash estimate reads classified local movements instead of inferring all payments and expenses',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('// Use the latest locally counted opening as the current baseline, then add only');
 assert.ok(start>=0,'offline estimate must document its restricted source');
 const end=app.indexOf('cashRows.push({currency_code:code,amount:Number(row?.amount)||0});',start);
 assert.ok(end>start,'offline estimate must append the movement total');
 const block=app.slice(start,end);
 assert.ok(block.includes("FROM local_cash_movements m")&&block.includes("m.scope_type='center'"),'offline estimate must sum center local cash movements');
 assert.ok(block.includes('SELECT amount,record_date FROM local_cash_counts')&&block.includes('SELECT amount FROM opening')&&block.includes('ORDER BY record_date DESC LIMIT 1'),'offline estimate must use the latest locally counted opening amount as its baseline');
 assert.ok(block.includes("m.movement_date>=COALESCE((SELECT record_date FROM opening),'0000-00-00')"),'only movements on or after the opening date may affect the estimate');
 assert.ok(!block.includes('FROM payments')&&!block.includes('FROM expenses')&&!block.includes('FROM remittances'),'unclassified payments, expenses and remittances must not be inferred as cash');
});


test('broker-to-broker account transfers do not use a fake remittance id or alter cash movements',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('const saveTransfer=async()=>');
 const end=app.indexOf('const openBalanceDetail=',start);
 assert.ok(start>=0&&end>start,'account transfer handler must be present');
 const block=app.slice(start,end);
 assert.ok(block.includes("VALUES(?,NULL,?,?,?,?)',transferFrom"),'source broker transfer row must have a null remittance reference');
 assert.ok(block.includes("VALUES(?,NULL,?,?,?,?)',transferTo"),'destination broker transfer row must have a null remittance reference');
 assert.ok(!block.includes('local_cash_movements'),'account transfers must not be treated as physical cash');
});


test('offline payment and expense history visibly distinguishes cash, account and unspecified attribution',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes("LEFT JOIN local_cash_attributions a ON a.source_type='payment' AND a.source_id=p.id"),'payment history must load its local attribution');
 assert.ok(app.includes("LEFT JOIN local_cash_attributions a ON a.source_type='expense' AND a.source_id=e.id"),'expense history must load its local attribution');
 assert.ok(app.includes("p.payment_method==='CASH'?'نقدی':p.payment_method==='ACCOUNT'?'حسابی':'نامشخص'"),'payment list must label all attribution states');
 assert.ok(app.includes("x.payment_method==='CASH'?'نقدی':x.payment_method==='ACCOUNT'?'حسابی':'نامشخص'"),'expense list must label all attribution states');
});


test('offline remittance can record terminal accounting status locally without asserting physical cash',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('// Standalone local mode can complete a pending remittance without a server.');
 const end=app.indexOf('let serverPayload:Record<string,any>|null=null;',start);
 assert.ok(start>=0&&end>start,'local remittance transition must be isolated before server-only validation');
 const block=app.slice(start,end);
 assert.ok(block.includes("if(status!=='PAID'&&status!=='CANCELLED')return;"),'local terminal transition accepts only paid or cancelled states');
 assert.ok(app.includes("if(!current||current.status!=='PENDING')"),'already paid or cancelled remittances must remain terminal locally');
 assert.ok(block.includes('await db.withTransactionAsync(async()=>{')&&block.includes('UPDATE remittances SET status=?'),'local status and accounting postings must be committed transactionally');
 assert.ok(block.includes("INSERT INTO audit_logs(table_name,operation,record_id,details)")&&block.includes("'پرداخت آفلاین':'لغو آفلاین'"),'offline remittance terminal changes must be written to the local audit log');
 assert.ok(block.includes("description='کارمزد صراف حواله ارسالی'")&&block.includes("description LIKE 'پرداخت حواله دریافتی به گیرنده%'"),'local paid status must preserve the established broker ledger postings');
 assert.ok(block.includes('به معنی پرداخت نقدی از صندوق نیست'),'local paid status must explicitly disclaim physical cash');
 assert.ok(!block.includes('supabase')&&!block.includes('local_cash_movements'),'local remittance status must neither require server nor invent a cash movement');
 assert.ok(app.includes("selectedRemittance.status==='PENDING'"),'pending remittance detail must expose local payment action');
 assert.ok(app.includes("isLocalOnlyMode&&!isEmployee"),'local owner must be able to access offline terminal actions');
 assert.ok(app.includes("changeStatus(r,'CANCELLED')"),'offline local owner must be able to cancel a pending remittance');
 assert.ok(app.includes('در حالت محلی، مدیر می‌تواند وضعیت پرداخت یا لغو را ثبت کند'),'offline remittance list must explain local terminal actions');
 assert.ok(app.includes('این ثبت فقط وضعیت و دفتر حساب را تغییر می‌دهد و به معنی پرداخت نقدی نیست.'),'local payment confirmation must explain its accounting-only meaning');
});


test('offline cash estimate remains explicitly partial rather than a reconciled balance',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes('Offline fallback sums local movements only; it cannot include server-only opening balances.'),'offline cash must retain its limitation notice');
 assert.ok(app.includes('system_closing,amount counted_closing,NULL difference'),'local counted-close history must not invent book balance or variance');
});


test('full offline backup and restore retain the three local cash ledgers',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const schemaStart=app.indexOf('CREATE TABLE IF NOT EXISTS local_cash_counts');
 const schemaEnd=app.indexOf('CREATE TABLE IF NOT EXISTS cloud_sync_inbox',schemaStart);
 assert.ok(schemaStart>=0&&schemaEnd>schemaStart,'all local cash tables must be part of SQLite initialization');
 const schema=app.slice(schemaStart,schemaEnd);
 for(const table of ['local_cash_counts','local_cash_movements','local_cash_attributions']){
  assert.ok(schema.includes('CREATE TABLE IF NOT EXISTS '+table),table+' must be created locally');
  assert.ok(app.includes("tables[table]=await db.getAllAsync<Record<string,unknown>>('SELECT * FROM \"'+table+'\"')"),'backup must serialize dynamically discovered local tables');
  assert.ok(app.includes('const importTables=Object.keys(parsed.tables).filter(t=>allowed.has(t)'), 'restore must accept compatible tables present in the backup');
 }
 assert.ok(app.includes('for(const table of [...orderedTables].reverse())await db.runAsync(\'DELETE FROM "\'+table+\'"\')'),'restore must clear existing rows in reverse dependency order before re-importing backup rows');
});


test('offline broker balances retain local settlement ledger totals without Supabase',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('function BrokersScreen');
 const end=app.indexOf('function ',start+10);
 const screen=app.slice(start,end>start?end:undefined);
 const localQuery=screen.indexOf('SELECT bl.broker_id,bl.currency_code,bl.amount FROM broker_ledger bl');
 const offlineBranch=screen.indexOf('if(!supabase){',localQuery);
 assert.ok(localQuery>=0,'broker screen must calculate settlement balances from local ledgers');
 assert.ok(offlineBranch>localQuery,'offline branch must follow local ledger aggregation');
 const branch=screen.slice(offlineBranch,screen.indexOf('const {data:serverRows',offlineBranch));
 assert.match(branch,/setBalances\(grouped\)/,'offline mode must show local grouped broker balances');
 assert.match(branch,/setBalanceError\(''\)/,'offline local balances must not be reported as a server error');
 assert.match(branch,/return;/,'offline branch must exit before server RPC');
});


test('broker screen keeps local ledger balances visible if server refresh fails',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('function BrokersScreen');
 const end=app.indexOf('function ',start+10);
 const screen=app.slice(start,end>start?end:undefined);
 assert.match(screen,/let localFallback:Record<number,BrokerBalance\[]>={}\s*;\s*try\{/,'load must retain a local fallback outside the server request');
 assert.match(screen,/localFallback=grouped/,'calculated local balances must be retained before server refresh');
 assert.match(screen,/setBalances\(localFallback\)/,'a failed server refresh must not clear locally calculated balances');
 assert.match(screen,/مانده‌های محلی نمایش داده می‌شوند/,'the user must be told that fallback balances may omit other devices');
});


test('offline financial reports exclude deferred retail product sales',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('function ReportsScreen');
 const end=app.indexOf('type BalanceLine',start);
 const screen=app.slice(start,end);
 assert.match(screen,/if\(isLocalOnlyMode\)\{setProductSalesRows\(\[\]\);\}else\{/,'offline-only exchange reports must skip retail sales queries');
 assert.ok(screen.includes('{!isLocalOnlyMode&&<>')&&screen.includes('۶. فروش کالا به تفکیک محصول')&&screen.includes('</>}'),'retail product report UI must be hidden in local-only exchange mode');
 assert.match(screen,/سود و زیان خرید و فروش ارز/,'exchange profit reporting must remain available offline');
});


test('offline cash count screen uses the latest opening in current form and history',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('const loadClosing=useCallback');
 const end=app.indexOf('const saveOpeningBalance=',start);
 const code=app.slice(start,end);
 assert.match(code,/record_type=\\'OPENING\\' AND record_date<=\? ORDER BY record_date DESC LIMIT 1/,'current opening must use the latest local opening no later than the selected closing date');
 assert.match(code,/o\.record_type=\\'OPENING\\' AND o\.record_date<=c\.record_date ORDER BY o\.record_date DESC LIMIT 1/,'closing history must show the latest opening baseline no later than each closing date');
});


test('customer-to-customer transfers post balanced local ledger entries atomically without cash movement',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('const saveCustomerTransfer=async()=>');
 const end=app.indexOf('const [selectedEntry',start);
 assert.ok(start>=0&&end>start,'customer transfer handler must exist');
 const block=app.slice(start,end);
 assert.ok(block.includes('await db.withTransactionAsync(async()=>{'),'both customer ledger entries must be written in one SQLite transaction');
 assert.ok(block.includes('customer_manual_ledger(customer_id,currency_code,amount,description,date) VALUES(?,?,?,?,?)'),'transfers must use the local customer manual ledger');
 assert.ok(block.includes('from.id,transferCurrency,-n'),'source customer must receive the negative ledger entry');
 assert.ok(block.includes('to.id,transferCurrency,n'),'destination customer must receive the positive ledger entry');
 assert.ok(!block.includes('local_cash_movements')&&!block.includes('payments'),'account transfers must not be misclassified as physical cash or payment transactions');
});

test('customer and broker balance transfers post equal-and-opposite ledger rows atomically without physical cash movement',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('const saveTransfer=async()=>');
 const end=app.indexOf('const openBalanceDetail=',start);
 assert.ok(start>=0&&end>start,'balance transfer handler must exist');
 const block=app.slice(start,end);
 assert.ok(block.includes('await db.withTransactionAsync(async()=>{'),'both sides must commit in one SQLite transaction');
 assert.ok(block.includes("transferKind==='customer'"),'customer transfer path must be explicit');
 assert.ok(block.includes('customer_manual_ledger(customer_id,currency_code,amount,description,date) VALUES(?,?,?,?,?)'),'customer transfers must use customer manual ledger');
 assert.ok(block.includes('broker_ledger(broker_id,remittance_id,currency_code,amount,description,date) VALUES(?,NULL,?,?,?,?)'),'broker transfers must use broker ledger without a remittance link');
 assert.ok(block.includes('transferFrom,transferCurrency,-amount'),'source party must receive a negative ledger entry');
 assert.ok(block.includes('transferTo,transferCurrency,amount'),'destination party must receive a positive ledger entry');
 assert.ok(!block.includes('local_cash_movements')&&!block.includes('payments'),'account transfers must not create cash movements or payment rows');
 assert.ok(block.includes('این انتقال نقدینهٔ صندوق را تغییر نمی‌دهد'),'UI must explain that an account transfer does not change physical cash');
});

test('offline remittance terminal transitions are atomic, audited, and never imply physical cash settlement',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf("const changeStatus=async(r:Remittance,status:'PENDING'|'PAID'|'CANCELLED')=>");
 const end=app.indexOf('const requestPayment=',start);
 assert.ok(start>=0&&end>start,'remittance status handler must exist');
 const block=app.slice(start,end);
 const localStart=block.indexOf('if(isLocalOnlyMode){');
 const localEnd=block.indexOf('let serverPayload:',localStart);
 assert.ok(localStart>=0&&localEnd>localStart,'local-only terminal transition branch must exist');
 const local=block.slice(localStart,localEnd);
 assert.ok(local.includes('await db.withTransactionAsync(async()=>{'),'status and dependent ledger postings must be atomic');
 assert.ok(local.includes("INSERT INTO audit_logs(table_name,operation,record_id,details)"),'terminal transition must leave a local audit record');
 assert.ok(local.includes("INSERT INTO broker_ledger"),'paid remittances must create required broker settlement ledger postings');
 assert.ok(local.includes("DELETE FROM customer_ledger WHERE remittance_id=?")&&local.includes("DELETE FROM broker_ledger WHERE remittance_id=?"),'cancellation must remove linked party ledger rows');
 assert.ok(!local.includes('local_cash_movements')&&!local.includes('local_cash_attributions'),'remittance status alone must not be treated as physical cash');
 assert.ok(local.includes('بدون فرض گردش نقدی'),'audit details must state that no cash movement is assumed');
});

test('manager balance screen exposes account transfer while keeping the action hidden from employees',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('function BalanceScreen');
 const end=app.indexOf('type Broker =',start);
 const screen=app.slice(start,end);
 assert.ok(screen.includes("{!isEmployee&&<Button mode=\"outlined\" icon=\"swap-horizontal\" onPress={()=>openTransfer('customer')}"),'manager must have an entry point to open the transfer dialog');
 assert.ok(screen.includes('const openTransfer=async(kind:'),'transfer dialog must load the selected party list');
 assert.ok(screen.includes("const openTransfer=async(kind: 'customer'|'broker'=transferKind)=>{\n  if(isEmployee)return;"),'employee must be blocked inside the transfer-opening handler');
 assert.ok(screen.includes('const saveTransfer=async()=>{\n  if(isEmployee||transferSaveLock.current)return;'),'employee and duplicate calls must be blocked inside the transfer-save handler');
 assert.ok(screen.includes('<Dialog visible={transferOpen}'),'transfer dialog must be mounted');
});

test('customer and broker transfer save handlers independently reject employee calls',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const customerStart=app.indexOf('const saveCustomerTransfer=async()=>{');
 const brokerStart=app.indexOf('const saveBrokerTransfer=async()=>{');
 const genericStart=app.indexOf('const saveTransfer=async()=>{',app.indexOf('function BalanceScreen'));
 assert.ok(customerStart>=0&&brokerStart>customerStart&&genericStart>brokerStart,'all three account transfer handlers must exist');
 assert.ok(app.slice(customerStart,customerStart+140).includes('if(isEmployee||transferSaveLock.current)return;'),'customer transfer save must reject employee and duplicate invocation');
 assert.ok(app.slice(brokerStart,brokerStart+140).includes('if(isEmployee||transferSaveLock.current)return;'),'broker transfer save must reject employee and duplicate invocation');
 assert.ok(app.slice(genericStart,genericStart+140).includes('if(isEmployee||transferSaveLock.current)return;'),'balance transfer save must reject employee and duplicate invocation');
});


test('customer-linked exchange trades do not imply center physical cash movement',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('const saveTrade = async () =>');
 const end=app.indexOf('return <View style={styles.screen}>',start);
 assert.ok(start>=0&&end>start,'exchange trade save handler must exist');
 const block=app.slice(start,end);
 assert.ok(block.includes('if(brokerId===null&&customerId===null){'),'center cash movements must be limited to unlinked center trades');
 assert.ok(block.includes('customer-linked trade changes the customer\'s account balance, but does not prove a physical cash handoff'),'the conservative cash-attribution rule must be documented inline');
 assert.ok(block.includes('if (brokerId !== null && tradeId !== null)'),'broker-linked trades must continue to use broker exchange ledger');
});


test('exchange trade signs are opposite for customer accounts, broker accounts and center cash',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const customerStart=app.indexOf('const rows=await db.getAllAsync<CustomerBalance');
 const customerEnd=app.indexOf('const g:Record<number,CustomerBalance[]>',customerStart);
 const customer=app.slice(customerStart,customerEnd);
 assert.ok(customer.includes("CASE WHEN direction='BUY' THEN -foreign_amount ELSE foreign_amount END"),'customer foreign leg: BUY negative, SELL positive');
 assert.ok(customer.includes("CASE WHEN direction='BUY' THEN afn_amount ELSE -afn_amount END"),'customer counter leg: BUY positive, SELL negative');
 const tradeStart=app.indexOf('const saveTrade = async () =>');
 const tradeEnd=app.indexOf('return <View style={styles.screen}>',tradeStart);
 const trade=app.slice(tradeStart,tradeEnd);
 assert.ok(trade.includes("direction === 'BUY' ? amount : -amount"),'broker foreign leg: BUY positive, SELL negative');
 assert.ok(trade.includes("direction === 'BUY' ? -counterAmount : counterAmount"),'broker counter leg: BUY negative, SELL positive');
 assert.ok(trade.includes("const foreignMovement=direction==='BUY'?amount:-amount"),'center foreign cash leg: BUY positive, SELL negative');
 assert.ok(trade.includes("const counterMovement=direction==='BUY'?-counterAmount:counterAmount"),'center counter cash leg: BUY negative, SELL positive');
});


test('editing an exchange trade clears stale scope postings before rebuilding current scope',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('const saveTrade = async () =>');
 const end=app.indexOf('return <View style={styles.screen}>',start);
 const block=app.slice(start,end);
 const brokerDelete=block.indexOf("DELETE FROM broker_exchange_ledger WHERE exchange_transaction_id=?");
 const cashDelete=block.indexOf("DELETE FROM local_cash_movements WHERE source_type=\\'exchange_transaction\\' AND source_id=?");
 const brokerInsert=block.indexOf('INSERT INTO broker_exchange_ledger');
 const cashInsert=block.indexOf('INSERT INTO local_cash_movements');
 assert.ok(block.includes('await db.withTransactionAsync(async () => {'),'trade edits and ledger rebuild must be atomic');
 assert.ok(brokerDelete>=0&&brokerInsert>brokerDelete,'old broker rows must be deleted before current broker rows are rebuilt');
 assert.ok(cashDelete>=0&&cashInsert>cashDelete,'old center cash rows must be deleted before current center cash rows are rebuilt');
 assert.ok(block.includes('if (brokerId !== null && tradeId !== null)'),'broker rows must be rebuilt only for the currently selected broker');
 assert.ok(block.includes('if(brokerId===null&&customerId===null){'),'center cash rows must be rebuilt only for an unlinked center trade');
});



test('exchange trade deletion is manager-only, local-only, atomic and preserves an audit snapshot',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('const deleteSelectedTrade=()=>{');
 const end=app.indexOf('return <View style={styles.screen}>',start);
 assert.ok(start>=0&&end>start,'local trade deletion handler must exist');
 const block=app.slice(start,end);
 assert.ok(block.includes('if(isEmployee||!isLocalOnlyMode||!selectedTrade||saving||exchangeMutationLock.current)return;'),'deletion must reject employees, server mode, missing selection and concurrent mutations');
 assert.ok(block.includes('await db.withTransactionAsync(async()=>{'),'all trade and ledger cleanup must be atomic');
 assert.ok(block.includes("DELETE FROM broker_exchange_ledger WHERE exchange_transaction_id=?"),'broker account postings must be removed');
 assert.ok(block.includes("DELETE FROM local_cash_movements WHERE source_type='exchange_transaction' AND source_id=?"),'local center cash postings must be removed');
 assert.ok(block.includes("DELETE FROM exchange_transactions WHERE id=?"),'trade source row must be removed, which also removes derived customer balance effect');
 assert.ok(block.includes("INSERT INTO audit_logs(table_name,operation,record_id,details) VALUES('exchange_transactions','حذف',?,?)"),'deleted trade snapshot must remain in audit history');
 assert.ok(block.includes('if(!result.changes)throw new Error'),'missing trade must abort the transaction');
 assert.ok(app.includes('{!isEmployee&&isLocalOnlyMode&&<Button textColor="#FF9B9B" onPress={deleteSelectedTrade}>حذف محلی</Button>}'),'delete action must only be exposed to managers in local-only mode');
});


test('customer balance totals and statements use matching exchange and legacy remittance accounting rules',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const totalStart=app.indexOf('const rows=await db.getAllAsync<CustomerBalance');
 const totalEnd=app.indexOf('const g:Record<number,CustomerBalance[]>',totalStart);
 const statementStart=app.indexOf('const loadEntries=useCallback');
 const statementEnd=app.indexOf('),[db]);',statementStart);
 assert.ok(totalStart>=0&&totalEnd>totalStart&&statementStart>=0&&statementEnd>statementStart,'customer totals and statement queries must exist');
 const totals=app.slice(totalStart,totalEnd);
 const statement=app.slice(statementStart,statementEnd);
 for(const [name,query] of [['totals',totals],['statement',statement]]){
  assert.ok(query.includes('customer_manual_ledger'),'customer manual ledger must be included in '+name);
  assert.ok(query.includes('customer_ledger'),'posted customer ledger must be included in '+name);
  assert.ok(query.includes("direction='BUY' THEN -foreign_amount ELSE foreign_amount END")||query.includes("t.direction='BUY' THEN -t.foreign_amount ELSE t.foreign_amount END"),'foreign exchange trade leg signs must match in '+name);
  assert.ok(query.includes("direction='BUY' THEN afn_amount ELSE -afn_amount END")||query.includes("t.direction='BUY' THEN t.afn_amount ELSE -t.afn_amount END"),'counter-currency trade leg signs must match in '+name);
  assert.ok(query.includes("type='RECEIVE' THEN amount ELSE -amount END")||query.includes("p.type='RECEIVE' THEN p.amount ELSE -p.amount END"),'payment signs must match in '+name);
  assert.ok(query.includes("status<>'CANCELLED'"),'cancelled remittances must be excluded in '+name);
  assert.ok(query.includes("description LIKE 'مبلغ حواله%'"),'legacy remittance principal fallback must avoid duplicate ledger postings in '+name);
  assert.ok(query.includes("description LIKE 'کارمزد%'"),'legacy remittance fee fallback must avoid duplicate ledger postings in '+name);
 }
 assert.ok(totals.includes('GROUP BY customer_id,currency_code'),'aggregated customer balance must group by customer and currency');
 assert.ok(statement.includes('SUM(amount) OVER(PARTITION BY currency_code'),'customer statement running balance must be calculated per currency');
});

test('editing an exchange trade restores its existing customer or broker account link',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('const startEditTrade = async (t: ExchangeTrade) =>');
 const end=app.indexOf('const saveTrade = async () =>',start);
 assert.ok(start>=0&&end>start,'trade edit loader must exist');
 const block=app.slice(start,end);
 assert.ok(block.includes('SELECT broker_id FROM broker_exchange_ledger WHERE exchange_transaction_id=?'),'existing broker link must be recovered from broker exchange ledger');
 assert.ok(block.includes('setCustomerId(linkedBroker ? null : t.customer_id)'),'customer link must be restored when no broker ledger link exists');
 assert.ok(block.includes('setBrokerId(linkedBroker?.broker_id ?? null)'),'broker link must be restored when broker ledger link exists');
});



test('payment save serializes rapid taps and refuses to recreate ledger rows for a missing edited payment',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('function PaymentsScreen');
 const end=app.indexOf('function today()',start);
 const block=app.slice(start,end);
 assert.ok(block.includes('const paymentSaveLock=useRef(false)'),'payment form needs a synchronous in-flight lock, not only React state');
 assert.ok(block.includes('paymentSaveLock.current) return;'),'rapid repeated save calls must exit before opening a second transaction');
 assert.ok(block.includes('paymentSaveLock.current=true;'),'save must acquire the lock before its first await');
 assert.ok(block.includes('paymentSaveLock.current=false;setSaving(false);'),'save must release the lock in finally');
 assert.ok(block.includes('if(updated.changes!==1)throw new Error'),'editing a deleted/missing payment must abort before broker ledger replacement');
 assert.ok(block.indexOf('if(updated.changes!==1)')<block.indexOf("DELETE FROM broker_payment_ledger WHERE payment_id=?"),'broker ledger cleanup/repost must happen only after the payment row update succeeds');
});


test('expense save serializes rapid taps and rejects missing or unauthorized edits before cash attribution',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('function ExpensesScreen');
 const end=app.indexOf('type ExpenseRow',start);
 const block=app.slice(start,end>start?end:app.indexOf('return <View style={styles.screen}>',start));
 assert.ok(block.includes('const expenseSaveLock=useRef(false)'),'expense form needs a synchronous in-flight lock');
 assert.ok(block.includes('expenseSaveLock.current||'),'rapid duplicate expense saves must be blocked before transaction');
 assert.ok(block.includes('expenseSaveLock.current=true;'),'expense save must acquire lock before awaiting SQLite');
 assert.ok(block.includes('expenseSaveLock.current=false;setSaving(false);'),'expense lock must release in finally');
 assert.ok(block.includes('if(updated.changes!==1)throw new Error'),'missing or unauthorized expense edit must abort');
 const saveBlock=block.slice(block.indexOf('const save=async()=>'));
 assert.ok(saveBlock.indexOf('if(updated.changes!==1)')<saveBlock.indexOf('DELETE FROM local_cash_movements'),'cash movement replacement must only follow a successful expense update');
});

test('broker balance totals and statements use matching settlement and legacy fallback rules',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const totalStart=app.indexOf('const rows=await db.getAllAsync<BrokerBalance');
 const totalEnd=app.indexOf('const grouped:Record<number,BrokerBalance[]>',totalStart+100);
 const statementStart=app.indexOf('const loadEntries=useCallback',totalStart);
 const statementEnd=app.indexOf('},[db,isEmployee]);',statementStart);
 assert.ok(totalStart>=0&&totalEnd>totalStart&&statementStart>totalStart&&statementEnd>statementStart,'broker totals and statement queries must exist');
 const totals=app.slice(totalStart,totalEnd);
 const statement=app.slice(statementStart,statementEnd);
 for(const [name,query] of [['totals',totals],['statement',statement]]){
  assert.ok(query.includes('broker_ledger'),'remittance broker ledger must be included in '+name);
  assert.ok(query.includes("status IN ('PENDING','CANCELLED')"),'pending and cancelled remittance postings must be excluded in '+name);
  assert.ok(query.includes('broker_exchange_ledger'),'broker exchange postings must be included in '+name);
  assert.ok(query.includes('broker_payment_ledger'),'broker payment postings must be included in '+name);
  assert.ok(query.includes("r.status='PAID'"),'legacy remittance fallback must include paid remittances in '+name);
  assert.ok(query.includes('NOT EXISTS(SELECT 1 FROM broker_ledger'),'legacy remittance fallback must avoid duplicate broker ledger rows in '+name);
  assert.ok(query.includes("p.type='RECEIVE' THEN -p.amount ELSE p.amount END"),'legacy payment signs must match in '+name);
  assert.ok(query.includes('NOT EXISTS(SELECT 1 FROM broker_payment_ledger'),'legacy payment fallback must avoid duplicate payment ledger rows in '+name);
 }
 assert.ok(totals.includes('GROUP BY broker_id,currency_code'),'aggregated broker balance must group by broker and currency');
 assert.ok(statement.includes('SUM(amount) OVER(PARTITION BY currency_code'),'broker statement running balance must be calculated per currency');
});


test('payment deletion is manager-only, serialized, transactional and preserves an audit snapshot',()=>{
 const app=fs.readFileSync(path.resolve(__dirname,'../App.tsx'),'utf8');
 const start=app.indexOf('function PaymentsScreen');
 const end=app.indexOf('function ExpensesScreen',start);
 const block=app.slice(start,end);
 const deletion=block.slice(block.indexOf('const deletePayment='),block.indexOf('const filteredPayments='));
 assert.ok(block.includes('const paymentDeleteLock=useRef(false)'),'payment delete needs a synchronous lock');
 assert.ok(deletion.includes('if(isEmployee||paymentDeleteLock.current)return'),'employees must not delete payments');
 assert.ok(deletion.includes('paymentDeleteLock.current=true'),'payment delete must acquire lock before async work');
 assert.ok(deletion.includes('paymentDeleteLock.current=false'),'payment delete must release lock');
 assert.ok(deletion.includes('db.withTransactionAsync'),'payment deletion and dependent cleanup must be atomic');
 assert.ok(deletion.includes("DELETE FROM payments WHERE id=?"),'payment source row must be deleted');
 assert.ok(deletion.includes('if(deleted.changes!==1)throw new Error'),'missing payment must abort dependent cleanup');
 assert.ok(deletion.includes('DELETE FROM broker_payment_ledger WHERE payment_id=?'),'broker payment ledger must be cleaned');
 assert.ok(deletion.includes("DELETE FROM local_cash_movements WHERE source_type='payment'"),'local cash movement must be cleaned');
 assert.ok(deletion.includes("DELETE FROM local_cash_attributions WHERE source_type='payment'"),'local cash attribution must be cleaned');
 assert.ok(deletion.includes("INSERT INTO audit_logs(table_name,operation,record_id,details)"),'payment deletion must preserve audit snapshot');
});

test('expense deletion enforces ownership, serializes requests and preserves an audit snapshot',()=>{
 const app=fs.readFileSync(path.resolve(__dirname,'../App.tsx'),'utf8');
 const start=app.indexOf('function ExpensesScreen');
 const end=app.indexOf('type ExpenseRow',start);
 const block=app.slice(start,end>start?end:app.indexOf('return <View style={styles.screen}>',start));
 const deletion=block.slice(block.indexOf('const deleteExpense='),block.indexOf('const save=async()=>'));
 assert.ok(block.includes('const expenseDeleteLock=useRef(false)'),'expense delete needs a synchronous lock');
 assert.ok(deletion.includes('x.owner_user_id!==currentUserId'),'employee may delete only own expense');
 assert.ok(deletion.includes('expenseDeleteLock.current=true'),'expense delete must acquire lock before async work');
 assert.ok(deletion.includes('expenseDeleteLock.current=false'),'expense delete must release lock');
 assert.ok(deletion.includes('db.withTransactionAsync'),'expense deletion and dependent cleanup must be atomic');
 assert.ok(deletion.includes('if(deleted.changes!==1)throw new Error'),'missing or unauthorized expense must abort dependent cleanup');
 assert.ok(deletion.includes("DELETE FROM local_cash_movements WHERE source_type='expense'"),'local cash movement must be cleaned');
 assert.ok(deletion.includes("DELETE FROM local_cash_attributions WHERE source_type='expense'"),'local cash attribution must be cleaned');
 assert.ok(deletion.includes("INSERT INTO audit_logs(table_name,operation,record_id,details)"),'expense deletion must preserve audit snapshot');
});


test('customer and broker deletion are serialized, atomic, reference-safe and audited',()=>{
 const app=fs.readFileSync(path.resolve(__dirname,'../App.tsx'),'utf8');
 const customerStart=app.indexOf('function CustomersScreen');
 const brokerCashStart=app.indexOf('function BrokerCashBalanceCard',customerStart);
 const customerBlock=app.slice(customerStart,brokerCashStart);
 const customerDelete=customerBlock.slice(customerBlock.indexOf('const deleteCustomer='),customerBlock.indexOf('const saveEntry='));
 assert.ok(customerBlock.includes('const customerDeleteLock=useRef(false)'),'customer deletion needs a synchronous lock');
 assert.ok(customerDelete.includes('if(isEmployee||!selected||customerDeleteLock.current)return'),'employees must not delete customers');
 assert.ok(customerDelete.includes('db.withTransactionAsync'),'customer reference check and deletion must be atomic');
 assert.ok(customerDelete.includes('if((used?.n||0)>0){blocked=true;return;}'),'customer with financial or remittance history must be retained');
 assert.ok(customerDelete.includes('if(deleted.changes!==1)throw new Error'),'customer deletion must verify exactly one row');
 assert.ok(customerDelete.includes("INSERT INTO audit_logs(table_name,operation,record_id,details)"),'customer deletion must preserve an audit snapshot');
 assert.ok(customerDelete.includes('customerDeleteLock.current=false'),'customer delete lock must release in finally');

 const brokerStart=app.indexOf('function BrokersScreen');
 const remittanceStart=app.indexOf('function RemittancesScreen',brokerStart);
 const brokerBlock=app.slice(brokerStart,remittanceStart);
 const brokerDelete=brokerBlock.slice(brokerBlock.indexOf('const deleteBroker='),brokerBlock.indexOf('const filtered=brokers'));
 assert.ok(brokerBlock.includes('const brokerDeleteLock=useRef(false)'),'broker deletion needs a synchronous lock');
 assert.ok(brokerDelete.includes('if(isEmployee||!selected||brokerDeleteLock.current)return'),'employees must not delete brokers');
 assert.ok(brokerDelete.includes('db.withTransactionAsync'),'broker reference check and deletion must be atomic');
 assert.ok(brokerDelete.includes('FROM expenses WHERE broker_uuid=(SELECT broker_uuid FROM canonical_broker_links WHERE local_broker_id=?'),'broker-linked expenses must prevent deleting their broker');
 assert.ok(brokerDelete.includes('if((used?.n||0)>0){blocked=true;return;}'),'broker with financial or expense history must be retained');
 assert.ok(brokerDelete.includes('if(deleted.changes!==1)throw new Error'),'broker deletion must verify exactly one row');
 assert.ok(brokerDelete.includes("INSERT INTO audit_logs(table_name,operation,record_id,details)"),'broker deletion must preserve an audit snapshot');
 assert.ok(brokerDelete.includes('brokerDeleteLock.current=false'),'broker delete lock must release in finally');
});


test('remittance save serializes rapid taps and rechecks editable pending status under its lock',()=>{
 const app=fs.readFileSync(path.resolve(__dirname,'../App.tsx'),'utf8');
 const start=app.indexOf('function RemittancesScreen');
 const end=app.indexOf('function ExchangeScreen',start);
 const block=app.slice(start,end);
 const save=block.slice(block.indexOf('const save=async()=>'),block.indexOf('const changeStatus='));
 assert.ok(block.includes('const remittanceSaveLock=useRef(false)'),'remittance form needs a synchronous in-flight lock');
 assert.ok(save.indexOf('if(remittanceSaveLock.current)return;')<save.indexOf('await db.getFirstAsync'),'duplicate remittance taps must exit before the first asynchronous operation');
 assert.ok(save.indexOf('remittanceSaveLock.current=true;')<save.indexOf('await db.getFirstAsync'),'save must acquire lock before the first asynchronous edit check');
 assert.ok(save.includes('remittanceSaveLock.current=false;setSaving(false);'),'remittance lock must release in finally');
 assert.ok(save.includes("if(!current||current.status!=='PENDING')"),'edited remittance must be rechecked as pending before writing');
 assert.ok(save.includes("if(!current||current.status!=='PENDING')throw new Error('این حواله دیگر قابل ویرایش نیست.')"),'transaction must recheck pending status before editing');
});


test('customer and broker account transfers synchronously reject duplicate submissions',()=>{
 const app=fs.readFileSync(path.resolve(__dirname,'../App.tsx'),'utf8');
 const cases=[
  ['BalanceScreen','DueRemindersScreen','const saveTransfer=async()=>{'],
  ['CustomersScreen','BrokerCashBalanceCard','const saveCustomerTransfer=async()=>{'],
  ['BrokersScreen','RemittancesScreen','const saveBrokerTransfer=async()=>{']
 ];
 for(const [name,next,handler] of cases){
  const start=app.indexOf('function '+name),end=app.indexOf('function '+next,start+10);
  const block=app.slice(start,end),p=block.indexOf(handler),save=block.slice(p);
  assert.ok(block.includes('const transferSaveLock=useRef(false)'),'transfer screen '+name+' needs a synchronous lock');
  assert.ok(save.includes('if(isEmployee||transferSaveLock.current)return;'),'transfer screen '+name+' must reject employee and duplicate calls');
  assert.ok(save.indexOf('transferSaveLock.current=true;')<save.indexOf('await db.withTransactionAsync'),'transfer screen '+name+' must acquire lock before its first async transaction');
  assert.ok(save.includes('finally{transferSaveLock.current=false;setTransferSaving(false);}'),'transfer screen '+name+' must release lock in finally');
 }
});


test('exchange rate and trade mutations serialize duplicate taps and protect stale edits',()=>{
 const app=fs.readFileSync(path.resolve(__dirname,'../App.tsx'),'utf8');
 const start=app.indexOf('function ExchangeScreen'),end=app.indexOf('function PaymentsScreen',start);
 const block=app.slice(start,end);
 assert.ok(block.includes('const exchangeMutationLock=useRef(false)'),'exchange screen needs a shared mutation lock');
 const rate=block.slice(block.indexOf('const saveRate = async () =>'),block.indexOf('const startEditTrade = async'));
 assert.ok(rate.includes('exchangeMutationLock.current) return;'),'rate save must reject duplicate mutations');
 assert.ok(rate.indexOf('exchangeMutationLock.current=true;')<rate.indexOf('await db.withTransactionAsync'),'rate save must lock before its first async write');
 assert.ok(rate.includes('finally { exchangeMutationLock.current=false;setSaving(false); }'),'rate save must release the shared lock');
 const trade=block.slice(block.indexOf('const saveTrade = async () =>'),block.indexOf('const deleteSelectedTrade='));
 assert.ok(trade.includes('if(exchangeMutationLock.current)return;'),'trade save must reject duplicate mutations');
 assert.ok(trade.indexOf('exchangeMutationLock.current=true;')<trade.indexOf('await db.withTransactionAsync'),'trade save must lock before its transaction');
 assert.ok(trade.includes('if(updated.changes!==1)throw new Error'),'stale trade edit must abort before dependent ledger cleanup');
 assert.ok(trade.indexOf('if(updated.changes!==1)')<trade.indexOf('DELETE FROM broker_exchange_ledger'),'broker ledger replacement must follow a successful trade update');
 assert.ok(trade.includes('finally { exchangeMutationLock.current=false;setSaving(false); }'),'trade save must release the shared lock');
 const deletion=block.slice(block.indexOf('const deleteSelectedTrade='),block.indexOf('return <View style={styles.screen}>'));
 assert.ok(deletion.includes('exchangeMutationLock.current=true;'),'trade delete must share the mutation lock');
 assert.ok(deletion.includes('finally{exchangeMutationLock.current=false;setSaving(false);}'),'trade delete must release the shared lock');
});


test('remittance status changes are serialized per remittance in local and server modes',()=>{
 const app=fs.readFileSync(path.resolve(__dirname,'../App.tsx'),'utf8');
 const start=app.indexOf('function RemittancesScreen'),end=app.indexOf('function ExchangeScreen',start);
 const block=app.slice(start,end);
 const p=block.indexOf('const changeStatus=async(r:Remittance');
 const q=block.indexOf('const requestPayment=',p);
 const change=block.slice(p,q);
 assert.ok(block.includes('const statusMutationLocks=useRef(new Set<number>())'),'remittance screen needs per-record status locks');
 assert.ok(change.includes('if(statusMutationLocks.current.has(r.id))return;'),'duplicate status changes for the same remittance must be rejected synchronously');
 assert.ok(change.indexOf('statusMutationLocks.current.add(r.id);')<change.indexOf('try {'),'status lock must be acquired before any asynchronous work');
 assert.ok(change.includes('finally{statusMutationLocks.current.delete(r.id);}'),'status lock must be released on every return and error');
 assert.ok(change.includes("WHERE id=? AND status=\\'PENDING\\''"),'local terminal status transition must retain its conditional pending-state update');
 assert.ok(change.includes('database trigger serializes')||change.includes('serverTransition'),'server transition path must remain authoritative');
});


test('remittance forwarding serializes duplicate operations and releases its lock',()=>{
 const app=fs.readFileSync(path.resolve(__dirname,'../App.tsx'),'utf8');
 const start=app.indexOf('function RemittancesScreen'),end=app.indexOf('function ExchangeScreen',start);
 const block=app.slice(start,end);
 const p=block.indexOf('const forwardRemittance=async()=>{');
 const q=block.indexOf('const statusLabel=',p);
 const forward=block.slice(p,q);
 assert.ok(block.includes('const forwardMutationLock=useRef(false)'),'remittance forwarding needs a synchronous lock');
 assert.ok(forward.includes('if(forwardMutationLock.current)return;'),'duplicate forwarding calls must be rejected');
 assert.ok(forward.indexOf('forwardMutationLock.current=true;')<forward.indexOf('await db.withTransactionAsync'),'forwarding must lock before the first asynchronous write');
 assert.ok(forward.includes('finally{forwardMutationLock.current=false;setForwardSaving(false);}'),'forwarding lock must release on success and failure');
});


test('customer manual ledger adjustments serialize rapid duplicate submissions',()=>{
 const app=fs.readFileSync(path.resolve(__dirname,'../App.tsx'),'utf8');
 const start=app.indexOf('function CustomersScreen'),end=app.indexOf('function BrokerCashBalanceCard',start);
 const block=app.slice(start,end);
 const p=block.indexOf('const saveEntry=async()=>{');
 const q=block.indexOf('const scopedCustomers=',p);
 const save=block.slice(p,q);
 assert.ok(block.includes('const customerEntrySaveLock=useRef(false)'),'customer manual ledger needs a synchronous save lock');
 assert.ok(save.includes('customerEntrySaveLock.current)return;'),'duplicate customer adjustments must be rejected');
 assert.ok(save.indexOf('customerEntrySaveLock.current=true;')<save.indexOf('await db.runAsync'),'customer ledger lock must be acquired before the insert');
 assert.ok(save.includes('finally{customerEntrySaveLock.current=false;setSaving(false);}'),'customer ledger lock must release in finally');
 assert.ok(save.includes('INSERT INTO customer_manual_ledger'),'manual adjustment must remain a customer ledger entry');
});


test('customer and broker profile edits reject stale missing rows before updating UI state',()=>{
 const app=fs.readFileSync(path.resolve(__dirname,'../App.tsx'),'utf8');
 const cs=app.indexOf('function CustomersScreen'),ce=app.indexOf('function BrokerCashBalanceCard',cs);
 const customer=app.slice(cs,ce);
 const cp=customer.indexOf('const saveCustomerEdit=async()=>{');
 const cq=customer.indexOf('const deleteCustomer=',cp);
 const customerEdit=customer.slice(cp,cq);
 assert.ok(customerEdit.includes('const updated=await db.runAsync(\'UPDATE customers'),'customer edit must capture its UPDATE result');
 assert.ok(customerEdit.includes('if(updated.changes!==1)throw new Error'),'missing or unauthorized customer edit must abort');
 assert.ok(customerEdit.indexOf('if(updated.changes!==1)')<customerEdit.indexOf('setSelected('),'customer UI must not claim a stale edit succeeded');

 const bs=app.indexOf('function BrokersScreen'),be=app.indexOf('function RemittancesScreen',bs);
 const broker=app.slice(bs,be);
 const bp=broker.indexOf('const saveBrokerEdit=async()=>{');
 const bq=broker.indexOf('const deleteBroker=',bp);
 const brokerEdit=broker.slice(bp,bq);
 assert.ok(brokerEdit.includes('const updated=await db.runAsync(\'UPDATE brokers'),'broker edit must capture its UPDATE result');
 assert.ok(brokerEdit.includes('if(updated.changes!==1)throw new Error'),'missing broker edit must abort');
 assert.ok(brokerEdit.indexOf('if(updated.changes!==1)')<brokerEdit.indexOf('setSelected('),'broker UI must not claim a stale edit succeeded');
});


test('exchange profit and loss report exposes a currency-pair CSV export with matched and unmatched quantities',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes('گزارش سود و زیان معاملات ارز'),'exchange profit report export must be visible');
 assert.ok(app.includes('گزارش-سود-زیان-ارز'),'exchange profit report must have a distinct export filename');
 assert.ok(app.includes("['جفت‌ارز','مقدار فروش دارای بهای خرید','مقدار فروش بدون سابقه خرید','سود یا زیان','ارز نتیجه']"),'export must disclose matched/unmatched sales and result currency');
 assert.ok(app.includes('...exchangeProfits.map(x=>[x.currency_code+\'/\'+(x.counter_currency_code||\'AFN\')'),'export must preserve separate currency pairs');
});


test('currency-pair turnover report exports buy and sell volumes separately per pair',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes('گردش معاملات به تفکیک جفت‌ارز'),'turnover export must be available');
 assert.ok(app.includes('گردش-معاملات-جفت-ارز'),'turnover export must use a distinct filename');
 assert.ok(app.includes("['جفت‌ارز','تعداد معاملات','مقدار خرید ارز','مقدار خرید ارز مقابل','مقدار فروش ارز','مقدار فروش ارز مقابل']"),'export must disclose both currencies and directions');
 assert.ok(app.includes('...tradeTurnover.map(x=>[x.currency+\'/\'+x.counter'),'export must preserve separate currency pairs');
});


test('financial report exports expenses broker fees and employee net by currency',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 for(const title of ['گزارش مصارف عمومی','گزارش کارمزد صراف‌ها','گزارش عملکرد مالی کارمندان']) assert.ok(app.includes(title),title+' export must be available');
 assert.ok(app.includes("['ارز','مجموع مصرف']"),'expense export must retain currency totals');
 assert.ok(app.includes("['نام صراف','ارز','درآمد کارمزد']"),'broker fee export must retain broker and currency');
 assert.ok(app.includes("['کارمند','ارز','درآمد کارمزد','مصرف','خالص']"),'employee export must disclose income expense and net');
});


test('full backup captures all table rows inside one read transaction before media extraction',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('const makeBackup=useCallback(async()=>{');
 const end=app.indexOf('const importLegacyDatabase=useCallback',start);
 assert.ok(start>=0&&end>start,'full backup handler must exist');
 const backup=app.slice(start,end);
 const transaction=backup.indexOf('await db.withTransactionAsync(async()=>{');
 const rowRead=backup.indexOf("tables[table]=await db.getAllAsync<Record<string,unknown>>('SELECT * FROM \"'+table+'\"')");
 const mediaLoop=backup.indexOf('for(const table of tableNames){',rowRead);
 const mediaRead=backup.indexOf("FileSystem.readAsStringAsync(value,{encoding:FileSystem.EncodingType.Base64})");
 assert.ok(transaction>=0&&rowRead>transaction,'all table rows must be read within one SQLite transaction');
 assert.ok(mediaLoop>rowRead&&mediaRead>mediaLoop,'media extraction must happen after the consistent database snapshot');
});

test('offline center cash estimate excludes future openings and future-dated movements',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('// Offline fallback sums local movements only');
 const end=app.indexOf('setCash(cashRows);',start);
 assert.ok(start>=0&&end>start,'offline center cash estimate must exist');
 const estimate=app.slice(start,end);
 assert.ok(estimate.includes("record_type='OPENING' AND record_date<=?"),'future-dated opening counts must not become the current baseline');
 assert.ok(estimate.includes('m.movement_date<=?'),'future-dated cash movements must not affect the current estimate');
 assert.ok(estimate.includes('code,today(),code,today()'),'both opening and movement dates must be bounded by the current local date');
});

test('local cash closing uses only opening counts dated on or before the selected closing date',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('const loadClosing=useCallback(async()=>{');
 const end=app.indexOf('const saveOpeningBalance=async()=>{',start);
 assert.ok(start>=0&&end>start,'cash closing loader must exist');
 const load=app.slice(start,end);
 assert.ok(load.includes("record_type=\\'OPENING\\' AND record_date<=? ORDER BY record_date DESC LIMIT 1',scopeType,brokerId,closingCurrency,closingDate"),'current local closing must ignore future-dated openings');
 assert.ok(load.includes("o.record_type=\\'OPENING\\' AND o.record_date<=c.record_date ORDER BY o.record_date DESC LIMIT 1"),'each historical closing must use its latest opening no later than that closing date');
});

test('backup restore validates embedded media manifest and legacy paths before writing restored files',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const start=app.indexOf('const restoreBackup=useCallback(async()=>{');
 const end=app.indexOf('return <View style={styles.screen}>',start);
 assert.ok(start>=0&&end>start,'backup restore handler must exist');
 const restore=app.slice(start,end);
 const requiredTables=restore.indexOf("const requiredBackupTables=['customers','brokers','payments','expenses','exchange_transactions','remittances','audit_logs']");
 const missingTableGuard=restore.indexOf('if(missingBackupTables.length)throw new Error(');
 assert.ok(requiredTables>=0&&missingTableGuard>requiredTables&&missingTableGuard<restore.indexOf('const mediaMap=new Map<string,string>()'),'incomplete backups must be rejected before media writes or database changes');
 assert.ok(app.includes('const BACKUP_VERSION = 3;'),'new backups must use the manifest-validated version');
 assert.ok(app.includes('tableManifest,tableCounts'),'new backups must record table names and row counts');
 assert.ok(restore.indexOf('if(parsed.version===BACKUP_VERSION)')>=0&&restore.indexOf('payloadTables.some((table,index)=>table!==manifestTables[index])')>restore.indexOf('if(parsed.version===BACKUP_VERSION)'),'version 3 restore must reject missing or extra table names');
 assert.ok(restore.indexOf('parsed.tableCounts[table]!==parsed.tables[table].length')>restore.indexOf('if(parsed.version===BACKUP_VERSION)'),'version 3 restore must reject truncated table row arrays');
 assert.ok(app.includes('![1,2,BACKUP_VERSION].includes(parsed?.version)'),'version 1 and 2 backups must remain supported');
 assert.ok(restore.includes('const legacyNotice=parsed.version<BACKUP_VERSION?'),'successful legacy restores must disclose the absence of v3 manifest and row-count checks');
 assert.ok(restore.includes('const files=parsed.files||[]'),'legacy backups without an embedded media list must remain readable');
 assert.ok(restore.includes('if(!info.exists||info.isDirectory)throw new Error('),'legacy media paths omitted from the archive must be verified on this device before restore');
 assert.ok(app.includes('پشتیبان‌های نسخهٔ ۱ و ۲ نیز پذیرفته می‌شوند'),'restore screen must warn about reduced validation for legacy backups');
 const manifest=restore.indexOf('const embeddedMediaPaths=new Set<string>()');
 const manifestValidation=restore.indexOf("typeof file.originalPath!=='string'||!file.originalPath.trim()||typeof file.base64!=='string'||!validBase64(file.base64)");
 const duplicateValidation=restore.indexOf("if(embeddedMediaPaths.has(file.originalPath))");
 const cleanup=restore.indexOf("for(const path of writtenMediaPaths)");
 const writeTracking=restore.indexOf("writtenMediaPaths.push(newPath)");
 const legacyValidation=restore.indexOf('embeddedMediaPaths.has(value)');
 const mediaWriteLoop=restore.indexOf('for(let i=0;i<files.length;i++)');
 const mediaWrite=restore.indexOf('FileSystem.writeAsStringAsync(newPath,file.base64');
 const databaseTransaction=restore.indexOf('await db.withTransactionAsync(async()=>{');
 assert.ok(manifest>=0&&manifestValidation>manifest,'embedded media manifest must be validated before use');
 assert.ok(duplicateValidation>manifestValidation&&duplicateValidation<legacyValidation,'duplicate embedded media paths must be rejected');
 assert.ok(legacyValidation>manifestValidation&&legacyValidation<mediaWriteLoop,'legacy references must be checked against the complete manifest before file writes');
 assert.ok(mediaWriteLoop>legacyValidation&&mediaWrite>mediaWriteLoop&&writeTracking>mediaWrite&&databaseTransaction>mediaWrite,'restored files must be written only after media references validate and before the database transaction');
 assert.ok(cleanup>databaseTransaction&&restore.indexOf('FileSystem.deleteAsync(path,{idempotent:true})')>cleanup,'newly extracted media must be cleaned up if database restore fails');
 const clearGeneratedAudit=restore.indexOf("if(importTables.includes('audit_logs'))await db.runAsync('DELETE FROM audit_logs')");
 const dependencyMap=restore.indexOf("const restoreDependencies:Record<string,string[]>={customer_manual_ledger:['customers']}");
 const dependencyVisit=restore.indexOf('const visitRestoreTable=(table:string)=>{');
 const dependencyTraversal=restore.indexOf('for(const dependency of restoreDependencies[table]||[])if(importTables.includes(dependency))visitRestoreTable(dependency)');
 const dependencyAppend=restore.indexOf('orderedTables.push(table)');
 const orderedTables=restore.indexOf('for(const table of importTables)if(table!==\'audit_logs\')visitRestoreTable(table)');
 const deleteInReverse=restore.indexOf("for(const table of [...orderedTables].reverse())await db.runAsync('DELETE FROM \"'+table+'\"')");
 const auditRestoreOrder=restore.indexOf('const restoreOrder=[...orderedTables]');
 const auditLast=restore.indexOf("if(importTables.includes('audit_logs'))restoreOrder.push('audit_logs')");
 assert.ok(dependencyMap>=0&&dependencyVisit>dependencyMap&&dependencyTraversal>dependencyVisit&&dependencyAppend>dependencyTraversal&&orderedTables>dependencyAppend,'restore must visit each parent dependency before appending its child table');
 assert.ok(deleteInReverse>orderedTables&&clearGeneratedAudit>deleteInReverse,'dependent rows must be deleted before parent rows, then generated audit events cleared');
 assert.ok(auditRestoreOrder>clearGeneratedAudit&&auditLast>auditRestoreOrder,'clear trigger-generated restore events before restoring the original audit history last');
});

test('customer and broker screen transfers commit equal-and-opposite ledger legs atomically',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const customerStart=app.indexOf('const saveCustomerTransfer=async()=>{');
 const customerEnd=app.indexOf('const [selectedEntry',customerStart);
 const customer=app.slice(customerStart,customerEnd);
 assert.ok(customer.includes('await db.withTransactionAsync(async()=>{'),'customer transfer legs must share one transaction');
 assert.ok(customer.includes('from.id,transferCurrency,-n'),'customer source leg must be negative');
 assert.ok(customer.includes('to.id,transferCurrency,n'),'customer destination leg must be positive');
 assert.ok(!customer.includes('payments')&&!customer.includes('local_cash_movements'),'customer account transfer must not move cash');

 const brokerStart=app.indexOf('const saveBrokerTransfer=async()=>{');
 const brokerEnd=app.indexOf('const [selectedEntry',brokerStart);
 const broker=app.slice(brokerStart,brokerEnd);
 assert.ok(broker.includes('await db.withTransactionAsync(async()=>{'),'broker transfer legs must share one transaction');
 assert.ok(broker.includes("VALUES(?,NULL,?,?,?,?)',from.id,transferCurrency,-n"),'broker source leg must be negative and have no remittance link');
 assert.ok(broker.includes("VALUES(?,NULL,?,?,?,?)',to.id,transferCurrency,n"),'broker destination leg must be positive and have no remittance link');
 assert.ok(!broker.includes('payments')&&!broker.includes('local_cash_movements'),'broker account transfer must not move cash');
});


test('financial activity export preserves transaction details for payments trades remittances and expenses',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 assert.ok(app.includes("SELECT category,currency_code,amount,date,details FROM ("),'financial report query must load detail text');
 assert.ok(app.includes("['تاریخ','بخش','ارز','مبلغ','جزئیات']"),'financial report export must include a details column');
 assert.ok(app.includes("x.details||''"),'financial report export must retain each row detail');
});


test('fresh local-only startup bypasses Supabase auth and initializes the local SQLite database',()=>{
 const root=path.resolve(__dirname,'../..');
 const app=fs.readFileSync(path.join(root,'app-rn','App.tsx'),'utf8');
 const supabase=fs.readFileSync(path.join(root,'app-rn','supabase.ts'),'utf8');
 assert.ok(supabase.includes("process.env.EXPO_PUBLIC_LOCAL_ONLY !== 'false'"),'conversion build must default to local-only mode');
 assert.ok(supabase.includes(': null;'),'Supabase client must not be created in local-only mode');
 const authStart=app.indexOf('function AuthGate(');
 const localStart=app.indexOf('if(isLocalOnlyMode){',authStart);
 const localEnd=app.indexOf('const raw=await SecureStore.getItemAsync(CACHED_SESSION_KEY)',localStart);
 assert.ok(authStart>=0&&localStart>authStart&&localEnd>localStart,'local-only AuthGate must short-circuit before cached-session or network auth');
 const localAuth=app.slice(localStart,localEnd);
 assert.ok(localAuth.includes("id:'local-only-owner'")&&localAuth.includes('localOnly:true'),'fresh local install must use a distinct synthetic local identity');
 assert.ok(localAuth.includes("setDeviceState('approved')"),'local-only startup must not wait for server device approval');
 assert.ok(app.includes('<SQLiteProvider databaseName="hesab-ketab-rn.db" onInit={initializeDatabase}>'),'app root must initialize the local SQLite database before rendering authenticated screens');
});


test('broker physical cash treats RECEIVE as broker cash outflow and PAY as inflow',()=>{
 const root=path.resolve(__dirname,'../..');
 const prior=fs.readFileSync(path.join(root,'supabase/migrations','20261218132000_fix_broker_cash_balance_attribution.sql'),'utf8');
 const migration=fs.readFileSync(path.join(root,'supabase/migrations','20261222120000_fix_broker_physical_cash_payment_signs.sql'),'utf8');
 const oldExpr="CASE WHEN p.payload->>'type'='RECEIVE' THEN coalesce(nullif(p.payload->>'amount','')::numeric,0)\\n           ELSE -coalesce(nullif(p.payload->>'amount','')::numeric,0) END AS amount";
 const newExpr="CASE WHEN p.payload->>'type'='RECEIVE' THEN -coalesce(nullif(p.payload->>'amount','')::numeric,0)\\n           ELSE coalesce(nullif(p.payload->>'amount','')::numeric,0) END AS amount";
 assert.ok(prior.includes(oldExpr),'prior migration must contain the original broker payment sign convention');
 assert.ok(migration.includes(newExpr),'new migration must reverse RECEIVE/PAY signs from the broker perspective');
 assert.equal(migration.replace(newExpr,oldExpr).replace(/^--.*\\n/gm,'').trimEnd(),prior.trimEnd(),'migration must preserve the prior function except for the targeted payment sign correction');
});
