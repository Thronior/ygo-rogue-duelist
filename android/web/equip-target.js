// Where an Equip card is attached, read from a duel snapshot (imported by mobile.js to draw the equip link).
// Locations: 4 = LOCATION_MZONE, 8 = LOCATION_SZONE. `position & 5` = face-up (POS_FACEUP_ATTACK 1 | POS_FACEUP_DEFENSE 4).
// Read the live core relation, independent of the equipped card's printed type.
// Returns {controller, location, sequence} of the card `source` is equipped to, or null if either card is gone, face-down
// or no longer the same card. snapshot.players[controller].monsters/spells are the zones indexed by sequence.
export function equippedTarget(snapshot, source) {
  if (!source || ![4, 8].includes(source.location)) return null;
  const cardAt = ({ controller, location, sequence }) =>
    snapshot?.players?.[controller]?.[location === 4 ? 'monsters' : location === 8 ? 'spells' : '']?.[sequence];
  const card = cardAt(source),
    target = card?.equipCard;
  if (!card || card.code !== source.code || !(card.position & 5) || !target || ![4, 8].includes(target.location))
    return null;
  const destination = cardAt(target);
  return destination && destination.position & 5
    ? { controller: target.controller, location: target.location, sequence: target.sequence }
    : null;
}
