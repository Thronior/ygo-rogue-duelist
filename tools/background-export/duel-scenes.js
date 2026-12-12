// Offline only: the seven code-drawn duel backgrounds, exported to video by tools/export_duel_scenes.cjs.
// Scenes are drawn on a 1024 x 1024 stage centred on the field. `seconds` is the loop: every layer repeats a
// whole number of times inside it, so the last frame runs straight into the first.
(() => {
  const url = (width, height, body) =>
    `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 ${width} ${height}'>${body}</svg>`)}")`;
  const rng = seed => () => (
    (seed = (Math.imul(seed ^ (seed >>> 15), seed | 1) + 0x6d2b79f5) | 0),
    ((seed ^ (seed >>> 14)) >>> 0) / 4294967296
  );
  const attr = style => style.replaceAll('"', '&quot;');
  const layer = (cls, style = '') => `<div class="l ${cls}" style="${attr(style)}"></div>`;
  // A tiled layer moves by `tiles` whole tiles per loop, so its picture lands exactly on itself.
  const scroll = (direction, image, tile, tiles, seconds) => {
    const distance = tile * tiles,
      size = `background:${image} 0 0/${tile}px ${tile}px;`;
    return layer(
      'scroll',
      size +
        (direction === 'left'
          ? `right:-${distance}px;bottom:0;--to:-${distance}px,0`
          : direction === 'up'
            ? `right:0;bottom:-${distance}px;--to:0,-${distance}px`
            : `right:0;bottom:0;top:-${distance}px;--to:0,${distance}px`) +
        `;animation-duration:${seconds}s`
    );
  };
  const dots = (seed, count, sizes, color) => {
    const random = rng(seed);
    let svg = '';
    for (let i = 0; i < count; i++) {
      const size = sizes[Math.floor(random() * sizes.length)];
      svg += `<circle cx='${(12 + random() * 488).toFixed(1)}' cy='${(12 + random() * 488).toFixed(1)}' r='${size}' fill='${color}' opacity='${(0.4 + random() * 0.6).toFixed(2)}'/>`;
    }
    return url(512, 512, svg);
  };
  const sparks = (seed, count, sizes) => {
    const random = rng(seed);
    let svg = `<defs><radialGradient id='e'><stop offset='0' stop-color='#ffe9b0'/><stop offset='.35' stop-color='#ff9a3c'/><stop offset='1' stop-color='#ff3c00' stop-opacity='0'/></radialGradient></defs>`;
    for (let i = 0; i < count; i++) {
      const size = sizes[Math.floor(random() * sizes.length)];
      svg += `<circle cx='${(16 + random() * 480).toFixed(1)}' cy='${(16 + random() * 480).toFixed(1)}' r='${size}' fill='url(#e)' opacity='${(0.5 + random() * 0.5).toFixed(2)}'/>`;
    }
    return url(512, 512, svg);
  };
  // Twelve-fold, so turning it by 60 degrees lands on itself.
  function ring() {
    const centre = 500,
      gold = '#e8c47a';
    let svg = `<g fill='none' stroke='${gold}'><circle cx='${centre}' cy='${centre}' r='480' stroke-width='5' opacity='.6'/><circle cx='${centre}' cy='${centre}' r='446' stroke-width='3' opacity='.45'/><circle cx='${centre}' cy='${centre}' r='360' stroke-width='3.5' opacity='.4'/>`;
    for (let i = 0; i < 72; i++) {
      const angle = (i * 5 * Math.PI) / 180,
        long = i % 6 === 0,
        innerRadius = long ? 446 : 462;
      svg += `<line x1='${(centre + Math.cos(angle) * innerRadius).toFixed(1)}' y1='${(centre + Math.sin(angle) * innerRadius).toFixed(1)}' x2='${(centre + Math.cos(angle) * 480).toFixed(1)}' y2='${(centre + Math.sin(angle) * 480).toFixed(1)}' stroke-width='${long ? 5 : 3}' opacity='.6'/>`;
    }
    for (let i = 0; i < 12; i++) {
      const angle = ((i * 30 + 15) * Math.PI) / 180,
        x = centre + Math.cos(angle) * 403,
        y = centre + Math.sin(angle) * 403;
      svg += `<g transform='translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${i * 30 + 105})' stroke-width='3.5' opacity='.6'><path d='M-18 16L0-20L18 16Z'/><circle r='5'/></g>`;
    }
    return url(1000, 1000, svg + '</g>');
  }
  // An aurora curtain tile, 1024 wide so it tiles across: uneven vertical rays standing on a wavy lower edge, bright at
  // the edge and fading up through green to violet. Wave and ray heights use whole cycles per tile so the seam is clean.
  function curtain(seed, { w: width = 1024, h: height, base, amp, k: cycles, rays, tall, edge, low, high }) {
    const random = rng(seed),
      fullTurn = Math.PI * 2,
      phases = [random() * fullTurn, random() * fullTurn, random() * fullTurn, random() * fullTurn];
    let svg = '';
    const ground = x =>
      base * height +
      amp[0] * Math.sin((fullTurn * cycles[0] * x) / width + phases[0]) +
      amp[1] * Math.sin((fullTurn * cycles[1] * x) / width + phases[1]);
    const lift = x =>
      0.5 +
      0.3 * Math.sin((fullTurn * 2 * x) / width + phases[2]) +
      0.2 * Math.sin((fullTurn * 7 * x) / width + phases[3]);
    for (let x = 0; x < width;) {
      const step = rays[0] + random() * (rays[1] - rays[0]),
        y = ground(x),
        rayHeight = (tall[0] + (tall[1] - tall[0]) * lift(x)) * (0.7 + 0.3 * random()),
        opacity = (0.25 + 0.6 * lift(x) * random() + 0.15).toFixed(2);
      for (const offset of [-width, 0, width])
        svg += `<rect x='${(x + offset).toFixed(1)}' y='${(y - rayHeight).toFixed(1)}' width='${(step * 1.6).toFixed(1)}' height='${(rayHeight + 26).toFixed(1)}' fill='url(#g)' opacity='${opacity}'/>`;
      x += step;
    }
    return url(
      width,
      height,
      `<defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${high}' stop-opacity='0'/><stop offset='.35' stop-color='${high}' stop-opacity='.35'/><stop offset='.68' stop-color='${low}' stop-opacity='.62'/><stop offset='.86' stop-color='${edge}' stop-opacity='.78'/><stop offset='1' stop-color='${edge}' stop-opacity='0'/></linearGradient><filter id='f' x='-5%' y='-5%' width='110%' height='110%'><feGaussianBlur stdDeviation='2.5 5'/></filter></defs><g filter='url(#f)'>${svg}</g>`
    );
  }
  // A curtain scrolls one whole tile per loop inside a wrapper that rises and brightens.
  const drape = (key, image, top, height, direction, seconds) =>
    `<div class="l sway ${key}">` +
    layer(
      'curtain',
      `top:${top}px;height:${height}px;background:${image} 0 0/1024px ${height}px repeat-x;` +
        (direction === 'left' ? 'left:0;right:-1024px;--to:-1024px,0' : 'left:-1024px;right:0;--to:1024px,0') +
        `;animation-duration:${seconds}s`
    ) +
    '</div>';
  // Six-fold, the same for 60 degrees.
  function star() {
    const centre = 500,
      gold = '#e8c47a',
      point = (i, radius) => {
        const angle = (i / 6) * Math.PI * 2 - Math.PI / 2;
        return `${(centre + Math.cos(angle) * radius).toFixed(1)} ${(centre + Math.sin(angle) * radius).toFixed(1)}`;
      },
      triangle = offset => `M${point(offset, 352)}L${point(2 + offset, 352)}L${point(4 + offset, 352)}Z`;
    return url(
      1000,
      1000,
      `<g fill='none' stroke='${gold}' stroke-width='4.5' opacity='.5'><path d='${triangle(0)}'/><path d='${triangle(1)}'/><circle cx='${centre}' cy='${centre}' r='176'/><circle cx='${centre}' cy='${centre}' r='58'/></g>`
    );
  }
  // Hieroglyphs from the Unicode Egyptian block, set in temple columns: ankh, eye of Horus, djed, was sceptre,
  // scarab, falcon, cobra, owl, feather, sun, lotus, water, reed, viper, mouth, hand, house, quail chick, foot.
  const HIEROGLYPHS = [
    0x132f9, 0x13080, 0x132bd, 0x13300, 0x131a3, 0x13143, 0x13197, 0x13153, 0x13184, 0x131f3, 0x131b8, 0x13216, 0x131cb,
    0x13191, 0x1308b, 0x1309d, 0x13250, 0x13171, 0x130c0, 0x133cf
  ];
  function hieroglyphs(seed, columns, rows, size, color, rule) {
    const random = rng(seed),
      width = 512 / columns,
      height = 512 / rows;
    let svg = `<g font-family='Segoe UI Historic' font-size='${size}' text-anchor='middle' fill='${color}'>`;
    for (let column = 0; column < columns; column++) {
      svg += `<line x1='${column * width}' y1='0' x2='${column * width}' y2='512' stroke='${rule}' stroke-width='2'/>`;
      for (let row = 0; row < rows; row++) {
        if (random() < 0.12) continue;
        const glyph = String.fromCodePoint(HIEROGLYPHS[Math.floor(random() * HIEROGLYPHS.length)]);
        svg += `<text x='${(column + 0.5) * width}' y='${(row + 0.5) * height + size * 0.36}' opacity='${(0.55 + random() * 0.45).toFixed(2)}'>&#x${glyph.codePointAt(0).toString(16)};</text>`;
      }
    }
    return url(512, 512, svg + '</g>');
  }
  const round = (radius, image, seconds, back, turn) =>
    layer(
      'round',
      `--r:${radius}px;--turn:${back ? '-' : ''}${turn}deg;background-image:${image};animation-duration:${seconds}s`
    );
  window.duelScenes = {
    summoning: {
      seconds: 24,
      palette: '#0a1016',
      html: () =>
        `<div class="still glow"></div>${round(306, ring(), 24, false, 60)}${round(306, star(), 24, true, 60)}`
    },
    stars: {
      seconds: 60,
      palette: '#070a16',
      html: () =>
        scroll('left', dots(11, 44, [1.3, 1.6], '#cfe2ff'), 256, 1, 60) +
        scroll('left', dots(23, 40, [1.9, 2.3], '#ffffff'), 512, 1, 60) +
        scroll('left', dots(37, 14, [3, 3.6], '#bcd6ff'), 512, 2, 60)
    },
    embers: {
      seconds: 48,
      palette: '#1a0a0a',
      html: () =>
        scroll('up', sparks(5, 30, [4, 5]), 512, 1, 48) +
        scroll('up', sparks(9, 16, [6, 8]), 512, 2, 48) +
        scroll('up', sparks(14, 8, [10, 13]), 512, 3, 48)
    },
    // Natural curtains, a little softer (user, 2026-11-23): three wavy ray curtains drifting at different speeds over
    // a faint glow. 48 s loop and a higher crf keep the clip under the old one's 0.96 MB. Every period divides 48 s.
    aurora: {
      seconds: 48,
      crf: 29,
      palette: '#08141f',
      html: () =>
        `<div class="still sky" style="${attr(`background:${dots(41, 60, [1, 1.3, 1.6], '#d6e8ff')} 0 0/512px 512px`)}"></div>${layer('haze')}` +
        drape(
          'c',
          curtain(73, {
            h: 420,
            base: 0.8,
            amp: [34, 14],
            k: [2, 5],
            rays: [4, 10],
            tall: [90, 210],
            edge: '#9fe6ff',
            low: '#3aa8e0',
            high: '#3b4fb0'
          }),
          240,
          420,
          'right',
          48
        ) +
        drape(
          'b',
          curtain(52, {
            h: 480,
            base: 0.78,
            amp: [50, 18],
            k: [1, 4],
            rays: [3, 9],
            tall: [120, 280],
            edge: '#b9ffe0',
            low: '#2fd39a',
            high: '#7a52d8'
          }),
          120,
          480,
          'left',
          48
        ) +
        drape(
          'a',
          curtain(31, {
            h: 560,
            base: 0.8,
            amp: [70, 22],
            k: [1, 3],
            rays: [2, 7],
            tall: [150, 360],
            edge: '#d8fff0',
            low: '#45f0b0',
            high: '#9a5ae0'
          }),
          40,
          560,
          'right',
          48
        )
    },
    ripples: {
      seconds: 16,
      palette: '#061319',
      html: () => [0, 1, 2, 3].map(i => layer('ring', `animation-delay:${-i * 4}s`)).join('')
    },
    rays: {
      seconds: 24,
      palette: '#1b1409',
      html: () => layer('fan a') + layer('fan b') + `<div class="still fade"></div>`
    },
    glyphs: {
      seconds: 48,
      palette: '#0b0d0a',
      html: () =>
        scroll('down', hieroglyphs(4, 16, 16, 22, '#4d6a5a70', '#3d5a4a18'), 512, 1, 48) +
        scroll('down', hieroglyphs(12, 11, 11, 34, '#9a8344', '#a8853a30'), 512, 2, 48) +
        `<div class="still fade"></div>`
    }
  };
})();
