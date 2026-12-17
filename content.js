(() => {
  if (window.__DOC_PROMPTER_INITIALIZED__) return;
  window.__DOC_PROMPTER_INITIALIZED__ = true;

  // ---------------------------------------------------------------------------
  // State & Settings
  // ---------------------------------------------------------------------------
  let overlay = null;
  let isLaunching = false;
  let animationFrameId = null;
  let lastFrameTime = 0;
  let isRunning = false;
  let currentScrollY = 0;
  let cachedMaxScroll = 0;
  let toastTimer = null;
  let mouseIdleTimer = null;
  let lastCursorContext = null;
  let pendingCursorContext = null;
  let cleanupListeners = [];

  const settings = {
    speed: 2.0,       // px per 60Hz frame (0.2 to 10.0)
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
  function findLocalCaretElement() {
    const cursors = Array.from(document.querySelectorAll(".kix-cursor"));
    for (const cursor of cursors) {
      const nameEl = cursor.querySelector(".kix-cursor-name");
      if (nameEl && nameEl.textContent && nameEl.textContent.trim().length > 0) {
        continue; // Skip collaborator cursors
      }
      const caret = cursor.querySelector(".kix-cursor-caret");
      if (caret && caret.getBoundingClientRect().height > 0) {
        return caret;
      }
      if (cursor.getBoundingClientRect().height > 0) {
        return cursor;
      }
    }

    const fallbackCaret = document.querySelector(".kix-cursor-caret");
    if (fallbackCaret && fallbackCaret.getBoundingClientRect().height > 0) {
      return fallbackCaret;
    }
    return null;
  }

  function extractAccessibleCaretText(caretRect) {
    // 1. Check DOM lineviews if Google Docs accessibility/DOM mode is active
    const lineViews = document.querySelectorAll(".kix-lineview");
    if (lineViews.length > 0 && caretRect) {
      let bestLine = null;
      let bestDist = Infinity;
      for (const line of lineViews) {
        const rect = line.getBoundingClientRect();
        if (rect.height <= 0) continue;
        const centerY = rect.top + rect.height / 2;
        const caretCenterY = caretRect.top + caretRect.height / 2;
        const dist = Math.abs(centerY - caretCenterY);
        if (dist < bestDist) {
          bestDist = dist;
          bestLine = line;
        }
      }
      if (bestLine && bestDist < caretRect.height * 2) {
        const text = bestLine.textContent.replace(/\u200B/g, "").replace(/\s+/g, " ").trim();
        if (text.length >= 8) return text.slice(0, 80);
      }
    }

    // 2. Check Google Docs IME/accessibility iframe buffer
    try {
      const imeFrame = document.querySelector(".docs-texteventtarget-iframe");
      const imeDoc = imeFrame?.contentDocument;
      if (imeDoc) {
        const editable = imeDoc.querySelector('[contenteditable="true"]') || imeDoc.body;
        const text = editable?.textContent?.replace(/\u200B/g, "").replace(/\s+/g, " ").trim();
        if (text && text.length >= 10) {
          return text.slice(0, 80);
        }
      }
    } catch (_) {
      // Ignore cross-origin or restricted iframe access
    }

    return null;
  }

  function captureCursorContext() {
    const editor = document.querySelector(".kix-appview-editor");
    const caret = findLocalCaretElement();
    if (!editor || !caret) return null;

    const editorRect = editor.getBoundingClientRect();
    const caretRect = caret.getBoundingClientRect();
    if (caretRect.height <= 0 || editor.scrollHeight <= 0) return null;

    // Prefer page-content bounds (excluding outer grey canvas and page margins)
    let ratio = null;
    const pages = Array.from(editor.querySelectorAll(".kix-page-paginated"));
    if (pages.length > 0) {
      let totalContentHeight = 0;
      let accumulatedY = 0;
      let matched = false;

      for (const page of pages) {
        const rect = page.getBoundingClientRect();
        if (rect.height <= 0) continue;
        const marginPx = Math.min(96, rect.height * 0.09);
        const contentTop = rect.top + marginPx;
        const contentBottom = rect.bottom - marginPx;
        const contentHeight = Math.max(1, contentBottom - contentTop);

        if (!matched && caretRect.top <= rect.bottom) {
          const offsetInPage = Math.max(0, Math.min(contentHeight, caretRect.top - contentTop));
          accumulatedY += offsetInPage;
          matched = true;
        } else if (!matched) {
          accumulatedY += contentHeight;
        }
        totalContentHeight += contentHeight;
      }

      if (matched && totalContentHeight > 0) {
        ratio = accumulatedY / totalContentHeight;
      }
    }

    if (ratio === null) {
      const docY = editor.scrollTop + (caretRect.top - editorRect.top);
      ratio = docY / editor.scrollHeight;
    }

    const clampedRatio = Math.max(0, Math.min(1, ratio));
    const textSnippet = extractAccessibleCaretText(caretRect);

    return {
      ratio: clampedRatio,
      textSnippet,
      timestamp: Date.now()
    };
  }

  function refreshSavedCursorContext() {
    const ctx = captureCursorContext();
    if (ctx) {
      lastCursorContext = ctx;
    }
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
      return { html: null, error: "DocPrompter: No Google Document ID detected in URL." };
    }

    // Try HTML export first for rich text preservation
    try {
      const htmlUrl = `https://docs.google.com/document/d/${docId}/export?format=html`;
      const res = await fetch(htmlUrl, { cache: "no-store" });
      if (res.ok) {
        const rawHtml = await res.text();
        return { html: sanitizeAndProcessHtml(rawHtml), error: null };
      }
    } catch (err) {
      console.warn("DocPrompter: HTML export failed, falling back to plain text:", err);
    }

    // Fallback: Plain text export
    try {
      const txtUrl = `https://docs.google.com/document/d/${docId}/export?format=txt`;
      const res = await fetch(txtUrl, { cache: "no-store" });
      if (res.ok) {
        const rawTxt = await res.text();
        const escaped = rawTxt
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;");
        return {
          html: `<p>${escaped.replace(/\n\n/g, "</p><p>").replace(/\n/g, "<br>")}</p>`,
          error: null
        };
      }
    } catch (err) {
      console.error("DocPrompter: Text export failed:", err);
    }

    return {
      html: null,
      error: "DocPrompter: Unable to export document text. Please verify you are logged into Google Docs."
    };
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
  function attachGlobalKeyListeners(keyDownFn, keyUpFn) {
    const targets = [window];
    document.querySelectorAll("iframe").forEach((frame) => {
      try {
        if (frame.contentWindow && frame.contentWindow !== window) {
          targets.push(frame.contentWindow);
        }
      } catch (_) {
        // Ignore cross-origin iframes
      }
    });

    targets.forEach((target) => {
      try {
        target.addEventListener("keydown", keyDownFn, true);
        target.addEventListener("keyup", keyUpFn, true);
        cleanupListeners.push(() => {
          try {
            target.removeEventListener("keydown", keyDownFn, true);
            target.removeEventListener("keyup", keyUpFn, true);
          } catch (_) {
            // Frame may have been detached
          }
        });
      } catch (_) {
        // Ignore inaccessible frames
      }
    });
  }

  async function launchPrompter(startFromCursor = false) {
    if (overlay || isLaunching) return;
    isLaunching = true;

    let cursorContext = null;
    if (startFromCursor) {
      cursorContext = pendingCursorContext || captureCursorContext();
      if (!cursorContext && lastCursorContext && Date.now() - lastCursorContext.timestamp < 60000) {
        cursorContext = lastCursorContext;
      }
    }
    pendingCursorContext = null;

    // Create overlay immediately so fullscreen & loading feedback happen inside user gesture
    overlay = document.createElement("div");
    overlay.id = "docprompter-hud";
    overlay.tabIndex = -1;
    overlay.innerHTML = `<div class="dp-loading-state">Loading script...</div>`;

    document.documentElement.classList.add("dp-hud-open");
    document.documentElement.appendChild(overlay);

    const focusOverlay = () => {
      if (overlay) {
        try {
          overlay.focus({ preventScroll: true });
        } catch (_) {}
      }
    };
    focusOverlay();

    if (overlay.requestFullscreen) {
      overlay.requestFullscreen().catch(() => {});
    }

    // State scoped to active overlay session
    let scroller = null;
    let content = null;
    let guideBar = null;
    let iconPlay = null;
    let labelPlay = null;
    let btnMirror = null;
    let btnGuide = null;
    let sliderSpeed = null;
    let sliderSize = null;
    let sliderMargin = null;
    let valSpeed = null;
    let valSize = null;
    let valMargin = null;
    let initialScrollY = 0;
    let hasUserMoved = false;
    let userInteractingUntil = 0;

    function updateScrollMetrics() {
      if (!scroller) return;
      cachedMaxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    }

    function stopRenderLoop() {
      if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
      }
    }

    function renderStep(now) {
      animationFrameId = null;
      if (!overlay || !isRunning || !scroller) return;

      const elapsedMs = Math.min(now - lastFrameTime, 50);
      lastFrameTime = now;
      const frameFactor = elapsedMs / (1000 / 60);

      currentScrollY += settings.speed * frameFactor;

      if (currentScrollY >= cachedMaxScroll) {
        currentScrollY = cachedMaxScroll;
        scroller.scrollTop = cachedMaxScroll;
        setRunning(false);
        showToast("End of Document");
        return;
      }

      scroller.scrollTop = currentScrollY;
      animationFrameId = requestAnimationFrame(renderStep);
    }

    function startRenderLoop() {
      if (animationFrameId !== null) return;
      lastFrameTime = performance.now();
      animationFrameId = requestAnimationFrame(renderStep);
    }

    function setRunning(running) {
      if (!overlay || isLaunching) return;
      isRunning = running;
      if (isRunning) {
        hasUserMoved = true;
        if (iconPlay) iconPlay.textContent = "⏸";
        if (labelPlay) labelPlay.textContent = "Pause";
        startRenderLoop();
        showToast("Playing");
      } else {
        if (iconPlay) iconPlay.textContent = "▶";
        if (labelPlay) labelPlay.textContent = "Play";
        stopRenderLoop();
        showToast("Paused");
      }
    }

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

    function updateSpeed(newSpeed, triggerToast = false) {
      settings.speed = Math.max(0.2, Math.min(10.0, Math.round(newSpeed * 10) / 10));
      if (sliderSpeed) sliderSpeed.value = settings.speed;
      if (valSpeed) valSpeed.textContent = `${settings.speed.toFixed(1)}x`;
      chrome?.storage?.sync?.set({ dp_speed: settings.speed });
      if (triggerToast) showToast(`Speed: ${settings.speed.toFixed(1)}x`);
    }

    function updateFontSize(newSize, triggerToast = false) {
      settings.fontSize = Math.max(20, Math.min(120, newSize));
      if (content) content.style.fontSize = `${settings.fontSize}px`;
      if (sliderSize) sliderSize.value = settings.fontSize;
      if (valSize) valSize.textContent = `${settings.fontSize}px`;
      updateScrollMetrics();
      if (scroller && currentScrollY > cachedMaxScroll) {
        currentScrollY = cachedMaxScroll;
        scroller.scrollTop = cachedMaxScroll;
      }
      chrome?.storage?.sync?.set({ dp_fontSize: settings.fontSize });
      if (triggerToast) showToast(`Font Size: ${settings.fontSize}px`);
    }

    function updateMargin(newMargin) {
      settings.marginWidth = Math.max(5, Math.min(35, newMargin));
      if (content) {
        content.style.paddingLeft = `${settings.marginWidth}vw`;
        content.style.paddingRight = `${settings.marginWidth}vw`;
      }
      if (sliderMargin) sliderMargin.value = settings.marginWidth;
      if (valMargin) valMargin.textContent = `${settings.marginWidth}vw`;
      updateScrollMetrics();
      if (scroller && currentScrollY > cachedMaxScroll) {
        currentScrollY = cachedMaxScroll;
        scroller.scrollTop = cachedMaxScroll;
      }
      chrome?.storage?.sync?.set({ dp_marginWidth: settings.marginWidth });
    }

    function toggleMirror() {
      settings.isMirrored = !settings.isMirrored;
      if (scroller) scroller.classList.toggle("dp-mirrored", settings.isMirrored);
      if (btnMirror) btnMirror.classList.toggle("dp-btn-active", settings.isMirrored);
      chrome?.storage?.sync?.set({ dp_isMirrored: settings.isMirrored });
      showToast(settings.isMirrored ? "Mirror Mode ON" : "Mirror Mode OFF");
    }

    function toggleGuide() {
      settings.showGuide = !settings.showGuide;
      if (guideBar) guideBar.classList.toggle("dp-hidden", !settings.showGuide);
      if (btnGuide) btnGuide.classList.toggle("dp-btn-active", settings.showGuide);
      chrome?.storage?.sync?.set({ dp_showGuide: settings.showGuide });
      showToast(settings.showGuide ? "Guide ON" : "Guide OFF");
    }

    function getLineHeightPx() {
      if (!content) return settings.fontSize * 1.65;
      const computed = window.getComputedStyle(content).lineHeight;
      const parsed = parseFloat(computed);
      return !Number.isNaN(parsed) && parsed > 0 ? parsed : settings.fontSize * 1.65;
    }

    function stepLines(deltaLines) {
      if (!scroller) return;
      hasUserMoved = true;
      const nextY = Math.max(0, Math.min(cachedMaxScroll, currentScrollY + getLineHeightPx() * deltaLines));
      currentScrollY = nextY;
      scroller.scrollTop = nextY;
    }

    function rewindToStart() {
      if (!scroller) return;
      hasUserMoved = false;
      currentScrollY = initialScrollY;
      scroller.scrollTop = initialScrollY;
      showToast(initialScrollY > 0 ? "Rewound to Cursor" : "Rewound to Top");
    }

    function blurFocusedHudControl() {
      const active = document.activeElement;
      if (active && active !== overlay && overlay && overlay.contains(active) && typeof active.blur === "function") {
        active.blur();
      }
      focusOverlay();
    }

    // Keyboard Shortcuts (attached across window + accessible Google Docs iframes)
    const keyHandler = (e) => {
      if (!overlay) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.code === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        teardownPrompter();
        return;
      }

      if (isLaunching) return;

      if (e.code === "Space") {
        e.preventDefault();
        e.stopImmediatePropagation();
        blurFocusedHudControl();
        setRunning(!isRunning);
        resetMouseIdle();
      } else if (e.code === "ArrowUp") {
        e.preventDefault();
        e.stopImmediatePropagation();
        blurFocusedHudControl();
        stepLines(-1);
        resetMouseIdle();
      } else if (e.code === "ArrowDown") {
        e.preventDefault();
        e.stopImmediatePropagation();
        blurFocusedHudControl();
        stepLines(1);
        resetMouseIdle();
      } else if (e.code === "ArrowLeft" || e.code === "Minus" || e.code === "NumpadSubtract") {
        e.preventDefault();
        e.stopImmediatePropagation();
        blurFocusedHudControl();
        updateSpeed(settings.speed - 0.2, true);
      } else if (e.code === "ArrowRight" || e.code === "Equal" || e.code === "NumpadAdd") {
        e.preventDefault();
        e.stopImmediatePropagation();
        blurFocusedHudControl();
        updateSpeed(settings.speed + 0.2, true);
      } else if (e.code === "BracketRight") {
        e.preventDefault();
        e.stopImmediatePropagation();
        blurFocusedHudControl();
        updateFontSize(settings.fontSize + 2, true);
      } else if (e.code === "BracketLeft") {
        e.preventDefault();
        e.stopImmediatePropagation();
        blurFocusedHudControl();
        updateFontSize(settings.fontSize - 2, true);
      } else if (e.code === "KeyM" || e.key.toLowerCase() === "m") {
        e.preventDefault();
        e.stopImmediatePropagation();
        blurFocusedHudControl();
        toggleMirror();
      } else if (e.code === "KeyG" || e.key.toLowerCase() === "g") {
        e.preventDefault();
        e.stopImmediatePropagation();
        blurFocusedHudControl();
        toggleGuide();
      } else if (e.code === "KeyR" || e.key.toLowerCase() === "r") {
        e.preventDefault();
        e.stopImmediatePropagation();
        blurFocusedHudControl();
        rewindToStart();
      }
    };

    const keyUpHandler = (e) => {
      if (!overlay) return;
      if (e.code === "Space" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };

    attachGlobalKeyListeners(keyHandler, keyUpHandler);

    // Fetch document content while loading overlay is visible
    const { html: contentHtml, error } = await fetchDocumentContent();
    if (!overlay) {
      isLaunching = false;
      return; // Cancelled while loading
    }
    if (!contentHtml) {
      teardownPrompter();
      if (error) alert(error);
      return;
    }

    isLaunching = false;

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
          <button type="button" id="dp-btn-play" class="dp-btn dp-btn-primary" title="Play / Pause (Space)">
            <span id="dp-icon-play">▶</span>
            <span id="dp-label-play">Play</span>
          </button>
          <button type="button" id="dp-btn-restart" class="dp-btn" title="Restart (R)">↺ Restart</button>
          <button type="button" id="dp-btn-mirror" class="dp-btn ${settings.isMirrored ? "dp-btn-active" : ""}" title="Mirror for Beam-Splitter Glass (M)">🪞 Mirror</button>
          <button type="button" id="dp-btn-guide" class="dp-btn ${settings.showGuide ? "dp-btn-active" : ""}" title="Toggle Eyeline Guide (G)">👁 Guide</button>
        </div>

        <div class="dp-hud-divider"></div>

        <div class="dp-hud-group">
          <label for="dp-slider-speed" title="Adjust Speed (← / → or - / +)">Speed: <span class="dp-hud-val" id="dp-val-speed">${settings.speed.toFixed(1)}x</span></label>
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
          <button type="button" id="dp-btn-exit" class="dp-btn dp-btn-danger" title="Exit Teleprompter (Esc)">✕ Exit</button>
        </div>
      </nav>
    `;

    scroller = overlay.querySelector(".dp-scroller");
    content = overlay.querySelector(".dp-content");
    guideBar = overlay.querySelector(".dp-guide-bar");

    const btnPlay = overlay.querySelector("#dp-btn-play");
    iconPlay = overlay.querySelector("#dp-icon-play");
    labelPlay = overlay.querySelector("#dp-label-play");
    const btnRestart = overlay.querySelector("#dp-btn-restart");
    btnMirror = overlay.querySelector("#dp-btn-mirror");
    btnGuide = overlay.querySelector("#dp-btn-guide");
    const btnExit = overlay.querySelector("#dp-btn-exit");

    sliderSpeed = overlay.querySelector("#dp-slider-speed");
    sliderSize = overlay.querySelector("#dp-slider-size");
    sliderMargin = overlay.querySelector("#dp-slider-margin");

    valSpeed = overlay.querySelector("#dp-val-speed");
    valSize = overlay.querySelector("#dp-val-size");
    valMargin = overlay.querySelector("#dp-val-margin");

    function computeInitialScrollY(ctx) {
      if (!ctx || !scroller || !content) return 0;

      if (ctx.textSnippet) {
        const needle = ctx.textSnippet.slice(0, 36).toLowerCase();
        const blocks = content.querySelectorAll("p, h1, h2, h3, h4, h5, h6, li");
        const contentHeight = Math.max(1, content.scrollHeight);
        let bestEl = null;
        let bestRatioDiff = Infinity;

        for (const el of blocks) {
          const blockText = el.textContent.replace(/\s+/g, " ").trim().toLowerCase();
          if (blockText && blockText.includes(needle)) {
            const elRatio = el.offsetTop / contentHeight;
            const diff = Math.abs(elRatio - ctx.ratio);
            if (diff < bestRatioDiff) {
              bestRatioDiff = diff;
              bestEl = el;
            }
          }
        }

        if (bestEl) {
          const guideOffset = scroller.clientHeight * 0.333;
          const targetY = bestEl.offsetTop - guideOffset;
          return Math.max(0, Math.min(cachedMaxScroll, Math.round(targetY)));
        }
      }

      return Math.max(0, Math.min(cachedMaxScroll, Math.round(ctx.ratio * cachedMaxScroll)));
    }

    // --- Event Listeners for UI ---
    const bindHudButton = (btn, handler) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        handler();
        btn.blur();
        focusOverlay();
      });
    };

    bindHudButton(btnPlay, () => {
      setRunning(!isRunning);
      resetMouseIdle();
    });
    bindHudButton(btnRestart, rewindToStart);
    bindHudButton(btnMirror, toggleMirror);
    bindHudButton(btnGuide, toggleGuide);
    btnExit.addEventListener("click", (e) => {
      e.stopPropagation();
      teardownPrompter();
    });

    const bindHudSlider = (slider, onInput) => {
      slider.addEventListener("input", onInput);
      const releaseFocus = () => {
        slider.blur();
        focusOverlay();
      };
      slider.addEventListener("change", releaseFocus);
      slider.addEventListener("pointerup", releaseFocus);
    };

    bindHudSlider(sliderSpeed, (e) => updateSpeed(parseFloat(e.target.value)));
    bindHudSlider(sliderSize, (e) => updateFontSize(parseInt(e.target.value, 10)));
    bindHudSlider(sliderMargin, (e) => updateMargin(parseInt(e.target.value, 10)));

    // Sync manual scrolling (mouse wheel / trackpad / scrollbar) without fighting programmatic scroll
    const markUserScroll = () => {
      hasUserMoved = true;
      userInteractingUntil = performance.now() + 400;
    };
    scroller.addEventListener("wheel", markUserScroll, { passive: true });
    scroller.addEventListener("touchstart", markUserScroll, { passive: true });
    scroller.addEventListener("touchmove", markUserScroll, { passive: true });
    scroller.addEventListener("pointerdown", markUserScroll, { passive: true });

    scroller.addEventListener("scroll", () => {
      if (!isRunning || performance.now() <= userInteractingUntil) {
        currentScrollY = scroller.scrollTop;
      }
    }, { passive: true });

    // Clicking anywhere outside HUD controls keeps overlay focused for keyboard shortcuts
    overlay.addEventListener("pointerdown", (e) => {
      if (!e.target.closest(".dp-control-bar")) {
        focusOverlay();
      }
    });
    overlay.addEventListener("pointerup", () => {
      blurFocusedHudControl();
    });
    overlay.addEventListener("mousemove", resetMouseIdle);

    // Keep cachedMaxScroll & fullscreen start position accurate across viewport changes
    const handleViewportChange = () => {
      if (!overlay || !scroller) return;
      updateScrollMetrics();
      if (!hasUserMoved && cursorContext) {
        initialScrollY = computeInitialScrollY(cursorContext);
        currentScrollY = initialScrollY;
        scroller.scrollTop = initialScrollY;
      }
      focusOverlay();
    };

    document.addEventListener("fullscreenchange", handleViewportChange);
    window.addEventListener("resize", handleViewportChange);
    cleanupListeners.push(() => {
      document.removeEventListener("fullscreenchange", handleViewportChange);
      window.removeEventListener("resize", handleViewportChange);
    });

    if (typeof ResizeObserver !== "undefined") {
      const resizeObserver = new ResizeObserver(() => {
        updateScrollMetrics();
      });
      resizeObserver.observe(scroller);
      resizeObserver.observe(content);
      cleanupListeners.push(() => resizeObserver.disconnect());
    }

    // Initialize position
    updateScrollMetrics();
    initialScrollY = computeInitialScrollY(cursorContext);
    currentScrollY = initialScrollY;
    scroller.scrollTop = initialScrollY;
    isRunning = false;
    focusOverlay();

    showToast("Press Space to Start");
  }

  // ---------------------------------------------------------------------------
  // Teardown Prompter
  // ---------------------------------------------------------------------------
  function teardownPrompter() {
    isLaunching = false;
    if (animationFrameId !== null) {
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

    cleanupListeners.forEach((fn) => fn());
    cleanupListeners = [];

    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }

    document.documentElement.classList.remove("dp-hud-open");

    if (overlay) {
      overlay.remove();
      overlay = null;
    }
    isRunning = false;
  }

  function togglePrompter(startFromCursor = false) {
    if (overlay || isLaunching) {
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

    const btnTop = container.querySelector(".dp-trigger-top");
    const btnCursor = container.querySelector(".dp-trigger-cursor");

    // Prevent mousedown from stealing focus out of Google Docs before reading cursor
    btnTop.addEventListener("mousedown", (e) => {
      e.preventDefault();
    });
    btnCursor.addEventListener("mousedown", (e) => {
      e.preventDefault();
      pendingCursorContext = captureCursorContext();
    });

    btnTop.addEventListener("click", (e) => {
      e.stopPropagation();
      togglePrompter(false);
    });

    btnCursor.addEventListener("click", (e) => {
      e.stopPropagation();
      togglePrompter(true);
    });

    document.documentElement.appendChild(container);
  }

  // Keep last known cursor context fresh as the user clicks or types in Google Docs
  document.addEventListener("mouseup", refreshSavedCursorContext, true);
  document.addEventListener("keyup", refreshSavedCursorContext, true);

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
