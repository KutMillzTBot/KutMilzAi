#!/usr/bin/env node
// Compare Platt-scaling vs Isotonic regression using k-fold CV and pick the best calibration
// Usage: node tools/find_best_calibration.js exported.csv --out=calibration.json --folds=5
const fs = require('fs');

function readCSV(path){
  const txt = fs.readFileSync(path,'utf8');
  const lines = txt.split(/\r?\n/).filter(l=>l.trim());
  const hdr = lines.shift().split(',').map(h=>h.trim());
  const rows = lines.map(l=>l.split(',').map(c=>c.trim()));
  return { hdr, rows };
}

function findCol(hdr, candidates){
  const low = hdr.map(h=>h.toLowerCase());
  for(const c of candidates){ const i = low.indexOf(c.toLowerCase()); if (i>=0) return i; }
  return -1;
}

function prepare(path){
  const csv = readCSV(path);
  const hdr = csv.hdr;
  const idxRaw = findCol(hdr, ['rawScore','rawscore','raw_score','raw']);
  const idxTop = findCol(hdr, ['top','predicted','prediction']);
  const idxLabel = findCol(hdr, ['label','actual','target']);
  if(idxRaw<0) throw new Error('rawScore column not found');
  const xs = [], ys = [];
  for(const r of csv.rows){
    const raw = parseFloat(r[idxRaw]); if(!isFinite(raw)) continue;
    let x = raw; if(x>1.01) x = x/100;
    let y = null;
    if(idxTop>=0 && idxLabel>=0){ const top = r[idxTop]; const lab = r[idxLabel]; if(top!=='' && lab!=='') y = (top === lab) ? 1 : 0; }
    if(y===null && idxLabel>=0){ const v = Number(r[idxLabel]); if(v===0||v===1) y = v; }
    if(y===null) continue; xs.push(x); ys.push(y);
  }
  if(xs.length === 0) throw new Error('No usable rows');
  return { xs, ys };
}

function fitPlatt(xs, ys, iters=2000, lr=0.5){
  let a=1, b=0; const n=xs.length;
  for(let it=0; it<iters; it++){
    let da=0, db=0;
    for(let i=0;i<n;i++){ const xi=xs[i], yi=ys[i]; const z=a*xi+b; const p=1/(1+Math.exp(-z)); const err=p-yi; da+=err*xi; db+=err; }
    da/=n; db/=n; a-=lr*da; b-=lr*db;
  }
  return { a, b };
}

// Isotonic regression via Pool Adjacent Violators Algorithm (PAV)
function fitIsotonic(xs, ys){
  // sort by x
  const arr = xs.map((x,i)=>({x, y: ys[i]})).sort((A,B)=>A.x-B.x);
  // initialize blocks
  const blocks = arr.map(o=>({ sumY: o.y, sumW: 1, x: o.x }));
  // PAV
  const out = [];
  for(const b of blocks){ out.push(Object.assign({}, b)); while(out.length>=2){ const n = out.length; const a = out[n-2]; const c = out[n-1]; const avgA = a.sumY / a.sumW; const avgC = c.sumY / c.sumW; if (avgA <= avgC) break; // monotonic
      // merge
      a.sumY += c.sumY; a.sumW += c.sumW; a.x = (a.x + c.x)/2; out.pop(); }
  }
  // produce knots: for each block produce avg y at block's x range; we'll use representative x as block.x
  const xs_k = out.map(b=>b.x);
  const ys_k = out.map(b=> (b.sumY / b.sumW));
  return { xs_k, ys_k };
}

function isotonicPredict(knots, x){
  const xs = knots.xs_k, ys = knots.ys_k; if(x <= xs[0]) return ys[0]; if(x >= xs[xs.length-1]) return ys[ys.length-1];
  // find interval
  let i = 0; while(i < xs.length-1 && x > xs[i+1]) i++; const x0=xs[i], x1=xs[i+1], y0=ys[i], y1=ys[i+1];
  const t = (x - x0) / (x1 - x0); return y0 + t*(y1 - y0);
}

