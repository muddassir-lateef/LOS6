#!/bin/sh
# Prints /guides to public/LOS6-Guides.pdf and /prize-plan to public/LOS6-Prize-Plan.pdf with headless
# Edge (or Chrome), then shrinks them. Start the dev server first (npm run dev), then:
#   sh scripts/print-guides.sh [base-url]
# Needs uv (for PyMuPDF). Set BROWSER to use another Chromium. Re-print after changing the prize pools.
HERE="$(cd "$(dirname "$0")" && pwd)"
BASE="${1:-http://localhost:5173}"
BROWSER="${BROWSER:-/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe}"
for job in "guides:LOS6-Guides" "prize-plan:LOS6-Prize-Plan"; do
  path="${job%%:*}"; name="${job##*:}"
  RAW="$(mktemp -d)/raw.pdf"; PROFILE="$(mktemp -d)"
  MSYS_NO_PATHCONV=1 "$BROWSER" --headless=new --disable-gpu --no-pdf-header-footer --run-all-compositor-stages-before-draw \
    --user-data-dir="$PROFILE" --virtual-time-budget=25000 --print-to-pdf="$(cygpath -w "$RAW" 2>/dev/null || echo "$RAW")" "$BASE/$path" >/dev/null 2>&1
  rm -rf "$PROFILE"
  uv run --with pymupdf python "$HERE/shrink-pdf.py" "$RAW" "$HERE/../public/$name.pdf"
done
