"""Windows-user encrypted admin credential. Never bundled with the game.

The rooms Worker's backup admin token, encrypted with Windows DPAPI for the current Windows user, so the key file is
useless on another account or PC. tools/backup_admin.py reads it with load_key(); the environment variable
YGO_BACKUP_ADMIN_TOKEN takes precedence (and is the only way off Windows).
"""

import base64, ctypes, os
from ctypes import wintypes


# DATA_BLOB of the Windows CryptProtectData API.
class Blob(ctypes.Structure):
    _fields_ = [('size', wintypes.DWORD), ('data', ctypes.POINTER(ctypes.c_ubyte))]


def crypt(data, decrypt=False):
    """DPAPI-encrypts (or decrypts) bytes for the current Windows user; flag 1 = CRYPTPROTECT_UI_FORBIDDEN (no prompt)."""
    if os.name != 'nt':
        raise RuntimeError('Use YGO_BACKUP_ADMIN_TOKEN on non-Windows systems')
    buf = ctypes.create_string_buffer(data)
    source = Blob(len(data), ctypes.cast(buf, ctypes.POINTER(ctypes.c_ubyte)))
    target = Blob()
    api = ctypes.windll.crypt32.CryptUnprotectData if decrypt else ctypes.windll.crypt32.CryptProtectData
    if not api(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(target)):
        raise ctypes.WinError()
    try:
        return ctypes.string_at(target.data, target.size)
    finally:
        ctypes.windll.kernel32.LocalFree(target.data)


def save_key(path, key):
    """Writes the token, encrypted and base64-encoded, to path."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(base64.b64encode(crypt(key.encode())))


def load_key(path):
    """The token: YGO_BACKUP_ADMIN_TOKEN if set, else decrypted from the key file."""
    return os.environ.get('YGO_BACKUP_ADMIN_TOKEN') or crypt(base64.b64decode(path.read_bytes()), True).decode()
