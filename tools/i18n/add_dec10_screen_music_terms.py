"""Dec 10, Music per Screen (player question the user passed on: "could that menu be changed to have the other music
instances (menu, deck edit, receive cards, etc) be selectable as well?"). The Settings row, the screen list and the
track list of android/web/mobile.js screenMusicRoster / screenMusicMenu, in every language.

After this, run tools/i18n/build_bundles.py. Existing translations are never overwritten. Re-running changes nothing.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "ar")
# English: (de, es, fr, it, pt, ja, ko, zh, ar)
TERMS = {
    "Music per Screen": (
        "Musik pro Bildschirm",
        "Música por pantalla",
        "Musique par écran",
        "Musica per schermata",
        "Música por tela",
        "画面ごとの音楽",
        "화면별 음악",
        "各界面音乐",
        "الموسيقى لكل شاشة",
    ),
    "Choose the tracks of the menus, shop, pack opening, duels and more. Several tracks take turns.": (
        "Wähle die Titel für Menüs, Shop, Booster-Öffnen, Duelle und mehr. Mehrere Titel wechseln sich ab.",
        "Elige las pistas de los menús, la tienda, la apertura de sobres, los duelos y más. Varias pistas se turnan.",
        "Choisis les morceaux des menus, de la boutique, de l'ouverture des boosters, des duels et plus. Plusieurs morceaux s'alternent.",
        "Scegli i brani di menu, negozio, apertura buste, duelli e altro. Più brani si alternano.",
        "Escolha as faixas dos menus, da loja, da abertura de pacotes, dos duelos e mais. Várias faixas se revezam.",
        "メニュー、ショップ、パック開封、デュエルなどの曲を選べます。複数の曲は順番に流れます。",
        "메뉴, 상점, 팩 개봉, 듀얼 등의 곡을 고릅니다. 여러 곡은 번갈아 재생됩니다.",
        "选择菜单、商店、开包、决斗等界面的曲目。多首曲目会轮流播放。",
        "اختر مقاطع القوائم والمتجر وفتح الحزم والمبارزات وغيرها. تتناوب المقاطع المتعددة.",
    ),
    "Tap a screen to choose its tracks.": (
        "Tippe auf einen Bildschirm, um seine Titel zu wählen.",
        "Toca una pantalla para elegir sus pistas.",
        "Touche un écran pour choisir ses morceaux.",
        "Tocca una schermata per sceglierne i brani.",
        "Toque em uma tela para escolher as faixas dela.",
        "画面をタップして曲を選びます。",
        "화면을 눌러 곡을 고르세요.",
        "点按一个界面来选择它的曲目。",
        "اضغط على شاشة لاختيار مقاطعها.",
    ),
    "Main menu and other menus": (
        "Hauptmenü und andere Menüs",
        "Menú principal y otros menús",
        "Menu principal et autres menus",
        "Menu principale e altri menu",
        "Menu principal e outros menus",
        "メインメニューとその他のメニュー",
        "메인 메뉴와 다른 메뉴",
        "主菜单和其他菜单",
        "القائمة الرئيسية والقوائم الأخرى",
    ),
    "Duelist select": (
        "Duellantenwahl",
        "Selección de duelista",
        "Choix du duelliste",
        "Scelta del duellante",
        "Seleção de duelista",
        "デュエリスト選択",
        "듀얼리스트 선택",
        "选择决斗者",
        "اختيار المبارز",
    ),
    "Draft and route map": (
        "Draft und Routenkarte",
        "Draft y mapa de ruta",
        "Draft et carte du parcours",
        "Draft e mappa del percorso",
        "Draft e mapa de rota",
        "ドラフトとルートマップ",
        "드래프트와 경로 지도",
        "选卡和路线图",
        "الاختيار وخريطة المسار",
    ),
    "Duels": (
        "Duelle",
        "Duelos",
        "Duels",
        "Duelli",
        "Duelos",
        "デュエル",
        "듀얼",
        "决斗",
        "المبارزات",
    ),
    "Boss route and cursed shop": (
        "Boss-Route und verfluchter Shop",
        "Ruta del jefe y tienda maldita",
        "Parcours du boss et boutique maudite",
        "Percorso del boss e negozio maledetto",
        "Rota do chefe e loja amaldiçoada",
        "ボスルートと呪いのショップ",
        "보스 경로와 저주받은 상점",
        "首领路线和诅咒商店",
        "مسار الزعيم والمتجر الملعون",
    ),
    "Opening packs": (
        "Booster öffnen",
        "Abrir sobres",
        "Ouverture des boosters",
        "Apertura delle buste",
        "Abertura de pacotes",
        "パック開封",
        "팩 개봉",
        "开包",
        "فتح الحزم",
    ),
    "Run won": (
        "Lauf gewonnen",
        "Partida ganada",
        "Parcours gagné",
        "Run vinta",
        "Run vencida",
        "ラン勝利",
        "런 승리",
        "流程胜利",
        "فوز بالجولة",
    ),
    "Run lost": (
        "Lauf verloren",
        "Partida perdida",
        "Parcours perdu",
        "Run persa",
        "Run perdida",
        "ラン敗北",
        "런 패배",
        "流程失败",
        "خسارة الجولة",
    ),
    "World Champion encore and Tag PvP": (
        "Weltmeister-Zugabe und Tag-PvP",
        "Bis del Campeón Mundial y Tag PvP",
        "Rappel du Champion du monde et Tag PvP",
        "Bis del Campione del Mondo e Tag PvP",
        "Bis do Campeão Mundial e Tag PvP",
        "ワールドチャンピオンのアンコールとタッグPvP",
        "월드 챔피언 앙코르와 태그 PvP",
        "世界冠军加演和双打PvP",
        "عرض بطل العالم الإضافي ومباريات Tag بين اللاعبين",
    ),
    "{0} tracks": (
        "{0} Titel",
        "{0} pistas",
        "{0} morceaux",
        "{0} brani",
        "{0} faixas",
        "{0}曲",
        "{0}곡",
        "{0} 首曲目",
        "{0} مقاطع",
    ),
    "Your tracks take turns here.": (
        "Deine Titel wechseln sich hier ab.",
        "Tus pistas se turnan aquí.",
        "Tes morceaux s'alternent ici.",
        "Qui si alternano i tuoi brani.",
        "Suas faixas se revezam aqui.",
        "ここでは選んだ曲が順番に流れます。",
        "여기서는 고른 곡이 번갈아 재생됩니다.",
        "你的曲目会在这里轮流播放。",
        "تتناوب مقاطعك هنا.",
    ),
    "The game's music plays here.": (
        "Hier läuft die Musik des Spiels.",
        "Aquí suena la música del juego.",
        "La musique du jeu joue ici.",
        "Qui suona la musica del gioco.",
        "Aqui toca a música do jogo.",
        "ここではゲームの音楽が流れます。",
        "여기서는 게임 음악이 재생됩니다.",
        "这里播放游戏的音乐。",
        "تُشغَّل موسيقى اللعبة هنا.",
    ),
    "Back to default": (
        "Zurück zum Standard",
        "Volver a lo predeterminado",
        "Revenir au réglage par défaut",
        "Torna al predefinito",
        "Voltar ao padrão",
        "デフォルトに戻す",
        "기본값으로 되돌리기",
        "恢复默认",
        "العودة إلى الافتراضي",
    ),
    "Added": (
        "Hinzugefügt",
        "Añadida",
        "Ajouté",
        "Aggiunto",
        "Adicionada",
        "追加済み",
        "추가됨",
        "已添加",
        "مضاف",
    ),
    "Every screen plays the game's music again.": (
        "Jeder Bildschirm spielt wieder die Musik des Spiels.",
        "Todas las pantallas vuelven a tener la música del juego.",
        "Chaque écran joue de nouveau la musique du jeu.",
        "Ogni schermata suona di nuovo la musica del gioco.",
        "Todas as telas voltam a tocar a música do jogo.",
        "すべての画面でゲームの音楽に戻りました。",
        "모든 화면에서 다시 게임 음악이 재생됩니다.",
        "所有界面已恢复为游戏音乐。",
        "تعود كل الشاشات إلى موسيقى اللعبة.",
    ),
}
assert all(len(v) == len(LANGS) for v in TERMS.values())
CTX = "Dec 10, Settings > Music per Screen (mobile.js screenMusicRoster / screenMusicMenu)"


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        fresh = {
            key: values[index] for key, values in TERMS.items() if key not in table
        }
        if fresh:
            table.update(fresh)
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = len(fresh)
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "pattern" if "{0}" in key else "exact",
                "ctx": CTX,
            }
        )
    if fresh:
        write_text(
            catalog_path,
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main()
