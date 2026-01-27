# Build Docker image and run prepare+train inside container
# Run from repository root (C:\Users\Admin\Downloads\HHH)

param(
  [string]$ImageName = 'kut-aix-trainer:latest',
  [string]$InputCsv = 'exported_windows.csv',
  [string]$TicksOut = 'trainer/ticks_clean.csv',
  [string]$ModelOut = 'trainer/model.joblib'
)

Write-Host "Building Docker image $ImageName..."
docker build -t $ImageName trainer
if ($LASTEXITCODE -ne 0) { Write-Error 'Docker build failed'; exit 1 }

Write-Host 'Running container to prepare ticks and train (host pwd mounted to /work)...'
# Mount current dir; run prepare and train
docker run --rm -v ${PWD}:/work -w /work $ImageName pwsh -Command {
  python trainer/prepare_ticks.py --input $InputCsv --out $TicksOut ;
  python trainer/train.py --input $TicksOut --out-model $ModelOut ;
}

Write-Host 'Done. Model saved to' $ModelOut
