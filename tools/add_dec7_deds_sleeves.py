"""Deds' second sleeve batch (yugioh rogue sleeves.rar, user's picks and unlocks, 2026-12-07): 121 sleeves added to
data/card-sleeves.json. The five Rogue Duelist designs are unlocked from the start and go after Millennium Trials; the
rest go before Solid Gold. Their counters are new lifetime keys that start at this update (sleeve_progress.duel):
'oppWin:<duelist>' / 'oppLoss:<duelist>' (a duel won or lost against that opponent), 'boss1' / 'boss2' / 'boss3' (that
boss beaten) and 'lostEarly' (a run lost before the first boss was beaten). Credit: Deds (the existing sleeve credit).

Card art (his 13 px frame trimmed) goes to tools/sleeve-art/cards/<id>.webp for tools/generate_card_sleeves.cjs.
Card backs with their own border (manga, anime and God backs) are 'prebuilt': resized straight to
assets/sleeves/cards/<id>.jpg. Usage: python tools/add_dec7_deds_sleeves.py <folder the .rar was extracted to>.
Rows that already exist are skipped, so it is safe to run again. Then:
runtime/ai/node.exe tools/generate_card_sleeves.cjs --only <ids printed>."""

import json
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
D = {"kind": "default"}


def L(key, n):
    return {"kind": "lifetime", "key": key, "min": n}


