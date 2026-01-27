(function(global){
  // Lightweight API connection helper. Attach to window.APIConnector
  const APIConnector = {
    connectWS(url, onTick){
      try{
        const ws = new WebSocket(url);
        // remember last created WS for other modules to attach if needed
        APIConnector._lastWS = ws;
        ws.addEventListener('message', ev=>{
          try{ const d = JSON.parse(ev.data); if(window && window.BOT_DEBUG){ try{ const keys = (d && typeof d === 'object') ? Object.keys(d) : typeof d; console.debug('[APIConnector] message', keys); }catch(e){} } if(onTick) onTick(d); }catch(e){}
        });
        ws.addEventListener('open', ()=> console.info('[APIConnector] WS open'));
        ws.addEventListener('close', ()=> console.info('[APIConnector] WS closed'));
        ws.addEventListener('error', e=> console.warn('[APIConnector] WS error', e));
        return ws;
      }catch(e){ console.warn('[APIConnector] connectWS failed', e); return null; }
    },
    getLastWS(){ return APIConnector._lastWS || null; },
    pollHTTP(url, onTick, ms=1000){
      let stopped = false;
      async function loop(){
        while(!stopped){
          try{ const res = await fetch(url); const j = await res.json(); if(onTick) onTick(j); }catch(e){}
          await new Promise(r=>setTimeout(r, ms));
        }
      }
      loop();
      return { stop(){ stopped = true; } };
    }
  };
  global.APIConnector = APIConnector;
})(window);
