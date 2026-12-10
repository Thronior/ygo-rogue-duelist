// Mouse-only hover lift for the cards in the duel hand. Installed once by mobile.js on the app root. The visual is the
// CSS class 'mouse-hand-hover' (mobile.css); this file only adds and removes that class.
// Pointer type, rather than :hover, excludes touch and pen on hybrid devices.
// The hand card under the mouse gets the class; any click, scroll, blur or open dialog/action popup clears it.
export function installHandHover(root) {
  let active = null;
  const clear = () => {
    active?.classList.remove('mouse-hand-hover');
    active = null;
  };
  const over = e => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const card = e.target.closest('.duel .hand > button[data-hand]');
    if (card === active) return;
    clear();
    if (card && !document.querySelector('dialog[open],.action-pop')) {
      active = card;
      card.classList.add('mouse-hand-hover');
    }
  };
  const out = e => {
    if (active?.contains(e.target) && !active.contains(e.relatedTarget)) clear();
  };
  root.addEventListener('pointerover', over);
  root.addEventListener('pointerout', out);
  document.addEventListener('pointerdown', clear, true);
  document.addEventListener('scroll', clear, true);
  document.addEventListener('visibilitychange', clear);
  window.addEventListener('blur', clear);
}
