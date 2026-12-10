// 50K survey bell dot (user, 2026-12-10: "Just put a little notification circle on the bell if the survey wasn't taken
// yet"). survey-50k.js syncSurveyBell50k sets .has-survey on the main menu's bell while the survey is offered (open, not
// sent from this device, no game-changing mods); mobile.css draws the dot from that class, so nothing runs per frame.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { hasCode } from './source-text.mjs';
let checks = 0;
const ok = (v, why) => {
  assert.ok(v, why);
  checks++;
};

const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k)
};
globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({}) });
globalThis.addEventListener ??= () => {};
const classes = new Set(),
  bell = {
    classList: {
      toggle: (c, on) => {
        on ? classes.add(c) : classes.delete(c);
        return on;
      },
      contains: c => classes.has(c),
      add: c => classes.add(c),
      remove: c => classes.delete(c)
    }
  };
const handlers = {};
let shown = '';
const modal = {
  open: false,
  classList: { add() {}, remove() {} },
  addEventListener: (t, f) => {
    handlers[t] = f;
  },
  contains: () => true,
  querySelector: s => ((s === '.survey-50k' || s === '.survey') && shown ? { scrollIntoView() {} } : null),
  querySelectorAll: () => []
};
let onMenu = true;
globalThis.document = {
  documentElement: {
    lang: 'en',
    classList: { contains: () => false, add() {}, remove() {}, toggle() {} },
    style: { setProperty() {} },
    dataset: {}
  },
  addEventListener() {},
  querySelectorAll: () => [],
  createElement: () => ({ style: {}, setAttribute() {}, append() {} }),
  querySelector: s => (s === '#modal' ? modal : s === '.title .patch-notes-button' && onMenu ? bell : null)
};

const survey = await import('./web/survey-50k.js');
const content = JSON.parse(fs.readFileSync(new URL('./web/content.json', import.meta.url), 'utf8').replace(/^﻿/, ''));
const dot = () => classes.has('has-survey');
const click = action => handlers.click({ target: { closest: () => ({ dataset: { survey: action } }) } });
const dialog = (title, body) => {
  shown = body;
};
let modded = false;
const unmodded = () => !modded;

// Before the main menu loaded the content nothing is offered.
ok(!survey.surveyOpen50k(), 'nothing offered before initSurvey50k');
// Shown before the survey is sent.
survey.initSurvey50k(dialog, content, { unmodded });
ok(dot(), 'the bell has the dot while the survey is not sent');
ok(survey.surveyBanner50k().includes('Take survey now'), 'and the bell window has the survey card');
// Started but not sent (Continue survey): still there.
click('start50k');
click('skip');
click('skip');
ok(dot() && survey.surveyBanner50k().includes('Continue survey'), 'a started survey keeps the dot (Continue survey)');
// Game-changing mods on: the survey waits, so does the dot (set on the next main menu).
modded = true;
survey.initSurvey50k(dialog, content, { unmodded });
ok(!dot(), 'no dot while mods that change the game are on');
modded = false;
survey.initSurvey50k(dialog, content, { unmodded });
ok(dot(), 'back when they are off');
// Closed (the release that closes it sets SURVEY_50K_CLOSED; QA's global override here): no dot, card or popup.
globalThis.YGO_SURVEY_50K_CLOSED = true;
survey.initSurvey50k(dialog, content, { unmodded });
ok(!dot() && survey.surveyBanner50k() === '' && !survey.surveyOpen50k(), 'hidden when the survey is closed');
store.delete('ygo-survey-50k-seen');
ok(survey.maybeShowSurvey50k(() => true) === false, 'and it no longer pops up');
delete globalThis.YGO_SURVEY_50K_CLOSED;
survey.initSurvey50k(dialog, content, { unmodded });
ok(dot(), 'open again without the flag');
// Sent: skip to the end (the wish box submits); the dot goes at once, on the menu behind the thank-you window.
for (let i = 0; i < 12 && !store.get('ygo-survey-50k-done'); i++) click('skip');
ok(store.get('ygo-survey-50k-done'), 'the survey was sent');
ok(!dot(), 'hidden right after it is sent');
ok(/Thank you/.test(shown), 'the thank-you window shows');
survey.initSurvey50k(dialog, content, { unmodded });
ok(!dot() && survey.surveyBanner50k() === '', 'and on every main menu after');
// Off the main menu there is no bell: syncing is a no-op.
onMenu = false;
survey.syncSurveyBell50k();
onMenu = true;
ok(true, 'no bell, no error');

// The dot is CSS on the class, red (the chat badge's), not yellow; survey-50k.js syncs on init and on send only.
const css = fs.readFileSync(new URL('./web/mobile.css', import.meta.url), 'utf8');
const rule = css.match(/\.title \.patch-notes-button\.has-survey::after\s*\{([^}]*)\}/)?.[1] || '';
ok(
  /content:\s*(""|'')/.test(rule) &&
    /border-radius:\s*50%/.test(rule) &&
    /background:\s*#d8343a/.test(rule) &&
    /pointer-events:\s*none/.test(rule),
  'mobile.css draws a small red dot'
);
ok(!/animation/.test(rule), 'the dot does not animate');
const src = fs.readFileSync(new URL('./web/survey-50k.js', import.meta.url), 'utf8');
ok(
  (src.match(/syncSurveyBell50k\(\);/g) || []).length === 2 && !/requestAnimationFrame|setInterval/.test(src),
  'synced on init and on send only'
);
ok(hasCode(src, 'const SURVEY_50K_CLOSED=false;'), 'the survey is open in this build');

console.log(`test_survey_bell_dot_dec10: ${checks} checks passed`);
