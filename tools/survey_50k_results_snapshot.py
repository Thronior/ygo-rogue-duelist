"""Freeze the 50K player survey's results into the client for the results reveal (user, 2026-12-12: "work on a higher
or lower minigame based on the results of this survey for the next update as a part of the reveal of who won what").
android/web/src/survey/survey-50k-results.js reads the file this writes; nothing is fetched from a server in the game.

Usage:
  python -B tools/survey_50k_results_snapshot.py                 download every answer from the stats Worker
  python -B tools/survey_50k_results_snapshot.py answers.csv     build from a CSV (tools/export_survey.mjs --50k)

Writes android/web/public/survey-50k-results.json: per question the English answer names and how many players picked each,
the number of players, the places (ISO codes), and how many answers asked for each of the most popular wish themes
(tools/survey_report.py WISH_THEMES, the same rules as the results site's "Most asked-for things" chart). Free-text
wishes are never copied, nor response IDs, times or anything else about one player. Places with fewer than MIN_PLACE
players are listed by code only, without a count. Also copies tools/survey-map.json (the world map) next to it.
Rerun it right after the stats Worker closes the survey (SURVEY_50K_CLOSED) so the snapshot holds every answer.
"""

import csv
import io
import json
import shutil
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

sys.argv.insert(
    1, "--50k"
)  # survey_report.py picks the 50K survey (its own Worker route) from its arguments
sys.path.insert(0, str(Path(__file__).resolve().parent))
import survey_report  # noqa: E402  (download, token handling, questions and wish themes)
from safe_write import (
    write_text,
)  # noqa: E402  (a plain write fails while a scanner maps the file, Errno 22)

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "android/web"
OUT = WEB / "public" / "survey-50k-results.json"
MAP_SOURCE, MAP_OUT = ROOT / "tools/survey-map.json", WEB / "public" / "survey-map.json"
QUESTIONS = [key for key, _ in survey_report.QUESTIONS]
# Places with fewer players are listed without a count (the map tints them as "1 player"; the minigame leaves them
# out: user, 2026-12-12: "ignore countries with only 1 player").
MIN_PLACE = 2
# How many wish themes the results open with (user: "the 6 most popular things players asked for").
TOP_THEMES = 6
# Answers shown under another name in the game today. The survey's online modes list had "Draft Duels" and
# "Draft Duels (2v2)"; the results name the first one "Draft Duels (1v1)" (user: "split Draft Duels into 1v1 and 2v2").
RENAMED = {("fav_online_mode", "Draft Duels"): "Draft Duels (1v1)"}
# Relics renamed while the survey ran (Dec 10, Deds' art): their votes count for today's name.
RELIC_RENAMED = {
    "Amber Fossil": "Scales and Claws",
    "Underdog's Banner": "Underdog's Emblem",
}
RELIC_QUESTIONS = {"fav_relic", "fav_shadow_relic", "fav_fused_relic"}
# Left out of every question, the minigame and the results, votes included (user, 2026-12-12: "remove soul hunter
# entirely from the questions and results"; not placed in the game yet).
LEFT_OUT = {"Soul Hunter"}


def known_names():
    """Every English name the game can show a picture for (characters, relics), to flag answers it no longer knows."""
    content = json.loads((WEB / "public" / "content.json").read_text(encoding="utf8"))
    names = {c["name"] for c in content.get("characters", []) if c and c.get("name")}
    names |= {row[0] for row in content.get("artifacts", {}).values()}
    return names


def snapshot(text, known=None):
    rows = list(csv.DictReader(io.StringIO(text.lstrip("﻿"))))
    questions, dropped = {}, []
    for key in QUESTIONS:
        counts = Counter(
            RENAMED.get(
                (key, r[key]),
                RELIC_RENAMED.get(r[key], r[key]) if key in RELIC_QUESTIONS else r[key],
            )
            for r in rows
            if (r.get(key) or "").strip() and r[key] not in LEFT_OUT
        )
        answered = sum(counts.values())
        # A relic the game no longer has (or a mod's) has no picture or translation: its votes still count in
        # `answered`, but it is not one of the answers shown.
        if known is not None and key in RELIC_QUESTIONS:
            for name in [n for n in counts if n not in known]:
                dropped.append((key, name, counts.pop(name)))
        questions[key] = {
            "answered": answered,
            "counts": sorted(counts.items(), key=lambda x: (-x[1], x[0])),
        }
    places = Counter(
        r["country_code"] for r in rows if (r.get("country_code") or "").strip()
    )
    shown = sorted(
        ((code, n) for code, n in places.items() if n >= MIN_PLACE),
        key=lambda x: (-x[1], x[0]),
    )
    wishes = [r["wish"] for r in rows if (r.get("wish") or "").strip()]
    themes = Counter(
        i for text in wishes for i in survey_report.wish_themes(text.lstrip("'"))
    )
    top = sorted(themes.items(), key=lambda x: (-x[1], x[0]))[:TOP_THEMES]
    return {
        "survey": "50k-2026",
        "players": len(rows),
        "closed": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "questions": questions,
        "places": {
            "answered": sum(places.values()),
            "count": len(places),
            "top": shown,
            "few": sorted(code for code, n in places.items() if n < MIN_PLACE),
        },
        # Only counts: the label is the theme's name on the results site (translated in the game).
        "wishes": {
            "answered": len(wishes),
            "themes": [[survey_report.WISH_THEMES[i]["label"], n] for i, n in top],
        },
    }, dropped


def main():
    args = [a for a in sys.argv[1:] if a != "--50k"]
    text = (
        Path(args[0]).read_text(encoding="utf-8-sig")
        if args
        else survey_report.download()
    )
    known = known_names()
    data, dropped = snapshot(text, known)
    write_text(
        OUT,
        json.dumps(data, ensure_ascii=False, separators=(",", ":")),
        encoding="utf8",
    )
    shutil.copyfile(MAP_SOURCE, MAP_OUT)
    print(
        f"Wrote {OUT.relative_to(ROOT)} ({data['players']} players, {OUT.stat().st_size // 1024} KB) and {MAP_OUT.relative_to(ROOT)}"
    )
    for key, name, n in dropped:
        print(
            f"  left out of {key}: {name} ({n}), not in content.json (no picture or translation)"
        )
    for key in QUESTIONS:
        q = data["questions"][key]
        print(
            f"  {key}: {q['answered']} answers, {len(q['counts'])} picked, top: "
            + ", ".join(f"{n} {c}" for n, c in q["counts"][:3])
        )
        unknown = [
            n for n, _ in q["counts"] if n not in known and key != "fav_online_mode"
        ]
        if unknown:
            print(
                f"    not in content.json (no picture or translation): {', '.join(unknown)}"
            )
    p = data["places"]
    print(
        f"  places: {p['answered']} answers, {len(p['top'])} with {MIN_PLACE}+ players, {len(p['few'])} with fewer"
    )
    # The places question draws each place's own outline (tools/survey_quiz_shapes.py, run after this).
    shapes_file = WEB / "public" / "survey-50k-shapes.json"
    own = (
        json.loads(shapes_file.read_text(encoding="utf8"))["shapes"]
        if shapes_file.exists()
        else {}
    )
    if [code for code, _ in p["top"] if code not in own]:
        print(
            "  places without an outline: run tools/survey_quiz_shapes.py <ne_10m_admin_0_countries.geojson>"
        )
    print(
        f"  wish themes ({data['wishes']['answered']} wishes): "
        + "; ".join(f"{label} {n}" for label, n in data["wishes"]["themes"])
    )


if __name__ == "__main__":
    main()
