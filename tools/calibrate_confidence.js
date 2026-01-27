#!/usr/bin/env node
// Simple Platt-scaling (logistic) calibrator for exported labeled windows CSV
// Usage: node tools/calibrate_confidence.js exported.csv --out=calibration.json --iters=5000 --lr=0.5
const fs = require('fs');
const path = require('path');

function parseArgs(){
  const args = process.argv.slice(2);
  const out = { file: args[0], iters: 5000, lr: 0.5, outFile: null };
  for(let i=1;i<args.length;i++){ const a=args[i]; if(a.startsWith('--out=')) out.outFile=a.split('=')[1]; if(a.startsWith('--iters=')) out.iters=Number(a.split('=')[1])||out.iters; if(a.startsWith('--lr=')) out.lr=Number(a.split('=')[1])||out.lr; }
  return out;
}

function readCSV(file){
  const txt = fs.readFileSync(file,'utf8');
  const lines = txt.split(/\r?\n/).filter(Boolean);
  if(lines.length === 0) throw new Error('Empty CSV');
  const header = lines[0].split(',').map(h=>h.trim());
  const rows = lines.slice(1).map(l=>l.split(',').map(c=>c.trim()));
  return { header, rows };
}

function findCol(header, candidates){
  const lower = header.map(h=>h.toLowerCase());
  for(const c of candidates){ const idx = lower.indexOf(c.toLowerCase()); if(idx>=0) return idx; }
  return -1;
}

function prepareData(csv){
  const h = csv.header;
  const idxRaw = findCol(h, ['rawScore','rawscore','raw_score','rawScore(0..1)','raw']);
  const idxTop = findCol(h, ['top','predicted','prediction']);
  const idxLabel = findCol(h, ['label','actual','target']);
  if(idxRaw < 0) throw new Error('rawScore column not found in CSV header: ' + h.join(','));
  if(idxTop < 0 || idxLabel < 0) console.warn('warning: top/label columns not both found; calibration will use raw->label if possible');

  const xs = [], ys = [];
  for(const r of csv.rows){
    const raw = parseFloat(r[idxRaw]);
    if(!isFinite(raw)) continue;
    let x = raw;
    if(x > 1.01) x = x / 100; // support 0..100 scores
    let y = null;
    if(idxTop>=0 && idxLabel>=0){ const top = r[idxTop]; const lab = r[idxLabel]; if(top !== '' && lab !== '') y = (top === lab) ? 1 : 0; }
    // fallback: if label column is binary 0/1
    if(y === null && idxLabel>=0){ const lab = r[idxLabel]; const v = Number(lab); if(v===0 || v===1) y = v; }
    if(y === null) continue; // skip rows without binary outcome
    xs.push(x); ys.push(y);
  }
  if(xs.length === 0) throw new Error('No usable rows (need rawScore + binary label or top+label)');
  return { xs, ys };
}

function fitPlatt(xs, ys, iters=5000, lr=0.5){
  let a = 1.0, b = 0.0; // init
  const n = xs.length;
  for(let it=0; it<iters; it++){
    let da = 0, db = 0;
    for(let i=0;i<n;i++){
      const xi = xs[i], yi = ys[i];
      const z = a*xi + b;
      const p = 1/(1+Math.exp(-z));
      const err = p - yi;
      da += err * xi;
      db += err;
    }
    da /= n; db /= n;
    a -= lr * da; b -= lr * db;
    if(it % 500 === 0 && it > 0){ /* optional progress */ }
  }
  return { a, b };
}

function evaluate(xs, ys, params){
  const n = xs.length; let ll = 0, brier = 0, correct = 0;
  for(let i=0;i<n;i++){
    const p = 1/(1+Math.exp(-(params.a*xs[i] + params.b)));
    const y = ys[i]; ll += y*Math.log(p+1e-12) + (1-y)*Math.log(1-p+1e-12); brier += Math.pow(p-y,2); correct += (p>=0.5 ? 1 : 0) === y ? 1 : 0;
  }
  return { logLikelihood: ll, brier: brier/n, accuracy: correct/n };
}

function main(){
  const args = parseArgs();
  if(!args.file){ console.error('Usage: node tools/calibrate_confidence.js exported.csv [--out=cal.json] [--iters=N] [--lr=X]'); process.exit(2); }
  const csv = readCSV(args.file);
  const data = prepareData(csv);
  console.error('Fitting Platt-scaling with', data.xs.length, 'examples');
  const params = fitPlatt(data.xs, data.ys, args.iters, args.lr);
  const metrics = evaluate(data.xs, data.ys, params);
  const out = { method: 'platt', params: { a: params.a, b: params.b }, metrics };
  console.log(JSON.stringify(out, null, 2));
  if(args.outFile){ fs.writeFileSync(args.outFile, JSON.stringify(out, null, 2), 'utf8'); console.error('Wrote', args.outFile); }
}

if (require.main === module) main();
