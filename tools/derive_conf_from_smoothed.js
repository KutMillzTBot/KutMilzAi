#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const infile = process.argv[2] || 'labeled_windows_1769378568638.csv';
const outfile = process.argv[3] || 'labeled_windows_conf_corrected.csv';
if(!fs.existsSync(infile)){ console.error('Input CSV not found:', infile); process.exit(2); }
const txt = fs.readFileSync(infile,'utf8');
const lines = txt.split(/\r?\n/).filter(l=>l.length>0);
if(lines.length<2){ console.error('CSV too small'); process.exit(3); }
const header = lines[0].split(',').map(h=>h.trim());
const smIdx = header.findIndex(h => h.toLowerCase()==='smoothed');
const confIdx = header.findIndex(h => h.toLowerCase()==='conf');
if(smIdx < 0){ console.error('No smoothed column found'); process.exit(4); }
const out = [lines[0]];
for(let i=1;i<lines.length;i++){
  const row = lines[i];
  // naive CSV split (works for our exported simple CSV)
  const parts = row.split(',');
  const sm = parts[smIdx] || '';
  // sm is like '0.02|0.02|0.02|0.1|0.06|0.14|0.22|0.22|0.06|0.14'
  const vals = sm.split('|').map(s=>parseFloat(s)).filter(x=>!isNaN(x));
  const max = vals.length ? Math.max(...vals) : 0;
  const derived = Math.round(max * 100);
  if(confIdx >= 0) parts[confIdx] = String(derived);
  else parts.splice(2,0,String(derived)); // insert after top if no conf column
  out.push(parts.join(','));
}
fs.writeFileSync(outfile, out.join('\n'), 'utf8');
console.log('Wrote corrected CSV:', outfile, 'rows:', out.length-1);
