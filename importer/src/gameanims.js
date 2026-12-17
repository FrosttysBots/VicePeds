// The game's own animations, read straight from its files and played on the fitted character.
import * as THREE from "three";
import { readClips, joaat, ROTATION, TRANSLATION, MOVER_POSITION, MOVER_ROTATION } from "./clips.js";

// What a path in the archive says: its group ("gameplay / melee") and the dictionary's name, in words.
const split = (path) => {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return { path, name, text: ` ${name.replace(/[@_]+/g, " ")} `.toLowerCase(), kind: kindOf(path) };
};
function kindOf(path) {
  if (/creature|@(mammal|reptile|bird|fish|amphibian)@/i.test(path)) return "animals";
  if (/clip_(face|cameras)|@(facial|face|camera)s?@|@weapons?@|_constraints/i.test(path)) return "other";
  return "people";
}

// Dictionaries whose name has every word asked for, each at the start of a word ("dance" doesn't find "avoidance").
export function search(list, words, kind, most = 250) {
  const want = words.toLowerCase().split(/[\s@_]+/).filter(Boolean).map((w) => " " + w);
  const found = list.filter((d) => (kind === "all" || d.kind === kind) && want.every((w) => d.text.includes(w)));
  // First those where the words are whole parts of the name: "walk" is @walk@ before it's @walk_stop@.
  const whole = words.toLowerCase().split(/[\s@]+/).filter(Boolean);
  const score = new Map(found.map((d) => [d, whole.filter((w) => `@${d.name.toLowerCase()}@`.includes(`@${w}@`)).length]));
  found.sort((a, b) => score.get(b) - score.get(a) || a.name.length - b.name.length || a.name.localeCompare(b.name));
  return { shown: found.slice(0, most), total: found.length };
}

// A clip as a three.js animation on the fitted skeleton. Turns are the game's own. Bone lengths stay the character's,
// so only the hips' place is moved, as far from its rest as the animation says, to the character's size.
export function toThree(clip, fitted, target, stay) {
  const names = new Map([...fitted.bones.keys()].map((n) => [joaat(n), n]));
  const tracks = clip.tracks();
  const root = joaat("SKEL_ROOT");
  const find = (bone, kind) => tracks.find((t) => t.bone === bone && t.kind === kind);
  const out = [];
  let people = 0;
  for (const t of tracks) {
    const name = names.get(t.bone);
    if (t.kind !== ROTATION || !name || t.bone === root || !t.values.every(Number.isFinite)) continue;
    if (name.startsWith("SKEL_")) people++;
    out.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, t.times, t.values));
  }
  // The skeleton's top bone, moved by where the animation takes the character. The exported skeleton faces the other
  // way round from the animations: its top bone's rest turn is that half turn.
  const rest = target.bones.find((b) => b.n === "SKEL_ROOT");
  const half = new THREE.Quaternion(...rest.r);
  const restAt = new THREE.Vector3(...rest.t);
  const place = fitted.restPos.get("SKEL_ROOT");
  const size = fitted.height / target.height;
  const turn = find(root, ROTATION);
  const move = find(root, TRANSLATION);
  const where = find(0, MOVER_POSITION);
  const facing = find(0, MOVER_ROTATION);
  const times = [turn, move, where, facing].filter(Boolean).map((t) => t.times).sort((a, b) => b.length - a.length)[0];
  if (times && people) {
    const sample = (t, size_) => t && (size_ === 4
      ? new THREE.QuaternionLinearInterpolant(t.times, t.values, 4)
      : new THREE.LinearInterpolant(t.times, t.values, 3));
    const [turns, moves, wheres, facings] = [sample(turn, 4), sample(move, 3), sample(where, 3), sample(facing, 4)];
    const q = new Float32Array(times.length * 4);
    const p = new Float32Array(times.length * 3);
    const [from, at, hips] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const [back, faces, hipsTurn] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
    times.forEach((time, i) => {
      hipsTurn.identity();
      hips.set(0, 0, 0);
      at.set(0, 0, 0);
      faces.identity();
      if (turns) hipsTurn.fromArray(turns.evaluate(time));
      if (moves) hips.fromArray(moves.evaluate(time));
      if (wheres) at.fromArray(wheres.evaluate(time));
      if (facings) faces.fromArray(facings.evaluate(time));
      if (!i) {
        from.copy(at);
        back.copy(faces).invert();
      }
      at.sub(from).applyQuaternion(back);
      faces.premultiply(back);
      if (stay) {
        at.x = at.z = 0;
        at.y = Math.max(0, at.y); // a long fall stays in view
        faces.identity();
      }
      hips.applyQuaternion(faces).add(at).applyQuaternion(half);
      if (!moves) hips.add(restAt);
      hips.sub(restAt).multiplyScalar(size).add(place).toArray(p, i * 3);
      hipsTurn.premultiply(faces).premultiply(half).toArray(q, i * 4);
    });
    if (turns) out.push(new THREE.QuaternionKeyframeTrack("SKEL_ROOT.quaternion", times, q));
    const hipsTrack = new THREE.VectorKeyframeTrack("SKEL_ROOT.position", times, p);
    out.push(hipsTrack);
    // Standing animations start a metre above the ground. The others count from a seat, a bed or a car that isn't
    // here: their first pose is set down on the floor.
    if (where && Math.abs(where.values[1] - 1) > 0.05) {
      const down = lowest(fitted, out);
      for (let i = 1; i < hipsTrack.values.length; i += 3) hipsTrack.values[i] += down;
    }
  }
  return { people, clip: new THREE.AnimationClip(clip.name, clip.duration || -1, out) };
}

