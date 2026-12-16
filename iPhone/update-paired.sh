#!/bin/bash
# Run from the private per-user folder prepared by configure-paired.sh.
set -euo pipefail
umask 077
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
export GH_PROMPT_DISABLED=1 GH_NO_UPDATE_NOTIFIER=1
repo=RDaou05/Personal-Hub
home="$HOME/Library/Application Support/DaylinePhone"
cd "$home"
device=$(cat device)
identity=$(cat identity)
[[ "$device" =~ ^[a-fA-F0-9-]+$ && "$identity" =~ ^[a-fA-F0-9]{40}$ ]]
read -r tag sha < <(gh api "repos/$repo/releases/latest" --jq '[.tag_name,.target_commitish]|@tsv')
[[ "$tag" =~ ^v1\.0\.([1-9][0-9]{0,8})$ ]] || exit 1
number=${BASH_REMATCH[1]}
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || exit 1
if [[ -s installed ]] && (( $(cat installed) >= number )); then exit 0; fi
name="Dayline-1.0.$number-iphone.zip"
archive="$home/$name"
if [[ ! -f "$archive" ]]; then
  if ! gh release view "$tag" --repo "$repo" --json assets --jq '.assets[].name' | grep -Fxq "$name"; then exit 0; fi
  gh release download "$tag" --repo "$repo" --pattern "$name" -O "$archive.part" --clobber
  mv "$archive.part" "$archive"
fi
if ! gh attestation verify "$archive" --repo "$repo" --signer-workflow "$repo/.github/workflows/release.yml" --source-ref refs/heads/main --source-digest "$sha" --deny-self-hosted-runners; then
  rm -f "$archive"
  exit 1
fi
xcrun devicectl device info lockState --device "$device" --timeout 12 >/dev/null
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
ditto -x -k "$archive" "$tmp"
app="$tmp/Dayline.app"
[[ -z "$(find "$tmp" -type l -print -quit)" ]]
test "$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")" = local.dayline.personalhub
test "$(plutil -extract CFBundleExecutable raw "$app/Info.plist")" = Dayline
test "$(plutil -extract CFBundleVersion raw "$app/Info.plist")" = "$((1000+number))"
test ! -e "$app/embedded.mobileprovision"
cp profile "$app/embedded.mobileprovision"
codesign --force --sign "$identity" --entitlements entitlements.plist --generate-entitlement-der "$app"
codesign --verify --strict --deep "$app"
xcrun devicectl device install app --device "$device" "$app" --timeout 100
printf '%s\n' "$number" > installed.tmp
mv installed.tmp installed
rm -f "$archive"
echo "Installed $tag on paired iPhone"
