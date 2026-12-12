// Deck reward screen for the Dueling Engine relic (pick one of several decks). Imported by mobile.js. It reuses reward-slots.js,
// so this file only maps deck choices onto the card-reward data shape.
import { rewardMarkup, mountRewardSlots } from './reward-slots.js?v=reward-persistent-1';
// Reuse the card reward reel, timing, sounds and cleanup. Only prize images differ.
// Reshapes the run so reward-slots.js sees the deck choices as a list of cards: source indexes stand in for the real decks.
function presentation(run) {
  const offer = run.reward_slots,
    source = offer.source || offer.choices;
  return {
    ...run,
    last_reward_cards: offer.choices.map(choice =>
      source.findIndex(
        deck => deck.opponent === choice.opponent && deck.id === choice.id && deck.sprite === choice.sprite
      )
    ),
    reward_slots: { ...offer, source: source.map((_, index) => index) }
  };
}
// Reward screen markup with the "engine-rewards" class and a View Deck button in each slot.
export function deckRewardMarkup(run, { esc }) {
  // Opponent decks stay anonymous; starter and structure decks print their name.
  const named = run.reward_slots.choices.some(choice => choice.id) ? ' named-decks' : '';
  return rewardMarkup(presentation(run), { esc })
    .replace('class="reward-screen', 'class="reward-screen engine-rewards' + named)
    .replaceAll('</article>', '<button class="reward-view" data-reward-view disabled>View Deck</button></article>');
}
// Wires the screen up; returns { selected, refresh, destroy }. A deck must be selected before the reward can be confirmed (auto-selected when there is one choice).
export function mountDeckRewards(root, { getRun, reroll, volume, reduced = false, view }) {
  let selected = getRun().reward_slots.choices.length === 1 ? 0 : null;
  const controller = mountRewardSlots(root, {
    getRun: () => presentation(getRun()),
    reroll,
    volume,
    reduced,
    portraitPrize: true,
    image: i => 'assets/' + (getRun().reward_slots.source || getRun().reward_slots.choices)[i].sprite,
    name: i => {
      const deck = (getRun().reward_slots.source || getRun().reward_slots.choices)[i];
      return deck.id ? deck.name : '';
    },
    ultra: () => false,
    onView: i => view?.(getRun().reward_slots.choices[i]),
    canConfirm: () => selected !== null,
    onSelect: i => {
      selected = i;
      mark();
    }
  });
  function mark() {
    root.querySelectorAll('.reward-slot').forEach((slot, i) => {
      slot.classList.toggle('deck-selected', selected === i);
      const button = slot.querySelector('.reward-card');
      button.setAttribute('aria-pressed', String(selected === i));
      if (button.dataset.rewardSelect !== undefined) button.setAttribute('aria-label', 'Select deck ' + (i + 1));
    });
  }
  // refresh: every Tag view update refreshes the open reward window (mobile.js onView). Without it a Dueling Engine's
  // deck choice threw there, so the Tag screen stopped updating after the pick until a reconnect (IceRain, 2026-11-28).
  mark();
  return {
    get selected() {
      return selected;
    },
    refresh() {
      if (getRun()?.reward_slots?.choices) controller.refresh();
      mark();
    },
    destroy: () => controller.destroy()
  };
}
