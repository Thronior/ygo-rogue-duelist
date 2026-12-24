"""10K player survey results as one self-contained HTML page (user, 2026-11-25: "a way for me to see the results of
the survey so far in an interesting way").

Usage:
  python tools/survey_report.py                 download every answer from the stats Worker, then build the page
  python tools/survey_report.py --50k           the same for the 50K survey (its own answers and folder)
  python tools/survey_report.py --150k          the 150K + Christmas poll, with its Christmas wish shadow relics
  python tools/survey_report.py answers.csv     build it from a CSV (tools/export_survey.mjs or the QA demo)

Downloading needs the stats Worker secret SURVEY_ADMIN_TOKEN, read from $env:YGO_SURVEY_ADMIN_TOKEN or from
multiplayer/global-stats/.admin-token (git-ignored). It is never printed. Output (never overwritten):
D:/Codex Exports/Survey/<time>/survey-report.html plus the CSV it was built from. The page embeds small portraits
and relic art, so it opens offline and can be sent as one file. It holds players' free-text wishes: keep it private.
"""

import base64
import csv
import io
import json
import re
import sys
import urllib.request
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
# --50k: the 50K player survey (user, 2026-12-09), whose answers the stats Worker keeps apart from the 10K ones
# (/v1/survey-50k.csv). Its reports and CSVs go to their own folder, D:/Codex Exports/Survey 50K/<time>/.
# --150k: the 150K player + Christmas poll (user, 2026-12-24; /v1/survey-150k.csv): four more picks and, instead of the
# free-text wish, a "Christmas wish shadow relic" per player (name, positive and negative effect, chosen card picture).
SURVEYS = {
    "--150k": {
        "label": "150K",
        "route": "/v1/survey-150k.csv",
        "folder": "D:/Codex Exports/Survey 150K",
        "csv": "survey-150k-answers.csv",
    },
    "--50k": {
        "label": "50K",
        "route": "/v1/survey-50k.csv",
        "folder": "D:/Codex Exports/Survey 50K",
        "csv": "survey-50k-answers.csv",
    },
}
FLAG = next((flag for flag in SURVEYS if flag in sys.argv), "")
SURVEY = SURVEYS.get(FLAG) or {
    "label": "10K",
    "route": "/v1/survey.csv",
    "folder": "D:/Codex Exports/Survey",
    "csv": "survey-answers.csv",
}
POLL = FLAG == "--150k"
WEB = ROOT / "android/web"
# (CSV column, title on the page) per question, in page order.
# The word list shows at most this many words; pictures are embedded for this many top answers per question.
TOP_WORDS = 40
PICTURED_ANSWERS = 40
QUESTIONS = [
    ("fav_character", "Favourite character to play"),
    ("least_character", "Least favourite character to play"),
    ("fav_relic", "Favourite normal relic"),
    ("fav_shadow_relic", "Favourite shadow relic"),
    ("fav_fused_relic", "Favourite fused relic"),
    ("fav_opponent", "Favourite opponent"),
    ("least_opponent", "Least favourite opponent"),
    ("fav_online_mode", "Favourite online mode"),
]
# The 150K poll's extra picks (multiplayer/global-stats/survey.mjs POLL_150K_ANSWERS).
if POLL:
    QUESTIONS += [
        ("fav_loadout", "Favourite loadout"),
        ("fav_curse", "Favourite curse"),
        ("fav_sleeve", "Favourite card sleeve"),
        ("fav_pack", "Favourite booster pack"),
    ]
