# Mockup Shot

A Manifest V3 Chrome extension that captures a tab and drops the screenshot into a
macOS-style window mockup. Everything runs locally: nothing is uploaded anywhere.

## Install

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick this folder (the one containing `manifest.json`).
4. Pin the extension from the puzzle-piece menu if you want the icon visible.

Open the capture menu with the toolbar icon or **Alt+Shift+S** (Option+Shift+S on macOS).
You can rebind it at `chrome://extensions/shortcuts`.

## Using it

| Option | What it does |
| --- | --- |
| Visible area | Captures the current viewport. |
| Selected area | Drag a rectangle on the page (Esc cancels). |
| Full page | Scrolls, captures and stitches the whole page. |

The result opens in a preview tab with **Download**, **Copy to clipboard** and **Re-capture**.
Fit, scale and format can be changed there; the rest lives on the options page
(`chrome://extensions` → Mockup Shot → Details → Extension options, or the "Settings" link in the popup).

### Notes and limits

- Chrome blocks extensions on `chrome://` pages, the Web Store and the new-tab page.
- Full page: fixed/sticky elements (headers, cookie banners) appear in the first part only, so
  they don't repeat down the image. Pages that scroll inside an inner container (some web apps)
  capture only the outer page. Capture stops at 40,000 CSS px, and very tall results are scaled
  down to stay inside the browser's canvas limit.
- Chrome allows about two screenshots per second, so full-page capture takes a moment.
- "Re-capture" needs the original tab to still be open and on the same page. If you navigated
  away, click the extension icon on that page again.
- The clipboard always receives PNG, even if the download format is JPG.

## How the template coordinates work

The screenshot is drawn into the template's **content area**, a rectangle described as
percentages of the template's full width and height:

```
 (0,0) ┌──────────────────────────────┐
       │  title bar                   │
       │ ┌──────────────────────────┐ │  top    = 9.5 %  of height
       │ │      content area        │ │  bottom = 93.5 % of height
       │ └──────────────────────────┘ │  left   = 5 %    of width
       └──────────────────────────────┘  right  = 95 %   of width
```

Percentages keep working if you replace the image with a higher- or lower-resolution
version of the same design. The values live in **`config.js`**:

```js
contentArea: { left: 5, top: 9.5, right: 95, bottom: 93.5 },
contentAreaPx: null,           // or { x: 120, y: 152, width: 2160, height: 1344 }
bottomCornerRadius: 0.6,       // % of template width
```

If `contentAreaPx` is set, it wins and is converted to percentages automatically.

### Swapping in your own template (bundled)

1. Replace `assets/template.png` with your image (keep the file name).
2. Edit `contentArea` in `config.js`, or use the visual editor (below).
3. Reload the extension on `chrome://extensions`.

### Swapping in your own template (no file editing)

Open the options page → **Template** → **Upload your own template…**, then drag on the image
to draw the content area. Drag the box to move it or its corners to resize. The numbers update
live and are saved per template. "Use bundled template" switches back.

### If the screenshot doesn't line up

Open the options page, look at the box on the template, and compare:

- **Gaps or overlap on a side:** nudge that edge (`left`, `top`, `right`, `bottom`) by 0.1–0.5 %.
- **Screenshot touches the title bar or window edge:** move the edge inward, or add **Padding**.
- **Corners poke out of the window's rounded corners:** raise **Bottom corner radius**.
  Only the bottom corners are rounded; the top edge meets the title bar and stays square.
- **Title text sits too high or low:** adjust **Title text height**. Font size, colour and max width
  are in `config.js` under `titleText`.
- **Blurry template at 2x:** the template is upscaled, only the screenshot gains detail.
  Use a larger template image if you export at 2x.

<img width="880" height="1281" alt="image" src="https://github.com/user-attachments/assets/8f89525f-acee-411b-8fd4-1bfe4991bc86" />


<img width="510" height="349" alt="image" src="https://github.com/user-attachments/assets/d6a0925e-405d-4b10-a809-833922880588" />


<img width="895" height="911" alt="image" src="https://github.com/user-attachments/assets/b1348cfa-1a8c-40de-8ff4-9c51879136ca" />




## Files

```
manifest.json     MV3 manifest
background.js     service worker: capture, crop, stitch, open preview
config.js         template geometry + default settings (edit me)
popup/            capture menu
content/          selector.js, drag-to-select overlay (injected on demand)
preview/          preview tab: download / copy / re-capture
options/          settings + template editor
lib/              compose.js (canvas drawing), imaging.js, db.js, settings.js
assets/           template.png (replace with your own)
icons/            toolbar icons
```
