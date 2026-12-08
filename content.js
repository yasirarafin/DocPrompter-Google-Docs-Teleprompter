(() => {
  if (window.__DOC_PROMPTER_INITIALIZED__) return;
  window.__DOC_PROMPTER_INITIALIZED__ = true;

  // ---------------------------------------------------------------------------
  // State & Settings
  // ---------------------------------------------------------------------------
  let overlay = null;
  let animationFrameId = null;
  let isRunning = false;
  let currentScrollY = 0;
  let toastTimer = null;
  let mouseIdleTimer = null;

  const settings = {
    speed: 2.0,       // px per frame (0.2 to 10.0)
    fontSize: 48,     // px (20 to 120)
    marginWidth: 20,  // vw (5 to 35)
    isMirrored: false,
    showGuide: true
  };

  // Restore stored preferences
  if (chrome?.storage?.sync) {
    chrome.storage.sync.get(["dp_speed", "dp_fontSize", "dp_marginWidth", "dp_isMirrored", "dp_showGuide"], (data) => {
      if (data.dp_speed !== undefined) settings.speed = parseFloat(data.dp_speed);
      if (data.dp_fontSize !== undefined) settings.fontSize = parseInt(data.dp_fontSize, 10);
      if (data.dp_marginWidth !== undefined) settings.marginWidth = parseInt(data.dp_marginWidth, 10);
      if (data.dp_isMirrored !== undefined) settings.isMirrored = Boolean(data.dp_isMirrored);
      if (data.dp_showGuide !== undefined) settings.showGuide = Boolean(data.dp_showGuide);
    });
  }

  // ---------------------------------------------------------------------------
  // ---------------------------------------------------------------------------
  // Google Docs Cursor Position Detection
  // ---------------------------------------------------------------------------
  function getCursorScrollRatio() {
    const editor = document.querySelector(".kix-appview-editor");
    const caret = document.querySelector(".kix-cursor-caret");
    if (!editor || !caret) return null;

    const editorRect = editor.getBoundingClientRect();
    const caretRect = caret.getBoundingClientRect();
    if (caretRect.height <= 0 || editor.scrollHeight <= 0) return null;

    const docY = editor.scrollTop + (caretRect.top - editorRect.top);
    const ratio = docY / editor.scrollHeight;
    return Math.max(0, Math.min(1, ratio));
  }

  // ---------------------------------------------------------------------------
  // Document Text & Rich-Text Extraction
  // ---------------------------------------------------------------------------
  function getDocId() {
    const match = window.location.pathname.match(/\/d\/([a-zA-Z0-9-_]+)/);
    return match ? match[1] : null;
  }

  async function fetchDocumentContent() {
    const docId = getDocId();
    if (!docId) {
      alert("DocPrompter: No Google Document ID detected in URL.");
      return null;
    }

    // Try HTML export first for rich text preservation
    try {
      const htmlUrl = `https://docs.google.com/document/d/${docId}/export?format=html`;
      const res = await fetch(htmlUrl);
      if (res.ok) {
        const rawHtml = await res.text();
        return sanitizeAndProcessHtml(rawHtml);
      }
    } catch (err) {
      console.warn("DocPrompter: HTML export failed, falling back to plain text:", err);
    }

    // Fallback: Plain text export
    try {
      const txtUrl = `https://docs.google.com/document/d/${docId}/export?format=txt`;
      const res = await fetch(txtUrl);
      if (res.ok) {
        const rawTxt = await res.text();
        return `<p>${rawTxt.replace(/\n\n/g, "</p><p>").replace(/\n/g, "<br>")}</p>`;
      }
    } catch (err) {
      console.error("DocPrompter: Text export failed:", err);
    }

    alert("DocPrompter: Unable to export document text. Please verify you are logged into Google Docs.");
    return null;
  }

  // Check if a color string is too dark for OLED black background
  function isColorTooDark(colorStr) {
    if (!colorStr) return true;
    colorStr = colorStr.trim().toLowerCase();
    if (colorStr === "#000" || colorStr === "#000000" || colorStr === "black") return true;

    // Check rgb(r, g, b)
    const rgbMatch = colorStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (rgbMatch) {
      const r = parseInt(rgbMatch[1], 10);
      const g = parseInt(rgbMatch[2], 10);
      const b = parseInt(rgbMatch[3], 10);
      // Relative luminance formula
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      return lum < 0.35; // Too dark to read on black
    }

    // Check hex #rrggbb
    const hexMatch = colorStr.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    if (hexMatch) {
      const r = parseInt(hexMatch[1], 16);
      const g = parseInt(hexMatch[2], 16);
      const b = parseInt(hexMatch[3], 16);
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      return lum < 0.35;
    }

    return false;
  }

  function sanitizeAndProcessHtml(rawHtml) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawHtml, "text/html");

    // Remove scripts, styles, links, and meta elements
    const unwanted = doc.querySelectorAll("script, style, link, meta, title");
    unwanted.forEach(el => el.remove());

    const body = doc.body;
    if (!body) return "";

    // Process all elements to remove light backgrounds and dark text colors
    const allElements = body.querySelectorAll("*");
    allElements.forEach(el => {
      // Strip intrusive background styles
      if (el.style.backgroundColor) {
        el.style.backgroundColor = "transparent";
      }
      if (el.style.background) {
        el.style.background = "transparent";
      }

      // Check text color contrast
      if (el.style.color && isColorTooDark(el.style.color)) {
        el.style.color = "inherit";
      }

      // Remove fixed font-size so prompter HUD controls sizing uniformly
      if (el.style.fontSize) {
        el.style.fontSize = "";
      }
      if (el.style.fontFamily) {
        el.style.fontFamily = "inherit";
      }
    });

    return body.innerHTML;
  }

  // ---------------------------------------------------------------------------
  // Floating Toast Notification
  // ---------------------------------------------------------------------------
  function showToast(message) {
    if (!overlay) return;
    let toast = overlay.querySelector("#dp-status-toast");
    if (!toast) return;

    toast.textContent = message;
    toast.classList.add("dp-toast-show");

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove("dp-toast-show");
    }, 1200);
  }

  // ---------------------------------------------------------------------------
  // Teleprompter Engine & Overlay
  // ---------------------------------------------------------------------------
  async function launchPrompter(startFromCursor = false) {
    if (overlay) return;

    const cursorRatio = startFromCursor ? getCursorScrollRatio() : null; // Already active

    const contentHtml = await fetchDocumentContent();
    if (!contentHtml) return;

    overlay = document.createElement("div");
    overlay.id = "docprompter-hud";

    overlay.innerHTML = `
      <div id="dp-status-toast"></div>
      <div class="dp-guide-bar ${settings.showGuide ? "" : "dp-hidden"}"></div>
      
      <div class="dp-scroller ${settings.isMirrored ? "dp-mirrored" : ""}">
        <div class="dp-content" style="font-size: ${settings.fontSize}px; padding: 34vh ${settings.marginWidth}vw 50vh ${settings.marginWidth}vw;">
          ${contentHtml}
        </div>
      </div>

      <nav class="dp-control-bar" aria-label="Teleprompter Controls">
        <div class="dp-hud-group">
          <button id="dp-btn-play" class="dp-btn dp-btn-primary" title="Play / Pause (Space)">
            <span id="dp-icon-play">${isRunning ? "⏸" : "▶"}</span>
            <span id="dp-label-play">${isRunning ? "Pause" : "Play"}</span>
          </button>
          <button id="dp-btn-restart" class="dp-btn" title="Restart from Top (R)">↺ Restart</button>
          <button id="dp-btn-mirror" class="dp-btn ${settings.isMirrored ? "dp-btn-active" : ""}" title="Mirror for Beam-Splitter Glass (M)">🪞 Mirror</button>
          <button id="dp-btn-guide" class="dp-btn ${settings.showGuide ? "dp-btn-active" : ""}" title="Toggle Eyeline Guide (G)">👁 Guide</button>
        </div>

        <div class="dp-hud-divider"></div>

        <div class="dp-hud-group">
          <label for="dp-slider-speed" title="Adjust Speed (↑ / ↓)">Speed: <span class="dp-hud-val" id="dp-val-speed">${settings.speed.toFixed(1)}x</span></label>
          <input type="range" id="dp-slider-speed" min="0.2" max="10.0" step="0.2" value="${settings.speed}">
        </div>

        <div class="dp-hud-group">
          <label for="dp-slider-size" title="Adjust Font Size ([ / ])">Size: <span class="dp-hud-val" id="dp-val-size">${settings.fontSize}px</span></label>
          <input type="range" id="dp-slider-size" min="20" max="120" step="2" value="${settings.fontSize}">
        </div>

        <div class="dp-hud-group">
          <label for="dp-slider-margin" title="Adjust Column Margins">Margin: <span class="dp-hud-val" id="dp-val-margin">${settings.marginWidth}vw</span></label>
          <input type="range" id="dp-slider-margin" min="5" max="35" step="1" value="${settings.marginWidth}">
        </div>

        <div class="dp-hud-divider"></div>

        <div class="dp-hud-group">
          <button id="dp-btn-exit" class="dp-btn dp-btn-danger" title="Exit Teleprompter (Esc)">✕ Exit</button>
        </div>
      </nav>
    `;

    document.documentElement.appendChild(overlay);

    const scroller = overlay.querySelector(".dp-scroller");
    const content = overlay.querySelector(".dp-content");
    const guideBar = overlay.querySelector(".dp-guide-bar");

    // HUD Elements
    const btnPlay = overlay.querySelector("#dp-btn-play");
    const iconPlay = overlay.querySelector("#dp-icon-play");
    const labelPlay = overlay.querySelector("#dp-label-play");
    const btnRestart = overlay.querySelector("#dp-btn-restart");
    const btnMirror = overlay.querySelector("#dp-btn-mirror");
    const btnGuide = overlay.querySelector("#dp-btn-guide");
    const btnExit = overlay.querySelector("#dp-btn-exit");

    const sliderSpeed = overlay.querySelector("#dp-slider-speed");
    const sliderSize = overlay.querySelector("#dp-slider-size");
    const sliderMargin = overlay.querySelector("#dp-slider-margin");

    const valSpeed = overlay.querySelector("#dp-val-speed");
    const valSize = overlay.querySelector("#dp-val-size");
    const valMargin = overlay.querySelector("#dp-val-margin");

    // --- Control Handlers ---
    function setRunning(running) {
      isRunning = running;
      if (isRunning) {
        iconPlay.textContent = "⏸";
        labelPlay.textContent = "Pause";
        showToast("Playing");
      } else {
        iconPlay.textContent = "▶";
        labelPlay.textContent = "Play";
        showToast("Paused");
      }
    }

    function updateSpeed(newSpeed, triggerToast = false) {
      settings.speed = Math.max(0.2, Math.min(10.0, Math.round(newSpeed * 10) / 10));
      sliderSpeed.value = settings.speed;
      valSpeed.textContent = `${settings.speed.toFixed(1)}x`;
      chrome?.storage?.sync?.set({ dp_speed: settings.speed });
      if (triggerToast) showToast(`Speed: ${settings.speed.toFixed(1)}x`);
    }

    function updateFontSize(newSize, triggerToast = false) {
      settings.fontSize = Math.max(20, Math.min(120, newSize));
      content.style.fontSize = `${settings.fontSize}px`;
      sliderSize.value = settings.fontSize;
      valSize.textContent = `${settings.fontSize}px`;
      chrome?.storage?.sync?.set({ dp_fontSize: settings.fontSize });
      if (triggerToast) showToast(`Font Size: ${settings.fontSize}px`);
    }

    function updateMargin(newMargin) {
      settings.marginWidth = Math.max(5, Math.min(35, newMargin));
      content.style.paddingLeft = `${settings.marginWidth}vw`;
      content.style.paddingRight = `${settings.marginWidth}vw`;
      sliderMargin.value = settings.marginWidth;
      valMargin.textContent = `${settings.marginWidth}vw`;
      chrome?.storage?.sync?.set({ dp_marginWidth: settings.marginWidth });
    }

    function toggleMirror() {
      settings.isMirrored = !settings.isMirrored;
      scroller.classList.toggle("dp-mirrored", settings.isMirrored);
      btnMirror.classList.toggle("dp-btn-active", settings.isMirrored);
      chrome?.storage?.sync?.set({ dp_isMirrored: settings.isMirrored });
      showToast(settings.isMirrored ? "Mirror Mode ON" : "Mirror Mode OFF");
    }

    function toggleGuide() {
      settings.showGuide = !settings.showGuide;
      guideBar.classList.toggle("dp-hidden", !settings.showGuide);
      btnGuide.classList.toggle("dp-btn-active", settings.showGuide);
      chrome?.storage?.sync?.set({ dp_showGuide: settings.showGuide });
      showToast(settings.showGuide ? "Guide ON" : "Guide OFF");
    }

    // --- Event Listeners for UI ---
    btnPlay.addEventListener("click", () => setRunning(!isRunning));
    
    let initialScrollY = 0;

    btnRestart.addEventListener("click", () => {
      currentScrollY = initialScrollY;
      scroller.scrollTop = initialScrollY;
      showToast(initialScrollY > 0 ? "Rewound to Cursor" : "Rewound to Top");
    });

    btnMirror.addEventListener("click", toggleMirror);
    btnGuide.addEventListener("click", toggleGuide);
    btnExit.addEventListener("click", teardownPrompter);

    sliderSpeed.addEventListener("input", (e) => updateSpeed(parseFloat(e.target.value)));
    sliderSize.addEventListener("input", (e) => updateFontSize(parseInt(e.target.value, 10)));
    sliderMargin.addEventListener("input", (e) => updateMargin(parseInt(e.target.value, 10)));

    // Sync manual scrolling (mouse wheel or trackpad)
    scroller.addEventListener("scroll", () => {
      if (Math.abs(scroller.scrollTop - currentScrollY) > 5) {
        currentScrollY = scroller.scrollTop;
      }
    }, { passive: true });

    // Idle Mouse Timer: Hide cursor and control bar when playing
    function resetMouseIdle() {
      if (!overlay) return;
      overlay.classList.remove("dp-cursor-hidden");
      if (mouseIdleTimer) clearTimeout(mouseIdleTimer);
      if (isRunning) {
        mouseIdleTimer = setTimeout(() => {
          if (overlay && isRunning) {
            overlay.classList.add("dp-cursor-hidden");
          }
        }, 2500);
      }
    }
    overlay.addEventListener("mousemove", resetMouseIdle);

    // Keyboard Shortcuts
    const keyHandler = (e) => {
      if (!overlay) return;

      // Ignore when focused inside input elements
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) {
        if (e.code === "Escape") {
          e.target.blur();
        }
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        setRunning(!isRunning);
        resetMouseIdle();
      } else if (e.code === "ArrowUp") {
        e.preventDefault();
        updateSpeed(settings.speed + 0.2, true);
      } else if (e.code === "ArrowDown") {
        e.preventDefault();
        updateSpeed(settings.speed - 0.2, true);
      } else if (e.code === "BracketRight") {
        e.preventDefault();
        updateFontSize(settings.fontSize + 2, true);
      } else if (e.code === "BracketLeft") {
        e.preventDefault();
        updateFontSize(settings.fontSize - 2, true);
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        toggleMirror();
      } else if (e.key.toLowerCase() === "g") {
        e.preventDefault();
        toggleGuide();
      } else if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        currentScrollY = initialScrollY;
        scroller.scrollTop = initialScrollY;
        showToast(initialScrollY > 0 ? "Rewound to Cursor" : "Rewound to Top");
      } else if (e.code === "Escape") {
        e.preventDefault();
        teardownPrompter();
      }
    };

    window.addEventListener("keydown", keyHandler, true);
    overlay.__keyHandler = keyHandler;

    // --- Smooth Animation Step ---
    function renderStep() {
      if (!overlay) return;

      if (isRunning && scroller) {
        // Increment fractional scroll distance
        currentScrollY += settings.speed;
        scroller.scrollTop = currentScrollY;

        // Auto-pause at bottom
        if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 5) {
          setRunning(false);
          showToast("End of Document");
        }
      }

      animationFrameId = requestAnimationFrame(renderStep);
    }

    // Initialize position and loop
    if (cursorRatio !== null) {
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      initialScrollY = Math.round(cursorRatio * maxScroll);
    }
    currentScrollY = initialScrollY;
    scroller.scrollTop = initialScrollY;
    isRunning = false;
    animationFrameId = requestAnimationFrame(renderStep);

    // Request fullscreen mode
    if (overlay.requestFullscreen) {
      overlay.requestFullscreen().catch(() => {});
    }

    showToast("Press Space to Start");
  }

  // ---------------------------------------------------------------------------
  // Teardown Prompter
  // ---------------------------------------------------------------------------
  function teardownPrompter() {
    if (animationFrameId) {
      cancelAnimationFrame(animationFrameId);
      animationFrameId = null;
    }
    if (mouseIdleTimer) {
      clearTimeout(mouseIdleTimer);
      mouseIdleTimer = null;
    }
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }

    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }

    if (overlay) {
      if (overlay.__keyHandler) {
        window.removeEventListener("keydown", overlay.__keyHandler, true);
      }
      overlay.remove();
      overlay = null;
    }
    isRunning = false;
  }

  function togglePrompter(startFromCursor = false) {
    if (overlay) {
      teardownPrompter();
    } else {
      launchPrompter(startFromCursor);
    }
  }

  // ---------------------------------------------------------------------------
  // Floating On-Page Launch Button in Google Docs
  // ---------------------------------------------------------------------------
  function injectFloatingButton() {
    if (document.getElementById("docprompter-float-trigger")) return;

    const container = document.createElement("div");
    container.id = "docprompter-float-trigger";
    container.innerHTML = `
      <button type="button" class="dp-trigger-btn dp-trigger-top" title="Start Teleprompter from Top">
        <span class="dp-icon-cam">🎬</span>
        <span>Teleprompter</span>
      </button>
      <span class="dp-trigger-divider"></span>
      <button type="button" class="dp-trigger-btn dp-trigger-cursor" title="Start Teleprompter from Cursor">
        <span>📍 From Cursor</span>
      </button>
    `;

    container.querySelector(".dp-trigger-top").addEventListener("click", (e) => {
      e.stopPropagation();
      togglePrompter(false);
    });

    container.querySelector(".dp-trigger-cursor").addEventListener("click", (e) => {
      e.stopPropagation();
      togglePrompter(true);
    });

    document.documentElement.appendChild(container);
  }

  // Attempt button injection once DOM is ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectFloatingButton);
  } else {
    injectFloatingButton();
  }

  // Handle SPA navigation / URL changes
  setInterval(() => {
    if (!document.getElementById("docprompter-float-trigger")) {
      injectFloatingButton();
    }
  }, 2000);

  // ---------------------------------------------------------------------------
  // Message Listener (from Background Service Worker)
  // ---------------------------------------------------------------------------
  if (chrome?.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((req, sender, sendResponse) => {
      if (req.command === "TOGGLE_PROMPTER") {
        togglePrompter();
        sendResponse({ success: true, active: !!overlay });
      }
    });
  }
})();
