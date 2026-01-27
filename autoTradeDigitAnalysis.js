// autoTradeDigitAnalysis.js
// Reads StateManager digit output and KutAiX windows to decide if digit conditions
// are good enough to allow an auto trade. Pure analysis: never changes strategy.

(function(global){
  function safeState(){
    try{
      return (global.StateManager && typeof global.StateManager.getState === 'function')
        ? global.StateManager.getState()
        : null;
    }catch(_){ return null; }
  }

  // options: { minConfidencePct, minTopGapPct, minSamples }
  function analyze(options){
    const opt = Object.assign({
      minConfidencePct: 55,
      minTopGapPct: 5,   // top digit must beat runner-up by at least this percent
      minSamples: 30
    }, options || {});

    const st = safeState();
    if(!st || !st.digit || !Array.isArray(st.digit.probs)){
      return {
        allow: false,
        reason: 'No digit analysis available',
        recommendedDigit: null,
        digitScore: 0
      };
    }

    const probs = st.digit.probs.slice(0,10).map(p=> Number(p) || 0);
    const baseConf = typeof st.digit.confidence === 'number' ? (st.digit.confidence * 100) : 0;

    // derive a lightweight "sample size" proxy from MarketMemory if available
    let samples = 0;
    try{
      if(global.MarketMemory && typeof global.MarketMemory.getDigits === 'function'){
        samples = (global.MarketMemory.getDigits(256) || []).length;
      }
    }catch(_){}

    // rank digits by probability
    const ranked = probs.map((p,i)=>({p, i})).sort((a,b)=>b.p-a.p);
    const top = ranked[0] || {p:0, i:null};
    const second = ranked[1] || {p:0, i:null};
    const gap = Math.max(0, (top.p - second.p) * 100); // in percentage points

    // compute a composite digitScore (0..100)
    const confScore = baseConf;
    const gapScore = Math.min(100, gap * 3); // 5pt gap -> 15 score
    const sampleScore = Math.min(100, (samples / Math.max(1,opt.minSamples)) * 60);
    const digitScore = Math.round(
      0.5 * confScore +
      0.3 * gapScore +
      0.2 * sampleScore
    );

    // core go/no-go rules
    if(samples < opt.minSamples){
      return {
        allow: false,
        reason: `Too few digit samples (${samples} < ${opt.minSamples})`,
        recommendedDigit: null,
        digitScore
      };
    }

    if(baseConf < opt.minConfidencePct){
      return {
        allow: false,
        reason: `Digit confidence too low (${Math.round(baseConf)}% < ${opt.minConfidencePct}%)`,
        recommendedDigit: null,
        digitScore
      };
    }

    if(gap < opt.minTopGapPct){
      return {
        allow: false,
        reason: `Top digit edge too small (${gap.toFixed(1)}% < ${opt.minTopGapPct}%)`,
        recommendedDigit: null,
        digitScore
      };
    }

    return {
      allow: true,
      reason: 'Digit conditions OK',
      recommendedDigit: top.i,
      digitScore
    };
  }

  global.AutoTradeDigitAnalysis = { analyze };
})(window);

