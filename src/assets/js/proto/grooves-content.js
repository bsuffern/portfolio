// PROTOTYPE, step 2: the "magic path". Any element marked data-groove is drawn, at its place on the page, into a mask
// of the whole page. The groove shader then styles only the grooves under the mask, in the element's ink
// (the CSS custom property --groove-ink). The element stays in the DOM, so it can be selected and screen readers read it,
// but it is made transparent while the grooves stand in for it.
//
//   data-groove             text: each word is drawn with the element's own font, size, tracking and wrapping
//   data-groove="box"       the element's box (with its corner radius) is filled and its text is cut out of it
//   data-groove on <img>/<svg>: the image's shape is drawn in the ink
const STRETCH = [[50, "ultra-condensed"], [62.5, "extra-condensed"], [75, "condensed"], [87.5, "semi-condensed"], [100, "normal"], [112.5, "semi-expanded"], [125, "expanded"], [150, "extra-expanded"], [200, "ultra-expanded"]];
const stretchKeyword = (v) => {
  const pct = v.endsWith("%") ? parseFloat(v) : ({ normal: 100 }[v] ?? 100);
  return STRETCH.reduce((a, b) => (Math.abs(b[0] - pct) < Math.abs(a[0] - pct) ? b : a))[1];
};

// Words of an element's text, each with its measured place on the page (so wrapping always matches the browser's).
function words(el) {
  const out = [], range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode()); ) {
    const cs = getComputedStyle(node.parentElement);
    const font = `${cs.fontStyle} ${cs.fontWeight} ${stretchKeyword(cs.fontStretch)} ${cs.fontSize} ${cs.fontFamily}`;
    const spacing = cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing;
    const tt = cs.textTransform, text = node.data;
    let word = null;
    const flush = () => { if (word) out.push(word); word = null; };
    for (let i = 0; i < text.length; i++) {
      range.setStart(node, i); range.setEnd(node, i + 1);
      const r = range.getClientRects()[0];
      if (/\s/.test(text[i]) || !r || r.width === 0) { flush(); continue; }
      const ch = tt === "uppercase" ? text[i].toUpperCase() : tt === "lowercase" ? text[i].toLowerCase() : text[i];
      if (word && Math.abs(r.top - word.top) < 1) word.text += ch;
      else { flush(); word = { text: ch, left: r.left + scrollX, top: r.top + scrollY, font, spacing }; }
    }
    flush();
  }
  return out;
}

function drawWords(g, list) {
  for (const w of list) {
    g.font = w.font;   // setting font resets fontStretch, so the width keyword lives in the shorthand
    if ("letterSpacing" in g) g.letterSpacing = w.spacing;
    g.fillText(w.text, w.left, w.top + g.measureText(w.text).fontBoundingBoxAscent);
  }
}

const loadImage = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
async function shapeImage(el) {
  if (el instanceof HTMLImageElement) { if (!el.complete) await el.decode().catch(() => {}); return el; }
  const svg = new XMLSerializer().serializeToString(el);
  return loadImage("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg));
}

// Draws the mask for the whole document. Returns the canvas and its scale (mask px per CSS px).
export async function buildMask({ maxPixels = 6e6, maxSide = 4096, dpr = 1 } = {}) {
  const W = document.documentElement.scrollWidth, H = document.documentElement.scrollHeight;
  const scale = Math.min(dpr, Math.sqrt(maxPixels / (W * H)), maxSide / W, maxSide / H);
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(W * scale)); c.height = Math.max(1, Math.round(H * scale));
  const g = c.getContext("2d");
  g.scale(scale, scale);
  g.textBaseline = "alphabetic";
  for (const el of document.querySelectorAll("[data-groove]")) {
    const cs = getComputedStyle(el), ink = cs.getPropertyValue("--groove-ink").trim() || "#ff2e88";
    const r = el.getBoundingClientRect(), x = r.left + scrollX, y = r.top + scrollY;
    if (!r.width || !r.height) continue;
    g.save();
    g.fillStyle = ink;
    if (el.dataset.groove === "box") {
      g.beginPath(); g.roundRect(x, y, r.width, r.height, parseFloat(cs.borderTopLeftRadius) || 0); g.fill();
      g.globalCompositeOperation = "destination-out";
      drawWords(g, words(el));
    } else if (el instanceof HTMLImageElement || el instanceof SVGSVGElement) {
      // Draw the shape on its own, then fill it with the ink so only its alpha counts.
      const img = await shapeImage(el).catch(() => null);
      if (img) {
        const o = document.createElement("canvas");
        o.width = Math.ceil(r.width * scale); o.height = Math.ceil(r.height * scale);
        const og = o.getContext("2d");
        og.drawImage(img, 0, 0, o.width, o.height);
        og.globalCompositeOperation = "source-in"; og.fillStyle = ink; og.fillRect(0, 0, o.width, o.height);
        g.drawImage(o, x, y, r.width, r.height);
      }
    } else drawWords(g, words(el));
    g.restore();
  }
  return { canvas: c, scale, width: W, height: H };
}
