// Opponent's hand count and crowding state for the duel screen (.enemy-hand). Used by mobile.js in renderDuel() and
// patchHand() so the counter stays accurate both on settled renders and mid-animation, without adding non-card child
// elements to .enemy-hand (handChild indexes its children by engine sequence).

// Card count from which opponent hand backs overlap gently so large hands stay clear of the portrait and deck pile.
export const ENEMY_HAND_CROWDED = 7;

// Counts real cards in a hand snapshot array (ignoring any sparse/null slots).
export function countEnemyHand(cards) {
  if (!Array.isArray(cards)) return 0;
  let count = 0;
  for (const entry of cards) if (entry) count++;
  return count;
}

// HTML attributes for .enemy-hand from the opponent's hand snapshot (data-count, plus data-crowded when large).
export function enemyHandAttrs(cards) {
  const count = countEnemyHand(cards);
  return ` data-count="${count}"${count >= ENEMY_HAND_CROWDED ? ' data-crowded="1"' : ""}`;
}

// Updates .enemy-hand's data-count and data-crowded attributes in place from its live card elements (patchHand).
export function syncEnemyHand(hand) {
  if (!hand) return;
  const count = hand.children.length;
  hand.dataset.count = String(count);
  if (count >= ENEMY_HAND_CROWDED) hand.dataset.crowded = "1";
  else delete hand.dataset.crowded;
}
