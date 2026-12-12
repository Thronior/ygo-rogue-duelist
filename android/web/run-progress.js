// Imported by mobile.js and tag-ui.js (the solo and Tag screens both draw the strip).
// Run progress between duels (Discord request, 2026-11-03): the run card's VICTORIES row on the opponent and shop screens,
// solo and Tag. One marker per duel of the current loop from runDuels(), so it always matches the card: won duels filled,
// bosses as diamonds, the next duel ringed in gold, on a track filled up to the next duel.
import { runDuels, bossDuel } from './run-card.js';
import { curseDescription, curseIconFile } from './experience-ui.js';

const esc = text =>
  String(text ?? '').replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
const LOOP_DUELS = 9; // duels in one loop of a run
const STRETCH_DUELS = 3; // duels in one stretch; its last duel is the boss

// One entry per duel of the current loop: n, boss flag, state (won, lost, next, ahead), the opponent's name and the LP left.
export function runProgress(run, { content }) {
  const round = run.round || 0,
    { duels } = runDuels(run, { content, loop: (run.loop || 0) + 1, played: round });
  return duels.map((duel, index) => ({
    n: index + 1,
    boss: bossDuel(index + 1),
    state: duel ? (duel.won === false ? 'lost' : 'won') : index === round ? 'next' : 'ahead',
    name: duel?.name || '',
    lp: duel?.lp ?? null
  }));
}
// Hover text of one marker, e.g. "Duel 3 · Name · Win · 4,000 LP · Boss".
const tip = marker =>
  [
    `Duel ${marker.n}`,
    marker.name,
    { won: 'Win', lost: 'Loss', next: 'Next duel' }[marker.state],
    marker.name && marker.lp != null ? `${marker.lp.toLocaleString('en-US')} LP` : '',
    marker.boss ? 'Boss' : ''
  ]
    .filter(Boolean)
    .join(' · ');

// The strip's HTML. With deps.dialog and a boss to preview it is a button that opens the boss preview.
export function runProgressMarkup(run, deps, { compact = false } = {}) {
  const list = runProgress(run, deps),
    wins = list.filter(marker => marker.state === 'won').length,
    at = list.findIndex(marker => marker.state !== 'won'),
    next = list[at]?.state === 'next' ? `, Duel ${at + 1} next` : '';
  // With a dialog to open, the strip is the button for the next boss preview (bossPreview below).
  const preview =
    deps.dialog && nextBosses(run).length
      ? ` role="button" tabindex="0" data-boss-preview title="${nextBosses(run).length > 1 ? 'Next bosses' : 'Next boss'}"`
      : ` role="img"`;
  return `<div class="run-strip${compact ? ' compact' : ''}${preview.includes('button') ? ' has-boss-preview' : ''}"${preview} aria-label="Run progress: ${wins} of ${list.length} victories${next}"><span class="run-strip-label">VICTORIES</span><span class="run-strip-track" style="--n:${list.length};--done:${at < 0 ? list.length - 1 : at}">${list.map(marker => `<i class="${marker.state}${marker.boss ? ' boss' : ''}" title="${esc(tip(marker))}"></i>`).join('')}</span><b class="run-strip-count">${wins} / ${list.length}</b></div>`;
}

// Adds the strip to a rendered page: a band under the header on the opponent screen. The shop has no room for a band,
// so a small one goes at the end of its first heading, and portrait screens show a second one in the header instead,
// where the longest headings would not leave room (mobile.css).
export function mountRunProgress(page, run, deps, { shop = false } = {}) {
  const header = page?.querySelector(':scope>header');
  if (!run || !header) return;
  if (!shop) {
    header.insertAdjacentHTML('afterend', runProgressMarkup(run, deps));
    bindBossPreview(page, run, deps);
    return;
  }
  const markup = runProgressMarkup(run, deps, { compact: true }),
    heading = page.querySelector('.shop-stock>h3,.shop-layout aside>h3');
  if (heading) {
    const label = document.createElement('span');
    label.className = 'run-strip-heading';
    label.append(...heading.childNodes);
    heading.replaceChildren(label);
    heading.classList.add('with-run-strip');
    heading.insertAdjacentHTML('beforeend', markup);
  }
  header.insertAdjacentHTML('afterbegin', markup);
  bindBossPreview(page, run, deps);
}

