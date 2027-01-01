#!/usr/bin/env bash
# Copies the web build into the APK asset root. Run before build.sh.
cd "$(dirname "$0")/.." || exit 1
rm -rf android/assets
mkdir -p android/assets
cp index.html android/assets/
cp -r css js assets android/assets/
rm -rf android/assets/assets/raw
du -sh android/assets
