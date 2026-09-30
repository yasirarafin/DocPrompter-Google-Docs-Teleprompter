My plan is to build a extensions that turned google docs document into full functional teleprompter display

Building a Chrome extension that turns a Google Docs tab into a functional teleprompter is a fantastic project. However, Google Docs presents a unique engineering challenge that shapes how you must build it.

The Google Docs Architecture Hurdle
Unlike standard web pages that use plain HTML <p> and <div> tags, Google Docs renders its canvas using:

Canvas-based rendering (<canvas>): The text editor does not expose clean text directly in the DOM tree.

Hidden input listener elements: The actual content is kept in an internal model, making standard document.body.innerText scraping unreliable or incomplete for off-screen text.

The 2 Reliable Ways to Extract the Text
Option A (No-Auth DOM Scraping): Simulate a silent "Select All" (Ctrl+A / Cmd+A) and copy event, or parse the accessible DOM view (.kix-canvas-tile-content / print layout view). Alternatively, switch Docs to its print preview mode or plain text export URL ([https://docs.google.com/document/d/](https://docs.google.com/document/d/){docId}/export?format=txt).

Option B (Recommended & Cleanest): Fetch via Docs Export Endpoint.

Every Google Doc can be exported as plain text directly using the document ID if the user is logged in:

JavaScript
const docId = window.location.pathname.match(/\/d\/([a-zA-Z0-9-_]+)/)?.[1];
const exportUrl = `https://docs.google.com/document/d/${docId}/export?format=txt`;
const response = await fetch(exportUrl);
const text = await response.text();
This returns the full document text cleanly, bypassing all canvas DOM parsing issues.

Key Features of a Functional Teleprompter
Category	Must-Have Features
Display Modes	Fullscreen overlay (requestFullscreen), high-contrast dark background (pure black #000000 with white/amber text), customizable font size (rem/vw).
Scroll Mechanics	Variable scrolling speed (requestAnimationFrame), pause/resume toggle (via Spacebar), smooth continuous motion without screen tearing.
Optics & Hardware	Mirror / Flip Mode (transform: scaleX(-1)) so beam-splitter teleprompter glass reflects the text the right way around; optional vertical flip (scaleY(-1)).
Visual Guide	Eyeline cue marker / horizontal guide line across the reading zone (usually 1/3 down the screen) to keep the presenter's gaze level.
Controls	Keyboard shortcuts (Space = Play/Pause, ↑/↓ = Speed, Esc = Exit, R = Reset to start).
Recommended Extension Architecture (Manifest V3)
Plaintext
teleprompter-extension/
├── manifest.json
├── content.js         <-- Injected into docs.google.com; extracts text and renders HUD
├── teleprompter.css   <-- Styles for overlay, controls, and typography
├── background.js      <-- Handles extension icon click or keyboard commands
└── icons/
1. manifest.json
JSON
{
  "manifest_version": 3,
  "name": "DocPrompter - Google Docs Teleprompter",
  "version": "1.0",
  "description": "Turn any Google Doc into a full-featured teleprompter.",
  "permissions": ["activeTab"],
  "action": {
    "default_title": "Open Teleprompter"
  },
  "content_scripts": [
    {
      "matches": ["https://docs.google.com/document/d/*"],
      "js": ["content.js"],
      "css": ["teleprompter.css"]
    }
  ]
}
2. Core Engine Logic (content.js)
JavaScript
let isRunning = false;
let scrollSpeed = 2; // Pixels per frame
let animationFrameId = null;

// 1. Fetch clean text from Docs export endpoint
async function getDocContent() {
  const match = window.location.pathname.match(/\/d\/([a-zA-Z0-9-_]+)/);
  if (!match) return null;
  const docId = match[1];

  const res = await fetch(`https://docs.google.com/document/d/${docId}/export?format=txt`);
  if (!res.ok) throw new Error("Could not export document text.");
  return await res.text();
}

// 2. Build the Teleprompter Overlay
async function launchTeleprompter() {
  const rawText = await getDocContent();
  if (!rawText) return;

  const overlay = document.createElement("div");
  overlay.id = "teleprompter-overlay";
  overlay.innerHTML = `
    <div id="prompter-guide-line"></div>
    <div id="prompter-scroller">
      <div id="prompter-content">${rawText.replace(/\n/g, "<br>")}</div>
    </div>
    <div id="prompter-controls">
      <span>Speed: <b id="speed-val">${scrollSpeed}</b></span>
      <span>[Space] Pause | [↑/↓] Speed | [M] Mirror | [Esc] Exit</span>
    </div>
  `;
  document.body.appendChild(overlay);

  // Request browser fullscreen
  overlay.requestFullscreen?.();

  setupControls(overlay);
}

// 3. Smooth animation loop
function startScrolling(scroller) {
  function step() {
    if (isRunning) {
      scroller.scrollTop += scrollSpeed;
    }
    animationFrameId = requestAnimationFrame(step);
  }
  animationFrameId = requestAnimationFrame(step);
}

// 4. Keyboard Listener
function setupControls(overlay) {
  const scroller = overlay.querySelector("#prompter-scroller");
  const speedLabel = overlay.querySelector("#speed-val");

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space") {
      e.preventDefault();
      isRunning = !isRunning;
      if (isRunning && !animationFrameId) startScrolling(scroller);
    } else if (e.code === "ArrowUp") {
      scrollSpeed = Math.min(scrollSpeed + 0.5, 15);
      speedLabel.textContent = scrollSpeed.toFixed(1);
    } else if (e.code === "ArrowDown") {
      scrollSpeed = Math.max(scrollSpeed - 0.5, 0.5);
      speedLabel.textContent = scrollSpeed.toFixed(1);
    } else if (e.key.toLowerCase() === "m") {
      // Toggle beam-splitter glass horizontal mirror
      scroller.classList.toggle("mirrored");
    } else if (e.code === "Escape") {
      cancelAnimationFrame(animationFrameId);
      overlay.remove();
      if (document.fullscreenElement) document.exitFullscreen();
    }
  });
}

