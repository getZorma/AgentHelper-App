#!/usr/bin/env bash
# Prüft, ob die genannten Umgebungsvariablen (aus GitHub-Secrets) gesetzt sind, ohne Werte auszugeben.
# Aufruf: scripts/ci/require-secrets.sh "<Bereich>" NAME1 NAME2 …
# Fehlt etwas, gibt es je Variable eine ::error::-Annotation, eine Zusammenfassung im Job-Summary und Exit 1.
set -euo pipefail

area="$1"
shift
missing=()
for name in "$@"; do
  if [ -z "${!name:-}" ]; then
    missing+=("$name")
  fi
done

if [ "${#missing[@]}" -eq 0 ]; then
  echo "✓ ${area}: alle ${#} Secrets vorhanden."
  exit 0
fi

for name in "${missing[@]}"; do
  echo "::error title=Secret fehlt (${area})::Das Repository-Secret ${name} ist nicht gesetzt. Einrichtung: docs/release.md"
done

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "### ❌ ${area}: Secrets fehlen"
    echo
    echo "Unter *Settings → Secrets and variables → Actions* fehlen:"
    echo
    for name in "${missing[@]}"; do echo "- \`${name}\`"; done
    echo
    echo "Woher die Werte kommen, steht in [docs/release.md](${GITHUB_SERVER_URL:-https://github.com}/${GITHUB_REPOSITORY:-getZorma/AgentHelper-App}/blob/${GITHUB_SHA:-main}/docs/release.md#github-secrets)."
  } >> "$GITHUB_STEP_SUMMARY"
fi

echo "Abbruch: ${#missing[@]} Secret(s) für ${area} fehlen (${missing[*]})." >&2
exit 1
