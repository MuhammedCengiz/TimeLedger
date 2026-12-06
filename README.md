# TimeTracker

An ultra-lightweight Firefox extension that tracks how much time you spend on each website, wrapped in a clean retro computer UI with Light and Dark themes.

## Features

- **Zero-polling, event-driven tracking:** Uses Manifest V3 event pages and timestamp deltas on tab/window events — virtually 0% CPU usage while browsing.
- **No idle timeout:** Keeps counting as long as the Firefox window is active.
- **Privacy-first defaults:** Excludes Private/Incognito windows as well as `about:*`, `moz-extension:*`, `file://*`, and other non-HTTP(S) pages.
- **Subdomain-level tracking:** Tracks subdomains separately (e.g. `mail.google.com` vs `docs.google.com`, stripping only leading `www.`).
- **Four quick time ranges:** `24H` (rolling 24 hours), `1W` (7 days), `1M` (30 days), and `1Y` (365 days).
- **Three zero-dependency views:** Interactive SVG **Pie** chart, searchable/sortable **Table**, and activity timeline **Bars**.
- **Retro computer UI:** Classic beveled window chrome modernized for readability, with automatic system preference and manual **Light / Dark** toggle.
- **One-click Export:** Choose **CSV** or **JSON** for either the selected time range or your entire recorded history.

## Load Locally in Firefox

No build step or packages are required:

1. Open Firefox and go to `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on...**.
3. Select `manifest.json` from this folder.
4. Click the **TimeTracker** icon in the toolbar to open the popup.

## Project Structure

```text
manifest.json           Firefox Manifest V3 configuration
icons/icon.svg          Retro pixel-crisp vector icon
src/core.js             Domain parser, bucket splitter, range aggregator, CSV/JSON exporter
src/background.js       Event-driven session tracker (storage.session + storage.local)
src/popup/popup.html    Popup layout and Export modal
src/popup/popup.css     Retro computer theme (Light & Dark CSS variables)
src/popup/charts.js     Pure SVG Pie, Activity Bars, and Table renderers
src/popup/popup.js      Popup controller, theme toggle, and export trigger
tests/core.test.js      Unit tests for core logic
tests/test-runner.html  Browser-based test runner (open directly in Firefox)
```
