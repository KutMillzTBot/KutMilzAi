(function(global){
  // Simple persistent digit stats store (optional localStorage)
  const KEY = 'BOT_DIGIT_STATS_V1';
  const store = { totals: new Array(10).fill(0), trades:0 };
  try{ const raw = localStorage.getItem(KEY); if(raw) Object.assign(store, JSON.parse(raw)); }catch(e){}

  function record(digit, profit){ if(typeof digit!=='number') return; store.totals[digit]++; store.trades++; try{ localStorage.setItem(KEY, JSON.stringify(store)); }catch(e){} }
  function getTotals(){ return store.totals.slice(); }
  function reset(){ store.totals = new Array(10).fill(0); store.trades = 0; try{ localStorage.setItem(KEY, JSON.stringify(store)); }catch(e){} }

  global.DigitStatsStore = { record, getTotals, reset };
})(window);
