// The procedural (SVG + CSS animation) menu backgrounds the game used to draw live, kept here only to export them as
// video clips offline: tools/export_menu_backgrounds.cjs loads this file and style.css in a browser, calls
// prepareExportScene() (at the end) and writes assets/backgrounds; android/web/vector-backgrounds.js now plays those
// files. Not packaged with the game. Scenes (data-scene): hex (title), rings (collector), crystals (character select),
// gold (rewards), jade (collection), embers (boss), vortex-victory / vortex-defeat (run end), duel (video).
//
// Bounded markup cache: reuse scenery without retaining live DOM or animations.
const artworkCache = new Map();
const ARTWORK_CACHE_SIZE = 14; // scene drawings kept (scene and width)
const SCENE_HEIGHT = 500; // SVG units: every scene is 500 high (the viewBox height) and as wide as its stage
const STRIKE_FLASH_MS = 430; // how long one lightning bolt shows
const STRIKE_EVERY_MS = 1000; // lightning strikes once a second in the embers scene
const HEX_FADE_START = 21; // seconds into the exported title clip when the hex cells start to fade out
// SVG points of a regular n-sided polygon of radius r around (x, y).
const polygon = (x, y, radius, sides = 6, offset = 0) =>
  Array.from({ length: sides }, (_, i) => {
    const angle = (i / sides) * Math.PI * 2 + offset;
    return `${(x + Math.cos(angle) * radius).toFixed(1)},${(y + Math.sin(angle) * radius).toFixed(1)}`;
  }).join(' ');

