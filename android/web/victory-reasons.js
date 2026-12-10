// Texts for the duel core's win-reason codes (the number the core reports when a duel ends). The game reads the same
// kind of table from data/victory-reasons.json (loss_reason.py); nothing imports this module at the moment.
// 0-4 are the generic reasons, 16 and up name the card or rule whose effect decided the duel (%ls is filled with the
// card name for match wins).
export const victoryReasons = {
  '0': 'Surrendered',
  '1': 'LP reached 0',
  '2': "Cards can't be drawn",
  '3': 'Time limit up',
  '4': 'Lost connection',
  '16': 'Victory by the effect of "Exodia the Forbidden One"',
  '17': 'Victory by the effect of "Final Countdown"',
  '18': 'Victory by the effect of "Vennominaga the Deity of Poisonous Snakes"',
  '19': 'Victory by the effect of "Holactie the Creator of Light"',
  '20': 'Victory by the effect of "Exodius the Ultimate Forbidden Lord"',
  '21': 'Victory by the effect of "Destiny Board"',
  '22': 'Victory by the effect of "Last Turn"',
  '23': 'Victory by the effect of "Number 88: Gimmick Puppet of Leo"',
  '24': 'Victory by the effect of "Number C88: Gimmick Puppet Disaster Leo"',
  '25': 'Victory by the effect of "Jackpot 7"',
  '26': 'Victory by the effect of "Relay Soul"',
  '27': 'Victory by the effect of "Ghostrick Angel of Mischief"',
  '28': 'Victory by the effect of "Phantasm Spiral Assault"',
  '29': 'Victory by the effect of "F.A. Winners"',
  '30': 'Victory by the effect of "Flying Elephant"',
  '31': 'Victory by the effect of "Exodia, the Legendary Defender"',
  '32': 'Match Victory by the effect of \u300c%ls\u300d',
  '33': 'Victory by the effect of "True Exodia"',
  '48': 'Victory by the effect of "Creator of Miracles"',
  '81': 'Victory by the effect of "Evil 1"',
  '82': 'Victory by the effect of "Number iC1000: Numerounius Numerounia"',
  '83': 'Victory by the effect of "Zero Gate of the Void"',
  '84': 'Victory by the effect of "Deuce"',
  '85': 'Victory by the rules of Action Field',
  '86': 'Victory by the rules of Deck Masters',
  '87': 'Victory by the effect of "Draw of Fate"',
  '88': 'Victory by the effect of "Musical Sumo Dice Games"',
  '89': 'Victory by the effect of "Summer Schoolwork Successful!"'
};
