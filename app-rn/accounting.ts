
/** Convert a source amount using the UI's rate convention: AFN per source unit when receiving AFN, otherwise source units per one counter unit. */
export function calculateCounterAmount(amount:number,rate:number,sourceCurrency:string,counterCurrency:string):number {
 if(!Number.isFinite(amount)||!Number.isFinite(rate)||rate<=0||amount<0) return 0;
 return counterCurrency==='AFN' ? amount*rate : amount/rate;
}

export type FxTrade = { id:number; direction:string; currency_code:string; counter_currency_code?:string|null; foreign_amount:number; exchange_rate:number; date:string };
export type FxProfit = { currency_code:string; counter_currency_code:string; profit:number; matchedAmount:number; unmatchedAmount:number };

export function calculateWeightedFxProfit(trades:FxTrade[],period:string,endDate?:string):FxProfit[] {
 const stock:Record<string,{amount:number;cost:number}>={};
 const realized:Record<string,{currency_code:string;counter_currency_code:string;profit:number;matchedAmount:number;unmatchedAmount:number}>={};
 for(const trade of trades){
  const code=trade.currency_code;
  const counter=trade.counter_currency_code||'AFN';
  const key=code+'|'+counter;
  const holding=stock[key]||(stock[key]={amount:0,cost:0});
  const summary=realized[key]||(realized[key]={currency_code:code,counter_currency_code:counter,profit:0,matchedAmount:0,unmatchedAmount:0});
  const qty=Number(trade.foreign_amount)||0;
  const rate=Number(trade.exchange_rate)||0;
  if(qty<=0||rate<=0)continue;
  // AFN rates are counter units per source unit; cross-currency rates
  // follow the form label (source units per one counter unit), so invert.
  const counterUnitsPerSource=counter==='AFN'?rate:1/rate;
  if(!Number.isFinite(counterUnitsPerSource)||counterUnitsPerSource<=0)continue;
  if(trade.direction==='BUY'){
   const next=holding.amount+qty;
   holding.cost=next>0?((holding.amount*holding.cost)+(qty*counterUnitsPerSource))/next:0;
   holding.amount=next;
  }else if(trade.direction==='SELL'){
   const matched=Math.min(qty,Math.max(0,holding.amount));
   const unmatched=Math.max(0,qty-matched);
   if(trade.date>=period.trim()&&(!endDate||trade.date<=endDate.trim())){
    summary.profit+=(counterUnitsPerSource-holding.cost)*matched;
    summary.matchedAmount+=matched;
    summary.unmatchedAmount+=unmatched;
   }
   holding.amount=Math.max(0,holding.amount-matched);
   if(holding.amount===0)holding.cost=0;
  }
 }
 return Object.values(realized)
  .filter(value=>value.matchedAmount>0||value.unmatchedAmount>0)
  .sort((a,b)=>(a.currency_code+'|'+a.counter_currency_code).localeCompare(b.currency_code+'|'+b.counter_currency_code));
}


/** Carry a prior physical-count difference into the next day's opening cash. */
export function calculateDailySystemClosing(currentBookBalance:number,previousSystemClosing?:number|null,previousCountedClosing?:number|null):number {
 const current=Number(currentBookBalance)||0;
 if(previousSystemClosing===null||previousSystemClosing===undefined||previousCountedClosing===null||previousCountedClosing===undefined)return current;
 const previousSystem=Number(previousSystemClosing),previousCounted=Number(previousCountedClosing);
 if(!Number.isFinite(previousSystem)||!Number.isFinite(previousCounted))return current;
 return previousCounted+(current-previousSystem);
}