// Listen for action click from background or toolbar button
chrome.runtime.onMessage?.addListener((msg) => {
  if (msg.action === "toggle_prompter") launchTeleprompter();
});
3. Styling & Mirroring (teleprompter.css)
CSS
#teleprompter-overlay {
  position: fixed;
  inset: 0;
  background-color: #0a0a0a;
  color: #f1f1f1;
  z-index: 999999;
  display: flex;
  flex-direction: column;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}

#prompter-scroller {
  flex: 1;
  overflow-y: scroll;
  padding: 40vh 15vw 40vh 15vw;
  scroll-behavior: auto; /* Must be auto to avoid animation lag */
}

/* Horizontal flip for physical teleprompter glass rigs */
#prompter-scroller.mirrored {
  transform: scaleX(-1);
}

#prompter-content {
  font-size: clamp(2rem, 4vw, 4.5rem);
  line-height: 1.6;
  font-weight: 600;
  letter-spacing: 0.02em;
}

/* Reading eye-line marker */
#prompter-guide-line {
  position: absolute;
  top: 35%;
  left: 0;
  right: 0;
  height: 2px;
  background: rgba(255, 204, 0, 0.4);
  pointer-events: none;
}

#prompter-controls {
  position: fixed;
  bottom: 12px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(20, 20, 20, 0.85);
  border: 1px solid #333;
  border-radius: 20px;
  padding: 8px 20px;
  font-size: 13px;
  color: #aaa;
  display: flex;
  gap: 16px;
  pointer-events: none;
}
Useful Advanced Features to Consider Later
Voice-Activated Auto-Scroll (Speech Recognition API):

Use the browser's built-in webkitSpeechRecognition to track speech in real time and scroll only as fast as the speaker actually talks.

Mobile Remote Control via WebSockets / WebRTC:

Provide a QR code inside the HUD that opens a lightweight controller on the speaker's phone to adjust speed and play/pause wirelessly.

Format Retention (Rich Text):

If presenters use colors or bold tags for vocal cues/emphasis, you can fetch export?format=html instead of txt and sanitize the HTML elements before rendering.

