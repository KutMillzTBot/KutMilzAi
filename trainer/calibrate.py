"""Calibration helpers
- platt (logistic) using sklearn.linear_model.LogisticRegression
- isotonic using sklearn.isotonic.IsotonicRegression
"""
import argparse
import joblib
import json
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.isotonic import IsotonicRegression


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--preds', required=True, help='CSV with columns: pred,label')
    p.add_argument('--method', choices=['platt','isotonic'], default='platt')
    p.add_argument('--out', default='calib.joblib')
    args = p.parse_args()

    df = pd.read_csv(args.preds)
    preds = df['pred'].values
    labels = df['label'].values

    if args.method == 'platt':
        lr = LogisticRegression(solver='lbfgs')
        lr.fit(preds.reshape(-1,1), labels)
        joblib.dump(lr, args.out)
    else:
        iso = IsotonicRegression(out_of_bounds='clip')
        iso.fit(preds, labels)
        joblib.dump(iso, args.out)

    print('Saved calibration to', args.out)

if __name__ == '__main__':
    main()
