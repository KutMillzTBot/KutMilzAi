const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

async function loadFiles(dom, files){
  for(const f of files){
    const full = path.join(__dirname, '..', f);
    const code = fs.readFileSync(full, 'utf8');
    const scriptEl = dom.window.document.createElement('script');
    scriptEl.textContent = code;
    dom.window.document.head.appendChild(scriptEl);
    await new Promise(r=>setTimeout(r,10));
  }
}

async function run(){
  const html = '<!doctype html><html><head></head><body></body></html>';
  const dom = new JSDOM(html, { runScripts: 'dangerously', resources: 'usable' });
  const files = [
    'data/auditLogger.js',
    'data/marketMemory.js',
    'core/tickStream.js',
    'ai/accuAnalyzer.js',
    'ai/confidenceEngine.js',
    'ui/stateManager.js'
  ];
  await loadFiles(dom, files);

  dom.window.StateManager.init();
  dom.window.StateManager.setMode('ACCU');

  // Create a gentle uptrend
  for(let i=0;i<200;i++){
    const base = 100 + (i*0.01);
    const jitter = (Math.random()-0.5) * 0.02;
    const price = base + jitter;
    dom.window.TickStream.addTick({ price, ts: Date.now() + i, digit: Math.floor(price) % 10 });
  }

  await new Promise(r=>setTimeout(r,200));
  const state = dom.window.StateManager.getState();
  const accu = state.accu || {};
  console.log('ACCU result', accu);
  if(!accu.direction || (accu.direction !== 'UP' && accu.score < 0.05)){
    console.error('ACCU test failed: expected UP with reasonable score'); process.exit(4);
  }
  console.log('ACCU test passed');
}

run().catch(e=>{ console.error(e); process.exit(1); });
