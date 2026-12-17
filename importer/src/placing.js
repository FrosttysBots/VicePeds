// Joints the user puts in place by hand. A place is kept as a share of the model's height, measured from the floor
// between its feet, so it still holds when the height or the game skeleton changes.
import * as THREE from "three";
import { SLOTS, SLOT } from "./bonemap.js";

// Needed joints that can do without a bone of their own: their skin is split off the joint above.
const SPLIT_OFF = new Set(["neck", "L.forearm", "R.forearm", "L.hand", "R.hand", "L.calf", "R.calf", "L.foot", "R.foot"]);
// Joints that can be placed even though the model has no bone for them.
export const canAdd = (slot) => SPLIT_OFF.has(slot.id) || !slot.required;
export const isMissing = (slot, map, placed) => slot.required && !map.has(slot.id) && !(placed?.has(slot.id) && canAdd(slot));
export const otherSide = (id) => (/^[LR]\./.test(id) ? (id[0] === "L" ? "R" : "L") + id.slice(1) : null);

export const toShare = (p, height, floor, z) => [p.x / height, (p.y - floor) / height, (p.z - z) / height];
export const fromShare = (s, height, floor, z) => new THREE.Vector3(s[0] * height, floor + s[1] * height, z + s[2] * height);

// Where every joint goes: the placed ones where they were put, joints placed without a bone or a place yet
// where the game's proportions suggest. where: Map slotId -> Vector3 (the mapped joints), changed in place.
// Returns the joints that have no bone.
export function placeJoints({ where, placed, map, target, R0, height, floor, legScale }) {
  const added = [];
  const at = (id) => R0.pos[R0.index.get(SLOT.get(id).game)];
  const slotOf = new Map(SLOTS.map((s) => [s.game, s.id]));
  const rootZ = R0.pos[R0.index.get("SKEL_ROOT")].z;
  for (const s of SLOTS) {
    if (!placed.has(s.id) || !R0.index.has(s.game)) continue;
    if (!map.has(s.id)) added.push(s.id);
    const share = placed.get(s.id);
    if (share) where.set(s.id, fromShare(share, height, floor, rootZ));
  }
  for (const id of added) {
    if (where.has(id)) continue;
    const above = parentSlot(id, where, target, R0, slotOf);
    if (!above) continue;
    // On the way to the next joint below it, or past the joint above as far as in the game.
    const below = SLOTS.find((s) => where.has(s.id) && parentSlot(s.id, where, target, R0, slotOf, id) === id);
    const a = where.get(above);
    if (below) {
      // As far along as in the game, and as far off the straight line (an ankle isn't on the line from knee to toes).
      const way = at(below.id).clone().sub(at(above)), off = at(id).clone().sub(at(above));
      const along = off.dot(way) / Math.max(1e-9, way.lengthSq());
      const b = where.get(below.id);
      off.addScaledVector(way, -along).multiplyScalar(a.distanceTo(b) / Math.max(1e-6, way.length()));
      where.set(id, a.clone().lerp(b, along).add(off));
    } else where.set(id, a.clone().addScaledVector(at(id).clone().sub(at(above)), legScale));
  }
  return added.filter((id) => where.has(id));
}

// The nearest joint above ID in the game's skeleton that has a place (or is ALSO).
function parentSlot(id, where, target, R0, slotOf, also) {
  for (let p = target.bones[R0.index.get(SLOT.get(id).game)].p; p >= 0; p = target.bones[p].p) {
    const s = slotOf.get(target.bones[p].n);
    if (s && (where.has(s) || s === also)) return s;
  }
  return null;
}

// How a joint without a bone gets its skin: from the bone above it, what lies past the joint.
export function splitsFor({ added, where, target, R0, neckFrom }) {
  const slotOf = new Map(SLOTS.map((s) => [s.game, s.id]));
  const gi = (id) => R0.index.get(SLOT.get(id).game);
  const out = [];
  for (const s of SLOTS) {
    if (!added.includes(s.id)) continue;
    const joint = where.get(s.id);
    let from, start;
    if (s.id === "neck") ({ from, start } = neckFrom);
    else {
      const above = parentSlot(s.id, where, target, R0, slotOf);
      if (!above) continue;
      from = [gi(above)];
      start = where.get(above);
    }
    const dir = joint.clone().sub(start);
    const len = dir.length();
    if (len < 1e-6) continue;
    dir.divideScalar(len);
    out.push({ from: new Set(from), to: gi(s.id), joint, dir, len, blend: len * 0.12, finger: !!s.finger });
  }
  return out;
}

// Moves what lies past the added joints from the bones above to theirs. weights: Map game bone -> weight.
export function split(weights, p, splits) {
  const v = new THREE.Vector3();
  for (let i = 0; i < splits.length; i++) {
    const s = splits[i];
    let have = 0;
    for (const g of s.from) have += weights.get(g) || 0;
    if (!have) continue;
    // Added joints side by side (fingers on a hand) share the skin by whose line is nearest.
    let best = null;
    for (const o of splits) {
      if (o !== s && !(o.from.size === 1 && s.from.size === 1 && o.from.has([...s.from][0]))) continue;
      v.subVectors(p, o.joint);
      const t = v.dot(o.dir);
      if (t <= -o.blend) continue;
      const off = v.addScaledVector(o.dir, -t).lengthSq();
      if (!best || off < best.off) best = { o, off, t };
    }
    if (!best || best.o !== s) continue;
    let share = THREE.MathUtils.smoothstep(best.t, -s.blend, s.blend);
    // A finger takes only what's around its own line, not the rest of the hand beside it.
    if (s.finger) share *= 1 - THREE.MathUtils.smoothstep(Math.sqrt(best.off), 0.3 * s.len + 0.3 * Math.max(0, best.t), 0.45 * s.len + 0.5 * Math.max(0, best.t));
    if (!share) continue;
    for (const g of s.from) {
      const w = weights.get(g);
      if (!w) continue;
      weights.set(g, w * (1 - share));
      weights.set(s.to, (weights.get(s.to) || 0) + w * share);
    }
  }
}
