# Productivity Tracker (PWA) v3

Offline-first. All data is stored on the device (IndexedDB). No accounts, no servers, no tracking.

## Files
index.html, style.css, core.js (scoring + stats), app.js (UI), sw.js (offline cache), manifest.webmanifest, icons.
Total code is about 40 KB.

## Try it on a computer
Browsers only allow offline apps from http(s) or localhost, not by double-clicking index.html.
In this folder run:  python3 -m http.server 8000   then open http://localhost:8000

## Put it on your phone
Host this folder anywhere static (GitHub Pages, Netlify, Cloudflare Pages, your own server).
Only these app files are hosted. Your entries never leave your phone.
In Firefox for Android: open the site, menu (three dots) -> Install (or "Add to Home screen").
Keep using the same browser afterwards: the data lives in that browser's storage for that site address.

## Updating the app later
Edit the files, then change VERSION in sw.js (for example pt-v3 -> pt-v4) so devices fetch the new files.

## Backups
Settings -> "Back up" downloads a JSON file. "Restore / merge" imports one; for each day the newest edit wins.
The file format already carries per-day edit timestamps and deletion markers so sync can be added later.
