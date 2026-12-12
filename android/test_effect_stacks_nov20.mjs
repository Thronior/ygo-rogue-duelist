// Stacked curses (Nori, Discord 2026-11-19): repeated curses show once with a ×N badge in every curse icon list.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { hasCode, hasCodeAnyName } from './source-text.mjs';
const root = fileURLToPath(new URL('../', import.meta.url)),
  read = p => fs.readFileSync(root + p, 'utf8');
const { curseStacks, curseIcons, curseCountBadge, curseInfoMarkup } = await import('./web/experience-ui.js');
const content = JSON.parse(read('android/web/content.json').replace(/^﻿/, ''));
let checks = 0;
const same = (a, b, m) => {
    assert.deepEqual(a, b, m);
    checks++;
  },
  ok = (v, m) => {
    assert(v, m);
    checks++;
  };
const buttons = html =>
  [...html.matchAll(/<button [^>]*data-curse="([^"]+)"[^>]*>(.*?)<\/button>/g)].map(m => ({
    key: m[1],
    count: +(m[0].match(/data-count="(\d+)"/)?.[1] || 1),
    badge: m[2].match(/×(\d+)/)?.[1]
  }));

// Grouping keeps first-seen order and counts every copy.
same(
  curseStacks(['trap_jammer', 'frailty', 'trap_jammer', 'tax', 'trap_jammer', 'frailty']),
  [
    { key: 'trap_jammer', count: 3 },
    { key: 'frailty', count: 2 },
    { key: 'tax', count: 1 }
  ],
  'stacks in order'
);
same(curseStacks(undefined), [], 'no curses');

// Solo and Tag icon rows: one button per curse, ×N only on repeats, data-count for the dialog.
for (const tag of [false, true]) {
  const html = curseIcons(content, ['trap_jammer', 'tax', 'trap_jammer', 'trap_jammer'], tag);
  same(
    buttons(html),
    [
      { key: 'trap_jammer', count: 3, badge: '3' },
      { key: 'tax', count: 1, badge: undefined }
    ],
    'grouped icons, tag=' + tag
  );
  ok(html.includes(tag ? 'data-tag="curse-info"' : 'data-do="curse-info"'), 'keeps the tap action, tag=' + tag);
  // No native title: it overlapped the hover description (Voidmaster94 on itch.io, 2026-11-27); the label still translates.
  ok(!html.includes('title=') && html.includes('aria-label="Trap Jammer"'), 'no native title tooltip, label kept');
}
same(curseCountBadge(1), '', 'single copy has no badge');

// The dialog shows the stack count above the curse text; single curses are unchanged.
{
  const one = curseInfoMarkup(content, 'trap_jammer', 0, 1),
    three = curseInfoMarkup(content, 'trap_jammer', 0, 3);
  same(one, `<p>${content.curses.trap_jammer[1]}</p>`, 'single dialog unchanged');
  ok(three.includes('×3') && three.endsWith(one), 'stacked dialog adds ×3');
}

// Every caller goes through the grouped markup: solo routes/duel strip, Tag routes, both dialogs, replay viewer.
{
  const mobile = read('android/web/mobile.js'),
    tagUI = read('android/web/tag-ui.js'),
    reveal = read('android/web/encounter-reveal.js'),
    replay = read('android/web/duel-replay-viewer.js');
  ok(
    /a\s*===\s*['"]curse-info['"]\s*\)\s*\{\s*dialog\s*\([^;]*curseInfoMarkup\s*\([^;]*el\.dataset\.count/.test(mobile),
    'solo dialog reads the count'
  );
  ok(
    /action\s*===\s*['"]curse-info['"]\s*\)\s*\{\s*this\.dialog\s*\([^;]*curseInfoMarkup\s*\([^;]*el\.dataset\.count/.test(
      tagUI
    ),
    'Tag dialog reads the count'
  );
  ok(
    hasCodeAnyName(mobile, 'curseIcons(content,NAME.curses||[])') &&
      hasCodeAnyName(reveal, 'curseIcons(content,NAME.route_curses[NAME2])') &&
      hasCodeAnyName(tagUI, 'curseIcons(this.content,NAME.route_curses?.[NAME2]||[],true)'),
    'icon rows use curseIcons'
  );
  ok(
    hasCode(replay, 'curseStacks(info.activeCurses)') && hasCode(replay, 'curseCountBadge(count)'),
    'replay viewer counts curses'
  );
}

// Styles: badge sits inside the icon corner and never blocks the tap.
{
  const css = read('android/web/mobile.css');
  ok(
    /\.curse-icon,\s*\.replay-modifiers \.replay-curse\s*\{\s*position:\s*relative/.test(css),
    'icons anchor the badge'
  );
  ok(
    /\.curse-icon\s*>\s*\.curse-count,\s*\.replay-curse\s*>\s*\.curse-count\s*\{[^}]*pointer-events:\s*none/.test(css),
    'badge ignores taps'
  );
}
console.log(`effect stacks ok: ${checks} checks`);
