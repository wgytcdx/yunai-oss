# Yunai · 芋艿

[![Version](https://img.shields.io/badge/version-v1.7.3-10b981)](./CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)
[![Manifest](https://img.shields.io/badge/Chrome%20%2F%20Edge-Manifest%20V3%20(%3E%3D135)-2563eb)](./public/manifest.json)
[![OCR](https://img.shields.io/badge/OCR-100%25%20Local%20Tesseract%20WASM-8b5cf6)](./THIRD_PARTY_NOTICES.md)
[![Gateway](https://img.shields.io/badge/DSH%20Gateway-0%20npm%20packages-0ea5e9)](./integrations/dsh-yunai-gateway)
[![Telemetry](https://img.shields.io/badge/telemetry-0%20tracking%20%2F%20local--first-f59e0b)](./SECURITY.md)
[![Tests](https://img.shields.io/badge/tests-Vitest%20%2B%20CI-10b981)](./.github/workflows/chrome-extension.yml)
[![LINUX DO](https://img.shields.io/badge/Community-LINUX%20DO-ffb000)](https://linux.do)

[简体中文](./README.md) | **English**

A **local-first, zero-telemetry Chrome / Edge Manifest V3 intelligent web assistant and 5-in-1 page workbench** for multi-tab deep reading, cross-system form transfer, 100% offline WASM screenshot OCR, 33+ `@Skill` browser automations, and pluggable multi-model / local DSH Agent collaboration.

[Live Showcase](docs/product-showcase.md) · [Recommended 5-Piece Stack](#-recommended-5-piece-stack) · [Key Features](#-key-features) · [Typical Use Cases](#-typical-use-cases) · [System Architecture](#-system-architecture) · [Quick Start](#-quick-start-human--agent-friendly) · [Directory & Docs](#-directory-layout--documentation-index) · [Community & Acknowledgements](#-community--acknowledgements) · [Changelog](#changelog)

---

## 📖 Overview

During intensive technical research, frontend/production debugging, and cross-system form entry in the browser, generic chat tabs and conventional web extensions routinely hit four bottlenecks: **fragmented copy-pasting across multiple tabs and local PDFs, privacy exposure from cloud OCR uploads and hidden analytics SDKs, chat-only interfaces that cannot fill forms or capture bug reproduction reports in place, and hard lock-in between cloud LLM APIs and local coding agents**.

**Yunai (芋艿)** converges reading, vision, page automation, and agent collaboration into a single auditable browser workflow powered by a **local-first Manifest V3 service worker and isolated IndexedDB credential vault (`secretStore`)** — combining `closed` Shadow DOM in-page overlays, the native browser `sidePanel`, 100% on-device WASM Tesseract OCR (`chi_sim` + `eng`), a **5-in-1 in-page productivity workbench**, **33 built-in `@Skill` browser scripts**, and the zero-npm-dependency **`dsh-yunai-gateway` SSE bridge**.

---

## 🖼️ Live Product Showcase ([View Full 6-Scene `@2x` Showcase →](docs/product-showcase.md))

![Yunai 5-in-1 Web Page Workbench](docs/images/showcase/03-workbench-tools.webp)

| Native Browser SidePanel (Multi-Tab Context + DSH Live Stream) | 380px Toolbar Launcher (Quick Ask + Local/Bookmark/History Search) |
| :---: | :---: |
| ![Native SidePanel](docs/images/showcase/01-sidepanel-chat.webp) | ![Toolbar Launcher](docs/images/showcase/02-popup-launcher.webp) |
| **33 Built-in `@Skill` Library & 3-File IDE (Codex Dark)** | **3 Dual-Mode Theme Palettes × AI Service Hub (Claude Light)** |
| ![Skill Studio](docs/images/showcase/04-skill-studio.webp) | ![AI Services & Themes](docs/images/showcase/05-ai-services-themes.webp) |

> 📸 More high-resolution `@2x` captures (including the **19-Module Engineering Capability Matrix & Zero-Network Local Sandbox**) are documented in [`docs/product-showcase.md`](docs/product-showcase.md).

---

## 🏆 Recommended 5-Piece Stack

Yunai is modular by design and **runs standalone in 30 seconds with just Chrome/Edge + any single Model API key (or zero-network Offline Demo Mode)**. To unlock its full 10x web research, form automation, and codebase-connected debugging workflow, combine these five components:

```mermaid
flowchart TB
    UI["🖥️ 5 Seamless Entry Surfaces<br/>(6 Selection Actions · Overlay · 380px Popup · Native SidePanel · Workbench)"] <-->|"Lossless Draft & File Handoff"| CORE["🛡️ Yunai MV3 Local-First Kernel<br/>(Zero Telemetry · IndexedDB secretStore · Static Diagnostics)"]
    CTX["📚 Explicit Context & Offline Vision<br/>(Multi-Tab Picker · Local PDF/DOCX · On-Device WASM OCR)"] --> CORE
    AUTO["🧰 5-in-1 Page Workbench + 33 @Skills<br/>(Field Transfer · Inline Rewrite · Incident Recorder · Monitor)"] <--> CORE
    CORE <-->|"Direct SSE / Unified Quota Routing"| API["💎 Direct LLM APIs / Quota Gateway<br/>(OpenAI · Anthropic · Gemini · Magpie Pool)"]
    CORE <-->|"Token SSE Stream + Per-Call yunai_read_page"| DSH["🤖 Local DSH Agent Bridge<br/>(dsh-yunai-gateway · Codebase & Browser Loop)"]
```

| Component | Role | Value Added |
| :--- | :--- | :--- |
| **1. 5 Seamless Entry Surfaces**<br/>*(Zero-context-switch access)* | Frictionless browser front-end | Trigger 6 instant actions on text selection, ask quick follow-ups in the `closed` Shadow DOM overlay or `380px` popup, and hand off drafts + attached files losslessly to the **native `sidePanel`** for deep sessions. |
| **2. Explicit Multi-Source Context + Local OCR**<br/>*(Privacy-safe material builder)* | Zero-leak information intake | Cherry-pick readable text across multiple open tabs, parse local `PDF / DOCX / TXT / MD` documents with live token estimates, and run `Ctrl/Cmd + J` region OCR 100% locally in WASM — raw screenshots never leave your machine. |
| **3. 5-in-1 Workbench + 33 `@Skill` Scripts**<br/>*(From chatting to acting)* | In-page productivity engine | Type `@` in chat to extract outlines, export tables to CSV, or audit links; open the Workbench to **map & fill up to 20 cross-page form fields with atomic undo (never auto-submits)**, accept per-hunk input rewrites, or export redacted HTML/MD bug reports. |
| **4. Direct Multi-Model APIs / Quota Gateway**<br/>*(Model freedom)* | Elastic reasoning brain | Maintain independent profiles for OpenAI-compatible, Anthropic Claude, and Google Gemini endpoints — or point to a local **Magpie** / OpenAI-compatible gateway to route routine summaries to fast free pools and hard problems to frontier models. |
| **5. `dsh-yunai-gateway` Bridge (Optional)**<br/>*(Browser ↔ local codebase loop)* | Live agent collaboration | Connect the bundled zero-dependency HTTP/SSE gateway to your local **DSH Agent**: stream live tokens, inspect collapsible tool summaries, and grant per-request `yunai_read_page` approval so your coding agent can inspect a live error page and patch your repo directly. |

---

## ✨ Key Features

### 1. Unified Multi-Surface Assistant & Lossless Handoff
- **Five Coordinated Surfaces**: Selection floating toolbar (Explain, Summarize, Translate, Expand, Condense, Custom), isolated `closed` Shadow DOM in-page panel, `380px` toolbar popup launcher, native browser `sidePanel`, and full-tab page workbench.
- **Cross-Surface Draft Relay & IME Safety**: Queue prompts and local file cards from the toolbar popup directly into the native `sidePanel` (`yunai:queueSidePanelDraft`), automatically falling back on restricted browser pages; unified `Enter` to send / `Shift + Enter` for newline with CJK IME composition guards across all surfaces.
- **Prefix-Frozen Streaming Markdown**: Custom safe Markdown pipeline freezes completed prefix DOM blocks and preserves horizontal scroll positions on code blocks and tables during high-frequency token streaming.

### 2. Explicit Context Control & 100% On-Device OCR
- **No Silent Page Scraping**: Plain questions never silently upload the active webpage; readable DOM text is collected only when you explicitly click "Summarize Page" or select open tabs in the SidePanel, displaying live character counts and token estimates before sending.
- **Local Document Parsing & Tri-Source Lookup**: Extracts text from local `PDF / DOCX / TXT / MD` files and optional user-authorized local folders; the popup's "Find Material" mode searches local index, bookmarks, and browsing history strictly on-device (never injected into prompts unasked).
- **Offline WASM Tesseract OCR**: Press `Ctrl/Cmd + J` to crop any visible viewport area and recognize Simplified Chinese + English locally inside an MV3 Offscreen/Sandbox worker using bundled Apache-2.0 weights.

### 3. 5-in-1 In-Page Productivity Workbench
- **Cross-Page Field Transfer (`transfer`)**: Extract key-value pairs or clicked text from a source tab, bind target inputs/selects/checkboxes, preview value diffs, fill up to `20` fields safely (**never clicks submit buttons**), and revert the entire batch in one click.
- **Inline Input Rewriter (`inline`)**: Rewrite form inputs or selected text by tone with granular per-hunk diff acceptance and instant rollback.
- **Incident Recorder (`incident`)**: Capture reproduction clicks, console errors, and failed network request summaries on demand, redact sensitive query parameters, and export standalone offline `HTML / Markdown` bug reports.
- **Page State Monitor (`monitor`) & Site Help (`help`)**: Schedule DOM region change checks with notifications, and attach importable/exportable contextual tooltip packs onto complex internal web forms.

### 4. 33 Built-in `@Skill` Browser Automations & 3-File IDE
- **Instant `@Skill` Invocation**: Type `@` in chat to autocomplete and run **33 built-in skills** (outline extraction, table-to-CSV/Markdown, code block collector, link checker, date normalizer, lazy-image loader, Pomodoro timer, and more).
- **Built-in 3-File Studio (`skill.json / SKILL.md / browser.js`)**: Clone any built-in skill into a personal copy, edit metadata, prompt templates, and browser scripts with domain allowlists (`allowedMatches`), pre-execution confirmation gates, scheduled intervals, and unsaved-change guards.

### 5. Security Isolation, 3 WCAG-AA Theme Systems & Safe Backups
- **Zero Telemetry & Isolated `secretStore`**: **Zero third-party analytics SDKs and zero background tracking**; API keys and DSH tokens live in an extension-origin IndexedDB vault stripped from `chrome.storage.local` and unreachable by content scripts; `password` and `one-time-code` inputs are never read.
- **3 Signature Themes × Light/Dark/System**: Ships with **`Antigravity`** (Deep-Space Nebula, default), **`Codex`** (Carbon Minimal & Emerald Signal), and **`Claude`** (Warm Parchment & Terracotta) design tokens synchronized live across all surfaces and Shadow DOM widgets, calibrated to WCAG AA (`>= 4.56:1`).
- **Auto-Snapshots & Redacted Migration**: Automatic local configuration snapshots plus one-click redacted JSON export/import ensure seamless upgrades when unpacking new releases into the same directory.

---

## 🎯 Typical Use Cases

| Scenario | End-to-End Workflow |
| :--- | :--- |
| **Cross-System Form & Ticket Transfer** | Collect structured fields from a legacy ticket or email tab in Workbench `transfer` → bind target form controls → preview diffs and fill up to 20 fields safely with one-click atomic undo. |
| **Multi-Tab Technical Synthesis & Local OCR** | Open the native `sidePanel`, select 3–5 documentation tabs, attach a local PDF spec, and press `Ctrl/Cmd + J` to OCR diagrams completely offline before generating a structured comparison. |
| **Reproducible Frontend Bug Reporting** | Start `incident` recording, reproduce the issue to capture clicks, console stack traces, and failed HTTP statuses, review/redact sensitive parameters, and export a single-file HTML/Markdown report. |
| **Live Webpage ↔ Local Codebase Debugging** | Connect SidePanel to `DSH Agent` via `dsh-yunai-gateway` → approve a one-time `yunai_read_page` preview of the broken page → let DSH inspect your local repository and stream back the root-cause fix. |
| **Custom `@Skill` Team Workflows** | Run `@table-export` or `@outline` out of the box, or clone the built-in template in Settings to build domain-scoped `@Skill` helpers for internal dashboards. |

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    subgraph UI["5 Extension Surfaces (Antigravity / Codex / Claude Themes)"]
        Content["Selection Toolbar & In-Page Overlay<br/>(Isolated closed Shadow DOM)"]
        Side["Native Browser SidePanel<br/>(Multi-Tab & Vision Context + DSH Cards)"]
        Popup["380px Toolbar Launcher<br/>(Quick Ask + Local/Bookmark/History Lookup)"]
        Bench["5-in-1 Page Workbench<br/>(Transfer · Inline · Incident · Monitor · Help)"]
        Opts["10-Section Settings & Diagnostics<br/>(@Skill 3-File IDE · Redacted Backup)"]
    end

    subgraph Kernel["MV3 Local-First Kernel (Zero Telemetry)"]
        BG["Background Service Worker<br/>(Stream Multiplexer · Sender Guards · Alarms)"]
        Vault[("IndexedDB secretStore<br/>(Isolated Credential Vault)")]
        OCR["Offscreen / Sandbox<br/>(Local WASM Tesseract OCR)"]
        Skills["@Skill Execution Engine<br/>(33 Built-in + Custom User Scripts)"]
    end

    subgraph AI["Pluggable AI Execution Channels"]
        Direct["Direct Model APIs<br/>OpenAI-Compatible · Anthropic · Gemini"]
        DSH["DSH Agent SSE Gateway<br/>dsh-yunai-gateway 0.3.4 (0 npm deps)"]
        Custom["Custom HTTP Stream<br/>or Optional Desktop Native Bridge"]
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
    BG <-->|"Live SSE Stream + Approved yunai_read_page"| DSH
    BG --> Custom
```

**Core Request & Execution Flow**: `Explicit User Action (Selection / Shortcut / SidePanel Tab Picker / @Skill / Workbench Tool)` → `MV3 Background Sender Verification & Token Budget Assembly` → `Credential Fetch from Isolated secretStore & Live SSE Stream (or Local WASM OCR / Skill Sandbox)` → `Prefix-Frozen Live Rendering (with Per-Call Approval for DSH Read/Questions)` → `User-Confirmed Form Fill or Local Session Persistence`.

---

## 🚀 Quick Start (Human & Agent Friendly)

### 1. Required vs. Optional Pluggable Modules

| Category | Component | Requirement | Notes |
| :--- | :--- | :---: | :--- |
| **Required** | **Chrome / Edge `>= 135`** | **Required** | Native Manifest V3, `sidePanel`, `offscreen`, and `use_dynamic_url` isolation |
| **Required** | **Node.js `>= 20.11` (`22 LTS` rec.)** | **Source build only** | End users loading the pre-built Release ZIP **do not need Node.js installed** |
| **Required** | **Any 1 AI Channel** | **Pick any 1 of 4** | ① **Direct Model API (default: OpenAI-compatible / Claude / Gemini)**; ② **Offline Demo Mode (0 network calls, 0 keys)**; ③ Local `dsh-yunai-gateway`; ④ Custom HTTP Stream |
| **Optional** | **`dsh-yunai-gateway` (`0.3.4`)** | Optional | Bundled in [`integrations/dsh-yunai-gateway`](integrations/dsh-yunai-gateway/README.md) with **0 npm dependencies** for local DSH Agent streaming & `yunai_read_page` |
| **Optional** | **Browser `userScripts` Toggle** | Optional | All 33 built-in `@Skill` scripts work out of the box; only required when running custom `browser.js` user scripts |
| **Optional** | **Local Folder Index / `yunai-win`** | Optional | Grant local directory read access on demand for instant full-text lookup; optional Windows Native Messaging companion |

---

### 2. 3-Step Setup for Humans

#### Option A: Load Pre-Built Release ZIP (Recommended for Users · Zero Build Tools)

1. Download `yunai-v1.7.3-chrome-mv3.zip` from [**GitHub Releases**](https://github.com/wgytcdx/yunai-oss/releases) and extract it to a permanent local folder (extracting future updates over the same folder preserves all settings).
2. Open `chrome://extensions` (or `edge://extensions`), enable **Developer mode**, click **Load unpacked**, and select the extracted folder.
3. Open **Yunai Settings → AI Service**, enter an OpenAI-compatible, Anthropic, or Gemini API key (or toggle **Offline Demo Mode** first), and select text or press `Ctrl/Cmd + K` on any webpage.

#### Option B: Build from Source (Recommended for Developers)

```bash
# 1. Clone the open-source repository and install locked dependencies
git clone https://github.com/wgytcdx/yunai-oss.git && cd yunai-oss
npm ci

# 2. Run type-check, Vitest unit tests, DSH gateway tests, production build & size budget checks
npm run check

# 3. Open chrome://extensions → Enable Developer mode → Load unpacked → Select dist/
```

---

### 3. One-Paste Onboarding Prompt for Your AI Agent

Paste the prompt below directly into **Claude Code / Codex / Cursor / Antigravity**:

```markdown
Please build and help customize my local Yunai browser extension repository (`<replace-with-local-clone-path>`):
1. Read `llms.txt`, `docs/agent-onboarding.md`, and `docs/project-built-in-skills.md` at the repo root to understand the 5 extension surfaces, security boundaries, and 3-file `@Skill` contract;
2. Run `npm ci && npm run check` to verify TypeScript types, Vitest unit tests, `dsh-yunai-gateway` tests, and the `dist/` MV3 production bundle;
3. Report how to load `dist/` in Chrome/Edge, and help me author a custom `@Skill` or start `dsh-yunai-gateway` based on my workflow (never hardcode or print plaintext API keys or tokens).
```

> More copy-paste agent prompts (custom `@Skill` authoring, `dsh-yunai-gateway` pairing, and OSS compliance checks) are available in [`docs/agent-onboarding.md`](docs/agent-onboarding.md).

---

### 4. Test & Build Verification

```bash
# Full verification pipeline: icon/skill codegen + vue-tsc + Vitest + gateway tests + MV3 build + manifest & size checks
npm run check

# Open-source compliance gate: 7-point version lockstep + zero-plaintext salted SHA-256 privacy audit
npm run release:check

# Package deterministic distributable archive under release-artifacts/
npm run pack:zip
```

---

## 📂 Directory Layout & Documentation Index

```text
yunai/
├── public/                         # Manifest V3, deterministic geometric icons & bundled Tesseract OCR assets
├── src/
│   ├── background/                 # MV3 Service Worker (stream router, secretStore vault, local OCR, monitors)
│   ├── content/                    # Isolated closed Shadow DOM overlay, selection toolbar & page tool bridges
│   ├── popup/                      # 380px toolbar launcher (quick ask, file context & tri-source local lookup)
│   ├── sidepanel/                  # Native browser SidePanel (multi-tab picker, frozen streaming Markdown, DSH cards)
│   ├── options/                    # 10-section settings hub (3 dual-mode themes, @Skill 3-file IDE, diagnostics)
│   ├── workbench/                  # 5-in-1 page workbench & 19-module local capability sandbox
│   └── shared/                     # Shared state, safe Markdown parser, WCAG-AA theme tokens & pure utilities
├── skills/                         # 33 built-in @Skill browser automations & _template starter
├── integrations/
│   └── dsh-yunai-gateway/          # Zero-dependency Node.js HTTP/SSE DSH Agent & read-page bridge (v0.3.4)
├── scripts/                        # Codegen, headless Chrome popup check, bundle budget & OSS sync/audit scripts
├── docs/                           # Feature guides, agent onboarding prompts, DSH specs & @2x showcase gallery
├── llms.txt                        # Machine-readable context index for LLMs and coding agents
├── README.md                       # Default Simplified Chinese README
└── README.en.md                    # English README (this document)
```

| Document | Description |
| :--- | :--- |
| [Simplified Chinese README (`README.md`)](README.md) | Default complete documentation, architecture overview, and release notes in Simplified Chinese |
| [Live Product Showcase (`docs/product-showcase.md`)](docs/product-showcase.md) | 6 `@2x` live captures covering SidePanel, Popup, 5-in-1 Workbench, `@Skill` Studio, 3 theme palettes, and sandbox |
| [Agent Onboarding & Prompt Library (`docs/agent-onboarding.md`)](docs/agent-onboarding.md) | Required vs. optional modules, 3-step setup, and 4 copy-paste prompts for coding agents |
| [LLM & Agent Context Index (`llms.txt`)](llms.txt) | Concise machine-readable index of architecture, entry surfaces, commands, and safety invariants |
| [Page Workbench Guide (`docs/page-tools.md`)](docs/page-tools.md) | Detailed walkthrough of Field Transfer, Inline Rewrite, Incident Recorder, State Monitor, and Site Help |
| [Built-in & Custom `@Skill` Guide (`docs/project-built-in-skills.md`)](docs/project-built-in-skills.md) | Authoring contract for `skill.json / SKILL.md / browser.js`, domain allowlists, and confirmation gates |
| [DSH SSE Protocol & Read-Only Tool (`docs/dsh-integration.md`)](docs/dsh-integration.md) | Streaming protocol, `dsh-interaction/1` cards, and user-approved [`yunai_read_page`](docs/dsh-browser-readonly.md) |
| [Configuration Persistence & Backup (`docs/config-persistence.md`)](docs/config-persistence.md) | In-place upgrade behavior, auto-snapshots, and redacted JSON backup migration |
| [Open-Source Release Audit (`docs/open-source-release.md`)](docs/open-source-release.md) | Dual-repo sync SOP, salted SHA-256 history audit, and pre-release verification checklist |
| [Security Policy & Third-Party Notices (`SECURITY.md`)](SECURITY.md) | Security boundaries, private vulnerability reporting, and [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) |

---

## 🤝 Community & Acknowledgements

- **100% Open Source (MIT)**: Licensed under the [MIT License](./LICENSE) — including the full source code for all five Chrome / Edge MV3 extension surfaces, the local-first background kernel, the 5-in-1 page workbench, all 33 built-in `@Skill` browser automations, and the zero-dependency `dsh-yunai-gateway` bridge, with no proprietary or closed-source components. Bundled Apache-2.0 Tesseract OCR assets and third-party notices are documented in [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md).
- **Community Recognition**: This project recognizes and appreciates the open-source sharing spirit of the [LINUX DO](https://linux.do) community. Special thanks to the community members for technical discussions, feedback, and inspiration.

---

## Changelog

> Key recent releases are summarized below. See [`CHANGELOG.md`](./CHANGELOG.md) for the complete historical changelog.

- **v1.7.3 — Bilingual Documentation Overhaul, Agent Onboarding Library & LINUX DO Recognition** *(2026-12-05)*
  - Upgraded `README.md`, `README.en.md`, and `docs/product-showcase.md` on par with `agent-console` (5-piece stack diagram, structured feature & use-case matrices, complete doc index, inline changelog, and LINUX DO community recognition), added [`docs/agent-onboarding.md`](docs/agent-onboarding.md), and unified `dsh-yunai-gateway` (`0.3.4`) Chinese package metadata.
- **v1.7.2 — Official Chrome for Testing Headless Extension Verification in CI** *(2026-12-05)*
  - Migrated GitHub Actions MV3 popup geometry smoke tests to official Chrome for Testing (`@puppeteer/browsers`) to stay compatible with Chromium 137+ removing `--load-extension` from branded Chrome builds.
- **v1.7.1 — Ubuntu 24.04 Container Sandbox Compatibility & Automated Release Packaging** *(2026-12-05)*
  - Added Linux container `--no-sandbox` / `--disable-dev-shm-usage` flags and pipe error guards in `check-toolbar-popup.mjs`, upgraded CI to `checkout@v6` / `setup-node@v6`, and automated `yunai-v*-chrome-mv3.zip` GitHub Releases on `v*` tags.
- **v1.7.0 — Open-Source Milestone: Zero Telemetry, Dual-Repo Sync & Salted Audit Gate** *(2026-12-05)*
  - Completely removed legacy event analytics modules across all surfaces, cleared internal default endpoints, established the single-source dual-repo pipeline (`oss-sync.mjs`, 7-point `release-sync.mjs`, salted SHA-256 `audit-public-history.mjs`), and shipped the 6-scene `@2x` showcase gallery under MIT.
- **v1.6.12 – v1.6.16 — Live DSH Token Streaming, 3 WCAG-AA Theme Palettes & Isolated `secretStore`** *(2026-11-24 ~ 12-03)*
  - Restored zero-latency token streaming in `dsh-yunai-gateway`, introduced `Antigravity / Codex / Claude` Light & Dark themes calibrated to WCAG AA, isolated credentials into IndexedDB `secretStore`, and added popup-to-SidePanel lossless draft handoff.
