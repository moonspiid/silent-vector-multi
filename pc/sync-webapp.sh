#!/usr/bin/env bash
# Copies the web build next to main.js. Run before packaging.
cd "$(dirname "$0")/.." || exit 1
rm -rf pc/webapp
mkdir -p pc/webapp
cp index.html pc/webapp/
cp -r css js assets pc/webapp/
du -sh pc/webapp
