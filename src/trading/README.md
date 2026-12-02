# Trading (Co-Atlas Analyzer)

Built UI of the separate Co-Atlas Analyzer app (`btc-market-analyzer` 0.1.0), copied unchanged
from `btc-market-analyzer-release/win-unpacked/resources/app.asar` → `out/renderer/`.
The original project is not modified.

It runs inside the Trading page as an iframe (see `src/trading-host.js`).
- Market data: public Coinbase Exchange REST + WebSocket (read-only, no keys, no orders).
- Its own CSP in `index.html` limits network access to those two endpoints.
- Storage: localStorage keys `co-atlas.*`, `chart-narrator-minimized`; IndexedDB `co-atlas-practice`
  (candle cache). None collide with the study app's keys.

To update: rebuild Co-Atlas, then replace this folder's `index.html` and `assets/` with the new `out/renderer/`.