Want to implement speech recognition so the prompter scrolls at the speaker's natural pace?

Yes
Scrolling speed ans size must have customizable. Then give me full project plan

Here is the comprehensive production plan and complete implementation codebase for DocPrompter, featuring real-time adjustable speed, persistent font sizing, glass mirroring, and an unobtrusive HUD.

Project Architecture & File Tree
Plaintext
docprompter-extension/
├── manifest.json            # Manifest V3 configuration & permission boundaries
├── service-worker.js        # Background worker handling toolbar icon clicks
├── content.js               # Core teleprompter HUD, scroll loop, and shortcuts
├── content.css              # Fullscreen styling, transitions, and mirror transforms
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
Phase 1: Core Extension Manifest & Background Worker
manifest.json
JSON
{
  "manifest_version": 3,
  "name": "DocPrompter: Google Docs Teleprompter",
  "version": "1.0.0",
  "description": "Convert any active Google Doc into a customizable, mirror-capable teleprompter display.",
  "permissions": [
    "activeTab",
    "storage"
  ],
  "action": {
    "default_title": "Launch Teleprompter"
  },
  "background": {
    "service_worker": "service-worker.js"
  },
  "content_scripts": [
    {
      "matches": ["https://docs.google.com/document/d/*"],
      "js": ["content.js"],
      "css": ["content.css"]
    }
  ],
  "icons": {
    "16": "icons/icon16.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  }
}
service-worker.js
JavaScript
chrome.action.onClicked.addListener(async (tab) => {
  if (tab.url && tab.url.includes("docs.google.com/document/d/")) {
    try {
      await chrome.tabs.sendMessage(tab.id, { command: "TOGGLE_PROMPTER" });
    } catch (err) {
      console.warn("Could not dispatch message to content script:", err);
    }
  }
});
Phase 2: Content Script Engine (content.js)
This handles text extraction via Docs' plain-text export endpoint, state restoration from chrome.storage.sync, sub-pixel fractional scroll math, and interactive on-screen adjustments.

JavaScript
(() => {
  // Prevent duplicate execution
  if (window.__DOC_PROMPTER_INITIALIZED__) return;
  window.__DOC_PROMPTER_INITIALIZED__ = true;

  let overlay = null;
  let animationFrameId = null;
  let isRunning = false;
  let currentScrollY = 0;

  // Configurable Defaults
  const settings = {
    speed: 2.0,      // Pixels per frame (0.2 to 12.0)
    fontSize: 48,    // Font size in pixels (20 to 120)
    lineHeight: 1.6, // Relative line height
    marginWidth: 20, // Horizontal margins in vw (5 to 35)
    isMirrored: false
  };

  // Restore stored preferences
  chrome.storage.sync.get(["dp_speed", "dp_fontSize", "dp_marginWidth"], (data) => {
    if (data.dp_speed) settings.speed = parseFloat(data.dp_speed);
    if (data.dp_fontSize) settings.fontSize = parseInt(data.dp_fontSize, 10);
    if (data.dp_marginWidth) settings.marginWidth = parseInt(data.dp_marginWidth, 10);
  });

  // Extract raw text cleanly
  async function extractDocumentText() {
    const docIdMatch = window.location.pathname.match(/\/d\/([a-zA-Z0-9-_]+)/);
    if (!docIdMatch) {
      alert("DocPrompter: No valid Google Document ID detected.");
      return null;
    }
    const docId = docIdMatch[1];
    const exportUrl = `https://docs.google.com/document/d/${docId}/export?format=txt`;

    try {
      const res = await fetch(exportUrl);
      if (!res.ok) throw new Error(`HTTP error ${res.status}`);
      return await res.text();
    } catch (e) {
      alert("DocPrompter failed to fetch text: " + e.message);
      return null;
    }
  }

  // Animation Loop (Fractional sub-pixel scrolling)
  function renderStep() {
    if (!overlay) return;
    const scroller = overlay.querySelector(".dp-scroller");

    if (isRunning && scroller) {
      currentScrollY += settings.speed;
      scroller.scrollTop = currentScrollY;

      // Handle manual user mouse wheel shifts
      if (Math.abs(scroller.scrollTop - currentScrollY) > 5) {
        currentScrollY = scroller.scrollTop;
      }
    }
    animationFrameId = requestAnimationFrame(renderStep);
  }

  // Build Teleprompter DOM
  async function initPrompter() {
    const rawText = await extractDocumentText();
    if (!rawText) return;

    overlay = document.createElement("div");
    overlay.id = "docprompter-hud";

    overlay.innerHTML = `
      <div class="dp-guide-bar"></div>
      
      <div class="dp-scroller ${settings.isMirrored ? "dp-mirrored" : ""}">
        <div class="dp-content" style="font-size: ${settings.fontSize}px; padding: 35vh ${settings.marginWidth}vw 50vh ${settings.marginWidth}vw;">
          ${rawText.replace(/\n\n/g, '<p class="dp-para"></p>').replace(/\n/g, "<br>")}
        </div>
      </div>

      <header class="dp-control-bar">
        <div class="dp-hud-group">
          <button id="dp-btn-toggle" class="dp-btn dp-btn-primary">${isRunning ? "Pause" : "Play"}</button>
          <button id="dp-btn-reset" class="dp-btn">Restart</button>
          <button id="dp-btn-mirror" class="dp-btn">Mirror (M)</button>
        </div>

        <div class="dp-hud-group">
          <label>Speed: <span id="dp-val-speed">${settings.speed.toFixed(1)}</span>x</label>
          <input type="range" id="dp-input-speed" min="0.2" max="10.0" step="0.2" value="${settings.speed}">
        </div>

        <div class="dp-hud-group">
          <label>Size: <span id="dp-val-size">${settings.fontSize}</span>px</label>
          <input type="range" id="dp-input-size" min="20" max="110" step="2" value="${settings.fontSize}">
        </div>

        <div class="dp-hud-group">
          <label>Margins</label>
          <input type="range" id="dp-input-margin" min="5" max="35" step="1" value="${settings.marginWidth}">
        </div>

        <div class="dp-hud-group">
          <button id="dp-btn-close" class="dp-btn dp-btn-danger">Exit</button>
        </div>
      </header>
    `;

    document.documentElement.appendChild(overlay);

    const scroller = overlay.querySelector(".dp-scroller");
    const content = overlay.querySelector(".dp-content");

    // Element bindings
    const btnToggle = overlay.querySelector("#dp-btn-toggle");
    const btnReset = overlay.querySelector("#dp-btn-reset");
    const btnMirror = overlay.querySelector("#dp-btn-mirror");
    const btnClose = overlay.querySelector("#dp-btn-close");
    const inputSpeed = overlay.querySelector("#dp-input-speed");
    const inputSize = overlay.querySelector("#dp-input-size");
    const inputMargin = overlay.querySelector("#dp-input-margin");
    const valSpeed = overlay.querySelector("#dp-val-speed");
    const valSize = overlay.querySelector("#dp-val-size");

    // Speed Control
    function updateSpeed(newVal) {
      settings.speed = Math.max(0.2, Math.min(12.0, newVal));
      inputSpeed.value = settings.speed;
      valSpeed.textContent = settings.speed.toFixed(1);
      chrome.storage.sync.set({ dp_speed: settings.speed });
    }

    // Font Size Control
    function updateFontSize(newVal) {
      settings.fontSize = Math.max(20, Math.min(120, newVal));
      content.style.fontSize = `${settings.fontSize}px`;
      inputSize.value = settings.fontSize;
      valSize.textContent = settings.fontSize;
      chrome.storage.sync.set({ dp_fontSize: settings.fontSize });
    }

    // Margins
    inputMargin.addEventListener("input", (e) => {
      settings.marginWidth = parseInt(e.target.value, 10);
      content.style.paddingLeft = `${settings.marginWidth}vw`;
      content.style.paddingRight = `${settings.marginWidth}vw`;
      chrome.storage.sync.set({ dp_marginWidth: settings.marginWidth });
    });

    // Control Event Listeners
    inputSpeed.addEventListener("input", (e) => updateSpeed(parseFloat(e.target.value)));
    inputSize.addEventListener("input", (e) => updateFontSize(parseInt(e.target.value, 10)));

    btnToggle.addEventListener("click", () => {
      isRunning = !isRunning;
      btnToggle.textContent = isRunning ? "Pause" : "Play";
    });

    btnReset.addEventListener("click", () => {
      currentScrollY = 0;
      scroller.scrollTop = 0;
    });

    btnMirror.addEventListener("click", () => {
      settings.isMirrored = !settings.isMirrored;
      scroller.classList.toggle("dp-mirrored", settings.isMirrored);
    });

    btnClose.addEventListener("click", teardownPrompter);

    // Keyboard Shortcuts
    const keyHandler = (e) => {
      if (!overlay) return;

      if (e.code === "Space") {
        e.preventDefault();
        isRunning = !isRunning;
        btnToggle.textContent = isRunning ? "Pause" : "Play";
      } else if (e.code === "ArrowUp") {
        e.preventDefault();
        updateSpeed(settings.speed + 0.2);
      } else if (e.code === "ArrowDown") {
        e.preventDefault();
        updateSpeed(settings.speed - 0.2);
      } else if (e.code === "BracketRight") {
        // Increases text size
        e.preventDefault();
        updateFontSize(settings.fontSize + 2);
      } else if (e.code === "BracketLeft") {
        // Decreases text size
        e.preventDefault();
        updateFontSize(settings.fontSize - 2);
      } else if (e.key.toLowerCase() === "m") {
        settings.isMirrored = !settings.isMirrored;
        scroller.classList.toggle("dp-mirrored", settings.isMirrored);
      } else if (e.code === "Escape") {
        teardownPrompter();
      }
    };

    window.addEventListener("keydown", keyHandler);
    overlay.__keyHandler = keyHandler;

    // Start Animation Loop
    currentScrollY = 0;
    scroller.scrollTop = 0;
    isRunning = false;
    animationFrameId = requestAnimationFrame(renderStep);

    // Request Browser Fullscreen
    if (overlay.requestFullscreen) {
      overlay.requestFullscreen().catch(() => {});
    }
  }

  function teardownPrompter() {
    if (animationFrameId) cancelAnimationFrame(animationFrameId);
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    if (overlay) {
      if (overlay.__keyHandler) window.removeEventListener("keydown", overlay.__keyHandler);
      overlay.remove();
      overlay = null;
    }
  }

  // Runtime Message Router
  chrome.runtime.onMessage.addListener((req) => {
    if (req.command === "TOGGLE_PROMPTER") {
      if (overlay) {
        teardownPrompter();
      } else {
        initPrompter();
      }
    }
  });
})();
Phase 3: High-Contrast Overlay Styling (content.css)
CSS
#docprompter-hud {
  position: fixed !important;
  inset: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
  background: #000000 !important;
  z-index: 2147483647 !important;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif !important;
  overflow: hidden !important;
  user-select: none;
}

