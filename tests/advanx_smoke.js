// Simple smoke test for AdvanX.update()
(function(){
  try{
    // Provide a minimal `window` global so advanx.js attaches to it when required
    if (typeof global !== 'undefined' && typeof global.window === 'undefined') global.window = global;
    require('../advanx.js');
  }catch(e){ /* ignore */ }
  const AdvanX = (typeof global !== 'undefined' && global.AdvanX) ? global.AdvanX : (typeof window !== 'undefined' && window.AdvanX ? window.AdvanX : null);
  if (!AdvanX) { console.error('AdvanX not found'); process.exit(2); }

  // configure slightly different blend to test config path
  AdvanX.config = { blendFactor: 0.75, baseline: 0.10, digitThreshold: 0.12 };

  const snapshot = {
    digit_counts: [5,2,1,3,2,0,0,10,1,1],
    ticks: Array.from({length:50}).map((_,i)=>({price:100+i,time:Date.now()-i*1000})),
    volatility: 0.12
  };

  const report = AdvanX.update(snapshot);
  console.log('AdvanX smoke report:', JSON.stringify(report, null, 2));
  const state = AdvanX.getReport ? AdvanX.getReport() : (AdvanX.getState && AdvanX.getState());
  console.log('AdvanX.getReport():', JSON.stringify(state, null, 2));
})();
