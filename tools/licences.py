"""licenses/rust-crates.txt: the licence of every Rust crate in the programs of a release.  python -I tools/licences.py"""
import json
import os
import subprocess

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
crates, texts = {}, {}
for m in ("external/vicerpf", "external/vicerpf-carve", "tools/characters/loader"):
    p = subprocess.run(["cargo", "metadata", "--locked", "--format-version", "1", "--filter-platform", "x86_64-pc-windows-msvc",
                        "--manifest-path", os.path.join(ROOT, m, "Cargo.toml")], capture_output=True, encoding="utf-8")
    if p.returncode:
        raise SystemExit(p.stderr)
    for c in json.loads(p.stdout)["packages"]:
        if c["source"]:
            crates[c["name"], c["version"]] = c
for (name, version), c in sorted(crates.items()):
    folder, found = os.path.dirname(c["manifest_path"]), False
    for f in sorted(os.listdir(folder)):
        if f.upper().startswith(("LICENSE", "LICENCE", "COPYING", "UNLICENSE", "NOTICE")) and os.path.isfile(os.path.join(folder, f)):
            with open(os.path.join(folder, f), encoding="utf-8", errors="replace") as t:
                texts.setdefault(t.read().strip(), []).append(f"{name} {version}")
                found = True
    if not found:
        print("no licence file in", name, version, c["license"])
out = ["The Rust crates in vicerpf.exe and CustomCharacters.exe, and their licences.", ""]
out += [f"{n} {v}  ({c['license']})  {c['repository'] or ''}".rstrip() for (n, v), c in sorted(crates.items())]
for text, who in texts.items():
    out += ["", "=" * 100, ", ".join(dict.fromkeys(who)), "=" * 100, "", text]
os.makedirs(os.path.join(ROOT, "licenses"), exist_ok=True)
with open(os.path.join(ROOT, "licenses", "rust-crates.txt"), "w", encoding="utf-8", newline="\n") as f:
    f.write("\n".join(out) + "\n")
print(len(crates), "crates,", len(texts), "texts")
