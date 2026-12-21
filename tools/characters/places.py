"""Jason and Lucia as characters of your own, set in the game's F3 menu (VicePeds.asi writes
mods\\Custom Characters\\loader\\places.txt: "jason<TAB>Neon Runner.character", "lucia<TAB>" for the game's own Lucia, and no
line for a place the menu has never set). This builds what is set into the game's files with install.py, the same build
as the importer's Install (own proportions, own body), from the .glb a .character file carries.

    python places.py apply      build what places.txt asks for and put it in; waits for the game to close first

The menu starts it in the background while the game runs: it builds, then waits until the game is closed, and puts the
files in, so the next start has them. If places.txt changes meanwhile it starts again. CustomCharacters.dll runs it as
the game starts too (CHARACTERSWAP_STARTING=1) when a change wasn't finished. Needs Pillow (so no -I).

It writes loader\\places-status.txt (one line the menu shows, empty when nothing is going on) and loader\\places-built.txt
(who is in the game's files now, in places.txt's form), and records what it built in install.py's work folder.
"""
import hashlib
import json
import msvcrt
import os
import struct
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "zdd")]
os.environ.setdefault("CHARACTERSWAP_WAIT_TRIES", "28800")  # wait for the game to close for up to a day
os.environ["CHARACTERSWAP_BUILD_WHILE_OPEN"] = "1"  # build while the game runs; only putting the files in waits
import install  # noqa: E402
from install import Stop  # noqa: E402

FOLDER = os.path.join(install.SET["vodka"], "mods", "Custom Characters")
LOADER = os.path.join(FOLDER, "loader")
WANT, BUILT, STATUS = (os.path.join(LOADER, n) for n in ("places.txt", "places-built.txt", "places-status.txt"))
RECORD = os.path.join(install.WORK, "places.json")
WHO = {"jason": "Jason", "lucia": "Lucia"}
# Raised when the build itself changes (2: heads and Lucia's teeth hidden; 3: Jason's brows item; 4: his brows kit; 5: own outfit files; 6: the carrier asks for the face kits' draw-nothing versions; 7: clothes that other characters' files hold only by chance are the lead's own and draw nothing): what an older one built is built again.
# CustomCharacters.dll knows it too (custom.cpp, kPlacesBuild), from places-built.txt's "build" line.
BUILD = 7
KIND = {"jason": "male", "lucia": "female"}


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".new", "w", encoding="utf-8", newline="\r\n") as f:
        f.write(text)
    os.replace(path + ".new", path)


def status(text, step=None, total=None):
    """The line the game's menu shows; with STEP of TOTAL a second line, "step<TAB>total", for its progress bar."""
    try:
        write(STATUS, (text + "\n" + (f"{step}\t{total}\n" if step is not None else "")) if text else "")
    except OSError:
        pass
    print(text or "done", flush=True)


def read_places(path):
    """{who: file}, "" for the game's own, missing when the menu never set it."""
    out = {}
    try:
        with open(path, encoding="utf-8-sig") as f:
            for line in f:
                who, tab, file = line.rstrip("\r\n").partition("\t")
                if tab and who in WHO:
                    out[who] = file
    except OSError:
        pass
    return out


def header(path):
    """A .character file's description and where its parts start."""
    with open(path, "rb") as f:
        head = f.read(16)
        if head[:8] != b"GTA6CHAR":
            raise Stop(f"{os.path.basename(path)} isn't a character file.")
        n = struct.unpack_from("<I", head, 12)[0]
        about = json.loads(f.read(n))
    return about, (16 + n + 15) // 16 * 16


def sha(path):
    h = hashlib.sha1()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def source(who, file):
    """The .glb a character file carries, written out for install.py. Returns (glb, meta, its mark)."""
    path = os.path.join(FOLDER, file)
    if not os.path.isfile(path):
        raise Stop(f"{file} isn't in the Custom Characters folder any more.")
    about, start = header(path)
    name = about.get("name") or os.path.splitext(file)[0]
    if about.get("body", "male") != KIND[who]:
        raise Stop(f"{name} has a {'woman' if about.get('body') == 'female' else 'man'}'s skeleton, so can't be {WHO[who]}.")
    part = about.get("parts", {}).get("source")
    if not part:
        raise Stop(f"{name} was saved before VicePeds 1.0.4. Open its model in the importer and Save as new character again to use it as {WHO[who]}.")
    at, length, want = part
    glb = os.path.join(install.WORK, "places", who + ".glb")
    os.makedirs(os.path.dirname(glb), exist_ok=True)
    with open(path, "rb") as f, open(glb + ".new", "wb") as out:
        f.seek(start + at)
        data = f.read(length)
        if len(data) != length or hashlib.sha256(data).hexdigest() != want:
            raise Stop(f"{file} is damaged: save it again with the importer.")
        out.write(data)
    os.replace(glb + ".new", glb)
    height = about.get("height")
    meta = {"name": name + install.OWN, "own": True, "fitted": True, "height": height if type(height) in (int, float) else None}
    return glb, meta, {"file": file, "sha": sha(path)}


def recorded(here):
    """What this built last time, if the game's files are still that build."""
    try:
        with open(RECORD, encoding="utf-8") as f:
            r = json.load(f)
    except (OSError, ValueError):
        return {}
    if r.get("build") != BUILD:
        return {}
    if here:
        return r if r.get("time") == here.get("time") else {}
    return r if not r.get("time") else {}  # nothing of VicePeds in the game: only a record of "the game's own" still holds


