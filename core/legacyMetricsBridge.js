(function(global){
  // Periodically poll legacy AIs (AdvanX, AI_BRAIN) for metrics and log them non-invasively.
  const POLL_MS = 3000;

  function pollOnce(){
    try{
      if(global.AdvanX && typeof global.AdvanX.getReport === 'function'){
        try{
          const rep = global.AdvanX.getReport() || {};
          const out = {
            event: 'LEGACY_METRICS', source: 'AdvanX', ts: Date.now(),
            market_state: rep.market_state || null,
            ai_confidence: rep.ai_confidence || null,
            model_agreement: rep.model_agreement || null
          };
          if(global.AuditLogger && typeof global.AuditLogger.log === 'function') global.AuditLogger.log(out);
        }catch(e){}
      }

      if(global.AI_BRAIN){
        try{
          const brain = global.AI_BRAIN;
          const out = { event:'LEGACY_METRICS', source: 'AI_BRAIN', ts: Date.now(), meta: brain.meta || null };
          if(global.AuditLogger && typeof global.AuditLogger.log === 'function') global.AuditLogger.log(out);
        }catch(e){}
      }
    }catch(e){}
  }

  let pollHandle = null;
  function start(){ if(pollHandle) return; pollHandle = setInterval(pollOnce, POLL_MS); }
  function stop(){ if(pollHandle){ clearInterval(pollHandle); pollHandle = null; } }

  // subscribe to TickStream for tick-level logging as well (best-effort)
  if(global.TickStream && typeof global.TickStream.subscribe === 'function'){
    global.TickStream.subscribe({ onTick(t){ try{ 
        // avoid logging tick-level legacy metrics while DIGITS mode is active
        try{ if(global.StateManager && typeof global.StateManager.getState === 'function'){ const m = global.StateManager.getState().mode; if(m === 'DIGITS') return; } }catch(e){}
        if(global.AuditLogger && typeof global.AuditLogger.logTick === 'function') global.AuditLogger.logTick(t); 
      }catch(e){} } });
  }

  // auto-start
  document.addEventListener('DOMContentLoaded', ()=>{ try{ start(); }catch(e){} });

  global.LegacyMetricsBridge = { start, stop, pollOnce };
})(window);