// Next boss preview (Kzulu on Discord, 2026-11-15): tapping the strip shows the boss of the current stretch and its
// curses, rolled when the stretch began (boss_preview.py keeps it in run.next_boss). Tag passes its own dialog too (Teq, Discord 2026-11-27: the strip could not be tapped in Tag).
// The boss of the current stretch of three duels (the boss is the third duel of the stretch), or null when none is planned for it.
export function nextBoss(run) {
  const plan = run?.next_boss,
    round = run?.round || 0;
  if (
    !plan ||
    run.encore_active ||
    round >= LOOP_DUELS ||
    plan.loop !== (run.loop || 0) ||
    plan.round !== round - (round % STRETCH_DUELS) + 2
  )
    return null;
  // LVL 6: the first boss's curse depends on the curse taken in Duel 1, so it follows the chosen opponent's.
  const pending = plan.curses == null,
    curses = pending ? plan.variants?.[(run.route_curses?.[run.opponent] || []).join(',')] : plan.curses;
  return Array.isArray(curses) ? { opponent: plan.opponent, duel: plan.round + 1, curses, pending } : null;
}
// Tag (Teq, Discord 2026-11-29: the preview showed only 1 boss instead of both): each seat's run plans its own boss, and
// tag_campaign.view adds the teammate's plan as run.partner_next_boss, so the preview lists both bosses of the stretch.
export function nextBosses(run) {
  const own = nextBoss(run),
    partner = run?.partner_next_boss ? nextBoss({ ...run, next_boss: run.partner_next_boss }) : null;
  return [own, partner].filter(
    (boss, i, list) => boss && list.findIndex(other => other?.opponent === boss.opponent) === i
  );
}
// HTML for the boss preview window: one block per upcoming boss with its curses.
export function bossPreviewMarkup(run, { content }) {
  return nextBosses(run)
    .map(boss => bossMarkup(run, boss, content))
    .join('');
}
// One boss block: duel number, portrait and name over its background, then its curses (each once, with a count).
function bossMarkup(run, boss, content) {
  const character = content.characters[boss.opponent];
  if (!character) return '';
  // Later loops stack many copies of a curse: each is listed once with its count.
  const counts = new Map();
  for (const key of boss.curses) counts.set(key, (counts.get(key) || 0) + 1);
  const curses = [...counts]
    .map(
      ([key, count]) =>
        `<li><img src="${curseIconFile(key)}" alt=""><div><b>${esc(content.curses[key]?.[0] || key)}${count > 1 ? ` ×${count}` : ''}</b><p>${esc(curseDescription(content, key, run.challenge_level))}</p></div></li>`
    )
    .join('');
  return `<div class="boss-preview"><div class="boss-preview-hero" style="background-image:url('assets/${esc(character.background || `character-backgrounds/${boss.opponent}.jpg`)}')"><img src="assets/${esc(character.sprite)}" alt=""><div><small>Duel ${boss.duel}</small><h3>${esc(character.name)}</h3></div></div>${curses ? `<ul class="boss-preview-curses" aria-label="Boss curses">${curses}</ul>` : '<p class="muted">No curses.</p>'}${boss.pending ? '<p class="muted">Depends on the curse you take in Duel 1.</p>' : ''}</div>`;
}
// Opens the boss preview window ("Next boss" or "Next bosses"), when there is one to show.
export function bossPreview(run, deps) {
  const body = bossPreviewMarkup(run, deps);
  if (body) deps.dialog(nextBosses(run).length > 1 ? 'Next bosses' : 'Next boss', body);
}
// Makes each strip open the boss preview by click or Enter/Space, without letting the click reach the card behind it.
function bindBossPreview(page, run, deps) {
  if (!deps.dialog) return;
  for (const strip of page.querySelectorAll('.run-strip[data-boss-preview]')) {
    strip.addEventListener('click', event => {
      event.stopPropagation();
      bossPreview(run, deps);
    });
    strip.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
        bossPreview(run, deps);
      }
    });
  }
}
