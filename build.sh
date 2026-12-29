#!/bin/sh
# בנייה ל-Cloudflare Pages: מעתיק רק את קבצי האפליקציה לתיקייה dist (בלי בדיקות, כלים ותיעוד).
# הגדרות ב-Cloudflare:  Build command: sh build.sh   |   Build output directory: dist
set -e
rm -rf dist
mkdir -p dist
cp index.html demo.html photo.html manifest.webmanifest sw.js dist/
cp -r css js icons images dist/
echo "built dist/"
