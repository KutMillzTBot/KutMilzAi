// Test AdvanX.update and getReport/getState
try{ if (typeof global !== 'undefined' && typeof global.window === 'undefined') global.window = global; require('../advanx.js'); }catch(e){}
const AdvanX = (typeof global !== 'undefined' && global.AdvanX) ? global.AdvanX : (typeof window !== 'undefined' && window.AdvanX ? window.AdvanX : null);
if (!AdvanX || typeof AdvanX.update !== 'function'){
  console.error('AdvanX not initialized'); process.exit(2);
}

const snapshot = {
  digit_counts: [3,3,3,3,3,3,3,3,3,3],
  ticks: Array.from({length:32}).map((_,i)=>({ price: 100 + i, ts: Date.now() - (32-i)*1000, digit: i%10 })),
  volatility: 0.05
};
const report = AdvanX.update(snapshot);
if (!report || !report.ai_confidence || typeof report.ai_confidence.score !== 'number'){
  console.error('AdvanX.update failed to return ai_confidence', report); process.exit(3);
}
const state = AdvanX.getState ? AdvanX.getState() : null;
if (!state || typeof state.confidenceScore !== 'number'){
  console.error('AdvanX.getState failed', state); process.exit(4);
}
console.log('AdvanX update test passed'); process.exit(0);
