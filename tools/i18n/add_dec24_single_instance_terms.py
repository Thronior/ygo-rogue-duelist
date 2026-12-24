"""Dec 24 Discord promise: the notice a second copy of the game shows when a newer copy took over the save
(android/web/src/core/single-instance.js, mobile.js persist), in all 12 languages.

After this, run tools/i18n/build_bundles.py (the release build does). Existing translations are never overwritten.
Re-running changes nothing.
usage: add_dec24_single_instance_terms.py [root]   (root defaults to the repository)"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar", "tr", "id")
# English: (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar, tr, id)
TERMS = {
    "The game is open somewhere else": (
        "Das Spiel ist woanders geöffnet",
        "El juego está abierto en otro sitio",
        "Le jeu est ouvert ailleurs",
        "Il gioco è aperto altrove",
        "O jogo está aberto em outro lugar",
        "ゲームは別の場所で開かれています",
        "게임이 다른 곳에서 열려 있습니다",
        "游戏已在别处打开",
        "遊戲已在別處開啟",
        "اللعبة مفتوحة في مكان آخر",
        "Oyun başka bir yerde açık",
        "Game terbuka di tempat lain",
    ),
    "The game was started again in another window or tab, so this one stopped saving. That keeps the two from overwriting each other's progress.": (
        "Das Spiel wurde in einem anderen Fenster oder Tab noch einmal gestartet, deshalb speichert dieses nicht mehr. So überschreiben sich die beiden nicht gegenseitig den Fortschritt.",
        "El juego se volvió a iniciar en otra ventana o pestaña, así que esta dejó de guardar. Así ninguna sobrescribe el progreso de la otra.",
        "Le jeu a été relancé dans une autre fenêtre ou un autre onglet, donc celui-ci ne sauvegarde plus. Ainsi, les deux n'écrasent pas la progression l'un de l'autre.",
        "Il gioco è stato avviato di nuovo in un'altra finestra o scheda, quindi questa ha smesso di salvare. Così le due non sovrascrivono i progressi l'una dell'altra.",
        "O jogo foi aberto de novo em outra janela ou aba, então esta parou de salvar. Assim uma não sobrescreve o progresso da outra.",
        "別のウィンドウまたはタブでゲームがもう一度起動されたため、こちらはセーブを停止しました。これで、お互いの進行状況を上書きしません。",
        "다른 창이나 탭에서 게임이 다시 시작되어 이 창은 저장을 멈췄습니다. 이렇게 하면 서로의 진행 상황을 덮어쓰지 않습니다.",
        "游戏已在另一个窗口或标签页中再次启动，因此这里已停止存档。这样两边就不会互相覆盖进度。",
        "遊戲已在另一個視窗或分頁中再次啟動，因此這裡已停止存檔。這樣兩邊就不會互相覆蓋進度。",
        "شُغّلت اللعبة مرة أخرى في نافذة أو علامة تبويب أخرى، لذا توقفت هذه عن الحفظ. هكذا لا تكتب إحداهما فوق تقدم الأخرى.",
        "Oyun başka bir pencerede veya sekmede yeniden başlatıldı, bu yüzden bu pencere kaydetmeyi bıraktı. Böylece ikisi birbirinin ilerlemesinin üzerine yazmaz.",
        "Game dijalankan lagi di jendela atau tab lain, jadi yang ini berhenti menyimpan. Dengan begitu keduanya tidak saling menimpa progres.",
    ),
    "Close this one, or keep playing here: your latest progress is loaded first.": (
        "Schließe dieses, oder spiele hier weiter: Dein neuester Fortschritt wird zuerst geladen.",
        "Cierra esta o sigue jugando aquí: primero se carga tu progreso más reciente.",
        "Ferme celui-ci, ou continue à jouer ici : ta progression la plus récente est chargée d'abord.",
        "Chiudi questa, oppure continua a giocare qui: prima vengono caricati i tuoi progressi più recenti.",
        "Feche esta ou continue jogando aqui: seu progresso mais recente é carregado primeiro.",
        "こちらを閉じるか、ここでプレイを続けてください。最新の進行状況が先に読み込まれます。",
        "이 창을 닫거나 여기서 계속 플레이하세요. 최신 진행 상황을 먼저 불러옵니다.",
        "关闭这里，或在这里继续游戏：会先载入你的最新进度。",
        "關閉這裡，或在這裡繼續遊戲：會先載入你的最新進度。",
        "أغلق هذه، أو تابع اللعب هنا: يُحمَّل أحدث تقدم لك أولًا.",
        "Bunu kapat ya da burada oynamaya devam et: önce en son ilerlemen yüklenir.",
        "Tutup yang ini, atau lanjutkan bermain di sini: progres terbarumu dimuat lebih dulu.",
    ),
    "Play here": (
        "Hier spielen",
        "Jugar aquí",
        "Jouer ici",
        "Gioca qui",
        "Jogar aqui",
        "ここでプレイ",
        "여기서 플레이",
        "在这里玩",
        "在這裡玩",
        "العب هنا",
        "Burada oyna",
        "Main di sini",
    ),
}
CTX = "Dec 24: the notice a second copy of the game shows after a newer copy took over the save (single-instance.js)"


def main(base=ROOT):
    for values in TERMS.values():
        assert len(values) == len(LANGS)
    added = {}
    for index, lang in enumerate(LANGS):
        path = base / f"assets/data/i18n/ui/{lang}.json"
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
    catalog_path = base / "assets/data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        kind = "pattern" if "{0}" in key else "exact"
        rows.append({"group": "ui", "en": key, "kind": kind, "ctx": CTX})
    if fresh:
        write_text(
            catalog_path,
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT)
