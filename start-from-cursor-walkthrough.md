# Start from Cursor — Walkthrough

## Summary
Added support for starting DocPrompter from your active Google Docs cursor position, while keeping the option to start from the top of the document.

## Changes Made
1. **Google Docs Cursor Detection ([content.js](file:///c:/Development/DocPrompter%20Google%20Docs%20Teleprompter/content.js))**:
   - Added `getCursorScrollRatio()`, which reads `.kix-cursor-caret` and `.kix-appview-editor` to compute the cursor's vertical position ratio (`0` to `1`) in the document.
   - If no active cursor is detected, it returns `null` and falls back to the top of the document without error.
2. **Split Floating Launch Button ([content.js](file:///c:/Development/DocPrompter%20Google%20Docs%20Teleprompter/content.js), [content.css](file:///c:/Development/DocPrompter%20Google%20Docs%20Teleprompter/content.css))**:
   - Updated `#docprompter-float-trigger` to a split pill with two buttons:
     - **🎬 Teleprompter**: Launches from the top of the document.
     - **📍 From Cursor**: Launches scrolled to your current Google Docs cursor position.
3. **Initial Scroll & Restart Behavior ([content.js](file:///c:/Development/DocPrompter%20Google%20Docs%20Teleprompter/content.js))**:
   - Updated `launchPrompter(startFromCursor = false)` to compute `initialScrollY` from `cursorRatio` and scroll the teleprompter to that position while keeping earlier text above it.
   - Updated both the **↺ Restart** button and the **`R`** keyboard shortcut to rewind to `initialScrollY` (the cursor position when started from cursor, or the top when started from top).

## Verification
- Ran `node --check content.js` (passed with exit code 0).
