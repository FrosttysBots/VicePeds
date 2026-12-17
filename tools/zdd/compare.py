"""Compare two parts vertex by vertex (same vertex order): positions, normals, texture coordinates, skin, and
the counts in the structs. A .vres file (the writer's output) is read through its header.

    python -I compare.py <original.zdd> <virtual size> <written.vres>
"""
import math
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from zdd import Res, Geometry, decode_positions  # noqa: E402


def load(path, virt=None):
    d = open(path, "rb").read()
    if d[:4] == b"VRES":
        virt = struct.unpack_from("<I", d, 8)[0]
        d = d[16:]
    return Res(d, virt)


def geoms(r):
    out = []
    for dr, _ in r.drawables():
        for lo in (0x50, 0x58, 0x60, 0x68):
            l = r.v(dr + lo)
            for m in (r.models(l) if l is not None else None) or []:
                out.append((m, Geometry(r, r.v(r.v(m + 8)))))
    return out


def points(r, gm):
    kind, vals, extra = decode_positions(r, gm)
    if kind != "packed":
        return vals
    o, sc, order = extra
    axes = {0: (2, 1, 0), 1: (2, 0, 1), 2: (0, 1, 2)}[order]
    out = []
    for f in vals:
        q = [f[k] * sc[k] + o[k] for k in range(3)]
        p = [0.0] * 3
        for k in range(3):
            p[axes[k]] = q[k]
        out.append(p)
    return out


def octa(x):
    if x >> 31:
        a, b = (x & 0x3FF) / 1023 * 2 - 1, ((x >> 10) & 0x3FF) / 1023 * 2 - 1
    else:
        a, b = (x & 0xFF) / 255 * 2 - 1, ((x >> 8) & 0xFF) / 255 * 2 - 1
    z = 1 - abs(a) - abs(b)
    if z < 0:
        a, b = a - math.copysign(-z, a), b - math.copysign(-z, b)
    ln = math.sqrt(a * a + b * b + z * z)
    return (a / ln, b / ln, z / ln)


def stream(r, gm, slot):
    s = next((x for x in gm.slots if x[0] == slot), None)
    if s is None:
        return None
    _, off, size, fmt = s
    return [bytes(r.d[gm.vd + off + size * i:gm.vd + off + size * (i + 1)]) for i in range(gm.nverts)]


def skin(r, gm, m):
    nb = r.u16(m + 0x14)
    lst = r.v(m + 0x28)
    names = [r.u32(lst + 4 * i) for i in range(nb)]
    w = [stream(r, gm, s) for s in (16, 17)]
    b = [stream(r, gm, s) for s in (20, 21)]
    out = []
    for i in range(gm.nverts):
        inf = {}
        for ws, bs in zip(w, b):
            if ws is None or bs is None:
                continue
            nums = struct.unpack("<4I", bs[i]) if len(bs[i]) == 16 else tuple(bs[i])
            for k in range(4):
                if ws[i][k]:
                    h = names[nums[k] & 0xFFF]
                    inf[h] = inf.get(h, 0) + ws[i][k]
        out.append(inf)
    return out


def main():
    a = load(sys.argv[1], int(sys.argv[2], 0))
    b = load(sys.argv[3])
    for (ma, ga), (mb, gb) in zip(geoms(a), geoms(b)):
        print(f"geometry: {ga.nverts} / {gb.nverts} vertices, {ga.ntris} / {gb.ntris} triangles, {ga.nmeshlets} / {gb.nmeshlets} meshlets, "
              f"{a.u16(ma + 0x14)} / {b.u16(mb + 0x14)} bones")
        if ga.nverts != gb.nverts:
            print("  vertex counts differ: no per-vertex comparison")
            continue
        pa, pb = points(a, ga), points(b, gb)
        print(f"  positions: max difference {max(math.dist(x, y) for x, y in zip(pa, pb)) * 1000:.3f} mm")
        na, nb = [octa(struct.unpack('<I', x)[0]) for x in stream(a, ga, 4)], [octa(struct.unpack('<I', x)[0]) for x in stream(b, gb, 4)]
        ang = sorted(math.degrees(math.acos(max(-1, min(1, sum(p * q for p, q in zip(x, y)))))) for x, y in zip(na, nb))
        print(f"  normals: median {ang[len(ang) // 2]:.2f} deg apart, 99% within {ang[int(len(ang) * .99)]:.2f}, max {ang[-1]:.2f}")
        for slot in (28, 29, 30, 31):
            ua, ub = stream(a, ga, slot), stream(b, gb, slot)
            if ua is None:
                continue
            same = sum(x == y for x, y in zip(ua, ub))
            print(f"  uv slot {slot}: {same} of {len(ua)} identical; first {ua[0].hex()} / {ub[0].hex()}")
        sa, sb = skin(a, ga, ma), skin(b, gb, mb)
        diff = [sum(abs(x.get(h, 0) - y.get(h, 0)) for h in set(x) | set(y)) for x, y in zip(sa, sb)]
        print(f"  skin: {sum(d == 0 for d in diff)} vertices identical, max weight difference {max(diff)} of 255")


if __name__ == "__main__":
    main()
