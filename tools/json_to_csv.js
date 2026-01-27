#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const infile = process.argv[2];
const outfile = process.argv[3] || 'exported_windows.csv';
if(!infile){ console.error('Usage: node tools/json_to_csv.js input.json [output.csv]'); process.exit(2); }
try{
  const txt = fs.readFileSync(infile,'utf8');
  const data = JSON.parse(txt);
  let arr = [];
  if(Array.isArray(data)) arr = data;
  else if(data && Array.isArray(data.windows)) arr = data.windows;
  else if(data && Array.isArray(data.rows)) arr = data.rows;
  else { console.error('Unrecognized JSON structure — expected top-level array or {windows|rows}'); process.exit(3); }

  // collect keys
  const keys = new Set();
  for(const obj of arr){ if(obj && typeof obj === 'object'){ Object.keys(obj).forEach(k=>keys.add(k)); } }
  const cols = Array.from(keys);
  const esc = v => {
    if (v === null || typeof v === 'undefined') return '';
    if (typeof v === 'object') return '"' + JSON.stringify(v).replace(/"/g,'""') + '"';
    const s = String(v);
    if (s.indexOf(',') >= 0 || s.indexOf('"') >= 0 || s.indexOf('\n') >= 0) return '"' + s.replace(/"/g,'""') + '"';
    return s;
  };

  const out = [];
  out.push(cols.join(','));
  for(const obj of arr){
    const row = cols.map(c => esc(obj && Object.prototype.hasOwnProperty.call(obj,c) ? obj[c] : ''));
    out.push(row.join(','));
  }
  fs.writeFileSync(outfile, out.join('\n'), 'utf8');
  console.log('Wrote', outfile, 'rows:', arr.length);
}catch(e){ console.error('Error converting JSON to CSV:', e.message); process.exit(4); }
