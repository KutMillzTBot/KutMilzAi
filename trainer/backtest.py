"""Minimal backtest harness
Reads CSV with ts,price and simulates applying model predictions to compute simple P&L.
This is illustrative only; extend with fees, slippage, and proper position sizing.
"""
import argparse
import pandas as pd
import joblib


def featurize_df(df):
    df = df.copy()
    df['price'] = df['price'].astype(float)
    df['diff1'] = df['price'].diff().fillna(0)
    df['diff2'] = df['price'].diff(2).fillna(0)
    df['sma3'] = df['price'].rolling(3).mean().fillna(method='bfill')
    df['sma5'] = df['price'].rolling(5).mean().fillna(method='bfill')
    X = df[['price','diff1','diff2','sma3','sma5']].values
    return X, df


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--input', required=True)
    p.add_argument('--model', required=True)
    args = p.parse_args()

    df = pd.read_csv(args.input, names=['ts','price'])
    X, df2 = featurize_df(df)

    clf = joblib.load(args.model)
    probs = clf.predict_proba(X)[:,1]

    # simple strategy: if prob > 0.6, go long; if prob < 0.4, go short; flat otherwise
    pnl = 0.0
    pos = 0
    entry = 0.0
    for i in range(1, len(df2)):
        p = probs[i]
        price = df2['price'].iloc[i]
        if p > 0.6 and pos <= 0:
            pos = 1; entry = price
        elif p < 0.4 and pos >= 0:
            pos = -1; entry = price
        # close tiny holding at next tick (toy example)
        pnl += (price - entry) * pos if pos != 0 else 0
        pos = 0
    print('Simulated P&L (toy):', pnl)

if __name__ == '__main__':
    main()
