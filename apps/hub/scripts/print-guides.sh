#!/bin/sh
# Prints /guides, /prize-plan, /daysheets and /showmatch-guide to public/LOS6-Guides.pdf, LOS6-Prize-Plan.pdf,
# LOS6-Day-Sheets.pdf and LOS6-Show-Match-Guide.pdf with headless
# Edge (or Chrome), then shrinks them. Start the dev server first (npm run dev), then:
#   sh scripts/print-guides.sh [base-url]
# Needs uv (for PyMuPDF). Set BROWSER to use another Chromium. Re-print after changing the prize pools, the schedule, the casting desk or the meals.
HERE="$(cd "$(dirname "$0")" && pwd)"
BASE="${1:-http://localhost:5173}"
BROWSER="${BROWSER:-/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe}"
for job in "guides:LOS6-Guides" "prize-plan:LOS6-Prize-Plan" "daysheets:LOS6-Day-Sheets" "showmatch-guide:LOS6-Show-Match-Guide"; do
  path="${job%%:*}"; name="${job##*:}"
  RAW="$(mktemp -d)/raw.pdf"; PROFILE="$(mktemp -d)"
  MSYS_NO_PATHCONV=1 "$BROWSER" --headless=new --disable-gpu --no-pdf-header-footer --run-all-compositor-stages-before-draw \
    --user-data-dir="$PROFILE" --virtual-time-budget=25000 --print-to-pdf="$(cygpath -w "$RAW" 2>/dev/null || echo "$RAW")" "$BASE/$path" >/dev/null 2>&1
  rm -rf "$PROFILE"
  uv run --with pymupdf python "$HERE/shrink-pdf.py" "$RAW" "$HERE/../public/$name.pdf"
done
