(function(global){
  // TickStream: central hub that stores raw ticks and notifies subscribers
  const TickStream = (function(){
    const ticks = []; // {price, ts, digit?}
    const subscribers = new Set();
    const maxHistory = 2000;
    const pendingForMemory = [];
    let memoryFlushHandle = null;

    function addTick(tick){
      if(!tick) return;
      // require a finite numeric price to avoid NaN/Infinity slipping through
      const p = (typeof tick.price === 'number') ? tick.price : Number(tick.price);
      if(!Number.isFinite(p)) return;
      const t = { price: Number(p), ts: tick.ts || Date.now() };
      // ensure a digit is always available by deriving from price when not explicitly provided
      if (typeof tick.digit === 'number') t.digit = tick.digit|0;
      else if (Number.isFinite(t.price)) t.digit = Math.floor(Math.abs(Number(t.price))) % 10;
      ticks.push(t);
      while(ticks.length > maxHistory) ticks.shift();
      // notify
      if(window && window.BOT_DEBUG){
        try{ console.debug('[TickStream] addTick', { price: t.price, ts: t.ts, digit: t.digit, subscribers: subscribers.size }); }catch(e){}
      }
      for(const s of subscribers) try{ s.onTick && s.onTick(t); }catch(e){}
      // also update MarketMemory if present; if not yet available, buffer for later
      try{
        if(window.MarketMemory && typeof window.MarketMemory.addTick === 'function'){
          window.MarketMemory.addTick(t);
        } else {
          pendingForMemory.push(t);
          // start a short interval to attempt flush if not already running
          if(!memoryFlushHandle){
            memoryFlushHandle = setInterval(()=>{
              try{
                if(window.MarketMemory && typeof window.MarketMemory.addTick === 'function'){
                  while(pendingForMemory.length){ window.MarketMemory.addTick(pendingForMemory.shift()); }
                  clearInterval(memoryFlushHandle); memoryFlushHandle = null;
                }
              }catch(e){}
            }, 500);
          }
        }
      }catch(e){}
    }

    function getRecent(n=100){ return ticks.slice(-n); }
    function subscribe(obj){ if(!obj) return; subscribers.add(obj); if(typeof obj.init === 'function') try{ obj.init(); }catch(e){}; }
    function unsubscribe(obj){ subscribers.delete(obj); }

    return { addTick, getRecent, subscribe, unsubscribe };
  })();

  global.TickStream = TickStream;
})(window);
