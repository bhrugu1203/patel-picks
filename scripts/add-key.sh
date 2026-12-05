#!/usr/bin/env bash
# Add a free API key in one step: checks it works, saves it as a GitHub Actions secret (so the
# 30-minute update uses it) and in your local .env (so local runs use it). The key is typed hidden,
# never printed, never committed (.env is git-ignored).
#
#   bash scripts/add-key.sh              # The Odds API key (ODDS_API_KEY)
#   bash scripts/add-key.sh cfbd         # CollegeFootballData key (CFBD_API_KEY)
set -euo pipefail
cd "$(dirname "$0")/.."

case "${1:-odds}" in
  odds) NAME=ODDS_API_KEY; SITE="https://the-odds-api.com" ;;
  cfbd) NAME=CFBD_API_KEY; SITE="https://collegefootballdata.com/key" ;;
  *) echo "Usage: bash scripts/add-key.sh [odds|cfbd]" >&2; exit 2 ;;
esac

# gh is often installed somewhere the terminal does not look (e.g. ~/.local/bin); check the usual places.
for d in "$HOME/.local/bin" /opt/homebrew/bin /usr/local/bin; do
  [ -x "$d/gh" ] && case ":$PATH:" in *":$d:"*) ;; *) PATH="$PATH:$d" ;; esac
done
command -v gh >/dev/null || { echo "Install the GitHub CLI first: https://cli.github.com" >&2; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "Sign in first: gh auth login" >&2; exit 1; }
REPO="$(gh repo view --json nameWithOwner -q .nameWithOwner)"

if command -v pbpaste >/dev/null; then
  # macOS: read the key from the clipboard, so nothing has to be pasted into hidden input.
  printf 'Copy your %s (from %s) with Cmd+C, then come back here and press Enter.\n' "$NAME" "$SITE"
  printf '(Or type it, hidden, and press Enter.) '
  IFS= read -rs KEY
  echo
  [ -n "$KEY" ] || KEY="$(pbpaste)"
else
  printf 'Paste your %s (from %s), then press Enter. It will not show: ' "$NAME" "$SITE"
  IFS= read -rs KEY
  echo
fi
KEY="$(printf '%s' "$KEY" | tr -d '[:space:]')"
[ -n "$KEY" ] || { echo "No key entered. Nothing changed." >&2; exit 1; }

# 1. Check the key works. The Odds API's sports list is free: it does not use any of your 500 credits.
echo "Checking the key..."
HDRS="$(mktemp)"; trap 'rm -f "$HDRS"' EXIT
if [ "$NAME" = ODDS_API_KEY ]; then
  CODE="$(curl -s -o /dev/null -D "$HDRS" -w '%{http_code}' --get \
    --data-urlencode "apiKey=$KEY" https://api.the-odds-api.com/v4/sports)"
else
  CODE="$(curl -s -o /dev/null -D "$HDRS" -w '%{http_code}' -H "Authorization: Bearer $KEY" \
    "https://api.collegefootballdata.com/conferences")"
fi
if [ "$CODE" != 200 ]; then
  echo "The key did not work (HTTP $CODE). Check you copied all of it. Nothing changed." >&2
  exit 1
fi
LEFT="$(grep -i '^x-requests-remaining:' "$HDRS" | tr -d '\r' | awk '{print $2}' || true)"
echo "Key works.${LEFT:+ Credits left this month: $LEFT.}"

# 2. GitHub Actions secret (piped in, so it never appears in your shell history or the process list).
printf '%s' "$KEY" | gh secret set "$NAME" --repo "$REPO" >/dev/null
echo "Saved as the GitHub secret $NAME in $REPO."

# 3. Local .env for running on this computer.
[ -f .env ] || cp .env.example .env
TMP="$(mktemp)"
grep -v "^$NAME=" .env > "$TMP" || true
printf '%s=%s\n' "$NAME" "$KEY" >> "$TMP"
mv "$TMP" .env
chmod 600 .env
echo "Saved in .env (git-ignored, readable only by you)."

if [ "$NAME" = ODDS_API_KEY ]; then
  echo
  echo "Done. The next update uses prices from every PA-licensed book. To run it now:"
  echo "  gh workflow run update.yml --repo $REPO"
fi
