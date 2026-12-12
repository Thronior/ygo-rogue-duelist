// Player review Dec 11 (UI), v0.2.57 regressions:
// 1. Hand rows (Discord Dec 11 The D, Sigma, blindeyejosh, Eriko, Kamon, Chris, Pheon32, Dare Destroyer; flags 043a80c9,
//    185d45d2, 5d66a338, cd05ba08): at the start of a duel the hand showed extra face-down cards, and the opponent's hand
//    showed too few cards, until the next redraw. patchHand (mobile.js, Dec 10) added or removed hand cards for each draw
//    and move cue, but a duel's opening (and a Tag/Draft update) draws the board from the final snapshot before its cues
//    play, so the cues counted twice. patchHand now leaves the rows alone when the board was drawn from that snapshot.
// 2. Tournament duelist picker (flag f305d357, Thronior Dec 11 "Can't scroll in tournament mode"): on phones the picker
//    box grew past the screen (max-height:100% of an auto-sized grid row), so its duelist grid could not scroll.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { functionSource, looseCode } from './source-text.mjs';
const root = fileURLToPath(new URL('../', import.meta.url)),
  read = p => fs.readFileSync(root + p, 'utf8');
let checks = 0;
const ok = (v, why) => {
  assert(v, why);
  checks++;
};

// --- 1. patchHand, run on a stand-in DOM -------------------------------------------------------------------------------
const src = read('android/web/mobile.js');
// Comments on their own lines are left out, so a note inside renderDuel does not split the statements checked.
ok(
  looseCode('function renderDuel(){if(!snapshot)return;if(!partnerHidden)handsDrawnFrom=snapshot;').test(
    src.replace(/^[ \t]*\/\/.*\n/gm, '')
  ),
  'renderDuel notes the snapshot it draws'
);
ok(src.search(looseCode('function patchHand(cue){')) > 0, 'patchHand found');
// patchHand with its helper handChild (the card a cue takes out of a hand row).
const body = functionSource(src, 'patchHand') + '\n' + functionSource(src, 'handChild');
function row() {
  const children = [];
  return {
    children,
    append(n) {
      children.push(n);
      n.remove = () => children.splice(children.indexOf(n), 1);
    }
  };
}
function setup() {
  const own = row(),
    enemy = row();
  for (let i = 0; i < 5; i++) {
    own.append({ tag: 'real' });
    enemy.append({ tag: 'real' });
  }
  const el = () => ({ className: '', style: {}, append() {}, setAttribute() {} });
  const document = {
    querySelector: q => (q === '.hand' ? own : q === '.enemy-hand' ? enemy : null),
    createElement: el
  };
  return { own, enemy, document };
}
const L = { HAND: 2, DECK: 1, MZONE: 4 };
const make = new Function(
  'document',
  'L',
  'image',
  'backFor',
  'state',
  `let handsDrawnFrom=state.drawn,snapshot=state.snap;${body};return patchHand`
);
const draw = { kind: 'draw', code: 89631139, to: { controller: 0, location: L.HAND, sequence: 5 } };
const enemyPlays = {
  kind: 'move',
  from: { controller: 1, location: L.HAND, sequence: 2 },
  to: { controller: 1, location: L.MZONE, sequence: 0 }
};
{
  // The opening: the board was drawn from the snapshot the cues lead to, so nothing is added or removed.
  const t = setup(),
    snap = {},
    patch = make(
      t.document,
      L,
      () => '',
      () => '',
      { drawn: snap, snap }
    );
  patch(draw);
  patch(enemyPlays);
  ok(t.own.children.length === 5 && t.enemy.children.length === 5, 'opening cues leave the drawn hands alone');
}
{
  // A normal action: the board still shows the state before it, so the rows follow the cues as they land (50K wish).
  const t = setup(),
    patch = make(
      t.document,
      L,
      () => '',
      () => '',
      { drawn: {}, snap: {} }
    );
  patch(draw);
  patch(enemyPlays);
  ok(t.own.children.length === 6 && t.enemy.children.length === 4, 'cues after an action still update the hands live');
}

// --- 2. Tournament picker height ---------------------------------------------------------------------------------------
// Comments left out and no spaces around { } ; : , so the minified and the one-declaration-per-line layouts match alike.
const css = read('android/web/mobile.css')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\s*([{};:,])\s*/g, '$1');
const box = css.match(/\.t-picker-box\{[^}]*\}/)?.[0] || '';
ok(
  /max-height:calc\(100dvh - 20px\)/.test(box) && !/max-height:100%/.test(box),
  'the picker box is held to the screen height'
);
ok(/\.t-picker-grid\{[^}]*min-height:0;overflow:auto/.test(css), 'the duelist grid scrolls inside it');

console.log(`test_ui_dec11: ${checks} checks passed`);