def plan_for(want):
    """install.build_and_place's plan for WANT, what that will be in the game afterwards, and whether it is there already."""
    r = install.load()
    here = r["installed"] if install.whole(r["installed"], install.RPF) else None
    slots = install.slots_of(here)
    last = recorded(here)
    plan, result, same, problems = {}, {}, True, []
    for who in WHO:
        if who in want and want[who]:
            try:
                glb, meta, mark = source(who, want[who])
            except Stop as e:  # this pick can't be built: the other still is, and this place keeps who is there
                problems.append(str(e))
                want = {w: f for w, f in want.items() if w != who}
        if who not in want:  # never set in the menu (or unusable): keep whoever the importer put there
            if who in slots:
                glb = install.source(slots[who])
                if not glb:
                    raise Stop(f"{slots[who]['name']} in {WHO[who]}'s place came from an older importer, so it can't be built again next to "
                               f"the other place. Install it again with the importer, or set {WHO[who]} in the menu.")
                plan[who] = (glb, slots[who])
            result[who] = last.get(who)
            continue
        if want[who] == "":
            same &= who not in slots
            result[who] = ""
            continue
        plan[who] = (glb, meta)
        result[who] = mark
        same &= last.get(who) == mark and who in slots
    return plan, result, same, here, problems


def built_text(result):
    return f"build\t{BUILD}\n" + "".join(f"{who}\t{m['file'] if m else ''}\n" for who, m in result.items() if m is not None)


def hand_over(lock):
    """At game start, while the places.py the menu started still has the lock (it builds, or waits for the game to close):
    tell it the game is held here, and wait until it has put the files in. True with the lock, False when it took too long
    (the game then starts without them, and they go in when it closes)."""
    status("Putting your Jason and Lucia in before the game starts")
    give_up = time.time() + install.HANDOVER_WAIT_S
    try:
        while time.time() < give_up:
            with open(install.HANDOVER, "w") as f:  # kept fresh: the other one goes ahead only while this waits
                f.write(str(os.getpid()))
            try:
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
                return True
            except OSError:
                time.sleep(2)
        return False
    finally:
        try:
            os.remove(install.HANDOVER)
        except OSError:
            pass


def apply():
    starting = bool(os.environ.get("CHARACTERSWAP_STARTING"))
    os.makedirs(install.WORK, exist_ok=True)
    lock = open(os.path.join(install.WORK, "lock"), "a")
    for _ in range(360):  # the importer's install, or another of these, has it
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            break
        except OSError:
            if starting:  # the one the menu started still has it: the game is held here, so it may put them in now
                if hand_over(lock):
                    break
                status("Your Jason and Lucia are still being built: they go in when you close the game")
                return
            if os.environ.get("CHARACTERSWAP_FROM_MENU"):  # another of these has it, and sees a new choice itself
                return
            status("Waiting for another install to finish")
            time.sleep(5)
    else:
        raise Stop("Another install kept going for half an hour.")
    while True:
        want = read_places(WANT)
        plan, result, same, here, problems = plan_for(want)
        if same:
            write(BUILT, built_text(result))
            status(problems[0] if problems else "")
            return
        names = " and ".join(f"{meta['name'].replace(install.OWN, '')} as {WHO[who]}" for who, (glb, meta) in plan.items()) or "the game's own Jason and Lucia"

        steps = [0]
        total = 2 * len(plan) + 3  # per place its images and its model; then packing, reading back, putting in

        def say(**what):
            step = what.get("step")
            if step == "wait":  # built: only the game is in the way. A new choice in the menu means starting again.
                if read_places(WANT) != want:
                    return False
                status(f"Ready: {names} from the next start", total, total)
            elif step:
                steps[0] += 1  # about 5 for one place, 7 for both: says it is moving, and that you can keep playing
                status(f"Building {names}, step {min(steps[0], total)} of {total}: " + what.get("text", "").rstrip("."),
                       min(steps[0], total) - 1, total)
            elif what.get("error"):
                status(what["error"])
            return True
        install.say = say
        try:
            if plan:
                install.build_and_place(plan)
            elif here:
                install.exchange(None, None)
        except Stop as e:
            if read_places(WANT) != want:
                continue  # the menu changed it while this was waiting
            raise
        after = install.load()["installed"]
        with open(RECORD, "w", encoding="utf-8") as f:
            json.dump({**{w: m for w, m in result.items()}, "time": after.get("time") if after else None, "build": BUILD}, f)
        write(BUILT, built_text(result))
        status(problems[0] if problems else "")
        if read_places(WANT) == want or starting:
            return


def main():
    if len(sys.argv) != 2 or sys.argv[1] != "apply":
        print(__doc__)
        return 2
    try:
        missing = install.problems()
        if missing:
            raise Stop(missing[0]["text"])
        apply()
        return 0
    except Stop as e:
        status(str(e))
        return 1
    except Exception as e:  # noqa: BLE001
        import traceback
        with open(os.path.join(install.WORK, "places_error.txt"), "w", encoding="utf-8") as f:
            traceback.print_exc(file=f)
        status(f"Something went wrong ({type(e).__name__}). Details: {os.path.join(install.WORK, 'places_error.txt')}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
