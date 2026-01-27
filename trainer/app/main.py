from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import joblib
import os
import numpy as np

app = FastAPI(title='KutAiX Inference')
MODEL_PATH = os.environ.get('KUT_MODEL_PATH','model.joblib')
CALIB_PATH = os.environ.get('KUT_CALIB_PATH', '')

class Tick(BaseModel):
    ts: int | None = None
    price: float

# load model at startup
_model = None
try:
    _model = joblib.load(MODEL_PATH)
    print('Loaded model', MODEL_PATH)
except Exception as e:
    print('Model load failed', e)

@app.get('/')
def hello():
    return {'ok': True}

@app.post('/predict')
def predict(tick: Tick):
    try:
        if _model is None:
            raise HTTPException(status_code=503, detail='model not loaded')
        # simple feature vector as in train.py
        price = float(tick.price)
        # for single-tick predict we use zero diffs; production should accept windows
        x = np.array([[price, 0.0, 0.0, price, price]])
        prob = float(_model.predict_proba(x)[:,1][0])
        return {'prob': prob}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
