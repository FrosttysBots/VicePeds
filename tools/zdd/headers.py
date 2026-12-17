"""Check, across many model entries, that every offset word of a vertex-data header is a stream's start plus a
whole number of vertices times 1, 2, 4 or 8 bytes, so the writer can recompute the header for any vertex count."""
import json, os, struct, sys
sys.path.insert(0, os.path.dirname(__file__))
from zdd import Res, Geometry

listing, folder = sys.argv[1], sys.argv[2]
virts = {}
for line in open(listing, encoding="utf-8"):
    e = json.loads(line)
    virts[e["hash"] + "." + e["type"]] = e["virtual"]
seen = fits = misses = geos = 0
codes = {}
words_const = {}
for root, _, files in os.walk(folder):
    for f in files:
        if not f.endswith(".zdd") or f not in virts:
            continue
        r = Res(open(os.path.join(root, f), "rb").read(), virts[f])
        for dr, ms in r.drawables():
            for m in ms:
                ga, gn = r.v(m + 8), r.u16(m + 0x36)
                for gi in range(gn):
                    gm = Geometry(r, r.v(ga + 8 * gi))
                    geos += 1
                    n = gm.nverts
                    starts = sorted(off for s, off, size, fmt in gm.slots)
                    end = gm.vlen
                    for w in range(24):
                        word = r.u32(gm.vd + 4 * w)
                        if w in (0, 23):
                            words_const.setdefault(w, set()).add(hex(word))
                            continue
                        if word == 0:
                            continue
                        seen += 1
                        o = (word >> 8) + 64
                        code = word & 0xFF
                        s = max((x for x in starts if x <= o), default=None)
                        ok = s is not None and n and (o - s) % n == 0 and (o - s) // n <= 16
                        if ok:
                            fits += 1
                            codes.setdefault(w, set()).add((code, (o - s) // n))
                        else:
                            misses += 1
                            if misses < 8:
                                print(f"miss {f} geo {gi} word {w}: 0x{word:08x} -> {o}, n {n}, starts {starts}")
print(f"{geos} geometries, {seen} offset words: {fits} fit, {misses} do not")
print("constant words:", {k: sorted(v)[:8] for k, v in words_const.items()})
for w in sorted(codes):
    print(f"word {w}: (code, vertices x) {sorted(codes[w])[:10]}")
