// autoTradeMarketGuard.js
// Reads AdvanX / session risk to decide if market conditions + account risk
// are safe enough for auto trading. Pure analysis, does not change core signals.

(function(global){
  function safeAdvanXState(){
    try{
      if(global.AdvanX && typeof global.AdvanX.getState === 'function'){
        return global.AdvanX.getState();
      }
      if(global.AdvanX && typeof global.AdvanX.getReport === 'function'){
        return global.AdvanX.getReport();
      }
    }catch(_){}
    return null;
  }

  // options: { maxDrawdownUsd, maxConsecutiveLosses, minMarketScore }
  function analyze(options){
    const opt = Object.assign({
      maxDrawdownUsd: 25,
      maxConsecutiveLosses: 3,
      minMarketScore: 0.45 // 0..1 scale from AdvanX confidenceScore
    }, options || {});

    const adv = safeAdvanXState();
    const as = global.appState || {};

    const sessLoss = Number(as.sessionLoss || 0);
    const consLoss = Number(as.consecutiveLosses || 0);
    const isDemo = (as.isDemo === true);

    // Derive a simple market score from AdvanX, defaulting low when absent
    let marketScore = 0;
    let marketState = 'UNKNOWN';
    try{
      if(adv){
        if(typeof adv.confidenceScore === 'number'){
          marketScore = adv.confidenceScore; // already 0..1 from AdvanX.getState shim
        } else if(adv.ai_confidence && typeof adv.ai_confidence.score === 'number'){
          marketScore = (adv.ai_confidence.score || 0)/100;
        }
        marketState = adv.marketState || adv.market_state || 'UNKNOWN';
      }
    }catch(_){}

    // 1) Hard stop on deep drawdown (only for real accounts)
    if(!isDemo && sessLoss <= -Math.abs(opt.maxDrawdownUsd)){
      return {
        allow: false,
        reason: `Session drawdown limit reached (${sessLoss.toFixed(2)} USD <= -${opt.maxDrawdownUsd})`,
        cooldownMs: 60*60*1000,
        riskMultiplier: 0
      };
    }

    // 2) Losing streak guard
    if(consLoss >= opt.maxConsecutiveLosses){
      return {
        allow: false,
        reason: `Consecutive loss guard (${consLoss} >= ${opt.maxConsecutiveLosses})`,
        cooldownMs: 30*60*1000,
        riskMultiplier: 0
      };
    }

    // 3) Market regime quality check
    if(marketScore < opt.minMarketScore){
      return {
        allow: false,
        reason: `Market quality low (${(marketScore*100).toFixed(0)}% < ${(opt.minMarketScore*100).toFixed(0)}%) [${marketState}]`,
        cooldownMs: 10*60*1000,
        riskMultiplier: 0
      };
    }

    // 4) Soft risk sizing: trim stake when in neutral / cooling states
    let riskMultiplier = 1;
    if(marketState === 'NEUTRAL' || marketState === 'COOLING'){
      riskMultiplier = 0.7;
    } else if(marketState === 'UNSTABLE'){
      riskMultiplier = 0.4;
    }

    return {
      allow: true,
      reason: 'Market + risk conditions OK',
      cooldownMs: 0,
      riskMultiplier
    };
  }

  global.AutoTradeMarketGuard = { analyze };
})(window);

