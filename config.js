/**
 * Mockup Shot — template configuration
 * ------------------------------------
 * Everything that describes the BUNDLED template (assets/template.png) lives
 * here. If you replace assets/template.png with your own design, update the
 * numbers below (or use Options → Template to drag a box on the image).
 *
 * All "percent" values are measured against the template's FULL width/height,
 * so they keep working if you swap in a higher- or lower-resolution version of
 * the same design.
 */
export const TEMPLATE_CONFIG = {
  // Path of the template image, relative to the extension folder.
  src: 'assets/template.png',

  // Content area = the empty region the screenshot is drawn into.
  // Percent of template width (left/right) and height (top/bottom).
  contentArea: { left: 5, top: 9.5, right: 95, bottom: 93.5 },

  // OPTIONAL pixel override. If set, it wins over `contentArea` above.
  // Measured in template pixels from the top-left corner, e.g.
  //   { x: 120, y: 152, width: 2160, height: 1344 }
  contentAreaPx: null,

  // Radius of the screenshot's BOTTOM corners (top corners stay square because
  // they meet the title bar). Percent of template width. Raise it if the
  // screenshot's corners poke out of the window's rounded corners.
  bottomCornerRadius: 0.6,

  // Optional URL/title text drawn into the title bar (see Options → Title text).
  titleText: {
    y: 6.5,         // vertical centre, percent of template height
    fontSize: 1.2,  // percent of template width
    maxWidth: 55,   // percent of template width; longer text is cut with "…"
    color: '#55524e'
  }
};

/** Defaults for everything on the options page. */
export const DEFAULT_SETTINGS = {
  fitMode: 'contain',   // 'contain' | 'fill'
  fillAlign: 'center',  // 'center' | 'top'  (only used in Fill mode)
  padding: 0,           // px (at 1x template size) kept free inside the content area
  scale: 1,             // 1 | 2  (multiplier on the template's native size)
  format: 'png',        // 'png' | 'jpg'
  jpgQuality: 0.92,
  titleSource: 'none',  // 'none' | 'title' | 'url' | 'host'
  templateMode: 'bundled', // 'bundled' | 'custom'
  // Per-template layout overrides saved from the options page (null = use config above).
  // Shape: { area:{left,top,right,bottom}, cornerRadiusPct, titleYPct }
  layout: { bundled: null, custom: null }
};
