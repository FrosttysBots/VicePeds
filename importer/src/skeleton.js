// The game skeletons the importer fits models onto, pulled from SixNG exports by tools/extract-skeleton.mjs.
import * as THREE from "three";
import male from "../data/skeleton_male.json";
import female from "../data/skeleton_female.json";

export const TARGETS = { male, female };

// Rest pose in model space: each bone's world position and rotation, and a name -> index map.
export function rest(target) {
  if (target._rest) return target._rest;
  const n = target.bones.length;
  const pos = new Array(n);
  const quat = new Array(n);
  const index = new Map();
  target.bones.forEach((b, i) => {
    index.set(b.n, i);
    const t = new THREE.Vector3(...b.t);
    const r = new THREE.Quaternion(...b.r);
    if (b.p < 0) {
      pos[i] = t;
      quat[i] = r;
    } else {
      pos[i] = t.applyQuaternion(quat[b.p]).add(pos[b.p]);
      quat[i] = quat[b.p].clone().multiply(r);
    }
  });
  target._rest = { pos, quat, index };
  return target._rest;
}
