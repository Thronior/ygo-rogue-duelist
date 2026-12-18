"""Dec 12 (mod links): the Mods window installs a mod from a GitHub link instead of a .zip file, and the Mod catalogue
is gone (user, Dec 12: "remove the mod catalogue and just allow for importing mods with a github link instead of a zip
file"). The link row, its button and field label, and the messages of android/web/src/mods/mod-link.js and mod-manager.js, in
every language.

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

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar")
CTX = "mod-link.js"
# English: (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar)
TERMS = {
    "Or paste a mod's GitHub link: its repository (the .zip of its latest release) or a .zip on GitHub.": (
        "Oder füge den GitHub-Link eines Mods ein: sein Repository (die .zip seines neuesten Releases) oder eine .zip auf GitHub.",
        "O pega el enlace de GitHub de un mod: su repositorio (el .zip de su última versión) o un .zip en GitHub.",
        "Ou colle le lien GitHub d'un mod : son dépôt (le .zip de sa dernière version) ou un .zip sur GitHub.",
        "Oppure incolla il link GitHub di una mod: il suo repository (lo .zip della sua ultima release) o uno .zip su GitHub.",
        "Ou cole o link do GitHub de um mod: o repositório dele (o .zip da versão mais recente) ou um .zip no GitHub.",
        "またはMODのGitHubリンクを貼り付けます：リポジトリ（最新リリースの.zip）またはGitHub上の.zip。",
        "또는 모드의 GitHub 링크를 붙여 넣으세요: 저장소(최신 릴리스의 .zip) 또는 GitHub에 있는 .zip.",
        "或粘贴模组的 GitHub 链接：它的仓库（最新发布版的 .zip）或 GitHub 上的 .zip 文件。",
        "或貼上模組的 GitHub 連結：它的儲存庫（最新發行版的 .zip）或 GitHub 上的 .zip 檔案。",
        "أو الصق رابط GitHub الخاص بالتعديل: مستودعه (ملف .zip لأحدث إصدار) أو ملف .zip على GitHub.",
    ),
    "Install from link": (
        "Über Link installieren",
        "Instalar desde enlace",
        "Installer depuis le lien",
        "Installa dal link",
        "Instalar pelo link",
        "リンクからインストール",
        "링크로 설치",
        "从链接安装",
        "從連結安裝",
        "تثبيت من الرابط",
    ),
    "Mod's GitHub link": (
        "GitHub-Link des Mods",
        "Enlace de GitHub del mod",
        "Lien GitHub du mod",
        "Link GitHub della mod",
        "Link do GitHub do mod",
        "MODのGitHubリンク",
        "모드의 GitHub 링크",
        "模组的 GitHub 链接",
        "模組的 GitHub 連結",
        "رابط GitHub الخاص بالتعديل",
    ),
    "Paste a mod's GitHub link first.": (
        "Füge zuerst den GitHub-Link eines Mods ein.",
        "Primero pega el enlace de GitHub de un mod.",
        "Colle d'abord le lien GitHub d'un mod.",
        "Prima incolla il link GitHub di una mod.",
        "Primeiro cole o link do GitHub de um mod.",
        "先にMODのGitHubリンクを貼り付けてください。",
        "먼저 모드의 GitHub 링크를 붙여 넣으세요.",
        "请先粘贴模组的 GitHub 链接。",
        "請先貼上模組的 GitHub 連結。",
        "الصق رابط GitHub الخاص بالتعديل أولاً.",
    ),
    "Downloading the mod…": (
        "Mod wird heruntergeladen…",
        "Descargando el mod…",
        "Téléchargement du mod…",
        "Download della mod…",
        "Baixando o mod…",
        "MODをダウンロード中…",
        "모드 다운로드 중…",
        "正在下载模组…",
        "正在下載模組…",
        "جارٍ تنزيل التعديل…",
    ),
    "The game can only download mods from GitHub (other sites block it). Put the mod's .zip on GitHub: a release of a repository, or the .zip in it.": (
        "Das Spiel kann Mods nur von GitHub herunterladen (andere Seiten blockieren das). Lade die .zip des Mods auf GitHub hoch: als Release eines Repositorys oder als .zip darin.",
        "El juego solo puede descargar mods desde GitHub (otros sitios lo bloquean). Sube el .zip del mod a GitHub: como versión de un repositorio o como .zip dentro de él.",
        "Le jeu ne peut télécharger des mods que depuis GitHub (les autres sites le bloquent). Mets le .zip du mod sur GitHub : dans une version d'un dépôt, ou le .zip dans le dépôt.",
        "Il gioco può scaricare mod solo da GitHub (gli altri siti lo bloccano). Metti lo .zip della mod su GitHub: in una release di un repository o come .zip al suo interno.",
        "O jogo só consegue baixar mods do GitHub (outros sites bloqueiam). Coloque o .zip do mod no GitHub: numa versão de um repositório ou como .zip dentro dele.",
        "ゲームはGitHubからしかMODをダウンロードできません（他のサイトはブロックします）。MODの.zipをGitHubに置いてください：リポジトリのリリース、またはリポジトリ内の.zipとして。",
        "게임은 GitHub에서만 모드를 내려받을 수 있습니다(다른 사이트는 이를 막습니다). 모드의 .zip을 GitHub에 올리세요: 저장소의 릴리스 또는 저장소 안의 .zip으로.",
        "游戏只能从 GitHub 下载模组（其他网站会阻止下载）。请把模组的 .zip 放到 GitHub：作为仓库的发布版，或放在仓库中。",
        "遊戲只能從 GitHub 下載模組（其他網站會阻擋下載）。請把模組的 .zip 放到 GitHub：作為儲存庫的發行版，或放在儲存庫中。",
        "لا يمكن للعبة تنزيل التعديلات إلا من GitHub (المواقع الأخرى تمنع ذلك). ضع ملف .zip الخاص بالتعديل على GitHub: كإصدار لمستودع، أو كملف .zip داخله.",
    ),
    "A GitHub link must be the mod's repository (https://github.com/<owner>/<repo>, with the .zip attached to its latest release) or a .zip file on GitHub.": (
        "Ein GitHub-Link muss das Repository des Mods sein (https://github.com/<owner>/<repo>, mit der .zip an seinem neuesten Release) oder eine .zip-Datei auf GitHub.",
        "Un enlace de GitHub debe ser el repositorio del mod (https://github.com/<owner>/<repo>, con el .zip adjunto a su última versión) o un archivo .zip en GitHub.",
        "Un lien GitHub doit être le dépôt du mod (https://github.com/<owner>/<repo>, avec le .zip joint à sa dernière version) ou un fichier .zip sur GitHub.",
        "Un link GitHub deve essere il repository della mod (https://github.com/<owner>/<repo>, con lo .zip allegato alla sua ultima release) o un file .zip su GitHub.",
        "Um link do GitHub deve ser o repositório do mod (https://github.com/<owner>/<repo>, com o .zip anexado à versão mais recente) ou um arquivo .zip no GitHub.",
        "GitHubリンクは、MODのリポジトリ（https://github.com/<owner>/<repo>、最新リリースに.zipを添付）か、GitHub上の.zipファイルである必要があります。",
        "GitHub 링크는 모드의 저장소(https://github.com/<owner>/<repo>, 최신 릴리스에 .zip 첨부) 또는 GitHub에 있는 .zip 파일이어야 합니다.",
        "GitHub 链接必须是模组的仓库（https://github.com/<owner>/<repo>，最新发布版附有 .zip）或 GitHub 上的 .zip 文件。",
        "GitHub 連結必須是模組的儲存庫（https://github.com/<owner>/<repo>，最新發行版附有 .zip）或 GitHub 上的 .zip 檔案。",
        "يجب أن يكون رابط GitHub مستودع التعديل (https://github.com/<owner>/<repo>، مع ملف .zip مرفق بأحدث إصدار) أو ملف .zip على GitHub.",
    ),
}


def add_ui(lang, text):
    """A data/i18n/ui/<lang>.json text with the missing terms added (unchanged if none are missing)."""
    table = json.loads(text)
    index = LANGS.index(lang)
    fresh = {key: values[index] for key, values in TERMS.items() if key not in table}
    if not fresh:
        return text
    table.update(fresh)
    return json.dumps(table, ensure_ascii=False, indent=1) + "\n"


def add_catalog(text):
    """A data/i18n/catalog.json text with the missing rows added (unchanged if none are missing)."""
    rows = json.loads(text)
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    if not fresh:
        return text
    for key in fresh:
        rows.append({"group": "ui", "en": key, "kind": "exact", "ctx": CTX})
    return json.dumps(rows, ensure_ascii=False, indent=1) + "\n"


def main():
    for lang in LANGS:
        path = ROOT / f"data/i18n/ui/{lang}.json"
        old = path.read_text(encoding="utf8")
        new = add_ui(lang, old)
        if new != old:
            write_text(path, new, encoding="utf8", newline="\n")
    path = ROOT / "data/i18n/catalog.json"
    old = path.read_text(encoding="utf8")
    new = add_catalog(old)
    if new != old:
        write_text(path, new, encoding="utf8", newline="\n")
    print("done")


if __name__ == "__main__":
    main()
