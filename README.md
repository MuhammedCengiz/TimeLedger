<div align="center">

<img src="icons/icon.svg" alt="TimeLedger Logo" width="88" height="88" />

# TimeLedger

**An open-source, ultra-lightweight Firefox extension that tracks how much time you spend on each website built with zero external dependencies.**

[![Firefox Add-on](https://img.shields.io/badge/Firefox-Add--on-FF7139?style=for-the-badge&logo=firefox-browser&logoColor=white)](https://addons.mozilla.org/firefox/addon/timeledger/)
[![License: MIT](https://img.shields.io/badge/License-MIT-F59E0B?style=for-the-badge)](LICENSE)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-3B82F6?style=for-the-badge)](manifest.json)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-10B981?style=for-the-badge)](#features)
[![Privacy](https://img.shields.io/badge/Telemetry-None-111827?style=for-the-badge)](#privacy--permissions)

[Install on Firefox](#-installation) • [Features](#-features) • [Privacy](#-privacy--permissions) • [Contributing](#-contributing)

</div>

---

## ✨ Features

- **Event-Driven Engine**: Purely event-driven tracking with no background polling, keeping CPU and RAM overhead practically zero.
- **Views & Timeframes**: Switch between **Pie**, **Table**, and **Bars** SVG views across **24H**, **1W**, **1M**, and **1Y**.
- **Retro UI & Themes**: Clean, distraction-free retro interface with built-in **Light** and **Dark** themes.
- **Smart Tracking**: Tracks subdomains independently (e.g., `docs.github.com` vs `github.com`) while automatically ignoring private windows and internal/local pages (`about:`, `localhost`, `file://`, etc.).
- **One-Click Export**: Export your tracked data anytime as **CSV** or **JSON**.
- **Zero Dependencies**: Written in pure vanilla JavaScript, CSS, and SVG with no frameworks, bundlers, or third-party scripts.

---

## 📦 Installation

### Firefox Add-ons (Recommended)

TimeLedger is officially published on **Mozilla Add-ons (AMO)** and ready to install in one click:

👉 **[Install TimeLedger for Firefox](https://addons.mozilla.org/firefox/addon/timeledger/)**  (Requires **Firefox 115.0** or later.)

### Install from Source (Local / Dev)

1. Clone this repository:
   ```bash
   git clone https://github.com/MuhammedCengiz/TimeLedger.git
   ```
2. Open `about:debugging#/runtime/this-firefox` in Firefox.
3. Click **Load Temporary Add-on...** and select `manifest.json` from the project root.

---

## 🔒 Privacy & Permissions

**100% local. Zero telemetry. Nothing ever leaves your browser.**

TimeLedger declares `data_collection_permissions: ["none"]` in its manifest, makes zero network requests, and stores all usage history exclusively in local browser storage.

| Permission | Purpose |
| :--- | :--- |
| `tabs` | Detects active tab switches and reads the current tab's hostname to attribute time accurately. |
| `storage` | Persists your time logs and theme preferences locally on your device. |
| `alarms` | Handles periodic local data rollups without keeping a polling loop alive. |

---

## 🤝 Contributing

TimeLedger is **open-source** and contributions are warmly welcomed!
