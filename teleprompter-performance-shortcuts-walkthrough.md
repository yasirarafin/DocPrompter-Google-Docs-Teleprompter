# Performance, Shortcuts & Start-from-Cursor Fixes — Walkthrough

## Summary
Resolved the lag, unresponsive keyboard shortcuts (`Space`, `↑` / `↓`), and imprecise Start-from-Cursor behavior in DocPrompter.

## Root Causes & Fixes

### 1. Eliminated Scroll Lag, Layout Thrashing & Idle CPU Usage
- **Removed frame-by-frame layout thrashing ([content.js](file:///c:/Development/DocPrompter%20Google%20Docs%20Teleprompter/content.js))**: `renderStep` previously wrote `scroller.scrollTop` and immediately read `scrollTop`, `clientHeight`, and `scrollHeight` on every `requestAnimationFrame` tick. It now reads against a cached `cachedMaxScroll` updated by `updateScrollMetrics()` on content load, font/margin changes, `resize`, `fullscreenchange`, and `ResizeObserver`.
- **On-demand, delta-timed animation loop ([content.js](file:///c:/Development/DocPrompter%20Google%20Docs%20Teleprompter/content.js))**: `renderStep` now runs only while `isRunning === true` (`startRenderLoop` / `stopRenderLoop`) and scales movement by elapsed frame time normalized to 60Hz (`Math.min(now - lastFrameTime, 50) / (1000 / 60)`).
- **Fixed programmatic vs. manual scroll rubber-banding ([content.js](file:///c:/Development/DocPrompter%20Google%20Docs%20Teleprompter/content.js))**: The `scroll` listener now updates `currentScrollY` only when paused or within `400ms` of user input (`wheel`, `touchstart`, `touchmove`, `pointerdown`), preventing delayed async `scroll` events from pulling `currentScrollY` backwards during high-speed playback.
- **Removed expensive blur compositing & isolated HUD ([content.css](file:///c:/Development/DocPrompter%20Google%20Docs%20Teleprompter/content.css))**: Removed `backdrop-filter: blur(...)` from `#docprompter-float-trigger`, `.dp-control-bar`, and `#dp-status-toast`, added `contain: strict !important; isolation: isolate !important;` on `#docprompter-hud`, added `contain: layout style !important;` on `.dp-scroller`, and hid `#docprompter-float-trigger` while `html.dp-hud-open` is active.

### 2. Instant Launch & Loading Feedback
- **Immediate overlay on click ([content.js](file:///c:/Development/DocPrompter%20Google%20Docs%20Teleprompter/content.js), [content.css](file:///c:/Development/DocPrompter%20Google%20Docs%20Teleprompter/content.css))**: `launchPrompter` now guards against duplicate launches with `isLaunching`, creates `#docprompter-hud` immediately with a `.dp-loading-state` (`"Loading script..."`), requests fullscreen synchronously inside the click gesture, and fetches the latest document export (`{ cache: "no-store" }`). Pressing `Esc` during loading cancels cleanly via `teardownPrompter()`.

### 3. Reliable Keyboard Shortcuts & Focus Management
- **Fixed Google Docs iframe & HUD focus trapping ([content.js](file:///c:/Development/DocPrompter%20Google%20Docs%20Teleprompter/content.js))**:
  - Made `#docprompter-hud` focusable (`tabIndex = -1`) and automatically calls `overlay.focus({ preventScroll: true })` on launch, on fullscreen transitions, on pointer clicks, and after clicking/adjusting any HUD button or slider (`blurFocusedHudControl()`).
  - `attachGlobalKeyListeners()` attaches capture-phase `keydown` and `keyup` handlers to `window` and accessible same-origin `iframe.contentWindow` targets (including Google Docs' `.docs-texteventtarget-iframe`) with `stopImmediatePropagation()`, preventing `Space` or arrow keys from leaking into Google Docs or double-activating HUD buttons.
- **Updated Shortcut Mapping ([content.js](file:///c:/Development/DocPrompter%20Google%20Docs%20Teleprompter/content.js), [PRODUCT_GUIDE.md](file:///c:/Development/DocPrompter%20Google%20Docs%20Teleprompter/PRODUCT_GUIDE.md), [README.md](file:///c:/Development/DocPrompter%20Google%20Docs%20Teleprompter/README.md))**:
  - `Space`: Play / Pause
  - `↑` / `↓`: Scroll 1 line up / 1 line down (`stepLines`) while preserving the current Play/Pause state
  - `←` / `→` (and `-` / `+`): Adjust speed (`-0.2x` / `+0.2x`)
  - `[` / `]`: Adjust font size (`-2px` / `+2px`)
  - `M`, `G`, `R`, `Esc`: Mirror, Guide, Restart, Exit

### 4. More Accurate Start-from-Cursor Positioning
- **Pre-blur capture & page-content geometry ([content.js](file:///c:/Development/DocPrompter%20Google%20Docs%20Teleprompter/content.js))**:
  - Added `mousedown` `e.preventDefault()` on `.dp-trigger-top` / `.dp-trigger-cursor` and captured `pendingCursorContext` before focus leaves Google Docs (plus `mouseup`/`keyup` caching in `lastCursorContext`).
  - `findLocalCaretElement()` skips collaborator cursors with `.kix-cursor-name` text; `captureCursorContext()` calculates page-content bounds across `.kix-page-paginated` elements (excluding outer canvas padding and top/bottom page margins) and checks `.kix-lineview` / `.docs-texteventtarget-iframe` for an optional text snippet match (`computeInitialScrollY`) aligned to the `33.3%` eyeline guide.
  - Recalculates `initialScrollY` on `fullscreenchange` / `resize` if the user hasn't scrolled or started playback yet (`!hasUserMoved`).

## Verification
- `node --check content.js` — exited with code 0.
- `node --check service-worker.js` — exited with code 0.
- `manifest.json` JSON parsing and `content.css` brace balance check (`47` pairs) — exited with code 0.
