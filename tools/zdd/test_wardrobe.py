"""Checks of wardrobe.shared_kits on small made-up outfit files: python test_wardrobe.py"""
import os
import random
import struct
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wardrobe  # noqa: E402

KITS = ["11111111", "22222222", "33333333", "44444444", "55555555", "66666666", "77777777", "88888888"]
IDS = {int(k, 16) for k in KITS}
rng, used = random.Random(1), set()


def noise(n):
    """N words no other file holds: none small, none a kit id, none twice."""
    out = []
    while len(out) < n:
        w = rng.getrandbits(32)
        if w >= 0x10000 and w not in IDS and w not in used:
            used.add(w)
            out.append(w)
    return out


def save(folder, name, words):
    with open(os.path.join(folder, name), "wb") as f:
        f.write(struct.pack(f"<{len(words)}I", *words))


failed = 0


def check(what, ok):
    global failed
    print(("ok   " if ok else "FAIL ") + what)
    failed += not ok


with tempfile.TemporaryDirectory() as folder:
    marker_a, marker_b, again = noise(3)
    save(folder, wardrobe.OWN_OUTFITS, noise(50) + [int(k, 16) for k in KITS] + noise(50))  # the target's own names them all
    save(folder, "list.zkit", noise(40) + [0x11111111, 0x44E21C90, 0x22222222, 0x44E21C90] + noise(40))
    save(folder, "chance.zkit", noise(40) + [0x33333333] + noise(40))
    save(folder, "small.zkit", noise(40) + [0x44444444, 3] + noise(40))
    save(folder, "marker1.zkit", noise(40) + [marker_a, 0x55555555, marker_b] + noise(40))
    save(folder, "marker2.zkit", noise(40) + [marker_a] + noise(10) + [marker_b] + noise(40))
    save(folder, "repeat.zkit", noise(40) + [again, 0x66666666] + noise(30) + [again] + noise(40))
    save(folder, "twice.zkit", noise(40) + [0x77777777] + noise(30) + [0x77777777] + noise(40))
    chance = set()
    shared = wardrobe.shared_kits(folder, KITS, chance=chance)
    check("two kit ids side by side in a list are real mentions", {"11111111", "22222222"} <= shared)
    check("an id once amid words no other file holds is chance", "33333333" not in shared and chance == {"33333333"})
    check("an id next to a small number is a real mention", "44444444" in shared)
    check("an id next to words another file holds too is a real mention", "55555555" in shared)
    check("an id next to a word its own file holds again is a real mention", "66666666" in shared)
    check("an id a file holds twice is a real mention", "77777777" in shared)
    check("an id only the target's own file holds is not shared", "88888888" not in shared)
    check("every id is shared or chance or the target's own only", shared | chance | {"88888888"} == set(KITS))
    os.remove(os.path.join(folder, wardrobe.OWN_OUTFITS))
    try:
        wardrobe.shared_kits(folder, KITS)
        check("a folder without the target's own file is refused", False)
    except ValueError:
        check("a folder without the target's own file is refused", True)

print("all good" if not failed else f"{failed} failed")
sys.exit(1 if failed else 0)
