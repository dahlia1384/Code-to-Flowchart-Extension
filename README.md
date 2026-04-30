# Code to Flowchart — Browser Extension

A Chrome extension that turns highlighted code into a clean, readable flowchart in one click. Designed for students, developers, and anyone who needs to quickly visualize an algorithm without leaving their browser.

---

## What It Does

Select any block of Java, C/C++, Python, or pseudocode on a webpage, click the floating **Flowchart** button, and a structured SVG flowchart opens in a new tab — no account, no internet connection, no server required.

```
Highlight code  →  Click button  →  Flowchart rendered instantly
```

---

## Installation (Chrome / Chromium)

> The extension is loaded as an unpacked extension during development. No Chrome Web Store listing is required.

1. Clone or download this repository:
   ```bash
   git clone https://github.com/dahlia1384/Code-to-Flowchart-Extension.git
   ```

2. Open Chrome and navigate to:
   ```
   chrome://extensions
   ```

3. Toggle **Developer mode** on (top-right switch).

4. Click **Load unpacked** and select the project folder.

5. The extension icon appears in your toolbar. Pin it for easy access.

> **Firefox users:** Load via `about:debugging` → *This Firefox* → *Load Temporary Add-on* → select `manifest.json`.

---

## How to Use

There are three ways to generate a flowchart:

### 1. Floating Button (fastest)

1. Go to any webpage containing code (GitHub, a course site, a PDF viewer, etc.).
2. Highlight the code with your mouse.
3. A blue **Flowchart** button appears near your selection — click it.
4. The flowchart opens in a new tab.

### 2. Right-Click Context Menu

1. Highlight any code on a page.
2. Right-click the selection.
3. Choose **Generate Flowchart** from the context menu.

### 3. Extension Popup (manual paste)

1. Click the extension icon in the Chrome toolbar.
2. Optionally select a language from the dropdown (or leave it on *Auto-detect*).
3. Paste your code into the text box.
4. Click **Generate Flowchart**.

---

## Supported Languages

| Language | Detection signals |
|---|---|
| **Python** | `def`, `elif`, `print()`, indent-based blocks, `:` line endings |
| **Java** | `public`/`private`/`static`, `System.out`, braces, semicolons |
| **C / C++** | `#include`, `printf`/`scanf`, `int main`, braces, semicolons |
| **Pseudocode** | `BEGIN`/`END`, `IF…THEN…ENDIF`, `WHILE…ENDWHILE`, `OUTPUT`, `INPUT` |

Language is detected automatically from syntax patterns. You can always override it from the popup's dropdown menu.

---

## Flowchart Elements

| Shape | Colour | Represents |
|---|---|---|
| Rounded rectangle (green) | `#c8e6c9` | **Start** of program / function |
| Rounded rectangle (red) | `#ffcdd2` | **End** / `return` statement |
| Rectangle (white) | — | **Process** — assignment, expression, function call |
| Parallelogram (blue) | `#e3f2fd` | **I/O** — `print`, `input`, `scanf`, `OUTPUT` |
| Diamond (yellow) | `#fff9c4` | **Decision** — `if`, `elif`, `else` condition |
| Diamond with back-arrow | `#fff9c4` | **Loop** — `for`, `while`, `do-while` |
| Rounded rectangle (orange) | `#ffe0b2` | **Return value** |
| Rounded rectangle (purple) | `#f3e5f5` | **Break** |
| Rounded rectangle (indigo) | `#e8eaf6` | **Function / subroutine header** |

---

## Viewer Controls

Once the flowchart tab opens:

| Control | Action |
|---|---|
| **+** / **−** buttons | Zoom in / out |
| **Fit** button | Auto-fit chart to the window |
| `Ctrl + Scroll` | Zoom with mouse wheel |
| **Save SVG** | Download the chart as a vector SVG file |
| **Hide / Show** (bottom panel) | Toggle the source code panel |

---

## Example Input → Output

**Python — binary search:**
```python
def binary_search(arr, target):
    left = 0
    right = len(arr) - 1
    while left <= right:
        mid = (left + right) // 2
        if arr[mid] == target:
            return mid
        elif arr[mid] < target:
            left = mid + 1
        else:
            right = mid - 1
    return -1
```

Produces a flowchart with:
- A **function** header node (`binary_search`)
- Two **process** nodes (`left = 0`, `right = len(arr) - 1`)
- A **while loop** with back-arrow
- A nested **if / elif / else** decision tree inside the loop
- Two **return** terminal nodes

---

**Pseudocode — grade classifier:**
```
BEGIN
  INPUT score
  IF score >= 90 THEN
    OUTPUT "A"
  ELSE IF score >= 80 THEN
    OUTPUT "B"
  ELSE
    OUTPUT "F"
  ENDIF
END
```

---

## Project Structure

```
Code-to-Flowchart-Extension/
├── manifest.json       Chrome MV3 extension manifest
├── background.js       Service worker — context menu registration & routing
├── content.js          Injected into pages — detects selection, shows floating button
├── content.css         Styles for the floating button
├── popup.html          Extension popup — manual paste interface
├── popup.js            Popup logic — validation, storage write, tab open
├── popup.css           Popup styles
├── viewer.html         Full-page flowchart viewer
├── viewer.js           Viewer logic — reads storage, calls parser + renderer
├── viewer.css          Viewer styles
├── src/
│   ├── parser.js       Language detector + AST parser (Python, Java/C, Pseudocode)
│   └── renderer.js     SVG flowchart renderer — pure JS, no dependencies
└── icons/
    └── icon.svg        Extension icon
```

### Key design decisions

- **No external dependencies.** The SVG renderer is hand-written. No Mermaid.js, no D3, no CDN requests. The extension works fully offline.
- **Manifest V3.** Uses a service worker (`background.js`), declarative permissions, and a strict Content Security Policy (`script-src 'self'`).
- **ES Modules in the viewer.** `viewer.js`, `src/parser.js`, and `src/renderer.js` use `import`/`export`. Chrome extension pages support native ES modules.
- **Storage handoff.** Selected code is written to `chrome.storage.local` before the viewer tab opens, then immediately cleared after it's read — no persistent data left behind.

---

## Limitations

- Very long functions (500+ lines) may produce tall charts — use **Fit** to auto-scale.
- Deeply nested `if/elif` chains beyond 3 levels may overlap branches visually.
- C++ template syntax and Java generics are treated as process nodes (not expanded).
- The parser is regex/line-based, not a full compiler AST — exotic syntax may be skipped.

---

## Contributing / Development

The parser and renderer are the core modules. To add a new language:

1. Add detection heuristics to `detectLanguage()` in [src/parser.js](src/parser.js).
2. Write a `parseXxx(lines)` function following the pattern of `parsePython` or `parseBraced`.
3. Add a `case 'xxx':` branch inside `parse()`.

No build step is required. Edit files, reload the extension in `chrome://extensions`, and open a new viewer tab.

---

## Permissions Used

| Permission | Why |
|---|---|
| `contextMenus` | Adds the right-click "Generate Flowchart" item |
| `storage` | Passes code from content script / popup to the viewer tab |
| `activeTab` | Allows the content script to read the user's text selection |