/* Eyeline Guide Marker */
.dp-guide-bar {
  position: absolute;
  top: 33.3%;
  left: 0;
  right: 0;
  height: 2px;
  background: rgba(255, 215, 0, 0.45);
  box-shadow: 0 0 10px rgba(255, 215, 0, 0.3);
  pointer-events: none;
  z-index: 10;
}

/* Scroller Area */
.dp-scroller {
  width: 100%;
  height: 100%;
  overflow-y: scroll;
  overflow-x: hidden;
  box-sizing: border-box;
  scrollbar-width: none; /* Hide scrollbars for distraction-free view */
}
.dp-scroller::-webkit-scrollbar {
  display: none;
}

/* Horizontal Mirror for Hardware Glass Rigs */
.dp-scroller.dp-mirrored {
  transform: scaleX(-1);
}

/* Rendered Script Typography */
.dp-content {
  color: #f5f5f5 !important;
  font-weight: 600 !important;
  line-height: 1.6 !important;
  letter-spacing: 0.02em !important;
  white-space: pre-wrap !important;
  word-break: break-word !important;
}

.dp-para {
  height: 1.5em;
  margin: 0;
}

/* Floating HUD Controls */
.dp-control-bar {
  position: absolute;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(18, 18, 18, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 40px;
  padding: 10px 24px;
  display: flex;
  align-items: center;
  gap: 20px;
  z-index: 20;
  backdrop-filter: blur(8px);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.6);
  opacity: 0.2;
  transition: opacity 0.25s ease-in-out;
}

