# Auto retrain PowerShell wrapper: prepare -> train -> generate preds -> calibrate -> export JSON -> append audit
$ErrorActionPreference = 'Stop'
$cwd = Split-Path -Parent $MyInvocation.MyCommand.Definition
Push-Location $cwd

Write-Output "Running prepare_ticks.py"
. .venv\Scripts\python.exe trainer\prepare_ticks.py -i exported_windows.csv -o trainer\ticks_clean.csv

Write-Output "Running train.py"
. .venv\Scripts\python.exe trainer\train.py -i trainer\ticks_clean.csv --out-model trainer\model_prod.joblib --out-metrics trainer\metrics_prod.json

Write-Output "Generating preds"
. .venv\Scripts\python.exe trainer\generate_preds.py --model trainer\model_prod.joblib --data trainer\ticks_clean.csv --out trainer\preds_for_calib.csv

Write-Output "Calibrating (platt + isotonic)"
. .venv\Scripts\python.exe trainer\calibrate.py --preds trainer\preds_for_calib.csv --method platt --out trainer\calib_platt.joblib
. .venv\Scripts\python.exe trainer\calibrate.py --preds trainer\preds_for_calib.csv --method isotonic --out trainer\calib_iso.joblib

Write-Output "Export calibration JSON"
. .venv\Scripts\python.exe trainer\export_calib_json.py --platt trainer\calib_platt.joblib --isotonic trainer\calib_iso.joblib --out trainer\calib_selected.json

# Keep root-level calibration.json in sync so the browser can auto-load it
Write-Output "Syncing calibration to root calibration.json"
Copy-Item -Path 'trainer\calib_selected.json' -Destination 'calibration.json' -Force

# Append audit log
$now = (Get-Date).ToUniversalTime().ToString('o')
$metrics = Get-Content -Raw trainer\metrics_prod.json | ConvertFrom-Json
$calib = Get-Content -Raw trainer\calib_selected.json | ConvertFrom-Json
$audit = @{ ts = $now; metrics = $metrics; calib = $calib }
$logFile = 'trainer\auto_learn_audit.json'
if (Test-Path $logFile) {
    $arr = Get-Content -Raw $logFile | ConvertFrom-Json
} else {
    $arr = @()
}
$arr = ,$audit + $arr
if ($arr.Count -gt 200) { $arr = $arr[0..199] }
$arr | ConvertTo-Json -Depth 5 | Set-Content $logFile -Encoding utf8

Write-Output "Auto retrain complete. Calibration saved to trainer\calib_selected.json; audit appended to trainer\auto_learn_audit.json"

Pop-Location
