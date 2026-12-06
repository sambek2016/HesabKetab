const test=require('node:test');
const assert=require('node:assert/strict');
const {calculateWeightedFxProfit}=require('../.test-build/accounting.js');
const trade=(id,direction,currency_code,foreign_amount,exchange_rate,date='2026-12-06')=>({id,direction,currency_code,foreign_amount,exchange_rate,date});

test('simple sale uses average cost from earlier buy',()=>{
 const result=calculateWeightedFxProfit([trade(1,'BUY','PKR',100,280),trade(2,'SELL','PKR',40,285)],'');
 assert.deepEqual(result,[{currency_code:'PKR',profit:200,matchedAmount:40,unmatchedAmount:0}]);
});
test('multiple buys calculate weighted average cost',()=>{
 const result=calculateWeightedFxProfit([trade(1,'BUY','PKR',100,280),trade(2,'BUY','PKR',100,300),trade(3,'SELL','PKR',150,295)],'');
 assert.deepEqual(result,[{currency_code:'PKR',profit:750,matchedAmount:150,unmatchedAmount:0}]);
});
test('sale without prior stock is flagged and earns no matched profit',()=>{
 const result=calculateWeightedFxProfit([trade(1,'SELL','PKR',60,300),trade(2,'BUY','PKR',100,280),trade(3,'SELL','PKR',20,290)],'');
 assert.deepEqual(result,[{currency_code:'PKR',profit:200,matchedAmount:20,unmatchedAmount:60}]);
});
test('period filters sales but preserves earlier inventory cost',()=>{
 const result=calculateWeightedFxProfit([trade(1,'BUY','USD',100,70,'2026-11-01'),trade(2,'SELL','USD',20,75,'2026-12-05'),trade(3,'SELL','USD',10,74,'2026-11-20')],'2026-12');
 assert.deepEqual(result,[{currency_code:'USD',profit:100,matchedAmount:20,unmatchedAmount:0}]);
});
test('currencies keep separate inventory',()=>{
 const result=calculateWeightedFxProfit([trade(1,'BUY','PKR',100,280),trade(2,'SELL','USD',10,80),trade(3,'SELL','PKR',10,290)],'');
 assert.deepEqual(result,[{currency_code:'PKR',profit:100,matchedAmount:10,unmatchedAmount:0},{currency_code:'USD',profit:0,matchedAmount:0,unmatchedAmount:10}]);
});
