// Card sleeves (2026-11-12). Two kinds share one setting (state.settings.sleeve):
// - a duelist sleeve, a character index: winning a run on Challenge Level 6 with that character unlocks it;
// - a card-art sleeve, its id in data/card-sleeves.json (content.cardSleeves): sleeve_progress.py adds it to
//   profile.sleeves_earned when its own condition is met.
// A sleeve shows only on the player's own face-down cards and Deck piles; in Tag a teammate's cards show the
// teammate's sleeve. Opponents, the CPU and replays keep the normal back.
// Art: tools/generate_character_sleeves.cjs (assets/sleeves/<slug>.jpg) and tools/generate_card_sleeves.cjs
// (assets/sleeves/cards/<id>.jpg).
// Imported by mobile.js, tag-session.js, collector-ui.js, mod-cosmetics-ui.js and idle-bets.js.
export let CARD_BACK = 'assets/card-back.jpg';
// A mod's Duel Look can change the normal card back while it is chosen (mod-cosmetics-ui.js); importers read the new value.
export function setCardBack(path) {
  CARD_BACK = path || 'assets/card-back.jpg';
}
// The Challenge Level a character's win must reach to unlock that duelist's sleeve.
export const SLEEVE_UNLOCK_LEVEL = 6;
// Same rule as the duelist generator.
const slug = name =>
  String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
// A card sleeve id: up to 64 lowercase letters, digits and dashes.
const isCardSleeve = key => typeof key === 'string' && /^[a-z0-9-]{1,64}$/.test(key);
// The content's card sleeve with this id, or null.
const cardSleeve = (content, key) => (isCardSleeve(key) ? content?.cardSleeves?.find(s => s.id === key) || null : null);
// A saved value: a character index (number or digits) or a card sleeve id; anything else is the normal back.
function sleeveKey(value) {
  if (value == null || value === '' || value === -1 || value === '-1') return null;
  if (typeof value === 'number' || /^\d+$/.test(String(value))) return Number(value) >= 0 ? Number(value) : null;
  return isCardSleeve(value) ? value : null;
}
// The 'sleevesforall' testing code (profile.sleeves_all) lets every sleeve be chosen without completing its achievement.
export function sleeveUnlocked(profile, key) {
  key = sleeveKey(key);
  if (key == null) return false;
  if (profile?.sleeves_all) return true;
  if (typeof key === 'string') return (profile?.sleeves_earned || []).includes(key);
  return Number(profile?.character_levels?.[key] ?? -1) >= SLEEVE_UNLOCK_LEVEL;
}
// Picture path of a sleeve (the normal card back for an unknown key).
export function sleeveImage(content, key) {
  key = sleeveKey(key);
  if (typeof key === 'string') {
    const s = cardSleeve(content, key);
    return s ? s.image || `assets/sleeves/cards/${key}.jpg` : CARD_BACK;
  }
  const c = content?.characters?.[key];
  return c && content.playable?.includes(key) ? `assets/sleeves/${slug(c.name)}.jpg` : CARD_BACK;
}
// Display name: the card sleeve's art title or the duelist's name.
export function sleeveName(content, key) {
  key = sleeveKey(key);
  return typeof key === 'string' ? cardSleeve(content, key)?.art || '' : content?.characters?.[key]?.name || '';
}
// How to unlock it, as shown when a locked sleeve is pressed.
export function sleeveCondition(content, key) {
  key = sleeveKey(key);
  return typeof key === 'string'
    ? cardSleeve(content, key)?.text || ''
    : `Win a run on Challenge Level 6 with ${sleeveName(content, key)} to unlock this sleeve.`;
}
// Every sleeve in picker order: duelists, then the card sleeves in their file order.
export function allSleeves(content) {
  return [...(content?.playable || []), ...(content?.cardSleeves || []).map(s => s.id)];
}
// Rarity tier of a card sleeve ('' for duelist sleeves).
export function sleeveTier(content, key) {
  return cardSleeve(content, sleeveKey(key))?.tier || '';
}
// The chosen sleeve if it exists and is (still) unlocked on this profile, else null: the normal card back.
export function chosenSleeve(settings, profile, content = null) {
  const key = sleeveKey(settings?.sleeve);
  if (key == null || !sleeveUnlocked(profile, key)) return null;
  if (typeof key === 'string' && content && !cardSleeve(content, key)) return null;
  return key;
}
// Picture of the sleeve the player picked, or the normal back.
export function chosenSleeveImage(content, settings, profile) {
  const key = chosenSleeve(settings, profile, content);
  return key == null ? CARD_BACK : sleeveImage(content, key);
}
// What an online opponent needs to show your sleeve: its key and the one unlock that proves it (Draft Duels and
// Ultimate Collector send this with every request; the rooms Worker keeps it on the collector record).
export function sleevePayload(settings, profile, content) {
  const key = chosenSleeve(settings, profile, content);
  if (key == null) return null;
  return {
    key,
    proof: typeof key === 'string' ? { sleeves_earned: [key] } : { character_levels: { [key]: SLEEVE_UNLOCK_LEVEL } }
  };
}
// A partner's sleeve as sent in their Tag hello, checked against the profile they sent with it.
export function partnerSleeve(content, message) {
  const key = sleeveKey(message?.sleeve);
  if (key == null || !sleeveUnlocked(message?.profile, key)) return null;
  if (typeof key === 'string' ? !cardSleeve(content, key) : !content?.playable?.includes(key)) return null;
  return key;
}
