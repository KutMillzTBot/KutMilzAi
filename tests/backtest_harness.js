// Simple backtest harness for labeled_windows CSV
// Usage: node tests/backtest_harness.js path/to/labeled_windows.csv
const fs = require('fs');
const path = require('path');

function parseCSV(s){
  const lines = s.split(/\r?\n/).filter(l=>l.trim());
  const hdr = lines.shift().split(',');
  return lines.map(l=>{
    const parts = l.split(','); const obj = {};
    for(let i=0;i<hdr.length;i++) obj[hdr[i]] = parts[i] || '';
    return obj;
  });
}

function analyze(rows){
  const total = rows.length;
  let correct = 0;
  const buckets = {};
  for(const r of rows){
    const pred = Number(r.top);
    const label = Number(r.label);
    const conf = Number(r.conf) || 0;
    if (pred === label) correct++;
    const b = Math.min(100, Math.floor(conf/10)*10);
    buckets[b] = buckets[b] || { n:0, correct:0, sumPred:0 };
    buckets[b].n++;
    if (pred === label) buckets[b].correct++;
    buckets[b].sumPred += conf;
  }
  console.log('Rows:', total);
  console.log('Overall accuracy:', ((correct/total)*100).toFixed(2)+'%');
  console.log('Calibration by confidence bucket:');
  const keys = Object.keys(buckets).map(Number).sort((a,b)=>a-b);
  for(const k of keys){
    const st = buckets[k];
    const acc = st.n? (st.correct/st.n)*100 : 0;
    const avgPred = st.n? (st.sumPred/st.n) : 0;
    console.log(`${k}% - ${k+9}% : rows=${st.n}, avgPred=${avgPred.toFixed(2)}%, observed=${acc.toFixed(2)}%`);
  }
}

(function main(){
  const p = process.argv[2] || 'labeled_windows.csv';
  if (!fs.existsSync(p)){
    console.error('CSV not found:', p);
    process.exit(2);
  }
  const raw = fs.readFileSync(p,'utf8');
  const rows = parseCSV(raw);
  analyze(rows);
})();
