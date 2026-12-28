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


test('daily close uses current book balance and does not carry prior physical difference forward',()=>{
 const {calculateDailySystemClosing}=require('../.test-build/accounting.js');
 assert.equal(calculateDailySystemClosing(1300,1000,900),1300);
 assert.equal(calculateDailySystemClosing(1300,1000,1100),1300);
 assert.equal(calculateDailySystemClosing(1300,null,null),1300);
});


test('counter-currency conversion follows the displayed rate convention for AFN and cross-currency pairs',()=>{
 const {calculateCounterAmount}=require('../.test-build/accounting.js');
 assert.equal(calculateCounterAmount(10,70,'USD','AFN'),700);
 assert.equal(calculateCounterAmount(2800,280,'PKR','USD'),10);
 assert.equal(calculateCounterAmount(100,0.25,'USD','PKR'),400);
 assert.equal(calculateCounterAmount(700,0.25,'AFN','PKR'),2800);
});


test('broker payment ledger keeps receipts positive and payments negative',()=>{
 const {calculateBrokerLedgerSignedAmount}=require('../.test-build/accounting.js');
 assert.equal(calculateBrokerLedgerSignedAmount('RECEIVE',125),125);
 assert.equal(calculateBrokerLedgerSignedAmount('PAY',125),-125);
 assert.equal(calculateBrokerLedgerSignedAmount('PAY',-125),-125);
});