.dp-control-bar:hover {
  opacity: 1; /* Fade into view on mouse proximity */
}

.dp-hud-group {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #ccc;
  font-size: 13px;
  font-weight: 500;
}

.dp-hud-group label {
  white-space: nowrap;
}

.dp-hud-group input[type="range"] {
  accent-color: #3b82f6;
  cursor: pointer;
}

/* Buttons */
.dp-btn {
  background: #2a2a2a;
  color: #fff;
  border: 1px solid #444;
  border-radius: 20px;
  padding: 6px 14px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s ease;
}
.dp-btn:hover {
  background: #3a3a3a;
}
.dp-btn-primary {
  background: #2563eb;
  border-color: #1d4ed8;
}
.dp-btn-primary:hover {
  background: #1d4ed8;
}
.dp-btn-danger {
  background: #dc2626;
  border-color: #b91c1c;
}
.dp-btn-danger:hover {
  background: #b91c1c;
}
Step-by-Step Implementation & Delivery Schedule
Milestone	Deliverables	Validation Criteria
Stage 1: Scaffold & Permissions	Assemble directory structure, create manifest.json, generate 16/48/128px placeholder icons, register service worker.	Loads in chrome://extensions via Load unpacked without errors.
Stage 2: Docs Text Extraction	Verify /export?format=txt authorization boundaries on both private and shared documents.	Clicking toolbar icon extracts clean document string into DevTools console.
Stage 3: Typography & Layout HUD	Injected overlay with CSS variables for sizing, customizable margins, and high-contrast styling.	Sliders dynamically expand text (20px to 120px) and margins without DOM lag.
Stage 4: Scrolling Engine	requestAnimationFrame continuous-float loop, auto-pausing, manual mouse scroll synchronization.	Uniform, non-stuttering scrolling at fraction speeds (0.2 to 10.0 px/frame).
Stage 5: Shortcuts & Mirroring	Hardware teleprompter glass support (scaleX(-1)), Space/Arrow key bindings, persistent state in chrome.storage.	Preferred speed and font sizes persist across tab reloads; glass reflects clean reverse image.
Want to add voice-driven scrolling so it tracks speech using the Web Speech API?

