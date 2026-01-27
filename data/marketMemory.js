(function(global){
  // MarketMemory: stores ticks and provides volatility/time-based helpers
  const MarketMemory = (function(){
    const ticks = [];
    const digits = [];
    const maxTicks = 5000;

    function addTick(t){
      if(!t) return;
      const entry = {price: Number(t.price), ts: t.ts||Date.now(), digit: typeof t.digit==='number'? (t.digit|0) : undefined};
      ticks.push(entry);
      if(typeof entry.digit==='number') digits.push({digit:entry.digit, ts: entry.ts});
      while(ticks.length>maxTicks) ticks.shift();
      while(digits.length>maxTicks) digits.shift();
      try{ if(window.AuditLogger && typeof window.AuditLogger.logTick === 'function') window.AuditLogger.logTick(entry); }catch(e){}
      if(window && window.BOT_DEBUG){ try{ console.debug('[MarketMemory] addTick', { price: entry.price, digit: entry.digit, ticks: ticks.length, digits: digits.length }); }catch(e){} }
    }

    function getTicks(n=200){ return ticks.slice(-n); }
    function getDigits(n=200){ return digits.slice(-n); }

    function clear(){ ticks.length = 0; digits.length = 0; try{ if(window.AuditLogger && typeof window.AuditLogger.log === 'function') window.AuditLogger.log({ event:'MARKET_MEMORY_CLEARED', ts: Date.now() }); }catch(e){} }

    function getVolatility(n=128){ const s = getTicks(n).map(x=>x.price); if(s.length<2) return 0; const diffs=[]; for(let i=1;i<s.length;i++) diffs.push(Math.abs(s[i]-s[i-1])); const mean = diffs.reduce((a,b)=>a+b,0)/diffs.length; const variance = diffs.reduce((a,b)=>a+Math.pow(b-mean,2),0)/diffs.length; const std = Math.sqrt(variance); const avgPrice = s.reduce((a,b)=>a+b,0)/s.length || 1; return Math.min(1, (std/Math.max(1,avgPrice))*10); }

    return { addTick, getTicks, getDigits, getVolatility, clear };
  })();

  global.MarketMemory = MarketMemory;
})(window);
