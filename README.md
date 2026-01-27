# Trading Bot — Modular AI Architecture

Overview
--------
This repository contains a modular trading AI stack split into clear responsibilities:

- `core/` — API connection and TickStream (single source of truth for ticks)
- `data/` — `marketMemory`, `digitStatsStore`, and `auditLogger` for persistence/provenance
- `ai/` — `digitAnalyzer`, `accuAnalyzer`, and `confidenceEngine`
- `ui/` — `stateManager`, `digitView` (UI reads finalized outputs only)

Data flow
---------
API → `TickStream.addTick()` → `MarketMemory` → active AI analyzer (DIGITS or ACCU) → `ConfidenceEngine` → `StateManager` → UI

Key principles
--------------
- Only one tick source (TickStream)
- Only one active analyzer at a time (DIGITS or ACCU)
- UI performs no analytics — it only displays outputs
- Legacy AI (`advanx.js`, `ai_performance`) are bridged non-invasively and receive ticks via `legacyBridge`/`legacyMetricsBridge`
- Audit logs capture provenance without secrets

Running tests
-------------
Install dependencies then run the test suite (Node + jsdom):

```bash
npm install
npm test
```

Tests included:
- `tests/simulator.js` — digit bias simulation
- `tests/acctest.js` — ACCU analyzer stability test
- `tests/mode_switch_test.js` — ensures mode switches clear memory

Switching modes (safe procedure)
-------------------------------
Use the UI control or `StateManager.setMode('DIGITS')` / `StateManager.setMode('ACCU')`.
On switch the system:

- Clears `MarketMemory`
- Recreates analyzers and `ConfidenceEngine`
- Logs a `MODE_SWITCH` event to `AuditLogger`

Production notes
----------------
- Debug control panel is hidden by default in production. To enable debug panel set `localStorage.setItem('BOT_DEBUG','1')` or `window.BOT_DEBUG = true` before page load.
- Audit logs are rotated and redact sensitive keys.

Files to inspect first
----------------------
- `core/tickStream.js`
- `ai/digitAnalyzer.js`
- `ai/accuAnalyzer.js`
- `ui/stateManager.js`
- `core/legacyBridge.js` and `core/legacyMetricsBridge.js`

If you want, I can: add CI, ship a trimmed production bundle, or add more tests for edge cases.
