#!/usr/bin/env bash
# Build Docker image and run prepare+train inside container
IMAGE_NAME="kut-aix-trainer:latest"
INPUT_CSV="exported_windows.csv"
TICKS_OUT="trainer/ticks_clean.csv"
MODEL_OUT="trainer/model.joblib"

echo "Building Docker image $IMAGE_NAME..."
docker build -t "$IMAGE_NAME" trainer || { echo 'Docker build failed'; exit 1; }

echo "Running container to prepare ticks and train (mounting PWD)..."
docker run --rm -v "$(pwd)":/work -w /work "$IMAGE_NAME" /bin/bash -lc "python trainer/prepare_ticks.py --input $INPUT_CSV --out $TICKS_OUT && python trainer/train.py --input $TICKS_OUT --out-model $MODEL_OUT"

echo "Done. Model saved to $MODEL_OUT"
