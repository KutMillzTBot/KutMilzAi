(function(global){
  // UI State Manager: subscribes to TickStream and analyzers, exposes UI-friendly state
  const StateManager = (function(){
    let mode = null; // 'ACCU'|'DIGITS'|null
    const listeners = new Set();
    let digitAnalyzer = null;
    let accuAnalyzer = null;
    let confEngine = null;
    let started = false;
    // debug counters
    let debugTicksReceived = 0;
    let debugTicksForwarded = 0;

    function init(){
      try{ confEngine = new window.ConfidenceEngine(); }catch(e){}
      // subscribe to TickStream once when initialized
      if(window.TickStream) window.TickStream.subscribe({ onTick: onTick });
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

    function setMode(m){ if(m!=='ACCU' && m!=='DIGITS' && m!==null) return; 
      // Harden mode switching: clear memory, reset confidence, create analyzers
      mode = m; 
      try{ if(window.MarketMemory && typeof window.MarketMemory.clear === 'function') window.MarketMemory.clear(); }catch(e){}
      try{ if(window.AuditLogger && typeof window.AuditLogger.log === 'function') window.AuditLogger.log({ event:'MODE_SWITCH', mode: m, ts: Date.now() }); }catch(e){}
      createAnalyzersForMode(m); 
      // re-create confidence engine to clear any internal state
      try{ confEngine = new window.ConfidenceEngine(); }catch(e){}
      notify(); }

    function start(){ if(!started) init(); }
    function stop(){ mode = null; createAnalyzersForMode(null); notify(); }

    function getState(){
      const s = { mode, timestamp: Date.now(), digit:{}, accu:{}, confidence:{} };
      try{
        if(digitAnalyzer){ const d = digitAnalyzer.compute(); s.digit = d; }
        if(accuAnalyzer){ s.accu = accuAnalyzer.compute(); }
        if(confEngine){
          s.confidence = confEngine.evaluate({
            volume: Math.min(1, ((window.MarketMemory && window.MarketMemory.getTicks) ? window.MarketMemory.getTicks(128).length/128 : 0)),
            agreement: 1,
            noise: 0,
            consistency: (s.accu && s.accu.confidence) ? s.accu.confidence : 0
          });
        }
      }catch(e){}
      // attach debug counts so UI can surface them if needed
      s._debug = { ticksReceived: debugTicksReceived, ticksForwarded: debugTicksForwarded };
      return s;
    }

    function getDebug(){ return { ticksReceived: debugTicksReceived, ticksForwarded: debugTicksForwarded, mode }; }

    function subscribe(fn){ if(typeof fn==='function') listeners.add(fn); }
    function unsubscribe(fn){ listeners.delete(fn); }
    // debug-friendly subscribe wrapper
    const _origSubscribe = subscribe;
    function debugSubscribe(fn){
      if(window && window.BOT_DEBUG){ try{ console.debug('[StateManager] subscribe', fn && fn.name); }catch(e){} }
      return _origSubscribe(fn);
    }
    function notify(){ const st = getState(); for(const l of listeners) try{ l(st); }catch(e){} }

    return { init, start, stop, setMode, getState, subscribe, unsubscribe, getDebug };
  })();

  global.StateManager = StateManager;
})(window);
