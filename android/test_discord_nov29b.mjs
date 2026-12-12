// Discord fixes, 2026-11-29 (second batch), client side. The game-rule halves (relic locks, Tag boss plans, preview
// eligibility, relic names) are in tools/test_discord_nov29b.py.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { relicImage } from './web/ui-art.js';
import { nextBoss, nextBosses, bossPreviewMarkup, bossPreview, runProgressMarkup } from './web/run-progress.js';
import { hasCode, hasCodeAnyName } from './source-text.mjs';
// relic-inspect.js listens on the document when it loads.
globalThis.document ??= { addEventListener() {} };
const { relicCard } = await import('./web/relic-inspect.js');

const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const content = JSON.parse(read('./web/content.json'));
let checks = 0;
const ok = (value, message) => {
  assert.ok(value, message);
  checks++;
};

// 1. Free Duels relic picker (Sigma): hover tooltip with the whole text, and hold / right-click / a controller's X
// (gamepad.js replays X as a 500+ ms touch press) open the shared relic card, like the Draft screen's tiles.
const sandbox = read('./web/sandbox-setup.js');
ok(hasCode(sandbox, "import {relicCard} from './relic-inspect.js'"), 'the picker uses the shared relic card');
ok(
  hasCodeAnyName(
    sandbox,
    'class="sandbox-relic" data-relic="${esc(NAME)}" aria-pressed="${picked.has(NAME)}" title="${esc(this.relicTip(NAME))}"'
  ),
  'each tile has the full effect as its tooltip'
);
ok(
  hasCodeAnyName(sandbox, "NAME.addEventListener('contextmenu'") &&
    // The hold time is 500 ms, written as a number or as a named constant set to 500.
    (hasCode(sandbox, 'setTimeout(()=>{hold=null;inspect(tile.dataset.relic)},500)') ||
      (hasCode(sandbox, 'const HOLD_MS=500;') &&
        hasCode(sandbox, 'setTimeout(()=>{hold=null;inspect(tile.dataset.relic)},HOLD_MS)'))),
  'right-click and a 500 ms hold inspect'
);
ok(
  hasCode(sandbox, "if(Date.now()-heldAt<800&&e.target.closest('[data-relic]'))return;") ||
    (hasCode(sandbox, 'const AFTER_HOLD_IGNORE_MS=800;') &&
      hasCodeAnyName(
        sandbox,
        "if(Date.now()-heldAt<AFTER_HOLD_IGNORE_MS&&NAME.target.closest('[data-relic]'))return;"
      )),
  'the tap that ends a hold does not toggle the relic'
);
ok(hasCode(sandbox, "inspectRelic(key){if(this.content.artifacts[key])this.dialog('',relicCard(this.content,key))}"));
ok(hasCode(read('./web/gamepad.js'), 'HOLD_MS=560'), "the controller hold lasts past the picker's 500 ms timer");
const longest = Object.keys(content.artifacts)
  .filter(k => (content.sandboxRelics || []).includes(k))
  .sort((a, b) => content.artifacts[b][2].length - content.artifacts[a][2].length)[0];
ok(
  longest &&
    relicCard(content, longest).includes(
      content.artifacts[longest][2]
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
    ),
  'the relic card shows the whole effect'
);

