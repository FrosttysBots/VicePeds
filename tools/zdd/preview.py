"""Draw a part with its colour image, to check texture coordinates before a game test. Needs Pillow (so no -I).

    python preview.py <part.glb, as vicerpf convert writes it> <colour.png> <out.png>
"""
import os
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import writer  # noqa: E402


def read(path):
    g, P, N, U, T = writer.Glb(path), [], [], [], []
    for node, prim, _ in g.skinned_primitives():
        at, base = prim["attributes"], len(P)
        P += [writer.to_game(x) for x in g.accessor(at["POSITION"])]
        N += [writer.to_game(x) for x in g.accessor(at["NORMAL"])]
        U += list(g.accessor(at["TEXCOORD_0"]))
        ix = [x[0] + base for x in g.accessor(prim["indices"])]
        T += [tuple(ix[i:i + 3]) for i in range(0, len(ix), 3)]
    return P, N, U, T


def draw(mesh, texture, size, low, high, side):
    """SIDE -1 is the front (seen from -y), 1 the back. LOW and HIGH: the x, z of the picture's corners."""
    P, N, U, T = mesh
    w, h = size
    tex, (tw, th) = texture.load(), texture.size
    im = Image.new("RGB", size, (70, 74, 80))
    px, depth = im.load(), [-9e9] * (w * h)
    sx, sy = w / (high[0] - low[0]), h / (high[1] - low[1])
    Q = [(((p[0] * -side) - low[0]) * sx, (high[1] - p[2]) * sy, p[1] * side) for p in P]
    for a, b, c in T:
        A, B, C = Q[a], Q[b], Q[c]
        d = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1])
        if abs(d) < 1e-9:
            continue
        for y in range(max(0, int(min(A[1], B[1], C[1]))), min(h - 1, int(max(A[1], B[1], C[1])) + 1) + 1):
            for x in range(max(0, int(min(A[0], B[0], C[0]))), min(w - 1, int(max(A[0], B[0], C[0])) + 1) + 1):
                v = ((x - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (y - A[1])) / d
                t = ((B[0] - A[0]) * (y - A[1]) - (x - A[0]) * (B[1] - A[1])) / d
                u = 1 - v - t
                if u < -1e-6 or v < -1e-6 or t < -1e-6:
                    continue
                z = u * A[2] + v * B[2] + t * C[2]
                if z <= depth[y * w + x]:
                    continue
                depth[y * w + x] = z
                n = u * N[a][1] + v * N[b][1] + t * N[c][1]
                light = 0.45 + 0.55 * max(0.0, n * side)
                s, r = (u * U[a][k] + v * U[b][k] + t * U[c][k] for k in (0, 1))
                px[x, y] = tuple(int(q * light) for q in tex[int(s % 1 * tw) % tw, int(r % 1 * th) % th][:3])
    return im


if __name__ == "__main__":
    mesh, picture = read(sys.argv[1]), Image.open(sys.argv[2]).convert("RGB")
    print(len(mesh[0]), "points", len(mesh[3]), "triangles; coordinates", [round(f(u[k] for u in mesh[2]), 3) for f in (min, max) for k in (0, 1)])
    out = Image.new("RGB", (1500, 700))
    out.paste(draw(mesh, picture, (500, 700), (-.72, -1.1), (.72, .95), -1), (0, 0))
    out.paste(draw(mesh, picture, (500, 700), (-.72, -1.1), (.72, .95), 1), (500, 0))
    out.paste(draw(mesh, picture, (500, 700), (-.18, .42), (.18, .92), -1), (1000, 0))
    out.save(sys.argv[3])