// Builds one scene's SVG into its stage, sized to the stage (500 units high, as wide as the stage's aspect ratio).
function draw(stage) {
  if (stage.dataset.scene === 'duel') {
    if (!stage.querySelector('.duel-video')) {
      const video = document.createElement('video');
      video.className = 'duel-video duel-spiral';
      video.muted = true;
      video.defaultMuted = true;
      video.loop = true;
      video.playsInline = true;
      video.autoplay = !paused;
      video.preload = 'auto';
      video.setAttribute('muted', '');
      video.setAttribute('playsinline', '');
      video.setAttribute('aria-hidden', 'true');
      video.poster = 'assets/duel-spiral-still.png';
      stage.append(video);
      video.addEventListener(
        'loadeddata',
        () => {
          if (video.isConnected) syncPause();
        },
        { once: true }
      );
      preloadDuelBackground(kind)
        .then(() => {
          if (video.isConnected) {
            video.src = duelBackgroundURL(kind);
            syncPause();
          }
        })
        .catch(() => {
          // Keep the poster/solid backdrop usable when offline assets are unavailable.
          if (video.isConnected) video.classList.add('unavailable');
        });
    }
    syncPause();
    return;
  }
  const bounds = stage.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const viewWidth = (SCENE_HEIGHT * bounds.width) / bounds.height,
    compact = viewWidth < SCENE_HEIGHT;
  const key = Math.round(viewWidth);
  if (stage.dataset.size === String(key)) return;
  stage.dataset.size = String(key);
  const scene = stage.dataset.scene,
    cacheKey = scene + ':' + key;
  if (artworkCache.has(cacheKey)) {
    stage.innerHTML = artworkCache.get(cacheKey);
    return;
  }
  let art = '';
  if (scene === 'hex') {
    const radius = 40,
      spacing = Math.sqrt(3) * radius;
    for (let col = -1; col < viewWidth / (radius * 1.5) + 1; col++)
      for (let row = -1; row < SCENE_HEIGHT / spacing + 1; row++) {
        const x = col * radius * 1.5,
          y = row * spacing + ((Math.abs(col) % 2) * spacing) / 2,
          points = polygon(x, y, radius),
          enter = Math.max(0, (col + row) * 0.07),
          shade = 11 + Math.random() * 5;
        art += `<g class="hex-cell" style="--enter:${enter}s"><polygon class="hex-shade" style="--shade-a:hsl(200 45% ${shade}%);--shade-b:hsl(195 45% ${shade + 12}%);--duration:16s;animation-delay:${2 + row * 0.65 + col * 0.25}s" points="${points}" fill="hsl(200 45% ${shade}%)" fill-opacity="1" stroke="#a4d9e7" stroke-opacity=".16" stroke-width="1"/></g>`;
      }
  }
  if (scene === 'rings') {
    for (const [x, y, ringRadius, reverse] of [
      [viewWidth * 0.12, compact ? 135 : 255, compact ? 130 : 210, false],
      [viewWidth * 0.88, compact ? 375 : 180, compact ? 115 : 170, true]
    ]) {
      let marks = '';
      for (let i = 0; i < 12; i++) {
        const angle = (i * Math.PI) / 6;
        marks += `<path d="M${x + Math.cos(angle) * (ringRadius - 18)} ${y + Math.sin(angle) * (ringRadius - 18)}L${x + Math.cos(angle) * (ringRadius - 7)} ${y + Math.sin(angle) * (ringRadius - 7)}"/>`;
      }
      art += `<g class="turn ${reverse ? 'reverse' : ''}" fill="none" stroke="currentColor" stroke-opacity=".38"><circle cx="${x}" cy="${y}" r="${ringRadius}"/><circle cx="${x}" cy="${y}" r="${ringRadius - 30}" stroke-dasharray="2 11"/><polygon points="${polygon(x, y, ringRadius - 42, 6)}"/><polygon points="${polygon(x, y, ringRadius - 42, 3, Math.PI / 2)}"/>${marks}</g>`;
    }
    art +=
      '<path class="wave" d="M-100 450 Q100 90 250 360 T900 220" stroke="currentColor" stroke-width="32" stroke-opacity=".06" fill="none"/><path class="wave" style="--delay:-7s" d="M-100 70 Q200 480 400 160 T900 320" stroke="currentColor" stroke-width="18" stroke-opacity=".08" fill="none"/>';
    art += `<defs><radialGradient id="realm-light"><stop stop-color="#e3b4ff" stop-opacity=".3"/><stop offset="1" stop-color="#ad48ff" stop-opacity="0"/></radialGradient></defs><circle class="pulse" cx="${viewWidth * 0.2}" cy="170" r="180" fill="url(#realm-light)"/><circle class="pulse" style="--delay:-3s" cx="${viewWidth * 0.85}" cy="380" r="180" fill="url(#realm-light)"/>`;
    for (let i = 0; i < 32; i++)
      art += `<circle class="spark" style="--delay:-${i * 0.29}s;animation-duration:${6 + (i % 6)}s" cx="${(i * 137) % viewWidth}" cy="${400 + (i % 7) * 20}" r="${0.8 + (i % 3) * 0.7}" fill="${i % 3 ? '#d8a7ff' : '#fff1bd'}"/>`;
  }
  if (scene === 'crystals') {
    art = `<g class="rays" fill="currentColor" fill-opacity=".08"><path d="M${viewWidth * 0.1} 550L15 0H70Z"/><path d="M${viewWidth * 0.9} 550L${viewWidth - 90} 0H${viewWidth - 20}Z"/></g>`;
    for (let i = 0; i < 12; i++) {
      const band = Math.min(140, viewWidth * 0.18),
        x = i % 2 ? viewWidth - 20 - ((i * 19) % band) : 20 + ((i * 23) % band),
        y = (i * 89) % 480,
        size = (compact ? 6 : 8) + (i % 4) * 3;
      art += `<g class="float" style="--delay:-${i * 0.9}s"><path d="M${x} ${y - size * 2}l${size} ${size * 2}-${size} ${size * 2}-${size}-${size * 2}Z" fill="currentColor" fill-opacity=".07" stroke="currentColor" stroke-opacity=".6"/><path d="M${x - size} ${y}h${size * 2}M${x} ${y - size * 2}v${size * 4}" stroke="currentColor" stroke-opacity=".2"/></g>`;
    }
  }
  if (scene === 'gold') {
    art = '<g class="rays" fill="currentColor" fill-opacity=".17">';
    for (let i = 0; i < 9; i++)
      art += `<path d="M${viewWidth / 2} 520L${viewWidth / 2 - 850 + i * 200} -100H${viewWidth / 2 - 795 + i * 200}Z"/>`;
    art += '</g>';
    for (let i = 0; i < 16; i++) {
      const x = (i * 137) % viewWidth,
        y = (i * 83) % 490,
        size = (i % 3) + 2;
      art += `<g class="float" style="--delay:-${i * 0.6}s"><path class="pulse" style="--delay:-${i * 0.6}s" d="M${x - size * 2} ${y}q${size * 2} 0 ${size * 2}-${size * 2}q0 ${size * 2} ${size * 2} ${size * 2}q-${size * 2} 0-${size * 2} ${size * 2}q0-${size * 2}-${size * 2}-${size * 2}" fill="currentColor"/></g>`;
    }
  }
  if (scene === 'jade') {
    art +=
      '<defs><radialGradient id="collection-mote"><stop stop-color="#bcffe7" stop-opacity=".6"/><stop offset=".4" stop-color="#87e5cc" stop-opacity=".24"/><stop offset="1" stop-color="#87e5cc" stop-opacity="0"/></radialGradient></defs>';
    for (let i = 0; i < 9; i++)
      art += `<circle class="collection-mote" style="--duration:${18 + Math.random() * 10}s;--delay:-${i * 3.7}s;animation-timing-function:linear" cx="${(i * 139 + 40) % viewWidth}" cy="${(i * 113 + 60) % SCENE_HEIGHT}" r="${12 + Math.random() * 18}" fill="url(#collection-mote)"/>`;
    for (let side = 0; side < 3; side++) {
      let lines = '';
      for (let i = 0; i < 8; i++)
        lines += `<path d="M-80 ${310 + i * 20}C${viewWidth * 0.13} ${60 + i * 20},${viewWidth * 0.22} ${440 + i * 12},${viewWidth * 0.49} ${370 + i * 12}S${viewWidth * 0.85} ${90 + i * 18},${viewWidth + 80} ${170 + i * 16}"/>`;
      const color = () => `hsl(${140 + Math.random() * 150} 65% 70%)`;
      art += `<g transform="${side ? `rotate(${side * 90} ${viewWidth / 2} 250)` : ''}"><g class="wave" style="--delay:-${side * 3}s" fill="none" stroke-width="${side ? 0.8 : 1.2}"><g class="wave-colors" style="--wave-a:${color()};--wave-b:${color()};--wave-c:${color()};--duration:${22 + Math.random() * 16}s">${lines}</g></g></g>`;
    }
  }
  if (scene === 'embers') {
    art +=
      '<defs><linearGradient id="fire-fill" x1="0" y1="1" x2="0" y2="0"><stop stop-color="#f9a42b" stop-opacity=".7"/><stop offset=".38" stop-color="#e35313" stop-opacity=".65"/><stop offset="1" stop-color="#9d2610" stop-opacity=".12"/></linearGradient><linearGradient id="fire-core" x1="0" y1="1" x2="0" y2="0"><stop stop-color="#ffe487" stop-opacity=".75"/><stop offset="1" stop-color="#ff9d28" stop-opacity=".1"/></linearGradient></defs>';
    for (let i = 0; i < Math.ceil(viewWidth / 60) + 2; i++) {
      const x = i * 60 - 20,
        height = 95 + Math.random() * 105;
      art += `<g transform="translate(${x} 520) scale(${0.6 + Math.random() * 0.5} ${height / 180})"><g class="flame" style="--duration:${1.4 + Math.random() * 1.8}s;--delay:-${i * 0.37}s"><path d="M-30 0C-54-30-18-48-25-90C-10-78-13-59-3-54C22-91-25-123 13-180C-1-141 39-130 27-100C61-121 45-145 43-150C77-108 24-74 36-47C45-65 53-61 55-78C67-38 39-16 31 0Z" fill="url(#fire-fill)"/><path d="M-12 0C-32-25-4-40-8-72C7-63 1-46 12-39C25-58 11-71 24-94C22-62 41-44 27-22L17 0Z" fill="url(#fire-core)"/></g></g>`;
    }
    for (let i = 0; i < 18; i++)
      art += `<path class="spark" style="--delay:-${i * 0.53}s;animation-duration:${4 + (i % 4)}s" d="M${(i * 179) % viewWidth} ${410 + ((i * 61) % 120)}l3 -9" stroke="${i % 3 ? 'currentColor' : '#ffdc9a'}" stroke-width="${(i % 3) + 1}"/>`;
  }
  if (scene === 'vortex-victory' || scene === 'vortex-defeat') {
    // Shared geometry and motion; only the palette changes with the outcome.
    const radius = Math.hypot(viewWidth / 2, 250) * 1.2;
    art += `<g transform="translate(${viewWidth / 2} 250)"><g class="outcome-orbit">`;
    for (let i = 0; i < 26; i++)
      art += `<g transform="rotate(${i * 137.5})"><g class="outcome-card ${i % 3 === 0 ? 'accent' : ''}" style="--reach:${radius}px;--delay:-${(i * 28) / 26}s"><rect x="-16" y="-23" width="32" height="46" rx="2"/><rect x="-12" y="-19" width="24" height="38" rx="1"/></g></g>`;
    art += '</g></g>';
  }
  stage.innerHTML = `<svg class="art" viewBox="0 0 ${viewWidth} 500" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${art}</svg><div class="veil"></div>`;
  if (scene === 'crystals') {
    const dots = [[5], [1, 9], [1, 5, 9], [1, 3, 7, 9], [1, 3, 5, 7, 9], [1, 3, 4, 6, 7, 9]];
    stage.insertAdjacentHTML(
      'beforeend',
      `<div class="dice-space" aria-label="Rotating crystal die"><div class="dice">${dots.map(face => `<div class="dice-face">${face.map(pip => `<span class="pip" style="grid-area:${Math.ceil(pip / 3)}/${((pip - 1) % 3) + 1}"></span>`).join('')}</div>`).join('')}</div></div>`
    );
  }
  if (scene === 'embers')
    stage
      .querySelector('.veil')
      .insertAdjacentHTML(
        'beforebegin',
        `<svg class="lightning-layer" viewBox="0 0 ${viewWidth} 500" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><g class="lightning" fill="none" stroke-linejoin="round"><path stroke="#ff421f" stroke-width="14" opacity=".13"/><path stroke="#ff9a53" stroke-width="5" opacity=".45"/><path stroke="#ffe4ab" stroke-width="1.6"/></g></svg>`
      );
  if (artworkCache.size >= ARTWORK_CACHE_SIZE) artworkCache.delete(artworkCache.keys().next().value);
  artworkCache.set(cacheKey, stage.innerHTML);
}