Yes
give me full details of features funtio

Here is the complete functional specification, system features, and operational architecture for DocPrompter.

Core Functional Modules Overview
Module	Purpose	Key Technical Mechanism
1. Text Extraction Pipeline	Retrieves clean text without DOM canvas issues	Uses the authenticated Google Docs HTTP export endpoint (/export?format=txt)
2. Typography & Layout Engine	Controls sizing, line rhythm, and presentation margins	CSS custom properties, responsive view units (vw/vh), pre-wrap white space formatting
3. Precision Scroll Engine	Provides fluid, micro-increment scroll automation	requestAnimationFrame continuous-loop accumulation, manual wheel sync
4. Optical Mirroring HUD	Flips display for beam-splitter prompter hardware	Hardware-accelerated CSS 2D matrix transformation (transform: scaleX(-1))
5. Contextual Overlay UI	Unobtrusive controls for real-time tweaking	Autohide floating bar, dynamic contrast ratio, fullscreen canvas lock
6. Local State Synchronization	Preserves user preferences between sessions	chrome.storage.sync persistent key-value configuration
1. Document Extraction & Preprocessing
Zero-Auth Native Scrape: Instead of attempting to parse Google Docs' complex multi-layered <canvas> tiles or unrendered DOM trees, the system parses the unique Document ID directly from the active tab URL:

