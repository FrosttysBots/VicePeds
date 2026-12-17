// The rigging screen: the model seen from the front with a dot on each marker to drag, and the button that builds the rig.
import * as THREE from "three";
import { MARKERS, prepare, guessMarkers, rig, RigError, TURNS } from "./rig.js";
import { lineMaterial } from "./viewer.js";

const $ = (id) => document.getElementById(id);
const SHOWN = 1.8; // how tall the model stands on this screen, whatever its units
const other = (id) => (/^[LR]\./.test(id) ? (id[0] === "L" ? "R" : "L") + id.slice(1) : null);
const LINES = [["L.shoulder", "L.elbow"], ["L.elbow", "L.wrist"], ["R.shoulder", "R.elbow"], ["R.elbow", "R.wrist"], ["L.shoulder", "R.shoulder"],
  ["chin", "chest"], ["chest", "groin"], ["groin", "L.knee"], ["L.knee", "L.ankle"], ["groin", "R.knee"], ["R.knee", "R.ankle"]];

// ctx: { viewer, source(), target(), status(text, isError), before(), done(src), cancelled() }
export function rigPanel(ctx) {
  const { viewer } = ctx;
  const panel = { shown: false };
  let src = null, body = null, marks = {}, past = [], busy = false;

  const key = () => `cs-rig:${src.fileName}:${src.stats.vertices}`;
  const save = () => {
    try {
      localStorage.setItem(key(), JSON.stringify({ turn: body.turn.toArray(), stiff: $("rigStiff").checked, mirror: $("rigMirror").checked, marks: Object.fromEntries(Object.entries(marks).map(([id, p]) => [id, p.toArray()])) }));
    } catch {}
  };
  const saved = () => {
    try {
      const s = JSON.parse(localStorage.getItem(key()) || "null");
      const ok = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
      return s && ok(s.turn, 4) && MARKERS.every((m) => ok(s.marks?.[m.id], 3)) ? s : null;
    } catch {
      return null;
    }
  };

  // ---------- the dots ----------
  const dots = new Map();
  for (const m of MARKERS) {
    const el = document.createElement("div");
    el.className = `mark ${m.side || "M"}`;
    const name = document.createElement("span");
    name.textContent = m.label;
    el.append(name);
    el.onpointerdown = (e) => startDrag(e, m, el);
    dots.set(m.id, el);
    $("rigMarks").append(el);
  }
  const lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(LINES.length * 6), 3)), lineMaterial(0xff7aa2, 0.9));
  lines.renderOrder = 8;
  lines.frustumCulled = false;
  lines.visible = false;
  viewer.scene.add(lines);

  const toScene = (p, v = new THREE.Vector3()) => v.copy(p).multiplyScalar(SHOWN).setY(p.y * SHOWN + viewer.floorY);
  viewer.tickers.push(() => {
    if (!panel.shown || !body) return;
    const w = viewer.container.clientWidth, h = viewer.container.clientHeight, v = new THREE.Vector3();
    viewer.camera.updateMatrixWorld();
    for (const [id, el] of dots) {
      toScene(marks[id], v).project(viewer.camera);
      el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px)`;
      el.style.zIndex = Math.round((1 - v.z) * 1e5); // seen from the side, the near one of two dots is the one to grab
    }
    const at = { ...marks, chest: marks["L.shoulder"].clone().lerp(marks["R.shoulder"], 0.5) };
    const a = lines.geometry.attributes.position;
    LINES.forEach((pair, i) => pair.forEach((id, k) => toScene(at[id], v).toArray(a.array, i * 6 + k * 3)));
    a.needsUpdate = true;
  });

  function startDrag(e, m, el) {
    if (busy || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    el.setPointerCapture(e.pointerId);
    el.classList.add("held");
    viewer.flight = null;
    const before = Object.fromEntries(Object.entries(marks).map(([id, p]) => [id, p.clone()]));
    const look = viewer.camera.getWorldDirection(new THREE.Vector3());
    // From the front or the back a dot keeps to the middle of the body by itself. From the side its depth is set by hand.
    const front = Math.abs(look.z) > 0.8;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(front ? new THREE.Vector3(0, 0, 1) : look, toScene(marks[m.id]));
    const ray = new THREE.Raycaster(), hit = new THREE.Vector3();
    const box = viewer.container.getBoundingClientRect();
    const point = (ev) => {
      ray.setFromCamera(new THREE.Vector2(((ev.clientX - box.left) / box.width) * 2 - 1, 1 - ((ev.clientY - box.top) / box.height) * 2), viewer.camera);
      return ray.ray.intersectPlane(plane, hit) && new THREE.Vector3(hit.x / SHOWN, (hit.y - viewer.floorY) / SHOWN, hit.z / SHOWN);
    };
    const grabbed = point(e);
    let moved = false;
    el.onpointermove = (ev) => {
      const p = point(ev);
      if (!p || !grabbed) return;
      p.sub(grabbed).add(before[m.id]);
      p.set(THREE.MathUtils.clamp(p.x, -1.5, 1.5), THREE.MathUtils.clamp(p.y, 0.005, 0.995), THREE.MathUtils.clamp(p.z, -1, 1));
      if (front) p.z = body.solid.depth(p.x, p.y, before[m.id].z);
      moved = true;
      marks[m.id] = p;
      const twin = $("rigMirror").checked && other(m.id);
      if (twin) marks[twin] = new THREE.Vector3(-p.x, p.y, front ? body.solid.depth(-p.x, p.y, before[twin].z) : p.z);
    };
    el.onpointerup = el.onpointercancel = () => {
      el.onpointermove = el.onpointerup = el.onpointercancel = null;
      el.classList.remove("held");
      if (!moved) return;
      past.push(before);
      save();
      showButtons();
    };
  }

  // ---------- the model ----------
  function stand() {
    const M = new THREE.Matrix4().makeTranslation(0, viewer.floorY, 0).multiply(new THREE.Matrix4().makeScale(SHOWN, SHOWN, SHOWN)).multiply(body.toShare);
    M.decompose(src.norm.position, src.norm.quaternion, src.norm.scale);
    src.norm.updateMatrixWorld(true);
    let half = 0;
    body.solid.each((x) => (half = Math.max(half, Math.abs(x))));
    viewer.setRuler(0);
    viewer.setSize(SHOWN, half * SHOWN);
    viewer.frame();
  }
  function guess() {
    marks = guessMarkers(body);
    past = [];
    // A model that stands unevenly gets its sides marked one by one.
    $("rigMirror").checked = ["shoulder", "elbow", "wrist", "knee", "ankle"].every((id) => {
      const l = marks[`L.${id}`], r = marks[`R.${id}`];
      return Math.hypot(l.x + r.x, l.y - r.y) < 0.05;
    });
  }
  function turn(q, face) {
    if (busy) return;
    try {
      body = prepare(src, q.clone().multiply(body.turn), face);
      guess();
      stand();
      save();
      showButtons();
    } catch (e) {
      fail(e);
    }
  }
  function fail(e) {
    if (!(e instanceof RigError)) console.error(e);
    ctx.status(e instanceof RigError ? e.message : `Rigging failed: ${e.message}`, true);
  }
  function showButtons() {
    $("rigUndo").disabled = busy || !past.length;
    for (const id of ["rigTurn", "rigTip", "rigGuess", "rigCancel", "rigGo"]) $(id).disabled = busy;
    $("rigGo").textContent = busy ? "Rigging…" : "Rig it";
  }
  // Lets the screen show what was just said. A minimized or covered window isn't drawn, so don't wait for that for long.
  const paint = () => new Promise((r) => {
    requestAnimationFrame(() => setTimeout(r, 30));
    setTimeout(r, 300);
  });

  panel.open = async () => {
    if (panel.shown || busy || !ctx.source()?.meshes.length) return;
    src = ctx.source();
    const mine = src;
    ctx.status("Looking at the model's shape…");
    await paint();
    if (ctx.source() !== mine || panel.shown) return;
    try {
      const was = saved();
      $("rigStiff").checked = !!was?.stiff;
      body = prepare(src, was ? new THREE.Quaternion(...was.turn) : null);
      if (was) {
        marks = Object.fromEntries(Object.entries(was.marks).map(([id, p]) => [id, new THREE.Vector3(...p)]));
        $("rigMirror").checked = !!was.mirror;
        past = [];
      } else guess();
    } catch (e) {
      return fail(e);
    }
    ctx.before();
    panel.shown = true;
    viewer.setRigging(true);
    lines.visible = true;
    $("view").classList.add("rigging");
    $("rigPanel").classList.remove("hidden");
    $("rigText").textContent = src.bones.length
      ? "This builds new bones and replaces the ones it came with. Drag each dot to the spot it names."
      : "This model has no bones yet. Drag each dot to the spot it names.";
    stand();
    showButtons();
    ctx.status("Check the dots, then press Rig it.");
  };
  function hide() {
    panel.shown = false;
    lines.visible = false;
    viewer.setRigging(false);
    $("view").classList.remove("rigging");
    $("rigPanel").classList.add("hidden");
    body = null;
    past = [];
  }
  panel.close = () => {
    if (!panel.shown || busy) return;
    hide();
    src.norm.position.set(0, 0, 0);
    src.norm.quaternion.identity();
    src.norm.scale.setScalar(1);
    src.norm.updateMatrixWorld(true);
    ctx.cancelled();
  };
  // Another model was opened: drop everything, without putting the old one back.
  panel.forget = () => panel.shown && hide();
  panel.undo = () => {
    if (!panel.shown || busy || !past.length) return;
    marks = past.pop();
    save();
    showButtons();
  };
  panel.go = async () => {
    if (!panel.shown || busy) return;
    busy = true;
    showButtons();
    ctx.status("Building the bones and skin…");
    await paint();
    const mine = src;
    try {
      save();
      const out = rig(src, body, marks, { stiff: $("rigStiff").checked });
      busy = false;
      if (ctx.source() !== mine) return;
      hide();
      ctx.done(out);
    } catch (e) {
      fail(e);
    } finally {
      busy = false;
      showButtons();
    }
  };

  $("rigTurn").onclick = () => turn(TURNS.side);
  $("rigTip").onclick = () => turn(TURNS.over, true);
  $("rigGuess").onclick = () => {
    if (busy) return;
    guess();
    save();
    showButtons();
  };
  $("rigUndo").onclick = () => panel.undo();
  $("rigCancel").onclick = () => panel.close();
  $("rigGo").onclick = () => panel.go();
  return panel;
}