# The poll's wish relic columns, in the order the stats Worker exports them.
RELIC_COLUMNS = [
    "relic_name",
    "relic_positive",
    "relic_negative",
    "relic_card",
    "relic_card_name",
]
# Card pictures of the wish relics: thumbnail width in pixels.
# Words left out of the wishes' word list: common words (English, Spanish, French, Portuguese) and words too general
# to tell wishes apart (game, card, add, please...).
STOP = set(
    """a an the and or but of to in on for with at by from is are was were be been it its this that these those i
me my we our you your he she they them their as so if not no do does did have has had can could would should will just
more some any all also than then there here what which who when where why how into out up down over about like add
adding added game games please make want would maybe really very much many get got one two new card cards mode
lot lots thing things even still way im i'm it's dont don't de la le et les des que en un une el los las y es para
por con se lo see love like think feel good great fun cool nice yugioh yu-gi-oh play playing etc era cartas carta del una mais mas como esse essa ser ter seria sería really something someone other others thank thanks dev developer keep""".split()
)


# Wish themes for the "Most asked-for things" chart (user, 2026-12-12: "add a chart to the survey results page with the
# most commonly asked for things"). A wish counts for every theme one of its patterns finds, so the bars add up to more
# than the number of wishes. 'skip' is cut out of the wish before that theme's patterns look at it (so "no Synchro,
# please" does not count as asking for Synchro). Patterns read the lower-cased wish with ASCII \w and \b: Python runs them
# with re.ASCII, tools/survey_site_worker.js with plain JavaScript RegExps, and both give the same counts. Players write
# in many languages, so most themes list the common words in the survey's languages too.
_NO = r"(?:\bno\b|\bnot\b|\bwithout\b|\bdon'?t\b|\bdont\b|\bniente\b|\bkein\w*|\bohne\b|\bsem\b|\bsin\b|non voglio|\bnever\b|stay away from|\bnão\b|\bnicht\b|\bpas de\b|\bpls don)"
_LATER = r"(?:synchro\w*|syncro\w*|sincro\w*|sincronia|xyz|pendul\w*|pendol\w*|links?\b|tuners?|newer (?:card|deck|set|stuff|mechanic)\w*|modern\w*|new(?:er)? (?:summoning|mechanic)\w*|gx\b|5\s?d'?s\b|extra summon\w*)"
_NOT_LATER = (
    _NO
    + r"[^.!?\n]{0,25}?"
    + _LATER
    + r"(?:[\s,/&]+(?:or|and|y|e|und|o|ou)?\s*"
    + _LATER
    + r")*"
)
WISH_THEMES = [
    {
        "label": "GX, 5D's and later eras",
        "skip": _NOT_LATER,
        "any": [
            r"\bgx\b|5\s?d'?s\b|\b5d\b|zexal|arc[- ]?v\b|vrains|\bsevens\b|duel academy",
            r"synchro|syncro|sychro|sincro|同调|同步|\bxyz\b|超量|pendul|pendol|péndulo|灵摆|\blink (?:summon|monster)|link/|/link|\blink\b(?! code| evolution|s? to)|\btuners?\b|beyond fusion|novas invoca|more summoning mechanics|summoning methods",
            r"elemental hero|\bheroe?s?\b|héroes|herois?\b|helden\b|英雄|十代|游城|光道|六武众|cyber[- ]?drag|dragão cibernético|crystal beast|jaden|judai|\bzane\b|chazz|alexis|syrus|yubel|yusei|akiza|stardust|blackwing|schwarzflügel|lightsworn|lightsworm|six samurai|sechs samurai|ancient gear|antike antriebe|dark ?world|mundo oscuro|destiny hero|dragon ?maid|yang zing|infernity|utopia|galaxy[- ]eyes|odd[- ]eyes",
            r"(?:newer|modern|later|future|next|new|other|outras|different|more|mais|second|nuov\w*|neue\w*|nuevas|novas|neuere|seguintes|siguientes)\s+(?:\w+\s+)?(?:gen\w*|gerações|generaciones|eras?\b|series|seasons?|sagas?|formats?|temporadas|ära|ären)",
            r"\bedison\b|genesys|\bsagas\b|non-dm era|pick what era|newer cards|modern cards|moderne karten|neuere karten|più recenti|più nuove|más recientes|newer titles|after 2005|mid 2010s|更新到|世代",
        ],
    },
    {
        "label": "Keep classic cards apart from later eras",
        "any": [
            _NOT_LATER,
            r"old[- ]school (?:yugioh|yu-gi-oh|cards|player|fan)|jogador old-school|keep (?:this|it|the game) (?:just )?as it is|keep it at|sep[ae]rat\w* (?:game ?mode|mode|game|era|campaign|version|meta|from (?:the )?(?:duel monsters|dm|base))|(?:its|it's|their) own (?:game ?mode|era)|modos pudessem ser separados|jogo separado|campaña separada|getrennt|quarantined|option to (?:disable|deselect|restrict|turn)|apenas com regras|conservar las m|ruined the game|beyond (?:syncro|synchro|that)|go too far|up to (?:gx|5d|the edison|early)|y ahi se acabe|mehr aber nicht|gx solamente",
        ],
    },
    {
        "label": "More cards and packs",
        "any": [
            r"(?:more|mais|más|mas|mehr|plus de|nuove|altre|new|novas|nuevas|neue\w*|nouvelles|other|additional|add)\s+(?:\w+\s+){0,2}(?:cards?|cartas?|karten|carte|cartes|packs?|boosters?|sets?)\b",
            r"più carte|新的卡|更多的?游戏王卡|扩充卡池|more card\b|more stuff|more everything|more variety|more content|mehr von allem|^mehr\b",
        ],
    },
    {
        "label": "More playable characters",
        "any": [
            r"(?:more|mais|más|mas|mehr|new|nuevos|novos|neue\w*|altri|other|nouveaux|weitere)\s+(?:\w+\s+){0,2}(?:characters?|charact\w*|charakter\w*|charecters?|charectors?|caracters?|personagens|personajes|personaggi|personnages|duelists?|duelistas|chars?)\b",
            r"playable|playabale|jogáve\w*|jugables?|spielbar\w*|giocabil\w*|as a character|新角色|(?:add|adicionar|añadir|agregar|agrega)\b[^.!?\n]{0,30}(?:character|personag|personaj|charakter)",
        ],
    },
    {
        "label": "Story, campaign or world map",
        "any": [
            r"stor(?:y|ia)\b|campaign|campanha|campaña|campagne|kampagne|história|historia\b|histoire|\brpg\b|overworld|world map|interactive map|game map|domino city|duel island|tag force|career mode|gba (?:games|story)|reshef|战役",
        ],
    },
    {
        "label": "Progress that carries between runs",
        "any": [
            r"perman\w*|permeant|permament|meta ?progress\w*|progression|retained progress|keep (?:the |a few |my )?cards|keep (?:what|the) cards|manter as cartas|mantener|preservar|sem precisar perder|carry (?:over|between)|carries an effect|run to run|between runs|across runs|from your last run|prestige|skill tree|experience bar|局外|场外|behält|start(?:ing)? (?:over )?from (?:0|zero|scratch)|recomeçar|começa tudo|unlock permanently|keeping your deck",
        ],
    },
    {
        "label": "New solo modes, events and longer runs",
        "any": [
            r"longer|longplay|more duels|20\+|9 a 15|\b15\b (?:duels|levels)|längere?r?|plus long|mais longo|más larg|daily|weekly|challenge (?:mode|runs?)|boss rush|endless|endlos|infinit\w*|unendlich",
            r"new (?:game ?)?modes?|more (?:\w+ )?(?:game ?)?modes|other (?:game ?)?modes|another mode|single ?player (?:game ?)?modes?|singleplayer gamemodes|different (?:single player )?modes|offline modes?|modos? (?:de jogo|offline)|mais modos|altre modalità|mehr .{0,15}modi|und modi|nouveau mode|ein modus|neuer modus|modo infinito|chaos mode|random mode|(?:hard|arena|commander) mode",
            r"secret (?:final )?boss|final boss|hidden bosses|random events?|\bevents?\b|eventos?\b|\? rooms|slay the spire|dungeon dice|dice monsters|rush duel|duel links|speed duel|turbo duel|puzzles?|deck masters?|run modifier|modifiers",
        ],
    },
    {
        "label": "Build your own deck or play without relics",
        "any": [
            r"no[- ]relics?|relic[- ]free|without (?:any )?relics|sem relíquias|sin reliquias|sans reliques|relikte verbietet|classic mode|regular (?:duel|dueling)|normal duel|own deck|custom (?:deck|loadout)|deck pr[oó]prio|deck propio|montar (?:um |seu )?d[ae]ck|build (?:a|your|my) (?:own )?deck|decks made of|pre-?built|pre-?construi|decks? selados|structure decks|test(?:ing)? (?:deck|composition)|trial mode|mode de test|choose (?:your|which|my) starting|pick your starting|custom start|starting cards|cartas iniciales|escolher baralho|自选",
        ],
    },
    {
        "label": "Online, co-op and tournaments",
        "any": [
            r"online|\bpvp\b|player vs player|\b1v1\b|1 x 1|ranked|ranqueada|\brank(?:s|ings?)?\b|排名|联机|matchmaking|tourn\w*|torneo|torneio|tornei|turnier|bracket|battle royal\w*|free[- ]for[- ]all|friends?\b|freunde|amigos|zu zweit|2 ?v ?2|3 ?v ?3|co-?op\b|coop|tag ?du[ae]ls?|tag (?:mode|online|story)|multiplayer|draft|lobby|leaderboard|spectat\w*|invad\w*|round robin|ao (?:seu|meu) lado|quem está aí",
        ],
    },
    {
        "label": "Balance, difficulty and luck",
        "any": [
            r"balanc\w*|nerf|buff|too (?:hard|strong|easy|weak|toxic|much)|unfair|unfäre|harder|difficult\w*|dificil|schwer|floodgate|removal|spell/trap|backrow|burn|effektschaden|effect damage|lp damage|curses?\b|maldi\w*|fluch\w*|ojama curse|\bcpu|\bai\b|\bia\b|npcs|bosses|boss perks|stall|weak|schwach|fraco|underwhelming|underperform|\bop\b|overpowered|rng|luck|variance|consisten\w*|bricking|opening hand|gut-punch|anti fun|toxic|sucks|slow duel\w*|penalt\w*|awful|加强|make \w+ better|easier unlocks?|unlocks? (?:in|on) easy",
        ],
    },
    {
        "label": "Better starting decks and packs",
        "any": [
            r"start(?:ing|er)? ?decks?|deck inicial|einstiegs|early (?:game|run|deck)|first (?:two|2) (?:rounds|duels)|character(?:'s)? packs?|charakter.{0,12}packs|packs? de personagem|bustine|sobre del personaje|focused|more specific card packs|smaller packs|packs that are smaller|packs? (?:could|should|are|feel)|generic packs|themed packs|pack roulette|lock (?:in )?(?:packs|cards|singles)|trancar|wishlist|split\w* packs|gesplittete|appear more frequently|appearance rate|higher chance|easier access|easier to (?:get|find)|facilidade|no tech cards|combo ?packs?|bundles?|come in (?:3|triplets)|curated packs|一開始|一开始|start with (?:mystical|one free|some)|starter relics?|own boosters",
        ],
    },
    {
        "label": "Archetype and card support",
        "any": [
            r"support\w*|subport|suporte|soporte|unterstützung|archetyp\w*|arquet[ií]p\w*|arquétip\w*|archtype\w*|arctype|architype\w*|achtype\w*|archetipi|red[- ]eyes|ojos rojos|olhos vermelhos|harp(?:ie|y)\w*|harpias|\btoons?\b|zombie|zumbis|dinosaur|thunder|thunda|donnerdrache|plant|reptile|insect|gemini|ritual\w*|batteryman|monarch|monark|ninja|kurib\w*|exodia|gradius|gearfried|skull servant|valkyrie|charmers?|time thief|lv monster|weaker (?:decks|archetypes|strategies)|deck types|grabwächter|gravekeeper|oricalchos|orichalcos|magician girls|chicas magas|critias|timaeus|hermos|metalmorph|mago silencioso|schicksalsdamen|divine|deus egípcio",
        ],
    },
    {
        "label": "More relics and relic ideas",
        "any": [
            r"(?:more|mais|más|mas|mehr|new|nuevas|novas|neue\w*|altre|other|piu|più)\s+(?:\w+\s+){0,3}(?:relics?|rellics|relikte?|reliquias|relíquias|reliques|reliquie|遗物|trinkets?)",
            r"fus(?:ed|ion) relics?|relic fusions?|reliquias? fundidas?|receitas|relics? (?:for|that|to|which|you|like)\b|a relic\b|relíquias? (?:igual|para)|reliquia ombra|relique|relics are required|multi-use relics",
        ],
    },
    {
        "label": "Healing and one-use items",
        "any": [
            r"heal\w*|recover (?:lp|hp)|get hp|potion|consumables?|one[- ]time (?:use|boost)|一次性|restore (?:the )?(?:life|lp)|restaurar la vida|lp zu bekommen|wieder lp|tiny healing",
        ],
    },
    {
        "label": "Sell, trade, craft or upgrade cards",
        "any": [
            r"\bsell\w*|vender|verkauf|vendre|vendan|trad(?:e|ing)\b|troca|tausch|intercambi|cambio de cartas|craft\w*|dismantl\w*|smelt|card trader|bulk cards|excess cards|upgrade\w*|card buffs|cards? modfiers|customi[sz]e/fuse cards|fuse cards|modify cards",
        ],
    },
    {
        "label": "Second chance after a lost duel",
        "any": [
            r"second chances?|save scum|redo a (?:lost )?duel|retry|volver a intentar|relancer un match|extra lives?|hearts similar|3 strike|no se pierda el progreso|save point|save state|double or nothing",
        ],
    },
    {
        "label": "Deck editor, search and quality of life",
        "any": [
            r"filter|sort\w*|search\w*|\bui\b|interface|button|botão|botón|menus?\b|fullscreen|tooltip|hover|deck ?build\w*|deck editor|deck screen|deck menu|organi[sz]ation|inspect\w*|leer las cartas|read the cards|starred|favou?rite (?:all|cards)|save (?:spaces|slots)|run slots|speicherst|cancel|back out|annuler|reinicio|\bx2\b|\b2x\b|velocidad|smart\w* chain|viewer|marked cards|layout|\bqol\b|tutorial|guida|explain|manually|darstellung|auto ?play|what's new",
        ],
    },
    {
        "label": "Music, art, animation and cosmetics",
        "any": [
            r"music|música|musik|musique|\bost\b|soundtrack|songs?\b|voice ?\w*|falas|animation\w*|animação|animación|cosmetic\w*|cosméticos|kosmetisch\w*|customi[sz]ation|customizações|sleeves?|card ?backs?|backgrounds?|\bfond\b|avatar|artwork|\bart\b|full[- ]?arts?|holo\w*|foils?|chromas?|shiny|emotes?|playmat|waifus?|alternative art|resolution|resulotiin|low res|\b3d\b|models for|ocg picture",
        ],
    },
    {
        "label": "Anime-only, custom and random cards",
        "any": [
            r"anim[eé]\b|del anime|do anime|aus dem anime|nie ins echte|custom[- ](?:cards?|crafted)|creador de cartas|invocación custom|fan[- ]made|\bocs?\b cards|randomi[sz]ed|random (?:cards|mode|generated)|zufällig|wacky|unhinged random|misprints|隨機|随机|destiny draw",
        ],
    },
]


