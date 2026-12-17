"""Does the game draw a part that is bigger than its original file? One mod, two cases, told apart in game by
what Jason wears and by the blocks on top of the head box:

    trousers   3 blocks   8,112 vertices, 13,824 triangles: a light character
    shorts     1 block   11,664 vertices, 20,808 triangles: close to the largest file the game has

Both need more 4 KiB pages than their original files, and both stay inside the largest values found in the
game's own character parts (LIMITS). The first version of this test did not: its trousers had a 5 MB file and
drew as giant shards (NOTES.md).

    python -I size_test.py --game "C:\\Games\\GTA6\\GTA6 Xbox" --mod <empty folder>

Each case has its own carrier, a part only Jason uses; the wardrobe items of that kind are pointed at it.
"""
import argparse
import os
import re
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build  # noqa: E402
import wardrobe  # noqa: E402
import writer  # noqa: E402

P = "player_story000_01_"
OWN = r"^(?:player_story000_01_)?"
# label, blocks, grid, carrier kit, its pieces, the items it takes, whose look they take, must outgrow the originals
CASES = [
    ("trousers", 3, 12, wardrobe.CARRIER, ["pantsjeans_mr1_002_regular_mw_long_full",
     "pantsjeans_mr1_002_regular_mw_long_holsterright_alt_00"], OWN + r"pants[a-z]*_mr1_", wardrobe.LOOK_OF, True),
    ("shorts", 1, 17, "BAAA3CE2", ["shortsswim_mr1_000_regular_lw_high_full"], OWN + r"shorts[a-z]*_mr1_", None, True),
]

# the largest of the game's own: 24,423 character models listed, the 900 largest decoded (2026-12-15)
LIMITS = {"vertices": 32766, "triangles": 65025, "meshlets": 509, "vertex bytes": 2123564, "file bytes": 2883584}
LO_FILE_BYTES = 418992  # the largest far-distance (+lo) file of 7,621
LO_GRID = 8             # their mesh: the same shapes, cut more coarsely


def measure(virtual, physical):
    """The largest of each in a written part."""
    r = writer.Res(virtual + physical, len(virtual))
    out = {"file bytes": len(physical)}
    for dr, ms in r.drawables():
        for lo in (0x50, 0x58, 0x60, 0x68):
            q = r.v(dr + lo)
            for m in (r.models(q) if q is not None else None) or []:
                g = writer.Geometry(r, r.v(r.v(m + 8)))
                for k, x in (("vertices", g.nverts), ("triangles", g.ntris), ("meshlets", g.nmeshlets), ("vertex bytes", g.vlen)):
                    out[k] = max(out.get(k, 0), x)
    return out


def shapes(rest, blocks, grid):
    ch = writer.Character()

    def at(bone, lift=0.0):
        p = writer.to_game(writer.mat_point(rest[bone], (0.0, 0.0, 0.0)))
        return (p[0], p[1], p[2] + lift)
    build.box(ch, "SKEL_Head", at("SKEL_Head", 0.08), (0.38, 0.38, 0.38), grid)
    x, y, z = at("SKEL_Head", 0.34)
    for k in range(blocks):
        build.box(ch, "SKEL_Head", (x + 0.14 * (k - (blocks - 1) / 2), y, z), (0.10, 0.14, 0.16), grid)
    for side in ("L", "R"):
        build.box(ch, f"SKEL_{side}_UpperArm", at(f"SKEL_{side}_UpperArm", 0.06), (0.2, 0.2, 0.12), grid)
        build.box(ch, f"SKEL_{side}_Hand", at(f"SKEL_{side}_Hand"), (0.13, 0.13, 0.13), grid)
    return ch


def pages(n):
    return -(-n // 4096)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--game", required=True)
    ap.add_argument("--mod", required=True)
    ap.add_argument("--vicerpf", default=os.path.join(build.ROOT, "external", "vicerpf", "target", "release", "vicerpf.exe"))
    ap.add_argument("--kits", default=os.path.join(build.ROOT, "tools", "data", "kits.json"))
    ap.add_argument("--kits-xml", default=os.path.join(build.ROOT, "work", "meta", *build.KITS_ENTRY.split("/")) + ".xml",
                    help="the game's own kit file as `vicerpf convert` writes it")
    a = ap.parse_args()
    if os.path.exists(a.mod) and os.listdir(a.mod):
        ap.error("use an empty mod folder")
    v = build.Vicerpf(a.vicerpf, a.game)
    rest = writer.game_rest(os.path.join(build.ROOT, "importer", "data", "skeleton_male.json"))
    entries = {(e["name"], e["type"]): e for e in v.entries() if e.get("name")}
    out_dir = os.path.join(a.mod, *build.ARCHIVE.split("/"))
    os.makedirs(out_dir)
    text = open(a.kits_xml, encoding="utf-8").read()
    taken = set()
    for label, blocks, grid, kit, stems, pick, look, outgrow in CASES:
        ch, far = shapes(rest, blocks, grid), shapes(rest, blocks, LO_GRID)
        print(f"{label}: {blocks} block(s), {len(ch.positions):,} vertices, {len(ch.triangles):,} triangles")
        for stem in stems:
            for suffix in ("+hi", "", "+lo"):
                name = P + stem + suffix
                virt = entries[(name, "zdd")]["virtual"]
                template = v.cat(f"{name}.zdd")
                virtual, physical = writer.write_part(template, virt, far if suffix == "+lo" else ch, log=lambda s: None)
                old, new = pages(len(template) - virt), pages(len(physical))
                if outgrow != (new > old) or pages(len(virtual)) > pages(virt):
                    raise SystemExit(f"{name}: {old} pages before, {new} now; not what this case needs")
                got = measure(virtual, physical)
                limits = dict(LIMITS, **({"file bytes": LO_FILE_BYTES} if suffix == "+lo" else {}))
                over = [k for k, x in got.items() if x > limits[k]]
                if over:
                    raise SystemExit(f"{name}: more than any of the game's own: " + ", ".join(f"{k} {got[k]:,}" for k in over))
                print(f"  {stem}{suffix}: physical pages {old} -> {new}; " + ", ".join(f"{x:,} {k}" for k, x in got.items()))
                with open(os.path.join(out_dir, f"{name}.zdd"), "wb") as f:
                    f.write(writer.sized(virtual, physical))
        text, changed = wardrobe.redirect(text, a.kits, kit, re.compile(pick), look)
        ids = {k for k, _ in changed}
        if ids & taken:
            raise SystemExit(f"{label}: {len(ids & taken)} items already taken by another case")
        taken |= ids
        print(f"  {len(changed)} wardrobe items draw it")
    out = os.path.join(a.mod, *build.KITS_ENTRY.split("/")) + ".xml"
    os.makedirs(os.path.dirname(out), exist_ok=True)
    open(out, "w", encoding="utf-8", newline="\n").write(text)
    print(f"done: {a.mod} ({len(taken)} items)")


if __name__ == "__main__":
    main()
