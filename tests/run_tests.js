const { spawnSync } = require('child_process');
const path = require('path');
const node = process.execPath;
const tests = ['simulator.js','acctest.js','mode_switch_test.js','rawanalyzer_test.js','advanx_update_test.js','calibration_test.js'];
for(const t of tests){
	console.log('Running', t);
	const script = path.join(__dirname, t);
	const r = spawnSync(node, [script], { stdio: 'inherit' });
	if(r.status !== 0) process.exit(r.status);
}
console.log('All tests passed');
process.exit(0);
