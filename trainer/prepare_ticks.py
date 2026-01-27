"""Prepare ticks CSV for trainer from `exported_windows.csv`.
Filters rows where `event` == 'TICK' and writes `ticks_clean.csv` with columns: ts,price
Usage:
  python prepare_ticks.py --input ../exported_windows.csv --out ticks_clean.csv
"""
import argparse
import pandas as pd


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--input', '-i', default='../exported_windows.csv')
    p.add_argument('--out', '-o', default='ticks_clean.csv')
    args = p.parse_args()

    df = pd.read_csv(args.input, dtype=str)
    # normalize column names
    cols = [c.strip() for c in df.columns]
    df.columns = cols
    # filter TICK events
    if 'event' in df.columns:
        ticks = df[df['event']=='TICK']
    else:
        # fallback: look for rows with a numeric digit and price
        ticks = df[df['price'].notnull()]

    # price may be in column 'price' or others; ensure ts,price
    if 'ts' not in ticks.columns or 'price' not in ticks.columns:
        # try to find numeric columns
        possible_price_cols = [c for c in ticks.columns if 'price' in c.lower()]
        if possible_price_cols:
            price_col = possible_price_cols[0]
        else:
            # attempt to use 8th column (observed earlier)
            price_col = ticks.columns[7] if len(ticks.columns)>7 else None
        if not price_col:
            raise SystemExit('Could not locate price column in input CSV')
        ticks = ticks.rename(columns={price_col:'price'})

    out = ticks[['ts','price']].copy()
    out = out.dropna()
    out.to_csv(args.out, index=False, header=False)
    print('Wrote', args.out, 'rows=', len(out))

if __name__ == '__main__':
    main()
