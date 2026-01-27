(function(global){
  // UI State Manager: subscribes to TickStream and analyzers, exposes UI-friendly state
  const StateManager = (function(){
    let mode = null; // 'ACCU'|'DIGITS'|null
    const listeners = new Set();
    let digitAnalyzer = null;
    let accuAnalyzer = null;
    let confEngine = null;
    let started = false;
    let tickSubscriber = null;
    // debug counters
    let debugTicksReceived = 0;
    let debugTicksForwarded = 0;

    function init(){
      try{ confEngine = new window.ConfidenceEngine(); }catch(e){}
      // subscribe to TickStream once when initialized
      if(window.TickStream && !tickSubscriber){
        tickSubscriber = { onTick: onTick };
        window.TickStream.subscribe(tickSubscriber);
      }
      started = true;
    }

    function onTick(t){
      debugTicksReceived++;
      try{
        // Only forward ticks to the active analyzer
        if(mode === 'DIGITS' && digitAnalyzer){ digitAnalyzer.addTick(t); debugTicksForwarded++; }
        else if(mode === 'ACCU' && accuAnalyzer){ accuAnalyzer.addTick(t); debugTicksForwarded++; }
        // notify UI
        notify();
      }catch(e){}
    }

    function createAnalyzersForMode(m){
      // recreate only the analyzer for the active mode, clearing previous state
      try{
        // read global analyzer options if present
        const analyzerOpts = (window.BOT_DIGIT_ANALYZER_OPTIONS && typeof window.BOT_DIGIT_ANALYZER_OPTIONS === 'object') ? window.BOT_DIGIT_ANALYZER_OPTIONS : {};
        if(m === 'DIGITS'){
          digitAnalyzer = new window.DigitAnalyzer(analyzerOpts);
          accuAnalyzer = null;
        } else if(m === 'ACCU'){
          accuAnalyzer = new window.AccuAnalyzer();
          digitAnalyzer = null;
        } else {
          digitAnalyzer = null; accuAnalyzer = null;
        }
      }catch(e){ digitAnalyzer = null; accuAnalyzer = null; }
    }

    function ensureStarted(){ if(!started) init(); }

    function setMode(m){ if(m!=='ACCU' && m!=='DIGITS' && m!==null) return; 
      ensureStarted();
      // Harden mode switching: clear memory, reset confidence, create analyzers
      mode = m; 
      try{ if(window.MarketMemory && typeof window.MarketMemory.clear === 'function') window.MarketMemory.clear(); }catch(e){}
      try{ if(window.AuditLogger && typeof window.AuditLogger.log === 'function') window.AuditLogger.log({ event:'MODE_SWITCH', mode: m, ts: Date.now() }); }catch(e){}
      createAnalyzersForMode(m); 
      // re-create confidence engine to clear any internal state
      try{ confEngine = new window.ConfidenceEngine(); }catch(e){}
      notify(); }

    function start(){ if(!started) init(); }
    function stop(){
      mode = null;
      createAnalyzersForMode(null);
      if(window.TickStream && tickSubscriber){
        try{ window.TickStream.unsubscribe(tickSubscriber); }catch(e){}
        tickSubscriber = null;
      }
      debugTicksReceived = 0;
      debugTicksForwarded = 0;
      notify();
    }

    function getState(){
      ensureStarted();
      const s = { mode, timestamp: Date.now(), digit:{}, accu:{}, confidence:{} };
      try{
        if(digitAnalyzer){ const d = digitAnalyzer.compute(); s.digit = d; }
        if(accuAnalyzer){ s.accu = accuAnalyzer.compute(); }

        if(confEngine){
          // volume proxy: how "warmed up" MarketMemory is (0..1)
          let volume = 0;
          try{
            if(window.MarketMemory && typeof window.MarketMemory.getTicks === 'function'){
              const count = window.MarketMemory.getTicks(256).length;
              volume = Math.min(1, count / 256);
            }
          }catch(_){}

          // noise proxy: use MarketMemory volatility if available (0..1)
          let noise = 0;
          try{
            if(window.MarketMemory && typeof window.MarketMemory.getVolatility === 'function'){
              const v = window.MarketMemory.getVolatility();
              noise = Math.max(0, Math.min(1, Number(v) || 0));
            }
          }catch(_){}

          // agreement + consistency: depend on active mode (only one at a time)
          let agreement = 0;
          let consistency = 0;

          if(mode === 'DIGITS' && s.digit && Array.isArray(s.digit.probs)){
            const probs = s.digit.probs;
            const ranked = probs.map((p,i)=>({p: Number(p)||0, i}))
              .sort((a,b)=>b.p-a.p);
            const topGap = ranked.length >= 2 ? Math.max(0, ranked[0].p - ranked[1].p) : 0;
            // scale gap so a 10%+ separation maps to high agreement
            agreement = Math.max(0, Math.min(1, topGap * 10));
            consistency = typeof s.digit.confidence === 'number' ? s.digit.confidence : 0;
          } else if(mode === 'ACCU' && s.accu){
            const accConf = typeof s.accu.confidence === 'number' ? s.accu.confidence : 0;
            consistency = accConf;
            // treat clear UP/DOWN as agreement, NEUTRAL as disagreement
            agreement = (s.accu.direction === 'NEUTRAL') ? 0 : accConf;
          } else {
            // fallback: if no active mode, use any available confidence as consistency only
            if(s.digit && typeof s.digit.confidence === 'number') consistency = s.digit.confidence;
            else if(s.accu && typeof s.accu.confidence === 'number') consistency = s.accu.confidence;
          }

          s.confidence = confEngine.evaluate({
            volume,
            agreement,
            noise,
            consistency
          });
        }
      }catch(e){}
      // attach debug counts so UI can surface them if needed
      s._debug = { ticksReceived: debugTicksReceived, ticksForwarded: debugTicksForwarded };
      return s;
    }

    function getDebug(){ return { ticksReceived: debugTicksReceived, ticksForwarded: debugTicksForwarded, mode }; }

    function subscribe(fn){
      ensureStarted();
      if(typeof fn==='function'){
        if(window && window.BOT_DEBUG){
          try{ console.debug('[StateManager] subscribe', fn.name || 'anonymous'); }catch(_){}
        }
        listeners.add(fn);
      }
    }
    function unsubscribe(fn){ listeners.delete(fn); }
    function notify(){ const st = getState(); for(const l of listeners) try{ l(st); }catch(e){} }

    return { init, start, stop, setMode, getState, subscribe, unsubscribe, getDebug };
  })();

  global.StateManager = StateManager;
})(window);
