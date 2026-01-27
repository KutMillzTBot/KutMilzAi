(function(global){
  // Legacy bridge: non-invasive routing of TickStream ticks into existing legacy AI modules
  function onTickBridge(tick){
    try{
      // If DIGITS mode is active, do not forward ticks to legacy analyzers to avoid mixed signals
      try{ if(global.StateManager && typeof global.StateManager.getState === 'function'){ const m = global.StateManager.getState().mode; if(m === 'DIGITS') return; } }catch(e){}
      // Call AdvanX if it exposes an onTick handler
      if(global.AdvanX && typeof global.AdvanX.onTick === 'function'){
        try{ global.AdvanX.onTick({ price: tick.price, time: tick.ts, digit: tick.digit }); }catch(e){}
      }
      // If the old AI exposes a generic onTick or a named feed, call them (best-effort)
      if(global.AI && typeof global.AI.onTick === 'function'){
        try{ global.AI.onTick(tick); }catch(e){}
      }
      // allow ua engine to inspect scope if available (best-effort)
      try{ if(typeof global.UAE_tryReportFromScope === 'function') global.UAE_tryReportFromScope(); }catch(e){}
    }catch(e){}
  }

  // subscribe once TickStream present
  if(global.TickStream && typeof global.TickStream.subscribe === 'function'){
    global.TickStream.subscribe({ onTick: onTickBridge });
  } else {
    // wait for DOM ready to attach
    document.addEventListener('DOMContentLoaded', ()=>{ try{ if(global.TickStream && typeof global.TickStream.subscribe === 'function') global.TickStream.subscribe({ onTick: onTickBridge }); }catch(e){} });
  }

  global.LegacyBridge = { onTickBridge };
})(window);
