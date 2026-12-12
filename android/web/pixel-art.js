// Switched on and off by display-options.js (the Pixel Art setting) through setPixelArt; mobile.css styles the classes
// it adds (pix, pix-bg, pix-video). Also exposed as window.pixelArt for the debug console.
// Pixel Art look (2026-11-12). While it is on, every picture and icon is redrawn once at a low resolution and shown with
// image-rendering:pixelated, so the browser only scales a small bitmap: no per-frame or SVG filters.
// - Pictures (card art, relics, portraits, packs, flags) are measured when they come near the screen
//   (IntersectionObserver, no forced layout), shrunk to about one source pixel per BLOCK CSS pixels (ICON_BLOCK for
//   small ones) and cached as small PNG blob URLs keyed by source and size.
//   <img> pictures are swapped by stylesheet rules (see addRule), inline style url(...) pictures in their style.
// - Stylesheet backgrounds and masks (the shop interior, field-spell placeholder, CSS icons) get one override rule each.
// - Inline <svg> icons are drawn once into a hard-edged bitmap; single-colour ones become a mask over currentColor, so
//   hover and active colours still apply.
// - Background videos are copied into a half-resolution canvas eight times a second (the clip itself runs underneath).
// One block size for pictures, icons and clips (user, 2026-11-19: a finer grid, the same everywhere; it was 3 for
// pictures and 6 for clips, so backgrounds looked far coarser than cards).
// MIN_BOX: pictures smaller than this (CSS px) are not worth redrawing; MAX_CACHE: how many small copies are kept.
const BLOCK = 2,
  ICON_BLOCK = 2,
  VIDEO_BLOCK = 2,
  VIDEO_FPS = 8,
  MIN_BOX = 12,
  MAX_CACHE = 900;
// Boxes up to this size (CSS px, long side) count as icons.
const ICON_BOX_MAX = 48;
// Idle-time scheduling: the longest wait (ms) for an idle moment, and the timer (ms) where requestIdleCallback is missing.
const IDLE_TIMEOUT_MS = 700;
const IDLE_FALLBACK_MS = 16;
// Shrink jobs running at once.
const MAX_RUNNING = 2;
// Icon pixels with at least this alpha (of 255) become opaque, the rest clear.
const ALPHA_CUT = 90;
// Smallest icon bitmap side (pixels).
const MIN_ICON_PIXELS = 4;
// Stylesheet backgrounds are checked SHEET_CHECK_DELAY_MS after a change, in idle time within SHEET_CHECK_IDLE_MS.
const SHEET_CHECK_DELAY_MS = 1000;
const SHEET_CHECK_IDLE_MS = 1500;
// A picture shown this many times smaller than its rule makes the rule finer; this many times larger gets its own copy.
const RULE_SIZE_RATIO = 1.4;
// HTMLMediaElement.HAVE_CURRENT_DATA: a frame is ready to draw.
const HAVE_CURRENT_DATA = 2;
// Card pictures in the deck editor (solo, Tag and Draft share .draft-card-scroll) are left smooth.
const SMOOTH = '.draft-card-scroll';
// The widths (pixels) a small copy may have; the copy's width is rounded up to the next entry so many places share one.
const SIZES = [
  6, 8, 10, 12, 14, 16, 20, 24, 28, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384, 448, 512, 640
];
let on = false,
  mutations = null,
  visible = null,
  running = 0;
// cache: "source|size" -> blob URL of the small copy; pending: copies being made; ours: blob URL -> original source;
// lastSize: source -> its last cache key; queue: waiting shrink jobs; videos: video -> its stop function.
const cache = new Map(),
  pending = new Map(),
  ours = new Map(),
  lastSize = new Map(),
  queue = [],
  videos = new Map();
