#!/bin/bash
# Build keychain for the Mac App Store build (docs/mac-app-store.md).
#   keychain.sh import    imports MAS_CERTS_P12_BASE64 (or MAS_CERTS_P12_FILE), password MAS_CERTS_PASSWORD:
#                         ONE .p12 holding both identities, "Apple Distribution" (or "3rd Party Mac
#                         Developer Application") and "3rd Party Mac Developer Installer" (Apple's
#                         "Mac Installer Distribution" certificate shows under that name).
#                         EXPECT_TEAM_ID: both must end in "(<team id>)". TRUST_SELF_SIGNED=1: dry run.
#   keychain.sh cleanup   deletes the keychain.
# Never prints the certificate, its password or the key.
set -euo pipefail
KEYCHAIN="${RUNNER_TEMP:-/tmp}/sschat-mas.keychain-db"
case "${1:-}" in
import)
  WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
  P12="$WORK/certs.p12"
  if [ -n "${MAS_CERTS_P12_FILE:-}" ]; then cp "$MAS_CERTS_P12_FILE" "$P12"
  else
    [ -n "${MAS_CERTS_P12_BASE64:-}" ] || { echo "MAS_CERTS_P12_BASE64 is empty"; exit 1; }
    printf '%s' "$MAS_CERTS_P12_BASE64" | tr -d ' \r\n' | base64 --decode > "$P12" || { echo "MAS_CERTS_P12_BASE64 is not valid base64"; exit 1; }
  fi
  KC_PASS="$(uuidgen)"
  security delete-keychain "$KEYCHAIN" >/dev/null 2>&1 || true
  security create-keychain -p "$KC_PASS" "$KEYCHAIN"
  security set-keychain-settings -lut 21600 "$KEYCHAIN"
  security unlock-keychain -p "$KC_PASS" "$KEYCHAIN"
  security import "$P12" -k "$KEYCHAIN" -P "${MAS_CERTS_PASSWORD:-}" -f pkcs12 \
      -T /usr/bin/codesign -T /usr/bin/security -T /usr/bin/productbuild -T /usr/bin/pkgbuild >/dev/null \
    || { echo "could not import the .p12 (wrong MAS_CERTS_PASSWORD, or exported without the private keys)"; exit 1; }
  if [ -n "${MAS_CERTS_P12_EXTRA_FILE:-}" ]; then
    security import "$MAS_CERTS_P12_EXTRA_FILE" -k "$KEYCHAIN" -P "${MAS_CERTS_PASSWORD:-}" -f pkcs12 \
      -T /usr/bin/codesign -T /usr/bin/security -T /usr/bin/productbuild -T /usr/bin/pkgbuild >/dev/null
  fi
  security set-key-partition-list -S apple-tool:,apple:,codesign:,productbuild: -s -k "$KC_PASS" "$KEYCHAIN" >/dev/null
  # shellcheck disable=SC2046
  security list-keychains -d user -s "$KEYCHAIN" $(security list-keychains -d user | tr -d '"')
  if [ "${TRUST_SELF_SIGNED:-0}" = "1" ]; then
    security find-certificate -a -p "$KEYCHAIN" > "$WORK/all.pem"
    # one PEM per file for add-trusted-cert
    awk -v d="$WORK" '/BEGIN CERT/{n++} {print > (d "/c" n ".pem")}' "$WORK/all.pem"
    for c in "$WORK"/c*.pem; do
      sudo security add-trusted-cert -d -r trustRoot -p codeSign -p basic -p pkgSign -k /Library/Keychains/System.keychain "$c"
    done
    echo "self-signed test certificates trusted (dry run)"
  fi
  echo "identities in the build keychain:"
  security find-identity -v "$KEYCHAIN" | sed 's/^/  /'
  APPID="$(security find-identity -v "$KEYCHAIN" | grep -E '"(Apple Distribution|3rd Party Mac Developer Application):' | head -n 1 || true)"
  INST="$(security find-identity -v "$KEYCHAIN" | grep -E '"3rd Party Mac Developer Installer:' | head -n 1 || true)"
  [ -n "$APPID" ] || { echo "no 'Apple Distribution' / '3rd Party Mac Developer Application' identity in the .p12"; exit 1; }
  [ -n "$INST" ] || { echo "no 'Mac Installer Distribution' (3rd Party Mac Developer Installer) identity in the .p12"; exit 1; }
  if [ -n "${EXPECT_TEAM_ID:-}" ]; then
    for L in "$APPID" "$INST"; do
      printf '%s' "$L" | grep -q "(${EXPECT_TEAM_ID})\"" || { echo "certificate team is not APPLE_TEAM_ID: $L"; exit 1; }
    done
  fi
  echo "app identity:       $(printf '%s' "$APPID" | cut -d'"' -f2)"
  echo "installer identity: $(printf '%s' "$INST" | cut -d'"' -f2)"
  ;;
cleanup)
  security delete-keychain "$KEYCHAIN" >/dev/null 2>&1 && echo "build keychain deleted" || true
  ;;
*) echo "usage: $0 import|cleanup"; exit 2 ;;
esac
