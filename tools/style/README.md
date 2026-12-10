# Style tools (developer only)

Formatting and checking tools for the clean-up described in `docs/STYLE_GUIDE.md`. The game never imports these and
the build does not use them.

Setup, once per checkout (from this folder):

```powershell
npm ci
py -3 -m venv .venv
.venv\Scripts\python -m pip install ruff
```

Format files, then prove the program did not change (compares with the last commit):

```powershell
npx --prefix tools/style prettier --config tools/style/.prettierrc.json --write <files>
tools/style/.venv/Scripts/ruff format --config tools/style/ruff.toml <files.py>
node tools/style/same_program.mjs <files>
```

`same_program.mjs` minifies the old and new JS/CSS with esbuild and requires identical output; Python files are
compared by syntax tree (`same_program.py`). `--base <ref>` compares with another commit.