// The embers scene's lightning: a random bolt with forks, flashed for 430 ms.
function strike() {
  if (!root?.isConnected || paused) return;
  const stage = root.querySelector('[data-scene=embers]');
  if (!stage) return;
  const bolt = stage.querySelector('.lightning');
  if (!bolt) return;
  const viewWidth = stage.querySelector('svg').viewBox.baseVal.width;
  let x = viewWidth * (0.12 + Math.random() * 0.76),
    y = -10,
    pathData = `M${x} ${y}`;
  for (let i = 0; i < 13; i++) {
    const previousX = x,
      previousY = y;
    x = Math.max(8, Math.min(viewWidth - 8, x + (Math.random() - 0.5) * viewWidth * 0.24));
    y += 32 + Math.random() * 18;
    pathData += `L${x} ${y}`;
    if (i > 1 && i < 10 && Math.random() < 0.65) {
      let forkX = previousX,
        forkY = previousY;
      pathData += `M${forkX} ${forkY}`;
      const direction = Math.random() < 0.5 ? -1 : 1;
      for (let step = 0; step < 4; step++) {
        forkX += direction * (10 + Math.random() * 25);
        forkY += 8 + Math.random() * 18;
        pathData += `L${forkX} ${forkY}`;
      }
      pathData += `M${x} ${y}`;
    }
  }
  lightningAnimation?.cancel();
  for (const path of bolt.children) path.setAttribute('d', pathData);
  lightningAnimation = bolt.animate(
    [
      { opacity: 0 },
      { opacity: 1, offset: 0.06 },
      { opacity: 0.3, offset: 0.18 },
      { opacity: 0.85, offset: 0.3 },
      { opacity: 0 }
    ],
    { duration: STRIKE_FLASH_MS, fill: 'forwards' }
  );
}