# (sleeve id, Deds' file, name shown, condition, rule[, prebuilt]).
ROWS = [
    (
        "rogue-duelist-purple",
        "manga sleeve copy 3.png",
        "Rogue Duelist (Purple)",
        "Unlocked from the start.",
        D,
        True,
    ),
    (
        "rogue-duelist-logo",
        "manga sleeve copy 5.png",
        "Rogue Duelist Logo",
        "Unlocked from the start.",
        D,
        True,
    ),
    (
        "rogue-duelist-logo-pikeru",
        "manga sleeve copy 6.png",
        "Rogue Duelist Logo (Pikeru)",
        "Unlocked from the start.",
        D,
        True,
    ),
    (
        "rogue-duelist-red",
        "rogue duelist 2.png",
        "Rogue Duelist (Red)",
        "Unlocked from the start.",
        D,
    ),
    (
        "rogue-duelist-checkered",
        "rogue duelist sleeve.png",
        "Rogue Duelist (Checkered)",
        "Unlocked from the start.",
        D,
    ),
    (
        "manga-back-blue",
        "manga sleeve blue.png",
        "Manga Back (Blue)",
        "Lose 1 run before beating the first boss.",
        L("lostEarly", 1),
        True,
    ),
    (
        "manga-back-magenta",
        "manga sleeve magenta.png",
        "Manga Back (Magenta)",
        "Lose 2 runs before beating the first boss.",
        L("lostEarly", 2),
        True,
    ),
    (
        "manga-back-yellow",
        "manga sleeve yellow.png",
        "Manga Back (Yellow)",
        "Lose 3 runs before beating the first boss.",
        L("lostEarly", 3),
        True,
    ),
    (
        "manga-back-grey",
        "manga sleeve.png",
        "Manga Back (Grey)",
        "Lose 5 runs before beating the first boss.",
        L("lostEarly", 5),
        True,
    ),
    (
        "manga-back-brown",
        "manga sleeve copy 8.png",
        "Manga Back (Brown)",
        "Lose 7 runs before beating the first boss.",
        L("lostEarly", 7),
        True,
    ),
    (
        "anime-back",
        "toei sleeve.png",
        "Anime Back",
        "Lose 10 runs before beating the first boss.",
        L("lostEarly", 10),
        True,
    ),
    (
        "book-of-eclipse",
        "book of eclipse.png",
        "Book of Eclipse",
        "Beat the first boss once.",
        L("boss1", 1),
    ),
    (
        "book-of-lunar-eclipse",
        "book of lunar eclipse.png",
        "Book of Lunar Eclipse",
        "Beat the first boss 3 times.",
        L("boss1", 3),
    ),
    ("doitsu", "doitsu.png", "Doitsu", "Beat the first boss 5 times.", L("boss1", 5)),
    ("soitsu", "soitsu.png", "Soitsu", "Beat the first boss 7 times.", L("boss1", 7)),
    (
        "treaty-on-uniform-nomenclature",
        "Treaty on Uniform Nomenclature.png",
        "Treaty on Uniform Nomenclature",
        "Beat the first boss 10 times.",
        L("boss1", 10),
    ),
    (
        "triggered-summon",
        "Triggered Summon.png",
        "Triggered Summon",
        "Beat the first boss 13 times.",
        L("boss1", 13),
    ),
    (
        "cosmos-channeling",
        "cosmos channeling.png",
        "Cosmos Channeling",
        "Beat the first boss 16 times.",
        L("boss1", 16),
    ),
    (
        "law-of-the-cosmos",
        "law of the cosmos.png",
        "Law of the Cosmos",
        "Beat the first boss 20 times.",
        L("boss1", 20),
    ),
    (
        "eye-of-illusion",
        "eye of illusion.png",
        "Eye of Illusion",
        "Beat the first boss 25 times.",
        L("boss1", 25),
    ),
    (
        "witness-of-the-dragon-destroyer",
        "witness of the dragon destroyer.png",
        "Witness of the Dragon Destroyer",
        "Beat the first boss 30 times.",
        L("boss1", 30),
    ),
    (
        "sentence-of-doom",
        "sentence of doom.png",
        "Sentence of Doom",
        "Beat the first boss 40 times.",
        L("boss1", 40),
    ),
    (
        "book-of-taiyou",
        "book of taiyou.png",
        "Book of Taiyou",
        "Beat the first boss 50 times.",
        L("boss1", 50),
    ),
    (
        "armed-dragon-lv3",
        "armed dragon lv3.png",
        "Armed Dragon LV3",
        "Beat the second boss once.",
        L("boss2", 1),
    ),
    (
        "armed-dragon-lv5",
        "armed dragon lv5.png",
        "Armed Dragon LV5",
        "Beat the second boss twice.",
        L("boss2", 2),
    ),
    (
        "armed-dragon-lv7",
        "armed dragon lv7.png",
        "Armed Dragon LV7",
        "Beat the second boss 5 times.",
        L("boss2", 5),
    ),
    (
        "obelisk-card-back",
        "obelisk back.png",
        "Obelisk Card Back",
        "Beat the final boss once.",
        L("boss3", 1),
        True,
    ),
    (
        "slifer-card-back",
        "slifer back.png",
        "Slifer Card Back",
        "Beat the final boss twice.",
        L("boss3", 2),
        True,
    ),
    (
        "ra-card-back",
        "ra back.png",
        "Ra Card Back",
        "Beat the final boss 5 times.",
        L("boss3", 5),
        True,
    ),
    (
        "vorse-raider",
        "vorse raider.png",
        "Vorse Raider",
        "Win 3 duels against Alister.",
        L("oppWin:Alister", 3),
    ),
    (
        "vorse-raider-2",
        "vorse raider2.png",
        "Vorse Raider",
        "Win 5 duels against Alister.",
        L("oppWin:Alister", 5),
    ),
    (
        "stray-lambs",
        "stray lambs.png",
        "Stray Lambs",
        "Win 1 duel against Animal March.",
        L("oppWin:Animal March", 1),
    ),
    (
        "garnecia-elefantis",
        "Garnecia Elefantis.png",
        "Garnecia Elefantis",
        "Lose 1 duel against Animal March.",
        L("oppLoss:Animal March", 1),
    ),
    (
        "chu-ske-the-mouse-fighter",
        "chu-ske the mouse fighter.png",
        "Chu-Ske the Mouse Fighter",
        "Win 2 duels against Animal March.",
        L("oppWin:Animal March", 2),
    ),
    (
        "chu-ske-the-mouse-fighter-2",
        "chu-ske the mouse fighter-1.png",
        "Chu-Ske the Mouse Fighter",
        "Win 3 duels against Animal March.",
        L("oppWin:Animal March", 3),
    ),
    (
        "knights-title",
        "knights title.png",
        "Knight's Title",
        "Win 3 duels against Arkana.",
        L("oppWin:Arkana", 3),
    ),
    (
        "doriado",
        "doriado rush duel.png",
        "Doriado",
        "Win 5 duels against Arkana.",
        L("oppWin:Arkana", 5),
    ),
    (
        "graverobber",
        "graverobber.png",
        "Graverobber",
        "Win 3 duels against Bandit Keith.",
        L("oppWin:Bandit Keith", 3),
    ),
    (
        "dark-attribute",
        "dark sleeve 2.png",
        "DARK Attribute",
        "Lose 1 duel against Bonz.",
        L("oppLoss:Bonz", 1),
    ),
    (
        "book-of-life",
        "book of life.png",
        "Book of Life",
        "Win 2 duels against Bonz.",
        L("oppWin:Bonz", 2),
    ),
    (
        "penguin-soljersey",
        "penguin soljersey.png",
        "Penguin Soljersey",
        "Win 1 duel against Crump.",
        L("oppWin:Crump", 1),
    ),
    (
        "penguin-knight",
        "penguin knight.png",
        "Penguin Knight",
        "Win 3 duels against Crump.",
        L("oppWin:Crump", 3),
    ),
    (
        "cannon-soljersey",
        "cannon soljersey.png",
        "Cannon Soljersey",
        "Win 1 duel against Dark Magician.",
        L("oppWin:Dark Magician", 1),
    ),
    (
        "maju-garzett",
        "maju garzett.png",
        "Maju Garzett",
        "Win 3 duels against Darkbishop Archfiend.",
        L("oppWin:Darkbishop Archfiend", 3),
    ),
    (
        "great-maju-garzett",
        "great maju garzett.png",
        "Great Maju Garzett",
        "Win 5 duels against Darkbishop Archfiend.",
        L("oppWin:Darkbishop Archfiend", 5),
    ),
    (
        "gren-maju-da-eiza",
        "gren maju da eiza.png",
        "Gren Maju Da Eiza",
        "Win 10 duels against Darkbishop Archfiend.",
        L("oppWin:Darkbishop Archfiend", 10),
    ),
    (
        "heart-of-gaia",
        "heart of gaia.png",
        "Heart of Gaia",
        "Lose 1 duel against Espa Roba.",
        L("oppLoss:Espa Roba", 1),
    ),
    (
        "jinzo-2",
        "jinzo v1.png",
        "Jinzo",
        "Win 5 duels against Espa Roba.",
        L("oppWin:Espa Roba", 5),
    ),
    (
        "launcher-spider",
        "launcher spider.png",
        "Launcher Spider",
        "Win 10 duels against Espa Roba.",
        L("oppWin:Espa Roba", 10),
    ),
    (
        "foolish-burial",
        "foolish burial.png",
        "Foolish Burial",
        "Win 2 duels against Gozaburo Kaiba.",
        L("oppWin:Gozaburo Kaiba", 2),
    ),
    (
        "gyakutenno-megami",
        "gyakutenno megami manga.png",
        "Gyakutenno Megami",
        "Win 1 duel against Guardian Angel Joan.",
        L("oppWin:Guardian Angel Joan", 1),
    ),
    (
        "harpie-lady-sisters-2",
        "Harpie Lady Sisters Triangle Beauty.png",
        "Harpie Lady Sisters",
        "Win 1 duel against Harpie Lady Sisters.",
        L("oppWin:Harpie Lady Sisters", 1),
    ),
    (
        "mystical-shine-ball",
        "mystical shine ball.png",
        "Mystical Shine Ball",
        "Lose 1 duel against Ishizu Ishtar.",
        L("oppLoss:Ishizu Ishtar", 1),
    ),
    (
        "fire-attribute",
        "fire sleeve 2.png",
        "FIRE Attribute",
        "Lose 1 duel against Joey Wheeler.",
        L("oppLoss:Joey Wheeler", 1),
    ),
    (
        "masaki-the-legendary-swordsman",
        "masaki the legendary swordsman.png",
        "Masaki the Legendary Swordsman",
        "Win 2 duels against Joey Wheeler.",
        L("oppWin:Joey Wheeler", 2),
    ),
    (
        "blade-knight",
        "blade knight.png",
        "Blade Knight",
        "Win 3 duels against Joey Wheeler.",
        L("oppWin:Joey Wheeler", 3),
    ),
    (
        "blade-knight-2",
        "blade knight 2.png",
        "Blade Knight",
        "Win 5 duels against Joey Wheeler.",
        L("oppWin:Joey Wheeler", 5),
    ),
    (
        "rocket-warrior",
        "rocket warrior.png",
        "Rocket Warrior",
        "Win 10 duels against Joey Wheeler.",
        L("oppWin:Joey Wheeler", 10),
    ),
    (
        "shapesnatch",
        "shapesnatch.png",
        "Shapesnatch",
        "Win 2 duels against Johnny Steps.",
        L("oppWin:Johnny Steps", 2),
    ),
    (
        "monster-reborn-2",
        "monster reborn.png",
        "Monster Reborn",
        "Win 5 duels against Johnson.",
        L("oppWin:Johnson", 5),
    ),
    (
        "bean-soldier",
        "bean soldier.png",
        "Bean Soldier",
        "Win 1 duel against Kemo.",
        L("oppWin:Kemo", 1),
    ),
    (
        "bean-soljersey",
        "bean soljersey.png",
        "Bean Soljersey",
        "Win 2 duels against Kemo.",
        L("oppWin:Kemo", 2),
    ),
    (
        "light-of-judgment",
        "light of judgment.png",
        "Light of Judgment",
        "Win 1 duel against Kisara.",
        L("oppWin:Kisara", 1),
    ),
    (
        "rain-of-mercy",
        "rain of mercy.png",
        "Rain of Mercy",
        "Win 2 duels against Kisara.",
        L("oppWin:Kisara", 2),
    ),
    (
        "magical-labyrinth",
        "magical labyrinth.png",
        "Magical Labyrinth",
        "Win 3 duels against Lumis and Umbra.",
        L("oppWin:Lumis and Umbra", 3),
    ),
    (
        "mind-control",
        "mind control.png",
        "Mind Control",
        "Win 5 duels against Lumis and Umbra.",
        L("oppWin:Lumis and Umbra", 5),
    ),
    (
        "magician-of-black-chaos",
        "magician of dark chaos.png",
        "Magician of Black Chaos",
        "Win 2 duels against Mahad.",
        L("oppWin:Mahad", 2),
    ),
    (
        "wind-attribute",
        "wind sleeve 2.png",
        "WIND Attribute",
        "Lose 1 duel against Mai Valentine.",
        L("oppLoss:Mai Valentine", 1),
    ),
    (
        "harpies-feather-duster",
        "Harpie Lady Feather Duster.png",
        "Harpie's Feather Duster",
        "Win 5 duels against Mai Valentine.",
        L("oppWin:Mai Valentine", 5),
    ),
    (
        "triangle-power",
        "triangle power.png",
        "Triangle Power",
        "Win 10 duels against Mai Valentine.",
        L("oppWin:Mai Valentine", 10),
    ),
    (
        "water-attribute",
        "water sleeve 2.png",
        "WATER Attribute",
        "Lose 1 duel against Mako Tsunami.",
        L("oppLoss:Mako Tsunami", 1),
    ),
    (
        "the-legendary-fisherman",
        "legendary fisherman.png",
        "The Legendary Fisherman",
        "Win 3 duels against Mako Tsunami.",
        L("oppWin:Mako Tsunami", 3),
    ),
    (
        "makiu-the-magical-mist",
        "makiu the magical mist.png",
        "Makiu, the Magical Mist",
        "Win 10 duels against Mako Tsunami.",
        L("oppWin:Mako Tsunami", 10),
    ),
    (
        "dark-hole",
        "dark hole.png",
        "Dark Hole",
        "Lose 1 duel against Maximillion Pegasus.",
        L("oppLoss:Maximillion Pegasus", 1),
    ),
    (
        "blue-eyes-toon-dragon",
        "toon blue-eyes.png",
        "Blue-Eyes Toon Dragon",
        "Win 3 duels against Maximillion Pegasus.",
        L("oppWin:Maximillion Pegasus", 3),
    ),
    (
        "ryu-ran",
        "ryu-ran.png",
        "Ryu-Ran",
        "Win 5 duels against Maximillion Pegasus.",
        L("oppWin:Maximillion Pegasus", 5),
    ),
    (
        "horus-the-black-flame-dragon-lv6",
        "horus lv6.png",
        "Horus the Black Flame Dragon LV6",
        "Win 5 duels against Mokuba Kaiba.",
        L("oppWin:Mokuba Kaiba", 5),
    ),
    (
        "crush-card-virus",
        "crush card virus.png",
        "Crush Card Virus",
        "Win 1 duel against Mushroom Man.",
        L("oppWin:Mushroom Man", 1),
    ),
    (
        "deck-devastation-virus",
        "deck dev virus.png",
        "Deck Devastation Virus",
        "Win 2 duels against Mushroom Man.",
        L("oppWin:Mushroom Man", 2),
    ),
    (
        "perfect-machine-king",
        "perfect machine king.png",
        "Perfect Machine King",
        "Win 1 duel against Nezbitt.",
        L("oppWin:Nezbitt", 1),
    ),
    (
        "master-of-oz",
        "master of oz.png",
        "Master of Oz",
        "Win 3 duels against Noah Kaiba.",
        L("oppWin:Noah Kaiba", 3),
    ),
    (
        "ojama-king",
        "ojama king.png",
        "Ojama King",
        "Win 2 duels against Ojama King.",
        L("oppWin:Ojama King", 2),
    ),
    ("barox", "barox.png", "Barox", "Win 1 duel against PaniK.", L("oppWin:PaniK", 1)),
    ("yami", "yami.png", "Yami", "Lose 1 duel against PaniK.", L("oppLoss:PaniK", 1)),
    (
        "reaper-of-the-cards",
        "reaper of the cards.png",
        "Reaper of the Cards",
        "Win 2 duels against PaniK.",
        L("oppWin:PaniK", 2),
    ),
    (
        "drop-off",
        "drastic drop off.png",
        "Drop Off",
        "Win 1 duel against Paul McGregor.",
        L("oppWin:Paul McGregor", 1),
    ),
    (
        "earth-attribute",
        "earth sleeve 2.png",
        "EARTH Attribute",
        "Lose 1 duel against Rex Raptor.",
        L("oppLoss:Rex Raptor", 1),
    ),
    (
        "soul-release",
        "soul release.png",
        "Soul Release",
        "Win 5 duels against Rex Raptor.",
        L("oppWin:Rex Raptor", 5),
    ),
    (
        "wild-natures-release",
        "wild nature's release.png",
        "Wild Nature's Release",
        "Win 10 duels against Rex Raptor.",
        L("oppWin:Rex Raptor", 10),
    ),
    (
        "destroyer-golem",
        "destroyer golem.png",
        "Destroyer Golem",
        "Win 5 duels against Seeker.",
        L("oppWin:Seeker", 5),
    ),
    (
        "granmarg-the-rock-monarch",
        "granmarg.png",
        "Granmarg the Rock Monarch",
        "Win 10 duels against Seeker.",
        L("oppWin:Seeker", 10),
    ),
    (
        "chaos-sorcerer",
        "chaos sorcerer.png",
        "Chaos Sorcerer",
        "Win 2 duels against Seto Kaiba.",
        L("oppWin:Seto Kaiba", 2),
    ),
    (
        "the-creator",
        "the creator.png",
        "The Creator",
        "Win 5 duels against Seto Kaiba.",
        L("oppWin:Seto Kaiba", 5),
    ),
    (
        "aqua-madoor",
        "aqua madoor.png",
        "Aqua Madoor",
        "Win 5 duels against Shimon Muran / Simon.",
        L("oppWin:Shimon Muran / Simon", 5),
    ),
    (
        "neo-aqua-madoor",
        "neo aqua madoor.png",
        "Neo Aqua Madoor",
        "Win 10 duels against Shimon Muran / Simon.",
        L("oppWin:Shimon Muran / Simon", 10),
    ),
    (
        "comrade-swordsman-of-landstar",
        "comrade swordsman of landstar.png",
        "Comrade Swordsman of Landstar",
        "Win 3 duels against Siegfried von Schroeder.",
        L("oppWin:Siegfried von Schroeder", 3),
    ),
    (
        "gravity-bind",
        "gravity bind.png",
        "Gravity Bind",
        "Win 2 duels against Strings.",
        L("oppWin:Strings", 2),
    ),
    (
        "light-attribute",
        "light sleeve 2.png",
        "LIGHT Attribute",
        "Lose 1 duel against Tea Gardner.",
        L("oppLoss:Tea Gardner", 1),
    ),
    (
        "graceful-charity",
        "graceful charity rush duel.png",
        "Graceful Charity",
        "Win 2 duels against Tea Gardner.",
        L("oppWin:Tea Gardner", 2),
    ),
    (
        "graceful-charity-2",
        "graceful charity rush duel v2.png",
        "Graceful Charity",
        "Win 3 duels against Tea Gardner.",
        L("oppWin:Tea Gardner", 3),
    ),
    (
        "thunder-nyan-nyan",
        "thunder nyan nyan.png",
        "Thunder Nyan Nyan",
        "Win 5 duels against Tea Gardner.",
        L("oppWin:Tea Gardner", 5),
    ),
    (
        "thunder-nyan-nyan-2",
        "brick phone nyan nyan.png",
        "Thunder Nyan Nyan",
        "Win 10 duels against Tea Gardner.",
        L("oppWin:Tea Gardner", 10),
    ),
    (
        "space-mambo",
        "space mambo.png",
        "Space Mambo",
        "Win 2 duels against The Vagabond.",
        L("oppWin:The Vagabond", 2),
    ),
    (
        "thestalos-the-firestorm-monarch",
        "thestalos.png",
        "Thestalos the Firestorm Monarch",
        "Win 1 duel against Thestalos.",
        L("oppWin:Thestalos", 1),
    ),
    (
        "battle-footballer",
        "battle footballer.png",
        "Battle Footballer",
        "Lose 1 duel against Tristan Taylor.",
        L("oppLoss:Tristan Taylor", 1),
    ),
    (
        "gagagigo",
        "gagagio.png",
        "Gagagigo",
        "Win 1 duel against Tristan Taylor.",
        L("oppWin:Tristan Taylor", 1),
    ),
    (
        "tiger-axe",
        "tiger axe.png",
        "Tiger Axe",
        "Win 3 duels against Valon.",
        L("oppWin:Valon", 3),
    ),
    (
        "nobleman-eater-bug",
        "nobleman-eater bug.png",
        "Nobleman-Eater Bug",
        "Win 5 duels against Weevil Underwood.",
        L("oppWin:Weevil Underwood", 5),
    ),
    (
        "petit-moth-2",
        "petit moth.png",
        "Petit Moth",
        "Win 10 duels against Weevil Underwood.",
        L("oppWin:Weevil Underwood", 10),
    ),
    (
        "possessed-dark-soul",
        "possessed dark soul.png",
        "Possessed Dark Soul",
        "Win 5 duels against Yami Bakura.",
        L("oppWin:Yami Bakura", 5),
    ),
    (
        "zaborg-the-thunder-monarch",
        "zaborg.png",
        "Zaborg the Thunder Monarch",
        "Win 10 duels against Yami Bakura.",
        L("oppWin:Yami Bakura", 10),
    ),
    (
        "final-flame",
        "final flame.png",
        "Final Flame",
        "Win 5 duels against Yami Marik.",
        L("oppWin:Yami Marik", 5),
    ),
    (
        "gaia-the-fierce-knight-2",
        "gaia rush duel.png",
        "Gaia The Fierce Knight",
        "Win 3 duels against Yami Yugi.",
        L("oppWin:Yami Yugi", 3),
    ),
    (
        "gaia-the-fierce-knight-3",
        "gaia rush duel 2.png",
        "Gaia The Fierce Knight",
        "Win 5 duels against Yami Yugi.",
        L("oppWin:Yami Yugi", 5),
    ),
    (
        "emblem-of-dragon-destroyer",
        "emblem of the dragon destroyer.png",
        "Emblem of Dragon Destroyer",
        "Win 10 duels against Yami Yugi.",
        L("oppWin:Yami Yugi", 10),
    ),
    (
        "gadget-trio",
        "gadget trio.png",
        "Gadget Trio",
        "Lose 1 duel against Yugi Muto.",
        L("oppLoss:Yugi Muto", 1),
    ),
    (
        "mystic-swordsman-lv2",
        "mystic swordsman l2.png",
        "Mystic Swordsman LV2",
        "Win 2 duels against Yugi Muto.",
        L("oppWin:Yugi Muto", 2),
    ),
    (
        "mystic-swordsman-lv4",
        "mystic swordsman l4.png",
        "Mystic Swordsman LV4",
        "Win 3 duels against Yugi Muto.",
        L("oppWin:Yugi Muto", 3),
    ),
    (
        "silent-swordsman-lv3",
        "silent swordsman 3.png",
        "Silent Swordsman LV3",
        "Win 5 duels against Yugi Muto.",
        L("oppWin:Yugi Muto", 5),
    ),
    (
        "silent-swordsman-lv5",
        "silent swordsman 5.png",
        "Silent Swordsman LV5",
        "Win 10 duels against Yugi Muto.",
        L("oppWin:Yugi Muto", 10),
    ),
    (
        "reshef-the-dark-being",
        "reshef the dark being.png",
        "Reshef the Dark Being",
        "Win 3 duels against Zorc Necrophades.",
        L("oppWin:Zorc Necrophades", 3),
    ),
]
DEFAULTS_AFTER = "millennium-trials"
REST_BEFORE = "solid-gold"


