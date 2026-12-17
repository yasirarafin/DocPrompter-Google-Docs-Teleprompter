# DocPrompter — Google Docs Teleprompter Chrome Extension

> Turn any active Google Docs tab into a professional, high-contrast, mirror-capable, rich-text teleprompter display.

---

## 📖 Overview

Standard web teleprompters require copying and pasting text into third-party websites or formatting-stripped tools. **DocPrompter** is a Google Chrome extension (Manifest V3) that runs directly on top of [Google Docs](https://docs.google.com/). With a single click or keyboard command, your document transforms into an distraction-free, fullscreen teleprompter display while preserving your formatting cues and presenter highlights.

---

## ✨ Features

- **🎬 In-Page One-Click Launch**: A sleek, non-intrusive floating button (`🎬 Teleprompter`) docks directly in the bottom-right corner of Google Docs for instant activation.
- **🎨 Rich Text & Cue Retention**: Extracts document content via Google Docs' internal export engine to preserve speaker cues—including **bold text**, *italics*, <u>underlines</u>, lists, headings, and vibrant cue colors (red, yellow, cyan, etc.).
- **🌓 Smart Contrast Protection**: Automatically overrides white backgrounds and light-theme text colors, mapping dark text to `#f1f5f9` against a pure `#000000` OLED background.
- **📜 Sub-Pixel Smooth Scrolling**: Utilizes a `requestAnimationFrame` continuous fractional accumulator (`currentScrollY += speed`) to guarantee liquid-smooth motion without the screen-tearing or rounding stutter of native integer scrolling.
- **🪞 Optical Hardware Mirroring**: Single-key toggle (`M`) applies hardware-accelerated horizontal flip (`transform: scaleX(-1)`) so text reflects correctly on beam-splitter teleprompter glass rigs. The HUD controls remain unmirrored for the operator.
- **👁 Eye-Line Guide Bar**: Subtle glowing horizontal guide line positioned at ~33.3% viewport height to keep the presenter's gaze fixed naturally at the camera lens.
- **🎛 Adaptive HUD Controls**: Floating translucent control bar featuring real-time sliders for **Speed**, **Font Size**, and **Column Margin Width** (reducing horizontal eye travel on ultra-wide screens).
- **⏱ Auto-Hide / Distraction Free**: Inactivity detection hides the mouse cursor and dims the HUD when reading, automatically waking up on mouse movement.
- **🔄 Bi-Directional Wheel Sync**: Allows the presenter to manually flick the trackpad or mouse wheel to skip sections without losing their position or causing playback skips.
- **💾 Automatic Sync Persistence**: User preferences (`speed`, `fontSize`, `marginWidth`, `isMirrored`, `showGuide`) automatically persist across sessions via `chrome.storage.sync`.

---

## 🚀 Installation Guide

Follow these quick steps to load the extension into Google Chrome:

1. **Clone or Download** this project folder to your local machine:
   ```
   C:\Development\teleprompter extention
   ```
2. Open **Google Chrome** and navigate to:
   ```
   chrome://extensions
   ```
3. Enable **Developer mode** using the toggle switch located in the top-right corner.
4. Click the **Load unpacked** button in the top-left toolbar.
5. In the file explorer, select the `teleprompter extention` folder.
6. Verify that **DocPrompter: Google Docs Teleprompter** is enabled and active in your extensions list.

---

## 🖥️ User Guide

### 1. Launching the Teleprompter
1. Open any script or document in **Google Docs** (`docs.google.com/document/d/...`).
2. Launch the prompter using either method:
   - Click the floating **🎬 Teleprompter** button in the bottom-right corner of the page.
   - Click the **DocPrompter icon** in your Chrome extensions toolbar.

### 2. Presenting & Controlling Playback
- Press <kbd>Space</kbd> to begin smooth scrolling.
- Press <kbd>Space</kbd> again at any moment to pause.
- Use <kbd>↑</kbd> and <kbd>↓</kbd> arrows to nudge one line up or down without changing play/pause state.
- Use <kbd>←</kbd> / <kbd>→</kbd> (or <kbd>-</kbd> / <kbd>+</kbd>) to slow down or speed up while speaking.
- If you need larger or smaller text, use the <kbd>]</kbd> and <kbd>[</kbd> bracket keys.
- To re-read from the beginning, press <kbd>R</kbd>.
- When finished, press <kbd>Esc</kbd> to return instantly to your standard Google Doc view.

### 3. Setting Up Beam-Splitter Glass Hardware
If you are mounting your laptop or tablet beneath a teleprompter glass rig:
- Press <kbd>M</kbd> (or click **🪞 Mirror** on the HUD bar).
- The text will invert horizontally so the reflected image appears normal to your eyes through the glass.
- Control buttons and sliders remain readable for the operator.

### 4. Customizing View Margins
For presenters using wide monitors, wide text causes noticeable eye tracking across the lens. 
- Adjust the **Margin** slider on the HUD bar (from `5vw` to `35vw`).
- Narrowing the column groups text closer together directly in front of the lens.

---

## ⌨️ Keyboard Shortcuts Reference

| Shortcut | Action | Description |
|:---:|:---|:---|
| <kbd>Space</kbd> | **Play / Pause** | Start or pause continuous auto-scrolling |
| <kbd>↑</kbd> / <kbd>↓</kbd> | **Line Step Up / Down** | Scrolls 1 line up or down while preserving Play/Pause state |
| <kbd>→</kbd> / <kbd>+</kbd> | **Speed Up** | Increases scrolling speed by `+0.2x` |
| <kbd>←</kbd> / <kbd>-</kbd> | **Slow Down** | Decreases scrolling speed by `-0.2x` (min `0.2x`) |
| <kbd>]</kbd> | **Increase Size** | Enlarges text size by `+2px` |
| <kbd>[</kbd> | **Decrease Size** | Decreases text size by `-2px` (min `20px`) |
| <kbd>M</kbd> | **Mirror Mode** | Toggles horizontal flip (`scaleX(-1)`) for beam-splitter glass |
| <kbd>G</kbd> | **Eye-Line Guide** | Toggles visibility of the amber reading guide bar |
| <kbd>R</kbd> | **Restart** | Instantly rewinds the document back to the top |
| <kbd>Esc</kbd> | **Exit** | Tears down the HUD overlay and exits fullscreen |

---

## 📁 Project Architecture

```
teleprompter extension/
├── manifest.json                        # Manifest V3 extension configuration
├── service-worker.js                    # Background event listener for toolbar icon clicks
├── content.js                           # Text extraction, scroll physics, HUD logic & shortcuts
├── content.css                          # OLED dark styling, glassmorphism HUD, transforms
├── icons/                               # Application icons
│   ├── icon16.png                       # Extension toolbar icon (16x16)
│   ├── icon48.png                       # Extension management icon (48x48)
│   └── icon128.png                      # Web Store / High-res icon (128x128)
├── README.md                            # Complete user guide & project documentation
├── teleprompter_extension_walkthrough.md# Step-by-step verification walkthrough
└── planbb.md                            # Initial project plan and technical specification
```

---

## 🔒 Permissions & Privacy

- **`activeTab`**: Used solely to detect when you are on a Google Doc tab and send the toggle command when clicking the toolbar icon.
- **`storage`**: Used to save your preferred scroll speed, font size, margin width, and mirror settings locally in Chrome.
- **Zero Third-Party Data Transfer**: All text parsing and display is executed locally within your active browser tab. Document contents never leave your device.
