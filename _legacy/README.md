# Legacy tests

The old standalone test scripts, archived on 2026-12-18 when the project moved to pytest (`tests/python/`) and Vitest
(`tests/js/`). The game as it is now is the baseline: these scripts are **not run** and **not maintained**.

- Most are one-off regression checks for single fixes, and many match source text rather than behaviour.
- Their relative paths were written for their old folders, so most no longer run from here.
- A Vitest or pytest test replaces an area: delete the legacy scripts it covers. Delete the rest freely.

| Folder           | Came from                                                                                      |
| ---------------- | ---------------------------------------------------------------------------------------------- |
| `tests/android`  | `android/test_*` and `android/fixtures/`                                                       |
| `tests/game`     | `tools/test_*.py` (campaign rules)                                                             |
| `tests/frontend` | `tools/test_*.mjs`, `tools/test_*.cjs`                                                         |
| `tests/tools`    | `tools/tests/`, `tools/fixtures/`, `tools/UpdateDeltaTest.java`, `tools/build_android_test.py` |

The Cloudflare Worker tests in `multiplayer/cloudflare/*.test.mjs` were not moved: they have their own `npm test`.
