"""Dec 10, mod loader (user): "allow player to decide if they want to make a new save for a mod or not", then "remove a
lot of the explainer text from the mod loader, just explain that you need to select a zip file to import". The Mods
window's save choice (android/web/src/mods/mod-manager.js chooseSave and the "Plays on ..." line of each mod), its one line of
help and its main buttons, in every language.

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
    "Which save should this mod use?": (
        "Welchen Spielstand soll dieser Mod nutzen?",
        "¿Qué partida guardada debe usar este mod?",
        "Quelle sauvegarde ce mod doit-il utiliser ?",
        "Quale salvataggio deve usare questa mod?",
        "Qual save este mod deve usar?",
        "このMODで使うセーブデータは？",
        "이 모드에서 사용할 저장 데이터는?",
        "此模组使用哪个存档？",
        "أي حفظ يستخدمه هذا التعديل؟",
    ),
    "A separate save": (
        "Ein eigener Spielstand",
        "Una partida aparte",
        "Une sauvegarde à part",
        "Un salvataggio a parte",
        "Um save separado",
        "別のセーブデータ",
        "별도의 저장 데이터",
        "单独的存档",
        "حفظ منفصل",
    ),
    "My normal save": (
        "Mein normaler Spielstand",
        "Mi partida normal",
        "Ma sauvegarde normale",
        "Il mio salvataggio normale",
        "Meu save normal",
        "いつものセーブデータ",
        "평소 저장 데이터",
        "我的普通存档",
        "حفظي العادي",
    ),
    "Starts fresh. Your normal save stays as it is.": (
        "Beginnt von vorn. Dein normaler Spielstand bleibt, wie er ist.",
        "Empieza de cero. Tu partida normal se queda como está.",
        "Repart de zéro. Ta sauvegarde normale reste telle quelle.",
        "Riparte da zero. Il tuo salvataggio normale resta com'è.",
        "Começa do zero. Seu save normal fica como está.",
        "最初から始まります。いつものセーブデータはそのままです。",
        "처음부터 시작합니다. 평소 저장 데이터는 그대로입니다.",
        "从头开始。你的普通存档保持不变。",
        "يبدأ من جديد. يبقى حفظك العادي كما هو.",
    ),
    "Keeps your progress. What you earn with the mod stays in it.": (
        "Behält deinen Fortschritt. Was du mit dem Mod verdienst, bleibt darin.",
        "Conserva tu progreso. Lo que ganes con el mod se queda en ella.",
        "Garde ta progression. Ce que tu gagnes avec le mod y reste.",
        "Mantiene i tuoi progressi. Ciò che ottieni con la mod resta lì.",
        "Mantém seu progresso. O que você ganhar com o mod fica nele.",
        "進行状況はそのままです。MODで得たものも残ります。",
        "진행 상황이 유지됩니다. 모드로 얻은 것도 남습니다.",
        "保留你的进度。使用模组获得的内容也会留在其中。",
        "يحتفظ بتقدمك. ما تكسبه مع التعديل يبقى فيه.",
    ),
    "Plays on a separate save for this mod.": (
        "Nutzt einen eigenen Spielstand für diesen Mod.",
        "Usa una partida aparte para este mod.",
        "Utilise une sauvegarde à part pour ce mod.",
        "Usa un salvataggio a parte per questa mod.",
        "Usa um save separado para este mod.",
        "このMOD専用のセーブデータで遊びます。",
        "이 모드 전용 저장 데이터로 플레이합니다.",
        "使用此模组专用的存档。",
        "يلعب على حفظ منفصل لهذا التعديل.",
    ),
    "Plays on your normal save.": (
        "Nutzt deinen normalen Spielstand.",
        "Usa tu partida normal.",
        "Utilise ta sauvegarde normale.",
        "Usa il tuo salvataggio normale.",
        "Usa seu save normal.",
        "いつものセーブデータで遊びます。",
        "평소 저장 데이터로 플레이합니다.",
        "使用你的普通存档。",
        "يلعب على حفظك العادي.",
    ),
    "Change save…": (
        "Spielstand ändern…",
        "Cambiar partida…",
        "Changer de sauvegarde…",
        "Cambia salvataggio…",
        "Mudar save…",
        "セーブデータを変更…",
        "저장 데이터 변경…",
        "更换存档…",
        "تغيير الحفظ…",
    ),
    "Restart the game to use this save.": (
        "Starte das Spiel neu, um diesen Spielstand zu nutzen.",
        "Reinicia el juego para usar esta partida.",
        "Redémarre le jeu pour utiliser cette sauvegarde.",
        "Riavvia il gioco per usare questo salvataggio.",
        "Reinicie o jogo para usar este save.",
        "このセーブデータを使うには、ゲームを再起動してください。",
        "이 저장 데이터를 사용하려면 게임을 다시 시작하세요.",
        "重启游戏以使用此存档。",
        "أعد تشغيل اللعبة لاستخدام هذا الحفظ.",
    ),
    "Select a mod's .zip file to install it.": (
        "Wähle die .zip-Datei eines Mods aus, um ihn zu installieren.",
        "Selecciona el archivo .zip de un mod para instalarlo.",
        "Sélectionne le fichier .zip d'un mod pour l'installer.",
        "Seleziona il file .zip di una mod per installarla.",
        "Selecione o arquivo .zip de um mod para instalá-lo.",
        "MODの.zipファイルを選んでインストールします。",
        "모드의 .zip 파일을 선택해 설치하세요.",
        "选择模组的 .zip 文件进行安装。",
        "اختر ملف .zip الخاص بالتعديل لتثبيته.",
    ),
    "This mod contains code.": (
        "Dieser Mod enthält Code.",
        "Este mod contiene código.",
        "Ce mod contient du code.",
        "Questa mod contiene codice.",
        "Este mod contém código.",
        "このMODにはコードが含まれています。",
        "이 모드에는 코드가 들어 있습니다.",
        "此模组包含代码。",
        "يحتوي هذا التعديل على شيفرة.",
    ),
    "Only install it if you trust its maker.": (
        "Installiere ihn nur, wenn du seinem Ersteller vertraust.",
        "Instálalo solo si confías en su creador.",
        "Ne l'installe que si tu fais confiance à son créateur.",
        "Installala solo se ti fidi del suo creatore.",
        "Só instale se confiar no criador.",
        "作者を信頼できる場合のみインストールしてください。",
        "제작자를 신뢰할 때만 설치하세요.",
        "仅在信任其作者时安装。",
        "لا تثبّته إلا إذا كنت تثق بصانعه.",
    ),
    "Install a mod…": (
        "Mod installieren…",
        "Instalar un mod…",
        "Installer un mod…",
        "Installa una mod…",
        "Instalar um mod…",
        "MODをインストール…",
        "모드 설치…",
        "安装模组…",
        "تثبيت تعديل…",
    ),
    "Make a mod": (
        "Mod erstellen",
        "Crear un mod",
        "Créer un mod",
        "Crea una mod",
        "Criar um mod",
        "MODを作る",
        "모드 만들기",
        "制作模组",
        "اصنع تعديلاً",
    ),
    "Restart game": (
        "Spiel neu starten",
        "Reiniciar el juego",
        "Redémarrer le jeu",
        "Riavvia il gioco",
        "Reiniciar o jogo",
        "ゲームを再起動",
        "게임 다시 시작",
        "重启游戏",
        "إعادة تشغيل اللعبة",
    ),
    "Turn off": (
        "Ausschalten",
        "Desactivar",
        "Désactiver",
        "Disattiva",
        "Desativar",
        "オフにする",
        "끄기",
        "关闭",
        "إيقاف",
    ),
    "No mods installed yet.": (
        "Noch keine Mods installiert.",
        "Aún no hay mods instalados.",
        "Aucun mod installé pour l'instant.",
        "Nessuna mod installata.",
        "Nenhum mod instalado ainda.",
        "まだMODはインストールされていません。",
        "아직 설치된 모드가 없습니다.",
        "尚未安装模组。",
        "لم يُثبَّت أي تعديل بعد.",
    ),
    "Restart the game to apply your changes.": (
        "Starte das Spiel neu, um deine Änderungen zu übernehmen.",
        "Reinicia el juego para aplicar los cambios.",
        "Redémarre le jeu pour appliquer tes changements.",
        "Riavvia il gioco per applicare le modifiche.",
        "Reinicie o jogo para aplicar as mudanças.",
        "変更を反映するにはゲームを再起動してください。",
        "변경 사항을 적용하려면 게임을 다시 시작하세요.",
        "重启游戏以应用更改。",
        "أعد تشغيل اللعبة لتطبيق تغييراتك.",
    ),
    "Install": (
        "Installieren",
        "Instalar",
        "Installer",
        "Installa",
        "Instalar",
        "インストール",
        "설치",
        "安装",
        "تثبيت",
    ),
    "Trust and install": (
        "Vertrauen und installieren",
        "Confiar e instalar",
        "Faire confiance et installer",
        "Fidati e installa",
        "Confiar e instalar",
        "信頼してインストール",
        "신뢰하고 설치",
        "信任并安装",
        "ثق وثبّت",
    ),
    "Install mod": (
        "Mod installieren",
        "Instalar mod",
        "Installer le mod",
        "Installa mod",
        "Instalar mod",
        "MODをインストール",
        "모드 설치",
        "安装模组",
        "تثبيت التعديل",
    ),
    "Remove mod": (
        "Mod entfernen",
        "Quitar mod",
        "Retirer le mod",
        "Rimuovi mod",
        "Remover mod",
        "MODを削除",
        "모드 제거",
        "移除模组",
        "إزالة التعديل",
    ),
}
assert all(len(v) == len(LANGS) for v in TERMS.values())
CTX = "Dec 10, Mods window: which save a mod plays on, its help line and buttons"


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
        rows.append({"group": "ui", "en": key, "kind": "exact", "ctx": CTX})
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
