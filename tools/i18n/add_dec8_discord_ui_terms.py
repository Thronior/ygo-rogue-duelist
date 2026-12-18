"""New interface strings from the 2026-12-08 Discord UI fixes, in every language:
- The pack summary names the LV group "LV Monsters" instead of "Horus LV" (The D: Mystic Swordsman LV6 and Silent
  Swordsman LV3 were listed as "Horus LV"). After this, rerun tools/i18n/add_nov18_pack_summary_terms.mjs (it
  rebuilds the whole-sentence pack summaries from this term), then tools/build_bundles.py.
Existing translations are never overwritten. Re-running changes nothing."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "LV Monsters": (
        "exact",
        'pack-summary.js archetype name for the LV monsters (pack summary, "Showing only" chip)',
        (
            "LV-Monster",
            "Monstruos LV",
            "Monstres LV",
            "Mostri LV",
            "Monstros LV",
            "LVモンスター",
            "LV 몬스터",
            "LV怪兽",
        ),
    ),
    "Saving your progress to the cloud…": (
        "exact",
        "mobile.js closeGame toast while the cloud save uploads before closing",
        (
            "Dein Fortschritt wird in der Cloud gespeichert…",
            "Guardando tu progreso en la nube…",
            "Enregistrement de votre progression dans le cloud…",
            "Salvataggio dei progressi nel cloud…",
            "Salvando seu progresso na nuvem…",
            "進行状況をクラウドに保存しています…",
            "진행 상황을 클라우드에 저장하는 중…",
            "正在将进度保存到云端…",
        ),
    ),
    "Your progress is saved on this device, but cloud save could not upload it yet. Stay online and press ✕ again before you close this tab.": (
        "exact",
        "mobile.js closeGame toast when the cloud upload failed",
        (
            "Dein Fortschritt ist auf diesem Gerät gespeichert, aber die Cloud-Speicherung konnte ihn noch nicht hochladen. Bleib online und tippe erneut auf ✕, bevor du diesen Tab schließt.",
            "Tu progreso está guardado en este dispositivo, pero el guardado en la nube aún no pudo subirlo. Mantente en línea y pulsa ✕ otra vez antes de cerrar esta pestaña.",
            "Votre progression est enregistrée sur cet appareil, mais la sauvegarde cloud n'a pas encore pu l'envoyer. Restez en ligne et appuyez de nouveau sur ✕ avant de fermer cet onglet.",
            "I tuoi progressi sono salvati su questo dispositivo, ma il salvataggio cloud non è ancora riuscito a caricarli. Resta online e premi di nuovo ✕ prima di chiudere questa scheda.",
            "Seu progresso está salvo neste dispositivo, mas o salvamento na nuvem ainda não conseguiu enviá-lo. Fique online e toque em ✕ de novo antes de fechar esta aba.",
            "進行状況はこの端末に保存されていますが、クラウドセーブにはまだアップロードできていません。オンラインのまま、このタブを閉じる前にもう一度 ✕ を押してください。",
            "진행 상황은 이 기기에 저장되었지만 클라우드 저장에 아직 업로드하지 못했습니다. 온라인 상태를 유지하고 이 탭을 닫기 전에 ✕를 다시 누르세요.",
            "进度已保存在此设备上，但云存档暂时未能上传。请保持在线，并在关闭此标签页前再次点击 ✕。",
        ),
    ),
}


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        count = 0
        for key, (_, _, values) in TERMS.items():
            if key not in table:
                table[key] = values[index]
                count += 1
        if count:
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": TERMS[key][0],
                "ctx": TERMS[key][1] + " (2026-12-08)",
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
