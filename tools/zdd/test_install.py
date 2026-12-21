"""Checks of install.py's moves on small made-up files: python test_install.py"""
import os
import sys
import tempfile

base = tempfile.mkdtemp()
os.environ["CHARACTERSWAP_WORK"], os.environ["CHARACTERSWAP_VODKA"] = os.path.join(base, "work"), os.path.join(base, "vodka")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import install as I  # noqa: E402

I.running = lambda: False
os.makedirs(I.RPF)
os.makedirs(I.WORK)


def files(name):
    """B and N bring a body of their own size (data.rpf), the others don't."""
    return I.ALL if name in "BN" else I.FILES


def make(name, root=I.BUILD):
    for rel in files(name):
        os.makedirs(os.path.dirname(I.at(root, rel)), exist_ok=True)
        with open(I.at(root, rel), "w") as f:
            f.write(name + rel)
    return {"height": 8.35 if name == "A" else 1.83, "name": name, "game": None, "files": {rel: I.mark(I.at(root, rel)) for rel in files(name)}}


def held(root):
    got = {open(I.at(root, rel)).read()[:-len(rel)] for rel in I.ALL if os.path.exists(I.at(root, rel))}
    n = sum(os.path.exists(I.at(root, rel)) for rel in I.ALL)
    assert len(got) <= 1, (root, got, n)
    name = got.pop() if got else None
    assert n == (len(files(name)) if name else 0), (root, name, n)
    return name


def expect(game, shelf):
    s = I.status()
    assert (held(I.RPF), held(I.SHELF), s["installed"], s["shelf"], s["strange"]) == (game, shelf, game, shelf, []), (game, shelf, s, held(I.RPF), held(I.SHELF))
    if not os.path.exists(I.CAMERA):
        assert game is None and shelf is None
        return
    with open(I.CAMERA) as profile:
        values = list(map(int, profile.read().split()))
    mm, size, stamp = values[:3]
    assert values[3:] == ([0] if game else []), values  # then Lucia's height: these are all in Jason's place
    assert mm == (8350 if game == "A" else 1830 if game else 0)
    if game:
        length, ns = I.mark(I.at(I.RPF, I.PACKS))
        assert (size, stamp) == (length, ns // 100 + 116444736000000000)
    assert not os.path.exists(I.OLD)


def stops(f, *args):
    try:
        f(*args)
    except I.Stop as e:
        return str(e)
    raise AssertionError("went ahead")


# The exporter's GLB node extras carry the ruler height in metres.
sample = os.path.join(base, "height.glb")
doc = b'{"nodes":[{"extras":{"characterswap":{"target":"male","height":8.35}}}]}'
with open(sample, "wb") as f:
    f.write(I.struct.pack("<4sIII4s", b"glTF", 2, 20 + len(doc), len(doc), b"JSON") + doc)
assert I.model_info(sample) == {"target": "male", "height": 8.35}

expect(None, None)
I.exchange(make("A"), I.BUILD); expect("A", None)
I.exchange(make("B"), I.BUILD); expect("B", "A")
I.exchange(make("C"), I.BUILD); expect("C", "B")
I.exchange(I.load()["shelf"], I.SHELF); expect("B", "C")
I.exchange(None, None); expect(None, "B")
I.exchange(I.load()["shelf"], I.SHELF); expect("B", None)
I.exchange(make("A"), I.BUILD); expect("A", "B")
I.exchange(make("A"), I.BUILD); expect("A", "B")  # the same one again: B stays on the shelf
# every move failing in turn leaves things as they were
real = I.move
for what in ("new", "again", "shelf", "normal"):
    for bad in range(11):
        left = [bad]

        def failing(src, dst):
            left[0] -= 1
            if left[0] == -1:
                raise PermissionError(13, "in use")
            real(src, dst)
        I.move = failing
        new = make("N" if what == "new" else "A") if what in ("new", "again") else I.load()["shelf"] if what == "shelf" else None
        try:
            I.exchange(new, {"new": I.BUILD, "again": I.BUILD, "shelf": I.SHELF, "normal": None}[what])
        except I.Stop:
            I.move = real
            expect_old = os.path.isdir(I.OLD)
            if expect_old:
                I.clear(I.OLD)
            expect("A", "B")
        else:
            I.move = real
            assert bad >= 4, (what, bad)  # more moves allowed than there are
            break
    # put A and B back for the next round
    I.clear(I.SHELF), I.clear(I.OLD), I.clear(I.BUILD)
    for rel in I.ALL:
        if os.path.exists(I.at(I.RPF, rel)):
            os.remove(I.at(I.RPF, rel))
    I.save({"installed": None, "shelf": None})
    I.exchange(make("B"), I.BUILD), I.exchange(make("A"), I.BUILD); expect("A", "B")
# another mod's data.rpf: only a character that needs the file stops at it
with open(I.at(I.RPF, I.DATA), "w") as f:
    f.write("another mod")
assert "Collision that fits" in stops(I.exchange, make("N"), I.BUILD)
assert I.status()["body_taken"] and not I.status()["strange"] and I.status()["installed"] == "A"
I.clear(I.BUILD)
os.remove(I.at(I.RPF, I.DATA))
# another mod's file there: hands off
with open(I.at(I.RPF, I.PACKS), "w") as f:
    f.write("another mod")
assert "isn't from VicePeds" in stops(I.exchange, make("D"), I.BUILD)
assert open(I.at(I.RPF, I.PACKS)).read() == "another mod" and held(I.SHELF) == "B"
assert I.status()["lost"] and I.status()["strange"] == [I.PACKS]
import shutil  # noqa: E402
shutil.rmtree(base)
print("all good")
