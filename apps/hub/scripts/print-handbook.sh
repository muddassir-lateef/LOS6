#!/bin/sh
# Prints /handbook to public/LOS6-Handbook.pdf with headless Edge (or Chrome), then shrinks it.
# Start the dev server first (npm run dev), then: sh scripts/print-handbook.sh [base-url]
# Needs uv (for PyMuPDF). Set BROWSER to use another Chromium.
HERE="$(cd "$(dirname "$0")" && pwd)"
BASE="${1:-http://localhost:5173}"
OUT="$HERE/../public/LOS6-Handbook.pdf"
RAW="$(mktemp -d)/raw.pdf"
BROWSER="${BROWSER:-/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe}"
PROFILE="$(mktemp -d)"
MSYS_NO_PATHCONV=1 "$BROWSER" --headless=new --disable-gpu --no-pdf-header-footer --run-all-compositor-stages-before-draw \
  --user-data-dir="$PROFILE" --virtual-time-budget=25000 --print-to-pdf="$(cygpath -w "$RAW" 2>/dev/null || echo "$RAW")" "$BASE/handbook" >/dev/null 2>&1
rm -rf "$PROFILE"
uv run --with pymupdf python "$HERE/shrink-pdf.py" "$RAW" "$OUT"