let root = null,
  stage = null,
  host = null,
  scene = null,
  observer = null,
  lightningAnimation = null,
  strikeTimer = null,
  paused = false,
  drawFrame = 0,
  drawTimer = 0,
  sceneStarted = 0,
  simpleMode = false;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
// Removes the current background, its video, timers and observers.
function clearBackground() {
  const video = root?.querySelector('video.duel-video');
  if (video) {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }

  cancelAnimationFrame(drawFrame);
  clearTimeout(drawTimer);
  drawFrame = drawTimer = 0;
  clearInterval(strikeTimer);
  strikeTimer = null;
  lightningAnimation?.cancel();
  lightningAnimation = null;
  observer?.disconnect();
  observer = null;
  root?.remove();
  host?.classList.remove('game-vector-host');
  root = null;
  stage = null;
  host = null;
  scene = null;
}
// Puts the background `kind` behind `target` (null kind removes it); simple = the plain colour only.
export function setVectorBackground(target, kind, simple = false) {
  if (kind === scene && simple === simpleMode && root && target) {
    if (target !== host || !root.isConnected) {
      host?.classList.remove('game-vector-host');
      host = target;
      host.classList.add('game-vector-host');
      host.prepend(root);
      // Duel rendering replaces the board DOM. Keep ready artwork and its phase.
      const elapsed = performance.now() - sceneStarted;
      for (const animation of root.getAnimations({ subtree: true })) animation.currentTime = elapsed;
    }
    return;
  }
  clearBackground();
  simpleMode = simple;
  if (!target || !kind) return;
  host = target;
  scene = kind;
  sceneStarted = performance.now();
  host.classList.add('game-vector-host');
  root = document.createElement('div');
  root.className = 'game-vector-background' + (simple ? ' simple' : '');
  root.setAttribute('aria-hidden', 'true');
  stage = document.createElement('div');
  stage.className = 'bg-stage';
  stage.dataset.scene = kind;
  root.append(stage);
  host.prepend(root);
  if (simple) {
    stage.classList.add('ready');
    return;
  }
  // Let the menu and its solid base colour paint before constructing decorative SVG.
  const current = stage;
  drawFrame = requestAnimationFrame(() => {
    drawFrame = 0;
    drawTimer = setTimeout(() => {
      drawTimer = 0;
      if (stage !== current || !current.isConnected) return;
      draw(current);
      current.classList.add('ready');
      observer = new ResizeObserver(() => {
        if (stage === current) draw(current);
      });
      observer.observe(current);
    }, 0);
  });
  syncPause();
}
// Pauses every animation and the video while the page is hidden, reduced motion is on, or a card inspection is open.
function syncPause() {
  paused =
    document.hidden || reduced.matches || !!document.querySelector('dialog[open] .inspect,.inspection-modal[open]');
  if (root && root.classList.contains('paused') !== paused) root.classList.toggle('paused', paused);
  const video = root?.querySelector('.duel-video');
  if (video) {
    if (paused) video.pause();
    else if (video.paused) video.play().catch(() => {});
  }
  if (paused) {
    lightningAnimation?.pause();
    clearInterval(strikeTimer);
    strikeTimer = null;
  } else {
    lightningAnimation?.play();
    if (!simpleMode && scene === 'embers' && !strikeTimer) strikeTimer = setInterval(strike, STRIKE_EVERY_MS);
  }
}
// Watches the screen (app's first child and open dialogs) and picks the background that fits it; returns an uninstall
// function.
export function installVectorBackgrounds(app, modal, settings = () => ({})) {
  if (!document.querySelector('link[data-vector-backgrounds]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('./vector-backgrounds.css?v=duel-video-simple-9', import.meta.url).href;
    link.dataset.vectorBackgrounds = '';
    document.head.append(link);
  }
  let frame = 0;
  function refresh() {
    frame = 0;
    const simple = !!settings().simpleBackgrounds;
    document.documentElement.classList.toggle('simple-backgrounds', simple);
    const reward = [...document.querySelectorAll('dialog[open]')].find(
      dialog => dialog.matches('.pack-theatre') || dialog.querySelector('.reward-screen,.reward-tally')
    );
    const page = app.firstElementChild;
    let target = reward || page,
      kind = null;
    if (reward) kind = 'gold';
    else if (page) {
      const runOutcome = page.querySelector('[data-run-outcome]')?.dataset.runOutcome;
      const collectorResult = !page.matches('.draft-pvp') && page.querySelector('.collector-result');
      if (runOutcome) kind = 'vortex-' + runOutcome;
      else if (collectorResult) {
        target = collectorResult;
        kind = collectorResult.classList.contains('triumph') ? 'vortex-victory' : 'vortex-defeat';
      } else if (page.matches('.duel')) kind = 'duel';
      else if (page.matches('.title')) kind = 'hex';
      else if (page.matches('.boss') || page.querySelector('.boss-banner')) kind = 'embers';
      else if (page.matches('.character-select-page') || page.querySelector('.char-layout')) kind = 'crystals';
      else if (page.querySelector('.collection-nav')) kind = 'jade';
      else if (page.matches('.collector-page')) kind = 'rings';
      else if (simple) kind = page.matches('.shop') ? 'shop' : 'plain';
    }
    setVectorBackground(target, kind, simple);
    syncPause();
  }
  function queue() {
    if (!frame) frame = requestAnimationFrame(refresh);
  }
  const changes = new MutationObserver(records => {
    if (
      records.some(
        record =>
          record.target === app ||
          record.target === document.body ||
          record.target === modal ||
          record.target instanceof HTMLDialogElement
      )
    )
      queue();
  });
  changes.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['open', 'class']
  });
  document.addEventListener('duel-background-change', queue);
  document.addEventListener('visibilitychange', syncPause);
  reduced.addEventListener('change', syncPause);
  const suspend = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    changes.disconnect();
    clearBackground();
  };
  const resume = () => {
    changes.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open', 'class']
    });
    queue();
  };
  window.addEventListener('pagehide', suspend);
  window.addEventListener('pageshow', resume);
  queue();
  return () => {
    suspend();
    document.removeEventListener('duel-background-change', queue);
    document.removeEventListener('visibilitychange', syncPause);
    reduced.removeEventListener('change', syncPause);
    window.removeEventListener('pagehide', suspend);
    window.removeEventListener('pageshow', resume);
  };
}