def main():
    folder = Path(sys.argv[1])
    assert len(ROWS) == 121 and len({r[0] for r in ROWS}) == 121
    content = json.loads(
        (ROOT / "android/web/public/content.json").read_text(encoding="utf-8-sig")
    )
    by_name = {c["name"]: c["id"] for c in content["cards"]}
    path = ROOT / "data/card-sleeves.json"
    data = json.loads(path.read_text(encoding="utf8"))
    have = {s["id"] for s in data["sleeves"]}
    sources_path = ROOT / "tools/sleeve-art/sources.json"
    sources = json.loads(sources_path.read_text(encoding="utf8"))
    defaults, rest, generate = [], [], []
    for sid, file, art, text, rule, *prebuilt in ROWS:
        if sid in have:
            continue
        row = {"id": sid, "art": art, "text": text, "rule": rule}
        with Image.open(folder / file) as im:
            im = im.convert("RGBA")
            flat = Image.new("RGBA", im.size, (0, 0, 0, 255))
            flat.alpha_composite(im)
            flat = flat.convert("RGB")
            if prebuilt:
                row["prebuilt"] = True
                flat.resize((214, 307), Image.LANCZOS).save(
                    ROOT / f"assets/sleeves/cards/{sid}.jpg", quality=88
                )
            else:
                w, h = flat.size
                flat.crop((13, 13, w - 13, h - 13)).save(
                    ROOT / f"tools/sleeve-art/cards/{sid}.webp", quality=85, method=6
                )
                generate.append(sid)
        row["card"] = by_name.get(art)
        (defaults if rule is D else rest).append(row)
        sources[sid] = file
    ids = [s["id"] for s in data["sleeves"]]
    at = ids.index(REST_BEFORE)
    data["sleeves"][at:at] = rest
    at = ids.index(DEFAULTS_AFTER) + 1
    data["sleeves"][at:at] = defaults
    path.write_text(
        json.dumps(data, ensure_ascii=False, indent=1), encoding="utf8", newline="\n"
    )
    sources_path.write_text(json.dumps(sources, indent=1) + "\n", encoding="utf8")
    print("added", len(defaults) + len(rest), "total", len(data["sleeves"]))
    print(",".join(generate))


if __name__ == "__main__":
    main()
