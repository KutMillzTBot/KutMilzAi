(function(global){
  const KEY = 'BOT_AUDIT_LOG_V1';
  let logs = [];
  const MAX_LOGS = 500;

  function _persist(){ try{ localStorage.setItem(KEY, JSON.stringify(logs.slice(-MAX_LOGS))); }catch(e){} }

  function _redact(obj){
    try{
      if(!obj || typeof obj !== 'object') return obj;
      const out = {};
      for(const k of Object.keys(obj)){
        const kl = k.toLowerCase();
        if(/key|token|secret|password|account|id/.test(kl)){
          out[k] = '[REDACTED]';
        } else {
          out[k] = obj[k];
        }
      }
      return out;
    }catch(e){ return {} }
  }

  function log(entry){
    try{
      // ensure we don't store functions or circulars
      const e = Object.assign({ ts: Date.now() }, _redact(entry || {}));
      logs.push(e);
      // rotate
      if(logs.length > MAX_LOGS) logs = logs.slice(-MAX_LOGS);
      _persist();
    }catch(e){}
  }

  function logTick(tick){
    try{
      const safe = _redact({ event: 'TICK', source: (tick.source||'live'), digit: tick.digit, price: tick.price, ts: tick.ts });
      log(safe);
    }catch(e){}
  }

  function getAll(){ return logs.slice(); }
  function clear(){ logs = []; try{ localStorage.removeItem(KEY); }catch(e){} }

  global.AuditLogger = { log, logTick, getAll, clear };
})(window);
