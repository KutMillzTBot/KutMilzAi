#!/usr/bin/env node
const fs = require('fs');

function readCSV(path){
  const txt = fs.readFileSync(path,'utf8');
  const lines = txt.split(/\r?\n/).filter(l=>l.trim());
  const hdr = lines.shift().split(',');
  const rows = lines.map(l=>l.split(',').map(c=>c));
  return { hdr, rows };
}

function writeCSV(path, hdr, rows){
  const out = [hdr.join(',')].concat(rows.map(r=> r.map(c=> String(c).replace(/,/g,'')).join(',') )).join('\n');
  fs.writeFileSync(path, out, 'utf8');
}

function loadCalib(path){
  if(!fs.existsSync(path)) throw new Error('Calibration file not found: '+path);
  const j = JSON.parse(fs.readFileSync(path,'utf8'));
  return j;
}

function makePredict(calib){
  if(!calib || !calib.method) return (x)=>x;
  if(calib.method === 'platt'){
    const a = Number(calib.params && calib.params.a) || 1;
    const b = Number(calib.params && calib.params.b) || 0;
    return (x)=> 1/(1+Math.exp(-(a*x + b)));
  }
  if(calib.method === 'isotonic'){
    const xs = calib.params.xs_k || [];
    const ys = calib.params.ys_k || [];
    return (x)=>{
      if(xs.length === 0) return x;
      if(x <= xs[0]) return ys[0];
      if(x >= xs[xs.length-1]) return ys[ys.length-1];
      let i = 0; while(i < xs.length-1 && x > xs[i+1]) i++;
      const x0 = xs[i], x1 = xs[i+1], y0 = ys[i], y1 = ys[i+1];
      const t = (x - x0) / (x1 - x0 || 1);
      return y0 + t * (y1 - y0);
    };
  }
  return (x)=>x;
}

function main(){
  const args = process.argv.slice(2);
  if(args.length === 0){ console.error('Usage: node tools/apply_calibration_to_csv.js input.csv [calibration.json]'); process.exit(2); }
  const inPath = args[0]; const calibPath = args[1] || 'calibration.json';
  if(!fs.existsSync(inPath)) { console.error('Input CSV not found:', inPath); process.exit(2); }
  const csv = readCSV(inPath);
  const hdr = csv.hdr.map(h=>h.trim());
  const idxRaw = hdr.map(h=>h.toLowerCase()).indexOf('rawscore');
  const idxConf = hdr.map(h=>h.toLowerCase()).indexOf('conf');
  if(idxRaw < 0) { console.error('rawScore column not found in CSV'); process.exit(2); }
  const calib = loadCalib(calibPath);
  const predict = makePredict(calib);
  const outRows = csv.rows.map(r=>{ const newr = r.slice(); let raw = parseFloat(r[idxRaw]); if(!isFinite(raw)) raw = 0; if(raw > 1.01) raw = raw/100; const calibrated = Math.max(0, Math.min(1, predict(raw))); const confCal = Math.round(calibrated*100); if(idxConf >= 0) newr[idxConf] = String(confCal); else newr.push(String(confCal)); return newr; });
  const outPath = inPath.replace(/\.csv$/i, '') + '_calibrated.csv';
  const outHdr = (idxConf >= 0) ? hdr : hdr.concat(['conf']);
  writeCSV(outPath, outHdr, outRows);
  console.log('Wrote calibrated CSV to', outPath);
}

if(require.main === module) main();
