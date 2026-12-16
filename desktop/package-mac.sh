#!/bin/bash
set -euo pipefail
arch=${1:-arm64}
case "$arch" in
  arm64) folder=mac-arm64 ;;
  x64) folder=mac ;;
  *) exit 2 ;;
esac
app="dist/$folder/Dayline.app"
version=$(node -p "require('./package.json').version")
CSC_IDENTITY_AUTO_DISCOVERY=false npm run pack -- --mac "--$arch"
codesign --force --deep --sign - "$app"
codesign --verify --deep --strict "$app"
if [ "$arch" = arm64 ]; then
  "$app/Contents/MacOS/Dayline" --dayline-smoke
fi
ditto -c -k --keepParent "$app" "dist/Dayline-$version-$arch.zip"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
ditto "$app" "$stage/Dayline.app"
ln -s /Applications "$stage/Applications"
hdiutil create -quiet -volname Dayline -srcfolder "$stage" -format UDZO "dist/Dayline-$version-$arch.dmg"
hdiutil verify -quiet "dist/Dayline-$version-$arch.dmg"
