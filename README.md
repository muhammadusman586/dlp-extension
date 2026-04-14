# DLP Proof of Concept

Paste event interception (Chrome MV3 Extension) + edge-based risk evaluation (Cloudflare Worker).

## Architecture

```
Browser paste event
    │
    ▼
Content Script (content.js)
    ├── Allows paste to complete normally (non-blocking)
    ├── Detects caret position
    └── Injects "Payload Evaluated" toast inside Shadow DOM
    │
    ▼  (POST)
Cloudflare Worker (worker.ts)
    ├── Regex + Luhn check for credit card numbers
    ├── Destination URL risk assessment
    └── Returns JSON risk evaluation
```

## Task 1: Chrome Extension

### Setup

1. Open `chrome://extensions/`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked** and select the `extension/` directory
4. Navigate to any website and paste text — a green "Payload Evaluated" toast appears near the cursor

### Key Decisions

- **Shadow DOM (closed mode)**: The toast is rendered inside a closed `ShadowRoot`, making it immune to host-page CSS rules like `div { display: none !important; }`. The host page cannot access `shadowRoot` (returns `null`).
- **Non-blocking**: The paste event listener never calls `preventDefault()` — clipboard content flows through normally.
- **No `innerHTML`**: All DOM construction uses `createElement`, `textContent`, and `appendChild`.
- **No permissions**: The extension reads clipboard data from the `ClipboardEvent.clipboardData` property during the paste event, which requires no Chrome API permissions.

## Task 2: Cloudflare Worker

### Setup

```bash
cd worker
npm install
npm run dev    # starts wrangler dev on localhost:8787
```

### Test Commands

```bash
# High Risk — credit card pasted into pastebin
curl -X POST http://localhost:8787 \
  -H "Content-Type: application/json" \
  -d '{"pastedText":"4111-1111-1111-1111","destinationUrl":"https://pastebin.com/new"}'

# Safe — normal text to an internal domain
curl -X POST http://localhost:8787 \
  -H "Content-Type: application/json" \
  -d '{"pastedText":"Hello world","destinationUrl":"https://internal-crm.local"}'

# Medium Risk — credit card to a safe destination
curl -X POST http://localhost:8787 \
  -H "Content-Type: application/json" \
  -d '{"pastedText":"4111111111111111","destinationUrl":"https://docs.google.com"}'
```

### Risk Matrix

| CC Detected | High-Risk Destination | Result      |
|-------------|----------------------|-------------|
| Yes         | Yes                  | High Risk   |
| Yes         | No                   | Medium Risk |
| No          | Yes                  | Low Risk    |
| No          | No                   | Safe        |

High-risk destinations: `pastebin.com`, `reddit.com` (including subdomains).

Credit card detection uses regex matching followed by Luhn algorithm validation to minimize false positives.

## Chrome Web Store Zero-Retention Compliance

This extension requires **zero permissions** — the manifest declares empty `"permissions": []` and `"host_permissions": []`. It does not request `clipboardRead`; clipboard data is obtained exclusively from the `ClipboardEvent.clipboardData` property during user-initiated paste events, which requires no permission grant. The content script activates only in response to paste events and performs no background processing.

No user data is persisted. The extension uses no `localStorage`, `IndexedDB`, cookies, or `chrome.storage`. No data is transmitted to external servers in the current PoC. Pasted content exists only as a short-lived local variable within the event handler scope and is eligible for garbage collection immediately after.

The closed Shadow DOM (`mode: "closed"`) prevents host-page JavaScript from accessing any injected UI or intercepted content.

## Sub-50ms Global Latency

Cloudflare Workers achieve sub-50ms global latency through V8 isolates deployed across 300+ edge locations worldwide. Unlike traditional serverless platforms that cold-start containers, Workers execute inside lightweight V8 isolates that spin up in under 5 milliseconds. When a user pastes text, the POST request routes to the nearest Cloudflare data center via Anycast routing, eliminating cross-continent round trips. The worker performs only synchronous regex evaluation and string comparison — no database queries, no external API calls, no heavy imports. This combination of edge proximity, isolate architecture, and minimal computation guarantees consistent sub-50ms response times globally.
