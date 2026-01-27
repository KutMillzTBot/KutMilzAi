"""Simple training script for KutAiX ticks
Input CSV expected: ts,price
Produces: model.joblib and metrics.json
"""
import argparse
import json
import os
import numpy as np
import pandas as pd

# lazy / guarded imports for environments where packages may be missing
joblib = None
try:
    from sklearn.ensemble import RandomForestClassifier
    from sklearn.model_selection import train_test_split
    from sklearn.metrics import brier_score_loss, accuracy_score
    import joblib
except Exception as e:
    SKLEARN_MISSING = True
    _sk_err = e
else:
    SKLEARN_MISSING = False


def featurize(df):
    # simple features: price, diff1, diff2, sma3, sma5, last_digit
    df = df.copy()
    df['price'] = df['price'].astype(float)
    df['diff1'] = df['price'].diff().fillna(0)
    df['diff2'] = df['price'].diff(2).fillna(0)
    df['sma3'] = df['price'].rolling(3, min_periods=1).mean().bfill()
    df['sma5'] = df['price'].rolling(5, min_periods=1).mean().bfill()
    # target: last digit of price (0-9)
    df['last_digit'] = df['price'].astype(str).str.replace(r"\D", "", regex=True).str[-1].fillna('0').astype(int)
    X = df[['price','diff1','diff2','sma3','sma5']].values
    y = df['last_digit'].values
    return X, y, df


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--input', '-i', required=True)
    p.add_argument('--out-model', default='model.joblib')
    p.add_argument('--out-metrics', default='metrics.json')
    p.add_argument('--test-size', type=float, default=0.2)
    args = p.parse_args()

    df = pd.read_csv(args.input, names=['ts','price'], comment='#')
    X, y, dff = featurize(df)

    if SKLEARN_MISSING:
        print('\nERROR: missing required Python packages for training.')
        print('Details:', _sk_err)
        print('\nPlease install required packages into your active environment:')
        print('  pip install --upgrade pip setuptools wheel')
        print('  pip install --prefer-binary scikit-learn joblib pandas')
        print('Or use conda/miniconda:')
        print('  conda create -n kutai python=3.11 scikit-learn joblib pandas -y')
        return 2

    # For demonstration, convert multi-class to binary: is digit >= 5 (above)
    ybin = (y >= 5).astype(int)

    X_train, X_test, y_train, y_test = train_test_split(X, ybin, test_size=args.test_size, random_state=42)

    clf = RandomForestClassifier(n_estimators=100, random_state=42, n_jobs=-1)
    clf.fit(X_train, y_train)

    proba = clf.predict_proba(X_test)
    # handle cases where only one class is present in predictions
    if proba.shape[1] > 1:
        # find column index for positive class (1)
        try:
            pos_idx = list(clf.classes_).index(1)
        except ValueError:
            pos_idx = 1 if proba.shape[1] > 1 else 0
        probs = proba[:, pos_idx]
    else:
        # single-column output: determine which class it represents
        if hasattr(clf, 'classes_') and clf.classes_[0] == 1:
            probs = np.ones(len(X_test))
        else:
            probs = np.zeros(len(X_test))

    preds = clf.predict(X_test)

    brier = float(brier_score_loss(y_test, probs))
    acc = float(accuracy_score(y_test, preds))

    metrics = {'brier': brier, 'accuracy': acc, 'test_samples': int(len(y_test))}

    joblib.dump(clf, args.out_model)
    with open(args.out_metrics, 'w') as f: json.dump(metrics, f, indent=2)

    print('Saved model to', args.out_model)
    print('Metrics:', metrics)


if __name__ == '__main__':
    main()
