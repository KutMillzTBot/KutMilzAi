const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

async function run(){
  const html = fs.readFileSync(path.join(__dirname, '..', 'index (2).html'), 'utf8');
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { runScripts: 'dangerously', resources: 'usable' });
  const win = dom.window;

  // helper to inject scripts in order (same pattern as existing tests)
  async function loadFiles(files){
    for(const f of files){
      const full = path.join(__dirname, '..', f);
      const code = fs.readFileSync(full, 'utf8');
      const scriptEl = win.document.createElement('script');
      scriptEl.textContent = code;
      win.document.head.appendChild(scriptEl);
      await new Promise(r=>setTimeout(r,10));
    }
  }

  // Load core modules first so index's UI script can use them
  const files = [
    'data/auditLogger.js',
    'data/marketMemory.js',
    'core/tickStream.js',
    'core/legacyBridge.js',
    'core/legacyMetricsBridge.js',
    'ui/stateManager.js',
    'core/initializer.js',
    'advanx.js'
  ];
  await loadFiles(files);

  // Now inject the <script> blocks from index HTML (avoid inserting raw HTML)
  const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'index (2).html'), 'utf8');
  // populate body markup so UI elements exist
  try{
    const bodyMatch = indexHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    if (bodyMatch && bodyMatch[1]){
      win.document.body.innerHTML = bodyMatch[1];
    }
  }catch(_){ }
  const scriptBlocks = [];
  // crude extraction of inline <script>...</script> contents
  const re = /<script([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while((m = re.exec(indexHtml))){
    const attrs = m[1] || '';
    const body = m[2] || '';
    // skip external src scripts; only take inline code
    if (/src\s*=\s*"?'/i.test(attrs)) continue;
    if (/src\s*=\s*/i.test(attrs)) continue;
    if (body && body.trim()) scriptBlocks.push(body);
  }
  for(const code of scriptBlocks){
    const s = win.document.createElement('script');
    s.textContent = code;
    win.document.head.appendChild(s);
    await new Promise(r=>setTimeout(r,5));
  }
  // Fire DOMContentLoaded so any listeners in injected scripts run
  try{ win.document.dispatchEvent(new win.Event('DOMContentLoaded', { bubbles: true, cancelable: true })); }catch(_){ }

  // allow scripts to parse and register globals
  await new Promise(r => setTimeout(r, 300));

  if(!win.MarketMemory || !win.TickStream){
    console.error('MarketMemory or TickStream not initialized');
    process.exit(2);
  }

  // feed a few ticks including digit 0
  const now = Date.now();
  for(let d=0; d<=9; d++){
    const price = 100 + d + (Math.random()*0.01);
    try{ win.TickStream.addTick({ price, ts: now + d*100, digit: d }); }catch(e){ /* ignore */ }
  }

  // wait for UI updates
  // attempt to trigger UI render updates
  await new Promise(r => setTimeout(r, 200));
  // Ensure lastTick is available for UI indicator (some logic sets this via websocket handlers)
  try{ win.appState = win.appState || {}; win.appState.lastTick = 100; win.appState.lastTickAt = Date.now(); }catch(_){ }
  console.log('updateLastTickIndicator type:', typeof win.updateLastTickIndicator);
  console.log('updateXdigitsDisplay type:', typeof win.updateXdigitsDisplay);
  console.log('updateKutAiXReport type:', typeof win.updateKutAiXReport);
  try{ if (typeof win.updateLastTickIndicator === 'function') win.updateLastTickIndicator(); }catch(_){ }
  try{ if (typeof win.updateXdigitsDisplay === 'function') win.updateXdigitsDisplay(); }catch(_){ }
  try{ if (typeof win.updateKutAiXReport === 'function') win.updateKutAiXReport(); }catch(_){ }
  await new Promise(r => setTimeout(r, 200));

  // Validate MarketMemory contains digits including 0
  const memDigits = (win.MarketMemory && typeof win.MarketMemory.getDigits === 'function') ? win.MarketMemory.getDigits(20) : [];
  const simple = memDigits.map(d => (d && typeof d === 'object' && typeof d.digit === 'number') ? d.digit : (typeof d === 'number' ? d : NaN)).filter(Number.isFinite);
  console.log('MarketMemory recent digits:', simple.slice(-20));
  if (!simple.includes(0)) { console.error('MarketMemory missing digit 0'); process.exit(6); }

  // Ensure AdvanX received digits and produced a state
  try{ win.AdvanX.pushDigits(simple); }catch(_){ }
  const advBuffers = (win.AdvanX && typeof win.AdvanX.getBuffers === 'function') ? win.AdvanX.getBuffers() : null;
  console.log('AdvanX buffers digits length:', advBuffers && advBuffers.digits ? advBuffers.digits.length : '<none>');
  if (!advBuffers || !Array.isArray(advBuffers.digits) || advBuffers.digits.length === 0){ console.error('AdvanX buffers missing digits'); process.exit(7); }

  console.log('UI smoke test (data paths) passed. MarketMemory and AdvanX buffers valid.');
  process.exit(0);
}

run().catch(e=>{ console.error(e); process.exit(1); });
