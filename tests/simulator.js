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
    'ai/digitAnalyzer.js',
    'ai/accuAnalyzer.js',
    'ai/confidenceEngine.js',
    'ui/stateManager.js'
  ];
  await loadFiles(dom, files);

  // start state manager and set DIGITS mode
  dom.window.StateManager.init();
  dom.window.StateManager.setMode('DIGITS');

  // feed ticks biased towards digit 7
  for(let i=0;i<200;i++){
    const digit = (Math.random() < 0.45) ? 7 : Math.floor(Math.random()*10);
    const price = 100 + digit + Math.random();
    dom.window.TickStream.addTick({ price, ts: Date.now(), digit });
  }

  // allow analyzers to process
  await new Promise(r=>setTimeout(r,200));

  const state = dom.window.StateManager.getState();
  const probs = state.digit && state.digit.probs ? state.digit.probs : null;
  if(!probs){ console.error('No digit probs produced'); process.exit(2); }

  // find top digit
  let topIdx = 0; let topVal = 0;
  for(let i=0;i<probs.length;i++){ if(probs[i] > topVal){ topVal = probs[i]; topIdx = i; } }

  console.log('Top digit:', topIdx, 'prob', topVal.toFixed(3));
  if(topIdx !== 7){ console.error('Expected top digit 7; got', topIdx); process.exit(3); }
  console.log('Simulator test passed');
}

run().catch(e=>{ console.error(e); process.exit(1); });
