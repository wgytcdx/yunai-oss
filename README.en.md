# Yunai (芋艿)

[![Version](https://img.shields.io/badge/version-v1.7.1-10b981)](./CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)
[![Manifest](https://img.shields.io/badge/Chrome%20%2F%20Edge-Manifest%20V3%20(%3E%3D135)-2563eb)](./public/manifest.json)
[![OCR](https://img.shields.io/badge/OCR-100%25%20Local%20Tesseract%20WASM-8b5cf6)](./THIRD_PARTY_NOTICES.md)
[![Telemetry](https://img.shields.io/badge/telemetry-0%20tracking%20%2F%20local--first-f59e0b)](./SECURITY.md)
[![Tests](https://img.shields.io/badge/tests-Vitest%20%2B%20CI-10b981)](./.github/workflows/chrome-extension.yml)
[![LINUX DO](https://img.shields.io/badge/Community-LINUX%20DO-ffb000)](https://linux.do)

[简体中文](./README.md) | **English**

A **local-first, zero-telemetry Chrome / Edge Manifest V3 intelligent web assistant and page workbench** for deep reading, cross-page form transfer, 100% offline WASM screenshot OCR, 33+ `@Skill` browser automations, and pluggable multi-model / DSH Agent collaboration.

[Live Product Showcase](docs/product-showcase.md) · [Key Features](#-key-features) · [System Architecture](#-system-architecture) · [Quick Start](#-quick-start) · [Security & Privacy](#-security--privacy) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

---

## 🖼️ Live Product Showcase ([Full 6-Scene `@2x` Visual Tour →](docs/product-showcase.md))

| Native Browser SidePanel (Multi-Tab Context + DSH Stream) | 5-in-1 Web Page Workbench (Form Transfer / Rewrite / Incident) |
| :---: | :---: |
| ![SidePanel Live Capture](docs/images/showcase/01-sidepanel-chat.webp) | ![Workbench Live Capture](docs/images/showcase/03-workbench-tools.webp) |
| **33 Built-in `@Skill` Library & 3-File Studio (Codex Dark)** | **3 Theme Palettes × Pluggable AI Services (Claude Light)** |
| ![Skill Studio](docs/images/showcase/04-skill-studio.webp) | ![AI Services & Themes](docs/images/showcase/05-ai-services-themes.webp) |

---

## ✨ Key Features

- **Unified Multi-Surface Assistant**: Seamlessly switch across **6 selection actions** (Explain, Summarize, Translate, Expand, Condense, Custom), an isolated **`closed` Shadow DOM in-page overlay**, a **380px toolbar launcher**, and the **native browser `sidePanel`**, with lossless draft and file-context handoff.
- **Explicit Multi-Source Context & 100% Offline OCR**: Cherry-pick readable text across multiple open tabs, attach local `PDF / DOCX / TXT / MD` files with live character & token estimates, and crop visible regions for **local WASM Tesseract OCR (`chi_sim` + `eng`)**—raw screenshots never leave your machine.
- **5-in-1 In-Page Productivity Workbench**:
  1. **Cross-Page Field Transfer (`transfer`)**: Pick source fields, bind target inputs/selects/checkboxes, preview diffs, fill up to 20 fields safely without auto-submitting, and undo atomically.
  2. **Inline Input Rewriter (`inline`)**: Rewrite form inputs or selected spans with per-hunk diff acceptance and one-click revert.
  3. **Incident Recorder (`incident`)**: Record reproduction clicks, console errors, and failed request summaries, then export redacted offline HTML/Markdown bug reports.
  4. **Page State Monitor (`monitor`)**: Watch DOM regions in live tabs or background replay tabs and receive change diffs.
  5. **Contextual Site Help (`help`)**: Attach importable/exportable help tooltips next to complex web controls.
- **33 Built-in `@Skill` Browser Automations & Online IDE**: Type `@` in chat to run outline extraction, table export, link checks, date normalization, or Pomodoro reminders; clone and customize `skill.json`, `SKILL.md`, and `browser.js` directly in Settings.
- **3 Pluggable AI Modes × 3 WCAG-AA Theme Systems**: Connect directly to **OpenAI-compatible / Anthropic Claude / Google Gemini** APIs out of the box, optionally pair with **DSH Agent** via the bundled zero-dependency SSE gateway (`integrations/dsh-yunai-gateway`), or point to a **Custom HTTP Stream**. Switch instantly between `Antigravity`, `Codex`, and `Claude` themes in `Light / Dark / System` modes.

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    subgraph UI["5 Extension Surfaces (Antigravity / Codex / Claude Themes)"]
        Content["In-Page Toolbar & Overlay (closed Shadow DOM)"]
        Side["Native SidePanel (Multi-Tab & Vision Context)"]
        Popup["Toolbar Launcher (Ask + Local/Bookmark/History Search)"]
        Bench["5-in-1 Page Workbench (Transfer · Inline · Monitor · Incident · Help)"]
        Opts["Settings & Diagnostics (@Skill IDE · Redacted Backup)"]
    end

    subgraph Kernel["MV3 Local-First Kernel (Zero Telemetry)"]
        BG["Background Service Worker (Stream Router & Sender Guards)"]
        Vault[("IndexedDB secretStore (Isolated Credential Vault)")]
        OCR["Offscreen WASM Tesseract OCR"]
        Skills["33+ Built-in & User @Skill Engine"]
    end

    subgraph AI["Pluggable AI Channels"]
        Direct["Direct Model APIs (OpenAI / Anthropic / Gemini)"]
        DSH["DSH Agent SSE Gateway (dsh-yunai-gateway 0.3.3)"]
        Custom["Custom HTTP Stream / Optional Desktop Bridge"]
    end

    Content <--> BG
    Side <--> BG
    Popup <--> BG
    Bench <--> BG
    Opts <--> BG
    BG <--> Vault
    BG <--> OCR
    BG <--> Skills
    BG --> Direct
    BG <-->|"SSE Stream + Approved yunai_read_page"| DSH
    BG --> Custom
```

---

## 🚀 Quick Start

### Required vs. Optional Pluggable Modules

| Category | Component | Required? | Notes |
| :--- | :--- | :---: | :--- |
| **Required** | **Chrome / Edge `>= 135`** | **Yes** | Manifest V3, `sidePanel`, and `offscreen` support |
| **Required** | **Any Model API Key (or Demo Mode)** | **Yes** | Defaults to Direct Model API (`OpenAI / Anthropic / Gemini`); enable **Offline Demo Mode** to explore all UI flows with zero network calls |
| **Optional** | **`dsh-yunai-gateway` (`0.3.3`)** | Optional | Bundled in [`integrations/dsh-yunai-gateway`](integrations/dsh-yunai-gateway/README.md) for local/intranet DSH Agent streaming & user-approved `yunai_read_page` |
| **Optional** | **Custom HTTP Stream / `yunai-win`** | Optional | Self-hosted POST streaming endpoint or Windows Native Messaging companion |

### Option A: Load Pre-Built Release ZIP (No Node.js Needed)

1. Download `yunai-v1.7.1-chrome-mv3.zip` from **Releases** and extract it to a permanent local folder.
2. Open `chrome://extensions` (or `edge://extensions`), enable **Developer mode**, click **Load unpacked**, and select the extracted folder.
3. Go to **Settings → AI Service**, enter your OpenAI-compatible, Anthropic, or Gemini API key, and start selecting text or press `Ctrl/Cmd + K` on any webpage.

### Option B: Build from Source

```bash
git clone https://github.com/wgytcdx/yunai-oss.git
cd yunai-oss
npm ci
npm run check
```

Then load the generated `dist/` directory as an unpacked extension in `chrome://extensions`.

---

## 🔒 Security & Privacy

- **Zero Telemetry by Design**: No third-party analytics SDKs, no event tracking, and no background data collection. Bookmarks and browsing history are searched strictly locally inside the popup and never sent to AI models.
- **Credential Isolation (`secretStore`)**: API keys and DSH tokens are stored in an extension-origin IndexedDB vault stripped from `chrome.storage.local`, inaccessible to content scripts and host pages.
- **DOM & Form Safety**: `password` and `one-time-code` inputs are never read; inline rewrite and form transfer never auto-submit forms. See [`SECURITY.md`](./SECURITY.md) for full details and private vulnerability reporting.

---

## 🤝 Community & License

- Special thanks to the **[LINUX DO](https://linux.do)** community for inspiring practical, local-first AI tooling workflows.
- Released under the [MIT License](./LICENSE). Third-party dependencies and bundled Apache-2.0 Tesseract OCR assets are documented in [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md).
