#!/bin/bash
# Xcode'un attığı imzanın takım adındaki Ö yüzünden bozulduğunu ölçer (developer.apple.com/forums/thread/843700).
# Öyleyse 0 ile biter; imza sağlamsa ya da neden başkaysa yüklemeyi durdurur. Apple takım adını düzeltince silinir.
#   tools/ios_olc.sh <App.xcarchive>
set -euo pipefail
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
(umask 077; printf '%s\n' "$ASC_KEY" > "$dir/anahtar.p8")

# İmzasız arşiv yetkileri taşımaz; Xcode onları bu geçici imzadan okur
cp -R "$1" "$dir/App.xcarchive"
codesign --force --sign - --entitlements ios/App/App/App.entitlements "$dir/App.xcarchive/Products/Applications/App.app"

plutil -create xml1 "$dir/ayar.plist"
plutil -insert method -string app-store-connect "$dir/ayar.plist"
plutil -insert destination -string export "$dir/ayar.plist"
plutil -insert signingStyle -string automatic "$dir/ayar.plist"
plutil -insert teamID -string "$APPLE_TEAM_ID" "$dir/ayar.plist"
xcodebuild -exportArchive -archivePath "$dir/App.xcarchive" -exportPath "$dir/cikti" \
  -exportOptionsPlist "$dir/ayar.plist" -allowProvisioningUpdates \
  -authenticationKeyPath "$dir/anahtar.p8" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID"

unzip -q "$dir"/cikti/*.ipa -d "$dir/ipa"
app="$dir/ipa/Payload/App.app"
kontrol=$(codesign --verify --strict --verbose=2 "$app" 2>&1 || true)
echo "$kontrol" | sed "s|$app|App.app|g"

# Koşuldaki ad düz yazı ya da onaltılık olabilir. Ayrık Ö: O + cc 88, birleşik Ö: c3 96
kosul=$(codesign -d -r- "$app" 2>/dev/null)
bayt=$(printf '%s' "$kosul" | od -An -v -tx1 | tr -d ' \n')
var() { [[ "$bayt" == *"$1"* ]] || grep -qi "$1" <<< "$kosul"; }
if var 4fcc88; then ayrik=evet; else ayrik=hayir; fi
if var c396; then birlesik=evet; else birlesik=hayir; fi
echo "Koşulda ayrık Ö: $ayrik, birleşik Ö: $birlesik"

[[ "$kontrol" == *"does not satisfy its designated Requirement"* && $ayrik == evet ]] || { echo "Neden Ö değil, yükleme durduruldu"; exit 1; }
echo "Neden Ö: imza kendi sertifikamızla atılacak"
