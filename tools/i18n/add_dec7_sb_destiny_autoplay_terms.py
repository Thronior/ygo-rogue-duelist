"""itch.io request (2026-12-07, developer agreed): "is there a way to make Destiny Duels automatic again?". Shadow Betting's
Settings › Gameplay gets an "Auto-play Destiny Duels" switch; with it on, the Destiny Duel texts say the CPU plays the duel
and the board's stakes line starts with "CPU plays {0}". Words follow add_nov30b_shadow_betting_destiny_terms.py and the
existing Destiny Duel texts (Schicksalsduell, Duelo del Destino...). Existing translations are never overwritten. Run once;
running it again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "Auto-play Destiny Duels": (
        "Schicksalsduelle automatisch spielen",
        "Jugar Duelos del Destino automáticamente",
        "Jouer les Duels du Destin automatiquement",
        "Gioca i Duelli del Destino in automatico",
        "Jogar Duelos do Destino automaticamente",
        "運命のデュエルをオートプレイ",
        "운명의 듀얼 자동 플레이",
        "自动进行命运决斗",
    ),
    "The CPU plays the duel for you. You still choose who your coins ride on.": (
        "Die CPU spielt das Duell für dich. Auf wen deine Münzen gesetzt werden, wählst du weiterhin selbst.",
        "La CPU juega el duelo por ti. Tú sigues eligiendo a quién apuestas tus monedas.",
        "L'ordinateur joue le duel à votre place. Vous choisissez toujours sur qui miser vos pièces.",
        "La CPU gioca il duello al posto tuo. Scegli comunque tu su chi puntare le monete.",
        "A CPU joga o duelo por você. Você continua escolhendo em quem apostar suas moedas.",
        "CPUがあなたの代わりにデュエルします。コインを賭ける相手は今まで通りあなたが選びます。",
        "CPU가 대신 듀얼합니다. 코인을 걸 상대는 여전히 직접 고릅니다.",
        "CPU会替你进行决斗。押注哪位决斗者仍由你选择。",
    ),
    "The CPU duels as them, with all {0} coins you hold riding on it.": (
        "Die CPU duelliert sich als diese Person, und alle {0} Münzen, die du hast, stehen auf dem Spiel.",
        "La CPU se batirá en duelo como este duelista, con todas tus {0} monedas en juego.",
        "L'ordinateur joue ce duelliste, avec vos {0} pièces en jeu.",
        "La CPU duella nei panni di questo duellante, con tutte le tue {0} monete in palio.",
        "A CPU duela como esse duelista, com todas as suas {0} moedas em jogo.",
        "CPUがこのデュエリストとして戦います。所持コイン{0}枚すべてが賭けられます。",
        "CPU가 이 듀얼리스트로 싸웁니다. 가진 코인 {0}개 전부가 걸립니다.",
        "CPU将以该决斗者身份进行决斗，你持有的全部{0}枚金币都押在上面。",
    ),
    "Everything stops for one duel: you bet all the coins you hold on one of the two duelists, and the CPU plays the duel for you.": (
        "Alles hält für ein Duell an: Du setzt alle deine Münzen auf einen der beiden Duellanten, und die CPU spielt das Duell für dich.",
        "Todo se detiene por un duelo: apuestas todas tus monedas a uno de los dos duelistas y la CPU juega el duelo por ti.",
        "Tout s'arrête pour un duel : vous misez toutes vos pièces sur l'un des deux duellistes, et l'ordinateur joue le duel à votre place.",
        "Tutto si ferma per un duello: punti tutte le monete che hai su uno dei due duellanti e la CPU gioca il duello al posto tuo.",
        "Tudo para por um duelo: você aposta todas as suas moedas em um dos dois duelistas, e a CPU joga o duelo por você.",
        "1つのデュエルのために全てが止まる：所持コインすべてを2人のうち1人に賭け、CPUが代わりにデュエルします。",
        "모든 것이 한 듀얼을 위해 멈춥니다: 가진 코인을 모두 두 듀얼리스트 중 한 명에게 걸고, CPU가 대신 듀얼합니다.",
        "一切都为一场决斗暂停：你把所有金币押在两名决斗者之一身上，CPU会替你进行决斗。",
    ),
    "Tap the duelist you want to bet on. The CPU plays the duel.": (
        "Tippe auf den Duellanten, auf den du setzen willst. Die CPU spielt das Duell.",
        "Toca el duelista al que quieres apostar. La CPU juega el duelo.",
        "Touchez le duelliste sur lequel vous voulez miser. L'ordinateur joue le duel.",
        "Tocca il duellante su cui vuoi puntare. La CPU gioca il duello.",
        "Toque no duelista em quem você quer apostar. A CPU joga o duelo.",
        "賭けたいデュエリストをタップしてください。デュエルはCPUが行います。",
        "걸고 싶은 듀얼리스트를 누르세요. 듀얼은 CPU가 합니다.",
        "点击你想押注的决斗者。决斗由CPU进行。",
    ),
    "CPU plays {0}": (
        "CPU spielt {0}",
        "La CPU juega como {0}",
        "L'ordinateur joue {0}",
        "La CPU gioca con {0}",
        "A CPU joga com {0}",
        "CPUが{0}を操作",
        "CPU가 {0} 플레이",
        "CPU操作{0}",
    ),
}


def main():
    catalog_path = ROOT / "data/i18n/catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf8"))
    rows = (
        catalog
        if isinstance(catalog, list)
        else catalog.get("strings", catalog.get("entries"))
    )
    known = {r["en"] for r in rows}
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        count = 0
        for key, values in TERMS.items():
            if key not in table:
                table[key] = values[index]
                count += 1
        if count:
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "pattern" if "{0}" in key else "exact",
                "ctx": "idle-bets.js Shadow Betting Settings › Gameplay › Auto-play Destiny Duels (2026-12-07)",
            }
        )
    if fresh:
        catalog_path.write_text(
            json.dumps(catalog, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main()