// Pictures already drawn as pixel art (assets/icons/pixel) are left alone, and so are the language flags
// (assets/i18n/flags, user 2026-11-19: flags stay smooth everywhere).
// True for pictures that must keep their own look: empty, already ours, assets/icons/pixel and language flags.
const skip = src => !src || ours.has(src) || /\/pixel\/|\/flags\//.test(src);
// Smallest SIZES entry that is at least px.
const bucket = px => SIZES.find(size => size >= px) || SIZES.at(-1);
// Icon-sized boxes (ICON_BOX_MAX or less) use ICON_BLOCK, the rest BLOCK.
const blockFor = box => (Math.max(box.width, box.height) <= ICON_BOX_MAX ? ICON_BLOCK : BLOCK);
// Every url(...) address in a CSS value.
const urlsIn = text => [...String(text).matchAll(/url\((['"]?)([^'")]+)\1\)/g)].map(m => m[2]);
// Stores a copy and drops the oldest ones past MAX_CACHE, unless something on the page still uses their URL.
function remember(key, url) {
  cache.set(key, url);
  ours.set(url, key.slice(0, key.lastIndexOf('|')));
  while (cache.size > MAX_CACHE) {
    const [old, oldUrl] = cache.entries().next().value;
    cache.delete(old);
    if (!ruleUrls.has(oldUrl) && !document.querySelector(`img[src="${oldUrl}"],[style*="${oldUrl}"]`)) {
      ours.delete(oldUrl);
      URL.revokeObjectURL(oldUrl);
    }
  }
}
// A canvas as a PNG blob: URL.
const encode = canvas =>
  new Promise((resolve, reject) =>
    canvas.toBlob(blob => (blob ? resolve(URL.createObjectURL(blob)) : reject(Error('encode'))), 'image/png')
  );
// Draws the picture at about one source pixel per block and returns { url, w } (a PNG blob URL).
async function shrink(src, box) {
  const image = new Image();
  image.decoding = 'async';
  image.src = src;
  await image.decode();
  // An SVG without its own size reports 0: draw it at twice its box.
  let sourceWidth = image.naturalWidth,
    sourceHeight = image.naturalHeight;
  if (!sourceWidth || !sourceHeight) {
    sourceWidth = Math.ceil(box.width * 2);
    sourceHeight = Math.ceil(box.height * 2);
  }
  if (!sourceWidth || !sourceHeight) throw Error('empty');
  // The drawn width on screen (cover-style fit), divided by the block size.
  const shown = sourceWidth * Math.max(box.width / sourceWidth, box.height / sourceHeight),
    w = Math.min(sourceWidth, bucket(shown / blockFor(box))),
    height = Math.max(1, Math.round((w * sourceHeight) / sourceWidth));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  let source = image;
  try {
    source = await createImageBitmap(image, { resizeWidth: w, resizeHeight: height, resizeQuality: 'high' });
  } catch {
    // Halve step by step so a big source averages instead of skipping pixels.
    let stepWidth = sourceWidth,
      stepHeight = sourceHeight;
    while (stepWidth / 2 > w) {
      const step = document.createElement('canvas');
      step.width = stepWidth = Math.ceil(stepWidth / 2);
      step.height = stepHeight = Math.ceil(stepHeight / 2);
      step.getContext('2d').drawImage(source, 0, 0, stepWidth, stepHeight);
      source = step;
    }
  }
  ctx.drawImage(source, 0, 0, w, height);
  source.close?.();
  image.removeAttribute('src');
  return { url: await encode(canvas), w };
}
// The SIZES entry for a box: its long side in blocks, rounded up.
const sizeOf = box => bucket(Math.max(box.width, box.height) / blockFor(box));
// The small copy of src for this box: cached, already being made, or queued (pump). Resolves to its blob URL.
function request(src, box) {
  const key = src + '|' + sizeOf(box);
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  if (pending.has(key)) return pending.get(key);
  const task = new Promise((resolve, reject) => {
    queue.push({ run: () => shrink(src, box), resolve, reject });
    pump();
  })
    .then(({ url }) => {
      remember(key, url);
      lastSize.set(src, key);
      return url;
    })
    .finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}
// Two at a time, started in idle time, so a deck editor full of new cards or a duel's first draws never land on an
// animation frame (measured 2026-11-12: starting them at once added long tasks during duel animations).
const idle = globalThis.requestIdleCallback
  ? (fn, timeout = IDLE_TIMEOUT_MS) => requestIdleCallback(fn, { timeout })
  : fn => setTimeout(fn, IDLE_FALLBACK_MS);
let waiting = false;
// Runs at most MAX_RUNNING shrink jobs at once, started from idle time.
function pump() {
  if (waiting || running >= MAX_RUNNING || !queue.length) return;
  waiting = true;
  idle(() => {
    waiting = false;
    while (running < MAX_RUNNING && queue.length) {
      const job = queue.shift();
      running++;
      job
        .run()
        .then(job.resolve, job.reject)
        .finally(() => {
          running--;
          pump();
        });
    }
  });
}
// The original source behind one of our blob URLs (or src itself).
function originalOf(src) {
  return ours.get(src) || src;
}
// Swaps one <img> to its own small copy, unless its src changed meanwhile.
function setImage(img, url) {
  if (!on || !img.isConnected) return;
  const current = img.getAttribute('src');
  if (!current || originalOf(current) !== img.dataset.pixOrig) return;
  if (current !== url) {
    img.setAttribute('src', url);
    img.classList.add('pix');
  }
}
// Swaps the url(from) in an element's inline style for the small copy.
function setStyle(el, from, url) {
  if (!on) return;
  const style = el.getAttribute('style') || '';
  if (!style.includes(from)) return;
  el.setAttribute('style', style.split(from).join(url));
  el.classList.add('pix-bg');
}
// The original pictures named in an element's inline style, minus the skipped ones.
function styleSources(el) {
  return urlsIn(el.getAttribute('style') || '')
    .map(originalOf)
    .filter(src => !skip(src));
}

// <img> pictures are swapped by one stylesheet rule per source, img[src="…"]{content:url(small copy)}. The duel re-creates
// its card images on every update (about 1,900 in a 45 s duel), and swapping each src in script cost 0.55 s of main
// thread per 45 s at 4x CPU throttle; a rule costs nothing per new node (2026-11-12).
// A rule follows the smallest place the picture is shown (a portrait first seen large on character select stays
// coarse in the duel's small frame); a picture shown much larger than its rule gets its own src swap.
let swapSheet = null;
const rules = new Map(),
  ruleUrls = new Set();
// The <style id="pixel-art-swaps"> stylesheet that holds the swap rules, created on first use.
function sheet() {
  if (!swapSheet) {
    const style = document.createElement('style');
    style.id = 'pixel-art-swaps';
    document.head.append(style);
    swapSheet = style.sheet;
  }
  return swapSheet;
}
// Escapes " and \ for a CSS attribute selector.
const quote = text => text.replace(/["\\]/g, '\\$&');
// Adds or refines the img[src] rule for one picture; a rule only ever gets coarser (the smaller place wins).
function addRule(src, url, size) {
  if (!on) return;
  const rule = rules.get(src);
  if (rule) {
    if (size >= rule.size) return;
    rule.css.style.setProperty('content', `url("${url}")`);
    rule.size = size;
    rule.url = url;
    ruleUrls.add(url);
    // Places that showed the earlier, finer copy are measured again and get their own copy if they are larger.
    for (const img of document.querySelectorAll(`img[src="${quote(src)}"]`)) visible.observe(img);
    return;
  }
  const styleSheet = sheet(),
    index = styleSheet.insertRule(
      `img[src="${quote(src)}"]{content:url("${url}");image-rendering:pixelated}`,
      styleSheet.cssRules.length
    );
  rules.set(src, { size, url, css: styleSheet.cssRules[index] });
  ruleUrls.add(url);
}

// Inline SVG icons: drawn at their box size, scaled down with smoothing, then every pixel made fully opaque or fully
// clear, so a thin stroke becomes a run of solid pixels instead of a grey blur.
const icons = new Map(),
  iconSeen = new Map();
// An icon's identity: its viewBox and inner markup.
const shapeOf = svg => (svg.getAttribute('viewBox') || '') + '|' + svg.innerHTML;
// Single-colour icons use currentColor and no other colour, so their shape can be a mask over the element's colour.
const singleColour = svg => {
  const markup = svg.outerHTML;
  return (
    /currentColor/i.test(markup) &&
    !/(fill|stroke|stop-color|color)\s*[=:]\s*["']?\s*(#|rgb|hsl|(?!none|currentColor|inherit)[a-z]+\b)/i.test(
      markup.replace(/currentColor/gi, '')
    )
  );
};
// Draws one SVG icon at width x height with its computed colours and strokes, alpha made all-or-nothing (cut at ALPHA_CUT).
async function rasterIcon(svg, box, computed, width, height) {
  const clone = svg.cloneNode(true);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', box.width);
  clone.setAttribute('height', box.height);
  clone.removeAttribute('class');
  clone.removeAttribute('style');
  clone.setAttribute(
    'style',
    `color:${computed.color};fill:${computed.fill};stroke:${computed.stroke};stroke-width:${computed.strokeWidth};stroke-linecap:${computed.strokeLinecap};stroke-linejoin:${computed.strokeLinejoin}`
  );
  const image = new Image();
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone));
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, width, height);
  const data = ctx.getImageData(0, 0, width, height),
    pixels = data.data;
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = pixels[i] >= ALPHA_CUT ? 255 : 0;
  ctx.putImageData(data, 0, 0);
  return encode(canvas);
}
// Shows the bitmap: as a mask over currentColor for single-colour icons, else as the background.
function applyIcon(svg, { mask, url }) {
  if (!on || !svg.isConnected) return;
  if (mask) {
    svg.style.setProperty('-webkit-mask-image', `url("${url}")`);
    svg.style.setProperty('mask-image', `url("${url}")`);
    svg.classList.add('pix-icon', 'pix-mask');
  } else {
    svg.style.backgroundImage = `url("${url}")`;
    svg.classList.add('pix-icon');
  }
}
// Queues (or reuses) the bitmap for an icon at this size and colours, then applies it.
function measureIcon(svg, box) {
  const computed = getComputedStyle(svg),
    block = blockFor(box),
    iconWidth = Math.max(MIN_ICON_PIXELS, Math.round(box.width / block)),
    iconHeight = Math.max(MIN_ICON_PIXELS, Math.round(box.height / block));
  const mask = singleColour(svg),
    shape = shapeOf(svg),
    key =
      `${shape}|${iconWidth}x${iconHeight}|${computed.strokeWidth}` +
      (mask ? '' : `|${computed.color}|${computed.fill}|${computed.stroke}`);
  let task = icons.get(key);
  if (!task) {
    task = new Promise((resolve, reject) => {
      queue.push({ run: () => rasterIcon(svg, box, computed, iconWidth, iconHeight), resolve, reject });
      pump();
    }).then(url => ({ mask, url }));
    icons.set(key, task);
    task.catch(() => icons.delete(key));
  }
  task.then(
    icon => {
      iconSeen.set(shape, icon);
      applyIcon(svg, icon);
    },
    () => {}
  );
}
// Watches an inline <svg> icon until it nears the screen (nested <svg>s and done ones are skipped).
function trackIcon(svg) {
  if (svg.ownerSVGElement || svg.classList.contains('pix-icon')) return;
  // Seen before: reuse its last bitmap at once so a re-render never flashes the smooth icon, then re-measure.
  const seen = iconSeen.get(shapeOf(svg));
  if (seen) applyIcon(svg, seen);
  visible.observe(svg);
}

// Stylesheet backgrounds and masks: one override rule per stylesheet rule, sized from the first element it styles.
// Rules are listed once; the ones not yet matched are checked in idle time at most once a second after the page changes.
let sheetRules = null,
  sheetCheck = 0;
// State and pseudo-element parts of a selector (hover, ::before ...) are removed to make the 'probe' selector that finds
// the element the rule styles.
const DYNAMIC =
  /:(hover|active|focus|focus-visible|focus-within)\b|::?(before|after|backdrop|placeholder|marker|selection|first-line|first-letter|-webkit-[a-z-]+)/g;
// Lists every stylesheet rule (inside @media too) whose background or mask uses url(...).
function listSheetRules() {
  sheetRules = [];
  const walk = (list, media, base) => {
    for (const rule of list) {
      if (rule instanceof CSSMediaRule) {
        walk(rule.cssRules, media ? `${media} and ${rule.conditionText}` : rule.conditionText, base);
        continue;
      }
      if (!(rule instanceof CSSStyleRule)) continue;
      const selector = rule.selectorText;
      if (/pixel-art|data-duel-theme/.test(selector)) continue;
      for (const prop of ['background-image', 'mask-image', '-webkit-mask-image']) {
        const value = rule.style.getPropertyValue(prop);
        if (!value.includes('url(')) continue;
        const srcs = urlsIn(value).filter(address => !address.startsWith('blob:') && !skip(address));
        if (!srcs.length) continue;
        const probe = selector.replace(DYNAMIC, '');
        sheetRules.push({
          selector,
          probe,
          media,
          prop,
          value,
          srcs: srcs.map(address => new URL(address, base).href),
          important: rule.style.getPropertyPriority(prop)
        });
      }
    }
  };
  for (const styleSheet of document.styleSheets) {
    if (styleSheet === swapSheet) continue;
    try {
      walk(styleSheet.cssRules, '', styleSheet.href || location.href);
    } catch {}
  }
}
// For each listed rule not done yet: finds an element it styles, sizes the copy from it, adds an override rule.
function checkSheetRules() {
  sheetCheck = 0;
  if (!on) return;
  if (!sheetRules) listSheetRules();
  for (const rule of sheetRules) {
    if (rule.done) continue;
    let element = null;
    try {
      element = document.querySelector(rule.probe);
    } catch {
      rule.done = true;
      continue;
    }
    if (!element) continue;
    const box = element.getBoundingClientRect();
    if (box.width < MIN_BOX && box.height < MIN_BOX) continue;
    rule.done = true;
    Promise.all(rule.srcs.map(src => request(src, box))).then(
      urls => {
        if (!on) return;
        let value = rule.value;
        urlsIn(rule.value).forEach(address => {
          const index = rule.srcs.indexOf(new URL(address, location.href).href);
          if (index >= 0) value = value.split(address).join(urls[index]);
        });
        const css = `${rule.selector}{${rule.prop}:${value} !important;image-rendering:pixelated}`;
        try {
          const styleSheet = sheet();
          styleSheet.insertRule(rule.media ? `@media ${rule.media}{${css}}` : css, styleSheet.cssRules.length);
        } catch {}
      },
      () => {}
    );
  }
}
// Runs checkSheetRules a second later in idle time; repeated calls before then do nothing.
const queueSheetCheck = () => {
  if (!sheetCheck) sheetCheck = setTimeout(() => idle(checkSheetRules, SHEET_CHECK_IDLE_MS), SHEET_CHECK_DELAY_MS);
};

// One selector query per added subtree: the duel adds many short-lived nodes (2026-11-12, see addRule).
const WANTED = 'img,[style*="url("],video,svg';
let tracked = 0;
// Watches a picture until it nears the screen; a style picture already shrunk gets its last copy at once.
function track(element) {
  tracked++;
  if (element instanceof HTMLImageElement) {
    if (skip(element.getAttribute('src'))) return;
  } else
    for (const src of styleSources(element)) {
      const key = lastSize.get(src);
      if (key && cache.has(key)) setStyle(element, src, cache.get(key));
    }
  visible.observe(element);
}
// Sends each wanted element to the right handler: icon, background video or picture.
function visit(element) {
  if (element instanceof SVGSVGElement) trackIcon(element);
  else if (element instanceof HTMLVideoElement) {
    if (element.classList.contains('background-video')) pixelVideo(element);
  } else if (element instanceof HTMLImageElement || element.getAttribute('style')?.includes('url(')) track(element);
}
// Visits a node and every wanted element inside it.
function scan(node) {
  if (!(node instanceof Element) || !node.isConnected) return;
  if (node.matches(WANTED)) visit(node);
  for (const element of node.querySelectorAll(WANTED)) visit(element);
}
// Called when an element nears the screen with its box: icons, <img> rules or own copies, inline style pictures.
function measured(element, box) {
  if (box.width < MIN_BOX && box.height < MIN_BOX) return;
  if (element instanceof SVGSVGElement) {
    measureIcon(element, box);
    return;
  }
  if (element instanceof HTMLImageElement) {
    const current = element.getAttribute('src') || '',
      src = ours.has(current) ? element.dataset.pixOrig : current;
    if (!src || skip(src)) return;
    // Deck editor cards stay smooth (user, 2026-11-19: pixelated card text was unreadable). Not measured here, so they
    // neither set a rule's size nor get their own copy; mobile.css undoes the shared rules (.draft-card-scroll).
    if (element.closest(SMOOTH)) return;
    const size = sizeOf(box),
      rule = rules.get(src);
    if (!rule || size * RULE_SIZE_RATIO < rule.size)
      request(src, box).then(
        url => addRule(src, url, size),
        () => {}
      );
    else if (size > rule.size * RULE_SIZE_RATIO) {
      element.dataset.pixOrig = src;
      request(src, box).then(
        url => setImage(element, url),
        () => {}
      );
    }
    return;
  }
  for (const src of styleSources(element)) {
    const current = urlsIn(element.getAttribute('style')).find(address => originalOf(address) === src);
    request(src, box).then(
      url => setStyle(element, current, url),
      () => {}
    );
  }
}
// New nodes are scanned, an <img> whose src changed is watched again, removed videos stop their canvas.
function onMutations(records) {
  let removed = false,
    added = false;
  for (const record of records) {
    if (record.type === 'attributes') {
      if (record.target instanceof HTMLImageElement && !ours.has(record.target.getAttribute('src') || '')) {
        delete record.target.dataset.pixOrig;
        record.target.classList.remove('pix');
        track(record.target);
      }
      continue;
    }
    for (const node of record.addedNodes) {
      scan(node);
      added = true;
    }
    if (record.removedNodes.length) removed = true;
  }
  if (added) queueSheetCheck();
  // Detached pictures need no unobserve: Chrome's IntersectionObserver holds its targets weakly.
  if (removed && videos.size) for (const [playingVideo, stop] of videos) if (!playingVideo.isConnected) stop();
}
// Background videos: one small canvas over the clip, drawn from the playing frame.
function pixelVideo(video) {
  if (videos.has(video)) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'pix-video';
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d', { alpha: false });
  let layout = null,
    last = 0,
    handle = 0,
    stopped = false;
  // Sizes the canvas to the video's parent (one pixel per VIDEO_BLOCK) and remembers where the clip sits in it.
  const place = () => {
    const parent = canvas.parentElement;
    if (!parent) return;
    const p = parent.getBoundingClientRect(),
      v = video.getBoundingClientRect();
    canvas.width = Math.max(1, Math.ceil(p.width / VIDEO_BLOCK));
    canvas.height = Math.max(1, Math.ceil(p.height / VIDEO_BLOCK));
    layout = { p, v };
    draw(true);
  };
  // Copies the current frame (cover-fit, as the clip is shown) at most VIDEO_FPS times a second.
  const draw = force => {
    if (stopped || video.readyState < HAVE_CURRENT_DATA || !layout || !video.videoWidth) return;
    const now = performance.now();
    if (!force && now - last < 1000 / VIDEO_FPS) return;
    last = now;
    const { p, v } = layout,
      scale = canvas.width / p.width,
      fit = Math.max(v.width / video.videoWidth, v.height / video.videoHeight),
      drawWidth = video.videoWidth * fit,
      drawHeight = video.videoHeight * fit;
    ctx.save();
    ctx.beginPath();
    ctx.rect((v.left - p.left) * scale, (v.top - p.top) * scale, v.width * scale, v.height * scale);
    ctx.clip();
    ctx.drawImage(
      video,
      (v.left - p.left + (v.width - drawWidth) / 2) * scale,
      (v.top - p.top + (v.height - drawHeight) / 2) * scale,
      drawWidth * scale,
      drawHeight * scale
    );
    ctx.restore();
    video.classList.add('pix-covered');
  };
  // Draws on every new video frame (requestVideoFrameCallback), or on a timer where that is missing.
  const loop = () => {
    if (stopped) return;
    draw(false);
    handle = video.requestVideoFrameCallback
      ? video.requestVideoFrameCallback(loop)
      : setTimeout(loop, 1000 / VIDEO_FPS);
  };
  const resize = new ResizeObserver(place),
    moved = new MutationObserver(place);
  // Redraws at once and restarts the loop (loaded, seeked or played).
  const kick = () => {
    draw(true);
    if (!handle) loop();
  };
  const events = ['loadeddata', 'seeked', 'play'];
  // Removes the canvas and every listener for this video.
  const stop = () => {
    stopped = true;
    resize.disconnect();
    moved.disconnect();
    for (const eventName of events) video.removeEventListener(eventName, kick);
    if (video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(handle);
    else clearTimeout(handle);
    canvas.remove();
    video.classList.remove('pix-covered');
    videos.delete(video);
  };
  videos.set(video, stop);
  video.after(canvas);
  resize.observe(video.parentElement);
  resize.observe(video);
  moved.observe(video, { attributes: true, attributeFilter: ['style'] });
  for (const eventName of events) video.addEventListener(eventName, kick);
  requestAnimationFrame(() => {
    place();
    loop();
  });
}
// Puts every original picture, background, icon and video back and drops the swap rules.
function restore() {
  swapSheet?.ownerNode?.remove();
  swapSheet = null;
  rules.clear();
  ruleUrls.clear();
  sheetRules = null;
  clearTimeout(sheetCheck);
  sheetCheck = 0;
  for (const img of document.querySelectorAll('img[data-pix-orig]')) {
    const src = img.getAttribute('src');
    if (ours.has(src)) img.setAttribute('src', img.dataset.pixOrig);
    delete img.dataset.pixOrig;
    img.classList.remove('pix');
  }
  for (const element of document.querySelectorAll('.pix-bg')) {
    let style = element.getAttribute('style') || '';
    for (const address of urlsIn(style)) if (ours.has(address)) style = style.split(address).join(ours.get(address));
    element.setAttribute('style', style);
    element.classList.remove('pix-bg');
  }
  for (const svg of document.querySelectorAll('svg.pix-icon')) {
    for (const property of ['-webkit-mask-image', 'mask-image', 'background-image']) svg.style.removeProperty(property);
    svg.classList.remove('pix-icon', 'pix-mask');
    if (!svg.getAttribute('style')) svg.removeAttribute('style');
  }
  for (const stop of [...videos.values()]) stop();
}
// Turns the look on or off. Turning it off puts every original picture back (restore()).
export function setPixelArt(enable) {
  enable = !!enable;
  if (!document.body) {
    document.addEventListener('DOMContentLoaded', () => setPixelArt(enable), { once: true });
    return;
  }
  if (enable === on) return;
  on = enable;
  if (on) {
    visible = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          visible.unobserve(entry.target);
          measured(entry.target, entry.boundingClientRect);
        }
      },
      { rootMargin: '300px' }
    );
    mutations = new MutationObserver(onMutations);
    mutations.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
    scan(document.body);
    queueSheetCheck();
  } else {
    mutations?.disconnect();
    visible?.disconnect();
    mutations = visible = null;
    queue.length = 0;
    restore();
  }
}
globalThis.pixelArt = {
  set: setPixelArt,
  get on() {
    return on;
  },
  stats: () => ({
    tracked,
    cached: cache.size,
    pending: pending.size,
    videos: videos.size,
    icons: icons.size,
    sheetRules: sheetRules?.filter(rule => rule.done).length ?? 0
  })
};
