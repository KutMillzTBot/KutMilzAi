/* AdvanX - Analysis-only module
   - Non-invasive UI and API for market analysis
   - Does NOT place trades or modify execution logic
   - Usage: call AdvanX.update(data) with market snapshot objects
*/
(function(global){
  const AdvanX = {};

  // Internal state
  const state = {
    lastTimestamp: 0,
    active: false,
    smoothing: 0.12, // ema smoothing for confidence
    blendedConfidenceEMA: null,
    lastReport: null,
    modelWeights: { stat: 0.35, pattern: 0.30, regime: 0.20, anomaly: 0.15 },
    historyWindow: [],
    maxHistory: 256
  };

  // audit trail (keeps recent decision records)
  state.audit = [];

  // Helpers
  function clamp01(v){ return Math.max(0, Math.min(1, v)); }
  function pct(v){ return Math.round(clamp01(v)*100); }

  // Calibration config: set via `AdvanX.setCalibration({ method:'platt', params:{a:..., b:...} })`
  // `applyCalibration(score)` will map a raw 0..1 score into a calibrated probability 0..1
  AdvanX.calibration = { method: null, params: null };
  AdvanX.setCalibration = function(cfg){ AdvanX.calibration = cfg || { method: null, params: null }; return AdvanX; };
  AdvanX.applyCalibration = function(score){
    try{
      if (!AdvanX.calibration || !AdvanX.calibration.method) return score;
      const method = AdvanX.calibration.method;
      const p = AdvanX.calibration.params || {};
      if (method === 'platt' && typeof p.a === 'number' && typeof p.b === 'number'){
        const z = (p.a * score) + p.b;
        const y = 1 / (1 + Math.exp(-z));
        return Math.max(0, Math.min(1, y));
      }
      return score;
    }catch(e){ return score; }
  };

  // RawAnalyzer: central raw-tick formula used across UI and analyzers
  // computeFromTicks(ticks, opts) -> { counts, total, freqs, topDigit, confidence (0..100), raw: { volatility } }
  (function(global){
    function computeVolatilityFromTicks(ticks){
      if(!Array.isArray(ticks) || ticks.length < 2) return 0;
      const prices = ticks.map(t=> Number(t.price)).filter(p=>!isNaN(p));
      if(prices.length < 2) return 0;
      const diffs = [];
      for(let i=1;i<prices.length;i++) diffs.push(Math.abs(prices[i]-prices[i-1]));
      const mean = diffs.reduce((a,b)=>a+b,0)/diffs.length || 0;
      const variance = diffs.reduce((a,b)=>a+Math.pow(b-mean,2),0)/diffs.length || 0;
      const std = Math.sqrt(variance);
      const avgPrice = prices.reduce((a,b)=>a+b,0)/prices.length || 1;
      return Math.min(1, (std/Math.max(1,avgPrice))*10);
    }

    function computeFromTicks(ticks, opts){
      opts = opts || {};
      const lookback = Number.isFinite(Number(opts.lookback)) ? Number(opts.lookback) : (Array.isArray(ticks)? ticks.length : 0);
      const slice = Array.isArray(ticks) ? ticks.slice(-lookback) : [];
      const counts = new Array(10).fill(0);
      for(const t of slice){ const d = (t && typeof t.digit === 'number') ? (t.digit|0) : (typeof t === 'number' ? (t|0) : NaN); if(Number.isInteger(d) && d>=0 && d<=9) counts[d]++; }
      const total = counts.reduce((a,b)=>a+b,0) || 0;
      const freqs = counts.map(c => total? (c/total) : 0);
      // Dirichlet / Laplace smoothing (symmetric alpha) — configurable via opts.alpha
      const alpha = (opts.alpha == null) ? 0.5 : Number(opts.alpha); // default 0.5 (Jeffreys-like)
      const smoothedCounts = counts.map(c => c + alpha);
      const smoothedTotal = smoothedCounts.reduce((a,b)=>a+b,0) || (alpha*10);
      const smoothedFreqs = smoothedCounts.map(c => smoothedTotal? (c/smoothedTotal) : 0);
      const maxFreq = smoothedFreqs.length? Math.max(...smoothedFreqs) : 0;
      const topDigit = smoothedFreqs.indexOf(maxFreq);

      const volatility = computeVolatilityFromTicks(slice);
      const cfg = Object.assign({ blendFactor: 0.7, baseline: 0.10 }, opts || {});
      // Use smoothed maxFreq for scoring to avoid overconfident spikes on small samples
      const freqScore = Math.max(0, (maxFreq - cfg.baseline) / (1 - cfg.baseline));
      const volScore = 1 - Math.min(1, volatility);
      const rawScore = (cfg.blendFactor * freqScore) + ((1 - cfg.blendFactor) * volScore);
      const score = Math.max(0, Math.min(1, rawScore));

      return { counts: counts.slice(), total, freqs, smoothedCounts: smoothedCounts.slice(), smoothedFreqs, topDigit: Number.isFinite(topDigit) ? topDigit : null, confidence: Math.round(score*100), components: { freqScore: Number(freqScore.toFixed(4)), volScore: Number(volScore.toFixed(4)), rawScore: Number(rawScore.toFixed(4)), baseline: cfg.baseline, blendFactor: cfg.blendFactor, alpha: Number(alpha) }, raw: { volatility } };
    }

    global.RawAnalyzer = global.RawAnalyzer || { computeFromTicks };
  })(window);

  // 1) Market Context Detection (simple heuristics)
  function detectMarketState(data){
    // data: { ticks: [{price,ts}], volatility, market_type }
    const vol = (data.volatility == null) ? 0 : clamp01(data.volatility);
    // tick velocity: normalized by recent price changes
    let vel = 0;
    if (data.ticks && data.ticks.length >= 2){
      const recent = data.ticks.slice(-8);
      let sum = 0;
      for (let i=1;i<recent.length;i++) sum += Math.abs(recent[i].price - recent[i-1].price);
      vel = clamp01(sum / (recent[0].price||1) );
    }

    // simple anomaly heuristic: very high vol + high vel
    // Provide compatibility shims so existing `index.html` calls work with the new AdvanX API
    (function(global){
      if (!global.AdvanX) return;
      const adv = global.AdvanX;

      // Lightweight buffers for tick ingestion
      const _buf = { ticks: [], digits: [], max: 512 };

      // Mode for compatibility: 'ACCU' or 'DIGITS' or null
      let _mode = null;

      function _pushTick(t){
        if (!t || typeof t.price !== 'number') return;
        _buf.ticks.push({ price: t.price, ts: t.time || Date.now() });
        if (typeof t.digit === 'number'){
          _buf.digits.push(t.digit|0);
          if (_buf.digits.length > _buf.max) _buf.digits.shift();
        }
        if (_buf.ticks.length > _buf.max) _buf.ticks.shift();
      }

      // onTick: called by existing code per tick; we build a simple snapshot and call adv.update()
      adv.onTick = function(tick){
        try{
          _pushTick(tick);
          // Build snapshot
          const lastN = _buf.ticks.slice(-32).map(x=>({price:x.price, ts:x.ts}));
          const digitCounts = new Array(10).fill(0);
          for (const d of _buf.digits.slice(-128)) if (Number.isInteger(d) && d>=0 && d<=9) digitCounts[d]++;
          const volatility = (tick.volatility != null) ? clamp01(tick.volatility) : null;
          const snap = { ticks: lastN, volatility: volatility, digit_counts: digitCounts, barrier_sensitivity: 0, pattern_persistence: 0, ts: tick.time || Date.now() };
          adv.update(snap);
        }catch(e){ console.warn('AdvanX.onTick shim error', e); }
        return adv;
      };

      // setMode compatibility
      adv.setMode = function(m){ _mode = m; return adv; };

      adv.pushDigits = function(arr){ try{ if (!Array.isArray(arr)) return adv; for(const d of arr) if (typeof d === 'number') _buf.digits.push(d|0); return adv; }catch(e){return adv;} };

      // getState: return simplified state for older UI hooks
      adv.getState = function(){
        const rep = adv.getReport() || {};
        const ai_conf = rep.ai_confidence || {};
        return {
          confidenceScore: (ai_conf.score != null) ? (ai_conf.score/100) : 0,
          marketState: (rep.market_state || 'NEUTRAL'),
          entryBias: (ai_conf.bias || 'Neutral').toUpperCase(),
          riskFlags: (rep.model_agreement && rep.model_agreement.anomaly_risk) ? [rep.model_agreement.anomaly_risk] : [],
          mode: _mode,
          lastUpdate: (rep.header) ? Date.now() : 0
        };
      };

      adv.getBuffers = function(){ return { ticks: _buf.ticks.slice(), digits: _buf.digits.slice() }; };

      adv.clear = function(){ _buf.ticks.length = 0; _buf.digits.length = 0; _mode = null; return adv; };

      // expose clamp helper to this scope
      function clamp01(v){ return Math.max(0, Math.min(1, v)); }

    })(window);

    // Internal feeder: privately sample available globals (`tickHistory`, `appState`) and feed adv.update()
    (function(){
      if (!window.AdvanX || typeof window.AdvanX.update !== 'function') return;
      function buildAndSendSnapshot(){
        try{
          const prices = (window.tickHistory && Array.isArray(window.tickHistory)) ? window.tickHistory.slice() : (window.appState && Array.isArray(window.appState.tickBuffer) ? window.appState.tickBuffer.slice() : []);
          const maxN = 64; const recent = prices.slice(-maxN).map(p => Number(p)).filter(x=>!isNaN(x));
          const lastTickAt = (window.appState && window.appState.lastTickAt) ? Number(window.appState.lastTickAt) : Date.now();
          const ticks = recent.map((p,i)=>({ price: p, ts: Number(lastTickAt) - (recent.length - 1 - i) * 1000 }));

          // simple volatility estimate
          let vol = 0;
          if (recent.length >= 2){
            const diffs = [];
            for (let i=1;i<recent.length;i++) diffs.push(Math.abs(recent[i] - recent[i-1]));
            const mean = diffs.reduce((a,b)=>a+b,0)/diffs.length || 0;
            const variance = diffs.reduce((a,b)=>a+(b-mean)*(b-mean),0)/diffs.length || 0;
            const std = Math.sqrt(variance);
            const avgPrice = recent.reduce((a,b)=>a+b,0)/recent.length || 1;
            vol = clamp01((std / Math.max(1,avgPrice)) * 10);
          }

          // digits
          // Prefer MarketMemory as canonical source for recent digits; fall back to appState.lastDigits
          let rawDigits = [];
          try{
            if (window.MarketMemory && typeof window.MarketMemory.getDigits === 'function'){
              rawDigits = window.MarketMemory.getDigits(200) || [];
            } else if (window.appState && Array.isArray(window.appState.lastDigits)){
              rawDigits = window.appState.lastDigits.slice(-200);
            }
          }catch(_){ rawDigits = (window.appState && Array.isArray(window.appState.lastDigits)) ? window.appState.lastDigits.slice(-200) : []; }
          const digit_counts = new Array(10).fill(0);
          for (const d of rawDigits){
            const val = (d && typeof d === 'object' && typeof d.digit === 'number') ? (d.digit|0) : ((typeof d === 'number') ? (d|0) : NaN);
            if (Number.isInteger(val) && val >= 0 && val <= 9) digit_counts[val]++;
          }

          const snapshot = {
            ticks: ticks,
            volatility: vol,
            digit_counts: digit_counts,
            barrier_sensitivity: (window.appState && typeof window.appState.barrierSensitivity === 'number') ? Number(window.appState.barrierSensitivity) : 0,
            pattern_persistence: (window.appState && typeof window.appState.patternPersistence === 'number') ? Number(window.appState.patternPersistence) : 0,
            ts: Date.now()
          };

          window.AdvanX.update(snapshot);
        }catch(e){ /* keep silent to avoid polluting console */ }
      }

      // Run quietly in background if environment present — internal only
      try{ buildAndSendSnapshot(); setInterval(buildAndSendSnapshot, 1000); }catch(e){ }
    })();
    const out = buildOutput(marketState, models, filtered);
    state.lastReport = out;

    // Update UI if present
    try{ if (global.AdvanXUI && typeof global.AdvanXUI.render === 'function') global.AdvanXUI.render(out); }catch(e){}

    return out;
  };

  AdvanX.getReport = function(){ return state.lastReport; };

  // Export audit as JSON string (browser: returns string; UI can trigger download)
  AdvanX.exportAudit = function(){ try{ return JSON.stringify(state.audit || []); }catch(e){ return '[]'; } };

  // Kill switch: externally controllable flag
  AdvanX.killSwitch = false;

  // Minimal update implementation: compute a lightweight report from incoming snapshot
  AdvanX.update = function(snapshot){
    try{
      snapshot = snapshot || {};
      const digit_counts = Array.isArray(snapshot.digit_counts) ? snapshot.digit_counts.slice(0,10) : [];
      const ticks = Array.isArray(snapshot.ticks) ? snapshot.ticks.slice(-64) : [];
      const volatility = (typeof snapshot.volatility === 'number') ? clamp01(snapshot.volatility) : 0;

      // expose config with sensible defaults
      AdvanX.config = AdvanX.config || {};
      const cfg = Object.assign({ blendFactor: 0.7, baseline: 0.10, digitThreshold: 0.15 }, AdvanX.config);

      // compute digit-derived confidence
      const counts = new Array(10).fill(0);
      for (const d of digit_counts){ const v = Number(d); if (Number.isFinite(v) && v>=0 && v<10) counts[v] = Number(d); }
      const total = counts.reduce((a,b)=>a+b,0) || 1;
      const freqs = counts.map(c=> c/total);
      const maxFreq = Math.max(...freqs);

      // require minimum top-digit frequency
      if (maxFreq < cfg.digitThreshold){
        state.lastReport = { header:{ts:Date.now(),source:'advanx-mini'}, ai_confidence:{ score:0, bias:'HOLD'}, market_state:'UNSTABLE', top_digit:null, digits:{counts, total}, raw:{volatility} };
        return state.lastReport;
      }

      // normalized frequency score (0..1)
      const freqScore = Math.max(0, (maxFreq - cfg.baseline) / (1 - cfg.baseline));
      // blend with inverse volatility
      const volScore = 1 - Math.min(1, volatility);
      const rawScore = (cfg.blendFactor * freqScore) + ((1 - cfg.blendFactor) * volScore);
      const score = Math.max(0, Math.min(1, rawScore));

      // Market state mapping
      let marketState = 'NEUTRAL';
      if (score < 0.40) marketState = 'UNSTABLE';
      else if (score < 0.60) marketState = 'NEUTRAL';
      else if (score < 0.80) marketState = 'FAVORABLE';
      else marketState = 'STRONG';

      // Entry bias conservative mapping
      const entryBias = score >= 0.6 ? (score >= 0.8 ? 'READY' : 'WAIT') : 'HOLD';

      const topDigit = freqs.indexOf(maxFreq);

      const calibrated = (typeof AdvanX.applyCalibration === 'function') ? AdvanX.applyCalibration(score) : score;
      const out = {
        header: { ts: Date.now(), source: 'advanx-mini' },
        ai_confidence: { score: Math.round(calibrated * 100), raw_score: Math.round(score * 100), bias: String(entryBias).toUpperCase(), calibrated: (AdvanX.calibration && AdvanX.calibration.method) ? AdvanX.calibration.method : null },
        market_state: marketState,
        top_digit: Number.isFinite(topDigit) ? topDigit : null,
        model_agreement: { anomaly_risk: (volatility > 0.8 ? 'HIGH_VOL' : null) },
        digits: { counts: counts.slice(), total: total },
        components: Object.assign({ freqScore: Number(freqScore.toFixed(4)), volScore: Number(volScore.toFixed(4)), rawScore: Number(rawScore.toFixed(4)), baseline: cfg.baseline, blendFactor: cfg.blendFactor }, { calibration: (AdvanX.calibration && AdvanX.calibration.params) ? AdvanX.calibration.params : null }),
        raw: { volatility }
      };

      // --- Drift detection: maintain rolling baseline and compute KL divergence vs current smoothed distribution
      try{
        // push recent digit_counts to historyWindow (keep fixed length)
        if (Array.isArray(digit_counts) && digit_counts.length === 10){
          state.historyWindow.push(digit_counts.slice(0,10));
          while(state.historyWindow.length > state.maxHistory) state.historyWindow.shift();
        }
        // compute baseline distribution by summing historyWindow
        const baselineCounts = new Array(10).fill(0);
        for(const arr of state.historyWindow){ if (!Array.isArray(arr)) continue; for(let i=0;i<10;i++) baselineCounts[i] += Number(arr[i]||0); }
        const baselineTotal = baselineCounts.reduce((a,b)=>a+b,0) || 1;
        const baselineFreqs = baselineCounts.map(c => baselineTotal ? (c/baselineTotal) : (1/10));

        // current smoothed frequencies: prefer components from RawAnalyzer if available in snapshot
        let currentFreqs = null;
        if (snapshot.smoothedFreqs && Array.isArray(snapshot.smoothedFreqs)) currentFreqs = snapshot.smoothedFreqs.slice(0,10);
        // fallback to normalized digit_counts
        if (!currentFreqs){ const t = total || 1; currentFreqs = counts.map(c => t? (c/t) : (1/10)); }

        // kl divergence helper
        function klDiv(p,q){ const eps = 1e-9; let s = 0; for(let i=0;i<Math.max(p.length,q.length);i++){ const pi = (p[i]||0)+eps; const qi = (q[i]||0)+eps; s += pi * Math.log(pi/qi); } return s; }
        const driftKL = klDiv(currentFreqs, baselineFreqs);
        out.model_agreement.drift_kl = Number(driftKL.toFixed(6));

        const driftThreshold = (AdvanX.config && typeof AdvanX.config.driftThreshold === 'number') ? AdvanX.config.driftThreshold : 0.05;
        if (driftKL > driftThreshold) {
          out.model_agreement.anomaly_risk = out.model_agreement.anomaly_risk ? out.model_agreement.anomaly_risk + '|DRIFT_HIGH' : 'DRIFT_HIGH';
        }
      }catch(e){ /* keep silent on drift errors */ }

      // --- Append audit entry (trimmed)
      try{
        const audit = { ts: Date.now(), top_digit: out.top_digit, score: out.ai_confidence.score, bias: out.ai_confidence.bias, market_state: out.market_state, total: out.digits.total, components: out.components, raw: out.raw, model_agreement: out.model_agreement };
        state.audit = state.audit || [];
        state.audit.push(audit);
        if (state.audit.length > 2000) state.audit.shift();
      }catch(_){ }

      state.lastReport = out;
      return out;
    }catch(e){ console.warn('AdvanX.update error', e); return null; }
  };

  AdvanX.reset = function(){ state.historyWindow = []; state.blendedConfidenceEMA = null; state.lastReport = null; state.active = false; };

  // Ensure compatibility: always expose onTick and getState so UI can call them
  AdvanX.onTick = AdvanX.onTick || function(tick){
    try{
      // build a minimal snapshot (prefer MarketMemory for history data when available)
      const lastN = (window && window.MarketMemory && typeof window.MarketMemory.getTicks === 'function') ? window.MarketMemory.getTicks(32) : (tick ? [tick] : []);
      const digitCounts = new Array(10).fill(0);
      if (window && window.MarketMemory && typeof window.MarketMemory.getDigits === 'function'){
        const d = window.MarketMemory.getDigits(128) || [];
        for(const x of d){ const dd = (x && typeof x.digit === 'number') ? x.digit|0 : (typeof x === 'number' ? x|0 : NaN); if (Number.isInteger(dd) && dd>=0 && dd<=9) digitCounts[dd]++; }
      } else if (tick && typeof tick.digit === 'number'){
        digitCounts[(tick.digit|0)]++;
      }
      const volatility = (tick && typeof tick.volatility === 'number') ? clamp01(tick.volatility) : (window && window.MarketMemory ? window.MarketMemory.getVolatility && window.MarketMemory.getVolatility(64) || 0 : 0);
      const snap = { ticks: lastN, volatility: volatility, digit_counts: digitCounts, ts: tick && tick.time ? tick.time : Date.now() };
      AdvanX.update(snap);
    }catch(e){ console.warn('AdvanX.onTick error', e); }
    return AdvanX;
  };

  AdvanX.getState = AdvanX.getState || function(){
    try{
      const rep = AdvanX.getReport ? AdvanX.getReport() : state.lastReport;
      const ai_conf = rep && rep.ai_confidence ? rep.ai_confidence : {};
      return {
        confidenceScore: (ai_conf.score != null) ? (Number(ai_conf.score)/100) : 0,
        marketState: rep && rep.market_state ? rep.market_state : 'NEUTRAL',
        entryBias: ai_conf && ai_conf.bias ? String(ai_conf.bias).toUpperCase() : 'HOLD',
        riskFlags: (rep && rep.model_agreement && rep.model_agreement.anomaly_risk) ? [rep.model_agreement.anomaly_risk] : [],
        mode: state.mode || null,
        lastUpdate: rep && rep.header && rep.header.ts ? rep.header.ts : Date.now()
      };
    }catch(e){ console.warn('AdvanX.getState error', e); return { confidenceScore:0, marketState:'NEUTRAL', entryBias:'HOLD', riskFlags:[], mode:null, lastUpdate: Date.now() }; }
  };

  // expose to global
  global.AdvanX = AdvanX;
})(window);

