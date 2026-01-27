// Test RawAnalyzer.computeFromTicks
try{
  if (typeof global !== 'undefined' && typeof global.window === 'undefined') global.window = global;
  require('../advanx.js');
}catch(e){}
const RawAnalyzer = (typeof global !== 'undefined' && global.RawAnalyzer) ? global.RawAnalyzer : (typeof window !== 'undefined' && window.RawAnalyzer ? window.RawAnalyzer : null);
if (!RawAnalyzer || typeof RawAnalyzer.computeFromTicks !== 'function'){
  console.error('RawAnalyzer not found');
  process.exit(2);
}

const ticks = [];
for(let i=0;i<30;i++) ticks.push({ price: 100 + i, ts: Date.now() - (30-i)*1000, digit: i%10 });
const out = RawAnalyzer.computeFromTicks(ticks, { lookback: 30, blendFactor: 0.7, baseline: 0.1 });
if (!out || !Array.isArray(out.counts) || typeof out.total !== 'number' || typeof out.confidence !== 'number'){
  console.error('RawAnalyzer returned invalid output', out);
  process.exit(3);
}
console.log('RawAnalyzer test passed');
process.exit(0);
