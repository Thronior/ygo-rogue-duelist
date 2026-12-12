"""Self-test for canonical_py.py (see test_canonical.mjs). Run: tools/style/.venv/Scripts/python tools/style/test_canonical_py.py"""

import ast, sys, textwrap

sys.path.insert(0, str(__import__('pathlib').Path(__file__).parent))
from same_program import normalized_tree
from canonical_py import module_names

cases = [
    (
        'local rename',
        'SAME',
        'def f(a):\n    t = a * 2\n    return t',
        'def f(a):\n    doubled = a * 2\n    return doubled',
    ),
    ('param rename', 'DIFF', 'def f(a):\n    return a', 'def f(value):\n    return value'),
    ('module rename', 'DIFF', 'X = 1\ndef f():\n    return X', 'Y = 1\ndef f():\n    return Y'),
    ('new constant', 'SAME', 'def f(a):\n    return a & 64', 'EXTRA = 64\n\ndef f(a):\n    return a & EXTRA'),
    ('new neg constant', 'SAME', 'def f(a):\n    return a > -1', 'NONE = -1\n\ndef f(a):\n    return a > NONE'),
    (
        'existing constant removed',
        'DIFF',
        'EXTRA = 64\ndef f(a):\n    return a & EXTRA',
        'def f(a):\n    return a & 64',
    ),
    (
        'existing constant renamed',
        'DIFF',
        'EXTRA = 64\ndef f(a):\n    return a & EXTRA',
        'EXTRA_DECK = 64\ndef f(a):\n    return a & EXTRA_DECK',
    ),
    (
        'arithmetic constant',
        'SAME',
        'def f(size):\n    return size > 8 * 1024 * 1024',
        'MAX_BYTES = 8 * 1024 * 1024\n\ndef f(size):\n    return size > MAX_BYTES',
    ),
    (
        'arithmetic constant changes grouping',
        'DIFF',
        'def f(count):\n    return count * 60 * 1000',
        'MINUTE = 60 * 1000\n\ndef f(count):\n    return count * MINUTE',
    ),
    ('constant used before', 'DIFF', 'V = 5 * 2', 'V = N * 2\nN = 5'),
    (
        'closure rename',
        'SAME',
        'def f():\n    n = 1\n    def g():\n        nonlocal n\n        n += 1\n        return n\n    return g',
        'def f():\n    count = 1\n    def bump():\n        nonlocal count\n        count += 1\n        return count\n    return bump',
    ),
    (
        'capture',
        'DIFF',
        'items = []\ndef f(lst):\n    n = len(lst)\n    return [len(items) + n]',
        'items = []\ndef f(lst):\n    items = len(lst)\n    return [len(items) + items]',
    ),
    (
        'comprehension',
        'SAME',
        'def f(xs):\n    return [x * 2 for x in xs if x]',
        'def f(xs):\n    return [value * 2 for value in xs if value]',
    ),
    ('global kept', 'DIFF', 'T = 0\ndef f():\n    global T\n    T = 1', 'U = 0\ndef f():\n    global U\n    U = 1'),
    (
        'except + import',
        'SAME',
        'def f():\n    import json\n    try:\n        return json.loads("1")\n    except ValueError as e:\n        return str(e)',
        'def f():\n    import json as decoder\n    try:\n        return decoder.loads("1")\n    except ValueError as error:\n        return str(error)',
    ),
    ('locals() kept', 'DIFF', 'def f():\n    a = 1\n    return locals()', 'def f():\n    b = 1\n    return locals()'),
    ('real change', 'DIFF', 'def f(a):\n    return a & 64', 'def f(a):\n    return a & 32'),
    ('class attr kept', 'DIFF', 'class A:\n    x = 1', 'class A:\n    y = 1'),
    (
        'method local',
        'SAME',
        'class A:\n    def m(self):\n        r = self.x\n        return r',
        'class A:\n    def m(self):\n        result = self.x\n        return result',
    ),
    (
        'lambda body',
        'SAME',
        'def f(xs):\n    k = 3\n    return sorted(xs, key=lambda x: x * k)',
        'def f(xs):\n    factor = 3\n    return sorted(xs, key=lambda x: x * factor)',
    ),
    (
        'walrus',
        'SAME',
        'def f(xs):\n    if (n := len(xs)) > 2:\n        return n',
        'def f(xs):\n    if (size := len(xs)) > 2:\n        return size',
    ),
    (
        'swap order',
        'DIFF',
        'def f():\n    a = 1\n    b = 2\n    return a - b',
        'def f():\n    b = 1\n    a = 2\n    return a - b',
    ),
]
bad = 0
for name, expected, a, b in cases:
    try:
        old = module_names(ast.parse(a))
        got = 'SAME' if normalized_tree(a, False, old) == normalized_tree(b, False, old) else 'DIFF'
    except Exception as error:
        got = f'ERROR {error!r}'
    bad += got != expected
    print('ok  ' if got == expected else 'FAIL', name.ljust(28), got)
print(f'{bad} wrong' if bad else 'all as expected')
sys.exit(1 if bad else 0)