// Minimal UI bridge (optional global) — index.html will provide AdvanXUI.render
 // AdvanX — Advanced Market Intelligence Engine (lightweight, passive analyzer)
// Exposes `window.AdvanX` with non-invasive analysis following the system prompt.
(function(){
  'use strict';
  if (window.AdvanX) return;

  const DEFAULT = {
    mode: null, // 'ACCU' or 'DIGITS'
    confidenceScore: 0,
    marketState: 'NEUTRAL',
    entryBias: 'HOLD',
    riskFlags: [],
    analysisIntegrity: 'RAW',
    lastUpdate: 0
  };

  const state = Object.assign({}, DEFAULT);

  // Internal buffers (kept short and raw only)
  const buffers = {
    ticks: [], // raw tick prices or last-digit entries, depending on mode
    digits: []
  };

  // Config
  const cfg = {
    maxTicks: 256,
    digitWindow: 100,
    minTicksForAnalysis: 3
  };

  function setMode(m){
    if (m !== 'ACCU' && m !== 'DIGITS' && m !== null) return;
    state.mode = m;
    clearBuffers();
    state.confidenceScore = 0;
    state.marketState = 'NEUTRAL';
    state.entryBias = 'HOLD';
    state.riskFlags = [];
    state.lastUpdate = Date.now();
  }

  function clearBuffers(){ buffers.ticks.length = 0; buffers.digits.length = 0; }

  // Ingest one tick (raw market data). tick should be {price: number, time: ms}
  function onTick(tick){
    try{
      if(!tick || typeof tick.price !== 'number') return;
      buffers.ticks.push({p: tick.price, t: tick.time || Date.now()});
      if (buffers.ticks.length > cfg.maxTicks) buffers.ticks.shift();
      // If DIGITS mode and tick includes digit, push to digits buffer
      if (typeof tick.digit === 'number'){
        buffers.digits.push(tick.digit|0);
        if (buffers.digits.length > cfg.digitWindow) buffers.digits.shift();
      }
      // Recompute internal state every tick when active
      if (state.mode) recompute();
    }catch(e){ console.warn('AdvanX onTick error', e); }
  }

  // Recompute analysis based only on raw buffers and the configured mode
  function recompute(){
    try{
      state.riskFlags = [];
      state.analysisIntegrity = 'RAW';
      state.lastUpdate = Date.now();
      if (state.mode === 'ACCU') return recomputeAccu();
      if (state.mode === 'DIGITS') return recomputeDigits();
      // inactive
      state.confidenceScore = 0;
      state.marketState = 'NEUTRAL';
      state.entryBias = 'HOLD';
      return;
    }catch(e){ console.warn('AdvanX recompute error', e); }
  }

  function recomputeAccu(){
    // Market structure: use tick price series
    const series = buffers.ticks.slice(-Math.max(1, cfg.minTicksForAnalysis));
    if (!series.length){ state.confidenceScore = 0; state.entryBias='HOLD'; state.marketState='NEUTRAL'; return; }

    // Compute simple directional consistency and volatility
    let up=0, down=0, changes=[];
    for (let i=1;i<series.length;i++){ const d = series[i].p - series[i-1].p; changes.push(d); if (d>0) up++; else if (d<0) down++; }
    const totalMoves = Math.max(1, up+down);
    const dirConsistency = Math.max(up,down) / totalMoves; // 0.5..1.0

    // volatility: std dev of changes
    const mean = changes.reduce((a,b)=>a+b,0)/Math.max(1,changes.length);
    const variance = changes.reduce((a,b)=>a+Math.pow(b-mean,2),0)/Math.max(1,changes.length);
    const std = Math.sqrt(variance);

    // Spike detection: large instantaneous moves relative to std
    const spike = changes.some(c=> Math.abs(c) > Math.max(1e-8, 6 * std));
    if (spike) state.riskFlags.push('VOLATILITY_SPIKE');

    // Directional decay: compare recent consistency vs earlier
    const half = Math.max(1, Math.floor(series.length/2));
    let up1=0, down1=0, up2=0, down2=0;
    for (let i=1;i<series.length;i++){
      const d = series[i].p - series[i-1].p;
      if (i<=half){ if (d>0) up1++; else if(d<0) down1++; }
      else { if (d>0) up2++; else if(d<0) down2++; }
    }
    const early = Math.max(up1,down1)/Math.max(1, up1+down1);
    const recent = Math.max(up2,down2)/Math.max(1, up2+down2);
    if (recent < early * 0.7) state.riskFlags.push('PATTERN_DECAY');

    // Confidence scoring: combine dirConsistency and low volatility
    // Map to 0..1 without clamping or forced minimums
    let raw = dirConsistency * (1/(1+std));
    if (!isFinite(raw) || raw<=0) raw = 0;
    // normalize roughly to 0..1 using a heuristic
    const score = Math.min(1, raw);
    state.confidenceScore = Number(score.toFixed(4));

    // MarketState mapping
    if (state.confidenceScore < 0.40) state.marketState='UNSTABLE';
    else if (state.confidenceScore < 0.60) state.marketState='NEUTRAL';
    else if (state.confidenceScore < 0.80) state.marketState='FAVORABLE';
    else state.marketState='STRONG';

    // Entry bias conservative mapping
    state.entryBias = state.confidenceScore >= 0.6 ? (state.confidenceScore >= 0.8 ? 'READY' : 'WAIT') : 'HOLD';
  }

  function recomputeDigits(){
    const digits = buffers.digits.slice(-cfg.digitWindow);
    if (!digits.length){ state.confidenceScore = 0; state.entryBias='HOLD'; state.marketState='NEUTRAL'; return; }

    // frequency distribution
    const counts = new Array(10).fill(0);
    for(const d of digits){ if (Number.isInteger(d) && d>=0 && d<=9) counts[d]++; }
    const total = counts.reduce((a,b)=>a+b,0) || 1;
    const freqs = counts.map(c=> c/total);

    // Over-representation detection: top freq vs expected 0.1
    const maxFreq = Math.max(...freqs);
    const meanDev = freqs.reduce((a,b)=>a+Math.abs(b-0.1),0)/10; // deviation from uniform

    // clustering detection: measure runs of repeated digits
    let maxRun = 1, curRun = 1;
    for(let i=1;i<digits.length;i++){ if (digits[i]===digits[i-1]) curRun++; else { maxRun = Math.max(maxRun, curRun); curRun = 1; } }
    maxRun = Math.max(maxRun, curRun);
    if (maxRun/digits.length > 0.25) state.riskFlags.push('FAKE_STREAK');

    // volatility in timing not available here (caller may pass timing), so keep simple

    // Confidence heuristic: prefer distributions close to uniform being low confidence; over/under patterns increase confidence but penalize clustering
    let raw = Math.max(0, (maxFreq - 0.1) * 5); // scale so small overrepresentation maps to 0..1
    raw = raw * (1 - Math.min(0.7, maxRun/digits.length));
    if (!isFinite(raw) || raw<=0) raw = 0;
    const score = Math.min(1, raw);
    state.confidenceScore = Number(score.toFixed(4));

    if (state.confidenceScore < 0.40) state.marketState='UNSTABLE';
    else if (state.confidenceScore < 0.60) state.marketState='NEUTRAL';
    else if (state.confidenceScore < 0.80) state.marketState='FAVORABLE';
    else state.marketState='STRONG';

    state.entryBias = state.confidenceScore >= 0.6 ? (state.confidenceScore >= 0.8 ? 'READY' : 'WAIT') : 'HOLD';
  }

  // Public API
  window.AdvanX = {
    init(options){ Object.assign(cfg, options||{}); return window.AdvanX; },
    setMode(mode){ setMode(mode); return window.AdvanX; },
    onTick(tick){ onTick(tick); return window.AdvanX; },
    pushDigits(arr){ try{ if(!Array.isArray(arr)) return; for(const d of arr){ if (typeof d === 'number') buffers.digits.push(d|0); if (buffers.digits.length>cfg.digitWindow) buffers.digits.shift(); } recompute(); }catch(e){} return window.AdvanX; },
    getState(){ return Object.assign({}, state); },
    getBuffers(){ return { ticks: buffers.ticks.slice(), digits: buffers.digits.slice() }; },
    clear(){ clearBuffers(); setMode(null); return window.AdvanX; }
  };

})();
