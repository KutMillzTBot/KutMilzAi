"""Export calibration joblib to a JSON file consumable by the browser UI.
Usage:
  python export_calib_json.py --platt trainer/calib_platt.joblib --isotonic trainer/calib_iso.joblib --out trainer/calib_selected.json
This script picks platt if available, otherwise isotonic, and writes a JSON with fields { method, params | isotonic: {scores,probs}, created }
"""
import argparse
import joblib
import json
import os


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--platt', default='trainer/calib_platt.joblib')
    p.add_argument('--isotonic', default='trainer/calib_iso.joblib')
    p.add_argument('--out', default='trainer/calib_selected.json')
    args = p.parse_args()

    out = { 'created': None, 'method': None }
    if os.path.exists(args.platt):
        try:
            lr = joblib.load(args.platt)
            # logistic regression: coef_, intercept_
            a = float(lr.coef_.ravel()[0]) if hasattr(lr, 'coef_') else None
            b = float(lr.intercept_.ravel()[0]) if hasattr(lr, 'intercept_') else None
            out.update({'method':'platt', 'params': {'a': a, 'b': b}, 'created': int(__import__('time').time()*1000)})
        except Exception as e:
            print('platt load failed', e)
    elif os.path.exists(args.isotonic):
        try:
            iso = joblib.load(args.isotonic)
            # sklearn IsotonicRegression stores X_thresholds_ and y_thresholds_
            scores = getattr(iso, 'X_thresholds_', None) or getattr(iso, 'X_', None)
            probs = getattr(iso, 'y_thresholds_', None) or getattr(iso, 'y_', None)
            out.update({'method':'isotonic', 'isotonic': {'scores': list(map(float, scores)) if scores is not None else [], 'probs': list(map(float, probs)) if probs is not None else []}, 'created': int(__import__('time').time()*1000)})
        except Exception as e:
            print('isotonic load failed', e)
    else:
        raise SystemExit('No calibration found')

    with open(args.out, 'w') as f:
        json.dump(out, f, indent=2)
    print('Wrote', args.out)

if __name__ == '__main__':
    main()
