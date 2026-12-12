// Read-only deck viewer opened from the deck lists in mobile.js: a card grid, and tapping a card shows its details.
const TYPE_MONSTER = 1; // EDOPro card type bits
const TYPE_SPELL = 2;
const TYPE_TRAP = 4;

// Main deck then Extra Deck, ordered Monsters, Spells, Traps, then anything else.
export function deckPreviewCards(deck, card) {
  const group = id => {
    const cardType = Number(card(id)?.data?.type || 0);
    return cardType & TYPE_MONSTER ? 0 : cardType & TYPE_SPELL ? 1 : cardType & TYPE_TRAP ? 2 : 3;
  };
  return [...deck.main, ...(deck.extra || [])].sort((a, b) => group(a) - group(b));
}
// Overlays the modal with the preview and makes the modal's other children inert (not focusable) meanwhile.
// card(id) -> card data, cardButton(id, attrs) -> markup, details(card) -> detail markup. The returned overlay has
// closePreview(), which closeDialog() in mobile.js calls: first it leaves the card detail, then closes.
export function openDeckPreview(modal, deck, { card, cardButton, esc, details, sound = () => {} }) {
  const previousFocus = document.activeElement,
    background = [...modal.children];
  const overlay = document.createElement('section');
  overlay.className = 'deck-preview-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Deck preview');
  const title = esc(deck.name) + (deck.tier ? ' - Tier ' + Number(deck.tier) : ''),
    grid = `<div class="cardgrid pile-inspection">${deckPreviewCards(deck, card)
      .map(id => cardButton(id, `data-deck-inspect="${id}"`))
      .join('')}</div>`;
  let inspecting = false;
  const show = () => {
    inspecting = false;
    overlay.innerHTML = `<div class="modal-head"><h2>${title}</h2><button data-preview-close>Close</button></div>${grid}`;
    overlay.querySelector('button').focus();
  };
  const cleanup = () => {
    overlay.remove();
    background.forEach(element => (element.inert = false));
    modal.removeEventListener('close', cleanup);
    previousFocus?.focus?.({ preventScroll: true });
  };
  overlay.closePreview = () => {
    sound('window-close');
    if (inspecting) show();
    else cleanup();
  };
  overlay.addEventListener('click', event => {
    event.stopPropagation();
    if (event.target.closest('[data-preview-close]')) return overlay.closePreview();
    const button = event.target.closest('[data-deck-inspect]');
    if (!button) return;
    const inspected = card(Number(button.dataset.deckInspect));
    if (!inspected) return;
    inspecting = true;
    sound('inspect-open');
    overlay.innerHTML = `<div class="modal-head"><h2>${esc(inspected.name)}</h2><button data-preview-close>Back</button></div>${details(inspected)}`;
    overlay.querySelector('button').focus();
  });
  background.forEach(element => (element.inert = true));
  modal.append(overlay);
  modal.addEventListener('close', cleanup);
  show();
  return overlay;
}