// 4. Invisible route relic art (Eriko): apostrophes and brackets are escaped, so a CSS url('...') stays whole.
const catalogue = relicImage("Duelist's Catalogue.png");
ok(!/['()]/.test(catalogue) && catalogue === 'assets/relics/Duelist%27s%20Catalogue.png', catalogue);
const reveal = read('./web/encounter-reveal.js');
ok(hasCode(reveal, "background-image:url('${relicImage(info.art)}')"));
const quoted = Object.entries(content.artifactInfo).filter(([, v]) => typeof v.art === 'string' && /['()]/.test(v.art));
ok(quoted.length > 0, 'some relic art names have apostrophes or brackets');
for (const [key, v] of quoted) {
  const url = relicImage(v.art);
  ok(!/['()]/.test(url), `${key}: ${url}`);
  ok(decodeURIComponent(url) === `assets/relics/${v.art}`, `${key} still finds its preloaded copy`);
}
ok(relicImage(46986414) === 'assets/relics/46986414.jpg', 'card-art relics are unchanged');

// 3. Tag boss preview (Teq): both seats' planned bosses.
const ids = Object.keys(content.characters)
  .map(Number)
  .filter(i => content.characters[i].sprite)
  .slice(5, 7);
const run = {
  round: 4,
  loop: 0,
  challenge_level: 0,
  next_boss: { loop: 0, round: 5, opponent: ids[0], curses: [Object.keys(content.curses)[0]] },
  partner_next_boss: { loop: 0, round: 5, opponent: ids[1], curses: [] }
};
ok(nextBosses(run).length === 2 && nextBosses(run)[1].opponent === ids[1]);
ok(nextBosses({ ...run, partner_next_boss: undefined }).length === 1, 'solo keeps one boss');
ok(nextBosses({ ...run, partner_next_boss: run.next_boss }).length === 1, 'the same boss is not listed twice');
ok(nextBoss(run).opponent === ids[0]);
const html = bossPreviewMarkup(run, { content });
ok(
  (html.match(/class="boss-preview"/g) || []).length === 2 &&
    html.includes(content.characters[ids[0]].name) &&
    html.includes(content.characters[ids[1]].name),
  'both bosses are shown'
);
let title = '';
bossPreview(run, {
  content,
  dialog: t => {
    title = t;
  }
});
ok(title === 'Next bosses', title);
bossPreview(
  { ...run, partner_next_boss: null },
  {
    content,
    dialog: t => {
      title = t;
    }
  }
);
ok(title === 'Next boss', title);
ok(/title="Next bosses"/.test(runProgressMarkup(run, { content, dialog: () => {} })));
ok(
  /data-boss-preview/.test(runProgressMarkup({ ...run, next_boss: null }, { content, dialog: () => {} })),
  "a strip opens with only the teammate's plan"
);
const css = read('./web/mobile.css');
ok(hasCode(css, '.boss-preview+.boss-preview{'), 'the two bosses are separated');

// 5. Meerkat secret (Deds): the whole picture, standing on the bottom edge, not a cut-off strip blown up to full height.
ok(/\.meerkat-overlay img\s*\{[^}]*object-fit:\s*contain;\s*object-position:\s*50% 100%/.test(css));
ok(!/\.meerkat-overlay img\s*\{[^}]*object-fit:\s*cover/.test(css));
ok(hasCode(css, '@media(orientation:portrait){.meerkat-overlay img{width:100vw;margin-left:-25vw}}'));

// 7. Transplant names (Sigma) in the client data and every language bundle.
for (const attr of ['light', 'dark', 'fire', 'water', 'wind', 'earth']) {
  const [name, , text] = content.artifacts['attribute_' + attr];
  ok(name === attr[0].toUpperCase() + attr.slice(1) + ' Transplant', name);
  ok(text.includes('With other Transplant relics') && !text.includes('Surgery'), text);
  ok(content.artifactInfo['attribute_' + attr].art.endsWith('Surgery.svg'), 'the art file is unchanged');
}
const transplant = {
  de: 'transplantat',
  es: 'Transplante',
  fr: 'Transplantation',
  it: 'Trapianto',
  pt: 'Transplante',
  ja: '移植手術',
  ko: '이식 수술',
  zh: '移植手术'
};
for (const [lang, word] of Object.entries(transplant)) {
  const ui = JSON.parse(read(`./web/i18n/${lang}.json`)).ui;
  for (const attr of ['Light', 'Dark', 'Fire', 'Water', 'Wind', 'Earth'])
    ok(ui[`${attr} Transplant`]?.includes(word), `${lang} ${attr}: ${ui[`${attr} Transplant`]}`);
  ok(
    ui[
      'Your monsters in your hand, Deck, GY and on the field become WIND. With other Transplant relics, they have all of those Attributes.'
    ],
    lang
  );
  ok(ui['Hold or right-click a relic to read its full effect.'] && ui['Next bosses'], lang);
}
console.log(
  `PASS test_discord_nov29b.mjs (${checks} checks): Free Duels relic details, escaped relic art URLs, both Tag bosses, whole meerkat, Transplant names`
);
