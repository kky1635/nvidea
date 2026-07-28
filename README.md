# ARION AI Desktop

![ARION AI Desktop](assets/arion-hero-v2.png)

ARION AI Desktop is a Korean-first Electron workspace for AI chat, coding support,
media workflows, browser automation, and local self-diagnostics. Text generation
uses NVIDIA's OpenAI-compatible API, while browser work runs in an isolated
Playwright worker.

## Current capabilities

- NVIDIA model selection for chat and coding
- NVIDIA-backed image generation, Vision analysis, image-to-video, and OCR
- Browser open, navigation, screenshot, and shutdown controls
- Approval-gated browser click, text input, and scrolling
- Read-only application, API, and browser-worker diagnostics
- Local settings and work history
- Live NVIDIA connection test with response latency
- Cancellable AI chat requests
- Human-readable diagnostic cards and JSON history export
- Context-isolated Electron renderer with a narrow preload API
- NVIDIA → Claude Code → Codex development pipeline with an explicit write approval gate
- Per-run Claude model/effort and Codex model/reasoning/speed controls
- Dynamic NVIDIA model discovery through the connected NIM account

Media requests use NVIDIA-hosted prototype endpoints. Model availability, quotas,
and response times depend on the NVIDIA Developer Program account attached to the key.

## Quick start

Requirements: Node.js 20 or newer, an NVIDIA API key, and locally authenticated
Claude Code and Codex CLIs. Claude Code and Codex reuse each Windows user's own
subscription login; the NVIDIA call uses the API key stored in `.env`.

```powershell
npm install
Copy-Item .env.example .env
# Edit .env and set NVIDIA_API_KEY
npm start
```

Install and authenticate the local coding agents once on each team member's PC:

```powershell
npm install --global @anthropic-ai/claude-code @openai/codex
claude
codex login
```

Open **AI 개발 파이프라인** to choose:

- NVIDIA draft model and fast/balanced/deep generation preset
- Claude Code model and effort (`low` through `max`)
- Codex model, reasoning effort, and standard/fast response mode

Fast mode can consume more ChatGPT credits and is therefore never selected by
default. Model availability still depends on each signed-in account.

Create a packaged desktop build:

```powershell
npm run package
```

The packaged application is written to `out/`.

Run the source validation checks without starting the desktop window:

```powershell
npm run check
```

## Security

- `.env`, dependencies, caches, and build output are excluded from Git.
- API keys stay in the Electron main process and are never exposed to the renderer.
- `contextIsolation` is enabled and `nodeIntegration` is disabled.
- Browser automation runs in a child process and communicates through typed IPC.
- Diagnostics do not modify project files.

Do not paste a real API key into issues, screenshots, commits, or chat logs.

## Project structure

```text
src/main.js             Electron lifecycle, NVIDIA API, diagnostics, IPC
src/preload.js          Restricted renderer bridge
src/renderer.js         Product screens and interactions
src/modelOptions.js     Model catalog and defaults
src/browserWorker.cjs   Isolated Playwright browser process
src/index.css           Responsive desktop UI
src/orchestration/      Prompt handoff, CLI execution, runtime option validation
prompts/                Role-specific NVIDIA, Claude, Codex, and verification prompts
test/                   Orchestration safety and option tests
docs/                   Architecture and build planning
```

## Planning

See [ARION AI design and build plan](docs/ARION_AI_DESIGN_BUILD_PLAN.md) for the
architecture, product scope, security model, milestones, and delivery checklist.

## Status

This repository is an active foundation build. The immediate priorities are
structured task orchestration, permissioned file tools, expanded automated tests,
large-asset upload support, and signed installers.

## License

MIT
