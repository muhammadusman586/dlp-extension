# DLP Proof of Concept

## Project Overview

Confidential Corporate DLP (Data Loss Prevention) MVP — a frictionless, non-blocking Chrome Extension paired with a Cloudflare Edge Worker for threat triage.

## Architecture

```
Browser paste event
    |
Content Script (content.js) — injected on all pages
    ├── Listens for `paste` event (capture phase, non-blocking — never calls preventDefault)
    ├── Detects caret position via Selection API / element bounds
    └── Injects "Payload Evaluated" toast inside closed Shadow DOM
    |
    v  (POST with JSON payload)
Cloudflare Worker (worker/src/worker.ts) — edge-deployed
    ├── Regex + Luhn check for credit card numbers (13–19 digits)
    ├── Destination URL risk assessment against high-risk domain list
    └── Returns JSON risk evaluation
```

## Directory Structure

```
extension/          Chrome MV3 extension (vanilla JS)
  src/content.js    Source content script (unminified, edit this)
  content.js        Minified output (built by terser, loaded by Chrome)
  manifest.json     Manifest V3 config — zero permissions, content_scripts only
  package.json      Build tooling (terser)

worker/             Cloudflare Worker (TypeScript)
  src/worker.ts      Risk evaluation engine — CC detection, destination risk, CORS
  wrangler.toml     Wrangler config
  package.json      Dependencies (wrangler, @cloudflare/workers-types)

.github/workflows/  CI/CD
  sast.yml          SAST pipeline — ESLint security, TypeScript check, CodeQL

test.html           Hostile CSS test page (div { display: none !important; })
README.md           Setup instructions, test commands, risk matrix, latency explanation
```

## Key Requirements (PoC Evaluation Criteria)

### Task 1: Chrome Extension
- [x] MV3 content script listens for paste events on any website
- [x] Paste completes normally (non-blocking — no `preventDefault`)
- [x] Floating div injected near active cursor saying "Payload Evaluated"
- [x] Toast lives inside a **closed ShadowRoot** — immune to host CSS like `div { display: none !important; }`
- [x] No `innerHTML` usage — all DOM built with `createElement` / `textContent` / `appendChild`
- [x] No Chrome API permissions required (reads `ClipboardEvent.clipboardData` directly)

### Task 2: Cloudflare Worker
- [x] Accepts POST with `{ "pastedText": string, "destinationUrl": string }`
- [x] Regex check for credit card numbers (supports 13–19 digit patterns with separators)
- [x] Luhn algorithm validation to reduce false positives
- [x] Destination URL check against high-risk domains (`pastebin.com`, `reddit.com` + subdomains)
- [x] Returns JSON risk evaluation (High Risk / Medium Risk / Low Risk / Safe)
- [x] Sub-50ms global latency via V8 isolates + edge deployment (explained in README)
- [x] Input validation (method, content-type, JSON parsing, field types)
- [x] CORS preflight support

### Security Posture
- No `innerHTML` anywhere — all DOM via safe APIs
- Closed Shadow DOM — host page cannot access `shadowRoot` (returns `null`)
- Worker truncates input to 10,000 chars before regex evaluation (DoS mitigation)
- No external dependencies in the content script
- Zero permissions in manifest — no `clipboardRead`, no host permissions

### Performance
- Worker uses only synchronous operations (regex, string comparison) — no I/O, no DB
- No heavy imports — minimal cold start overhead
- Designed for V8 isolate architecture (sub-5ms cold start)

## Development Commands

```bash
# Extension build (minify content script)
cd extension
npm install
npm run build                  # terser src/content.js → content.js

# Worker development
cd worker
npm install
npm run dev                    # starts wrangler dev on localhost:8787

# Test worker endpoints
curl -X POST http://localhost:8787 \
  -H "Content-Type: application/json" \
  -d '{"pastedText":"4111-1111-1111-1111","destinationUrl":"https://pastebin.com/new"}'

# Load extension
# 1. chrome://extensions/ → Developer mode → Load unpacked → select extension/ directory
# 2. Navigate to test.html or any website → paste text → toast should appear
```

## Risk Matrix

| CC Detected | High-Risk Destination | Result      |
|-------------|----------------------|-------------|
| Yes         | Yes                  | High Risk   |
| Yes         | No                   | Medium Risk |
| No          | Yes                  | Low Risk    |
| No          | No                   | Safe        |

## Code Conventions

- Extension: Vanilla JS (ES5-compatible IIFE), minified via terser, source in src/
- Worker: TypeScript, strict types, no external runtime dependencies
- No `innerHTML`, no `eval`, no `document.write`
- All toast DOM construction via `createElement` + `textContent` + `appendChild`
- SAST enforced via GitHub Actions (ESLint security plugin, tsc --noEmit, CodeQL)
