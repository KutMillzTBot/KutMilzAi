(function(global){
  // App initializer: wires APIConnector -> TickStream -> MarketMemory -> StateManager -> UI
  const App = (function(){
    let ws = null;
    let pollHandle = null;
    let defaultWS = null;
    let defaultMode = null;
    let dv = null; // DigitView instance
    let dvListener = null; // listener function
    let subscribed = false;
    let externalListenerAttached = false;

    function initUI(){
      // debug panel is only shown when debugging is enabled via `window.BOT_DEBUG === true` or localStorage key `BOT_DEBUG` === '1'
      const debugEnabled = (window.BOT_DEBUG === true) || (localStorage.getItem && localStorage.getItem('BOT_DEBUG') === '1');
      if(!debugEnabled){
        console.info('[App] debug panel hidden (production mode)');
        return;
      }
      // only show the control panel after the user has logged in
      const loggedIn = !!(window.KUTMILZ_LOGGED_IN === true);
      if(!loggedIn){
        console.info('[App] debug panel hidden until login');
        return;
      }
      // simple control panel
      const panel = document.createElement('div');
      panel.id = 'bot-control-panel';
      panel.style.position = 'fixed'; panel.style.left='12px'; panel.style.top='12px'; panel.style.zIndex=2147483647;
      panel.style.padding='10px'; panel.style.background='rgba(3,7,18,0.6)'; panel.style.color='#fff'; panel.style.borderRadius='8px'; panel.style.fontSize='13px';

      panel.innerHTML = `
        <div style="display:flex;gap:8px;align-items:center">
          <select id="bot-mode-select"><option value="">-- Mode --</option><option value="DIGITS">DIGITS</option><option value="ACCU">ACCU</option></select>
          <input id="bot-ws-url" placeholder="ws://..." style="width:220px;padding:6px;border-radius:6px;border:0;" />
          <button id="bot-start-btn" style="padding:6px 8px;border-radius:6px;background:linear-gradient(90deg,#06b6d4,#7c3aed);border:0;color:#fff">Start</button>
          <button id="bot-stop-btn" style="padding:6px 8px;border-radius:6px;background:#94a3b8;border:0;color:#06202a">Stop</button>
          <button id="bot-export-raw" style="padding:6px 8px;border-radius:6px;background:#ef4444;border:0;color:#fff;margin-left:6px">Export Raw Data</button>
          <button id="bot-stream-raw" style="padding:6px 8px;border-radius:6px;background:#2563eb;border:0;color:#fff;margin-left:6px">Stream Raw Ticks</button>
        </div>
        <div style="margin-top:8px;display:flex;gap:8px;align-items:center">
          <label style="color:#cbd5e1;font-size:12px">Batch Size</label>
          <input id="bot-batch-size" type="number" min="1" max="100" value="20" style="width:70px;padding:6px;border-radius:6px;border:0;" />
          <label style="color:#cbd5e1;font-size:12px">Max Memory</label>
          <input id="bot-max-memory" type="number" min="100" max="10000" value="5000" style="width:90px;padding:6px;border-radius:6px;border:0;" />
          <label style="color:#cbd5e1;font-size:12px">Output Window</label>
          <input id="bot-output-window" type="number" min="10" max="1000" value="100" style="width:80px;padding:6px;border-radius:6px;border:0;" />
        </div>
        <div style="margin-top:8px;display:flex;gap:8px;align-items:center">
          <label style="color:#cbd5e1;font-size:12px">Confidence Filter %</label>
          <input id="bot-confidence-filter" type="number" min="0" max="100" value="25" style="width:70px;padding:6px;border-radius:6px;border:0;" />
          <label style="color:#cbd5e1;font-size:12px">Digit Threshold</label>
          <input id="bot-digit-threshold" type="number" min="0" max="9" value="0" style="width:60px;padding:6px;border-radius:6px;border:0;" />
          <button id="bot-apply-opts" style="padding:6px 8px;border-radius:6px;background:#10b981;border:0;color:#06202a">Apply</button>
      `;

      document.body.appendChild(panel);

      const sel = document.getElementById('bot-mode-select');
      const startBtn = document.getElementById('bot-start-btn');
      const stopBtn = document.getElementById('bot-stop-btn');
      const exportBtn = document.getElementById('bot-export-raw');
      const streamBtn = document.getElementById('bot-stream-raw');
      const wsInput = document.getElementById('bot-ws-url');

      sel.addEventListener('change', ()=>{ const v = sel.value || null; window.StateManager.setMode(v); window.StateManager.start(); });
      startBtn.addEventListener('click', ()=>{ start(wsInput.value); });
      stopBtn.addEventListener('click', ()=>{ stop(); });
      const applyBtn = document.getElementById('bot-apply-opts');
      applyBtn.addEventListener('click', ()=>{
        try{
          const bs = Number(document.getElementById('bot-batch-size').value) || 20;
          const mm = Number(document.getElementById('bot-max-memory').value) || 5000;
          const ow = Number(document.getElementById('bot-output-window').value) || 100;
          const cf = Math.max(0, Math.min(100, Number(document.getElementById('bot-confidence-filter').value)||0));
          const td = Number(document.getElementById('bot-digit-threshold').value);
          // persist
          try{ localStorage.setItem('BOT_DIGIT_ANALYZER_OPTIONS', JSON.stringify({ batchSize: bs, maxMemory: mm, outputWindow: ow })); }catch(e){}
          window.BOT_DIGIT_ANALYZER_OPTIONS = { batchSize: bs, maxMemory: mm, outputWindow: ow };
          window.BOT_CONFIDENCE_FILTER = cf/100;
          App.setDigitThreshold(td);
          // recreate analyzers to pick up new options
          try{ const m = window.StateManager.getState().mode; window.StateManager.setMode(null); window.StateManager.setMode(m); }catch(e){}
        }catch(e){}
      });
      if(exportBtn){
        exportBtn.addEventListener('click', ()=>{
          try{
            const logs = (window.AuditLogger && typeof window.AuditLogger.getAll === 'function') ? window.AuditLogger.getAll() : [];
            const blob = new Blob([JSON.stringify(logs, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `xdigits_audit_${Date.now()}.json`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
          }catch(e){ console.warn('Export Raw Data failed', e); }
        });
      }
      if(streamBtn){
        let streamer = null;
        streamBtn.addEventListener('click', ()=>{
          try{
            if(!streamer){
              streamer = { onTick: function(t){ try{ console.log('[RAW TICK]', t); }catch(e){} }, init: function(){ console.log('[StreamRaw] started'); } };
              if(window.TickStream && typeof window.TickStream.subscribe === 'function') window.TickStream.subscribe(streamer);
              streamBtn.textContent = 'Stop Stream';
              streamBtn.style.background = '#b91c1c';
            } else {
              try{ if(window.TickStream && typeof window.TickStream.unsubscribe === 'function') window.TickStream.unsubscribe(streamer); }catch(e){}
              streamer = null;
              streamBtn.textContent = 'Stream Raw Ticks';
              streamBtn.style.background = '#2563eb';
              console.log('[StreamRaw] stopped');
            }
          }catch(e){ console.warn('Stream toggle failed', e); }
        });
      }
    }

    // allow forcing the debug panel at runtime
    function showDebugPanel(){
      try{ localStorage.setItem('BOT_DEBUG','1'); initUI(); }catch(e){ }
    }

    function start(wsUrl){
      // start state manager
      try{ window.StateManager.start(); }catch(e){}
      // resolve wsUrl: parameter > persisted default > null
      try{ if(!wsUrl && typeof localStorage !== 'undefined') defaultWS = localStorage.getItem('BOT_WS_URL') || null; }catch(e){}
      try{ if(!defaultMode && typeof localStorage !== 'undefined') defaultMode = localStorage.getItem('BOT_MODE') || null; }catch(e){}
      wsUrl = wsUrl || defaultWS || null;

      // connect to provided ws only. Mock generator is disabled by default to avoid accidental live-sim mixing.
      if(wsUrl){
        try{
          if(!ws || !(ws.readyState && ws.readyState === 1)){
            ws = window.APIConnector.connectWS(wsUrl, (d)=>{
              try{
                if(!d) return;
                // robust price extraction for multiple API envelopes (e.g., {tick:{quote:..}} or {price:..})
                let price;
                let ts = d.ts || d.time || Date.now();
                let digit;

                if(typeof d === 'number') price = d;
                else if(typeof d.price === 'number') price = d.price;
                else if(d.price) price = Number(d.price);

                // handle nested tick objects common in some feeds
                if((price === undefined || !Number.isFinite(price)) && d.tick && typeof d.tick === 'object'){
                  price = d.tick.quote || d.tick.price || d.tick.p || d.tick[Object.keys(d.tick)[0]];
                  if(typeof price === 'string') price = Number(price);
                  ts = ts || d.tick.epoch || d.tick.epoch_ms || ts;
                  if(typeof d.tick.digit === 'number') digit = d.tick.digit|0;
                }

                // fallback digit detection from price if not provided
                if(digit === undefined && Number.isFinite(Number(price))){
                  digit = Math.floor(Math.abs(Number(price))) % 10;
                }

                if(Number.isFinite(Number(price))){
                  window.TickStream.addTick({ price: Number(price), ts: ts, digit: (typeof digit==='number'? digit : undefined) });
                }
              }catch(e){}
            });
            console.info('[App] connected to', wsUrl);
          } else {
            console.info('[App] ws already connected, skipping new connect');
          }
        }catch(e){ console.warn('[App] ws connect failed', e); }
      } else {
        // If no wsUrl provided, try to attach to an existing WS created by other modules (via APIConnector)
        try{
          const last = (window.APIConnector && typeof window.APIConnector.getLastWS === 'function') ? window.APIConnector.getLastWS() : null;
          if(last && last.readyState === 1){
            ws = last;
            if(!externalListenerAttached){
              last.addEventListener('message', ev=>{
                try{ const d = JSON.parse(ev.data); // reuse same parsing logic as when we create the WS
                  let price; let ts = d && (d.ts || d.time) || Date.now(); let digit;
                  if(typeof d === 'number') price = d;
                  else if(d && typeof d.price === 'number') price = d.price;
                  else if(d && d.price) price = Number(d.price);
                  if((price === undefined || !Number.isFinite(price)) && d && d.tick && typeof d.tick === 'object'){
                    price = d.tick.quote || d.tick.price || d.tick.p || d.tick[Object.keys(d.tick)[0]];
                    if(typeof price === 'string') price = Number(price);
                    ts = ts || d.tick.epoch || d.tick.epoch_ms || ts;
                    if(typeof d.tick.digit === 'number') digit = d.tick.digit|0;
                  }
                  if(digit === undefined && Number.isFinite(Number(price))){ digit = Math.floor(Math.abs(Number(price))) % 10; }
                  if(Number.isFinite(Number(price))){ window.TickStream.addTick({ price: Number(price), ts: ts, digit: (typeof digit==='number'? digit : undefined) }); }
                }catch(e){}
              });
              externalListenerAttached = true;
              console.info('[App] attached to existing WebSocket from APIConnector');
            }
          } else {
            console.error('[App] no WebSocket URL provided and no existing connection found — set with App.setDefaultWS(url) or pass URL to App.start(url)');
            return;
          }
        }catch(e){ console.error('[App] error checking existing WebSocket', e); return; }
      }
      // attach UI view (idempotent)
      try{
        if(!dv) dv = new window.DigitView();
        if(!subscribed){
          dvListener = function(st){ try{ if(dv) dv.update(st); }catch(e){} };
          window.StateManager.subscribe(dvListener);
          subscribed = true;
        }
      }catch(e){ }
    }

    function stop(){
      try{ if(ws && ws.close) ws.close(); ws = null; }catch(e){}
      try{ if(pollHandle && typeof pollHandle.stop === 'function') pollHandle.stop(); pollHandle = null; }catch(e){}
      try{ /* mock generator removed - nothing to clear */ }catch(e){}
      try{
        if(subscribed && dvListener){ window.StateManager.unsubscribe(dvListener); dvListener = null; subscribed = false; }
        if(dv){ const el = document.getElementById('digit-view-overlay'); try{ if(el && el.remove) el.remove(); }catch(e){} dv = null; }
      }catch(e){}
      try{ window.StateManager.stop(); }catch(e){}
    }

    // mock generator intentionally removed: the app requires a live WebSocket data source.

    function setDefaultWS(url){ try{ if(typeof localStorage !== 'undefined'){ if(url) localStorage.setItem('BOT_WS_URL', String(url)); else localStorage.removeItem('BOT_WS_URL'); defaultWS = url || null; } }catch(e){} }

    function setDefaultMode(mode){ try{ if(typeof localStorage !== 'undefined'){ if(mode) localStorage.setItem('BOT_MODE', String(mode)); else localStorage.removeItem('BOT_MODE'); defaultMode = mode || null; } }catch(e){} }

    function setDigitThreshold(d){ try{ const v = (typeof d === 'number') ? d : (d && Number(d)); if(Number.isFinite(v) && v>=0 && v<=9){ try{ if(typeof localStorage !== 'undefined') localStorage.setItem('BOT_DIGIT_THRESHOLD', String(v)); }catch(e){} window.BOT_DIGIT_THRESHOLD = v; return true; } return false; }catch(e){return false;} }

    return { initUI, start, stop, setDefaultWS, setDefaultMode, setDigitThreshold };
  })();

  // auto-init when DOM ready
  document.addEventListener('DOMContentLoaded', ()=>{
    // install a lightweight WebSocket hook to capture messages from legacy code
    try{
      if(!window.__XDIGITS_WS_HOOKED){
        const OriginalWebSocket = window.WebSocket;
        function WrappedWebSocket(url, protocols){
          const ws = protocols ? new OriginalWebSocket(url, protocols) : new OriginalWebSocket(url);
          try{
            // attach a safe message forwarder that attempts to extract a price and digit
            const forward = function(ev){
              try{
                if(!ev || !ev.data) return;
                let d;
                try{ d = JSON.parse(ev.data); }catch(e){ d = ev.data; }
                // attempt same robust extraction as App uses
                let price; let ts = Date.now(); let digit;
                if(typeof d === 'number') price = d;
                else if(d && typeof d.price === 'number') price = d.price;
                else if(d && d.price) price = Number(d.price);
                if((price === undefined || !Number.isFinite(price)) && d && d.tick && typeof d.tick === 'object'){
                  price = d.tick.quote || d.tick.price || d.tick.p || d.tick[Object.keys(d.tick)[0]];
                  if(typeof price === 'string') price = Number(price);
                  ts = ts || d.tick.epoch || d.tick.epoch_ms || ts;
                  if(typeof d.tick.digit === 'number') digit = d.tick.digit|0;
                }
                if(digit === undefined && Number.isFinite(Number(price))){ digit = Math.floor(Math.abs(Number(price))) % 10; }
                if(Number.isFinite(Number(price)) && window.TickStream && typeof window.TickStream.addTick === 'function'){
                  window.TickStream.addTick({ price: Number(price), ts: ts, digit: (typeof digit==='number'? digit : undefined) });
                }
              }catch(e){}
            };
            ws.addEventListener('message', forward);
            // tag the instance so we don't double-attach later
            ws.__xdigits_forward_attached = true;
          }catch(e){}
          return ws;
        }
        WrappedWebSocket.prototype = OriginalWebSocket.prototype;
        window.WebSocket = WrappedWebSocket;
        window.__XDIGITS_WS_HOOKED = true;
        console.info('[App] WebSocket hook installed to capture legacy tick messages');
      }
    }catch(e){ console.warn('[App] failed to install WS hook', e); }
    try{
      // Ensure analyzer defaults respect KutAiX analysisTicks when available
      try{
        if(!window.BOT_DIGIT_ANALYZER_OPTIONS){
          let opts = {};
          try{ const stored = (localStorage && localStorage.getItem) ? localStorage.getItem('BOT_DIGIT_ANALYZER_OPTIONS') : null; if(stored) opts = JSON.parse(stored); }catch(e){}
          if(window.appState && appState.kutAiX && Number.isFinite(Number(appState.kutAiX.analysisTicks))){
            opts.batchSize = Math.max(1, Math.min(100, Number(appState.kutAiX.analysisTicks)));
          }
          if(!opts.maxMemory) opts.maxMemory = 5000;
          if(!opts.outputWindow) opts.outputWindow = 100;
          window.BOT_DIGIT_ANALYZER_OPTIONS = opts;
        }
      }catch(e){}
      App.initUI();
    }catch(e){}
    try{
      // Auto-start only when BOT_AUTO_START === '1'
      let shouldAuto = false;
      try{ shouldAuto = (localStorage && localStorage.getItem && localStorage.getItem('BOT_AUTO_START') === '1'); }catch(e){}
      if(shouldAuto){
        // if a default WS URL is persisted, auto-start the connection
        let savedWS = null;
        try{ savedWS = (localStorage && localStorage.getItem) ? localStorage.getItem('BOT_WS_URL') : null; }catch(e){}
        if(savedWS){ try{ App.start(); }catch(e){} }
        // if a default mode is persisted, set it and start the StateManager
        let savedMode = null;
        try{ savedMode = (localStorage && localStorage.getItem) ? localStorage.getItem('BOT_MODE') : null; }catch(e){}
        if(savedMode){ try{ window.StateManager.setMode(savedMode); window.StateManager.start(); }catch(e){} }
      }
    }catch(e){}
  });

  global.App = App;
  global.App.showDebugPanel = function(){ try{ App.showDebugPanel(); }catch(e){} };
  global.App.setDefaultWS = function(url){ try{ App.setDefaultWS(url); }catch(e){} };
  global.App.setDefaultMode = function(mode){ try{ App.setDefaultMode(mode); }catch(e){} };
})(window);
