#!/bin/bash
# Build keychain for macOS code signing in CI (docs/mac-signing.md).
#
#   mac-keychain.sh import   puts the Developer ID Application certificate (.p12) into a temporary
#                            keychain, unlocks it and adds it to the search list, so electron-builder
#                            (CSC_NAME = Team ID) and codesign find it without any prompt.
#                            Certificate: MAC_CERT_P12_BASE64 (base64 of the .p12) or MAC_CERT_P12_FILE,
#                            password: MAC_CERT_PASSWORD.
#                            Optional: EXPECT_TEAM_ID (fail unless the identity ends in "(<team id>)"),
#                            TRUST_SELF_SIGNED=1 (dry run only: trust a self-signed test certificate).
#                            Writes MAC_SIGN_IDENTITY (SHA-1 of the identity, not secret) to $GITHUB_ENV.
#   mac-keychain.sh cleanup  deletes the temporary keychain.
# Never prints the certificate, its password or the key.
set -euo pipefail

KEYCHAIN="${RUNNER_TEMP:-/tmp}/sschat-signing.keychain-db"

case "${1:-}" in
import)
  WORK="$(mktemp -d)"
  trap 'rm -rf "$WORK"' EXIT
  P12="$WORK/cert.p12"
  if [ -n "${MAC_CERT_P12_FILE:-}" ]; then
    cp "$MAC_CERT_P12_FILE" "$P12"
  else
    [ -n "${MAC_CERT_P12_BASE64:-}" ] || { echo "MAC_CERT_P12_BASE64 is empty"; exit 1; }
    printf '%s' "$MAC_CERT_P12_BASE64" | tr -d ' \r\n' | base64 --decode > "$P12" \
      || { echo "MAC_CERT_P12_BASE64 is not valid base64 (encode the .p12 with: base64 -i cert.p12 | pbcopy)"; exit 1; }
  fi
  [ -s "$P12" ] || { echo "the certificate file is empty"; exit 1; }

  KC_PASS="$(uuidgen)"
  security delete-keychain "$KEYCHAIN" >/dev/null 2>&1 || true
  security create-keychain -p "$KC_PASS" "$KEYCHAIN"
  security set-keychain-settings -lut 21600 "$KEYCHAIN"
  security unlock-keychain -p "$KC_PASS" "$KEYCHAIN"
  security import "$P12" -k "$KEYCHAIN" -P "${MAC_CERT_PASSWORD:-}" -f pkcs12 \
      -T /usr/bin/codesign -T /usr/bin/security -T /usr/bin/productbuild >/dev/null \
    || { echo "could not import the .p12 (wrong MAC_CERT_PASSWORD, or not a .p12 export with its private key)"; exit 1; }
  security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$KC_PASS" "$KEYCHAIN" >/dev/null
  # keychain first in the search list, keep the existing ones
  # shellcheck disable=SC2046
  security list-keychains -d user -s "$KEYCHAIN" $(security list-keychains -d user | tr -d '"')

  if [ "${TRUST_SELF_SIGNED:-0}" = "1" ]; then
    security find-certificate -a -p "$KEYCHAIN" > "$WORK/cert.pem"
    sudo security add-trusted-cert -d -r trustRoot -p codeSign -k /Library/Keychains/System.keychain "$WORK/cert.pem"
    echo "self-signed test certificate trusted for code signing (dry run)"
  fi

  echo "code signing identities in the build keychain:"
  security find-identity -v -p codesigning "$KEYCHAIN" | sed 's/^/  /'
  LINE="$(security find-identity -v -p codesigning "$KEYCHAIN" | grep 'Developer ID Application:' | head -n 1 || true)"
  [ -n "$LINE" ] || { echo "no valid 'Developer ID Application' identity in the .p12 (a 'Developer ID Installer' or 'Apple Development' certificate does not work here)"; exit 1; }
  if [ -n "${EXPECT_TEAM_ID:-}" ] && ! printf '%s' "$LINE" | grep -q "(${EXPECT_TEAM_ID})\""; then
    echo "the certificate's team is not APPLE_TEAM_ID (${EXPECT_TEAM_ID}): $LINE"
    exit 1
  fi
  HASH="$(printf '%s' "$LINE" | awk '{print $2}')"
  echo "using: $LINE"
  if [ -n "${GITHUB_ENV:-}" ]; then
    echo "MAC_SIGN_IDENTITY=$HASH" >> "$GITHUB_ENV"
  fi
  ;;
cleanup)
  security delete-keychain "$KEYCHAIN" >/dev/null 2>&1 && echo "build keychain deleted" || true
  ;;
*)
  echo "usage: $0 import|cleanup"
  exit 2
  ;;
esac
