#!/usr/bin/env bash
# Erzeugt einmalig den Android-Upload-Schlüssel (Upload-Keystore) für Google Play und gibt die Werte
# für die GitHub-Secrets aus. Google Play signiert die App selbst (Play App Signing); dieser Schlüssel
# weist nur Uploads aus und kann bei Verlust über die Play Console zurückgesetzt werden.
#
#   scripts/create-android-upload-key.sh [Zielordner]      (Standard: ~/agenthelper-upload-key)
#
# Optional mit gh (angemeldet, Rechte auf das Repo): SET_GITHUB_SECRETS=1 schreibt die vier Secrets direkt.
# Der Keystore landet bewusst AUSSERHALB des Repos. Sicher aufbewahren (Passwortmanager)!
set -euo pipefail

dir="${1:-$HOME/agenthelper-upload-key}"
keystore="$dir/upload-keystore.jks"
alias_name="upload"
repo="${GITHUB_REPO:-getZorma/AgentHelper-App}"

command -v keytool >/dev/null || { echo "keytool fehlt – bitte ein JDK (z. B. 17) installieren." >&2; exit 1; }
command -v openssl >/dev/null || { echo "openssl fehlt." >&2; exit 1; }

if [ -e "$keystore" ]; then
  echo "Es gibt schon $keystore – Abbruch, damit nichts überschrieben wird." >&2
  exit 1
fi
case "$(cd "$(dirname "$dir")" 2>/dev/null && pwd)/" in
  "$(git rev-parse --show-toplevel 2>/dev/null || echo /nonexistent)"/*)
    echo "Der Zielordner liegt im Git-Repository – bitte einen Ordner außerhalb wählen." >&2; exit 1 ;;
esac

mkdir -p "$dir"
chmod 700 "$dir"

# Ein Passwort für Keystore und Schlüssel (PKCS12 kennt keine getrennten Passwörter).
password="$(openssl rand -base64 33 | tr -d '/+=\n' | cut -c1-32)"

keytool -genkeypair -v \
  -storetype PKCS12 \
  -keystore "$keystore" \
  -alias "$alias_name" \
  -keyalg RSA -keysize 4096 \
  -validity 10000 \
  -storepass "$password" -keypass "$password" \
  -dname "CN=AgentHelper Upload Key, O=Zorma, C=DE" >/dev/null

base64 < "$keystore" | tr -d '\n' > "$dir/upload-keystore.jks.base64"
printf '%s' "$password" > "$dir/password.txt"
chmod 600 "$dir"/*

echo
echo "Upload-Keystore erzeugt: $keystore"
echo
keytool -list -v -keystore "$keystore" -storepass "$password" -alias "$alias_name" | grep -E "SHA256:|Gültig|Valid" || true
echo

if [ "${SET_GITHUB_SECRETS:-0}" = "1" ]; then
  command -v gh >/dev/null || { echo "gh fehlt." >&2; exit 1; }
  gh secret set ANDROID_UPLOAD_KEYSTORE_BASE64 -R "$repo" --env release < "$dir/upload-keystore.jks.base64"
  gh secret set ANDROID_UPLOAD_KEYSTORE_PASSWORD -R "$repo" --env release < "$dir/password.txt"
  printf '%s' "$alias_name" | gh secret set ANDROID_UPLOAD_KEY_ALIAS -R "$repo" --env release
  gh secret set ANDROID_UPLOAD_KEY_PASSWORD -R "$repo" --env release < "$dir/password.txt"
  echo "Die vier ANDROID_UPLOAD_*-Secrets sind in $repo gesetzt."
else
  cat <<INFO
GitHub-Secrets der Umgebung „release“ (Settings → Environments → release → Add environment secret):

  ANDROID_UPLOAD_KEYSTORE_BASE64   Inhalt von $dir/upload-keystore.jks.base64
  ANDROID_UPLOAD_KEYSTORE_PASSWORD Inhalt von $dir/password.txt
  ANDROID_UPLOAD_KEY_ALIAS         $alias_name
  ANDROID_UPLOAD_KEY_PASSWORD      Inhalt von $dir/password.txt (gleiches Passwort)

Oder automatisch:  SET_GITHUB_SECRETS=1 $0  (vorher Ordner löschen) – bzw. einzeln mit
  gh secret set ANDROID_UPLOAD_KEYSTORE_BASE64 -R $repo --env release < "$dir/upload-keystore.jks.base64"
INFO
fi

echo
echo "Wichtig: Keystore und Passwort sicher aufbewahren (z. B. Passwortmanager) und nicht ins Repo legen."
