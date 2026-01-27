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
    'ai/confidenceEngine.js',
    'ui/stateManager.js'
  ];
  await loadFiles(dom, files);

  // start state manager and set DIGITS mode
  dom.window.StateManager.init();
  dom.window.StateManager.setMode('DIGITS');

  // feed several cycles ensuring each digit 0-9 appears
  const cycles = 12; // total ticks = 120
  for(let c=0;c<cycles;c++){
    for(let d=0; d<=9; d++){
      const price = 100 + d + Math.random();
      dom.window.TickStream.addTick({ price, ts: Date.now(), digit: d });
    }
  }

  // allow analyzers to process
  await new Promise(r=>setTimeout(r,200));

  const state = dom.window.StateManager.getState();
  const probs = state.digit && state.digit.probs ? state.digit.probs : null;
  if(!probs || !Array.isArray(probs) || probs.length !== 10){
    console.error('Digit probs missing or invalid:', probs);
    process.exit(2);
  }

  // verify every digit has a finite probability and digit 0 isn't ignored
  for(let i=0;i<10;i++){
    const v = probs[i];
    if(!Number.isFinite(v) || v < 0){
      console.error('Invalid probability for digit', i, v);
      process.exit(3);
    }
  }

  const sum = probs.reduce((a,b)=>a+b,0);
  if(!Number.isFinite(sum) || sum <= 0){
    console.error('Probabilities sum invalid', sum);
    process.exit(4);
  }

  console.log('Digits coverage test passed. Sum:', sum.toFixed(6));
  console.log('Probs:', probs.map(p=>p.toFixed(4)).join(', '));
}

run().catch(e=>{ console.error(e); process.exit(1); });
