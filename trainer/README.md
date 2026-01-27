Trainer + Inference scaffold for KutAiX

Contents
- train.py       : example training script (feature extraction + RandomForest)
- calibrate.py   : simple Platt / isotonic calibration helpers
- backtest.py    : lightweight backtest harness
- model_utils.py : save/load helpers
- app/main.py    : FastAPI inference server (predict endpoint)
- requirements.txt
- Dockerfile
- .gitignore

Quick start (local)
1. Create a Python virtualenv and install requirements:
   python -m venv .venv
   .venv\Scripts\activate
   pip install -r requirements.txt

2. Train on CSV exported from the browser (columns: ts,price):
   python train.py --input path/to/ticks.csv --out-model model.joblib --out-metrics metrics.json

3. Optionally calibrate:
   python calibrate.py --preds preds.csv --labels labels.csv --out calib.joblib

4. Run inference server locally:
   uvicorn app.main:app --host 0.0.0.0 --port 8000

Docker
  docker build -t kut-aix-trainer:latest .
  docker run -p 8000:8000 kut-aix-trainer:latest

Notes
- This scaffold is minimal and intended as a reproducible starting point. Extend features, labels, and models as needed for production training and evaluation.
