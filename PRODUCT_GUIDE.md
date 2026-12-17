# DocPrompter: Google Docs Teleprompter — Product Guide

**DocPrompter** (`v1.0.0`) is a Chrome extension (Manifest V3) that turns any Google Doc into a full-screen, mirror-capable, rich-text teleprompter display.

---

## Key Features

- **Direct Google Docs Integration**: Launches directly from any `https://docs.google.com/document/d/*` page—no copy-pasting required.
- **Start from Top or Cursor**:
  - **🎬 Teleprompter**: Opens the teleprompter at the very beginning of your document.
  - **📍 From Cursor**: Detects your active Google Docs cursor (`.kix-cursor-caret`) and scrolls the teleprompter directly to that position while keeping earlier text above it.
- **Rich-Text Preservation**: Exports your document's HTML formatting (headings, bold, italics, lists, and readable colors) and adapts dark text for an OLED-friendly black background.
- **Smooth Auto-Scrolling**: Uses `requestAnimationFrame` for smooth, adjustable scrolling.
- **Mirror Mode**: Horizontally flips the text for physical beam-splitter teleprompter glass.
- **Reading Guide**: Optional horizontal eye-line guide to help keep your place while reading.
- **Auto-Hiding Controls**: The control bar and mouse cursor automatically hide when idle during playback.
- **Persistent Settings**: Speed, font size, mirror mode, and guide preferences are saved automatically via `chrome.storage`.

---

## How to Use

### 1. Open a Google Doc
Navigate to any Google Document (`https://docs.google.com/document/d/...`). A floating pill appears in the bottom-right corner with two options:
- **🎬 Teleprompter** — Start from the top of the document.
- **📍 From Cursor** — Start from where your text cursor is currently placed.

*(You can also click the DocPrompter extension icon in the Chrome toolbar to toggle the teleprompter from the top.)*

### 2. Control Playback
Once in full-screen teleprompter mode, use the bottom control bar or keyboard shortcuts:

| Action | Button / Control | Keyboard Shortcut |
| :--- | :--- | :--- |
| **Play / Pause** | `▶ Play` / `⏸ Pause` | `Space` |
| **Scroll 1 Line Up / Down** | Mouse wheel / Trackpad | `↑` / `↓` |
| **Adjust Speed** | Speed slider | `←` / `→` or `-` / `+` |
| **Adjust Font Size** | Font size slider | `[` / `]` |
| **Restart** | `↺ Restart` | `R` |
| **Mirror Mode** | `🪞 Mirror` | `M` |
| **Reading Guide** | `👁 Guide` | `G` |
| **Exit Teleprompter** | `✕ Exit` | `Esc` |

> **Tip**: If you launched with **📍 From Cursor**, pressing **↺ Restart** or **`R`** rewinds back to your cursor's starting position. If you launched from the top, it rewinds to the top.

---

## Installation (Unpacked Extension)

1. Open Chrome and go to `chrome://extensions`.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the `DocPrompter Google Docs Teleprompter` folder.
4. Open or refresh any Google Doc to see the floating **Teleprompter** trigger.

---

## Permissions

- `activeTab`: Allows the toolbar icon to toggle the teleprompter on the active Google Docs tab.
- `storage`: Saves your teleprompter preferences (speed, font size, mirror, and guide settings).
