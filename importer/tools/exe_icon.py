"""Give an .exe an icon and a name of its own: python exe_icon.py <program.exe> <icon.ico> <name> <version>"""
import ctypes
import struct
import sys
from ctypes import wintypes as w

k = ctypes.WinDLL("kernel32", use_last_error=True)
ENUM_N = ctypes.WINFUNCTYPE(w.BOOL, w.HMODULE, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p)
ENUM_L = ctypes.WINFUNCTYPE(w.BOOL, w.HMODULE, ctypes.c_void_p, ctypes.c_void_p, w.WORD, ctypes.c_void_p)
k.LoadLibraryExW.restype, k.LoadLibraryExW.argtypes = w.HMODULE, (w.LPCWSTR, w.HANDLE, w.DWORD)
k.FreeLibrary.argtypes = (w.HMODULE,)
k.EnumResourceNamesW.argtypes = (w.HMODULE, ctypes.c_void_p, ENUM_N, ctypes.c_void_p)
k.EnumResourceLanguagesW.argtypes = (w.HMODULE, ctypes.c_void_p, ctypes.c_void_p, ENUM_L, ctypes.c_void_p)
k.BeginUpdateResourceW.restype, k.BeginUpdateResourceW.argtypes = w.HANDLE, (w.LPCWSTR, w.BOOL)
k.UpdateResourceW.argtypes = (w.HANDLE, ctypes.c_void_p, ctypes.c_void_p, w.WORD, ctypes.c_void_p, w.DWORD)
k.EndUpdateResourceW.argtypes = (w.HANDLE, w.BOOL)
ICON, GROUP, VERSION = 3, 14, 16


def need(ok):
    if not ok:
        raise ctypes.WinError(ctypes.get_last_error())
    return ok


def listed(exe, kind):
    """Every (name, language) of a kind of resource. A name is a number or text."""
    out, m = [], need(k.LoadLibraryExW(exe, None, 2))  # as data only

    def lang(_m, _t, name, language, _p):
        out.append((name if name < 65536 else ctypes.wstring_at(name), language))
        return True

    def each(_m, t, name, _p):
        return k.EnumResourceLanguagesW(m, t, name, keep, None)
    keep = ENUM_L(lang)
    k.EnumResourceNamesW(m, kind, ENUM_N(each), None)
    k.FreeLibrary(m)
    return out


def block(key, value=b"", text=False, children=b""):
    """One node of a version resource."""
    pad = lambda b: b + bytes(-len(b) % 4)  # noqa: E731
    body = pad(b"\0" * 6 + key.encode("utf-16le") + b"\0\0")[6:]
    out = body + (pad(value) if children else value) + children
    return struct.pack("<HHH", len(out) + 6, len(value) // 2 if text else len(value), int(text)) + out


def strings(pairs):
    out = b""
    for key, value in pairs:
        out += block(key, (value + "\0").encode("utf-16le"), True)
        out += bytes(-len(out) % 4)
    return out


def version_resource(name, version, exe_name):
    n = [int(x) for x in (version.split("-")[0] + ".0.0.0").split(".")[:4]]
    v = (n[0] << 16 | n[1], n[2] << 16 | n[3])
    fixed = struct.pack("<13I", 0xFEEF04BD, 0x10000, *v, *v, 0x3F, 0, 0x40004, 1, 0, 0, 0)
    table = block("040904b0", children=strings([("FileDescription", name), ("ProductName", name), ("FileVersion", version), ("ProductVersion", version),
                                                ("InternalName", name), ("OriginalFilename", exe_name)]))
    info = block("StringFileInfo", children=table)
    info += bytes(-len(info) % 4) + block("VarFileInfo", children=block("Translation", struct.pack("<HH", 0x409, 1200)))
    return block("VS_VERSION_INFO", fixed, children=info)


def main():
    exe, ico, name, version = sys.argv[1:]
    with open(ico, "rb") as f:
        raw = f.read()
    _, kind, count = struct.unpack_from("<HHH", raw)
    if kind != 1 or not count:
        raise SystemExit("That isn't an icon file.")
    icons, groups, versions = (listed(exe, t) for t in (ICON, GROUP, VERSION))
    h = need(k.BeginUpdateResourceW(exe, False))

    def put(t, n, language, data):
        need(k.UpdateResourceW(h, t, n if isinstance(n, int) else ctypes.cast(ctypes.c_wchar_p(n), ctypes.c_void_p), language, data, len(data) if data else 0))
    for t, have in ((ICON, icons), (GROUP, groups), (VERSION, versions)):
        for n, language in have:
            put(t, n, language, None)
    group = struct.pack("<HHH", 0, 1, count)
    for i in range(count):
        *head, size, offset = struct.unpack_from("<BBBBHHII", raw, 6 + 16 * i)
        put(ICON, i + 1, 1033, raw[offset:offset + size])
        group += struct.pack("<BBBBHHIH", *head, size, i + 1)
    for n in dict.fromkeys(n for n, _ in groups) or [1]:
        put(GROUP, n, 1033, group)
    put(VERSION, 1, 1033, version_resource(name, version, exe.replace("\\", "/").rsplit("/", 1)[-1]))
    need(k.EndUpdateResourceW(h, False))


main()