// Offline export hook. This module is never packaged with the game.
// Returns a function that sets every animation of the scene to time t (seconds), so frames can be captured one by one.
export function prepareExportScene(element, kind) {
  root = element;
  stage = element.firstElementChild;
  scene = kind;
  paused = false;
  draw(stage);
  stage.classList.add('ready');
  if (kind === 'hex') stage.querySelector('.veil').style.animationDuration = '12s';
  stage.getBoundingClientRect();
  const animations = root.getAnimations({ subtree: true });
  for (const animation of animations) animation.pause();
  let lastStrike = -1;
  const hexCells =
    kind === 'hex'
      ? [...stage.querySelectorAll('.hex-cell')].map(cell => {
          const box = cell.querySelector('polygon').getBBox(),
            viewWidth = stage.querySelector('svg').viewBox.baseVal.width;
          return {
            cell,
            delay: Math.max(
              0,
              ((box.x + box.width / 2) / viewWidth + (SCENE_HEIGHT - box.y - box.height / 2) / SCENE_HEIGHT) * 0.65
            )
          };
        })
      : [];
  return time => {
    for (const animation of animations) animation.currentTime = time * 1000;
    if (kind === 'hex' && time >= HEX_FADE_START) {
      for (const { cell, delay } of hexCells) {
        const progress = Math.min(1, Math.max(0, (time - HEX_FADE_START - delay) / 0.35));
        cell.style.setProperty('animation', 'none', 'important');
        cell.style.opacity = 1 - progress;
        cell.style.transform = `scale(${1 - 0.8 * progress})`;
      }
    }
    if (kind === 'embers') {
      const second = Math.floor(time);
      if (second !== lastStrike) {
        lastStrike = second;
        strike();
        lightningAnimation?.pause();
      }
      if (lightningAnimation) lightningAnimation.currentTime = (time - second) * 1000;
    }
  };
}
