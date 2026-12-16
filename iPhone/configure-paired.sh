#!/bin/bash
# Configure one paired iPhone using the profile and entitlements of a previously
# signed local build. Nothing from this folder goes to the release service.
set -euo pipefail
umask 077
app=${1:?Pass a development-signed Dayline.app and paired iPhone identifier}
device=${2:?Missing device}
[[ "$device" =~ ^[a-fA-F0-9-]+$ ]]
codesign --verify --strict --deep "$app"
test "$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")" = local.dayline.personalhub
home="$HOME/Library/Application Support/DaylinePhone"
mkdir -p "$home" "$HOME/Library/LaunchAgents"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
codesign -d --extract-certificates="$tmp/cert" "$app" 2>/dev/null
identity=$(shasum -a 1 "$tmp/cert0" | awk '{print toupper($1)}')
security find-identity -v -p codesigning | grep "$identity" | grep -q 'Apple Development'
codesign -d --entitlements :- "$app" 2>/dev/null > "$tmp/entitlements.plist"
test "$(plutil -extract get-task-allow raw "$tmp/entitlements.plist")" = true
cp "$tmp/entitlements.plist" "$home/"
cp "$app/embedded.mobileprovision" "$home/profile"
cp "$(dirname "$0")/update-paired.sh" "$home/"
echo "$identity" > "$home/identity"
echo "$device" > "$home/device"
label=local.dayline.phone-update
plist="$HOME/Library/LaunchAgents/$label.plist"
plutil -create xml1 "$tmp/job.plist"
plutil -insert Label -string "$label" "$tmp/job.plist"
plutil -insert ProgramArguments -json '["/bin/bash"]' "$tmp/job.plist"
plutil -insert ProgramArguments.1 -string "$home/update-paired.sh" "$tmp/job.plist"
plutil -insert StartInterval -integer 300 "$tmp/job.plist"
plutil -insert RunAtLoad -bool YES "$tmp/job.plist"
plutil -insert StandardOutPath -string "$home/update.log" "$tmp/job.plist"
plutil -insert StandardErrorPath -string "$home/error.log" "$tmp/job.plist"
launchctl bootout "gui/$UID/$label" 2>/dev/null || true
cp "$tmp/job.plist" "$plist"
launchctl bootstrap "gui/$UID" "$plist"
