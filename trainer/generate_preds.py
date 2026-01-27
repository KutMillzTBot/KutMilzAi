"""Generate prediction CSV for calibration using an existing model and data.
Usage:
  python generate_preds.py --model trainer/model_prod.joblib --data trainer/ticks_clean.csv --out trainer/preds_for_calib.csv
"""
import argparse
import joblib
import pandas as pd
import numpy as np

from train import featurize


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--model', default='trainer/model_prod.joblib')
    p.add_argument('--data', default='trainer/ticks_clean.csv')
    p.add_argument('--out', default='trainer/preds_for_calib.csv')
    args = p.parse_args()

    df = pd.read_csv(args.data, names=['ts','price'])
    X, y, _ = featurize(df)

    clf = joblib.load(args.model)
    if hasattr(clf, 'predict_proba'):
        proba = clf.predict_proba(X)
        # choose positive class index if present
        if proba.shape[1] > 1:
            try:
                pos_idx = list(clf.classes_).index(1)
            except ValueError:
                pos_idx = 1
            probs = proba[:, pos_idx]
        else:
            if hasattr(clf, 'classes_') and clf.classes_[0] == 1:
                probs = np.ones(len(X))
            else:
                probs = np.zeros(len(X))
    else:
        probs = clf.predict(X)

    out = pd.DataFrame({'pred': probs, 'label': (y>=5).astype(int)})
    out.to_csv(args.out, index=False)
    print('Wrote', args.out, 'rows=', len(out))

if __name__ == '__main__':
    main()