// How far up the first pose of these tracks has to go for its lowest joint to be where the toes are at rest.
function lowest(fitted, tracks) {
  const at = new THREE.Vector3();
  const low = () => {
    fitted.root.updateMatrixWorld(true);
    return Math.min(...[...fitted.bones].filter(([n]) => n.startsWith("SKEL_")).map(([, b]) => b.getWorldPosition(at).y));
  };
  const pose = (first) => {
    for (const t of tracks) {
      const [name, what] = t.name.split(".");
      if (what === "position") fitted.bones.get(name).position.copy(first ? at.fromArray(t.values) : fitted.restPos.get(name));
      else if (first) fitted.bones.get(name).quaternion.fromArray(t.values);
      else fitted.bones.get(name).quaternion.copy(fitted.restLocal.get(name));
    }
    return low();
  };
  const posed = pose(true);
  return pose(false) - posed;
}

// The panel: search, the dictionaries found, their clips, and the controls of the one playing.
// app: {host, status, fitted(), target(), play(clip), stop(), mixer()}
export function animationPanel(app) {
  const $ = (id) => document.getElementById(id);
  const panel = $("animPanel");
  let list = null;
  let loading = null;
  let chosen = null; // {path, clip}
  const open = new Map(); // path -> clips, the last few read
  const stays = () => $("animStay").checked;
  $("animStay").checked = localStorage.getItem("cs-stay") !== "no";

  const line = (text, name) => {
    const el = document.createElement("div");
    el.className = name;
    el.textContent = text;
    return el;
  };
  const pretty = (name) => name.replace(/@/g, " › ").replace(/_/g, " ");

  async function names() {
    if (list) return list;
    loading ||= app.host.animations().then((r) => {
      if (r.error) throw new Error(r.error);
      return (list = r.paths.map(split));
    });
    try {
      return await loading;
    } finally {
      loading = null;
    }
  }

  async function draw() {
    const results = $("animResults");
    if (!list) results.replaceChildren(line("Reading the game's list of animations…", "say"));
    try {
      await names();
    } catch (e) {
      return results.replaceChildren(line(e.message, "say err"));
    }
    const { shown, total } = search(list, $("animSearch").value, $("animKind").value);
    $("animCount").textContent = `${total.toLocaleString("en")} of ${list.length.toLocaleString("en")} sets`;
    results.replaceChildren(
      ...shown.map((d) => {
        const row = document.createElement("div");
        row.className = "dict";
        const head = document.createElement("button");
        head.textContent = pretty(d.name);
        head.title = d.name;
        head.onclick = () => toggle(row, d);
        row.append(head);
        if (chosen?.path === d.path && open.has(d.path)) clipsOf(row, d, open.get(d.path));
        return row;
      }),
    );
    if (total > shown.length) results.append(line(`${(total - shown.length).toLocaleString("en")} more. Add a word to narrow it down.`, "say"));
    if (!total) results.append(line("Nothing has all of those words.", "say"));
  }

  async function toggle(row, d) {
    const there = row.querySelector(".clips");
    if (there) return there.remove();
    row.classList.add("busy");
    try {
      if (!open.has(d.path)) {
        const r = await app.host.animation(d.path);
        if (r.error) throw new Error(r.error);
        const { clips } = readClips(new Uint8Array(r.bytes));
        open.set(d.path, clips);
        if (open.size > 8) open.delete(open.keys().next().value);
      }
      const clips = open.get(d.path);
      if (row.querySelector(".clips")) return;
      clipsOf(row, d, clips);
      if (clips.length === 1) start(d.path, clips[0]);
    } catch (e) {
      app.status(e.message, true);
    } finally {
      row.classList.remove("busy");
    }
  }

  function clipsOf(row, d, clips) {
    const box = document.createElement("div");
    box.className = "clips";
    // What all the names start with says nothing here: show the rest.
    let same = clips.length ? clips[0].name.length : 0;
    for (const { name } of clips) while (!name.startsWith(clips[0].name.slice(0, same))) same--;
    same = clips.length > 1 ? Math.max(...["@", "/"].map((c) => clips[0].name.slice(0, same).lastIndexOf(c))) + 1 : clips[0]?.name.lastIndexOf("/") + 1;
    for (const clip of clips) {
      const b = document.createElement("button");
      b.textContent = clip.name.slice(same).replace(/[@/]/g, " › ").replace(/_/g, " ");
      b.title = clip.name;
      b.append(Object.assign(document.createElement("span"), { textContent: `${clip.duration.toFixed(1)} s` }));
      b.classList.toggle("on", chosen?.clip === clip);
      b.onclick = () => start(d.path, clip);
      b.clip = clip;
      box.append(b);
    }
    if (!clips.length) box.append(line("No clips in this one.", "say"));
    row.append(box);
  }

  function start(path, clip) {
    if (!app.fitted()) return;
    try {
      const { people, clip: made } = toThree(clip, app.fitted(), app.target(), stays());
      if (!people) {
        app.stop();
        return app.status(clip.missing ? "This clip's movement is kept in another file." : "This clip moves something other than a person's body.", true);
      }
      chosen = { path, clip };
      app.play(made);
      app.status(`Playing ${clip.name} (${clip.duration.toFixed(1)} s).`);
    } catch (e) {
      chosen = null;
      app.stop();
      app.status(e.message, true);
    }
    for (const b of $("animResults").querySelectorAll(".clips button")) b.classList.toggle("on", b.clip === chosen?.clip);
    controls();
  }

  function controls() {
    const on = !!app.action();
    $("animControls").classList.toggle("off", !on);
    $("animPause").textContent = on && app.action().paused ? "▶ Play" : "❚❚ Pause";
  }
  $("animPause").onclick = () => {
    const a = app.action();
    if (a) a.paused = !a.paused;
    controls();
  };
  $("animTime").oninput = () => {
    const a = app.action();
    if (!a) return;
    a.paused = true;
    a.time = Number($("animTime").value) * a.getClip().duration;
    controls();
  };
  $("animSpeed").onchange = () => app.action()?.setEffectiveTimeScale(Number($("animSpeed").value));
  $("animStay").onchange = () => {
    localStorage.setItem("cs-stay", stays() ? "yes" : "no");
    if (chosen) start(chosen.path, chosen.clip);
  };

  let wait = 0;
  $("animSearch").oninput = () => {
    clearTimeout(wait);
    wait = setTimeout(draw, 120);
  };
  $("animKind").onchange = draw;
  for (const b of $("animQuick").querySelectorAll("button"))
    b.onclick = () => {
      $("animSearch").value = b.dataset.find.replace("GENDER", app.target().kind);
      $("animKind").value = "people";
      draw();
    };

  return {
    show(on) {
      panel.classList.toggle("hidden", !on);
      if (on) {
        draw();
        $("animSearch").focus();
      }
    },
    get shown() {
      return !panel.classList.contains("hidden");
    },
    // After a refit: the same clip on the new skeleton.
    again() {
      if (chosen) start(chosen.path, chosen.clip);
    },
    stopped() {
      controls();
    },
    forget() {
      chosen = null;
      for (const b of $("animResults").querySelectorAll(".clips button")) b.classList.remove("on");
      controls();
    },
    get playing() {
      return !!chosen && !!app.action();
    },
    tick() {
      const a = app.action();
      if (a && !panel.classList.contains("hidden") && document.activeElement !== $("animTime")) $("animTime").value = a.time / (a.getClip().duration || 1);
      if (a) $("animClock").textContent = `${a.time.toFixed(1)} / ${a.getClip().duration.toFixed(1)} s`;
    },
  };
}
