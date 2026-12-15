#!/usr/bin/env bash
# Ermittelt Version und Build-Nummer für den Release-Workflow und schreibt sie nach $GITHUB_OUTPUT.
#
#   Version:      Eingabe "version" (workflow_dispatch) > Tag vX.Y.Z > "version" aus package.json
#   Build-Nummer: BUILD_NUMBER_OFFSET + RUN_NUMBER * 10 + RUN_ATTEMPT
#                 → steigt mit jedem Lauf und auch beim erneuten Ausführen ("Re-run") eines Laufs.
#
# Eingaben über Umgebungsvariablen: INPUT_VERSION, GITHUB_REF_TYPE, GITHUB_REF_NAME, RUN_NUMBER,
# RUN_ATTEMPT, BUILD_NUMBER_OFFSET (optional, Repository-Variable).
set -euo pipefail

version="${INPUT_VERSION:-}"
source="Eingabe"
if [ -z "$version" ] && [ "${GITHUB_REF_TYPE:-}" = "tag" ]; then
  version="${GITHUB_REF_NAME#v}"
  source="Tag ${GITHUB_REF_NAME}"
fi
if [ -z "$version" ]; then
  version="$(node -p 'require("./package.json").version')"
  source="package.json"
fi
version="${version#v}"

if ! [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "::error title=Ungültige Version::'${version}' (aus ${source}) hat nicht das Format X.Y.Z – Tags heißen z. B. v1.2.3."
  exit 1
fi

offset="${BUILD_NUMBER_OFFSET:-0}"
if ! [[ "$offset" =~ ^[0-9]+$ ]]; then
  echo "::error title=Ungültige Variable::BUILD_NUMBER_OFFSET muss eine ganze Zahl sein (ist '${offset}')."
  exit 1
fi
attempt="${RUN_ATTEMPT:-1}"
if [ "$attempt" -gt 9 ]; then attempt=9; fi
build=$(( offset + ${RUN_NUMBER:?RUN_NUMBER fehlt} * 10 + attempt ))

echo "Version ${version} (aus ${source}), Build-Nummer ${build}"
{
  echo "version=${version}"
  echo "build_number=${build}"
} >> "${GITHUB_OUTPUT:-/dev/stdout}"