def wish_themes(text):
    """The indices of the WISH_THEMES one wish asks for (tools/survey_site_worker.js themesOf() does the same)."""
    text, found = text.lower(), []
    for i, theme in enumerate(WISH_THEMES):
        seen = (
            re.sub(theme["skip"], " ", text, flags=re.A) if theme.get("skip") else text
        )
        if any(re.search(pattern, seen, flags=re.A) for pattern in theme["any"]):
            found.append(i)
    return found


def token():
    """The SURVEY_ADMIN_TOKEN (environment first, then the git-ignored file), or ''."""
    value = __import__("os").environ.get("YGO_SURVEY_ADMIN_TOKEN", "").strip()
    path = ROOT / "multiplayer/global-stats/.admin-token"
    if not value and path.exists():
        value = path.read_text(encoding="utf8").strip()
    return value


def download():
    """Every answer of this survey as CSV text from the stats Worker; exits with a message when it can't."""
    secret = token()
    if not secret:
        raise SystemExit(
            "No survey token: set $env:YGO_SURVEY_ADMIN_TOKEN or write it to multiplayer/global-stats/.admin-token."
        )
    url = (
        json.loads(
            (WEB / "public" / "multiplayer-config.json").read_text(encoding="utf8")
        )["statsUrl"]
        + SURVEY["route"]
    )
    request = urllib.request.Request(
        url,
        headers={"Authorization": "Bearer " + secret, "User-Agent": "survey-report"},
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return response.read().decode("utf-8-sig")
    except urllib.error.HTTPError as error:
        raise SystemExit(
            f"The stats Worker refused the download ({error.code})."
            + (" Wrong or unset SURVEY_ADMIN_TOKEN." if error.code == 401 else "")
        )


def thumb(path, size=96):
    """A small WebP data URL, so the page stays light."""
    try:
        image = Image.open(path).convert("RGBA")
    except Exception:
        return ""
    image.thumbnail((size, size * 2))
    out = io.BytesIO()
    image.save(out, "WEBP", quality=80)
    return "data:image/webp;base64," + base64.b64encode(out.getvalue()).decode()


CARD_THUMB_WIDTH = 72


def card_file(card_id):
    """A card's picture (the small one when there is one), as the poll's card picker shows it."""
    small = WEB / "public/assets/cards-thumb" / f"{card_id}.jpg"
    return small if small.exists() else WEB / "public/assets/cards" / f"{card_id}.jpg"


def numbered(names):
    """Repeated names get a number from the second one on ("Dark Magician (2)"), as survey-150k.js uniqueNames()."""
    seen, out = Counter(), []
    for name in names:
        seen[name] += 1
        out.append(name if seen[name] == 1 else f"{name} ({seen[name]})")
    return out


def poll_art(content, files):
    """The 150K poll's extra tiles: loadouts (the character's portrait), curses, sleeves and packs."""
    characters = content.get("characters", [])
    # The game's curse icons: experience-ui.js CURSE_ICONS (key: "icon name").
    source = (WEB / "src/packs/experience-ui.js").read_text(encoding="utf8")
    block = source[source.index("const CURSE_ICONS = {") :]
    curse_icons = dict(
        re.findall(r'^\s+(\w+): "([\w-]+)",$', block[: block.index("};")], re.M)
    )
    for index in content.get("playable", []):
        person = characters[index]
        loadouts = [person.get("loadout_name") or "Standard"]
        loadouts += [person["alternate"]["name"]] if person.get("alternate") else []
        for loadout in loadouts:
            files.setdefault(
                f"{person['name']}: {loadout}",
                WEB / "public/assets" / person["sprite"],
            )
    for key, (name, *_) in content.get("curses", {}).items():
        icon = curse_icons.get(key, "cancel-out-effect")
        files.setdefault(
            name, WEB / "public/assets/icons/yugipedia" / f"genres-{icon}.png"
        )
    slug = lambda text: re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    sleeves = [
        (characters[index]["name"], f"sleeves/{slug(characters[index]['name'])}.jpg")
        for index in content.get("playable", [])
    ] + [
        (row.get("art", ""), f"sleeves/cards/{row['id']}.jpg")
        for row in content.get("cardSleeves", [])
    ]
    for name, (_, path) in zip(numbered(n for n, _ in sleeves), sleeves):
        files.setdefault(name, WEB / "public/assets" / path)
    packs = content.get("packs", [])
    repeated = Counter(pack["name"] for pack in packs)
    labels = (
        (
            f"{pack['name']} ({pack['region']})"
            if repeated[pack["name"]] > 1 and pack.get("region")
            else pack["name"]
        )
        for pack in packs
    )  # as survey-150k.js packName()
    for name, pack in zip(numbered(labels), packs):
        files.setdefault(name, WEB / "public/assets/packs" / f"{pack['id']}.jpg")


def art_index():
    """English answer name -> image file, the same pictures the survey tiles show."""
    content = json.loads((WEB / "public" / "content.json").read_text(encoding="utf8"))
    files = {}
    for person in content.get("characters", []):
        if person.get("sprite"):
            files.setdefault(
                person["name"], WEB / "public" / "assets" / person["sprite"]
            )
    for key, row in content.get("artifacts", {}).items():
        art = (content.get("artifactInfo", {}).get(key) or {}).get("art")
        if art:
            files.setdefault(
                row[0],
                WEB
                / "public/assets/relics"
                / (art if re.search(r"\.(png|svg)$", str(art), re.I) else f"{art}.jpg"),
            )
    for name, code in (
        ("Tag Duels", 81332143),
        ("Draft Duels", 3549275),
        ("Draft Duels (2v2)", 3549275),
        ("Ultimate Collector", 17375316),
    ):
        files[name] = WEB / "public" / f"assets/menu/{code}.jpg"
    if POLL:
        poll_art(content, files)
    return files


def wish_relics(rows):
    """The poll's Christmas wish shadow relics, newest first (players who skipped the step are left out)."""
    relics = [
        {
            "at": row.get("received_utc", ""),
            "from": row.get("country", ""),
            "name": row.get("relic_name", "").lstrip("'"),
            "positive": row.get("relic_positive", "").lstrip("'"),
            "negative": row.get("relic_negative", "").lstrip("'"),
            "card": row.get("relic_card", ""),
            "cardName": row.get("relic_card_name", "").lstrip("'"),
        }
        for row in rows
        if any((row.get(column) or "").strip() for column in RELIC_COLUMNS)
    ]
    relics.sort(key=lambda relic: relic["at"], reverse=True)
    return relics


def words(wishes):
    """The 40 most common words (each counted once per wish) used in more than one wish: [[word, count]]."""
    counts = Counter()
    for text in wishes:
        seen = set()
        for word in re.findall(r"[^\W\d_][\w'-]{2,}", text.lower()):
            word = word.strip("'-")
            if word not in STOP and word not in seen and len(word) > 2:
                seen.add(word)
                counts[word] += 1
    return [
        [top_word, wish_count]
        for top_word, wish_count in counts.most_common(TOP_WORDS)
        if wish_count > 1
    ]


def page_template():
    """The page with this survey's name and the world map (tools/survey-map.json) filled in; tools/survey_site.py uses it too."""
    template = (ROOT / "tools/survey_report_template.html").read_text(encoding="utf8")
    name = SURVEY["label"] + (" Christmas Poll" if POLL else " Player Survey")
    template = template.replace(
        "10K Survey Results", SURVEY["label"] + " Survey Results"
    ).replace("10K Player Survey", name)
    world = (ROOT / "tools/survey-map.json").read_text(encoding="utf8").strip()
    # The formatter puts a space between a marker and its null.
    marker = re.compile(r"/\*MAP\*/\s*null")
    assert len(marker.findall(template)) == 1
    return marker.sub(lambda _: world, template)


def build(text):
    """The finished HTML page for an answers CSV: the template with all tallies, wishes and pictures filled in."""
    rows = [row for row in csv.DictReader(io.StringIO(text.lstrip("\ufeff")))]
    files = art_index()
    tally = {
        key: Counter(row[key] for row in rows if row.get(key)) for key, _ in QUESTIONS
    }
    used = {
        name
        for counter in tally.values()
        for name, _ in counter.most_common(PICTURED_ANSWERS)
    }
    images = {
        name: thumb(files[name])
        for name in used
        if name in files and files[name].exists()
    }
    days = Counter(
        (row.get("received_utc") or "")[:10] for row in rows if row.get("received_utc")
    )
    countries = Counter(row["country"] for row in rows if row.get("country"))
    # The map colours countries by ISO code (country_code); the name (English) is for its tooltip.
    codes = Counter(row["country_code"] for row in rows if row.get("country_code"))
    names = {
        row["country_code"]: row.get("country") or row["country_code"]
        for row in rows
        if row.get("country_code")
    }
    wishes = [
        {
            "at": row.get("received_utc", ""),
            "from": row.get("country", ""),
            "text": row["wish"].lstrip("'"),
        }
        for row in rows
        if (row.get("wish") or "").strip()
    ]
    wishes.sort(key=lambda w: w["at"], reverse=True)
    for wish in wishes:
        wish["t"] = wish_themes(wish["text"])
    data = {
        "generated": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "total": len(rows),
        "answered": {key: sum(tally[key].values()) for key, _ in QUESTIONS},
        "questions": {
            key: {"title": title, "counts": tally[key].most_common()}
            for key, title in QUESTIONS
        },
        "countries": countries.most_common(),
        "countryCodes": [
            [code, names[code], count] for code, count in codes.most_common()
        ],
        "skippedCountry": sum(1 for row in rows if not row.get("country")),
        "days": sorted(days.items()),
        "wishes": wishes,
        "words": words(wish["text"] for wish in wishes),
        "images": images,
        "themes": [
            [theme["label"], sum(i in w["t"] for w in wishes)]
            for i, theme in enumerate(WISH_THEMES)
        ],
        "last": max((row.get("received_utc") or "" for row in rows), default=""),
    }
    if POLL:
        data["relics"] = wish_relics(rows)
        data["cards"] = {
            relic["card"]: thumb(card_file(relic["card"]), CARD_THUMB_WIDTH)
            for relic in data["relics"]
            if relic["card"].isdigit() and card_file(relic["card"]).exists()
        }
    payload = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    return re.sub(r"/\*DATA\*/\s*null", lambda _: payload, page_template(), count=1)


def main():
    """Command line (see the module docstring)."""
    stamp = datetime.now().strftime("%Y-%m-%dT%H-%M")
    args = [arg for arg in sys.argv[1:] if arg not in SURVEYS]
    default = Path(f"{SURVEY['folder']}/{stamp}/survey-report.html")
    if args:
        text = Path(args[0]).read_text(encoding="utf-8-sig")
        out = Path(args[1]) if len(args) > 1 else default
    else:
        text = download()
        out = default
    if out.exists():
        raise SystemExit(f"Refusing to overwrite {out}")
    out.parent.mkdir(parents=True, exist_ok=True)
    if not args:
        (out.parent / SURVEY["csv"]).write_text(text, encoding="utf-8-sig")
    out.write_text(build(text), encoding="utf8")
    print(
        f"Wrote {out} ({len(list(csv.DictReader(io.StringIO(text.lstrip(chr(0xFEFF))))))} answers)"
    )


if __name__ == "__main__":
    main()
