#!/usr/bin/env bash
# sign-bundle.sh <app.aab> <keystore> (011 A-2): replaces the debug signature with the upload key's.
# The passwords and alias come from the environment, so they never appear in a command line:
# UPLOAD_STORE_PASSWORD, UPLOAD_KEY_PASSWORD, UPLOAD_KEY_ALIAS.
set -euo pipefail
aab=$1
keystore=$2
: "${UPLOAD_STORE_PASSWORD:?is not set}" "${UPLOAD_KEY_PASSWORD:?is not set}" "${UPLOAD_KEY_ALIAS:?is not set}"

# Only the archive's own signature files; base/root/META-INF belongs to the app.
zip -q -d "$aab" 'META-INF/*.SF' 'META-INF/*.RSA' 'META-INF/*.DSA' 'META-INF/*.EC' 'META-INF/MANIFEST.MF' || [ $? -eq 12 ]
jarsigner -keystore "$keystore" -storepass:env UPLOAD_STORE_PASSWORD -keypass:env UPLOAD_KEY_PASSWORD \
  -sigalg SHA256withRSA -digestalg SHA-256 "$aab" "$UPLOAD_KEY_ALIAS" > /dev/null

jarsigner -verify "$aab" | grep -q 'jar verified' || { echo "::error::the signed bundle does not verify"; exit 1; }
certificate=$(keytool -printcert -jarfile "$aab")
if [ "$(grep -c '^Signer #' <<< "$certificate")" -ne 1 ]; then echo "::error::expected exactly one signer"; exit 1; fi
if grep -q 'CN=Android Debug' <<< "$certificate"; then echo "::error::the bundle is signed with the debug key"; exit 1; fi
echo "Signed. Upload certificate:"
grep 'SHA256:' <<< "$certificate"
