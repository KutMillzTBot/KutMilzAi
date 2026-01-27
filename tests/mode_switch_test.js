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
    'ui/stateManager.js'
  ];
  await loadFiles(dom, files);

  dom.window.StateManager.init();
  dom.window.StateManager.setMode('DIGITS');

  for(let i=0;i<120;i++){
    const price = 100 + Math.random()*5;
    const digit = Math.floor(price) % 10;
    dom.window.TickStream.addTick({ price, ts: Date.now()+i, digit });
  }

  await new Promise(r=>setTimeout(r,100));
  const before = dom.window.MarketMemory.getTicks(500).length;
  if(before === 0){ console.error('Mode switch test setup failed: market memory empty'); process.exit(5); }

  dom.window.StateManager.setMode('ACCU');
  await new Promise(r=>setTimeout(r,50));
  const after = dom.window.MarketMemory.getTicks(500).length;
  if(after !== 0){ console.error('Mode switch failed: MarketMemory not cleared'); process.exit(6); }
  console.log('Mode switch test passed');
}

run().catch(e=>{ console.error(e); process.exit(1); });
