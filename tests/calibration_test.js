// Test calibration API in AdvanX
try{ if (typeof global !== 'undefined' && typeof global.window === 'undefined') global.window = global; require('../advanx.js'); }catch(e){ }
const AdvanX = (typeof global !== 'undefined' && global.AdvanX) ? global.AdvanX : (typeof window !== 'undefined' && window.AdvanX ? window.AdvanX : null);
if (!AdvanX) { console.error('AdvanX not found'); process.exit(2); }

// set a known platt calibration and verify mapping
AdvanX.setCalibration({ method: 'platt', params: { a: 2.0, b: -1.0 } });
const raw = 0.5; // raw score
const calibrated = AdvanX.applyCalibration(raw);
// expected logistic: 1/(1+exp(-(2*0.5-1))) = 1/(1+exp(0)) = 0.5
if (Math.abs(calibrated - 0.5) > 1e-6){ console.error('Calibration mapping incorrect', calibrated); process.exit(3); }

// test clearing
AdvanX.setCalibration(null);
const noCal = AdvanX.applyCalibration(0.4);
if (Math.abs(noCal - 0.4) > 1e-9){ console.error('Clearing calibration failed', noCal); process.exit(4); }

console.log('Calibration test passed'); process.exit(0);
