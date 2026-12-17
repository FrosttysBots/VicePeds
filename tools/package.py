"""The two .zip files of a release, in release/:  python -I tools/package.py   (tools/build.ps1 -Package runs it)"""
import hashlib
import json
import os
import zipfile

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
OUT = os.path.join(ROOT, "release")
VERSION = json.load(open(os.path.join(ROOT, "importer", "package.json"), encoding="utf-8"))["version"]
README = """VicePeds {v}: the mod
===================

1. Close the game.
2. Copy everything inside the "mods" folder of this zip into VODKA's mods folder:
       %LOCALAPPDATA%\\VODKA\\mods
   (paste that line in File Explorer's address bar). ViceHook.dll must be there too:
       https://github.com/0x000NULL/vicehook/releases
3. Start the game and press F3.

Characters (.character files) go into mods\\Custom Characters. The VicePeds Importer makes them.

The full guide: https://github.com/FrosttysBots/VicePeds
""".replace("{v}", VERSION)
MOD = {"mods/VicePeds.asi": "build/Release/VicePeds.asi",
       "mods/CustomCharacters.dll": "build/Release/CustomCharacters.dll",
       "mods/vicerpf_mods.dll": "build/modloader/Release/vicerpf_mods.dll",
       "mods/Custom Characters/loader/CustomCharacters.exe": "tools/characters/loader/target/release/CustomCharacters.exe",
       "LICENSE.txt": "LICENSE", "THIRD-PARTY-NOTICES.md": "THIRD-PARTY-NOTICES.md",
       "licenses/rust-crates.txt": "licenses/rust-crates.txt"}

os.makedirs(OUT, exist_ok=True)
made = []


def pack(name, files, extra=()):
    path = os.path.join(OUT, name)
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for text_name, text in extra:
            z.writestr(text_name, text.replace("\n", "\r\n"))
        for inside, src in files:
            z.write(src, inside)
    made.append(path)


pack(f"VicePeds-Mod-{VERSION}.zip", [(k, os.path.join(ROOT, *v.split("/"))) for k, v in MOD.items()], [("READ ME FIRST.txt", README)])
folder = os.path.join(ROOT, "VicePeds Importer")
every = sorted(os.path.join(d, f) for d, _, fs in os.walk(folder) for f in fs)
pack(f"VicePeds-Importer-{VERSION}.zip", [(os.path.relpath(p, ROOT).replace(os.sep, "/"), p) for p in every])

with open(os.path.join(OUT, "SHA256SUMS.txt"), "w", encoding="ascii", newline="\n") as f:
    for p in made:
        h = hashlib.sha256()
        with open(p, "rb") as data:
            while block := data.read(1 << 20):
                h.update(block)
        f.write(f"{h.hexdigest()}  {os.path.basename(p)}\n")
        print(f"{os.path.basename(p)}  {os.path.getsize(p) / 1048576:.1f} MB")
