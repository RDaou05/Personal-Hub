#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
folder=$(mktemp -d)
trap 'rm -f "$folder/sync.json" "$folder/export.json" "$folder/checks"; rmdir "$folder"' EXIT
node Tests/fixture.mjs > "$folder/export.json"
node Tests/sync-fixture.mjs > "$folder/sync.json"
swiftc Dayline/Request.swift Dayline/Models.swift Dayline/Routines.swift Dayline/SyncRecords.swift Dayline/CloudTransport.swift Tests/main.swift -o "$folder/checks"
TZ=America/New_York "$folder/checks" "$folder/export.json" "$folder/sync.json"