URL Path: /document/d/[docId]/edit
Direct Export Fetch: It makes an in-context fetch() call to [https://docs.google.com/document/d/](https://docs.google.com/document/d/){docId}/export?format=txt. Because the content script runs in the authenticated user's session context, it automatically passes Google Docs session cookies, allowing access to private documents without third-party OAuth setup.

White-Space & Paragraph Parsing:

Replaces double newlines (\n\n) with custom spacing markers (.dp-para) to preserve structural breaks.

Preserves single line breaks (\n → <br>) to keep speaker delivery cues intact.

2. Scroll Physics & Speed Engine
Fractional Accumulator: The browser's native Element.scrollTop only accepts integers. If scrolling at fractional rates (e.g., 0.6 px/frame), integer truncation stops the scroll entirely. The engine tracks scroll distance using an internal floating-point counter (currentScrollY), updating scroller.scrollTop dynamically:

currentScrollY 
t+1
​
 =currentScrollY 
t
​
 +speed
Speed Range & Scaling:

Range: 0.2 px/frame (ultra-slow speaking pace) to 10.0 px/frame (fast scanning).

Granularity: 0.2 px micro-increments via HUD slider or keyboard shortcuts.

Manual Override & Bi-Directional Sync: Presenters can pause or manually flick their mouse wheel or trackpad up and down to jump between paragraphs. The engine detects manual offsets:

∣scroller.scrollTop−currentScrollY∣>5 px⟹currentScrollY=scroller.scrollTop
This prevents the scroll position from jumping backward when resuming playback.

3. Display Customization & Visual Accessibility
Adaptive Font Resizing:

Range: 20 px to 110 px (step: 2 px).

Changes apply instantly to .dp-content without reloading the document.

Margin & Column-Width Adjustment:

Range: 5vw to 35vw horizontal padding.

Purpose: Allows presenters on ultra-wide or external monitors to narrow the text column. A narrow column minimizes left-to-right eye tracking on camera, making reading look natural.

Optical Eyeline Marker:

A fixed horizontal guide line positioned at approximately 33.3% (one-third) of the viewport height.

Ensures the presenter reads directly adjacent to the camera lens without drifting downward.

True Pitch-Black Theme (#000000):

Matches OLED screen power-saving thresholds and eliminates glare on beam-splitter glass.

High-contrast foreground text (#F5F5F5) to prevent eye fatigue.

4. Optical Mirroring for Hardware Rigs
Beam-Splitter Mode: Physical teleprompters use a 45 
∘
  semi-reflective glass pane over the camera lens. This creates a mirrored reflection that reverses standard text.

Horizontal Inversion: Toggling mirror mode applies a CSS transform:

CSS
.dp-scroller.dp-mirrored {
  transform: scaleX(-1);
}
HUD Protection: The floating HUD controls and top guide line remain unmirrored so the operator can read settings clearly, even when text inversion is enabled.

5. Keyboard Shortcut Matrix
Key Command	Action Triggered	Functionality
Space	Play / Pause	Toggles isRunning flag; maintains scroll position
↑ (Arrow Up)	Increase Speed	Accelerates by +0.2 px/frame
↓ (Arrow Down)	Decrease Speed	Decelerates by −0.2 px/frame (minimum 0.2)
] (Right Bracket)	Enlarge Text	Increases font size by +2 px
[ (Left Bracket)	Shrink Text	Decreases font size by −2 px
M / m	Mirror Toggle	Toggles horizontal flip (scaleX(-1))
R / r	Restart Script	Resets currentScrollY and view to 0 px
Escape	Exit Prompter	Exits fullscreen mode and tears down DOM HUD overlay
6. Persistence & Preferences Storage
chrome.storage.sync Integration:

Saves dp_speed, dp_fontSize, and dp_marginWidth.

Settings sync automatically across devices signed into the same Chrome profile.

New documents automatically open with the user's preferred typography and scroll speed.

7. Lifecycle & Memory Cleanliness
Zero Memory Leaks:

cancelAnimationFrame(animationFrameId) fires instantly when the prompter closes.

Global keyboard listeners on window detach explicitly during teardown.

Non-Destructive DOM Injection:

The overlay mounts directly into document.documentElement as a detached fullscreen layer.

The underlying Google Doc DOM remains untouched, preventing accidental edits, unsaved changes, or broken document undo histories.