function evaluatePredict(xs, ys, predictFn){
  let brier=0, ll=0, correct=0; const n=xs.length; for(let i=0;i<n;i++){ const p = predictFn(xs[i]); const y=ys[i]; brier += Math.pow(p-y,2); ll += y*Math.log(p+1e-12) + (1-y)*Math.log(1-p+1e-12); correct += (p>=0.5?1:0)===y?1:0; } return { brier: brier/n, ll, accuracy: correct/n };
}

function kfold(xs, ys, k=5){
  const n = xs.length; const idx = Array.from({length:n}, (_,i)=>i);
  // simple shuffle
  for(let i=n-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [idx[i], idx[j]]=[idx[j], idx[i]]; }
  const folds = []; for(let i=0;i<k;i++){ folds.push([]); }
  for(let i=0;i<n;i++) folds[i%k].push(idx[i]);
  return folds;
}

function crossValidate(xs, ys, folds){
  const k = folds.length; const plattMetrics = []; const isoMetrics = [];
  for(let i=0;i<k;i++){
    const testIdx = folds[i]; const trainIdx = [].concat(...folds.filter((_,j)=>j!==i));
    const trainX = trainIdx.map(ii=>xs[ii]); const trainY = trainIdx.map(ii=>ys[ii]);
    const testX = testIdx.map(ii=>xs[ii]); const testY = testIdx.map(ii=>ys[ii]);
    const plattParams = fitPlatt(trainX, trainY, 3000, 0.5);
    const plattPredict = (x)=> 1/(1+Math.exp(-(plattParams.a*x + plattParams.b)));
    const pm = evaluatePredict(testX, testY, plattPredict); plattMetrics.push({ params: plattParams, metrics: pm });
    const iso = fitIsotonic(trainX, trainY);
    const isoPredict = (x)=> isotonicPredict(iso, x);
    const im = evaluatePredict(testX, testY, isoPredict); isoMetrics.push({ params: iso, metrics: im });
  }
  // aggregate
  function agg(arr){ const res = { brier:0, ll:0, acc:0 }; for(const a of arr){ res.brier += a.metrics.brier; res.ll += a.metrics.ll; res.acc += a.metrics.accuracy; } res.brier/=arr.length; res.ll/=arr.length; res.acc/=arr.length; return res; }
  return { platt: { folds: plattMetrics, agg: agg(plattMetrics) }, isotonic: { folds: isoMetrics, agg: agg(isoMetrics) } };
}

function saveCalibration(path, obj){ fs.writeFileSync(path, JSON.stringify(obj, null, 2), 'utf8'); }

function main(){
  const args = process.argv.slice(2); if(args.length===0){ console.error('Usage: node tools/find_best_calibration.js exported.csv --out=calibration.json --folds=5'); process.exit(2); }
  const file = args[0]; let out = 'calibration.json', folds = 5;
  for(const a of args.slice(1)){ if(a.startsWith('--out=')) out = a.split('=')[1]; if(a.startsWith('--folds=')) folds = Number(a.split('=')[1])||folds; }
  if(!fs.existsSync(file)){ console.error('CSV not found:', file); process.exit(2); }
  const { xs, ys } = prepare(file);
  if(xs.length < 30) console.warn('Warning: small dataset (<30). CV may be noisy.');
  const fv = kfold(xs, ys, folds);
  const res = crossValidate(xs, ys, fv);
  console.log('Platt CV agg:', res.platt.agg);
  console.log('Isotonic CV agg:', res.isotonic.agg);
  // choose by lower Brier score
  const chooseIso = res.isotonic.agg.brier + 1e-12 < res.platt.agg.brier;
  if(chooseIso){
    // fit on full data
    const iso = fitIsotonic(xs, ys);
    const calib = { method: 'isotonic', params: { xs_k: iso.xs_k, ys_k: iso.ys_k }, metrics: res.isotonic.agg };
    saveCalibration(out, calib); console.log('Saved isotonic calibration to', out); process.exit(0);
  } else {
    const p = fitPlatt(xs, ys, 8000, 0.25);
    const calib = { method: 'platt', params: { a: p.a, b: p.b }, metrics: res.platt.agg };
    saveCalibration(out, calib); console.log('Saved platt calibration to', out); process.exit(0);
  }
}

if(require.main === module) main();
