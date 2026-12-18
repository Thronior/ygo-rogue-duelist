// Format-blind checks on source code, for tests that look for a line of the game's Python (formatted with Ruff,
// pyproject.toml): code compared with no whitespace or semicolons, one kind of quote and no trailing comma before a closing bracket.
// Mirrors tools/source_text.py.
export const squash = (code) =>
  String(code)
    .replace(/[\s;]+/g, "")
    .replaceAll('"', "'")
    .replace(/,([)\]}])/g, "$1");
// Whether source holds every snippet, however either is formatted.
export const has = (source, ...snippets) => {
  const flat = squash(source);
  return snippets.every((s) => flat.includes(squash(s)));
};
