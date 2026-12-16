#!/bin/bash
set -eu
mkdir -p build/native
for src in desktop/Overlay.swift Calendar.swift; do
  name=$(basename "$src" .swift)
  for arch in arm64 x86_64; do
    swiftc -O -target "${arch}-apple-macosx14.0" "$src" -o "build/$name-$arch"
  done
  lipo -create "build/$name-arm64" "build/$name-x86_64" -output "build/native/$name"
done
